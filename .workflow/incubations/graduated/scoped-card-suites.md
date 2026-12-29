# Incubation - Scoped Card Suites and Plan-Mode Locked-Test Sweep

Status: graduated
Started: 2026-12-13
Updated: 2026-12-16

## Spark
- During P28 (`workflow-core`, Claude Code session `2ab1c790`), five parallel `build` `Card`s (`S02`, `S04`, `S05`, `S06`, `S07`) all ran the full 5-glob, 4-`Product`, 1,878-test suite concurrently in one shared working tree while `S05`'s edit broke a missed locked test (`[R122-04]`).
- That caused ~11-minute Windows contention per run, cross-card test poisoning (`S02`, `S04`, `S06`, `S07` all suffered false failures, extra full-suite runs, and a temporary `git clone` workaround), and—combined with pre-P28 `WORKFLOW_HOME` lacking TAP and the `Long runs` rule—four orphaned `bash.exe` `until grep -q "^# fail"` polling loops that spun indefinitely.
- Checking `workflow-core-spec.md`, `PHASE-FORMAT.md`, `work-planner/SKILL.md`, and `pull-work/SKILL.md` showed that P28 (`R150`) only removed the full cross-`Product` suite from mutation and review `fix` `Card`s—leaving `build`, `Triage`/`Revise` `fix`, and `Fixture Repair` `Card`s running the full cross-`Product` suite outside the `Gate`.
- **2026-12-16 addendum (P34 & P35 wall-clock review):** This note never entered `/brain-storm` before P29–P35 ran. An independent wall-clock and session review of `workflow-core` P34 (`2h 07m`) and P35 (`1h 22m`) (`docs/research/pull-work-session-review-p34-p35.md`) confirmed that **over 70% of active wall-clock time (~65–85m)** was still spent redundantly re-running test suites, while all security and quality controls combined (3-lens Review, Phase Lead, Stryker at 30–60s, Oracle Lock, `card-check.mjs`, `fixture-leak.mjs`) took only ~15–20m. It also surfaced four closely related bottlenecks touching the same files: review `fix` `Card`s still running the full 175-file `workflow-core` `Oracle`, redundant Pre-Dispatch runs on post-Gate review `fix` `Card`s, Gate Pass 2+ re-running all 381 files and unchanged-file Stryker, and avoidable rework/wait friction in `work-planner` and `Fixture Repair`.

## Current Mental Model
- **Verified gap in per-`Card` suite scoping (`workflow-core-spec.md` R150, `PHASE-FORMAT.md:43,72-86`, `phase-28.md`, `phase-34.md`, `phase-35.md`):**
  - Every `build` `Card` still embeds the full 175-file `workflow-core` `Oracle` (`~2.5m/run` on Windows) in `Done when`, executing it **3+ times per `Card`** (Pre-Dispatch baseline + engineer subagent + main-session verification).
  - Scoping to a `Card`'s own `Product` `Oracle` is **not** sufficient for large `Product`s or parallel same-`Product` `Card`s:
    - In P28, five parallel `workflow-core` `Card`s poisoned each other on `[R122-04]`.
    - In P34–P35, P28's `R150` review `fix` `Card`s (`S07`–`S09`, `S13` in P34; `S05`–`S07` in P35) still ran all 175 `workflow-core` acceptance files (~2.5m × 3 per 1-line fix), exceeding the 180s foreground limit, triggering 3–6m of `sleep` polling (`C07`/`C08`), and causing a 4m false-failure rerun in P35 (`W9`) when parallel `S03` edited `.github/` while `S02` ran `R101-01` (which hashes all of `.github/`).
- **Verified redundant Pre-Dispatch baselines (P34 ~19m, P35 ~8m):**
  - Pre-Dispatch ran the full 2.5m `workflow-core` suite before every `build` and review `fix` `Card`.
  - For `build` `Card`s, Pre-Dispatch only needs the `Card`'s own target acceptance test (~3s) to confirm the expected baseline failure.
  - For post-Gate `review` `fix` `Card`s, `Fixture Repair` + `test-reviewer` *just* proved the new regression test fails on `HEAD`; re-running Pre-Dispatch wasted ~9.5m in P34 (`W6`) and caused an off-rule skip in P35 (`W11`).
