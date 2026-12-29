# Incubation - Git-Backed Archival and Retrieval

Status: incubating
Started: 2026-12-29
Updated: 2026-12-29

## Spark
- Split out of `.workflow/incubations/cross-product-simplification.md` (Bridge Follow-up) so that it can be planned and queued as its own `Feature`, directly after Lean Verification & Module `Card`s.
- Goal: remove completed `phase-NN.md` files and finished `Incubation`s from the working tree quickly, and keep them easy to find through one shared Git-history retrieval path.

## Current Mental Model
- Carried-over leaning: Git already is the archive. Delete a file once its work has landed, and read it back from history on the rare occasion that something needs it. No archive folder and no tombstones.
- The payoff is mostly a clean tree and fewer stale search hits, not tokens: the 2026-12-19 audit in `graduated/feature-queue.md` found completed phase files at ~76% of `.workflow/` bytes but ~0% of active token use.

```text
  Phase completes          Feature lands in all its Products, or note is dropped
        |                                      |
        v                                      v
  delete phase-NN.md                    delete the Incubation
        |                                      |
        +------------------+-------------------+
                           v
                  Git history (the archive)
                           |
             one shared retrieval path
              |                      |
              v                      v
     skill-review Handoffs    small on-demand skill
     (code-level lookup)      (Developer or agent asks)
```

### Observed on 2026-12-29 (`main` at `e8dca63`)
- 96 phase files, 4.09 MB in total; every row in the four `Plan` indexes is `completed`. The source note measured 77 files / 2.70 MB.
- The source note's "0 live readers" no longer holds as written. Found by reading code, not by running a deletion:
  - `core/skills/pull-work/scripts/card-check.mjs` (`cardLines`) searches the phase files from the highest number down, so it can fall through to a completed one.
  - `core/tools/skill-review/src/handoffs.mjs` measures a `Plan` folder from the `.md` files on disk.
  - Each `plan.md` index row links to its phase file; those links would break.
- `handoffs.mjs` lists only `.md` files directly inside `.workflow/incubations/`. The notes moved to `graduated/` in `1bff01c` are therefore already outside its lookup, so any Handoff still pending on them may no longer be offered.

## What Fits vs. What Clashes

| Dimension | Initial Idea | Our Context & Take |
| --- | --- | --- |
| **Completed `phase-NN.md`** | Delete on `Branch Landing` | **Fits:** no completed phase file is part of active work, *but* the readers above need a defined answer first |
| **Finished `Incubation`s** | Delete once the `Feature` lands in all its `Product`s | **Tension with today's practice:** implemented notes now move to `graduated/`, and dropped ones are deleted. Pick one convention |
| **`skill-review` Handoffs** | Read deleted artifacts from Git | **Real dependency:** `skill-review` R55 reviews an artifact as it was before the using Conversation, and a pending Handoff has no time limit |
| **`Feature Queue` `source`** | Delete the note behind a queued `Feature` | **Clashes if too early:** an open Entry whose `source` file is gone shows a `Mismatch:` line, so deletion has to wait until the Entry is done |

## Tensions & Tradeoffs
- **When to delete a phase file:** in the landing commit (clean at once), or when the next `Phase` is planned (keeps the last one at hand for follow-ups).
- **Retrieval surface:** code-level lookup only for `skill-review`, or also a skill that people and agents call.
- **Simplest 80/20 baseline:** delete completed phase files and landed notes, teach `handoffs.mjs` to read from Git, and document one `git log` / `git show` recipe. The heavier version adds a retrieval skill, which pays off only if lookups turn out to be frequent.
- **Assumptions to verify:**
  - That nothing else reads completed phase files (the list above comes from a search, not from a trial deletion).
  - Whether pending Handoffs really disappear for notes in `graduated/`.
  - How often anyone needs a deleted file back.

## Sources
- `.workflow/incubations/cross-product-simplification.md` and `.workflow/incubations/graduated/feature-queue.md` (2026-12-19 footprint audit).
- Local code and specs: `card-check.mjs`, `handoffs.mjs`, `skill-review-spec.md` R55, `.workflow/plans/*/plan.md`.

## Open Threads
- Does the `graduated/` folder stay, or does Git history replace it?
- Do `Session`s get the same treatment later, or are they out of scope here?
- Should index rows in `plan.md` keep a commit reference in place of the file link?
- Is a one-time cleanup of the existing 96 phase files part of this `Feature`?

## Pick Up Here
- Settle the `graduated/` folder versus delete-and-retrieve, because that decides what the retrieval path must cover.
