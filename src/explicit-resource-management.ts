// #region SuppressedError

/**
 * An error that was suppressed during disposal of resources.
 * Used to chain multiple errors that occur during resource cleanup.
 */
export class SuppressedError extends Error {
	/**
	 * The error that was thrown during disposal.
	 */
	declare error: unknown;

	/**
	 * The error that was suppressed.
	 */
	declare suppressed: unknown;

	constructor(error: unknown, suppressed: unknown, message?: string) {
		super(message);

		this.name = "SuppressedError";
		this.error = error;
		this.suppressed = suppressed;
	}
}

// #region Interfaces

export interface Disposable {
	/**
	 * Disposes of resources within this object.
	 */
	[Symbol.dispose](): void;
}

export interface AsyncDisposable {
	/**
	 * Disposes of resources within this object asynchronously.
	 */
	[Symbol.asyncDispose](): Promise<void>;
}

// #region Helpers

const chk = (s: State) => {
	if (s === State.Disposed) throw new ReferenceError("DisposableStack is already disposed");
};

const throwErrors = (errors: unknown[]) => {
	if (errors.length === 1) throw errors[0];
	if (errors.length > 1) throw errors.reduceRight((s, e) => new SuppressedError(e, s));
};

const enum State {
	Pending,
	Disposed,
}

// #region Containers

/**
 * A stack-based container of disposable resources.
 * Resources are disposed in reverse order when the stack is disposed.
 */
export class DisposableStack {
	#state: State = State.Pending;
	#stack: Array<() => void> = [];

	get disposed() {
		return this.#state === State.Disposed;
	}

	use<T extends Disposable | null | undefined>(value: T): T {
		chk(this.#state);
		if (value != null) this.#stack.push(() => value[Symbol.dispose]());
		return value;
	}

	adopt<T>(value: T, onDispose: (value: T) => void): T {
		chk(this.#state);
		this.#stack.push(() => onDispose(value));
		return value;
	}

	defer(onDispose: () => void): void {
		chk(this.#state);
		this.#stack.push(onDispose);
	}

	move(): DisposableStack {
		chk(this.#state);
		const n = new DisposableStack();
		n.#stack = this.#stack;
		this.#stack = [];
		this.#state = State.Disposed;
		return n;
	}

	dispose(): void {
		if (this.#state === State.Disposed) return;
		this.#state = State.Disposed;
		const errors: unknown[] = [];
		while (this.#stack.length) {
			try {
				this.#stack.pop()!();
			} catch (e) {
				errors.push(e);
			}
		}
		throwErrors(errors);
	}

	[Symbol.dispose]() {
		this.dispose();
	}
}

/**
 * A stack-based container of asynchronously disposable resources.
 * Resources are disposed in reverse order when the stack is disposed.
 */
export class AsyncDisposableStack {
	#state: State = State.Pending;
	#stack: Array<() => void | Promise<void>> = [];

	get disposed() {
		return this.#state === State.Disposed;
	}

	use<T extends AsyncDisposable | Disposable | null | undefined>(value: T): T {
		chk(this.#state);
		if (value != null) {
			this.#stack.push(
				Symbol.asyncDispose in value ? () => value[Symbol.asyncDispose]() : () => value[Symbol.dispose](),
			);
		}
		return value;
	}

	adopt<T>(value: T, onDisposeAsync: (value: T) => void | Promise<void>): T {
		chk(this.#state);
		this.#stack.push(() => onDisposeAsync(value));
		return value;
	}

	defer(onDisposeAsync: () => void | Promise<void>): void {
		chk(this.#state);
		this.#stack.push(onDisposeAsync);
	}

	move(): AsyncDisposableStack {
		chk(this.#state);
		const n = new AsyncDisposableStack();
		n.#stack = this.#stack;
		this.#stack = [];
		this.#state = State.Disposed;
		return n;
	}

	async disposeAsync(): Promise<void> {
		if (this.#state === State.Disposed) return;
		this.#state = State.Disposed;
		const errors: unknown[] = [];
		while (this.#stack.length) {
			try {
				await this.#stack.pop()!();
			} catch (e) {
				errors.push(e);
			}
		}
		throwErrors(errors);
	}

	async [Symbol.asyncDispose]() {
		await this.disposeAsync();
	}
}

for (const Class of [DisposableStack, AsyncDisposableStack]) {
	Object.defineProperty(Class.prototype, Symbol.toStringTag, { configurable: true, writable: true, value: Class.name });
}
