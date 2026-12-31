import { describe, expect, it } from "vitest";
import {
	buildFrames,
	FRAME_INTERVAL_MS,
	shuffle,
	SPINNER_GLYPHS,
	VERB_INTERVAL_MS,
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
	it("pairs every spinner glyph with the verb and its ellipsis", () => {
		const frames = buildFrames("Cooking", plainPalette, ["a", "b"]);
		expect(frames).toEqual(["a Cooking…", "b Cooking…"]);
	});

	it("colors the glyph and the word separately", () => {
		expect(buildFrames("Cooking", taggedPalette, ["a"])).toEqual([
			"<g>a</g> <w>Cooking…</w>",
		]);
	});

	it("returns no frames without glyphs", () => {
		expect(buildFrames("Cooking", plainPalette, [])).toEqual([]);
	});

	it("uses pi's default spinner by default", () => {
		const frames = buildFrames("Cooking", plainPalette);
		expect(frames).toHaveLength(SPINNER_GLYPHS.length);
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
	it("keeps each verb up long enough to read", () => {
		expect(VERB_INTERVAL_MS).toBe(15_000);
		expect(FRAME_INTERVAL_MS).toBe(80);
	});
});
