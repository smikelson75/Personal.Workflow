# P14 - stryker-node-esm reports diffs and importing suites, caps workers, keeps Developer config keys, and ships guardrails

- **Outcome:** in a `node-esm` Project Repo, each survivor carries its `diff`, `unitSuites` names only the suites that import the mutated files, StrykerJS never runs more than 8 workers, `/stryker-node-esm` setup and repair keep every Developer-owned `Mutation Config` key, and the add-on ships three fix-round guardrails.
- **Covers:** R162, R163, R166, R167, R131 (`unitSuites` amended by R162)
- **Invariants:**
  - `A` = `language-addons/node-esm/stryker-node-esm`. Every `.mjs` file under `A` imports only `node:` and relative specifiers, because the Update Script rejects any other import. StrykerJS is spawned from the Project Repo's `node_modules/`, never imported.
  - `A/scripts/mutation-gate.mjs` prints exactly one JSON line `{files, unitSuites, counts, survivors, cause, log}`, exits `0`, `1`, or `2` only, gives `exit 1` a non-empty `cause`, and changes no file outside `reports/`.
  - A pure module (`*-core.mjs`) starts no process, reads and writes no file, and does not use `process`. Its unit suite under `tests/unit/` imports only the pure module and starts no process.
  - `A/SKILL.md` contains none of `.github/skills/`, `Mutation command`, `mutation-testing/`, `protocol.md`, and keeps exactly one `- **Mutation stack:** node-esm` line.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R162-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R166 example 4 (the installed section's bullets reach a fix Card's `Guardrails` verbatim): workflow-core's locked `[R156-01]` proves the reader copies every column-0 bullet verbatim, and `[R166-01]` proves this section holds nothing else.
  - R167 agent conduct (repair stops on a kept-key cause; the one question is asked; `keep it and stop` and no answer commit nothing; `replace` joins the setup commit): no black-box test can run the skill. `[R167-05]` proves the helper leaves the file unchanged until `--replace`, and `[R167-07]` checks the literal markers in `SKILL.md`.
  - R162 and R163 against a real StrykerJS run: needs `npm ci` and network, so locked tests use a fake StrykerJS bin. `--concurrency <n>` was confirmed in the published `@stryker-mutator/core` 10.1.1 command line.
- **Gate:**
  - suite: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: every `[R162-01]`..`[R162-06]`, `[R163-01]`..`[R163-06]`, `[R166-01]`, `[R166-02]`, `[R167-01]`..`[R167-07]`, `[R131-02]`, `[R131-06]`, and `[R131-13]` title ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: stryker-node-esm (node-esm)

## S01 - Rewrite [R131-02] for importing suites and give survivor fixtures a replacement

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R131-02]` expects `unitSuites` to name the one importing suite, and the survivor fixtures of `[R131-06]` and `[R131-13]` carry the `replacement` that every StrykerJS survivor has.
- **Depends on:** none
- **Tier:** main - test-fix work is the diff approved at Phase Review
- **Restores:** R131-02, R131-06, R131-13. R162 replaces the whole-glob `unitSuites` that `[R131-02]` asserts, and makes a survivor with no `replacement` an `exit 1`, which would break the `exit 2` that `[R131-06]` and `[R131-13]` assert.
- **Acceptance tests:** `tests/home-repo-workflow/p12-s01.test.mjs`, `tests/home-repo-workflow/p12-s05.test.mjs`
- **Files:** none
- **Decisions:**
  - `p12-s01.test.mjs`: `[R131-02]` asserts `assert.deepEqual(json.unitSuites, [UNIT_SUITE]);`. The `mutant()` helper adds `replacement: 'a - b'`.
  - `p12-s05.test.mjs`: the `mutant()` helper adds `replacement: 'a !== b'`.
  - No other line changes; titles stay.
- **Do not:** change any other test, title, or assertion
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R131-06|R131-13|R130-24" "tests/home-repo-workflow/p12-*.test.mjs"` exits 0; `[R131-02]` fails only on its `unitSuites` assertion until S02 is built

