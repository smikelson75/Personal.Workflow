# P11 - Working Branch lifecycle, main sync, and /behavior-spec branch discipline

- **Outcome:** `/work-planner` and `/pull-work` never run active Phase work on `main`. From `main` they resume the one matching `Working Branch` (or stop on a dirty tree or several matches), `/work-planner` cuts `workflow/<slug>-p<NN>` before it writes Phase work, a clean `Working Branch` merges a moved `main` on entry and stops on a conflict, a merge in progress, a detached `HEAD`, or a missing `main`, and `/behavior-spec` commits on whatever branch is checked out.
- **Covers:** R133, R134 (entry sync, conflict stop, merge-in-progress stop; the pre-landing sync is P12), R136, R93 (Preflight order with the branch step, active-work-on-main), R94 (branch step order, main sync notes), Q-clean-handoff (merge-conflict stop)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Scripts run from the Project Repo root, spawn `git` with `spawnSync` and no shell, and import only from `node:` modules and sibling Core scripts.
  - Branch trust boundary: no script runs `git stash`, `git push`, `git worktree`, `git reset`, `git checkout -- <path>`, `git merge --abort`, `git switch --force`, or `--no-verify`; a switch only ever happens on a clean tree; a merge conflict is never resolved by a script.
  - `route.mjs` exit 0 stdout stays exactly one JSON line `{"command","slug","bug","mode","next"}` (locked `[R94-17]`, `[R94-19]` compare it whole). Switch and merge notes go to stderr.
  - Tests read skill text only through stable markers (paths, commands, `- **Label:**` and `Label:` line starts, headings, spec-pinned output lines).
  - No file under `.github/skills/`, `.github/agents/`, or `.github/hooks/` contains the literal file name of the Project Repo's agent-instructions file (locked `[R22-03]`); no new file under `.github/` spells a mutation tool name.
  - Never edit `.workflow/specs/`, `.workflow/sessions/`, `.workflow/language.md`, another `Product`'s `plan.md`, or any path under `language-addons/`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R133-01]`, `[R134-01]`, `[R136-01]`, `[R93-11]`, `[R94-21]`, `[Q-clean-handoff-merge-conflict]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R133 @ Harness parity: identical behavior in `Claude Code` and `Copilot CLI` holds because every branch action is a Core script with no Harness-specific code; no test can run both Harnesses.
  - R133 @ trust boundary "never force-push": no Core script pushes; a test can only assert the absence of `git push`, which the Invariants already forbid.
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-11.md R133-01 R133-02 R133-03 R133-04 R133-05 R133-06 R133-07 R133-08 R133-09 R133-10 R133-11 R133-12 R133-13 R133-14 R133-15 R133-16 R133-17 R134-01 R134-02 R134-03 R134-04 R134-05 R136-01 R136-02 R136-03 R93-11 R93-12 R94-21 R94-22 Q-clean-handoff-merge-conflict`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: skipped - no Mutation Config at mutation.workflow.json

## S01 - Move pull-work execution fixtures onto a Working Branch

- **Kind:** test-fix
- **Scope:** fixture
- **Goal:** The four locked tests that run `route.mjs pull-work` on `main` with an executable `Next` run it on `workflow/calc-p02` instead, so R133's `active-work-on-main` stop (S03) does not fire in fixtures whose fault is something else; every expectation stays the same.
- **Depends on:** none
- **Tier:** main - `test-author` applies the repair in Fixture Repair; no engineer dispatch
- **Review:** none
- **Restores:** R92-03, R94-17, R94-18, R94-19 (their `main` fixtures break R133's rule that active Phase work never runs on `main`)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p05-s04.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p05-s06.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p05-s08.test.mjs`
- **Files:** none
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p05-s06.test.mjs:116 - the route run whose fixture moves`
- **Decisions:**
  - In each of `[R92-03]`, `[R94-17]`, `[R94-18]`, and `[R94-19]`, after the fixture's last commit and before any uncommitted write, the test runs `git switch -c workflow/calc-p02` in the temp repo with `spawnSync('git', [...], { cwd: repo.dir })`. `p05-s08.test.mjs` adds `import { spawnSync } from 'node:child_process';`.
  - `main` stays at the same commit as the branch, so no `main` sync happens.
  - No `assert` line and no `test(` line is added, removed, or changed; no other test changes.
- **Do not:** edit any other oracle file or any product file
- **Done when:** the four tests pass before and after S03 lands
- **Stop and report if:** any of the four needs an expectation change; another locked test runs `route.mjs pull-work` on `main` and expects an execution mode or the clean-tree stop

## S02 - Branch state stops: detached HEAD, missing main, merge in progress

- **Kind:** build
- **Goal:** `route.mjs` runs a branch step after the Glossary check (and after `/pull-work`'s `bug:` redirect) that stops on a detached `HEAD`, a missing local `main`, or a merge in progress, changing nothing.
- **Depends on:** none
- **Tier:** senior - creates `branch.mjs`, the shared branch library S03-S06 build on
- **Review:** required - test literal in product code
- **Scenarios:**
  - R133-01: Given a valid `calc` repo (Glossary, spec, plan with `Next: P02 S03`) with `HEAD` detached at the last commit, when `route.mjs pull-work calc` and then `route.mjs work-planner calc` run, then each exits 3 with stdout exactly `Detached HEAD stops /pull-work: switch to main or a Working Branch and rerun.` (respectively `/work-planner`), and `HEAD` and `git status --porcelain` are unchanged (failure).
  - R133-02: Given the same repo whose only branch is `trunk` (no local `main`), when `route.mjs pull-work calc` runs, then it exits 3 with stdout exactly `Branch 'main' not found: /pull-work requires a local 'main' branch.` and nothing changes (failure).
  - R134-01: Given `workflow/calc-p02` with a merge of `main` in progress that left `src/parser.mjs` conflicted, when `route.mjs work-planner calc` runs, then it exits 3 with stdout exactly `Merge in progress stops /work-planner on workflow/calc-p02:`, `- src/parser.mjs`, `Resolve the conflicts, commit the merge, then rerun /work-planner calc.`; `MERGE_HEAD`, `HEAD`, `git status --porcelain`, and the conflict markers in `src/parser.mjs` are unchanged (failure).
  - R93-11: Given detached `HEAD`, when `route.mjs pull-work calc "bug: total ignores negatives"` runs, then stdout is the defect redirect (`Planning is due: defect report.` first), because the `bug:` redirect precedes the branch step.
  - R94-21: Given detached `HEAD` and no `.workflow/language.md`, when `route.mjs work-planner calc` runs, then stdout is the Glossary message naming `/work-planner`, because the Glossary check precedes the branch step.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p11-s02.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/branch.mjs`; edit `.github/skills/pull-work/scripts/route.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/route.mjs:19 - Stop class shape (lines, exit code)`; `.github/skills/pull-work/scripts/route.mjs:210 - spawnSync git with encoding utf8 and error handling`
- **Decisions:**
  - `branch.mjs` is an ES module library. Exports: `class BranchStop extends Error` with `lines` (array of stdout lines, exit 3); `function git(args)` returning `{ status, stdout, stderr }` from `spawnSync('git', args, { encoding: 'utf8' })` and throwing on `res.error`; `function checkHead(command, slug)` returning the current branch name or throwing `BranchStop`.
  - `checkHead` order: detached (`git symbolic-ref -q --short HEAD` exits non-zero), then missing main (`git show-ref --verify --quiet refs/heads/main` exits non-zero), then merge in progress (`git rev-parse -q --verify MERGE_HEAD` exits 0). Unresolved files come from `git diff --name-only --diff-filter=U`, sorted, one `- <path>` line each (full repo-relative path). The rerun line ends `rerun /<command> <slug>.`, or `rerun /<command>.` when `slug` is null.
  - `route()` calls `checkHead(command, parsed.slug)` right after `checkGlossary` for `/work-planner`, and right after the `bug:` redirect for `/pull-work`; it converts `BranchStop` to `new Stop(3, err.lines)`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any existing `route.mjs` output line; run any git command that writes
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R133-01, R133-02, R134-01, R93-11, R94-21; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S03 - Resume a Working Branch from main, or refuse active work on main

- **Kind:** build
- **Goal:** On `main`, `route.mjs` switches to the one matching `Working Branch` on a clean tree before reading `plan.md`, stops on a dirty tree or several matches, and `/pull-work` refuses an executable `Next` when no `Working Branch` matches; on any other branch it stays put.
- **Depends on:** S01, S02
- **Tier:** senior - first script that switches branches; candidate rules need care
- **Review:** required - test literal in product code
- **Scenarios:**
  - R133-03: Given clean `main` (`calc` plan `Next: plan P02`) and `workflow/calc-p02` whose plan has `Next: P02 S03` with build Card S03, when `route.mjs pull-work calc` runs, then it exits 0, stdout JSON has `mode` `dispatch` and `next` `P02 S03`, `git branch --show-current` is `workflow/calc-p02`, and stderr holds `Switched to Working Branch workflow/calc-p02.`
  - R133-04: Given `main` with uncommitted `notes.txt` and `workflow/calc-p02`, when `route.mjs pull-work calc` and `route.mjs work-planner calc` run, then each exits 3 with stdout exactly `Uncommitted changes stop /<command> from switching to workflow/calc-p02:`, `- ./: notes.txt`, `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /<command>.`; `HEAD` stays `main`, `git stash list` is empty, and `notes.txt` is unchanged (failure).
  - R133-05: Given clean `main` with `workflow/calc-p01` and `workflow/calc-p02`, when `route.mjs pull-work calc` runs, then it exits 3 with stdout exactly `Ambiguous Working Branches for calc: workflow/calc-p01, workflow/calc-p02` and `Switch to the intended Working Branch or delete stale branches, then rerun /pull-work calc.`, and `HEAD` stays `main` (failure).
  - R133-06: Given clean `main` with `workflow/calc-p02` and `workflow/tax-p01`, when `route.mjs pull-work` runs with no slug, then stdout starts `Ambiguous Working Branches: workflow/calc-p02, workflow/tax-p01` and `HEAD` stays `main` (failure).
  - R133-07: Given clean `main` and one branch `workflow/shared-p03` whose commits change `.workflow/plans/calc/plan.md`, when `route.mjs pull-work calc` runs, then `HEAD` is `workflow/shared-p03`.
  - R133-08: Given clean `main`, plan `Next: P02 S03`, and no `workflow/*` branch, when `route.mjs pull-work calc` runs, then it exits 3 with stdout exactly `Active Phase work stops /pull-work on main: calc has Next: P02 S03.` and `Cut a Working Branch with git switch -c workflow/calc-p02 off main, then rerun /pull-work calc.`, and `main` and the tree are unchanged (failure).
  - R133-09: Given clean `main`, plan `Next: done` with an unchanged spec, and no `workflow/*` branch, when `route.mjs pull-work calc` runs, then stdout is `The calc Plan is complete (Next: done).` and no `workflow/*` branch exists.
  - R133-10: Given clean `main` (plan `Next: plan P02`) and `workflow/calc-p02` (plan `Next: phase review P02`), when `route.mjs work-planner calc` runs, then JSON `mode` is `phase-review` and `HEAD` is `workflow/calc-p02`.
  - R133-11: Given `HEAD` on `workflow/tax-p01` and another branch `workflow/calc-p02`, when `route.mjs work-planner calc` runs, then `HEAD` stays `workflow/tax-p01` and stderr has no `Switched` line.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p11-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/branch.mjs`; edit `.github/skills/pull-work/scripts/route.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/route.mjs:298 - folder grouping and the clean-tree stop lines`; `.github/skills/pull-work/scripts/route.mjs:255 - latestPhase`
- **Decisions:**
  - Move `changedPaths()` and the folder grouping from `route.mjs` into `branch.mjs` as exports `changedPaths()` and `folderLines(paths)` (returns the `- <folder>: <files>` lines); `checkCleanTree` output is unchanged.
  - Export `candidates(slug)`: branches from `git for-each-ref --format=%(refname:short) refs/heads/workflow/`; with a slug, keep names equal to `workflow/<slug>` or starting `workflow/<slug>-`, plus any whose `git diff --name-only main...<branch> -- .workflow/plans/<slug>/plan.md` is non-empty; with `null`, keep all. Sorted, unique.
  - Export `resumeFromMain(command, slug)`: only when the current branch is `main`, and for `/work-planner` only with a slug. 0 candidates -> `null`; 2+ -> `BranchStop` (ambiguous lines; no-slug form drops `for <slug>` and ends `rerun /pull-work.`); 1 with `changedPaths()` non-empty -> `BranchStop` (dirty lines); 1 clean -> `git switch <branch>` and return the name.
  - `route()` calls `resumeFromMain` right after `checkHead`, before `selectPlan`. Notes collect in an array and print to stderr, one per line, before exit whatever the exit code: `Switched to Working Branch <branch>.`
  - Active-work-on-main: for `/pull-work` on `main`, after the planning-due check and before `checkCleanTree`, when `pullWorkMode(plan)` returns a mode, stop with the R133-08 lines. `<NN>` is the first `P(\d+)` in `Next`, else `latestPhase(slug)`, else `01`.
  - Fixtures set local `user.name` and `user.email`; scripts never pass an identity.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; run `git switch -c`, `git stash`, or `git switch --force`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R133-03 to R133-11; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S04 - Merge a moved main into a clean Working Branch on entry

- **Kind:** build
- **Goal:** On a clean `Working Branch` whose `HEAD` does not contain `main`, `route.mjs` merges `main` before plan selection, notes the merge on stderr, and on a conflict stops with the merge left in progress.
- **Depends on:** S03
- **Tier:** senior - writes merge commits and owns the conflict stop
- **Review:** required - test literal in product code
- **Scenarios:**
  - R134-02: Given clean `workflow/calc-p02` (plan `Next: P02 S03`) and a later `main` commit that changes only `README.md`, when `route.mjs pull-work calc` runs, then it exits 0 with `mode` `dispatch`, `HEAD`'s subject is `chore: merge main into workflow/calc-p02`, `HEAD^2` is `main`, `main` is unchanged, and stderr holds a line starting `Merged main into workflow/calc-p02`.
  - R134-03: Given clean `workflow/calc-p02` and a `main` commit that edits the same line of `src/parser.mjs` as the branch, when `route.mjs pull-work calc` runs, then it exits 3 with stdout exactly `Merge conflict stops /pull-work: main did not merge cleanly into workflow/calc-p02.`, `- src/parser.mjs`, `Resolve the conflicts, commit the merge, then rerun /pull-work calc.`; `MERGE_HEAD` exists, `src/parser.mjs` holds `<<<<<<<`, and `main` is unchanged (failure).
  - R134-04: Given `workflow/calc-p02` at `Next: phase review P02` with Card S01's uncommitted `tests/p02-s01.test.mjs` and a later non-conflicting `main` commit, when `route.mjs work-planner calc` runs, then it exits 0 with `mode` `phase-review`, `HEAD` is unchanged, and the test file is still uncommitted.
  - R134-05: Given clean `workflow/calc-p02` that already contains `main`, when `route.mjs pull-work calc` runs, then `HEAD` is unchanged and stderr has no `Merged` line.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p11-s04.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/branch.mjs`; edit `.github/skills/pull-work/scripts/route.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/branch.mjs - resumeFromMain and its BranchStop lines (written by S03)`
- **Decisions:**
  - Export `syncMain(command, slug, branch)`: return `null` when `branch` is `main`, when `changedPaths()` is non-empty (sync skipped; uncommitted work untouched), or when `git merge-base --is-ancestor main HEAD` exits 0. Otherwise run `git merge --no-ff --no-edit -m "chore: merge main into <branch>" main`; exit 0 returns the new `HEAD` sha.
  - On a non-zero merge exit with unmerged files (`git diff --name-only --diff-filter=U`, sorted): `BranchStop` with the R134-03 lines (`rerun /<command>.` when `slug` is null); the merge stays in progress. On a non-zero exit with no unmerged files: `BranchStop` with `Merge of main into <branch> failed:` followed by git's stderr lines.
  - `route()` calls `syncMain` after `resumeFromMain` (on the branch it returned or the current one) and before `selectPlan`; a merge adds the stderr note `Merged main into <branch> (<first 7 chars of the sha>).`
- **Do not:** edit `.github/tools/workflow-core/tests/**`; run `git merge --abort`, `git stash`, `git reset`, or `--no-verify`; resolve a conflict
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R134-02 to R134-05; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S05 - work-planner cuts the Working Branch before writing Phase work

- **Kind:** build
- **Goal:** `node .github/skills/pull-work/scripts/branch.mjs cut <slug> <PNN>` puts `HEAD` on the `Working Branch` for the Phase (creating `workflow/<slug>-p<NN>` off clean `main` only when none matches), and `work-planner` runs it before a mode writes or commits Phase work.
- **Depends on:** S04
- **Tier:** senior - adds the only branch-creating command
- **Review:** required - test literal in product code
- **Scenarios:**
  - R133-12: Given clean `main` and no `workflow/*` branch, when `branch.mjs cut calc P01` runs, then it exits 0 with stdout exactly `Working Branch: workflow/calc-p01`, `HEAD` is `workflow/calc-p01`, `main` is at its prior commit, and `git worktree list` prints 1 line.
  - R133-13: Given `main` with an uncommitted edit to `src/app.mjs`, when `branch.mjs cut calc P01` runs, then it exits 3 with stdout exactly `Uncommitted changes stop /work-planner:`, `- src/: app.mjs`, `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /work-planner.`; no `workflow/*` branch exists, `git stash list` is empty, and `src/app.mjs` is unchanged (failure).
  - R133-14: Given `HEAD` on `workflow/tax-p01`, when `branch.mjs cut calc P01` runs, then stdout is `Working Branch: workflow/tax-p01` and no branch is created.
  - R133-15: Given clean `main` and `workflow/calc-p02`, when `branch.mjs cut calc P03` runs, then stdout is `Working Branch: workflow/calc-p02` and `HEAD` is `workflow/calc-p02`; given `workflow/calc-p01` and `workflow/calc-p02`, then it exits 3 with stdout starting `Ambiguous Working Branches for calc:` and `HEAD` stays `main` (failure).
  - R133-16: Given `branch.mjs cut calc 11`, `branch.mjs cut Calc P01`, or `branch.mjs merge`, when run, then it exits 2 with stderr exactly `usage: node branch.mjs <cut <slug> <PNN>|head <command>>` and nothing changes (failure).
  - R133-17: Given `.github/skills/work-planner/SKILL.md`, then one line contains `branch.mjs cut <slug> <PNN>`, `exit 3`, `Reconcile`, `Carry-forward`, and `baseline halt`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p11-s05.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/branch.mjs`; edit `.github/skills/work-planner/SKILL.md`
- **Patterns:** `.github/skills/pull-work/scripts/route.mjs:341 - top-level try/catch that prints Stop lines and sets the exit code`
- **Decisions:**
  - The CLI block runs only when `branch.mjs` is the main module (`process.argv[1]` resolves to `fileURLToPath(import.meta.url)`), so `route.mjs` can import it. `<slug>` matches `^[a-z0-9][a-z0-9-]*$`; `<PNN>` matches `^P\d{2}$`; anything else is exit 2 with the usage line.
  - `cut`: `checkHead('work-planner', slug)`; on a branch other than `main`, print that branch. On `main`: `resumeFromMain('work-planner', slug)`; a returned name is printed. With 0 candidates: `changedPaths()` non-empty -> `BranchStop` with the R133-13 lines; else `git switch -c workflow/<slug>-p<NN> main` (NN = `PNN` digits) and print it. `BranchStop` -> its lines on stdout, exit 3.
  - `work-planner/SKILL.md` gains, after `## Preflight`, a `## Working Branch` section whose line reads: Before Plan, Defect, a Reconcile that adds or revises Phase work, Setup Build, Phase Review, or Revise writes or commits a file, run `node .github/skills/pull-work/scripts/branch.mjs cut <slug> <PNN>` with the Phase it starts or changes; exit 3 prints its stdout and stops with no change; a Reconcile with no new work, a Carry-forward that adds no Phase, a cross-plan baseline halt, and read-only stops stay on `main`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; spell the agent-instructions file name; run `git stash` or `git worktree`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R133-12 to R133-17; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S06 - behavior-spec commits on the checked-out branch

- **Kind:** build
- **Goal:** `node .github/skills/pull-work/scripts/branch.mjs head behavior-spec` names the checked-out branch or stops on a detached `HEAD`, and `behavior-spec` runs it before writing and never creates, switches, or merges branches.
- **Depends on:** S05
- **Tier:** junior - mirrors the `cut` CLI branch and `checkHead` from S05
- **Review:** required - test literal in product code
- **Scenarios:**
  - R136-01: Given detached `HEAD`, when `branch.mjs head behavior-spec` runs, then it exits 3 with stdout exactly `Detached HEAD stops /behavior-spec: switch to main or a Working Branch and rerun.` and `git status --porcelain` is unchanged (failure).
  - R136-02: Given `HEAD` on `workflow/calc-p02` while `main` has moved ahead, when `branch.mjs head behavior-spec` runs, then it exits 0 with stdout exactly `Branch: workflow/calc-p02`, and `HEAD` and `main` are unchanged.
  - R136-03: Given `.github/skills/behavior-spec/SKILL.md`, then one line contains `branch.mjs head behavior-spec` and `exit 3`, and the file contains none of `git switch`, `git checkout`, `git merge`, `branch.mjs cut`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p11-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/branch.mjs`; edit `.github/skills/behavior-spec/SKILL.md`
- **Patterns:** `.github/skills/pull-work/scripts/branch.mjs - the cut CLI branch (written by S05)`; `.github/skills/behavior-spec/SKILL.md:125 - the commit line`
- **Decisions:**
  - `head <command>`: `<command>` matches the slug pattern, else usage exit 2. It checks only detachment (`git symbolic-ref -q --short HEAD`), with the line `Detached HEAD stops /<command>: switch to main or a Working Branch and rerun.`; it does not check `main` or a merge. Exit 0 prints `Branch: <name>`.
  - `behavior-spec/SKILL.md` gains, just before its commit line, one line: Before writing the spec, run `node .github/skills/pull-work/scripts/branch.mjs head behavior-spec`; exit 3 prints its stdout and stops with nothing written; the spec commits on that branch, and `behavior-spec` never creates, switches, or merges a branch.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change `checkHead`'s behavior for `route.mjs`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R136-01, R136-02, R136-03; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S07 - Skills report branch notes and the merge-conflict handoff

- **Kind:** build
- **Goal:** `pull-work` and `work-planner` put `route.mjs`'s stderr branch notes in the brief, and each Clean handoff line names the unresolved `main` merge conflict as an allowed dirty stop.
- **Depends on:** S05
- **Tier:** junior - text edits to existing sections
- **Review:** required - test literal in product code
- **Scenarios:**
  - R93-12: Given `.github/skills/pull-work/SKILL.md`, then one line contains `route.mjs`, `stderr`, `Switched to Working Branch`, `Merged main into`, and `brief`.
  - R94-22: Given `.github/skills/work-planner/SKILL.md`, then one line contains `route.mjs`, `stderr`, `Switched to Working Branch`, `Merged main into`, and `brief`.
  - Q-clean-handoff-merge-conflict: Given `pull-work/SKILL.md` and `work-planner/SKILL.md`, then each has a line containing `Clean handoff`, `git status --porcelain`, and `merge conflict`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p11-s07.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`; edit `.github/skills/work-planner/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:19 - Preflight section`; `.github/skills/pull-work/SKILL.md:54 - Clean handoff line`
- **Decisions:**
  - Each Preflight section gains one line: on any exit, `route.mjs` may print `Switched to Working Branch <branch>.` and `Merged main into <branch> (<sha>).` on stderr; copy those lines into the brief.
  - Each existing Clean handoff line keeps its current text and adds: or while a stop leaves an unresolved `main` merge conflict in progress (R134).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; remove any marker an existing line holds
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R93-12, R94-22, Q-clean-handoff-merge-conflict; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts
