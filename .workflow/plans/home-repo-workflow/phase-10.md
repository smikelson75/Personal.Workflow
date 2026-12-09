# P10 - Stryker add-ons and /addon-author implement the Mutation Contract; protocol.md retired

- **Outcome:** each Stryker add-on's `scripts/mutation-gate.mjs` prints one contract-valid JSON result and maps its run to exit 0, 1, or 2 by R130's rules, `/addon-author` scaffolds a contract-conforming mutation add-on, and `language-addons/mutation-testing/` no longer exists or ships in a Launch Script session.
- **Covers:** R130 (README prose excluded, see Not expressible), R45 (mutation role), R38 (self-contained add-ons; restores `[R38-16]`)
- **Invariants:**
  - Gate result: stdout is exactly one JSON line `{"files":[...],"unitSuites":[...],"counts":{"killed":n,"survived":n,"timeout":n,"noCoverage":n,"compileError":n,"runtimeError":n,"untested":n,"ignored":n,"typeRejected":n},"survivors":[...],"cause":null|"<text>","log":null|"<path>"}`; nothing else on stdout; exits only 0, 1, or 2.
  - Gate scripts import only `node:` modules and relative paths, inherit `process.env` into every child process, and write only under `reports/`.
  - No add-on `SKILL.md` names a `.github/skills/` path, a `Mutation command`, `mutation-testing/`, or `protocol.md`.
  - No acceptance test reads the prose of `README.md` or `language-addons/README.md`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R130-01]`, `[R45-11]`, `[R38-16]`, ...
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `comma-separated Mutation stack aliases match any listed stack` - owner workflow-core P18 (deletes `tests/mutation-addon.test.mjs` with `mutation-addon.mjs`)
  - `all three Stryker language add-ons are discovered by mutation-addon.mjs` - owner workflow-core P18
- **Not expressible:**
  - R130 rule "no `README.md` mentions `mutation-testing/` or `protocol.md`, and `language-addons/README.md`'s copy-layout instructions copy only the stack's own skill folders": README prose may not be asserted (Tracked Docs, workflow-core R139); S06 edits both READMEs and the pre-landing Tracked Doc refresh (R140) checks them.
  - R130 Setup and Repair behavior of `/stryker-dotnet`, `/stryker-javascript`, `/stryker-typescript` (install, git-ignore, one Conventional Commit; repair never edits production code, unit suites, or Oracle paths; a failed repair leaves the `Mutation Config` byte-identical): skill behavior with no stable marker beyond the `"addon": "<A>"` text tested in S03-S05.
  - R45 rule "the mutation `SKILL.md` describes the repair to run after an `exit 1` stop": skill prose with no stable marker.
- **Gate:**
  - suite: `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/mutation-addon.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`, excluding the Known failures
  - traceability: every `[R130-NN]`, `[R45-11]`-`[R45-13]`, `[R45-03]`, and `[R38-16]` title ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: skipped - no Mutation Config at mutation.workflow.json

## S01 - Rewrite [R45-03] for a contract-conforming mutation role

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R45-03]` expects the scaffolded mutation skill to carry one `- **Mutation stack:** fake-stack` line and `scripts/mutation-gate.mjs`, with no `Mutation command` line, no `protocol.md`, no `.github/skills/` text, and no call to `mutation-addon.mjs`.
- **Depends on:** none
- **Tier:** main - test-fix work is the diff approved at Phase Review
- **Review:** required - no mutation gate
- **Restores:** `[R45-03] three roles write three folders and the mutation skill is found by mutation-addon`, which asserts the retired `Mutation command` line, the `../mutation-testing/protocol.md` link, and runs `.github/skills/work-planner/scripts/mutation-addon.mjs` (deleted by workflow-core P18); R45 now forbids all three.
- **Acceptance tests:** `tests/home-repo-workflow/p05-s03.test.mjs`
- **Files:** none
- **Decisions:**
  - New title: `[R45-03] three roles write three folders and the mutation skill conforms to the Mutation Contract`.
  - Same scaffold call (`--mutation 'mutx|mutx run --since <phase-base>'`) and same three-folder assertion; the mutation `SKILL.md` has exactly one line equal to `- **Mutation stack:** fake-stack`, no line starting `- **Mutation command:**`, and its text contains neither `protocol.md` nor `.github/skills/`; `language-addons/fake-stack/mutx-fake-stack/scripts/mutation-gate.mjs` exists.
  - Remove the `cpSync` into `.github/skills` and the `mutation-addon.mjs` run.