- **Verified Gate Pass 2+ full-repo repetition (P34 ~28.5m across 3 passes, P35 ~17m across 2 passes):**
  - The 381-file full Gate suite takes **~8.5m per pass** on Windows (`workflow-core` 175 files ~2.5m; `skill-review` 102 + `home-repo-workflow` 51 + `workflow-check` 32 = ~6m).
  - Gate Pass 1 must always run the full 381-file suite + traceability + lock + Stryker.
  - On **Gate Pass 2+** after review fixes, skipping Stryker when `git diff <last-green-mutation-sha>..HEAD` touches no mutated source file (e.g., `SKILL.md`-only fixes) and running only the active `Product` suite + `unit`/`cli`/`integration` on intermediate fix rounds (re-running sibling `Product` suites only if a shared/cross-`Product` file changed, or once right before `Branch Landing`) saves ~8–15m with zero reduction in pre-landing verification.
- **Verified upstream `work-planner` capture misses & `Fixture Repair` friction (P28 `W1`; P34–P35 `C01`, `C11`, `W6`, `W7`):**
  - *Locked-test sweep (`W1`):* P28 planning retired `[R128-02]` but missed `[R122-04]`, blocking `S05` mid-dispatch.
  - *Sibling-rule & OS-case sweep (`C01`):* Both P34 and P35 missed `pull-work/SKILL.md:58` (the post-commit `git status` rule), and P35 missed Windows `core.ignorecase=true` in path comparison—causing **~45m of rework in P34** (2 extra review rounds + 2 extra Gates) and **~25m in P35**.
  - *`Fixture Repair` & review-fix batching:* In P35 (`W7`), `test-author` used a table loop with templated IDs instead of literal `[ID]` strings; lacking a 1-retry rule on `oracle-edit.mjs check` tag-format misses, main stopped for a 3m 26s Developer question. In both P34 and P35 (`C11`), main dispatched `test-reviewer` in parallel with `oracle-edit.mjs check` (wasting a full `test-reviewer` run in P35 `W6` when `oracle-edit.mjs` exited 1). In P34, review fixes ran completely serially (26.5m) instead of locking all round regression tests first and dispatching independent fix `Card`s in parallel.

```text
Full cross-Product suite (381 files) ──► ONLY at:
  • Plan baseline (`repo-scout`, once at Phase start)
  • Gate Pass 1 (always full 381 files + traceability + lock + Stryker)
  • Gate Pass 2+ ──► active Product + unit/cli/integration; skip Stryker if
                     `git diff <last-green-mutation-sha>..HEAD` touches no
                     mutated file; run sibling Product suites only if a
                     shared/cross-Product file changed, or once before Landing

Every Card's `Done when` ──► SCOPED to what that Card owns/touches (~3–10s):
  • `build` Card          ──► own `Acceptance tests` (target IDs) + own unit/CLI suites in `Files`
  • `setup` / `verify`    ──► own affected suites only (never cross-Product globs)
  • `fix` (mutation)      ──► gate result's `unitSuites` (already shipped in P28)
  • `fix` (review)        ──► own `Restores` / regression tests + unit/CLI suites in `Files`
                              (tightened from P28's full-Product Oracle)
  • `fix` (Triage/Revise) ──► own `Restores` / failing tests + unit/CLI suites in `Files`
  • `test-fix`            ──► its `Restores` / `Adds` tests
  • `Fixture Repair`      ──► its `Restores` / `Adds` tests (not full Product Oracle)

Pre-Dispatch Check:
  • `build` Card          ──► own target acceptance test only (~3s)
  • post-Gate `review` fix ──► EXEMPT (Fixture Repair + test-reviewer just proved failure on HEAD)

Plan & Fixture Repair Guardrails:
  • `work-planner` Plan sweep: locked Oracle tests on retired/changed rules + sibling
    `SKILL.md` status/revert rules + Windows `core.ignorecase=true` on Git path comparisons
  • `Fixture Repair`: literal `[ID]` test titles; 1 automatic retry on `oracle-edit.mjs check`
    tag-format miss; forbid `test-reviewer` dispatch until `oracle-edit.mjs check` exits 0;
    lock all regression tests for a round first, then dispatch independent fix Cards in parallel
```

## What Fits vs. What Clashes

