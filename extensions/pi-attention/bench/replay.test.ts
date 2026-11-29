import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_CONFIG } from "../config.ts";
import type { AttentionState } from "../types.ts";
import type { BenchCase } from "./replay.ts";
import {
	describeDisagreements,
	formatReport,
	parseBench,
	replayCase,
	runBench,
	sweepThresholds,
} from "./replay.ts";

const here = dirname(fileURLToPath(import.meta.url));
const file = parseBench(JSON.parse(readFileSync(join(here, "cases.json"), "utf8")));

const benchCase = (over: Partial<BenchCase> & Pick<BenchCase, "facts">): BenchCase => ({
	id: "synthetic",
	recorded: "needs_you",
	expected: "needs_you",
	count: 1,
	...over,
});

const wake = (informational: boolean) => ({
	owner: "AutumnsGrove",
	repo: "pi-extensions",
	pullNumber: 1,
	eventTypes: ["check.completed"],
	informational,
	summary: "check \"test\" finished: success",
});

describe("the fixture", () => {
	it("replays every case, or says why it cannot", () => {
		const report = runBench(file.cases, DEFAULT_CONFIG);
		// A case that cannot replay must be one whose wake the current classifier
		// now counts as silent: the cascade asks the model, and the log has no
		// answer for a shape it never asked about. Anything else is a fixture gap.
		const unexplained = report.unreplayable.filter(
			(result) =>
				file.cases.find((bench) => bench.id === result.id)?.facts.wake?.informationalNow === undefined,
		);
		expect(unexplained.map((result) => result.id)).toEqual([]);
	});

	it("carries both buckets, so neither side can be quietly dropped", () => {
		expect(file.cases.some((bench) => bench.recorded === "needs_you")).toBe(true);
		expect(file.cases.some((bench) => bench.recorded === "ready")).toBe(true);
		expect(file.cases.some((bench) => bench.recorded === "waiting")).toBe(true);
		expect(file.cases.some((bench) => bench.answers !== undefined)).toBe(true);
	});

	it("never goes quiet on a turn labelled as needing you", () => {
		// The expensive mistake. A noisy banner is a nuisance; silence about a
		// failure or an open question is the one thing this extension must not do.
		const report = runBench(file.cases, DEFAULT_CONFIG);
		expect(report.missed.map((result) => `${result.id} → ${result.actual}`)).toEqual([]);
	});
});

describe("replayCase", () => {
	it("banners the moment a prompt opens, whatever the wake said", () => {
		const result = replayCase(
			benchCase({
				facts: {
					toolCalls: 3,
					errored: false,
					aborted: false,
					prompted: true,
					released: false,
					wake: wake(true),
				},
			}),
			DEFAULT_CONFIG,
		);
		expect(result.actual).toBe("needs_you");
		expect(result.source).toBe("signal");
	});

	it("banners a failed run, even with a passing batch", () => {
		const result = replayCase(
			benchCase({
				facts: {
					toolCalls: 0,
					errored: true,
					aborted: false,
					prompted: false,
					released: false,
					wake: wake(true),
				},
			}),
			DEFAULT_CONFIG,
		);
		expect(result.actual).toBe("needs_you");
	});

	it("banners a done release", () => {
		const result = replayCase(
			benchCase({
				expected: "ready",
				facts: {
					toolCalls: 1,
					errored: false,
					aborted: false,
					prompted: false,
					released: true,
					releaseReason: "green on abc1234",
				},
			}),
			DEFAULT_CONFIG,
		);
		expect(result.actual).toBe("ready");
	});

	it("takes the recorded answer when the rules defer to the model", () => {
		const result = replayCase(
			benchCase({
				expected: "waiting",
				facts: {
					toolCalls: 4,
					errored: false,
					aborted: false,
					prompted: false,
					released: false,
					wake: wake(true),
				},
				answers: {
					needs_you: { type: "bool", probability: 0.05 },
					outcome: {
						type: "choice",
						choice: "nothing_to_do",
						probabilities: { nothing_to_do: 0.95, reported: 0.04, blocked: 0.01 },
						confidence: 0.95,
					},
				},
			}),
			DEFAULT_CONFIG,
		);
		expect(result.actual).toBe("waiting");
		expect(result.source).toBe("model");
	});

	it("reports a case it cannot replay instead of counting it as agreement", () => {
		const result = replayCase(
			benchCase({
				facts: {
					toolCalls: 4,
					errored: false,
					aborted: false,
					prompted: false,
					released: false,
					wake: wake(true),
				},
			}),
			DEFAULT_CONFIG,
		);
		expect(result.actual).toBeUndefined();
		expect(result.source).toBe("none");
	});
});

