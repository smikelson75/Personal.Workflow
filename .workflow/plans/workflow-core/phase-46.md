# P46 - A script enforces who may add a `Lint Exception`

- **Outcome:** with a `Lint Config` in the Project Repo, the focused check of a Card fails on every `Lint Exception` that names no rule or gives no reason, on a new one that the Card did not plan unless `senior-engineer` added it for a line or function, on a whole-file one without its planned date, and on one that a `remove` line names; `/pull-work` never adds a lint settings path to a Card it writes or extends. Without a `Lint Config` nothing changes.
- **Covers:** R197, R193 (the `Lint Exception` rules in the focused check, `--at`), R99 (a `retry` never adds a lint settings path)
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; scripts run from the Project Repo root.
  - A `-core.mjs` file is pure: no argv, environment, file, network, process, stdout, stderr, or exit status. Its unit suite starts no process and touches no file.
  - No file under `core/skills/pull-work/`, `core/skills/work-planner/`, or `core/agents/` names a lint or format tool. Synthetic add-ons in tests are named `acme-lint`, for stack `acme-stack`.
  - No file spells the name of the agent-instructions file (locked `[R22-03]`).
  - Without `lint.workflow.json`, and without `--engineer senior`, every script prints what it printed before.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R197-03]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R197: that `junior-engineer`, `test-author`, and the `main` session add only planned `Lint Exception`s, and that `senior-engineer` adds unplanned ones only for a line or function, is agent behavior. The focused check enforces it (S02), and S05 checks the agent lines that state it.
  - R99: that `/pull-work` leaves a `retry` path out of `Files` and takes the blocked path on a settings hit is agent behavior. S04 checks the script that finds the hit, and S05 the lines that order it.
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: S02; S04; S06
- **Card Check:** 2 Cards checked (S14, S15); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace workflow-core P46` R197-01 R197-02 R197-03 R197-04 R197-05 R197-06 R197-07 R197-08 R197-09 R197-10 R197-11 R197-12 R197-13 R197-14 R197-15 R197-16 R99-31 R99-32 R197-17 R197-18 R197-19 R99-33 R150-47 R150-48 R197-20 R197-21 R197-22 R197-23 R197-24 R197-25 R197-26 R194-33 R194-34 R193-39 R193-40 R193-41 R197-27 R128-26 R128-27 R98-13 R99-34 R93-19 R94-23
  - lock: `git diff --exit-code <Tests locked> -- core/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Every `Lint Exception` in a Card's `Files` names a rule and a reason, and `remove` lines are kept

- **Kind:** build
- **Goal:** `focused-lint.mjs check|fix <slug> <PNN> <SNN>` prints an `exception:` line and exits 1 for each `Lint Exception` in a covered file of the Card's `Files` that names no rule or gives no reason, and for each one that a `remove` line of the Card's `Lint exceptions` field names.
- **Depends on:** none
- **Tier:** senior - creates the pure `Lint Exception` module and the Card field reader that S02 and S04 build on
- **Scenarios:**
  - Base: a repository with `Stack: acme-stack`, `Lint Config` `{"addon": "acme-lint"}`, and a `calc` Plan whose `phase-04.md` holds `build` Card S02 with `Files: edit src/total.mjs; edit src/legacy.mjs`. The synthetic lint script covers existing `.mjs` files, records its arguments outside the repository, and reports each line holding `lint-off` as a `Lint Exception` whose `scope`, `rules`, `reason`, and `until` come from that line; it honors `--at <ref>` by reading each path at that commit. The tree is clean.
  - R197-01: Given `src/total.mjs` holds, at `HEAD`, a `line` exception for `no-shadow` with the reason `callback API fixes the name`, when `check calc P04 S02` runs, then it exits 0 and stdout is exactly `Lint checked: 2 files`.
  - R197-02: Given `src/total.mjs` holds, at `HEAD`, a `line` exception at line 3 with no rules and a reason, and a `line` exception for `no-shadow` at line 7 whose reason is `null`, and `src/old.mjs`, which S02 does not list, holds one with neither, when `check calc P04 S02` runs, then it exits 1, stdout is exactly `exception: src/total.mjs:3 (no rule) - names no rule`, `exception: src/total.mjs:7 no-shadow - gives no reason`, `Lint checked: 2 files`, and no line names `src/old.mjs` (failure).
  - R197-03: Given a reason of only spaces, when `check calc P04 S02` runs, then that exception gets the `gives no reason` line (failure).
  - R197-04: Given S02's `- **Lint exceptions:**` field with the sub-bullet `remove src/legacy.mjs - max-depth - parser rewritten`, and `src/legacy.mjs` still holds a `file` exception for `max-depth, no-shadow` at line 1 with a reason, when `check calc P04 S02` runs, then it exits 1 and prints `exception: src/legacy.mjs:1 max-depth,no-shadow - still there after its remove line`; when that line is gone from the file, then it exits 0 (failure).
  - R197-05: Given S02's field holds the sub-bullet `add src/total.mjs - no-shadow - block - x`, and separately `add src/legacy.mjs - max-depth - file until 2027-02-30 - x`, when `check calc P04 S02` runs, then it exits 3, stdout is exactly `focused-lint: invalid Lint exceptions line in S02: <the sub-bullet text>`, and no lint script starts (failure).
  - R197-06: Given the `HEAD` state of R197-02, when `fix calc P04 S02` runs, then it exits 1 with the same two `exception:` lines before `Lint checked: 2 files`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p46-s01.test.mjs`
- **Files:** create `core/skills/pull-work/scripts/lint-exception-core.mjs`, `tests/unit/lint-exception-core.test.mjs`; edit `core/skills/pull-work/scripts/focused-lint.mjs`
- **Patterns:** `core/skills/pull-work/scripts/lint-core.mjs:136 - missLines(): sorting and line text of a pure miss list`; `core/skills/pull-work/scripts/focused-lint.mjs:112 - focused(): Card lookup, the no-Card stop, and the printed lines`; `core/skills/pull-work/scripts/gate-core.mjs - codeSpan() for a path in one code span`; `tests/unit/lint-core.test.mjs:13 - a unit suite of a pure lint module`
- **Decisions:**
  - `lint-exception-core.mjs` exports `cardSection(phaseText, id)`: the lines from the line `## <id> - ...` up to the next line that starts with `## `, split on `\r?\n` only; `null` when there is no such heading.
  - It exports `readExceptionPlan(sectionText)` -> `{ adds, removes }` or `{ invalid: <sub-bullet text> }`. The field is the line that starts `- **Lint exceptions:**` and its following lines that start with two spaces and `- `, up to the next line that starts `- **`. Without the field: `{ adds: [], removes: [] }`.
  - A sub-bullet splits on ` - `: `add <path> - <rules> - <scope> - <reason>` or `remove <path> - <rules> - <reason>`; the reason is the rest joined by ` - ` and is not empty. `<path>` may be one code span. `<rules>` splits on `,`, each trimmed and not empty. `<scope>` is `line`, `function`, or `file until <YYYY-MM-DD>` with a real calendar date. Anything else is `invalid`, holding the sub-bullet's text after its leading spaces and `- `. An `add` is `{ path, rules, scope, until, reason }` (`until` `null` unless `file`); a `remove` is `{ path, rules, reason }`. `rules` are sorted.
  - It exports `exceptionMisses({ files, exceptions, plan })` -> miss lines, sorted by path, then line, then the order of the broken rules here: `names no rule` (empty `rules`), `gives no reason` (`reason` `null` or only white space), `still there after its remove line` (a `remove` line names the same path, and the exception's `rules` share at least one rule with it). Only exceptions whose `file` is in `files` count.
  - A line is `exception: <file>:<line> <rules> - <broken rule>`; `<rules>` are the exception's rules joined by `,`, or `(no rule)` when there is none.
  - `focused-lint.mjs`: for `check` and `fix`, read the Card section with `cardSection` and its plan with `readExceptionPlan` before any lint script starts; `invalid` exits 3 with the one `focused-lint:` line. After the run, print the `exceptionMisses` lines after `missLines` and before `Lint checked: <n> files`; any miss exits 1.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change `missLines`, `runLint`, or the `ready`, `remind`, and `format` verbs; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R197-01|R197-02|R197-03|R197-04|R197-05|R197-06)\]" core/tools/workflow-core/tests/acceptance/p46-s01.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-exception-core.test.mjs` exit 0; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - A new `Lint Exception` must be planned, or added by `senior-engineer` for a line or function

