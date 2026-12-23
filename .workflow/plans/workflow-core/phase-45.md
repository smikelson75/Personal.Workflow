# P45 - Existing files are formatted in their own commit before Dispatch

- **Outcome:** with a `Lint Config` in the Project Repo, the existing files of a Card are formatted in one commit of their own before its Dispatch, so the Card's own diff and every `Review` diff show only behavior changes. Without a `Lint Config` nothing changes.
- **Covers:** R194, R127, R128 (formatting commit of a mutation fix round), R137 (formatting commits left out of the `Review` diffs), R169 (order of the formatting commit), R199 (no formatting commit without a `Lint Config`)
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; scripts run from the Project Repo root.
  - A `-core.mjs` file is pure: no argv, environment, file, network, process, stdout, stderr, or exit status. Its unit suite starts no process and touches no file.
  - No file under `core/skills/pull-work/`, `core/skills/work-planner/`, or `core/agents/` names a lint or format tool. Synthetic add-ons in tests are named `acme-lint`, for stack `acme-stack`.
  - No file spells the name of the agent-instructions file (locked `[R22-03]`).
  - Without `lint.workflow.json`, and on a branch with no formatting commit, every script prints what it printed before.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R194-03]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R194: that the session formats every Card of a parallel batch before the first Dispatch, and formats between the path checks and the tests, is agent behavior. S04 checks the lines that order it.
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: not applicable - no Card compares paths reported by Git with paths from another source
- **Card Check:** 3 Cards checked (S06, S08, S09); 1 faults fixed (S06); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace workflow-core P45` R194-01 R194-02 R194-03 R194-04 R194-05 R194-06 R194-07 R194-08 R194-09 R194-10 R194-11 R199-06 R194-12 R194-13 R194-14 R194-15 R194-16 R194-17 R194-18 R194-19 R194-20 R194-21 R194-22 R194-23 R194-24 R194-25 R194-26 R194-27 R194-28 R194-29 R194-30 R194-31 R194-32
  - lock: `git diff --exit-code <Tests locked> -- core/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - A Card's existing files are formatted in one commit

