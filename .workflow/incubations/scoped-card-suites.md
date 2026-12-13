# Incubation - Scoped Card Suites and Plan-Mode Locked-Test Sweep

Status: graduated
Started: 2026-12-13
Updated: 2026-12-13

## Spark
- During P28 (`workflow-core`, Claude Code session `2ab1c790`), five parallel `build` `Card`s (`S02`, `S04`, `S05`, `S06`, `S07`) all ran the full 5-glob, 4-`Product`, 1,878-test suite concurrently in one shared working tree while `S05`'s edit broke a missed locked test (`[R122-04]`).
- That caused ~11-minute Windows contention per run, cross-card test poisoning (`S02`, `S04`, `S06`, `S07` all suffered false failures, extra full-suite runs, and a temporary `git clone` workaround), and—combined with pre-P28 `WORKFLOW_HOME` lacking TAP and the `Long runs` rule—four orphaned `bash.exe` `until grep -q "^# fail"` polling loops that spun indefinitely.
- Checking `workflow-core-spec.md`, `PHASE-FORMAT.md`, `work-planner/SKILL.md`, and `pull-work/SKILL.md` showed that P28 (`R150`) only removed the full cross-`Product` suite from mutation and review `fix` `Card`s—leaving `build`, `Triage`/`Revise` `fix`, and `Fixture Repair` `Card`s running the full cross-`Product` suite outside the `Gate`.

## Current Mental Model
- **Verified gap in current suite scoping (`workflow-core-spec.md` R150, `PHASE-FORMAT.md:43,68-70,88`, `work-planner/SKILL.md:85`, `pull-work/SKILL.md:109,117`, `phase-28.md` S02–S07):**
  - Even after P28–P31 land, the full cross-`Product` suite still runs in four places outside `Gate` step 1: `build` `Card` `Done when` (in Pre-Dispatch Check, inside every parallel engineer, and in Dispatch step 5), `Triage`/`Revise` `fix` `Card`s, `Fixture Repair` (`Scope: fixture`) checks, and `work-planner` Plan step 2 (`repo-scout` baseline).
  - Scoping `build` `Card`s to their own `Product`'s `Oracle` is **not** sufficient when parallel `Card`s belong to the same `Product`: in P28, all five parallel `Card`s belonged to `workflow-core`, so `S05`'s uncommitted edit to `pull-work/SKILL.md` broke `[R122-04]` inside `workflow-core`'s own `Oracle` (`p08-s07.test.mjs:106`) for `S02`, `S04`, and `S07`.
- **Unified test-scope invariant (current leaning):**
  - Restrict the full cross-`Product` suite strictly to **two** places: Plan step 2 (`repo-scout` baseline, once at `Phase` start) and `Gate` step 1 (once per `Gate` pass).
  - Every `Card`'s `Done when` runs only the suites it directly owns or touches (`build` `Card`s run only their own target acceptance scenarios + unit suites in `Files`).
- **Paired Plan-mode locked-test sweep (verified gap in `2ab1c790` `W1`):**
  - P28 planning retired locked assertion `[R128-02]` (mutation fix `Card` full-suite `Done when`) in `S01`, but missed `[R122-04]` (review fix `Card` full-suite `Done when`), blocking `S05` mid-dispatch.
  - Because remaining mutation phases (`P29`–`P31`) also amend existing `R126`–`R129` rules, adding a lightweight Plan-mode sweep in `work-planner`—searching locked `Oracle` tests whenever a `Phase` retires or alters an existing rule—prevents planned conflicts from reaching Dispatch or `Gate` `Triage`.

```text
Full cross-Product suite  ──► ONLY at:
                                • Plan baseline (`repo-scout`, once at Phase start)
                                • Gate step 1 (once per Gate pass)

Every Card's `Done when`  ──► SCOPED to what that Card owns/touches:
  • `build` Card          ──► own `Acceptance tests` (target IDs) + own unit suites in `Files`
  • `setup` / `verify`    ──► own affected suites only (never cross-Product globs)
  • `fix` (mutation)      ──► gate result's `unitSuites` (already shipped in P28)
  • `fix` (review)        ──► own `Plan`'s `Oracle` + unit suites in `Files` (already shipped in P28)
  • `fix` (Triage/Revise) ──► own `Restores` / failing tests + unit suites in `Files`
  • `test-fix`            ──► its `Restores` / `Adds` tests
  • `Fixture Repair`      ──► its `Restores` / `Adds` tests + own `Plan`'s `Oracle`
```

