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

There are 10 today, all a wake whose only event was `head.updated`. The poller
strips those from a batch and refuses to deliver one left empty
(`pi-pr-subscribe` a8ffdc3), so the shape disappeared mid-window while the log
still holds the rows from before it did. Drop the marker when the shape can
happen again.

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
banner cases  90/208 agree · 118 bannered with nothing to do (57%)
quiet cases   29/29 agree · 0 of them bannered (0%) · 0 stayed quiet when it needed you
historical    10 replayed but not scored: a head move on its own is no longer delivered
```

The noise splits evenly: 59 rows are rules that banner a delivery nobody asked
for, and 59 are the model disagreeing with itself. No threshold touches the first
half:

| Case | Rows | Why it bannered |
| --- | --- | --- |
| a comment in the batch | 38 | `isInformational` needs *every* event to be a pass, so one bot status comment — or the user's own echo — flips the batch |
| a `pr.merged` batch | 17 | a merge the agent performed itself is not something to look at |
| a settled batch, a review, or a close | 4 | the checks passed, the review was a comment, the close was asked for |
| an informational wake where the agent did work | 59 | see below |

The model side is not a threshold problem either. In 58 of those 59 the
`needs_you` bool sat below 0.5 while the outcome answer said otherwise — 51 chose
`reported` (49 of them at 0.5 or above), 4 chose `blocked`, and 3 chose
`nothing_to_do` at 0.67, 0.67 and 0.37 — and the cascade treats two answers that
disagree as fail-loud. The 59th is a plain `needs_you` of 0.51. A lower
`nothingToDoAt` reaches only those two 0.67 rows; the other 56 are the model
contradicting itself, and no number fixes that. It is the whole of the movement
below:

```
needsYouAt 0.5 · nothingToDoAt 0.85 → banners 208, noise 118
needsYouAt 0.5 · nothingToDoAt 0.50 → banners 206, noise 116
needsYouAt 0.7 · nothingToDoAt 0.50 → banners 206, noise 116
```

So the defaults stay where they are until the rule changes in
[#94](https://github.com/AutumnsGrove/pi-extensions/issues/94) land. Changing a
number here would hide the disagreement rather than settle it.

## Adding a case

Take a row from `attention.jsonl` that the fixture does not already cover, copy
its compact inputs into a case, and write down what should have happened. Carry
`count` if the same shape recurs. If the live cascade asked the model, copy the
`answers` too; without them the case is reported as not replayable rather than
counted as agreement. Mark it `historical` if the current tree can no longer
deliver the shape, and say which change removed it.

Regenerating the whole fixture is a re-labelling, not a merge: the labels are
judgements about specific turns, so new rows are added next to the old ones.