- **Kind:** build
- **Goal:** `focused-lint.mjs format <slug> <PNN> <SNN>` formats the existing files of the Card's `Files` and commits exactly the files that changed as `style(<slug>): format files for SNN`.
- **Depends on:** none
- **Tier:** senior - creates the commit step and its undo that the mutation rounds reuse
- **Scenarios:**
  - Base: a repository on `workflow/calc-p04` with `Stack: acme-stack`, `Lint Config` `{"addon": "acme-lint"}`, and a `calc` Plan with ``- Oracle: `tests` ``. Its synthetic lint script covers existing `.mjs` files, reports a line that starts with `var ` as an error, removes trailing spaces on `format`, and records its arguments outside the repository. `phase-04.md` holds `build` Card S02 with `Files: edit src/total.mjs; create src/round.mjs`. `src/total.mjs` and `src/old.mjs` have trailing spaces, and the tree is clean.
  - R194-01: Given the base, when `format calc P04 S02` runs, then it exits 0, `HEAD` is one new commit with the subject `style(calc): format files for S02` that holds only `src/total.mjs`, that file has no trailing spaces, `src/old.mjs` is byte-identical, stdout is exactly `Formatted: S02 - 1 files in <sha>` with the 7-character sha of `HEAD`, and `git status --porcelain` is empty.
  - R194-02: Given the base after one `format calc P04 S02`, when it runs again, then it exits 0 with empty stdout and `HEAD` is unchanged.
  - R194-03: Given S05 with `Files: edit config/app.json; edit docs/use.md`, both with trailing spaces, when `format calc P04 S05` runs, then it exits 0, both files are byte-identical, and `HEAD` is unchanged.
  - R194-04: Given a lint script that on `format` writes `src/total.mjs` and then exits 1 with `cause` `the formatter crashed`, when `format calc P04 S02` runs, then it exits 3, stdout is exactly `Lint stopped: the formatter crashed` and `Continue: run /acme-lint in a fresh Conversation.`, `src/total.mjs` equals `HEAD`, `HEAD` is unchanged, and `git status --porcelain` is empty (failure).
  - R194-05: Given an uncommitted edit of `src/total.mjs`, and separately an untracked `src/round.mjs`, when `format calc P04 S02` runs, then each run exits 0, prints exactly `Formatting skipped: S02 has uncommitted changes in <path>`, starts no lint script, and leaves `HEAD` and the files unchanged.
  - R194-06: Given a staged edit of `src/other.mjs` and an unstaged edit of `phase-04.md`, which S02 does not list, when `format calc P04 S02` runs, then the new commit holds only `src/total.mjs`, `src/other.mjs` is still staged, and `phase-04.md` is still modified and unstaged.
  - R194-07: Given S06 with `Files: edit tests/s06.test.mjs; edit src/total.mjs`, both with trailing spaces, when `format calc P04 S06` runs, then the lint script gets only `src/total.mjs` and `tests/s06.test.mjs` is byte-identical; with `core.ignorecase` `true` and the entries written `Tests/s06.test.mjs` and `Src/total.mjs`, the result is the same. With S09 `Files: edit suites/*.mjs`, where a second Plan `tax` has ``- Oracle: `suites/tax.test.mjs` `` and `suites/tax.test.mjs` and `suites/own.mjs` have trailing spaces, only `suites/own.mjs` is formatted.
  - R194-08: Given a pre-commit hook that prints `no commits today` and rejects, when `format calc P04 S02` runs, then it exits 1, the first stdout line is `Formatting commit failed: S02`, a later line holds `no commits today`, the last line is `Correct the cause above, then rerun /pull-work calc.`, `src/total.mjs` equals `HEAD`, `HEAD` is unchanged, and `git status --porcelain` is empty (failure).
  - R194-09: Given S07 with ``Files: edit `src/` `` and S08 with ``Files: edit `src/*.mjs` ``, when `format` runs for either Card on the base, then the commit holds exactly `src/old.mjs` and `src/total.mjs`.
  - R194-10: Given `lint.workflow.json` `[]` and Card S01 of `Kind` `setup` with `Files: edit src/total.mjs`, when `format calc P04 S01` runs, then it exits 3 and the last line is `Correct or delete lint.workflow.json, then rerun /work-planner calc.`; for `build` Card S02 it names `/pull-work calc` (failure).
  - R194-11: Given `src/total.mjs` with trailing spaces and the line `var x = 1`, when `format calc P04 S02` runs, then it exits 0, the commit is made, `var x = 1` is still in the file, and no stdout line starts with `lint:`.
  - R199-06: Given the base without `lint.workflow.json`, when `format calc P04 S02` runs, then it exits 0 with empty stdout and stderr, and `HEAD` and `src/total.mjs` are unchanged.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p45-s01.test.mjs`
- **Files:** create `core/skills/pull-work/scripts/lint-format.mjs`; edit `core/skills/pull-work/scripts/lint-core.mjs`, `core/skills/pull-work/scripts/lint-run.mjs`, `core/skills/pull-work/scripts/focused-lint.mjs`, `tests/unit/lint-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/lint-run.mjs:1 - process and file work beside the pure lint-core.mjs`; `core/skills/pull-work/scripts/focused-lint.mjs:104 - focused(): argument checks, setup, and the missing-Card stop`; `core/skills/pull-work/scripts/mutation-round.mjs:63 - changedEntries(), reading git status -z with both paths of a rename`; `core/skills/pull-work/scripts/own-tests-core.mjs:55 - oracleEntries()`
- **Decisions:**
  - `lint-core.mjs` stays pure and gains: `formatSubject(slug, id)` -> `style(<slug>): format files for <id>`; `isFormatSubject(subject)` -> true only for a whole subject that matches `^style\([a-z0-9][a-z0-9-]*\): format files for S\d{2,}$`; `matchesEntry(path, entries, ignoreCase)`.
  - `matchesEntry` drops a leading `./` and trailing `/` from each entry, and compares through `foldPath` from `gate-core.mjs`. An entry matches the same path, every path under it as a folder, and, when it holds `*` or `?`, every path that `globRegex` matches.
  - `ignoreCase` is true when `git config --bool core.ignorecase` prints `true`: paths that differ only in letter case are then the same path.
  - `lint-format.mjs` exports `formatCard(root, { slug, id, files, command })` -> `{ code, lines }`. It prints nothing. `command` is `work-planner` or `pull-work`. It works in this order:
    1. `lintSetup(root)` `null`, or no entry in `files`: `{ code: 0, lines: [] }`.
    2. A path of `git status --porcelain -z --untracked-files=all`, both paths of a rename, that matches `files`: code 0 and the one `Formatting skipped:` line, naming the first such path in sorted order. No lint script starts.
    3. The paths are the tracked regular files (`git ls-files -s -z`, modes `100644` and `100755`) that match `files` and do not match the `oracleEntries` of any `.workflow/plans/*/plan.md`, sorted, spelled as Git spells them. No path: `{ code: 0, lines: [] }`.
    4. `runLint(root, 'format', paths)`. When it stopped: restore the paths to `HEAD`, code 3, and the stop lines.
    5. The changed files are `git diff --name-only -z HEAD` limited to the paths. None: `{ code: 0, lines: [] }`. Errors and unformatted files that remain in the result are not printed; the focused check reports them after the Card.
    6. Commit exactly the changed files with `git --literal-pathspecs commit -q -m <subject> --pathspec-from-file=- --pathspec-file-nul`, so that other index entries stay staged. When it fails: restore the paths to `HEAD`, code 1, and the lines `Formatting commit failed: <SNN>`, the commit's stdout and stderr without blank lines, and `Correct the cause above, then rerun /<command> <slug>.` Never pass `--no-verify`.
    7. Code 0 and `Formatted: <SNN> - <n> files in <first 7 characters of the HEAD sha>`.
  - Restoring means index and working tree to `HEAD`, for the given paths only. Paths go to Git literally, through stdin with NUL separators.
  - `lint-run.mjs` exports `stopLines(outcome, command, slug)`, the two lines that `setupStop` builds today; `setupStop` uses it with no change in output.
  - `focused-lint.mjs format` has the arguments and usage exit of `check`, prints the lines of `formatCard`, and exits with its code. `command` is `work-planner` for a Card of `Kind` `setup`, else `pull-work`. Without a `Lint Config` it exits 0 before it reads the phase file. A missing Card prints `focused-lint: no Card <SNN> in <phase file>` and exits 3. The usage line lists `check|fix|format`.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; format a path outside the Card's `Files`; commit a new file; change `ready`, `check`, `fix`, or `remind`; name a lint or format tool; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R194-01|R194-02|R194-03|R194-04|R194-05|R194-06|R194-07|R194-08|R194-09|R194-10|R194-11|R199-06)\]" core/tools/workflow-core/tests/acceptance/p45-s01.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-core.test.mjs` exit 0; 12 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - The Review diff leaves formatting commits out

- **Kind:** build
- **Goal:** `review-scope.mjs` prints file lines and a diff range that hold every change of the range except the changes that formatting commits made.
- **Depends on:** S01
- **Tier:** senior - builds a comparison base from several commits and must never hide a behavior change
- **Scenarios:**
  - Base: `workflow/calc-p04` cut from a `main` where `src/total.mjs` has 80 lines with trailing spaces; the commit `style(calc): format files for S02` removes them; the next commit `feat(calc): Export the total` changes 1 line of `src/total.mjs`. `phase-04.md` holds `build` Card S02 with `Files: edit src/total.mjs`. The printed range is used as `git diff <range> -- <files>`.
  - R194-12: Given the base and a second formatted file `src/old.mjs` with no other change, when `sweep calc P04` runs, then it exits 0, the only `file:` line is `file: src/total.mjs`, the last line is `Review scope: <range> (1 files)`, and the diff of that range for `src/total.mjs` has exactly 1 removed and 1 added line, both of the behavior change.
  - R194-13: Given a branch whose only change outside `.workflow/` is a formatting commit, when `sweep calc P04` runs, then it exits 4 with `Review scope: no changed files`.
  - R194-14: Given a fix round after `<pre-fix>` that holds `style(calc): format files for S03` for `src/tax.mjs` and `src/old.mjs`, then `fix(calc): Tax rounding`, which changes 1 line of `src/tax.mjs`, when `refix calc <pre-fix>` runs, then the only `file:` line is `file: src/tax.mjs` and the diff of the printed range for it holds only the changed line.
  - R194-15: Given the base and a `main` commit, merged into the branch after both commits, that changes another line of `src/total.mjs` which has no trailing spaces and lies at least 10 lines from every other changed line, when `sweep calc P04` runs, then the diff holds only the behavior change: neither the line from `main` nor a formatting change.
  - R194-16: Given a branch commit that changes line 5 of `src/total.mjs` and leaves its trailing spaces, then the formatting commit, then a commit that changes line 40, when `sweep calc P04` runs, then stdout has one line `Review part: <range> -- src/total.mjs` directly before the `Review scope:` line; the diff of the part holds only the change of line 5, and the diff of the scope range holds only the change of line 40.
  - R194-26: Given the base and a `main` commit that changes the text of line 10 of `src/total.mjs` and keeps its trailing spaces, merged into the branch with the conflict resolved to `main`'s text without trailing spaces, when `sweep calc P04` runs, then no `Review part:` line is printed, and the diff of the range holds the behavior change and at most line 10 besides it; its removed line 10 has `main`'s text, and no line shows the text that `main` replaced.
  - R194-17: Given the base and a merge commit of `main` that also changed `src/total.mjs`, when `merge calc <merge>` runs, then `file: src/total.mjs` is listed and the diff of the printed range holds the behavior change and no line that only the formatting commit changed.
  - R194-18: Given a branch with no formatting commit, whose commits are `feat(calc): Export the total` and `style(calc): tidy the total`, when `sweep calc P04` runs, then the last line is `Review scope: main...HEAD (1 files)`, no `Review part:` line is printed, and the changes of `style(calc): tidy the total` are in the diff.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p45-s02.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/review-scope.mjs`, `core/skills/pull-work/scripts/review-scope-core.mjs`, `tests/unit/review-scope.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/review-scope.mjs:43 - the three scope functions and their ranges`; `core/skills/pull-work/scripts/mutation-round.mjs:132 - roundBase(), a tree written through a temporary index`
- **Decisions:**
  - A formatting commit is a non-merge commit whose whole subject passes `isFormatSubject` from `lint-core.mjs`, for any slug. The commits looked at are `main..HEAD` for `sweep` and `merge`, and `<pre-fix>..HEAD --not main` for `refix`, oldest first. The base is `git merge-base main HEAD` for `sweep`, `<pre-fix>` for `refix`, and `main` for `merge`.
  - With no formatting commit that changes a path outside the excluded paths, the output is byte-identical to today and no Git object is written.
  - Otherwise the comparison base starts as the base's content. For each formatting commit in order and each path it modified, let `before` and `after` be the file in its parent and in the commit, and `current` the file in the comparison base:
    - `current` equals `before`: `current` becomes `after`. `current` equals `after`: no change.
    - otherwise `git merge-file -p` merges `current`, `before`, `after` from files in an OS temp folder, deleted afterwards. A clean result becomes `current`.
    - on a conflict, an error such as binary content, or a path that is absent in the comparison base, let `start` be the file in the comparison base of the same range ended at the formatting commit's parent: its base is `git merge-base main <parent>` for `sweep` and `merge` and `<pre-fix>` for `refix`, with the earlier formatting commits applied by these same rules. So `start` never holds a `main` change that was merged later. When `start` differs from `before`, the difference between them is one part: the branch's own earlier change. Then `after` replaces `current` when `current` equals `start`; otherwise `current` becomes the merge of `current`, `start`, `after` by the overlap rule.
  - Overlap rule, for a line that both `main` and the formatting changed: a clean merge is taken. In a conflict region where all three sides have the same number of lines, each line is settled alone: `after` when `current` equals `start`, else `current`. Any other region, and binary or absent content, keeps `current`. A change of the branch is then never hidden, and a change of `main` is never shown as one of the branch. Conflict regions are read from `git merge-file -p --diff3 --marker-size=64` output.
  - The comparison base is written as a Git tree through a temporary `GIT_INDEX_FILE` with blobs from `git hash-object -w --stdin`. No ref, index, or working file changes. The printed range is `<tree sha>..HEAD`; `git diff` accepts it, so a lens needs no other command.
  - A part line is `Review part: <from>..<to> -- <path>`: `<from>` is a tree that holds `start` at that path, or does not hold the path when `start` is absent, and `<to>` is the sha of the formatting commit's parent. Part lines stand after the `file:` lines, in commit order and then path order, for listed files only.
  - File lists: `sweep` lists the paths that differ between the tree and `HEAD`, plus the part paths. `refix` lists the paths of its non-formatting commits. `merge` keeps the merged paths that differ between the tree and `HEAD` or have a part. The exclusion of `.workflow/` and the `Oracle` stays.
  - The choice between the cases and the overlap rule are pure functions in `review-scope-core.mjs` with unit cases; the Git and file work stays in `review-scope.mjs`. File content is handled as buffers.
  - The header comment of `review-scope.mjs` says that it can write unreferenced Git objects and changes nothing else.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; run the lint script; change the range that `mutation-run.mjs` passes; change an exit code; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R194-12|R194-13|R194-14|R194-15|R194-16|R194-26|R194-17|R194-18)\]" core/tools/workflow-core/tests/acceptance/p45-s02.test.mjs` and `node --test --test-reporter=tap tests/unit/review-scope.test.mjs` exit 0; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - A mutation fix round formats its unit suites first

- **Kind:** build
- **Goal:** `mutation-round.mjs` formats and commits the unit suites of a fix Card before it prints `Dispatch:`, and that commit stays when the rounds fail.
- **Depends on:** S01
- **Tier:** senior - adds a commit to a state machine that keeps uncommitted work
- **Scenarios:**
  - Base: a `demo` Plan at `Next: gate P01`, a synthetic mutation add-on `fake-mut` that reports 2 survivors and `unitSuites` `test/unit/**/*.test.mjs`, a `Lint Config` for `acme-lint`, a lint script that removes trailing spaces on `format`, and a committed `test/unit/a.test.mjs` with trailing spaces.
  - R194-19: Given the base, when `mutation-round.mjs open demo P01` runs, then it exits 3, stdout is exactly a line that starts with `Formatted: S02 - 1 files in ` and then `Dispatch: S02`, `HEAD` is `style(demo): format files for S02` holding only `test/unit/a.test.mjs`, and the file in the tree named by S02's `Round base` equals the file at `HEAD`.
  - R194-20: Given that open round, an engineer edit of `test/unit/a.test.mjs` before each call, and 3 `fail demo P01 --reason "lint miss"` calls, when the third ends, then it exits 5, exactly 1 commit subject starts with `style(demo): `, and `test/unit/a.test.mjs` equals `HEAD`, where it is formatted.
  - R194-21: Given a lint script that passes `check` but exits 1 on `format` with `cause` `the formatter crashed`, when `open demo P01` runs, then it exits 1, stdout is exactly `Lint stopped: the formatter crashed` and `Continue: run /acme-lint in a fresh Conversation.`, no fix Card was added, `HEAD` is unchanged, and `git status --porcelain` is empty (failure).
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p45-s03.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `core/skills/pull-work/scripts/mutation-round.mjs:124 - stoppedByLint(), called at both places that print Dispatch`
- **Decisions:**
  - Both places that print `Dispatch:` call `formatCard(process.cwd(), { slug, id, files, command: 'pull-work' })` from `lint-format.mjs` directly after `stoppedByLint` returned false. `id` is the ID of the new fix Card and `files` its `unitSuites`.
  - In `open()` the call comes before `roundBase()`. In `failRound()` it comes before `doc.save()`, so the next ID is computed before the call.
  - On a code other than 0 the verb calls `revertRounds` without `keepPlans`, prints the lines alone, and returns 1.
  - On code 0 a `Formatted:` line is printed before `Dispatch:`. A `Formatting skipped:` line is not printed: a later round keeps the uncommitted work of the rounds before it.
  - `revertRounds` and `restoreTo` stay as they are. `HEAD` holds the formatted suites, so a revert ends at them.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; change an exit code or a printed line of any other case; undo a formatting commit; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R194-19|R194-20|R194-21)\]" core/tools/workflow-core/tests/acceptance/p45-s03.test.mjs` exit 0; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - The skills and agents order the formatting commit

