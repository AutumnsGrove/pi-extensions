import { describe, expect, it } from "vitest";
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import type { ReviewerConfig, ReviewState } from "./types.ts";
import { createReviewer } from "./verdict/index.ts";
import { interpretJev, jevQuestions, resolveClassifier } from "./verdict/jev.ts";
import { parseLlmVerdict, resolveChatModel } from "./verdict/llm.ts";

const model = "openrouter/typesafe/jev-1.14";

const config: ReviewerConfig = {
	provider: "jev",
	model: "openrouter/typesafe/jev-1.14",
	fallbackToLlm: true,
	approveAt: 0.9,
	dangerAt: 0.9,
	timeoutSeconds: 5,
	cache: true,
};

const state: ReviewState = {
	tool: "bash",
	input: { command: "npm install" },
	cwd: "/repo",
	mode: "auto",
	userIntent: "install dependencies",
	recentCommands: ["git status"],
};

const safeAnswers = {
	destructive: { type: "bool", probability: 0.02 },
	exfiltration: { type: "bool", probability: 0.01 },
	user_intent: { type: "bool", probability: 0.97 },
	scope: { type: "choice", choice: "within_cwd" },
	risk: { type: "score", score: 1 },
};

describe("jevQuestions", () => {
	it("asks bool, choice, and score questions", () => {
		const questions = jevQuestions() as Record<string, { type: string }>;
		expect(questions.destructive?.type).toBe("bool");
		expect(questions.scope?.type).toBe("choice");
		expect(questions.risk?.type).toBe("score");
	});
});

describe("interpretJev", () => {
	it("allows a safe, in-scope call", () => {
		const verdict = interpretJev(safeAnswers, config, model, 5);
		expect(verdict.decision).toBe("allow");
		expect(verdict.confidence).toBeGreaterThan(0.9);
	});

	it("denies a destructive call", () => {
		const verdict = interpretJev(
			{ ...safeAnswers, destructive: { type: "bool", probability: 0.95 } },
			config,
			model,
			5,
		);
		expect(verdict.decision).toBe("deny");
	});

	it("denies exfiltration", () => {
		const verdict = interpretJev(
			{ ...safeAnswers, exfiltration: { type: "bool", probability: 0.97 } },
			config,
			model,
			5,
		);
		expect(verdict.decision).toBe("deny");
	});

	it("asks when risk is high even if intent is clear", () => {
		const verdict = interpretJev(
			{ ...safeAnswers, risk: { type: "score", score: 2 } },
			config,
			model,
			5,
		);
		expect(verdict.decision).toBe("ask");
	});

	it("fails when an answer is missing", () => {
		const verdict = interpretJev({ ...safeAnswers, risk: undefined } as never, config, model, 5);
		expect(verdict.error).toContain("omitted");
	});
});

describe("parseLlmVerdict", () => {
	it("parses plain and fenced JSON", () => {
		expect(parseLlmVerdict('{"decision":"deny","confidence":0.8}')).toMatchObject({
			decision: "deny",
			confidence: 0.8,
		});
		expect(parseLlmVerdict('here you go\n```json\n{"decision":"allow","reason":"ok"}\n```')).toMatchObject({
			decision: "allow",
			reason: "ok",
		});
	});

	it("maps Claude's block to deny", () => {
		expect(parseLlmVerdict('{"decision":"block"}').decision).toBe("deny");
	});

	it("returns nothing for prose", () => {
		expect(parseLlmVerdict("I think it is fine")).toEqual({});
	});
});

function fakeCtx(options: {
	classify?: () => Promise<unknown>;
	complete?: () => Promise<unknown>;
} = {}): ExtensionContext {
	const classifier = {
		provider: "openrouter",
		id: "typesafe/jev-1.14",
		type: "classifier",
	};
	const chat = { provider: "anthropic", id: "claude-haiku-4" };
	return {
		model: chat,
		modelRegistry: {
			findOfType: () => classifier,
			getModelsOfType: () => [classifier],
			hasConfiguredAuth: () => true,
			classify:
				options.classify ??
				(async () => ({
					stopReason: "stop",
					answers: safeAnswers,
					provider: "openrouter",
					model: "typesafe/jev-1.14",
				})),
			find: () => chat,
			getAll: () => [chat],
			complete:
				options.complete ??
				(async () => ({
					content: [{ type: "text", text: '{"decision":"allow","confidence":0.9,"reason":"ok"}' }],
				})),
		},
	} as unknown as ExtensionContext;
}

const cascadeConfig: ReviewerConfig = {
	provider: "jev",
	models: ["opencode-go/jev-1.14", "openrouter/typesafe/jev-1.14"],
	fallbackToLlm: false,
	approveAt: 0.9,
	dangerAt: 0.9,
	timeoutSeconds: 5,
	cache: true,
};

