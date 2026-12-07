# P09 - Tool-blind Mutation Contract: Plan-mode check and Gate exit 0/1

- **Outcome:** Plan mode reads `mutation.workflow.json`, resolves its add-on only from the trusted root of the current layout, cross-checks the add-on's `Mutation stack` against the `Stack:` statement, and records `mutation: none`, `mutation: skipped - <cause>`, or `mutation: <A> (<s>)`; the `/pull-work` Gate runs the resolved gate script without a shell with `--since <Phase base>`, prints the tool-neutral mutation summary on exit 0, stops cleanly on exit 1 and on every contract breach, and passes an exit 2 result on to Triage.
- **Covers:** R17, R126 (all rules except the `.github/**` no-tool-name scan, which P10 owns), R127 (none, skipped, exit 0, exit 1), Q-native-logs-stay-off-the-context (stdout side)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), Node built-ins only, no dependencies.
  - Tests read skill and reference text only through stable markers (paths, commands, `- **Label:**` line starts, numbered step starts, spec-pinned output lines).
  - No file under `.github/` (tests and fixtures included) spells a mutation tool name; synthetic add-ons are named `fake-mut`, stacks `fake-stack`, `fake-js`, `fake-ts`.
  - Tests that depend on the layout spawn scripts with `spawnSync(process.execPath, [join(repoRoot, <script>), ...args], { cwd: <temp repo dir>, env, encoding: 'utf8' })` and an explicit `env`: Home layout sets `WORKFLOW_HOME` to a temp folder; copy layout is `process.env` with `WORKFLOW_HOME` deleted.
  - Scripts find the Project Repo root as `process.cwd()`.
  - `.github/skills/work-planner/scripts/mutation-addon.mjs` stays in this phase (the locked `home-repo-workflow` test `[R45-03]` runs it); P10 deletes it.
  - Never edit `.workflow/specs/`, `.workflow/sessions/`, `.workflow/language.md`, or another Product's plan.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R17-11]`, `[R126-01]`, `[R127-01]`, `[Q-native-logs-stay-off-the-context]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible (presented at Phase Review):**
  - Q-native-logs-stay-off-the-context (log side): "the full native log exists on disk at the result's `log` path" is a gate-script obligation of each add-on (home-repo-workflow R130); Workflow Core only relays the path, so no Core test can measure it.
  - R17 `exit to set up mutation` and the non-interactive default: skill behavior with no script; tested through SKILL.md markers (S08) and through `mutation-check.mjs` writing nothing without `--record-none` (S02).
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap ".github/tools/workflow-core/tests/acceptance/*.test.mjs" | node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-09.md R17-11 R17-12 R17-13 R17-14 R17-15 R17-16 R17-17 R17-18 R17-19 R17-20 R17-21 R17-22 R17-23 R126-01 R126-02 R126-03 R126-04 R126-05 R126-06 R126-07 R126-08 R126-09 R126-10 R126-11 R126-12 R126-13 R126-14 R127-01 R127-02 R127-03 R127-04 R127-05 R127-06 R127-07 R127-08 R127-09 R127-10 R127-11 R126-15 R126-16 R126-17 R126-18 R126-19 R126-20 R126-21 Q-native-logs-stay-off-the-context`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Retire the mutation-addon scenarios R17-01 to R17-09

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the locked tests `[R17-01]`-`[R17-09]`, which assert the retired `mutation-addon.mjs` Plan step and the `unsupported for` Gate step, no longer exist; `[R17-10]` stays.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to an engineer agent
- **Review:** none
- **Restores:** R17-01, R17-02, R17-03, R17-04, R17-05, R17-06, R17-07, R17-08, R17-09 - retired by the R17 amend (`context-2026-12-06-0922.md`); S08 and S07 rewrite the text they read
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p02-s05.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p02-s06.test.mjs`
- **Files:** none
- **Decisions:** the test diff deletes both files; each holds only retired scenarios (`p02-s05`: R17-01-R17-05, `p02-s06`: R17-06-R17-09).

## S02 - mutation-check reads the Mutation Config

