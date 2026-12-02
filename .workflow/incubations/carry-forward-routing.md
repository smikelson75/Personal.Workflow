# Incubation - Carry-Forward Routing & Cross-Plan Ordering

Status: incubating
Started: 2026-12-01
Updated: 2026-12-01

## Spark
- Triggered by a real `skill-review` P15 loop observed in local Claude Code Conversation Logs (`3b885464`, `4bf72f5f`, `62cfda69`, `d19b0ca7`): `/work-planner skill-review` saw remaining work waiting on `behavior-spec` in Carry-forward and moved to close the plan; `/behavior-spec skill-review` then exited with no changes because `behavior-spec/SKILL.md` (`:20-30`) forbids reading `.workflow/plans/`; the Developer had to copy-paste two Carry-forward items manually into `/behavior-spec` (and a third differently worded `behavior-spec` item in `skill-review/plan.md` was missed).
- A related pain surfaced in the same audit: when Carry-forward items point across Plans or to `brain-storm`, the Developer had to guess which product and skill to run first.
- Goal: understand how loose ends discovered in planning/execution should reach the right skill automatically—preserving clean stage boundaries and removing ordering guesswork.

## Current Mental Model
- **Observed Carry-forward audit across all 6 `.workflow/plans/*/plan.md` files (14 items total; 3 plans have no section):** today's `## Carry-forward` mixes four distinct owners in free prose:
  1. **Next-Phase planner / card notes (6):** all 6 `P07:` items in `workflow-core/plan.md`.
  2. **Observable spec gaps for this product (4):** 3 in `skill-review/plan.md` (P14 R112 `artifact-reread` visibility, P13 review R105 `/model` & `/effort` lines, plus an uncopied `Outside this plan:` item on `/fix-cause` STE failure after 3 rewrites) and 1 unlabelled item in `workflow-check/plan.md` (`Next: done`, duplicate `Retired by` behavior).
  3. **Cross-plan / `brain-storm` decisions (1):** `skill-review/plan.md`'s `[R29-01]`/`[R42-05]` Glossary decision and `[R47-03]` `pwf` vs `wf` conflict with `home-repo-workflow`.
  4. **Developer manual / ops actions (3):** `skill-review/plan.md` Q-plain-pick live Harness checks and S5/S1 known-answer Deep Reviews; `workflow-check/plan.md` Home Repo sync of `LANGUAGE-FORMAT.md`.
- **Reframed upstream boundaries (observed in `.github/skills/`):**
  - `incubate`: early sense-making and tradeoffs (safe to pause or drop).
  - `brain-storm`: settling product truth, scope, Glossary terms, and numbered requirements (grounded in code via `explore`, but records no implementation design).
  - `behavior-spec`: pinning observable contracts for already-settled requirements (forbids reading `.workflow/plans/`, but `SKILL.md:30` explicitly allows reading code/artifacts to confirm external constraints, existing behavior, or calibration values—as observed in `62cfda69`).
  - `work-planner`: sequencing Phases, Cards, tests, and implementation decisions.
- **Current leaning (tentative):** instead of letting `behavior-spec` read `plan.md` or inserting a non-deterministic "Special Master" LLM sanitizer, give loose ends typed routing (who acts next + optional blocker link) so a deterministic reader feeds each skill *only* the items meant for it, redirects blocked runs in prerequisite order, and can power a single repo-wide "what order?" view.

```text
  [Any Plan / Review]
     |  records typed loose end:
     |   - who acts next (target product + skill, or Developer)
     |   - what it blocks (optional: this plan / next phase)
     v
  +----------------------------------------------------+
  |  Deterministic Router & Cross-Plan Order View      |
  +----------------------------------------------------+
        |                          |
        | (calling a blocked skill)| (calling the target skill)
        v                          v
  Redirects you to the       Feeds ONLY the items meant
  prerequisite skill/product  for that skill (never the
  in dependency order         rest of plan.md)
```

## What Fits vs. What Clashes

