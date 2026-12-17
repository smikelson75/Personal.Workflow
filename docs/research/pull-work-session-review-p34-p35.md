# Pull-Work Session Review & Wall-Clock Analysis: P34 and P35

**Date:** 2026-12-16
**Scope:** Independent analysis of two `/pull-work workflow-core` runs (P34 and P35), comparison against their two `/skill-review` summaries, and actionable levers to bring wall-clock duration consistently under 1.5 hours without weakening security or quality gates.

## Sources Reviewed

- **Run 1 (P34):**
  - Skill review summary: `C:\Projects\workflow-home\skill-review\summaries\2026-12-16-1608-Personal.Workflow-pull-work.md`
  - Raw Claude Code log: `3fb9b0ad-a125-4166-b0ca-cb5731945769` (`2026-12-16 11:42:56` – `13:50:19` landing, `13:53:31` end)
  - Phase file: `.workflow/plans/workflow-core/phase-34.md`
- **Run 2 (P35):**
  - Skill review summary: `C:\Projects\workflow-home\skill-review\summaries\2026-12-16-1804-Personal.Workflow-pull-work.md`
  - Raw Claude Code log: `e256f4b5-548f-42e2-86f3-bce73a422de2` (`2026-12-16 14:36:50` – `15:58:20` landing, `16:01:27` end)
  - Phase file: `.workflow/plans/workflow-core/phase-35.md`
- **Workflow scripts & configs:**
  - `.github/skills/pull-work/scripts/done-when.mjs`
  - `.github/skills/work-planner/references/PHASE-FORMAT.md`
  - `stryker.config.json` and `mutation.workflow.json`

---

## Executive Summary

1. **The primary wall-clock bottleneck is NOT security, NOT mutation testing, and NOT code review.**
   Across both runs, all security and quality controls combined (**3-lens Code Review + Phase Lead + Stryker mutation testing + Oracle Lock + `card-check.mjs` + `fixture-leak.mjs`**) took only **~15–20 minutes**.
2. **Over 70% of active wall-clock time (~65–85 minutes) was spent redundantly re-running test suites:**
   - Every `build` and `fix` card's `Done when` embeds the entire 175-file `workflow-core` acceptance suite (~720–744 tests, **~2.5 minutes per run** on Windows), which then executes **3+ times per card** (Pre-Dispatch baseline + Engineer subagent + Main-session verification).
   - Every Gate pass runs all **381 test files** (~2,244–2,268 tests, **~8.5 minutes per pass**), and repeats on every rework Gate pass.
   - By contrast, Stryker mutation testing only runs the 15 unit test files in `tests/unit/**/*.test.mjs` and took **~30–60 seconds**.
3. **Upstream `work-planner` capture misses were the #1 rework multiplier:**
   - Both P34 and P35 missed `pull-work/SKILL.md:58` (the post-commit `git status` rule), and P35 also missed Windows `core.ignorecase=true` in `touchesNested`. Those misses caused **~45 minutes of rework in P34** (2 extra review rounds, 2 extra Gate passes) and **~25 minutes of rework in P35**.
4. **Scoping per-card `Done when`, trimming Pre-Dispatch baselines, and making Gate Pass 2+ incremental** will cut P34 from **2h 07m → ~50–60m** and P35 from **1h 22m → ~35–40m** while keeping every security and quality check 100% enabled.

---

## 1. Wall-Clock Breakdown of Both Runs

> **Note on `skill-review` spend reporting:** Both summaries report `Spend: ... 15 minutes` (P34) and `21 minutes` (P35). That figure reflects LLM turn/API time only and hides the **60–110 minutes** of wall-clock time spent waiting on test suites, subagents, `sleep` polling, and user prompts.