- **Do not:** change any other test in `tests/home-repo-workflow/p05-s03.test.mjs`.

## S02 - Rewrite [R38-16] so no shared mutation-testing folder ships

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R38-16]` expects a `csharp` launch session's plugin to hold no `skills/mutation-testing/` file even when the Home Repo still holds `.workflow-core/language-addons/mutation-testing/protocol.md` from an older install.
- **Depends on:** none
- **Tier:** main - test-fix work is the diff approved at Phase Review
- **Review:** required - no mutation gate
- **Restores:** `[R38-16] csharp carries the mutation-testing protocol; an unknown stack carries no skill folder`, which asserts `record.plugin['skills/mutation-testing/protocol.md']`; R38 now says no shared folder outside `language-addons/<id>/` is loaded (R130).
- **Acceptance tests:** `tests/home-repo-workflow/p03-s04.test.mjs`
- **Files:** none
- **Decisions:**
  - New title: `[R38-16] csharp carries only its own skill folders; an unknown stack carries no skill folder`.
  - Keep `makeHome()`'s fixture (`mutation-testing/protocol.md` and the stryker `SKILL.md` protocol link) as the stale-install case; assert the csharp plugin's `skills/` keys all start with `skills/dotnet-editorconfig/` or `skills/stryker-dotnet/` and none starts with `skills/mutation-testing/`. The `powershell` half is unchanged.
- **Do not:** change any other test or fixture in `tests/home-repo-workflow/p03-s04.test.mjs`.

## S03 - stryker-javascript gate script implements the Mutation Contract

- **Kind:** build
- **Goal:** `node language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs --config stryker.config.json --unit tests/unit --since <ref>` prints one contract-valid JSON line and exits 0, 1, or 2 by R130's rules, and its `SKILL.md` conforms to R130.
- **Depends on:** none
- **Tier:** senior - creates the report-to-result mapping S04 and P12's `stryker-node-esm` copy
- **Review:** required - spawns processes; creates a shared structure; no mutation gate
- **Scenarios:**
  - R130-01: Given `stryker.config.json` with `thresholds.break: 60` and a run on `src/total.js` with 40 killed and 1 survived, when the gate script finishes, then it exits 2, `files` is `["src/total.js"]`, and `survivors` holds that one mutant with `id` `src/total.js:<line>:<mutatorName>`.
  - R130-02: Given 100 attempted mutants of which 12 timed out, when the gate script finishes, then it exits 1 with `cause` `timeouts 12 of 100 attempted mutants (12%) exceed the 10% limit`. (failure)
  - R130-03: Given 100 attempted mutants of which 8 failed to compile, 92 were killed, and none survived, when the gate script finishes, then it exits 0 with `cause` null.
  - R130-04: Given no file changed since `<ref>` inside the config's `mutate` globs, when the gate script runs, then it exits 0 with `files: []` and Stryker is never started.
  - R130-05: Given no `node_modules/@stryker-mutator/core`, when the gate script runs, then it exits 1 with `cause` `@stryker-mutator/core is not installed - run npm install`. (failure)
  - R130-06: Given a report whose `testFiles` include `tests/acceptance/total.test.js`, when the gate script finishes, then it exits 1 with `cause` `non-unit tests ran against mutants: tests/acceptance/total.test.js`. (failure)
  - R130-07: Given a report with 12% timeouts and 1 RuntimeError mutant, when the gate script finishes, then `cause` names the timeouts, not the runtime error (signal order). (failure)
  - R130-08: Given a report with 1 RuntimeError and no other blocking signal, when the gate script finishes, then it exits 1 with `cause` `runtime-error or untested mutants remain: 1 runtime-error, 0 untested`. (failure)
  - R130-09: Given a clean repo that git-ignores `reports/` and `node_modules/`, when the gate script finishes a run, then `log` is `reports/mutation/stryker.log`, that file exists, and `git status --porcelain` is unchanged.
  - R130-10: Given `language-addons/node-javascript/stryker-javascript/SKILL.md`, then it has exactly one line `- **Mutation stack:** node-javascript`, contains `"addon": "stryker-javascript"`, and contains no `.github/skills/`, `Mutation command`, `mutation-testing/`, or `protocol.md`.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s03.test.mjs`
