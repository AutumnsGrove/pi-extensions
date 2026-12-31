import { afterEach, describe, expect, it, vi } from "vitest";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import workingWords from "./index.ts";
import { FRAME_INTERVAL_MS, VERB_INTERVAL_MS, VERBS } from "./words.ts";

type Handler = (event: unknown, ctx: unknown) => unknown;

interface MockPi {
	pi: ExtensionAPI;
	handlers: Map<string, Handler>;
	commands: Map<
		string,
		{ handler: (args: string, ctx: unknown) => Promise<void> }
	>;
}

const createMockPi = (): MockPi => {
	const handlers = new Map<string, Handler>();
	const commands = new Map<
		string,
		{ handler: (args: string, ctx: unknown) => Promise<void> }
	>();
	const pi = {
		on(event: string, handler: Handler) {
			handlers.set(event, handler);
			return () => {};
		},
		registerCommand(
			name: string,
			options: { handler: (args: string, ctx: unknown) => Promise<void> }
		) {
			commands.set(name, options);
		},
	};
	return { pi: pi as unknown as ExtensionAPI, handlers, commands };
};

const createCtx = (overrides: Record<string, unknown> = {}) => {
	const setWorkingMessage = vi.fn();
	const setWorkingIndicator = vi.fn();
	const notify = vi.fn();
	const theme = {
		fg: (role: string, text: string) => `<${role}>${text}</>`,
	};
	const ctx = {
		hasUI: true,
		mode: "tui",
		ui: {
			theme,
			setWorkingMessage,
			setWorkingIndicator,
			notify,
		},
		...overrides,
	};
	return { ctx, setWorkingMessage, setWorkingIndicator, notify };
};

type IndicatorOptions = { frames: string[]; intervalMs: number };

/** The raw verb shown in a frame list. */
const frameVerb = (frames: string[]): string | undefined => {
	const word = /<muted>(.*?)…<\/>/.exec(frames[0] ?? "")?.[1];
	return word;
};

afterEach(() => {
	vi.useRealTimers();
});

describe("workingWords", () => {
	it("blanks the working message and shows one verb's spinner frames on start", () => {
		const mock = createMockPi();
		workingWords(mock.pi);
		const { ctx, setWorkingMessage, setWorkingIndicator } = createCtx();

		mock.handlers.get("session_start")?.({}, ctx);

		expect(setWorkingMessage).toHaveBeenCalledWith("");
		expect(setWorkingIndicator).toHaveBeenCalledTimes(1);
		const options = setWorkingIndicator.mock
			.calls[0]?.[0] as IndicatorOptions;
		expect(options.intervalMs).toBe(FRAME_INTERVAL_MS);
		expect(options.frames).toHaveLength(10);
		expect(options.frames[0]).toMatch(/^<accent>.+<\/> <muted>.+…<\/>$/);
		// Every frame in the cycle shows the same verb.
		const words = options.frames.map(
			(frame) => /<muted>(.*?)<\/>/.exec(frame)?.[1]
		);
		expect(new Set(words).size).toBe(1);
		expect(VERBS).toContain(frameVerb(options.frames));
	});

	it("swaps to a different verb after the interval without re-blanking the message", () => {
		vi.useFakeTimers();
		const mock = createMockPi();
		workingWords(mock.pi);
		const { ctx, setWorkingMessage, setWorkingIndicator } = createCtx();

		mock.handlers.get("session_start")?.({}, ctx);
		expect(setWorkingIndicator).toHaveBeenCalledTimes(1);
		expect(setWorkingMessage).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(VERB_INTERVAL_MS - 1);
		expect(setWorkingIndicator).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(1);
		expect(setWorkingIndicator).toHaveBeenCalledTimes(2);
		// Another extension may have set its own message; rotation leaves it be.
		expect(setWorkingMessage).toHaveBeenCalledTimes(1);
		const second = setWorkingIndicator.mock.calls[1]?.[0] as IndicatorOptions;
		expect(second.intervalMs).toBe(FRAME_INTERVAL_MS);
		expect(second.frames).toHaveLength(10);
		expect(frameVerb(second.frames)).toBeDefined();
	});

	it("does not touch the working row outside a terminal", () => {
		const mock = createMockPi();
		workingWords(mock.pi);
		const { ctx, setWorkingMessage, setWorkingIndicator } = createCtx({
			hasUI: false,
			mode: "print",
		});

		mock.handlers.get("session_start")?.({}, ctx);
		vi.useFakeTimers();
		vi.advanceTimersByTime(VERB_INTERVAL_MS * 2);

		expect(setWorkingMessage).not.toHaveBeenCalled();
		expect(setWorkingIndicator).not.toHaveBeenCalled();
	});

	it("toggles off to pi's defaults and back on with /working-words", async () => {
		vi.useFakeTimers();
		const mock = createMockPi();
		workingWords(mock.pi);
		const { ctx, setWorkingMessage, setWorkingIndicator, notify } = createCtx();
		const command = mock.commands.get("working-words");

		await command?.handler("off", ctx);
		expect(setWorkingMessage).toHaveBeenLastCalledWith();
		expect(setWorkingIndicator).toHaveBeenLastCalledWith();
		expect(notify).toHaveBeenLastCalledWith("Working words off", "info");

		const callsWhileOff = setWorkingIndicator.mock.calls.length;
		vi.advanceTimersByTime(VERB_INTERVAL_MS * 2);
		expect(setWorkingIndicator).toHaveBeenCalledTimes(callsWhileOff);

		await command?.handler("", ctx);
		expect(setWorkingMessage).toHaveBeenLastCalledWith("");
		expect(setWorkingIndicator).toHaveBeenLastCalledWith(
			expect.objectContaining({ intervalMs: FRAME_INTERVAL_MS })
		);
		expect(notify).toHaveBeenLastCalledWith("Working words on", "info");
	});

	it("stops rotating on session shutdown", () => {
		vi.useFakeTimers();
		const mock = createMockPi();
		workingWords(mock.pi);
		const { ctx, setWorkingIndicator } = createCtx();

		mock.handlers.get("session_start")?.({}, ctx);
		mock.handlers.get("session_shutdown")?.({}, ctx);
		const calls = setWorkingIndicator.mock.calls.length;

		vi.advanceTimersByTime(VERB_INTERVAL_MS * 3);
		expect(setWorkingIndicator).toHaveBeenCalledTimes(calls);
	});

	it("rejects unknown arguments without changing state", async () => {
		const mock = createMockPi();
		workingWords(mock.pi);
		const { ctx, setWorkingMessage, notify } = createCtx();

		await mock.commands.get("working-words")?.handler("sometimes", ctx);

		expect(setWorkingMessage).not.toHaveBeenCalled();
		expect(notify).toHaveBeenCalledWith(
			"Usage: /working-words [on|off]",
			"error"
		);
	});
});
