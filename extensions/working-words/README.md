# working-words

A rotating cast of quirky verbs on pi's working line, in place of the plain
`Working`. The verbs are Claude Code's defaults (v2.1.88's
`src/constants/spinnerVerbs.ts`, 187 of them, plus `Fuzzing`):

```
⠋ Cooking…    ⠹ Fuzzing…    ⠇ Percolating…    ⠋ Reticulating…
```

## Usage

On by default in the terminal. `/working-words` toggles it; `/working-words on`
and `/working-words off` set it explicitly. Off restores pi's own spinner and
`Working` text.

## How it works

Pi renders the streaming row as `<indicator frame> <working message>`. The
indicator already advances a frame every `intervalMs`, so this extension blanks
the message with `ctx.ui.setWorkingMessage("")` and hands
`ctx.ui.setWorkingIndicator()` frames that pair a spinner glyph with a verb:

- The glyph keeps pi's braille spinner and accent color.
- The word is muted, followed by `…`, and holds for two full spinner cycles
  (~two seconds) before changing.
- The verb order is shuffled per session, so two open sessions do not recite the
  same list in lockstep.

Only pi's supported extension hooks are used; nothing patches the host. The
working row during compaction or retries is pi's own and is left alone.

## Tuning

The look lives in one place, [`words.ts`](./words.ts):

- `VERBS` — Claude Code's spinner verb list plus `Fuzzing`, as bare words; the
  ellipsis is appended when building frames (`verb + '…'`, same as Claude Code).
- `SPIN_CYCLES_PER_VERB` — how many full spinner turns each word holds.
- `FRAME_INTERVAL_MS` — the spinner tick; the default matches pi's own spinner.

## Caveats

- Custom indicator frames are rendered verbatim, so the glyph and word colors
  are resolved from the active theme when the session starts. A mid-session
  theme change shows the old colors until `/reload` or a new session.
- Edits to the word list need `/reload` (or a restart) to take effect.
