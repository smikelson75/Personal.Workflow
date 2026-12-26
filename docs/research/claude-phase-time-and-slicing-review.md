# Phase time and slicing review: P19 and P48

**Author:** Claude (Opus 5.6), at the Developer's request
**Date:** 2026-12-23
**Status:** Research and opinion. Nothing here is approved or built.

## Question

Phases take about 3 hours, with constant rework between `/work-planner` and `/pull-work`. The Developer suspected three causes:

- Work is split the wrong way.
- Agents are not told what good code is.
- There are too few unit tests.

## Answer

Slicing is not why a phase takes 3 hours. The planned slices were built in 12 to 15 minutes. Most of the remaining time went to suite runs, one test that fails under load, approval waits, and rework.

The proposed split is still worth trying. One vertical slice per phase and one module per card should improve the code and the tests. It will save little build time.

## Sources

- Git history and reflog of this repository, 2026-12-21 to 2026-12-23.
- Claude Code transcripts of `home-repo-workflow` P19: `34028878`, `e2e9b51f`, `27011fa8`.
- Claude Code transcripts of `workflow-core` P48: `03e8f64a`, `7b00c569`, `70618dfb`, `3b3ed422`, `4acb1610`, `cc473f74`, `5f339b58`.
- The phase files of `workflow-core` P28 to P48, `home-repo-workflow` P12 to P19, and `skill-review` P12 to P17.
- The `work-planner` and `pull-work` skills, `PHASE-FORMAT.md`, and the agent files in `core/agents/`.

This machine has no transcripts for P46, P47, or the first hour of P48.

## Where the time went

### P19: 2h 36m, from 19:55 to 22:31

| Step | Minutes |
|---|---|
| Planning, card check, acceptance tests, approval | 21 |
| Building the planned slices | 12 |
| First gate suite run | 15.5 |
| First mutation round | 4.5 |
| First review and its fixes | 15 |
| Second gate and mutation round | 4.5 |
| Second review and its fix | 9 |
| Third gate and mutation round | 9 |
| Waiting for approval of equivalent mutants, 3 questions | 51.5 |
| Last review and deferred suites | 13 |

One of the three questions waited 49 minutes. The limit is 3 new equivalent mutants per gate run. P19 had 6, 5, and 5. Three of the last 5 had been approved in the round before. They came back because a fix rewrote their lines.

### P48: 3h 27m, from its first plan commit at 16:15 to landing at 19:42

| Step | Minutes |
|---|---|
| Finishing the plan and locking tests | 8 |
| Building the 5 planned slices | 15 |
| No transcript | 36 |
| First gate, 3 mutation rounds, blocked | 23 |
| `/work-planner`, S10 | 6 |
| S10, second gate, investigation | 43 |
| `/work-planner`, S11 | 10 |
| S11 and S12, third gate | 17 |
| `/work-planner`, S13 | 14 |
| S13, fourth gate, mutation, review, deferred suites, landing | 34 |

- The gate suite ran 4 times and the deferred suites ran once. Together they took about 45 minutes.
- `[R194-31]` failed the first three gates. It passes alone and hits its 45-second limit when the full suite runs beside it.
- That test cost about 90 minutes after the second gate. P46 S14 had already tried to fix the same timeout.
- The run went back to `/work-planner` three times. The first return came from one mutant on `lint-record-core.mjs` line 118. The other two came from `[R194-31]`.
- One scratch-copy experiment during the investigation took 28 minutes.

## Rework

P44 to P48 and P19 planned 35 cards and added 53.

| Phase | Planned | Added |
|---|---|---|
| P44 | 6 | 11 |
| P45 | 4 | 5 |
| P46 | 5 | 12 |
| P47 | 8 | 5 |
| P48 | 5 | 9 |
| P19 | 7 | 11 |

The 53 added cards:

- 17 came from mutation testing. This includes P48 S10, which removed code that no test could judge.
- 16 wrote test cases for a fix.
- 14 fixed a review finding.
- 6 fixed a gate failure.

## The Developer's theories

### Agents are not told what good code is: confirmed

- Cards pin names, data shapes, error text, and library calls. P19 S03 holds 16 scenarios and a long list of pinned decisions. The engineer agent files have no definition of good code.
- `code-review.agent.md` tells reviewers to skip style, naming, and preference. No lens looks for needless complexity.
- Three of the 14 review fixes corrected how a path is matched: P44 S13, P46 S13, and P46 S17. Five `pull-work` scripts each mention `core.ignorecase`.
- P19 review round 1 found that `fix` and `format` changed bytes that are not valid UTF-8. S14 added a custom decoder. S17 then fixed a defect in that decoder. Refusing such a file would have needed neither.
- Several P19 equivalent mutants stand on guards and shortcuts that change no result. An equivalent mutant can be a sign of code that is not needed.

### Too few unit tests: true, but not shown to cause the rework

- Unit suites import 30 of 153 production modules.
- Files that a unit suite imports needed 0.28 review fixes per build edit. Other files needed 0.20. This does not show that missing unit suites cause review defects.
- Speed is the stronger reason to add unit tests. All 933 unit tests ran in 1.1 seconds. One P48 gate suite run took 8 to 12 minutes, and the first P19 run took 15.
- The planner requires unit tests only for cards that touch mutated production code. Everywhere else they are the engineer's choice.

### Interfaces first, so slices can run in parallel: little time to gain

- P19 S03 to S06 all edit `lint-check.mjs`, so they ran one after another.
- The build took 12 minutes. Running all of it in parallel could save only part of that.
- Shared contracts help quality more than speed, because each rule gets one module.

## Proposed way to split work

### Phase

- A phase is one vertical slice. It delivers one thing that a user can newly do.
- Split the phase when its outcome needs the word "and".
- The number of phases is the number of separately useful outcomes.
- The phase owns a few acceptance tests. Cards do not own them.

### Card

- A card is one module with a public contract and unit tests.
- Two cards of a phase never edit the same file.
- The first card sets the contracts and makes one thin path work end to end. Interfaces with no working path would lock in guesses.
- An engineer can propose a contract change without a full replan.

The main risk is that integration defects appear later than today. The working path in the first card is there to lower that risk.

## Recommended order of change

1. Lower the fixed cost of a phase. Smaller phases would repeat that cost more often.
   - Run tests that have a time limit alone, outside the parallel suite.
   - Collect equivalent mutants and ask about them once, at `Branch Landing`.
   - Let `/pull-work` handle a gate fix that changes no expected behavior.
2. Write a one-page good-code brief for the planner, the engineers, and the reviewers.
   - Search for an existing rule before writing one.
   - Refuse unsupported input.
   - Add no guard that cannot trigger.
   - Keep logic apart from file and process work.
3. Change one review lens to look for duplication and needless complexity. For a rare input, prefer refusing it over supporting it.
4. Try the new split on P20 only. Compare total time, added cards per planned card, and waiting time with P19.

More card checking can wait. The incubation `card-quality-and-rework.md` found that nothing it tested lowers the mutation rounds.

## Limits of this review

- Only P19 and P48 have a time breakdown. Two phases may not represent the others.
- Step times come from commit and transcript timestamps, rounded to the half minute or minute.
- The unit-suite comparison is rough. It uses today's imports for past phases and does not weigh file size or difficulty.
- No proposal here has been tested.

## Related notes

- `.workflow/incubations/card-quality-and-rework.md`
- `.workflow/incubations/scoped-card-suites.md`
- `.workflow/incubations/mutation-timeouts-and-fix-rounds.md`
- `docs/research/pull-work-session-review-p34-p35.md`, which found on 2026-12-16 that suite runs took most of the time in P34 and P35