| Dimension | Current Setup (Observed through P35) | Emerging Direction & Take |
| --- | --- | --- |
| **Per-`Card` `Done when` (`build`, `review` fix, `Triage`/`Revise`, `Fixture Repair`)** | `build` and `review` fix `Card`s run all 175 `workflow-core` acceptance files (~2.5m) × 3 per `Card` → 65–85m active wait, 180s auto-backgrounding/`sleep` polling (`C07`/`C08`), and parallel `.github/` `R101-01` race (P35 `W9`). | **Scope every `Card` to its own target/regression tests + unit/CLI suites in `Files`** (~3–10s/run, zero contention, zero cross-card poisoning, eliminates `sleep` polling and `.github/` race). Full regression detection stays cleanly in the `Gate`. |
| **Pre-Dispatch baselines** | Runs full 2.5m `workflow-core` suite before every `build` and 1-line review fix `Card` (19m in P34; skipped off-rule in P35). | **`build` runs only its target acceptance test (~3s); post-Gate `review` fix `Card`s are exempt** (Fixture Repair + `test-reviewer` already proved the new regression test fails on `HEAD`). |
| **Gate Pass 2+ after review fixes** | Re-runs all 381 files (~8.5m) + Stryker on every rework pass (28.5m in P34, 17m in P35), even for `SKILL.md`-only fixes. | **Gate Pass 1 always full; Gate Pass 2+ incremental:** skip Stryker when no mutated source file changed since `<last-green-mutation-sha>`, and run sibling `Product` suites (~6m) only when a shared/cross-`Product` file changed or once right before `Branch Landing`. |
| **`work-planner` Plan-mode capture sweeps (`W1`, `C01`)** | Missed retired locked test `[R122-04]` in P28; missed `pull-work/SKILL.md:58` in *both* P34 and P35 and Windows `core.ignorecase=true` in P35 (~45m rework in P34, ~25m in P35). | **Lightweight Plan-mode sweep:** check (1) locked `Oracle` tests on retired/changed rules, (2) sibling `git status --porcelain` / revert rules across affected `SKILL.md` files before locking `Do not`, and (3) Windows `core.ignorecase=true` on Git path comparisons. |
| **`Fixture Repair` & review-fix batching (`C11`, P35 `W6`/`W7`, P34 serial fixes)** | Templated IDs in `test-author` escalated to Developer (3m 26s wait); `test-reviewer` dispatched before `oracle-edit.mjs check` passed (wasted run); P34 ran review fixes serially (26.5m). | **Tighten `Fixture Repair` + batching:** require literal `[ID]` strings in `test-author`, allow 1 automatic retry on `oracle-edit.mjs check` tag-format miss, forbid `test-reviewer` until `oracle-edit.mjs check` exits 0, and lock all round regression tests before parallel fix dispatch. |
| **Other low-priority / separate-`Product` findings** | P28 `W3`/`W4`/`W6`; P34–P35 `C16` (temp files), `C02`/`C15` (verbatim audit lines), P35 `W10` (OS-skipped test), `skill-review` wall-clock reporting. | **Defer out of this phase** to keep scope tight on wall-clock and rework levers (`skill-review` wall-clock reporting belongs to the `skill-review` `Product`). |