- **Kind:** build
- **Goal:** `focused-lint.mjs check|fix <slug> <PNN> <SNN> [--engineer senior]` compares the Card's `Lint Exception`s with those at `HEAD` and fails each new one that is unplanned without `--engineer senior`, unplanned with `file` scope, or planned with `file` scope and another date than its `add` line.
- **Depends on:** S01
- **Tier:** senior - pins the counting rule for new exceptions and the `--at HEAD` lint call that P47 reuses
- **Scenarios:**
  - Base: the base of S01, where `src/total.mjs` and `src/legacy.mjs` hold no `Lint Exception` at `HEAD`, and the Card's edits are uncommitted.
  - R197-07: Given the working tree adds a `line` exception for `no-shadow` with a reason at line 5 of `src/total.mjs` and S02 has no `Lint exceptions` field, when `check calc P04 S02` runs, then it exits 1 and prints `exception: src/total.mjs:5 no-shadow - unplanned, only senior-engineer may add one`; when `check calc P04 S02 --engineer senior` runs, then it exits 0 (failure).
  - R197-08: Given the working tree adds a `file` exception for `max-depth` with a reason to `src/legacy.mjs`, when `check calc P04 S02 --engineer senior` runs, then it exits 1 and prints `exception: src/legacy.mjs:1 max-depth - unplanned with file scope` (failure).
  - R197-09: Given S02's field holds `add src/legacy.mjs - max-depth - file until 2027-03-31 - parser rewrite is planned`, when the new comment holds `max-depth`, a reason, and `2027-03-31`, then `check calc P04 S02` exits 0; when it holds no date, or `2027-04-30`, then it exits 1 with `exception: src/legacy.mjs:1 max-depth - file scope needs the date of its add line` (failure).
  - R197-10: Given an `add src/legacy.mjs - max-depth - file until 2020-01-01 - x` line and a matching comment with `2020-01-01`, when `check calc P04 S02` runs, then it exits 0.
  - R197-11: Given `src/total.mjs` holds at `HEAD` one `line` exception for `no-shadow` with a reason at line 3, when the working tree moves it to line 9, then `check calc P04 S02` exits 0; when the working tree keeps line 3 and adds a second one at line 7, then it prints exactly one `exception:` line, naming `src/total.mjs:7`; when the working tree moves it into `src/legacy.mjs`, then the line names `src/legacy.mjs` (failure).
  - R197-12: Given S02's field holds `add src/total.mjs - b-rule, a-rule - line - x`, when the working tree adds a `line` exception for `a-rule, b-rule`, then `check calc P04 S02` exits 0; when it adds a `function` exception for the same rules, then it fails with the `unplanned, only senior-engineer may add one` line (failure).
  - R197-13: Given S02 also lists `create src/round.mjs` and the working tree creates it with an exception, when `check calc P04 S02` runs, then the lint script ran twice: once with `check -- src/total.mjs src/legacy.mjs src/round.mjs` and once with `check --at HEAD -- src/total.mjs src/legacy.mjs`; given no exception in any covered file, then it ran once.
  - R197-14: Given `--engineer junior`, `--engineer` with no value, or `format calc P04 S02 --engineer senior`, when it runs, then it exits 2 with a stderr line that starts `usage: node focused-lint.mjs` (failure).
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p46-s02.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/lint-exception-core.mjs`, `tests/unit/lint-exception-core.test.mjs`, `core/skills/pull-work/scripts/focused-lint.mjs`, `core/skills/pull-work/scripts/lint-run.mjs`
- **Patterns:** `core/skills/pull-work/scripts/lint-run.mjs:55 - runLint(): the command array and the batches`; `core/skills/pull-work/scripts/lint-core.mjs:154 - matchesEntry(): foldPath when core.ignorecase is true`; `core/skills/pull-work/scripts/lint-format.mjs - how formatCard reads core.ignorecase`
- **Decisions:**
  - `runLint(root, operation, paths, { at } = {})`: with `at`, the arguments are `<operation> <args...> --at <at> -- <paths...>`; without it, unchanged.
  - The baseline run is `runLint(root, 'check', basePaths, { at: 'HEAD' })`, made only when the run of the Card's paths has at least 1 exception in a file of its `files`. `basePaths` are the Card's lint paths that `git ls-tree -r -z --name-only HEAD` lists, in the same order; with none, the baseline is empty and no second run starts. A baseline stop prints `Lint stopped: <cause>` and exits 3.
  - `exceptionMisses({ files, exceptions, plan, before, engineer })`: `before` is the baseline's exceptions (default `[]`), `engineer` is `'senior'` or `null`. A group is file, sorted rules, and scope. In each group, `new` = the group's count now minus its count in `before` when above 0. The reported new ones are the group's entries on lines that no `before` entry of the group held, in ascending line order, then the rest from the highest line down, until `new` are taken.
  - A new one is planned when an `add` line has the same path, the same sorted rules, and the same scope (`file` for `file until`). The broken rules, in this order after S01's: `unplanned, only senior-engineer may add one` (unplanned and `engineer` is not `'senior'`), `unplanned with file scope` (unplanned, scope `file`), `file scope needs the date of its add line` (planned, scope `file`, and `until` is not a real `YYYY-MM-DD` date equal to the `add` line's). Today's date is never compared.
  - Paths compare after dropping a leading `./`, and through `foldPath` when `git config --bool core.ignorecase` prints `true`.
  - `--engineer senior` may follow `<SNN>` for `check` and `fix` only; any other value or shape is a usage error.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change S01's line texts; compare an `until` date with today; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R197-07|R197-08|R197-09|R197-10|R197-11|R197-12|R197-13|R197-14)\]" core/tools/workflow-core/tests/acceptance/p46-s02.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-exception-core.test.mjs` exit 0; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - `done-when.mjs tap --card` passes `--engineer senior` to the focused check