## S02 - Gate result carries diff and the importing unit suites

- **Kind:** build
- **Goal:** every survivor in the gate result carries `diff`, and `unitSuites` lists exactly the unit suites that directly import a path in `files`.
- **Depends on:** S01
- **Tier:** senior - creates the pure module S03 extends and reorders the gate script's scope data
- **Scenarios:**
  - R162-01: Given changed `.github/tools/workflow-check/src/glossary-model.mjs`, imported only by `tests/unit/glossary-model.test.mjs`, and a `Survived` `ConditionalExpression` mutant on line 12 with replacement `true`, when the gate script runs, then it exits 2, the survivor has `"diff": "true"`, and `unitSuites` is `["tests/unit/glossary-model.test.mjs"]`.
  - R162-02: Given changed `src/a.mjs`, imported by `tests/unit/z.test.mjs` and `tests/unit/a.test.mjs`, changed `src/b.mjs`, imported by `tests/unit/a.test.mjs`, and `tests/unit/dyn.test.mjs`, which only `await import(...)`s `src/a.mjs`, when the gate script runs once with all mutants killed, once with a survivor, and once with StrykerJS writing no report, then it exits 0, 2, and 1, and `unitSuites` is `["tests/unit/a.test.mjs", "tests/unit/z.test.mjs"]` each time.
  - R162-03: Given a `Survived` `BlockStatement` mutant with replacement `{}` spanning 3 lines and a `NoCoverage` mutant whose replacement is `"  {\r\n\tx;\n}  "`, when the gate script runs, then it exits 2 and each survivor's `diff` equals its replacement character for character.
  - R162-04: Given a `Survived` `StringLiteral` mutant on `src/a.mjs` line 4 with no `replacement`, when the gate script runs, then it exits 1 with cause `survivor src/a.mjs:4:StringLiteral has no replacement in the mutation report`, `survivors` is `[]`, and `git status --porcelain` is unchanged; and `mutation-run.mjs` prints `Mutation stopped: survivor src/a.mjs:4:StringLiteral has no replacement in the mutation report` and `Continue: run /stryker-node-esm in a fresh Conversation.` (failure)
  - R162-05: Given survivors in report order with replacements `x`, `""` (empty string) on `src/a.mjs` line 6 `StringLiteral`, and none on line 8, when the gate script runs, then it exits 1 and the cause names `src/a.mjs:6:StringLiteral`. (failure)
  - R162-06: Given only a file no unit suite imports changed, when the gate script runs, then it exits 0 with `files: []` and `unitSuites: []`; given a changed unit-covered file and no `node_modules/`, then it exits 1 with the install cause and `unitSuites` naming the importing suite.
- **Acceptance tests:** `tests/home-repo-workflow/p14-s02.test.mjs`
- **Files:** edit `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs`; create `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate-core.mjs`; create `tests/unit/mutation-gate-core.test.mjs`; edit `language-addons/node-esm/stryker-node-esm/SKILL.md`
- **Patterns:** `.github/skills/pull-work/scripts/review-scope-core.mjs:1 - pure core beside its command line`; `tests/unit/suite-paths.test.mjs:1 - unit suite of a pure module`
- **Decisions:**
  - `mutation-gate-core.mjs` exports `importingSuites(files, importsBySuite)` and `missingReplacement(survivors)`, and imports nothing.
  - `importingSuites`: `importsBySuite` is a `Map` from suite path to a `Set` of imported repo-relative paths; returns the suites whose set holds at least one of `files`, sorted with the default `.sort()`.
  - `missingReplacement`: returns the `id` of the first survivor whose `diff` is not a string or is `''`, else `null`. A whitespace-only replacement is valid.
  - `mutation-gate.mjs`: `unitImports()` returns that `Map` (its import scan, comment stripping, and regular expressions stay unchanged and stay in this file); the scope rule stays "imported by any suite". `emit()` defaults `unitSuites` to `[]`; every `emit` after a non-empty scope passes `importingSuites(files, imports)`.
  - Each survivor, `survived` and `no-coverage`, gains `diff: m.replacement` after `status`. Never trim or rewrite it.
  - The missing-replacement cause is checked last, after `zero testable mutants`, and only when `cause` is still `null`. It exits 1 with `survivors: []`; `counts` and `log` stay filled.
  - All `tests/unit/**/*.test.mjs` suites still run against mutants; `UNIT_SUITES` is removed only if nothing uses it.
  - `SKILL.md` section 3: add blocking signal 9 `survivor <id> has no replacement in the mutation report`, and state that `unitSuites` lists the suites importing the mutated files and each survivor's `diff` is StrykerJS's replacement. Section 4: add a row for that cause, with action "Inspect `reports/mutation/mutation.json` and reinstall the pinned StrykerJS version with `npm ci`".
