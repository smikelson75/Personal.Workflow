# Incubation - Card Quality, Phase Slicing, and Rework

Status: incubating
Started: 2026-12-23
Updated: 2026-12-25

## Spark
- Started from noticing rising rework after `Card`s are created and approved, and expanded after `workflow-core` P46–P48 and `home-repo-workflow` P19 each took ~2.5–3.7 hours with heavy rework between `/work-planner` and `/pull-work`.
- We are trying to understand what actually drives 3-hour `Phase`s and post-approval rework, and how to deliberately reshape `Phase` overhead, engineering briefs, `Card` checking, and `Phase`/`Card` slicing (one vertical slice per `Phase`, disjoint module `Card`s with a walking-skeleton first `Card`).

## Current Mental Model
- **Current focus (Developer, 2026-12-25):** the first `Relief` should move full test runs to the end of the `Phase`. That needs a clear picture of the `Gate` and of how fixes are applied and tested (mapped below). The other facets come after it.
- **Two independent reviews (2026-12-23) grounded the 3-hour `Phase` problem in hard data** (`docs/research/phase-slicing-and-rework-antigravity.md` covering `workflow-core` P41–P48 phase files and `main` landing timestamps; and `docs/research/claude-phase-time-and-slicing-review.md`, a companion Claude Opus 5.6 review of P19 and P48 `Conversation Log`s):
  - **Planned `build` `Card`s are NOT where the 3 hours go (observed in P19 and P48 `Conversation Log`s):** building all planned slices took **12 minutes** in P19 (out of 2h 36m) and **15 minutes** in P48 (out of 3h 27m), with **0 engineer retries** on `build` `Card`s across P41–P47.
  - **Where the ~3 hours actually went (observed in P19 and P48 transcripts + P44–P48 `main` landings):**
    - **Repeated slow `Gate` suite runs + flaky timed test under load:** one `Gate` acceptance pass takes **8–15.5 minutes** (276 acceptance files vs. 28 unit files; **933 unit tests ran in 1.1 seconds**). In P48, 4 `Gate` runs + 1 deferred run took ~45m, and `[R194-31]` timing out under parallel load cost ~90m across two `/work-planner` bounces.
    - **Mutation gate friction & approval waits:** across P44–P48 and P19, **35 planned `Card`s expanded into 53 added `Card`s (60% rework)**—17 from mutation testing (the #1 group), 16 test cases for fixes, 14 `Review` fixes, 6 `Gate` fixes. In P19, waiting on 3 mid-`Gate` `Waiver` approval prompts cost **51.5 minutes** (one prompt sat 49m). In P48, zero-survivor enforcement deadlocked 3 rounds (`S06–S09`, 23m) and forced a `/work-planner` bounce (`S10`) over 1 incidental-ordering mutant (`lint-record-core.mjs:118`).
    - **Over-pinned `Card`s written late in a full context (observed in P44–P47):** all `Card`s of a `Phase` were written at ~175K tokens (with `workflow-core-spec.md` at 408 KB and `plan.md` at 46 KB). Several post-build defects (P44 S13 `fs.globSync`, P45 S08 clean merge, P47 S11 usage line) were written directly into `Card` `Decisions` by `/work-planner` and obeyed verbatim by engineers.
    - **Missing engineering craft & unit-test briefs:** `junior-engineer.agent.md` and `senior-engineer.agent.md` spend ~65% of their lines on workflow rules, give no coding craft principles (e.g., reuse existing helpers, refuse unsupported input, avoid dead guards), and leave unit-test thoroughness to one vague sentence with no coverage feedback inside `Done when`.
- **Emerging two-part direction (current leanings, unverified):**
  1. **Lower fixed `Phase` cost first** (before making `Phase`s smaller, otherwise smaller `Phase`s multiply fixed overhead): isolate load-sensitive timed tests outside the parallel suite, defer `Waiver` approvals to once at `Branch Landing`, let `/pull-work` handle behavior-preserving `Gate` fixes without bouncing to `/work-planner`, and address zero-survivor mutation churn (branch coverage in `Done when` + reconsidering 100% whole-file mutation).
  2. **Rethink `Phase`/`Card` slicing + craft brief for code quality and test speed:** treat the `Phase` as one thin vertical slice owning a few lean acceptance tests, and each `Card` as one cohesive module with disjoint `Files` and fast unit tests—opened by a **walking-skeleton `Card` 1** that locks contracts with one thin working end-to-end path before parallel module `Card`s fan out. Pair with a concise good-code brief, the focused ESLint/SonarJS linter (P44–P48), and extended `Card Check` searches.

```text
[1. LOWER FIXED PHASE COST FIRST]
  - Move full test runs to the end of the Phase   <- first Relief, being explored
  - Isolate timed/load-sensitive tests from parallel Gate
  - Defer Waiver approvals to once at Branch Landing
  - Behavior-preserving Gate fixes stay in /pull-work (no /work-planner bounce)
  - Shift unit coverage left (Done when coverage) + revisit 0-survivor whole-file Gate
                     |
                     v
[2. NEW PHASE / CARD SPLIT (1 Phase = 1 Vertical Slice)]
  Card 1 (Walking Skeleton): contracts/interfaces + 1 thin path working end-to-end
                     |
                     v  (disjoint Files — parallel wave)
  Wave 2 (Cohesive Modules): 1 Card = 1 module + full fast unit suite + lint/coverage
                     |
                     v
  Final Wiring: connect remaining paths + pass a FEW lean Phase acceptance tests
                     |
                     v
[3. UPSTREAM QUALITY LEVERS]
  - Short good-code brief (planner + engineers): reuse existing rules, refuse
    unsupported input, no dead guards, pure logic apart from I/O
  - Pin contracts/invariants (not Haiku-style prose pseudo-code)
  - Card Check with the 4 extra searches (tested below)
```

### How the `Gate` and Fixes Work Today (read in `pull-work/SKILL.md` and `gate-suites.mjs` on `main`, 2026-12-25)

```text
Cards built (each runs only its own tests)
     v
GATE   1 test suite         pass 1 full; later passes leave out sibling Products
       2 traceability       reads the saved results of step 1, starts no test
       3 locked tests unchanged
       4 mutation           unit suites only
     v
REVIEW, three lenses        read the diff
     v
deferred sibling suites -> Phase completed -> Branch Landing
```

| Fix comes from | How the fix is tested | What runs next |
| --- | --- | --- |
| `Gate` failure (`Triage`) | its own tests, usually after a trip to `/work-planner` | whole `Gate` again |
| Mutation survivor | its own tests, then a mutation rerun | the `Gate` continues |
| `Review` finding | regression tests locked first, then its own tests | whole `Gate`, then `Review` of the fix |

- **Part of the idea exists:** later passes already defer sibling suites. This helps `workflow-core` little, because its reduced pass was still 2,294 of 3,470 tests in P48.
- **What allows the move:** mutation and `Review` do not read the suite results. Only traceability does, and it refuses results from another commit, so it has to move with the suite.
- **What it could save (inferred, not tested):** P48 ran the `Gate` suite 4 times plus 1 deferred run, about 45 minutes in total.

### Earlier Experiment: `Card Check` Backtest on Past Phases (2026-12-23)

**Setup:** Original `Card`s (before `Card Check` fixes) were restored into pre-`Phase` snapshots for P41, P43, P44, and P45. No agent was told what had gone wrong; a log check confirmed no agent read finished plans. Reviewers ran on Sonnet 5.6 and authors on Opus 5.6.

**Known defects (8 defects fixed after `Card` approval):**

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

- **Cost of extended `Card Check`:** ~799K tokens vs. ~767K for today's reviewer over the 4 phases (3m 6s to 4m 36s per `Phase` vs. 2m 15s to 2m 50s).
- **One author per `Card` (P44 S02, P44 S05, P45 S02):** dropped initial faults (5 → 2), but cost 134K–187K tokens per author, introduced 1 new cross-`Card` mismatch (S02 vs. S03), and still missed the hardest logic defect (P45 S08: clean merge hiding a moved line, because its author tested only the `Card`'s own scenarios). P45 S09 was introduced by the `Card Check` fix pass itself.
- **Four extra searches tested in `card-reviewer`:** (1) *Existing rule* — search repo for code/skill text already doing the same read/match/parse/compare/retry; (2) *Sibling places* — search every other place that must react to a new event/state/output; (3) *Card against Card* — compare data sources, timing, and shapes where two `Card`s share state; (4) *Worked cases* — walk algorithm `Decisions` through reordered, repeated, stale/missing, empty, and very large inputs.

### Later Check of Mutation Rounds (comparison of both research documents, 2026-12-23)

| Fix rounds in P44-P48 and P19 | Survivors targeted | Killed by new tests |
| --- | --- | --- |
| First round of each `Phase` | 164 | 140 (85%) |
| All later rounds | 46 | 3 (7%) |

- **Reading:** the first round finds real test gaps. Later rounds mostly argue about equivalent mutants. This points to one fix round per `Phase`, with what survives asked about once at `Branch Landing`.
- **Against a score threshold:** the 98.9-99.7% scores were measured after a fix round. Estimated first-`Gate` scores were about 89% (P46, P19), 92% (P44), and 94% (P48). A 90% threshold would have passed P44 and P48 with 52 survivors that new tests later killed.
- **Against changed-lines only:** no survivor in P46-P48 was on an older line; about 20 of 48 were in P44 and P45.
- **Defects written into `Decisions`:** 4 of 14 `Review` fixes (P44 S13, P45 S08, P45 S09, P19 S17) and the P47 S11 `Gate` fix. All five came from `senior` `Card`s, which weakens the idea that Haiku causes them.

## What Fits vs. What Clashes

| Dimension | Initial Idea / Proposal | Our Context & Take |
| --- | --- | --- |
| **Vertical slice at `Phase` level + 1 module per `Card`** | Split work by files/classes with interfaces first for parallel speed | **Fits for code quality & test speed, not build speed:** `build` only took 12–15m (parallelism saves minutes, not hours), *but* disjoint module ownership stops 3–7 `Card`s colliding on one file, keeps one rule in one module, and shifts combinatorial tests into the 1.1s unit suite. **Key refinement:** `Card` 1 must be a *walking skeleton* (contracts + 1 working end-to-end path), not interfaces on paper alone. |
| **Full test runs at the end** | Run the full suite once, after mutation and `Review` | **Fits, with a late-surprise risk:** nothing before the end needs the suite except traceability. A fix that breaks something elsewhere would show up after `Review` has passed, and its repair needs another `Review` and another full run. |
| **Smaller `Phase`s** | One outcome per `Phase` (split when outcome needs `"and"`) | **Clashes unless fixed `Phase` cost drops first:** at 8–15m per `Gate` pass + approval waits, doubling `Phase` count without cutting fixed overhead slows total delivery. |
| **Good-code brief for agents** | Brief agents on what constitutes good code | **Fits (keep short & concrete):** focus on reusing existing repo rules, refusing unsupported input over custom decoders (P19 S14/S17), adding no dead guards (equivalent-mutant smell), separating pure logic from I/O, and writing boundary-complete unit tests. Pair with turning on the focused ESLint/SonarJS linter (P44–P48). |
| **Complexity / duplication `Review Lens`** | Repurpose one post-build `Review Lens` to flag duplication & needless complexity *(Claude proposal)* | **Open tension / clash risk:** every blocking `Review` finding triggers a regression test + fix `Card` + 8–15m `Gate` rerun. Duplication/complexity fits better in focused lint (17ms, 0 tokens), upfront briefs, or an *advisory-only* `Branch Landing` note. |
| **Mutation gate rework (32% of added `Card`s)** | Defer `Waiver` approval questions to `Branch Landing` *(Claude)* vs. also shift branch coverage into `Done when` & relax 100% whole-file mutation *(Antigravity)* | **Both address different halves:** deferring prompts eliminates P19's 51.5m human wait; P48's 23m 3-round deadlock over 1 incidental-order mutant (`S06–S10`) needs a rule change. **Later data favors a cap of one fix round** over a threshold or changed lines only (see the mutation check above). |
| **Over-pinned prose `Card`s & `junior` (`Tier`)** | One author per `Card` or extended `Card Check` | **Unresolved tension:** `Card Check`'s 4 searches are cheap (+32K tokens across 4 phases), but micro-pinning internal algorithms in prose for Haiku (`junior-engineer`) while planning over a 408 KB spec directly injects planner bugs. Module-level `Card`s with pinned *contracts* (not pseudo-code) favor mid-tier coders (`senior-engineer`). |

## Tensions & Tradeoffs
- **Early signal vs. suite cost:** a full run early finds breakage in other code before mutation and `Review` spend time on it. A full run at the end is paid once when nothing breaks. How often a fix breaks something outside its own tests decides which is cheaper, and that has not been counted.
- **The queued `Relief` does not match this direction:** `card-check-searches-aun76` in the `Feature Queue` says "add the four searches". It needs a change through `/queue` before anyone pulls it.
- **Fixed `Phase` cost vs. `Phase` size:** Until `Gate` runs shrink from 8–15m (by isolating timed tests and moving combinatorial edge cases from slow subprocess acceptance tests into the 1.1s unit suite), slicing into smaller `Phase`s increases total `Gate` time.
- **TDD locking under module-level `Card`s:** When `Phase`s own only a few black-box acceptance tests and Wave 2 `Card`s build internal modules, what locks quality on Wave 2? Competing options: (a) `test-author` locks contract unit tests before Wave 2, or (b) the Wave 2 module engineer writes unit tests enforced by branch coverage in `Done when` + `Review`, while `test-author` locks the lean `Phase` acceptance tests.
- **Blocking vs. advisory code-quality review:** Catching duplication/over-engineering (like P19's custom UTF-8 decoder or 5 copies of `core.ignorecase`) is high value, but making a `Review Lens` block on subjective complexity risks re-introducing multi-round `Gate` churn.
- **Zero-survivor mutation vs. pragmatic mutation:** Equivalent mutants sometimes expose real dead guards (P19, P48 S10), *and* sometimes burn 30+ minutes proving regex/ordering equivalence at 99.5% score. Need to decide where the cutoff sits (changed-lines only? score threshold + 0 `NoCoverage`? auto-allow trimming untestable dead guards without bouncing to `/work-planner`?).
- **Contract adjustments mid-`Phase`:** Under 1-module-per-`Card`, an engineer may discover a contract flaw in Wave 2; allowing lightweight contract amendments without a full `/work-planner` replan trades strict `Card` immutability for lower bounce overhead.
- **Simplest 80/20 baseline (ordered for fastest payoff):**
  1. **Cut fixed `Phase` cost immediately:** move full test runs to the end, isolate timed/load-sensitive tests outside the parallel `Gate`, defer `Waiver` approvals to once at `Branch Landing`, let `/pull-work` handle behavior-preserving `Gate` fixes without bouncing to `/work-planner`, and enable the focused `node-esm` linter already built in P44–P48.
  2. **Add a 1-page craft brief + `Done when` branch coverage + the 4 `Card Check` searches** (low cost, zero new agents, directly targets thin unit tests and duplicated rules).
  3. **Run one live trial (`home-repo-workflow` P20 or next `workflow-core` `Phase`) of the new split** (1 vertical slice per `Phase`, walking-skeleton `Card` 1, disjoint module `Card`s with pinned contracts + unit suites, few lean acceptance tests) and compare wall time, rework ratio, and waiting time against P19 and P48 before rewriting `/work-planner` broadly.
- **Assumptions to verify:**
  - Whether one full run at the end saves time in practice. A late failure adds a fix, a `Review`, and another full run.
  - Whether timed tests still need isolating. P48 S13 fixed the slow script behind `[R194-31]` (its trial copy ran in 3 seconds, not 20).
  - Whether P19 and P48's timing breakdown (12–15m build vs. 8–15m `Gate`s + 51.5m/90m stalls) is representative of P46, P47, and non-`Personal.Workflow` `Project Repo`s.
  - Whether adding branch coverage to `Done when` + a craft brief cuts Gate mutation rounds sharply without changing the 0-survivor rule, or whether 0-survivor whole-file mutation must also be relaxed.
  - Whether the 4 `Card Check` searches hold their gain on a brand-new `Phase` (backtest searches were written after defects were known). A fairer replay is possible: P48 and P19 were planned after the searches, and git holds their `Card`s from before `Card Check` (`f163b1a` and `3d3d28c`).
  - Whether walking-skeleton `Card` 1 prevents late integration surprises when Wave 2 module `Card`s run in parallel.
  - Whether dropping Haiku (`junior`) micro-pinning in favor of contract-pinned mid-tier (`senior`) module `Card`s lowers total token + rework cost.

## Sources
- Local research & backtest notes:
  - `docs/research/phase-slicing-and-rework-antigravity.md` — Antigravity analysis of `workflow-core` P41–P48 phase files, `main` landing timestamps (P45–P48), agent briefs, inverted test pyramid (276 acceptance vs. 28 unit files), and 3-Wave Disjoint-Module slicing proposal.
  - `docs/research/claude-phase-time-and-slicing-review.md` — companion Claude (Opus 5.6) review (2026-12-23) of `home-repo-workflow` P19 (`34028878`, `e2e9b51f`, `27011fa8`) and `workflow-core` P48 (`03e8f64a`, `7b00c569`, `70618dfb`, `3b3ed422`, `4acb1610`, `cc473f74`, `5f339b58`) `Conversation Log`s, phase files, and unit-test speed (933 unit tests in 1.1s vs. 8–15m `Gate` runs).
  - `docs/research/pull-work-session-review-p34-p35.md` — earlier wall-clock baseline showing 8.5m full `Gate` runs at 2,244 tests.
  - `docs/research/full-gate-performance-analysis.md` (2026-12-15, uncommitted in the `gate-issues` worktree) — P14 `Gate` timing: the suite took 96.7% of 5m 36s, mostly `git` and `node` process starts on Windows. Its option of a scoped pass between fixes is partly built.
  - Comparison of the two 2026-12-23 research documents, in Claude Code Conversation `80f66d9c` — mutation rounds, first-`Gate` scores, and defects traced to `Decisions`.
  - Backtest of extended `Card Check` and per-`Card` authors on pre-fix snapshots of `workflow-core` P41, P43, P44, and P45 (2026-12-23).

## Open Threads
- **Full runs at the end:** how often did a fix in P44-P48 and P19 break something outside its own tests, and when was it found?
- **What still runs early:** does anything replace the first full run, such as only the suites that touch the changed files?
- **Later facets:** the Developer named three to take up after the first `Relief`. They may be the three tradeoffs below (mutation policy, complexity checks, `Wave 2` test locking); not confirmed.
- **Two copies of this note:** `main` holds an older version. This one continues the version at `e48849b` on `workflow/workflow-issues`.
- **Mutation gate policy:** Is deferring `Waiver` prompts + adding `Done when` branch coverage enough, or should mutation also move to changed-lines-only / score threshold (and allow `/pull-work` to trim untestable dead guards like P48 S10 in-session)?
- **Code-quality enforcement point:** Keep `Review Lens`es strictly defect-only (relying on focused ESLint/SonarJS + upfront craft brief), or add an advisory/blocking complexity & duplication pass?
- **Wave 2 unit/contract test ownership:** Should `test-author` lock contract unit tests before Wave 2, or should the module engineer author them under a branch-coverage gate while `test-author` locks only the `Phase`'s lean black-box acceptance tests?
- **`Tier` & micro-pinning:** Should module-level `Card`s default to contract-pinned `senior` (reserving `junior` for purely mechanical edits), and how does this interact with `cross-product-simplification.md` Track C (shrinking the 408 KB spec context)?
- **Carryover gaps spotted in the earlier P45 backtest (seen on `main` at `f7a02ba`, not rechecked since, in `core/skills/pull-work/SKILL.md`):**
  - `Branch Landing` re-check enters `## Review` at `- Routing:`, after `- Formatting commits:`, so nothing there tells it to pass `Review part:` lines.
  - `- Exit 1:` in `## Mutation Fix Rounds` does not name `Formatting commit failed`, which `mutation-round.mjs` can print.

## Pick Up Here
- Answer first: when a fix breaks something outside its own tests, how late in the `Phase` is it acceptable to find out? Count how often that happened in P44-P48 and P19 to support the answer, then shape the first `Relief` around moving full test runs to the end.
- Before building, change the queued `Relief` through `/queue`.
- Keep for after the first `Relief`:
  1. **Mutation:** one fix round per `Phase` with survivors asked about at `Branch Landing`, and branch coverage in `Done when`?
  2. **Complexity and duplication:** focused lint plus a craft brief, or a `Review Lens`?
  3. **`Wave 2` tests and `Tier`:** does `test-author` or the module engineer lock them, and do module `Card`s stop pinning algorithms?
  4. **`Card Check`:** add the four searches, after a replay on P48 and P19 if wanted.
