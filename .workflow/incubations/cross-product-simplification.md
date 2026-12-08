# Incubation - Cross-Product Simplification

Status: incubating
Started: 2026-12-07
Updated: 2026-12-07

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
  Increment 1: Phase branch-until-green  [GRADUATED -> phase-branch-until-green.md]
    - Plain Git branch per active Phase (no worktrees; Claude Code & Copilot CLI)
    - Auto-switch + merge main on session entry; mid-Phase spec fixes stay in-Phase
    - Approved green squash-merge to main + automatic ref-sync commit + branch delete
         |
         v
  Increment 2: Developer-owned spec boundaries + retire accidental Products
    - Explicit Developer decision before creating a new Product/domain spec
    - Clean fold/retire path for accidental Products
    - Every doc/check owned by the one primary spec it documents (avoiding
      volatile cross-spec duplication); fold Personal.Workflow silos
         |
         v
  Increment 3: Coherent multi-spec alignment + optional vertical specing
    - Update touched domain specs together up front (loading only touched specs)
    - Optionally absorb a brain-storm Session one vertical slice at a time
      (agent proposes steel-thread -> hardening -> migration cuts)
         |
         v
  Increment 4: Repo-level / Workstream vertical Phases across domain specs
    - Only as heavy as post-Increment-2 dogfooding data proves necessary
    - Lets one Phase combine thin slivers of multiple domain specs under
      one Oracle lock and one Gate
```

## What Fits vs. What Clashes

| Dimension | Today's Setup | Emerging Direction & Take |
| --- | --- | --- |
| **Git & `main` health** | Unspecified in skills; Claude Code spins up per-`Conversation` worktrees; mid-Phase squash-merges put red locked tests on `main` | **Graduated (Increment 1 — `phase-branch-until-green.md`):** Plain Git branch per active Phase (no worktrees); merge `main` in on session entry; approved green squash-merge + automatic ref-sync commit after `Gate` + `Review` pass |
| **Harness parity** | Claude Code favors worktrees; Copilot CLI works in place | **Graduated (Increment 1):** Plain Git Phase branches work identically across both Harnesses without worktree re-entry or deletion locks |
| **`Product` creation & docs** | Implicitly minted by `behavior-spec` slug; no retire/merge path; passive docs/checks become permanent silos | **Clashes today -> Increment 2:** Developer explicitly approves new specs/Products; fold/retire path exists; each doc/check owned by its one primary spec |
| **Vertical slicing across domains** | One `Plan` per `Product` forces horizontal slicing (cannot dogfood `workflow-core` contract + `node-esm` add-on together) | **Tension -> Increments 3 & 4:** Keep specs modular for token efficiency, while letting later increments align and slice vertically across touched domain specs |
| **Separate `Project Repo`s (DB/API/UI)** | Prose `Coordination Playbook` (R46); never run end-to-end yet | **Defer until tested:** Don't rewrite single-repo execution for multi-repo before running one real two-repo slice to gather evidence |

## Tensions & Tradeoffs
- **Increment 1 graduated cleanly (`phase-branch-until-green.md`):** Settled on plain Git Phase branches (no worktrees), mid-Phase `/behavior-spec` redirects staying on the Phase branch, Developer approval before squash-merge, and one automatic ref-sync commit on `main` for `Tests locked` / `Reconciled`. Carry-over detail for `/brain-storm`: mutation `--since` scoping after merging `main` into a Phase branch.
- **Coarse `R#` boundaries under future vertical specing:** Observed in `context-2026-12-06-0922.md` that a single requirement (`R132`) bundled a Slice 1 piece (`node-esm`) with a Slice 2 piece (`mutation-reviewer`). Whole-`R#` vertical specing only works cleanly if either `brain-storm` keeps requirements thin or an `R#` can land thin-first and amend later.
- **Simplest 80/20 baseline:** Increments 1 and 2 alone (Phase branch-until-green + squash-merge, plus Developer-controlled specs and retiring `glossary-alignment` / `calc-repl-walkthroughs` as standalone `Product`s) eliminate red tests on `main`, manual mid-Phase squash-merges, and ~19 of today's detour `Conversation`s—with no rewrite of `brain-storm`, `behavior-spec`, `work-planner`, or `pull-work` core mechanics. Increments 3 and 4 only add cross-spec alignment/vertical slicing if post-Increment-2 dogfooding shows enough remaining pain between `workflow-core` and `home-repo-workflow`.
- **Assumptions to verify:**
  - Whether running Claude Code without its worktree toggle stays smoothly on plain Git Phase branches across consecutive `Conversation`s once Increment 1 ships.
  - How much friction actually remains in `Personal.Workflow` once Increment 1 is live and `glossary-alignment` / `calc-repl-walkthroughs` stop being standalone `Product`s.
  - What breaks first when running one real small feature across two separate `Project Repo`s using the existing `Coordination Playbook`.

## Sources
- Local repo evidence:
  - `C:\Users\smmik\.claude\projects\` (41 top-level `.jsonl` logs modified `2026-12-07`; 27 pre-merge handoffs sampled for `home-repo-workflow` P10)
  - `.workflow/language.md`
  - `.workflow/sessions/context-2026-12-02-2019.md` and `.workflow/sessions/context-2026-12-06-0922.md`
  - `.workflow/specs/home-repo-workflow-spec.md` (`R46 - Coordination Playbook`)
  - `.github/skills/brain-storm/SKILL.md`, `.github/skills/behavior-spec/SKILL.md`, `.github/skills/work-planner/SKILL.md`, `.github/skills/pull-work/SKILL.md`, `.github/skills/work-planner/references/PLAN-FORMAT.md`, `.github/tools/workflow-check/`
  - Graduated Increment 1 note: [phase-branch-until-green.md](phase-branch-until-green.md)

## Open Threads
- **Which of `Personal.Workflow`'s 6 `Product`s fold together in Increment 2** (`workflow-core`, `workflow-check`, `skill-review`, `glossary-alignment`, `calc-repl-walkthroughs`, `home-repo-workflow`), and what a clean Developer-approved `Product` creation / fold / retire flow looks like.
- **Coarse requirements in future vertical specing (Increment 3)** (how to handle an `R#` like `R132` that spans two vertical slices).
- **Whether Increment 4 is still needed** after dogfooding Increments 1 and 2.
- **Future multi-repo validation:** Picking one small real two-repo change to test `R46 - Coordination Playbook`.

## Pick Up Here
- After **Increment 1** (`.workflow/incubations/phase-branch-until-green.md`) has been built and dogfooded in real runs, resume here to walk through **Increment 2** (Developer-owned spec boundaries + folding/retiring accidental `Product`s in `Personal.Workflow`), grounded in what friction actually remains.
