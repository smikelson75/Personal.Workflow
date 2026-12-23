# P44 - Every Card gets a focused lint and format check

- **Outcome:** with a `Lint Config` in the Project Repo, every Card passes only when its own `Files` are free of lint errors and formatted; a broken lint setup stops the run before anything is written or dispatched. Without a `Lint Config` nothing changes, apart from one reminder line in a `node-esm` Project Repo.
- **Covers:** R193 (all but the `Lint Exception` rules of R197, the R195 and R196 rows, and `--at`), R199 (all but the `Old lint errors:` line, the `Lint exceptions` field, and the formatting commit, which no code writes yet), R98, R99 (lint setup lost during a build), R128 (focused check and lint stop in a mutation fix round), R150, R169 (no focused check before Dispatch), Q-lint-costs-no-tokens-of-its-own (the focused check), Q-no-whole-repository-lint
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; scripts run from the Project Repo root.
  - A `-core.mjs` file is pure: no argv, environment, file, network, process, stdout, stderr, or exit status. Its unit suite starts no process and touches no file.
  - No file under `core/skills/pull-work/`, `core/skills/work-planner/`, or `core/agents/` names a lint or format tool. Synthetic add-ons in tests are named `acme-lint`, for stack `acme-stack`.
  - No file spells the name of the agent-instructions file (locked `[R22-03]`); `readStack` in `mutation-contract.mjs` reads it.
  - Without `lint.workflow.json`, every script prints what it printed before.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R193-03]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - Q-fast-focused-check-observational-not-a-gate: the 5 seconds depend on the real lint tools, which come with `home-repo-workflow` R192. It is observed there and is not a `Gate`.
  - Q-lint-costs-no-tokens-of-its-own: that no agent, lens dispatch, or question is added is agent behavior. S02 checks that the check starts no program but Node.
  - R193: that an engineer runs `fix` only through the Card's own command is agent behavior. S05 checks the line that orders it, and `fix` itself takes its paths only from the Card.
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: none
  - Path case: not applicable - no Card compares paths reported by Git
- **Card Check:** 6 Cards checked (S01, S02, S03, S04, S05, S06); 5 faults fixed (S02, S05, S06); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace workflow-core P44` R193-01 R193-02 R193-03 R193-04 R193-05 R193-06 R193-07 R193-08 R193-09 R199-01 R193-10 R193-11 R193-12 R193-13 R193-14 R193-15 R193-16 R193-17 Q-no-whole-repository-lint Q-lint-costs-no-tokens-of-its-own R193-18 R193-19 R193-20 R199-02 R193-21 R193-22 R193-23 R193-24 R193-25 R193-26 R193-27 R193-28 R193-29 R199-03 R199-04 R199-05 R193-30 R193-31 R193-32 R193-33 R193-34 R193-35 R193-36 R193-37 R193-38 R150-44 R150-45 R150-46
  - lock: `git diff --exit-code <Tests locked> -- core/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - A usable lint setup is checked before a run starts

- **Kind:** build
- **Goal:** `focused-lint.mjs ready <command> <slug>` prints nothing and exits 0 when the lint setup works or there is no `Lint Config`, and otherwise prints `Lint stopped: <cause>` with the next step and exits 3.
- **Depends on:** none
- **Tier:** senior - creates the lint script call that every later Card and Phase builds on
- **Scenarios:**
  - Base: a repository with `Stack: acme-stack`, `lint.workflow.json` `{"addon": "acme-lint", "args": ["--config", "a b&c$(x)"]}`, and the add-on folder `.github/skills/acme-lint/` with `SKILL.md` (`- **Lint stack:** acme-stack`) and `scripts/lint-check.mjs`, which records its arguments and working folder outside the repository.
  - R193-01: Given the base, when `ready work-planner calc` runs, then it exits 0 with empty stdout, and the lint script ran once from the repository root with exactly the arguments `check`, `--config`, `a b&c$(x)`, `--`.
  - R193-02: Given `lint.workflow.json` `{"addon": "acme-lint", "warn": true}`, when `ready work-planner calc` runs, then it exits 3, stdout is one line that starts with `Lint stopped: Lint Config is invalid - ` and names `warn`, then `Continue: run /acme-lint in a fresh Conversation.`; `git status --porcelain` is empty and `HEAD` is unchanged. The same two-line form holds for `args` `"x"` and `args` `[1]` (failure).
  - R193-03: Given a `Lint Config` that is not JSON, that is `[]`, that has no `addon`, or whose `addon` is `../x`, when `ready work-planner calc` and `ready pull-work calc` run, then each exits 3 with a `Lint stopped: Lint Config is invalid - ` line, and the last line is `Correct or delete lint.workflow.json, then rerun /work-planner calc.` or `Correct or delete lint.workflow.json, then rerun /pull-work calc.` (failure).
  - R193-04: Given no add-on folder, a folder whose `SKILL.md` has no `Lint stack` line, or a folder with no `scripts/lint-check.mjs`, when `ready pull-work calc` runs, then it exits 3 and prints `Lint stopped: add-on 'acme-lint' is not installed` and `Continue: run /acme-lint in a fresh Conversation.` (failure).
  - R193-05: Given `Stack: other-stack, third-stack`, when `ready pull-work calc` runs, then it prints `Lint stopped: add-on 'acme-lint' is for stack 'acme-stack' but Stack: is 'other-stack, third-stack'`; with no `Stack:` line the text ends `but Stack: is 'none'` (failure).
  - R193-06: Given the lint script exits 1 with `cause` `acme tool is not installed`, when `ready pull-work calc` runs, then it prints `Lint stopped: acme tool is not installed` and `Continue: run /acme-lint in a fresh Conversation.` (failure).
  - R193-07: Given a lint script that prints 2 JSON lines, prints no JSON, exits 5, exits 0 with 1 error, exits 1 with `cause` `null`, or exits 2 with no error and no unformatted path, when `ready pull-work calc` runs, then each exits 3 with a line that starts with `Lint stopped: lint script broke its contract - ` (failure).
  - R193-08: Given the Home layout (`WORKFLOW_HOME` set) with `acme-lint` under `<home>/.workflow-core/language-addons/acme-stack/`, when `ready pull-work calc` runs, then that lint script runs, also when the Project Repo has its own `.github/skills/acme-lint/`; and with the folder only in the Project Repo it prints `Lint stopped: add-on 'acme-lint' is not installed`.
  - R193-09: Given arguments `ready`, `ready brain-storm calc`, or `nope`, when `focused-lint.mjs` runs, then it exits 2 with a stderr line that starts `usage: node focused-lint.mjs` and empty stdout (failure).
  - R199-01: Given no `lint.workflow.json` and an installed `acme-lint`, when `ready work-planner calc` and `ready pull-work calc` run, then both exit 0 with empty stdout and stderr, and the lint script did not run.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p44-s01.test.mjs`
- **Files:** create `core/skills/pull-work/scripts/lint-core.mjs`, `core/skills/pull-work/scripts/lint-run.mjs`, `core/skills/pull-work/scripts/focused-lint.mjs`, `tests/unit/lint-core.test.mjs`; edit `core/skills/pull-work/scripts/mutation-contract.mjs`
- **Patterns:** `core/skills/pull-work/scripts/mutation-contract.mjs:97 - config checks and detail texts`; `core/skills/pull-work/scripts/mutation-run.mjs:144 - add-on script started with process.execPath and no shell, and the order of the contract checks`; `core/skills/work-planner/scripts/mutation-check.mjs:51 - stack comparison and its text`; `tests/unit/mutation-round-core.test.mjs:1 - unit suite of a pure module`
- **Decisions:**
  - `lint-core.mjs` is pure and exports: `readConfigText(text)` -> `{ kind: 'addon', addon, args }` or `{ kind: 'invalid', detail, addon }`, where `addon` is the given name when it is a string that matches `^[a-z0-9][a-z0-9-]*$` and `null` otherwise; `lintStackOf(skillText)` -> the stack of the first `- **Lint stack:** <stack-id>` line or `null`; `readLintRun({ status, signal, stdout, given })` -> `{ result }`, `{ cause }`, or `{ breach }`.
  - Config details, in this order: `not one JSON object`; `unknown key '<key>'`; `addon must match [a-z0-9][a-z0-9-]*`; `args must be an array of strings`. The name `none` has no special meaning.
  - Breach details, in this order: `ended by <signal>` or `exit code <n>` for any status but 0, 1, and 2; `stdout is not one JSON line`; for status 1 a missing or empty `cause` is `exit 1 with no cause`, and no other field is read; `result field <name> is invalid` for a wrong shape of `files`, `errors`, `unformatted`, `exceptions`, `settings`, or `cause`; `exit <n> with a cause`; `files names a path that was not given`; `exit 0 with errors or unformatted files`; `exit 2 with neither errors nor unformatted files`.
  - Shapes: `line` is an integer of 0 or more; `scope` is `line`, `function`, or `file`; `reason` and `until` are strings or `null`; every other item value is a string, and `rules` is an array of strings. Unknown fields are ignored.
  - `lint-run.mjs` does the file and process work and exports `LINT_CONFIG_FILE` (`lint.workflow.json`), `runLint(root, operation, paths)` -> `null` without a `Lint Config`, `{ stopped: <cause>, addon }`, or `{ result, addon }`; and `setupStop(root, command, slug)` -> `null` or the two stop lines. `runLint` checks config, resolution, and stack in that order, then starts `<dir>/scripts/lint-check.mjs` with `process.execPath`, the arguments `[operation, ...args, '--', ...paths]`, `cwd` `root`, no shell, no time limit, and `maxBuffer` 64 MB. The lint script's stderr is not printed.
  - An existing `lint.workflow.json` that cannot be read is `Lint Config is invalid - not one JSON object`.
  - `mutation-contract.mjs` gains the export `addonDirs(root, addon, env = process.env)`: the candidate folders in search order for both layouts. `resolveAddon` uses it with no change in behavior, and `lint-run.mjs` uses it and `readStack`.
  - `focused-lint.mjs` is the command line only. Exit 0 pass, 1 misses, 2 usage on stderr, 3 stop on stdout. `ready` accepts only `work-planner` or `pull-work`, and a slug that matches `^[a-z0-9][a-z0-9-]*$`.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; run Git; write a file; name a lint or format tool; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-01|R193-02|R193-03|R193-04|R193-05|R193-06|R193-07|R193-08|R193-09|R199-01)\]" core/tools/workflow-core/tests/acceptance/p44-s01.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-core.test.mjs` exit 0; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - The focused check and `fix` cover only the Card's `Files`

