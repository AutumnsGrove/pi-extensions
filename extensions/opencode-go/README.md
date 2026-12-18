# opencode-go

Use an **OpenCode Go** subscription as a native pi provider — a key created in
the Console, models in `/model`, and a `/usage` view of your rolling allowance.

The extension registers `opencode-go` (the same id pi ships) and keeps pi's
built-in catalog, per-model wire routing (`/chat/completions`, `/responses`,
`/messages`), and `x-opencode-session` header. Only the login is replaced.

## Features

- **Console key login.** `/login opencode-go` opens the Console workspace, names
  the per-machine service-account key (`pi-<host>`), and stores the key you
  paste. The Console refuses to mint keys from a CLI or app sign-in
  (`client_session_refused`), so a browser session has to create the key.
- **`/login opencode-go`** — the standard pi login flow; `OPENCODE_API_KEY` and
  any stored key still work as the API-key fallback.
- **Live model list** — fetches OpenCode's Go catalog (`/zen/go/v1/models`) and
  merges it with pi's built-in metadata (plus models.dev), cached for 12 hours,
  so `/model` tracks the current Go list.
- **Go's decision models** — `opencode-go/jev-1.14`, `gemini-decision-1`, and
  `gpt-6-luna-decision` stay callable through `ctx.modelRegistry.classify()`,
  billed to the plan instead of per call. `pi-attention` and `permissions` use
  `opencode-go/jev-1.14` first and fall back to OpenRouter when the plan is
  exhausted or Go is not signed in.
- **`/usage`** — an overlay with the rolling 5-hour, weekly, and monthly meters
  as used-vs-limit bars (`$` and `%`, plus reset countdowns), each backed by a
  **pace line**: spend vs. the straight-line budget for the window, where the
  window is projected to land, and the remaining `$`/hr or `$`/day.
- **Footer widget** — `go 5h 62% (1h 12m) · wk 31% · mo 44% (12d 0h)`, where
  the parentheticals are the rolling 5-hour and monthly reset countdowns. Usage
  refreshes on session start and every 5 minutes; the countdowns redraw every 30
  seconds.

## Install

```bash
pi install git:github.com/AutumnsGrove/pi-extensions   # or npm/git as usual
```

Or run it directly during development:

```bash
pi -e /path/to/pi-extensions
```

## Log in

```text
/login opencode-go
```

Choose **OpenCode Go account**. pi opens the Console workspace
(`/console/workspace`) and asks for a key named `pi-<host>`. Open **Service
accounts → pi** (create the `pi` service account if the workspace has none),
create a key with that name, and paste it back into pi. Revoke any old key with
the same name if you are replacing it.

Sign out with `/logout opencode-go`. Created keys can be revoked in the OpenCode
Console.

## Usage

```text
/usage            # open the usage panel
/usage refresh    # refetch before showing
```

```text
OpenCode Go — usage
updated 2:32:05 PM

Rolling 5h  ██████░░░░░░░░░░░░  62.5%  $12.00 / $19.20   1h 12m
  under pace (-12.0 pts) · tracks to 50% · $2.40/hr left
Weekly      ███░░░░░░░░░░░░░░░░  31.4%  $30.10 / $96.00   3d 4h
  on pace · tracks to 44% · $8.20/day left
Monthly     ████░░░░░░░░░░░░░░░  44.1%  $42.30 / $96.00   12d 0h
  under pace (-10.6 pts) · tracks to 62% · $2.23/day left
```

Pace compares the meter's `used%` to the straight-line budget at this point in
its own window (`elapsed% = (now - startsAt) / (resetsAt - startsAt)`). Positive
drift is `over pace`, negative is `under pace`, and within ±5 points is
`on pace`; `tracks to` projects the current rate to the window's end. Short
windows quote an hourly remainder, the month quotes a daily one.

Limits follow OpenCode Go: the 5-hour window is 20% of the plan, the week 50%,
and the month 100% (so a $60 plan shows $12 / $30 / $60).

## Configuration

| Variable | Purpose |
| --- | --- |
| `OPENCODE_CONSOLE_SERVER` | Override the Console origin (default `https://opencode.ai/console`). |
| `OPENCODE_API_KEY` | Workspace service key (built-in fallback; no sign-in needed). |

## How it works

- `oauth.ts` links the Console workspace, opens it in the browser, and prompts
  for the Go service-account key to store as the `opencode-go` credential.
- `index.ts` registers `opencode-go`, reusing `opencodeGoProvider()` from
  `@earendil-works/pi-ai/providers/opencode-go` and replacing only
  `auth.apiKey.login`. It registers all four wire APIs the catalog routes to,
  each wrapped so a request always carries a session id (see caveats), plus the
  `typesafe-system-one` classifier API so the decision models keep working after
  this provider replaces pi's built-in one.
- `discovery.ts` fetches the live Go ids, enriches them with models.dev metadata,
  and caches the overlay in `~/.pi/agent/opencode-go-models.json`.
- `usage.ts` calls `GET /api/go/status` and converts micro-cents (1e-8 USD) to
  dollars and percentages. It reads `startsAt`/`resetsAt` per meter (month falls
  back to `access.startsAt`/`endsAt`) and `computePace()` compares spend to the
  linear budget; `panel.ts` renders that as the pace line.

## Caveats

- Some Go models (all DeepSeek V4 variants) require the workspace **Global**
  regions privacy setting; the gateway returns a clear 400 until you enable it
  in the Console.
- OpenCode Go is designed for coding-agent traffic; the gateway needs
  `x-opencode-session` on every inference request and answers 400
  `MissingSessionID` without it. pi sends the header only when a caller passes a
  `sessionId`, so extensions that make a side call with none (pi-memory's
  background extraction does) get an id generated for them here, and their
  reply is real rather than an empty one.
- The Console only creates workspace service keys from a browser session: a CLI
  or app device sign-in is refused with `client_session_refused` ("A CLI or app
  sign-in can't create API keys"), so login asks you to create the key in the
  browser instead of minting it. A service-account key granted `keys:write`
  explicitly is the only scripted route the Console offers.
