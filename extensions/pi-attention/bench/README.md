# The attention bench

An offline replay of real turns, labelled by hand, so a change to the rules or
the thresholds can be scored instead of argued about.

```
pnpm attention:bench            # the report, every disagreement, a threshold sweep
pnpm attention:bench --all      # …plus one line per case
```

It costs nothing and waits on nothing: the decision model's answers were
recorded when the turn happened, so the replay never calls a provider.

## What the two buckets mean

`cases.json` holds turns taken from `~/.pi/agent/attention.jsonl`. Each case is
one real turn, labelled with the state a person reading it thinks it should have
had, weighted by how many rows it stands for.

| Bucket | What it is | Why it is reported apart |
| --- | --- | --- |
| **banner cases** | turns the extension did banner (`needs_you`, `ready`) | every one is a chance to interrupt somebody for nothing, so the disagreement rate is the number that matters |
| **quiet cases** | a spot-check of turns it stayed silent on | a sample of the shapes it was silent about, not the whole population — they catch a candidate that goes quiet too often, and nothing more |

A **disagreement** is *noise* (bannered when the label says the turn needed
nobody), *woken* (a case recorded quiet that a candidate now banners, when it
should stay quiet), or a *miss* (quiet when the label says it needed you). Each
rate is divided by its own bucket, so no candidate can print a rate above 100% by
moving a row from one side to the other. The miss direction is the expensive one,
and the test suite locks it at zero.

## Historical rows

A case can be `historical`: real, from the log, and impossible for the current
tree to produce. Those are replayed and reported, never scored — a candidate rule
cannot be judged on a delivery that no longer happens, and leaving them in would
put noise in #94's queue that no rule can remove.

There are 19 today, for two reasons:

- 10 are a wake whose only event was `head.updated`. The poller strips those
  from a batch and refuses to deliver one left empty (`pi-pr-subscribe`
  a8ffdc3), so the shape disappeared mid-window while the log still holds the
  rows from before it did.
- 9 are the echo of a post the session made itself — a reply, a push and its
  inline comment. The cursor learns the ids the session posts
  (`pi-pr-subscribe` f1ac5c7), so those rows cannot arrive again.

Drop a marker when its shape can happen again.

## Reclassified wakes

`facts.wake.informational` holds exactly what the log recorded, and
`facts.wake.informationalNow` says what the current wake classifier makes of the
same batch when the two disagree. The recorded value is kept so a replayed case
still shows its provenance; the override is what the replay reads.

37 cases (81 weighted rows) carry one: a batch the old classifier flipped to
`false` on a bot's comment or review, a merge or close, or a head move. Seven of
them are the historical `head.updated`-only rows, kept current even though they
no longer arrive. Where the rules decide such a batch — a merge, or no tool
calls — the row scores. Where the agent did work it now reaches the model, and
the log has no answer for a shape it was never asked about: those 18 rows are
reported as **not replayable** rather than counted as agreement. A fresh log
window is what scores them.

## How a case was labelled

The rule is the one the states already mean: `needs_you` only when a person has
to do something now. Work the agent finished by itself and is now waiting on CI
or a review is `waiting`, however substantive the report; a failing check it
already fixed in the same turn is `waiting` too. A deliberate release keeps
`ready`. A merge or a close the agent performed itself is `idle`.

`lastText` is clipped, more so on cases the model never saw, because the rules do
not read it. The recorded answers keep the chosen outcome's own probability,
which is the only one `interpretAttention` consults.

## Where the cases came from

The verdict log between 2026-11-26 and 2026-11-28: 22 sessions, about 620 settled
verdicts, 217 of them banners — 208 after the rows the current poller can no
longer deliver are set aside. Every distinct banner shape is in the fixture; the
quiet side is a sample of 25 shapes.

That window is one workload — PR-subscription loops on six repositories — and the
labels are one person's judgement about what deserved a banner. Both are the
point: the thresholds are being calibrated for that workload, and the judgement
being encoded is the one the banner was supposed to be helping.

## What it says now

At `needsYouAt 0.5`, `nothingToDoAt 0.85`:

```
banner cases  168/181 agree · 13 bannered with nothing to do (7%)
quiet cases   29/29 agree · 0 of them bannered (0%) · 0 stayed quiet when it needed you
historical     19 replayed but not scored:
               9 the session's own post is matched to the cursor, so its echo is no longer delivered (pi-pr-subscribe f1ac5c7)
               10 a head move on its own is no longer delivered (pi-pr-subscribe a8ffdc3)
not replayable  18 (the cascade now asks the model, and no answer was recorded)
```

The 118 noise rows #94 opened with broke down by what made them loud:

| Cause in the window | Rows | Now |
| --- | --- | --- |
| a comment or review in the batch | 38 | 11 scored quiet, because a bot's comment or review is no longer a request (`pi-pr-subscribe` wake.ts); 18 reach the model and are `not replayable` (above); 9 were the session's own echo, already undeliverable, and are `historical` |
| a merge or close | 18 | `idle` by rule, unless a failure or a requested-changes review is in the same batch |
| the model disagreeing with itself | 59 | 49 are `waiting`; 10 still banner (below) |
| a failing check the agent had already fixed | 3 | still `needs_you` |
| **total** | **118** | |

The 13 that remain are the two shapes the cascade deliberately keeps loud, plus
the threshold's edge:

| Case | Rows | Why it still banners |
| --- | --- | --- |
| a failing check the agent already fixed | 3 | #94's acceptance keeps a failing check `needs_you`; the labels call it `waiting`. Two had no other event; the third is in the comment batch above, where the failure is what keeps it loud |
| the model chose `blocked` with a low bool | 4 | the agent may be asking, so only a confident bool overrules it |
| the model was unsure of the outcome too | 6 | `nothing_to_do` at 0.67 ×2 and 0.37, `reported` at 0.44 and 0.49, and one plain `needs_you` of 0.51 |

No threshold moves those. The sweep says what the two numbers are still worth:

```
needsYouAt 0.5 · nothingToDoAt 0.85 → banners 103, noise 13
needsYouAt 0.5 · nothingToDoAt 0.50 → banners 101, noise 11
needsYouAt 0.7 · nothingToDoAt 0.70 → banners 118, noise 29
```

So the defaults stay where they are. The rest is a re-recorded fixture, not a
number.

## Adding a case

Take a row from `attention.jsonl` that the fixture does not already cover, copy
its compact inputs into a case, and write down what should have happened. Carry
`count` if the same shape recurs. If the live cascade asked the model, copy the
`answers` too; without them the case is reported as not replayable rather than
counted as agreement. Mark it `historical` if the current tree can no longer
deliver the shape, and say which change removed it.

Regenerating the whole fixture is a re-labelling, not a merge: the labels are
judgements about specific turns, so new rows are added next to the old ones.
