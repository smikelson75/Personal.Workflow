# Incubation - Git-Backed Archival and Retrieval

Status: graduated
Started: 2026-12-29
Updated: 2026-12-29

## Spark
- Split out of `.workflow/incubations/cross-product-simplification.md` (Bridge Follow-up) so that it can be planned and queued as its own `Feature`, directly after Lean Verification & Module `Card`s.
- Goal: remove completed `phase-NN.md` files and finished or dropped `Incubation`s from the working tree quickly, and keep them easy to find through one shared Git-history retrieval path.

## Current Mental Model
- Git already is the archive. Delete completed `phase-NN.md` files and finished or dropped `Incubation`s from the working tree—no `graduated/` folder, no tombstones, and no separate on-disk manifest/index file.
- The payoff is a clean working tree and zero stale search hits from superseded or outdated exploration notes, not active token savings (the 2026-12-19 audit in `feature-queue.md` found completed phase files at ~76% of `.workflow/` bytes and ~0% of active token use).
- Deleting `phase-NN.md` rides inside the **second** `Branch Landing` commit (`docs(<slug>): sync plan refs after landing`) that `land.mjs` already makes—never inside the squash-merge commit `M` (`feat(<slug>): land PNN`), because deleting inside `M` would cancel out the diff and lose `phase-NN.md` from `main`'s Git history once the `Working Branch` is deleted.
- One shared Git-lookup path serves three callers: `skill-review` `Handoff`s (`handoffs.mjs` / R55), cross-phase `fix` / `Late Fix` `Card` lookups (`done-when.mjs` and `gate-suites.mjs`), and intentional design-flaw archaeology during ongoing research (such as `/incubate`).
- Because Commit 1 (`M`) holds both the landed code and `phase-NN.md`, Git commit `M` already links code -> `Product` -> `Phase` -> `phase-NN.md` with no sidecar index file. Formalizing the existing informal `Session` -> `Incubation` breadcrumb closes the remaining trail (`Behavior Spec` -> `Session` -> deleted `Incubation` in Git).

```text
  Branch Landing (land.mjs)
    Commit 1 (M): squash-merge Working Branch --> phase-NN.md saved in main Git history at M
    Commit 2:     sync plan refs after landing
                    - delete completed phase-NN.md
                    - swap plan.md file link for M (human-only pointer; rows stay for plan-check)
                    - delete finished Incubation once Feature lands in all Products
  (Dropped Incubation: deleted on drop; no graduated/ folder)
  (One-time sweep: delete 96 existing completed phase-NN.md + graduated/, stamp last commit in plan.md)
                                     |
                                     v
                         Git history (the archive)
                                     |
                       one shared Git-lookup path
               +---------------------+---------------------+
               v                     v                     v
     skill-review Handoffs   done-when / gate-suites   Ongoing research (/incubate)
     (handoffs.mjs / R55)    (cross-phase fix owners)  (code -> M -> phase-NN.md;
                                                        Spec -> Session -> Incubation)
```

### Verified Local Observations (`workflow/workflow-issues` at `286ec34`, 2026-12-29)
- **`.workflow/` footprint** (via `Get-ChildItem`): `phase-NN.md` = 96 files (3,994.9 KB); `specs/` = 4 files (765.5 KB); `sessions/` = 33 files (280.6 KB); `plan.md` = 4 files (85.6 KB); `adr/` = 6 files (10 KB).
- **`Branch Landing` commits** (`core/skills/pull-work/SKILL.md:57-58,243`): `land.mjs` already writes Commit 1 (`feat(<slug>): land PNN`) followed by Commit 2 (`docs(<slug>): sync plan refs after landing`).
- **Probe 1 — untruncated audit of all 26 `phase-NN.md` scripts in `core/`:**
  - **12 safe** (active/named phase only): `focused-lint.mjs`, `late-fix.mjs`, `mutation-round.mjs`, `mutation-run.mjs`, `phase-step.mjs`, `review-round.mjs`, `review-scope.mjs`, `suite-line.mjs`, `fixture-leak.mjs`, `card-review.mjs`, `queue.mjs`, `trace.mjs`.
  - **6 branch-landing readers safe under Commit-2 timing**: `branch-exceptions.mjs`, `landing-audit.mjs`, `landing-checks.mjs`, `landing-lint.mjs`, `gate-suites.mjs` (`landing`), plus `review-exceptions.mjs` and `phase-record.mjs` read branch-completed phases *before* `Branch Landing` runs, so deleting in Commit 2 leaves them intact on the `Working Branch`.
  - **Real breaks once earlier `phase-NN.md` files are deleted on `main`:**
    - `core/skills/pull-work/scripts/done-when.mjs:101-108` (`ownCommands`) and `core/skills/pull-work/scripts/gate-suites.mjs:387-406` (`planCards` / `lateOwnTests`) scan disk for `Scenario` owners and fail (`no Card owns <id>`) or drop tests when a later `fix` / `Late Fix` `Card` targets a `Scenario` from a deleted `Phase`.
    - `core/tools/skill-review/src/handoffs.mjs:169-196` (`artifactFiles`, `artifactSize`, `revisionsAfter`) reads `.workflow/plans/<slug>/` from disk; missing files shrink signals and the deletion commit itself can falsely flag `artifact-revised`.
  - **Empty-folder edge guards to verify:** `route.mjs:209-219`, `card-check.mjs:49-74`, `guard-locked-tests.mjs:67-76`, and `oracle-edit.mjs:55-58` (safe while an active phase exists; need clean empty-dir handling when `Next: done`).
