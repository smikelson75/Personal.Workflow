# Incubation - Autonomous Execution and Feature Slicing

Status: graduated
Started: 2026-12-09
Updated: 2026-12-09

## Spark
- Started from investigating why `home-repo-workflow` P12 bounced repeatedly between `/work-planner` and `/pull-work` on `workflow/home-repo-workflow-p13`, and expanded into understanding how to eliminate mid-phase review/handoff ping-pong without missing real defects or rubber-stamping weak work.
- During incubation, the original **Feature Slicing** thread proved to overlap directly with Increment 3 of `cross-product-simplification.md` and was folded there (**Track C**), leaving this note tightly scoped to **Track A: the Execution Engine**.

## Current Mental Model
- **What actually caused the P11–P12 ping-pong (observed on `workflow/home-repo-workflow-p13`, commits `21cd646`–`814edb6`, `plan.md`, `phase-12.md`, and `.github/skills/pull-work/SKILL.md`):**
  - **2 planned slices (`S01`–`S02`) snowballed into 12 slices (`S01`–`S12`) across 5 review passes.** Almost every added card (`S03`–`S12`) fixed a genuine defect (not style noise): `NODE_TEST_CONTEXT` test-harness leak (`S03`), non-ASCII `git` quoting & invalid JSON config (`S04`), duplicate survivor IDs hitting real `glossary-model.mjs` line 39 (`S05`), sibling copy-paste lag across the other 3 Stryker scripts (`S06`, `S12`), missing default `mutate` scope (`S07`), Windows `shell: true` spaces/injection bug (`S08`), glob characters `[slug]` and `,` (`S09`), compact `import{a}from'...'` (`S10`), and exclude-only `!` mutate lists (`S11`).
  - **Five compounding mechanics turned 10 real bugs into 5 separate human round-trips:**
    1. *Zero-dep boundary-code density (observed):* hand-rolled process spawning, `git` output parsing, glob escaping, JS import regexes, and tool-config semantics create a deep edge-case surface.
    2. *4x copy-paste + narrow `Do not:` (observed):* `S04` fixed `git -z` and bad JSON only in `stryker-node-esm` while explicitly forbidding edits to the other 3 sibling scripts, guaranteeing `S06` and `S12` rounds later.
    3. *Shallow single-pass discovery (inference):* `code-review.agent.md` runs one pass at `reasoning-effort: medium`, anchoring on the first 2–3 provable defects per pass and stopping—leaving the remaining defects for later passes.
    4. *Uncapped full-diff re-arming + `fixture-leak.mjs` false positives (observed):* `S05` touched all 4 scripts on an unlanded P10–P12 branch, exposing ~600 lines of P10+P12 code in `git diff main...HEAD -- <Files>`. Meanwhile `fixture-leak.mjs` flagged 7 of 12 cards (`S01`, `S02`, `S04`, `S05`, `S06`, `S07`, `S09`) with `Review: required - test literal in product code` on legitimate contract strings, re-triggering a full `main...HEAD` review after every small fix with no round cap.
    5. *Full human round-trip per discovery (observed):* every review-born `build` Card forced `Next: phase review P12` → `/work-planner` → `Phase Review` → test lock → `/pull-work`. Additionally, `Fixture Repair Check` forced zero-assertion-change pre-build harness fixes (`S03`) into `Scope: assertion`, and `senior` cards got zero retries before reverting and bouncing to `/work-planner`.
- **Core design principle:** Keep upfront planning light-touch (avoiding speculative edge-case bloat and extra code that compounds over time) and invest in a **deeper post-build `Review` sweep** once concrete hazards exist in real code—separating *one-shot discovery* from *fresh-context batched execution*.
- **Track A Execution Engine (80/20 v1 cut):**
  - Keep **one** upfront human `Phase Review` per `Phase` for now (parking removal of upfront `Phase Review` behind an independent reviewer until Track A proves out on Track B).
  - After `Gate` passes, run **parallel focused post-build `Review` lenses** (e.g., contract & input edge cases; trust boundaries, OS/shell & resource safety; cross-file & sibling consistency) on the diff so real bugs surface in one round rather than 2 at a time.
  - Hand parallel lens outputs to a **strong-model Merge & Plan subagent inside `/pull-work`** that deduplicates findings, drops noise, sweeps sibling copies for the same defect class, and groups fixes into fresh-context Cards—plus handles contract-preserving mid-phase snags (pre-build fixture repairs, `senior` retries) autonomously.
  - Stop mid-phase *only* when a finding exposes a spec gap/contradiction, would weaken an existing locked assertion, or surfaces a hard-to-reverse `ADR candidate`.
  - **Convergence guardrails:** re-review only the new fix diff (`<pre-fix>..HEAD`), never re-mining untouched historical `main...HEAD` code; fix `fixture-leak.mjs` so legitimate contract strings stop forcing `Review: required`.
  - Present a concise **goalpost & decision audit** at `Branch Landing` (what parallel lenses found, what was merged/dropped, which fix Cards and regression tests ran).