- **Files:** edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-javascript/stryker-javascript/SKILL.md`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:41 - changed-file scope from git diff plus untracked files, mutate-glob filter, Stryker bin resolution via createRequire, report counting`; `.github/skills/pull-work/scripts/mutation-run.mjs:120 - badField(): the fields the runner validates`
- **Decisions:**
  - Args: `--config <file>` (default `stryker.config.json`), `--unit <dir>` (default `tests/unit`), `--since <ref>`; remove `--mutate` and `--help`. An unknown arg exits 1 with `cause` `unknown argument: <arg>`.
  - Stryker: resolve `@stryker-mutator/core/package.json` with `createRequire(join(cwd, 'package.json'))`, run `node <bin.stryker> run <config> --reporters json,html --mutate <files joined by ,>` with cwd the repo root and `process.env` inherited; read the report from the config's `jsonReporter.fileName` or `reports/mutation/mutation.json`, deleted before the run; write stdout+stderr to `reports/mutation/stryker.log`.
  - Result: `files` = in-scope changed files (posix, repo-relative, sorted); `unitSuites` = `["<unit dir>"]` posix without trailing slash; `counts.killed` = Killed only, `counts.timeout` = Timeout, `noCoverage` = NoCoverage, `compileError` excludes nothing in this add-on, `untested` = Pending, `typeRejected` = 0; `survivors` = every Survived or NoCoverage mutant as `{"id":"<file>:<location.start.line>:<mutatorName>","file","line","mutator","status":"survived"|"no-coverage"}`; `log` null only when Stryker was not started.
  - attempted = all mutants - Ignored - typeRejected. Percent text: `Number(pct.toFixed(1))` then `%`.
  - Exit 1 causes, first match wins: `@stryker-mutator/core is not installed - run npm install`; `stryker did not finish: <first log line containing ERROR, else "exited <code>">` (no report); `non-unit tests ran against mutants: <testFiles keys outside unit dir, sorted, ", ">`; `compile errors <n> of <attempted> attempted mutants (<p>%) exceed the 10% limit`; `timeouts <n> of <attempted> attempted mutants (<p>%) exceed the 10% limit`; `runtime-error or untested mutants remain: <r> runtime-error, <u> untested`; `zero tests were discovered` (no `testFiles`); `zero testable mutants in <files ", ">`. Otherwise exit 2 if `survivors` is non-empty, else 0; `break` never affects the exit.
  - `SKILL.md`: keep name/description frontmatter; one `- **Mutation stack:** node-javascript` line; Setup section writes `mutation.workflow.json` as `{"addon": "stryker-javascript", "args": ["--config", "stryker.config.json", "--unit", "tests/unit"]}`, git-ignores `reports/` and `.stryker-tmp/`, one Conventional Commit; Repair section per R130; replace every `.github/skills/...` command with `node <this skill folder>/scripts/mutation-gate.mjs`; drop the protocol link.
- **Do not:** edit `tests/home-repo-workflow/**`; import any package; read or write outside the repo root's `reports/`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R130-(0[1-9]|10)\]" --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S04 - stryker-typescript gate script implements the Mutation Contract

