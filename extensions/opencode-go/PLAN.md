# opencode-go — native OpenCode Go provider for pi

Goal: use an **OpenCode Go** subscription as a first-class pi provider — a key
created in the Console, native model picker entry, and a `/usage` view of the
rolling 5-hour / weekly / monthly allowance.

## What we learned (researched + live-verified 2026-10-09)

- **Gateway**: `https://opencode.ai/zen/go/v1` (`/chat/completions`,
  `/responses`, Anthropic `/messages`). Auth is `Authorization: Bearer <key>`
  and it **only accepts workspace service keys (`oc_sk_…`)**, not Console
  session tokens. It also requires an `x-opencode-session` header (pi's built-in
  provider already sends it).
- **Usage**: `GET /api/go/status` returns
  `{ access: { meters: { fiveHour, week, month: { resetsAt, limitMicroCents,
  usedMicroCents } } } }`. Money is micro-cents (1e-8 USD). 5h = 20%, week =
  50%, month = 100% of the Go plan. The service key works here too.
- **Auth**: OpenCode Console runs an OAuth 2.0 server at
  `https://opencode.ai/console`. The **device authorization grant** (public
  client `opencode-cli`) is the flow OpenCode itself uses:
  `POST /auth/device/code` → approve in the browser →
  `POST /auth/device/token` → `{ access_token, refresh_token, expires_in }`.
  The session token works for `/api/user`, `/api/orgs`, and the Console API.
- **Console API**: keys are under `GET /api/service-accounts` and
  `POST /api/service-accounts/:id/keys`. Since 2026-12-18 a CLI/app device
  session is refused with `client_session_refused` ("A CLI or app sign-in can't
  create API keys"); only a first-party browser session or a service key with
  `keys:write` can create one. The login therefore points at
  `{console}/workspace` (which resolves the workspace from the browser session)
  and asks for a scoped Service accounts key under `pi`.
- The Auth-Code + PKCE flow is gated behind an undocumented `resource`
  parameter and a first-party-only client, so it was abandoned in favour of the
  official device grant.
- **Update 2026-12-18:** the device grant still yields a Console session, but
  creating a service key from it is now refused with `client_session_refused`
  ("A CLI or app sign-in can't create API keys"). Activation opens the Console
  workspace and stores a service-account key the user creates in the browser.

## Design

```
extensions/opencode-go/
├── index.ts    register opencode-go (built-in catalog + Console key login), /usage, status widget
├── config.ts   server origin and key naming
├── oauth.ts    Console workspace link and key paste login
├── discovery.ts live Go model discovery + models.dev enrichment (cached)
├── usage.ts    fetch/parse/format Go meters
└── panel.ts    /usage overlay
```

### Login (`/login opencode-go`)

1. Open the Console workspace (`{console}/workspace`) and show the link, asking
   for a scoped key named `pi-<host>` (Service accounts → pi → create a key).
2. Prompt for the pasted key and store it as pi's `api_key` credential for
   `opencode-go`.

No OAuth credential is persisted, so there is no token refresh — a service key
is static. `OPENCODE_API_KEY` and any stored key still resolve through the
built-in api-key path.

### Provider

Reuse `opencodeGoProvider()` from
`@earendil-works/pi-ai/providers/opencode-go` (per-model wire API, base URLs,
`x-opencode-session`) and replace only `auth.apiKey.login` with the Console key
flow above. The registered model list is the built-in catalog plus a live
overlay from `GET /zen/go/v1/models` (models.dev-enriched, cached 12h in
`~/.pi/agent/opencode-go-models.json`), so `/model` tracks the current Go list.

The provider also registers `classifiers: { "typesafe-system-one": … }`.
Replacing pi's built-in `opencode-go` provider would otherwise drop the
`jev-1.14`, `gemini-decision-1`, and `gpt-6-luna-decision` decision models, and
`pi-attention` / `permissions` rely on the first one as their subscription-backed
primary.

### UI

- `/usage` — overlay with three used-vs-limit bars (`$` + `%` + reset
  countdown) and a pace line per meter (drift vs. the linear budget, projected
  end-of-window %, remaining rate); `notify` fallback outside the TUI.
- Footer status — `go 5h 62% (1h 12m) · wk 31% · mo 44% (12d 0h)`, refreshed on
  session start and every 5 minutes.

## Notes / caveats

- Some Go models (e.g. DeepSeek V4) require the workspace "Global regions"
  privacy setting; the gateway returns a clear 400 otherwise.
- The key is a revocable `oc_sk_` service-account key the user creates in the
  Console, named `pi-<host>` under the `pi` service account.
- The Console refuses key creation from a CLI/app sign-in
  (`client_session_refused`), so login cannot mint it automatically.
