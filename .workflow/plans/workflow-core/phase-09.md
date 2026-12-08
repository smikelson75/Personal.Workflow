# P09 - Tool-blind Mutation Contract: Plan-mode check and Gate exit 0/1

- **Outcome:** Plan mode records one mutation line from the `Mutation Config`, the resolved add-on, and the `Stack:` statement through `mutation-check.mjs`; the `/pull-work` Gate runs the resolved add-on's gate script through `mutation-run.mjs`, continues on `exit 0`, and stops cleanly on `exit 1` or a contract breach. No Workflow Core script looks for a tool file.
- **Covers:** R17, R126 (config, resolution, invocation, exit codes, breaches; the zero-tool-name rule is P10), R127 (exit 0, exit 1, none, skipped), Q-native-logs-off-context
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Tests read skill and agent text only through stable markers (paths, commands, `- **Label:**` line starts, headings, spec-pinned output lines).
  - No new file under `.github/` spells a mutation tool name; synthetic add-ons are `fake-mut` for stack `fake-stack`.
  - No file under `.github/skills/`, `.github/agents/`, or `.github/hooks/` contains the literal file name of the Project Repo's agent-instructions file (locked `[R22-03]`); the Stack reader builds it as `['AGENTS', 'md'].join('.')`.
  - Scripts run from the Project Repo root; tests that need a layout spawn them with an explicit env (`WORKFLOW_HOME` set to a temp Home, or removed).
  - Never edit `.workflow/specs/`, `.workflow/sessions/`, `.workflow/language.md`, another `Product`'s `plan.md`, or any path under `language-addons/`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R17-11]`, `[R126-01]`, `[R127-01]`, `[Q-native-logs-off-context]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-09.md R17-11 R17-12 R17-13 R17-14 R17-15 R17-16 R17-17 R17-18 R17-19 R17-20 R17-21 R17-22 R126-01 R126-02 R126-03 R126-04 R126-05 R126-06 R126-07 R126-08 R126-09 R126-10 R126-11 R127-01 R127-02 R127-03 R127-04 R127-05 R127-06 R127-07 R127-08 R127-09 R127-10 R127-11 Q-native-logs-off-context`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Retire the R17 mutation-addon tests

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** The locked tests `[R17-01]`-`[R17-09]` are deleted, because the R17 amend replaces the behavior they assert (a stack argument, a `Mutation command` line, and a tool-file lookup).
- **Depends on:** none
- **Tier:** main - the work is the approved deletion diff
- **Review:** none
- **Restores:** R17-01, R17-02, R17-03, R17-04, R17-05, R17-06, R17-07, R17-08, R17-09 (retired by the R17 amend; `[R17-10]` in `p06-s03.test.mjs` stays)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p02-s05.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p02-s06.test.mjs`
- **Files:** none
- **Patterns:** none
- **Decisions:** both files are deleted whole; no test in them survives. `mutation-addon.mjs` itself stays on disk until P10.
- **Do not:** edit any other oracle file
- **Done when:** both files are absent and the suite runs
- **Stop and report if:** another locked test reads either file

## S02 - mutation-check reads the Mutation Config

- **Kind:** build
- **Goal:** `mutation-check.mjs` reports the `none`, missing, and invalid `Mutation Config` cases with the spec's warning line, a recorded mutation line, and an exit code that says whether a question is due.
- **Depends on:** none
- **Tier:** senior - creates the shared contract library later cards build on
- **Review:** required - parses untrusted input; creates a shared structure; no mutation gate; test literal in product code
- **Scenarios:**
  - R17-11: Given `mutation.workflow.json` is `{"addon": "none"}`, when `mutation-check.mjs` runs, then stdout is exactly `warning: mutation: Mutation Config is none` then `mutation: none`, and it exits 0.
  - R17-12: Given no `mutation.workflow.json`, when it runs, then stdout is `warning: mutation: no Mutation Config at mutation.workflow.json` then `mutation: skipped - no Mutation Config at mutation.workflow.json`, and it exits 3.
  - R17-13: Given `{"addon": "fake-mut", "extra": 1}`, when it runs, then stdout line 1 starts `warning: mutation: Mutation Config is invalid - `, line 2 starts `mutation: skipped - Mutation Config is invalid - `, and it exits 3 (failure).
  - R17-14: Given any argument other than `--record-none`, when it runs, then stderr holds `usage: node mutation-check.mjs [--record-none]`, stdout is empty, and it exits 2 (failure).
  - R126-01: Given `{"addon": "../../tools/evil"}`, when it runs, then it reports the config invalid and exits 3 (failure).
  - R126-02: Given `{"addon": "fake-mut", "args": ["--since", "x"]}`, or `args` that is not an array of strings, or a file that is not one JSON object, when it runs, then each reports the config invalid and exits 3 (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s02.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/mutation-contract.mjs`; create `.github/skills/work-planner/scripts/mutation-check.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:15 - Stop class and exit-code handling`; `.github/skills/work-planner/scripts/mutation-addon.mjs:9 - usage line on stderr with exit 2`