- **Do not:** edit `tests/home-repo-workflow/**`, other add-ons, or anything under `.github/`; import a package; change survivor `id` values or the order of existing causes
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0 and `node --test tests/unit/mutation-gate-core.test.mjs` exits 0; targets R162-01..R162-06 and R131-02 (rewritten by S01, failing until this card is built); 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - Gate script caps StrykerJS at 8 workers

- **Kind:** build
- **Goal:** the gate script passes StrykerJS a worker count of at most 8, the host CPU count, and the configured `concurrency`, and records it as the log's first line.
- **Depends on:** S02
- **Tier:** junior - formula, names, messages, and call sites are all pinned
- **Scenarios:**
  - R163-01: Given a 32-CPU host and `"concurrency": "50%"`, when the gate script runs StrykerJS, then StrykerJS receives `--concurrency 8` and the first line of `reports/mutation/stryker.log` is `stryker-node-esm: concurrency 8 (host 32, config 50%)`.
  - R163-02: Given host and `concurrency` pairs 8 and `"50%"`, 32 and `3`, 6 and `12`, 1 and `"50%"`, 10 and `"33%"`, 4 and `"12%"`, 32 and `"100%"`, when the gate script runs, then StrykerJS receives 4, 3, 6, 1, 3, 1, and 8, and each log's first line names that count, host, and value as written.
  - R163-03: Given a 32-CPU host and no `concurrency` key, when the gate script runs, then StrykerJS receives `--concurrency 8` and the log's first line is `stryker-node-esm: concurrency 8 (host 32, config none)`.
  - R163-04: Given a changed unit-covered file and `concurrency` `"0%"`, `0`, `-1`, `2.5`, `"101%"`, `"50"`, `"2.5%"`, `null`, or `true`, when the gate script runs, then it exits 1 with cause `invalid concurrency in stryker.config.json: <value as JSON>` (for `"0%"`: `invalid concurrency in stryker.config.json: "0%"`), StrykerJS does not start, and `git status --porcelain` is unchanged. (failure)
  - R163-05: Given `"concurrency": "0%"`, when no changed file is in scope, then the gate script exits 0 with `files: []`; when a unit-covered file changed and `node_modules/` is missing, then the cause is `@stryker-mutator/core is not installed - run npm install`; and once StrykerJS is installed, then the cause is `invalid concurrency in stryker.config.json: "0%"`.
  - R163-06: Given `language-addons/node-esm/stryker-node-esm/SKILL.md`, when its fenced `json` block holding `"testRunner": "tap"` is parsed, then `concurrency` is `"50%"`.
