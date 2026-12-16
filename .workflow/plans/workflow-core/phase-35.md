# P35 - Reverts keep nested Git repositories

- **Outcome:** no Card revert and no mutation revert ever deletes a nested Git repository or its commits. A Card whose revert leaves one in place is blocked at once, and the brief names the folder.
- **Covers:** R96, R99 (nested repository), Q-clean-handoff (nested repository exception), R127 (defect fix)
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; tests run from the Project Repo root.
  - `gate-core.mjs` stays pure: no argv, environment, file, network, process, stdout, stderr, or exit status. Its unit suite starts no process and touches no file.
  - Every existing unit, CLI, and acceptance test passes unchanged.
  - A path from `git status` reaches git as `:(literal)<path>`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R99-20]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R96, R99: that `/pull-work` and `/work-planner` dispatch no agent after a leftover folder is agent behavior; R99-26 and R96-06 check the skill lines that order it.
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-35.md R99-20 R99-21 R99-22 R99-23 R99-24 R99-25 R99-26 R99-27 R96-06 R127-28 R127-29 R127-30 R99-28 R99-29 R99-30 R127-31`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - The Card revert leaves nested Git repositories in place

- **Kind:** build
- **Goal:** `card-check.mjs --revert` never deletes or changes a nested Git repository, still reverts every other changed path, and names each repository it left.
- **Depends on:** none
- **Tier:** junior - one script and one pure function, every rule and command pinned
- **Scenarios:**
  - R99-20: Given S01 edited `src/a.mjs` and created `a-new.txt`, `zz.txt`, and a nested repository `nested/fix/` with a commit, when `card-check.mjs demo S01 --revert` runs, then it exits 1, prints the three `reverted:` lines and then `Left in place: nested/fix/`, the three paths equal HEAD, and the repository and its commit are unchanged (failure).
  - R99-21: Given the tracked `src/a.mjs` was deleted and a nested repository stands at `src/a.mjs/` or at `src/a.mjs/deep/`, when `--revert` runs, then it exits 1, the repository and its commit still exist, its `Left in place:` line prints, and no `reverted: src/a.mjs` line prints (failure).
  - R99-22: Given `nested/fix/` was staged with `git add`, when `--revert` runs, then `git status --porcelain` is `?? nested/` and the repository and its commit are unchanged (failure).
  - R99-23: Given a worktree folder `wt/` and a `git init` folder `src/lib/` with no commit inside S01's `Files`, when `--revert` runs, then both stay and are named in ascending path order (failure).
  - R99-24: Given a nested repository inside running Card S02's `Files`, an ignored one, and a `.git` added to the tracked folder `src/`, when `--revert` runs for S01, then it exits 0 with only `reverted: src/a.mjs`, and all three `.git` folders still exist. This guard passes before the change and must keep passing.
  - R99-25: Given a submodule `sub` recorded in HEAD whose new commit is staged, when `--revert` runs, then its staged entry equals HEAD, its folder keeps the new commit, and `Left in place: sub/` prints (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p35-s01.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/card-check.mjs`; edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:136 - revertPath, the function to guard`; `.github/skills/pull-work/scripts/gate-core.mjs:228 - a small pure export`
- **Decisions:**
  - `gate-core.mjs` exports `touchesNested(path, nested)`: true when, after trailing `/` are dropped from both, `path` equals an entry of `nested`, lies under one, or is a folder above one. `src/ab` does not touch `src/a`. The unit suite covers each case, an empty list, and trailing slashes.
  - A changed path is a nested repository when it ends in `/` in `git status`, or when `<path>/.git` exists (file or folder). The list is built from all changed paths, rename sources included, once, before any revert.
  - In `--revert`, a non-ignored nested repository gets only `git reset -q HEAD -- :(literal)<path without the last />`. It is never passed to `git restore --worktree`, `git rm`, `git mv`, or `rmSync`, and prints `Left in place: <path>/`, not `reverted:`.
  - Any other non-ignored path for which `touchesNested` is true gets the same `git reset` and no line. Ignored paths (the plan folder, another running Card's `Files`) are skipped as today and get no line.
  - Output: the sorted `reverted:` lines, then the sorted `Left in place:` lines. Exit 1 when at least one `Left in place:` line prints, else 0. Update the header comment.
  - Check mode does not change.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or `mutation-round.mjs`; delete a folder recursively; change or remove an existing unit test; add dependencies; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R99-2[0-5]" ".github/tools/workflow-core/tests/acceptance/p35-s01.test.mjs"` exits 0 and `node --test --test-reporter=tap tests/unit/gate-core.test.mjs` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 7 target tests (R99-21 runs once per location)
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - A leftover nested repository blocks the Card at once

