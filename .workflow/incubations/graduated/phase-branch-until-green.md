# Incubation - Phase Branch Until Green

Status: graduated
Started: 2026-12-07
Updated: 2026-12-07

## Spark
- Split out as Increment 1 of [cross-product-simplification.md](../cross-product-simplification.md).
- While delivering `home-repo-workflow` P10 on 2026-12-07, unspecified git branch/worktree rules led to per-`Conversation` Claude Code worktrees and manual mid-`Phase` squash-merges onto `main`—leaving red locked tests on `main` and causing manual `Tests locked` / `Phase base` SHA repairs.
- Goal: keep `main` continuously green across multi-`Conversation` `Phase`s with one simple, Harness-neutral Git branch lifecycle (without vertical specing or `Product` boundary changes yet).

## Current Mental Model
- **Verified repo & Harness context:**
  - Observed in `home/launch.mjs`: our `Launch Script` starts both `claude` and `copilot` directly in the `Project Repo` folder without passing `--worktree`.
  - Observed in `.github/skills/work-planner/SKILL.md`, `.github/skills/pull-work/SKILL.md`, and `.github/skills/work-planner/references/PLAN-FORMAT.md`: no skill defines branch rules, and no check requires commits to sit on `main`.
  - Observed in `.github/hooks/scripts/guard-locked-tests.mjs` and `.github/skills/pull-work/scripts/reconcile-check.mjs`: `Tests locked` and `Reconciled` are raw commit hashes read *between* `Phase`s (`git cat-file -e <ref>:<path>` and `git show <ref>:<spec>`). After a squash-merge deletes a Phase branch, those hashes must point to a surviving commit on `main`.
  - Observed in `git log --graph --parents a760c8f^..f91f67c`: a `--no-ff` merge commit retains all intermediate branch commits permanently in `main`'s history graph.
  - Observed in `language-addons/*/scripts/mutation-gate.mjs` (`stryker-javascript`, `stryker-typescript`, `stryker-dotnet`): `--since <ref>` runs `git diff --name-only --relative --diff-filter=AMR <ref> --` across the repository.
- **Core design direction:**
  - **Plain Git Phase branches, no worktrees:** Works identically in Claude Code (with Desktop Worktree toggle off / no `--worktree`) and Copilot CLI, avoiding worktree re-entry and Windows deletion locks.
  - **Automatic branch creation & resume:** `/work-planner` creates and switches to one Phase branch off `main` when a `Phase` starts (never locking red tests on `main`). When a fresh `Conversation` runs `/work-planner` or `/pull-work` from `main` while an active Phase branch exists for that `Product`, it switches back to that Phase branch (when clean).
  - **Stay current with `main`:** When entering a fresh `Conversation` on an active Phase branch, check whether `main` has moved ahead; if so, merge `main` into the Phase branch to keep drift small, stopping to review and resolve any merge conflict with the Developer.
  - **Mid-Phase spec redirects stay on the Phase branch:** If `Revise` or `Review` redirects to `/behavior-spec` mid-Phase, the spec edit and `Reconcile` stay on the Phase branch so code and spec land together.
  - **Developer-approved green landing:** After `Gate` and `Review` pass on the Phase branch, `/pull-work` stops green, announces the Phase is ready to squash-merge to `main`, and waits for Developer approval. On approval, it squash-merges onto `main` (creating commit `M`), deletes the Phase branch, and adds one automatic ref-sync commit on `main` updating `Tests locked` to `M` (and `Reconciled` to `M` if the spec changed mid-Phase) while clearing `Phase base`.

```text
  main (always green)
   |
   |  1. /brain-storm -> /behavior-spec (unchanged, commits on main)
   |
   +--- [work-planner cuts plain Git Phase branch; no worktrees] ---> Phase branch
                                                                        |
        2. Fresh Conversation (/work-planner or /pull-work):            |
           - If on main & Phase branch exists -> switch to Phase branch |
           - If main moved ahead -> merge main in (stop on conflict)    |
                                                                        |
        3. Normal commits: Plan, Setup, Phase Review/lock, Dispatch,    |
           Fixture Repair, Revise, mid-Phase /behavior-spec fixes       |
                                                                        |
        4. Gate + Review pass (green) -> pause for Developer approval   |
   <--- [On approval: squash-merge -> commit M, delete branch,     ] ---+
   |     automatic ref-sync commit on main (Tests locked / Reconciled)]
   v
  main (linear, green; next Phase branches fresh from here)
```

## What Fits vs. What Clashes

| Dimension | Initial / Alternative Pattern | Our Context & Take |
| --- | --- | --- |
| **Branch vs. Worktree** | Claude Code worktrees (`--worktree`, `EnterWorktree` / `ExitWorktree`) | **Reject worktrees for Increment 1:** Plain Git Phase branches work identically across Claude Code and Copilot CLI, with zero re-entry or deletion-lock friction. |
| **Landing on `main`** | `--no-ff` merge commit vs. single squash commit without ref-sync vs. squash-merge + automatic ref-sync | **Choose squash-merge + automatic ref-sync commit:** Keeps `main` linear without intermediate Phase commit loops (unlike `a760c8f..f91f67c`), while keeping `guard-locked-tests.mjs` and `reconcile-check.mjs` untouched. |
| **Mid-Phase `/behavior-spec` redirect** | Commit spec fix on `main` and pull it back into the Phase branch | **Keep in-Phase:** Spec fix commits on the Phase branch, squashes cleanly with the Phase, and `Reconciled` syncs to commit `M` after squash-merge. |
| **Drift from `main` mid-Phase** | Ignore `main` until final squash-merge | **Merge `main` into Phase branch on session entry:** Keeps conflicts small; stops for Developer review whenever a merge conflict occurs. |
| **Vertical specing & `Product` boundaries** | Redesign `Product` / spec slicing simultaneously | **Defer to Increments 2–4:** Keep Increment 1 shippable and dogfoodable immediately. |

