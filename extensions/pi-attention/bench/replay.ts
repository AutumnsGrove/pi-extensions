/**
 * The offline bench: replay recorded turns through the cascade and score it.
 *
 * `cases.json` holds real turns taken from `~/.pi/agent/attention.jsonl`, each
 * with the state a person reading it thinks it should have had. Every case
 * carries the compact inputs the extension logged, and the decision model's
 * recorded answers when the live cascade reached the model, so a replay costs
 * nothing and never waits on a provider.
 *
 * Two buckets, reported apart because they measure different things:
 *
 * - **banner cases** are turns the extension did banner (`needs_you`, `ready`).
 *   Each one is a chance to be right or wrong about interrupting somebody, so
 *   the disagreement rate here is the number that matters.
 * - **quiet cases** are a spot-check of turns it did not banner. They are a
 *   sample of the shapes it stayed silent on, not the whole population: they
 *   exist to catch a candidate that goes quiet too often, not to inflate the
 *   agreement figure.
 *
 * The prompt signal is applied before the cascade here because that is what the
 * extension publishes at a prompt: `AttentionChanged` fires from
 * `ui_prompt_start`, not from the settle that follows the answer.
 */

import type { ClassifierAnswer } from "@earendil-works/pi-ai";
import type { AttentionConfig, AttentionState, TurnFacts } from "../types.ts";
import type { PrWakePayload } from "../../_shared/hook-events.ts";
import { decideRules } from "../state.ts";
import { interpretAttention } from "../model.ts";

/** One recorded turn, trimmed to what a replay needs. */
export interface BenchCase {
	id: string;
	/** The state the extension published for this turn. */
	recorded: AttentionState;
	/** What a person reading this turn thinks should have happened. */
	expected: AttentionState;
	/** How many rows in the log this case stands for. */
	count: number;
	/** Why this label, when the judgement is not obvious. */
	note?: string;
	/**
	 * The current tree cannot produce this shape any more. The case is kept and
	 * replayed, because the data is real, but it is not scored: a candidate rule
	 * cannot be judged on a delivery that no longer happens.
	 */
	historical?: string;
	facts: {
		toolCalls: number;
		errored: boolean;
		aborted: boolean;
		prompted: boolean;
		released: boolean;
		releaseReason?: string;
		lastText?: string;
		/**
		 * The recorded wake, plus what the current wake classifier makes of it when
		 * the recorded value is out of date. `informational` stays exactly as the
		 * log wrote it, so the provenance is not lost.
		 */
		wake?: PrWakePayload & { informationalNow?: boolean };
	};
	/** The decision model's recorded answer, when the live cascade asked it. */
	answers?: Record<string, ClassifierAnswer>;
}

export interface BenchFile {
	cases: BenchCase[];
}

export interface CaseResult {
	id: string;
	recorded: AttentionState;
	expected: AttentionState;
	/** What the cascade decides now; `undefined` when it cannot be replayed. */
	actual?: AttentionState;
	reason: string;
	source: "rule" | "signal" | "model" | "none";
	count: number;
	note?: string;
	/** Set when the current tree can no longer produce this shape. */
	historical?: string;
}

/**
 * One side of the fixture.
 *
 * The rows are fixed by what was `recorded`, so a candidate rule change cannot
 * move a row into the other bucket and change the denominator it is scored
 * against.
 */
export interface Bucket {
	/** Rows recorded in this bucket, historical ones excluded. */
	rows: number;
	/** Of those, the ones this cascade agrees with. */
	agreed: number;
}

export interface BenchReport {
	results: CaseResult[];
	/** Turns the extension bannered: the disagreements here are what the user hears. */
	banner: Bucket;
	/** The spot-check of turns it stayed silent on. */
	quiet: Bucket;
	/** Rows this cascade banners when the label says nobody is needed. */
	noise: CaseResult[];
	/** Rows this cascade banners although they were recorded quiet, and should stay quiet. */
	woken: CaseResult[];
	/** Quiet when the label says the turn needed the user. */
	missed: CaseResult[];
	/** Not scored, because the current tree cannot produce the shape. */
	historical: CaseResult[];
	/** The cascade reached the model and the fixture has no recorded answer. */
	unreplayable: CaseResult[];
}

const QUIET = new Set<AttentionState>(["waiting", "idle"]);

