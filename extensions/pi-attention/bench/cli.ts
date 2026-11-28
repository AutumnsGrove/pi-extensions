#!/usr/bin/env node
/**
 * Score the current cascade against the recorded, labelled cases.
 *
 *   node extensions/pi-attention/bench/cli.ts
 *   node extensions/pi-attention/bench/cli.ts --all      # every case, not just disagreements
 *
 * Run through `pnpm attention:bench`. The report is a measurement, not a gate:
 * it exits 0 whatever it finds, so it can be run while tuning.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_CONFIG } from "../config.ts";
import {
	describeDisagreements,
	formatReport,
	parseBench,
	runBench,
	sweepThresholds,
} from "./replay.ts";

const here = dirname(fileURLToPath(import.meta.url));

function main(): void {
	const all = process.argv.slice(2).includes("--all");
	const parsed = parseBench(JSON.parse(readFileSync(join(here, "cases.json"), "utf8")));
	const report = runBench(parsed.cases, DEFAULT_CONFIG);

	console.log(
		`attention bench · needsYouAt ${DEFAULT_CONFIG.needsYouAt} · nothingToDoAt ${DEFAULT_CONFIG.nothingToDoAt}`,
	);
	console.log(formatReport(report));

	const disagreements = describeDisagreements(report);
	if (disagreements.length > 0) {
		console.log("\nDisagreements");
		for (const line of disagreements) console.log(line);
	}

	if (all) {
		console.log("\nEvery case");
		for (const result of report.results) {
			const mark = result.actual === result.expected ? "ok  " : "DIFF";
			console.log(
				`${mark} ${result.id} ×${result.count} expected ${result.expected} got ${result.actual ?? "?"}`,
			);
		}
	}

	console.log("\nThreshold sweep (the cases the model answered)");
	for (const sweep of sweepThresholds(parsed.cases, DEFAULT_CONFIG)) {
		console.log(
			`  needsYouAt ${sweep.needsYouAt} · nothingToDoAt ${sweep.nothingToDoAt} → banners ${sweep.banners}, agreed ${sweep.agreed}, noise ${sweep.noise}`,
		);
	}
}

main();