## Tensions & Tradeoffs
- **Mutation `--since` after merging `main` into a Phase branch:** Verified in `language-addons/*/scripts/mutation-gate.mjs` that `--since <Phase base>` diffs the entire repository against `<Phase base>`. If unrelated production code lands on `main` and merges into an active Phase branch mid-Phase, `--since <Phase base>` would pull those unrelated files into this Phase's mutation run unless mutation diffs against `main` (or scopes differently).
- **Two commits per Phase on `main`:** Squash-merge + ref-sync leaves two tidy commits per completed Phase (`M` + metadata sync) instead of one, because Git commits cannot record their own SHA. Accepted as much lighter than reworking `guard-locked-tests.mjs` and `reconcile-check.mjs`.
- **Simplest 80/20 baseline:** Pure Git branch rules across `/work-planner` and `/pull-work` (plus mid-Phase `/behavior-spec` staying on the active branch), zero worktree machinery, zero changes to `brain-storm`, `guard-locked-tests.mjs`, or `reconcile-check.mjs`.
- **Assumptions to verify:**
  - Confirm that running Claude Code without its worktree toggle / `--worktree` stays smoothly on the checked-out Git Phase branch across consecutive `Conversation`s in real delivery.
  - Confirm whether any existing tests or hooks in `Personal.Workflow` assume `HEAD` is `main` or assume `Tests locked` is only updated during `Phase Review` / `Fixture Repair`.

## Sources
- [Claude Code Worktrees](https://code.claude.com/docs/en/worktrees) — documents `--worktree <name>` reuse, `worktree.baseRef`, and `EnterWorktree`/`ExitWorktree` session behavior.
- [Claude Code Tools Reference — `EnterWorktree`](https://code.claude.com/docs/en/tools-reference#enterworktree-tool-behavior) — confirms `EnterWorktree` takes a worktree path/name (not an arbitrary branch) and `ExitWorktree` returns to the original directory with keep/remove lock rules.
- [Claude Code Desktop — Worktree toggle](https://code.claude.com/docs/en/desktop#run-a-session-in-its-own-worktree) — confirms Desktop works directly in the project folder on the checked-out branch when the Worktree toggle is off.
- Local verified repo files: `home/launch.mjs`, `.github/hooks/scripts/guard-locked-tests.mjs`, `.github/skills/pull-work/scripts/reconcile-check.mjs`, `.github/skills/work-planner/SKILL.md`, `.github/skills/work-planner/references/PLAN-FORMAT.md`, `.github/skills/pull-work/SKILL.md`, `language-addons/*/scripts/mutation-gate.mjs`, and `git log --graph --parents a760c8f^..f91f67c`.

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Run every active `Phase` on its own plain Git branch off `main` (no worktrees), shared identically across Claude Code and Copilot CLI. `/work-planner` creates the Phase branch automatically at Phase start; fresh `Conversation`s auto-switch back to an existing Phase branch when invoked from `main` and merge `main` into the Phase branch when `main` has moved ahead (stopping on conflicts for Developer review); mid-Phase `/behavior-spec` redirects stay on the Phase branch; once `Gate` and `Review` pass, `/pull-work` stops green and asks Developer approval before squash-merging to `main`, deleting the Phase branch, and making one automatic ref-sync commit on `main` (updating `Tests locked` and, when changed mid-Phase, `Reconciled` to the squash commit, and clearing `Phase base`).
- **Keeping vs. Rejecting:**
  - *Keep:* Plain Git Phase branches, Harness parity, automatic branch creation and resume, merging `main` into the Phase branch on session entry, Developer approval before squash-merge, automatic squash-merge + ref-sync commit + branch deletion after approval, mid-Phase spec edits on the Phase branch.
  - *Reject:* Worktrees, `--no-ff` merge commits on `main`, mid-Phase merges onto `main`, vertical specing or `Product` boundary changes (kept in `cross-product-simplification.md` for later increments).
- **Main questions for `/brain-storm`:**
  1. How should Preflight identify an existing active Phase branch for a `<slug>` when invoked from `main` (and what happens if multiple Phase branches or dirty working trees exist)?
  2. How should mutation `--since` avoid sweeping in unrelated production files merged from `main` mid-Phase?
  3. How should `small`-lane plans behave on Phase branches (same branch + approved squash-merge, skipping ref-sync unless a mid-Phase spec edit updated `Reconciled`)?
  4. What exact state should `plan.md` hold during the green pre-approval stop vs. after the approved squash-merge and ref-sync commit (including `Carry-forward`, `Next: plan PNN+1`, and `Next: done`)?
- Handoff: `/brain-storm from .workflow/incubations/phase-branch-until-green.md`