- **Kind:** build
- **Goal:** `done-when.mjs tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"] [--engineer senior]` ends its focused check line with `--engineer senior` when that option is given.
- **Depends on:** none
- **Tier:** junior - extends the existing option parser and line builder in one file
- **Scenarios:**
  - Base: the base of locked `p44-s03.test.mjs`: `lint.workflow.json` at the repository root and `build` Card S02 with `Files: edit src/total.mjs`.
  - R197-15: Given the base, when `tap --card calc P04 S02 --engineer senior` runs, then it exits 0 and its last line matches `^node .*focused-lint\.mjs["']? check calc P04 S02 --engineer senior$`; with `--exclude "R1-01" --engineer senior` and with `--engineer senior --exclude "R1-01"`, the last line is the same and the Card's own line excludes `R1-01`; without `--engineer senior`, the last line ends `check calc P04 S02`.
  - R197-16: Given no `lint.workflow.json`, when `tap --card calc P04 S02 --engineer senior` runs, then it exits 0 and no line names `focused-lint.mjs`; given `--engineer junior`, `--engineer senior --engineer senior`, or `--engineer` alone, then it exits 2 (failure).
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p46-s03.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/done-when.mjs`
- **Patterns:** `core/skills/pull-work/scripts/done-when.mjs:184 - cardOptions(): the --exclude option`; `core/skills/pull-work/scripts/done-when.mjs:163 - focusedLine(): the appended check`
- **Decisions:**
  - `cardOptions` accepts `--exclude <IDs>` and `--engineer senior`, each at most once, in any order, and returns `{ exclude?, engineer? }`; anything else returns `null`.
  - `focusedLine(slug, phase, id, engineer)` appends ` --engineer senior` when `engineer` is `'senior'`; the rest of the line is unchanged.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change the `own`, `before`, `mutation`, or plain `tap` verbs; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R197-15|R197-16)\]" core/tools/workflow-core/tests/acceptance/p46-s03.test.mjs` exit 0; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - A script names the lint settings paths among given paths

- **Kind:** build
- **Goal:** `focused-lint.mjs settings <command> <slug> <path>...` prints `Lint settings path: <path>` and exits 1 for each given path that is `lint.workflow.json` or a path in the lint result's `settings`, and exits 0 with no output when none is, or when there is no `Lint Config`.
- **Depends on:** S02
- **Tier:** junior - a new verb that follows `ready` and S01's pure module, with every rule pinned
- **Scenarios:**
  - Base: the base of S01, where the synthetic lint script reports `settings` `["eslint.config.mjs", ".prettierignore"]` for a `check` with 0 paths.
  - R99-31: Given the base, when `settings pull-work calc src/total.mjs lint.workflow.json eslint.config.mjs` runs, then it exits 1, stdout is exactly `Lint settings path: eslint.config.mjs` and `Lint settings path: lint.workflow.json`, and the lint script ran once with exactly `check --` (failure).
  - R99-32: Given the base, when `settings pull-work calc src/total.mjs` runs, then it exits 0 with empty stdout; with `core.ignorecase` `true`, `./ESLint.config.mjs` prints `Lint settings path: ./ESLint.config.mjs` and exits 1; with `core.ignorecase` `false` it exits 0.
  - R197-17: Given no `lint.workflow.json`, when `settings pull-work calc lint.workflow.json` runs, then it exits 0 with empty stdout and no lint script starts; given `lint.workflow.json` `{"addon": "Acme Lint"}`, then it exits 3 and its last line is `Correct or delete lint.workflow.json, then rerun /pull-work calc.`; given `{"addon": "acme-lint", "warn": true}`, then it exits 3 and its last line is `Continue: run /acme-lint in a fresh Conversation.`; given no path, or a command other than `work-planner` or `pull-work`, then it exits 2 (failure).
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p46-s04.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/focused-lint.mjs`, `core/skills/pull-work/scripts/lint-exception-core.mjs`, `tests/unit/lint-exception-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/focused-lint.mjs:37 - ready(): the command check and setupStop`; `core/skills/pull-work/scripts/lint-run.mjs:84 - setupStop()`
- **Decisions:**
  - `lint-exception-core.mjs` exports `settingsHits(paths, settings, ignoreCase)` -> the given paths, each as given, whose form without a leading `./` equals `lint.workflow.json` or a `settings` path (through `foldPath` when `ignoreCase`), sorted ascending, each once.
  - `settings` gets the lint result from `runLint(root, 'check', [])`; a stop prints the lines of `setupStop(root, <command>, <slug>)` and exits 3.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change the `check`, `fix`, `format`, `ready`, or `remind` output; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R99-31|R99-32|R197-17)\]" core/tools/workflow-core/tests/acceptance/p46-s04.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-exception-core.test.mjs` exit 0; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - Skills, agents, and the phase format state the `Lint Exception` rules

