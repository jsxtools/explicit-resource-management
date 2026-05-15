import { describe, expect, it } from "vitest";
import { AsyncDisposableStack, DisposableStack, SuppressedError } from "../src/explicit-resource-management.js";

describe("SuppressedError", () => {
	it("creates an error with error and suppressed properties", () => {
		const error1 = new Error("first");
		const error2 = new Error("second");
		const suppressed = new SuppressedError(error1, error2);

		expect(suppressed).toBeInstanceOf(Error);
		expect(suppressed.name).toBe("SuppressedError");
		expect(suppressed.error).toBe(error1);
		expect(suppressed.suppressed).toBe(error2);
	});

	it("accepts an optional message", () => {
		const suppressed = new SuppressedError("err1", "err2", "custom message");
		expect(suppressed.message).toBe("custom message");
	});
});

describe("DisposableStack", () => {
	it("creates a new stack", () => {
		const stack = new DisposableStack();
		expect(stack).toBeInstanceOf(DisposableStack);
		expect(stack.disposed).toBe(false);
	});

	it("disposes resources in reverse order", () => {
		const stack = new DisposableStack();
		const order: number[] = [];

		stack.defer(() => order.push(1));
		stack.defer(() => order.push(2));
		stack.defer(() => order.push(3));

		stack.dispose();

		expect(order).toEqual([3, 2, 1]);
		expect(stack.disposed).toBe(true);
	});

	it("use() adds disposable resources", () => {
		const stack = new DisposableStack();
		const disposed: boolean[] = [];

		const resource = {
			[Symbol.dispose]() {
				disposed.push(true);
			},
		};

		stack.use(resource);
		stack.dispose();

		expect(disposed).toEqual([true]);
	});

	it("use() handles null and undefined", () => {
		const stack = new DisposableStack();
		expect(stack.use(null)).toBe(null);
		expect(stack.use(undefined)).toBe(undefined);
		stack.dispose();
	});

	it("adopt() adds non-disposable resources with callback", () => {
		const stack = new DisposableStack();
		const disposed: string[] = [];

		const resource = { name: "test" };
		stack.adopt(resource, (r) => disposed.push(r.name));
		stack.dispose();

		expect(disposed).toEqual(["test"]);
	});

	it("move() transfers resources to new stack", () => {
		const stack1 = new DisposableStack();
		const order: number[] = [];

		stack1.defer(() => order.push(1));
		stack1.defer(() => order.push(2));

		const stack2 = stack1.move();

		expect(stack1.disposed).toBe(true);
		expect(stack2.disposed).toBe(false);

		stack2.dispose();
		expect(order).toEqual([2, 1]);
	});

	it("throws ReferenceError when using disposed stack", () => {
		const stack = new DisposableStack();
		stack.dispose();

		expect(() => stack.use(null)).toThrow(ReferenceError);
		expect(() => stack.adopt({}, () => {})).toThrow(ReferenceError);
		expect(() => stack.defer(() => {})).toThrow(ReferenceError);
		expect(() => stack.move()).toThrow(ReferenceError);
	});

	it("collects multiple errors with SuppressedError", () => {
		const stack = new DisposableStack();
		const error1 = new Error("first");
		const error2 = new Error("second");

		stack.defer(() => {
			throw error1;
		});
		stack.defer(() => {
			throw error2;
		});

		expect(() => stack.dispose()).toThrow(SuppressedError);

		try {
			stack.dispose();
		} catch (e) {
			if (e instanceof SuppressedError) {
				expect(e.error).toBe(error2);
				expect((e.suppressed as SuppressedError).error).toBe(error1);
			}
		}
	});

	it("has Symbol.toStringTag", () => {
		const stack = new DisposableStack();
		expect(Object.prototype.toString.call(stack)).toBe("[object DisposableStack]");
	});
});

describe("AsyncDisposableStack", () => {
	it("creates a new async stack", () => {
		const stack = new AsyncDisposableStack();
		expect(stack).toBeInstanceOf(AsyncDisposableStack);
		expect(stack.disposed).toBe(false);
	});

	it("disposes resources in reverse order", async () => {
		const stack = new AsyncDisposableStack();
		const order: number[] = [];

		stack.defer(async () => void order.push(1));
		stack.defer(async () => void order.push(2));
		stack.defer(async () => void order.push(3));

		await stack.disposeAsync();

		expect(order).toEqual([3, 2, 1]);
		expect(stack.disposed).toBe(true);
	});

	it("use() adds async disposable resources", async () => {
		const stack = new AsyncDisposableStack();
		const disposed: boolean[] = [];

		const resource = {
			async [Symbol.asyncDispose]() {
				disposed.push(true);
			},
		};

		stack.use(resource);
		await stack.disposeAsync();

		expect(disposed).toEqual([true]);
	});

	it("use() handles sync disposable resources", async () => {
		const stack = new AsyncDisposableStack();
		const disposed: boolean[] = [];

		const resource = {
			[Symbol.dispose]() {
				disposed.push(true);
			},
		};

		stack.use(resource);
		await stack.disposeAsync();

		expect(disposed).toEqual([true]);
	});

	it("adopt() adds non-disposable resources with async callback", async () => {
		const stack = new AsyncDisposableStack();
		const disposed: string[] = [];

		const resource = { name: "test" };
		stack.adopt(resource, async (r) => void disposed.push(r.name));
		await stack.disposeAsync();

		expect(disposed).toEqual(["test"]);
	});

	it("move() transfers resources to new stack", async () => {
		const stack1 = new AsyncDisposableStack();
		const order: number[] = [];

		stack1.defer(async () => void order.push(1));
		stack1.defer(async () => void order.push(2));

		const stack2 = stack1.move();

		expect(stack1.disposed).toBe(true);
		expect(stack2.disposed).toBe(false);

		await stack2.disposeAsync();
		expect(order).toEqual([2, 1]);
	});

	it("throws ReferenceError when using disposed stack", async () => {
		const stack = new AsyncDisposableStack();
		await stack.disposeAsync();

		expect(() => stack.use(null)).toThrow(ReferenceError);
		expect(() => stack.adopt({}, async () => {})).toThrow(ReferenceError);
		expect(() => stack.defer(async () => {})).toThrow(ReferenceError);
		expect(() => stack.move()).toThrow(ReferenceError);
	});

	it("collects multiple errors with SuppressedError", async () => {
		const stack = new AsyncDisposableStack();
		const error1 = new Error("first");
		const error2 = new Error("second");

		stack.defer(async () => {
			throw error1;
		});
		stack.defer(async () => {
			throw error2;
		});

		await expect(stack.disposeAsync()).rejects.toThrow(SuppressedError);

		try {
			await stack.disposeAsync();
		} catch (e) {
			if (e instanceof SuppressedError) {
				expect(e.error).toBe(error2);
				expect((e.suppressed as SuppressedError).error).toBe(error1);
			}
		}
	});

	it("has Symbol.toStringTag", () => {
		const stack = new AsyncDisposableStack();
		expect(Object.prototype.toString.call(stack)).toBe("[object AsyncDisposableStack]");
	});
});