- **Kind:** build
- **Goal:** `/pull-work`, `/work-planner`, the phase format, and the agents say when files are formatted, what a stop means, and how to read a `Review` part and a line pointer.
- **Depends on:** S01, S02, S03
- **Tier:** junior - label lines with pinned places and markers
- **Scenarios:**
  - R194-22: Given `pull-work/SKILL.md`, when `## Dispatch` is read, then exactly one line starts with `- Formatting:`, directly after the `- Lint setup:` line; it names `focused-lint.mjs format <slug> <PNN> <SNN>`, `every Dispatch`, `parallel batch`, `done-when.mjs before`, `Exit 1`, and `exit 3`; and one row of the `## Commits` table names `style(<slug>): format files for SNN`, and the line that starts `Moving the lock takes two commits` names `formatting commit`.
  - R194-23: Given `work-planner/SKILL.md`, when `### Setup Build` is read, then its first list line starts with `- Formatting:` and names `focused-lint.mjs format <slug> <PNN> <SNN>`, `exit 3`, and `git status --porcelain`; and one row of its `## Commits` table names `style(<slug>): format files for SNN`.
  - R194-24: Given `pull-work/SKILL.md`, `code-review.agent.md`, and `phase-lead.agent.md`, when they are read, then `## Review` has exactly one line that starts with `- Formatting commits:` and names `Review part:`, and each agent file names `Review part:`.
  - R194-25: Given `PHASE-FORMAT.md`, `junior-engineer.agent.md`, and `senior-engineer.agent.md`, when they are read, then one line of `## Pre-Dispatch Check` names `focused-lint.mjs format`, one line of `## Pre-Dispatch Check` that names `Patterns` also names `style(<slug>): format files for`, and each engineer file has exactly one line that starts with `- **Line pointers:**`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p45-s04.test.mjs`
- **Files:** edit `core/skills/pull-work/SKILL.md`, `core/skills/work-planner/SKILL.md`, `core/skills/work-planner/references/PHASE-FORMAT.md`, `core/agents/junior-engineer.agent.md`, `core/agents/senior-engineer.agent.md`, `core/agents/code-review.agent.md`, `core/agents/phase-lead.agent.md`
- **Patterns:** `core/skills/pull-work/SKILL.md:77 - the "- Lint setup:" label line`; `core/agents/junior-engineer.agent.md:27 - the "- **Lint fixes:**" label line`
- **Decisions:**
  - `- Formatting:` in `## Dispatch` says: before every Dispatch of a Card, also of an escalated Card and a retry, run `node .github/skills/pull-work/scripts/focused-lint.mjs format <slug> <PNN> <SNN>` after the path checks of step 2 and before its `done-when.mjs before` command. Every Card of a parallel batch is formatted before the first Dispatch of the batch. Exit 0 continues; copy a `Formatted:` or `Formatting skipped:` line into the Brief. Exit 1 and exit 3 print their lines verbatim and stop as `- Lint setup:` does. The commit asks nothing and stays when the Card later stops, is reverted, or is `blocked`. Mutation fix Cards need no such run, because `mutation-round.mjs` does it.
  - The sentence in `## Commits` of `pull-work/SKILL.md` that starts `Once a transition's commits are done` gains: after a formatting commit, `git status --porcelain` may also list `plan.md` and the phase file, which hold the `in progress` status of Cards of the same batch; never revert them or set a slice `blocked` for them.
  - `- Formatting:` in `### Setup Build` says the same for each setup Card, before its Dispatch and its second dispatch: exit 1 and exit 3 print their lines, `plan.md` and the phase file go back to `HEAD`, also when the Card was tightened, so `git status --porcelain` is empty, and the run stops; the Card is not dispatched, `Next` stays unchanged, and no question is asked.
  - Each Commits row: transition `existing files formatted before a Dispatch (made by focused-lint.mjs)`, paths `the formatted files only, with no .workflow/ file`, message `style(<slug>): format files for SNN`. The `pull-work` row also names `mutation-round.mjs`.
  - `- Exit 3:` in `## Mutation Fix Rounds` gains the words: copy a `Formatted:` line into the Brief. Its other words stay.
  - `- Formatting commits:` in `## Review` stands directly after the numbered `Scope` step's paragraph as a list line. It says: the scope script already leaves the changes of formatting commits out of the range it prints; give each lens and `phase-lead` every `Review part: <range> -- <path>` line too, to read as `git diff <range> -- <path>`; never replace the printed range with `main...HEAD` or `<pre-fix>..HEAD`.
  - `code-review.agent.md` and `phase-lead.agent.md` each gain one sentence in their input text: a `Review part: <range> -- <path>` line is one more diff to read, an earlier change of a file that was formatted later; report its findings at the line in the file at `HEAD`.
  - `## Pre-Dispatch Check` gains a bullet: with a `Lint Config`, `focused-lint.mjs format <slug> <PNN> <SNN>` runs after the path checks and before the test part. Its `Patterns` bullet gains: a line past the end of a file that a commit `style(<slug>): format files for SNN` changed is no miss.
  - `- **Line pointers:**` in both engineer files, after `- **Lint fixes:**`: a line number in `Patterns` or `Decisions` can be off after the file was formatted; find the place by the name or text that stands with the pointer. The `Patterns` field in `PHASE-FORMAT.md` gains: name the function or text at that line, so the place is found when lines move.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; add a lint or format step to `## Gate`; renumber an existing step; name a lint or format tool; change an agent's `tools` or `model`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R194-22|R194-23|R194-24|R194-25)\]" core/tools/workflow-core/tests/acceptance/p45-s04.test.mjs` exit 0; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - Kill P45 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `a01db9baed7be6c9aa2631e49c5cd7209a1a6ed9`