- **Kind:** build
- **Goal:** the `Lint exceptions` Card field, `--engineer senior` on every dispatch to `senior-engineer`, the settings check before a `retry` or `Review` fix Card writes `Files`, and each engineer's limit are stated as stable markers.
- **Depends on:** S02, S03, S04
- **Tier:** junior - text edits whose lines and markers are pinned below
- **Scenarios:**
  - R197-18: Given `core/skills/work-planner/references/PHASE-FORMAT.md`, when its `## Card Schema` section is read, then one line starts `- **Lint exceptions** (optional, only with a Lint Config):` and holds `add <path>`, `remove <path>`, and `file until <YYYY-MM-DD>`; its `## Materializing Done When` section has a line holding `--engineer senior`.
  - R197-19: Given `core/agents/junior-engineer.agent.md` and `core/agents/senior-engineer.agent.md`, when they are read, then each has exactly one line that starts `- **Lint exceptions:**`; the junior line holds `` `add` ``, and the senior line holds `` `add` ``, `` `line` ``, and `` `function` ``; the `- **Lint fixes:**` lines are unchanged.
  - R99-33: Given `core/skills/pull-work/SKILL.md`, when it is read, then the `- Retry:` line of `## Escalation` and the `Review round <r> fix:` line each hold `focused-lint.mjs settings pull-work <slug>` and `Lint settings path:`, and the Dispatch step's `Materialize the `Done when`` line, the `## Mutation Fix Rounds` `- Exit 3:` line, and `## Escalation` each hold `--engineer senior`; `core/skills/work-planner/SKILL.md`'s Setup Build `- Dispatch:` line holds `--engineer senior` (failure guard).
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p46-s05.test.mjs`
- **Files:** edit `core/skills/work-planner/references/PHASE-FORMAT.md`, `core/agents/junior-engineer.agent.md`, `core/agents/senior-engineer.agent.md`, `core/skills/pull-work/SKILL.md`, `core/skills/work-planner/SKILL.md`
- **Patterns:** `core/agents/junior-engineer.agent.md:27 - the - **Lint fixes:** line`; `core/skills/pull-work/SKILL.md:91 - the - Retry: line`; `core/skills/work-planner/references/PHASE-FORMAT.md:47 - the - **Files:** schema line`
- **Decisions:**
  - PHASE-FORMAT `## Card Schema`, after `- **Files:**`: `- **Lint exceptions** (optional, only with a Lint Config): the Card's planned `Lint Exception`s, one sub-bullet each: `add <path> - <rule>[, <rule>...] - <line|function> - <reason>`, `add <path> - <rule>[, <rule>...] - file until <YYYY-MM-DD> - <reason>`, or `remove <path> - <rule>[, <rule>...] - <reason>`; a `file until` date is after the day of approval; approved with the Card at its Checkpoint.`
  - PHASE-FORMAT `## Materializing Done When`, after the existing `tap --card` sentence: `When `senior-engineer` gets the Card, `tap --card` also takes `--engineer senior`, and the focused check line ends with `--engineer senior`.`
  - junior line: `- **Lint exceptions:** add only the Card's `add` lines; never turn a lint or format rule off otherwise, and edit `lint.workflow.json` or a lint settings file only when the Card's `Files` lists it.` Senior line: `- **Lint exceptions:** add the Card's `add` lines; an unplanned one only for a `line` or `function`, naming its rule and reason; never for a whole file, and edit `lint.workflow.json` or a lint settings file only when the Card's `Files` lists it.`
  - pull-work: the Dispatch step's `Materialize the `Done when`` line, the `## Mutation Fix Rounds` `- Exit 3:` line, and the escalated and `retry` dispatches in `## Escalation` add `--engineer senior` to `tap --card` whenever `senior-engineer` gets the Card. The `- Retry:` line first runs `node .github/skills/pull-work/scripts/focused-lint.mjs settings pull-work <slug> <Files add paths>`: exit 1 adds no path, writes its `Lint settings path:` lines into the Diagnosis, and takes the blocked path. The `Review round <r> fix:` line runs the same command on the line's `Files`: exit 1 leaves those paths out of `Files` and copies the lines into the brief. Exit 3 prints its lines and stops as the Lint setup stop does.
  - work-planner Setup Build `- Dispatch:` line adds `--engineer senior` to its `tap --card` command.
- **Do not:** edit `core/tools/workflow-core/tests/**`; name a lint or format tool; change the `- **Lint fixes:**` lines or the existing `tap --card` sentence of PHASE-FORMAT; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R197-18|R197-19|R99-33)\]" core/tools/workflow-core/tests/acceptance/p46-s05.test.mjs` exit 0; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - The focused check and `settings` run without a `git` program

- **Kind:** fix
- **Goal:** `focused-lint.mjs check`, `fix`, and `settings` do not crash when no `git` program is on `PATH`; `core.ignorecase` then counts as not `true`.
- **Depends on:** none
- **Tier:** junior - one guarded read of a git setting in one file
- **Restores:** Q-lint-costs-no-tokens-of-its-own - gate suite: `check calc P04 S02` with a `PATH` that holds no program throws `TypeError: Cannot read properties of undefined (reading 'trim')`
- **Files:** edit `core/skills/pull-work/scripts/focused-lint.mjs`
- **Patterns:** `core/skills/pull-work/scripts/focused-lint.mjs:172 - focused(): the core.ignorecase read that throws`; `core/skills/pull-work/scripts/focused-lint.mjs:188 - settings(): the same read`
- **Decisions:**
  - `spawnSync` returns `stdout` `null` or `undefined` when the program is not found.
  - One helper `ignoresCase(root)` in `focused-lint.mjs` returns `true` only when `git config --bool core.ignorecase` prints `true`, and `false` when `git` cannot start; `focused` and `settings` both call it.
  - When it returns `true`, paths that differ only in letter case stay the same path, as before; locked `[R99-32]` in `core/tools/workflow-core/tests/acceptance/p46-s04.test.mjs` covers it.
  - With a `PATH` that holds no program, and with no lint error, no unformatted file, and no `Lint Exception` in the covered files, `check` and `fix` exit 0 and print only `Lint checked: <n> files`. A lint error or an unformatted file still prints its miss line and exits 1.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change any printed line or exit code when `git` is present; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(Q-lint-costs-no-tokens-of-its-own)\]" core/tools/workflow-core/tests/acceptance/p44-s02.test.mjs` exits 0; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - The `Review` fix Card line starts with its `Exit 0: write one` marker again

- **Kind:** fix
- **Goal:** in `## Review` of `core/skills/pull-work/SKILL.md`, exactly one line starts with ``  - Exit 0: write one `fix` Card``, and it still orders the lint settings check before `Files` is written.
- **Depends on:** none
- **Tier:** junior - moves one sentence and adds one sentence in one file
- **Restores:** R150-07 in `core/tools/workflow-core/tests/acceptance/p28-s05.test.mjs`, R150-34 in `core/tools/workflow-core/tests/acceptance/p36-s04.test.mjs` - gate suite: the settings check was written in front of `write one`, so no line starts with the marker
- **Files:** edit `core/skills/pull-work/SKILL.md`
- **Patterns:** `core/skills/pull-work/SKILL.md:173 - the - Exit 0: line of ## Review`; `core/skills/pull-work/SKILL.md:91 - the - Retry: line`
- **Decisions:**
  - The `- Exit 0:` line starts ``  - Exit 0: write one `fix` Card per `Fix card:` line``. The settings check stays on the same line, after the sentence that lists the Card's fields, and says it runs before `Files` is written.
  - The same line keeps `Review round <r> fix:`, `focused-lint.mjs settings pull-work <slug>`, `Lint settings path:`, and the `done-when.mjs own` command.
  - The settings check's exit 1 and exit 3 rules on that line keep their meaning.
  - The `- Retry:` line also says that exit 3 of the settings check prints its lines and stops as the Lint setup stop does.