| Dimension | Initial / Borrowed Idea | Our Context & Take |
| --- | --- | --- |
| **Stage isolation** | Keep `behavior-spec` completely out of `.workflow/plans/`. | Keep `plan.md` (`Current state`, `Decisions pinned`, Phases) hidden from `behavior-spec`, while letting a deterministic extract hand it only items explicitly addressed to it. |
| **Leak prevention ("Special Master")** | Use an isolated LLM agent to read Carry-forward items and strip implementation details before `behavior-spec` sees them. | Clashes with determinism, costs tokens, and risks telephone-game distortion. Observed `behavior-spec/SKILL.md:30` and `brain-storm/SKILL.md:19-25` already allow reading existing code and protect *outputs* via boundary tests—so writing upstream items as behavioral/product questions + deterministic extraction looks cleaner (still open to Developer challenge). |
| **`brain-storm` identity** | Historically felt like vague ideation, overlapping with `incubate`. | Framing `brain-storm` as *settling product truth, Glossary, and requirements* makes the split crisp: scope/Glossary/cross-product loose ends go to `brain-storm`; unpinned observable details of existing requirements go to `behavior-spec`. |
| **Cross-plan ordering** | Dependencies sit as free prose inside individual `plan.md` files; Developer guesses run order. | Typed destination + blocker links enable both entry redirects on blocked skills and a repo-wide dependency-ordered view. |
| **Developer manual actions** | Mixed into the same `## Carry-forward` list as automated work. | Separate bucket so manual verification/ops checks stay visible without looking like missing Cards or blocking automated routing. |

## Tensions & Tradeoffs
- **Boundary strictness vs. determinism:** Clean-at-write + deterministic extraction is cheap and predictable, but relies on the writer phrasing upstream items as black-box questions rather than internal prescriptions (e.g., `skill-review`'s `P14` bullet mixed a real spec gap with internal references like `approve` and `P10`).
- **Lifecycle and single-writer ownership (unexplored):** Once `behavior-spec` or `brain-storm` handles a routed item, how is it retired or marked resolved without breaking `work-planner`'s ownership of `plan.md` (or does it belong outside `plan.md`)?
- **Inconsistent phrasing & `done` plans:** Observed items used three different styles (`P14: behavior-spec - ...`, `Outside this plan: ... Needs behavior-spec.`, and unlabelled prose in `workflow-check/plan.md`, whose `Next` is already `done`).
- **Simplest 80/20 baseline:** Standardize typed target routing on Carry-forward items plus a deterministic extract that hands `behavior-spec` (and `brain-storm`) only items addressed to them—no Special Master and no full cross-plan graph yet. The heavier version adds blocker links, entry redirects across Plans, and a repo-wide ordering view; worth checking next time how often multi-plan tangles recur.
- **Assumptions to verify:**
  - Whether dropping the Special Master feels safe enough to the Developer after seeing that `behavior-spec` and `brain-storm` already inspect existing code when needed (unanswered—paused before Developer reaction).
  - Whether cross-plan ordering conflicts happen often enough to justify cross-plan dependency tracking vs. a lighter reminder view.
  - How items in already-`done` plans (like `workflow-check/plan.md`) should surface so they don't silently vanish.

## Sources
- none

## Open Threads
- Reaction to the Special Master challenge: what (if anything) still feels risky about passing targeted Carry-forward items deterministically to `behavior-spec` and `brain-storm`?
- Ownership and retirement lifecycle: where should routed items live, and which skill clears them once addressed?
- Cross-plan ordering ergonomics: entry redirects on blocked skills, a single repo-wide order view, or both?
- Keeping Developer manual actions visible without polluting skill queues.
- Handling loose ends left in `Next: done` plans (like `workflow-check/plan.md`).
- Whether `brain-storm`'s role/docs also need sharpening relative to `incubate`, or if this stays a mental-model clarification only.

## Pick Up Here
- Resume on the open question from Turn 3: given that `behavior-spec` and `brain-storm` already read existing code when needed and guard their *outputs* with boundary tests, what still feels risky or uncomfortable about letting targeted Carry-forward items reach them deterministically without a Special Master? Next, explore item lifecycle/ownership (who clears handled items) and how much cross-plan ordering support is worth building.
