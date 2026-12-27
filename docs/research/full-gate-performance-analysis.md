# Full Gate Performance Analysis

**Date:** 2026-12-15
**Branch / Commit:** `workflow/home-repo-workflow-p14` (`b767b00`)
**Environment:** Windows, 20-core CPU (`NVIDIA RTX Spark N1X`), Node.js `v25.9.0`
**Active Plan / Phase:** `home-repo-workflow` P14 (`Next: gate P14`)

---

## Executive Summary

The full Phase 14 Gate runs in **~5m 36s (~336s)** wall time on this 20-core Windows machine:

- **96.7% (~325s)** is spent in **Step 1 (the 7-glob full test suite)** across 2,124 tests in 363 files.
- **3.3% (~11s)** is spent in **Step 4 (StrykerJS mutation gate)** on P14's 2 changed unit-covered files (142 mutants, 8 workers).
- **<0.1% (~0.17s)** is spent in **Steps 2 & 3** (`trace.mjs` traceability and `git diff` lock check).

Inside Step 1, **98.8% of total test compute time (~101 CPU-minutes)** is consumed by three black-box acceptance suites (`tests/skill-review`, `workflow-core`, and `home-repo-workflow`), driven primarily by heavy Windows subprocess (`git.exe`, `node.exe`, `powershell.exe`) and temp-directory churn inside test loops. By contrast, all 292 unit tests in `tests/unit/` complete in **0.56s** (~1,000x faster per test).

---

## 1. End-to-End Gate Timing Breakdown

From `.workflow/plans/home-repo-workflow/phase-14.md`, the P14 Gate executes four steps:

| Gate Step | What Runs | Measured Wall Time | Share |
| --- | --- | ---: | ---: |
| **1. Full suite** | `node --test --test-reporter=tap` across all 7 globs (2,124 tests, 363 files) | **325.02s (5m 25s)** | **96.7%** |
| **2. Traceability** | `node .github/tools/workflow-core/scripts/trace.mjs --phase-file ... --skip-pattern` | **0.09s** | <0.1% |
| **3. Lock check** | `git diff --exit-code 069f869 -- tests/home-repo-workflow` | **0.08s** | <0.1% |
| **4. Mutation gate** | `stryker-node-esm` (`reports/mutation/stryker.log`: 2 files, 142 mutants, 8 workers) | **11.0s** | **3.3%** |
| **Total** | | **~336.2s (~5m 36s)** | **100%** |

### Notes on Step 4 (StrykerJS Mutation Gate)