- **Kind:** build
- **Goal:** `focused-lint.mjs check <slug> <PNN> <SNN>` prints one line per lint or format miss in the Card's `Files` and fails on any, and `focused-lint.mjs fix <slug> <PNN> <SNN>` first applies the automatic fixes to those files.
- **Depends on:** S01
- **Tier:** senior - decides which paths reach the lint script and what its result means for the Card
- **Scenarios:**
  - Base: S01's base; the synthetic lint script covers existing `.mjs` files, reports rule `no-var` for a line that starts with `var `, reports a file with trailing spaces as unformatted, and on `fix` removes trailing spaces. `phase-04.md` of `calc` holds S02 with `Files: edit src/total.mjs; edit README.md`.
  - R193-10: Given `src/total.mjs` with `var x = 1` on line 2, when `check calc P04 S02` runs, then it exits 1 and prints a line that starts with `lint: src/total.mjs:2 no-var - `; a message that holds a line break is still printed on 1 line (failure).
  - R193-11: Given `src/total.mjs` with trailing spaces and no error, when `check calc P04 S02` runs, then it exits 1 and prints `format: src/total.mjs` (failure).
  - R193-12: Given a clean `src/total.mjs`, and `src/old.mjs` with 5 errors that S02 does not list, when `check calc P04 S02` runs, then it exits 0, no line names `src/old.mjs`, and the last line is `Lint checked: 1 files`.
  - R193-13: Given S03 with `Files: edit docs/notes.md; edit src/gone.mjs`, where `src/gone.mjs` was deleted, when `check calc P04 S03` runs, then it exits 0 and prints only `Lint checked: 0 files`.
  - R193-14: Given a lint script that exits 2 with 1 error in `src/other.mjs`, a path it was not given, when `check calc P04 S02` runs, then it exits 0 and no line names `src/other.mjs`.
  - R193-15: Given `src/total.mjs` and `src/old.mjs`, both with trailing spaces and `src/total.mjs` also with `var x = 1`, when `fix calc P04 S02` runs, then `src/total.mjs` has no trailing spaces, `src/old.mjs` is byte-identical, the `lint:` line for `no-var` is printed, no `format:` line is printed, and it exits 1.
  - R193-16: Given the lint script exits 1 with `cause` `acme tool is not installed`, when `check calc P04 S02` runs, then it exits 3 and prints `Lint stopped: acme tool is not installed` (failure).
  - R193-17: Given mutation fix Card S08 with `` Files: edit `tests/unit/*.test.mjs` `` and an error in `tests/unit/total.test.mjs`, when `check calc P04 S08` runs, then it exits 1 with a `lint: tests/unit/total.test.mjs:` line; the same holds with `` Files: edit `tests/unit/tota?.test.mjs` `` (failure).
  - Q-no-whole-repository-lint: Given S02 and a repository with 20 other `.mjs` files, when `ready pull-work calc`, `check calc P04 S02`, and `fix calc P04 S02` run, then every path that the lint script got after `--` in all runs is `src/total.mjs` or `README.md`.
  - Q-lint-costs-no-tokens-of-its-own: Given the base with a clean `src/total.mjs` and a `PATH` that holds no program, when `ready pull-work calc`, `check calc P04 S02`, and `fix calc P04 S02` run, then each exits 0.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p44-s02.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/lint-core.mjs`, `core/skills/pull-work/scripts/lint-run.mjs`, `core/skills/pull-work/scripts/focused-lint.mjs`, `tests/unit/lint-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/own-tests-core.mjs:54 - parseCards and its files field`; `core/skills/pull-work/scripts/done-when.mjs:85 - findCard and its stop for a missing Card`; `core/skills/pull-work/scripts/gate-suites.mjs:63 - glob expansion with forward slashes`
- **Decisions:**
  - The paths are the `files` of the Card from `parseCards`, in Card order, each once. An entry that holds `*` or `?` and names no existing file is replaced by the files that `fs.globSync` finds for it from the repository root, with `/` separators and sorted. Every other entry is passed as written, also when the file does not exist.
  - `lint-core.mjs` gains the pure `missLines(result)` -> the `lint:` lines sorted by file, line, and rule, then the `format:` lines sorted by path. It leaves out each entry whose file is not in `result.files`. Files are compared as exact strings.
  - Formats: `lint: <path>:<line> <rule> - <message>` and `format: <path>`. Every run of white space in a message becomes one space.
  - The last line of `check` and `fix` is always `Lint checked: <n> files`, where `<n>` is the length of `result.files`; P48 counts Cards with it. Exit 1 when there is at least 1 miss line, else 0.
  - `fix` runs the operation `fix` once and reports its result the same way; there is no second `check` run.
  - With no `Lint Config`, `check` and `fix` exit 0 and print nothing. An unusable setup prints `Lint stopped: <cause>` alone and exits 3. A missing Card prints `focused-lint: no Card <SNN> in <phase file>` and exits 3.
  - A Card with no path in `Files` starts no lint script and prints `Lint checked: 0 files`.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; run Git; check a path that the Card's `Files` does not name; write a file outside the lint script's own `fix`; name a lint or format tool; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-10|R193-11|R193-12|R193-13|R193-14|R193-15|R193-16|R193-17|Q-no-whole-repository-lint|Q-lint-costs-no-tokens-of-its-own)\]" core/tools/workflow-core/tests/acceptance/p44-s02.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-core.test.mjs` exit 0; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - The sent `Done when` ends with the focused check