- **Targets:**
  - `core/skills/pull-work/scripts/lint-core.mjs:12:Regex` - `core/skills/pull-work/scripts/lint-core.mjs:12` Regex -> `/[^*?]/`
  - `core/skills/pull-work/scripts/lint-core.mjs:157:Regex` - `core/skills/pull-work/scripts/lint-core.mjs:157` Regex -> `/\.\//`
  - `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#7` - `core/skills/pull-work/scripts/review-scope-core.mjs:30` Regex -> `/^\s*(?:create|edit)\s+(.+)/s`
  - `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#5` - `core/skills/pull-work/scripts/review-scope-core.mjs:30` Regex -> `/^\s*(?:create|edit)\s(.+)$/s`
  - `core/skills/pull-work/scripts/review-scope-core.mjs:34:Regex#2` - `core/skills/pull-work/scripts/review-scope-core.mjs:34` Regex -> `/\s/`
  - `core/skills/pull-work/scripts/review-scope-core.mjs:95:ConditionalExpression` - `core/skills/pull-work/scripts/review-scope-core.mjs:95` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/review-scope-core.mjs:96:ConditionalExpression` - `core/skills/pull-work/scripts/review-scope-core.mjs:96` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/review-scope-core.mjs:97:ConditionalExpression` - `core/skills/pull-work/scripts/review-scope-core.mjs:97` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/review-scope-core.mjs:98:ConditionalExpression` - `core/skills/pull-work/scripts/review-scope-core.mjs:98` ConditionalExpression -> `true`
- **Waived:** 1
- **Critique:** none
- **Confirmed equivalents:**
  - `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#7` - with s and no m flag the greedy (.+) consumes to the end of the string, so dropping $ changes no match or capture
  - `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#5` - the same strings match; only leading whitespace is added to the capture, which trim() strips
  - `core/skills/pull-work/scripts/review-scope-core.mjs:34:Regex#2` - on a trimmed item element [0] is the prefix before the first whitespace under both \s and \s+
