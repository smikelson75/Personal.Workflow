# P34 - The mutation step keeps other sessions' work; runner prefix and case-tag fixes

- **Outcome:** the mutation step never deletes or reverts a path its own fix rounds did not change, and names each path that changed during a gate run; a `Done when` command with a double-quoted `--test` gets TAP and keeps `--test`, a script that takes its own `--test` is left alone, and an autonomous regression edit is not refused because its fixture text holds a bracketed ID.
- **Covers:** R126, R127, R128 (paths left in place), Q-clean-handoff (mutation-step exception), R152, R150, R147 (defect fixes)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; tests run from the Project Repo root.
  - `gate-core.mjs` and `oracle-edit-core.mjs` stay pure: no argv, environment, file, network, process, stdout, stderr, or exit status (R164, R168). Their unit suites start no process and touch no file.
  - Every existing unit, CLI, and acceptance test passes unchanged, except locked `[R126-10]`, which S03 retires.
  - `mutation-run.mjs` imports only `mutation-contract.mjs`, `mutation-result-core.mjs`, `gate-core.mjs`, and Node built-ins: a locked `home-repo-workflow` fixture copies exactly these four files.
  - `.github/` files never spell a mutation tool name.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R152-22]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:** none
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-34.md R152-22 R152-23 R152-24 R150-21 R147-25 R147-26 R126-18 R126-19 R126-20 R127-20 R127-21 R127-22 R128-21 R128-22 R127-23 R127-24 R127-25 R127-26 R127-27`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - The Node runner prefix reads quoted options, flags, and `--`

- **Kind:** build
- **Goal:** Defect: `gate-core.mjs` `prefixOf` gives `node --no-warnings "--test" a.mjs` no TAP reporter (R152) and reads `node --no-warnings run.mjs --test` as a Node runner.
- **Depends on:** none
- **Tier:** junior - one function in one pure module, every rule pinned
- **Scenarios:**
  - R152-22: Given `node "--test" a.mjs`, `node --no-warnings "--test" a.mjs`, and `node "--no-warnings" "--test" a.mjs`, when `done-when.mjs tap <command>` runs, then each prints the same command with ` --test-reporter=tap` right after `"--test"`.
  - R152-23: Given `node --no-warnings run.mjs --test`, `node --enable-source-maps ./run.mjs --test a.mjs`, and `node --import ./hook.mjs --no-warnings run.mjs --test`, when `tap` runs, then each prints the command unchanged (failure).
  - R152-24: Given `node -- --test a.mjs`, `node -- "--test" a.mjs`, and `node --no-warnings -- --test a.mjs`, when `tap` runs, then each prints the command unchanged (failure).
  - R150-21: Given the Gate suite `node --no-warnings "--test" "tests/**/*.test.mjs"`, when `done-when.mjs mutation calc P05 tests/unit/a.test.mjs` runs, then it prints `node --no-warnings "--test" --test-reporter=tap tests/unit/a.test.mjs`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p34-s01.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs:9 - an option list constant`; `tests/unit/gate-core.test.mjs:162 - a unit case that loops over options`
- **Decisions:**
  - All changes are in `prefixOf` and one new constant; no export changes. They apply only when `tokens[0]` is a Node program; every other runner keeps today's behavior.
  - A token whose `text` starts with `-` is an option and never ends the prefix, quoted or not.
  - After a token whose `text` is `--`, the next token always ends the prefix; `--` itself stays in it.
  - Before `--test`, a path-like token after an option written without `=` is still that option's value, unless the option is a flag that takes no value. Then the token is the script and ends the prefix.
  - A flag that takes no value is any option starting `--no-`, or one in the new constant `NODE_FLAG_OPTIONS`: `--enable-source-maps`, `--expose-gc`, `--inspect`, `--inspect-brk`, `--inspect-wait`, `--watch`, `--watch-preserve-output`, `--preserve-symlinks`, `--preserve-symlinks-main`, `--throw-deprecation`, `--pending-deprecation`, `--trace-deprecation`, `--trace-warnings`, `--trace-uncaught`, `--trace-exit`, `--permission`, `--cpu-prof`, `--heap-prof`, `--experimental-strip-types`, `--experimental-transform-types`, `--experimental-vm-modules`, `--experimental-test-coverage`, `--experimental-test-module-mocks`, `--test-only`, `--test-force-exit`, `--test-update-snapshots`.
  - An option in neither list keeps today's rule: before `--test`, the next path-like token is its value.
  - The unit suite covers each rule and loops over every `NODE_FLAG_OPTIONS` name, so removing any name fails a test.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change or remove an existing unit test; edit `done-when.mjs`; add dependencies; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R152-2[234]|R150-21" ".github/tools/workflow-core/tests/acceptance/p34-s01.test.mjs"` exits 0 and `node --test --test-reporter=tap tests/unit/gate-core.test.mjs` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 4 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - Only a case title carries a new case tag

