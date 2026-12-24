# Phase Slicing, Rework Drivers, and Execution Overhead Analysis

**Author:** Antigravity  
**Date:** 2026-12-23  
**Scope:** Forensic diagnosis of why `workflow-core` phases take ~2.5–3.5 hours with heavy post-build rework from `/work-planner` through `/pull-work`, evaluation of two proposed hypotheses (engineer coding briefs and phase-level vertical slicing with interface-first parallel cards), and a concrete framework for sizing phases and slices.

## Sources Reviewed

- Recent `workflow-core` phase files: `.workflow/plans/workflow-core/phase-41.md` through `phase-47.md` (working tree) and `main:.workflow/plans/workflow-core/phase-48.md` (`68d25c2`), plus `.workflow/plans/workflow-core/plan.md`.
- Git landing history on `main` for 2026-12-23 (`a8f4443` P45 through `28234ba` P48).
- Prior analyses and incubations: `.workflow/incubations/card-quality-and-rework.md`, `.workflow/incubations/mutation-timeouts-and-fix-rounds.md`, `.workflow/incubations/autonomous-execution-and-feature-slicing.md`, `.workflow/incubations/orchestrator-coder-split.md`, `.workflow/incubations/node-esm-focused-linting.md`, and `docs/research/pull-work-session-review-p34-p35.md`.
- Workflow skills, formats, and agent briefs: `.agents/skills/work-planner/SKILL.md`, `.agents/skills/pull-work/SKILL.md`, `.agents/skills/work-planner/references/PLAN-FORMAT.md`, `.agents/skills/work-planner/references/PHASE-FORMAT.md`, `core/agents/junior-engineer.agent.md`, `core/agents/senior-engineer.agent.md`, `core/agents/README.md`, `.agents/agents/phase-lead.md`, `.agents/agents/card-reviewer.md`, `.agents/agents/test-author.md`, `.agents/agents/code-review.md`, `.agents/agents/mutation-reviewer.md`, and `language-addons/node-esm/stryker-node-esm/SKILL.md`.
- Specs and test layout: `.workflow/specs/` sizes, `core/tools/workflow-core/tests/acceptance/`, `tests/unit/`, `mutation.workflow.json`, and `stryker.config.json`.

---

## Executive Summary

1. **The ~3-hour phase duration and high rework rate are structural, not primarily caused by engineers writing poor code.** Across P41–P47, `build` Cards recorded **0 retries**—engineers passed their Cards on the first attempt. Yet across today's phases (P44–P48), **28 planned `build` Cards expanded into 70 total Cards (60% post-build rework)**.
2. **Today's `main` landing timestamps confirm the ~2.5–3.7 hour cadence:**
   - `09:42` P45 landed (`a8f4443`)
   - `10:03` `card-quality-and-rework` incubation committed (`568981b`)
   - `13:42` P46 landed (`464b777`) — **3h 39m** elapsed
   - `16:02` P47 landed (`48e01d5`) — **2h 20m** elapsed
   - `19:42` P48 landed (`68d25c2`) — **3h 40m** elapsed
3. **Four compounding mechanisms explain almost all of the rework and wall-clock time:**
   - **Zero-survivor whole-file Mutation Gate + thin initial unit tests:** Every phase P41–P48 failed Gate #1 on mutation testing, taking 1–6 fix rounds (5 rounds in P48 alone). Scores were already **98.9%–99.7%**, yet hours were burned debating equivalent regex/ordering mutants and mutating unchanged lines of touched files.
   - **Mini-vertical Card slicing forces file collisions and serial execution:** Slicing one 130-line pure module across 3–5 "vertical" Cards forced every Card to edit the same files (`queue.mjs`, `focused-lint.mjs`, `*-core.mjs`), producing depth-4 to depth-6 serial chains with almost zero parallelism and introducing cross-Card seam bugs.
   - **Planner over-specification at ~175K context bakes bugs into `Decisions`:** Most Review and Triage defects in P44–P47 were not coding mistakes; they were flawed algorithms, wrong helpers (`fs.globSync`), or broken usage strings explicitly prescribed in the Card's `Decisions`—which engineers obeyed verbatim.
   - **Inverted test pyramid + sequential rework ceremony:** The repo has **276 acceptance test files vs. 28 unit test files** (3,366 tests total). Pure parsing and validation logic is tested through slow Git/Node subprocesses (causing repeated 45–100s timeouts in `[R194-31]` across P46 and P48), while every Review finding triggers sequential `Fixture Repair` (`test-author` → checks → `test-reviewer` → 2 lock commits) followed by full re-Gates and re-Reviews.
