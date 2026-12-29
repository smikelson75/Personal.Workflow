# Incubation - Feature Queue and Workflow Lifecycle

Status: graduated
Started: 2026-12-19
Updated: 2026-12-19

## Spark

- While applying Track B (`workflow-core-source.md`) across multiple `Product`s (`home-repo-workflow`, `workflow-core`, `skill-review`), the Developer noticed a missing bridge ahead of Track C: standardizing `.workflow/` files so programs can read them reliably, taming token use as files grow and multiply, and finding a clear archival strategy before maintenance cost compounds.
- Working through the live pain revealed the deeper blocker underneath file formatting: using `Incubation` notes (like `cross-product-simplification.md`) as makeshift multi-`Product` trackers failed because `Incubation`s are for exploration, leaving no reliable way to ask *"what Feature is in flight, where does each touched `Product` stand, what is parked, what comes next, and what exact command/prompt do I run next?"*—nor how to safely inject an urgent "stop the bleeding" fix between `Phase`s.

## Current Mental Model

Standardizing workflow files only pays off when paired with clear **lifecycle boundaries** and a **first-class Feature Queue** sitting above individual `Product`s. Trying to rewrite risky existing files (`plan.md`, `*-spec.md`) or build a standalone `phase-NN.md` archival pass first either risks double-work ahead of Track C or spends tokens cleaning disk clutter that costs ~0% of active LLM tokens today.

The emerging sequencing puts **highest daily pain first, lowest rework risk**:
1. **Step 1 — Real 80/20 (this graduation):** An additive, program-readable **Feature Queue** splitting minimal **Declared Intent** from **Computed Reality**, supporting **phase-boundary preemption** ("bandaid now on green `main`, resume paused Feature, broad fix queued behind it").
2. **Follow-up steered by Step 1:** Fast Git-backed deletion of completed `phase-NN.md` files and finished/dropped `Incubation`s, paired with one shared Git-history retrieval capability (automatic code-level lookup inside `skill-review` plus a lightweight on-demand retrieval skill).
3. **Step 2 (Track C):** Selective reading/access for large living `Behavior Spec`s (318 KB) and 28 `Session`s paired with Track C multi-`Product` vertical slicing—where the real 3M–14.8M token burn lives.
4. **Step 3 (only if dogfooding proves needed):** Deeper `plan.md` / `Session` chain history consolidation.

```text
  Step 1 Mental Model: Declared Intent vs. Computed Reality (Additive)
  ---------------------------------------------------------------------
  DECLARED (Minimal, Human + Model Triage)     COMPUTED (Program, Every Ask)
  |-- Ordered Features (active/paused/queued)  |-- Live stage per touched Product
  |-- Touched Products per Feature (revisable) |   (Session -> Spec -> Plan -> Main)
  |-- Urgent relief inserts & queued Broad Fix |-- Parked Incubations (not queued)
  +-- Source link (e.g., Incubation)           +-- Exact next command / prompt
                                                   [Autonomous "continue": LATER]
```

```text
  Phase-Boundary Preemption ("Bandaid Now, Broad Fix Later")
  ---------------------------------------------------------------------
  Feature A (multi-Phase across 1..N Products)
     [Current Phase lands on main] ---> PAUSE AT PHASE BOUNDARY (main green)
                                            |
                                            v
                                     [Injected Relief: 1 minimal Phase]
                                     (self-contained Phase lands on main)
                                            |
                                            v
     [Resume Feature A: remaining Phases finish across Products]
                                            |
                                            v
     [Broad Fix queued behind Feature A] ---> [Next Scheduled Feature]
     (stays out of Behavior Specs until active)
```

### Observed Evidence