- **Decisions:**
  - `mutation-contract.mjs` exports `CONFIG_FILE = 'mutation.workflow.json'` and `readConfig(root)`, which returns `{ kind: 'missing' }`, `{ kind: 'invalid', detail }`, `{ kind: 'none' }`, or `{ kind: 'addon', addon, args }` (`args` defaults to `[]`).
  - `detail` values, first match wins: `not one JSON object`; `unknown key '<k>'`; `addon must match [a-z0-9][a-z0-9-]*` (also when `addon` is absent or not a string); `args must be an array of strings`; `args must not contain --since`. `addon` `none` gives kind `none`.
  - `mutation-check.mjs` takes no argument or `--record-none` (S04 implements the flag; until then it is a usage error). It imports the library by the relative path `../../pull-work/scripts/mutation-contract.mjs`, reads the config from `process.cwd()`, and writes every line to stdout.
  - Exit 0 means no question; exit 3 means the question is due and line 2 is the default recorded line (`mutation: skipped - <warning text after "warning: mutation: ">`). A kind `addon` config prints `mutation: <addon> (unresolved)` and exits 0 until S03 replaces that branch.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; add dependencies; look for any tool file; read `.workflow/`
- **Done when:** `node --test --test-name-pattern="R17-11|R17-12|R17-13|R17-14|R126-01|R126-02" ".github/tools/workflow-core/tests/acceptance/p09-s02.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - mutation-check resolves the add-on and cross-checks the Stack statement

- **Kind:** build
- **Goal:** `mutation-check.mjs` resolves the named add-on from the trusted root of the current layout and compares its `Mutation stack` with the Project Repo's `Stack:` statement.
- **Depends on:** S02
- **Tier:** senior - trust-boundary resolution that the Gate runner reuses
- **Review:** required - crosses a trust boundary; creates a shared structure; no mutation gate
- **Scenarios:**
  - R17-15: Given `{"addon": "fake-mut"}` and no `fake-mut` folder, when it runs in the copy layout, then stdout is `warning: mutation: add-on 'fake-mut' is not installed` then `mutation: skipped - add-on 'fake-mut' is not installed`, and it exits 3 (failure).
  - R17-16: Given an installed `fake-mut` for stack `fake-stack` and a `Stack: other-stack` statement, when it runs, then line 1 is `warning: mutation: add-on 'fake-mut' is for stack 'fake-stack' but Stack: is 'other-stack'` and it exits 3 (failure).
  - R17-17: Given an installed `fake-mut` and no agent-instructions file (or one with no `Stack:` line), when it runs, then line 1 is `warning: mutation: add-on 'fake-mut' is for stack 'fake-stack' but Stack: is 'none'` and it exits 3 (failure).
  - R17-18: Given an installed `fake-mut` for `fake-stack` and `Stack: other-stack, fake-stack`, when it runs, then stdout is exactly `mutation: fake-mut (fake-stack)` and it exits 0.
  - R126-03: Given the Home layout with `fake-mut` only under `$WORKFLOW_HOME/.workflow-core/language-addons/fake-stack/` and `Stack: fake-stack`, when it runs, then stdout is exactly `mutation: fake-mut (fake-stack)` and it exits 0.
  - R126-04: Given the Home layout with `fake-mut` only in the Project Repo's `.github/skills/`, when it runs, then it reports `add-on 'fake-mut' is not installed` and exits 3 (failure).
  - R126-05: Given a `fake-mut` folder that lacks the `- **Mutation stack:**` line, or lacks `scripts/mutation-gate.mjs`, when it runs, then it reports `add-on 'fake-mut' is not installed` and exits 3 (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-contract.mjs`; edit `.github/skills/work-planner/scripts/mutation-check.mjs`