- **Do not:** edit `core/tools/workflow-core/tests/**`; name a lint or format tool; change another rule of the file; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-07)\]" core/tools/workflow-core/tests/acceptance/p28-s05.test.mjs` and `node --test --test-reporter=tap --test-name-pattern="\[(R150-34)\]" core/tools/workflow-core/tests/acceptance/p36-s04.test.mjs` exit 0; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - Kill P46 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `0647b0ddb469bcaaf5ac26309693a80b5401e1b7`
- **Targets:**
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:7:Regex#7` - `core/skills/pull-work/scripts/lint-exception-core.mjs:7` Regex -> `/^file until (\d{4}-\d{2}-\d{2})/`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:7:Regex#8` - `core/skills/pull-work/scripts/lint-exception-core.mjs:7` Regex -> `/file until (\d{4}-\d{2}-\d{2})$/`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:9:Regex#4` - `core/skills/pull-work/scripts/lint-exception-core.mjs:9` Regex -> `` /^(`+)(?!`).*(?<!`)\1/ ``
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:9:Regex` - `core/skills/pull-work/scripts/lint-exception-core.mjs:9` Regex -> `` /(`+)(?!`).*(?<!`)\1$/ ``
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:13:Regex` - `core/skills/pull-work/scripts/lint-exception-core.mjs:13` Regex -> `/\r\n/`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:22:MethodExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:22` MethodExpression -> `line.endsWith(FIELD)`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:23:ConditionalExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:23` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:25:MethodExpression#2` - `core/skills/pull-work/scripts/lint-exception-core.mjs:25` MethodExpression -> `lines.slice(start + 1, end === -1 ? lines.length : end)`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:25:ArithmeticOperator` - `core/skills/pull-work/scripts/lint-exception-core.mjs:25` ArithmeticOperator -> `start - 1`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:25:ConditionalExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:25` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:25:UnaryOperator` - `core/skills/pull-work/scripts/lint-exception-core.mjs:25` UnaryOperator -> `+1`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:29:ConditionalExpression#3` - `core/skills/pull-work/scripts/lint-exception-core.mjs:29` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:29:StringLiteral#2` - `core/skills/pull-work/scripts/lint-exception-core.mjs:29` StringLiteral -> `"Stryker was here!"`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:43` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:49:Regex#3` - `core/skills/pull-work/scripts/lint-exception-core.mjs:49` Regex -> `/^(add|remove) (.+)/`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:49:Regex` - `core/skills/pull-work/scripts/lint-exception-core.mjs:49` Regex -> `/(add|remove) (.+)$/`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:52:MethodExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:52` MethodExpression -> `pathText`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:54:MethodExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:54` MethodExpression -> `rest.shift() ?? ''`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:55:MethodExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:55` MethodExpression -> `rest.join(' - ')`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:72:Regex#3` - `core/skills/pull-work/scripts/lint-exception-core.mjs:72` Regex -> `/^(?:\.\/+)/`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:72:Regex#2` - `core/skills/pull-work/scripts/lint-exception-core.mjs:72` Regex -> `/^(?:\.\/)+/`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:72:Regex` - `core/skills/pull-work/scripts/lint-exception-core.mjs:72` Regex -> `/(?:\.\/+)+/`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:78:MethodExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:78` MethodExpression -> `remove.rules.every(rule => exception.rules.includes(rule))`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:82:ConditionalExpression#4` - `core/skills/pull-work/scripts/lint-exception-core.mjs:82` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:82:ConditionalExpression#5` - `core/skills/pull-work/scripts/lint-exception-core.mjs:82` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:88:MethodExpression#2` - `core/skills/pull-work/scripts/lint-exception-core.mjs:88` MethodExpression -> `"entries.filter(({\n  line\n}) => !lines.has(line))"` (JSON string)
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:88:ArrowFunction#2` - `core/skills/pull-work/scripts/lint-exception-core.mjs:88` ArrowFunction -> `() => undefined`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:89:MethodExpression#2` - `core/skills/pull-work/scripts/lint-exception-core.mjs:89` MethodExpression -> `"entries.filter(({\n  line\n}) => lines.has(line))"` (JSON string)
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:89:MethodExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:89` MethodExpression -> `entries`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:88:ArithmeticOperator` - `core/skills/pull-work/scripts/lint-exception-core.mjs:88` ArithmeticOperator -> `a.line + b.line`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:89:ArithmeticOperator` - `core/skills/pull-work/scripts/lint-exception-core.mjs:89` ArithmeticOperator -> `b.line + a.line`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:89:ArrowFunction#2` - `core/skills/pull-work/scripts/lint-exception-core.mjs:89` ArrowFunction -> `() => undefined`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:116:MethodExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:116` MethodExpression -> `planned.every(add => add.until === until)`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:120:ConditionalExpression#3` - `core/skills/pull-work/scripts/lint-exception-core.mjs:120` ConditionalExpression -> `false`
- **No coverage:**
  - `core/skills/pull-work/scripts/lint-exception-core.mjs` - 2 no-coverage mutants on lines 48, 54
- **Critique:** none
- **Confirmed equivalents:** none
- **Claims:**
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression` - read as `until !== undefined` replaced by `true`: `isDate(undefined)` builds an invalid Date and returns false, so the result is still null.
- **Waiver drafts:**
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression` - `{"file":"core/skills/pull-work/scripts/lint-exception-core.mjs","mutator":"ConditionalExpression","source":"  return until !== undefined && isDate(until) ? { scope: 'file', until } : null;","diff":"true","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression`
- **Files:** edit `tests/unit/lint-exception-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/lint-exception-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression`, `core/skills/pull-work/scripts/lint-exception-core.mjs:48:StringLiteral`, `core/skills/pull-work/scripts/lint-exception-core.mjs:54:StringLiteral#2`
- **Rerun summary:** Mutation: stryker-node-esm - 1 files, 321 killed, 3 survived, 0 no coverage, score 99.1%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 1 failed - survivors remain: core/skills/pull-work/scripts/lint-exception-core.mjs:48:StringLiteral, core/skills/pull-work/scripts/lint-exception-core.mjs:54:StringLiteral#2

