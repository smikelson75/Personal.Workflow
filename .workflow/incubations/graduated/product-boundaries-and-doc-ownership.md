# Incubation - Product Boundaries and Doc Ownership

Status: graduated
Started: 2026-12-08
Updated: 2026-12-08

## Spark
- Increment 2 of [cross-product-simplification.md](../cross-product-simplification.md): stop accidental `Product` silos from forming, remove brittle locked acceptance tests on human-facing prose docs, provide a clean zero-tombstone way to fold or retire a `Product`, and simplify `Personal.Workflow` from 6 `Product`s down to 4.

## Current Mental Model
- **Observed repo evidence (verified 2026-12-08):**
  - `Personal.Workflow` holds 6 `Product`s in `.workflow/specs/` and `.workflow/plans/`:
    - `workflow-core` (831 lines, ~135 KB; `Next: plan P13`)
    - `skill-review` (792 lines, ~108 KB, 103 files in `tests/skill-review`; `Next: done`)
    - `home-repo-workflow` (394 lines, ~52 KB, 30 files in `tests/home-repo-workflow`; `Next: carry-forward P10`)
    - `workflow-check` (306 lines, ~34 KB; `Next: done`)
    - `calc-repl-walkthroughs` (145 lines, ~24 KB, 9 files in `tests/acceptance`; `Next: done`)
    - `glossary-alignment` (139 lines, ~22 KB, 6 files in `tests/glossary-alignment`; `Next: done`)
  - Grepping `tests/` and `.github/tools/workflow-core/tests/` (filtering out temp-repo fixtures and executable skill/agent definitions) showed that **human-facing docs are locked by multiple sibling `Product` Oracles at once**:
    - `README.md` is locked by **4 `Product`s** (`home-repo-workflow`, `workflow-core`, `skill-review`, `glossary-alignment`).
    - `docs/walkthrough-*.md` (all 3) are locked by **3 `Product`s** (`calc-repl-walkthroughs`, `glossary-alignment`, `workflow-core`).
    - `.github/agents/README.md` is locked by **3 `Product`s** (`home-repo-workflow`, `workflow-core`, `skill-review`).
    - Single-`Product` locked human docs also exist on `docs/phase-gate/*.md`, `language-addons/README.md`, and `.github/skills/skill-review/README.md`.
  - Observed in `.workflow/specs/calc-repl-walkthroughs-spec.md` (lines 1–65) and `.workflow/plans/calc-repl-walkthroughs/plan.md`: `calc-repl-walkthroughs` began as a one-off doc migration from earlier sample apps, cites three companion specs as its source of truth, and froze prose-scraping assertions in `tests/acceptance/` solely because every `build` Card in `/work-planner` required locked `Oracle` tests.
  - Observed in `.github/skills/brain-storm/SKILL.md` (line 120), `.github/skills/behavior-spec/SKILL.md` (line 35), and `.github/tools/workflow-check/src/rules/folder.mjs`: `/behavior-spec` derives slugs with no Developer creation gate and no fold/retire path; `/brain-storm` currently uses `- R<n> - <slug>:` prefixes on multi-product `amend` Sessions; `workflow-check` checks `.workflow/sessions/` and `.workflow/language.md` only (not specs or plans).