- **Kind:** build
- **Goal:** with a `Lint Config`, `done-when.mjs tap --card` prints the focused check of the Card as its last command line, and no other verb prints it.
- **Depends on:** S02
- **Tier:** junior - one printed line in one function, with its text and conditions pinned
- **Scenarios:**
  - Base: S02's base with a clean `src/total.mjs`; S02 of `calc` P04 has the `Done when` `` `node --test tests/s02.test.mjs` exits 0 ``.
  - R193-18: Given the base, when `done-when.mjs tap --card calc P04 S02` runs, then it exits 0 with 2 lines: first `node --test --test-reporter=tap tests/s02.test.mjs`, then a command that ends with `check calc P04 S02` and names `focused-lint.mjs`. Run in a shell from the repository root, the second line exits 0; after `var x = 1` is added to `src/total.mjs` the same line exits 1 and prints a `lint: src/total.mjs:` line.
  - R193-19: Given Cards of `Kind` `build`, `setup`, and `fix` and of `Tier` `junior`, `senior`, and `main`, each with a path in `Files`, when `tap --card` runs for each, then the last line of each is its focused check; for a `verify` Card with `Files: none` and for a `test-fix` Card no line names `focused-lint.mjs`.
  - R193-20: Given the base and a `setup` Card S01, when `done-when.mjs before calc P04 S02`, `before calc P04 S01`, and `own calc P04 S02` run, then no output line names `focused-lint.mjs`.
  - R199-02: Given P04 `in progress` and no `lint.workflow.json`, when `tap --card calc P04 S02` runs, then stdout is exactly `node --test --test-reporter=tap tests/s02.test.mjs`; when `lint.workflow.json` is then committed and the command runs again, then the focused check is the last line and `phase-04.md` is byte-identical.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p44-s03.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/done-when.mjs`
- **Patterns:** `core/skills/pull-work/scripts/done-when.mjs:149 - card(), whose result the tap verb prints`; `core/skills/pull-work/scripts/done-when.mjs:41 - quoted() turns a path that cannot be quoted into a stop`
- **Decisions:**
  - Only the `tap --card` branch of `run()` adds the line, after `card()` returned code 0. `card()` stays as it is, because `before` also calls it.
  - The line is added when `lint.workflow.json` exists at the repository root (`LINT_CONFIG_FILE` from `lint-run.mjs`), its content is not read, the Card's `Kind` is not `test-fix`, and `parseCards` gives the Card at least 1 path in `files`.
  - The line is `node <path> check <slug> <PNN> <SNN>`. `<path>` is `focused-lint.mjs` beside `done-when.mjs`: relative to the repository root when it lies inside it, otherwise absolute, always with `/` separators, and passed through `quoteArg` inside `quoted()`.
  - The usage text and every other output of `done-when.mjs` stay byte-identical; `[R150-02]`, `[R152-14]`, and `[R150-29]` lock them.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; add an option or a verb; change `own`, `before`, `mutation`, or `tap <command>`; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-18|R193-19|R193-20|R199-02)\]" core/tools/workflow-core/tests/acceptance/p44-s03.test.mjs` exits 0; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - A mutation fix round stops on a broken lint setup

- **Kind:** build
- **Goal:** `mutation-round.mjs` checks the lint setup before it hands out a fix Card, and on an unusable setup it reverts the rounds' changes and stops with the `Lint stopped:` lines.
- **Depends on:** S01
- **Tier:** senior - adds a stop to a state machine that keeps uncommitted work
- **Scenarios:**
  - Base: a `demo` Plan at `Next: gate P01`, a synthetic mutation add-on `fake-mut` that reports 2 survivors, a `Lint Config` for `acme-lint`, and a lint script whose result a file outside the repository sets.
  - R193-21: Given an unusable lint setup with `cause` `acme tool is not installed`, when `mutation-round.mjs open demo P01` runs, then it exits 1, stdout is exactly `Lint stopped: acme tool is not installed` and `Continue: run /acme-lint in a fresh Conversation.`, no fix Card was added, and `git status --porcelain` is empty (failure).
  - R193-22: Given an open round 1 that changed a unit suite, and a lint setup that became unusable, when `mutation-round.mjs fail demo P01 --reason "lint miss"` runs, then it exits 1 with the same 2 lines, the unit suite, `plan.md`, and the phase file equal `HEAD`, `git status --porcelain` is empty, and no line starts with `Dispatch:` (failure).
  - R193-23: Given a usable lint setup, and then no `lint.workflow.json`, when `open demo P01` and then `fail demo P01 --reason "lint miss"` run, then each exits 3 and prints one `Dispatch:` line.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p44-s04.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `core/skills/pull-work/scripts/mutation-round.mjs:202 - the exit 1 path of open(): revertRounds, print, return 1`; `core/skills/pull-work/scripts/mutation-round.mjs:548 - failRound(), where the next Card is built after the exhausted case`
- **Decisions:**
  - Both places that print `Dispatch:` first call `setupStop(process.cwd(), 'pull-work', slug)` from `lint-run.mjs`. When it returns lines, the verb calls `revertRounds` for the run without `keepPlans`, prints those lines alone, and returns 1.
  - In `open()` the call comes after the mutation run reported survivors and before `roundBase()`. In `failRound()` it comes after the exhausted case returned and before `doc.save()`, so an exhausted run ends as it does today.
  - `revertRounds` keeps its rules: it touches only the plan files, the `Waiver File`, and the fix Cards' `Files`.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; change an exit code or a printed line of any other case; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-21|R193-22|R193-23)\]" core/tools/workflow-core/tests/acceptance/p44-s04.test.mjs` exits 0; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - `/pull-work` and the engineers follow the focused check

- **Kind:** build
- **Goal:** the `pull-work` skill, the phase format, and both engineer agents say when the lint setup is checked, what a lint stop means, and how an engineer fixes only its own files.
- **Depends on:** S03, S04
- **Tier:** junior - label lines with pinned places and markers
- **Scenarios:**
  - R193-24: Given `pull-work/SKILL.md`, when `## Dispatch` is read, then exactly one line starts with `- Lint setup:`; it names `focused-lint.mjs ready pull-work <slug>`, `exit 3`, `not dispatched`, and `Next`, and it names `every Dispatch` and `Fixture Repair`.
  - R193-25: Given `## Escalation`, when its `- Outside cause:` line is read, then it names `Lint stopped:`; and in `## Mutation Fix Rounds` the line that starts with `- Exit 1:` names `Lint stopped:`, and in the line that starts with `- Exit 3:` the command `done-when.mjs tap --card <slug> <PNN> SNN` stands before the word `senior-engineer`.
  - R193-26: Given `junior-engineer.agent.md` and `senior-engineer.agent.md`, when they are read, then each has exactly one line that starts with `- **Lint fixes:**`; it names `focused-lint.mjs`, `check`, `fix`, and `` `Files` ``.
  - R193-27: Given `PHASE-FORMAT.md`, when `## Materializing Done When` is read, then one line names `focused-lint.mjs check <slug> <PNN> <SNN>` and `lint.workflow.json`; and `## Pre-Dispatch Check` has one line that says the focused check `never runs here`.
  - R193-28: Given `pull-work/SKILL.md`, when `## Gate` is read, then no line names `focused-lint.mjs` or `lint.workflow.json`; and no file under `core/skills/pull-work/`, `core/skills/work-planner/`, or `core/agents/` holds a case-insensitive match of the two tool names that R193 lists.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p44-s05.test.mjs`
- **Files:** edit `core/skills/pull-work/SKILL.md`, `core/skills/work-planner/references/PHASE-FORMAT.md`, `core/agents/junior-engineer.agent.md`, `core/agents/senior-engineer.agent.md`
- **Patterns:** `core/skills/pull-work/SKILL.md:77 - the "- Older tests:" label line below the Dispatch steps`; `core/agents/junior-engineer.agent.md:26 - the "- **Mutation:**" label line`
- **Decisions:**
  - `- Lint setup:` stands below the Dispatch steps, before `- Older tests:`. It says: before every Dispatch of a Card, also of a Fixture Repair Card, an escalated Card, and a retry, run `node .github/skills/pull-work/scripts/focused-lint.mjs ready pull-work <slug>`; exit 0 continues; on exit 3 print its lines verbatim and stop: the Card is not dispatched, the phase file and `Next` stay unchanged, nothing is committed, and no question is asked. On a later Dispatch of the same Card, the Card is reverted first as its stop orders, and its uncommitted `in progress` status goes back to HEAD. Mutation fix Cards need no such run, because `mutation-round.mjs` does it.
  - `- Outside cause:` gains: a `Lint stopped:` line from the focused check of a Card that was already dispatched is an outside cause. Its existing words stay, and `- Junior stop:` is unchanged.
  - `- Exit 1:` in `## Mutation Fix Rounds` gains: or the script printed `Lint stopped:`; its lines end the Brief. `- Exit 3:` becomes: run `done-when.mjs tap --card <slug> <PNN> SNN` and dispatch Card `SNN` once to `senior-engineer` with its output lines as the materialized `Done when`; when it returns, run the same output again and the Oracle diff. The rest of that line stays.
  - `- **Lint fixes:**` in both agents, after `- **Mutation:**`: when `Done when` holds a `focused-lint.mjs check` command, the same command with `fix` in place of `check` applies the automatic fixes to the Card's `Files`; run fixes on no other path; fix what remains by hand.
  - `## Materializing Done When` gains one paragraph line: with `lint.workflow.json` at the Project Repo root, `tap --card` adds the command `focused-lint.mjs check <slug> <PNN> <SNN>` after the Card's own; it is never written on the Card. `## Pre-Dispatch Check` gains one bullet: the focused check never runs here, also when a `Done when` is run, and a lint or format miss never sets a Card `blocked` there.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; add a lint step to `## Gate`; reword or renumber an existing step; name a lint or format tool; change an agent's `tools` or `model`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-24|R193-25|R193-26|R193-27|R193-28)\]" core/tools/workflow-core/tests/acceptance/p44-s05.test.mjs` exits 0; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - `/work-planner` checks the lint setup and reminds when it is off

