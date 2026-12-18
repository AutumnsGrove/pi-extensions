import { describe, expect, it } from "vitest";
import { opencodeConsoleUrl, opencodeKeyInstructions } from "./opencode.ts";

describe("opencode review key guidance", () => {
	it("points at the Console's account keys page", () => {
		expect(opencodeConsoleUrl()).toBe("https://opencode.ai/console/account");
	});

	it("names the per-repository key in the instructions", () => {
		expect(opencodeKeyInstructions("pi-review-owner-repo")).toContain("pi-review-owner-repo");
		expect(opencodeKeyInstructions("pi-review-owner-repo")).toContain("Add API key");
		expect(opencodeKeyInstructions("pi-review-owner-repo")).toContain("paste it here");
	});
});