| Metric | P34 (`3fb9b0ad`) | P35 (`e256f4b5`) |
|---|---:|---:|
| **Start → Landing** | `11:42:56` → `13:50:19` (**2h 07m**) | `14:36:50` → `15:58:20` (**1h 22m**) |
| **Developer wait (`AskUserQuestion`)** | **14m 42s** (3 prompts; 13m 41s on waivers) | **4m 14s** (2 prompts; 3m 26s on S09 titles) |
| **Active execution time** | **1h 53m (113m)** | **1h 17m (77m)** |
| **Cards completed** | 14 (4 build, 1 test-fix, 1 mutation fix, 4 review fix, 4 regression) | 9 (3 build, 1 mutation fix, 3 review fix, 2 regression) |
| **Gate passes** | 3 | 2 |
| **Review rounds** | 3 | 2 |

### Active Wall-Clock Time by Stage

| Stage | P34 (113m active) | P35 (77m active) | Notes |
|---|---:|---:|---|
| **Pre-Dispatch baselines** | **~19m** | **~8m** | Full 2.5m `workflow-core` suite run *before* every card (S01/S02/S04: 7m 13s; S05: 2m 39s; S07–S09, S13: ~9m 20s). P35 saved ~7.5m only because the assistant accidentally skipped Pre-Dispatch on S05–S07. |
| **Engineer subagents** | **~25m** | **~25m** | Each engineer ran the same 2.5m full suite. Parallel runs exceeded the 180s foreground limit, triggering **5m 50s** of `sleep` polling in P34 and **3m 01s** (`sleep 280`) in P35, plus a **4m** rerun in P35 from a parallel `.github/` race (`R101-01`). |
| **Main-session verification** | **~19m** | **~15m** | Independent rerun of the same 2.5m full suite *after* every card. Running 3 verifications in parallel in P34 contended CPU to **5m 15s – 5m 47s** each. |
| **Full Gate passes** | **~28.5m** | **~17m** | Gate 1: 8m 47s (P34), 8m 53s (P35: 8m 23s suite + **30s** mutation). Gate 2/3: ~9m 52s each in P34, 8m 16s in P35. |
| **Mutation fix rounds** | **~4.5m** | **~2m** | `mutation-round.mjs` + `senior-engineer` + `mutation-reviewer`. |
| **Code Review + Phase Lead + Fixture Repair** | **~15m** | **~11m** | 3 parallel lenses (~45–60s/round), Phase Lead (~2.5–4.5m/round), regression test author + reviewer (~1–2m each). |

### Repository Test Suite Composition

Measured test file counts in `Personal.Workflow`:

| Directory | Test Files | Typical Role |
|---|---:|---|
| `.github/tools/workflow-core/tests/acceptance` | 175 | Run on **every** card (`Done when`) × 3 + every Gate (~2.5m/run) |
| `tests/skill-review` | 102 | Run on every Gate |
| `tests/home-repo-workflow` | 51 | Run on every Gate |
| `.github/tools/workflow-check/tests/acceptance` | 32 | Run on every Gate |
| `tests/unit` | 15 | Run on card unit checks + Stryker mutation (~30–60s) |
| `tests/integration` | 3 | Run on every Gate |
| `tests/cli` | 3 | Run on card CLI checks + every Gate |
| **Total** | **381** | Full Gate suite (~8.5m/run on Windows) |

---

## 2. Comparison of the Two `skill-review` Summaries

### Confirmed Recurring Issues (Both P34 and P35)

