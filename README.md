# pi-extensions

A growing collection of [pi](https://github.com/earendil-works/pi) extensions and
themes, packaged as a single installable
[pi package](https://github.com/earendil-works/pi/blob/main/docs/packages.md).

## Pull request reviews

Pull requests from branches in this repository are reviewed by a
[pi](https://github.com/earendil-works/pi) agent running in GitHub Actions. It
reads the diff and the surrounding code, may run tests, and posts a review with
inline comments. Fork pull requests are skipped, because a job on a fork has no
access to the repository's secrets.

The review policy — model, triggers, tools, verdict — is committed in
[`.github/pi-review.json`](.github/pi-review.json), and the workflow is
generated from it: edit the settings file rather than the YAML.

## Extensions

| Extension | What it does | Status |
| --- | --- | --- |
| [`provider-pinning`](extensions/provider-pinning/) | Pin OpenRouter requests to a chosen upstream provider so prompt caching stays warm, with a full provider comparison table (`/provider`). | working |
| [`parallel`](extensions/parallel/) | Parallel-backed `web_search` + `web_fetch` tools with a local monthly quota hard cap and model-summarized page reading (`/parallel-login`). | working |
| [`extension-divider`](extensions/extension-divider/) | A light grey `///` between each item on the extension status line (`/divider`). | working |
| [`cooking`](extensions/cooking/) | Live activity glyph in the terminal tab title: the leading `π` morphs through math while pi works, with distinct marks for dialogs and `pi-q-n-a` forms. Works in Terminal.app, where OSC 9;4 does not (`/cooking`). | working |
| [`notify`](extensions/notify/) | Native desktop notifications when a run finishes, errors, or pi is blocked on you, with the session name, run duration, and a one-line answer summary (`/notify`). | working |
| [`hooks`](extensions/hooks/) | Claude Code-compatible hook engine: declare `command`, `http`, or `prompt` hooks in `settings.json` for tool, session, prompt, and turn events, with matchers, `if` permission rules, timeouts, async hooks, and an in-process bus for other extensions (`/hooks`). | working (v1) |
| [`permissions`](extensions/permissions/) | Rules + classifier permission model: Claude-style allow/ask/deny rules, five modes (`alt+m`), a JEV/LLM auto reviewer that fails closed, session grants, and a redacted decision log for benchmarking (`/permissions`). | working (v1) |
| [`sounds`](extensions/sounds/) | Audio feedback on the hooks bus: session, prompt, agent, tool, compaction, permission, and attention-state events mapped to WAV files, with player autodetection, debounce, and non-blocking detached playback (`/sounds`). | working (v1) |
| [`git-status`](extensions/git-status/) | A live git widget above the footer: branch, changed files (untracked included), uncommitted `+insertions/-deletions`, and ahead/behind (`/git-status`). | working |
| [`handoff-flag`](extensions/handoff-flag/) | One line above the footer for as long as the handoff skill's `HANDOFF.md` exists at the repository root — a green tick and how long it has been sitting there — gone the moment the file is deleted (`/handoff`). | working |
| [`thinking-box`](extensions/thinking-box/) | Collapsible, timed thinking traces: stream into a short box showing duration + reasoning tokens, expand the full trace with `Ctrl+O` (`/thinking-box`). | working |
| [`pi-q-n-a`](extensions/pi-q-n-a/) | Model-facing `pi-q-n-a` tool: a multi-question form with single/multi-select, an always-present "Type something", per-question notes, optional side-by-side previews, and partial submit. A hard blocker: nothing runs until you answer. | working |
| [`pi-tasks`](extensions/pi-tasks/) | Model-facing `todo` tool (create/update/delete/list) with a live task panel above the editor and a full `/todos` view. State replays from the session branch, so it survives `/reload` and compaction. | working |
| [`pi-memory`](extensions/pi-memory/) | Automatic, file-based project memory: a small always-loaded index, four memory types, immediate saves, capped per-turn recall, throttled background extraction, `/memory dream` consolidation, and opt-in Claude Code import/shared store. | working (v1) |
| [`pi-review`](extensions/pi-review/) | Agentic pull-request review, run by pi itself inside GitHub Actions: a validated `submit_review` runner, base-branch guidance, a local dry run, and an installer that creates a scoped Pi GitHub App, stores its secrets, and commits a small caller for the shared reusable job plus a settings branch (`/pi-review install`, `/pi-review run`, `/pi-review status`, `/pi-review settings`). | implemented (runner, installer, auth, follow-up reviews, sticky summary, settings panel, and failure recovery) |
| [`pi-pr-subscribe`](extensions/pi-pr-subscribe/) | Model-facing `subscribe_pr_activity` / `unsubscribe_pr_activity`: poll a PR through `gh` with ETags and receive CI results, reviews, comments, and merge/close as their own turns, with rules of engagement, a coalescing cursor that survives `/reload`, a recorded done release, a six-hour expiry, one-session-per-PR locking, `PrWake` / `PrReadyToMerge` hook events, and `/subscribe` (`/subscribe`, `/subscribe status`). | working (v1) |
| [`pi-board`](extensions/pi-board/) | A shared message board between pi sessions on one machine: lanes, topics, and `board_wait` — a session parks, and a post from another session wakes it with a turn (`board_post`, `board_send`, `board_wait`, `/board`, plus a shell CLI). | working (v1) |
| [`pi-attention`](extensions/pi-attention/) | One place that decides whether a session needs you — `working`, `needs_you`, `waiting`, `ready`, `idle` — published as `AttentionChanged`: deterministic rules first, an ordered cascade of pinned decision models for the ambiguous middle, fail-loud, with a JSONL verdict log and `/attention` (`/attention`). | working (v1) |
| [`pi-background`](extensions/pi-background/) | Claude-style background shell jobs: `bash` auto-detaches at the deadline, a `jobs` tool lists/reads/waits/kills/searches, completions wake the agent, and a live widget shows running work (`/bg`, `Ctrl+Shift+B`). | working |
| [`cost-tracker`](extensions/cost-tracker/) | Tracks development cost from pi's own session usage. `/cost start` … `/cost stop` in pi, or `pnpm cost` from a shell; finalizes runs and auto-imports the table below. | working |
| [`context-window`](extensions/context-window/) | Caps the effective context window by deriving a real reduced-window model (`/context`), so auto-compaction fires sooner, with a bar-charted breakdown of where the context went. | working |
| [`transcript-window`](extensions/transcript-window/) | Caps how much of the transcript pi renders (`/window`), keeping only recent chat items in the terminal while leaving model context and the session log intact. | working (v1) |
| [`opencode-go`](extensions/opencode-go/) | Native OpenCode Go provider: Console key login that stores the `pi-<host>` Go API key you create in the browser, live Go model discovery merged with pi's catalog, the plan-billed decision models (`jev-1.14`) for other extensions, plus a `/usage` panel for the rolling 5h / weekly / monthly meters and a live footer widget. | working |
| [`semantic-search`](extensions/semantic-search/) | Native local semantic code search: tree-sitter chunking, Merkle-incremental indexing, Ollama embeddings, SQLite + sqlite-vec retrieval (`semantic_search` tool, `/semsearch`). | in progress (tools) |
| _more to come_ | | |

## Themes

The package also ships a **pride theme pack**: four flags, each with a light and
dark variant, generated from one palette system so they stay consistent. The
rainbow theme is the calm default; the trans, bi and pan themes keep the same
role map with their own stripes.

| Theme | Dark | Light |
| --- | --- | --- |
| Progress Pride (rainbow) | `pride-dark` | `pride-light` |
| Transgender | `pride-trans-dark` | `pride-trans-light` |
| Bisexual | `pride-bi-dark` | `pride-bi-light` |
| Pansexual | `pride-pan-dark` | `pride-pan-light` |

Pick one in `/settings` → **Theme**, or set a light/dark pair directly:

```json
{ "theme": "pride-light/pride-dark" }
```

While a pride theme is active, `extension-divider` recolours its `///`
separator from the flag instead of the usual faint grey. See
[`themes/`](themes/) for the design rules and how to regenerate or add a flag.

## Install

Git package (pinned to a ref is recommended once tagged):

```bash
pi install git:github.com/AutumnsGrove/pi-extensions
```

Try it for one invocation without saving:

```bash
pi -e git:github.com/AutumnsGrove/pi-extensions
```

Local development checkout:

```bash
pi -e /path/to/pi-extensions
```

Pi supplies `@earendil-works/pi-ai`, `@earendil-works/pi-coding-agent`,
`@earendil-works/pi-tui`, and `typebox` at runtime; they are declared as peer
dependencies and never bundled. **pi 1.6.0 or newer is required**: the `blocked`
option on `ctx.ui.custom` and other APIs several extensions use do not exist in
1.5 or earlier. `peerDependencies` state that floor for anyone installing this
package with their own package manager. Pi's own managed installs run pnpm with
`--config.auto-install-peers=false --config.strict-peer-dependencies=false`, so
the declaration documents the requirement rather than gating it: an older host
surfaces as a typecheck failure here, not as a refusal to load (#51).

## Layout

```
pi-extensions/
├── extensions/
│   ├── provider-pinning/     # one directory per extension, each with index.ts
│   │   ├── index.ts
│   │   └── PLAN.md
│   ├── parallel/
│   │   ├── index.ts
│   │   ├── PLAN.md
│   │   └── README.md
│   ├── extension-divider/
│   │   ├── index.ts
│   │   ├── divider.ts
│   │   ├── PLAN.md
│   │   └── README.md
│   ├── thinking-box/
│   │   ├── index.ts
│   │   ├── patch.ts
│   │   ├── patch.test.ts
│   │   ├── stats.ts
│   │   ├── stats.test.ts
│   │   ├── PLAN.md
│   │   └── README.md
│   ├── pi-q-n-a/
│   │   ├── index.ts
│   │   ├── index.test.ts
│   │   ├── schema.ts
│   │   ├── questionnaire.ts
│   │   ├── questionnaire.test.ts
│   │   ├── component.test.ts
│   │   ├── layout.ts
│   │   ├── layout.test.ts
│   │   ├── PLAN.md
│   │   └── README.md
│   ├── pi-tasks/
│   │   ├── index.ts
│   │   ├── state.ts
│   │   ├── state.test.ts
│   │   └── README.md
│   ├── pi-background/
│   │   ├── index.ts
│   │   ├── jobs.ts
│   │   ├── jobs.test.ts
│   │   ├── format.ts
│   │   ├── format.test.ts
│   │   └── README.md
│   ├── git-status/
│   │   ├── index.ts
│   │   ├── git.ts
│   │   ├── git.test.ts
│   │   ├── index.test.ts
│   │   └── README.md
│   ├── handoff-flag/
│   │   ├── index.ts
│   │   ├── handoff.ts
│   │   ├── handoff.test.ts
│   │   ├── index.test.ts
│   │   └── README.md
│   ├── cost-tracker/
│   │   ├── index.ts
│   │   ├── ledger.ts
│   │   ├── cli.ts
│   │   ├── ledger.test.ts
│   │   ├── index.test.ts
│   │   └── PLAN.md
│   ├── context-window/
│   │   ├── index.ts
│   │   ├── config.ts
│   │   ├── variant.ts
│   │   ├── breakdown.ts
│   │   ├── bar.ts
│   │   ├── format.ts
│   │   ├── json.ts
│   │   ├── index.test.ts
│   │   ├── config.test.ts
│   │   ├── variant.test.ts
│   │   ├── breakdown.test.ts
│   │   ├── bar.test.ts
│   │   ├── format.test.ts
│   │   ├── PLAN.md
│   │   └── README.md
│   ├── opencode-go/
│   │   ├── index.ts
│   │   ├── config.ts
│   │   ├── oauth.ts
│   │   ├── discovery.ts
│   │   ├── usage.ts
│   │   ├── panel.ts
│   │   ├── index.test.ts
│   │   ├── config.test.ts
│   │   ├── oauth.test.ts
│   │   ├── discovery.test.ts
│   │   ├── usage.test.ts
│   │   ├── PLAN.md
│   │   └── README.md
│   └── semantic-search/
│       └── PLAN.md           # in progress
├── themes/                   # pride theme pack (see themes/README.md)
│   ├── color.ts              # OKLCH + WCAG contrast helpers
│   ├── palettes.ts           # flag definitions + role mapping
│   ├── generate.ts           # writes themes/*.json + contrast report
│   └── pride-*.json          # generated, loaded by pi
├── package.json              # pi manifest: extensions + themes
└── tsconfig.json
```

Add a new extension by creating `extensions/<name>/index.ts` that default-exports
a factory taking `ExtensionAPI`. See pi's
[extensions docs](https://github.com/earendil-works/pi/blob/main/docs/extensions.md).

## Development

```bash
pnpm install        # dev-only (typescript, vitest)
pnpm check          # tsc --noEmit
pnpm test           # vitest run
```

Extensions are loaded directly as TypeScript by pi (via jiti); there is no build
step.

Build tool parameter schemas with `stringEnum()` from
[`extensions/_shared/schema.ts`](extensions/_shared/schema.ts) rather than
`StringEnum` from `@earendil-works/pi-ai`: since pi 1.5.0 the published helper
is typed as a pi-schema `Schema`, so `Static` widens those parameters to
`unknown` when `pnpm check` runs outside pi.

### Tracking development cost

`cost-tracker` reads pi's own session usage, so every run is measured exactly.
Start a run before working on an extension and stop it when done:

```bash
pnpm cost start semantic-search   # or /cost start semantic-search inside pi
pnpm cost stop                    # finalize + refresh the table below
pnpm cost report                  # print the ledger without changing anything
```

`/cost stop` (or `pnpm cost stop`) rewrites the block between the
`COST:START`/`COST:END` markers below.

## Development cost
*Note: The model used to develop is always deepseek/deepseek4.1 provided by Deepseek themselves (pinned via the provider-pinning extension)*

<!-- COST:START -->
| Extension | Cost | Runs |
| --- | --- | --- |
| pi-review | $1.335 | 1 |
| semantic-search | $0.812 | 4 |
| provider-pinning | $0.417 | 1 |
| hooks + permissions + sounds | $0.379 | 1 |
| opencode-go | $0.339 | 1 |
| pi-pr-subscribe | $0.328 | 1 |
| pi-background | $0.318 | 1 |
| parallel | $0.303 | 1 |
| pi-memory | $0.251 | 1 |
| pi-q-n-a | $0.228 | 1 |
| context-window | $0.204 | 1 |
| notify | $0.121 | 1 |
| thinking-box | $0.113 | 1 |
| transcript-window | $0.109 | 1 |
| extension-divider | $0.100 | 1 |
| cost-tracker | $0.099 | 2 |
| git-status | $0.078 | 1 |
| cooking | $0.068 | 1 |
| **Total** | **$5.129** | **20** |
<!-- COST:END -->

## License

MIT. See [LICENSE](LICENSE).