4. **Recommended direction:** Make the **Phase** the vertical slice (3–5 build Cards, 2–3 waves, <45 min target). Inside a Phase, switch from mini-vertical Cards to a **3-Wave Disjoint-Module Topology** (Wave 1 contracts/shared seams → Wave 2 parallel cohesive modules with complete branch-covered unit suites → Wave 3 thin integration + lean Phase-level black-box acceptance tests), shift unit-test rigor left into `Done when` via coverage + explicit craft rules, relax mutation from 100% whole-file to incremental/threshold, and stop micro-pinning internal algorithms in prose to accommodate Haiku.

---

## 1. Empirical Evidence from P41–P48

### Card Expansion & Rework Ratios

| Phase | Size | Planned `build` | Rework Cards (`triage` / `mut` / `rev` / `reg`) | Total Cards | `build` Tiers (`sen`/`jun`) | Contested `build` Files & Serial Depth |
|---|---:|---:|---|---:|---|---|
| **P41** | 148 KB | 6 | 8 (`0` / `6` [313 targets] / `1` / `1`) | 14 | 4 / 2 | Depth 6 serial (`queue.mjs`, `queue-core.mjs` ×5) |
| **P42** | 67 KB | 8 | 4 (`0` / `2` [79 targets] / `1` / `1`) | 12 | 4 / 4 | Depth 6 serial (`queue.mjs` ×5, `queue-change-core.mjs` ×3) |
| **P43** | 99 KB | 12 | 9 (`0` / `3` [25 targets] / `3` / `2`) | 21 | 7 / 5 | Depth 6 serial (`queue.mjs` ×7; 9 contested files) |
| **P44** | 75 KB | 6 | 11 (`0` / `3` [39 targets] / `4` / `4`) | 17 | 3 / 3 | Depth 4 (`focused-lint.mjs` ×3, `lint-core.mjs` ×2) |
| **P45** | 42 KB | 4 | 5 (`0` / `1` [9 targets] / `2` / `2`) | 9 | 3 / 1 | Depth 3 (1 rejected regression bounced to `/work-planner`) |
| **P46** | 63 KB | 5 | 12 (`3` / `2` [37 targets] / `3` / `4`) | 17 | 2 / 3 | Depth 4 (`focused-lint.mjs` ×3, `lint-exception-core.mjs` ×3) |
| **P47** | 66 KB | 8 | 5 (`1` / `2` [24 targets] / `1` / `1`) | 13 | 4 / 4 | Depth 4 (7 contested files across 8 Cards) |
| **P48** | — | 5 | 9 (`3` / `5` / `0` / `1`) | 14 | — | 5 mutation rounds (`S06–S09`, `S14`) + prod dead-code removal (`S10`) + 2 timeout fixes (`S11`, `S13`) |

### Anatomy of a 3-Hour Phase (P46 & P48)

- **P46 (5 planned `build` Cards → 17 Cards, 3h 39m):**
  - 4 serial build waves → Gate #1 (3,366 tests) → 2 Triage fixes (`S06`, `S07`) + `/work-planner` Phase Review bounce → Gate #2 + Stryker round 1 (`S08`, 34 survivors) + `mutation-reviewer` → Stryker round 2 (`S09`, 3 equivalents) + `mutation-reviewer` → Review round 1 (3 lenses + Opus `phase-lead`) → 2 sequential `Fixture Repair` loops (`S10`, `S11`: `test-author` + checks + `test-reviewer` + 2 lock commits each) → 2 fix Cards (`S12`, `S13`) → Gate #3 → flaky `[R194-31]` timeout (`S14`, `S15` + `/work-planner` bounce) → Gate #4 → Review round 2 (3 lenses + `phase-lead`) → `Fixture Repair` (`S16`, 10 cases) → fix Card (`S17`) → Gate #5 → Review round 3 → Deferred sibling suites → Landing Audit & Branch Landing.
- **P48 (5 planned `build` Cards → 14 Cards, 3h 40m):**
  - Hit **5 mutation fix rounds** (`S06`, `S07`, `S08`, `S09`, `S14`). Rounds 2 and 3 (`S08`, `S09`) both failed reviewer checks on one incidental ordering mutant (`lint-record-core.mjs:118:EqualityOperator#2`—whether `a` or `./a` wins when deduplicating records with identical keys), forcing a dedicated production code cleanup Card (`S10`) just to satisfy 0-survivor mutation.
  - Then hit two more triage/fix rounds (`S11`, `S12`, `S13`) because `review-scope.mjs` (`[R194-31]`) timed out again under parallel suite load.