- **Completed `plan.md` rows** (`core/skills/pull-work/scripts/plan-check.mjs:114-120`, `land.mjs:44-49`, `gate-suites.mjs:589`, `queue-core.mjs:25-30`): `plan-check.mjs` computes `gap to spec` by unioning `Covers` across all `completed` rows in `## Phases`, and landing/queue scripts compare `## Phases` against `main`. Removing old rows belongs in a later `plan.md`-growth `Feature`.
- **`graduated/` blind spot** (`core/tools/skill-review/src/handoffs.mjs:16-37`, `core/skills/queue/scripts/queue-change-core.mjs:4`, `queue-file-core.mjs:4`, `queue.mjs:58-84`): both `handoffs.mjs` and `/queue` read only top-level `.workflow/incubations/` and reject or skip subdirectories like `graduated/`.
- **Probe 2 — untruncated `Incubation` breadcrumb audit:** `land.mjs:88-94,259-264` writes no `Feature` or `Incubation` metadata; `queue-change-core.mjs:243-247` purges `done` entries from `feature-queue.json` on the next apply; `core/skills/brain-storm/SKILL.md:130-137` and `CONTEXT-FORMAT.md:67-76` do not require recording the source `Incubation`, yet **20 of 33** `.workflow/sessions/*.md` files already include `.workflow/incubations/<slug>.md` informally (e.g., `- Background: ...`), and `core/skills/queue/scripts/queue-history-core.mjs:195-218` (`ownerOf`) already relies on that substring match.
- **`workflow-check` unaffected** (`core/tools/workflow-check/src/workspace.mjs:27-39`): loads only `.workflow/language.md` and `.workflow/sessions/*.md`, not `plan.md`, `phase-NN.md`, or `.workflow/incubations/`.
- **`Feature Queue`** (`.workflow/feature-queue.json:1-36`): no later item currently tracks `Session` archival or `plan.md` growth (`multi-spec-alignment-and-slicing-twv19` targets selective living-spec access).

## What Fits vs. What Clashes

| Dimension | Initial Idea | Our Context & Take |
| --- | --- | --- |
| **Completed `phase-NN.md`** | Delete on `Branch Landing` | **Fits in Commit 2:** Commit 1 (`M`) saves `phase-NN.md` in Git history; Commit 2 (`sync plan refs after landing`) deletes it and swaps the `plan.md` link for `M`. Requires updating `done-when.mjs`, `gate-suites.mjs`, `handoffs.mjs`, and empty-dir edge guards. |
| **Finished & dropped `Incubation`s** | Delete once `Feature` lands in all `Product`s, or when dropped | **Fits cleanly (retire `graduated/`):** Old `Incubation`s are pre-revision or stale, so removing them from passive search is a safety win and eliminates the `graduated/` blind spot in `handoffs.mjs` and `/queue`. |
| **`plan.md` completed rows** | Keep rows or remove old rows | **Keep rows for now, swap link for `M`:** `plan-check.mjs` and landing scripts rely on completed rows today. Replacing the broken file link with `M` (human-only pointer) avoids scope creep while deferring row removal to a follow-up `Feature`. |
| **Separate on-disk index/manifest** | Program-readable `{commit, path, summary}` file | **Rejected:** Would recreate an unbounded append-only file that can drift from Git; Commit 1 (`M`) already connects code, `Product`, `Phase`, and `phase-NN.md`. |
| **Retrieval surface** | Code lookup + standalone on-demand skill | **Leaner fit:** One shared Git-lookup path used by `handoffs.mjs`, `done-when.mjs`/`gate-suites.mjs`, and agents during ongoing research (such as `/incubate`), plus formalizing the `Session` -> `Incubation` breadcrumb. |
| **`Session`s & `Behavior Spec` / `plan.md` growth** | Possibly archive later | **Explicitly split out:** Archiving `Session`s pulls in `workflow-check` and the `Session Chain` truth model; defer `Session` archival and `plan.md` row removal to a separate follow-up `Incubation`/`Feature` reusing the same Git-retrieval path. |

