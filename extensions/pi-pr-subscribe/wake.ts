/**
 * What a delivery means to the rest of the system.
 *
 * `pi-pr-subscribe` is the only place that knows whether a batch needs the
 * agent, and nothing outside it can see that: batches are custom messages, not
 * user input, so `UserPromptSubmit` never fires for them. A delivery therefore
 * publishes a `PrWake` hook event, and a deliberate done release publishes
 * `PrReadyToMerge`.
 *
 * `informational` is the one judgement here: does anything in the batch ask a
 * person to act? Passing checks, an all-green settle, a bot's comment or
 * review, and a head move do not. A failure, a human comment, a requested-
 * changes review, a subscription error, or an expiry does.
 *
 * A merge or a close ends the conversation: it makes the batch informational
 * even when a human comment or a review is in it, because the pull request is
 * over and there is nothing left to look at. A failure or a requested-changes
 * review still wins over it, so a merge cannot bury a red check or a refusal.
 *
 * A head move is not in that list because it is never delivered at all: the
 * agent already knows which commits it pushed, and a push that came from
 * somewhere else still reaches it through the checks that follow, whose verdict
 * names the new SHA. `head.updated` drives the cursor and the widget; it does
 * not wake anything.
 */

import type { PrReadyToMergePayload, PrWakePayload } from "../_shared/hook-events.ts";
import type { PrEvent } from "./diff.ts";
import type { PrRef } from "./ref.ts";

const PASSING_CONCLUSIONS = new Set(["success", "neutral", "skipped"]);

/** A merge or a close: the pull request is over, whatever else the batch holds. */
const TERMINAL = new Set(["pr.merged", "pr.closed"]);

/** A watch that broke, or one that gave up. Neither is silent. */
const BROKEN = new Set(["subscription.error", "subscription.expired"]);

const changesRequested = (state: string): boolean =>
	state.toLowerCase().replace(/[^a-z]/g, "") === "changesrequested";

/**
 * What in a batch asks a person to act, even next to a merge or a bot comment.
 * These are checked first, so a terminal event cannot bury one.
 */
function asksForYou(event: PrEvent): boolean {
	switch (event.type) {
		case "check.completed":
			return !PASSING_CONCLUSIONS.has(event.conclusion);
		case "checks.settled":
			return event.state !== "success" || event.failed.length > 0;
		case "review.submitted":
			return changesRequested(event.review.state);
		default:
			return BROKEN.has(event.type);
	}
}

/**
 * A batch is informational when nothing in it asks a person to act: passing
 * checks, an all-green settle, a bot's comment or review, a head move, or a
 * merge or close. A human comment, a failure, a requested-changes review, or a
 * broken watch is not — except that a merge or close supersedes a comment or
 * review, while a failure or a requested-changes review supersedes the merge.
 */
export function isInformational(events: PrEvent[]): boolean {
	if (events.length === 0) return false;
	if (events.some(asksForYou)) return false;
	// The pull request is over, and the agent is the one that ended it. A comment
	// or review in the same batch is history now, not a question — a banner about
	// it would ask for a look at something that no longer exists.
	if (events.some((event) => TERMINAL.has(event.type))) return true;
	return events.every((event) => {
		switch (event.type) {
			case "comment.created":
				return event.comment.bot;
			case "review.submitted":
				return event.review.bot;
			case "check.completed":
			case "checks.settled":
			case "head.updated":
				return true;
			default:
				return false;
		}
	});
}

/** The distinct event types in a batch, in delivery order. */
export function wakeEventTypes(events: PrEvent[]): string[] {
	return [...new Set(events.map((event) => event.type))];
}

const shortSha = (sha: string): string => (sha.length > 7 ? sha.slice(0, 7) : sha);

/** One compact line per event, for a classifier or a log. Not user-facing prose. */
function describe(event: PrEvent): string {
	switch (event.type) {
		case "check.completed":
			return `check "${event.name}" finished: ${event.conclusion}`;
		case "checks.settled": {
			const failed = event.failed.length > 0 ? `, failed: ${event.failed.join(", ")}` : "";
			return `checks settled on ${shortSha(event.headSha)}: ${event.state} (${event.total} total${failed})`;
		}
		case "review.submitted":
			return `review ${event.review.state.toLowerCase()} by ${event.review.author ?? "someone"}`;
		case "comment.created":
			return `${event.comment.kind === "review" ? "inline comment" : "comment"} by ${event.comment.author ?? "someone"}`;
		case "head.updated":
			return `new commits, head ${shortSha(event.to)}`;
		case "pr.merged":
			return "pull request merged";
		case "pr.closed":
			return "pull request closed without merging";
		case "subscription.error":
			return `poller error (${event.kind}): ${event.message}`;
		case "subscription.expired":
			return `watch expired after ${Math.round(event.quietMs / 60_000)} minutes of quiet`;
	}
}

export const MAX_SUMMARY = 800;

/** A short description of the batch, capped so a noisy PR cannot bloat a hook payload. */
export function wakeSummary(events: PrEvent[]): string {
	const lines = events.map((event) => describe(event));
	const text = lines.join("; ");
	return text.length > MAX_SUMMARY ? `${text.slice(0, MAX_SUMMARY - 1)}…` : text;
}

export function wakePayload(ref: PrRef, events: PrEvent[]): PrWakePayload {
	return {
		owner: ref.owner,
		repo: ref.repo,
		pullNumber: ref.number,
		eventTypes: wakeEventTypes(events),
		informational: isInformational(events),
		summary: wakeSummary(events),
	};
}

export function readyToMergePayload(ref: PrRef, reason?: string): PrReadyToMergePayload {
	return {
		owner: ref.owner,
		repo: ref.repo,
		pullNumber: ref.number,
		...(reason ? { reason } : {}),
	};
}
