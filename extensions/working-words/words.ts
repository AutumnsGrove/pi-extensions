/**
 * Pure helpers for the `working-words` extension: turn a list of verbs into the
 * frame list pi's working indicator animates through.
 *
 * Pi draws the working row as `<indicator frame> <working message>`. The frame
 * advances every `intervalMs`, so a frame can be a whole phrase rather than
 * just a spinner glyph. This extension blanks the message and gives the
 * indicator frames that pair a spinner glyph with a rotating verb:
 *
 *   ⠋ Cooking…   ⠹ Fuzzing…   ⠇ Percolating…
 *
 * Each verb holds for `SPIN_CYCLES_PER_VERB` full turns of the spinner, so the
 * glyph keeps moving at a comfortable rate while the word stays readable.
 *
 * Kept free of pi imports so it can be unit-tested directly.
 */

/** The braille spinner pi draws by default. */
export const SPINNER_GLYPHS = [
	"⠋",
	"⠙",
	"⠹",
	"⠸",
	"⠼",
	"⠴",
	"⠦",
	"⠧",
	"⠇",
	"⠏",
] as const;

/**
 * Claude Code's default spinner verbs (its `src/constants/spinnerVerbs.ts`
 * as of v2.1.88), plus `Fuzzing`. Kept as bare words; the ellipsis is appended
 * when building frames, matching how Claude Code renders `verb + '…'`.
 */
export const VERBS = [
	"Accomplishing",
	"Actioning",
	"Actualizing",
	"Architecting",
	"Baking",
	"Beaming",
	"Beboppin'",
	"Befuddling",
	"Billowing",
	"Blanching",
	"Bloviating",
	"Boogieing",
	"Boondoggling",
	"Booping",
	"Bootstrapping",
	"Brewing",
	"Bunning",
	"Burrowing",
	"Calculating",
	"Canoodling",
	"Caramelizing",
	"Cascading",
	"Catapulting",
	"Cerebrating",
	"Channeling",
	"Channelling",
	"Choreographing",
	"Churning",
	"Clauding",
	"Coalescing",
	"Cogitating",
	"Combobulating",
	"Composing",
	"Computing",
	"Concocting",
	"Considering",
	"Contemplating",
	"Cooking",
	"Crafting",
	"Creating",
	"Crunching",
	"Crystallizing",
	"Cultivating",
	"Deciphering",
	"Deliberating",
	"Determining",
	"Dilly-dallying",
	"Discombobulating",
	"Doing",
	"Doodling",
	"Drizzling",
	"Ebbing",
	"Effecting",
	"Elucidating",
	"Embellishing",
	"Enchanting",
	"Envisioning",
	"Evaporating",
	"Fermenting",
	"Fiddle-faddling",
	"Finagling",
	"Flambéing",
	"Flibbertigibbeting",
	"Flowing",
	"Flummoxing",
	"Fluttering",
	"Forging",
	"Forming",
	"Frolicking",
	"Frosting",
	"Fuzzing",
	"Gallivanting",
	"Galloping",
	"Garnishing",
	"Generating",
	"Gesticulating",
	"Germinating",
	"Gitifying",
	"Grooving",
	"Gusting",
	"Harmonizing",
	"Hashing",
	"Hatching",
	"Herding",
	"Honking",
	"Hullaballooing",
	"Hyperspacing",
	"Ideating",
	"Imagining",
	"Improvising",
	"Incubating",
	"Inferring",
	"Infusing",
	"Ionizing",
	"Jitterbugging",
	"Julienning",
	"Kneading",
	"Leavening",
	"Levitating",
	"Lollygagging",
	"Manifesting",
	"Marinating",
	"Meandering",
	"Metamorphosing",
	"Misting",
	"Moonwalking",
	"Moseying",
	"Mulling",
	"Mustering",
	"Musing",
	"Nebulizing",
	"Nesting",
	"Newspapering",
	"Noodling",
	"Nucleating",
	"Orbiting",
	"Orchestrating",
	"Osmosing",
	"Perambulating",
	"Percolating",
	"Perusing",
	"Philosophising",
	"Photosynthesizing",
	"Pollinating",
	"Pondering",
	"Pontificating",
	"Pouncing",
	"Precipitating",
	"Prestidigitating",
	"Processing",
	"Proofing",
	"Propagating",
	"Puttering",
	"Puzzling",
	"Quantumizing",
	"Razzle-dazzling",
	"Razzmatazzing",
	"Recombobulating",
	"Reticulating",
	"Roosting",
	"Ruminating",
	"Sautéing",
	"Scampering",
	"Schlepping",
	"Scurrying",
	"Seasoning",
	"Shenaniganing",
	"Shimmying",
	"Simmering",
	"Skedaddling",
	"Sketching",
	"Slithering",
	"Smooshing",
	"Sock-hopping",
	"Spelunking",
	"Spinning",
	"Sprouting",
	"Stewing",
	"Sublimating",
	"Swirling",
	"Swooping",
	"Symbioting",
	"Synthesizing",
	"Tempering",
	"Thinking",
	"Thundering",
	"Tinkering",
	"Tomfoolering",
	"Topsy-turvying",
	"Transfiguring",
	"Transmuting",
	"Twisting",
	"Undulating",
	"Unfurling",
	"Unravelling",
	"Vibing",
	"Waddling",
	"Wandering",
	"Warping",
	"Whatchamacalliting",
	"Whirlpooling",
	"Whirring",
	"Whisking",
	"Wibbling",
	"Working",
	"Wrangling",
	"Zesting",
	"Zigzagging",
] as const;

/**
 * One spinner cycle is 10 glyphs; at 100 ms per frame a cycle lasts a second.
 * Two cycles give each verb about two seconds on screen before it changes.
 */
export const SPIN_CYCLES_PER_VERB = 2;
export const FRAME_INTERVAL_MS = 100;

/** Colors a frame's parts; pi's working indicator renders custom frames verbatim. */
export interface FramePalette {
	glyph(text: string): string;
	word(text: string): string;
}

/**
 * Fisher-Yates shuffle, returning a new array so the verb list can be shuffled
 * per session without mutating the shared constant.
 */
export function shuffle<T>(
	items: readonly T[],
	random: () => number = Math.random
): T[] {
	const result = [...items];
	for (let index = result.length - 1; index > 0; index--) {
		const swap = Math.floor(random() * (index + 1));
		const current = result[index] as T;
		result[index] = result[swap] as T;
		result[swap] = current;
	}
	return result;
}

/**
 * Build the indicator frames: for each verb, a run of spinner glyphs paired
 * with the colored verb and its ellipsis, repeated for whole spin cycles.
 */
export function buildFrames(
	verbs: readonly string[],
	palette: FramePalette,
	glyphs: readonly string[] = SPINNER_GLYPHS,
	cyclesPerVerb: number = SPIN_CYCLES_PER_VERB
): string[] {
	const frames: string[] = [];
	if (glyphs.length === 0 || cyclesPerVerb <= 0) {
		return frames;
	}
	for (const verb of verbs) {
		const word = palette.word(`${verb}…`);
		for (let cycle = 0; cycle < cyclesPerVerb; cycle++) {
			for (const glyph of glyphs) {
				frames.push(`${palette.glyph(glyph)} ${word}`);
			}
		}
	}
	return frames;
}