- **Kind:** build
- **Goal:** `/work-planner` stops on a broken lint setup before it writes anything, and Plan mode prints one reminder line in a `node-esm` Project Repo with no `Lint Config`.
- **Depends on:** S02
- **Tier:** junior - one small verb and two pinned skill lines
- **Scenarios:**
  - R193-29: Given `work-planner/SKILL.md`, when `## Preflight` is read, then exactly one line starts with `- Lint setup:`; it names `focused-lint.mjs ready work-planner <slug>`, `exit 3`, and `Next`, and `## Preflight` stands before `## Working Branch`.
  - R199-03: Given `Stack: node-esm` and no `lint.workflow.json`, when `focused-lint.mjs remind` runs, then it exits 0 and stdout is exactly `Reminder: no Lint Config at lint.workflow.json - the focused lint check is off; the node-esm code-style add-on turns it on.`; the same holds for `Stack: csharp, node-esm`.
  - R199-04: Given no `lint.workflow.json` and `Stack: csharp` or no `Stack:` line, or `Stack: node-esm` with a `lint.workflow.json`, when `remind` runs, then it exits 0 with empty stdout and stderr.
  - R199-05: Given `work-planner/SKILL.md`, when it is read, then `focused-lint.mjs remind` is named on exactly one line of the file, and that line starts with `0. Lint reminder:` and is the first step of `### Plan`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p44-s06.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/focused-lint.mjs`, `core/skills/work-planner/SKILL.md`
- **Patterns:** `core/skills/work-planner/scripts/mutation-check.mjs:51 - readStack and its ids`; `core/skills/work-planner/SKILL.md:85 - step 1 of Plan mode`
- **Decisions:**
  - `- Lint setup:` is the last line of `## Preflight`. It says: after `route.mjs` exits 0 and before any file, branch, or commit is made, run `node .github/skills/pull-work/scripts/focused-lint.mjs ready work-planner <slug>` with the slug of the printed JSON; on exit 3 print its lines verbatim and stop: nothing is written or committed, no question is asked, and `Next` stays unchanged.
  - `### Plan` gains a first step `0. Lint reminder:` before step 1, so that no later stop of Plan mode skips it: run `node .github/skills/pull-work/scripts/focused-lint.mjs remind` and copy the line it prints, if any, into the brief once.
  - `remind` takes no argument, reads only the `Stack:` line and whether `lint.workflow.json` exists, and starts no process. It uses `readStack` and `LINT_CONFIG_FILE`. The usage text gains `| remind`.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; ask a question about lint; print the reminder outside Plan mode; reword another step; name a lint or format tool; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-29|R199-03|R199-04|R199-05)\]" core/tools/workflow-core/tests/acceptance/p44-s06.test.mjs` exits 0; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - Kill P44 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `486624d63116522566f67622175b1ce46c457ae1`
- **Targets:**
  - `core/skills/pull-work/scripts/lint-core.mjs:3:Regex#5` - `core/skills/pull-work/scripts/lint-core.mjs:3` Regex -> `/^[a-z0-9][a-z0-9-]*/`
  - `core/skills/pull-work/scripts/lint-core.mjs:5:Regex#5` - `core/skills/pull-work/scripts/lint-core.mjs:5` Regex -> `/^- \*\*Lint stack:\*\*\s*(\S.*)/s`
  - `core/skills/pull-work/scripts/lint-core.mjs:5:Regex#3` - `core/skills/pull-work/scripts/lint-core.mjs:5` Regex -> `/^- \*\*Lint stack:\*\*\s(\S.*)$/s`
  - `core/skills/pull-work/scripts/lint-core.mjs:5:Regex#6` - `core/skills/pull-work/scripts/lint-core.mjs:5` Regex -> `/^- \*\*Lint stack:\*\*\s*(\s.*)$/s`
  - `core/skills/pull-work/scripts/lint-core.mjs:6:StringLiteral` - `core/skills/pull-work/scripts/lint-core.mjs:6` StringLiteral -> `""`
  - `core/skills/pull-work/scripts/lint-core.mjs:6:StringLiteral#3` - `core/skills/pull-work/scripts/lint-core.mjs:6` StringLiteral -> `""`
  - `core/skills/pull-work/scripts/lint-core.mjs:8:ConditionalExpression#2` - `core/skills/pull-work/scripts/lint-core.mjs:8` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-core.mjs:8:LogicalOperator` - `core/skills/pull-work/scripts/lint-core.mjs:8` LogicalOperator -> `v !== null || typeof v === 'object'`
  - `core/skills/pull-work/scripts/lint-core.mjs:8:ConditionalExpression` - `core/skills/pull-work/scripts/lint-core.mjs:8` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-core.mjs:8:ConditionalExpression#5` - `core/skills/pull-work/scripts/lint-core.mjs:8` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-core.mjs:40:Regex` - `core/skills/pull-work/scripts/lint-core.mjs:40` Regex -> `/\r\n/`
  - `core/skills/pull-work/scripts/lint-core.mjs:47:ConditionalExpression` - `core/skills/pull-work/scripts/lint-core.mjs:47` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-core.mjs:47:LogicalOperator` - `core/skills/pull-work/scripts/lint-core.mjs:47` LogicalOperator -> `isObject(e) || isString(e.file)`
  - `core/skills/pull-work/scripts/lint-core.mjs:50:ConditionalExpression#2` - `core/skills/pull-work/scripts/lint-core.mjs:50` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-core.mjs:50:LogicalOperator#2` - `core/skills/pull-work/scripts/lint-core.mjs:50` LogicalOperator -> `isObject(e) && isString(e.file) || isLine(e.line)`
  - `core/skills/pull-work/scripts/lint-core.mjs:50:ConditionalExpression` - `core/skills/pull-work/scripts/lint-core.mjs:50` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-core.mjs:50:LogicalOperator` - `core/skills/pull-work/scripts/lint-core.mjs:50` LogicalOperator -> `isObject(e) || isString(e.file)`
  - `core/skills/pull-work/scripts/lint-core.mjs:73:Regex` - `core/skills/pull-work/scripts/lint-core.mjs:73` Regex -> `/\r\n/`
  - `core/skills/pull-work/scripts/lint-core.mjs:73:MethodExpression#2` - `core/skills/pull-work/scripts/lint-core.mjs:73` MethodExpression -> `line`
  - `core/skills/pull-work/scripts/lint-core.mjs:93:ConditionalExpression#2` - `core/skills/pull-work/scripts/lint-core.mjs:93` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-core.mjs:93:EqualityOperator` - `core/skills/pull-work/scripts/lint-core.mjs:93` EqualityOperator -> `a <= b`
  - `core/skills/pull-work/scripts/lint-core.mjs:93:ConditionalExpression#3` - `core/skills/pull-work/scripts/lint-core.mjs:93` ConditionalExpression -> `false`
