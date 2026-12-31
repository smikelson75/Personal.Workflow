# Incubation - Cross-Model Review Materiality and Tier-Aware Decisions

Status: incubating
Started: 2026-12-30
Updated: 2026-12-30

## Spark
- Spun out of `.workflow/incubations/pull-work-defect-reduction.md` on 2026-12-30 as **Wave 2** (confirmed **Queue Slot 6**, directly behind **Slot 5 `antigravity-harness`**).
- Observed problem (2026-12-30 longitudinal audit across 103 `Phase`s & 1,048 Claude Code subagent logs): after Claude Code `v2.1.353 -> v2.1.354` (Dec 21) switched non-Haiku agents from Claude `5.5 -> 5.6`, `code-review` sweep findings jumped **2.4×** (`0.53 -> 1.25/lens`), exotic adversarial hardening surged **9×** (`0.03 -> 0.27/build-card`), and planner-baked algorithm bugs (`P45 S08`, `P53 S15`, `P55 S07`, `P56 S07/S09`) still slipped through `Card Check`.
- Why separated & sequenced at Slot 6 (behind `antigravity-harness` Slot 5): the Developer rightly refused to loosen earned judgment guardrails blindly without Antigravity integrated for live cross-model probing (`Opus 5.6` vs. `OpenAI 6.3 Astra` vs. `Gemini 4 Neon`) and without first measuring how much Slot 1 (`workflow-context-simplification`) + Slot 2 (`pull-work-defect-reduction` Wave 1 deterministic controls) already solve. Slot 6 includes an explicit **confirm-or-drop check** before graduating.

## Current Mental Model

### Two Model-Neutral Judgment Levers (Only If Slots 3–5 Still Show Residual Pain)

1. **Lever A — Objective 3-Way Materiality Gate in `Phase Lead` (Not `code-review`):**
   - **Why `Phase Lead`, never `code-review.agent.md`:** Per `core/agents/README.md` line 23, **Copilot CLI uses its built-in `code-review` in preference to `core/agents/code-review.agent.md`**. Putting materiality logic in `code-review.agent.md` fails completely on Copilot CLI, whereas `Phase Lead` (`core/agents/phase-lead.agent.md`) runs across every `Harness` and filters all lens outputs.
   - **Observed bottleneck today:** `phase-lead.agent.md` lines 25–28 has `Step 1` (reproducible probe), `Step 2` (>100× numeric headroom only), and `Step 3 (confirmed): a fix is cheaper than more proof`. Any contrived adversarial input that reproduces in a temp probe (e.g., invalid raw non-UTF-8 bytes in JS comments `HRW P19 S14/S17`, 5-way merge-deletion git history `HRW P20 S19`, `U+2028`/`U+2029` line separators, PowerShell typographic quotes `P52 S11`) becomes a mandatory blocking fix `Card`, multi-file sibling sweep, and locked regression test.
   - **Three-way objective disposition (replaces binary `Confirmed` vs. `Dropped`):**
     - **Blocking (`Fix card:`):** Violates a `Behavior Spec` requirement or Card `Decision` under normal/documented repo or user inputs; breaks a sibling caller contract; fails on a supported OS/Node floor (Windows `core.ignorecase`, CRLF, documented Node floor); or causes silent wrong verdict, data loss, or command injection on realistic repo/CLI inputs.
     - **Advisory (`Hardening note:`):** Reproducible *only* under contrived non-spec bytes/characters or non-standard developer env overrides — surfaced verbatim in the `Landing Audit` with **zero** blocking fix `Card` and **zero** sibling sweep so the Developer can still promote any item explicitly.
     - **Dropped:** Fails Step 1 probe, clears Step 2 headroom, or is invalid.
2. **Lever B — Tier-Aware `Decisions` Density (`senior` Contracts vs. `junior` Mechanics):**
   - **Observed bottleneck today:** On complex `senior` `Card`s, `/work-planner` often prescribes buggy internal helper algorithms/regexes inside `Decisions` (`P45 S08`, `P53 S15`, `P55 S07`, `P56 S07/S09`), and `senior-engineer.agent.md` (*"Follow `Decisions` exactly ... obey every Decision"*) forces strong models (`Sonnet 5.6`, `Astra`, `Neon`) to implement the planner's buggy algorithm verbatim instead of verifying design live against unit tests.
   - **Why uniform loosening clashes:** `junior-engineer` (`Haiku 5.5`: `2.0%` stop rate across 152 runs; `GPT-6 Luna`, `Gemini 3.8 Flash`, future local models) succeeds *specifically because* `junior` `Card`s pin explicit mechanics and `Patterns`. Loosening `Decisions` across all `Card`s would break cheap-tier execution.
   - **Tier-aware boundary:**
     - **`senior` `Card`s:** Pin observable contracts, invariants, I/O shapes, exit codes, edge-case requirements, and affected callers — leave internal helper decomposition and algorithm mechanics open to the implementing engineer inside `Files`.
     - **`junior` `Card`s:** Keep explicit mechanics and concrete `Patterns` unchanged.