describe("the report", () => {
	it("separates the buckets and weights them by how often each case happened", () => {
		const report = runBench(file.cases, DEFAULT_CONFIG);
		expect(report.banner.rows).toBeGreaterThan(0);
		expect(report.quiet.rows).toBeGreaterThan(0);
		const historical = report.historical.reduce((total, result) => total + result.count, 0);
		const notReplayable = report.unreplayable.reduce((total, result) => total + result.count, 0);
		expect(report.banner.rows + report.quiet.rows + historical + notReplayable).toBe(
			file.cases.reduce((total, bench) => total + bench.count, 0),
		);
		expect(formatReport(report)).toContain("banner cases");
	});

	it("keeps each rate inside its own bucket, so no candidate can print over 100%", () => {
		// A quiet-recorded case that a candidate banner is a new error, not a hole
		// in the banner denominator: the two buckets never share a rate.
		const cases: BenchCase[] = [
			benchCase({
				recorded: "needs_you",
				expected: "needs_you",
				facts: {
					toolCalls: 0,
					errored: true,
					aborted: false,
					prompted: false,
					released: false,
				},
			}),
			benchCase({
				recorded: "waiting",
				expected: "waiting",
				count: 5,
				facts: {
					toolCalls: 0,
					errored: true,
					aborted: false,
					prompted: false,
					released: false,
				},
			}),
		];
		const report = runBench(cases, DEFAULT_CONFIG);
		expect(report.banner).toEqual({ rows: 1, agreed: 1 });
		expect(report.quiet).toEqual({ rows: 5, agreed: 0 });
		expect(report.noise).toEqual([]);
		expect(report.woken.map((result) => result.id)).toEqual(["synthetic"]);
		const text = formatReport(report);
		expect(text).toContain("0 bannered with nothing to do (0%)");
		expect(text).toContain("5 of them bannered (100%)");
	});

	it("replays a historical case without scoring it", () => {
		const cases: BenchCase[] = [
			benchCase({
				historical: "a head move is no longer delivered",
				recorded: "needs_you",
				expected: "waiting",
				count: 3,
				facts: {
					toolCalls: 0,
					errored: false,
					aborted: false,
					prompted: false,
					released: false,
					wake: { ...wake(false), eventTypes: ["head.updated"], summary: "new commits" },
				},
			}),
		];
		const report = runBench(cases, DEFAULT_CONFIG);
		expect(report.results[0]?.actual).toBe("needs_you");
		expect(report.banner).toEqual({ rows: 0, agreed: 0 });
		expect(report.noise).toEqual([]);
		expect(report.historical).toHaveLength(1);
		expect(formatReport(report)).toContain("3 replayed but not scored");
	});

	it("prints every disagreement with the reason it disagreed", () => {
		const report = runBench(file.cases, DEFAULT_CONFIG);
		const lines = describeDisagreements(report);
		const disagreements = report.noise.length + report.woken.length + report.missed.length;
		expect(lines).toHaveLength(disagreements * 2);
		for (const line of lines.filter((_, index) => index % 2 === 1)) {
			expect(line.startsWith("    ")).toBe(true);
		}
	});

	it("cannot banner more by believing nothing_to_do sooner", () => {
		// Only the answers move with a threshold, and a lower bar for silence can
		// only ever remove banners.
		const [strict, lenient] = sweepThresholds(file.cases, DEFAULT_CONFIG, [
			{ needsYouAt: 0.5, nothingToDoAt: 0.85 },
			{ needsYouAt: 0.5, nothingToDoAt: 0.5 },
		]);
		expect(strict).toBeDefined();
		expect(lenient).toBeDefined();
		if (!strict || !lenient) return;
		expect(lenient.banners).toBeLessThanOrEqual(strict.banners);
		expect(lenient.noise).toBeLessThanOrEqual(strict.noise);
	});
});

describe("parseBench", () => {
	const cases = (over: Record<string, unknown>[]) => ({ cases: over });
	const valid = {
		id: "one",
		recorded: "needs_you" as AttentionState,
		expected: "needs_you" as AttentionState,
		count: 1,
		facts: { toolCalls: 0, errored: false, aborted: false, prompted: false, released: false },
	};

	it("rejects a fixture that is not a list", () => {
		expect(() => parseBench({})).toThrow(/expected \{ cases/);
	});

	it("rejects a case with no id", () => {
		expect(() => parseBench(cases([{ ...valid, id: "" }]))).toThrow(/no id/);
	});

	it("rejects a duplicate id", () => {
		expect(() => parseBench(cases([valid, valid]))).toThrow(/not unique/);
	});

	it("rejects an unknown state", () => {
		expect(() => parseBench(cases([{ ...valid, expected: "bored" }]))).toThrow(/expected "bored"/);
	});

	it("rejects a case with no weight", () => {
		expect(() => parseBench(cases([{ ...valid, count: 0 }]))).toThrow(/positive count/);
	});

	it("accepts a well-formed case", () => {
		expect(parseBench(cases([valid])).cases).toHaveLength(1);
	});
});