## Tensions & Tradeoffs
- **`M` vs. deletion commit `D` in `plan.md`:** A Git commit cannot record its own SHA inside a file it edits; recording `M` (the last commit still holding `phase-NN.md`) takes zero extra commits, reads directly via `git show M:<path>`, and points straight to the landed code. Keep `M` as a human-only convenience pointer, not the sole lookup key for retrieval tools.
- **Simplest 80/20 baseline:** Commit-2 deletion of `phase-NN.md` and landed `Incubation`s, one shared Git-lookup helper used by `handoffs.mjs` / `done-when.mjs` / `gate-suites.mjs` and reachable by agents during research, formalized `Session` -> `Incubation` breadcrumb, and one-time cleanup of the 96 existing phase files and `graduated/`. A dedicated standalone retrieval skill adds extra surface and only pays off if helper + light research guidance proves insufficient.
- **Assumptions to verify in `brain-storm` / implementation:**
  - Running an actual trial deletion of completed `phase-NN.md` files against the full test suites to confirm no untested reader outside the 26 audited `core/` scripts fails.
  - Verifying where `workflow-check` accepts the formalized `Session` -> `Incubation` breadcrumb cleanly.

## Sources
- `.workflow/incubations/cross-product-simplification.md` and `.workflow/incubations/graduated/feature-queue.md` (2026-12-19 footprint audit).
- Local code and specs verified on `workflow/workflow-issues` (`286ec34`): `core/skills/pull-work/SKILL.md`, `land.mjs`, `plan-check.mjs`, `done-when.mjs`, `gate-suites.mjs`, `card-check.mjs`, `route.mjs`, `core/hooks/scripts/guard-locked-tests.mjs`, `core/tools/skill-review/src/handoffs.mjs`, `core/skills/brain-storm/SKILL.md` & `CONTEXT-FORMAT.md`, `core/skills/queue/scripts/queue.mjs`, `queue-core.mjs`, `queue-change-core.mjs`, `queue-file-core.mjs`, `queue-history-core.mjs`, `core/tools/workflow-check/src/workspace.mjs`, `.workflow/feature-queue.json`, `.workflow/plans/*/plan.md`, `.workflow/sessions/*.md`.

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Treat Git history as the sole archive for completed `phase-NN.md` files and finished or dropped `Incubation`s—deleting them promptly in the existing post-landing ref-sync commit (Commit 2, after squash-merge `M` preserves `phase-NN.md` on `main`) and reading them back through one shared Git-lookup path serving `skill-review` `Handoff`s, cross-phase `fix` / `Late Fix` checks, and ongoing design-flaw research.
- **Keeping:**
  - Delete completed `phase-NN.md` in Commit 2 (`sync plan refs after landing`), after Commit 1 (`M`) permanently records it in `main`'s Git history; swap the broken `plan.md` link for `M` as a human-only pointer while keeping `## Phases` rows intact for `plan-check.mjs`.
  - Retire `graduated/` and delete finished `Incubation`s in Commit 2 once their `Feature` lands in all `Product`s (and delete dropped `Incubation`s on drop).
  - Build one shared Git-lookup path and wire it into `handoffs.mjs` (R55 pre-use lookup + ignoring pure archival deletions for `artifact-revised`), `done-when.mjs` and `gate-suites.mjs` (cross-phase `fix` / `Late Fix` `Scenario` owners), and agent research, plus guard empty-folder states in `route.mjs`, `card-check.mjs`, `guard-locked-tests.mjs`, and `oracle-edit.mjs`.
  - Formalize the `Session` -> `Incubation` breadcrumb in `/brain-storm` (already written informally in 20/33 `Session`s and relied on by `/queue`) so archaeology can trace `Behavior Spec` -> `Session` -> deleted `Incubation` in Git.
  - Include a one-time cleanup of the existing 96 completed `phase-NN.md` files (~4 MB) and `graduated/` once readers and retrieval are in place, stamping each historical `plan.md` row with its last commit on `main`.
- **Rejecting / deferring:**
  - No `graduated/` or archive folder, no tombstones, and no separate on-disk manifest/index file.
  - No heavy standalone retrieval workflow; retrieval extends ongoing research (like `/incubate`).
  - Defer `Session` archival/compaction, `plan.md` completed-row removal, and `Behavior Spec` growth to a separate follow-up `Incubation`/`Feature` reusing the same Git-retrieval path.
- **Key questions for `brain-storm`:**
  - Retrieval entry point for agents during research (shared helper command + light skill guidance vs. small on-demand skill).
  - Exact placement of the formalized `Session` -> `Incubation` breadcrumb so `workflow-check` accepts it without error.
  - How dropped `Incubation`s preserve their **Why Dropped** note in Git history (commit before delete vs. commit message).
  - How the one-time cleanup resolves the last `main` commit for each of the 96 existing `phase-NN.md` files, and verifying via trial deletion + full test suite that no other reader breaks.
- Handoff: `/brain-storm from .workflow/incubations/git-backed-archival-and-retrieval.md`