- **Verdict:** approve
- **Claims:**
  - `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#7` - with the s flag the greedy (.+) always runs to the end of the string, so removing $ changes no match or capture
  - `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#5` - \s instead of \s+ only leaves extra leading whitespace in the capture, which trim() removes; which strings match is unchanged
  - `core/skills/pull-work/scripts/review-scope-core.mjs:34:Regex#2` - the item is already trimmed and only element [0] is used, the same whether split on \s or \s+
- **Waiver drafts:**
  - `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#7` - `{"file":"core/skills/pull-work/scripts/review-scope-core.mjs","mutator":"Regex","source":"      const match = /^\\s*(?:create|edit)\\s+(.+)$/s.exec(part);","diff":"/^\\s*(?:create|edit)\\s+(.+)/s","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#7`
  - `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#5` - `{"file":"core/skills/pull-work/scripts/review-scope-core.mjs","mutator":"Regex","source":"      const match = /^\\s*(?:create|edit)\\s+(.+)$/s.exec(part);","diff":"/^\\s*(?:create|edit)\\s(.+)$/s","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#5`
  - `core/skills/pull-work/scripts/review-scope-core.mjs:34:Regex#2` - `{"file":"core/skills/pull-work/scripts/review-scope-core.mjs","mutator":"Regex","source":"      return match[1].split(',').map((item) => item.trim().split(/\\s+/)[0]).filter(Boolean);","diff":"/\\s/","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/review-scope-core.mjs:34:Regex#2`
