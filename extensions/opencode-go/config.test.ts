import { describe, expect, it } from "vitest";
import { defaultKeyName, PROVIDER_ID, resolveServer } from "./config.ts";

describe("config", () => {
	it("uses a stable provider id", () => {
		expect(PROVIDER_ID).toBe("opencode-go");
	});

	it("prefers the explicit server override and strips trailing slashes", () => {
		expect(resolveServer("https://example.test/")).toBe("https://example.test");
		expect(resolveServer("https://example.test")).toBe("https://example.test");
	});

	it("derives a per-machine key name", () => {
		expect(defaultKeyName()).toMatch(/^pi-[A-Za-z0-9_-]+$/);
	});
});