## Tensions & Tradeoffs
- **Later detection of older same-`Product` regressions vs. fast, isolated parallel Dispatch:** When `build` and `review` `fix` `Card`s run only their own target/regression + unit/CLI suites, an accidental regression against an *older* test in the same `Product` (or a missed retired assertion like `[R122-04]`) commits during Dispatch and surfaces once at `Gate` step 1 → `Triage` rather than failing inside the engineer's `Done when`. The Developer explicitly accepted this tradeoff because `Gate` step 1 runs once on a clean committed tree without poisoning sibling `Card`s, and the Plan-mode sweep catches planned rule retirements and sibling-rule conflicts before Dispatch.
- **Incremental Gate Pass 2+ vs. cross-`Product` safety:** Deferring unchanged sibling `Product` suites (~6m) on intermediate review-fix passes must never weaken what lands on `main`. Running all 4 `Product` suites on Gate Pass 1, immediately on any Pass 2+ that touches a shared/cross-`Product` file, and once before `Branch Landing` (when Pass 2+ deferred them) keeps 100% of pre-landing security and quality checks intact.
- **`{regression-exclude}` simplification:** Once `build`, `review` `fix`, and `Fixture Repair` `Card`s run only their own target/regression + unit/CLI suites, `{regression-exclude}` is no longer needed on routine `Card` `Done when` lines; only full-`Oracle` or full-`Gate` runs need unfinished-card exclusions.
- **Zero security/quality weakening:** Locked `Oracle` acceptance tests, independent main-session verification, `card-check.mjs`, `fixture-leak.mjs`, Stryker mutation testing, 3-lens Code Review + Phase Lead, and full-repo Gate before landing all stay **100% enabled**.
- **Simplest 80/20 baseline:** Ship the four wall-clock & rework levers together in one focused `workflow-core` pass: (1) unified per-`Card` `Done when` scoping (including `review` `fix` `Card`s), (2) trimmed Pre-Dispatch baselines (target-only for `build`, exempt for post-Gate `review` fix), (3) incremental Gate Pass 2+ (skip unchanged-file Stryker + defer unchanged sibling `Product` suites until Landing), and (4) lightweight `work-planner` Plan-mode sweeps + `Fixture Repair` retry/ordering/batching rules. Projected impact on P34/P35: **P34 `2h 07m → ~50–60m`** (`~35–45m` active) and **P35 `1h 22m → ~35–40m`** (`~30–35m` active).
- **Assumptions to verify:**
  - Whether scoping both `build` and `review` `fix` `Card`s to target/regression + unit/CLI suites eliminates 180s auto-backgrounding, `sleep` polling, and parallel `.github/` races without making `Gate` `Triage` noisier.
  - How to cleanly determine "shared/cross-`Product` file changed" vs. "always run sibling `Product` suites once right before `Branch Landing`" for Gate Pass 2+ without brittle hardcoding.
  - Whether tracking `<last-green-mutation-sha>` (or deriving it from phase commits) reliably detects when `git diff` touches no mutated source file for Gate Pass 2+ Stryker skip.
  - Which existing locked acceptance tests (including `R150` review `fix` `Done when` assertions from P28) must be retired alongside the spec amendment.