## What Fits vs. What Clashes

| Dimension | Current Setup (Observed after P28) | Emerging Direction & Take |
| --- | --- | --- |
| **Where full cross-`Product` suite runs** | Plan baseline, every `build` `Card` (Pre-Dispatch, engineer, step 5), `Triage`/`Revise` `fix` `Card`s, `Fixture Repair`, and `Gate` step 1 (`PHASE-FORMAT.md:68-70,88`). | **Full cross-`Product` suite only at Plan baseline and `Gate` step 1.** Every `Card` runs only its scoped suites. |
| **Parallel `build` `Card`s in one working tree** | 5 agents run 1,878 tests concurrently → 5× Windows contention (~11m) + sibling uncommitted edits poison each other's suites (`2ab1c790` `W2`). | **`build` `Card`s run only their own target acceptance scenarios + unit suites in `Files`** (~2–5s, zero contention, zero cross-card poisoning). Older regressions surface once cleanly at `Gate` step 1 → `Triage`. |
| **Conflicting locked tests on retired rules** | `work-planner` retired `[R128-02]` in `S01` but missed `[R122-04]`, blocking `S05` (`2ab1c790` `W1`). | **Plan-mode sweep:** whenever a `Phase` retires or alters existing behavior, `work-planner` searches locked `Oracle` tests before `Phase Review` so conflicting assertions get `Scope: assertion` `test-fix` `Card`s upfront. |
| **`Escalation` `Outside cause` order (`W3`/`W4`) & `SubagentHandback` (`W6`)** | `Junior stop` escalated `S05` before checking `Outside cause`; `Brief` appended `needs input:` after `Continue:`; `haiku-5.5` skipped `SubagentHandback` once. | **Skip / defer to avoid overcorrection:** `W3`/`W4` rarely fire once `W1` catches retired assertions in Plan mode; `W6` is a single Harness-specific model habit. |

## Tensions & Tradeoffs
- **Later detection of older same-`Product` regressions vs. fast, isolated parallel Dispatch:** When `build` `Card`s run only their own target + unit suites, an accidental regression against an *older* test in the same `Product` (or a missed retired assertion like `[R122-04]`) commits during Dispatch and surfaces once at `Gate` step 1 → `Triage` rather than failing inside the engineer's `Done when`. The Developer explicitly accepted this tradeoff because `Gate` step 1 runs once on a clean committed tree without poisoning sibling `Card`s, and the Plan-mode locked-test sweep catches planned rule retirements before Dispatch.
- **`{regression-exclude}` simplification:** `build` `Card`s running only their own target scenarios + own unit suites no longer need `{regression-exclude}` in their `Done when`; only `Oracle`-wide commands (such as review `fix` `Card`s and `Fixture Repair`) still materialize `{regression-exclude}`.
- **Simplest 80/20 baseline:** Keep only two changes—(1) unified suite scoping (full cross-`Product` suite strictly at Plan baseline + `Gate` step 1; every `Card` scoped) and (2) Plan-mode locked-test sweep when retiring/changing existing rules. Skip `W3`/`W4` (`Outside cause` / `Brief`) and `W6` (`SubagentHandback`), and rely on P28's already-shipped `Long runs` and TAP rules (once P28 lands + `update-home` runs) for `W5`.
- **Assumptions to verify:**
  - Whether running `build` `Card`s with target + unit suites only eliminates parallel contention and cross-card interference across `P29`–`P31` without making `Gate` `Triage` noisier.
  - Whether a lightweight judgment/search rule in `work-planner` Plan mode catches conflicting locked assertions reliably on `P29`–`P31` without adding a new script.
  - Whether any existing locked acceptance tests outside `R150` assert `{regression-exclude}` or full-suite `Done when` on `build` `Card`s or `Fixture Repair` (`PHASE-FORMAT.md`).