---

## 2. Evaluation of the Two Hypotheses

### Hypothesis 1: *"Agents are not appropriately briefed on what constitutes good code."*

**Where it holds:**
- `junior-engineer.agent.md` and `senior-engineer.agent.md` devote roughly two-thirds of their prompt to workflow bureaucracy (`Long runs`, `Mutation`, `Missed old lint error`, `Lint fixes`, `Lint exceptions`, `Line pointers`, `Stops when`).
- Neither brief articulates engineering craft standards (defensive input/OS/path handling, avoiding redundant spawns/work, cohesive helper design).
- Unit testing gets one vague sentence (*"write focused unit tests there covering the card's logic and edge cases"*), and `Done when` only checks exit code 0—giving zero feedback on uncovered branches, boundary values, or regex/guard assertions. Engineers rationally write minimal unit tests, passing the bill to Gate mutation rounds.
- Note also that focused ESLint + SonarJS + Prettier (built in P44–P48) is not yet enabled on `Personal.Workflow` itself (`plan.md`: no `Lint Config` until `home-repo-workflow` R192 ships).

**Where to push back:**
- **Sloppy engineer code was NOT the primary cause of Review and Triage rework in P44–P47.** Almost every post-build bug traced directly to **flawed `Decisions` written by `/work-planner`**, which engineers followed to the letter:
  - **P44 S13 (`fs.globSync` mismatch):** Card S02's `Decisions` explicitly instructed the engineer to use `fs.globSync`.
  - **P45 S08 (clean `git merge-file` hides moved lines):** Card S02's `Decisions` explicitly prescribed `"A clean result becomes current"`.
  - **P47 S11 (broken `card-review.mjs` usage line):** Card S02's `Decisions` explicitly prescribed appending `|old <slug> <PNN> [--setup]` before the closing `>`, breaking two locked tests (`[R174-10]`, `[R176-01]`).
  - **P44 S15, P46 S07, P46 S12, P47 S13:** Planner omitted a required rule, marker prefix, or CLI flag from the Card.
- Briefing engineers on "good code" while instructing them to *"Follow `Decisions` exactly"* and *"Never edit outside `Files`"* will not prevent planner-authored bugs.

### Hypothesis 2: *"Vertical slice at the Phase level; individual slices target files/classes; early slices build interfaces for parallelism."*

**Where it holds strongly:**
- The current rule in `work-planner/SKILL.md` (*"One slice is one observable behavior, thin through every layer it touches"*) is actively fighting the architecture of the codebase and preventing parallelism.
- Slicing a cohesive pure module (`queue-core.mjs` across 5 Cards in P41; `lint-exception-core.mjs` across 3 Cards in P46; `old-lint-core.mjs` across 2 Cards in P47) creates file contention across every slice, forcing serial execution (depths 4–6), multiplying subagent cold starts, and introducing cross-Card inconsistencies (e.g., P41 S11).
- Treating the **Phase** as the smallest deployable vertical slice and giving individual Cards **disjoint module/component ownership** unlocks real parallel waves and keeps cohesive logic + unit tests inside one engineer's head.

**Two traps to design around:**
1. **Don't over-fragment to "one tiny file = one Card":** Every subagent cold start costs ~30K–60K tokens plus Pre-Dispatch, formatting, verification, and commit overhead. A cohesive 150–400 line module plus its complete unit suite belongs in **one** Card, not three.
2. **Replacing per-Card CLI acceptance tests for horizontal Wave 2 Cards:** If a Wave 2 Card builds a pure module before it is wired into the CLI, a black-box CLI acceptance test cannot execute against it yet.
   - **Solution:** Wave 1 commits **real code contracts** (interfaces/types, exported signatures, JSDoc shapes, or shared extracted helpers—not just prose in markdown). Wave 2 module Cards are verified by **thorough, fast unit/contract tests** (with coverage enforcement). Wave 3 wires the thin CLI/API/UI shell and runs **lean, locked Phase-level black-box acceptance tests**.

---

## 3. Four Root Bottlenecks to Challenge

