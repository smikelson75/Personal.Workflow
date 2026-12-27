# Incubation - Card Quality, Phase Slicing, and Rework

Status: incubating
Started: 2026-12-23
Updated: 2026-12-27

## Spark
- Started from noticing rising rework after `Card`s are created and approved, and expanded after `workflow-core` P46–P48 and `home-repo-workflow` P19 each took ~2.5–3.7 hours with heavy rework between `/work-planner` and `/pull-work`.
- Escalated sharply on 2026-12-27 while building **The First `Relief` (`late-phase-checks-g51p5`, `workflow-core` P49, landed as `4f89ca3`)** itself: P49 ran **6h 31m active time** (10h 46m gross minus a 4h 15m sleep gap), expanding from **17 planned `Card`s into 42 `Card`s**, **64 subagents**, **2 context compactions**, and **3,741 tests**—confirming that P49's `Relief` cuts ~2h of Gate/mutation churn while leaving two large, permanent traps untouched.
- We are trying to reverse this worsening trend—next with a tight, 2-lever **Second `Relief`** (`workflow-core`, ≤4 `Card`s), then measuring before touching `phase-lead` or building the testing `Feature`.

## Current Tensions & Tradeoffs

> Placed at the top on 2026-12-27 so every next decision confronts the live bottlenecks first.