From `reports/mutation/stryker.log` (recorded during Claude Code's P14 Gate run):

- **Scope:** 2 of 712 files mutated (`mutation-gate-core.mjs`, `mutation-config-core.mjs`), 142 mutants.
- **Workers:** 8 test runner processes (capped by P14 S03).
- **Dry run:** 14 unit suites ran in **3s** (451ms net test execution, 2.71s runner overhead) with `perTest` coverage analysis.
- **Total Stryker time:** **11s** (`10:18:35` to `10:18:45`).
- **Scaling:** Step 4 is fast on P14 because only two small pure modules changed. Phases modifying many unit-covered files will scale linearly with mutant count, though `perTest` coverage + fast unit tests keep per-mutant cost low.

---

## 2. Step 1 Breakdown by Test Glob

Running each of the 7 Gate globs individually (`node --test --test-reporter=tap <glob>`) yields a sum of **408.10s**; running all 7 globs in one `node --test` invocation finishes in **325.02s** because Node shares its 19-worker pool across glob boundaries.

| Test Glob | Files | Tests | Individual Wall | Cumulative Test Time | Effective Parallelism | Share of CPU Time |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| `tests/skill-review/*.test.mjs` | 102 | 738 | **172.66s** | 2,759.0s | 16.0x | **44.9%** |
| `.github/tools/workflow-core/tests/acceptance/*.test.mjs` | 158 | 666 | **151.20s** | 2,569.6s | 17.0x | **41.8%** |
| `tests/home-repo-workflow/*.test.mjs` | 51 | 221 | **58.15s** | 740.6s | 12.7x | **12.1%** |
| `tests/cli/*.test.mjs` | 3 | 43 | **19.96s** | 37.5s | 1.9x | 0.6% |
| `.github/tools/workflow-check/tests/acceptance/*.test.mjs` | 32 | 124 | **5.20s** | 34.5s | 6.6x | 0.6% |
| `tests/unit/*.test.mjs` | 14 | 292 | **0.56s** | 0.1s | — | <0.01% |
| `tests/integration/*.test.mjs` | 3 | 35 | **0.38s** | 0.2s | — | <0.01% |
| **Individual Sum** | **363** | **2,119*** | **408.10s** | **6,141.5s** | — | **100%** |
| **Combined Gate Command** | **363** | **2,124** | **325.02s** | — | **~18.9x** | — |

*\*The combined run reports 2,124 tests including subtest rollups; all 2,124 passed with 0 failures.*

---

## 3. Root-Cause Analysis: Where the 6,141 CPU-Seconds Go

### 3.1 Windows Subprocess, Git, and Temp-Directory Churn

Static scan of subprocess/repo setup calls across the 7 globs:

| Suite | Files | `tempRepo()` | `runCheck()` | `spawn*()` | `git()` |
| --- | ---: | ---: | ---: | ---: | ---: |
| `workflow-core/acceptance` | 158 | 118 | 19 | 124 | 516 |
| `tests/skill-review` | 102 | 0 | 0 | 180 | 536 |
| `tests/home-repo-workflow` | 51 | 60 | 0 | 99 | 39 |
| `workflow-check/acceptance` | 32 | 0 | 115 | 5 | 0 |
| `tests/cli` | 3 | 0 | 0 | 3 | 14 |
| `tests/unit` | 14 | 0 | 0 | 0 | 0 |
| `tests/integration` | 3 | 0 | 0 | 0 | 0 |

*(These are static call-site counts; actual runtime process spawns are much higher because helper functions like `fixture()`, `sandbox()`, and `commit()` are called inside loops.)*

In `.github/tools/workflow-core/support/harness.mjs`:
- `tempRepo()` spawns **2 `git` processes** (`git init -b main`, `git config core.autocrlf false`).
- `commit()` spawns **3 `git` processes** (`git add -A`, `git commit`, `git rev-parse HEAD`).
- `run()` spawns **1 `node` process** via `spawnSync`.

On Windows, each `git.exe` / `node.exe` spawn plus `mkdtempSync` / `writeFileSync` / `rmSync` of thousands of short-lived `.mjs`, `.json`, and `.git` files under `%TEMP%` triggers OS process-creation overhead, NTFS metadata churn, and Windows Defender real-time file scanning.

### 3.2 File-Level Parallelism Only & Heavy Serial Loops

`node --test` runs files in parallel across 19 workers, but tests and loops *inside* a single file run sequentially. Long-running individual tests create long-tail stragglers, and `tests/cli/*.test.mjs` packs 43 tests into only 3 files (capping parallelism at 3x).

### 3.3 Top 25 Slowest Individual Tests

Measured from individual glob TAP `duration_ms` outputs:

| Duration | Test Title | Suite |
| ---: | --- | --- |
| **65.60s** | `[R69-16] a line break in a plan text field makes the plan invalid (failure)` | `tests/skill-review` (`p12-s15.test.mjs`) |
| **58.19s** | `[R68-07] each retired apply-flow command prints the usage failure, exits 1, and changes no...` | `tests/skill-review` (`p12-s02.test.mjs`) |
| **28.99s** | `[R41-01] a fresh PowerShell runs the Launch Script by path with default policy` | `tests/home-repo-workflow` |
| **28.30s** | `[R135-15] dirty tree, mid-Phase sibling, and HEAD on main stop land with no repo changes` | `workflow-core/acceptance` |
| **24.12s** | `[R93-18] route.mjs pull-work with no slug takes the landing slug from the modified Product` | `workflow-core/acceptance` |
| **23.79s** | `[R142-25] apply stops on a Keep doc locked under the second Oracle path of another Product` | `workflow-core/acceptance` |
| **22.72s** | `[R143-07] verify merges clean main, stops on conflict per R134, and land --resynced stops...` | `workflow-core/acceptance` |
| **22.45s** | `[R64-24] a rewrites.json that is not JSON or not a list of from and to strings is review-i...` | `tests/skill-review` |
| **21.08s** | `[R70-08] a failing test suite restores the edit and C05 stays confirmed` | `tests/skill-review` |
| **20.78s** | `[R147-19] guard denies an edit under every path of an Oracle line holding U+2028, U+2029,...` | `workflow-core/acceptance` |
| **20.07s** | `[R150-19] mutation-round open reads a Gate suite line holding U+2028, U+2029, or a lone CR` | `workflow-core/acceptance` |
| **19.76s** | `[R69-11] empty files or a path that leaves the repo-relative form makes the plan invalid` | `tests/skill-review` |
| **19.59s** | `[R141-33] row-change answers with missing or extra spaces around -> and move give the same` | `workflow-core/acceptance` |
| **19.49s** | `[R106-06] fix-list lines and ledger.md are identical with and without ranOn and models` | `tests/skill-review` |
| **19.49s** | `[R142-07] failing commit-msg hook exits 5 hook-rejected and rolls back; retrying with pass` | `workflow-core/acceptance` |
| **18.80s** | `[R126-09] mutation-run stops as contract breach on invalid exit code, output, or missing f...` | `workflow-core/acceptance` |
| **18.49s** | `[R135-08] land updates both Plans to M7 in one multi-Product ref-sync commit` | `workflow-core/acceptance` |
| **17.46s** | `[R72-09] fix-undo reverts a commit that only fixes[] holds after an unchanged result` | `tests/skill-review` |
| **17.13s** | `[R70-22] a Cause dismissed during its checks leaves the other picks of the plan working` | `tests/skill-review` |
| **17.11s** | `[R135-10] land formats multi-phase subject P02-P03 and drops branch-only Phase base line` | `workflow-core/acceptance` |
| **17.07s** | `[Q-bounded-mutation-repair] mutation-round caps fix rounds at 3 and rejects further check` | `workflow-core/acceptance` |
| **17.05s** | `[R136-04] land syncs Reconciled to M7 when spec was amended and reconciled on the branch` | `workflow-core/acceptance` |
| **16.96s** | `[R143-04] verify stops with target-not-green when target suite fails or target spec is unr...` | `workflow-core/acceptance` |
| **16.80s** | `[R135-06] land squash-merges green Working Branch, syncs Tests locked to M7, and deletes b...` | `workflow-core/acceptance` |
| **16.66s** | `[Q-clean-handoff-retire] git status --porcelain is empty after apply or resume success or...` | `workflow-core/acceptance` |

#### Deep Dive on the Two Slowest Tests

1. **`[R69-16]` (`tests/skill-review/p12-s15.test.mjs:259-286`, 65.6s):**
   - Loops sequentially over 6 plan text fields (`subject`, `change`, `other`, `behavior`, `outcome`, `canGoRight`).
   - For *each* field, calls `fixture(s)`, which creates **two fresh git repositories** (`home` and `Personal.Workflow`) with multiple `git init` / `git config` / `git commit` calls, and then spawns `node skill-review.mjs` **4 times** (1 valid + 3 line-break variants).
   - Total in one test: 12 fresh git repos, ~60 `git` spawns, and 24 `node` spawns — all serial.

2. **`[R68-07]` (`tests/skill-review/p12-s02.test.mjs:149-170`, 58.2s):**
   - Loops sequentially over 6 retired apply-flow commands.
   - For *each* command, calls `sandbox(t, fixture)` (2 fresh git repos), takes a full `snapshot(box)` before, spawns `node skill-review.mjs`, and takes a full `snapshot(box)` after.

### 3.4 Cross-Product Suite Coupling

Because `Personal.Workflow` holds 4 Products (`workflow-check`, `workflow-core`, `home-repo-workflow`, `skill-review`) in one repository, every Gate pass runs all 7 globs (~5m 25s) even when only one Product changed. For example, `home-repo-workflow` P14 only touched `language-addons/node-esm/stryker-node-esm/` and `tests/home-repo-workflow/` (58s for its own suite), yet the Gate also ran 324s of `skill-review` and `workflow-core` tests — and repeats the full suite after every review-fix round and on `land.mjs sync` if `main` moved.

---

## 4. Optimization Options (Ranked by Impact vs. Effort)

### Option 1: Windows Defender Exclusion for Dev Temp Directory (Zero Code Changes)
- **How:** Point `TEMP`/`TMP` for test runs to a dedicated folder (e.g., `C:\DevTemp`) excluded from Windows Defender real-time scanning (and optionally exclude the repo path).
- **Why it works:** Every acceptance test creates and executes/reads short-lived `.mjs` and `.git` files in `%TEMP%` (`wfcore-*`, `sr-*`, `wfcheck-*`). On Windows, Defender scanning these transient files typically accounts for **40–60%** of `git`+`node` test runtime.
- **Risk / Effort:** Very low; zero repo or test edits, no locked-test impact.

### Option 2: Optimize Shared `tempRepo()` Harness (Unlocked Helper — Affects 209 Test Files)
- **Target:** `.github/tools/workflow-core/support/harness.mjs` (used by `workflow-core` and `home-repo-workflow`).
- **Changes:**
  1. **Template `.git` directory per worker:** Run `git init -b main` + `git config` **once** per worker process into a cached template directory, then `cpSync` it in `tempRepo()` (eliminates 2 `git` spawns per `tempRepo()`).
  2. **Skip global/system git config probes:** Pass `GIT_CONFIG_NOSYSTEM=1`, `GIT_CONFIG_GLOBAL=NUL` (or empty temp file), and `--no-gpg-sign` on commits.
  3. **Eliminate redundant `git rev-parse HEAD` in `commit()`:** Read `.git/refs/heads/main` (or the current ref from `.git/HEAD`) directly in JS instead of spawning a 3rd `git` process on every commit.
- **Risk / Effort:** Low; `harness.mjs` is not a locked Oracle test file, and behavior stays identical.

### Option 3: Parallelize & Deduplicate Straggler Acceptance Tests (Planned Refactor Phase)
- **Target:** Top slow files in `tests/skill-review/` and `.github/tools/workflow-core/tests/acceptance/`.
- **Changes:**
  - Use `{ concurrency: true }` on independent `t.test(...)` loops (e.g., `[R69-16]` drops from ~65s to ~12s).
  - Share read-only / non-mutating fixture repos across subcases inside a single test instead of running `git init` + `git commit` per loop iteration (e.g., `[R69-16]` and `[R68-07]`).
  - Split `tests/cli/*.test.mjs` (currently 3 files) if CLI test count grows.
- **Risk / Effort:** Medium; acceptance test files are locked Oracles for their respective plans, so refactoring them requires an explicit planned phase / relock.

### Option 4: Push Combinatorial Matrices to `tests/unit/` Going Forward (Architecture / Policy)
- **Observation:** `tests/unit/*.test.mjs` runs 292 tests in **0.56s** and is covered by Stryker mutation testing.
- **Guideline for new phases:** Keep black-box acceptance tests focused on end-to-end CLI/script wiring and core observable contracts (1–2 spawns per rule), and test exhaustive input permutations (invalid JSON forms, whitespace/line-break matrices, boundary values) in pure `*-core.mjs` unit suites. This prevents Gate runtime from growing linearly with future phases.

### Option 5: Scoped Intermediate Gate vs. Full Landing Gate (Workflow-Level Change)
- **Current behavior:** `pull-work/SKILL.md` runs the full 7-glob suite on every Gate pass (including after every review-fix round).
- **Alternative:** During intermediate review-fix Gate passes, run only the active Product's acceptance glob + `tests/unit/*.test.mjs` (~10–60s depending on Product), and require the full 7-glob cross-Product suite once on the final Gate before Branch Landing.
- **Trade-off:** Faster review-fix loops (saves ~4–5 minutes per fix round), at the cost of deferring cross-Product breakage detection to the pre-landing Gate (and requiring a workflow spec amendment).