- **Current `.workflow/` footprint (observed on disk in this worktree, excluding `.workflow/incubations/`):**
  - `.workflow/plans/`: 81 files / **2.76 MB** — all **77 of 77** `phase-*.md` files (**2.70 MB**, single files up to 161.1 KB) belong to `completed` `Phase`s (`workflow-core`: 39/39 = 1.78 MB; `skill-review`: 15/15 = 545.7 KB; `home-repo-workflow`: 15/15 = 262.5 KB; `workflow-check`: 8/8 = 105.2 KB). `workflow-core/plan.md` alone is 33.8 KB with 39 completed phase rows.
  - `.workflow/specs/`: 4 files / **523.9 KB** across 164 requirements (`workflow-core-spec.md`: **318.5 KB** / 1,926 lines / 76 requirements, up from ~135 KB recorded on Dec 9; `skill-review-spec.md`: 105.8 KB; `home-repo-workflow-spec.md`: 66.1 KB; `workflow-check-spec.md`: 33.6 KB).
  - `.workflow/sessions/`: **28 files / 231.5 KB**, all 28 active (`0` superseded).
  - `.workflow/language.md` (13.4 KB), `.workflow/mutation-waivers.json` (13.7 KB — already machine-only JSON excluded from raw agent context), `.workflow/adr/` (6 files, 10 KB).
- **Live workflow reader audit (untruncated search of non-test `.md` and `.mjs` files under `.github/skills/` and `.github/tools/`):**
  - Over 40 `.mjs` scripts parse `.workflow/` Markdown files with separate bespoke regexes and line scanners.
  - `plan.md` is read by **31 files** (the largest parser surface; `plan-check.mjs` replays all completed phase rows to compute `gap to spec`).
  - `specs/` is read by **17 files**; `sessions/` by **14 files** (`workflow-check` validates the full `Session Chain`; `placement.mjs` walks `Builds on` ancestry; `skill-review/src/handoffs.mjs` scans live `.workflow/sessions/` for `Status: final` and live `.workflow/incubations/` for `Status: graduated`).
  - **Completed `phase-*.md` files have 0 live readers** (`pull-work` and `work-planner` only read the active `Phase`).
- **Live Track B and recent Claude Code sessions (observed in `C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow` across `e0b83113`, `69178892`, `5b9a5e79`, `aeb598fc`, `51f47eff`, `75c076d4`, `c852c0e6`, `1ff41311`; Copilot CLI and other project directories were not scanned):**
  - In Track B `/brain-storm` and `/behavior-spec` runs, **69%–91% of tool output** came from slicing, grepping, and patching `.workflow/` Markdown files (`tail -c`/`head -c` byte-slicing, multi-range `sed -n`, cross-session `grep` loops over 28 files, throwaway `amend.mjs` scripts, and line-number `sed -i` table edits).
  - Single `/behavior-spec` runs burned 3.1M–3.55M cache-read and 455K–733K cache-create tokens; `work-planner` P38 (`1ff41311`) hit 14.8M cache-read tokens; `pull-work` P39 (`c852c0e6`) hit 12.3M cache-read tokens.
  - **None** of those 8 sessions read old completed `phase-NN.md` files (only active `phase-39.md` or the top 60 lines of `phase-37.md`), showing completed phase files are ~76% of disk bytes but ~0% of active token burn.
  - After `home-repo-workflow` (`69178892`) and `workflow-core` (`5b9a5e79`) updated their specs for Track B, nothing in `.workflow/` knew `skill-review` still needed `/behavior-spec` (`aeb598fc`) until the Developer invoked it manually.

## What Fits vs. What Clashes