| Cause | P34 Finding | P35 Finding | Impact |
|---|---|---|---|
| **Upstream `work-planner` capture misses (`C01`, High)** | W1: S05 Decisions contradicted R126/R127 and missed `pull-work/SKILL.md:58` | W2 & W3: S01/S03 missed Windows `core.ignorecase=true` (data-loss bug); S02 missed `SKILL.md:58` again | Largest rework driver (~45m in P34, ~25m in P35) |
| **Parallel `Done when` > 180s + `sleep` polling (`C07`/`C08`, Medium)** | W5: S01/S02/S04 auto-backgrounded → 7 `sleep` turns (~5m 50s wasted); S01 left log unread | W8 & Recheck C07: S06 ran `sleep 280` (3m 01s wasted); main ran 2 no-op `echo` calls | 3–6m wasted wall-clock + wasted high-context turns |
| **Engineer temp-file boundary violation (`C16`, Low → High)** | W11: S02 wrote `.tmp-p34s02-run.txt` in repo root | W1 (High): S02 wrote `../suite-rerun.log` *outside* repo and deleted it unread | Bypassed `card-check.mjs` and lost rerun summary |
| **Early `test-reviewer` dispatch (`C11`, Low → Medium)** | W7: S12/S14 dispatched `test-reviewer` in parallel with `oracle-edit.mjs check` (harmless) | W6: S09 did the same, `oracle-edit.mjs check` exited 1, wasting a full `test-reviewer` run | Wasted subagent run & tokens |
| **Pre-Dispatch on review fix cards (`C09`, Medium → Low)** | W6: Ran 2.5m Pre-Dispatch on every 1-line review fix card (S07, S08, S09, S13) | W11: Assistant skipped Pre-Dispatch on S05–S07 (rule violation, but saved ~7.5m) | ~7.5–9.5m wasted when followed |
| **Omitted verbatim audit & brief lines (`C02`/`C15`, Medium)** | W2 & W10: Paraphrased Branch Landing; omitted `Dropped:`, `fixture-leak`, `Equivalent:` lines | W4 & W5: Same omissions repeated | Reduced Developer visibility at Landing Checkpoint |

### Unique to Each Run

- **P34 only:**
  - **Missing persisted Waiver File (W3, W4):** Caused an off-protocol Developer question on Gate 2, a Gate step 4 bypass on Gate 3, paraphrased Exit 6 waivers, and a 13m 41s Developer wait. *(Resolved by P35, where persisted waivers matched cleanly with 0 prompts.)*
  - **Incomplete Round 3 lens prompts / skipped `fixture-leak` (W9)** and minor command/plan slips (W8).
- **P35 only:**
  - **Parallel `.github/` race on `R101-01` (W9):** S03 edited `mutation-round.mjs` while S02 ran `R101-01` (which hashes all of `.github/`), causing a false failure and a 4-minute full rerun.
  - **Mechanical `oracle-edit.mjs` tag miss escalated to Developer (W7):** `test-author` used a table loop with templated IDs instead of literal `[ID]` strings; lacking a 1-retry rule, main asked an unscheduled Developer question (3m 26s wait).
  - **Silently dropped OS-skipped regression test (W10):** `phase-lead` proposed `R128-23` (symlinks skip on Windows); main dropped it without a card or escalation.

### What Both `skill-review` Reports Missed or Understated

1. **Wall-clock time blindness:** Reporting only 15m / 21m LLM spend hides the real 82m–127m elapsed duration.
2. **The core architectural bottleneck (`Done when` = full 744-test suite × 3 per card):** P34 W6 flagged Pre-Dispatch on *review fix* cards and P34 W5 flagged parallel cards exceeding 180s, but neither review called out that **every `build` card's `Done when`** runs all 175 `workflow-core` acceptance files (~2.5m) three separate times before the Gate runs them again.
3. **Serial review-fix execution in P34:** S10→S07→S11→S08→S12→S09 ran completely serially (**26.5m**) instead of locking regression tests first and dispatching independent fix cards in parallel (as P35 did for S05+S06).
4. **Misattributing Gate 2/3 wait time to Stryker (P34 W6):** P34 W6 attributed "~26 minutes of wait time" to redundant baselines and unchanged-file mutation runs. In reality, **~17 minutes** of Gate 2 and Gate 3 was the **8.5-minute full-repo test suite**, while Stryker on `tests/unit/` took only ~1–2 minutes.

---

## 3. Recommendations: Cutting `pull-work` Below 1.5 Hours Without Weakening Security

All security and quality controls remain **100% intact**: locked Oracle acceptance tests, independent main-session verification, `card-check.mjs`, `fixture-leak.mjs`, Stryker mutation testing, 3-lens Code Review + Phase Lead, and full-repo Gate before landing.