- **Core leanings for Increment 2:**
  1. **Permanent `Product` criteria:** A `Product` requires **both** an independent live `Product Interface` (CLI, API, or self-contained skill family) and **low day-to-day coupling** to sibling `Product`s. Spec size is a secondary pressure, not the primary rule (splitting individual core skills would increase coupling; keeping `skill-review` and `workflow-check` separate preserves modularity and avoids inflating `workflow-core-spec.md` to ~300 KB).
  2. **Exception-only `/behavior-spec` guardrail:** `/brain-storm` focuses on requirements rather than `Product` taxonomy. `/behavior-spec` owns `Product` routing:
     - Routine work (~95% of runs) routes automatically into existing `Product`(s) with a 1-line placement summary and **no extra approval gate** (preventing alert fatigue and rubberstamping).
     - Proposing a **new `Product`** (~5% of runs) stops **before writing any spec** with a short, standalone Developer check stating why existing `Product`s cannot absorb the requirements, what independent live interface the new `Product` provides, and the simpler fold-into alternative.
  3. **Human-facing docs off the `Oracle`, refreshed at slice end:**
     - Machine/agent-read files (code, scripts, `.github/skills/*/SKILL.md`, `.github/agents/*.agent.md`, `.workflow/*`) keep locked `Oracle` tests or `workflow-check`.
     - Human-facing docs not read by programs (`README.md`, `docs/walkthrough-*.md`, `.github/agents/README.md`, `docs/phase-gate/*`, `language-addons/README.md`) carry **no locked acceptance tests**.
     - Unified human docs (such as `docs/walkthrough-*.md` and `README.md`) stay single unified files rather than being split per `Product`; they are tracked to the `Product`(s) whose changes affect them and are reviewed and brought up to date at the **end of each deployable vertical slice** before `Branch Landing`.
  4. **Independent on-demand Fold / Retire skill (zero tombstones, zero everyday tokens):**
     - A standalone skill loaded only when explicitly invoked (0 token cost on normal runs).
     - **Clean drop:** removes the old `Behavior Spec`, `Plan` folder, and obsolete `Oracle` tests completely—no retired tombstones in `.workflow/` and no "inherited from X" provenance clutter in target specs. Living human docs stay intact and are attached to tracked doc lists as needed.
     - **Residual sweep + proof:** sweeps the repo for leftover slug, spec, plan, or test-glob references (such as sibling `Plan` Gate commands), leaves immutable `.workflow/sessions/` history untouched, and runs remaining Gate suites plus `workflow-check` to prove zero residual fallout.
     - **Fold mode:** first moves only still-needed machine/agent-read behaviors and tests cleanly into the target `Product`, then executes the same clean drop.
  5. **Immediate `Personal.Workflow` cleanup (6 -> 4 `Product`s):**
     - Keep `workflow-core`, `home-repo-workflow`, `workflow-check`, and `skill-review`.
     - Fold `glossary-alignment` into `workflow-core` (retaining only machine/agent-read glossary checks).
     - Retire `calc-repl-walkthroughs` as a `Product` (keeping `docs/walkthrough-*.md` intact as tracked living docs).
     - Remove locked human-doc tests across the remaining 4 `Product`s.

```text
  Increment 2 End-to-End Flow
  ---------------------------------------------------------------------
  1. New / Changed Requirements -> /behavior-spec
     - Fits existing Product(s)? -> Route silently (1-line summary)
     - Needs NEW Product?        -> Standalone pre-write stop for Dev

  2. Deployable Vertical Slice (Phase)
     - Locked Oracle covers ONLY machine / agent-read files
     - After Gate passes -> review & refresh tracked human-facing docs
     - Code + fresh human docs land together at Branch Landing

  3. Independent Fold / Retire Skill (0 everyday tokens)
     - Fold: move needed machine/agent rules -> clean drop old Product
     - Retire: keep human docs -> clean drop spec, plan, prose tests
     - Sweep leftover refs/globs + run remaining suites & workflow-check
```

## What Fits vs. What Clashes

| Dimension | Current Setup | Increment 2 Take |
| --- | --- | --- |
| **`Product` creation** | `/behavior-spec` implicitly mints new slugs; routine spec reviews get rubberstamped | Exception-only guardrail: route routine amends silently; standalone pre-write stop only for new `Product` proposals |
| **Granularity rule** | Unstated; one-off initiatives and doc migrations became permanent `Product`s | Independent live `Product Interface` + low day-to-day coupling (not size alone) |
| **Human-facing docs** | Locked into 3–4 overlapping `Product` Oracles (`README.md`, walkthroughs, agent README) | Off the `Oracle` completely; stay unified, tracked to affected `Product`(s), refreshed at slice end before `Branch Landing` |
| **Fold / Retire path** | Absent; dead silos stay permanent | Independent on-demand skill: zero everyday tokens, zero tombstones, clean remove-and-drop with residual reference sweep |
| **`Personal.Workflow` map** | 6 `Product`s (`glossary-alignment` and `calc-repl-walkthroughs` cause repeated detours) | 4 permanent `Product`s (`workflow-core`, `home-repo-workflow`, `workflow-check`, `skill-review`); fold glossary, retire walkthroughs as a `Product` |