export function toFacts(bench: BenchCase["facts"]): TurnFacts {
	return {
		...(bench.wake
			? {
					wake: {
						payload: {
							...bench.wake,
							informational: bench.wake.informationalNow ?? bench.wake.informational,
						},
						receivedAt: 0,
					},
				}
			: {}),
		toolCalls: bench.toolCalls,
		...(bench.lastText ? { lastText: bench.lastText } : {}),
		released: bench.released,
		...(bench.releaseReason ? { releaseReason: bench.releaseReason } : {}),
		prompted: bench.prompted,
		aborted: bench.aborted,
		errored: bench.errored,
	};
}

/** Replay one case through the rules, then the model's recorded answers. */
export function replayCase(bench: BenchCase, config: AttentionConfig): CaseResult {
	const base = {
		id: bench.id,
		recorded: bench.recorded,
		expected: bench.expected,
		count: bench.count,
		...(bench.note ? { note: bench.note } : {}),
		...(bench.historical ? { historical: bench.historical } : {}),
	};
	const facts = toFacts(bench.facts);

	// A prompt is published the moment it opens and is the state until answered.
	if (facts.prompted) {
		return { ...base, actual: "needs_you", reason: "a prompt is open", source: "signal" };
	}

	const rules = decideRules(facts);
	if (rules.kind === "decided") {
		return {
			...base,
			actual: rules.update.state,
			reason: rules.update.reason,
			source: rules.update.source,
		};
	}

	if (!bench.answers) {
		return { ...base, reason: rules.reason, source: "none" };
	}
	const interpreted = interpretAttention(bench.answers, config, "recorded", 0);
	if (!interpreted) {
		return {
			...base,
			actual: "needs_you",
			reason: "the model omitted an answer",
			source: "model",
		};
	}
	return {
		...base,
		actual: interpreted.update.state,
		reason: interpreted.update.reason,
		source: "model",
	};
}

const rows = (list: CaseResult[]): number => list.reduce((total, result) => total + result.count, 0);

export function runBench(cases: BenchCase[], config: AttentionConfig): BenchReport {
	const results = cases.map((bench) => replayCase(bench, config));
	const replayable = results.filter((result) => result.actual !== undefined);
	const scored = replayable.filter((result) => result.historical === undefined);
	const bannersNow = (result: CaseResult): boolean =>
		result.actual !== undefined && !QUIET.has(result.actual);
	const wantedQuiet = (result: CaseResult): boolean => QUIET.has(result.expected);
	const inBucket = (banner: boolean): CaseResult[] =>
		scored.filter((result) => !QUIET.has(result.recorded) === banner);
	const bucket = (banner: boolean): Bucket => {
		const list = inBucket(banner);
		return {
			rows: rows(list),
			agreed: rows(list.filter((result) => result.actual === result.expected)),
		};
	};
	return {
		results,
		banner: bucket(true),
		quiet: bucket(false),
		// Both are a banner nobody needed; they are reported apart because the
		// denominator each one belongs to is different.
		noise: inBucket(true).filter((result) => wantedQuiet(result) && bannersNow(result)),
		woken: inBucket(false).filter((result) => wantedQuiet(result) && bannersNow(result)),
		missed: scored.filter((result) => !wantedQuiet(result) && !bannersNow(result)),
		historical: replayable.filter((result) => result.historical !== undefined),
		unreplayable: results.filter((result) => result.actual === undefined),
	};
}

export interface ThresholdSweep {
	needsYouAt: number;
	nothingToDoAt: number;
	/** Weighted banners the recorded answers produce under these thresholds. */
	banners: number;
	agreed: number;
	noise: number;
}

const isHistorical = (result: CaseResult): boolean => result.historical !== undefined;

export const DEFAULT_CANDIDATES = [
	{ needsYouAt: 0.5, nothingToDoAt: 0.85 },
	{ needsYouAt: 0.5, nothingToDoAt: 0.7 },
	{ needsYouAt: 0.5, nothingToDoAt: 0.5 },
	{ needsYouAt: 0.7, nothingToDoAt: 0.7 },
	{ needsYouAt: 0.7, nothingToDoAt: 0.5 },
];

/**
 * How the model's recorded answers land under other thresholds.
 *
 * Only cases where the model answered can move, so a sweep cannot rescue or
 * spoil a rule: it says what the two numbers are worth, and nothing more.
 */