### 1. Zero-Survivor Whole-File Mutation Gate (Biggest Time Sink)
- Across the 9 phases measured in `card-quality-and-rework.md`, **18 of 24 fix Cards were mutation rounds**. Every single phase from P41 to P48 failed Gate #1 on mutation.
- Scores were already **98.9%–99.7%** (e.g., P47: 2,304 killed, 7 survived; P46: 321 killed, 3 survived; P44: 1,611 killed, 18 survived). Yet the zero-survivor rule forced multiple Stryker runs and `mutation-reviewer` dispatches testing **millions of probe strings** (e.g., 2,396,745 strings in P47 S09; 444,444 in P44 S07) to prove regex equivalence, or forcing production code rewrites (`P48 S10`) to eliminate untestable incidental-order mutants.
- Worse, `mutation-gate.mjs` mutates entire touched files even when only 5 lines changed.
- **Better lever:**
  - Put fast **line + branch coverage** (`node --test --experimental-test-coverage`) and explicit boundary-testing guidance into the engineer's `Done when` so unit test gaps are caught in 2 seconds inside the Card.
  - Scope mutation to **changed lines/functions** (or `--incremental`) and/or replace "0 survivors" with a **threshold (e.g., 0 `NoCoverage` + ≥90–95% mutation score on changed code)** instead of burning 30–60 minutes chasing the final 0.5% of equivalent regex mutants.

### 2. Inverted Test Pyramid (276 Acceptance Files vs. 28 Unit Files)
- The repository has **276 acceptance test files** under `core/tools/workflow-core/tests/acceptance/` vs. **28 unit test files** under `tests/unit/` (3,366 tests total).
- Pure parsing, validation, date, glob, and path-folding edge cases are being verified by spawning full temporary Git repos and Node child processes in acceptance tests. That makes Gate runs slow (already 8.5m at 2,244 tests in P34/P35; now 3,366 tests) and causes repeated CPU-contention timeouts (`[R194-31]` in P46 and P48; `[R70-11]` in P47).
- **Better lever:** Unit tests own all logic permutations and edge cases (milliseconds, in-process). Acceptance tests own end-to-end wiring, CLI contracts, real Git/FS/OS seams, and key happy/failure scenarios.

### 3. Over-Pinned Prose Cards Driven by the Haiku (`junior-engineer`) Tier
- Across P41–P47, **~50% of build Cards were already `senior`** (27 `senior` vs. 22 `junior`).
- Keeping `junior-engineer` pinned to Haiku incentivizes `/work-planner` to write 35–48 line English pseudo-code recipes in `Decisions` while operating at ~175K context (exacerbated by `workflow-core-spec.md` reaching **408 KB** and `plan.md` reaching **46 KB**).
- The planner burns expensive strong-model tokens acting as a prose compiler and injects subtle design defects, while the engineer is forbidden from improving internal structure.
- **Better lever:** Pin **contracts, invariants, I/O shapes, reused helpers, and locked constraints**—not line-by-line internal algorithms. Default implementation Cards to a capable mid-tier coding model (`senior-engineer`) briefed on defensive coding + mutation-grade unit testing, and use `junior` only for truly mechanical edits (e.g., docs/markers/simple wiring).

### 4. Sequential Rework Ceremony Multiplication
- A single Review finding triggers: 3 parallel lenses → `phase-lead` → sequential `Fixture Repair` (`test-author` → `oracle-edit` → `focused-lint` → `done-when` → `test-reviewer` → 2 lock commits, strictly one Card at a time) → fix Card → full Gate (3,366 tests + Stryker) → 3-lens Re-Review.
- Fixing bottlenecks #1–#3 cuts the *frequency* of rework dramatically; in addition, regression tests in a single Review round can be authored in parallel (disjoint files) or verified in one batched `test-reviewer` pass rather than strictly serial one-by-one lock loops.

---

## 4. Deliberate Framework for Splitting Phases and Slices

### How to Decide Phases (How Many & What Goes Into Each)

| Rule | Guideline |
|---|---|
| **Unit of a Phase** | **One thin, user/system-observable vertical slice** that lands green on `main` and delivers one testable capability end-to-end. |
| **Hard size budget** | **3–5 build Cards**, **2–3 execution waves**, targeting **20–45 minutes** wall time. If planning needs >5–6 build Cards or >2–3 related requirements, split into a second Phase before authoring Cards. |
| **Cut direction** | Always cut **vertically across Phases** (e.g., core happy + failure loop first; edge policies/hardening/auditing in the next Phase—as P44 → P45 → P46 → P47 already did). Never cut horizontally ("Phase 1: parsers, Phase 2: CLI"). |
| **Context cap** | Keep planning well below the ~150K MECW cliff (smaller Phases + selective spec reading rather than loading 408 KB living specs whole). |