## Tensions & Tradeoffs
- **Simplest 80/20 baseline:** Increment 2 spans three workflow capabilities plus live cleanup in `Personal.Workflow`, which is intentionally heavier than a one-file tweak because Increment 3 depends on clean `Product` boundaries. Keeping it lean means: no routine routing prompts in `/behavior-spec`, no heavy doc registry or prose gate for human docs, and no tombstones or new `workflow-check` retired-product states.
- **Locked-tests guard during clean drop:** Deleting a retired `Product`'s locked `Oracle` folder (`tests/acceptance/`, `tests/glossary-alignment/`) touches paths watched by `.github/hooks/scripts/guard-locked-tests.mjs`; `/brain-storm` needs a clean, safe way for the Fold / Retire skill to drop a retired `Product`'s tests without weakening the guard on active `Product`s.
- **`/brain-storm` multi-product coupling:** `.github/skills/brain-storm/SKILL.md` (line 120) currently prefixes multi-product `amend` requirements with `- R<n> - <slug>:` and links prior `Builds on:` Sessions. Deciding whether to drop those prefixes in Increment 2 or wait for Increment 3 (when multi-spec alignment is tackled) belongs in `/brain-storm`.
- **Sequencing with pending mutation work:** `home-repo-workflow` (`Next: carry-forward P10`) and `workflow-core` (`Next: plan P13`) still have pending mutation-contract wrap-up on `main`; sequencing Increment 2 around those phases avoids unnecessary rebase churn.
- **Assumptions to verify:**
  - Whether exception-only new-`Product` stops in `/behavior-spec` genuinely break the rubberstamp habit in real runs.
  - Whether slice-end human-doc refresh keeps `README.md` and `docs/walkthrough-*.md` fresh in practice without locked prose tests.
  - How much cross-`Product` friction remains between `workflow-core` and `home-repo-workflow` once `glossary-alignment`, `calc-repl-walkthroughs`, and overlapping doc locks are gone.

## Sources
- Parent incubation: [cross-product-simplification.md](../cross-product-simplification.md)
- Local repo evidence observed 2026-12-08:
  - `.workflow/specs/*.md` (line/char sizes across all 6 `Product`s; lines 1–65 of `calc-repl-walkthroughs-spec.md`)
  - `.workflow/plans/workflow-core/plan.md`, `.workflow/plans/home-repo-workflow/plan.md`, `.workflow/plans/calc-repl-walkthroughs/plan.md`
  - `tests/` and `.github/tools/workflow-core/tests/` (grep of locked references to `README.md`, `docs/walkthrough-*.md`, `.github/agents/README.md`, `docs/phase-gate/`, `language-addons/README.md`)
  - `.github/skills/brain-storm/SKILL.md` (line 120), `.github/skills/behavior-spec/SKILL.md` (line 35), `.github/tools/workflow-check/src/rules/folder.mjs`
  - Local Copilot CLI session store (`045ae8d8`, `54d4e114`, `49bb1a38`) and `git log` (`59eb96b`, `86cccbf`)

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Establish clear, Developer-owned `Product` boundaries with an exception-only `/behavior-spec` creation guardrail, move human-facing documentation off locked `Oracle` tests into a lightweight slice-end doc-refresh flow, add an independent on-demand Fold / Retire skill that performs zero-tombstone clean drops with a residual-reference sweep, and apply it to simplify `Personal.Workflow` from 6 `Product`s to 4.
- **Kept:**
  - Independent live `Product Interface` + low day-to-day coupling as the permanent-`Product` rule.
  - Automatic routing for existing `Product`s in `/behavior-spec`, with a standalone pre-write Developer check only when proposing a new `Product`.
  - Sharp split between machine/agent-read files (locked `Oracle` / `workflow-check`) and human-facing prose docs (no locked tests; unified files tracked to affected `Product`(s) and refreshed at the end of each deployable slice before `Branch Landing`).
  - Independent on-demand Fold / Retire skill (0 everyday token cost, clean delete with no tombstones or provenance clutter, full residual-reference sweep + green verification).
  - Live `Personal.Workflow` cleanup: keep `workflow-core`, `home-repo-workflow`, `workflow-check`, `skill-review`; fold `glossary-alignment` -> `workflow-core`; retire `calc-repl-walkthroughs` as a `Product`; remove locked human-doc tests across the remaining 4 `Product`s.
- **Rejected:**
  - Splitting `Product`s purely to shrink spec file sizes (e.g., one `Product` per core skill).
  - Routine per-run `Product` placement prompts in `/behavior-spec` (high rubberstamp risk).
  - Locked acceptance tests on human-facing docs not read by programs or agents.
  - Retired-`Product` tombstones in `.workflow/` or new `workflow-check` retired states.
- **Key questions for `/brain-storm`:**
  1. What is the lightest, clearest way to record which human-facing docs belong to which `Product`(s) and trigger the slice-end refresh before `Branch Landing`?
  2. How should the Fold / Retire skill safely remove a retired `Product`'s locked `Oracle` folder in harmony with `guard-locked-tests.mjs` and `Working Branch`?
  3. Should `/brain-storm` stop emitting `- R<n> - <slug>:` prefixes during Increment 2, or defer that change to Increment 3?
  4. Should pending `home-repo-workflow` P10 and `workflow-core` P13 land before or alongside Increment 2's live cleanup?
- Handoff: `/brain-storm from .workflow/incubations/product-boundaries-and-doc-ownership.md`