- **Files:** edit `tests/unit/lint-core.test.mjs`; edit `tests/unit/review-scope.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/lint-core.test.mjs tests/unit/review-scope.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#7`, `core/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#5`, `core/skills/pull-work/scripts/review-scope-core.mjs:34:Regex#2`
- **Rerun waived:** 1
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 513 killed, 4 survived, 0 no coverage, score 99.2%
- **Rerun log:** `reports/mutation/stryker.log`

## S06 - Regression cases for S08

- **Kind:** test-fix
- **Scope:** assertion
- **Depends on:** none
- **Adds:** R194-27, R194-28, R194-29, R194-30
- **Restores:** R194-27, R194-28, R194-29, R194-30
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p45-s06.test.mjs`
- **Goal:** the range and `Review part:` lines of `review-scope.mjs` hold every change of the range except the changes that formatting commits made (R194, R137). The merged finding: a clean `git merge-file` of current, before and after becomes the comparison base with no `Review part:` line, so when a formatting commit moves a line that an earlier branch commit added, that behavior change drops out of every `Review` diff. Build each repository as `p45-s02.test.mjs` does (`workflow/calc-p04`, `phase-04.md` with `build` Card S02 with `Files: edit src/total.mjs`); the printed range and each part are read as `git diff <range> -- <path>`. Failing inputs:
  - R194-27: `sweep calc P04`: base `src/total.mjs` lines `import b;`, `import c;`, `import d;`, `import e;`, `run();`; `feat(calc)` adds `import a;` after `import e;`; `style(calc): format files for S03` moves it to line 1. It exits 0, lists `file: src/total.mjs`, and the diff of the range or of a `Review part:` line adds `import a;`. Today: exit 4 `Review scope: no changed files`.
  - R194-28: `refix calc <pre-fix>`: after `<pre-fix>`, `fix(calc): import a` adds `import a;` after `import e;`, then `style(calc): format files for S07` moves it to line 1. The diff of the range or of a `Review part:` line for `src/total.mjs` adds `import a;`. Today: the file is listed, no part, and the range diff is empty.
  - R194-29: `merge calc <merge>`: the base of R194-27 with one empty line between `import e;` and `run();`, so `src/total.mjs` is `import b;`, `import c;`, `import d;`, `import e;`, ``, `run();`; the branch commits of R194-27 (`feat(calc)` writes `b, c, d, e, a, '', run();`, the formatting commit `a, b, c, d, e, '', run();`), then a clean merge of a `main` commit that changed the `run();` line. `file: src/total.mjs` is listed and the diff of the range or of a `Review part:` line adds `import a;`. Today: it exits 4 `Review scope: no changed files`; the empty line keeps `git merge-file` clean, so the clean-merge defect is reached.
  - R194-30: `sweep calc P04`, moved and reformatted: `feat(calc)` adds `import   a;` after `import e;`; the formatting commit writes `import a;` at line 1. The diff of the range or of a `Review part:` line adds `import   a;` or `import a;`. Today: it is hidden.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R194-27|R194-28|R194-29|R194-30)\]" core/tools/workflow-core/tests/acceptance/p45-s06.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Verdict:** reject
- **Report:** the own-test check failed: R194-29 passes on the current code (`ok 3 - [R194-29] merge keeps a file whose added line a formatting commit moved`); R194-27, R194-28, and R194-30 fail as assertion failures. In R194-29's input the added `import a;` sits directly before `run();`, the line that `main` changes, so `git merge-file` reports a conflict, the conflict path runs, and the clean-merge defect is never reached. test-author checked, without applying it, that one empty line between `import e;` and `run();` in the base (`feat`: `b, c, d, e, a, '', run();`; formatted: `a, b, c, d, e, '', run();`) makes R194-29 fail with exit `4 !== 0`. The draft was removed; nothing was locked.

## S07 - Regression cases for S09

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R194-31, R194-32
- **Restores:** R194-31, R194-32
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p45-s07.test.mjs`
- **Goal:** `review-scope.mjs` finishes in bounded time when many formatting commits on one path conflict (R194). The merged finding: `comparisonFile` calls itself again for every formatting commit that conflicts or whose path is absent, with no memo, so about 2^k calls for k such commits, each running `git log` and `git diff-tree`. Build the repository as `p45-s02.test.mjs` does. Failing inputs:
  - R194-31: `sweep calc P04` after 14 rounds, each a `feat(calc)` commit that sets line 5 of `src/total.mjs` to `v=<i>` with trailing spaces, then `style(calc): format files for S<i>` (two digits) that removes them. It exits 0 with 14 `Review part:` lines, within a 60 s test timeout. Today: it runs for hours.
  - R194-32: `refix calc <pre-fix>` with the same 14 rounds after `<pre-fix>`. It exits 0 within a 60 s test timeout.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R194-31|R194-32)\]" core/tools/workflow-core/tests/acceptance/p45-s07.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Verdict:** approve

