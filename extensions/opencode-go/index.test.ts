import type { Api, Model, Provider, ProviderStreams } from "@earendil-works/pi-ai";
import { opencodeGoProvider } from "@earendil-works/pi-ai/providers/opencode-go";
import { describe, expect, it } from "vitest";
import {
	buildOpenCodeGoProvider,
	formatStatusMeters,
	providerApis,
	providerClassifiers,
	withSessionId,
} from "./index.ts";
import type { UsageMeter } from "./usage.ts";

const meter = (over: Partial<UsageMeter> & Pick<UsageMeter, "kind" | "short">): UsageMeter => ({
	label: over.short,
	percent: 0,
	usedUsd: 0,
	limitUsd: 0,
	startsAt: null,
	resetsAt: null,
	...over,
});

describe("buildOpenCodeGoProvider", () => {
	it("registers OpenCode Go with built-in models and a provisioning login", () => {
		const provider = buildOpenCodeGoProvider();
		expect(provider.id).toBe("opencode-go");
		expect(provider.name).toBe("OpenCode Go");
		expect(provider.auth.apiKey).toBeDefined();
		expect(typeof provider.auth.apiKey?.login).toBe("function");
		expect(provider.auth.oauth).toBeUndefined();
		expect(provider.getModels().length).toBeGreaterThan(0);
	});

	it("carries an implementation for every api the Go catalog routes to", () => {
		const baseline = (opencodeGoProvider() as Provider).getAllModels?.() ?? [];
		const chat = new Set(
			baseline.filter((model) => model.type !== "classifier").map((model) => model.api),
		);
		const classifiers = new Set(
			baseline.filter((model) => model.type === "classifier").map((model) => model.api),
		);
		// A catalog api with no implementation here fails at dispatch time: the
		// model is listed and every request to it throws. This extension replaces
		// pi's built-in provider, so both maps have to be complete.
		expect(new Set(Object.keys(providerApis))).toEqual(chat);
		expect(new Set(Object.keys(providerClassifiers))).toEqual(classifiers);
	});

	it("keeps Go's decision models callable", () => {
		const provider = buildOpenCodeGoProvider();
		const jev = (provider.getAllModels?.() ?? []).find(
			(model) => model.type === "classifier" && model.id === "jev-1.14",
		);
		expect(jev).toMatchObject({ provider: "opencode-go", api: "typesafe-system-one" });
		// `createProvider` only exposes `classify` when the classifier map has an
		// entry, so this fails if `classifiers: providerClassifiers` is dropped —
		// the exact shape of "listed in the catalog, unusable at dispatch".
		expect(typeof provider.classify).toBe("function");
	});
});

describe("withSessionId", () => {
	type Seen = { sessionId?: string; maxTokens?: number; cacheRetention?: string };

	function recorder(): { seen: Seen[]; streams: ProviderStreams } {
		const seen: Seen[] = [];
		const record = (options?: Seen) => {
			seen.push(options ?? {});
			return undefined;
		};
		const streams = {
			stream: (_model: unknown, _context: unknown, options?: Seen) => record(options),
			streamSimple: (_model: unknown, _context: unknown, options?: Seen) => record(options),
		} as unknown as ProviderStreams;
		return { seen, streams };
	}

	// Go answers 400 MissingSessionID without the header, and pi only sends it
	// when a session id exists, so a caller that passes none must still get one.
	it("invents a session id when the caller passed none", () => {
		const { seen, streams } = recorder();
		withSessionId(streams).streamSimple({} as Model<Api>, {} as never);
		expect(seen[0]?.sessionId).toMatch(
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
		);
	});

	it("keeps the session id the caller did pass", () => {
		const { seen, streams } = recorder();
		withSessionId(streams).stream({} as Model<Api>, {} as never, { sessionId: "session-1" });
		expect(seen[0]?.sessionId).toBe("session-1");
	});

	it("keeps the rest of the caller's options", () => {
		const { seen, streams } = recorder();
		withSessionId(streams).streamSimple({} as Model<Api>, {} as never, {
			maxTokens: 32,
			cacheRetention: "none",
		});
		expect(seen[0]).toMatchObject({ maxTokens: 32, cacheRetention: "none" });
	});
});

describe("formatStatusMeters", () => {
	const now = Date.parse("2026-10-09T10:00:00.000Z");

	it("adds reset countdowns for the 5h and monthly windows", () => {
		const status = formatStatusMeters(
			[
				meter({ kind: "five_hour", short: "5h", percent: 62, resetsAt: "2026-10-09T11:12:00.000Z" }),
				meter({ kind: "calendar_week", short: "wk", percent: 31 }),
				meter({
					kind: "product_period",
					short: "mo",
					percent: 44,
					resetsAt: "2026-10-21T10:00:00.000Z",
				}),
			],
			now
		);
		expect(status).toBe("go 5h 62% (1h 12m) · wk 31% · mo 44% (12d 0h)");
	});

	it("omits countdowns when a reset is unknown", () => {
		expect(
			formatStatusMeters(
				[
					meter({ kind: "five_hour", short: "5h", percent: 10 }),
					meter({ kind: "product_period", short: "mo", percent: 5 }),
				],
				now
			)
		).toBe("go 5h 10% · mo 5%");
	});

	it("returns undefined with no meters", () => {
		expect(formatStatusMeters([], now)).toBeUndefined();
	});
});