export function sweepThresholds(
	cases: BenchCase[],
	base: AttentionConfig,
	candidates: Pick<AttentionConfig, "needsYouAt" | "nothingToDoAt">[] = DEFAULT_CANDIDATES,
): ThresholdSweep[] {
	return candidates.map((candidate) => {
		const report = runBench(cases, { ...base, ...candidate });
		return {
			...candidate,
			// Over actuals on purpose: what a candidate banners is the question here,
			// not what it disagrees with.
			banners: report.results
				.filter((result) => result.actual !== undefined && !isHistorical(result) && !QUIET.has(result.actual))
				.reduce((total, result) => total + result.count, 0),
			agreed: report.banner.agreed + report.quiet.agreed,
			noise: rows(report.noise) + rows(report.woken),
		};
	});
}

/** One line per case where the cascade disagrees with the label, with its inputs. */
export function describeDisagreements(report: BenchReport): string[] {
	const lines: string[] = [];
	for (const result of [...report.noise, ...report.woken, ...report.missed]) {
		const verdict = `expected ${result.expected}, got ${result.actual}`;
		const note = result.note ? ` — ${result.note}` : "";
		lines.push(`${result.id} ×${result.count}: ${verdict} (${result.source})${note}`);
		lines.push(`    ${result.reason}`);
	}
	return lines;
}

export function formatReport(report: BenchReport): string {
	// Each rate is divided by the bucket it was counted in, so a candidate cannot
	// push it past 100% by moving a row between buckets.
	const percent = (part: number, whole: number): string =>
		whole === 0 ? "n/a" : `${((part / whole) * 100).toFixed(0)}%`;
	const noise = rows(report.noise);
	const woken = rows(report.woken);
	const missed = rows(report.missed);
	const lines = [
		`banner cases  ${report.banner.agreed}/${report.banner.rows} agree · ${noise} bannered with nothing to do (${percent(noise, report.banner.rows)})`,
		`quiet cases   ${report.quiet.agreed}/${report.quiet.rows} agree · ${woken} of them bannered (${percent(woken, report.quiet.rows)}) · ${missed} stayed quiet when it needed you`,
	];
	if (report.historical.length > 0) {
		// Two shapes can be historical at once, and the first reason used to stand
		// for all of them. Name each one with the rows it accounts for.
		const reasons = new Map<string, number>();
		for (const result of report.historical) {
			const reason = result.historical ?? "the shape cannot happen any more";
			reasons.set(reason, (reasons.get(reason) ?? 0) + result.count);
		}
		lines.push(`historical     ${rows(report.historical)} replayed but not scored:`);
		for (const [reason, count] of reasons) lines.push(`               ${count} ${reason}`);
	}
	if (report.unreplayable.length > 0) {
		lines.push(
			`not replayable  ${rows(report.unreplayable)} (the cascade now asks the model, and no answer was recorded)`,
		);
	}
	return lines.join("\n");
}

/** Parse the fixture, rejecting anything that would silently score as a pass. */
export function parseBench(value: unknown): BenchFile {
	const file = value as BenchFile;
	if (!file || !Array.isArray(file.cases)) throw new Error("cases.json: expected { cases: [...] }");
	const states = new Set<AttentionState>(["working", "needs_you", "waiting", "ready", "idle"]);
	const ids = new Set<string>();
	for (const bench of file.cases) {
		if (typeof bench.id !== "string" || bench.id === "") {
			throw new Error("cases.json: a case has no id");
		}
		if (ids.has(bench.id)) throw new Error(`cases.json: ${bench.id} is not unique`);
		ids.add(bench.id);
		for (const field of ["recorded", "expected"] as const) {
			if (!states.has(bench[field])) {
				throw new Error(`cases.json: ${bench.id} has ${field} "${String(bench[field])}"`);
			}
		}
		if (typeof bench.count !== "number" || bench.count < 1) {
			throw new Error(`cases.json: ${bench.id} needs a positive count`);
		}
		if (!bench.facts || typeof bench.facts.toolCalls !== "number") {
			throw new Error(`cases.json: ${bench.id} has no facts`);
		}
		if (bench.historical !== undefined && typeof bench.historical !== "string") {
			throw new Error(`cases.json: ${bench.id} has a historical note that is not a string`);
		}
		if (bench.facts.wake?.informationalNow !== undefined && typeof bench.facts.wake.informationalNow !== "boolean") {
			throw new Error(`cases.json: ${bench.id} has a reclassification that is not a boolean`);
		}
	}
	return file;
}
