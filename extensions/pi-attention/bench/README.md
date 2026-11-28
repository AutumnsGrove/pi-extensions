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

A **disagreement** is either *noise* (bannered when the label says the turn
needed nobody) or a *miss* (quiet when the label says it needed you). The miss
direction is the expensive one, and the test suite locks it at zero.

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
verdicts, 217 of them banners. Every distinct banner shape is in the fixture;
the quiet side is a sample of 25 shapes.

That window is one workload — PR-subscription loops on six repositories — and the
labels are one person's judgement about what deserved a banner. Both are the
point: the thresholds are being calibrated for that workload, and the judgement
being encoded is the one the banner was supposed to be helping.

## What it says now

At `needsYouAt 0.5`, `nothingToDoAt 0.85`:

```
banner cases  90/217 agree · 127 bannered with nothing to do (59%)
quiet cases   30/30 agree · 0 stayed quiet when it needed you
```

Almost all of the noise is on the rule side, and it survives every threshold:

| Case | Rows | Why it bannered |
| --- | --- | --- |
| a `pr.merged` batch | 17 | a merge the agent performed itself is not something to look at |
| a comment plus a passing check | 38 | `isInformational` needs *every* event to be a pass, so one bot status comment — or the user's own echo — flips the batch |
| a `head.updated` on its own | 7 | the agent's own push, delivered as a wake |
| an informational wake where the agent did work | 61 | see below |

The model side is not a threshold problem. In 52 of those 61 the model answered
`outcome: reported` at high confidence while `needs_you` sat below 0.5, and the
cascade treats two answers that disagree as fail-loud. Lowering
`nothingToDoAt` to 0.5 moves two rows in total:

```
needsYouAt 0.5 · nothingToDoAt 0.85 → banners 217, noise 127
needsYouAt 0.5 · nothingToDoAt 0.50 → banners 215, noise 125
needsYouAt 0.7 · nothingToDoAt 0.50 → banners 215, noise 125
```

So the defaults stay where they are until the rule changes in
[#94](https://github.com/AutumnsGrove/pi-extensions/issues/94) land. Changing a
number here would hide the disagreement rather than settle it.

## Adding a case

Take a row from `attention.jsonl` that the fixture does not already cover, copy
its compact inputs into a case, and write down what should have happened. Carry
`count` if the same shape recurs. If the live cascade asked the model, copy the
`answers` too; without them the case is reported as not replayable rather than
counted as agreement.

Regenerating the whole fixture is a re-labelling, not a merge: the labels are
judgements about specific turns, so new rows are added next to the old ones.