### How to Decide Slices (Cards) Inside a Phase: 3-Wave Disjoint-Module Topology

Replace *"every Card is a mini-vertical slice"* with **disjoint module ownership in at most 3 waves**:

```text
Wave 1: Contracts & Shared Seams (0–1 Card, optional)
  - Only when 2+ Wave 2 modules depend on a shared interface, data shape,
    or extracted helper.
  - Commits executable contracts (types/interfaces/JSDoc stubs/shared helper),
    not prose-only specs.
          │
          ▼  (100% disjoint Files — runs in ONE parallel batch)
Wave 2: Cohesive Module / Component Cards (2–4 Cards in parallel)
  - 1 Card = 1 cohesive module + its COMPLETE unit test suite
    (never split a single ~150-line file across 3 serial Cards).
  - Card pins contracts, invariants, and constraints — not line-by-line code.
  - Verified by: unit/contract tests + branch coverage + focused lint/format.
          │
          ▼
Wave 3: Thin Vertical Wiring & Phase Acceptance (1 Card)
  - Wires Wave 2 modules into CLI/API/UI entrypoints.
  - Verified by: lean, locked Phase-level black-box acceptance tests
    (wiring, exit codes, real Git/FS/OS seams, end-to-end spec scenarios).
```

### Worked Example: Re-Slicing P47 Under This Model

- **Actual P47 (`phase-47.md`):** 8 `build` Cards, **7 contested files**, **4 serial waves** (`S01 → S02 → S03/S04 → S07/S08`), plus 5 rework Cards (2 mutation rounds, 1 usage-line triage fix, 1 review fix + regression).
- **Re-sliced P47 (6 Cards, 3 waves, 4-way parallel in Wave 2):**
  1. **Wave 1 (1 Card):** Extract `lint-paths.mjs`, export `planOracles`, and commit contract stubs/JSDoc shapes for `oldErrors`/`oldLint`.
  2. **Wave 2 (4 Cards in parallel, 0 file overlap):**
     - `A`: Complete `old-lint-core.mjs` + `old-lint.mjs` + full branch-covered `tests/unit/old-lint-core.test.mjs` (merges S01 + S02 core).
     - `B`: Complete `lint-tests.mjs` + `lint-core.mjs` / `lint-exception-core.mjs` additions + unit suites (S05 core).
     - `C`: `own-tests-core.mjs` cleanup-card support + `card-review-core.mjs` `oldLintProblems` + unit suites (merges S03 + S04 core).
     - `D`: Skill, format, and agent markdown updates (S07 + S08, or split by disjoint skill files).
  3. **Wave 3 (1 Card):** Wire CLI entrypoints (`focused-lint.mjs`, `card-review.mjs`, `mutation-round.mjs`) and pass the locked Phase-level black-box acceptance tests.

---

## 5. Open Design Questions to Settle Next

1. **Who owns Wave 2 unit/contract tests?**
   - *Option A:* `test-author` locks contract unit tests upfront before Wave 2 (preserves strict TDD locking at the module boundary, at the cost of extra upfront authoring).
   - *Option B:* The Wave 2 module engineer writes the unit tests under explicit craft rules + a mandatory branch-coverage gate in `Done when`, while `test-author` locks only the lean Wave 3 Phase-level black-box acceptance tests (faster, less brittle to internal refactors, relies on Wave 3 Oracle + coverage + Review for trust).
2. **What replaces 100% whole-file mutation?**
   - Branch coverage in `Done when` + changed-lines/incremental mutation with a threshold (e.g., 0 `NoCoverage`, ≥90–95% mutation score, or excluding equivalent-heavy mutators like `Regex` anchor tweaks)?
3. **Should `junior-engineer` (Haiku) stop being the default Tier?**
   - Worth benchmarking total cost (Opus planning tokens + rework rounds + wall time) of micro-pinned Haiku Cards vs. contract-pinned Sonnet Cards.
4. **How to shrink the 408 KB spec / 46 KB plan planning context?**
   - Aligns directly with `cross-product-simplification.md` Track C (selective living-spec access and archival of completed `phase-NN.md` files).