- **Critique:** none
- **Confirmed equivalents:**
  - `core/skills/pull-work/scripts/lint-core.mjs:5:Regex#5` - with the `s` flag and no `m` flag, the greedy `.*` always reaches the end of the input, where `$` always holds; 444,444 generated inputs (including \n, \r, U+2028, U+2029) gave identical match results.
- **Verdict:** reject
- **Claims:**
  - `core/skills/pull-work/scripts/lint-core.mjs:5:Regex#5` - with the s flag the greedy .* always consumes to the end of the input, so removing $ changes neither the match nor the capture
- **Waiver drafts:**
  - `core/skills/pull-work/scripts/lint-core.mjs:5:Regex#5` - `{"file":"core/skills/pull-work/scripts/lint-core.mjs","mutator":"Regex","source":"const LINT_STACK_LINE = /^- \\*\\*Lint stack:\\*\\*\\s*(\\S.*)$/s;","diff":"/^- \\*\\*Lint stack:\\*\\*\\s*(\\S.*)/s","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/lint-core.mjs:5:Regex#5`
- **Files:** edit `tests/unit/lint-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/lint-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/pull-work/scripts/lint-core.mjs:5:Regex#5`
- **Rerun summary:** Mutation: stryker-node-esm - 1 files, 276 killed, 1 survived, 0 no coverage, score 99.6%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 1 failed - reviewer rejected: tests/unit/lint-core.test.mjs:128 - pins that `- **Lint stack:**one` (no space) is accepted. R193 and the S01 Decision give the line as `- **Lint stack:** <stack-id>`, so tightening the parser to require a space would meet the spec and still break this assertion. It can be deleted without losing a target kill: line 127 kills 5:Regex#3 and line 130 kills 5:Regex#6 (both checked against the mutated regexes).

## S08 - Kill P44 mutation survivors, round 2

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 2 of 3
- **Round base:** `b4397fa0d8ffc34cae8713067f132e515cc57aae`
- **Targets:** none
- **Critique:**
  - tests/unit/lint-core.test.mjs:128 - pins that `- **Lint stack:**one` (no space) is accepted. R193 and the S01 Decision give the line as `- **Lint stack:** <stack-id>`, so tightening the parser to require a space would meet the spec and still break this assertion. It can be deleted without losing a target kill: line 127 kills 5:Regex#3 and line 130 kills 5:Regex#6 (both checked against the mutated regexes).
- **Confirmed equivalents:** none
- **Verdict:** approve
- **Files:** edit `tests/unit/lint-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/lint-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/pull-work/scripts/lint-core.mjs:5:Regex#5`
- **Rerun summary:** Mutation: stryker-node-esm - 1 files, 276 killed, 1 survived, 0 no coverage, score 99.6%
- **Rerun log:** `reports/mutation/stryker.log`

## S09 - Regression cases for S13

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R193-30, R193-31, R193-32, R193-33, R193-34, R193-35
- **Restores:** R193-30, R193-31, R193-32, R193-33, R193-34, R193-35
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p44-s09.test.mjs`
- **Goal:** `focused-lint.mjs check` and `fix` cover every path in the Card's `Files` (R193) and no other file. The merged finding: a folder in `Files` goes to the lint script as written, so everything under it passes unchecked; and a glob is expanded with a syntax that reads `[...]`, `{...}`, and `+(...)` as patterns and skips dot folders, so the Card's own files go unchecked and `fix` rewrites files of an unrelated folder. Build each repository as `p44-s02.test.mjs` does (same synthetic `acme-lint` script, `calc` `phase-04.md`). A mutation fix Card has the title `Kill P04 mutation survivors, round 1` and `Restores: mutation - round 1 of 3`. A file with a fault holds a `var ` line; a file with trailing spaces has no other fault. Failing inputs:
  - R193-30: a mutation fix Card with `` Files: edit `tests/unit` ``, then with `` edit `tests/unit/` ``, and a `var` line in `tests/unit/total.test.mjs` and in `tests/unit/deep/sum.test.mjs`. `check` exits 1 and prints a `lint:` line for both files.
  - R193-31: a `build`, a `setup`, and a `Review` `fix` Card, each with `` Files: edit `src/` ``, and a `var` line in `src/deep/total.mjs` and in `src-old/a.mjs`. For each Card `check` exits 1, names `src/deep/total.mjs`, and does not name `src-old/a.mjs`.
  - R193-32: `` Files: edit `tests/unit` ``, and trailing spaces in `tests/unit/total.test.mjs` and in `tests/unit-old/a.test.mjs`. `fix` removes the trailing spaces of the first and leaves the second byte-identical.
  - R193-33: mutation fix Cards with `app/[id]/*.test.mjs`, `app/{a,b}/*.test.mjs`, and `app/+(x)/*.test.mjs`, and a `var` line in `a.test.mjs` of each literally named folder and of `app/i/`, `app/a/`, and `app/x/`. For each Card `check` exits 1 and its `lint:` lines name only the file in the literally named folder.
  - R193-34: `` Files: edit `app/[id]/*.test.mjs` ``, and trailing spaces in `app/[id]/a.test.mjs` and in `app/i/a.test.mjs`. `fix` removes the trailing spaces of the first and leaves the second byte-identical.
  - R193-35: `` Files: edit `tests/**/*.test.mjs` `` and a `var` line in `tests/.hidden/a.test.mjs`. `check` exits 1 with a `lint:` line for that file.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-30|R193-31|R193-32|R193-33|R193-34|R193-35)\]" core/tools/workflow-core/tests/acceptance/p44-s09.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Verdict:** approve

## S10 - Regression cases for S14

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R193-36, R193-37
- **Restores:** R193-36, R193-37
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p44-s10.test.mjs`
- **Goal:** `check` and `fix` work for a Card whose `Files` name many files. The merged finding: all paths go on one lint script command line, which Windows caps at 32,767 characters, so the script never starts and the stop wrongly blames the add-on. Build the repository as `p44-s02.test.mjs` does (same synthetic `acme-lint` script), with a mutation fix Card with `` Files: edit `tests/unit/*.test.mjs` `` that matches 900 files with paths of about 40 characters each. Write the files directly; the repository needs no commit of its own for them. Failing inputs:
  - R193-36: a `var` line in the first and in the last of the 900 files. `check` exits 1, prints a `lint:` line for both, and its last line is `Lint checked: 900 files`.
  - R193-37: 900 files without an error, with trailing spaces in the first and in the last. `fix` exits 0, both files have no trailing spaces, and the last line is `Lint checked: 900 files`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-36|R193-37)\]" core/tools/workflow-core/tests/acceptance/p44-s10.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Verdict:** approve

## S11 - Regression cases for S15

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R193-38
- **Restores:** R193-38
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p44-s11.test.mjs`
- **Goal:** Setup Build gives a lint setup that became unusable no retry, because R193 calls it an outside cause and R96 gives an outside cause no retry. The merged finding: the `- Retry:` line of Setup Build names only a missing tool, network, credential, or permission, so a `Lint stopped:` line gets a tighten-and-redispatch retry. Failing input, in the same form as `[R193-25]` in `p44-s05.test.mjs`:
  - R193-38: `### Setup Build` in `core/skills/work-planner/SKILL.md` has exactly one line that starts with `- Retry:`, and that line names `Lint stopped:` and `no retry`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-38)\]" core/tools/workflow-core/tests/acceptance/p44-s11.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; the case passes on the current code; same failure after 3 attempts
- **Verdict:** approve

