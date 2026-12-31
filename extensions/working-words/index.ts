/**
 * working-words — replace pi's "Working" row with a rotating cast of verbs.
 *
 * Pi's streaming loader is an indicator frame followed by a working message.
 * The indicator already animates, so the frames themselves can carry the
 * message: blank the working text, then give the indicator a frame list that
 * pairs each spinner glyph with a verb. The result reads
 *
 *   ⠋ Cooking…   (fifteen seconds later)   ⠹ Fuzzing…
 *
 * and changes word slowly enough to read while the spinner keeps turning. The
 * verb order is shuffled per session so two open pi sessions do not recite the
 * same list in lockstep.
 *
 * Everything uses pi's own supported hooks (`ctx.ui.setWorkingMessage` and
 * `ctx.ui.setWorkingIndicator`); nothing here patches the host.
 */

import type {
	ExtensionAPI,
	ExtensionCommandContext,
	ExtensionContext,
	Theme,
} from "@earendil-works/pi-coding-agent";
import {
	buildFrames,
	FRAME_INTERVAL_MS,
	shuffle,
	VERB_INTERVAL_MS,
	VERBS,
	type FramePalette,
} from "./words.ts";

const COMMAND_NAME = "working-words";

/** Match pi's own working row: accent spinner, muted label. */
const paletteFor = (theme: Theme): FramePalette => ({
	glyph: (text) => theme.fg("accent", text),
	word: (text) => theme.fg("muted", text),
});

export default function workingWords(pi: ExtensionAPI): void {
	let enabled = true;
	let activeCtx: ExtensionContext | undefined;
	let order: string[] = [];
	let next = 0;
	let rotator: ReturnType<typeof setInterval> | undefined;

	const stopRotating = (): void => {
		if (rotator) {
			clearInterval(rotator);
			rotator = undefined;
		}
	};

	/** Show the next verb in the shuffled order, re-reading the live theme. */
	const paintNext = (ctx: ExtensionContext): void => {
		if (order.length === 0) {
			order = shuffle(VERBS);
		}
		const verb = order[next % order.length] as string;
		next++;
		// Only the indicator changes on rotation; blanking the message again here
		// would clobber a working message another extension set for its run.
		ctx.ui.setWorkingIndicator({
			frames: buildFrames(verb, paletteFor(ctx.ui.theme)),
			intervalMs: FRAME_INTERVAL_MS,
		});
	};

	const apply = (ctx: ExtensionContext): void => {
		stopRotating();
		if (!ctx.hasUI) {
			return;
		}
		if (!enabled) {
			ctx.ui.setWorkingMessage();
			ctx.ui.setWorkingIndicator();
			return;
		}
		activeCtx = ctx;
		order = shuffle(VERBS);
		next = 0;
		ctx.ui.setWorkingMessage("");
		paintNext(ctx);
		rotator = setInterval(() => {
			if (activeCtx) {
				paintNext(activeCtx);
			}
		}, VERB_INTERVAL_MS);
		// Never hold the process open on the rotation timer alone.
		rotator.unref?.();
	};

	pi.on("session_start", (_event, ctx) => {
		apply(ctx);
	});

	pi.on("session_shutdown", () => {
		stopRotating();
		activeCtx = undefined;
	});

	pi.registerCommand(COMMAND_NAME, {
		description: "Rotate quirky verbs on the working line; on|off toggles",
		handler: async (args: string, ctx: ExtensionCommandContext) => {
			const sub = args.trim().toLowerCase();
			if (sub !== "" && sub !== "on" && sub !== "off") {
				ctx.ui.notify("Usage: /working-words [on|off]", "error");
				return;
			}
			enabled = sub === "" ? !enabled : sub === "on";
			apply(ctx);
			ctx.ui.notify(
				enabled ? "Working words on" : "Working words off",
				"info"
			);
		},
	});
}