- **Kind:** build
- **Goal:** `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs` produces the same contract result as `stryker-javascript`'s, also excluding TypeScript-checker rejections, and runs through `/pull-work`'s runner in the copy layout.
- **Depends on:** S03
- **Tier:** junior - mirrors the S03 gate script with one extra rule
- **Review:** required - spawns processes
- **Scenarios:**
  - R130-11: Given the copy layout with only `.github/skills/stryker-typescript/` copied, `mutation.workflow.json` `{"addon": "stryker-typescript", "args": ["--config", "stryker.config.json", "--unit", "tests/unit"]}`, a phase Gate line `mutation: stryker-typescript (node-typescript)`, and a run with 10 killed on `src/total.ts`, when `node .github/skills/pull-work/scripts/mutation-run.mjs <slug> P01` runs, then it exits 0 and prints `Mutation: stryker-typescript - 1 files, 10 killed, 0 survived, 0 no coverage, score 100.0%`.
  - R130-12: Given 100 mutants of which 10 are CompileError with `statusReason` containing `error TS2322:`, 5 are other CompileError, and 85 killed, when the gate script finishes, then it exits 0, `counts.typeRejected` is 10, and `counts.compileError` is 5 (5 of 90 attempted).
  - R130-13: Given 100 mutants of which 11 are non-TypeScript CompileError, when the gate script finishes, then it exits 1 with `cause` `compile errors 11 of 100 attempted mutants (11%) exceed the 10% limit`. (failure)
  - R130-14: Given `language-addons/node-typescript/stryker-typescript/SKILL.md`, then it has exactly one line `- **Mutation stack:** node-typescript`, contains `"addon": "stryker-typescript"`, and contains no `.github/skills/`, `Mutation command`, `mutation-testing/`, or `protocol.md`.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s04.test.mjs`
- **Files:** edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/SKILL.md`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:1 - the whole contract gate script (S03 result); copy it`; `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs:95 - TYPE_ERROR regex /error TS\d+:/ and TypeRejected bucket`
- **Decisions:**
  - Start from `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs` as built by S03 (same args, Stryker resolution, log path `reports/mutation/stryker.log`, result fields, survivor id `<file>:<line>:<mutatorName>`, causes and their order, exit mapping).
  - Add: a CompileError whose `statusReason` matches `/error TS\d+:/` counts in `counts.typeRejected`, not `counts.compileError`, and is excluded from attempted.
  - `SKILL.md` gets the S03 shape with stack `node-typescript` and Setup args `["--config", "stryker.config.json", "--unit", "tests/unit"]`.
- **Do not:** edit `tests/home-repo-workflow/**`; edit the stryker-javascript files; import any package.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R130-1[1-4]\]" --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S05 - stryker-dotnet gate script implements the Mutation Contract

- **Kind:** build
- **Goal:** `node language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs --config stryker-config.json --unit <unit dir> --since <ref>` prints one contract-valid JSON line and exits 0, 1, or 2 by R130's rules, and its `SKILL.md` conforms to R130.
- **Depends on:** none
- **Tier:** senior - different tool and log signals need judgment
- **Review:** required - spawns processes; no mutation gate
- **Scenarios:**
  - R130-15: Given a C# repo where the Stryker.NET report's `testFiles` include `tests/CalcRepl.AcceptanceTests/ReplTests.cs`, when the gate script finishes, then it exits 1 with `cause` `non-unit tests ran against mutants: tests/CalcRepl.AcceptanceTests`. (failure)
  - R130-16: Given `dotnet build` exits 1 printing `Calc.cs(3,1): error CS1002: ; expected`, when the gate script runs, then it exits 1 with `cause` `build failed: Calc.cs(3,1): error CS1002: ; expected` and Stryker is never started. (failure)
  - R130-17: Given a Stryker.NET log line `Safe Mode! Stryker will remove all mutations in src/Calc/Parser.cs`, when the gate script finishes, then it exits 1 with `cause` `every mutant of src/Calc/Parser.cs was dropped`. (failure)
  - R130-18: Given `stryker-config.json` with `thresholds.break: 60` and a run with 40 killed and 1 survived, when the gate script finishes, then it exits 2 with that survivor in `survivors`.
  - R130-19: Given `dotnet stryker` printing `Could not execute because the specified command or file was not found.`, when the gate script runs, then it exits 1 with `cause` `dotnet-stryker is not installed - run dotnet tool restore`. (failure)
  - R130-20: Given `language-addons/csharp/stryker-dotnet/SKILL.md`, then it has exactly one line `- **Mutation stack:** csharp`, contains `"addon": "stryker-dotnet"`, and contains no `.github/skills/`, `Mutation command`, `mutation-testing/`, or `protocol.md`.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s05.test.mjs`
- **Files:** edit `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs`; edit `language-addons/csharp/stryker-dotnet/SKILL.md`
- **Patterns:** `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs:96 - dotnet build, then dotnet stryker from the unit-test folder, Safe Mode and solution-mode log checks, report counting`; `.github/skills/pull-work/scripts/mutation-run.mjs:120 - badField(): the fields the runner validates`
- **Decisions:**
  - Args: `--config <file>` (default `stryker-config.json`), `--unit <dir>` (default: the single `tests/*UnitTests` folder), `--configuration <name>` (default `Release`), `--since <ref>`; remove `--mutate`, `--output`, `--help`. Unknown arg: exit 1, `cause` `unknown argument: <arg>`.
  - Processes: `dotnet build --configuration <c>` in the repo root, then `dotnet stryker --config-file <abs config> --configuration <c> --output <abs reports/stryker-dotnet> --break-at 0 --mutate <file>...` in the unit folder, both found on `PATH` with `process.env` inherited (on Windows spawn with `shell: true`). Report: `reports/stryker-dotnet/reports/mutation-report.json`; log: `reports/stryker-dotnet/stryker.log` (build output then Stryker output).
  - Scope: changed `.cs` files (git diff since `<ref>` plus untracked) inside the config's `mutate` globs, relative to the project folder when `project` is set (existing logic); none -> exit 0 with `files: []`, no process started, `log` null.
  - Result fields, survivor id `<file>:<location.start.line>:<mutatorName>`, `counts` keys, attempted, and percent text match the stryker-javascript gate; `unitSuites` = `["<unit dir posix>"]`; `typeRejected` = 0.
  - Exit 1 causes, first match wins: `dotnet-stryker is not installed - run dotnet tool restore` (log matches `/could not execute because the specified command or file was not found/i`); `build failed: <first line matching /\berror\b/i, trimmed>`; `stryker did not finish: <first ERR/ERROR log line, else "exited <code>">` (no report); `non-unit tests ran against mutants: <distinct tests/<Project> folders outside the unit dir, sorted, ", ">` (from report `testFiles`, or `solution mode ran` when the log matches `Identifying projects to mutate in .+\.slnx?`); `every mutant of <file> was dropped` (Safe Mode line); compile errors; timeouts; runtime-error or untested; `zero tests were discovered` (`Number of tests found: 0`); `zero testable mutants in <files>` — the last five worded exactly as stryker-javascript's. Otherwise exit 2 with survivors, else 0.
  - `SKILL.md`: one `- **Mutation stack:** csharp` line; Setup writes `{"addon": "stryker-dotnet", "args": ["--config", "stryker-config.json", "--unit", "tests/<Name>.UnitTests"]}` and git-ignores `reports/`; Repair section; no `.github/skills/` command, no Mutation command, no protocol link.
- **Do not:** edit `tests/home-repo-workflow/**`; import any package; write outside `reports/`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R130-(1[5-9]|20)\]" --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; 6 target tests run (Windows)
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S06 - Retire language-addons/mutation-testing

- **Kind:** build
- **Goal:** the source holds no `language-addons/mutation-testing/`, no non-README file under `language-addons/` mentions it, the Launch Script copies no shared folder into its session plugin, and the Update Script removes it from an older install.
- **Depends on:** S02, S03, S04, S05
- **Tier:** junior - deletions and one pinned code removal
- **Review:** required - deletes files
- **Scenarios:**
  - R130-21: Given the source, when `language-addons/` is listed and every file except `README.md` files is searched, then `mutation-testing/` is absent and 0 files contain `protocol.md` or `mutation-testing/`.
  - R130-22: Given a Home Repo installed from a temp source that still shipped `language-addons/mutation-testing/protocol.md`, when the Update Script runs from this source, then `.workflow-core/language-addons/mutation-testing/protocol.md` is deleted and the `Files:` line counts at least 1 `removed`.
  - R130-23: Given a Home Repo installed from this source and a Project Repo with `Stack: node-javascript`, when `launch claude` runs, then `Language Add-on: node-javascript (eslint-javascript, stryker-javascript, vitest-javascript)` prints and the session plugin has no `skills/mutation-testing/` file.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s06.test.mjs`
- **Files:** delete `language-addons/mutation-testing/protocol.md`; edit `home/launch.mjs`; edit `language-addons/README.md`; edit `README.md`
- **Patterns:** `home/launch.mjs:154 - needsProtocol flag and the mutation-testing cpSync to remove`
- **Decisions:**
  - `home/launch.mjs`: delete the `needsProtocol` variable, the `SKILL.md` `includes('mutation-testing/protocol.md')` check, and the `shared`/`cpSync` lines; nothing replaces them.
  - `language-addons/README.md`: delete the "Shared Mutation Testing Protocol" section and every copy step for `mutation-testing`; copy-layout steps copy only `language-addons/<id>/<skill>/` folders into `.github/skills/`. `README.md`: delete the `mutation-testing`/`protocol.md` mention (near line 204). Keep both files' other lines.
- **Do not:** edit `tests/home-repo-workflow/**`; edit `scripts/update-home.mjs`; edit any `SKILL.md`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R130-2[1-3]\]|R38-16\]" --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; 4 target tests run (Windows)
- **Stop and report if:** another locked test in `tests/home-repo-workflow/` fails because the plugin no longer holds `skills/mutation-testing/`; a file outside Files must change; same failure after 3 attempts.

## S07 - /addon-author scaffolds a contract-conforming mutation add-on

- **Kind:** build
- **Goal:** `scaffold.mjs --mutation '<tool>|<command>'` writes a mutation skill with one `Mutation stack` line and a scaffold `scripts/mutation-gate.mjs` that stops with a contract-valid exit 1 until implemented.
- **Depends on:** S01
- **Tier:** junior - pinned text and a pinned script body in an existing generator
- **Review:** required - changes generated add-on shape (public interface)
- **Scenarios:**
  - R45-11: Given `scaffold.mjs --id go --mutation 'gremlins|gremlins unleash'`, when it finishes, then `language-addons/go/gremlins-go/SKILL.md` has exactly one line `- **Mutation stack:** go` and contains `{"addon": "gremlins-go"}`, `language-addons/go/gremlins-go/scripts/mutation-gate.mjs` exists, and neither file contains `protocol.md` or `.github/skills/`.
  - R45-12: Given that scaffold gate script, when it runs with `--since HEAD`, then every `import` specifier starts with `node:` or `.`, it exits 1, and stdout is one JSON line with `files: []`, `survivors: []`, and `cause` `gremlins-go gate script is a scaffold - implement the gremlins run`. (failure)
  - R45-13: Given that add-on installed by the Update Script into a Home Repo, a Project Repo with `Stack: go`, `mutation.workflow.json` `{"addon": "gremlins-go"}`, and a phase Gate line `mutation: gremlins-go (go)`, when `mutation-run.mjs <slug> P01` runs with `WORKFLOW_HOME` set to the Home Repo, then it exits 1 and prints `Mutation stopped: gremlins-go gate script is a scaffold - implement the gremlins run` and `Continue: run /gremlins-go in a fresh Conversation.` (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p10-s07.test.mjs`
- **Files:** edit `.github/skills/addon-author/scripts/scaffold.mjs`; edit `.github/skills/addon-author/SKILL.md`
- **Patterns:** `.github/skills/addon-author/scripts/scaffold.mjs:84 - mutation-role SKILL.md body (MUTATION_PROTOCOL link and Mutation command line to replace)`
- **Decisions:**
  - Delete `MUTATION_PROTOCOL` and the `- **Mutation command:**` line. The mutation `SKILL.md` body holds `- **Mutation stack:** <id>`, `- **Native command:** <command>`, a Setup section stating it writes `mutation.workflow.json` as `{"addon": "<tool>-<id>"}` (literal, one line), git-ignores the tool's log and temp folders, and ends in one Conventional Commit, and a Repair section: after `/pull-work` stops with `exit 1`, fix the named cause in the tool setup or `mutation.workflow.json`, or stop naming the Developer action; never edit production code, unit suites, or Oracle paths.
  - Also write `language-addons/<id>/<tool>-<id>/scripts/mutation-gate.mjs` with exactly: `// Scaffold: replace with the <tool> run that implements the Mutation Contract.` then `process.stdout.write(JSON.stringify({ files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: '<tool>-<id> gate script is a scaffold - implement the <tool> run', log: null }) + '\n');` then `process.exitCode = 1;`.
  - `SKILL.md` of addon-author: the mutation role produces the files above; remove any protocol or Mutation command mention.
- **Do not:** edit `tests/home-repo-workflow/**`; change the code-style or test-harness role output or any failure category.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R45-(0[1-9]|1[0-3])\]" --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; 13 target tests run (Windows)
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S08 - Normalize --unit path in stryker-javascript and stryker-typescript gate scripts

- **Kind:** fix
- **Goal:** `--unit ./tests/unit` (or any relative form) normalizes to repo-relative POSIX without leading `./` or trailing `/` so valid unit tests are not misclassified as non-unit tests.
- **Depends on:** none
- **Tier:** junior - one-line normalization in two identical places
- **Review:** required - review-driven fix card
- **Restores:** `review - unitSuite() in stryker-javascript and stryker-typescript leaves leading ./ intact while rel() strips it, causing --unit ./tests/unit to fail with non-unit tests ran against mutants`
- **Files:** edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:15 - unitSuite() helper`; `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:52 - rel(p) using posix(relative(cwd, resolve(cwd, p)))`
- **Decisions:**
  - In both files, normalize `opts.unit` with `rel(opts.unit)` (or `posix(relative(cwd, resolve(cwd, opts.unit))).replace(/\/+$/, '')`) inside `unitSuite()`.
- **Do not:** edit `tests/home-repo-workflow/**`; import any package.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="comma-separated Mutation stack aliases match any listed stack|all three Stryker language add-ons are discovered by mutation-addon\.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/mutation-addon.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S09 - Handle root-level .csproj in stryker-dotnet --since scope

- **Kind:** fix
- **Goal:** When `config.project` resolves to the repository root (`projectDir === cwd`), `--since` matches changed `.cs` files without requiring a leading `/`.
- **Depends on:** none
- **Tier:** junior - small conditional fix in one file
- **Review:** required - review-driven fix card
- **Restores:** `review - when projectDir === cwd in stryker-dotnet, projPrefix is "/" so f.startsWith(projPrefix) is false for every changed .cs file and --since silently exits 0 with files: []`
- **Files:** edit `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs:94 - projPrefix and uniqueChanged filter`
- **Decisions:**
  - Compute `const relProj = posix(relative(cwd, projectDir)).replace(/\/+$/, '');` and only apply the `projPrefix` (`${relProj}/`) when `relProj !== ''`; when `relProj === ''`, filter `uniqueChanged` directly with `inScope(f)` just like the `else` branch.
- **Do not:** edit `tests/home-repo-workflow/**`; import any package.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="comma-separated Mutation stack aliases match any listed stack|all three Stryker language add-ons are discovered by mutation-addon\.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/mutation-addon.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.