## S08 - Review round 1 fix: a clean merge hides a branch line that a formatting commit moved

- **Kind:** fix
- **Goal:** `review-scope.mjs` never hides a branch change that a formatting commit moved. This reaches: the formatting commits of `build`, `fix`, `setup`, and mutation fix Cards; `sweep`, `refix`, and `merge`; `standard` and `small` lanes; a line moved unchanged, and a line moved and reformatted.
- **Depends on:** S06
- **Tier:** senior - changes the rule that decides what a Review diff shows
- **Restores:** R194-27, R194-28, R194-29, R194-30; review - a clean 3-way merge is treated as safe when the branch made its own change before the formatting commit, so a moved branch line drops out of every Review diff (R194, R137); reaches build, fix, setup, and mutation fix Cards; sweep, refix, and merge; standard and small lanes; moved unchanged and moved and reformatted
- **Pre-fix:** 2df0dd6c7c4d419b8c9d3047769ae360d0ae6b8d
- **Files:** edit `core/skills/pull-work/scripts/review-scope.mjs`, `core/skills/pull-work/scripts/review-scope-core.mjs`, `tests/unit/review-scope.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/review-scope.mjs:146 - comparisonFile, the clean merge-file result`
- **Decisions:**
  - This replaces S02's "A clean result becomes `current`": a clean result is taken only when `start` equals `before`; otherwise the part path of S02 applies, as for a conflict.
  - `start` is computed as S02 defines it, before a clean merge result is trusted. `R194-15` and `R194-26` keep their output.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; run the lint script; change the range that `mutation-run.mjs` passes; change an exit code; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R194-27|R194-28|R194-29|R194-30)\]" core/tools/workflow-core/tests/acceptance/p45-s06.test.mjs` and `node --test --test-reporter=tap tests/unit/review-scope.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - Review round 1 fix: comparisonFile recursion grows exponentially

- **Kind:** fix
- **Goal:** `review-scope.mjs` runs O(k^2) Git calls for k formatting commits on one path. This reaches: the formatting commits of `build`, `fix`, `setup`, and mutation fix Cards; `sweep`, `refix`, and `merge`; conflicting commits and commits on a path the branch created.
- **Depends on:** S07, S08
- **Tier:** junior - one memo inside one function
- **Restores:** review - comparisonFile calls itself for each conflicting formatting commit with no memo, about 2^k calls (R194); reaches build, fix, setup, and mutation fix Cards; sweep, refix, and merge; conflicts and absent paths
- **Pre-fix:** 2df0dd6c7c4d419b8c9d3047769ae360d0ae6b8d
- **Files:** edit `core/skills/pull-work/scripts/review-scope.mjs`
- **Patterns:** `core/skills/pull-work/scripts/review-scope.mjs:153 - comparisonFile, the recursive call for start`
- **Decisions:**
  - Memoize `comparisonFile` by (base, end, path) and the list of formatting commits by end, for one run of the script. The output does not change.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; change any output; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R194-31|R194-32)\]" core/tools/workflow-core/tests/acceptance/p45-s07.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
