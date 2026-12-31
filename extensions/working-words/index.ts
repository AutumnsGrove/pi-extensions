/**
 * working-words — replace pi's "Working" row with a rotating cast of verbs.
 *
 * Pi's streaming loader is an indicator frame followed by a working message.
 * The indicator already animates, so the frames themselves can carry the
 * message: blank the working text, then give the indicator a frame list that
 * pairs each spinner glyph with a verb. The result reads
 *
 *   ⠋ Cooking…   ⠹ Fuzzing…   ⠇ Percolating…
 *
 * and changes word every couple of seconds while the spinner keeps turning.
 * The verb order is shuffled per session so two open pi sessions do not recite
 * the same list in lockstep.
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

	const apply = (ctx: ExtensionContext): void => {
		if (!ctx.hasUI) {
			return;
		}
		if (!enabled) {
			ctx.ui.setWorkingMessage();
			ctx.ui.setWorkingIndicator();
			return;
		}
		ctx.ui.setWorkingMessage("");
		ctx.ui.setWorkingIndicator({
			frames: buildFrames(shuffle(VERBS), paletteFor(ctx.ui.theme)),
			intervalMs: FRAME_INTERVAL_MS,
		});
	};

	pi.on("session_start", (_event, ctx) => {
		apply(ctx);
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
