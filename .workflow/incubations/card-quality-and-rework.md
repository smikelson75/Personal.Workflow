# Incubation - Card Quality and Rework After Approval

Status: incubating
Started: 2026-12-23
Updated: 2026-12-23

## Spark
- The Developer noticed more rework after `Card`s are created and reviewed, and asked whether giving agents a small slice each, with a little help from the orchestrator, would make `Card`s clearer and more complete.
- We are trying to understand what causes that rework, and which change to how `Card`s are written or checked would lower it.

## Current Mental Model
- **Where the rework comes from (counted in the nine phase files that hold a `Card Check` line: `workflow-core` P40-P43, `home-repo-workflow` P16-P18, `skill-review` P16-P17):** 18 of 24 `fix` `Card`s are mutation rounds. Most of the others come from `Review`, and often from gaps between `Card`s or in the spec.
- **`Card`s are written late in a full context (observed in the P44 and P45 planning Conversations):** all `Card`s of a `Phase` were written in one go at about 175K tokens. The first `Card Check` then found 9 faults in 6 of 10 `Card`s.
- **Current leaning:** a fresh agent finds what can be found by looking (existing code, limits, places nobody covered). It does not fix a hole in the reasoning, and separate authors create new mismatches. So better checking comes first, and one agent per `Card` second.

```text
orchestrator: shared outline (slices, scenario owners, Files, shared decisions)
        |
        v
one author per Card ──► Card + what it assumes / provides / leaves open
        |
        v
orchestrator: settle every open question and mismatch   <- must not be optional
        |
        v
algorithm Cards: run the method on awkward inputs       <- not tested yet
        |
        v
Card Check with the four extra searches                 <- best tested gain
        |
        v
Phase Review
```

### Test on past phases (2026-12-23)

**Setup:** the original `Card`s, before their `Card Check` fixes, were put back into snapshots of the repository from before each `Phase` was built. No agent was told what had gone wrong. A log check found no agent reading the finished plans. Reviewers ran on Sonnet 5.6 and authors on Opus 5.6.

**Known defects:** eight defects that were fixed after the `Card`s were approved.

| Known defect | Today's reviewer, rerun | With the four searches | Rewritten `Card` |
| --- | --- | --- | --- |
| P41 S11: two `Card`s read their data from different places | missed | missed | not rewritten |
| P43 S13: an Entry dropped and added again is taken for the old one | missed | caught | not rewritten |
| P43 S14: an old branch copy hides `main`'s `Relief` | caught | caught | not rewritten |
| P44 S13: own file matching instead of the workflow's rule | partly | caught | mostly avoided |
| P44 S14: no limit on command-line length | missed | missed | raised as an open question |
| P44 S15: a lint stop is missing from Setup Build | caught | caught | raised as an open question |
| P44 S16: a bug that was already in the code | missed | missed | not rewritten |
| P45 S08: a clean merge hides a moved line | missed | missed | still there |
| **Total caught** | **2, and 1 partly** | **4** | - |

| | Today's reviewer | With the four searches |
| --- | --- | --- |
| Tokens over the four phases | about 767K | about 799K |
| Time per `Phase` | 2m 15s to 2m 50s | 3m 6s to 4m 36s |

- **Rewritten `Card`s (P44 S02, P44 S05, P45 S02):** today's reviewer found 5 faults in the originals and 2 in the rewrites. The rewrite of P44 S02 also caused 1 new mismatch with S03, which was not rewritten. The cost was 134K to 187K tokens per author.
- **P45 S09 is not in the table:** the `Card Check` fix itself introduced it, so a fix pass can add defects too.

### The four searches that were tested
Added to the normal `card-reviewer` prompt, word for word:

1. Existing rule: for each Decision that says how something is read, matched, parsed, compared, or retried, search the repository for code or skill text that already does this, and compare the two rules.
2. Sibling places: for each event, state, or output a Card adds, search for every other place that must react to it, and report each one that no Card covers.
3. Card against Card: where two Cards use the same data or state, compare which source each reads, when, and in what form.
4. Worked cases: walk each Decision that states an algorithm through concrete cases: the same steps in another order, a repeat, a stale or missing copy, nothing, and very many.

### Why awkward inputs matter (P45 S08)
- The base file has `import b;` to `import e;`, then `run();`. One commit adds `import a;` after `import e;`, and a formatting commit moves it to line 1.
- The rewritten `Card`'s own merge step reported a clean merge and an empty diff, so the added line was hidden from `Review`.
- Its author had run the method, but only on the `Card`'s own scenarios, and none of them moves a line.

## What Fits vs. What Clashes

| Dimension | Initial Idea | Our Context & Take |
| --- | --- | --- |
| Small slice per agent | Clearer and more complete `Card`s | Fits for missed rules and dropped conditions. No gain on the `Card` with the hardest logic. |
| A little help from the orchestrator | The orchestrator steps back | Clashes: it has to own the outline and settle mismatches, or the gaps between `Card`s grow. |
| Delegation cost | Smaller context per author | `/work-planner` delegates only when a subagent costs less than doing the work in place. About 160K tokens per `Card` has to be earned back in avoided rework. |
| `Card Check` today | One check against the spec and the edited files | Fits: the four searches extend it with no new agent or step. |

## Tensions & Tradeoffs
- **More findings, more work:** on P43 the extended reviewer reported 10 faults and 1 contradiction, against 2 and 1. None of the extra faults that were checked was a false alarm, but not all were checked.
- **Open questions only help when someone acts on them:** two of the four defects that apply to the rewritten `Card`s were raised by the authors, not solved.
- **Mutation rounds are the largest group and nothing here lowers them.**
- **Simplest 80/20 baseline:** add only the four searches to `Card Check`. One author per `Card` adds fewer faults at the start and earlier questions, for about 160K tokens per `Card` and a new reconciling step.
- **Assumptions to verify:**
  - The gain holds on a new `Phase`. The searches were written after the defects were known, and each version ran once per `Phase`, so luck may explain part of it.
  - One author per `Card` works from a real outline. The test outline was the original `Card`s without their `Decisions`, `Patterns`, and `Do not`, so slices and scenarios were already good.
  - Trying awkward inputs finds unknown defects. It was shown only with an input that was already known to fail.
  - A full context causes the faults. It was observed next to them, not tested as the cause.

## Sources
- none

## Open Threads
- Would "Card against Card" work better as a check of its own? It missed P41 S11, which is exactly that kind of defect.
- Which `Card`s are hard enough to be worth an author of their own?
- What drives the mutation rounds, and does that belong in its own incubation?
- Two gaps that the extended reviewer found are still on `workflow/workflow-core-p45` at `a436198`, both in `core/skills/pull-work/SKILL.md`:
  - The re-check at `Branch Landing` enters `## Review` at `- Routing:`, after the `- Formatting commits:` line, so nothing there says to pass on the `Review part:` lines.
  - `- Exit 1:` in `## Mutation Fix Rounds` does not name `Formatting commit failed`, which `mutation-round.mjs` can print.

## Pick Up Here
- Run the normal and the extended `Card Check` side by side on the next new `Phase`, before anyone knows its defects, and compare both with what `Review` finds later. If the extended one still wins, take the four searches to `/brain-storm`.