- **Patterns:** `home/launch.mjs:55 - Stack line regex and comma-split of IDs`; `home/launch.mjs:79 - listing add-on folders under .workflow-core/language-addons`
- **Decisions:**
  - `resolveAddon(root, addon, env = process.env)` returns `{ dir, stack }` or `null`. Home layout (`env.WORKFLOW_HOME` non-empty): for each directory `<id>` under `$WORKFLOW_HOME/.workflow-core/language-addons/`, in sorted order, the candidate is `<id>/<addon>`; the first valid one wins. Copy layout: the only candidate is `<root>/.github/skills/<addon>`.
  - A candidate is valid when its `SKILL.md` has a line matching `^- \*\*Mutation stack:\*\*\s*(\S.*)$` and `scripts/mutation-gate.mjs` exists. `stack` is the captured value, trimmed, as one string.
  - `readStack(root)` returns `{ ids }` from the first line of `<root>/` + `['AGENTS', 'md'].join('.')` matching `^\s*(?:[-*]\s+)?stack:(.*)$` (case-insensitive), split on `,` and trimmed; a missing file or line gives `[]`.
  - The mismatch warning joins the IDs with `, ` and prints `none` for `[]`. Order of checks: config, resolution, Stack.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; read the Project Repo's `.github/skills/` in the Home layout; read a phase file or any manifest for resolution; spell the agent-instructions file name as one literal
- **Done when:** `node --test --test-name-pattern="R17-15|R17-16|R17-17|R17-18|R126-03|R126-04|R126-05" ".github/tools/workflow-core/tests/acceptance/p09-s03.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - mutation-check records none

- **Kind:** build
- **Goal:** `mutation-check.mjs --record-none` writes the `none` `Mutation Config`, and only when the plain check would ask the question.
- **Depends on:** S03
- **Tier:** junior - one pinned branch in an existing script
- **Review:** required - overwrites a file; test literal in product code
- **Scenarios:**
  - R17-19: Given no `mutation.workflow.json`, when `mutation-check.mjs --record-none` runs, then the file holds exactly `{"addon": "none"}` plus a newline, stdout is `mutation: none`, it exits 0, and a following plain run exits 0 with `mutation: none`.
  - R17-20: Given a config for which the plain check exits 0, when `--record-none` runs, then stderr holds `mutation-check: --record-none applies only when the check asks the question`, the file is byte-identical, and it exits 2 (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s04.test.mjs`
- **Files:** edit `.github/skills/work-planner/scripts/mutation-check.mjs`
- **Patterns:** `.github/skills/work-planner/scripts/mutation-check.mjs:1 - argument handling and exit codes from S02`
- **Decisions:** the flag runs the same check first; when that check would exit 3, it writes the file with `writeFileSync` and prints only `mutation: none`. It never stages or commits.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; write any other content or path
- **Done when:** `node --test --test-name-pattern="R17-19|R17-20" ".github/tools/workflow-core/tests/acceptance/p09-s04.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - work-planner Plan mode runs the mutation check

- **Kind:** build
- **Goal:** `work-planner` Plan mode runs `mutation-check.mjs`, asks the one three-choice question only on exit 3, and records the printed line; the format files describe the new mutation lines.
- **Depends on:** S04
- **Tier:** junior - pinned text edits in three markdown files
- **Review:** required - changes a persisted format
- **Scenarios:**
  - R17-21: Given `.github/skills/work-planner/SKILL.md`, when read, then exactly one line holds `node .github/skills/work-planner/scripts/mutation-check.mjs`, that step names `continue without mutation (default)`, `exit to set up mutation`, and `record none`, and no line holds `mutation-addon.mjs` or `Mutation command`.
  - R17-22: Given `PLAN-FORMAT.md` and `PHASE-FORMAT.md`, when read, then each mutation line names `<A> (<stack>)`, `none`, and `skipped - <cause>`, and `PHASE-FORMAT.md` says a legacy `unsupported for` line runs as skipped.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s05.test.mjs`