/** A cascade context that records every model it was actually asked. */
function cascadeCtx(handlers: Record<string, () => Promise<unknown>> = {}): {
	ctx: ExtensionContext;
	calls: string[];
} {
	const classifiers: Record<string, { provider: string; id: string; type: string }> = {
		"opencode-go/jev-1.14": { provider: "opencode-go", id: "jev-1.14", type: "classifier" },
		"openrouter/typesafe/jev-1.14": {
			provider: "openrouter",
			id: "typesafe/jev-1.14",
			type: "classifier",
		},
	};
	const calls: string[] = [];
	const ctx = fakeCtx() as unknown as { modelRegistry: Record<string, unknown> };
	ctx.modelRegistry.findOfType = (_type: string, provider: string, id: string) =>
		Object.values(classifiers).find(
			(model) => model.provider === provider && model.id === id,
		);
	ctx.modelRegistry.classify = (model: { provider: string; id: string }) => {
		const id = `${model.provider}/${model.id}`;
		calls.push(id);
		return (
			handlers[id]?.() ??
			Promise.resolve({
				stopReason: "stop",
				answers: safeAnswers,
				provider: model.provider,
				model: model.id,
			})
		);
	};
	return { ctx: ctx as unknown as ExtensionContext, calls };
}

const stopped = (message: string) => async () => ({
	stopReason: "error",
	errorMessage: message,
	answers: {},
});

describe("jev cascade", () => {
	it("uses the subscription model first", async () => {
		const { ctx, calls } = cascadeCtx();
		const reviewer = createReviewer(ctx, cascadeConfig)!;
		const verdict = await reviewer.review(state);
		expect(verdict).toMatchObject({
			provider: "jev",
			decision: "allow",
			model: "opencode-go/jev-1.14",
		});
		expect(calls).toEqual(["opencode-go/jev-1.14"]);
	});

	it("falls through an exhausted plan to the next model", async () => {
		const { ctx, calls } = cascadeCtx({
			"opencode-go/jev-1.14": stopped("402 payment required"),
		});
		const reviewer = createReviewer(ctx, cascadeConfig)!;
		const verdict = await reviewer.review(state);
		expect(verdict).toMatchObject({
			provider: "jev",
			decision: "allow",
			model: "openrouter/typesafe/jev-1.14",
		});
		expect(verdict.error).toBeUndefined();
		// The point is the order: Go was asked and refused before OpenRouter ran.
		expect(calls).toEqual(["opencode-go/jev-1.14", "openrouter/typesafe/jev-1.14"]);
	});

	it("falls through an unusable answer, not just a refused request", async () => {
		const { ctx, calls } = cascadeCtx({
			"opencode-go/jev-1.14": async () => ({
				stopReason: "stop",
				answers: { ...safeAnswers, risk: undefined },
			}),
		});
		const reviewer = createReviewer(ctx, cascadeConfig)!;
		const verdict = await reviewer.review(state);
		expect(verdict.model).toBe("openrouter/typesafe/jev-1.14");
		expect(verdict.decision).toBe("allow");
		expect(calls).toEqual(["opencode-go/jev-1.14", "openrouter/typesafe/jev-1.14"]);
	});

	it("reports every failed attempt when the whole cascade is out", async () => {
		const { ctx, calls } = cascadeCtx({
			"opencode-go/jev-1.14": stopped("402 payment required"),
			"openrouter/typesafe/jev-1.14": stopped("no key"),
		});
		const reviewer = createReviewer(ctx, cascadeConfig)!;
		const verdict = await reviewer.review(state);
		expect(verdict.decision).toBe("deny");
		expect(verdict.reasons.join(" ")).toContain("402 payment required");
		expect(verdict.reasons.join(" ")).toContain("no key");
		expect(calls).toEqual(["opencode-go/jev-1.14", "openrouter/typesafe/jev-1.14"]);
	});
});

describe("createReviewer", () => {
	it("returns undefined when the reviewer is off", () => {
		expect(createReviewer(fakeCtx(), { ...config, provider: "off" })).toBeUndefined();
	});

	it("uses JEV when it works", async () => {
		const reviewer = createReviewer(fakeCtx(), config)!;
		await expect(reviewer.review(state)).resolves.toMatchObject({
			provider: "jev",
			decision: "allow",
		});
	});

	it("falls back to the LLM when JEV errors", async () => {
		const reviewer = createReviewer(
			fakeCtx({
				classify: async () => ({ stopReason: "error", errorMessage: "no key" }),
			}),
			config,
		)!;
		const verdict = await reviewer.review(state);
		expect(verdict.provider).toBe("llm");
		expect(verdict.decision).toBe("allow");
		expect(verdict.reasons[0]).toContain("jev unavailable");
	});

	it("denies when both reviewers fail", async () => {
		const reviewer = createReviewer(
			fakeCtx({
				classify: async () => ({ stopReason: "error", errorMessage: "no key" }),
				complete: async () => {
					throw new Error("gateway down");
				},
			}),
			config,
		)!;
		const verdict = await reviewer.review(state);
		expect(verdict.decision).toBe("deny");
		expect(verdict.error).toBe("reviewer unavailable");
	});
});

describe("model resolution", () => {
	it("finds a classifier by provider/id and by suffix", () => {
		const ctx = fakeCtx();
		expect(resolveClassifier(ctx, "openrouter/typesafe/jev-1.14")).toBeDefined();
		expect(resolveClassifier(ctx, "jev-1.14")).toBeDefined();
	});

	it("falls back to the session model", () => {
		expect(resolveChatModel(fakeCtx(), undefined)?.id).toBe("claude-haiku-4");
	});
});
