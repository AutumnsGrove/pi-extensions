import { describe, expect, it } from "vitest";
import {
	buildFrames,
	FRAME_INTERVAL_MS,
	shuffle,
	SPIN_CYCLES_PER_VERB,
	SPINNER_GLYPHS,
	VERBS,
} from "./words.ts";

const plainPalette = {
	glyph: (text: string) => text,
	word: (text: string) => text,
};

const taggedPalette = {
	glyph: (text: string) => `<g>${text}</g>`,
	word: (text: string) => `<w>${text}</w>`,
};

describe("buildFrames", () => {
	it("pairs each glyph with the current verb and its ellipsis", () => {
		expect(buildFrames(["Cooking"], plainPalette, ["a", "b"], 1)).toEqual([
			"a Cooking…",
			"b Cooking…",
		]);
	});

	it("holds a verb for whole spinner cycles before moving on", () => {
		expect(
			buildFrames(["Cooking", "Fuzzing"], plainPalette, ["a", "b"], 2)
		).toEqual([
			"a Cooking…",
			"b Cooking…",
			"a Cooking…",
			"b Cooking…",
			"a Fuzzing…",
			"b Fuzzing…",
			"a Fuzzing…",
			"b Fuzzing…",
		]);
	});

	it("colors the glyph and the word separately", () => {
		expect(buildFrames(["Cooking"], taggedPalette, ["a"], 1)).toEqual([
			"<g>a</g> <w>Cooking…</w>",
		]);
	});

	it("returns no frames without verbs, glyphs, or cycles", () => {
		expect(buildFrames([], plainPalette)).toEqual([]);
		expect(buildFrames(["Cooking"], plainPalette, [], 2)).toEqual([]);
		expect(buildFrames(["Cooking"], plainPalette, ["a"], 0)).toEqual([]);
	});

	it("builds a frame for every verb using pi's default spinner", () => {
		const frames = buildFrames(["Cooking", "Fuzzing"], plainPalette);
		expect(frames).toHaveLength(
			2 * SPINNER_GLYPHS.length * SPIN_CYCLES_PER_VERB
		);
		expect(frames[0]).toBe(`${SPINNER_GLYPHS[0]} Cooking…`);
	});
});

describe("shuffle", () => {
	it("returns every item exactly once", () => {
		const shuffled = shuffle([1, 2, 3, 4, 5], () => 0.42);
		expect([...shuffled].sort()).toEqual([1, 2, 3, 4, 5]);
	});

	it("does not mutate the original list", () => {
		const original = ["a", "b", "c"];
		shuffle(original, () => 0.5);
		expect(original).toEqual(["a", "b", "c"]);
	});

	it("is deterministic given a random function", () => {
		expect(shuffle(VERBS, () => 0.1)).toEqual(shuffle(VERBS, () => 0.1));
	});

	it("leaves empty and single-item lists alone", () => {
		expect(shuffle([])).toEqual([]);
		expect(shuffle(["only"])).toEqual(["only"]);
	});
});

describe("VERBS", () => {
	it("lists unique single words", () => {
		expect(new Set(VERBS).size).toBe(VERBS.length);
		expect(VERBS.length).toBeGreaterThanOrEqual(100);
		for (const verb of VERBS) {
			// Claude Code's list includes hyphenated, accented, and apostrophe words.
			expect(verb).toMatch(/^[A-Z][\p{L}'-]+$/u);
		}
	});

	it("keeps the favourites she asked for", () => {
		expect(VERBS).toContain("Cooking");
		expect(VERBS).toContain("Fuzzing");
	});
});

describe("timing", () => {
	it("gives each verb at least a second on screen", () => {
		expect(SPIN_CYCLES_PER_VERB * SPINNER_GLYPHS.length * FRAME_INTERVAL_MS).toBeGreaterThanOrEqual(1000);
	});
});