- **Kind:** build
- **Goal:** `mutation-check.mjs` reports the `none`, missing, and invalid `Mutation Config` cases with R17's warning lines, and `--record-none` writes `{"addon": "none"}`.
- **Depends on:** none
- **Tier:** senior - creates `mutation-contract.mjs`, the shared library S03-S06 build on
- **Review:** required - test literal in product code; creates a shared structure and parses untrusted input; no mutation gate
- **Scenarios:**
  - R17-11: Given `mutation.workflow.json` is `{"addon": "none"}`, when `mutation-check.mjs` runs, then it exits 0 and stdout is exactly `warning: mutation: Mutation Config is none` then `mutation: none`.
  - R17-12: Given no `mutation.workflow.json`, in the Home layout and in the copy layout, when `mutation-check.mjs` runs, then it exits 3, stdout is exactly `warning: mutation: no Mutation Config at mutation.workflow.json` then `mutation: skipped - no Mutation Config at mutation.workflow.json`, and `git status --porcelain` is unchanged (failure).
  - R17-13: Given no `mutation.workflow.json`, when `mutation-check.mjs --record-none` runs, then it exits 0, stdout is `mutation: none`, the file bytes are `{"addon": "none"}` plus `\n`, and a following run without the flag exits 0 with R17-11's output.
  - R17-14: Given `mutation-check.mjs --bogus`, then it exits 2 and stderr is `usage: node mutation-check.mjs [--record-none]` (failure).
  - R126-01: Given each invalid file, when `mutation-check.mjs` runs, then it exits 3 with `warning: mutation: Mutation Config is invalid - <detail>`, the file is byte-identical, and the details are: `not json` -> `not one JSON object`; `[]` -> `not one JSON object`; `{"addon": "../../tools/evil"}` -> `addon '../../tools/evil' does not match [a-z0-9][a-z0-9-]*`; `{"args": []}` -> `addon is missing`; `{"addon": "fake-mut", "extra": 1}` -> `unknown key 'extra'`; `{"addon": "fake-mut", "args": [1]}` -> `args is not an array of strings`; `{"addon": "fake-mut", "args": ["--since", "x"]}` -> `args contains --since`; `{"addon": "none", "args": []}` -> `args is not allowed with none` (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s02.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/mutation-contract.mjs`; create `.github/skills/work-planner/scripts/mutation-check.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/plan-check.mjs:13 - argument checks and exit codes`; `.github/skills/pull-work/scripts/card-check.mjs:34 - parseArgs and usage on stderr`
- **Decisions:**
  - `mutation-contract.mjs` exports `CONFIG_FILE = 'mutation.workflow.json'` and `readConfig(root)` returning `{ kind: 'missing' }`, `{ kind: 'invalid', detail }`, `{ kind: 'none' }`, or `{ kind: 'addon', addon, args }` (`args` defaults to `[]`). Checks run in this order, first failure wins: JSON parse and plain object (not array, not null); unknown key (first key other than `addon`/`args`, in file order); `addon` missing; `addon === 'none'` with an `args` key; `addon` not matching `^[a-z0-9][a-z0-9-]*$`; `args` not an array of strings; `args` containing `--since`.
  - `mutation-check.mjs` imports from `../../pull-work/scripts/mutation-contract.mjs`. Output contract: exit 0 = optional `warning: mutation: <cause>` line then one `mutation: <line>`; exit 3 = `warning: mutation: <cause>` then `mutation: skipped - <cause>` (the default answer's line); exit 2 = usage on stderr. Cases after the config read (add-on, stack) are S03's; until S03, a valid `addon` config prints `mutation: <A>` with exit 0.
  - `--record-none` writes `{"addon": "none"}\n` (overwriting any file), prints `mutation: none`, exits 0, and commits nothing. Without the flag the script writes nothing.
  - The script never reads tool files, the phase file, or any manifest.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `mutation-addon.mjs` or any SKILL.md; spawn processes
- **Done when:** `node --test --test-name-pattern="R17-1[1-4]|R126-01" ".github/tools/workflow-core/tests/acceptance/p09-s02.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R17-11, R17-12, R17-13, R17-14, R126-01; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - mutation-check resolves the add-on and cross-checks Stack

- **Kind:** build
- **Goal:** `mutation-check.mjs` resolves `<A>` only from the trusted root of the current layout and compares its `Mutation stack` with the `AGENTS.md` `Stack:` statement.
- **Depends on:** S02
- **Tier:** senior - trust-boundary resolution later cards reuse
- **Review:** required - trust boundary: decides which script may run; no mutation gate
- **Scenarios:**
  - R17-15: Given the Home layout, `{"addon": "fake-mut"}`, `$WORKFLOW_HOME/.workflow-core/language-addons/fake-stack/fake-mut/` with `SKILL.md` line `- **Mutation stack:** fake-stack` and `scripts/mutation-gate.mjs`, and `AGENTS.md` line `Stack: fake-stack`, when `mutation-check.mjs` runs, then it exits 0 and stdout is exactly `mutation: fake-mut (fake-stack)`.
  - R17-16: Given the copy layout with the same add-on at `.github/skills/fake-mut/`, then stdout is exactly `mutation: fake-mut (fake-stack)` and exit 0.
  - R17-17: Given the add-on's stack `fake-ts` and `AGENTS.md` `Stack: fake-js`, then it exits 3 with `warning: mutation: add-on 'fake-mut' is for stack 'fake-ts' but Stack: is 'fake-js'` and `mutation: skipped - add-on 'fake-mut' is for stack 'fake-ts' but Stack: is 'fake-js'` (failure).
  - R17-18: Given no `AGENTS.md`, and separately an `AGENTS.md` with no `Stack:` line, then the warning is `warning: mutation: add-on 'fake-mut' is for stack 'fake-stack' but Stack: is 'none'` and exit 3 (failure).
  - R17-19: Given `AGENTS.md` line `- stack: other, fake-stack`, then stdout is `mutation: fake-mut (fake-stack)` and exit 0.
  - R126-02: Given the Home layout and `fake-mut` only in the Project Repo's `.github/skills/fake-mut/`, then it exits 3 with `warning: mutation: add-on 'fake-mut' is not installed` (failure).
  - R126-03: Given the copy layout and a `.github/skills/fake-mut/` folder lacking `scripts/mutation-gate.mjs`, and separately lacking the `Mutation stack` line, then each exits 3 with `warning: mutation: add-on 'fake-mut' is not installed` (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-contract.mjs`; edit `.github/skills/work-planner/scripts/mutation-check.mjs`; create `.github/skills/agents-md/scripts/stack-line.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-contract.mjs:1 - readConfig from S02`
- **Decisions:**
  - `resolveAddon(addon, env = process.env, root = process.cwd())` returns `{ dir, gate, stacks }` or `null`. Home layout = `env.WORKFLOW_HOME` non-empty: candidates are `<WORKFLOW_HOME>/.workflow-core/language-addons/<stack-id>/<addon>/` for each `<stack-id>` folder in sorted order. Copy layout: the one candidate `<root>/.github/skills/<addon>/`. The first candidate whose `SKILL.md` has a line matching `^- \*\*Mutation stack:\*\* (.+)$` and which holds the file `scripts/mutation-gate.mjs` wins; `stacks` = that value split on `,`, trimmed, non-empty. Nothing else is read. A `WORKFLOW_HOME` that is not an absolute path (`path.isAbsolute`) returns `null`, with no fallback to the copy layout.
  - `stack-line.mjs` is a new module that only exports `readStack(root = process.cwd())` (no top-level side effects): it returns the IDs from the first `<root>/AGENTS.md` line matching `/^(?:- )?stack:\s*(.+)$/i`, split on `,` and trimmed, or `null` when `AGENTS.md` or the line is missing. `mutation-check.mjs` imports it from `../../agents-md/scripts/stack-line.mjs`.
  - R22: no file under `.github/skills/pull-work/` or `.github/skills/work-planner/`, comments included, contains the text `AGENTS.md`; the locked `[R22-03]` checks this.
  - mutation-check case order after a valid addon config: not resolved -> `add-on '<A>' is not installed`; no stack in `stacks` among the `Stack:` IDs (or `readStack` null) -> `add-on '<A>' is for stack '<stacks joined with ", ">' but Stack: is '<ids joined with ", " or none>'`; otherwise exit 0 `mutation: <A> (<first entry of stacks that is among the Stack: IDs>)`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; read `.github/skills/` in the Home layout; run any script; edit any SKILL.md; edit or import `stack-check.mjs` (it runs on load)
- **Done when:** `node --test --test-name-pattern="R17-1[5-9]|R126-0[23]" ".github/tools/workflow-core/tests/acceptance/p09-s03.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R17-15, R17-16, R17-17, R17-18, R17-19, R126-02, R126-03; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - mutation-run classifies the Gate line and the Mutation Config

- **Kind:** build
- **Goal:** `mutation-run.mjs <slug> <PNN>` prints the `none` and `skipped` Brief lines without running anything, and stops with exit 1 when an enabled line meets a missing, invalid, or unresolvable `Mutation Config`.
- **Depends on:** S03
- **Tier:** senior - creates the Gate runner S05 and S06 extend
- **Review:** required - test literal in product code
- **Scenarios:**
  - R127-01: Given phase-03 Gate line `  - mutation: none` and a `fake-mut` gate script that would write a marker file, when `mutation-run.mjs demo P03` runs, then stdout is exactly `Mutation: none`, exit 0, and no marker exists.
  - R127-02: Given `  - mutation: skipped - no Mutation Config at mutation.workflow.json`, then stdout is exactly `Mutation: skipped - no Mutation Config at mutation.workflow.json`, exit 0, no marker.
  - R127-03: Given the legacy line `  - mutation: unsupported for node - no mutation Language Add-on installed`, then stdout is exactly `Mutation: skipped - unsupported for node - no mutation Language Add-on installed`, exit 0, no marker.
  - R127-04: Given `  - mutation: fake-mut (fake-stack)` and `mutation.workflow.json` now `{"addon": "none"}`, then stdout is exactly `Mutation: skipped - Mutation Config is none`, exit 0, no marker.
  - R127-05: Given `  - mutation: fake-mut (fake-stack)` and no `mutation.workflow.json`, then exit 1, stdout lines are `Mutation stopped: no Mutation Config at mutation.workflow.json` and last `Continue: run /fake-mut in a fresh Conversation.`, `git status --porcelain` is empty, and `plan.md` is byte-identical (failure).
  - R126-04: Given an enabled line and `{"addon": "../../tools/evil"}`, then exit 1, first line `Mutation stopped: Mutation Config is invalid - addon '../../tools/evil' does not match [a-z0-9][a-z0-9-]*`, no marker (failure).
  - R126-05: Given the Home layout, an enabled line, `{"addon": "fake-mut"}`, and `fake-mut` only under the Project Repo's `.github/skills/`, then exit 1, first line `Mutation stopped: add-on 'fake-mut' is not installed`, and that folder's gate script wrote no marker (failure).
  - R127-06: Given `mutation-run.mjs` with one argument, then exit 2 and stderr `usage: node mutation-run.mjs <slug> <PNN>` (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s04.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:34 - parseArgs, usage, and exit codes`; `.github/skills/pull-work/scripts/mutation-contract.mjs:1 - readConfig and resolveAddon`
- **Decisions:**
  - Reads `.workflow/plans/<slug>/phase-<NN>.md` (`P03` -> `phase-03.md`): the first line matching `^\s+- mutation:\s*(.*)$`; value with surrounding backticks removed. `none` -> `Mutation: none`; starts `skipped - ` -> `Mutation: <value>` (so `Mutation: skipped - <cause>`); starts `unsupported for ` -> `Mutation: skipped - <value>`; anything else is enabled. All non-enabled paths exit 0 and read no `Mutation Config`.
  - Enabled: `readConfig`; `none` -> `Mutation: skipped - Mutation Config is none`, exit 0. Missing / invalid / unresolved -> exit 1 with `Mutation stopped: <cause>` using R17's causes (`no Mutation Config at mutation.workflow.json`, `Mutation Config is invalid - <detail>`, `add-on '<A>' is not installed`).
  - Stop output (shared with S05/S06): `Mutation stopped: <cause>`, then `Log: <log>` only when a log is known, then `Continue: run /<A> in a fresh Conversation.` where `<A>` is the config's addon, else the `<A>` of a Gate line `<A> (<s>)`, else the line is `Continue: run /work-planner <slug> in a fresh Conversation.`
  - Writes no file; until S05 an enabled line with a resolved add-on prints nothing and exits 0.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `plan.md`, phase files, or `mutation.workflow.json`; run any command named by the Gate line
- **Done when:** `node --test --test-name-pattern="R127-0[1-6]|R126-0[45]" ".github/tools/workflow-core/tests/acceptance/p09-s04.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R127-01-R127-06, R126-04, R126-05; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - mutation-run invokes the gate script and relays exit 0, 1, and 2

- **Kind:** build
- **Goal:** `mutation-run.mjs` runs `node <resolved>/scripts/mutation-gate.mjs <args...> --since <Phase base>` without a shell and turns its one-line result into the R127 Brief lines.
- **Depends on:** S04
- **Tier:** junior - extends S04's runner with fully pinned invocation and output
- **Review:** required - test literal in product code
- **Scenarios:**
  - R126-06: Given the copy layout, `{"addon": "fake-mut", "args": ["--config", "fake.json"]}`, `plan.md` line ``- Phase base: `<sha>` ``, and a gate script that records its argv to the file named by env `FAKE_ARGV_OUT` (outside the repo), when the Gate line is enabled, then the recorded argv after the script path is exactly `--config`, `fake.json`, `--since`, `<sha>`.
  - R126-07: Given `args` `["; rm -rf ."]`, then the gate script receives `; rm -rf .` as one argument and every tracked file still exists.
  - R17-20: Given the legacy enabled line ``  - mutation: `npx fake-mut run --since <phase-base>` `` and `{"addon": "fake-mut"}`, then the resolved `scripts/mutation-gate.mjs` runs (argv recorded) and no `npx` command runs.
  - R127-07: Given a gate script that exits 0 with 3 `files`, counts `{"killed": 41, "timeout": 1, "survived": 0}`, `survivors: []`, `cause: null`, `log: "reports/mutation.log"`, then exit 0 and stdout is exactly `Mutation: fake-mut - 3 files, 41 killed, 0 survived, 0 no coverage, score 100.0%` then `Mutation log: reports/mutation.log`.
  - R127-08: Given exit 0 with `files: []`, then the first line is exactly `Mutation: fake-mut - nothing to mutate`; and given 1 file with counts `{"killed": 2, "survived": 0, "noCoverage": 1}`, the score reads `score 66.7%`.
  - R127-09: Given a gate script that exits 1 with cause `fake-mut core is not installed` and log `reports/mutation.log`, then exit 1, stdout is exactly `Mutation stopped: fake-mut core is not installed`, `Log: reports/mutation.log`, `Continue: run /fake-mut in a fresh Conversation.`, `mutation.workflow.json` is byte-identical, and `git status --porcelain` is empty (failure).
  - R127-10: Given a gate script that exits 2 with one survivor, then exit 2 and stdout is one line `Mutation result: <json>` whose JSON deep-equals the gate script's result.
  - Q-native-logs-stay-off-the-context: Given a gate script that writes 500 lines to stderr and exits 0, then `mutation-run.mjs` stdout holds none of them and at most 2 lines.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s05.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:1 - S04's line classification and stop output`
- **Decisions:**
  - `--since` = the sha in `plan.md` line ``- Phase base: `<sha>` ``; a missing line is a stop with cause `plan.md has no Phase base`.
  - `spawnSync(process.execPath, [gate, ...args, '--since', base], { cwd: root, env: process.env, encoding: 'utf8', shell: false, maxBuffer: 256 * 1024 * 1024 })`; no `timeout`. The gate script's stderr is discarded, never printed.
  - Result = stdout with one trailing `\n` or `\r\n` removed, then `JSON.parse`. Until S06, assume the result is valid.
  - Score `s` = (killed + timeout) / (killed + timeout + survived + noCoverage) x 100 with `toFixed(1)`; absent optional counts are 0; a zero denominator prints `100.0`.
  - exit 0 -> summary line, then `Mutation log: <log>` when `log` is a non-empty string; exit 1 -> S04's stop output with `cause` and `Log: <log>`; exit 2 -> `Mutation result: <JSON.stringify(result)>`, exit 2.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; use `shell: true`, `exec`, or a time limit; print gate stderr
- **Done when:** `node --test --test-name-pattern="R126-0[67]|R17-20|R127-(0[789]|10)|Q-native-logs-stay-off-the-context" ".github/tools/workflow-core/tests/acceptance/p09-s05.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R126-06, R126-07, R17-20, R127-07-R127-10, Q-native-logs-stay-off-the-context; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - mutation-run treats contract breaches as exit 1 and reverts tree changes

- **Kind:** build
- **Goal:** every Mutation Contract breach stops the Gate with cause `gate script broke the Mutation Contract - <detail>`, and a run that changes the working tree is reverted.
- **Depends on:** S05
- **Tier:** senior - destructive git revert that must not touch pre-existing changes
- **Review:** required - test literal in product code; destructive work: reverts files after a gate run; no mutation gate
- **Scenarios:**
  - R126-08: Given a gate script that exits 0 with one survivor, then exit 1 and the first line is exactly `Mutation stopped: gate script broke the Mutation Contract - exit 0 with survivors` (failure).
  - R126-09: Given exit 2 with `survivors: []`, then `... - exit 2 with no survivors` (failure).
  - R126-10: Given exit 1 with `cause: null`, then `... - exit 1 with no cause` (failure).
  - R126-11: Given exit 5 with a valid result, then `... - exit 5` (failure).
  - R126-12: Given stdout of two JSON lines, and separately stdout `not json`, then `... - stdout is not one JSON line` (failure).
  - R126-13: Given exit 0 with no `counts` key, then `... - result is invalid - counts` (failure).
  - R126-14: Given a gate script that edits tracked `src/a.mjs` and creates untracked `scratch.txt`, then exit 1 with `... - run changed the working tree`, `src/a.mjs` equals HEAD, `scratch.txt` is gone, and `git status --porcelain` is empty (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:171 - git calls and revert of named paths`
- **Decisions:**
  - Checks in order, first wins: tree changed; stdout not one line or not a JSON plain object; result shape (first bad field in the order `files`, `unitSuites`, `counts`, `survivors`, `cause`, `log`: `files`/`unitSuites` arrays of strings; `counts` object with integer `killed` and `survived` and optional integer `noCoverage`, `timeout`, `ignored`; `survivors` array of objects with string `id`, `file`, `mutator`, integer `line`, `status` `survived` or `no-coverage`; `cause` null or non-empty string; `log` string or null); exit code mismatch (`exit 0 with survivors`, `exit 2 with no survivors`, `exit 1 with no cause`, any other code or a signal -> `exit <code or signal>`).
  - Tree check: `git status --porcelain -z --untracked-files=all` before and after the run; paths new in the after list are reverted: tracked -> `git checkout HEAD -- <path>`, untracked -> deleted. Paths in the before list are never touched.
  - Breach output is S04's stop output, with `Log: <log>` only when the result parsed and `log` is a non-empty string.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; run `git clean`, `git reset`, or `git stash`; touch paths listed before the run
- **Done when:** `node --test --test-name-pattern="R126-(0[89]|1[0-4])" ".github/tools/workflow-core/tests/acceptance/p09-s06.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R126-08-R126-14; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - pull-work Gate step 4 runs mutation-run

- **Kind:** build
- **Goal:** `/pull-work`'s Gate step 4 runs `mutation-run.mjs`, prints its lines in the Brief, and acts on exit 0, 1, and 2.
- **Depends on:** S01, S04
- **Tier:** junior - text rewrite with pinned lines
- **Review:** required - test literal in product code
- **Scenarios:**
  - R127-11: Given `.github/skills/pull-work/SKILL.md`, then exactly one line starts `4. mutation:` and contains `node .github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>`; no line contains `unsupported for <stack>`; lines start `- **Mutation exit 0:**`, `- **Mutation exit 1:**` (containing `Next: gate PNN`, `mutation.workflow.json`, and `Continue:`), and `- **Mutation exit 2:**` (containing `Next: triage PNN`).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s07.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:99 - the Gate step 4 line to replace`
- **Decisions:**
  - Replace step 4 with ``4. mutation: run `node .github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>` and print its stdout lines in the Brief verbatim.`` followed by three sub-bullets:
  - ``- **Mutation exit 0:** continue to the next step; a `Mutation: none` or `Mutation: skipped - <cause>` line runs no gate script.``
  - ``- **Mutation exit 1:** stop the Gate: keep `Next: gate PNN`, commit nothing for the mutation step, never edit `mutation.workflow.json`, never classify or retry the stop, leave the tree clean, and end with the script's `Continue:` line.``
  - ``- **Mutation exit 2:** survivors remain; set `Next: triage PNN` with the `Mutation result:` line.``
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change other Gate steps
- **Done when:** `node --test --test-name-pattern="R127-11" ".github/tools/workflow-core/tests/acceptance/p09-s07.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R127-11; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - work-planner Plan mode runs mutation-check and asks the R17 question

- **Kind:** build
- **Goal:** `work-planner` step 2a runs `mutation-check.mjs`, asks R17's one question on exit 3, and the plan and phase formats show the new mutation lines.
- **Depends on:** S01
- **Tier:** junior - text rewrite with pinned lines
- **Review:** required - test literal in product code
- **Scenarios:**
  - R17-21: Given `.github/skills/work-planner/SKILL.md`, then the line starting `2a.` contains `node .github/skills/work-planner/scripts/mutation-check.mjs` and `--record-none`, and no line contains `mutation-addon.mjs`.
  - R17-22: Given the same file, then one line contains `continue without mutation (default)`, `exit to set up mutation`, and `record none`; one line contains `exit to set up mutation`, `Continue: run /work-planner <slug> in a fresh Conversation.`, and `no file`; one line contains `non-interactive` and `continue without mutation (default)`.
  - R17-23: Given the same file, then one line contains `` `senior` ``, `` `main` ``, `Review: required - no mutation gate`, `mutation: none`, and `mutation: skipped`; and given `references/PLAN-FORMAT.md` and `references/PHASE-FORMAT.md`, each has a line starting `- mutation:` or `  - mutation:` that contains `none`, `skipped - <cause>`, and `<A> (<stack>)`, and neither contains `unsupported for <stack>`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s08.test.mjs`
- **Files:** edit `.github/skills/work-planner/SKILL.md`; edit `.github/skills/work-planner/references/PLAN-FORMAT.md`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Patterns:** `.github/skills/work-planner/SKILL.md:81 - step 2a to replace`; `.github/skills/work-planner/SKILL.md:164 - the no-mutation-gate review line`
- **Decisions:**
  - Step 2a: ``2a. Run `node .github/skills/work-planner/scripts/mutation-check.mjs` before writing any file. Exit 0: copy its `mutation:` line into Current state and each phase Gate's mutation line and ask nothing. Exit 3: print its `warning:` line and ask one question: `continue without mutation (default)`, `exit to set up mutation`, or `record none`.`` Then sub-bullets: ``- continue without mutation (default): record the script's `mutation: skipped - <cause>` line.``; ``- exit to set up mutation: stop Plan mode with no file written and no commit; brief the cause and the fix (run the add-on's setup skill, install the add-on, or run `/agents-md`) and end with `Continue: run /work-planner <slug> in a fresh Conversation.` ``; ``- record none: run `mutation-check.mjs --record-none`, record `mutation: none`, and commit `mutation.workflow.json` with the Plan-mode commit.``; ``- non-interactive run: take `continue without mutation (default)` with no question and print the warning in the brief.``
  - Replace line 164 with: ``When the recorded mutation line is `mutation: none` or `mutation: skipped - <cause>` (a legacy `unsupported for` line counts as skipped), every `senior` and `main` card is also `Review: required - no mutation gate`, because review is then the only check on the code beyond the tests. The user confirms the flags with the tiers.``
  - PLAN-FORMAT Current state line: ``- mutation: none | skipped - <cause> | <A> (<stack>)``. PHASE-FORMAT Gate line: ``  - mutation: `none`, `skipped - <cause>`, or `<A> (<stack>)` (the line recorded by `mutation-check.mjs`; the Gate runs `mutation-run.mjs`)``; the Skeleton's Gate mutation line becomes ``  - mutation: `none` ``.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; delete `mutation-addon.mjs`; edit `pull-work/SKILL.md`
- **Done when:** `node --test --test-name-pattern="R17-2[1-3]|R17-10" ".github/tools/workflow-core/tests/acceptance/p09-s08.test.mjs" ".github/tools/workflow-core/tests/acceptance/p06-s03.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R17-21, R17-22, R17-23 (R17-10 keeps passing); 4 tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - mutation-run keeps exit 2 for survivors when the Gate line is unreadable

- **Kind:** fix
- **Goal:** a missing phase file or a phase file with no mutation Gate line stops `mutation-run.mjs` with exit 1, so exit 2 from a well-formed call always means survivors.
- **Depends on:** S06
- **Tier:** junior - two error paths move to the existing stop output
- **Review:** required - shared structure: exit codes the Gate acts on
- **Restores:** review - a phase file with no mutation Gate line exits 2, which `/pull-work` reads as survivors and routes to Triage
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:40 - the current exit 2 error paths and the stop output helper`
- **Decisions:**
  - A missing phase file prints `Mutation stopped: No phase file <path>.` and a phase file with no mutation line prints `Mutation stopped: No mutation Gate line in <path>.`, both on stdout with exit 1, followed by `Continue: run /work-planner <slug> in a fresh Conversation.`
  - Wrong arguments keep the usage line on stderr with exit 2 (locked R127-06).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any other output
- **Done when:** the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S10 - mutation-run revert handles submodules and keeps ignored files

- **Kind:** build
- **Goal:** reverting a gate run's changes works inside a submodule and never deletes a file that was ignored before the run.
- **Depends on:** S09
- **Tier:** senior - destructive git revert
- **Review:** required - test literal in product code
- **Scenarios:**
  - R126-15: Given a clean submodule `vendor/lib` and a gate script that creates `vendor/lib/out.txt`, when `mutation-run.mjs` runs, then exit 1, the first line is `Mutation stopped: gate script broke the Mutation Contract - run changed the working tree`, `vendor/lib/out.txt` is gone, `vendor/lib` is still in the index, and `git status --porcelain` is empty (failure).
  - R126-16: Given `.gitignore` with an uncommitted added line `.env`, an ignored file `.env`, and a gate script that rewrites `.gitignore` without that line, when `mutation-run.mjs` runs, then exit 1 with the same first line and `.env` still exists with the same bytes (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s10.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:98 - inHead, removeNew, and the revert order`
- **Decisions:**
  - A path counts as in HEAD when `git ls-tree HEAD -- <path>` lists it, so a submodule is never removed from the index.
  - A changed submodule that was clean before the run is reverted by the same revert applied inside the submodule folder with an empty before list.
  - Before the run, record ignored paths with `git status --porcelain -z --ignored=matching --untracked-files=all`; never delete a recorded ignored path or a file inside a recorded ignored folder.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; run `git clean`, `git reset`, or `git stash`; touch paths listed before the run
- **Done when:** `node --test --test-name-pattern="R126-1[56]" ".github/tools/workflow-core/tests/acceptance/p09-s10.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R126-15, R126-16; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S11 - mutation-run revert survives a staged nested repository

- **Kind:** build
- **Goal:** a gate run that stages a nested repository still ends in the contract-breach stop, with the run's files reverted and a nested repository that existed before the run left on disk.
- **Depends on:** S10
- **Tier:** senior - destructive git revert
- **Review:** required - test literal in product code
- **Scenarios:**
  - R126-17: Given an untracked folder `nested/` that is its own repository with one commit, and a gate script that runs `git add -A` and creates `zz-junk.txt`, when `mutation-run.mjs` runs, then exit 1, the first line is `Mutation stopped: gate script broke the Mutation Contract - run changed the working tree`, `zz-junk.txt` is gone, `nested/` keeps its files, and `git status --porcelain` lists only `?? nested/` (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s11.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:135 - removeNew; a staged nested repository is listed without a trailing slash and rmSync throws ERR_FS_EISDIR`
- **Decisions:**
  - A new path that is a directory on disk is unstaged; it is never deleted when the before list holds `<path>/` or any path under it.
  - A directory the run itself created and staged is deleted.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; run `git clean`, `git reset`, or `git stash`; touch paths listed before the run
- **Done when:** `node --test --test-name-pattern="R126-17" ".github/tools/workflow-core/tests/acceptance/p09-s11.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R126-17; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S12 - mutation-run revert restores a submodule's commit

- **Kind:** build
- **Goal:** a gate run that moves the checked-out commit of a clean submodule leaves the working tree clean after the stop.
- **Depends on:** S11
- **Tier:** senior - destructive git revert
- **Review:** required - test literal in product code
- **Scenarios:**
  - R126-18: Given a clean submodule `vendor/lib` with two commits, checked out at the second, and a gate script that checks out `HEAD~1` inside it, when `mutation-run.mjs` runs, then exit 1 with the same first line, `vendor/lib` is back at the second commit, and `git status --porcelain` is empty (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s12.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:150 - the checkout loop resets only the parent's index entry for a submodule`
- **Decisions:**
  - The before snapshot records each checked-out submodule's commit.
  - A submodule that was clean before the run and now has another commit is checked out at the recorded commit with `git checkout --detach`, so no branch is moved and no commit is lost.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; run `git clean`, `git reset`, or `git stash`; touch paths listed before the run
- **Done when:** `node --test --test-name-pattern="R126-18" ".github/tools/workflow-core/tests/acceptance/p09-s12.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R126-18; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S13 - mutation-run revert keeps a nested repository staged before the run

- **Kind:** build
- **Goal:** a gate run that unstages a nested repository staged before the run leaves that repository and its commits on disk.
- **Depends on:** S12
- **Tier:** senior - destructive git revert
- **Review:** required - test literal in product code
- **Scenarios:**
  - R126-19: Given a folder `lib/` that is its own repository with one commit, staged in the parent before the run, and a gate script that runs `git rm --cached -f lib`, when `mutation-run.mjs` runs, then exit 1, the first line is `Mutation stopped: gate script broke the Mutation Contract - run changed the working tree`, and `lib/` keeps its files and its commit (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s13.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:140 - removeNew; the before list holds a staged nested repository as <path> and the later status lists it as <path>/`
- **Decisions:**
  - A directory listed before the run is the same path with or without a trailing slash, and is never deleted.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; run `git clean`, `git reset`, or `git stash`; touch paths listed before the run
- **Done when:** `node --test --test-name-pattern="R126-19" ".github/tools/workflow-core/tests/acceptance/p09-s13.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R126-19; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S14 - mutation-run reverts a clean submodule the parent already listed

- **Kind:** build
- **Goal:** a gate run that commits inside a submodule with a clean working tree is stopped and reverted, even when the parent listed the submodule before the run.
- **Depends on:** S13
- **Tier:** senior - destructive git revert
- **Review:** required - test literal in product code
- **Scenarios:**
  - R126-20: Given a submodule `sm` with a clean working tree, checked out one commit ahead of the parent's recorded commit, and a gate script that makes a commit inside `sm` and exits 0 with a valid result, when `mutation-run.mjs` runs, then exit 1, the first line is `Mutation stopped: gate script broke the Mutation Contract - run changed the working tree`, `sm` is back at the commit it was at before the run, and `git status --porcelain` is the same as before the run (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s14.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:170 - added() drops every path listed before the run, so revertSub is never reached for such a submodule`
- **Decisions:**
  - Every submodule that was clean inside before the run is compared with its recorded commit, whether or not the parent listed it.
  - The restore uses `git checkout --detach`, and the parent's index entry for an already-listed submodule is not changed.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; run `git clean`, `git reset`, or `git stash`
- **Done when:** `node --test --test-name-pattern="R126-20" ".github/tools/workflow-core/tests/acceptance/p09-s14.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R126-20; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S15 - mutation-run reverts changes inside a listed submodule that kept its commit

- **Kind:** build
- **Goal:** a gate run that changes files inside a clean submodule the parent already listed, without moving its commit, is stopped and those changes are reverted.
- **Depends on:** S14
- **Tier:** senior - destructive git revert
- **Review:** required - test literal in product code; destructive work: reverts files after a gate run; no mutation gate
- **Scenarios:**
  - R126-21: Given a submodule `sm` with a clean working tree, checked out one commit ahead of the parent's recorded commit (the parent lists ` M sm`), and a gate script that writes the untracked file `sm/out.tmp` and changes the tracked file `sm/lib.mjs` without committing, then exits 0 with a valid result, when `mutation-run.mjs` runs, then exit 1, the first line is `Mutation stopped: gate script broke the Mutation Contract - run changed the working tree`, `sm/out.tmp` is gone, `sm/lib.mjs` has its content from before the run, `sm` is at the commit it was at before the run, and `git status --porcelain` is the same as before the run (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s15.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:176 - revertListedSubs compares only the submodule's commit, never its inside status; added() drops the listed path, so inside changes are neither reverted nor counted`
- **Decisions:**
  - Every submodule that was clean inside before the run is checked for inside changes after the run, whether or not the parent listed it. Its tracked files go back to their pre-run content and its new untracked files are deleted, the same way `revertSub` handles a submodule the parent did not list.
  - Any such inside change makes the run count as `run changed the working tree`.
  - Files ignored inside the submodule before the run stay on disk.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; run `git clean`, `git reset`, or `git stash`
- **Done when:** `node --test --test-name-pattern="R126-21" ".github/tools/workflow-core/tests/acceptance/p09-s15.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R126-21; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
