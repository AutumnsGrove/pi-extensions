import { describe, expect, it, vi } from "vitest";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

import workingWords from "./index.ts";
import { FRAME_INTERVAL_MS, VERBS } from "./words.ts";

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

/** Every verb appears as a muted word with an ellipsis across the frames. */
const frameWords = (frames: string[]): string[] =>
	frames
		.map((frame) => /<muted>(.*?)<\/>/.exec(frame)?.[1])
		.filter((word): word is string => word !== undefined);

describe("workingWords", () => {
	it("blanks the working message and installs verb frames on session start", () => {
		const mock = createMockPi();
		workingWords(mock.pi);
		const { ctx, setWorkingMessage, setWorkingIndicator } = createCtx();

		mock.handlers.get("session_start")?.({}, ctx);

		expect(setWorkingMessage).toHaveBeenCalledWith("");
		expect(setWorkingIndicator).toHaveBeenCalledTimes(1);
		const options = setWorkingIndicator.mock.calls[0]?.[0] as {
			frames: string[];
			intervalMs: number;
		};
		expect(options.intervalMs).toBe(FRAME_INTERVAL_MS);
		expect(options.frames.length).toBeGreaterThan(0);
		expect(options.frames[0]).toMatch(/^<accent>.+<\/> <muted>.+…<\/>$/);
		expect(new Set(frameWords(options.frames))).toEqual(
			new Set(VERBS.map((verb) => `${verb}…`))
		);
	});

	it("does not touch the working row outside a terminal", () => {
		const mock = createMockPi();
		workingWords(mock.pi);
		const { ctx, setWorkingMessage, setWorkingIndicator } = createCtx({
			hasUI: false,
			mode: "print",
		});

		mock.handlers.get("session_start")?.({}, ctx);

		expect(setWorkingMessage).not.toHaveBeenCalled();
		expect(setWorkingIndicator).not.toHaveBeenCalled();
	});

	it("toggles off to pi's defaults and back on with /working-words", async () => {
		const mock = createMockPi();
		workingWords(mock.pi);
		const { ctx, setWorkingMessage, setWorkingIndicator, notify } = createCtx();
		const command = mock.commands.get("working-words");

		await command?.handler("off", ctx);
		expect(setWorkingMessage).toHaveBeenLastCalledWith();
		expect(setWorkingIndicator).toHaveBeenLastCalledWith();
		expect(notify).toHaveBeenLastCalledWith("Working words off", "info");

		await command?.handler("", ctx);
		expect(setWorkingMessage).toHaveBeenLastCalledWith("");
		expect(setWorkingIndicator).toHaveBeenLastCalledWith(
			expect.objectContaining({ intervalMs: FRAME_INTERVAL_MS })
		);
		expect(notify).toHaveBeenLastCalledWith("Working words on", "info");
	});

	it("starts off again after an explicit off even when /working-words toggles", async () => {
		const mock = createMockPi();
		workingWords(mock.pi);
		const { ctx, setWorkingMessage } = createCtx();
		const command = mock.commands.get("working-words");

		await command?.handler("off", ctx);
		// The extension state is off; a plain toggle should turn it on.
		await command?.handler("", ctx);
		expect(setWorkingMessage).toHaveBeenLastCalledWith("");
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