- **Kind:** build
- **Goal:** Defect: `oracle-edit.mjs check` reads a bracketed ID inside fixture text as a new case tag.
- **Depends on:** none
- **Tier:** junior - one loop in one pure function, the pattern is pinned
- **Scenarios:**
  - R147-25: Given a regression Card with `Adds` R3-05 and a new `[R3-05]` case, when, one at a time, the case also holds a string with `[R9-01]` in its middle, a string that is itself `test('[R9-01] totals', ...)`, an assigned string starting `[R9-01]`, an `assert.equal` or `out.includes` argument starting `[R9-01]`, or a comment naming `[R9-01]`, then `oracle-edit.mjs check` exits 0 with `Oracle edit check: pass (regression)`.
  - R147-26: Given the same Card, when an added line opens a case titled `[R9-01] totals` as `test('...`, `it("...`, `await t.test(` with a template literal, or `[Fact(DisplayName = "...`, then `check` exits 1 with only `<path>:3 new case tag R9-01 is not in Adds` (failure). This guard passes before the change and must keep passing.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p34-s02.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/oracle-edit-core.mjs`; edit `tests/unit/oracle-edit.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/oracle-edit-core.mjs:5 - the tag pattern constant`; `tests/unit/oracle-edit.test.mjs:185 - a findMisses unit case`
- **Decisions:**
  - Only the added-line branch of `findMisses` (regression scope) and one new pattern constant change.
  - The `new case tag <ID> is not in Adds` miss fires only for an ID that opens a case title: from the start of the line, text with no quote character (`'`, `"`, or a backtick) and no `(`; then one `(`; optional spaces; optionally a name, `=`, and spaces around it; one quote character; then `[<ID>]` at once. `<ID>` keeps the form `TAG` accepts. A line gives at most one such miss.
  - An `Adds` ID still counts as having its case when `[<ID>]` appears anywhere on an added line, as today. Fixture Repair separately runs each `Adds` test and needs it to fail.
  - Accepted limits: a title on its own line below `test(` is not checked for a tag outside `Adds`, and a template literal's inner line that starts with `test('[<ID>]` is still reported.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `tests/cli/**`, or `oracle-edit.mjs`; change or remove an existing unit test; add dependencies; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R147-2[56]" ".github/tools/workflow-core/tests/acceptance/p34-s02.test.mjs"` exits 0 and `node --test --test-reporter=tap tests/unit/oracle-edit.test.mjs tests/cli/oracle-edit-cli.test.mjs` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 2 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - Retire locked R126-10, which demands the old revert

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Locked `[R126-10]` is removed, because it asserts that `mutation-run.mjs` reverts paths that appear during a gate run and R126 now forbids that; S04's R126-18 covers the same fixture fault with the new outcome.
- **Depends on:** none
- **Tier:** main - test-fix diff written at Phase Review; never dispatched
- **Restores:** R126-10 - retired, replaced by R126-18
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s08.test.mjs`
- **Files:** none
- **Decisions:** the whole `[R126-10]` test is deleted; every other line of the file stays byte-identical
- **Do not:** change any other test, fixture, or file
- **Done when:** `node --test --test-reporter=tap ".github/tools/workflow-core/tests/acceptance/p09-s08.test.mjs"` exits 0
- **Stop and report if:** another locked test asserts that a path that appeared during a gate run is reverted

## S04 - A gate run's changed paths stay in place and are named

- **Kind:** build
- **Goal:** `mutation-run.mjs` reverts nothing: a path that appears during a gate run stops the Gate, is printed by name, and keeps its content and git state.
- **Depends on:** S03
- **Tier:** junior - removes one function and adds one pinned line list
- **Scenarios:**
  - R126-18: Given a clean tree, when the gate script exits 0 while the tracked `README.md` is edited and `notes.md` is created, then `mutation-run.mjs calc P01` exits 1 and prints exactly the `run changed the working tree` breach line, `Changed during the mutation run: README.md`, the same for `notes.md`, the `If another session ...` line, and the `Continue:` line, and both files keep the new content (failure).
  - R126-19: Given a nested Git repository `.worktrees/fix/` with a commit is created during the run, then it prints one `Changed during the mutation run: .worktrees/fix/` line, and the folder's file and commit are unchanged (failure).
  - R126-20: Given the gate script exits 3 after a staged rename `old.txt` -> `new.txt`, then the cause is `exit code 3`, both paths are named in path order, and the rename stays staged (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p34-s04.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`; edit `.github/skills/pull-work/scripts/mutation-result-core.mjs`; edit `tests/unit/mutation-result-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:115 - breachStop builds the stop lines`; `.github/skills/pull-work/scripts/mutation-result-core.mjs:5 - a pure exported function`
- **Decisions:**
  - `mutation-result-core.mjs` exports `changedLines(paths, slug)`: `[]` for no paths; else one `Changed during the mutation run: <path>` per path in ascending order (default string sort, input array not changed), then `If another session made these changes, commit or move them, then rerun /pull-work <slug>.`. The unit suite covers no paths, sorting, and the last line.
  - `mutation-run.mjs` drops `revertPath`, its call, and the `rmSync` import. `added` is computed as today, from `changedEntries()` before and after the run.
  - Every breach stop thrown after the run prints `changedLines(added, slug)` after the `Log:` line and before the `Continue:` line. The order of the breach checks does not change, so an earlier breach keeps its own cause.
  - A nested repository already comes from `git status` as one path ending in `/`; print it as it is.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or `mutation-round.mjs`; delete or restore any path; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R126-18|R126-19|R126-20" ".github/tools/workflow-core/tests/acceptance/p34-s04.test.mjs"` exits 0 and `node --test --test-reporter=tap tests/unit/mutation-result-core.test.mjs` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 3 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - Fix rounds revert only what they changed

- **Kind:** build
- **Goal:** Every revert that ends the mutation step restores only the fix rounds' own paths, no nested repository is ever deleted, and `/pull-work` leaves the named paths alone.
- **Depends on:** S04
- **Tier:** senior - replaces the destructive revert behind four stop paths
- **Scenarios:**
  - R127-20: Given round 1 left an edit in `tests/unit/total.test.mjs`, when `notes.md` is created during the rerun, then `mutation-round.mjs check` exits 1, the unit suite, `plan.md`, and the phase file equal HEAD, `git status --porcelain` is exactly `?? notes.md`, and the last 3 lines are the `Changed`, `If another session`, and `Continue:` lines (failure).
  - R127-21: Given `notes.md` and a nested repository `.worktrees/fix/` exist before `open`, when the first gate run exits 1, then both are unchanged and no `Changed during the mutation run:` line prints (failure).
  - R127-22: Given `pull-work` `SKILL.md`, then Gate step 4, the fix-round `- Exit 1:` line, and the `Clean handoff:` line each hold the marker `` `Changed during the mutation run:` ``.
  - R128-21: Given round 3's rerun passed, when `notes.md` and `.worktrees/fix/` appear before `verdict reject`, then it exits 5, the unit suite equals HEAD, and both new paths are unchanged (failure).
  - R128-22: Given a fix Card edited `src/total.mjs` while a nested repository appeared, with a commit or with none, when `check` runs, then round 1 fails naming `src/total.mjs`, that file is restored, and the nested repository is unchanged (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p34-s05.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`; edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round.mjs:76 - revertAll, the function to replace`; `.github/skills/pull-work/scripts/mutation-round.mjs:311 - matchesFiles, the Files matcher`
- **Decisions:**
  - `revertAll` is replaced by a revert that takes this run's `{ file, planFile, mine }`. It restores to HEAD, with today's restore and remove commands, only changed paths that are: the `Plan`'s `plan.md` or the active phase file when `mine` is not empty; the `Waiver File`; or a match by `matchesFiles` for the `Files` of any Card in `mine`. Every other path is skipped.
  - All four callers use it: the `open` exit 1 stop, the `check` breach stop, the malformed `Waiver File` stop in `persistWaivers`, and exhaustion. Exhaustion does not restore `plan.md` or the phase file, as today.
  - A changed path ending in `/` is a nested repository or worktree folder: no revert touches it.
  - `roundBase` leaves nested repository folders out of its `git add -A` with one `:(exclude,literal)<path without the last />` pathspec each, so they are in no round's diff. Without this, a nested repository with no commit makes `git add -A` fail and hides every other change.
  - `restoreTo` keeps its behavior: a failed Card's own changed files still go back to the `Round base`.
  - `SKILL.md` Gate step 4 and the fix-round `- Exit 1:` line each gain: paths named by `Changed during the mutation run:` (in backticks) stay in place; never revert, stage, move, or commit them. The `- Exit 1:` line keeps saying that the script already reverted every round change. The `Clean handoff:` line gains the exception for those paths and for any path the mutation step's rounds did not change (R126, R127). No other rule changes.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or `mutation-run.mjs`; delete a folder recursively in the new revert; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R127-2[012]|R128-2[12]" ".github/tools/workflow-core/tests/acceptance/p34-s05.test.mjs"` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 5 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - Kill P34 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `cb3c1f8649ab23c9fe939f73ff96f5af8d98294b`
- **Targets:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:70:MethodExpression` - `.github/skills/pull-work/scripts/gate-core.mjs:70` MethodExpression -> `text.endsWith('-')`
  - `.github/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - `.github/skills/pull-work/scripts/gate-core.mjs:85` EqualityOperator -> `index > testAt`
  - `.github/skills/pull-work/scripts/gate-core.mjs:128:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:128` ArrowFunction -> `() => undefined`
  - `.github/skills/pull-work/scripts/gate-core.mjs:182:Regex#3` - `.github/skills/pull-work/scripts/gate-core.mjs:182` Regex -> `/^- \*\*Done when:\*\* (.*)/s`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108` ArrayDeclaration -> `["Stryker was here"]`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:ConditionalExpression` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:EqualityOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196` EqualityOperator -> `j + 1 <= sorted.length`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:ArithmeticOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196` ArithmeticOperator -> `j - 1`
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /[^'"`(]*\(\s*(?:\w+\s*=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex#3` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /^[^'"`(]*\(\S*(?:\w+\s*=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex#5` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /^[^'"`(]*\(\s*(?:\W+\s*=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex#18` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /^[^'"`(]*\(\s*(?:\w\s*=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex#8` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /^[^'"`(]*\(\s*(?:\w+\s*=\s)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex#6` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /^[^'"`(]*\(\s*(?:\w+\S*=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex#17` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /^[^'"`(]*\(\s*(?:\w+\s=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex#7` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /^[^'"`(]*\(\s*(?:\w+\s*=\S*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-]+)\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex#14` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /^[^'"`(]*\(\s*(?:\w+\s*=\s*)?['"`]\[(R\d-\d+|Q-[a-z0-9-]+)\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex#12` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /^[^'"`(]*\(\s*(?:\w+\s*=\s*)?['"`]\[(R\d+-\d+|Q-[a-z0-9-])\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7:Regex#11` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:7` Regex -> `` /^[^'"`(]*\(\s*(?:\w+\s*=\s*)?['"`]\[(R\d+-\d+|Q-[^a-z0-9-]+)\]/ ``
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:93:ConditionalExpression#2` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:93` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:99:EqualityOperator#2` - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:99` EqualityOperator -> `a.path <= b.path`
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - at index === testAt the token is --test, so endsPrefix returns before isValue is called; with testAt = -1 both comparisons hold for every index >= 1.
  - `.github/skills/pull-work/scripts/gate-core.mjs:128:ArrowFunction` - the default isDir result is used only as a condition in scopeSegment, where undefined and false behave the same.
  - `.github/skills/pull-work/scripts/gate-core.mjs:182:Regex#3` - with the s flag and no m flag, the greedy (.*) always reaches the end of the string.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - for line < 1 the source is undefined, waiverBreach rejects it, and the result is still null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - for line > lines.length the source is undefined, waiverBreach rejects it, and the result is still null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2` - the added string is always filtered out; 200000 random inputs gave 0 differences.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:ConditionalExpression` - past the end sorted[j + 1] is undefined, which never equals sorted[j] + 1.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:EqualityOperator` - the one extra check reads undefined and stops at the same j.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:ArithmeticOperator` - the looser bound changes nothing, because the element comparison stops at the last element.
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:93:ConditionalExpression#2` - tagged is read only through adds.filter, so extra IDs have no effect.
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:99:EqualityOperator#2` - a.path < b.path is evaluated only when the paths differ.
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - at index === testAt the token is --test, which returns false on the startsWith('-') check before isValue runs; with no --test, both comparisons are true for every index >= 1.
  - `.github/skills/pull-work/scripts/gate-core.mjs:128:ArrowFunction` - the default isDir result is only tested for truthiness, and undefined and false are both falsy.
  - `.github/skills/pull-work/scripts/gate-core.mjs:182:Regex#3` - with the s flag, the greedy (.*) always reaches the end of the string, so $ changes nothing.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - for a line below 1 the source is undefined, so waiverBreach rejects it and the result is still null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - for a line past the end the source is undefined, so waiverBreach rejects it and the result is still null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2` - the extra string only joins the set for a new key, and the n <= copies filter always removes it before output.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:ConditionalExpression` - past the end sorted[j + 1] is undefined, which never equals sorted[j] + 1, so the loop stops at the same j.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:EqualityOperator` - the one extra iteration check reads undefined, which never equals sorted[j] + 1.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:ArithmeticOperator` - j - 1 < sorted.length only loosens the bound, and the element comparison still stops the loop at the last element.
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:93:ConditionalExpression#2` - tagged is only queried with IDs from adds, so extra IDs in it have no effect.
  - `.github/skills/pull-work/scripts/oracle-edit-core.mjs:99:EqualityOperator#2` - a.path < b.path is only reached when the paths differ, where <= gives the same result.
- **Files:** edit `tests/unit/gate-core.test.mjs`; edit `tests/unit/mutation-result-core.test.mjs`; edit `tests/unit/oracle-edit.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/gate-core.test.mjs tests/unit/mutation-result-core.test.mjs tests/unit/oracle-edit.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2`, `.github/skills/pull-work/scripts/gate-core.mjs:128:ArrowFunction`, `.github/skills/pull-work/scripts/gate-core.mjs:182:Regex#3`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:ConditionalExpression`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:EqualityOperator`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:196:ArithmeticOperator`, `.github/skills/pull-work/scripts/oracle-edit-core.mjs:93:ConditionalExpression#2`, `.github/skills/pull-work/scripts/oracle-edit-core.mjs:99:EqualityOperator#2`
- **Rerun summary:** Mutation: stryker-node-esm - 3 files, 1059 killed, 11 survived, 0 no coverage, score 99.0%
- **Rerun log:** `reports/mutation/stryker.log`

## S07 - Review round 1 fix: the Waiver File is reverted only after a fix round

- **Kind:** fix
- **Goal:** `open`'s exit 1 stop leaves a Waiver File that no fix round touched (R126, R127).
- **Depends on:** S10
- **Tier:** junior - one condition in one function
- **Restores:** review - M1: `revertRounds` restores or deletes the Waiver File even when `mine` is empty
- **Pre-fix:** 157d2bd5148027c777134e4efaad64870cf57544
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** none
- **Decisions:** in `revertRounds`, the `mine.length > 0` condition that guards `plan.md` and the phase file also guards the `Waiver File`. The spec decides over the S05 Decision that listed it without a condition.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; add dependencies; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - Review round 1 fix: a path from git status reaches git as a literal pathspec

- **Kind:** fix
- **Goal:** A revert of a path holding `[...]` leaves every other tracked file as it was (R127).
- **Depends on:** S07, S11
- **Tier:** junior - the same pathspec prefix at each destructive git call
- **Restores:** review - M2: a git status path goes to a destructive git command as a glob pathspec
- **Pre-fix:** 157d2bd5148027c777134e4efaad64870cf57544
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`; edit `.github/skills/pull-work/scripts/card-check.mjs`; edit `.github/tools/skill-review/src/fix-commit.mjs`
- **Patterns:** none
- **Decisions:** prefix `:(literal)` to each path passed to `git restore`, `git rm --cached`, `git reset`, and `git checkout` in `revertRounds` and `restoreTo` (mutation-round.mjs), `revertPath` (card-check.mjs), and `restore` (fix-commit.mjs). Do not set `--literal-pathspecs` or `GIT_LITERAL_PATHSPECS`: they turn off the `:(exclude,literal)` magic in `roundBase`. Paths used for file system calls keep no prefix.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; add dependencies; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - Review round 1 fix: the post-commit revert rule keeps paths the rounds did not change

- **Kind:** fix
- **Goal:** `/pull-work` never reverts, after a transition's commits, a path the mutation step left in place (R126, R127).
- **Depends on:** S12
- **Tier:** junior - one sentence in one paragraph
- **Restores:** review - M3: the post-commit rule in `SKILL.md` lacks the mutation-step exception
- **Pre-fix:** 157d2bd5148027c777134e4efaad64870cf57544
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:60 - the Clean handoff exception`
- **Decisions:** the paragraph that starts "Once a transition's commits are done" gains the exception: paths named by `Changed during the mutation run:` (in backticks), and any path the mutation step's rounds did not change, stay in place; never revert them and set no slice `blocked` for them. No other rule changes.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S10 - Regression cases for S07

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R127-23
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p34-s05.test.mjs`
- **Goal:** M1: `revertRounds` reverts the Waiver File with no fix round. Failing input: clean tree at `gate P01`; during the first gate run, which exits 0 with `files: []`, the gate script creates `.workflow/mutation-waivers.json`. Expected: `open` exits 1, prints `Changed during the mutation run: .workflow/mutation-waivers.json`, and the file still exists with its content.
- **Verdict:** approve

## S11 - Regression cases for S08

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R127-24
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p34-s05.test.mjs`
- **Goal:** M2: a path holding `[...]` also reverts other files that match it. Failing input: a round 1 Card with `Files` `tests/[id]/page.test.mjs` holding an uncommitted edit, plus an uncommitted edit in tracked `tests/d/page.test.mjs`; a breach on the rerun (`check` exit 1). Expected: `tests/[id]/page.test.mjs` equals HEAD and `tests/d/page.test.mjs` keeps its edit.
- **Verdict:** approve

## S12 - Regression cases for S09

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R127-25
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p34-s05.test.mjs`
- **Goal:** M3: the post-commit rule lacks the mutation-step exception. Expected: in pull-work `SKILL.md`, the paragraph that starts "Once a transition's commits are done" holds the marker `Changed during the mutation run:` in backticks and the exception for paths the mutation step's rounds did not change.
- **Verdict:** approve

## S13 - Review round 2 fix: the mutation-step exception names only paths the step leaves in place

- **Kind:** fix
- **Goal:** A slice's write outside its `Files` is still reverted and the slice still set `blocked` (R126, R127).
- **Depends on:** S14
- **Tier:** junior - one phrase on two lines
- **Restores:** review - M1: `SKILL.md` excepts any path the mutation step's rounds did not change, which covers every stray write when no round ran
- **Pre-fix:** b94829d5dc88eeaa789baa0163db2b5901febf93
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** none
- **Decisions:** on the line holding "Once a transition's commits are done" and on the `Clean handoff:` line, replace "any path the mutation step's rounds did not change" with "any path the mutation step leaves in place because its rounds did not change it" (the spec's wording). Change nothing else.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S14 - Regression cases for S13

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R127-26, R127-27
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p34-s05.test.mjs`
- **Goal:** M1: the exception is wider than the spec allows. R127-26: the `SKILL.md` line holding "Once a transition's commits are done" says "any path the mutation step's rounds did not change" with no "leaves in place" wording; expected: that exception names paths the mutation step leaves in place. R127-27: the same expectation for the line starting `Clean handoff: `.
- **Verdict:** approve
