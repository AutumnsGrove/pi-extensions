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
	facts: {
		toolCalls: number;
		errored: boolean;
		aborted: boolean;
		prompted: boolean;
		released: boolean;
		releaseReason?: string;
		lastText?: string;
		wake?: PrWakePayload;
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
}

export interface Bucket {
	rows: number;
	agreed: number;
}

export interface BenchReport {
	results: CaseResult[];
	/** Turns the extension bannered: the disagreements here are what the user hears. */
	banner: Bucket;
	/** The spot-check of turns it stayed silent on. */
	quiet: Bucket;
	/** Bannered when the label says quiet. */
	noise: CaseResult[];
	/** Quiet when the label says the turn needed the user. */
	missed: CaseResult[];
	/** The cascade reached the model and the fixture has no recorded answer. */
	unreplayable: CaseResult[];
}

const QUIET = new Set<AttentionState>(["waiting", "idle"]);

export function toFacts(bench: BenchCase["facts"]): TurnFacts {
	return {
		...(bench.wake ? { wake: { payload: bench.wake, receivedAt: 0 } } : {}),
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
	const settled = results.filter(
		(result): result is CaseResult & { actual: AttentionState } => result.actual !== undefined,
	);
	const bucket = (list: CaseResult[]): Bucket => ({
		rows: rows(list),
		agreed: rows(list.filter((result) => result.actual === result.expected)),
	});
	const banner = bucket(results.filter((result) => !QUIET.has(result.recorded)));
	const quiet = bucket(results.filter((result) => QUIET.has(result.recorded)));
	return {
		results,
		banner,
		quiet,
		noise: settled.filter((result) => QUIET.has(result.expected) && !QUIET.has(result.actual)),
		missed: settled.filter((result) => !QUIET.has(result.expected) && QUIET.has(result.actual)),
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
			banners: report.results.filter((result) => result.actual !== undefined && !QUIET.has(result.actual))
				.reduce((total, result) => total + result.count, 0),
			agreed: report.banner.agreed + report.quiet.agreed,
			noise: rows(report.noise),
		};
	});
}

/** One line per case where the cascade disagrees with the label, with its inputs. */
export function describeDisagreements(report: BenchReport): string[] {
	const lines: string[] = [];
	for (const result of [...report.noise, ...report.missed]) {
		const verdict = `expected ${result.expected}, got ${result.actual}`;
		const note = result.note ? ` — ${result.note}` : "";
		lines.push(`${result.id} ×${result.count}: ${verdict} (${result.source})${note}`);
		lines.push(`    ${result.reason}`);
	}
	return lines;
}

export function formatReport(report: BenchReport): string {
	const percent = (part: number, whole: number): string =>
		whole === 0 ? "n/a" : `${((part / whole) * 100).toFixed(0)}%`;
	const noise = rows(report.noise);
	const missed = rows(report.missed);
	const lines = [
		`banner cases  ${report.banner.agreed}/${report.banner.rows} agree · ${noise} bannered with nothing to do (${percent(noise, report.banner.rows)})`,
		`quiet cases   ${report.quiet.agreed}/${report.quiet.rows} agree · ${missed} stayed quiet when it needed you`,
	];
	if (report.unreplayable.length > 0) {
		lines.push(`not replayable  ${rows(report.unreplayable)} (the model answered, and no answer was recorded)`);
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
	}
	return file;
}