```text
  [Prerequisites — Slots 1 to 5 Complete]
   - Slot 1+2 deterministic controls live (cut ~53-59% of 5.6 defects)
   - Slots 3-5 give 3 full Features of real post-Wave-1 defect data
   - Slot 5 (antigravity-harness) enables live Gemini 4 Neon probing
                                |
                                v
                  [SLOT 6 CONFIRM-OR-DROP GATE]
   1. Do Slots 3-5 still show painful exotic hardening or planner-baked bugs?
      - NO  --> DROP this incubation cleanly from /queue (zero earned rules touched)
      - YES --> Run 10-15 finding replay probe across Opus 5.6 / Astra / Gemini 4 Neon
                                |
                                v
   Only if probe shows high agreement & zero missed real bugs:
    - Lever A: Phase Lead 3-way materiality (Blocking | Hardening note | Dropped)
    - Lever B: Tier-aware Decisions (senior = contracts/invariants; junior = exact)
```

### Cross-Model Impact Matrix *(Inferred for `Astra` & `Neon`; Observed for `Claude 5.5/5.6` — Must Verify in Probe)*

| Lever | `Claude` (`Opus/Sonnet 5.6`, `Haiku 5.5`) | `OpenAI` (`GPT-6.3 Astra`, `6.1 Sol/Terra`, `Luna`) | `Google` (`Gemini 4 Neon`, `Hydrogen`, `Flash`) | Failure Mode to Test in Replay Probe |
| --- | --- | --- | --- | --- |
| **Lever A: `Phase Lead` 3-way materiality** | Channels `Opus 5.6` adversarial thoroughness into visible `Hardening note:`s instead of blocking loops | High precision on explicit categorical rules; avoids vague-adjective drift | Safe advisory middle bucket prevents silent over-dropping on borderline findings | Ensure neither `Astra` nor `Neon` demotes real Windows, security, or contract bugs to `Hardening note:` |
| **Lever B: Tier-aware `Decisions`** | Frees `Sonnet 5.6` from buggy planner pseudo-code; keeps `Haiku 5.5` exact | Matches `Astra`/`Terra` contract-first strength; keeps `Luna` exact | Matches `Neon`/`Hydrogen` holistic reasoning; keeps `Flash` exact | Ensure `Terra`/`Hydrogen` do not miss edge cases when internal pseudo-code is omitted |

## What Fits vs. What Clashes

| Dimension | Naive `Opus 5.6` Tuning (Clashes) | Model-Neutral Multi-Harness Design (Fits) |
| --- | --- | --- |
| **Softening review** | Tell `code-review` *"be less pedantic / skip rare edge cases"* — ignored by Copilot CLI's built-in `code-review` and risks making `Astra`/`Neon` drop real Windows or security bugs | Keep lenses sharp; put **objective observable criteria** in `Phase Lead` and keep advisory items visible as `Hardening note:` in `Landing Audit`. |
| **Unhobbling engineers** | Remove `Decisions` detail across *all* `Card`s assuming frontier coding autonomy — breaks `Haiku 5.5`, `GPT-6 Luna`, `Gemini 3.8 Flash`, and local models | Split strictly by `Tier`: `senior` pins observable invariants with open internal algorithm; `junior` stays explicit with `Patterns`. |
| **Timing** | Change judgment rules blind before deterministic fixes and before Antigravity probing exists | **Confirmed Slot 6** — right behind `antigravity-harness` (Slot 5) and ahead of `multi-spec-alignment` (Slot 7) & `parallel-feature-delivery` (Slot 8), with a confirm-or-drop check first. |