## Sources
- Local evidence (no external web sources used):
  - Blind `skill-reviewer` Deep Review of Claude Code session `2ab1c790-0c65-4c45-9c37-d8ca6a590cd8` (`pull-work` on `workflow/workflow-core-p28`, 1,482 records across 8 files, verdict `High problems`: `W1`–`W6`), plus live Windows process inspection showing 4 orphaned `bash.exe` polling trees (`45396/52616`, `25504/44836`, `20976/38872`, `39440/50972`) stuck on `until grep -q "^# fail"`.
  - Repository files on `workflow/workflow-core-p28`: `.workflow/specs/workflow-core-spec.md` (`R150`–`R154`), `.workflow/plans/workflow-core/plan.md`, `.workflow/plans/workflow-core/phase-28.md`, `.github/skills/pull-work/SKILL.md`, `.github/skills/pull-work/scripts/parse-args.mjs`, `.github/skills/pull-work/scripts/branch.mjs`, `.github/skills/work-planner/SKILL.md`, `.github/skills/work-planner/references/PHASE-FORMAT.md`, and commits `e3ab95d` (`S02`), `0d3c0d5` (`S06`), `904fb40` (`S07`), `f201617` (`block S05`).
  - Preceding incubation: [mutation-timeouts-and-fix-rounds.md](mutation-timeouts-and-fix-rounds.md) (graduated; delivered as `workflow-core` `P28`–`P31`).

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Make `Gate` step 1 (plus the once-per-`Phase` Plan baseline) the only place the full cross-`Product` suite runs: every `Card`'s `Done when` (`build`, `setup`, `verify`, `fix`, `test-fix`, and `Fixture Repair`) runs only its own scoped suites, paired with a Plan-mode sweep in `work-planner` for locked `Oracle` tests that conflict with retired or changed rules.
- **Keep:**
  - **Unified suite scoping (`W2`):** `build` `Card`s run only their own target acceptance scenarios (`Acceptance tests` with `--test-name-pattern`) plus their own unit suites in `Files`; `Triage`/`Revise` `fix` `Card`s run their `Restores`/failing tests plus unit suites in `Files`; `setup`/`verify` `Card`s run only their affected suites; `Fixture Repair` runs its `Restores`/`Adds` tests plus its own `Plan`'s `Oracle` (with `{regression-exclude}`); full cross-`Product` suite runs strictly at Plan baseline (`repo-scout`) and `Gate` step 1.
  - **Plan-mode locked-test sweep (`W1`):** When a `Phase` retires or alters an existing rule, `work-planner` Plan mode searches all locked `Oracle` tests for assertions expecting the old behavior and plans `Scope: assertion` `test-fix` `Card`s before `Phase Review`.
  - **Delivery sequence:** Inject immediately after `workflow-core` `P28` lands on `main` and `update-home` syncs `WORKFLOW_HOME`; let `/work-planner workflow-core` Reconcile slot this thin phase **ahead of the remaining planned mutation phases** (new `P29`, shifting the three unstarted mutation phases to `P30`–`P32`).
- **Reject / Defer:**
  - Changing `pull-work` `Escalation` `Outside cause` check order (`W4`) or `Brief` post-`Continue:` wording (`W3`) — deferred to avoid overcorrection.
  - Adding Harness-specific `SubagentHandback` instructions to engineer agent definitions (`W6`) — deferred as a single model habit / Harness responsibility.
  - Worktree-per-parallel-Card isolation — unnecessary once parallel `build` `Card`s run only their own target + unit tests.
- **Questions for `brain-storm`:**
  - Exact `Done when` scoping rule for each non-mutation/non-review `Card` kind (`build`, `setup`, `verify`, `Triage`/`Revise` `fix`, `test-fix`, and `Fixture Repair`), and whether `done-when.mjs` needs any new subcommand or whether `PHASE-FORMAT.md` + `done-when.mjs tap` cover `build` `Card`s directly.
  - How `Pre-Dispatch Check` (`PHASE-FORMAT.md`) adapts when a `build` `Card`'s `Done when` runs only its target scenarios + unit suites (still verifying target failure count and `Oracle` immutability without running the full cross-`Product` suite per `Card`).
  - Which existing locked tests in `workflow-core` assert full-suite `Done when` or `{regression-exclude}` on `build` `Card`s or `Fixture Repair` and must be retired alongside the spec amendment.
  - Exact stable marker / rule wording for `work-planner`'s Plan-mode locked-test sweep when retiring or modifying existing requirements.
- Handoff: `/brain-storm from .workflow/incubations/scoped-card-suites.md`
