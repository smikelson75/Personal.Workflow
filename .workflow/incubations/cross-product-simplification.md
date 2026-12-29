# Incubation - Cross-Product Simplification

Status: incubating
Started: 2026-12-07
Updated: 2026-12-21

## Spark
- While delivering `home-repo-workflow` P10 (Mutation Testing) on 2026-12-07, Claude Code sessions bounced repeatedly across multiple `Product`s inside `Personal.Workflow` (`home-repo-workflow`, `glossary-alignment`, `calc-repl-walkthroughs`, plus unbuilt `workflow-core` P10 tests).
- Goal: understand why cross-`Product` work caused so much friction, separate single-repo simplification from multi-repo (`Project Repo`) coordination, and find a vertically sliced path that gives rapid, deployable feedback without a total rewrite.

## Current Mental Model
- **Observed evidence (local logs & repo files):**
  - `Personal.Workflow` currently holds 6 `Product`s in one `Project Repo` (`.workflow/specs/*.md`, `.workflow/plans/*/plan.md`): `workflow-core`, `workflow-check`, `skill-review`, `home-repo-workflow`, `glossary-alignment`, and `calc-repl-walkthroughs`.
  - Scanning all 41 top-level Claude Code `.jsonl` logs modified on `2026-12-07` under `C:\Users\smmik\.claude\projects\` (with pre-merge assistant handoffs sampled to ~520 chars for the 27 sessions spanning `home-repo-workflow` P10) showed ~37 `Conversation`s for that single feature arc, including ~19 detour `Conversation`s into `glossary-alignment` and `calc-repl-walkthroughs`, plus 32 locked-not-built `workflow-core` P10 tests breaking sibling `Gate`s (`28cb802e`, `8a778c79`, `cda1c714`).
  - Verified in `.github/skills/brain-storm/SKILL.md` and `.github/skills/behavior-spec/SKILL.md`: no explicit Developer gate governs creating a new `Product`, and no fold/retire path exists.
  - Verified in `.github/skills/work-planner/SKILL.md` and `.github/skills/pull-work/SKILL.md`: neither skill specifies git branch or worktree rules, so Claude Code frequently created disposable per-`Conversation` worktrees that were manually squash-merged to `main` mid-Phase—putting red locked tests on `main` and forcing manual `Tests locked` / `Phase base` SHA repairs (`d0c99431`, `ed76e23c`, `69550c22`, `ab2fc30d`).
  - Verified in `.workflow/sessions/context-2026-12-02-2019.md` and `.workflow/sessions/context-2026-12-06-0922.md`: the recent prevention + `Carry-forward` tightening was explicitly an experiment before adding automation; today's logs are the first real-world data from running a multi-`Product` change through it.
- **Root category error (current leaning):** `Product` conflated **permanent domain specs** (what the repo does—current truth) with **temporary workstreams** (what is changing right now). One-off initiatives (`glossary-alignment`, `calc-repl-walkthroughs`) hardened into permanent silos with permanent locked `Oracle`s, while locking each `Plan` to one `Product` forced horizontal slicing (all of `workflow-core`, then all of `home-repo-workflow`) instead of dogfoodable vertical steel threads.
- **Two-horizon split (current leaning):**
  1. **Single-repo simplification first** (backed by today's 37 logs): four independently deployable increments ordered for fastest live feedback.
  2. **Multi-repo coordination later** (untested so far): run one small real two-repo change through the existing `Coordination Playbook` (`.workflow/specs/home-repo-workflow-spec.md`, R46) before designing cross-repo automation.

```text
  Single-Repo Simplification (4 Deployable Increments)
  ----------------------------------------------------------------------
  Increment 1: Phase branch-until-green  [DONE -> phase-branch-until-green.md]
    - Plain Git Working Branch + Branch Landing (landed in 59eb96b / 86cccbf)
    - Kept main green; final squash-merge + ref-sync worked cleanly in Copilot CLI
         |
         v
  Increment 2: Product boundaries + human docs off Oracle + clean Fold/Retire
               [DONE -> 6 -> 4 permanent Products live on disk]
    - Permanent Product = independent live interface + low day-to-day coupling
    - Exception-only /behavior-spec guardrail (route existing silently;
      standalone pre-write stop only when proposing a new Product)
    - Tracked Docs off the Oracle; refreshed before Branch Landing
    - Independent on-demand /retire-product skill (0 everyday tokens, clean
      drop, no tombstones, residual-reference sweep + green check)
         |
         v
  [Track A (Execution Engine, shipped through workflow-core P39) ->
   Track B (workflow-core-source.md, in flight)]
         |
         v
  Bridge Step 1 (Real 80/20)  [GRADUATED -> feature-queue.md]
    - Additive, program-readable Feature Queue above individual Products:
      "what Feature is in flight, where does each touched Product stand,
      what is parked, what is next, and what exact command/prompt to run?"
    - Phase-boundary preemption ("bandaid now on green main, resume paused
      Feature, queue Broad Fix behind it and out of Behavior Specs until active")
    - Keeps existing plan.md (31 readers) and Behavior Spec bodies untouched
      while dogfooding the coordinator
         |
         v
  Pre-Workstream Quality Guardrail  [GRADUATED -> node-esm-focused-linting.md]
    - Add `node-esm` code-style Language Add-on (ESLint 10 `eslint.config.mjs`,
      Prettier 3, curated `eslint-plugin-sonarjs@^4`, core `no-shadow`, and
      `**/tests/**` + `**/*.test.*` structural relaxations)
    - Small stack-agnostic Workflow Core seam scoping lint/format strictly to
      `Card.Files` inside `Done when` (never `before`) + pre-lock check on
      newly authored acceptance tests
    - Dogfood pay-as-you-touch in `Personal.Workflow` before Bridge Follow-up
      and Track C so every touched/new `.mjs` file gets fast, 0-review-token
      feedback during the upcoming simplification work
         |
         v
  Bridge Follow-up (Steered by Feature Queue): Fast Git-Backed Archival
    - Delete completed phase-NN.md on Branch Landing (77 files / 2.70 MB
      observed with 0 live readers) and finished/dropped Incubations once
      their Feature lands across all touched Products (or drops)
    - Pair with one shared Git-history retrieval path (code-level inside
      skill-review/src/handoffs.mjs + tiny on-demand retrieval skill)
         |
         v
  Increment 3 (Track C): Coherent multi-spec alignment + AI-era vertical
                         feature slicing + selective living-spec access
    - Absorbed Feature Slicing from autonomous-execution-and-feature-slicing.md
      so /brain-storm -> /behavior-spec -> /work-planner are reshaped once, not twice
    - Attack the real 3M-14.8M token burn observed in large living specs
      (workflow-core-spec.md grew to 318.5 KB) and 28 active Sessions right
      when multi-spec updates multiply that cost
    - Update touched domain specs together up front (loading only touched slices)
    - Slice work by the 3-part vertical-slice test (user-visible, user-valuable,
      full-stack) and walking-skeleton mindset: widen implementation completeness
      (skip toy slices), keep unproven bets narrow (dogfood one real workflow
      before duplicating across stacks or features)
    - Optionally absorb a brain-storm Session one dogfoodable vertical slice
      at a time (agent proposes steel-thread -> hardening -> migration cuts)
         |
         v
  Increment 4: Deeper cross-spec Phases + plan.md / Session history cleanup
    - Only as heavy as post-Feature-Queue and Track C dogfooding proves needed
    - Consolidate remaining plan.md history rows / Session Chain coupling once
      real multi-Product workflows show where friction still remains
```

## What Fits vs. What Clashes

| Dimension | Today's Setup | Emerging Direction & Take |
| --- | --- | --- |
| **Git & `main` health** | Unspecified previously; mid-Phase squash-merges put red locked tests on `main` | **Done (Increment 1 — `phase-branch-until-green.md`):** `Working Branch` + `Branch Landing` live (`59eb96b`, `86cccbf`); landing worked cleanly, though pre-Increment-1 mutation spillover (`home-repo-workflow` P10 <-> `workflow-core` P13) still showed cross-Product ping-pong |
| **Harness parity** | Claude Code favors worktrees; Copilot CLI works in place | **Done (Increment 1):** Plain Git `Working Branch` works identically across both Harnesses |
| **`Product` creation & lifecycle** | Implicitly minted by `behavior-spec` slug; no retire/fold path; routine reviews risk rubberstamping | **Graduated (Increment 2 — `product-boundaries-and-doc-ownership.md`):** Exception-only pre-write stop for new `Product`s; independent on-demand clean-drop Fold / Retire skill (0 tombstones, 0 everyday tokens) |
| **Human-facing docs** | `README.md` locked by 4 `Product`s; `docs/walkthrough-*.md` and `.github/agents/README.md` each locked by 3 `Product`s | **Graduated (Increment 2):** No locked acceptance tests on human-only docs; keep unified docs tracked to affected `Product`(s) and refreshed at the end of each deployable slice |
| **Vertical slicing across domains** | One `Plan` per `Product` forces horizontal slicing (cannot dogfood `workflow-core` contract + `node-esm` add-on together) | **Tension -> Increments 3 & 4:** Keep specs modular for token efficiency, while letting later increments align and slice vertically across touched domain specs |
| **Separate `Project Repo`s (DB/API/UI)** | Prose `Coordination Playbook` (R46); never run end-to-end yet | **Defer until tested:** Don't rewrite single-repo execution for multi-repo before running one real two-repo slice to gather evidence |

## Tensions & Tradeoffs
- **Increment 1 shipped (`phase-branch-until-green.md`):** `Working Branch` and `Branch Landing` landed cleanly (`59eb96b`, `86cccbf`). Observed post-landing: `workflow-core` remains at `Next: plan P13` waiting on `home-repo-workflow` (`Next: carry-forward P10`), illustrating the remaining cross-`Product` coupling between those two domains.
- **Increment 2 graduated cleanly (`product-boundaries-and-doc-ownership.md`):** Verified spec sizes (`workflow-core` ~135 KB, `skill-review` ~108 KB / 103 test files, `workflow-check` ~34 KB) confirmed keeping 4 permanent `Product`s rather than collapsing into 2 mega-specs; grepping locked tests revealed 3x–4x overlapping prose locks on `README.md`, `docs/walkthrough-*.md`, and `.github/agents/README.md`.
- **Coarse `R#` boundaries under future vertical specing:** Observed in `context-2026-12-06-0922.md` that a single requirement (`R132`) bundled a Slice 1 piece (`node-esm`) with a Slice 2 piece (`mutation-reviewer`). Whole-`R#` vertical specing only works cleanly if either `brain-storm` keeps requirements thin or an `R#` can land thin-first and amend later.
- **Simplest 80/20 baseline:** Increments 1 and 2 together (`Working Branch` / `Branch Landing`, exception-only `Product` boundaries, human-facing docs off the `Oracle` with slice-end refresh, and clean-drop Fold / Retire simplifying `Personal.Workflow` to 4 `Product`s) remove red tests on `main`, overlapping prose-doc locks, and accidental `Product` silos. Increments 3 and 4 only add cross-spec alignment/vertical slicing to the degree post-Increment-2 dogfooding proves necessary between `workflow-core` and `home-repo-workflow`.
- **Assumptions to verify:**
  - Whether running Claude Code without its worktree toggle stays smoothly on plain Git `Working Branch`es across consecutive `Conversation`s now that Increment 1 is live.
  - Whether exception-only new-`Product` stops break the `/behavior-spec` rubberstamp habit and whether slice-end doc refresh keeps human docs current without locked prose tests.
  - How much friction actually remains between `workflow-core` and `home-repo-workflow` once Increment 2 ships.
  - What breaks first when running one real small feature across two separate `Project Repo`s using the existing `Coordination Playbook`.

## Sources
- Local repo evidence:
  - `C:\Users\smmik\.claude\projects\` (41 top-level `.jsonl` logs modified `2026-12-07`; 27 pre-merge handoffs sampled for `home-repo-workflow` P10)
  - Local Copilot CLI session store (`045ae8d8`, `54d4e114`, `49bb1a38`) and `git log` (`59eb96b`, `86cccbf`)
  - `.workflow/language.md`
  - `.workflow/sessions/context-2026-12-02-2019.md` and `.workflow/sessions/context-2026-12-06-0922.md`
  - `.workflow/specs/*.md` (sizes & contents) and `tests/` + `.github/tools/workflow-core/tests/` (locked human-doc overlap)
  - `.workflow/specs/home-repo-workflow-spec.md` (`R46 - Coordination Playbook`)
  - `.github/skills/brain-storm/SKILL.md`, `.github/skills/behavior-spec/SKILL.md`, `.github/skills/work-planner/SKILL.md`, `.github/skills/pull-work/SKILL.md`, `.github/skills/work-planner/references/PLAN-FORMAT.md`, `.github/tools/workflow-check/`
  - Completed Increment 1 note: [phase-branch-until-green.md](graduated/phase-branch-until-green.md)
  - Graduated Increment 2 note: [product-boundaries-and-doc-ownership.md](graduated/product-boundaries-and-doc-ownership.md)
  - Graduated Bridge Step 1 note: [feature-queue.md](graduated/feature-queue.md) — additive Feature Queue, phase-boundary preemption, and 2026-12-19 `.workflow/` footprint + Track B session audit.
  - Graduated Pre-Workstream Quality Guardrail note: [node-esm-focused-linting.md](graduated/node-esm-focused-linting.md) — `node-esm` ESLint 10 + Prettier 3 + curated `sonarjs@^4` + `no-shadow` baseline, `Workflow Core` `Card.Files`-scoped inner-loop lint seam, and pay-as-you-touch dogfooding in `Personal.Workflow` ahead of Bridge Follow-up and Track C.
  - [Feature slicing — Tech Lead Handbook](https://techleadhandbook.org/ways-of-working/feature-slicing/) — vertical-slice test (user-visible, user-valuable, full-stack), walking skeletons, narrowing questions, and learning-value curves; absorbed here from `autonomous-execution-and-feature-slicing.md` for Increment 3.

## Open Threads
- **Selective access to large living `Behavior Spec`s & 28 `Session`s (Track C):** Observed on 2026-12-19 that `workflow-core-spec.md` grew from ~135 KB to 318.5 KB and single `/behavior-spec` / `/work-planner` runs burned 3.1M–14.8M cache-read tokens using ad-hoc `sed`/`tail`/`grep` surgery—Track C must avoid multiplying that cost when aligning multiple specs together.
- **Where the "Increment 1 (dogfoodable unproven bet)" boundary belongs** across `/brain-storm`, `/behavior-spec`, and `/work-planner` so `Phase`s stop fragmenting into invisible plumbing (like P11) or specifying full multi-stack breadth upfront before dogfooding one real route.
- **Coarse requirements in vertical specing (Increment 3)** (how to handle an `R#` spanning two vertical slices, and coherent multi-spec alignment across `workflow-core` and `home-repo-workflow`).
- **Whether Increment 4 (plus deep `plan.md` / `Session` history cleanup) is still needed** after dogfooding Track B, `feature-queue.md`, fast Git-backed archival/retrieval, and Track C.
- **Future multi-repo validation:** Picking one small real two-repo change to test `R46 - Coordination Playbook`.

## Pick Up Here
- After finishing **Track B** (`workflow-core-source.md`):
  1. **Next (graduated & ready):** Deliver the Real 80/20 Feature Queue via `/brain-storm from .workflow/incubations/feature-queue.md`.
  2. **Before additional cross-product simplification work (graduated & ready):** Deliver focused `Card.Files` linting for `node-esm` and dogfood it pay-as-you-touch in `Personal.Workflow` via `/brain-storm from .workflow/incubations/node-esm-focused-linting.md`.
  3. **Follow-up (steered by the Feature Queue):** Add fast Git-backed deletion of completed `phase-NN.md` and finished/dropped `Incubation`s paired with one shared Git-history retrieval path (`skill-review/src/handoffs.mjs` + tiny on-demand retrieval skill).
  4. **Then resume here as Track C:** Walk through **Increment 3** (coherent multi-spec alignment + AI-era vertical feature slicing + selective living-spec access to tame 300 KB+ spec token burn) grounded in live dogfooding of Track A, Track B, `feature-queue.md`, and `node-esm-focused-linting.md`.