## S09 - Kill P46 mutation survivors, round 2

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 2 of 3
- **Round base:** `b65f495e4a546e8e256892131871f8ec117e5b8b`
- **Targets:**
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression` - `core/skills/pull-work/scripts/lint-exception-core.mjs:43` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:48:StringLiteral` - `core/skills/pull-work/scripts/lint-exception-core.mjs:48` StringLiteral -> `"Stryker was here!"`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:54:StringLiteral#2` - `core/skills/pull-work/scripts/lint-exception-core.mjs:54` StringLiteral -> `"Stryker was here!"`
- **Critique:** none
- **Confirmed equivalents:**
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression` - with `until !== undefined` forced to true, `isDate(undefined)` builds an invalid date (NaN, probed) and returns false, so `readScope` still returns null. Forcing the whole `&&` condition to true is a different mutant, and the existing invalid `block` and `file` cases kill it.
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:48:StringLiteral` - the `ruleText` default applies only when there is no ` - `. Then `rest` is empty, `reason` is `''`, and both `add` and `remove` bullets return null whatever `rules` holds.
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:54:StringLiteral#2` - the `''` default is used only when there is no scope part. Then `reason` is also `''`, and `readScope` returns null for both `''` and `"Stryker was here!"`, so the bullet is null either way.
- **Verdict:** approve
- **Claims:**
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression` - with the guard forced to true, an undefined `until` reaches `isDate`, which builds an invalid date and returns false, so the result is still null.
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:48:StringLiteral` - the `ruleText` default applies only when the text has no ` - `, so `rest` is empty, `reason` is `''` and the bullet returns null whatever the rules are.
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:54:StringLiteral#2` - with no scope part, `readScope` returns null for both `''` and `"Stryker was here!"`.
- **Waiver drafts:**
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression` - `{"file":"core/skills/pull-work/scripts/lint-exception-core.mjs","mutator":"ConditionalExpression","source":"  return until !== undefined && isDate(until) ? { scope: 'file', until } : null;","diff":"true","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:48:StringLiteral` - `{"file":"core/skills/pull-work/scripts/lint-exception-core.mjs","mutator":"StringLiteral","source":"  const [head, ruleText = '', ...rest] = text.split(' - ');","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/lint-exception-core.mjs:48:StringLiteral`
  - `core/skills/pull-work/scripts/lint-exception-core.mjs:54:StringLiteral#2` - `{"file":"core/skills/pull-work/scripts/lint-exception-core.mjs","mutator":"StringLiteral","source":"  const scope = verb === 'add' ? readScope((rest.shift() ?? '').trim()) : {};","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/lint-exception-core.mjs:54:StringLiteral#2`
- **Files:** edit `tests/unit/lint-exception-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/lint-exception-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/pull-work/scripts/lint-exception-core.mjs:43:ConditionalExpression`, `core/skills/pull-work/scripts/lint-exception-core.mjs:48:StringLiteral`, `core/skills/pull-work/scripts/lint-exception-core.mjs:54:StringLiteral#2`
- **Rerun summary:** Mutation: stryker-node-esm - 1 files, 321 killed, 3 survived, 0 no coverage, score 99.1%
- **Rerun log:** `reports/mutation/stryker.log`

## S10 - Regression cases for S12

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R150-47, R150-48
- **Restores:** R150-47, R150-48
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p46-s10.test.mjs`
- **Goal:** an escalated or retried dispatch keeps the exclusion of other slices' tests (R150). The merged finding: the escalated and `retry` dispatches name a `tap --card` command without `--exclude "<IDs>"`, so a Card whose `Done when` holds `{regression-exclude}` runs other slices' deliberately failing tests. Read `core/skills/pull-work/SKILL.md` through stable markers only, as `p46-s05.test.mjs` does. Failing inputs:
  - R150-47: the `- Junior stop:` line of `## Escalation` must hold `done-when.mjs tap --card <slug> <PNN> <SNN>`, `--exclude "<IDs>"`, and `--engineer senior`. Today: it has no `--exclude "<IDs>"`.
  - R150-48: the `- Retry:` line of `## Escalation` must hold the same three markers. Today: it has no `--exclude "<IDs>"`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-47|R150-48)\]" core/tools/workflow-core/tests/acceptance/p46-s10.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Verdict:** approve