```text
  Upfront Phase Review (kept in v1) ─► Build ─► Gate passes
                                                    │
                                                    ▼
                    Parallel Focused Review Lenses (Contract/Edges | Trust/OS | Sibling Consistency)
                                                    │
                                                    ▼
                    Strong-model Merge & Plan Subagent (deduplicates, drops noise,
                    sweeps sibling copies, groups into fresh-context fix Cards)
                                                    │
                     ┌──────────────────────────────┴──────────────────────────────┐
                     ▼                                                             ▼
      Spec break, weakened assertion,                               Contract-preserving fixes
      or ADR candidate ─► STOP for Developer                        ─► Fresh subagent per Card
                                                                                   │
                                                                                   ▼
                                                                    Verify ONLY fix diff (<pre-fix>..HEAD)
                                                                    + audit summary at Branch Landing
```

## What Fits vs. What Clashes

| Dimension | Today's Setup (Observed) | Track A Direction & Take |
| --- | --- | --- |
| **Post-build `Review` depth** | Single `code-review` agent at `reasoning-effort: medium` across all 4 defect classes; caught ~2–3 real bugs per pass across 5 passes in P12. | **Parallel focused lenses:** trades higher per-round review token spend for higher accuracy, real trust in the code, and 1 parallel round instead of 5 sequential round-trips. |
| **Sibling-copy drift** | `S04` fixed `git -z` and bad JSON only in `node-esm` (`Do not:` blocked the other 3 scripts), forcing `S06` and `S12` later. | **Sibling sweep + grouped fix Cards:** when a defect class is found in one file, sweep sibling copies and fix the class together in one Card. |
| **Review convergence & `fixture-leak.mjs`** | No review convergence bound; re-review passes full `git diff main...HEAD`; `fixture-leak.mjs` upgraded 7 of 12 P12 cards (`S01`, `S02`, `S04`, `S05`, `S06`, `S07`, `S09`) to `Review: required - test literal in product code`. | **Diff-scoped re-review (`<pre-fix>..HEAD`) + `fixture-leak.mjs` fix:** re-verify only the new fix diff so fixes converge cleanly without blindly re-arming full-branch review on contract strings. |
| **Mid-phase snags & review-fix handoffs** | Review-born `build` Cards, pre-build fixture repairs (`S03`), and zero-retry `senior` stops all halt `/pull-work` and bounce to `/work-planner` + human `Phase Review`. | **Strong-model subagent inside `/pull-work`:** deduplicates parallel review output, groups fresh-context fix Cards, handles contract-preserving snags autonomously; stops early *only* on spec breaks, weakened assertions, or `ADR candidate`s. Note: `$WORKFLOW_HOME/.workflow-core/hooks/scripts/guard-locked-tests.mjs` checks `plan.md`'s `Next:` line rather than caller identity, so adding regression tests vs. weakening locked assertions needs clear enforcement. |
| **Upfront `Phase Review` & Feature Slicing** | Originally bundled full removal of upfront `Phase Review` and vertical feature slicing into this same note. | **Deferred cleanly:** keep one upfront `Phase Review` per `Phase` in Track A v1 (revisit independent spec-vs-test reviewer after dogfooding Track A on Track B); Feature Slicing moved into `cross-product-simplification.md` Increment 3 (**Track C**). |

## Tensions & Tradeoffs
- **Parallel-lens duplication & merge quality:** Running 2–3 lenses in parallel risks overlapping or borderline findings; relying on a strong-model merge step keeps the fix batch clean without forcing the Developer to triage raw lens output, at the cost of extra review tokens per `Phase`.
- **Upfront edge-case checks vs. deep post-build review:** Heavy upfront edge-case specification risks speculative bloat and unnecessary code that compounds over time. Keeping upfront planning light-touch and putting depth into post-build `Review` catches concrete hazards visible in real code.
- **Strengthening vs. weakening the `Oracle` autonomously:** Allowing `/pull-work`'s autonomous subagent to add new regression tests or repair broken fixtures removes rubber-stamp handoffs, while any change that weakens an existing locked assertion must still stop for the Developer.
- **Building Track A under today's workflow:** Keeping Track A to the 80/20 mid-phase cut (retaining upfront `Phase Review` for now) keeps the build manageable before Track A itself exists, and lets Track B (`workflow-core-source.md`) serve as Track A's first live dogfood run.
- **Delivery sequence agreed across active incubations:** (1) Finish in-flight `home-repo-workflow` P12/P13 + `workflow-core` P18 and dogfood `/retire-product` (6 → 4 `Product`s); (2) drop `esm-mutation-testing.md` (superseded); (3) **Track A** (this note); (4) **Track B** (`workflow-core-source.md`); (5) **Track C** (`cross-product-simplification.md` Increment 3, absorbing Feature Slicing).
- **Simplest 80/20 baseline (adopted for Track A v1):** Keep one upfront `Phase Review` per `Phase`; ship parallel focused `Review` lenses, strong-model merge/deduplication + sibling-copy sweep + autonomous mid-phase snag/fix batching inside `/pull-work`, diff-scoped re-review (`<pre-fix>..HEAD`), `fixture-leak.mjs` false-positive fix, and a `Branch Landing` audit summary. Defer dropping routine upfront `Phase Review` until Track A is verified live on Track B.
- **Assumptions to verify:**
  - Signal-to-noise ratio, deduplication quality, and token cost of parallel focused `Review` lenses in live runs (first tested on Track B).
  - Final closeout behavior of `home-repo-workflow` P12 (`S10`–`S12`) and P13 on `workflow/home-repo-workflow-p13` (still in progress as of `814edb6`).
  - *(For the deferred follow-up)* Whether an independent agent review reliably catches weak initial acceptance tests against a frozen `Behavior Spec` without human `Phase Review`.