## Sources
- Local evidence (no external web sources used):
  - P34 & P35 independent wall-clock and session review: [pull-work-session-review-p34-p35.md](../../../docs/research/pull-work-session-review-p34-p35.md) (analyzing Claude Code logs `3fb9b0ad` for P34 and `e256f4b5` for P35, their two `skill-review` summaries, `.workflow/plans/workflow-core/phase-34.md`, `.workflow/plans/workflow-core/phase-35.md`, `done-when.mjs`, `PHASE-FORMAT.md`, `stryker.config.json`, and `mutation.workflow.json`).
  - Blind `skill-reviewer` Deep Review of Claude Code session `2ab1c790-0c65-4c45-9c37-d8ca6a590cd8` (`pull-work` on `workflow/workflow-core-p28`, 1,482 records across 8 files, verdict `High problems`: `W1`–`W6`), plus live Windows process inspection showing 4 orphaned `bash.exe` polling trees stuck on `until grep -q "^# fail"`.
  - Repository files: `.workflow/specs/workflow-core-spec.md` (`R150`–`R154`), `.workflow/plans/workflow-core/plan.md`, `.workflow/plans/workflow-core/phase-28.md`, `.github/skills/pull-work/SKILL.md`, `.github/skills/pull-work/scripts/done-when.mjs`, `.github/skills/work-planner/SKILL.md`, `.github/skills/work-planner/references/PHASE-FORMAT.md`.
  - Preceding incubation: [mutation-timeouts-and-fix-rounds.md](mutation-timeouts-and-fix-rounds.md) (graduated; delivered as `workflow-core` P28–P33 and `home-repo-workflow` P14–P15).

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Cut `/pull-work` wall-clock consistently under 1.5 hours (projected ~35–60m) with zero reduction in security or quality gates by: (1) scoping **every** `Card`'s `Done when` (including `build`, `review` `fix`, `Triage`/`Revise`, `setup`/`verify`, and `Fixture Repair`) to only its own target/regression + unit/CLI suites, (2) trimming `Pre-Dispatch Check` (target-only for `build`, exempt for post-Gate `review` fix), (3) making `Gate` Pass 2+ incremental for unchanged mutated files and unchanged sibling `Product` suites (with full-repo verification before `Branch Landing`), and (4) closing the top rework and wait multipliers in `work-planner` Plan sweeps and `Fixture Repair`.
- **Keep:**
  - **Lever 1 — Unified per-`Card` suite scoping (`W2`, P34/P35):** `build` `Card`s run only their own target acceptance scenarios (`--test-name-pattern`) + own unit/CLI suites in `Files`; `review` `fix` `Card`s run only their own `Restores`/regression tests + unit/CLI suites in `Files` (tightening P28's `R150`); `Triage`/`Revise` `fix` `Card`s run their `Restores`/failing tests + unit/CLI suites in `Files`; `setup`/`verify` `Card`s run only their affected suites; `Fixture Repair` runs its `Restores`/`Adds` tests.
  - **Lever 2 — Trimmed Pre-Dispatch baselines (P34 `W6`, P35 `W11`):** `build` `Card`s run only their target acceptance test at Pre-Dispatch (~3s); post-Gate `review` `fix` `Card`s are exempt from Pre-Dispatch test execution.
  - **Lever 3 — Incremental Gate Pass 2+ (P34/P35):** Gate Pass 1 always runs the full 381-file repo suite + traceability + lock + Stryker. Gate Pass 2+ skips Stryker when `git diff <last-green-mutation-sha>..HEAD` touches no mutated source file, and runs only the active `Product` suite + `unit`/`cli`/`integration` on intermediate fix rounds—re-running sibling `Product` suites only if a shared/cross-`Product` file changed or once right before `Branch Landing`.
  - **Lever 4a — `work-planner` Plan-mode sweeps (`W1`, `C01`):** Before `Phase Review`, sweep (1) locked `Oracle` tests when retiring/altering an existing rule (planning `Scope: assertion` `test-fix` `Card`s upfront), (2) sibling `git status --porcelain` / revert rules across affected `SKILL.md` files before locking `Do not`, and (3) Windows `core.ignorecase=true` whenever a `Card` compares Git paths.
  - **Lever 4b — `Fixture Repair` retry, ordering, & parallel review-fix batching (`C11`, P35 `W6`/`W7`, P34):** Instruct `test-author` to always write literal `[ID]` strings in test titles (never template loops); allow 1 automatic retry when `oracle-edit.mjs check` fails on a tag-format miss instead of escalating to the Developer; explicitly forbid dispatching `test-reviewer` until `oracle-edit.mjs check` exits 0; complete all `Fixture Repair` regression test locks for a round first, then dispatch independent review-fix `Card`s in parallel.
  - **Delivery sequence:** Run as the next `workflow-core` phase after P35 (ahead of Track B `workflow-core-source.md` and Track C `cross-product-simplification.md` so both Tracks benefit immediately from <1.5h runs).
- **Reject / Defer:**
  - Changing `pull-work` `Escalation` `Outside cause` check order (`W4`) or `Brief` post-`Continue:` wording (`W3`) — deferred to avoid overcorrection.
  - Adding Harness-specific `SubagentHandback` instructions to engineer agent definitions (`W6`) — deferred as a Harness/model responsibility.
  - Worktree-per-parallel-Card isolation — unnecessary once parallel `Card`s run only their own target/regression + unit/CLI suites.
  - `skill-review` wall-clock reporting — separate `Product` (`skill-review`), handle independently.
  - Engineer temp-file boundary (`C16`), verbatim `Landing Audit`/`Brief` compliance (`C02`/`C15`), and OS-skipped regression test handling (P35 `W10`) — defer unless `/brain-storm` identifies a trivial guardrail without bloating this phase.
- **Questions for `brain-storm`:**
  - Exact `Done when` scoping rule for each `Card` kind (`build`, `setup`, `verify`, `fix` [mutation, review, Triage/Revise], `test-fix`, and `Fixture Repair`), and how `done-when.mjs` (`review` subcommand, `tap --card`) updates when `review` `fix` `Card`s drop the full-`Product` `Oracle`.
  - Exact `Pre-Dispatch Check` contract in `PHASE-FORMAT.md` for `build` `Card`s (target-only failure check + `Oracle` immutability) and for exempting post-Gate `review` `fix` `Card`s.
  - Exact incremental Gate Pass 2+ contract: how `<last-green-mutation-sha>` is recorded/read for skipping unchanged-file Stryker, and whether sibling `Product` suites trigger via a shared-file check, a mandatory pre-`Branch Landing` full-suite pass, or both.
  - Which existing locked tests in `workflow-core` (including P28 `R150` review `fix` assertions) assert full-`Oracle` or `{regression-exclude}` `Done when` and must be retired alongside the spec amendment.
  - Exact stable marker / rule wording for `work-planner`'s Plan-mode sweeps (locked tests, sibling `SKILL.md` rules, Windows `core.ignorecase=true`) and `Fixture Repair`'s 1-retry + `test-reviewer` ordering + parallel review-fix batching rules.
- Handoff: `/brain-storm from .workflow/incubations/scoped-card-suites.md`