## S11 - Regression cases for S13

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R197-20, R197-21, R197-22, R197-23, R197-24, R197-25, R197-26
- **Restores:** R197-20, R197-21, R197-22, R197-23, R197-24, R197-25, R197-26
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p46-s11.test.mjs`
- **Goal:** an unchanged `Lint Exception` never counts as new because a path differs from `HEAD` only in letter case (R197). The merged finding: with `core.ignorecase` `true`, `pathsAtHead` finds a path at `HEAD` by folded case but passes the Card's or disk's spelling to `check --at HEAD`; the commit does not hold that spelling, so the baseline is empty and an old `Lint Exception` counts as new. Build the repository and the synthetic lint script as `p46-s02.test.mjs` does. Base: `core.ignorecase` `true`, and `HEAD` holds `src/total.mjs` with an unchanged `line` exception for `no-shadow` with a reason. Apart from R197-25, the cases need a case-insensitive disk; skip them elsewhere the way `p35-s01.test.mjs` does (`needs core.ignorecase=true`). Each case expects exit 0 and no `exception:` line. Failing inputs:
  - R197-20: `Files: edit src/Total.mjs`, and again `Files: edit Src/total.mjs`; `check calc P04 S02`; the second lint call is `check --at HEAD -- src/total.mjs`.
  - R197-21: `Files: edit src/Total.mjs`; `fix calc P04 S02`.
  - R197-22: `Files: edit src/Total.mjs`, where the unchanged exception has `file` scope; `check calc P04 S02 --engineer senior`.
  - R197-23: `Files: edit Src/`; `check calc P04 S02`.
  - R197-24: `Files: edit Src/*.mjs`; `check calc P04 S02`.
  - R197-25: `Files: edit src/`, with the file on disk renamed to `src/Total.mjs` and not committed; `check calc P04 S02`.
  - R197-26: `Files: edit src/total.mjs; edit src/Total.mjs`; `check calc P04 S02`; it also prints `Lint checked: 1 files`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R197-20|R197-21|R197-22|R197-23|R197-24|R197-25|R197-26)\]" core/tools/workflow-core/tests/acceptance/p46-s11.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Verdict:** approve

## S12 - Review round 1 fix: an escalated or retried dispatch drops the exclusion of other slices' tests

- **Kind:** fix
- **Goal:** the `- Junior stop:` and `- Retry:` lines of `core/skills/pull-work/SKILL.md` give `tap --card` its `--exclude "<IDs>"`. This reaches: `build`, `verify`, and non-mutation `fix` Cards written earlier with `{regression-exclude}`; any lane that dispatches a `junior` or `senior` Card; the junior stop escalation, retry 1 and retry 2, and the fresh `senior-engineer` after a fixture repair; at least one other slice not `completed`.
- **Depends on:** S10
- **Tier:** junior - one option added to two lines of one file
- **Restores:** R150-47, R150-48; review - the escalated and `retry` dispatches name a `tap --card` command without `--exclude "<IDs>"`, so a Card whose `Done when` holds `{regression-exclude}` runs other slices' deliberately failing tests; reaches build, verify, and non-mutation fix Cards written earlier with `{regression-exclude}`; any lane that dispatches a junior or senior Card; the junior stop escalation, retry 1 and retry 2, and the fresh senior-engineer after a fixture repair; at least one other slice not completed
- **Pre-fix:** a5d68705f3c2731bcd12459312d7a768e4aed8ce
- **Files:** edit `core/skills/pull-work/SKILL.md`
- **Patterns:** `core/skills/pull-work/SKILL.md:69 - Dispatch step 3: --exclude "<IDs>" and when it is left out`; `core/skills/pull-work/SKILL.md:88 - the - Junior stop: line`; `core/skills/pull-work/SKILL.md:91 - the - Retry: line`
- **Decisions:**
  - Both lines give `tap --card <slug> <PNN> <SNN> --exclude "<IDs>" --engineer senior`, with `<IDs>` and the rule "leave out `--exclude "<IDs>"` when nothing is excluded" as in Dispatch step 3.
  - Keep `--engineer senior`, the settings check, and every other marker on both lines (locked `[R99-33]`).
- **Do not:** edit `core/tools/workflow-core/tests/**`; name a lint or format tool; change another rule of the file; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-47|R150-48)\]" core/tools/workflow-core/tests/acceptance/p46-s10.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S13 - Review round 1 fix: a path that differs from `HEAD` only in letter case is read under the wrong spelling

- **Kind:** fix
- **Goal:** `focused-lint.mjs check|fix` reads each Card path at `HEAD` under the name Git lists. This reaches: `build`, `setup`, and every `fix` Card (`Review`, `Triage`, mutation); `check` and `fix`; `standard` and `small` lanes; without `--engineer senior` for any scope, and with it for `file` scope; with `core.ignorecase` `true`: a file entry in another case, a folder part in another case, a folder entry, a glob entry, a file whose case on disk differs from `HEAD`, and one file listed twice in two cases.
- **Depends on:** S11
- **Tier:** junior - one path helper and one map key in one file, with the fix pinned
- **Restores:** R197-20, R197-21, R197-22, R197-23, R197-24, R197-25, R197-26; review - with `core.ignorecase` `true`, `pathsAtHead` finds a path at `HEAD` by folded case but passes the Card's or disk's spelling to `check --at HEAD`, so the baseline is empty and an old `Lint Exception` counts as new; reaches build, setup, and every fix Card; check and fix; standard and small lanes; without `--engineer senior` for any scope, and with it for file scope; a file entry, a folder part, a folder entry, and a glob entry in another case, a file whose case on disk differs from `HEAD`, and one file listed twice in two cases
- **Pre-fix:** a5d68705f3c2731bcd12459312d7a768e4aed8ce
- **Files:** edit `core/skills/pull-work/scripts/focused-lint.mjs`
- **Patterns:** `core/skills/pull-work/scripts/focused-lint.mjs:128 - pathsAtHead(): returns the Card's spelling`; `core/skills/pull-work/scripts/focused-lint.mjs:105 - lintPaths(): the map of the Card's paths`; `core/skills/pull-work/scripts/lint-format.mjs - formatPaths(): paths spelled as Git spells them`
- **Decisions:**
  - `pathsAtHead` returns the name that `git ls-tree` lists, in the order of the Card's paths. An exact match wins over a folded one.
  - `lintPaths` keys its map by `foldPath(fromRoot(path), ignoreCase)`, so one file listed in two cases is passed once, in its first spelling. `focused` therefore reads `ignoresCase(root)` before it calls `lintPaths`.
  - The first lint run keeps the Card's spelling, and printed lines keep the spelling they have now. Without a `git` program, `ignoresCase` still returns `false` (S06).
- **Do not:** edit `core/tools/workflow-core/tests/**`; change a printed line or an exit code for paths spelled as in `HEAD`; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R197-20|R197-21|R197-22|R197-23|R197-24|R197-25|R197-26)\]" core/tools/workflow-core/tests/acceptance/p46-s11.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S14 - `review-scope.mjs` repeats the same Git reads and passes its time limit under suite load

- **Kind:** fix
- **Goal:** `review-scope.mjs` reads each commit's changed paths, parent, and file content from Git once per run, so `[R194-31]` and `[R194-32]` finish well inside their 45 s child limit while the whole suite runs in parallel.
- **Depends on:** S15
- **Tier:** junior - per-run caches in one file, like the two that exist
- **Restores:** R194-33, R194-34, R194-31, R194-32; gate suite - `sweep calc P04` after 14 conflicting formatting commits is killed (`SIGKILL`) at the 45 s child limit when the whole suite runs in parallel
- **Diagnosis:** two of the three P46 Gate passes failed on `[R194-31]` alone (about 61 s for the test); alone it passes in about 28 s. P46 changed no line of `core/skills/pull-work/scripts/review-scope.mjs`. `comparisonFile` is cached, but its loop still starts a new `git` process for `changedBy`, `commitOf`, and `fileAt` of the same commits in every nested range, about k^2/2 times for k formatting commits.
- **Files:** edit `core/skills/pull-work/scripts/review-scope.mjs`
- **Patterns:** `core/skills/pull-work/scripts/review-scope.mjs:125 - changedBy(): one git process per call`; `core/skills/pull-work/scripts/review-scope.mjs:80 - fileAt(): two git processes per call`; `core/skills/pull-work/scripts/review-scope.mjs:132 - a per-run cache, cleared in scopeLines()`
- **Decisions:**
  - Add three module-level `Map` caches beside `formattingByEnd` and `comparisonByKey`: `changedBy` keyed by its `sha` and filters, `fileAt` keyed by `rev` and `path`, and the parent sha in `computeComparisonFile` keyed by `sha`. Join key parts with `\0`, as the existing keys do. A `null` result of `fileAt` is cached too, so test with `has`.
  - `scopeLines` clears the three caches where it clears the two existing ones. A failed Git call still throws and caches nothing.
  - The cached values are shared: no code changes a returned array, object, or Buffer in place.
  - No printed line and no exit code changes.
  - A trial copy with these three caches ran the 14-round `sweep` in 10 s instead of 24 s, with the same output.
- **Do not:** edit `core/tools/workflow-core/tests/**` or raise a time limit there; change any output; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R194-33|R194-34)\]" core/tools/workflow-core/tests/acceptance/p46-s15.test.mjs` and `node --test --test-reporter=tap --test-name-pattern="\[(R194-31|R194-32)\]" core/tools/workflow-core/tests/acceptance/p45-s07.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S15 - Regression cases for S14

- **Kind:** test-fix
- **Scope:** regression
- **Verdict:** approve
- **Depends on:** none
- **Adds:** R194-33, R194-34
- **Restores:** R194-33, R194-34
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p46-s15.test.mjs`
- **Goal:** `review-scope.mjs` asks Git for the same commit data at most once per run (R194). The finding: for k conflicting formatting commits on one path, the script starts the same `git` reads about k^2/2 times, so `[R194-31]` passes its time limit under suite load. Build the repository as `p45-s07.test.mjs` does, with 4 rounds instead of 14. Run the script with the environment variable `GIT_TRACE2_EVENT` set to the absolute path of a new file outside the repository; Git appends one JSON object per line there, and each object with `event` `start` holds the command in `argv`. Each case expects exit 0, the one line `file: src/total.mjs`, at least one `start` event for each of `diff-tree`, `ls-tree`, and `rev-parse`, and no two `start` events of these three commands with equal arguments after the program name. Assert no time and no other Git command. Failing inputs:
  - R194-33: `sweep calc P04` after the 4 rounds; it also prints 4 `Review part:` lines. Today `diff-tree`, `ls-tree`, and `rev-parse` commands repeat.
  - R194-34: `refix calc <pre-fix>` with the same 4 rounds after `<pre-fix>`. Today the same commands repeat.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R194-33|R194-34)\]" core/tools/workflow-core/tests/acceptance/p46-s15.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts

## S16 - Regression cases for S17

- **Kind:** test-fix
- **Scope:** regression
- **Verdict:** approve
- **Depends on:** none
- **Adds:** R193-39, R193-40, R193-41, R197-27, R128-26, R128-27, R98-13, R99-34, R93-19, R94-23
- **Restores:** R193-39, R193-40, R193-41, R197-27, R128-26, R128-27, R98-13, R99-34, R93-19, R94-23
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p46-s16.test.mjs`
- **Goal:** a Card's path entry names a changed path that differs from it only in letter case when `core.ignorecase` is `true` (the `Path case` rule of the spec). The merged finding: `focused-lint.mjs`, `mutation-round.mjs`, `card-check.mjs`, and `route.mjs` compare entry and path by exact case, while `matchesEntry` in `lint-core.mjs` folds both sides. Every case sets `core.ignorecase` `true`. A case that needs a case-insensitive disk is skipped elsewhere the way `p35-s01.test.mjs` does. Build the lint repository as `p46-s11.test.mjs` does, the mutation round as `p10-s02.test.mjs` does, the running Cards as `p35-s01.test.mjs` does. Failing inputs:
  - R193-39: `src/total.mjs` holds a lint error; `focused-lint.mjs check calc P04 S02` with `Files: edit src/Total*.mjs`, then `src/*.MJS`, `./src/tota?.MJS`, and `**/Total.mjs`; expects exit 1, a line that starts with `lint: src/total.mjs:`, and `Lint checked: 1 files`. Today: exit 0 and `Lint checked: 0 files`.
  - R193-40: `src/deep/x.mjs` holds a lint error, `Files: edit src/**/Deep/*.mjs`; `check calc P04 S02` expects exit 1 and its `lint:` line. Today: exit 0.
  - R193-41: `Files: edit src/Total*.mjs`; `fix calc P04 S02` expects the lint script to get `src/total.mjs`. Today: it gets no path.
  - R197-27: a new unplanned `line` exception in `src/total.mjs`, `Files: edit src/Total*.mjs`; `check calc P04 S02` expects exit 1 and a line that starts with `exception: src/total.mjs:`. Today: exit 0.
  - R128-26: gate result `unitSuites: ["test/unit/**/*.Test.mjs"]`, then `["test/unit/A.test.mjs"]`; the round edits `test/unit/a.test.mjs` and the rerun exits 0; `mutation-round.mjs check` expects exit 4, `Review: S03`, and the edit kept. Today: exit 3, `Dispatch: S04`, and the edit reverted.
  - R128-27: the same with the folder entry `["Test/unit"]`; needs a case-insensitive disk.
  - R98-13: `src/total.mjs` changed; `card-check.mjs calc S02` with `Files: edit src/Total.mjs`, then `Files: edit Src/`; expects exit 0 and empty stdout. Today: exit 1 and `outside Files: src/total.mjs`.
  - R99-34: S02 (`edit src/total.mjs`) and S03 (`edit src/Round.mjs`) both `in progress`, `src/total.mjs` and `src/round.mjs` changed; `card-check.mjs calc S02 --revert` expects only `reverted: src/total.mjs`, and `src/round.mjs` keeps its change. Today: `src/round.mjs` is reverted too.
  - R93-19: `Next: running S02`, `Files: edit src/Total.mjs`, `src/total.mjs` changed; `route.mjs pull-work calc` expects exit 0 with mode `dispatch`. Today: exit 3 and `Uncommitted changes stop /pull-work:`.
  - R94-23: `route.mjs work-planner calc` twice: `Next: P04 S02` with S02 a `setup` Card, `Files: edit src/Total.mjs`, and `src/total.mjs` changed, expects exit 0 with mode `setup-build`; `Next: phase review P04`, `Acceptance tests: t/A.mjs`, and `t/a.mjs` changed, expects exit 0 with mode `phase-review`. Today: both exit 3.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-39|R193-40|R193-41|R197-27|R128-26|R128-27|R98-13|R99-34|R93-19|R94-23)\]" core/tools/workflow-core/tests/acceptance/p46-s16.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts

