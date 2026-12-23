# P47 - Old lint errors are planned; new tests pass lint, locked tests stay as they are

- **Outcome:** with a `Lint Config` in the Project Repo, `/work-planner` learns from the lint script which old lint errors the files of its Cards hold, every one of them is named on exactly one Card before a Checkpoint is presented, a cleanup Card runs on the existing suites of its file, a Card that `/pull-work` writes takes the old errors of its files with it, new acceptance tests pass lint and format before approval, and a later edit of a locked test only has to add no new lint error. Without a `Lint Config` nothing changes.
- **Covers:** R195, R196, R193 (`test-fix` Cards by R196's rule, old errors in the focused files), R199 (the `Old lint errors:` line), R99 (a missed old lint error is a stop), R147 (a lint or format miss shares the tag retry), R150 and R169 (cleanup Cards), Q-bounded-tag-retry (lint and format misses), Q-no-whole-repository-lint, Q-locked-tests-stay-as-they-are
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; scripts run from the Project Repo root.
  - A `-core.mjs` file is pure: no argv, environment, file, network, process, stdout, stderr, exit status, or clock. Its unit suite starts no process and touches no file.
  - No file under `core/skills/pull-work/`, `core/skills/work-planner/`, or `core/agents/` names a lint or format tool. Synthetic add-ons in tests are named `acme-lint`, for stack `acme-stack`.
  - No file spells the name of the agent-instructions file (locked `[R22-03]`).
  - Without `lint.workflow.json` every script prints what it printed before, and starts no lint script.
  - No script runs the lint operations `fix` or `format` on a path that a Plan's `Oracle` holds and that exists at `Tests locked`.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R195-03]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R195: whether an error is fixed in place or needs a cleanup Card is the session's judgment. `card-review.mjs old` marks the automatic ones (S02), and S07 checks the lines that state the rule.
  - R195: that an engineer stops at a missed old lint error, and that `senior-engineer` fixes only a reported one, is agent behavior. S08 checks the agent lines that state it.
  - R196: that the author corrects a new test file once, and that a Card with a miss is discussed as a named item, is session behavior. S07 checks the lines that state it.
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: S01; S02; S05
- **Card Check:** 1 Cards checked (S11); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace workflow-core P47` R195-01 R195-02 R195-03 R195-04 R195-05 R195-06 R195-07 R195-08 R195-09 R195-10 Q-no-whole-repository-lint-planning R195-11 R195-12 R195-13 R195-14 R199-07 R150-49 R150-50 R169-11 R196-01 R196-02 R196-03 R196-04 R196-05 R196-06 R196-07 R196-08 Q-locked-tests-stay-as-they-are R195-15 R195-16 R195-17 R195-18 R195-19 R196-09 R196-10 R195-20 R195-21 R99-35 R147-100 R147-101 Q-bounded-tag-retry-lint R196-11 R196-12
  - lock: `git diff --exit-code <Tests locked> -- core/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - A script lists the old lint errors of given files

- **Kind:** build
- **Goal:** `focused-lint.mjs old work-planner|pull-work <slug> <path>...` prints one `Old lint error:` line for each old lint error in the given existing files and exits 1, or prints nothing and exits 0 when there is none.
- **Depends on:** none
- **Tier:** senior - creates the old-lint modules that S02, S03, and S06 build on, and moves the path code out of `focused-lint.mjs`
- **Scenarios:**
  - Base: a repository with `Stack: acme-stack`, `Lint Config` `{"addon": "acme-lint"}`, a `calc` Plan with `- Oracle: `tests/acceptance``, and committed files. The synthetic lint script covers existing `.mjs` files, records its arguments outside the repository, and reports the errors, unformatted files, and `Lint Exception`s that marker comments in the files state.
  - R195-01: Given `src/b.mjs` holds an error for `no-unused-vars` at line 9 and one for `no-shadow` at line 4, and is unformatted, and `src/other.mjs` holds an error, when `old pull-work calc src/b.mjs` runs, then it exits 1, stdout is exactly `Old lint error: src/b.mjs:4 no-shadow - <message>` and `Old lint error: src/b.mjs:9 no-unused-vars - <message>`, and the lint script ran once with exactly `check -- src/b.mjs`.
  - R195-02: Given `src/b.mjs` holds four `Lint Exception`s, each with one fault: no rule at line 2, no reason for `no-shadow` at line 3, a `file` one for `max-depth` until `2020-01-01` at line 1, and one for `no-var` until `2999-01-01` with a reason at line 5, when `old pull-work calc src/b.mjs` runs, then it exits 1 and stdout is exactly `Old lint error: src/b.mjs:1 max-depth - Lint Exception date 2020-01-01 has passed`, `Old lint error: src/b.mjs:2 (no rule) - Lint Exception names no rule`, and `Old lint error: src/b.mjs:3 no-shadow - Lint Exception gives no reason`.
  - R195-03: Given `src/b.mjs` is clean but unformatted, `src/gone.mjs` does not exist, and `tests/acceptance/p01.test.mjs` holds an error, when `old pull-work calc src/b.mjs src/gone.mjs tests/acceptance/p01.test.mjs` runs, then it exits 0 with empty stdout and no lint script call names `tests/acceptance/p01.test.mjs`; with `core.ignorecase` `true`, `Tests/Acceptance/p01.test.mjs` is left out the same way.
  - R195-04: Given no `lint.workflow.json`, when `old pull-work calc src/b.mjs` runs, then it exits 0 with empty stdout and no lint script starts; given a lint script that exits 1 with the cause `acme tool is not installed`, then it exits 3 and stdout is exactly `Lint stopped: acme tool is not installed` and `Continue: run /acme-lint in a fresh Conversation.`; given no path, or a command other than `work-planner` or `pull-work`, then it exits 2 with a stderr line that starts `usage: node focused-lint.mjs` (failure).
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p47-s01.test.mjs`
- **Files:** create `core/skills/pull-work/scripts/old-lint-core.mjs`, `core/skills/pull-work/scripts/old-lint.mjs`, `core/skills/pull-work/scripts/lint-paths.mjs`, `tests/unit/old-lint-core.test.mjs`; edit `core/skills/pull-work/scripts/focused-lint.mjs`, `core/skills/pull-work/scripts/lint-format.mjs`
- **Patterns:** `core/skills/pull-work/scripts/focused-lint.mjs:196 - settings(): the command, slug, and path arguments and the stop lines`; `core/skills/pull-work/scripts/lint-core.mjs:127 - missLines(): the covered filter, the sort, and the message on one line`; `core/skills/pull-work/scripts/lint-format.mjs:37 - planOracles()`; `tests/unit/lint-exception-core.test.mjs:1 - a unit suite of a pure lint module`
- **Decisions:**
  - `lint-paths.mjs` takes these functions out of `focused-lint.mjs` with unchanged behavior and exports them: `fromRoot(entry)`, `lintPaths(root, entries, ignoreCase)`, `ignoresCase(root)`, and `pathsAtRef(root, ref, paths, ignoreCase)`, which is `pathsAtHead` with the ref as an argument. `focused-lint.mjs` imports them; `baseline` passes `'HEAD'`.
  - `lint-format.mjs` exports its `planOracles(root)`; nothing else there changes.
  - `old-lint-core.mjs` exports `oldErrors({ files, errors, exceptions, today })` -> entries `{ path, line, rules, text }` sorted by path, line, `rules`. An error of a covered file gives `rules` = its rule and `text` = its message with white space runs as one space. A `Lint Exception` of a covered file gives at most one entry: `rules` = its rules joined by `,` or `(no rule)`, `text` = `Lint Exception ` and its faults joined by `, `, in this order: `names no rule`, `gives no reason` (`null` or only white space), `date <until> has passed` (`until` is a real `YYYY-MM-DD` date and less than `today`). `unformatted` files give no entry.
  - It exports `entryKey(entry)` = `<path>:<line> <rules>` and `entryLine(entry)` = `<entryKey> - <text>`.
  - `old-lint.mjs` exports `oldLint(root, paths)` -> `null` without a `Lint Config`, `{ stopped, addon }`, or `{ entries }`. It expands `paths` with `lintPaths`, drops the leading `./` with `fromRoot`, drops every path that `matchesEntry` finds in `planOracles(root)` (with `core.ignorecase`), and runs `runLint(root, 'check', <the rest>)`; with no path left it starts no lint script, returns `{ entries: [] }`, and still reports a stop of `lintSetup`. `today` is the local date as `YYYY-MM-DD`.
  - `focused-lint.mjs old` prints `Old lint error: <entryLine>` per entry; a stop prints `stopLines(outcome, <command>, <slug>)` and exits 3. The usage text gains the line `       node focused-lint.mjs old work-planner|pull-work <slug> <path>...`.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change the output or the lint script calls of `ready`, `remind`, `check`, `fix`, `format`, or `settings`; change a file on disk in `old`; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R195-01|R195-02|R195-03|R195-04)\]" core/tools/workflow-core/tests/acceptance/p47-s01.test.mjs` and `node --test --test-reporter=tap tests/unit/old-lint-core.test.mjs` exit 0; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - `/work-planner` sees the old lint errors of the Cards it is about to present

- **Kind:** build
- **Goal:** `card-review.mjs old <slug> <PNN> [--setup]` prints every old lint error in the existing files that the presented Cards list as `edit`, says which of them the lint script's `fix` removes, and names the Cards that edit the file.
- **Depends on:** S01
- **Tier:** senior - runs `fix` and puts every file back, and pins which files count
- **Scenarios:**
  - Base: the base of S01 with a `calc` Plan whose `## P04 slices` table lists S01 `setup`, S02 `build`, and S03 `build`, all `planned`. S02 has `Files: edit src/total.mjs; create src/round.mjs`, S03 has `Files: edit src/total.mjs; edit src/api.mjs; delete src/old.mjs`, and S01 has `Files: edit src/setup.mjs`. The synthetic script's `fix` removes errors for `no-var` and changes the file's bytes.
  - R195-05: Given `src/total.mjs` holds a `no-var` error at line 3 and a `complexity` error at line 8, `src/api.mjs` holds a `no-shadow` error at line 2, and `src/old.mjs` holds an error, when `old calc P04` runs, then it exits 0 and stdout is exactly `Old lint error: src/api.mjs:2 no-shadow - <message> - edited by S03`, `Old lint error: src/total.mjs:3 no-var - <message> (automatic) - edited by S02, S03`, `Old lint error: src/total.mjs:8 complexity - <message> - edited by S02, S03`, and `Old lint checked: 3 errors in 2 files`; every file's bytes and `git status --porcelain` equal those before the run.
  - R195-06: Given two `no-var` errors with the same message in `src/total.mjs`, of which `fix` removes only one, when `old calc P04` runs, then neither line holds `(automatic)`.
  - R195-07: Given `src/setup.mjs` holds an error, when `old calc P04 --setup` runs, then only that error is printed, `edited by S01`, and no lint script call names `src/total.mjs`.
  - R195-08: Given S02 is `ready` and its `Old lint fixes` field names `src/total.mjs:8 complexity`, when `old calc P04` runs, then no line names `complexity`, and the `no-var` error at line 3 and the error of `src/api.mjs` are still printed, `edited by S03`; when the formatting moved the `complexity` error to line 9, then the result is the same; given S02 is `completed` instead, then both errors of `src/total.mjs` are printed `edited by S03`.
  - R195-09: Given no presented Card edits an existing file, or the files hold no old lint error, when `old calc P04` runs, then stdout is exactly `Old lint checked: 0 errors in 0 files`, it exits 0, and `fix` never ran.
  - R195-10: Given the lint script's `fix` changes `src/total.mjs` and then exits 1 with the cause `acme tool crashed`, when `old calc P04` runs, then it exits 3, stdout is exactly `Lint stopped: acme tool crashed` and `Continue: run /acme-lint in a fresh Conversation.`, and `src/total.mjs` holds its bytes from before the run (failure).
  - Q-no-whole-repository-lint-planning: Given `src/other.mjs`, which no Card lists, holds an error, when `old calc P04` and `ready calc P04` run, then every path that any lint script call got is `src/total.mjs` or `src/api.mjs`, and no output line names `src/other.mjs`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p47-s02.test.mjs`
- **Files:** edit `core/skills/work-planner/scripts/card-review.mjs`, `core/skills/pull-work/scripts/old-lint.mjs`, `core/skills/pull-work/scripts/old-lint-core.mjs`, `tests/unit/old-lint-core.test.mjs`, `core/skills/pull-work/scripts/own-tests-core.mjs`, `tests/unit/own-tests-core.test.mjs`
- **Patterns:** `core/skills/work-planner/scripts/card-review.mjs:67 - due(): the planned Cards, --setup, and the stops`; `core/skills/work-planner/scripts/mutation-check.mjs - its import from ../../pull-work/scripts/`; `core/skills/pull-work/scripts/own-tests-core.mjs:48 - createdPaths()`
- **Decisions:**
  - `own-tests-core.mjs` `parseCards` gives each Card also `deleted` (the paths whose nearest verb is `delete`, found as `created` finds `create`) and `lintFixes`: the texts of the sub-bullets under the line that starts `- **Old lint fixes:**`, each after `  - `, up to the next line that starts `- **`; `[]` without the field.
  - The presented Cards are those `due` presents: `planned` rows of the phase's slice table, only the `setup` ones with `--setup`. A Card's old-lint paths are its `files` without its `created` and `deleted` ones.
  - An error that an unfinished approved Card already takes is left out: each `lintFixes` text of a Card of the same phase file whose row status is `ready`, `in progress`, or `blocked` takes at most one entry with the same path and the same `rules`, whatever its line number, first one with the same line, else the topmost left. Every other entry of the file is still printed. `old-lint-core.mjs` exports this as `withoutTaken(entries, texts, ignoreCase)`; paths compare through `foldPath` when `core.ignorecase` is `true`.
  - `oldLint(root, paths, { automatic: true })` gives each entry `automatic`. With at least 1 error entry it keeps the bytes of every file that holds one, runs `runLint(root, 'fix', <these files>)`, and writes back, in a `finally`, each kept file whose bytes differ. A stop of that run is returned as the outcome, after the write-back.
  - `old-lint-core.mjs` exports `markAutomatic(entries, fixedErrors)`: an error entry is automatic when `fixedErrors` holds no error with the same path, rule, and one-space message. A `Lint Exception` entry is never automatic.
  - One `oldLint` call covers all paths of the presented Cards, each file once; `edited by` lists the presented Cards whose old-lint paths hold the file, in table order. `(automatic)` stands after the text, before ` - edited by `.
  - `card-review.mjs old` without a `Lint Config` prints nothing and exits 0; the missing-table and missing-Card stops are those of `due`; a lint stop prints `stopLines(outcome, 'work-planner', <slug>)` and exits 3. The usage text gains `|old <slug> <PNN> [--setup]` before its closing `>`.
- **Do not:** edit `core/tools/workflow-core/tests/**`; run `fix` on a path of a Plan's `Oracle`; change the output of `report`, `due`, `record`, or `ready`; use `git stash`, `git restore`, or `git checkout` to put files back; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R195-05|R195-06|R195-07|R195-08|R195-09|R195-10|Q-no-whole-repository-lint-planning)\]" core/tools/workflow-core/tests/acceptance/p47-s02.test.mjs` and `node --test --test-reporter=tap tests/unit/old-lint-core.test.mjs tests/unit/own-tests-core.test.mjs` exit 0; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - No Checkpoint is ready until each old lint error is named on exactly one Card

- **Kind:** build
- **Goal:** with a `Lint Config`, `card-review.mjs ready <slug> <PNN> [--setup]` exits 1 with one `Old lint errors:` line for each old lint error that no presented Card names, each named one that does not exist, each Card that does not wait for a cleanup Card of its file, and a header line that differs from the Cards.
- **Depends on:** S02
- **Tier:** senior - ties the header line, the Cards, and the lint result together
- **Scenarios:**
  - Base: the base of S02 with only S02 and S03 `planned`, S03 depending on S02, whole `Planning sweeps` and `Card Check` lines, and a saved check for both Cards, so that without a `Lint Config` `ready calc P04` prints `Checkpoint ready: S02, S03`.
  - R195-11: Given `src/total.mjs` holds one `no-unused-vars` error at line 12, S02's `Old lint fixes` field holds the sub-bullet `src/total.mjs:12 no-unused-vars - <message>`, and the header holds `- **Old lint errors:** 1 in 1 files; in Cards: S02 (1); cleanup Cards: none`, when `ready calc P04` runs, then it exits 0 with `Checkpoint ready: S02, S03`; without the sub-bullet, it exits 1 and prints `Old lint errors: src/total.mjs:12 no-unused-vars is in no Card's Old lint fixes` (failure).
  - R195-12: Given `src/total.mjs` holds two errors, a cleanup Card S04 (`Kind: fix`, `Restores: cleanup - old lint errors in src/total.mjs`, `Files: edit src/total.mjs`) is `planned` and names both, and S02 and S03 depend on it, directly or through another Card, when the header holds `- **Old lint errors:** 2 in 1 files; in Cards: none; cleanup Cards: S04 (src/total.mjs, 2)`, then `ready calc P04` exits 0; when S02 does not depend on S04, then it exits 1 and prints `Old lint errors: S02 edits src/total.mjs and must depend on S04` (failure).
  - R195-13: Given S03 names `src/api.mjs:2 no-shadow`, which the lint script does not report, when `ready calc P04` runs, then it exits 1 and prints `Old lint errors: S03 names src/api.mjs:2 no-shadow, which the lint check does not report`; given S02 names the real error `src/api.mjs:5 no-shadow` but does not edit `src/api.mjs`, then it prints `Old lint errors: S02 names src/api.mjs:5 no-shadow but does not edit src/api.mjs` (failure).
  - R195-14: Given no old lint error, when the header holds `- **Old lint errors:** none`, then `ready calc P04` exits 0; when the header holds no such line, or another count, then it exits 1 and prints `Old lint errors: header line must be "- **Old lint errors:** none"` (failure).
  - R199-07: Given no `lint.workflow.json` and no `Old lint errors:` line, when `ready calc P04` runs, then it exits 0 with `Checkpoint ready: S02, S03` and no lint script starts.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p47-s03.test.mjs`
- **Files:** edit `core/skills/work-planner/scripts/card-review.mjs`, `core/skills/work-planner/scripts/card-review-core.mjs`, `tests/unit/card-review-core.test.mjs`
- **Patterns:** `core/skills/work-planner/scripts/card-review-core.mjs:366 - checkProblems(): a pure problem list of a header line`; `core/skills/work-planner/scripts/card-review.mjs:158 - ready()`
- **Decisions:**
  - `card-review-core.mjs` exports `oldLintProblems(phaseText, { entries, cards })` -> problem lines. `entries` are S02's, each with `key` (`entryKey`) and `path`; `cards` are the presented Cards in table order as `{ id, paths, fixes, cleanup, depends }`: `paths` the entry paths it edits, `fixes` its `lintFixes`, `cleanup` true for `Kind: fix` with a `Restores` that starts `cleanup`, `depends` every Card ID it depends on, directly or through other Cards of the phase file.
  - A fix text names an entry when it equals the entry's `key` or starts with `<key> - `. Each fix text takes at most one entry and each entry at most one fix text, in table order; a second text for the same single error counts as not reported.
  - Problem order: entries in no Card, then per Card in table order `names ... which the lint check does not report` and `names ... but does not edit <path>`, then per cleanup Card the Cards that must depend on it, then the header line. A not-reported text is shown up to its first ` - `.
  - The header line is `- **Old lint errors:** <n> in <m> files; in Cards: <list>; cleanup Cards: <list>`, or `- **Old lint errors:** none` with 0 entries. `<n>` counts the entries and `<m>` their files. `in Cards` lists each other Card with at least 1 named entry as `<SNN> (<k>)`, `cleanup Cards` each cleanup Card as `<SNN> (<path>, <k>)` with the path of its first named entry; both in table order joined by `, `, or `none`. Trailing white space is ignored. The problem text is `Old lint errors: header line must be "<line>"`.
  - `ready` puts these problems after the sweep problems and before the `Card Check` ones, calls the check without `automatic`, and prints `stopLines` and exits 3 on a lint stop. A cleanup Card whose own old errors it names must itself be presented.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change the text of any existing problem line; write the phase file; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R195-11|R195-12|R195-13|R195-14|R199-07)\]" core/tools/workflow-core/tests/acceptance/p47-s03.test.mjs` and `node --test --test-reporter=tap tests/unit/card-review-core.test.mjs` exit 0; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - A cleanup Card runs the existing suites it names, before and after it

- **Kind:** build
- **Goal:** `done-when.mjs own` prints the suites on a cleanup Card's `Suites` field, each run whole, and `done-when.mjs before` prints them after `Pre-Dispatch: passes`.
- **Depends on:** S02
- **Tier:** junior - one more branch in the pure own-tests module, with the output pinned
- **Scenarios:**
  - Base: a `calc` Plan with `- Oracle: `tests/acceptance``, the suite line `node --test "tests/acceptance/*.test.mjs" "tests/unit/*.test.mjs"`, and Card S01 with `Kind: fix`, `Restores: cleanup - old lint errors in src/total.mjs`, and `Files: edit src/total.mjs`.
  - R150-49: Given S01's `- **Suites:** `tests/unit/total.test.mjs`, `tests/acceptance/p01-s01.test.mjs``, when `own calc P04 S01` runs, then it exits 0 and stdout is one command that names exactly these two files and holds no `--test-name-pattern`; with `Files: edit src/total.mjs; edit tests/unit/total.test.mjs`, the output is the same.
  - R150-50: Given S01's `- **Suites:** none`, or no `Suites` field, when `own calc P04 S01` runs, then it exits 0 and stdout is exactly `git diff --check HEAD -- src/total.mjs`.
  - R169-11: Given the Card of R150-49, when `before calc P04 S01` runs, then it exits 0, its first line is `Pre-Dispatch: passes`, and its second line is the command `own calc P04 S01` prints; a `fix` Card with `Restores: R1-01` still prints `Pre-Dispatch: fails`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p47-s04.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/own-tests-core.mjs`, `tests/unit/own-tests-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/own-tests-core.mjs:136 - isReviewFix() and preDispatch()`; `core/skills/pull-work/scripts/own-tests-core.mjs:185 - ownTests() and its { diff } result`
- **Decisions:**
  - `parseCards` gives each Card also `suites`: the code spans of its `Suites` field, `[]` without one.
  - `isCleanupFix(card)` is `kind === 'fix'` and `restores` starts with `cleanup`; it is exported.
  - `ownTests` returns for it one line `{ ids: [], paths: card.suites }`, or `{ diff: card.files }` with no suite, whatever `suites` option it gets; test files in `Files` are not added.
  - `preDispatch` returns `{ word: 'passes', from: 'own' }` for it.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change the result for any other Card; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-49|R150-50|R169-11)\]" core/tools/workflow-core/tests/acceptance/p47-s04.test.mjs` and `node --test --test-reporter=tap tests/unit/own-tests-core.test.mjs` exit 0; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - New acceptance tests are linted in full; a locked test only may not get worse

- **Kind:** build
- **Goal:** `focused-lint.mjs tests check|fix <slug> <PNN> <SNN>` checks the Card's `Acceptance tests`: a file that is not in the locked commit in full, and a locked file only for errors and `Lint Exception`s that it did not have at the lock.
- **Depends on:** S01
- **Tier:** senior - pins the comparison with the lock and must never let `fix` reach a locked file
- **Scenarios:**
  - Base: the base of S01 in the `standard` lane, with `Tests locked` naming a commit that holds `tests/acceptance/p01-s01.test.mjs`: unformatted, with 3 `no-unused-vars` errors and one `Lint Exception` that gives no reason. HEAD is a later commit with the same file. Card S02 is `build` with `Acceptance tests` `tests/acceptance/p04-s02.test.mjs`, which is untracked. Card S03 is `test-fix`, `Scope: fixture`, with `Acceptance tests` `tests/acceptance/p01-s01.test.mjs`. The synthetic script honors `--at <ref>`.
  - R196-01: Given `tests/acceptance/p04-s02.test.mjs` holds a `no-unused-vars` error at line 2, is unformatted, and holds a `line` exception for `no-shadow` with a reason at line 6 that S02 does not plan, when `tests check calc P04 S02` runs, then it exits 1 and stdout is exactly its `lint:` line, its `format:` line, `exception: tests/acceptance/p04-s02.test.mjs:6 no-shadow - unplanned, only senior-engineer may add one`, and `Lint checked: 1 files`; with an `add` line for it on S02, the `exception:` line is gone (failure).
  - R196-02: Given the lint script's `fix` removes the error and formats the file, when `tests fix calc P04 S02` runs with no exception in the file, then it exits 0 with `Lint checked: 1 files`, and the lint script ran with `fix -- tests/acceptance/p04-s02.test.mjs`.
  - R196-03: Given the working tree of `tests/acceptance/p01-s01.test.mjs` changes one spawn option on a line above the errors, so that all 3 move, when `tests check calc P04 S03` runs, then it exits 0 and stdout is exactly `Lint checked: 1 files`.
  - R196-04: Given the edit also adds a fourth `no-unused-vars` error with another message, when `tests check calc P04 S03` runs, then it exits 1 and prints exactly one `lint:` line, which names the added error, and no `format:` line; given the edit removes one `no-unused-vars` error and adds one `no-shadow` error, then exactly one line, for `no-shadow`, is printed (failure).
  - R196-05: Given the edit adds a second `Lint Exception` for `no-shadow` with a reason, when `tests check calc P04 S03` runs, then the only miss line is its `unplanned, only senior-engineer may add one` line (failure).
  - R196-06: Given S02's `Acceptance tests` also list `tests/acceptance/fixtures/p04-s02/`, which holds `bad.mjs` with an error, when `tests check calc P04 S02` runs, then no line names `bad.mjs` and no lint script call holds a path under that folder.
  - R196-07: Given `- Lane: small` and S03's file with 3 errors committed at HEAD, when `tests check calc P04 S03` runs with an edit that adds none, then it exits 0 and the baseline call holds `--at HEAD`; given the `standard` lane, then it holds `--at` with the `Tests locked` commit.
  - R196-08: Given no `lint.workflow.json`, when `tests check calc P04 S02` runs, then it exits 0 with empty stdout and no lint script starts; given a `Tests locked` commit that does not exist, then `tests fix calc P04 S02` exits 3 with exactly `focused-lint: cannot read Tests locked <sha>` and no lint script starts; given `tests format calc P04 S02` or `tests check calc P04`, then it exits 2 (failure).
  - Q-locked-tests-stay-as-they-are: Given one Card whose `Acceptance tests` list both files, when `tests fix` runs on it, then `tests/acceptance/p01-s01.test.mjs` keeps its bytes, and no lint script call with `fix` or `format` names it; with `core.ignorecase` `true`, a Card that spells it `tests/acceptance/P01-S01.test.mjs` gives the same result.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p47-s05.test.mjs`
- **Files:** create `core/skills/pull-work/scripts/lint-tests.mjs`; edit `core/skills/pull-work/scripts/focused-lint.mjs`, `core/skills/pull-work/scripts/lint-core.mjs`, `tests/unit/lint-core.test.mjs`, `core/skills/pull-work/scripts/lint-exception-core.mjs`, `tests/unit/lint-exception-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/focused-lint.mjs:95 - focused(): the Card lookup, the exception plan, and the printed lines`; `core/skills/pull-work/scripts/oracle-edit.mjs:50 - readInputs(): the Lane and Tests locked lines`; `core/skills/pull-work/scripts/lint-exception-core.mjs:85 - newOfGroup()`
- **Decisions:**
  - `lint-tests.mjs` holds the shell of the verb; `focused-lint.mjs` parses the arguments and prints. The usage text gains `       node focused-lint.mjs tests check|fix <slug> <PNN> <SNN>`.
  - The locked ref is `HEAD` in the `small` lane or without a `Tests locked` sha, else that sha. When `git rev-parse --verify --quiet <sha>^{commit}` fails, the verb exits 3 before any lint script starts.
  - The paths are the Card's `Acceptance tests` without each entry that ends in `/` or is a folder on disk, and without each path under such an entry. A path is locked when `pathsAtRef(root, <ref>, ...)` finds it, with `core.ignorecase`; every other path is new.
  - New paths get `runLint(root, <check or fix>, <new>)`; locked paths get `runLint(root, 'check', <locked>)` and, only when that run holds an error or an exception, `runLint(root, 'check', <their names at the ref>, { at: <ref> })`. An empty list starts no run. A lint stop prints `Lint stopped: <cause>` and exits 3.
  - `lint-core.mjs` exports `addedErrors(errors, before, ignoreCase = false)`: per path and rule, each `before` error first pairs with one current error of the same one-space message, then the left-over `before` errors pair with left-over current ones from the top line down; the unpaired current ones are returned. Their number is the current count minus the count before, never below 0.
  - `exceptionMisses` gets the option `locked` (paths, default `[]`): in such a file `names no rule` and `gives no reason` apply only to new exceptions. `before` holds the exceptions at the ref, `engineer` is `null`.
  - The printed lines are `missLines` of the new files' result and the locked files' added errors together, then the exception lines, then `Lint checked: <n> files` over all covered files. `unformatted` of a locked file is dropped.
- **Do not:** edit `core/tools/workflow-core/tests/**`; run `fix` or `format` on a locked path; change the output of any other verb; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R196-01|R196-02|R196-03|R196-04|R196-05|R196-06|R196-07|R196-08|Q-locked-tests-stay-as-they-are)\]" core/tools/workflow-core/tests/acceptance/p47-s05.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-core.test.mjs tests/unit/lint-exception-core.test.mjs` exit 0; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - A mutation fix Card names the old lint errors of its unit suites

- **Kind:** build
- **Goal:** with a `Lint Config`, `mutation-round.mjs` writes the old lint errors of a round's unit suites into the new fix Card's `Old lint fixes` field, in the first round and in each later one.
- **Depends on:** S01
- **Tier:** junior - one call and one optional field in the existing Card builder
- **Scenarios:**
  - Base: the base of locked `p45-s03.test.mjs`, whose lint script also reports the errors that marker comments in a file state.
  - R195-15: Given the unit suite `tests/unit/total.test.mjs` holds 2 old lint errors, when `open calc P04` runs with a surviving mutant, then it exits 3, the new fix Card holds `- **Old lint fixes:**` followed by exactly the 2 sub-bullets `<path>:<line> <rule> - <message>`, with the line numbers after the formatting commit, and its `Decisions` line holds `fix each line under Old lint fixes without changing what an assertion checks`; plan.md holds no other new Card.
  - R195-16: Given round 1 fails, which puts the suite back to its round base, and the lint script then reports only one of these errors, when `fail calc P04 --reason "x"` runs, then the round 2 Card's `Old lint fixes` field holds exactly that one, from a new lint run and not copied from round 1.
  - R195-17: Given the suite holds no old lint error, or the repository has no `lint.workflow.json`, when `open calc P04` runs, then the Card holds no `Old lint fixes` line and its `Decisions` line is the one written before this phase.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p47-s06.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `core/skills/pull-work/scripts/mutation-round.mjs:125 - stoppedByLint() and formatRound(): the stop that reverts the rounds`; `core/skills/pull-work/scripts/mutation-round.mjs:304 - buildCard() and its optional guardrails field`
- **Decisions:**
  - After `formatRound` and before the Card is built, both callers run `oldLint(process.cwd(), <unit suites>)`. A stop reverts the rounds and prints the `setupStop`-style lines exactly as `stoppedByLint` does, and exits 1.
  - `buildCard` gets `oldFixes` (default `[]`, the `entryLine` texts). When it is not empty, the field stands directly after `Guardrails` and before `Confirmed equivalents`, and `; fix each line under Old lint fixes without changing what an assertion checks` ends the `Decisions` line. When it is empty, the Card is byte-identical to before.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change the order of the existing Card fields, the `Dispatch:` output, or the caps; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R195-15|R195-16|R195-17)\]" core/tools/workflow-core/tests/acceptance/p47-s06.test.mjs` exit 0; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - `/work-planner` and the phase format state how old lint errors and new tests are handled

- **Kind:** build
- **Goal:** the planner's steps for old lint errors, cleanup Cards, and new acceptance tests, and the matching phase-file fields, are stated as stable markers.
- **Depends on:** S02, S03, S04, S05
- **Tier:** junior - text edits whose lines and markers are pinned below
- **Scenarios:**
  - R195-18: Given `core/skills/work-planner/SKILL.md`, when it is read, then it has a `## Old Lint Errors` section with bullets that start `- Run:`, `- Place:`, `- Cleanup Card:`, `- Exception:`, `- Locked tests:`, and `- Header:`; `- Run:` holds `card-review.mjs old <slug> <PNN>` and `--setup`; `- Cleanup Card:` holds `Restores: cleanup - old lint errors in <path>`, `Suites`, and `Depends on`; in `### Phase Review` a line naming `## Old Lint Errors` stands after `0. Planning sweeps:` and before `0a. Card Check:`, and step 5 of `### Plan` names `## Old Lint Errors` before `## Card Check`.
  - R195-19: Given `core/skills/work-planner/references/PHASE-FORMAT.md`, when it is read, then `## Phase Header` has one line that starts `- **Old lint errors:**` and holds `in Cards:` and `cleanup Cards:`; `## Card Schema` has one line each that starts `- **Old lint fixes**` and `- **Suites**`; the `- **Restores:**` line of `## Card Schema` holds `cleanup - old lint errors in <path>`; the `passes` bullet of `## Pre-Dispatch Check` names the cleanup Card, and its `fails` bullet excepts it.
  - R196-09: Given `core/skills/work-planner/SKILL.md`, when `### Phase Review` is read, then one line starts `1b.`, stands after `1a.` and before `2.`, and holds `focused-lint.mjs tests fix <slug> <PNN> <SNN>`, `earlier run`, `once`, `named item`, and `planned`.
  - R196-10: Given `core/user-interaction.md`, when `## Checkpoint` is read, then one bullet starts `- **Lint misses:**` and holds `approve all` and `planned`; given PHASE-FORMAT's `## Fixture Repair Check`, then one line holds `focused-lint.mjs tests check <slug> <PNN> <SNN>`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p47-s07.test.mjs`
- **Files:** edit `core/skills/work-planner/SKILL.md`, `core/skills/work-planner/references/PHASE-FORMAT.md`, `core/user-interaction.md`
- **Patterns:** `core/skills/work-planner/SKILL.md - ## Planning Sweeps: a section whose bullets start with a plain label`; `core/skills/work-planner/references/PHASE-FORMAT.md - the - **Lint exceptions** schema line`; `core/user-interaction.md - the - **Unresolved Cards:** bullet`
- **Decisions:**
  - `## Old Lint Errors` stands directly before `## Card Check`. Its bullets state:
    - `- Run:` with a `Lint Config`, in both lanes, run `node .github/skills/work-planner/scripts/card-review.mjs old <slug> <PNN>` (add `--setup` before `Setup-Card Approval`) after the planning sweeps and before `## Card Check`, and again when a Card's `Files` change; exit 3 prints its lines and stops as Lint setup does; without a `Lint Config` it prints nothing and no line or field is written.
    - `- Place:` an error joins the Card, as one sub-bullet `<path>:<line> <rule> - <message>` of its `Old lint fixes` field, when every old error of the file is marked `(automatic)`, stands in a function or top-level code the Card changes anyway, or is fixed in place with no function split, merged, or moved and no parameter list changed; otherwise the file gets one cleanup Card. The first Card in Card order that edits the file takes the fix. A `setup` Card always takes it itself.
    - `- Cleanup Card:` one per file: `## SNN - Clean up lint errors in <path>`, `Kind: fix`, `Restores: cleanup - old lint errors in <path>`, `Files: edit <path>`, `Suites` with each existing suite that exercises the file, no behavior change; every Card that edits the file names it in `Depends on`; it is no slice for the `small` lane's limit of 2.
    - `- Exception:` instead of a fix, propose a planned `add` or `remove` line in the Card's `Lint exceptions`; the error keeps its `Old lint fixes` line.
    - `- Locked tests:` no Card cleans up a locked test, and a cleanup changes none.
    - `- Header:` write the phase header's `Old lint errors` line; `card-review.mjs ready` prints the line it must be. The Checkpoint shows it with the cleanup Cards and the Cards that take a fix, and adds no question.
  - In `### Phase Review`, an indented bullet under step 0 names `## Old Lint Errors`; the texts `0. Planning sweeps:` and `0a. Card Check:` stay. Step 5 of `### Plan` gets `Run `## Old Lint Errors` with `--setup`, then` before its `## Card Check` sentence.
  - Step `1b.`: with a `Lint Config`, run `node .github/skills/pull-work/scripts/focused-lint.mjs tests fix <slug> <PNN> <SNN>` for each presented Card with `Acceptance tests`, also when an earlier run wrote them, and again for a Card whose tests are written or changed while the Checkpoint is discussed, before that Card is approved; on exit 1 the author corrects the files once and the same command runs again; when it still exits 1, the Checkpoint shows the miss lines with that Card and discusses it as a named item, also after approve all, and it stays `planned` until `tests check` exits 0; exit 3 stops as Lint setup does.
  - PHASE-FORMAT: header line `- **Old lint errors:** <n> in <m> files; in Cards: <SNN> (<k>)[, ...]; cleanup Cards: <SNN> (<path>, <k>)[, ...]`, an empty list `none`, `- **Old lint errors:** none` with 0 errors, only with a `Lint Config`, before `- **Card Check:**`. `- **Old lint fixes** (optional, only with a Lint Config):` the old lint errors this Card fixes, one sub-bullet `<path>:<line> <rule> - <message>` each; line numbers can move after formatting. `- **Suites** (cleanup Cards only):` the existing suites that exercise the file, each a backticked path, or `none`.
  - PHASE-FORMAT `## Card Schema`: the `- **Restores:**` line keeps its text and adds `; or `cleanup - old lint errors in <path>` for a cleanup Card`; the `- **Kind:**` line's `fix` clause becomes `` `fix` (restores failing scenarios, or fixes the old lint errors of one file as a cleanup Card)``.
  - PHASE-FORMAT `## Pre-Dispatch Check`: the `fails` bullet replaces `the `Restores` IDs for `fix`` with `the `Restores` IDs for a `fix` Card that is no cleanup Card`. The `passes` bullet reads `every test passes, as for `verify` cards and cleanup Cards; a failure sets the slice `blocked``, and keeps its Revise clause for `verify` cards. `## Fixture Repair Check`: a new bullet, second in the list, `with a Lint Config, `node .github/skills/pull-work/scripts/focused-lint.mjs tests check <slug> <PNN> <SNN>` exits 0`.
  - `core/user-interaction.md`: `- **Lint misses:** a Card whose new acceptance tests still have a lint or format miss is discussed as a named item even after approve all; it ends approved only after the check passes, otherwise it stays `planned`.`
- **Do not:** edit `core/tools/workflow-core/tests/**`; name a lint or format tool; renumber a step or change a line that starts `0. Planning sweeps:`, `0a. Card Check:`, `1.`, `1a.`, or `2.`, except to add the bullet and the step above; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R195-18|R195-19|R196-09|R196-10)\]" core/tools/workflow-core/tests/acceptance/p47-s07.test.mjs` exit 0; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - `/pull-work` and the agents take old lint errors along and share one retry for test misses

- **Kind:** build
- **Goal:** the old-lint check for Cards that `/pull-work` writes or extends, the stop for a missed old lint error, and the lint check in Fixture Repair with its shared retry are stated as stable markers.
- **Depends on:** S01, S04, S05
- **Tier:** junior - text edits whose lines and markers are pinned below
- **Scenarios:**
  - R195-20: Given `core/skills/pull-work/SKILL.md`, when `## Dispatch` is read, then one bullet starts `- Old lint errors:` and holds `focused-lint.mjs old pull-work <slug>`, `Old lint fixes`, `Files add:`, `Review`, `no cleanup Card`, and `no question`; and one bullet starts `- Cleanup Card:` and holds `Restores: cleanup`, `Suites`, and `locked test`.
  - R195-21: Given the `- Retry:` line of `## Escalation` and the `Exit 0: write one` line of `## Review`, when they are read, then each names `- Old lint errors:`.
  - R99-35: Given `core/agents/junior-engineer.agent.md` and `core/agents/senior-engineer.agent.md`, when they are read, then each has exactly one line that starts `- **Missed old lint error:**` and holds `Old lint fixes`, `stop`, and `Files`; each `- **Lint fixes:**` line names `Missed old lint error`; only the senior line that starts `- **Missed old lint error:**` holds `stop report` and `Decisions`; and `core/agents/phase-lead.agent.md`'s `retry` line under `## Senior stop` names a missed old lint error.
  - R147-100: Given `core/skills/pull-work/SKILL.md`, when step 2 of `## Fixture Repair` is read, then it holds `oracle-edit.mjs check <slug> <SNN>`, `focused-lint.mjs tests check <slug> <PNN> <SNN>`, and `done-when.mjs own <slug> <PNN> <SNN>` in this order.
  - R147-101: Given the `- Tag retry:` line, when it is read, then it holds `focused-lint.mjs tests check`, `` `Scope: fixture` ``, and `exit 1`; and the `- Reject:` line holds `lint or format miss` (failure).
  - Q-bounded-tag-retry-lint: Given the `- Tag retry:` line, when it is read, then it holds `share one retry` and `at most once per Card in a run`, and no other line of `## Fixture Repair` starts a second retry with `once more`.
  - R196-11: Given `core/agents/test-author.agent.md`, when it is read, then one line starts `- Lint:` and holds `focused-lint.mjs tests fix`, `locked`, and `Lint exceptions`; and the `Scope: regression` bullet holds `lint or format miss`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p47-s08.test.mjs`
- **Files:** edit `core/skills/pull-work/SKILL.md`, `core/agents/junior-engineer.agent.md`, `core/agents/senior-engineer.agent.md`, `core/agents/phase-lead.agent.md`, `core/agents/test-author.agent.md`
- **Patterns:** `core/skills/pull-work/SKILL.md - the - Formatting: bullet of ## Dispatch`; `core/agents/junior-engineer.agent.md - the - **Lint exceptions:** line`; `core/skills/pull-work/SKILL.md - the - Tag retry: line`
- **Decisions:**
  - `- Old lint errors:` with a `Lint Config`, before a `Review` fix Card is committed, run `node .github/skills/pull-work/scripts/focused-lint.mjs old pull-work <slug> <Files paths>`, and for a retry with its `Files add:` paths only; on exit 1 each printed line, without `Old lint error: `, becomes a sub-bullet of the Card's `Old lint fixes` field; no cleanup Card is planned and no question is asked; exit 3 prints its lines and stops as the Lint setup stop does. Mutation fix Cards need no such run, because `mutation-round.mjs` does it.
  - `- Cleanup Card:` a `fix` Card with `Restores: cleanup - old lint errors in <path>` changes no behavior; its `Suites` pass before and after it. When a locked test fails after it, here or at the `Gate`, the cleanup is wrong: it is redone so that the test passes unchanged, or the line gets a `Lint Exception` within the engineer's limits; the locked test is never changed.
  - The `- Retry:` line and the `Exit 0: write one` line each get a short clause that runs `- Old lint errors:` after their settings check. Their other text stays.
  - Fixture Repair step 2 runs `focused-lint.mjs tests check` between the two existing commands. `- Tag retry:` keeps its text and adds: with a `Lint Config`, an exit 1 of `focused-lint.mjs tests check` on a `Scope: fixture` or `Scope: regression` Card is handled the same way with its `lint:`, `format:`, and `exception:` lines as the misses, when `oracle-edit.mjs check` reports no miss other than a tag miss; both kinds of miss share one retry. When `oracle-edit.mjs check` reports only tag misses, `tests check` still runs, so that `test-author` gets both kinds at once. Exit 3 stops as the Lint setup stop does. `- Reject:` says `a second tag, lint or format miss`.
  - junior line: `- **Missed old lint error:** when `Done when` holds a `focused-lint.mjs check` command, run it once before your first edit and before any `fix`; what it reports then is old. Fix every line under `Old lint fixes`; an old lint error in the Card's `Files` that the Card does not name, in code the Card does not change, is a stop: report its path, line, and rule, and neither fix nor except it.` Senior line: the same, and it may fix one that the stop report it was given or the Card's `Decisions` name.
  - The `- **Lint fixes:**` line of both engineer files keeps its text, except that its end `fix what remains by hand.` is replaced by `fix what remains by hand; both only after the check of the `Missed old lint error` line found no stop.`
  - `phase-lead.agent.md`: the `retry` line adds that a missed old lint error goes into `Decisions add:` with its path, line, and rule.
  - `test-author.agent.md` `- Lint:` with a `lint.workflow.json`, run the `focused-lint.mjs tests fix <slug> <PNN> <SNN>` command the caller gives, or the caller's miss lines on a retry, and correct what is left in new files and in the lines this Card adds; never change a locked line only for lint or format; add only the `Lint exceptions` that the Card plans. Callers in `/pull-work` give this command with the Card. In the `Scope: regression` bullet, the sentence part `On a tag retry, change only the new cases' titles` is replaced by `On a tag retry, change only the new cases' titles and, for a lint or format miss, the lines of the new cases or new files that the miss names`; the rest of the bullet stays.
- **Do not:** edit `core/tools/workflow-core/tests/**`; name a lint or format tool; change the `- Lint setup:`, `- Formatting:`, `- Exit 3:`, or `- **Lint exceptions:**` lines; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R195-20|R195-21|R99-35|R147-100|R147-101|Q-bounded-tag-retry-lint|R196-11)\]" core/tools/workflow-core/tests/acceptance/p47-s08.test.mjs` exit 0; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - Kill P47 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `28331c9dbab7124ef1ee3fb9bfdb94cb5c2fc010`
- **Targets:**
  - `core/skills/pull-work/scripts/own-tests-core.mjs:29:MethodExpression` - `core/skills/pull-work/scripts/own-tests-core.mjs:29` MethodExpression -> `line.endsWith('- **Old lint fixes:**')`
  - `core/skills/pull-work/scripts/own-tests-core.mjs:30:ConditionalExpression#4` - `core/skills/pull-work/scripts/own-tests-core.mjs:30` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/own-tests-core.mjs:30:EqualityOperator#2` - `core/skills/pull-work/scripts/own-tests-core.mjs:30` EqualityOperator -> `i <= lines.length`
  - `core/skills/pull-work/scripts/own-tests-core.mjs:150:ConditionalExpression` - `core/skills/pull-work/scripts/own-tests-core.mjs:150` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/own-tests-core.mjs:164:ConditionalExpression` - `core/skills/pull-work/scripts/own-tests-core.mjs:164` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/lint-core.mjs:151:Regex` - `core/skills/pull-work/scripts/lint-core.mjs:151` Regex -> `/(?:\.\/+)+/`
  - `core/skills/pull-work/scripts/lint-core.mjs:151:Regex#2` - `core/skills/pull-work/scripts/lint-core.mjs:151` Regex -> `/^(?:\.\/)+/`
  - `core/skills/pull-work/scripts/lint-core.mjs:151:Regex#3` - `core/skills/pull-work/scripts/lint-core.mjs:151` Regex -> `/^(?:\.\/+)/`
  - `core/skills/pull-work/scripts/lint-core.mjs:152:Regex#2` - `core/skills/pull-work/scripts/lint-core.mjs:152` Regex -> `/\s/g`
  - `core/skills/pull-work/scripts/lint-core.mjs:152:StringLiteral` - `core/skills/pull-work/scripts/lint-core.mjs:152` StringLiteral -> `""`
  - `core/skills/pull-work/scripts/lint-core.mjs:160:AssignmentOperator` - `core/skills/pull-work/scripts/lint-core.mjs:160` AssignmentOperator -> `others -= 1`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:126:ArrayDeclaration#2` - `core/skills/pull-work/scripts/lint-exception-core.mjs:126` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:4:Regex` - `core/skills/pull-work/scripts/old-lint-core.mjs:4` Regex -> `/\d{4}-\d{2}-\d{2}$/`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:4:Regex#8` - `core/skills/pull-work/scripts/old-lint-core.mjs:4` Regex -> `/^\d{4}-\d{2}-\d{2}/`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:7:ConditionalExpression` - `core/skills/pull-work/scripts/old-lint-core.mjs:7` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:17:ConditionalExpression` - `core/skills/pull-work/scripts/old-lint-core.mjs:17` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:35:ConditionalExpression#3` - `core/skills/pull-work/scripts/old-lint-core.mjs:35` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:60:Regex` - `core/skills/pull-work/scripts/old-lint-core.mjs:60` Regex -> `/(.+?):(\d+) (.+?)(?: - .*)?$/s`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:60:Regex#4` - `core/skills/pull-work/scripts/old-lint-core.mjs:60` Regex -> `/^(.+?):(\d) (.+?)(?: - .*)?$/s`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:65:Regex` - `core/skills/pull-work/scripts/old-lint-core.mjs:65` Regex -> `/(?:\.\/)+/`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:65:Regex#2` - `core/skills/pull-work/scripts/old-lint-core.mjs:65` Regex -> `/^(?:\.\/)/`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:68:MethodExpression` - `core/skills/pull-work/scripts/old-lint-core.mjs:68` MethodExpression -> `text`
  - `core/skills/work-planner/scripts/card-review-core.mjs:390:StringLiteral` - `core/skills/work-planner/scripts/card-review-core.mjs:390` StringLiteral -> `""`
  - `core/skills/work-planner/scripts/card-review-core.mjs:412:ConditionalExpression#2` - `core/skills/work-planner/scripts/card-review-core.mjs:412` ConditionalExpression -> `true`
- **No coverage:**
  - `core/skills/pull-work/scripts/own-tests-core.mjs` - 3 no-coverage mutants on lines 164
- **Waived:** 4
- **Critique:** none
- **Confirmed equivalents:**
  - `core/skills/pull-work/scripts/old-lint-core.mjs:4:Regex#8` - no input found that tells the two apart in 135,000 strings, all prefixes of the ISO form, the only strings that can pass startsWith
  - `core/skills/pull-work/scripts/old-lint-core.mjs:17:ConditionalExpression` - the mutant replaces only until !== null; DATE.test(null) is false, so isDate(null) is false and the condition is unchanged
  - `core/skills/pull-work/scripts/old-lint-core.mjs:60:Regex` - with the s flag and lazy (.+?), any match starting later implies a match at position 0; all 2,396,745 strings up to length 7 gave identical captures
- **Verdict:** reject
- **Claims:**
  - `core/skills/pull-work/scripts/old-lint-core.mjs:4:Regex#8` - without $, only a suffix that is a prefix of THH:mm:ss.sssZ could pass the toISOString().startsWith(text) check, and appending T00:00:00Z to it gives an unparseable date, so isDate still returns false
  - `core/skills/pull-work/scripts/old-lint-core.mjs:17:ConditionalExpression` - replacing until !== null with true changes nothing, because isDate(null) is already false
  - `core/skills/pull-work/scripts/old-lint-core.mjs:60:Regex` - without ^, the lazy (.+?) with the s flag still matches from position 0 whenever any later position could match, so the captures are the same
- **Waiver drafts:**
  - `core/skills/pull-work/scripts/old-lint-core.mjs:4:Regex#8` - `{"file":"core/skills/pull-work/scripts/old-lint-core.mjs","mutator":"Regex","source":"const DATE = /^\\d{4}-\\d{2}-\\d{2}$/;","diff":"/^\\d{4}-\\d{2}-\\d{2}/","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/old-lint-core.mjs:4:Regex#8`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:17:ConditionalExpression` - `` {"file":"core/skills/pull-work/scripts/old-lint-core.mjs","mutator":"ConditionalExpression","source":"  if (until !== null && isDate(until) && until < today) found.push(`date ${until} has passed`);","diff":"true","occurrences":[1]} `` - 1 survivors: `core/skills/pull-work/scripts/old-lint-core.mjs:17:ConditionalExpression`
  - `core/skills/pull-work/scripts/old-lint-core.mjs:60:Regex` - `{"file":"core/skills/pull-work/scripts/old-lint-core.mjs","mutator":"Regex","source":"const TAKEN = /^(.+?):(\\d+) (.+?)(?: - .*)?$/s;","diff":"/(.+?):(\\d+) (.+?)(?: - .*)?$/s","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/old-lint-core.mjs:60:Regex`
- **Files:** edit `tests/unit/card-review-core.test.mjs`; edit `tests/unit/lint-core.test.mjs`; edit `tests/unit/lint-exception-core.test.mjs`; edit `tests/unit/old-lint-core.test.mjs`; edit `tests/unit/own-tests-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/card-review-core.test.mjs tests/unit/lint-core.test.mjs tests/unit/lint-exception-core.test.mjs tests/unit/old-lint-core.test.mjs tests/unit/own-tests-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/pull-work/scripts/old-lint-core.mjs:4:Regex#8`, `core/skills/pull-work/scripts/old-lint-core.mjs:17:ConditionalExpression`, `core/skills/pull-work/scripts/old-lint-core.mjs:60:Regex`
- **Rerun waived:** 4
- **Rerun summary:** Mutation: stryker-node-esm - 5 files, 2304 killed, 7 survived, 0 no coverage, score 99.7%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 1 failed - reviewer rejected: tests/unit/lint-core.test.mjs:324 - it asserts that d/./a.src and d/a.src are different files. They are the same file, the spec does not require this (R196 counts per rule and file), and a correct change that normalizes paths would fail the test. Fix: use two files that really differ, { file: "d./a.src" } against a before-error in da.src, expecting the current error to be returned; the unanchored mutant turns d./a.src into da.src, so it is still killed. Keep the use of the variable at line 323 consistent with the new name.; tests/unit/old-lint-core.test.mjs:107 - same problem (d/./a.src:3 r must not take d/a.src). Fix: assert.deepEqual(left([entry(3, "da.src")], ["d./a.src:3 r"]), ["da.src:3 r"]), which still kills the unanchored /(?:\.\/)+/ mutant.

## S10 - Kill P47 mutation survivors, round 2

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 2 of 3
- **Round base:** `0e3826c1e90b93426e174f24bfb47d854cdc4134`
- **Targets:** none
- **Waived:** 4
- **Critique:**
  - tests/unit/lint-core.test.mjs:324 - it asserts that d/./a.src and d/a.src are different files. They are the same file, the spec does not require this (R196 counts per rule and file), and a correct change that normalizes paths would fail the test. Fix: use two files that really differ, { file: "d./a.src" } against a before-error in da.src, expecting the current error to be returned; the unanchored mutant turns d./a.src into da.src, so it is still killed. Keep the use of the variable at line 323 consistent with the new name.
  - tests/unit/old-lint-core.test.mjs:107 - same problem (d/./a.src:3 r must not take d/a.src). Fix: assert.deepEqual(left([entry(3, "da.src")], ["d./a.src:3 r"]), ["da.src:3 r"]), which still kills the unanchored /(?:\.\/)+/ mutant.
- **Confirmed equivalents:** none
- **Verdict:** approve
- **Files:** edit `tests/unit/card-review-core.test.mjs`; edit `tests/unit/lint-core.test.mjs`; edit `tests/unit/lint-exception-core.test.mjs`; edit `tests/unit/old-lint-core.test.mjs`; edit `tests/unit/own-tests-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/card-review-core.test.mjs tests/unit/lint-core.test.mjs tests/unit/lint-exception-core.test.mjs tests/unit/old-lint-core.test.mjs tests/unit/own-tests-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/pull-work/scripts/old-lint-core.mjs:4:Regex#8`, `core/skills/pull-work/scripts/old-lint-core.mjs:17:ConditionalExpression`, `core/skills/pull-work/scripts/old-lint-core.mjs:60:Regex`
- **Rerun waived:** 4
- **Rerun summary:** Mutation: stryker-node-esm - 5 files, 2304 killed, 7 survived, 0 no coverage, score 99.7%
- **Rerun log:** `reports/mutation/stryker.log`

## S11 - The `card-review.mjs` usage text keeps its first line and names `old` on a second one

- **Kind:** fix
- **Goal:** the usage text of `card-review.mjs` starts with the exact line that the locked tests expect and names the `old` command on a line of its own.
- **Depends on:** S02
- **Tier:** junior - one constant in one file, with both lines pinned
- **Restores:** R174-10 in `core/tools/workflow-core/tests/acceptance/p39-s01.test.mjs`, R176-01 in `core/tools/workflow-core/tests/acceptance/p39-s01.test.mjs` - gate suite: both tests expect a usage line that ends in `|ready <slug> <PNN> [--setup]>`, and `|old <slug> <PNN> [--setup]` was added before its closing `>`
- **Files:** edit `core/skills/work-planner/scripts/card-review.mjs`
- **Patterns:** `core/skills/pull-work/scripts/focused-lint.mjs:23 - const USAGE: one line per command form, joined with a line break and indented by seven spaces`
- **Decisions:**
  - The first line is exactly `usage: node card-review.mjs <report <slug> <PNN> <report-file> <SNN>... [--recheck]|due <slug> <PNN> [--setup]|record <slug> <PNN> <SNN>...|ready <slug> <PNN> [--setup]>`.
  - The second line is exactly `       node card-review.mjs old <slug> <PNN> [--setup]`.
  - This replaces the usage sentence in the last `Decisions` line of S02. The `old` command, its output, and its exit codes stay as they are.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change any command, output line, or exit code other than the usage text; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R174-10|R176-01)\]" core/tools/workflow-core/tests/acceptance/p39-s01.test.mjs` exits 0; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S12 - Regression cases for S13

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R196-12
- **Restores:** R196-12
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p47-s12.test.mjs`
- **Goal:** `/pull-work` gives `test-author` the lint command for new tests with the Card (R196, R147). The merged finding: step 1 of `## Fixture Repair` dispatches `test-author` without the `focused-lint.mjs tests fix <slug> <PNN> <SNN>` command that `test-author` is told its caller gives, so a lint or format miss is first found by `tests check` and uses up the Card's one shared retry. Read `core/skills/pull-work/SKILL.md` through stable markers only, as `p47-s08.test.mjs` does. Failing input:
  - R196-12: in `## Fixture Repair`, the one line that starts `1.` and dispatches `test-author` must hold `Lint Config` and `focused-lint.mjs tests fix <slug> <PNN> <SNN>`. Today: it holds neither.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R196-12)\]" core/tools/workflow-core/tests/acceptance/p47-s12.test.mjs` exits 0; 1 target test runs
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Verdict:** approve

## S13 - Review round 1 fix: a command that an agent expects from its caller is missing from the caller's dispatch step

- **Kind:** fix
- **Goal:** step 1 of `## Fixture Repair` in `core/skills/pull-work/SKILL.md` gives `test-author` the `focused-lint.mjs tests fix` command with the Card. This reaches: `test-fix` Cards with `Scope: regression` (Review rounds) and `Scope: fixture` (Triage, or a `senior-engineer` stop with `fixture repair`); lanes `standard` and `small`; only with a `Lint Config`; the first `test-author` dispatch of the Card in a run; a new test file with a fixable lint error or wrong format, and a new case or edit in a locked file that adds a lint error.
- **Depends on:** S12
- **Tier:** junior - one clause added to one line of one file
- **Restores:** R196-12; review - step 1 of `## Fixture Repair` dispatches `test-author` without the `focused-lint.mjs tests fix <slug> <PNN> <SNN>` command that `test-author` is told the caller gives, so a lint or format miss is first found by `tests check` and uses up the Card's one shared retry; reaches test-fix Cards with Scope: regression (Review rounds) and Scope: fixture (Triage, or a senior-engineer stop with fixture repair); lanes standard and small; only with a Lint Config; the first test-author dispatch of the Card in a run; a new test file with a fixable lint error or wrong format, and a new case or edit in a locked file that adds a lint error
- **Pre-fix:** 0c34722e650f46e23a8f2170642cd76fe148e647
- **Files:** edit `core/skills/pull-work/SKILL.md`
- **Patterns:** `core/skills/pull-work/SKILL.md:106 - step 1 of ## Fixture Repair, which dispatches test-author`; `core/skills/pull-work/SKILL.md:107 - step 2: how the sibling command focused-lint.mjs tests check is written`; `core/agents/test-author.agent.md:30 - the - Lint: line that states what the caller gives`
- **Decisions:**
  - Step 1 keeps its text and adds at its end that with a `Lint Config`, `test-author` also gets the command `node .github/skills/pull-work/scripts/focused-lint.mjs tests fix <slug> <PNN> <SNN>` to run after it writes the tests. `/pull-work` only hands the command over and does not run it.
  - Step 1 stays one line, and `.workflow/language.md` stays after `the spec path` (locked `[R33-05]`: exactly 2 numbered lines of the section dispatch `test-author` or `test-reviewer`).
  - The words `once more` stay only on the `- Tag retry:` line of the section (locked `[Q-bounded-tag-retry-lint]`), and step 2 keeps its three commands in order (locked `[R147-100]`).
- **Do not:** edit `core/tools/workflow-core/tests/**` or `core/agents/test-author.agent.md`; name a lint or format tool; change another rule of the file; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R196-12)\]" core/tools/workflow-core/tests/acceptance/p47-s12.test.mjs` exits 0; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