- **Files:** edit `.github/skills/work-planner/SKILL.md`; edit `.github/skills/work-planner/references/PLAN-FORMAT.md`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Patterns:** `.github/skills/work-planner/SKILL.md:81 - step 2a, the step to rewrite`
- **Decisions:**
  - Step 2a: run the command; print each `warning:` line; exit 0 records line 2 (or line 1 when there is no warning); exit 3 asks one question with the three choices, default first. `continue without mutation (default)` records the printed `mutation: skipped - ...` line. `record none` runs the command with `--record-none`, records `mutation: none`, and stages `mutation.workflow.json` with the Plan-mode commit. `exit to set up mutation` stops before any file is written and ends with `Continue: run /work-planner <slug> in a fresh Conversation.` With no Developer to answer, the default applies and the warning goes in the brief.
  - The recorded line goes into Current state and each phase Gate's mutation line. A later change takes effect at the next Plan mode.
  - Slicing: the unit-test `Files` rule applies when the recorded line is `mutation: <A> (<stack>)`. The line that names `` `senior` `` and `` `main` `` with `Review: required - no mutation gate` stays one line and applies when the recorded line is `mutation: none`, `mutation: skipped - ...`, or a legacy `unsupported for` line.
  - `PLAN-FORMAT.md` skeleton: `- mutation: <A> (<stack>) | none | skipped - <cause>`. `PHASE-FORMAT.md` Gate bullet and skeleton use the same three forms, with no tool name and no command.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; delete `mutation-addon.mjs`; name the agent-instructions file; change any line locked tests `[R17-10]`, `[R97-01]`, `[R97-02]`, `[R100-04]`, `[R15-11]`, `[R20-10]`, `[R120-01]` read
- **Done when:** `node --test --test-name-pattern="R17-21|R17-22" ".github/tools/workflow-core/tests/acceptance/p09-s05.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - mutation-run skips a mutation line that is not enabled

- **Kind:** build
- **Goal:** `mutation-run.mjs <slug> <PNN>` reads the phase Gate's mutation line and prints the Brief line for `none`, `skipped`, and legacy lines without running any gate script.
- **Depends on:** S03
- **Tier:** senior - creates the Gate runner later cards and P10 build on
- **Review:** required - creates a shared structure; no mutation gate
- **Scenarios:**
  - R127-01: Given a phase Gate line `mutation: none`, when `mutation-run.mjs calc P01` runs, then stdout is exactly `Mutation: none`, it exits 0, and no gate script ran.
  - R127-02: Given `mutation: skipped - no Mutation Config at mutation.workflow.json`, when it runs, then stdout is exactly `Mutation: skipped - no Mutation Config at mutation.workflow.json` and it exits 0.
  - R127-03: Given the legacy line `mutation: unsupported for node - no mutation Language Add-on installed`, when it runs, then stdout starts `Mutation: skipped - unsupported for node`, it exits 0, and no gate script ran.
  - R127-04: Given the enabled line `mutation: fake-mut (fake-stack)`, an installed `fake-mut`, and a `Mutation Config` that is now `{"addon": "none"}`, when it runs, then stdout is exactly `Mutation: skipped - Mutation Config is none`, it exits 0, and no gate script ran.
  - R127-05: Given a missing argument, an unknown slug, or a phase file with no Gate mutation line, when it runs, then stderr holds `usage: node mutation-run.mjs <slug> <PNN>` or names the missing item, stdout is empty, and it exits 2 (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s06.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:34 - argument parsing with a usage Stop`; `.github/skills/pull-work/scripts/card-check.mjs:70 - reading one header line of plan.md`
- **Decisions:**
  - It reads `.workflow/plans/<slug>/phase-<NN>.md` and takes the first line matching `^\s*- mutation:\s*(.*)$` after the `- **Gate:**` line; backticks around the value are removed.
  - Value `none` -> `Mutation: none`. Value starting `skipped - ` -> `Mutation: <value>`. Value starting `unsupported for ` -> `Mutation: skipped - <value>`. Any other value is enabled.
  - Enabled: call `readConfig(process.cwd())`; kind `none` prints `Mutation: skipped - Mutation Config is none`. Every other enabled case prints `Mutation stopped: gate run is not implemented` and exits 1 until S07 and S08 replace it.
  - Exit codes of the script: 0 pass, 1 stop, 2 usage (and, from S08, 2 survivors with stdout).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `plan.md` or a phase file from the script; run any command the mutation line names
