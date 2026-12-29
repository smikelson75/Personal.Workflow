# Incubation - Deferred Workflow Quality Ideas

Status: incubating
Started: 2026-12-28
Updated: 2026-12-28

## Spark
- Consolidated parking note for the workflow-quality threads intentionally left out of `.workflow/incubations/lean-verification-and-module-cards.md` (graduated 2026-12-28), replacing `card-quality-and-rework.md` and `acceptance-to-unit-test-tiering.md` without carrying their older P14–P49 history.
- Goal: keep these deferred threads visible as one parked incubation in `/queue` so each can be pulled out when its trigger arrives, without cluttering `.workflow/incubations/`.

## Current Mental Model
- None of these items is needed before building **Lean Verification & Module `Card`s** (bounded `Review`, test tiering + module-scoped `Card`s, and targeted legacy test demotion). Each sits behind a clear trigger so we do not stack extra changes before measuring the next `Feature`.

```text
  [Now: Lean Verification & Module Cards]
                    |
                    v  (after Gate drops & Review is bounded)
  [Parked Follow-Ups in This Note]
    |-- Other Language Add-ons (beyond node-esm)
    |-- 327 markdown-marker tests (prose-move churn)
    |-- Upstream planning polish (4 Card Check searches, 408 KB spec size, craft brief)
    |-- CI full-suite safety net after landings
    |-- Two small P45 carryover checks in pull-work/SKILL.md
```

## What Fits vs. What Clashes

| Deferred Thread | Why Parked (Not Dropped) | Concrete Trigger to Revisit |
| --- | --- | --- |
| **Other `Language Add-on`s** | Focused linting and cheapest-boundary test tiering are currently scoped to `node-esm` only, but other stacks (`csharp`, `node-typescript`, `node-javascript`, etc.) will need the same pattern sooner than later | Right after `Lean Verification & Module Cards` lands and proves out on `node-esm` |
| **327 markdown-marker tests** | Observed across `workflow-core` (173 files) and `skill-review` (109 files) reading `SKILL.md` / agent `.md` prose; fast to run, so not a runtime bottleneck, *but* a major source of `Scope: assertion` churn whenever skill wording moves | When prose edits keep causing multi-file locked-test rewrites even after subprocess tests shrink |
| **Upstream planning polish (4 `Card Check` searches, `408 KB` spec size, short good-code brief)** | Earlier backtest (P41/P43–P45) showed 4 extra `Card Check` searches caught 4 vs. 2.5 known defects, and `workflow-core-spec.md` is >408 KB; deferred because P20's planned `Card`s built cleanly in 22m with 0 retries | If planned `Card` defects or `Decisions` misses re-emerge under Module-Scoped `Card`s |
| **CI full-suite safety net** | Relief #1 accepts the small risk that a `Late Fix` could break an un-rerun test until the next full run; CI closes that gap cleanly once the suite is fast enough | Once legacy test demotion brings the full suite down from ~21m toward ~3–5m |
| **Two small P45 carryover checks in `pull-work/SKILL.md`** | Earlier backtest flagged two small wording gaps: `Branch Landing` re-check entering `## Review` without `Review part:` lines, and `- Exit 1:` in `## Mutation Fix Rounds` not naming `Formatting commit failed` | Quick check next time `core/skills/pull-work/SKILL.md` is already open |

## Tensions & Tradeoffs
- **Keeping deferred items lean:** Deliberately dropped items that Relief #2 solved or that proved counter-productive (Layer B test-runner hook, `SessionStart(compact)` re-injection, parallel `Fixture Repair` locks, and a blocking complexity `Review Lens`) are **not** carried here.
- **Assumptions to verify:**
  - Whether the two P45 `pull-work/SKILL.md` carryover gaps still exist after P49 and P50, or were already closed incidentally.
  - Whether other `Language Add-on`s (especially stacks with `mutation: none`) need any extra guardrails once locked coarse `@unit` contracts are proven on `node-esm`.

## Sources
- Consolidated from `.workflow/incubations/card-quality-and-rework.md` and `.workflow/incubations/acceptance-to-unit-test-tiering.md` (deleted from `.workflow/incubations/` on 2026-12-28; full history remains in Git).
- Graduated companion feature: `.workflow/incubations/lean-verification-and-module-cards.md`.

## Open Threads
- Which parked item should graduate first after `Lean Verification & Module Cards` lands—likely extending focused linting and test tiering to other `Language Add-on`s, or addressing the 327 markdown-marker tests.
- Confirm whether the two P45 carryover wording gaps in `core/skills/pull-work/SKILL.md` are still open.

## Pick Up Here
- Revisit after `Lean Verification & Module Cards` lands on `main`, starting with whichever trigger hits first (likely extending the `node-esm` linting/tiering pattern to other `Language Add-on`s or tackling markdown-marker test churn).