| Dimension | Initial Idea | Settled Framing |
| --- | --- | --- |
| **Starting point** | Standardize existing `.workflow/` files (or run partial `phase-NN.md` archival) before Track C. | Start with an additive, program-readable **Feature Queue** ("what is in flight, parked, queued, exact next prompt") + **phase-boundary preemption**; avoid premature rewrites of `plan.md` (31 readers) or `*-spec.md` (524 KB). |
| **Role of `Incubation`s** | Used informally to track multi-`Product` delivery progress across tracks. | Keep `Incubation` strictly for exploration (`incubating` / `graduated` / `dropped`). A separate **Feature** entry tracks multi-`Product` delivery and completion. |
| **Urgent bleed-stoppers** | Unclear how to interrupt active multi-`Product` work (e.g., 2.5-hour phases) without losing place. | **Phase-boundary preemption:** never interrupt mid-`Phase`; finish the current `Phase` on green `main`, inject 1 self-contained relief `Phase` on the target `Product`, resume the paused Feature, and queue the Broad Fix after the Feature lands (out of `Behavior Spec`s until active). |
| **Archival & Git retrieval** | Archive completed `phase-NN.md` immediately and delete finished `Incubation`s as quickly as possible with a retrieval skill. | **Defer deletion & retrieval to the immediate follow-up steered by the Feature Queue.** Deleting `Incubation`s immediately would force multi-`Product` changes into `skill-review` (`handoffs.mjs`) and a new retrieval skill *before* the Feature Queue exists; hiding completed/dropped items in the queue view cleans up the Developer's view right away with zero `skill-review` churn. |
| **Taming 318 KB spec token burn** | Bundled together with making files program-readable. | Treat as a **separate Step 2 concern** paired with Track C multi-`Product` vertical slicing, where selective access to large living specs and 28 `Session`s actually pays off. |
| **Autonomous `"ok, continue"`** | Nice eventual goal, not ready today. | Explicitly deferred; Step 1 outputs the exact next command/prompt for the Developer to run. |

## Tensions & Tradeoffs

- **Status drift vs. declared scope:** Consistent with `onboard-project/SKILL.md`'s rule against stale hand-kept checklists, live per-`Product` stage should be computed fresh from existing `Session`s, `Spec`s, `Plan`s, and Git—yet **touched `Product`s** and **priority order** cannot be derived before specs are touched, so they must be declared (and easily amended mid-Feature).
- **Same-`Product` bandaid completion signal:** When an injected relief `Phase` lands on the *same* `Product` that still has a paused Feature's remaining `gap to spec`, `plan.md` will not say `Next: done`; the reader checks whether the bandaid's own self-contained `Phase` landed rather than waiting for `Next: done`.
- **Broad Fix kept out of `Behavior Spec`s until active:** Because `plan-check.mjs` treats all uncovered spec IDs on a `Product` as one flat `gap to spec`, keeping a queued Broad Fix out of `Behavior Spec`s until the paused Feature finishes avoids polluting the active `Product` gap.
- **Disk clutter remains briefly under 80/20:** Delaying deletion of completed `phase-NN.md` and finished `Incubation`s leaves those files on disk until the follow-up pass; only the Feature Queue view is immediately decluttered.
- **Simplest 80/20 baseline:** Ship **only** the additive, program-readable Feature Queue + computed "What Next?" prompt + queue-driven phase-boundary preemption first (0 changes to `skill-review`, 0 changes to `Branch Landing`, 0 retrieval skill yet, 0 rewrites of 31 `plan.md` scripts or 524 KB of specs). Use that working Feature Queue to coordinate the follow-up fast Git-deletion + shared Git retrieval pass, then Track C selective living-spec access.
- **Assumptions to verify:**
  - Whether existing signals in `plan.md` (`Next`, `Reconciled`) and `*-spec.md` (`## Sources`) are reliable enough for an additive status reader without touching existing file bodies first.
  - Whether declaring and amending touched `Product`s on a Feature feels low-friction in real multi-`Product` work (such as the next cross-`Product` change after Track B).
  - How much of `plan.md` and `Session` history cleanup is still worth doing after Step 1, fast Git deletion/retrieval, and Track C selective spec access are dogfooded.

## Sources