## Tensions & Tradeoffs
- **Cross-model calibration risk (strict vs. permissive):** Too loose -> a lenient model demotes a genuine data-loss or security bug to `Hardening note:`. Too tight -> strict models (`Opus 5.6`, `Astra`, `Neon`) still classify exotic edge cases as Blocking. Objective boundary examples + empirical replay across all 3 families are mandatory before graduating.
- **Thin line between "open algorithm" and "missing invariant":** Dropping internal helper pseudo-code on `senior` `Card`s works only if `/work-planner` still pins every observable edge case (otherwise mid-tier models `Terra`/`Hydrogen` will miss the edge case just as easily).
- **Simplest 80/20 baseline:** Check Slots 3–5 defect data first — **dropping this `Feature` completely** is the simplest outcome if Slots 1–2 already cut defects enough! If residual exotic noise *does* remain, ship **Lever A only** (objective `Phase Lead` 3-way materiality + `Hardening note:`) before touching `Decisions` conventions.
- **Assumptions to verify (all mandatory via Slot 5 `antigravity-harness` + Copilot CLI before graduating):**
  - **10–15 finding cross-model replay probe:** Replay a balanced historical mix — real functional/OS/security bugs (`P53 S11/S19`, `P55 S07/S09`, `P56 S07/S09`, `HRW P12 S08`) vs. exotic hardening (`HRW P19 S14`, `HRW P20 S19/S23`, `P49 S30/S32/S40`, `P52 S11`, `P56 S16`) — through the draft `Phase Lead` materiality rubric on `Opus 5.6`, `OpenAI 6.3 Astra` (or active OpenAI Copilot tier), and `Gemini 4 Neon` to verify classification agreement and 0% missed real bugs.
  - **Copilot CLI built-in `code-review` handoff:** Confirm Copilot CLI routes built-in `code-review` findings through our `phase-lead.agent.md` verbatim.
  - **Post-Wave-1 residual measurement:** Inspect Slots 3–5 (`git-backed-archival`, `workflow-health-checks`, `antigravity-harness`) actual defect rates before deciding to build or drop.

## Sources
- Full 103-phase defect dataset, 1,048 Claude Code subagent logs, commit SHAs, and session UUIDs live in `.workflow/incubations/pull-work-defect-reduction.md` (Slot 2 — `## Sources`).
- Local agent & multi-harness definitions (verified 2026-12-30):
  - `core/agents/phase-lead.agent.md` (lines 25–28 proof ladder `Step 1/2/3`, sibling sweep, stop triggers)
  - `core/agents/code-review.agent.md` (3 `Review Lens`es)
  - `core/agents/README.md` (line 23: Copilot CLI built-in `code-review` override; pinned Anthropic/OpenAI/Google model matrix)
  - `core/agents/{junior-engineer,senior-engineer,card-reviewer,mutation-reviewer}.agent.md`
- Historical replay seed defects (all documented in `.workflow/plans/workflow-core/phase-{45,49,52,53,55,56}.md` and `.workflow/plans/home-repo-workflow/phase-{12,19,20}.md`):
  - *Exotic hardening candidates:* `HRW P19 S14/S17`, `P49 S28/S30/S32/S38/S40`, `HRW P20 S10–S23`, `P52 S08/S11`, `P56 S16`
  - *Planner-baked algorithm bugs:* `P45 S08`, `P53 S07 -> S15`, `P55 S01 -> S07`, `P56 S02/S04 -> S07/S09`
- Prerequisite incubation: `.workflow/incubations/antigravity-harness.md` (Slot 5).

## Open Threads
- **Confirm-or-drop decision after Slot 5:** Check whether Slots 3–5 still produce enough exotic hardening or planner-baked algorithm defects to justify touching judgment rules at all.
- **Exact `Hardening note:` vs. `Fix card:` wording:** Refine the objective criteria and concrete examples using the 10–15 finding cross-model replay probe across `Opus 5.6`, `Astra`, and `Gemini 4 Neon`.
- **Whether Lever B (`senior` `Decisions`) is needed separately:** Verify whether `senior` planner-baked bugs still occur once Slot 1 shrinks `work-planner/SKILL.md` and Slot 2 adds the locked-test sweep.

## Pick Up Here
- After Slot 5 (`antigravity-harness`) lands, review actual defect counts across Slots 3–5; if exotic hardening or planner-baked algorithm defects still hurt, run the 10–15 finding replay probe across `Opus 5.6`, `OpenAI 6.3 Astra`, and `Gemini 4 Neon` before graduating — otherwise drop this incubation cleanly from `/queue`.