### Lever 1: Scope per-card `Done when` to the card's own acceptance test + unit/CLI suites *(Saves ~25–40 min/run)*

- **Change:** In `PHASE-FORMAT.md` / `work-planner`, have `build` and `fix` card `Done when` commands run only:
  1. The card's own `Acceptance tests` file(s) (`--test-name-pattern`), and
  2. Matching `tests/unit/` and `tests/cli/` files.
  Leave the full 175-file `workflow-core` regression suite to the Gate (or run it once per completed parallel wave).
- **Security impact:** **Zero.** The locked Oracle test still verifies the card's scenarios, `card-check.mjs` + Oracle diff still enforce file boundaries, main still independently verifies every card, and the full Gate still catches cross-card regressions before Review and Landing.
- **Side benefits:**
  - Drops per-card `Done when` from **~150s to ~3–10s**.
  - Eliminates 180s auto-backgrounding and subagent `sleep` polling (`C07`/`C08`, saving 3–6m).
  - Eliminates the `R101-01` whole-directory `.github/` race during parallel card dispatch (P35 W9, saving 4m).

### Lever 2: Trim Pre-Dispatch baselines *(Saves ~10–18 min/run)*

- **For `build` cards:** Pre-Dispatch only needs to run the card's **own target acceptance test** to confirm the expected baseline failure (~3s instead of 2.5m).
- **For post-Gate `review` fix cards:** **Exempt them from Pre-Dispatch test execution** (Fixture Repair + `test-reviewer` just proved the new regression test fails on `HEAD`).

### Lever 3: Make Gate Pass 2+ incremental for unchanged products and mutated files *(Saves ~8–15 min/run)*

- **Gate Pass 1:** Always runs the full 381-file repo suite (~8.5m) + traceability + lock + Stryker mutation.
- **Gate Pass 2+ (after review fixes):**
  - **Skip Stryker** when `git diff <last-green-mutation-sha>..HEAD` touches no mutated source file (e.g., `SKILL.md`-only fixes).
  - **Run the active product's suite (`workflow-core`, ~2.5m) + `unit`/`cli`/`integration`** on intermediate fix rounds, and rerun the other 3 product suites (`workflow-check`, `home-repo-workflow`, `skill-review` — ~6m) only if a shared/cross-product file changed or once right before Branch Landing.

### Lever 4: Prevent avoidable rework & Developer interruptions *(Saves ~10–30 min on rework runs)*

- **`work-planner` Plan checklist:**
  - Sweep *every* sibling `git status --porcelain` / revert rule across affected `SKILL.md` files before locking card `Do not` lines (prevents repeating the `SKILL.md:58` miss from P34 and P35).
  - Check Windows `core.ignorecase=true` whenever a card compares Git paths.
- **`Fixture Repair` mechanical retry:**
  - Instruct `test-author` to always write literal `[ID]` strings in test titles (never template loops).
  - Allow **1 automatic retry** when `oracle-edit.mjs check` fails on a tag-format miss instead of stopping for `AskUserQuestion` (saves ~3.5m + Developer interruption).
  - Explicitly forbid dispatching `test-reviewer` until `oracle-edit.mjs check` exits 0 (`C11`).
- **`Review` fix batching:**
  - Complete all `Fixture Repair` regression test locks for a round first, then dispatch independent review-fix cards in parallel.

### Projected Wall-Clock Impact

| Run | Actual Wall-Clock | Projected with Levers 1–3 | Projected Active Time |
|---|---:|---:|---:|
| **P34** (heavy rework + 14.7m user wait) | **2h 07m** | **~50–60m** | **~35–45m** |
| **P35** (moderate rework + 4.2m user wait) | **1h 22m** | **~35–40m** | **~30–35m** |

Both runs land comfortably under the **1.5-hour** target with zero reduction in security or quality enforcement.