- **Done when:** `node --test --test-name-pattern="R127-01|R127-02|R127-03|R127-04|R127-05" ".github/tools/workflow-core/tests/acceptance/p09-s06.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - mutation-run runs the gate script and reports exit 0

- **Kind:** build
- **Goal:** With an enabled line, `mutation-run.mjs` runs the resolved gate script without a shell, passes the `Mutation Config` args and `--since`, and prints the mutation summary on `exit 0`.
- **Depends on:** S06
- **Tier:** senior - spawns a process across a trust boundary
- **Review:** required - spawns processes; no mutation gate; test literal in product code
- **Scenarios:**
  - R126-06: Given `{"addon": "fake-mut", "args": ["--config", "x.json", "; rm -rf ."]}` and `Phase base: abc1234` in `plan.md`, when it runs, then the gate script's argv is exactly `--config`, `x.json`, `; rm -rf .`, `--since`, `abc1234`, and its working directory is the Project Repo root.
  - R127-06: Given a gate script that exits 0 with 3 files, 41 killed, 1 timeout, 0 survived, and log `reports/m.log`, when it runs, then stdout is exactly `Mutation: fake-mut - 3 files, 41 killed, 0 survived, 0 no coverage, score 100.0%` then `Mutation log: reports/m.log`, and it exits 0.
  - R127-07: Given a gate script that exits 0 with `files: []`, when it runs, then line 1 is `Mutation: fake-mut - nothing to mutate` and it exits 0.
  - Q-native-logs-off-context: Given a gate script that writes a 200-line native log to its git-ignored `log` path and prints one JSON line, when it runs, then the log file exists, stdout has at most 2 lines, and no native log line appears in stdout or stderr.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s07.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/route.mjs:34 - spawnSync(process.execPath, ...) with no shell`
- **Decisions:**
  - `<ref>` is the value of the `- Phase base:` line of `.workflow/plans/<slug>/plan.md`, backticks removed.
  - Spawn: `spawnSync(process.execPath, [<dir>/scripts/mutation-gate.mjs, ...args, '--since', ref], { cwd: process.cwd(), encoding: 'utf8' })`, no `shell`, no `timeout`. The gate's stderr is discarded.
  - The result is the gate's stdout as one JSON line. Score = (killed + timeout) / (killed + timeout + survived + noCoverage) x 100 with one decimal; absent counts are 0; a zero denominator prints `100.0`. `<n> files` is `files.length`.
  - `Mutation log: <log>` prints only when the result has a `log`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; use a shell or `exec`; pass any argument the config does not hold besides `--since <ref>`; print the gate's stdout or stderr