- **Kind:** build
- **Goal:** `/pull-work` and `/work-planner` send a Card whose revert left a nested repository straight to `blocked` and name the folder to the Developer.
- **Depends on:** S01
- **Tier:** junior - two new lines and two extended lines, markers pinned
- **Scenarios:**
  - R99-26: Given `pull-work` `SKILL.md`, then `## Escalation` has one `- Nested repository:` line naming `--revert`, exit 1, the `Left in place:` lines, the `Diagnosis`, the blocked path, no `senior-engineer` escalation, no `phase-lead`, no retry, and the line `Move or delete each folder above before the next run.`
  - R96-06: Given `work-planner` `SKILL.md`, then its Setup Build section has one `- Nested repository:` line with the same markers, plus no tightening and no second dispatch.
  - R99-27: Given both skills, then each `Clean handoff:` line names the `Left in place:` folders as an exception.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p35-s02.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`; edit `.github/skills/work-planner/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:91 - an Escalation line that overrides the ladder for one cause`; `.github/skills/work-planner/SKILL.md:121 - the Setup Build blocked line`
- **Decisions:**
  - Add to `## Escalation` in `pull-work`, right after `- Main stop:`: `` - Nested repository: when any `card-check.mjs <slug> <SNN> --revert` above exits 1, it left nested Git repositories in place and printed one `Left in place: <path>/` line each. This overrides every other line of this section: take the blocked path on this stop, with no `senior-engineer` escalation, no `phase-lead` dispatch, and no retry. Copy the `Left in place:` lines into the `Diagnosis` and the brief, then print `Move or delete each folder above before the next run.` before the `Continue:` line. Never delete, move, stage, or commit such a folder. A stop on the last allowed dispatch still prints its `Stall:` line. ``
  - Add to Setup Build in `work-planner`, right after its `- Blocked:` line, the same rule: `` - Nested repository: when `--revert` exits 1, it left nested Git repositories in place and printed one `Left in place: <path>/` line each. Block the Card on this stop (`- Blocked:`), with no tightening, no second dispatch, no `senior-engineer` escalation, no `phase-lead` dispatch, and no retry. Copy the `Left in place:` lines into the `Diagnosis` and the brief, then print `Move or delete each folder above before the next run.` before the `Continue:` line. Never delete, move, stage, or commit such a folder. ``
  - Append to both `Clean handoff:` lines: `` A nested Git repository named by a `Left in place:` line is also excepted (R99). ``
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any other skill line; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R99-2[67]|R96-06" ".github/tools/workflow-core/tests/acceptance/p35-s02.test.mjs"` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 3 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - A mutation revert never deletes a nested Git repository