## S12 - Regression cases for S16

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R150-44, R150-45, R150-46
- **Restores:** R150-44, R150-45, R150-46
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p44-s12.test.mjs`
- **Goal:** the command lines that `done-when.mjs` prints for the Node test runner run exactly the Card's own tests (R150). The merged finding: a literal path is given to `node --test`, which reads `[...]`, `{...}`, and `+(...)` as patterns, so the line exits 0 after it ran 0 tests or the tests of another folder. Each case runs the printed line in a shell from the repository root, and tells from the tap output which test ran, by its title; it never compares the text of the printed line. Failing inputs:
  - R150-44: `done-when.mjs mutation calc P04` with `app/[id]/a.test.mjs`, then with `app/[id]/*.test.mjs`, then with the folder `app/[id]`, beside `app/i/a.test.mjs`. The line runs the test in `app/[id]` and not the test in `app/i`.
  - R150-45: `done-when.mjs own calc P04 S02` for a `build` Card with the acceptance test `tests/[id]/s.test.mjs`, beside `tests/i/s.test.mjs` whose test has the same scenario ID and another title. The line runs only the first.
  - R150-46: `done-when.mjs mutation calc P04` with `app/{a,b}/a.test.mjs`, then with `app/+(x)/a.test.mjs`, beside `app/a/a.test.mjs` and `app/x/a.test.mjs`. The line runs only the test in the literally named folder.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-44|R150-45|R150-46)\]" core/tools/workflow-core/tests/acceptance/p44-s12.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Verdict:** approve

## S13 - Review round 1 fix: the focused check reads a `Files` entry differently from the workflow's own `Files` rule

- **Kind:** fix
- **Goal:** `focused-lint.mjs check` and `fix` give the lint script exactly the files that the Card's `Files` cover. This reaches: (a) mutation `fix` Cards with a folder in `Files`, with or without a trailing `/`; (b) `build`, `setup`, `Review` fix, and `Triage` fix Cards with a folder that ends in `/`; (c) files in nested folders; (d) mutation `fix` Cards with a `*` or `?` entry under a folder whose name holds `[ ]`, `{ }`, or `+( )`; (e) dot folders below `**`; for `check` and `fix`, in both lanes.
- **Depends on:** S09
- **Tier:** senior - decides which files the lint script reads and rewrites
- **Restores:** review - the focused check reads a `Files` entry differently from the workflow's own `Files` rule, so a Card's own files go unchecked and `fix` can rewrite files of an unrelated folder (R193); reaches `build`, `setup`, and every `fix` Card; `check` and `fix`; `standard` and `small` lanes; inputs (a) to (e) of the Goal
- **Pre-fix:** c0caed3a594db586962d38ca563c49fdafa94a5c
- **Files:** edit `core/skills/pull-work/scripts/focused-lint.mjs`, `core/skills/pull-work/scripts/gate-core.mjs`, `core/skills/pull-work/scripts/mutation-round.mjs`, `tests/unit/gate-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/mutation-round.mjs:347 - globRegex and matchesFiles, the workflow's own Files rule`; `core/skills/pull-work/scripts/focused-lint.mjs:59 - lintPaths`
- **Decisions:**
  - These Decisions replace two sentences of S02: "is replaced by the files that `fs.globSync` finds for it" and, for a folder, "Every other entry is passed as written". An entry that names an existing file, and an entry that names nothing on disk and holds no `*` or `?`, is still passed as written.
  - `globRegex` moves unchanged from `mutation-round.mjs` to the pure `gate-core.mjs` as an export, and both `mutation-round.mjs` and `focused-lint.mjs` use it. `mutation-round.mjs` changes in nothing else.
  - An entry with `*` or `?` that names no existing file is replaced by the files on disk whose path from the repository root matches `globRegex(entry)`. An entry that is an existing folder, with or without a trailing `/`, is replaced by every file under it, at any depth.
  - `focused-lint.mjs` finds the files by walking the disk from the entry's folder part that holds no `*` or `?`. It skips every folder named `.git`, does not follow a link to a folder, and skips a dangling link. The files of one entry are sorted, paths have `/` separators, and each path is passed once, in Card order of the entries.
  - An entry that starts with `./` keeps working as it does today.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; edit `lint-run.mjs` or `lint-core.mjs`; run Git; name a lint or format tool; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-30|R193-31|R193-32|R193-33|R193-34|R193-35)\]" core/tools/workflow-core/tests/acceptance/p44-s09.test.mjs` and `node --test --test-reporter=tap tests/unit/gate-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S14 - Review round 1 fix: the lint script command line has no length limit

- **Kind:** fix
- **Goal:** `check` and `fix` work for a Card whose `Files` cover any number of files, because the paths are split over several lint script calls. This reaches: (a) mutation `fix` Cards with a glob that matches many files; (b) `build`, `setup`, and `fix` Cards with a large folder; for `check` and `fix`, in both lanes, on Windows.
- **Depends on:** S10
- **Tier:** senior - changes how often the lint script runs and merges its results
- **Restores:** review - all paths go on one lint script command line with no length limit, so on Windows the script never starts and the stop blames the add-on (R193); reaches `build`, `setup`, and every `fix` Card; `check` and `fix`; `standard` and `small` lanes; inputs (a) and (b) of the Goal
- **Pre-fix:** c0caed3a594db586962d38ca563c49fdafa94a5c
- **Files:** edit `core/skills/pull-work/scripts/lint-run.mjs`, `core/skills/pull-work/scripts/lint-core.mjs`, `tests/unit/lint-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/lint-run.mjs:55 - runLint, the only place that starts the lint script`; `core/skills/pull-work/scripts/lint-core.mjs:1 - a pure module`
- **Decisions:**
  - `runLint` splits `paths`, in order, over as many lint script calls as needed. Each path goes in exactly one call. The whole command line of each call, with the program, the script path, the operation, `args`, `--`, and room for quoting, stays safely under 32,767 characters. The limit is the same on every platform.
  - The split and the merge of the results are pure functions exported by `lint-core.mjs`. The merge joins `files`, `errors`, `unformatted`, `exceptions`, and `settings` in call order; `cause` is `null`.
  - Each call is checked with `readLintRun` against its own paths. The first call that gives a cause or a breach ends the run with that cause or breach, and no later call starts.
  - A call with 0 paths still starts the lint script once, because `ready` needs it. A Card whose paths fit in one command line still makes exactly one call, with the same arguments as today.
  - The return shapes of `runLint` and `setupStop` do not change.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; edit `focused-lint.mjs`; use a shell; write a file; name a lint or format tool; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-36|R193-37)\]" core/tools/workflow-core/tests/acceptance/p44-s10.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S15 - Review round 1 fix: a lint stop is missing from Setup Build's outside causes

- **Kind:** fix
- **Goal:** Setup Build of `/work-planner` gives a Card that stopped with `Lint stopped:` no retry and blocks it. This reaches `setup` Cards in both lanes, on the first build and on the later run after `blocked`, for every `Lint stopped:` cause.
- **Depends on:** S11
- **Tier:** junior - one sentence in one pinned line
- **Restores:** review - Setup Build does not treat a `Lint stopped:` line as an outside cause, so a broken lint setup gets a tighten-and-redispatch retry (R193, R96); reaches `setup` Cards; `standard` and `small` lanes; first build and the later run after `blocked`; every `Lint stopped:` cause
- **Pre-fix:** c0caed3a594db586962d38ca563c49fdafa94a5c
- **Files:** edit `core/skills/work-planner/SKILL.md`
- **Patterns:** `core/skills/pull-work/SKILL.md:95 - the "- Outside cause:" line and its lint sentence`; `core/skills/work-planner/SKILL.md:126 - the "- Retry:" line of Setup Build`
- **Decisions:**
  - The `- Retry:` line of `### Setup Build` gains one sentence at its end: a `Lint stopped:` line from the focused check of the Card also counts as a cause outside the repository and gets no retry. It stays one line.
  - Its existing words stay as they are; the locked test `[R96-04]` checks them. The `- Blocked:` line already covers a cause outside the repository and does not change.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; reword or add another line; name a lint or format tool; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-38)\]" core/tools/workflow-core/tests/acceptance/p44-s11.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S16 - Review round 1 fix: a literal path is read as a pattern by `node --test`

- **Kind:** fix
- **Goal:** each command line that `done-when.mjs` prints for the Node test runner runs exactly the test files that the Card names. This reaches: (a) literal files, globs, and folders with `[ ]`, `{ }`, or `+( )` in the path; (b) `build`, `verify`, `test-fix`, and every `fix` Card, mutation fix Cards included; (c) the `mutation`, `own`, `before`, and `tap --card` modes of `done-when.mjs` and the Cards that `mutation-round.mjs` writes; in both lanes, for the Node test runner only.
- **Depends on:** S12
- **Tier:** senior - escapes paths for a pattern reader without changing any other printed line
- **Restores:** review - `scopeRunner` gives literal paths to `node --test`, which reads them as patterns, so a `Done when` exits 0 after it ran 0 tests or the tests of another folder (R150); reaches `build`, `verify`, `test-fix`, and every `fix` Card; the `mutation`, `own`, `before`, and `tap --card` modes; `standard` and `small` lanes; inputs (a) of the Goal
- **Pre-fix:** c0caed3a594db586962d38ca563c49fdafa94a5c
- **Files:** edit `core/skills/pull-work/scripts/suite-line-core.mjs`, `core/skills/pull-work/scripts/own-tests-core.mjs`, `tests/unit/suite-line-core.test.mjs`, `tests/unit/own-tests-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/suite-line-core.mjs:157 - scopeRunner, the only place that puts paths behind a runner`; `core/skills/pull-work/scripts/own-tests-core.mjs:166 - dropCreated compares command words with literal paths`
- **Decisions:**
  - `scopeRunner` escapes a path only when `runner.node` is true. Probes showed that these forms run the right file: `[` as `[[]`, `{` and `}` as `?`, and `+(` as `[+](`. Another form is allowed when it matches the literal path at least as exactly.
  - `*` and `?` in an entry stay wildcards. The `/**/*.test.mjs` ending that a folder gets stays a pattern; only the folder part is escaped.
  - A path without `[`, `]`, `{`, `}`, or an extended pattern such as `+(` prints exactly as today, and so does every path for a runner that is not `node --test`.
  - `dropCreated` in `own-tests-core.mjs` recognises the escaped form of a created test file, so it still drops that file from the commands. The unit suite covers it.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `tests/home-repo-workflow/**`; edit `done-when.mjs`, `gate-core.mjs`, `gate-suites.mjs`, or `mutation-round.mjs`; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-44|R150-45|R150-46)\]" core/tools/workflow-core/tests/acceptance/p44-s12.test.mjs` and `node --test --test-reporter=tap tests/unit/suite-line-core.test.mjs tests/unit/own-tests-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S17 - Kill P44 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `029fdbe6cd0aa1b834933333d28ef76b9428ca1b`
- **Targets:**
  - `core/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - `core/skills/pull-work/scripts/gate-core.mjs:85` EqualityOperator -> `index > testAt`
  - `core/skills/pull-work/scripts/gate-core.mjs:162:Regex#3` - `core/skills/pull-work/scripts/gate-core.mjs:162` Regex -> `/^- \*\*Done when:\*\* (.*)/s`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:30:ConditionalExpression` - `core/skills/pull-work/scripts/suite-line-core.mjs:30` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:33:StringLiteral` - `core/skills/pull-work/scripts/suite-line-core.mjs:33` StringLiteral -> `"Stryker was here!"`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:47:OptionalChaining` - `core/skills/pull-work/scripts/suite-line-core.mjs:47` OptionalChaining -> `word.text`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:67:BooleanLiteral` - `core/skills/pull-work/scripts/suite-line-core.mjs:67` BooleanLiteral -> `true`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:69:EqualityOperator` - `core/skills/pull-work/scripts/suite-line-core.mjs:69` EqualityOperator -> `index <= 1`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:69:ConditionalExpression` - `core/skills/pull-work/scripts/suite-line-core.mjs:69` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:77:StringLiteral#2` - `core/skills/pull-work/scripts/suite-line-core.mjs:77` StringLiteral -> `"Stryker was here!"`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:80:ConditionalExpression` - `core/skills/pull-work/scripts/suite-line-core.mjs:80` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:80:EqualityOperator#2` - `core/skills/pull-work/scripts/suite-line-core.mjs:80` EqualityOperator -> `list.length >= 0`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:111:ConditionalExpression` - `core/skills/pull-work/scripts/suite-line-core.mjs:111` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:109:LogicalOperator` - `core/skills/pull-work/scripts/suite-line-core.mjs:109` LogicalOperator -> `!isOption(before) && before.dq.includes('=')`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:109:ConditionalExpression` - `core/skills/pull-work/scripts/suite-line-core.mjs:109` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:114:EqualityOperator#2` - `core/skills/pull-work/scripts/suite-line-core.mjs:114` EqualityOperator -> `index >= at`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:148:ObjectLiteral` - `core/skills/pull-work/scripts/suite-line-core.mjs:148` ObjectLiteral -> `{}`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:151:ObjectLiteral` - `core/skills/pull-work/scripts/suite-line-core.mjs:151` ObjectLiteral -> `{}`
- **Waived:** 1
- **Critique:** none
- **Confirmed equivalents:**
  - `core/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - the token at testAt starts with `-`, so it returns at line 92 (or a preceding `--` returns at line 91) before isValue runs; when testAt is -1, both forms are true for every index >= 1.
  - `core/skills/pull-work/scripts/gate-core.mjs:162:Regex#3` - with `s` and no `m`, the greedy `(.*)` always reaches the end of the string, so `$` is redundant.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:30:ConditionalExpression` - `exec(lines[-1])` tests the string "undefined", which has no backticks, so the result is still null.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:33:StringLiteral` - neither `''` nor the replacement text matches the deferral marker regex.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:47:OptionalChaining` - blank steps are refused first, and `trim` and the scan regex's `\s` cover the same whitespace, so every accepted step has a word 0.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:67:BooleanLiteral` - the default applies only in readSuite; line 103 passes only words that are not path-shaped, and line 110 runs only with node true.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:69:EqualityOperator` - at index 1 the original also returns null: in readRun word 1 is path-shaped (line 71), or word 0 is a node program that is not in NODE_VALUE_OPTIONS.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:69:ConditionalExpression` - all three call sites pass index >= 1, and `joined` is not exported.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:77:StringLiteral#2` - the replacement text has no breaker character, BREAKERS matches single characters, and the blank test reads the original step.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:80:ConditionalExpression` - every list passed in comes from a non-blank step, so it is non-empty.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:80:EqualityOperator#2` - the same non-empty invariant makes `> 0` and `>= 0` both true.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:111:ConditionalExpression` - the line 109 guard plus node true passes every null return in `joined`, so `fixed` is always a string.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:109:LogicalOperator` - no NODE_VALUE_OPTIONS entry lacks a leading `-` or contains `=`, so the following `has` clause still continues.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:109:ConditionalExpression` - the mutant span is only the first two clauses, and `!NODE_VALUE_OPTIONS.has` rejects every word they reject.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:114:EqualityOperator#2` - the word at `at` is a test path, which by isTestPath is never an option.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:148:ObjectLiteral` - only `split.ok` is read from the fallback, and undefined is as falsy as false.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:151:ObjectLiteral` - readRun only voids `exists`, so passing `{}` cannot change its result.
- **Verdict:** approve
- **Claims:**
  - `core/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - isValue is never called with index equal to testAt when testAt >= 0 (the `--test` token starts with `-`, and a preceding `--` returns first), and with testAt = -1 both forms are true for every index called.
  - `core/skills/pull-work/scripts/gate-core.mjs:162:Regex#3` - with the `s` flag the greedy `(.*)` always consumes to the end of the string, so `$` changes nothing.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:30:ConditionalExpression` - at index -1, `lines[-1]` is undefined, the backtick regex cannot match "undefined", and the result is still null.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:33:StringLiteral` - neither the empty string nor the replacement text matches the deferral marker regex.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:47:OptionalChaining` - every list passed in is non-empty because blank steps are refused first, so `word` is never undefined.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:67:BooleanLiteral` - the default applies only in readSuite, where a non-Node word reaching `joined` is never path-shaped, and a Node program never reads skipPaths.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:69:EqualityOperator` - at index 1 every reachable case already returns null or is skipped before `joined`, since word 0 would have to be an option.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:69:ConditionalExpression` - every caller passes index >= 1, so `index < 1` is always false.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:77:StringLiteral#2` - the replacement text for quoted spans contains no breaker character, so the BREAKERS test gives the same result.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:80:ConditionalExpression` - every list is non-empty because blank steps are refused first, so `list.length > 0` is always true.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:80:EqualityOperator#2` - every list is non-empty, so `> 0` and `>= 0` are both always true.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:111:ConditionalExpression` - the guard on line 109 meets all of `joined`'s conditions for a join, so `fixed` is never null there.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:109:LogicalOperator` - a word that is not an option, or that contains `=`, is never in NODE_VALUE_OPTIONS, so the next clause still continues.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:109:ConditionalExpression` - removing those two clauses changes nothing, because NODE_VALUE_OPTIONS.has already rejects every word they reject.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:114:EqualityOperator#2` - the word at `at` is a test path and therefore never an option, so including that index finds nothing new.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:148:ObjectLiteral` - only `split.ok` is read from the fallback, and undefined is as falsy as false.
  - `core/skills/pull-work/scripts/suite-line-core.mjs:151:ObjectLiteral` - readRun discards `exists` (`void exists`), so passing `{}` changes nothing.
- **Waiver drafts:**
  - `core/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2` - `{"file":"core/skills/pull-work/scripts/gate-core.mjs","mutator":"EqualityOperator","source":"    if (index >= testAt) return NODE_VALUE_OPTIONS.includes(text);","diff":"index > testAt","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2`
  - `core/skills/pull-work/scripts/gate-core.mjs:162:Regex#3` - `{"file":"core/skills/pull-work/scripts/gate-core.mjs","mutator":"Regex","source":"  const found = body.map((line) => /^- \\*\\*Done when:\\*\\* (.*)$/s.exec(line)).find((match) => match !== null);","diff":"/^- \\*\\*Done when:\\*\\* (.*)/s","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/gate-core.mjs:162:Regex#3`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:30:ConditionalExpression` - `` {"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"ConditionalExpression","source":"  const span = (index) => (index === -1 ? null : (/`([^`]+)`/.exec(lines[index])?.[1] ?? null));","diff":"false","occurrences":[1]} `` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:30:ConditionalExpression`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:33:StringLiteral` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"StringLiteral","source":"  const marker = suiteAt === -1 ? undefined : /^ {4}- deferral: off - (.+?)\\s*$/.exec(lines[suiteAt + 1] ?? '');","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:33:StringLiteral`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:47:OptionalChaining` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"OptionalChaining","source":"const isNodeProgram = (word) => ['node', 'node.exe'].includes(word?.text.split(/[/\\\\]/).pop());","diff":"word.text","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:47:OptionalChaining`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:67:BooleanLiteral` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"BooleanLiteral","source":"function joined(list, index, node, { skipPaths = false } = {}) {","diff":"true","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:67:BooleanLiteral`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:69:EqualityOperator` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"EqualityOperator","source":"  if (index < 1 || !isOption(before) || before.dq.includes('=')) return null;","diff":"index <= 1","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:69:EqualityOperator`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:69:ConditionalExpression` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"ConditionalExpression","source":"  if (index < 1 || !isOption(before) || before.dq.includes('=')) return null;","diff":"false","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:69:ConditionalExpression`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:77:StringLiteral#2` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"StringLiteral","source":"  return step.trim() === '' || BREAKERS.test(step.replace(OUTSIDE_QUOTES, ''));","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:77:StringLiteral#2`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:80:ConditionalExpression` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"ConditionalExpression","source":"const startsWithStarter = (list) => list.length > 0 && STEP_STARTERS.includes(list[0].text);","diff":"true","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:80:ConditionalExpression`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:80:EqualityOperator#2` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"EqualityOperator","source":"const startsWithStarter = (list) => list.length > 0 && STEP_STARTERS.includes(list[0].text);","diff":"list.length >= 0","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:80:EqualityOperator#2`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:111:ConditionalExpression` - `` {"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"ConditionalExpression","source":"      return failure(`${before.raw} value written without =`, fixed === null ? null : rebuild(fixed));","diff":"false","occurrences":[1]} `` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:111:ConditionalExpression`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:109:LogicalOperator` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"LogicalOperator","source":"      if (!isOption(before) || before.dq.includes('=') || !NODE_VALUE_OPTIONS.has(before.dq) || isOption(list[index])) continue;","diff":"!isOption(before) && before.dq.includes('=')","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:109:LogicalOperator`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:109:ConditionalExpression` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"ConditionalExpression","source":"      if (!isOption(before) || before.dq.includes('=') || !NODE_VALUE_OPTIONS.has(before.dq) || isOption(list[index])) continue;","diff":"false","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:109:ConditionalExpression`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:114:EqualityOperator#2` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"EqualityOperator","source":"  const late = list.findIndex((word, index) => index > at && isOption(word));","diff":"index >= at","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:114:EqualityOperator#2`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:148:ObjectLiteral` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"ObjectLiteral","source":"  const split = suite === null || suite === undefined ? { ok: false } : readSuite(suite, { exists });","diff":"{}","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:148:ObjectLiteral`
  - `core/skills/pull-work/scripts/suite-line-core.mjs:151:ObjectLiteral` - `{"file":"core/skills/pull-work/scripts/suite-line-core.mjs","mutator":"ObjectLiteral","source":"  const read = readRun(run, { exists });","diff":"{}","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/suite-line-core.mjs:151:ObjectLiteral`
- **Files:** edit `tests/unit/gate-core.test.mjs`; edit `tests/unit/gate-suites-core.test.mjs`; edit `tests/unit/lint-core.test.mjs`; edit `tests/unit/own-tests-core.test.mjs`; edit `tests/unit/suite-line-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/gate-core.test.mjs tests/unit/gate-suites-core.test.mjs tests/unit/lint-core.test.mjs tests/unit/own-tests-core.test.mjs tests/unit/suite-line-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/pull-work/scripts/gate-core.mjs:85:EqualityOperator#2`, `core/skills/pull-work/scripts/gate-core.mjs:162:Regex#3`, `core/skills/pull-work/scripts/suite-line-core.mjs:30:ConditionalExpression`, `core/skills/pull-work/scripts/suite-line-core.mjs:33:StringLiteral`, `core/skills/pull-work/scripts/suite-line-core.mjs:47:OptionalChaining`, `core/skills/pull-work/scripts/suite-line-core.mjs:67:BooleanLiteral`, `core/skills/pull-work/scripts/suite-line-core.mjs:69:EqualityOperator`, `core/skills/pull-work/scripts/suite-line-core.mjs:69:ConditionalExpression`, `core/skills/pull-work/scripts/suite-line-core.mjs:77:StringLiteral#2`, `core/skills/pull-work/scripts/suite-line-core.mjs:80:ConditionalExpression`, `core/skills/pull-work/scripts/suite-line-core.mjs:80:EqualityOperator#2`, `core/skills/pull-work/scripts/suite-line-core.mjs:111:ConditionalExpression`, `core/skills/pull-work/scripts/suite-line-core.mjs:109:LogicalOperator`, `core/skills/pull-work/scripts/suite-line-core.mjs:109:ConditionalExpression`, `core/skills/pull-work/scripts/suite-line-core.mjs:114:EqualityOperator#2`, `core/skills/pull-work/scripts/suite-line-core.mjs:148:ObjectLiteral`, `core/skills/pull-work/scripts/suite-line-core.mjs:151:ObjectLiteral`
- **Rerun waived:** 1
- **Rerun summary:** Mutation: stryker-node-esm - 4 files, 1611 killed, 18 survived, 0 no coverage, score 98.9%
- **Rerun log:** `reports/mutation/stryker.log`