- **Acceptance tests:** `tests/home-repo-workflow/p14-s03.test.mjs`
- **Files:** edit `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs`; edit `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate-core.mjs`; edit `tests/unit/mutation-gate-core.test.mjs`; edit `language-addons/node-esm/stryker-node-esm/SKILL.md`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs:123 - install check and StrykerJS spawn`
- **Decisions:**
  - Core export `workerCount(concurrency, host)`: `undefined` counts as `"50%"`. A positive integer is `config`. A string matching `/^([1-9]\d?|100)%$/` gives `config = Math.max(1, Math.floor((p * host) / 100))`. Returns `Math.max(1, Math.min(8, host, config))`, or `null` for any other value, including JSON `null`.
  - `host` is `availableParallelism()` from `node:os`, called in the shell. Tests replace it with a `--import` preload, so add no environment variable or option for it.
  - Order in the shell: scope, `files: []` exit, install check, then the concurrency check, then report deletion and the StrykerJS start.
  - Invalid cause: `invalid concurrency in stryker.config.json: ${JSON.stringify(config.concurrency)}`; the file name is fixed text.
  - Append `'--concurrency', String(n)` to the StrykerJS arguments.
  - The log is `stryker-node-esm: concurrency <n> (host <host>, config <value>)` plus `\n`, then StrykerJS's output. `<value>` is the string or number as written, or `none` when the key is absent. The `ERROR` line search still reads only StrykerJS's output.
  - `SKILL.md`: add `"concurrency": "50%"` after `testRunner` in the section 1 config block. Section 3: say the script caps workers at 8 and list the invalid-concurrency cause directly after the install cause, renumbering the rest. Section 4: add a row for it, with action "Set `concurrency` to a positive integer or `\"1%\"` to `\"100%\"`".
- **Do not:** edit `tests/home-repo-workflow/**`, the root `stryker.config.json`, or other add-ons; import a package
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0 and `node --test tests/unit/mutation-gate-core.test.mjs` exits 0; targets R163-01..R163-06; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - Setup and repair keep Developer-owned Mutation Config keys

- **Kind:** build
- **Goal:** `/stryker-node-esm` writes `mutation.workflow.json` through a helper script that sets only `addon` and `args`, and never overwrites a file that is not a JSON object without `--replace`.
- **Depends on:** S03
- **Tier:** junior - the helper's command line, output, and exit codes are pinned
- **Scenarios:**
  - R167-01: Given `{"addon": "none", "waiverCap": 5}`, when the helper runs with no argument, then it exits 0 and the file parses to `{"addon": "stryker-node-esm", "args": ["--config", "stryker.config.json"], "waiverCap": 5}`.
  - R167-02: Given `{"note": "x", "addon": "stryker-node-esm", "args": ["--config", "old.json"], "waiverCap": 0, "futureKey": {"a": 1}}`, when the helper runs, then `args` is `["--config", "stryker.config.json"]`, the other values are unchanged, and the parsed key order is `note`, `addon`, `args`, `waiverCap`, `futureKey`.
  - R167-03: Given `{"addon": "stryker-node-esm", "args": [], "waiverCap": "5"}`, when the helper runs, then it exits 0 and `waiverCap` is still the string `"5"`; given a file whose `addon` and `args` are already right, then it exits 0 and the file is byte-identical.
  - R167-04: Given no file, when the helper runs with `--config custom.json`, then the file parses to `{"addon": "stryker-node-esm", "args": ["--config", "custom.json"]}`.
  - R167-05: Given `{"addon": "stryker-node-esm", "waiverCap": 5,}`, `[1, 2]`, `null`, or `"x"` as the file, when the helper runs, then it exits 3, prints the file's content and one line starting `parse problem: `, and the file and `git status --porcelain` are unchanged. (failure)
  - R167-06: Given the same four files, when the helper runs with `--replace`, then it exits 0 and the file parses to `{"addon": "stryker-node-esm", "args": ["--config", "stryker.config.json"]}`; given `{"addon": "none", "waiverCap": 5}` with `--replace`, then `waiverCap` is still `5`.
  - R167-07: Given `language-addons/node-esm/stryker-node-esm/SKILL.md`, when it is read, then it contains `scripts/mutation-config.mjs`, `--replace`, ``replace mutation.workflow.json with {"addon": "stryker-node-esm", "args": [...]}``, `keep it and stop`, `mutation.workflow.json is not a JSON object - fix or delete it by hand, then rerun /stryker-node-esm`, and `is Developer-owned - edit mutation.workflow.json by hand`.