- **Kind:** build
- **Goal:** Defect: mutation-round.mjs deletes a nested Git repository, with its commits, during a mutation revert (breaks R127). (1) revertRounds: a nested repository standing where HEAD has a fix Card's tracked file is deleted by git restore, e.g. `verdict <slug> <PNN> reject` at round 3 exits 5 with the repository gone. (2) restoreTo: the same replaced tracked file is deleted when `fail` reverts a round. (3) restoreTo: a new nested repository staged with git add is deleted by the recursive rmSync when `fail` reverts a round. An unstaged new nested repository survives.
- **Depends on:** S01
- **Tier:** senior - guards two destructive reverts behind several stop paths, where a miss loses commits
- **Scenarios:**
  - R127-28: Given round 3 is under review and a nested repository with a commit stands at the fix Card's tracked `tests/unit/total.test.mjs`, or in a folder below that name, when `mutation-round.mjs verdict calc P01 reject` runs, then it exits 5 and the repository and its commit still exist (failure).
  - R127-29: Given round 1 is open and a nested repository stands at `tests/unit/total.test.mjs`, or in a folder below that name, when `fail` runs, then it exits 3 with `Dispatch: S03` and the repository and its commit still exist (failure).
  - R127-30: Given round 1 is open, `src/total.mjs` is edited, and a new nested repository `nested` is staged with `git add`, when `fail` runs, then it exits 3, `src/total.mjs` equals HEAD, and the repository and its commit still exist (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p35-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round.mjs:80 - revertRounds`; `.github/skills/pull-work/scripts/mutation-round.mjs:419 - restoreTo`
- **Decisions:**
  - `touchesNested(path, nested)` comes from `gate-core.mjs` (S01 added it): true when `path` equals a nested repository, lies under one, or is a folder above one.
  - The nested list is built from `changedEntries()` once per revert, before any path is restored: a changed path is nested when it ends in `/` or when `<path>/.git` exists (file or folder).
  - `revertRounds`: for an own path where `touchesNested` is true, only `git reset -q HEAD -- :(literal)<path>` runs. No `git restore --worktree`, `git rm`, or `rmSync` reaches it. A path ending in `/` is still skipped, as today.
  - `restoreTo`: a path where `touchesNested` is true is skipped, worktree and staging area both, because R127 leaves such a path as it is.
  - `rmSync` in `restoreTo` drops `recursive: true`; a path that is a folder is never removed there.
  - Which rounds fail, `roundBase`, exit codes, and printed lines do not change.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `gate-core.mjs`, or `card-check.mjs`; delete a folder recursively; add dependencies; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R127-2[89]|R127-30" ".github/tools/workflow-core/tests/acceptance/p35-s03.test.mjs"` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 3 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - Kill P35 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `e787f135df1a75ee1a4319ae45f8912e6058db92`
- **Targets:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - `.github/skills/pull-work/scripts/gate-core.mjs:85` EqualityOperator -> `index > testAt`
  - `.github/skills/pull-work/scripts/gate-core.mjs:128:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:128` ArrowFunction -> `() => undefined`
  - `.github/skills/pull-work/scripts/gate-core.mjs:182:Regex#3` - `.github/skills/pull-work/scripts/gate-core.mjs:182` Regex -> `/^- \*\*Done when:\*\* (.*)/s`
  - `.github/skills/pull-work/scripts/gate-core.mjs:232:Regex` - `.github/skills/pull-work/scripts/gate-core.mjs:232` Regex -> `/\/$/`
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - the forms differ only at index == testAt, where the token is --test, so endsPrefix returns before isValue runs
  - `.github/skills/pull-work/scripts/gate-core.mjs:128:ArrowFunction` - the default isDir result only feeds a ternary test, so undefined and false give the same output
  - `.github/skills/pull-work/scripts/gate-core.mjs:182:Regex#3` - with the s flag and no m flag, the greedy (.*) always reaches the end of the input
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - the two forms differ only when index equals testAt, and isValue is never reached there because the --test token starts with -, so endsPrefix returns first
  - `.github/skills/pull-work/scripts/gate-core.mjs:128:ArrowFunction` - the default isDir result is only used as a condition, where undefined and false behave the same
  - `.github/skills/pull-work/scripts/gate-core.mjs:182:Regex#3` - with the s flag and no m flag, the greedy (.*) consumes to the end of the string, so the trailing $ changes neither match nor capture
- **Waiver drafts:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - `{"file":".github/skills/pull-work/scripts/gate-core.mjs","mutator":"EqualityOperator","source":"    if (index >= testAt) return NODE_VALUE_OPTIONS.includes(text);","diff":"index > testAt","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2`
  - `.github/skills/pull-work/scripts/gate-core.mjs:128:ArrowFunction` - `{"file":".github/skills/pull-work/scripts/gate-core.mjs","mutator":"ArrowFunction","source":"export function scopeCommand(suite, paths, { review = false, isDir = () => false } = {}) {","diff":"() => undefined","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/gate-core.mjs:128:ArrowFunction`
  - `.github/skills/pull-work/scripts/gate-core.mjs:182:Regex#3` - `{"file":".github/skills/pull-work/scripts/gate-core.mjs","mutator":"Regex","source":"  const found = body.map((line) => /^- \\*\\*Done when:\\*\\* (.*)$/s.exec(line)).find((match) => match !== null);","diff":"/^- \\*\\*Done when:\\*\\* (.*)/s","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/gate-core.mjs:182:Regex#3`
- **Files:** edit `tests/unit/gate-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/gate-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2`, `.github/skills/pull-work/scripts/gate-core.mjs:128:ArrowFunction`, `.github/skills/pull-work/scripts/gate-core.mjs:182:Regex#3`
- **Rerun summary:** Mutation: stryker-node-esm - 1 files, 399 killed, 3 survived, 0 no coverage, score 99.3%
- **Rerun log:** `reports/mutation/stryker.log`

## S05 - Review round 1 fix: post-commit status rule misses the nested-repository exception

- **Kind:** fix
- **Goal:** The post-commit status rule in `## Commits` never reverts a folder named by a `Left in place:` line and never blocks a slice for it.
- **Depends on:** S08
- **Tier:** junior - one skill line
- **Restores:** review - `.github/skills/pull-work/SKILL.md` `## Commits`, the line starting "Moving the lock takes two commits", does not exempt the folders named by `Left in place:` lines, so after the block commit it orders them reverted (R99).
- **Pre-fix:** 63670dda1dc5d8f28a9c60eb237605c60ddb5d86
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Decisions:**
  - On the line starting "Moving the lock takes two commits", name the nested Git repositories that `Left in place:` lines name as paths `git status --porcelain` may list, and as never reverted and never a reason to set a slice `blocked`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any other line; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0

## S06 - Review round 1 fix: folder guard follows symlinks in mutation reverts

- **Kind:** fix
- **Goal:** A mutation revert removes a Card's new symlink that points to a folder, and still never removes a real folder.
- **Depends on:** none
- **Tier:** junior - two guards, rule pinned
- **Restores:** review - `mutation-round.mjs` `restoreTo` and `revertRounds` guard `rmSync` with `isDir`, which uses `statSync`, so a new symlink to a folder is left behind (R128, S03 Decision).
- **Pre-fix:** 63670dda1dc5d8f28a9c60eb237605c60ddb5d86
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Decisions:**
  - Both `rmSync` guards use `lstatSync`: a symlink is removed (the link only, never its target), and a real folder is never removed.
  - `rmSync` stays non-recursive in `restoreTo`.
  - No regression case: creating a directory symlink fails with `EPERM` on the Developer's Windows machine, so a test would be skipped there.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; delete a folder recursively; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0

## S07 - Review round 1 fix: nested-repository matching is case-sensitive

- **Kind:** fix
- **Goal:** On a case-insensitive file system, no revert deletes a nested Git repository that stands under a case variant of a changed path, and each repository prints one `Left in place:` line.
- **Depends on:** S06, S09
- **Tier:** senior - data loss across one pure function and three revert paths
- **Restores:** review - `touchesNested` and the nested lists compare paths case-sensitively, so with `core.ignorecase=true` a repository at or below `src/A.mjs` is not matched to tracked `src/a.mjs`; `git restore` deletes it, and one repository can print two lines (R99, R127).
- **Pre-fix:** 63670dda1dc5d8f28a9c60eb237605c60ddb5d86
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `.github/skills/pull-work/scripts/card-check.mjs`; edit `.github/skills/pull-work/scripts/mutation-round.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Decisions:**
  - `gate-core.mjs` stays pure: `touchesNested` takes an `ignoreCase` flag; the scripts read it from `git config --bool core.ignorecase`.
  - Paths compare case-sensitively when the flag is false, so every other changed path is still reverted on Linux (R99).
  - The nested list is de-duplicated under the same rule. The one `Left in place:` line keeps the folder's on-disk spelling.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; delete a folder recursively; add dependencies; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs" tests/unit/gate-core.test.mjs` exits 0

## S08 - Regression cases for S05

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R99-28
- **Verdict:** approve
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p35-s02.test.mjs`
- **Goal:** The post-commit status rule in `## Commits` does not exempt the folders named by `Left in place:` lines. Failing input (R99-28): the line of `pull-work` `SKILL.md` that starts "Moving the lock takes two commits" does not name the `Left in place:` folders as never reverted and never blocking a slice.

## S09 - Regression cases for S07

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R99-29, R99-30, R127-31
- **Verdict:** approve
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p35-s01.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p35-s03.test.mjs`
- **Goal:** Nested-repository matching is case-sensitive on case-insensitive file systems (R99, R127). Each case uses `core.ignorecase=true` and skips otherwise.
  - R99-29: tracked `src/a.mjs` deleted, `git init src/A.mjs/deep` with one commit; `card-check.mjs demo S01 --revert` prints `reverted: src/a.mjs` and deletes the repository.
  - R99-30: tracked `src/a.mjs` deleted, `git init src/A.mjs` with one commit; `--revert` prints two `Left in place:` lines (`src/A.mjs/`, `src/a.mjs/`) for one repository.
  - R127-31: round 1 open, tracked `tests/unit/total.test.mjs` deleted, `git init tests/unit/TOTAL.test.mjs/deep` with one commit; `mutation-round.mjs fail` exits 3 and deletes the repository.