## Sources
- Local repo evidence observed on `workflow/home-repo-workflow-p13` (`git log` `21cd646`–`814edb6`, `.workflow/plans/home-repo-workflow/plan.md`, `phase-10.md`, `phase-12.md`) and `workflow/increment-three` (`.github/skills/pull-work/SKILL.md`, `.github/agents/code-review.agent.md`, `$WORKFLOW_HOME/.workflow-core/hooks/scripts/guard-locked-tests.mjs`).
- [Feature slicing — Tech Lead Handbook](https://techleadhandbook.org/ways-of-working/feature-slicing/) — moved with the Feature Slicing thread into `.workflow/incubations/cross-product-simplification.md` (Track C / Increment 3).

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Upgrade `/pull-work`'s mid-phase execution and post-build `Review` into a converging, high-trust **Execution Engine** (**Track A**): replace shallow single-pass `main...HEAD` re-review loops and human-courier bounces with **parallel focused post-build `Review` lenses**, a **strong-model merge/sibling-sweep & autonomous snag-handling subagent** dispatching fresh-context fix Cards, **diff-scoped re-review**, a **`fixture-leak.mjs` false-positive fix**, and a concise **goalpost & decision audit** at `Branch Landing`.
- **Keep:**
  - Parallel focused post-build `Review` lenses (targeting distinct defect classes such as contract/edge cases, trust boundaries/OS/safety, and cross-file/sibling consistency) so real defects are found in one sweep.
  - Strong-model Merge & Plan subagent inside `/pull-work` that deduplicates lens findings, drops noise, sweeps sibling copies to fix the same defect class together, groups work into fresh-context fix/build Cards, and autonomously handles contract-preserving mid-phase snags (pre-build fixture repairs, `senior` retries).
  - Strict mid-phase stop boundary: stop early for the Developer *only* on `Behavior Spec` gaps/contradictions, any change that weakens an existing locked assertion, or a hard-to-reverse `ADR candidate`.
  - Convergence guardrails: scope re-review to only the new fix diff (`<pre-fix>..HEAD`), and fix `fixture-leak.mjs` false positives so legitimate contract strings stop forcing `Review: required`.
  - Concise goalpost & decision audit included in `Branch Landing` (lens findings, merged/dropped items, fix Cards and regression tests run).
  - Keep the single upfront `Phase Review` Checkpoint at the start of a `Phase`.
- **Reject / Defer (do not re-litigate in `/brain-storm` unless a real tension is better relieved by a small scope adjustment):**
  - Dropping routine upfront `Phase Review` via an independent spec-vs-test reviewer agent — explicitly deferred until after Track A is dogfooded live on Track B.
  - Heavy upfront edge-case specification during planning/spec (keep upfront planning light-touch to avoid speculative code bloat).
  - Blindly capping `Review` rounds while ignoring real defects (convergence comes from one-shot parallel depth + sibling sweeps + diff-scoped re-checks, not dropping real bugs).
  - Relocating `.github/` and `.claude/settings.json` — owned by **Track B** (`.workflow/incubations/workflow-core-source.md`, already graduated).
  - Vertical feature slicing and coherent multi-spec alignment across `/brain-storm` → `/behavior-spec` → `/work-planner` — folded into **Track C** (`.workflow/incubations/cross-product-simplification.md`, Increment 3).
- **Questions for `brain-storm`:**
  - Exact lens split and prompt contract for the parallel focused `Review` passes (2 vs. 3 lenses, required failing-input proof, and model/effort expectations).
  - Exact boundary between what `/pull-work`'s Merge & Plan subagent may change autonomously on the `Oracle` (adding new regression tests, repairing pre-build fixtures) vs. what must still stop for the Developer (weakening or removing existing assertions), and how the locked-tests guard enforces it.
  - What `fixture-leak.mjs` should treat as a real hardcoded-test leak versus legitimate contract strings (error causes, flags, paths).
  - Exact audit summary fields shown at `Branch Landing`.
- Handoff: `/brain-storm from .workflow/incubations/autonomous-execution-and-feature-slicing.md`