- Local repo evidence:
  - `.workflow/incubations/cross-product-simplification.md` and `.workflow/incubations/workflow-core-source.md`
  - `.workflow/language.md`, `.workflow/specs/*.md` (4 files, 523.9 KB), `.workflow/plans/*/` (81 files, 2.76 MB), `.workflow/sessions/` (28 files, 231.5 KB), `.workflow/adr/` (6 files, 10 KB), `.workflow/mutation-waivers.json` (13.7 KB)
  - `.github/skills/pull-work/scripts/route.mjs`, `plan-check.mjs`, `reconcile-check.mjs`
  - `.github/skills/behavior-spec/scripts/placement.mjs`
  - `.github/skills/onboard-project/SKILL.md`
  - `.github/tools/workflow-check/src/rules/chain-ids.mjs`
  - `.github/tools/skill-review/src/handoffs.mjs`
- Local Claude Code session logs (`C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow`):
  - Track B & recent P38/P39 runs: `e0b83113`, `69178892`, `5b9a5e79`, `aeb598fc`, `51f47eff`, `75c076d4`, `c852c0e6`, `1ff41311`

## Open Threads

- none

## Graduation Framing

- **Distilled idea:** Add a thin, additive, program-readable **Feature Queue** above individual `Product`s so the Developer can ask at near-zero token cost *"what Feature is in flight, where does each touched `Product` stand, what is parked, what is scheduled next, and what exact command/prompt should I run next?"*—and safely inject a minimal relief `Phase` (bandaid) at a `Phase` boundary on green `main`, resume the paused Feature, and queue the broader fix behind it.
- **Keep (Step 1 — Real 80/20):**
  - Clear separation between **Declared Intent** (ordered active/paused/queued Features, revisable touched `Product`s, source link such as an `Incubation`, urgent relief inserts, and queued Broad Fixes) and **Computed Reality** (a deterministic program reading existing `Session`s, `Spec`s, `Plan`s, and Git to report live per-`Product` stage, parked `Incubation`s, and the exact next command/prompt).
  - **Phase-boundary preemption ("bandaid now, broad fix later"):** Never interrupt mid-`Phase`; finish the active `Phase` on green `main`, inject a minimal self-contained relief `Phase` on the target `Product`, resume the paused Feature once that relief `Phase` lands, and keep the queued Broad Fix out of `Behavior Spec`s until its turn.
  - Model-assisted triage in conversation to decide whether a pain point warrants injecting a relief `Phase` ahead of scheduled work or queuing behind it.
  - Strictly additive over existing `plan.md` and `*-spec.md` bodies so Step 1 avoids reshaping 31 existing plan readers, 524 KB of spec prose, or `skill-review`.
- **Reject / Defer:**
  - **Immediate follow-up (steered by the Feature Queue once Step 1 lands):** Fast Git-backed deletion of completed `phase-NN.md` on `Branch Landing` and finished/dropped `Incubation`s once their Feature lands across all touched `Product`s (or drops), paired with one shared Git-history retrieval capability (code-level inside `skill-review`'s `handoffs.mjs` plus a tiny on-demand retrieval skill).
  - **Step 2 (Track C):** Selective reading/access for large living `Behavior Spec`s (318 KB) and 28 `Session`s paired with Track C multi-`Product` vertical slicing.
  - **Step 3 (only if dogfooding proves necessary):** Deep `plan.md` historical-row removal and `Session Chain` retirement/consolidation.
  - **Later horizon:** Autonomous `"ok, continue"` multi-step execution without Developer-invoked prompts; rewriting existing spec prose bodies into JSON/YAML just for status lookup.
- **Questions for `brain-storm`:**
  - Canonical Glossary naming (`Feature` vs. `Initiative`) and its exact relationship to `Incubation`, `Session`, `Product`, and `Phase`.
  - How the Developer invokes the status / "what next?" check and the model-assisted triage / queue-reordering interaction.
  - Exact entry and update triggers (creating a Feature from a graduated `Incubation` or urgent issue, amending touched `Product`s mid-flight, pausing at a `Phase` boundary, and recognizing completion for both multi-`Product` Features and same-`Product` relief `Phase`s).
  - What minimal program-readable state the queue owns versus what it derives directly from existing `.workflow/` files and Git.
- Handoff: `/brain-storm from .workflow/incubations/feature-queue.md`