- **Done when:** `node --test --test-name-pattern="R126-06|R127-06|R127-07|Q-native-logs-off-context" ".github/tools/workflow-core/tests/acceptance/p09-s07.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - mutation-run stops on exit 1 and on a contract breach

- **Kind:** build
- **Goal:** `mutation-run.mjs` stops with a named cause on `exit 1`, on every contract breach, and on an enabled line whose `Mutation Config` is missing, invalid, or unresolved; it hands `exit 2` survivors on unchanged.
- **Depends on:** S07
- **Tier:** senior - validates untrusted output and reverts working-tree changes
- **Review:** required - performs destructive work; parses untrusted input; no mutation gate; test literal in product code
- **Scenarios:**
  - R127-08: Given a gate script that exits 1 with cause `tool is not installed` and log `reports/m.log`, when it runs, then stdout is exactly `Mutation stopped: tool is not installed`, `Log: reports/m.log`, `Continue: run /fake-mut in a fresh Conversation.`, it exits 1, `git status --porcelain` is empty, and `mutation.workflow.json` is byte-identical (failure).
  - R127-09: Given an enabled line and a `Mutation Config` that is missing, or invalid, when it runs, then line 1 is `Mutation stopped: no Mutation Config at mutation.workflow.json`, or starts `Mutation stopped: Mutation Config is invalid - `, no gate script ran, and it exits 1 (failure).
  - R126-07: Given the Home layout, an enabled line, and `fake-mut` only in the Project Repo's `.github/skills/`, when it runs, then line 1 is `Mutation stopped: add-on 'fake-mut' is not installed`, that script did not run, and it exits 1 (failure).
  - R126-08: Given a gate script that exits 0 with a non-empty `survivors`, when it runs, then line 1 is `Mutation stopped: gate script broke the Mutation Contract - exit 0 with survivors` and it exits 1 (failure).
  - R126-09: Given a gate script that exits 3, or prints two lines, or prints text that is not JSON, or exits 2 with no survivors, or exits 1 with no `cause`, when it runs, then each line 1 starts `Mutation stopped: gate script broke the Mutation Contract - ` and each exits 1 (failure).
  - R126-10: Given a gate script that exits 0 and also edits a tracked file and creates an untracked file, when it runs, then line 1 starts `Mutation stopped: gate script broke the Mutation Contract - `, both changes are gone, `git status --porcelain` is empty, and it exits 1 (failure).
  - R126-11: Given a gate script that exits 2 with one survivor, when it runs, then stdout is exactly one line `Mutation result: <the gate's JSON line>` and it exits 2.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s08.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:118 - changedEntries() over git status --porcelain -z`; `.github/skills/pull-work/scripts/card-check.mjs:138 - revertPath for tracked and untracked paths`
- **Decisions:**
  - Breach details: `exit code <n>`; `stdout is not one JSON line`; `result field <name> is invalid`; `exit 0 with survivors`; `exit 2 with no survivors`; `exit 1 with no cause`; `log <path> does not exist`; `run changed the working tree`. Checked in that order.
  - Field rules: `files` and `unitSuites` are arrays of strings; `counts.killed` and `counts.survived` are integers; `survivors` is an array; `cause` is `null` or a non-empty string; `log` is absent, `null`, or a string.
  - Tree check: take the `git status --porcelain -z` entries before the spawn and after it; every path listed after and not before is reverted (tracked paths restored to `HEAD`, untracked paths deleted) and the run is a breach. Paths listed before the spawn are never touched.
  - Stop output: `Mutation stopped: <cause>`; `Log: <log>` only when the result names a log that exists; `Continue: run /<A> in a fresh Conversation.` only when the config names an add-on.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit the `Mutation Config`, `plan.md`, or a phase file; retry a run; commit
- **Done when:** `node --test --test-name-pattern="R127-08|R127-09|R126-07|R126-08|R126-09|R126-10|R126-11" ".github/tools/workflow-core/tests/acceptance/p09-s08.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - pull-work Gate step 4 runs mutation-run

- **Kind:** build
- **Goal:** The `/pull-work` Gate's mutation step runs `mutation-run.mjs`, puts its lines in the Brief, and stops on exit 1 with `Next: gate PNN` unchanged.
- **Depends on:** S08
- **Tier:** junior - pinned text edits in one skill file
- **Review:** none
- **Scenarios:**
  - R127-10: Given `.github/skills/pull-work/SKILL.md`, when read, then exactly one line starts `4. mutation` and it holds `node .github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>`.
  - R127-11: Given the same file, when read, then one line holds both `Mutation stopped:` and `Next: gate PNN`, and the `## Brief` section names `Mutation:` and `Mutation log:`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s09.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:99 - Gate step 4, the line to rewrite`
- **Decisions:**
  - Step 4 runs the command and acts on its exit code: 0 continues and copies the printed `Mutation` lines into the Brief; 1 stops the Gate, commits nothing for the mutation step, leaves `Next: gate PNN`, and prints the script's lines verbatim as the last lines of the Brief; 2 sets `Next: triage PNN` as a survivor did before (P10 replaces this).
  - `/pull-work` never edits the `Mutation Config` and never classifies or retries an exit 1.
  - The `small` lane still runs only Gate step 1.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change the Triage table; name a mutation tool; change any line locked tests read
- **Done when:** `node --test --test-name-pattern="R127-10|R127-11" ".github/tools/workflow-core/tests/acceptance/p09-s09.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
