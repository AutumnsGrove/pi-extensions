import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { defaultSettings, type ReviewSettings } from "./settings.ts";
import {
	INSTALL_BUDGET_MINUTES,
	PACKAGE_REPO,
	REUSABLE_WORKFLOW_PATH,
	renderWorkflow,
} from "./workflow.ts";

function settings(overrides: Partial<ReviewSettings> = {}): ReviewSettings {
	const base = defaultSettings({
		provider: "opencode-go",
		model: "deepseek-v4.1-flash",
	});
	return { ...base, ...overrides };
}

interface Caller {
	on: {
		pull_request: { types: string[]; paths?: string[] };
		issue_comment?: { types: string[] };
		workflow_dispatch?: { inputs: Record<string, { description: string; required: boolean; type: string }> };
	};
	concurrency: { group: string; "cancel-in-progress": boolean };
	permissions: Record<string, string>;
	jobs: {
		review: {
			if: string;
			uses: string;
			with: Record<string, string | number | boolean>;
			secrets: string;
		};
	};
}

function render(overrides: Partial<ReviewSettings> = {}): Caller {
	return parse(renderWorkflow(settings(overrides))) as Caller;
}

describe("renderWorkflow", () => {
	it("renders a caller for the reusable workflow and nothing else", () => {
		const workflow = render();
		expect(workflow.jobs.review.uses).toBe(`${PACKAGE_REPO}/${REUSABLE_WORKFLOW_PATH}@main`);
		expect(workflow.jobs.review.secrets).toBe("inherit");
		// The job body is not copied here any more: that was the whole problem in
		// issue #34. A caller has no steps of its own.
		expect(workflow.jobs.review).not.toHaveProperty("steps");
		expect(workflow.jobs.review).not.toHaveProperty("runs-on");
		expect(workflow.on.pull_request.types).toEqual([
			"opened",
			"synchronize",
			"ready_for_review",
			"reopened",
		]);
		expect(workflow.concurrency["cancel-in-progress"]).toBe(true);
		expect(workflow.permissions).toEqual({
			contents: "read",
			"pull-requests": "write",
			issues: "write",
		});
	});

	it("hands the timeouts and the settings path to the reusable job", () => {
		const workflow = render();
		expect(workflow.jobs.review.with).toEqual({
			"settings-path": ".github/pi-review.json",
			// Empty for every automatic trigger; the reusable workflow reads the
			// event itself when this is blank.
			"pull-request-number": "${{ github.event.inputs['pull-request-number'] || '' }}",
			"review-timeout-minutes": 20,
			"job-timeout-minutes": 25,
			"install-dependencies": false,
		});
	});

	it("budgets the install step into the job timeout", () => {
		const workflow = render({
			tools: { bash: true },
			verify: { installDependencies: true, installCommand: "" },
		});
		expect(workflow.jobs.review.with["install-dependencies"]).toBe(true);
		expect(workflow.jobs.review.with["job-timeout-minutes"]).toBe(20 + 5 + INSTALL_BUDGET_MINUTES);
	});

	it("passes a custom install command as a block scalar", () => {
		const workflow = render({
			tools: { bash: true },
			verify: { installDependencies: true, installCommand: "make deps\nmake fixtures" },
		});
		expect(workflow.jobs.review.with["install-command"]).toBe("make deps\nmake fixtures\n");
	});

	it("omits the install settings when verify is off or bash is disabled", () => {
		const off = render();
		expect(off.jobs.review.with).not.toHaveProperty("install-command");
		const noBash = render({ tools: { bash: false }, verify: { installDependencies: true, installCommand: "x" } });
		expect(noBash.jobs.review.with["install-dependencies"]).toBe(false);
		expect(noBash.jobs.review.with).not.toHaveProperty("install-command");
	});

	it("keeps the concurrency group and the job condition identical", () => {
		const workflow = render();
		expect(workflow.concurrency.group).toContain(`((${workflow.jobs.review.if}))`);
		expect(workflow.concurrency.group).toContain(
			"format('pi-review-{0}', github.event.inputs['pull-request-number'] || github.event.pull_request.number || github.event.issue.number)"
		);
		expect(workflow.concurrency.group).toContain("format('pi-review-ignored-{0}', github.run_id)");
		expect(workflow.concurrency.group.match(/\$\{\{/g)).toHaveLength(1);
		expect(renderWorkflow(settings())).toContain("concurrency:\n  group: >-\n    ${{ ");
	});

	it("keeps the unique-group fallback with the mention trigger off", () => {
		const workflow = render({ triggers: { ...settings().triggers, mention: false } });
		expect(workflow.concurrency.group).not.toContain("@pi");
		expect(workflow.concurrency.group).not.toContain("issue_comment");
		expect(workflow.concurrency.group).toContain("format('pi-review-ignored-{0}', github.run_id)");
		expect(workflow.on.issue_comment).toBeUndefined();
		expect(workflow.jobs.review.if).not.toContain("@pi");
	});

	it("adds an @pi mention trigger and its guards", () => {
		const workflow = render();
		expect(workflow.on.issue_comment?.types).toEqual(["created"]);
		expect(workflow.jobs.review.if).toContain("contains(github.event.comment.body, '@pi')");
		expect(workflow.jobs.review.if).toContain("author_association");
		expect(workflow.jobs.review.if).toContain("github.event.issue.pull_request != null");
	});

	it("always skips fork pull requests", () => {
		expect(render().jobs.review.if).toContain(
			"github.event.pull_request.head.repo.full_name == github.repository"
		);
	});

	it("can be dispatched by hand for a pull request whose events never arrived", () => {
		// GitHub dropped every delivery to this repository for two days, and a
		// review that cannot be asked for by hand cannot be recovered from while
		// the outage lasts.
		const workflow = render();
		expect(workflow.on.workflow_dispatch?.inputs["pull-request-number"]).toEqual({
			description: "Pull request to review.",
			required: true,
			type: "string",
		});
		expect(workflow.jobs.review.if).toContain("github.event_name == 'workflow_dispatch'");
		// A dispatch has no `pull_request` payload, so its number comes from the
		// input; the automatic triggers still read the event.
		expect(workflow.jobs.review.if).toContain("github.event.inputs['pull-request-number'] != ''");
		// A dispatch is a review of one pull request, so it joins that pull
		// request's group rather than a per-run one: it must displace a review in
		// flight, not run beside it.
		expect(workflow.concurrency.group).toContain(
			"github.event.inputs['pull-request-number'] || github.event.pull_request.number"
		);
	});

	it("offers the manual trigger whatever the mention setting says", () => {
		const workflow = render({ triggers: { ...settings().triggers, mention: false } });
		expect(workflow.on.workflow_dispatch).toBeDefined();
		expect(workflow.jobs.review.if).toContain("workflow_dispatch");
	});

	it("adds skip conditions for drafts and bots", () => {
		expect(render().jobs.review.if).toContain("github.event.pull_request.draft == false");
		expect(render().jobs.review.if).not.toContain("github.event.pull_request.user.type != 'Bot'");
		expect(render({ triggers: { ...settings().triggers, skipBots: true } }).jobs.review.if).toContain(
			"github.event.pull_request.user.type != 'Bot'"
		);
		expect(
			render({ triggers: { ...settings().triggers, skipDrafts: false } }).jobs.review.if
		).not.toContain("draft");
	});

	it("skips only the bot logins a list names, and keeps the rest reviewable", () => {
		const list = render({ triggers: { ...settings().triggers, skipBots: ["dependabot[bot]"] } });
		expect(list.jobs.review.if).toContain(
			"!contains(fromJSON('[\"dependabot[bot]\"]'), github.event.pull_request.user.login)"
		);
		// A list is not the boolean shorthand: every bot except the named one is
		// still reviewed (#88).
		expect(list.jobs.review.if).not.toContain("github.event.pull_request.user.type != 'Bot'");
		// The skip is part of the shared condition, so an ignored bot run cannot
		// join the pull request's concurrency group and cancel a review.
		expect(list.concurrency.group).toContain("dependabot[bot]");
	});

	it("treats an empty skip list as skipping none", () => {
		const rendered = render({ triggers: { ...settings().triggers, skipBots: [] } });
		expect(rendered.jobs.review.if).not.toContain("user.login");
		expect(rendered.jobs.review.if).not.toContain("github.event.pull_request.user.type != 'Bot'");
	});

	it("filters paths with a single list of negations when excludes are set", () => {
		expect(
			render({ paths: { include: ["src/**"], exclude: ["**/*.md"] } }).on.pull_request.paths
		).toEqual(["src/**", "!**/*.md"]);
		expect(render({ paths: { include: [], exclude: ["docs/**"] } }).on.pull_request.paths).toEqual([
			"**",
			"!docs/**",
		]);
		expect(render({ paths: { include: [], exclude: [] } }).on.pull_request.paths).toBeUndefined();
	});

	it("is deterministic", () => {
		expect(renderWorkflow(settings())).toBe(renderWorkflow(settings()));
	});
});