- **Acceptance tests:** `tests/home-repo-workflow/p14-s04.test.mjs`
- **Files:** create `language-addons/node-esm/stryker-node-esm/scripts/mutation-config.mjs`; create `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs`; create `tests/unit/mutation-config-core.test.mjs`; edit `language-addons/node-esm/stryker-node-esm/SKILL.md`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate-core.mjs:1 - pure core beside its command line`; `tests/unit/suite-paths.test.mjs:1 - unit suite of a pure module`
- **Decisions:**
  - Command, run from the Project Repo root: `node <this skill folder>/scripts/mutation-config.mjs [--config <path>] [--replace]`; `--config` defaults to `stryker.config.json`. Any other argument, or `--config` with no value, prints `usage: node mutation-config.mjs [--config <path>] [--replace]` to stderr and exits 2 with no change.
  - Core export `mergeConfig(text, args)`: `text` is the file's text or `null` when absent. Returns `{ problem }` (one line, no line break) when `text` is not valid JSON or not an object (`null` and arrays included), else `{ data, changed }`. `changed` is `false` only when `addon` and `args` already hold the new values.
  - Merge: an existing `addon` or `args` is replaced in place. A missing `args` goes directly after `addon`; a missing `addon` goes first. Build the result with `Object.fromEntries`, so a key named `__proto__` survives. Key order and values are as `JSON.parse` reads them.
  - Shell: on `changed`, write `JSON.stringify(data, null, 2)` plus `\n` and print `mutation.workflow.json written`; otherwise write nothing and print `mutation.workflow.json unchanged`. Both exit 0.
  - On `problem` without `--replace`: print the file's text, then `parse problem: <problem>` on its own line, and exit 3. With `--replace`: write the fresh object. `--replace` over a valid object merges as usual.
  - `SKILL.md` sections 1 and 4: write the file only with this command. On exit 3, show its output and ask the Developer one question with exactly the two choices ``replace mutation.workflow.json with {"addon": "stryker-node-esm", "args": [...]}`` (rerun with `--replace`, part of the run's one commit) or `keep it and stop`. On `keep it and stop`, or with no Developer to answer, undo any other change of this run, commit nothing, and stop with `mutation.workflow.json is not a JSON object - fix or delete it by hand, then rerun /stryker-node-esm`.
  - `SKILL.md` section 4: when the cause names a `mutation.workflow.json` key other than `addon` and `args` (for example an invalid `waiverCap`), change nothing and stop with `<key> is Developer-owned - edit mutation.workflow.json by hand, then rerun /pull-work`. Section 5: the file holds that `addon` and `args`, and may hold other keys.
- **Do not:** edit `tests/home-repo-workflow/**`, the root `mutation.workflow.json`, other add-ons, or `.github/`; judge or validate any key other than `addon` and `args`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0 and `node --test tests/unit/mutation-config-core.test.mjs` exits 0; targets R167-01..R167-07; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - Ship the fix-round guardrails section

- **Kind:** build
- **Goal:** `stryker-node-esm`'s `SKILL.md` holds one `## Fix-round guardrails` section made only of column-0 single-line bullets.
- **Depends on:** S04
- **Tier:** junior - the text and its place are pinned
- **Scenarios:**
  - R166-01: Given `language-addons/node-esm/stryker-node-esm/SKILL.md`, when the suite's structure check reads it, then it finds exactly one `## Fix-round guardrails` heading, at least one bullet, and no line in the section that is neither blank nor a column-0 `- ` bullet with text.
  - R166-02: Given a copy of the real `SKILL.md` with a blank line added between two bullets of the section and `## 1. Setup` directly after it, when the structure check reads it, then it passes; given copies of the real file with no heading, two headings, no bullet, a bullet wrapped onto a line indented by two spaces, a nested `  - spawnSync` bullet, a `### More` sub-heading, a paragraph line, or an empty `- ` bullet, then it fails, naming the offending line where there is one. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p14-s05.test.mjs`
- **Files:** edit `language-addons/node-esm/stryker-node-esm/SKILL.md`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/SKILL.md:1 - section headings and bullet style`
- **Decisions:**
  - Insert the section between `## 4. Repair` and `## 5. Exit Conditions`, with the heading `## Fix-round guardrails` and no number.
  - The section holds exactly these three bullets, each on one unwrapped line, and no other text:
    - `StrykerJS's TAP runner starts a separate node process for every unit test file on every mutant, so add cases to the module's existing unit test file instead of creating a new one.`, with `node` in backticks
    - `Never start a child process or run real git in a unit test (spawnSync, execFileSync, spawn, exec): call the exported pure function directly, because CLI and git behavior belongs in acceptance tests, not in mutated unit suites.`, with `git`, `spawnSync`, `execFileSync`, `spawn`, and `exec` in backticks
    - `Keep each unit test in-process and fast (no sleeps, real timers, network, or large temp trees): the per-mutant timeout comes from an uncontended dry run, so a test that is slow under parallel workers is reported as a timeout.`
- **Do not:** edit `tests/home-repo-workflow/**` or any other section; add a sub-heading, nested bullet, or line wrap
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R166-01, R166-02; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - Kill P14 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `06e7ba1713975c56f9cabeddaf7576fb94ce69c6`
- **Targets:**
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:7:ConditionalExpression#4` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:7` ConditionalExpression (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:7:LogicalOperator` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:7` LogicalOperator (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18:Regex#5` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18` Regex (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18:Regex` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18` Regex (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18:Regex#2` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18` Regex (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18:Regex#3` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18` Regex (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18:Regex#4` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18` Regex (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18:StringLiteral` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:18` StringLiteral (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:34:ConditionalExpression#2` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:34` ConditionalExpression (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:35:ConditionalExpression#2` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:35` ConditionalExpression (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:36:ArithmeticOperator` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:36` ArithmeticOperator (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:40:LogicalOperator#2` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:40` LogicalOperator (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:40:LogicalOperator` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:40` LogicalOperator (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:40:ConditionalExpression#5` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:40` ConditionalExpression (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:40:ConditionalExpression#2` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:40` ConditionalExpression (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:40:ConditionalExpression` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-config-core.mjs:40` ConditionalExpression (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate-core.mjs:11:Regex#3` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate-core.mjs:11` Regex (survived)
  - `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate-core.mjs:20:ConditionalExpression` - `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate-core.mjs:20` ConditionalExpression (survived)
- **Critique:** none
- **Confirmed equivalents:** none
- **Verdict:** reject
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `tests/home-repo-workflow`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap "tests/unit/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** none
- **Rerun summary:** stryker-node-esm - 2 files, 142 killed, 0 survived, 0 no coverage, score 100.0%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 1 failed - reviewer rejected: tests/unit/mutation-config-core.test.mjs:85 - the multi-line parse problem test is brittle: it depends on V8's JSON.parse message quoting the input text and pins the exact collapsed text (single space); assert only engine-independent behavior (no line break in problem) or claim the line-18 Regex mutants equivalent or untestable with a reason; do not assert on engine error text. Lines 58-82 and the gate-core tests are approved and must stay.

## S07 - Kill P14 mutation survivors, round 2

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 2 of 3
- **Round base:** `579cb7f553e5bb0ce264a96231501af599337cff`
- **Targets:** none
- **Critique:**
  - tests/unit/mutation-config-core.test.mjs:85 - the multi-line parse problem test is brittle: it depends on V8's JSON.parse message quoting the input text and pins the exact collapsed text (single space); assert only engine-independent behavior (no line break in problem) or claim the line-18 Regex mutants equivalent or untestable with a reason; do not assert on engine error text. Lines 58-82 and the gate-core tests are approved and must stay.
- **Confirmed equivalents:** none
- **Verdict:** approve
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `tests/home-repo-workflow`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap "tests/unit/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** none
- **Rerun summary:** stryker-node-esm - 2 files, 142 killed, 0 survived, 0 no coverage, score 100.0%
- **Rerun log:** `reports/mutation/stryker.log`