- **The Red Queen effect (fixes are losing ground to added weight):** Every workflow speedup since P23 has added more scripts, cross-file state machines, larger specs (`workflow-core-spec.md` > 408 KB), and dozens of subprocess-spawning acceptance tests. The full suite tripled in runtime in 12 days (**5.5m at P14 → 8.5m at P34/P35 → 12–15.5m at P46–P48 → 17.2m / 3,741 tests at P49**). Reordering checks (`Relief #1`, landed `4f89ca3`) buys ~2h of breathing room, but until test-suite growth and rework traps are fixed, phases will keep creeping back upward.
- **P47 Linting × Review Fix Cards chain reaction (newly exposed in P49):** P49 was the first phase with focused ESLint + SonarJS turned ON. While `/work-planner` protects planned `build` `Card`s by splitting big legacy complexity errors into separate `Cleanup Card`s, P47 took a shortcut in `/pull-work`: running `focused-lint.mjs old` on Review Fix Cards and dumping **every** pre-existing error straight onto the fix Card. When `phase-lead` pulled untouched legacy files (`retire-land.mjs`, `blast-radius.mjs`, `land.mjs`, `skill-review/src/handoffs.mjs`) into 1-line Review Fix Cards (`S28, S30, S38, S40`), engineers were forced to fix **29 pre-existing `sonarjs/cognitive-complexity` errors** (extracting 9+ functions in `handoffs.mjs`), triggering fear-driven 127–1,134-test runs (`S40`: 17m 15s) and moved-line findings in Round 3.
- **5.6 models actively defeating already-shipped scoped `Done when` (~67m pre-compaction, 0-lint waste):** Across 5 sessions on `opus-5-5`/`sonnet-5-5`, there were **0 `sleep` calls and 0 `git archive` clones**. Starting Dec 21 with `5.6` models, both appeared—and in P49 `S05` (12m), `S08` (29m), `S09` (13.5m), and `S12` (24.5m) burned **~67 minutes** running unrequested full suites (991–3,600 tests), `git archive HEAD` baseline clones, and `sleep 120–540` loops **hours before Compaction 1 and with 0 old lint errors on `S08`/`S09`/`S12`**. Unlike `- **Mutation:**` (0 violations across 64 subagents), `senior-engineer.agent.md` had no `- **Test scope:**` rule forbidding wider suites.
- **Compaction drift in marathon runs (real, but minor in wall time):** P49 is the only `/pull-work` session on this machine to ever hit context compaction (`0` across 14 prior runs; `2` in P49 at 367K and 368K tokens). Main session's off-rule rate jumped from 2.8% before Compaction 1 → 6.3% after Compaction 1 → 22.8% after Compaction 2 (extra suites + `PROBE-B`), but total wall time lost to post-compaction drift was only **~8 minutes (~2%)**—and re-injecting `pull-work/SKILL.md` on `SessionStart(compact)` lives in `home-repo-workflow` (`home/launch.mjs`, Claude Code–only), not `workflow-core`.
- **Cautious view on `phase-lead` re-scoping:** In P49, Review Rounds 1–3 spawned **44 of 64 subagents**, driven by repo-wide sweeps outside the diff and *"a fix is cheaper than more proof"* (Round 3 `S41–S42`). However, because P47's forced legacy lint refactors massively exacerbated Round 2/3, we will **measure after `Relief #1` + `Relief #2`** before carefully tightening `phase-lead` so we don't weaken defect catching prematurely.
- **Mega-`Phase`s break every downstream control:** P49 packed **17 planned `Card`s (36 changed files, ~4,000 added lines)** into one `Phase` (3× P48's 5 `Card`s, which had also reset into 4 fresh `/pull-work` sessions with 0 compactions). Keeping `Phase`s near 3–5 `build` `Card`s avoids 36-file Review diffs and context compaction.
- **Sequential `Fixture Repair` lock loops:** Locking Round 1's 6 regression `Card`s strictly one at a time (`test-author → check → test-reviewer → 2 lock commits`) took 12 serial subagents and 22 minutes before a single fix started. Deferred to keep `Relief #2` minimal.
- **Late break vs. repeated runs (`Relief #1`):** Moving the full suite to once at the end delays detection of older-test breaks until after `Review`, accepted because breaks are repaired with a targeted rerun (and 0 of 24 later runs in P32–P48 showed a break caused by a fix).
- **Zero-survivor mutation vs. pragmatic mutation:** Equivalent mutants sometimes expose real dead guards (P19, P48 S10), *and* sometimes burn 30–56 minutes arguing over regex/ordering equivalents. P49 caps at 1 round and lists unproven survivors at `Branch Landing` (favored by the Dec 23 data: Round 1 kills 85% of targets vs. 7% in later rounds).
- **TDD locking under module-level `Card`s (future `Phase`/`Card` split):** When `Phase`s own only a few black-box acceptance tests and Wave 2 `Card`s build internal modules, either `test-author` locks contract unit tests upfront or the module engineer writes them under a branch-coverage gate in `Done when` + `Review`.
- **Blocking vs. advisory code-quality review:** Catching duplication/over-engineering is high value, but making a `Review Lens` block on subjective complexity risks re-introducing multi-round churn. Focused ESLint/SonarJS + upfront craft brief (or advisory-only notes at `Branch Landing`) avoids blocking loops.
- **Over-pinned prose `Card`s & `Tier`:** Micro-pinning algorithms in prose for Haiku (`junior-engineer`) while planning over a 408 KB spec was suspected of injecting planner bugs—though the Dec 23 check found all 5 traced `Decisions` defects came from `senior` `Card`s, weakening the Haiku-only explanation and pointing more toward context size and planning craft.
- **Simplest 80/20 baseline (updated 2026-12-27, settled with Developer):**
  1. **Landed `Relief #1` (`late-phase-checks-g51p5`, P49 `4f89ca3`):** cuts ~2h of repeated Gate + mutation rounds.
  2. **Inject `Relief #2` (1 tiny `Phase`, ≤4 `Card`s on `workflow-core` — 2 levers only):**
     - **Lever 1 (Linting × Review/Late Fix Cards):** switch Review/Late Fix Cards in `focused-lint.mjs` to diff-baseline vs. `HEAD` using existing `addedErrors()` (same rule locked tests already use) and stop running `focused-lint.mjs old` on Review/Late Fix Cards; keep `/work-planner` Cleanup Cards & planned `build` Cards unchanged.
     - **Lever 2 (Test-Scope Discipline — Prose + Layer A Hook):** add `- **Test scope:**` to `senior-engineer.agent.md` & `junior-engineer.agent.md` (mirroring `- **Mutation:**`), reinforce `pull-work/SKILL.md` (no wider verification suites, no Dispatch probes, no `SendMessage` bypasses), and extend `guard-locked-tests.mjs` (~25 lines, zero `home-repo-workflow` changes) to block `sleep`/`Start-Sleep` and `git archive`/`git clone` **strictly while `Next: PNN running ...`** (plus Claude Code `transcript_path` `/pull-work` session check so `/incubate`, `/brain-storm`, `/behavior-spec`, `/work-planner`, and `phase-lead` stay 100% unaffected).
  3. **Measure on the next normal `Phase`:** verify whether `Relief #1` + `Relief #2` get wall time under ~1h before deciding whether `phase-lead` re-scoping, Layer B test-runner blocking, or `home-repo-workflow` compaction re-injection (`SessionStart(compact)`) are still needed.
  4. **Build `Feature 1b` (Manage Testing Better):** shrink the 17m acceptance suite into fast unit tests + `Done when` branch coverage.
  5. **Trial the new `Phase`/`Card` split + craft brief + 4 `Card Check` searches** once fixed `Phase` cost is down.
- **Assumptions to verify:**
  - Whether `Relief #1` + `Relief #2` together bring normal `Phase`s down to ~45–60m without needing `phase-lead` changes or compaction re-injection.
  - Whether explicit `- **Test scope:**` rules + Layer A (`sleep` / `git archive` / `git clone` hook) stop `sonnet-5-6` from running wide `node --test` commands, or whether Layer B is needed later.
  - Whether diff-baseline linting (`addedErrors`) on Review/Late Fix Cards stops legacy complexity refactor cascades without allowing significant complexity creep (Case C: already-over-limit function bumped 16 → 17).
  - Whether late breaks stay as rare and small as in the 25 `Phase`s counted (5 of 25 `Phase`s, all from `build` `Card`s).
  - Whether the 4 `Card Check` searches hold their gain on a brand-new `Phase` (fair replay available on P48/P19 pre-check `Card`s `f163b1a` and `3d3d28c`).
  - Whether walking-skeleton `Card` 1 prevents late integration surprises when Wave 2 module `Card`s run in parallel.

## Current Mental Model
- **Observed trend across 4 review snapshots (2026-12-12 to 2026-12-27):**

| Date | Phase | Planned → Total `Card`s | Full Suite Time | Active / Wall Time | Primary Drivers Observed |
|---|---|---:|---:|---:|---|
| Dec 12 | P23 / P26 | 5 → 12 | ~5.5m (1,813 tests) | 2h 01m / 2h 55m | Full-suite fix `Card`s, Stryker timeouts, unpersisted waivers |
| Dec 16 | P34 / P35 | 4–6 → 13 | 8.5m (2,244 tests) | 2h 07m / 1h 22m | Full-Product `Done when` on `build`/`review` `Card`s, Gate Pass 2+ |
| Dec 23 | P46 / P48 / P19 | 5 → 14–17 | 12–15.5m (3,366 tests) | 3h 39m / 3h 40m / 2h 36m | 4–5 Gate passes, `[R194-31]` timeout (90m), waiver waits (51.5m), 0-survivor deadlock |
| Dec 27 | **P49** | **17 → 42** | **17.2m (3,741 tests)** | **6h 31m active** *(excl. 4h 15m sleep)* | 17-card mega-diff, `senior-engineer` full-suite/`sleep`/`git archive` runs (~67m, 0 lint), P47 `focused-lint old` forcing 29 legacy complexity refactors in Review fixes, 5 Gate runs (~70m), 2 compactions |

- **What P49 (`6183e243-db9c-45e4-b94c-6dffe1bdfaf0.jsonl` + 64 subagents, landed `4f89ca3` 2026-12-27) proved:**
  - **Build (`01:06–02:58`, 1h 52m, 13 remaining slices):** Completed all planned slices, but **~67m was wasted** inside `senior-engineer` subagents ignoring scoped `Done when` **hours before Compaction 1 and with 0 old lint errors on `S08`, `S09`, `S12`**: `S08` took 29m (full acceptance+unit suite + `git archive HEAD` baseline), `S12` took 24.5m (991 tests + ~15m of `sleep 120/150/280/175/290`), `S09` took 13.5m (`git archive` baseline), `S05` took 12m (`git archive` ×3 + `sleep 540`).
  - **Gate + Mutation (`02:58–04:33`, 1h 35m incl. 21.5m human waits):** Gate #1 full suite took **17m 11s** and crashed mutation on a top-level call in `tests/unit/late-fix-core.test.mjs`; Gate #2 took 13m (199 survivors); Mutation rounds `S18–S20` + reviewer reject + main-session manual backup/CRLF `diff` hang (`04:14–04:30`, **16m 33s**) took 56m.
  - **Review Rounds 1–4 + Linting Chain Reaction (`04:33–06:17` & `10:32–11:52`, ~3h 04m active):**
    - `focused-lint.mjs old` injected **46 old lint fixes across 10 Cards**—including **29 forced legacy complexity refactors inside Review Fix Cards** (`S28`: 5, `S30`: 4, `S38`: 12, `S40`: 8). `S40` had to extract 9+ functions in `skill-review/src/handoffs.mjs` for a 1-line `maxBuffer` fix, driving a 17m 15s / 1,134-test run and seeding Round 3's moved-line finding (`handoffs.mjs:421`).
    - Round 1 (36-file diff): 9 defects → 6 sequential regression `Card`s (`S21–S31`, 22m) → 9 fixes (`S22–S35`, 17m) → Gate #3 (15.5m) → Mutation `S36` (6m).
    - Round 2: 2 defects from R1 (`S30`, `S32`) swept repo-wide → `S37, S39` regressions (10m) → `S38, S40` fixes (21m) → Gate #4 (14m).
    - Round 3: 1 defect from `S40` (`mutation-round.mjs` verdict write order) → `S41` regression (5m) → `S42` fix → Gate #5 (13.5m) → Round 4 clean → Deferred suites (5.5m, 1,222 tests) → Doc refresh + Landing (`4f89ca3`).
  - **Compaction vs. Model-shift comparison (all 15 `/pull-work` Claude Code sessions Dec 20–27):**
    - 5 sessions on `opus-5-5`/`sonnet-5-5`: `0` compactions, `0` `sleep`, `0` `git archive`.
    - 9 prior sessions on `opus-5-6`/`sonnet-5-6` (incl. P48 split across 4 runs): `0` compactions, `2` `sleep`, `2` `git archive`.
    - P49 (1 marathon 17-card run on `5.6`): `2` compactions (367K & 368K), `8` `sleep`, `7` `git archive`; post-compaction main-session drift cost ~8m (~2%).
  - **Two earlier 2026-12-23 reviews** (`docs/research/phase-slicing-and-rework-antigravity.md` and `docs/research/claude-phase-time-and-slicing-review.md`) established the complementary baseline for normal-sized phases: planned `build` took 12–15m in P19/P48 with 0 retries, while 35 planned `Card`s expanded into 53 added `Card`s (60% rework) driven by slow `Gate` runs (933 unit tests ran in **1.1s** vs. 8–15.5m acceptance suites), mutation churn, and mid-run `Waiver` waits.

```text
[1. RELIEF #1 — LANDED AS P49 (late-phase-checks-g51p5, 4f89ca3)]
  - Full suite once at the end; late breaks rerun only what broke
  - Mutation once after Review, 1 fix round, survivors listed at Landing
  - Cuts ~2h on heavy Phases (Gate + mutation repetition)
                     |
                     v  (on main now -> /queue adds Relief #2)
[1a. RELIEF #2 — SETTLED NEXT (1 tiny Phase, <=4 Cards on workflow-core)]
  - Lever 1 (Linting x Review/Late Fix Cards):
      • focused-lint.mjs uses existing `addedErrors()` vs HEAD on Review/Late Fix Cards
      • /pull-work stops running `focused-lint.mjs old` on Review/Late Fix Cards
      • /work-planner Cleanup Cards & planned build Cards stay full-file (unchanged)
  - Lever 2 (Test-Scope Discipline — Prose + Layer A PreToolUse Hook):
      • Add `- Test scope:` to junior-engineer & senior-engineer (mirror `- Mutation:`)
      • Reinforce pull-work/SKILL.md (Done when only; no Dispatch probes / SendMessage bypass)
      • Extend guard-locked-tests.mjs (~25 lines): deny `sleep` & `git archive`/`git clone`
        ONLY while `Next: PNN running ...` (+ Claude Code `/pull-work` transcript check)
                     |
                     v  (measure on next normal Phase before touching phase-lead / compaction)
[1b. FEATURE: MANAGE TESTING BETTER]
  - Move logic checks from slow subprocess acceptance tests (17m) to unit tests (1.1s)
  - Unit tests that leave fewer survivors (coverage in Done when)
  - Time-limited tests run outside the parallel suite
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
  - Pin contracts/invariants + shrink 408 KB planning context
  - Card Check with the 4 extra searches (tested below)
```

### The Second `Relief` (settled 2026-12-27; ready to inject on `main` now that P49 landed)

**Can `/queue` inject another `Relief` now that `late-phase-checks-g51p5` landed?**
- **Yes—verified in `core/skills/queue/scripts/queue-history-core.mjs` (`reliefDone`) and `queue-change-core.mjs` (`applyChanges`):**
  - `late-phase-checks-g51p5` had `phases: 1` on `workflow-core`. Now that P49 landed on `main` (`4f89ca3`), `main` holds 1 new `completed` Phase (`P49`) not in the Relief's baseline, so `reliefDone()` is `true` and `openRelief()` returns `null` (`state === 'done'`).
  - `add-relief` on `main` sees no open Relief, auto-clears the finished `late-phase-checks-g51p5`, adds a fresh `Relief` (`phases: 1`, `product: workflow-core`, `route: change`), and pauses `node-esm-focused-linting-xzoev` again for 1 minimal `Phase`.

**Scope of `Relief #2` (strictly 1 tiny `Phase`, ≤4 `Card`s, `workflow-core` only — 2 settled levers):**

| # | Today (Observed in P49) | With `Relief #2` | Target Cost Cut |
|---|---|---|---|
| 1 | **Linting × Review/Late Fix Cards:** P47 ran `focused-lint.mjs old` in `/pull-work` and dumped all 4–12 pre-existing `sonarjs/cognitive-complexity` errors of touched legacy files straight onto Review Fix Cards (`S28, S30, S38, S40` = 29 forced refactors) | Reuse `addedErrors()` (`lint-core.mjs`, already used on locked tests in `lint-tests.mjs`) inside `focused-lint.mjs` for Review/Late Fix Cards vs. `HEAD` (0ms extra when working tree has 0 errors); remove `focused-lint.mjs old` from `/pull-work` Review/Late Fix Cards; update the few P47 locked assertions via `Scope: assertion`; keep `/work-planner` Cleanup Cards & planned `build` Cards unchanged | **~25–35m** + breaks legacy refactor → mega-test → next-round diff chain reaction |
| 2 | **Test-Scope Discipline:** `senior-engineer` ran 991–3,600-test suites, `git archive HEAD` baselines, and `sleep 120–540` loops on 0-lint, pre-compaction cards (`S05, S08, S09, S12`); main ran extra suites & Dispatch probes | **Prose:** add `- **Test scope:**` to `senior-engineer.agent.md` & `junior-engineer.agent.md` (mirroring `- **Mutation:**`) and tighten `pull-work/SKILL.md` (rerun `Done when` only; no Dispatch probes or `SendMessage` bypasses). **Deterministic Hook (Layer A):** extend `guard-locked-tests.mjs` (~25 lines, zero `home-repo-workflow` changes, 100% stack-blind) to deny shell `sleep`/`Start-Sleep` and `git archive`/`git clone` **strictly while `Next: PNN running ...`** (plus Claude Code `transcript_path` check verifying `/pull-work` session, keeping `/incubate`, `/brain-storm`, `/behavior-spec`, `/work-planner`, and `phase-lead` 100% unaffected) | **~65–75m** on heavy `Phase`s |

- **Left out of `Relief #2` on purpose (keep it ≤4 `Card`s; measure first):**
  - Re-scoping `phase-lead` (revisit carefully after seeing how much removing forced lint refactors calms Review rounds).
  - Layer B shell parsing of test-runner arguments (revisit only if explicit `- **Test scope:**` doesn't stop wide `node --test` runs).
  - Compaction re-injection of `pull-work/SKILL.md` via `SessionStart(compact)` + `transcript_path` (lives in `home-repo-workflow`'s `home/launch.mjs`, Claude Code–only, only ~8m in P49; hold unless normal Phases still compact).
  - `Phase`-size cap in `/work-planner`, parallelizing sequential `Fixture Repair` locks, and migrating the 17m acceptance suite into unit tests (**Feature 1b: Manage Testing Better**).

### The First `Relief` (agreed 2026-12-26; landed as `workflow-core` P49 `4f89ca3`)

One `Phase` on `workflow-core` (`late-phase-checks-g51p5`), mostly in how `/pull-work` orders its checks. Replaced the earlier queued `card-check-searches-aun76`.

```text
BEFORE P49                             WITH P49 (RELIEF #1)
build                                  build        each Card runs its own tests
full suite + traceability              Review       three lenses
mutation, up to 3 rounds                 fix -> own tests -> Review of the fix
Review                                 mutation     one round
  fix -> suite again -> mutation       full suite + traceability + locked tests, once
      again -> Review of the fix         break -> fix -> rerun only what broke
deferred sibling suites                Branch Landing   approve or hold
Branch Landing
```

| # | Before P49 | With `Relief #1` (P49) |
| --- | --- | --- |
| 1 | Full suite before `Review`, a partial rerun after each round of fixes, then the deferred suites | One full suite at the end |
| 2 | Mutation on every `Gate` pass, up to 3 fix rounds, then blocked | One round after `Review`. Survivors that nobody proved harmless are listed at `Branch Landing` and do not block. |
| 3 | A suite break usually goes to `/work-planner` in a new Conversation | `/pull-work` fixes it in the same run, unless the expected behavior would have to change |
| 4 | A fix after a break reruns the whole `Gate` | The lenses review only that fix. The broken tests and the fix's own tests run again. The full suite does not. |

- **Which suite results count after a late fix:** results stand as long as only late fixes were added since the full run; cancelled by merging `main`, committing other code, or changing shared test infrastructure (`package.json`, shared helpers).
- **Risk accepted:** a late fix can break an un-rerun test and reach `main` until the next full run / future CI (0 of 24 later runs in P32–P48 showed a break caused by a fix).
- **Mutation after a late fix:** runs once on the fix's changed files with no fix round; survivors go on the `Branch Landing` list.
- **Already done outside the `Relief`:** `waiverCap` raised from 3 to 20 in `mutation.workflow.json`.

### Historical Evidence (2026-12-23 & 2026-12-26)

#### What the Conversations Show (counted 2026-12-26)
Covers 25 `Phase`s: `workflow-core` P32–P48, `home-repo-workflow` P14–P19, `skill-review` P16–P17 (P44–P47 from phase files only).

| Suite run (21 `Phase`s with Conversations) | Runs | Failed | Cause |
| --- | --- | --- | --- |
| First run, after the build | 21 | 5 | 3 broken by a `build` `Card`, 1 time limit (`[R194-31]`), 1 suspended machine |
| Later runs, after fixes or mutation rounds | 24 | 2 | `[R194-31]` again, both in P48 |
| Deferred sibling suites | 9 | 0 | |

- **No fix broke a test outside its own.** Six breakages across 5 of 25 `Phase`s all came from planned `build` `Card`s; each repair was small.
- **`Review` finds most issues:** 31 fix `Card`s in 14 `Phase`s, plus 4 replanned P37 fixes (4 of 31 came from a second round, so `Review` of a fix must stay). Traceability and locked-test checks found nothing of their own.
- **Suite reruns:** 128 minutes over the 9 `Phase`s since P38 that had them (~14m each).
- **`Waiver` questions never changed a decision:** 13 asked, 13 approved (~100m waiting). `mutation-reviewer` is the real check.

| Estimated effect of `Relief #1` (inferred from past runs) | P19 (2h 36m) | P48 (3h 27m) | P49 (6h 00m active, actual 2026-12-27) |
| --- | --- | --- | --- |
| No stop for confirmed equivalents (`waiverCap`) | 51 min | none | ~10 min |
| Full suite once | 15 min | 12 min | ~40–55 min (4–5 passes → 1) |
| One mutation fix round after Review | ~10 min | ~15 min | ~45 min (incl. avoiding R3 reject/hang) |
| `[R194-31]` time limit, already fixed by P48 S13 | none | ~85 min | none |
| **Remaining active time (needs `Relief #2` + Testing `Feature`)** | **~1h 20m** | **~1h 35m** | **~3h 45m–4h 00m** |

#### Later Check of Mutation Rounds (2026-12-23)

| Fix rounds in P44–P48 and P19 | Survivors targeted | Killed by new tests |
| --- | --- | --- |
| First round of each `Phase` | 164 | 140 (85%) |
| All later rounds | 46 | 3 (7%) |

- First round finds real test gaps; later rounds mostly argue about equivalent mutants. First-`Gate` scores were ~89–94% (98.9–99.7% was measured *after* a fix round), so a 90% threshold would have missed 52 killable survivors.
- **Defects written into `Decisions`:** 4 of 14 `Review` fixes (P44 S13, P45 S08, P45 S09, P19 S17) and P47 S11 came from `senior` `Card`s, weakening the idea that Haiku alone causes them.

#### Earlier Experiment: `Card Check` Backtest on Past Phases (2026-12-23)
Original pre-fix `Card`s for P41, P43, P44, and P45 re-reviewed blind (Sonnet 5.6 reviewers, Opus 5.6 authors).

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

- Extended `Card Check` cost ~799K vs. ~767K tokens (3–4.5m vs. 2.25–2.8m per `Phase`).
- Four extra searches: (1) *Existing rule*, (2) *Sibling places*, (3) *Card against Card*, (4) *Worked cases*.

## What Fits vs. What Clashes

| Dimension | Initial Idea / Proposal | Our Context & Take |
| --- | --- | --- |
| **Scoped-run enforcement (`Relief #2`)** | Assume `Done when` scoping already solved slow `Card`s | **Clashed with live P49 behavior:** Sonnet 5.6 & Opus 5.6 bypassed `Done when` scope on their own (`git archive` baselines, 1,134-test runs, `sleep` loops, throwaway probes = ~75–90m). Needs explicit prohibitions in agent briefs and `pull-work/SKILL.md`. |
| **Bounded `phase-lead` Review + materiality gate (`Relief #2`)** | Sweep whole repo for every finding; *"a fix is cheaper than more proof"* | **Actively harmful at current scale:** caused 44 of 61 subagents in P49, pulled unrelated `Product`s into Round 2, and burned a full round on a non-everyday edge case in Round 3. Fix diff-local real defects; log out-of-diff siblings for later. |
| **`Phase`-size budget (`Relief #2`)** | Allow arbitrary `Phase` size (P49 had 17 `Card`s) | **Clashes badly:** 36-file diffs guarantee multi-round Review cascades. Cap at 3–5 `build` `Card`s (split before authoring when >6). |
| **Full test runs at the end (`Relief #1`)** | Run the full suite once, after `Review` and mutation | **Fits:** saves ~40–55m on multi-round `Phase`s; only traceability needs suite results earlier, so it moves with the suite. |
| **Vertical slice at `Phase` level + 1 module per `Card`** | Split work by files/classes with interfaces first for parallel speed | **Fits for code quality & test speed, not build speed:** disjoint module ownership stops 3–7 `Card`s colliding on one file and shifts combinatorial tests into the 1.1s unit suite. `Card` 1 must be a *walking skeleton*, not interfaces on paper alone. |
| **Smaller `Phase`s** | One outcome per `Phase` | **Clashes unless fixed `Phase` cost drops first:** do `Relief #1` + `Relief #2` + Testing `Feature` before doubling `Phase` count. |
| **Good-code brief for agents** | Brief agents on what constitutes good code | **Fits (keep short & concrete):** reuse existing rules, refuse unsupported input, no dead guards, pure logic apart from I/O, boundary-complete unit tests. Pair with focused ESLint/SonarJS. |
| **Complexity / duplication `Review Lens`** | Repurpose one post-build `Review Lens` to flag duplication & complexity | **Clash risk:** every blocking `Review` finding triggers a regression + fix + re-review loop. Better in focused lint (17ms, 0 tokens), upfront briefs, or advisory-only notes at `Branch Landing`. |

## Sources
- Local research, logs, and code inspected (no external web sources used):
  - **2026-12-27 P49 live session review:** Claude Code Conversation Log `C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow\6183e243-db9c-45e4-b94c-6dffe1bdfaf0.jsonl` (4,695 records) + 61 subagent `.jsonl` logs, `.workflow/plans/workflow-core/phase-49.md` and `plan.md`, `core/agents/senior-engineer.agent.md`, `core/agents/phase-lead.agent.md`, and `core/skills/queue/scripts/{queue.mjs,queue-core.mjs,queue-change-core.mjs,queue-history-core.mjs}` (verifying post-landing `Relief` injection rules).
  - `docs/research/phase-slicing-and-rework-antigravity.md` — Antigravity analysis of `workflow-core` P41–P48 phase files, `main` landing timestamps (P45–P48), agent briefs, inverted test pyramid (276 acceptance vs. 28 unit files), and 3-Wave Disjoint-Module slicing proposal.
  - `docs/research/claude-phase-time-and-slicing-review.md` — companion Claude (Opus 5.6) review (2026-12-23) of `home-repo-workflow` P19 and `workflow-core` P48 `Conversation Log`s and unit-test speed (933 unit tests in 1.1s vs. 8–15m `Gate` runs).
  - `docs/research/pull-work-session-review-p34-p35.md` — earlier wall-clock baseline (8.5m full `Gate` runs at 2,244 tests).
  - `docs/research/full-gate-performance-analysis.md` (2026-12-15) — P14 `Gate` timing (5m 36s, 96.7% suite, mostly Windows `git`/`node` spawns).
  - Comparison of 2026-12-23 research documents (Claude Code Conversation `80f66d9c`), backtest of extended `Card Check` on P41/P43–P45 (2026-12-23), and 25-`Phase` count of suite runs / `Review` fixes / `Waiver` questions (Claude Code Conversation `aaf2c117`, 2026-12-26).

## Open Threads
- **Enforcing scoped runs mechanically vs. prose only:** Will explicit prohibitions in `senior-engineer.agent.md` and `pull-work/SKILL.md` be enough to stop Sonnet 5.6 / Opus 5.6 from running extra suites and `sleep` loops, or does a hook/check need to flag `sleep` / `git archive` / extra `node --test` calls?
- **Where out-of-diff sibling copies go:** When `phase-lead` spots a pre-existing copy of a bug in another `Product` (like `retire-product` or `skill-review` in P49 Round 2), should it go only to the `Brief` (Developer decides whether to `/queue` it), or into a structured follow-up list?
- **CI:** when does a full suite run in CI after each landing become the safety net for `Relief #1`'s accepted risk, and does the suite have to get faster first?
- **The testing `Feature` (`1b`):** which acceptance tests move to unit tests first to cut the 17m suite back under ~3–5m, and is branch coverage in `Done when` part of it?
- **Code-quality enforcement point:** Keep `Review Lens`es strictly defect-only (relying on focused ESLint/SonarJS + upfront craft brief), or add an advisory complexity/duplication note?
- **Wave 2 unit/contract test ownership & `Tier`:** Should `test-author` or the module engineer lock Wave 2 unit tests, and how does this interact with `cross-product-simplification.md` Track C (shrinking the 408 KB spec)?
- **Carryover gaps spotted in the earlier P45 backtest (check whether P49 closed them in `core/skills/pull-work/SKILL.md`):**
  - `Branch Landing` re-check entering `## Review` at `- Routing:` without passing `Review part:` lines.
  - `- Exit 1:` in `## Mutation Fix Rounds` not naming `Formatting commit failed`.

## Pick Up Here
1. **P49 (`late-phase-checks-g51p5`) is now landed on `main` (`4f89ca3` / `4ac25b8`).** Sync this updated incubation note onto `main` (from `workflow/workflow-issues`) so `main` has the 2026-12-27 P49 forensics and settled 2-lever `Relief #2` plan.
2. **Run `/queue` on `main`** to confirm `late-phase-checks-g51p5` is closed, then inject **`Relief #2`** (`add-relief` on `workflow-core`, `route: change`, `phases: 1`) covering ONLY the two settled levers:
   - **Lever 1:** diff-baseline lint (`addedErrors()` vs. `HEAD`) on Review/Late Fix Cards in `focused-lint.mjs` + drop `focused-lint.mjs old` on Review/Late Fix Cards in `pull-work/SKILL.md` (with P47 locked-test updates).
   - **Lever 2:** `- **Test scope:**` rule in `senior-engineer.agent.md` & `junior-engineer.agent.md` + `pull-work/SKILL.md` Dispatch reinforcement + Layer A `PreToolUse` guard in `guard-locked-tests.mjs` (block `sleep` & `git archive`/`git clone` strictly when `Next: PNN running ...` + Claude Code `/pull-work` transcript check).
3. **Measure on the very next normal `Phase`** (built under both `Relief #1` and `Relief #2`) before deciding whether `phase-lead` re-scoping, Layer B wide-test blocking, or `home-repo-workflow` compaction re-injection (`SessionStart(compact)`) are needed.
4. **Keep queued right after `Relief #2`:**
   - **Testing `Feature` (`1b`):** shrink the 17m acceptance suite into fast unit tests + `Done when` branch coverage.
   - **Slicing & Craft (`2` & `3`):** walking-skeleton `Card` 1, disjoint module `Card`s, good-code brief, and the 4 `Card Check` searches.
