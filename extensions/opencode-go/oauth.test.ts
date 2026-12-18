import { describe, expect, it, vi } from "vitest";
import { connectOpenCodeGo, consoleServiceAccountsUrl } from "./oauth.ts";

const interactionFor = (answer: string) => {
	const prompts: { type: string; message: string; placeholder?: string }[] = [];
	const events: { type: string; message?: string; links?: { url: string; label?: string }[] }[] = [];
	const prompt = vi.fn(async (input: { type: string; message: string; placeholder?: string }) => {
		prompts.push(input);
		return answer;
	});
	return {
		prompts,
		events,
		interaction: {
			signal: new AbortController().signal,
			prompt,
			notify: (event: never) => events.push(event),
		},
	};
};

describe("consoleServiceAccountsUrl", () => {
	it("points at the Console's service-account page", () => {
		expect(consoleServiceAccountsUrl("https://opencode.ai/console")).toBe(
			"https://opencode.ai/console/api/service-accounts"
		);
		expect(consoleServiceAccountsUrl("https://example.test/console/")).toBe(
			"https://example.test/console/api/service-accounts"
		);
	});
});

describe("connectOpenCodeGo", () => {
	it("names the key, links the Console, and stores the pasted key", async () => {
		const { interaction, events, prompts } = interactionFor("  oc_sk_pasted  ");
		const credential = await connectOpenCodeGo(interaction as never, {
			keyName: "pi-test-host",
			openBrowser: false,
		});

		expect(credential).toEqual({ type: "api_key", key: "oc_sk_pasted" });
		expect(events[0]?.type).toBe("info");
		expect(events[0]?.message).toContain("pi-test-host");
		expect(events[0]?.links?.[0]?.url).toBe(
			"https://opencode.ai/console/api/service-accounts"
		);
		expect(prompts[0]).toMatchObject({ type: "secret", placeholder: "oc_sk_…" });
	});

	it("rejects an empty key", async () => {
		const { interaction } = interactionFor("   ");
		await expect(
			connectOpenCodeGo(interaction as never, { keyName: "k", openBrowser: false })
		).rejects.toThrow(/No OpenCode Go API key/);
	});

	it("stops before prompting when the login is already aborted", async () => {
		const controller = new AbortController();
		controller.abort(new Error("cancelled"));
		const prompt = vi.fn();
		await expect(
			connectOpenCodeGo(
				{ signal: controller.signal, prompt, notify: () => {} } as never,
				{ keyName: "k", openBrowser: false }
			)
		).rejects.toThrow("cancelled");
		expect(prompt).not.toHaveBeenCalled();
	});
});