## S17 - Review round 2 fix: a Card's path entry is matched by exact letter case although `core.ignorecase` is `true`

- **Kind:** fix
- **Goal:** the four scripts match a Card's path entry with folded case when `core.ignorecase` is `true`. This reaches: `focused-lint.mjs check` and `fix` for `build`, `setup`, and every `fix` Card, both lanes, with or without `--engineer senior`, for a glob whose case differs in the file name, the extension, after `./`, after `**/`, or in a folder after a wildcard; `mutation-round.mjs check` and its revert for a `unitSuites` glob, folder, or file entry; `card-check.mjs`, with and without `--revert`, for a file entry or a folder entry ending in `/`, of the Card itself and of other running Cards; `route.mjs` for `/pull-work` at `running SNN` and `/work-planner` at a `setup` Card or `phase review PNN`.
- **Depends on:** S16
- **Tier:** junior - the matcher of each of four files folds both sides, with the fix pinned
- **Restores:** R193-39, R193-40, R193-41, R197-27, R128-26, R128-27, R98-13, R99-34, R93-19, R94-23; review - a Card's `Files`, `Acceptance tests`, or `unitSuites` entry is compared with real paths by exact letter case although `core.ignorecase` is `true`; reaches `focused-lint.mjs` check and fix with a glob entry in another case; `mutation-round.mjs` check and revert with a glob, folder, or file entry in another case; `card-check.mjs` with and without `--revert` for its own and other running Cards; `route.mjs` for `/pull-work` at `running SNN` and `/work-planner` at a `setup` Card or `phase review PNN`
- **Pre-fix:** 610eac0b173fe9dd51fbc51e8187ccecb19f5597
- **Files:** edit `core/skills/pull-work/scripts/focused-lint.mjs`; edit `core/skills/pull-work/scripts/mutation-round.mjs`; edit `core/skills/pull-work/scripts/card-check.mjs`; edit `core/skills/pull-work/scripts/route.mjs`
- **Patterns:** `core/skills/pull-work/scripts/lint-core.mjs:154 - matchesEntry(): folds both sides, also for a glob`; `core/skills/pull-work/scripts/focused-lint.mjs:91 - entryPaths(): the glob matcher`; `core/skills/pull-work/scripts/mutation-round.mjs:361 - matchesFiles(), called at lines 106 and 639`; `core/skills/pull-work/scripts/card-check.mjs:86 - matches(), called at lines 225 and 255`; `core/skills/pull-work/scripts/route.mjs:256 - isAllowed()`
- **Decisions:**
  - Fold both sides with `foldPath(..., ignoreCase)` from `gate-core.mjs` inside each file's existing matcher. For a glob, use `globRegex(foldPath(entry, ignoreCase)).test(foldPath(path, ignoreCase))`. `globRegex` does not change.
  - Do not replace a matcher with `matchesEntry`: it also accepts globs and folders without a trailing `/`, which would widen `card-check.mjs` and `route.mjs`.
  - `ignoreCase` is true only when `git config --bool core.ignorecase` prints `true`. With `false`, every result stays as it is. `focused-lint.mjs` still works without a `git` program (S06).
  - In `mutation-round.mjs` both callers of `matchesFiles` pass the flag. In `card-check.mjs` the Card's own `Files` and the other running Cards' `Files` are both folded, in check mode and with `--revert`.
  - Printed paths keep the spelling they have now.
- **Do not:** edit `core/tools/workflow-core/tests/**`; edit `gate-core.mjs` or `lint-core.mjs`; name a lint or format tool; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R193-39|R193-40|R193-41|R197-27|R128-26|R128-27|R98-13|R99-34|R93-19|R94-23)\]" core/tools/workflow-core/tests/acceptance/p46-s16.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
