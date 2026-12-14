# P28 - Scoped fix-Card suites, TAP reporting, no idle peeks, mixed-file rule

- **Outcome:** mutation and review fix Cards carry a `Done when` that runs only their scoped suites, built by one script from the phase `Gate` suite line; every materialized `node --test` `Done when` reports TAP; a failing `Gate` pass names the fix commits since the previous pass; engineers report `Exit code: not read` instead of guessing and never run the mutation tool; `/pull-work` ends its turn while background work runs; and `/work-planner` keeps unit-tested logic apart from CLI and I/O shells while mutation is active.
- **Covers:** R150, R151, R152, R153 (engineers never run the mutation tool), R154, R164, R128 (scoped `Done when`), Q-one-full-suite, Q-zero-idle-peeks, Q-engine-only-in-gate
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; tests run from the Project Repo root and read the real repository through `C/support/harness.mjs` (`repoRoot`, `read`, `lines`, `files`, `tempRepo`).
  - Tests read skill and agent text only through stable markers (paths, commands, labels, line starts, exact templates), never whole sentences.
  - New production logic that a unit suite imports lives in a file that reads no argv or environment, touches no file, network, or process, writes no stdout or stderr, and sets no exit status; its CLI shell is a separate file covered by acceptance tests (R164).
  - `.github/` tests and fixtures never spell a mutation tool name; synthetic add-ons use names such as `fake-mut`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R150-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R154 and Q-zero-idle-peeks: 0 tool calls about running background work is a run-time count read from Conversation Logs; it shows through the `## Background Work` markers in `/pull-work` (R154-01).
  - Q-one-full-suite's observational count (about 3 full-suite runs on a P26-sized Phase) is read from Conversation Logs; the rule shows through the `- Full suite once:` marker (Q-one-full-suite) and the scoped `Done when` scripts (R150-01 to R150-06).
  - R152: whether an engineer actually waited for a completed run before reporting an exit code is run-time behavior; it shows through the `- **Long runs:**` and `Exit code: not read` markers (R152-06), and `/pull-work`'s own rerun decides the Card (R152-05).
  - R164: mixed-file detection is by judgment with no detector script; it shows through the rule, warning, and split Card markers in `/work-planner` (R164-01 to R164-03).
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-28.md R150-01 R150-02 R150-03 R150-04 R152-01 R152-02 R152-03 R152-04 R150-05 R150-06 R153-01 R151-01 R151-02 R151-03 R151-04 R150-07 Q-one-full-suite R151-05 R152-05 R154-01 R152-06 R153-02 Q-engine-only-in-gate R164-01 R164-02 R164-03 R152-07 R150-08 R152-08 R150-09 R152-09 R150-10 R150-11 R150-12 R152-10 R152-11 R151-06 R152-12 R152-13 R152-14 R150-13 R150-14 R150-15 R152-15 R152-16 R152-17 R152-18 R150-16 R152-19 R152-20 R150-17 R152-21 R150-18 R98-11 R128-16`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Retire the full-suite `Done when` assertion of locked R128-02

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Locked `[R128-02]` no longer requires a mutation fix Card's `Done when` to hold the phase `Gate` suite command, because R150 replaces it with the scoped unit-suite command (asserted by S03's R150-05); its `Do not` assertions stay.
- **Depends on:** none
- **Tier:** main - test-fix diff written at Phase Review; never dispatched
- **Restores:** R128-02 - R150 makes the mutation fix Card's `Done when` run only the gate result's `unitSuites`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s01.test.mjs`
- **Files:** none
- **Decisions:**
  - In `p10-s01.test.mjs`, test `[R128-02]`: delete the `doneLine` lookup and its `assert.ok` (the "Done when must hold Gate suite command" assertion); rename the title to `[R128-02] mutation-round open sets S03 Do not to mutation.workflow.json and Oracle`; keep both `doNotLine` assertions and every other line of the file byte-identical.
- **Do not:** change any other test, fixture, or file
- **Done when:** `node --test --test-name-pattern="R128-02" ".github/tools/workflow-core/tests/acceptance/p10-s01.test.mjs"` exits 0 with 1 target test
- **Stop and report if:** another locked test asserts the full-suite `Done when` of a mutation fix Card

## S02 - `done-when.mjs` scopes fix-Card suites and forces TAP

- **Kind:** build
- **Goal:** One script prints the scoped `Done when` for a mutation fix Card (the gate result's `unitSuites`) or a review fix Card (the `Plan`'s `Oracle` paths plus the Card's unit suites) from the phase `Gate` suite line, and normalizes any `node --test` command to TAP as its only reporter.
- **Depends on:** none
- **Tier:** senior - creates the scoping and materializing contract S03, S05, and S07 build on
- **Scenarios:**
  - R150-01: Given a temp repo whose `.workflow/plans/calc/phase-05.md` Gate holds `` - suite: `node --test --test-reporter=tap "tests/**/*.test.mjs" ".github/tools/*/tests/**/*.test.mjs"` ``, when `done-when.mjs mutation calc P05 tests/unit/total.test.mjs` runs, then it exits 0 and stdout is exactly `node --test --test-reporter=tap tests/unit/total.test.mjs` plus a line feed.
  - R150-02: Given that phase file, `calc`'s `plan.md` with `` - Oracle: `tests/acceptance/` ``, a directory `tests/acceptance/`, and a `ledger` plan with `` - Oracle: `tests/ledger/` ``, when `done-when.mjs review calc P05 tests/unit/parser.test.mjs` runs, then stdout is exactly `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/acceptance/**/*.test.mjs" tests/unit/parser.test.mjs` and contains no `ledger`.
  - R150-03: Given a Gate suite `` `dotnet test Calc.sln` `` and Oracle `` `tests/Acceptance` ``, when `done-when.mjs mutation calc P05 tests/Unit/Unit.csproj` and `done-when.mjs review calc P05 tests/Unit/Unit.csproj` run, then stdouts are exactly `dotnet test tests/Unit/Unit.csproj` and `dotnet test tests/Acceptance tests/Unit/Unit.csproj`.
  - R150-04: Given a phase file with no Gate `suite` line, when `done-when.mjs mutation calc P05 tests/unit/a.test.mjs` runs, then it exits 3 and stdout is exactly `done-when: no Gate suite line in .workflow/plans/calc/phase-05.md`; given `done-when.mjs mutation calc P05` (no path) or `done-when.mjs other`, then it exits 2 and stderr is the usage line (failure).
  - R152-01: Given `done-when.mjs tap "node --test tests/unit/total.test.mjs"`, then stdout is exactly `node --test --test-reporter=tap tests/unit/total.test.mjs`.
  - R152-02: Given `done-when.mjs tap "node --test --test-reporter=spec --test-reporter-destination=stdout tests/unit/a.test.mjs"` and `done-when.mjs tap "node --test --test-reporter spec tests/unit/a.test.mjs"`, then each stdout is exactly `node --test --test-reporter=tap tests/unit/a.test.mjs`.
  - R152-03: Given `done-when.mjs tap "dotnet test Calc.sln"`, then stdout is exactly `dotnet test Calc.sln` (no reporter flag added).
  - R152-04: Given `done-when.mjs tap "node --test --test-reporter=tap a.test.mjs && node --test b.test.mjs"`, then stdout is exactly `node --test --test-reporter=tap a.test.mjs && node --test --test-reporter=tap b.test.mjs`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s02.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/gate-core.mjs`; create `tests/unit/gate-core.test.mjs`; create `.github/skills/pull-work/scripts/done-when.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/review-round.mjs:79 - direct-run guard and exit handling for the CLI shell`; `.github/skills/pull-work/scripts/mutation-round.mjs:111 - gateValue() reading a phase Gate line`; `tests/unit/review-round.test.mjs:1 - unit test shape for pure functions`
- **Decisions:**
  - `gate-core.mjs` (pure, no imports of `node:fs`, `node:child_process`, or `process`) exports: `tokenize(command)` -> `[{ text, quoted }]` (split on whitespace outside double quotes; quotes removed from `text`); `scopeCommand(suite, paths, { review = false, isDir = () => false } = {})` -> string; `withTap(command)` -> string.
  - `scopeCommand`: prefix = token 0 plus each following token until the first path-like token; a token is path-like when `quoted`, or it does not start with `-` and contains `/`, `\`, `*`, or `.`. Node runner = token 0 is `node` or `node.exe` (basename) and the prefix holds `--test`. For the Node runner, each path for which `isDir(path)` is true or which ends in `/` becomes `<path without trailing slash>/**/*.test.mjs`; other runners pass paths unchanged. `review` and Node runner -> `--test-skip-pattern="{regression-exclude}"` follows the prefix. Paths keep input order, duplicates dropped. Each path is printed bare when it matches `^[A-Za-z0-9._/@+-]+$`, else in double quotes. Result = prefix, optional skip option, paths, joined by single spaces.
  - `withTap`: split on ` && ` outside double quotes; in each segment that is a Node runner, remove `--test-reporter=<v>`, `--test-reporter <v>`, `--test-reporter-destination=<v>`, and `--test-reporter-destination <v>`, then insert `--test-reporter=tap` right after `--test`; other segments are unchanged; rejoin with ` && `, keeping each kept token's original text (with its quotes).
  - `done-when.mjs` CLI: `mutation <slug> <PNN> <path>...` (at least 1 path), `review <slug> <PNN> [<path>...]`, `tap <command>` (exactly 1 argument). Slug matches `^[a-z0-9][a-z0-9-]*$`, PNN `^P\d{2,}$`. Bad usage -> exit 2, stderr `usage: node done-when.mjs <mutation|review> <slug> <PNN> [<path>...] | tap <command>`. Phase file `.workflow/plans/<slug>/phase-<NN>.md`; the suite is the backticked value of its `  - suite:` line. Missing phase file or suite line -> exit 3, stdout `done-when: no Gate suite line in <phase file>`. `review` reads the `Oracle` entries from `.workflow/plans/<slug>/plan.md`'s `- Oracle:` line (backticked values, else comma-split) and puts them before the given paths; `isDir` = `statSync(p).isDirectory()` (false on error). Exit 0 prints the one line.
  - `tests/unit/gate-core.test.mjs` unit-tests `tokenize`, `scopeCommand`, and `withTap`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `mutation-round.mjs` or any skill text; add dependencies
- **Done when:** `node --test --test-name-pattern="R150-0[1-4]|R152-0[1-4]" ".github/tools/workflow-core/tests/acceptance/p28-s02.test.mjs"` exits 0 with 8 target tests, `node --test tests/unit/gate-core.test.mjs` exits 0, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - Mutation fix Cards run only the gate result's unit suites

- **Kind:** build
- **Goal:** Every mutation fix Card that `mutation-round.mjs` writes has a `Done when` that runs only its unit suites through the phase `Gate` runner, and a `Do not` that forbids running the mutation tool.
- **Depends on:** S02
- **Tier:** junior - two template lines in an existing card builder, calling S02's pure function
- **Scenarios:**
  - R150-05: Given the `fake-mut` fixture of `p10-s01.test.mjs` with the phase Gate suite `` `node --test --test-reporter=tap "tests/**/*.test.mjs" ".github/tools/*/tests/**/*.test.mjs"` `` and a gate script exiting `2` with `unitSuites: ["tests/unit/total.test.mjs"]`, when `mutation-round.mjs open demo P01` runs, then the new Card's line is exactly ``- **Done when:** `node --test --test-reporter=tap tests/unit/total.test.mjs` exits 0`` and does not equal the Gate suite.
  - R150-06: Given that round 1 Card, when `mutation-round.mjs fail demo P01 --reason "stopped"` opens round 2, then round 2's `Done when` line is the same scoped line.
  - R153-01: Given the round 1 and round 2 Cards above, when their `- **Do not:**` lines are read, then each contains `run the mutation gate or any mutation tool; /pull-work reruns it`, `mutation.workflow.json`, and the Oracle path.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round.mjs:183 - buildCard() template lines`
- **Decisions:**
  - Import `scopeCommand` from `./gate-core.mjs`. In `buildCard`, the `Done when` line is ``- **Done when:** `${scopeCommand(suite.replace(/`/g, '').trim(), unitSuites)}` exits 0`` (mutation scope: no `review`, no `isDir`).
  - The `Do not` line becomes ``- **Do not:** edit production code, `<oracle>`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit``.
  - Change no other line, exit code, or verb.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `gate-core.mjs` or any other file; add dependencies
- **Done when:** `node --test --test-name-pattern="R150-0[56]|R153-01" ".github/tools/workflow-core/tests/acceptance/p28-s03.test.mjs"` exits 0 with 3 target tests, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - `fix-commits.mjs` names the fix commits since the previous Gate pass

- **Kind:** build
- **Goal:** One read-only script prints `Fix commit: <sha7> <subject>` for every `fix(<slug>):` commit made since the previous `Gate` pass of the Phase, oldest first, and nothing when there is none.
- **Depends on:** none
- **Tier:** senior - creates the Gate-pass boundary rule from commit subjects
- **Scenarios:**
  - R151-01: Given a temp repo with commits `docs(calc): start P04`, `feat(calc): totals`, `docs(calc): plan P04 review round 1`, `fix(calc): quote parser path`, `fix(calc): guard empty total`, when `fix-commits.mjs calc P04` runs, then it exits 0 and stdout is exactly `Fix commit: <sha7 a> fix(calc): quote parser path` then `Fix commit: <sha7 b> fix(calc): guard empty total`, with each sha7 from `git rev-parse --short=7`.
  - R151-02: Given commits `docs(calc): start P04`, `feat(calc): totals`, `feat(calc): report`, when it runs, then it exits 0 with empty stdout.
  - R151-03: Given commits `docs(calc): start P04`, `fix(calc): old fix`, `docs(calc): triage P04`, `fix(ledger): other product`, `fix(calc): new fix`, when it runs, then stdout is exactly one line, `Fix commit: <sha7> fix(calc): new fix`; and a `docs(calc): plan P03 review round 1` boundary for another Phase does not reset P04's range.
  - R151-04: Given `fix-commits.mjs calc` or `fix-commits.mjs calc 4`, then it exits 2 and stderr is `usage: node fix-commits.mjs <slug> <PNN>`; after any run, `git status --porcelain` and `git rev-parse HEAD` are unchanged (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s04.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/fix-commits-core.mjs`; create `tests/unit/fix-commits-core.test.mjs`; create `.github/skills/pull-work/scripts/fix-commits.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/review-round.mjs:79 - direct-run guard and exit handling`; `tests/unit/review-round.test.mjs:1 - unit test shape for pure functions`
- **Decisions:**
  - `fix-commits-core.mjs` (pure) exports `selectFixCommits(commits, slug, phase)`; `commits` = `[{ sha, subject }]` oldest first; returns line strings. Boundary = the last commit whose subject matches `^docs\(<slug>\): (start <PNN>|plan <PNN> review round \d+|triage <PNN>)$` (slug and PNN regex-escaped). No boundary -> `[]`. Result = every later commit whose subject starts `fix(<slug>): `, as `Fix commit: <sha first 7> <subject>`.
  - `fix-commits.mjs` CLI: exactly `<slug> <PNN>` (slug `^[a-z0-9][a-z0-9-]*$`, PNN `^P\d{2,}$`), else exit 2 with the usage line on stderr. It runs only `git log --reverse --format=%H%x1f%s HEAD` (no shell), prints each line, exits 0; a git failure -> exit 1, stderr `fix-commits: <message>`.
  - `tests/unit/fix-commits-core.test.mjs` unit-tests `selectFixCommits`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any skill text or other script; write any file or ref; add dependencies
- **Done when:** `node --test --test-name-pattern="R151-0[1-4]" ".github/tools/workflow-core/tests/acceptance/p28-s04.test.mjs"` exits 0 with 4 target tests, `node --test tests/unit/fix-commits-core.test.mjs` exits 0, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - `/pull-work` runs scoped fix suites, one full suite per Gate pass, and no idle peeks

- **Kind:** build
- **Goal:** `/pull-work`'s text materializes every `Done when` through `done-when.mjs tap`, gives review fix Cards the scoped `Done when`, runs the full suite once per `Gate` pass, prints `Fix commit:` lines on a failing pass, and ends its turn while background work runs.
- **Depends on:** S08
- **Tier:** junior - text edits to one skill following its existing bullet and table patterns
- **Scenarios:**
  - R150-07: Given `.github/skills/pull-work/SKILL.md`, when its `## Review` line starting `  - Exit 0: write one \`fix\` Card` is read, then it contains `node .github/skills/pull-work/scripts/done-when.mjs review <slug> <PNN>` and does not contain `the full suite carrying`.
  - Q-one-full-suite: Given the same file, when its `## Gate` section is read, then one line starts `- Full suite once:` and contains `exactly once per Gate pass` and `Done when`.
  - R151-05: Given the same file, then `## Gate` has a line starting `- Fix commits:` containing `node .github/skills/pull-work/scripts/fix-commits.mjs <slug> <PNN>` and `Fix commit:`; `## Triage` contains `Fix commit:`; and the `## Commits` table has a row whose message cell is `` `docs(<slug>): triage PNN` ``.
  - R152-05: Given the same file, then `## Dispatch` step `3.` contains `node .github/skills/pull-work/scripts/done-when.mjs tap`, step `5.` contains `Exit code: not read`, and the `## Mutation Fix Rounds` `- Exit 3:` line contains `done-when.mjs tap`.
  - R154-01: Given the same file, then a `## Background Work` section exists before `## Brief` and holds lines starting `- End the turn:`, `- On a completion notice:`, and `- Foreground:`; the `- End the turn:` line contains `status, diff, file, or output reads` and `completion notice`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s05.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:67 - Dispatch step 3`; `.github/skills/pull-work/SKILL.md:52 - Commits table row`; `.github/skills/pull-work/SKILL.md:159 - review fix Card line`
- **Decisions:**
  - Dispatch step 3 becomes: `3. Materialize the \`Done when\` command (PHASE-FORMAT), pass each command through \`node .github/skills/pull-work/scripts/done-when.mjs tap "<command>"\` and send its output, and set the slice \`in progress\`.`
  - Append to Dispatch step 5: ` This rerun decides the result; an engineer's reported exit code, or \`Exit code: not read\`, never counts as a pass.`
  - In the review fix Card line (line 159), replace `the full suite carrying \`{regression-exclude}\` as \`Done when\`` with `as \`Done when\` the line printed by \`node .github/skills/pull-work/scripts/done-when.mjs review <slug> <PNN> <each unit-suite path in Files>\``.
  - After the Gate's last paragraph (`Pass sets ...`), add two bullets: `- Full suite once: step 1 runs the phase \`Gate\` \`suite\` command exactly once per Gate pass; no fix Card's \`Done when\` and no check after a fix Card runs it, and cross-\`Product\` breakage from a scoped fix surfaces here.` and `- Fix commits: when any step fails, run \`node .github/skills/pull-work/scripts/fix-commits.mjs <slug> <PNN>\` and print its \`Fix commit:\` lines in the Brief before the Triage outcome.`
  - In `## Mutation Fix Rounds` `- Exit 3:`, change `run its \`Done when\`` to `run its \`Done when\` materialized through \`done-when.mjs tap\``.
  - Commits table: remove `gate or review routed to triage, ` from the shared row's first cell, leaving `Fixture Repair failed, review routed to triage, slice blocked, phase completed`, and add the row `| gate routed to triage | none | \`docs(<slug>): triage PNN\` |` right after it.
  - `## Triage`: append to the `Group findings ...` paragraph's first sentence: ` A finding a \`Fix commit:\` line can explain joins that fix's root cause.`
  - Add before `## Brief`: `## Background Work`, a blank line, then `- End the turn: after starting background work (subagent dispatches, background \`Done when\` or \`Gate\` commands, parallel \`Review Lens\` batches), end the turn; make no tool call about that work (status, diff, file, or output reads) until its completion notice arrives.`, `- On a completion notice: process that result; when other background work still runs and nothing else can proceed, end the turn again.`, `- Foreground: a dispatch the Harness runs to completion before returning is unchanged.`
  - Keep every other marker a locked test reads.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file
- **Done when:** `node --test --test-name-pattern="R150-07|Q-one-full-suite|R151-05|R152-05|R154-01" ".github/tools/workflow-core/tests/acceptance/p28-s05.test.mjs"` exits 0 with 5 target tests, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - Engineers wait for completed runs and never run the mutation tool

- **Kind:** build
- **Goal:** `junior-engineer` and `senior-engineer` carry the long-run, exit-code, and no-mutation-tool rules as stable markers.
- **Depends on:** none
- **Tier:** junior - identical text edits to two agent files
- **Scenarios:**
  - R152-06: Given `.github/agents/junior-engineer.agent.md` and `.github/agents/senior-engineer.agent.md`, when each is read, then one line starts `- **Long runs:**` and contains `timeout above`, `completion notice`, `never poll`, and `does not grant`, and the `Report:` list has a line containing `` `Exit code: <n>` `` and `` `Exit code: not read` ``.
  - R153-02: Given the same two files, then each contains a line starting `- **Mutation:**` that contains `run the mutation gate or any mutation tool; /pull-work reruns it`.
  - Q-engine-only-in-gate: Given the same two files, then neither contains `mutation-run.mjs`, `mutation-round.mjs`, or `mutation-gate.mjs`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s06.test.mjs`
- **Files:** edit `.github/agents/junior-engineer.agent.md`; edit `.github/agents/senior-engineer.agent.md`
- **Patterns:** `.github/agents/senior-engineer.agent.md:26 - - **May choose:** bullet style`; `.github/agents/senior-engineer.agent.md:34 - Report list item`
- **Decisions:**
  - In each file, after the numbered steps' block of `- **...:**` bullets (after `- **Stops when:**` in `senior-engineer`; after the last numbered step in `junior-engineer`), add: `- **Long runs:** run \`Done when\` with a timeout above the suite's expected length, or start it in the background and wait for the Harness's completion notice; never poll its output for summary lines, and never call a tool this agent definition does not grant.` and `- **Mutation:** do not run the mutation gate or any mutation tool; /pull-work reruns it.`
  - Replace the Report item `- the last \`Done when\` result (exit code and summary line)` with `- the last \`Done when\` result: \`Exit code: <n>\` and its summary line from a completed run you read, otherwise \`Exit code: not read\``.
  - Change no other line.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file
- **Done when:** `node --test --test-name-pattern="R152-06|R153-02|Q-engine-only-in-gate" ".github/tools/workflow-core/tests/acceptance/p28-s06.test.mjs"` exits 0 with 3 target tests, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - `/work-planner` keeps logic apart from shells and materializes TAP

- **Kind:** build
- **Goal:** `/work-planner` carries R164's mixed-file rule, warning, and split Card, materializes setup `Done when` through `done-when.mjs tap`, and `PHASE-FORMAT.md` documents the scoped and TAP materializing rules.
- **Depends on:** none
- **Tier:** junior - text edits to one skill and its format reference
- **Scenarios:**
  - R164-01: Given `.github/skills/work-planner/SKILL.md`, when its `## Slicing` section is read, then one line starts `- Mixed files:` and contains, verbatim, `A production file is mixed when it holds logic that a unit suite imports and also does any of: read the command line or environment, read or write files or the network, start processes, write to standard output or error, or set the process exit status.`
  - R164-02: Given the same file, then the `### Plan` section has a line starting `4a. Mixed-file check:` containing `warning: mixed file <path> - unit-tested logic and CLI or I/O in one file; S<NN> splits it first`, `## SNN - Split <path> into logic and shell`, `<base>-core.mjs`, and `ahead of every Card that edits`.
  - R164-03: Given the same `- Mixed files:` and `4a.` lines, then each contains `mutation: <A> (<stack>)` and the `4a.` line contains `no detector script` (failure boundary: with `mutation: none` or `skipped` no warning and no split Card).
  - R152-07: Given the same file, then the `### Setup Build` `- Dispatch:` line contains `node .github/skills/pull-work/scripts/done-when.mjs tap`.
  - R150-08: Given `.github/skills/work-planner/references/PHASE-FORMAT.md`, then `## Materializing Done When` contains `done-when.mjs tap`, `done-when.mjs mutation`, and `done-when.mjs review`, and `## Mutation Fix Card` contains `run the mutation gate or any mutation tool; /pull-work reruns it`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s07.test.mjs`
- **Files:** edit `.github/skills/work-planner/SKILL.md`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Patterns:** `.github/skills/work-planner/SKILL.md:161 - Slicing bullet style`; `.github/skills/work-planner/SKILL.md:90 - Plan step 4`; `.github/skills/work-planner/SKILL.md:116 - Setup Build Dispatch bullet`
- **Decisions:**
  - `## Slicing`, after the `Pin every decision` bullet: `- Mixed files: only when the recorded line is \`mutation: <A> (<stack>)\`. "A production file is mixed when it holds logic that a unit suite imports and also does any of: read the command line or environment, read or write files or the network, start processes, write to standard output or error, or set the process exit status." A \`build\` Card that creates production code with both kinds of work puts the unit-tested logic and the CLI or I/O shell in separate files in its \`Files\`: the logic file does none of those actions and is covered by unit suites; the shell is covered by acceptance tests.`
  - `### Plan`, after step 4: `4a. Mixed-file check: only when the recorded line is \`mutation: <A> (<stack>)\`; with \`mutation: none\` or \`skipped\` skip it. For each file a Card would edit that is mixed (judgment against the Slicing rule; no detector script runs), print \`warning: mixed file <path> - unit-tested logic and CLI or I/O in one file; S<NN> splits it first\` and add one split Card \`## SNN - Split <path> into logic and shell\` (\`Kind: setup\`, \`Tier: senior\`; \`Files\`: the mixed file, a new logic file \`<base>-core.mjs\` beside it, and their unit suites; \`Done when\`: the file's existing unit and acceptance suites, passing unchanged) ahead of every Card that edits that file or its unit suites in the slice table.`
  - `### Setup Build` `- Dispatch:` line: replace `verbatim with its materialized \`Done when\` command` with `verbatim with its materialized \`Done when\` command passed through \`node .github/skills/pull-work/scripts/done-when.mjs tap "<command>"\``.
  - `PHASE-FORMAT.md` `## Materializing Done When`: append the paragraph `Every materialized command passes through \`node .github/skills/pull-work/scripts/done-when.mjs tap "<command>"\`, so a \`node --test\` command reports TAP only. A mutation fix Card's \`Done when\` is \`done-when.mjs mutation <slug> <PNN> <unitSuites...>\` and a review fix Card's is \`done-when.mjs review <slug> <PNN> <unit suites in Files>\`; neither runs the phase \`Gate\` suite, which runs once per Gate pass.`
  - `PHASE-FORMAT.md` `## Mutation Fix Card`: append `Its \`Done when\` runs only the gate result's \`unitSuites\`, and its \`Do not\` holds \`run the mutation gate or any mutation tool; /pull-work reruns it\`.`
  - Keep every other marker a locked test reads.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file
- **Done when:** `node --test --test-name-pattern="R164-0[1-3]|R152-07|R150-08" ".github/tools/workflow-core/tests/acceptance/p28-s07.test.mjs"` exits 0 with 5 target tests, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - Retire the full-suite review `Done when` assertion of locked R122-04

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Locked `[R122-04]` no longer requires `/pull-work`'s `## Review` to use the full suite as the review fix Card's `Done when`, because R150 replaces it with the `done-when.mjs review` line (asserted by S05's R150-07); its other assertions stay.
- **Depends on:** none
- **Tier:** main - test-fix diff written at Phase Review; never dispatched
- **Restores:** R122-04 - R150 makes the review fix Card's `Done when` the scoped line printed by `done-when.mjs review <slug> <PNN>`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p08-s07.test.mjs`
- **Files:** none
- **Decisions:**
  - In `p08-s07.test.mjs`, test `[R122-04]`: replace the `assert.match` on `/full\s+suite.*Done when|Done when.*full\s+suite/is` with `assert.ok(reviewSection.includes('node .github/skills/pull-work/scripts/done-when.mjs review <slug> <PNN>'), ...)` and message `` `${PULL_WORK_SKILL} ## Review must use the done-when.mjs review line as Done when` ``; in the title replace `uses the full suite as Done when` with `uses the done-when.mjs review line as Done when`; keep every other line of the file byte-identical.
- **Do not:** change any other test, fixture, or file
- **Done when:** `node --test --test-name-pattern="R122-04" ".github/tools/workflow-core/tests/acceptance/p08-s07.test.mjs"` exits 0 with 1 target test after S05 lands
- **Stop and report if:** another locked test asserts the full-suite `Done when` of a review fix Card

## S09 - Kill P28 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `52ac613f27a8a162207f3a5c6a96c27cfa27903a`
- **Targets:**
  - `.github/skills/pull-work/scripts/fix-commits-core.mjs:3:StringLiteral` - `.github/skills/pull-work/scripts/fix-commits-core.mjs:3` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:11:Regex#3` - `.github/skills/pull-work/scripts/gate-core.mjs:11` Regex (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:22:MethodExpression` - `.github/skills/pull-work/scripts/gate-core.mjs:22` MethodExpression (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:32:OptionalChaining` - `.github/skills/pull-work/scripts/gate-core.mjs:32` OptionalChaining (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:33:ConditionalExpression#4` - `.github/skills/pull-work/scripts/gate-core.mjs:33` ConditionalExpression (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:36:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:36` ArrowFunction (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:40:Regex` - `.github/skills/pull-work/scripts/gate-core.mjs:40` Regex (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:52:Regex#2` - `.github/skills/pull-work/scripts/gate-core.mjs:52` Regex (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:52:Regex` - `.github/skills/pull-work/scripts/gate-core.mjs:52` Regex (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:52:Regex#3` - `.github/skills/pull-work/scripts/gate-core.mjs:52` Regex (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:53:MethodExpression` - `.github/skills/pull-work/scripts/gate-core.mjs:53` MethodExpression (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:65:ConditionalExpression#2` - `.github/skills/pull-work/scripts/gate-core.mjs:65` ConditionalExpression (survived)
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:36:ArrowFunction` - the default isDir result only reaches the ternary condition node && (path.endsWith('/') || isDir(path)), so undefined and false give the same output (216-input probe, 0 differences)
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:36:ArrowFunction` - the default isDir result is only used as a condition in path.endsWith('/') || isDir(path), so undefined and false give the same output
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; commit
- **Done when:** `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:36:ArrowFunction`
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 159 killed, 1 survived, 0 no coverage, score 99.4%
- **Rerun log:** `reports/mutation/stryker.log`

## S10 - Regression cases for S11

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R152-08, R150-09
- **Goal:** Add two cases for this finding: `mutation-round.mjs` builds the mutation fix Card's `Done when` differently from `done-when.mjs mutation` (no `--test-reporter=tap`, and the whole `suite:` line with backticks stripped instead of its backticked command). `[R152-08]`: with the `fake-mut` fixture, Gate suite line `` - suite: `node --test "tests/unit/*.test.mjs"` `` and `unitSuites` `["tests/unit/total.test.mjs"]`, `mutation-round.mjs open demo P01` writes the line ``- **Done when:** `node --test --test-reporter=tap tests/unit/total.test.mjs` exits 0``. `[R150-09]`: with Gate suite line `` - suite: `npm test`, excluding `Known failures` ``, the same command writes ``- **Done when:** `npm test tests/unit/total.test.mjs` exits 0``.
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s03.test.mjs`
- **Verdict:** approve

## S11 - Review round 1 fix: mutation fix Card `Done when` built apart from done-when.mjs

- **Kind:** fix
- **Goal:** `mutation-round.mjs` writes the same mutation fix Card `Done when` command that `done-when.mjs mutation` prints (R150, R152).
- **Depends on:** S10
- **Tier:** junior - one value read and one template line
- **Restores:** review - M1: the mutation fix Card `Done when` lacks `--test-reporter=tap` and takes trailing prose of the `suite:` line into the command
- **Pre-fix:** d23cecf7e7a29724a7b323fd9382381e1305505a
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/done-when.mjs:11 - SUITE_LINE takes only the backticked value`
- **Decisions:**
  - `buildCard` takes only the first backticked value of the phase `Gate` `  - suite:` line and builds `scopeCommand(withTap(<value>), unitSuites)`, importing `withTap` from `./gate-core.mjs`. This covers both callers of `buildCard` (the `open` and `fail` verbs).
  - A `suite` line with no backticked value is handled as a missing suite line is handled today.
  - Change no other line, exit code, or verb.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file
- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S12 - Regression cases for S13

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R152-09, R150-10, R150-11
- **Goal:** Add three cases for these findings: a spaced Node option value before `--test` ends the runner prefix, and `scopeCommand` ignores `&&` segments. `[R152-09]`: `done-when.mjs tap 'node --import ./register.mjs --test "tests/**/*.test.mjs"'` prints exactly `node --import ./register.mjs --test --test-reporter=tap "tests/**/*.test.mjs"`. `[R150-10]`: with Gate suite `` `node --import ./register.mjs --test "tests/**/*.test.mjs"` ``, `done-when.mjs mutation calc P05 tests/unit/a.test.mjs` prints exactly `node --import ./register.mjs --test --test-reporter=tap tests/unit/a.test.mjs`. `[R150-11]`: with Gate suite `` `dotnet build Calc.sln && dotnet test Calc.sln` ``, `done-when.mjs mutation calc P05 tests/Unit/Unit.csproj` prints exactly `dotnet build Calc.sln && dotnet test tests/Unit/Unit.csproj`.
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s02.test.mjs`
- **Verdict:** approve

## S13 - Review round 1 fix: runner prefix and `&&` chain detection

- **Kind:** fix
- **Goal:** `gate-core.mjs` recognizes a Node runner behind spaced options and scopes the test-running segment of a `&&` chain (R150, R152).
- **Depends on:** S12
- **Tier:** senior - changes the prefix rule every scoped command is built with
- **Restores:** review - M2, M3: `node --import ./register.mjs --test ...` gets no TAP and loses `--test` when scoped; `a build && a test` chain is scoped to the build segment and runs no test
- **Pre-fix:** d23cecf7e7a29724a7b323fd9382381e1305505a
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs:43 - segments() already splits on && outside double quotes`
- **Decisions:**
  - A value taken by a spaced Node option (`--import`, `--require`, `-r`, `--loader`, `--experimental-loader`, `--env-file`) is part of the runner prefix and never ends it before `--test`.
  - `scopeCommand` splits the suite on ` && ` outside double quotes. It scopes the last Node-runner segment, or the last segment when no segment is a Node runner. Other Node-runner segments are dropped; every other segment keeps its original text. Segments are rejoined with ` && `.
  - These supersede the prefix rule S02's `Decisions` pin.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; add dependencies
- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S14 - Regression cases for S15

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R150-12
- **Goal:** Add case `[R150-12]` for this finding: a path holding `$` is printed in double quotes, where the shell expands it. With Gate suite `` `node --test "tests/**/*.test.mjs"` ``, `done-when.mjs mutation calc P05 'tests/unit/users.$id.test.mjs'` prints exactly `node --test --test-reporter=tap 'tests/unit/users.$id.test.mjs'`.
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s02.test.mjs`
- **Verdict:** approve

## S15 - Review round 1 fix: live `$` and backticks in quoted paths

- **Kind:** fix
- **Goal:** A path holding `$` or a backtick reaches the test runner unchanged (R150).
- **Depends on:** S14, S13
- **Tier:** junior - one quoting expression and its unit cases
- **Restores:** review - M4: `scopeCommand` double-quotes a path holding `$`, so the shell expands it and the command targets a different file
- **Pre-fix:** d23cecf7e7a29724a7b323fd9382381e1305505a
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs - the BARE_PATH quoting line in scopeCommand`
- **Decisions:**
  - A path holding `$` or a backtick is printed in single quotes. Every other path that fails `BARE_PATH` keeps double quotes, which locked R150-02 asserts for the Oracle glob. A path that passes `BARE_PATH` stays bare.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file
- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S16 - Regression cases for S17

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R152-10, R152-11
- **Goal:** Add two cases for this finding: the template `done-when.mjs tap "<command>"` breaks on a `Done when` command that holds double quotes. `[R152-10]` (in `p28-s05.test.mjs`): `## Dispatch` step `3.` of `.github/skills/pull-work/SKILL.md` contains `done-when.mjs tap '<command>'` and not `done-when.mjs tap "<command>"`. `[R152-11]` (in `p28-s07.test.mjs`): the `### Setup Build` `- Dispatch:` line of `.github/skills/work-planner/SKILL.md` and `## Materializing Done When` of `.github/skills/work-planner/references/PHASE-FORMAT.md` each contain `done-when.mjs tap '<command>'` and not `done-when.mjs tap "<command>"`.
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s05.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p28-s07.test.mjs`
- **Verdict:** approve

## S17 - Review round 1 fix: `tap` template quoting in skill text

- **Kind:** fix
- **Goal:** The `done-when.mjs tap` template passes a command holding double quotes, `|`, or ` && ` as one argument (R152).
- **Depends on:** S16
- **Tier:** junior - the same quote change at three places
- **Restores:** review - M5: `done-when.mjs tap "<command>"` leaves `|` and ` && ` of a real `Done when` command unquoted in the shell
- **Pre-fix:** d23cecf7e7a29724a7b323fd9382381e1305505a
- **Files:** edit `.github/skills/pull-work/SKILL.md`; edit `.github/skills/work-planner/SKILL.md`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:68 - Dispatch step 3 template`
- **Decisions:**
  - Write the template as `done-when.mjs tap '<command>'` (single quotes) in Dispatch step 3, the `### Setup Build` `- Dispatch:` line, and `## Materializing Done When`. Keep the `done-when.mjs tap` markers. Change no other text.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file
- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S18 - Regression cases for S19

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R151-06
- **Goal:** Add case `[R151-06]` for this finding: a mid-Phase `docs(<slug>): start PNN` resets the Gate-pass boundary and drops earlier fix commits. With commits, oldest first, `docs(calc): start P04`, `docs(calc): plan P04 review round 1`, `fix(calc): a`, `docs(calc): block S12`, `test(calc): lock P04 acceptance tests`, `docs(calc): start P04`, `fix(calc): b`, `fix-commits.mjs calc P04` prints `Fix commit: <sha7> fix(calc): a` then `Fix commit: <sha7> fix(calc): b`.
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s04.test.mjs`
- **Verdict:** approve

## S19 - Review round 1 fix: Gate-pass boundary reset by a later `start`

- **Kind:** fix
- **Goal:** `fix-commits.mjs` lists every `fix(<slug>):` commit since the previous Gate pass, including those made before a mid-Phase re-review (R151).
- **Depends on:** S18
- **Tier:** junior - one boundary rule in a pure function and its unit cases
- **Restores:** review - M6: every `docs(<slug>): start PNN` is a boundary, so fix commits before a mid-Phase re-review are dropped
- **Pre-fix:** d23cecf7e7a29724a7b323fd9382381e1305505a
- **Files:** edit `.github/skills/pull-work/scripts/fix-commits-core.mjs`; edit `tests/unit/fix-commits-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/fix-commits-core.mjs:10 - the current boundary expression`
- **Decisions:**
  - The boundary is the last `docs(<slug>): plan <PNN> review round <n>` or `docs(<slug>): triage <PNN>` commit. Only when there is none, it is the first `docs(<slug>): start <PNN>` commit. A later `start <PNN>` never resets the range.
  - This supersedes the boundary rule S04's `Decisions` pin.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file
- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S20 - Kill P28 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `3eb75dc33228f736648962fd7172e34f230ec79f`
- **Targets:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:60:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:60` ArrowFunction (survived)
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:60:ArrowFunction` - isDir has one use, a ternary condition, so false and undefined pick the same branch (550-input probe, 0 differences)
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:60:ArrowFunction` - the default isDir returning undefined instead of false is equally falsy in its only use, the directory-expansion condition, so the scoped command is identical for every input
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; commit
- **Done when:** `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:60:ArrowFunction`
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 192 killed, 1 survived, 0 no coverage, score 99.5%
- **Rerun log:** `reports/mutation/stryker.log`

## S21 - Review stopped: adr-candidate

- **Kind:** fix
- **Diagnosis:** Review round 2 (range `d23cecf..da06760`) stopped on `adr-candidate`; no fix Card was opened and no retry ran. S15 prints a path holding `$` or a backtick in single quotes (locked R150-12), and S17 wraps the whole command in single quotes for `done-when.mjs tap` (locked R152-10, R152-11). No quote escape works in both Git Bash and PowerShell, and Windows PowerShell 5.1 also strips embedded double quotes. Neither the spec nor an ADR says which shells a materialized command or printed path must work in, or how a command reaches `tap`. The same decision settles both findings.
  - Options from the Phase Lead for M1: (a) per-shell escape rules in the three template copies; (b) a channel that skips the shell, such as `tap` reading stdin or a file, kept beside the locked literal; (c) pinning one shell for workflow commands. For M2: choose a target shell or a refusal (exit 3 stop line). Returning to double quotes would loosen locked R150-12.
  - After the decision: M1 is one Card on the three template files (regression ID R152-12); M2 is one `junior` Card on `gate-core.mjs` and `tests/unit/gate-core.test.mjs` (regression ID R150-13).
  - Merged: M1 - the `done-when.mjs tap '<command>'` template breaks on any command that holds a single quote, including S15's single-quoted paths and setup-Card `node -e "import('...')"` commands. Copies: `.github/skills/pull-work/SKILL.md` Dispatch step 3 (Exit 3 runs through it), `.github/skills/work-planner/SKILL.md:117`, `.github/skills/work-planner/references/PHASE-FORMAT.md:70`.
  - Merged: M2 - `quotePath` (`.github/skills/pull-work/scripts/gate-core.mjs:43`) does not escape its own quote character inside a path, so a path with an apostrophe and `$`, or with `"`, prints unbalanced quotes.

## S22 - Retire the `tap '<command>'` template and old usage assertions

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Locked `[R152-10]` and `[R152-11]` require the `done-when.mjs tap --card <slug> <PNN> <SNN>` template instead of `done-when.mjs tap '<command>'`, and locked `[R150-04]` requires the usage line that names `tap --card`, because a command passed as one quoted argument cannot be quoted for both POSIX sh and PowerShell (resolves S21 M1).
- **Depends on:** none
- **Tier:** main - test-fix diff written at Phase Review; never dispatched
- **Restores:** R150-04, R152-10, R152-11 - S21 M1: the `tap '<command>'` template breaks on a command holding a single quote
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s02.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p28-s05.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p28-s07.test.mjs`
- **Files:** none
- **Decisions:**
  - `p28-s02.test.mjs`: the `USAGE` constant becomes `'usage: node done-when.mjs <mutation|review> <slug> <PNN> [<path>...] | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"]\n'`.
  - `p28-s05.test.mjs` `[R152-10]`: title `Dispatch step 3 reads the Done when from the Card through done-when.mjs tap --card`; step 3 includes `done-when.mjs tap --card <slug> <PNN> <SNN>`, and includes neither `done-when.mjs tap '<command>'` nor `done-when.mjs tap "<command>"`.
  - `p28-s07.test.mjs` `[R152-11]`: title `work-planner Setup Build and PHASE-FORMAT read the Done when from the Card through done-when.mjs tap --card`; the same three checks on the `### Setup Build` `- Dispatch:` line and on `## Materializing Done When`.
  - Keep every other line of the three files byte-identical.
- **Do not:** change any other test, fixture, or file
- **Done when:** `node --test --test-name-pattern="R150-04|R152-10|R152-11" ".github/tools/workflow-core/tests/acceptance/p28-s02.test.mjs" ".github/tools/workflow-core/tests/acceptance/p28-s05.test.mjs" ".github/tools/workflow-core/tests/acceptance/p28-s07.test.mjs"` exits 0 with 3 target tests after S23 and S24 land
- **Stop and report if:** another locked test asserts `done-when.mjs tap '<command>'` or the old usage line

## S23 - `done-when.mjs tap --card` prints a Card's materialized `Done when`

- **Kind:** build
- **Goal:** `done-when.mjs tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"]` reads the Card's `Done when` commands from the phase file, fills or drops `{regression-exclude}`, applies TAP, and prints one line per command, so no command passes through a shell on its way in (R152, resolves S21 M1).
- **Depends on:** none
- **Tier:** junior - one pure function pair beside `withTap` and one CLI branch, every rule pinned
- **Scenarios:**
  - R152-12: Given `.workflow/plans/calc/phase-05.md` holding `## S03 - Totals` with `- **Done when:** \`node --test --test-skip-pattern="{regression-exclude}" "tests/**/*.test.mjs"\` exits 0 with 2 target tests`, when `done-when.mjs tap --card calc P05 S03 --exclude "R1-01|R1-02"` runs, then it exits 0 and stdout is exactly `node --test --test-reporter=tap --test-skip-pattern="R1-01|R1-02" "tests/**/*.test.mjs"` and a newline.
  - R152-13: Given that Card, when `done-when.mjs tap --card calc P05 S03` runs with no `--exclude`, then stdout is exactly `node --test --test-reporter=tap "tests/**/*.test.mjs"` and a newline; given `## S04 - Setup` with `- **Done when:** \`node -e "import('./a.mjs')"\` exits 0, and \`node --test --test-reporter=spec "t/*.test.mjs"\` exits 0`, when `tap --card calc P05 S04` runs, then stdout is exactly the two lines `node -e "import('./a.mjs')"` and `node --test --test-reporter=tap "t/*.test.mjs"`.
  - R152-14: Given no `## S09` Card, when `tap --card calc P05 S09` runs, then it exits 3 and stdout is `done-when: no Card S09 in .workflow/plans/calc/phase-05.md`; given `## S05 - Note` with no backticked `Done when`, then exit 3 and `done-when: Card S05 has no Done when command`; given `--exclude "R1-01;rm"`, `tap --card calc P05`, or `tap --card calc P5 S03`, then exit 2 with the usage line on stderr (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s23.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`; edit `.github/skills/pull-work/scripts/done-when.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs - withTap and its segment helpers`; `.github/skills/pull-work/scripts/done-when.mjs - run() verb dispatch and the exit-3 line shape`
- **Decisions:**
  - `gate-core.mjs` exports `cardDoneWhen(phaseText, id)`: the Card runs from the line `## <id> - ` to the next line starting `## `; returns `undefined` when there is no such line, `null` when the Card has no line matching `^- \*\*Done when:\*\* (.*)$`, else that line's captured text.
  - `gate-core.mjs` exports `materialize(doneWhen, exclude)` -> string array: every backticked span of `doneWhen` (`/`([^`]+)`/g`), in order. With `exclude` a string, `{regression-exclude}` is replaced by it; with `exclude` `null`, every match of `/\s+\S*\{regression-exclude\}\S*/g` is removed. Each result then goes through `withTap`. An empty array means no command.
  - CLI: `tap --card <slug> <PNN> <SNN> [--exclude <IDs>]`; `<slug>` and `<PNN>` use the existing checks, `<SNN>` matches `^S\d{2,}$`, `<IDs>` matches `^[A-Za-z0-9-]+(\|[A-Za-z0-9-]+)*$`; anything else, or extra arguments, is exit 2. `tap <command>` with one argument other than `--card` keeps its behavior.
  - Phase file: `.workflow/plans/<slug>/phase-<digits of PNN>.md`, read with the existing `readText` (a missing file reads as empty, so it reports `no Card`). Exit 0 prints each command on its own line.
  - `USAGE` becomes `usage: node done-when.mjs <mutation|review> <slug> <PNN> [<path>...] | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"]`; update the header comment's Usage line to match.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-name-pattern="R152-1[2-4]" ".github/tools/workflow-core/tests/acceptance/p28-s23.test.mjs"` exits 0 with 3 target tests, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S24 - Skill text materializes `Done when` through `tap --card`

- **Kind:** fix
- **Goal:** `/pull-work` Dispatch, its mutation fix-round `Exit 3`, `/work-planner` Setup Build, and PHASE-FORMAT run each Card's `Done when` through `done-when.mjs tap --card <slug> <PNN> <SNN>`, passing the exclusion IDs as `--exclude "<IDs>"`, so no command is quoted into a shell argument (R152, resolves S21 M1).
- **Depends on:** S22, S23
- **Tier:** junior - the same template change at four places in three files
- **Restores:** R152-10, R152-11 - S21 M1: `done-when.mjs tap '<command>'` breaks on a command holding a single quote
- **Files:** edit `.github/skills/pull-work/SKILL.md`; edit `.github/skills/work-planner/SKILL.md`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:68 - Dispatch step 3`; `.github/skills/work-planner/references/PHASE-FORMAT.md:68 - Materializing Done When`
- **Decisions:**
  - Template, written exactly: `node .github/skills/pull-work/scripts/done-when.mjs tap --card <slug> <PNN> <SNN> --exclude "<IDs>"`, where `<IDs>` are the exclusion scenario IDs joined by `|`, and `--exclude "<IDs>"` is left out when nothing is excluded; send its output lines as the materialized `Done when`.
  - Places: `/pull-work` `## Dispatch` step `3.`; `## Mutation Fix Rounds` `- Exit 3:` (`run the output of done-when.mjs tap --card <slug> <PNN> SNN`); `/work-planner` `### Setup Build` `- Dispatch:`; PHASE-FORMAT `## Materializing Done When`, where the first paragraph keeps its exclusion rules but says the main session passes those IDs as `--exclude` and that `done-when.mjs tap --card` drops the option when there are none.
  - No line in the three files keeps `done-when.mjs tap '<command>'` or `done-when.mjs tap "<command>"`. Keep the `done-when.mjs tap`, `done-when.mjs mutation`, and `done-when.mjs review` markers. Change no other text.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file
- **Done when:** `node --test --test-name-pattern="R152-1[01]|R152-05|R152-07|R150-08" ".github/tools/workflow-core/tests/acceptance/p28-s05.test.mjs" ".github/tools/workflow-core/tests/acceptance/p28-s07.test.mjs"` exits 0 with 5 target tests, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S25 - Scoped paths no quote can protect in both shells stop the script

- **Kind:** build
- **Goal:** `done-when.mjs mutation` and `review` stop with exit 3 on a path that no quoting keeps literal in both POSIX sh and PowerShell, instead of printing unbalanced quotes (R150, resolves S21 M2).
- **Depends on:** S23
- **Tier:** junior - one predicate in `scopeCommand` and one catch in the CLI, every rule pinned
- **Scenarios:**
  - R150-13: Given Gate suite `` `node --test "tests/**/*.test.mjs"` ``, when `done-when.mjs mutation calc P05 "tests/unit/it's-$id.test.mjs"` runs, then it exits 3 and stdout is `done-when: cannot quote tests/unit/it's-$id.test.mjs for both POSIX sh and PowerShell`; the same for `tests/unit/a"b.test.mjs` (failure). Given `tests/unit/it's.test.mjs`, then it exits 0 and stdout is `node --test --test-reporter=tap "tests/unit/it's.test.mjs"`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s25.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`; edit `.github/skills/pull-work/scripts/done-when.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs:43 - quotePath`
- **Decisions:**
  - A path is unquotable when it holds `"`, or holds `'` together with `$` or a backtick. `scopeCommand` throws `new Error(\`cannot quote ${path} for both POSIX sh and PowerShell\`)` for the first unquotable path it would print; quoting of every other path is unchanged.
  - `done-when.mjs` catches that error in `scoped` and returns exit 3 with the line `done-when: <message>`; any other error is rethrown.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-name-pattern="R150-13" ".github/tools/workflow-core/tests/acceptance/p28-s25.test.mjs"` exits 0 with 1 target test, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S26 - Kill P28 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `b7eb1aee96ecbf59bdbfa728684c93edde82f9ab`
- **Targets:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:67:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:67` ArrowFunction (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:120:UnaryOperator` - `.github/skills/pull-work/scripts/gate-core.mjs:120` UnaryOperator (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:120:ConditionalExpression` - `.github/skills/pull-work/scripts/gate-core.mjs:120` ConditionalExpression (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:121:Regex` - `.github/skills/pull-work/scripts/gate-core.mjs:121` Regex (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:121:Regex#3` - `.github/skills/pull-work/scripts/gate-core.mjs:121` Regex (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:121:ConditionalExpression#2` - `.github/skills/pull-work/scripts/gate-core.mjs:121` ConditionalExpression (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:131:Regex#2` - `.github/skills/pull-work/scripts/gate-core.mjs:131` Regex (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:131:Regex` - `.github/skills/pull-work/scripts/gate-core.mjs:131` Regex (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:131:Regex#6` - `.github/skills/pull-work/scripts/gate-core.mjs:131` Regex (survived)
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:67:ArrowFunction` - The default isDir is used only for truthiness in node && (path.endsWith('/') || isDir(path)), so undefined and false give the same output on every input.
- **Verdict:** reject
- **Claims:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:67:ArrowFunction` - the default isDir result is only tested for truthiness in path.endsWith("C:/Program Files/Git/") || isDir(path), so undefined behaves the same as false
  - `.github/skills/pull-work/scripts/gate-core.mjs:131:Regex#6` - \s instead of \s+ only leaves extra whitespace before the removed option, which does not change the arguments of the command
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; commit
- **Done when:** `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:67:ArrowFunction`, `.github/skills/pull-work/scripts/gate-core.mjs:131:Regex#6`
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 251 killed, 2 survived, 0 no coverage, score 99.2%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 1 failed - reviewer rejected: Rejected: .github/skills/pull-work/scripts/gate-core.mjs:131:Regex#6 - input materialize('`tool run  {regression-exclude}`', null) with two spaces before the placeholder: the original returns ["tool run"], the mutant returns ["tool run "]

## S27 - Kill P28 mutation survivors, round 2

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 2 of 3
- **Round base:** `188cb5993ffa0de0ae430376523991b8804fdb20`
- **Targets:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:131:Regex#6` - `.github/skills/pull-work/scripts/gate-core.mjs:131` Regex (survived)
- **Critique:**
  - Rejected: .github/skills/pull-work/scripts/gate-core.mjs:131:Regex#6 - input materialize('`tool run  {regression-exclude}`', null) with two spaces before the placeholder: the original returns ["tool run"], the mutant returns ["tool run "]
- **Confirmed equivalents:** none
- **Verdict:** approve
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; commit
- **Done when:** `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:67:ArrowFunction`
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 252 killed, 1 survived, 0 no coverage, score 99.6%
- **Rerun log:** `reports/mutation/stryker.log`

## S28 - Review stopped: spec-gap

- **Kind:** fix
- **Diagnosis:** Review sweep (`main...HEAD`, pre-fix `fe015d8`) stopped on `spec-gap`; no fix Card was opened. M4 and M5 need one decision on the `Done when` command grammar: nothing says which backticked spans of a `Done when` line are commands, or how a command holding a backtick is written on a backtick-delimited Card line.
  - Stop M4: 47 of 446 `Done when` lines in `.workflow/plans` hold prose or regex spans that `materialize` would print as commands (only S23's `Decisions` say "every backticked span"). Options: (a) a PHASE-FORMAT rule that `Done when` backticks commands only, plus a check for open Cards; (b) an extractor rule such as "a span followed by `exits`" (still fails on phase-08.md:40); (c) a dedicated command delimiter.
  - Stop M5: ADR 0005 has a backtick path single-quoted and printed, but `materialize` cuts the command at it. Options: a longer CommonMark fence in every writer plus fence-aware parsing, or an ADR 0005 amendment making a backtick path a stop. Related open question: workflow-core-spec.md:1372.
  - Merged: M1 - `mutation-round.mjs:208` does not catch `scopeCommand`'s unquotable-path Error, so `open` exits 1 with a stack trace and no `Mutation stopped:` line.
  - Merged: M2 - a space-separated Node test-filter value (`--test-skip-pattern`, `--test-name-pattern`, `--test-shard`) ends the runner prefix (`gate-core.mjs:31`): the flag eats the first scoped path, and a filter before `--test` gets no TAP.
  - Merged: M3 - with nothing excluded, `materialize` leaves part of the exclusion option behind (`--grep --invert`), against PHASE-FORMAT.md:68 (`gate-core.mjs:131`).
  - Merged: M4 - `materialize` treats prose spans (`ok`, a regex, `{regression-exclude}`) as commands (`gate-core.mjs:128`).
  - Merged: M5 - a path holding a backtick is written inside the backticked `Done when` and cut at that backtick (`gate-core.mjs:43`).
  - Ready after the decision: M1 `junior` on `mutation-round.mjs` (R150-14 in `p28-s03.test.mjs`: exit 1, stdout `Mutation stopped: cannot quote <path> for both POSIX sh and PowerShell`, empty stderr, clean tree).
  - Ready after the decision: M2 `senior` on `gate-core.mjs` and its unit suite: add `--test-name-pattern`, `--test-skip-pattern`, `--test-shard`, `--test-coverage-include`, `--test-coverage-exclude` to `NODE_VALUE_OPTIONS`, before or after `--test` (R150-15, R152-15 in `p28-s02.test.mjs`).
  - Ready after the decision: M3 `senior` on `gate-core.mjs`, `done-when.mjs`, and the unit suite: with no `--exclude`, remove the Harness `run:` line's `exclude` span, else the placeholder word plus a preceding bare flag (R152-16 mocha, R152-17 spaced `--test-skip-pattern`, in `p28-s23.test.mjs`). M2 and M3 share files and run one after the other.

## S29 - `mutation-round.mjs` stops on a unit suite no quote protects in both shells

- **Kind:** build
- **Goal:** A mutation fix round whose `unitSuites` holds a path no quoting keeps literal in both POSIX sh and PowerShell stops with a `Mutation stopped:` line instead of a stack trace (R150, resolves S28 M1).
- **Depends on:** none
- **Tier:** junior - one catch in `buildCard`, every rule pinned
- **Scenarios:**
  - R150-14: Given a fake-mut add-on whose gate exits 2 with a result whose `unitSuites` is `["tests/unit/a\"b.test.mjs"]`, when `mutation-round.mjs open calc P05` runs, then it exits 1, stdout is exactly `Mutation stopped: cannot quote tests/unit/a"b.test.mjs for both POSIX sh and PowerShell` and a newline, stderr is empty, the phase file and plan are unchanged, and `git status --porcelain` is empty (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s29.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:54 - throw new Stop(1, ['Mutation stopped: ...'])`; `.github/skills/pull-work/scripts/done-when.mjs:41 - UNQUOTABLE`
- **Decisions:**
  - In `buildCard`, compute the `Done when` command before building the array; catch an `Error` whose message matches `/^cannot quote .+ for both POSIX sh and PowerShell$/` and `throw new Stop(1, [\`Mutation stopped: ${error.message}\`])`; rethrow any other error. Both callers (`open` and the `check` path's `openRound`) get the stop because both call `buildCard` before writing.
  - Nothing is written before the stop: no Card, no plan row.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-name-pattern="R150-14" ".github/tools/workflow-core/tests/acceptance/p28-s29.test.mjs"` exits 0 with 1 target test, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S30 - Spaced Node test-filter values stay in the runner prefix

- **Kind:** build
- **Goal:** A space-separated value of a Node test-filter option keeps the runner prefix whole before or after `--test`, so `mutation` scoping never eats a scoped path and `tap` still finds `--test` (R150, R152, resolves S28 M2).
- **Depends on:** S29
- **Tier:** junior - five names added to one list, every rule pinned
- **Scenarios:**
  - R150-15: Given Gate suite `` `node --test --test-name-pattern "R1-0[1-2]" "tests/**/*.test.mjs"` ``, when `done-when.mjs mutation calc P05 tests/unit/a.test.mjs` runs, then it exits 0 and stdout is exactly `node --test --test-reporter=tap --test-name-pattern "R1-0[1-2]" tests/unit/a.test.mjs` and a newline.
  - R152-15: When `done-when.mjs tap` runs with the one argument `node --test-shard "1/2" --test "tests/**/*.test.mjs"`, then it exits 0 and stdout is exactly `node --test-shard "1/2" --test --test-reporter=tap "tests/**/*.test.mjs"` and a newline.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s30.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs:8 - NODE_VALUE_OPTIONS`
- **Decisions:**
  - `NODE_VALUE_OPTIONS` gains `--test-name-pattern`, `--test-skip-pattern`, `--test-shard`, `--test-coverage-include`, and `--test-coverage-exclude`; `prefixOf` is unchanged, so the rule holds before or after `--test`.
  - Add one unit case per new option to `tests/unit/gate-core.test.mjs`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-name-pattern="R150-15|R152-15" ".github/tools/workflow-core/tests/acceptance/p28-s30.test.mjs"` exits 0 with 2 target tests, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S31 - `tap --card` drops the whole exclusion option when nothing is excluded

- **Kind:** build
- **Goal:** With no `--exclude`, `done-when.mjs tap --card` removes the whole exclusion option, as the phase Harness `run:` line spells it, instead of leaving a bare flag behind (R152, resolves S28 M3).
- **Depends on:** S30
- **Tier:** senior - changes `materialize`'s signature and adds a fallback token rule that later Cards build on
- **Scenarios:**
  - R152-16: Given `.workflow/plans/calc/phase-05.md` whose `- **Harness:**` holds `  - run: \`npx mocha "test/**/*.spec.js"\`; exclude with \`--grep "<regex>" --invert\`` and `## S03 - Totals` with `- **Done when:** \`npx mocha --grep "{regression-exclude}" --invert "test/**/*.spec.js"\` exits 0`, when `done-when.mjs tap --card calc P05 S03` runs, then it exits 0 and stdout is exactly `npx mocha "test/**/*.spec.js"` and a newline; with `--exclude "R1-01"`, stdout is exactly `npx mocha --grep "R1-01" --invert "test/**/*.spec.js"` and a newline.
  - R152-17: Given a phase file with no Harness `exclude with` span and `## S04 - Setup` with `- **Done when:** \`node --test --test-skip-pattern "{regression-exclude}" "tests/**/*.test.mjs"\` exits 0`, when `tap --card calc P05 S04` runs, then stdout is exactly `node --test --test-reporter=tap "tests/**/*.test.mjs"` and a newline.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s31.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`; edit `.github/skills/pull-work/scripts/done-when.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs:127 - materialize`; `.github/skills/pull-work/scripts/done-when.mjs:58 - card()`
- **Decisions:**
  - `materialize(doneWhen, exclude, excludeSpan = null)`. With `exclude` a string, behavior is unchanged. With `exclude` `null`: when `excludeSpan` is a string, `form = excludeSpan.replaceAll('<regex>', '{regression-exclude}')`, and a command containing `form` loses it together with the whitespace run before it. Otherwise (no span, or the command does not contain `form`), split the command with `scan`, drop the token whose text holds `{regression-exclude}`, and when that token's text does not start with `-`, also drop the token before it if that token's text starts with `-` and holds no `=`; join the kept `raw` tokens with single spaces. TAP is applied after either rule, as now.
  - `done-when.mjs` `card()` reads `excludeSpan` from the phase file with `/^ {2}- run:.*exclude with `([^`]+)`/m` (group 1), else `null`, and passes it to `materialize`.
  - Unit cases in `tests/unit/gate-core.test.mjs` cover the span rule, the fallback rule, and a placeholder token that is an `=` option.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-name-pattern="R152-1[67]" ".github/tools/workflow-core/tests/acceptance/p28-s31.test.mjs"` exits 0 with 2 target tests, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S32 - PHASE-FORMAT keeps `Done when` code spans for commands only

- **Kind:** build
- **Goal:** The Card Schema says each code span on a `Done when` line is one command, with prose left as plain text, and how a command holding a backtick is fenced, so `done-when.mjs tap --card` never prints prose as a command (R152, resolves S28 M4).
- **Depends on:** none
- **Tier:** junior - two pinned sentences appended to one line
- **Scenarios:**
  - R152-18: Given `.github/skills/work-planner/references/PHASE-FORMAT.md`, when its line starting `- **Done when:**` is read, then it includes `Each code span on this line is one command` and `one backtick more than its longest backtick run`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s32.test.mjs`
- **Files:** edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Patterns:** `.github/skills/work-planner/references/PHASE-FORMAT.md:43 - the Done when schema line`
- **Decisions:**
  - Append to the end of the `- **Done when:**` schema line, written exactly: ` Each code span on this line is one command; target IDs, regexes, counts, and expected output stay plain text. A command holding a backtick is fenced with one backtick more than its longest backtick run, with one space inside each fence.`
  - Change no other text.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file
- **Done when:** `node --test --test-name-pattern="R152-18" ".github/tools/workflow-core/tests/acceptance/p28-s32.test.mjs"` exits 0 with 1 target test, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S33 - Card code spans follow CommonMark fences, so a backtick path survives

- **Kind:** build
- **Goal:** `mutation-round.mjs` writes `Files` and `Done when` code spans fenced longer than any backtick run inside them, and `tap --card` and `mutation-round.mjs` read code spans by the CommonMark rule, so a path holding a backtick, single-quoted under ADR 0005, reaches the runner whole (R150, R152, resolves S28 M5).
- **Depends on:** S29, S31
- **Tier:** senior - a shared code-span reader and writer that P30's `Targets` lines reuse
- **Scenarios:**
  - R150-16: Given Gate suite `node --test "tests/**/*.test.mjs"` and a fake-mut add-on whose gate exits 2 with `unitSuites` holding the one path P = tests/unit/a, a backtick, b.test.mjs, when `mutation-round.mjs open calc P05` runs, then it exits 3; the new Card's Files line is exactly `- **Files:** edit ` followed by two backticks, a space, P, a space, and two backticks; its Done when line is exactly `- **Done when:** ` followed by two backticks, a space, `node --test --test-reporter=tap `, P in single quotes, a space, two backticks, and ` exits 0`; and `done-when.mjs tap --card calc P05 <that SNN>` then prints exactly `node --test --test-reporter=tap `, P in single quotes, and a newline.
  - R152-19: Given `## S03 - Totals` whose Done when line is `- **Done when:** ` followed by two backticks, a space, `node --test `, the path tests/a, a backtick, b.test.mjs in single quotes, a space, two backticks, then ` exits 0, and `, one backtick, `node --test "t/*.test.mjs"`, one backtick, and ` exits 0`, when `tap --card calc P05 S03` runs, then it exits 0 and stdout is exactly two lines: `node --test --test-reporter=tap ` with that single-quoted path, and `node --test --test-reporter=tap "t/*.test.mjs"`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s33.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`; edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs:127 - materialize`; `.github/skills/pull-work/scripts/mutation-round.mjs:190 - buildCard`
- **Decisions:**
  - `gate-core.mjs` exports `codeSpans(text)` -> string array, by the CommonMark code-span rule: scan left to right; a backtick run of length `n` opens a span that closes at the next backtick run of exactly length `n`; the content is the text between, with one leading and one trailing space removed when it both starts and ends with a space and is not all spaces; an opening run with no closer is literal text, and scanning resumes after it.
  - `gate-core.mjs` exports `codeSpan(text)` -> string: with `m` the longest backtick run in `text`, `` `<text>` `` when `m` is 0, else a fence of `m + 1` backticks, one space, `text`, one space, and the fence.
  - `materialize` takes its commands from `codeSpans(doneWhen)` instead of `/`([^`]+)`/g`; everything after that is unchanged.
  - `mutation-round.mjs` imports both; `ticks` and `firstTick` read with `codeSpans` (`firstTick` returns the first span trimmed, or `null`); `buildCard` writes each `Files` entry as `edit ${codeSpan(path)}` and the `Done when` command as `${codeSpan(command)} exits 0`. Other lines it writes are unchanged.
  - Unit cases cover `codeSpans` (double fence, unmatched run, space stripping) and `codeSpan` (no backtick, one backtick, a run of two).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; change `quotePath` or the `unquotable` rule (ADR 0005); run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-name-pattern="R150-16|R152-19" ".github/tools/workflow-core/tests/acceptance/p28-s33.test.mjs"` exits 0 with 2 target tests, and `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S34 - Kill P28 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `e1d7d670af327747a5a102fd18398b3dc52b22f3`
- **Targets:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:79:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:79` ArrowFunction (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:144:ConditionalExpression` - `.github/skills/pull-work/scripts/gate-core.mjs:144` ConditionalExpression (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:146:ConditionalExpression#2` - `.github/skills/pull-work/scripts/gate-core.mjs:146` ConditionalExpression (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:146:EqualityOperator` - `.github/skills/pull-work/scripts/gate-core.mjs:146` EqualityOperator (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:146:ArithmeticOperator` - `.github/skills/pull-work/scripts/gate-core.mjs:146` ArithmeticOperator (survived)
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:79:ArrowFunction` - no input distinguishes it: the default result is read only as a boolean in path.endsWith('/') || isDir(path), so undefined and false take the same branch
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:79:ArrowFunction` - the default isDir result is only used as a boolean condition in path.endsWith('/') || isDir(path), so undefined behaves the same as false
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; commit
- **Done when:** `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:79:ArrowFunction`
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 340 killed, 1 survived, 0 no coverage, score 99.7%
- **Rerun log:** `reports/mutation/stryker.log`

## S35 - Regression cases for S36

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R152-20
- **Goal:** Add one case for this finding: with nothing excluded, `done-when.mjs tap --card` leaves part of the exclusion option behind when the Harness `run:` line uses the PHASE-FORMAT skeleton spelling (`exclude` without `with`, `<ids>` instead of `<regex>`). `[R152-20]`: with `.workflow/plans/calc/phase-05.md` whose `- **Harness:**` holds `  - run: \`npx mocha "test/**/*.spec.js"\`; select \`--grep "<ids>"\`; exclude \`--grep "<ids>" --invert\`` and `## S03 - Totals` with `- **Done when:** \`npx mocha --grep "{regression-exclude}" --invert "test/**/*.spec.js"\` exits 0`, `tap --card calc P05 S03` prints exactly `npx mocha "test/**/*.spec.js"` and a newline (today: `npx mocha --invert "test/**/*.spec.js"`).
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s31.test.mjs`
- **Verdict:** approve

## S36 - Review round 1 fix: documented Harness exclusion spellings not read

- **Kind:** fix
- **Goal:** `done-when.mjs tap --card` with nothing excluded removes the whole exclusion option for both documented Harness spellings (R152).
- **Depends on:** S35
- **Tier:** senior - changes the span reader and the placeholder rule
- **Restores:** review - M1: `EXCLUDE_SPAN` accepts only `exclude with` plus `<regex>`, so the PHASE-FORMAT skeleton spelling leaves `--invert` behind
- **Pre-fix:** 8ccd9daacf3c9fe9ab973334a89cd72a4bb6ccea
- **Files:** edit `.github/skills/pull-work/scripts/done-when.mjs`; edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/done-when.mjs:13 - EXCLUDE_SPAN`
- **Decisions:**
  - `EXCLUDE_SPAN` is `/^ {2}- run:.*\bexclude(?: with)? `([^`]+)`/m`; this supersedes the S31 regex.
  - `withoutExclusion` replaces both `<regex>` and `<ids>` in the span with `{regression-exclude}` before matching. Every other rule is unchanged.
  - Add unit cases to `tests/unit/gate-core.test.mjs` for the `<ids>` spelling.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S37 - Regression cases for S38

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R150-17, R152-21
- **Goal:** Add two cases for this finding: a spaced Node option value ends the runner prefix. `[R150-17]`: with Gate suite `` `node --env-file-if-exists .env --test "tests/**/*.test.mjs"` ``, `done-when.mjs mutation calc P05 tests/unit/a.test.mjs` prints exactly `node --env-file-if-exists .env --test --test-reporter=tap tests/unit/a.test.mjs` and a newline (today: `node --env-file-if-exists tests/unit/a.test.mjs`). `[R152-21]`: `done-when.mjs tap` with the one argument `node --test --test-global-setup ./setup.mjs "tests/**/*.test.mjs"` prints exactly `node --test --test-reporter=tap --test-global-setup ./setup.mjs "tests/**/*.test.mjs"` and a newline, and `done-when.mjs mutation` on the same Gate suite keeps `./setup.mjs` as the value of `--test-global-setup` and does not hand it the unit suite.
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s30.test.mjs`
- **Verdict:** approve

## S38 - Review round 1 fix: spaced Node option value ends the runner prefix

- **Kind:** fix
- **Goal:** A spaced Node option value stays in the runner prefix, so `mutation` keeps `--test` and `tap` adds the TAP reporter (R150, R152).
- **Depends on:** S37, S36
- **Tier:** senior - changes the prefix rule every scoped command is built with
- **Restores:** review - M2: `NODE_VALUE_OPTIONS` omits options that take a spaced path value
- **Pre-fix:** 8ccd9daacf3c9fe9ab973334a89cd72a4bb6ccea
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs:8 - NODE_VALUE_OPTIONS`
- **Decisions:**
  - Before `--test`, a path-like token right after a token that starts with `-` and holds no `=` is that option's value and stays in the prefix.
  - For options after `--test`, `NODE_VALUE_OPTIONS` gains `--env-file-if-exists`, `--test-global-setup`, `--experimental-config-file`, `--watch-path`, and `--localstorage-file`.
  - `node <script> --test` (a script before `--test`) is still not a Node runner.
  - These rules extend the S13 and S30 lists; add unit cases for them.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S39 - Regression cases for S40

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R150-18
- **Goal:** Add one case for this finding: `mutation-round.mjs` leaves a unit-suite directory bare while `done-when.mjs mutation` expands it. `[R150-18]`: with the `fake-mut` fixture, Gate suite line `` - suite: `node --test "tests/**/*.test.mjs"` ``, an existing directory `tests/unit/`, and a gate exiting 2 with `unitSuites` `["tests/unit"]`, `mutation-round.mjs open demo P01` writes the line ``- **Done when:** `node --test --test-reporter=tap "tests/unit/**/*.test.mjs"` exits 0``.
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s03.test.mjs`
- **Verdict:** approve

## S40 - Review round 1 fix: mutation fix Card leaves a suite directory bare

- **Kind:** fix
- **Goal:** `mutation-round.mjs` expands a unit-suite directory in the fix Card `Done when` as `done-when.mjs mutation` does (R150).
- **Depends on:** S39
- **Tier:** junior - one option passed to an existing call
- **Restores:** review - M3: `buildCard` calls `scopeCommand` without `isDir`
- **Pre-fix:** 8ccd9daacf3c9fe9ab973334a89cd72a4bb6ccea
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/done-when.mjs:25 - isDir`
- **Decisions:**
  - `buildCard` passes `{ isDir }` to `scopeCommand`, where `isDir(path)` is `statSync(path).isDirectory()`, and `false` on error, as `done-when.mjs` does. This supersedes "no isDir" in S03 and S11.
  - Change no other behavior.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S41 - Regression cases for S42

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R98-11
- **Goal:** Add one case for this finding: Card readers still use the single-backtick pattern, which ADR 0006 forbids. `[R98-11]`: with Card S01 holding ``- **Files:** edit `` tests/unit/a`b.test.mjs `` `` and only that file modified, `card-check.mjs <slug> S01` exits 0 with empty output (today it reports the path as outside Files).
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p06-s02.test.mjs`
- **Verdict:** approve

## S42 - Review round 1 fix: Card readers ignore the CommonMark span rule

- **Kind:** fix
- **Goal:** Every reader of a Card `Files` or `Acceptance tests` line reads a double-fenced path whole (ADR 0006).
- **Depends on:** S41
- **Tier:** junior - the same reader swap in each script
- **Restores:** review - M4: Card-span readers use a single-backtick regex
- **Pre-fix:** 8ccd9daacf3c9fe9ab973334a89cd72a4bb6ccea
- **Files:** edit `.github/skills/pull-work/scripts/card-check.mjs`; edit `.github/skills/pull-work/scripts/route.mjs`; edit `.github/skills/pull-work/scripts/review-scope.mjs`; edit `.github/skills/pull-work/scripts/oracle-edit.mjs`; edit `.github/skills/pull-work/scripts/tracked-docs.mjs`; edit `.github/hooks/scripts/guard-locked-tests.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs:8 - codeSpans is exported from this module`
- **Decisions:**
  - Each reader of a Card `Files` or `Acceptance tests` line uses `codeSpans`; scripts in `pull-work/scripts/` import it from `./gate-core.mjs`.
  - `guard-locked-tests.mjs` imports only Node built-ins today, so it gets its own copy of the same rule.
  - A plan `Oracle` line reader may switch too; its output for current values must not change.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S43 - Kill P28 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `3d90817bd51f1397e4adca1b289812fc50475b4a`
- **Targets:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:9:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:9` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:8:ArrayDeclaration` - `.github/skills/pull-work/scripts/gate-core.mjs:8` ArrayDeclaration (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:11:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:11` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:13:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:13` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:10:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:10` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:12:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:12` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:14:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:14` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:17:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:17` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:15:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:15` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:16:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:16` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:18:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:18` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:22:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:22` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:21:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:21` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:20:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:20` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:19:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:19` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:52:EqualityOperator` - `.github/skills/pull-work/scripts/gate-core.mjs:52` EqualityOperator (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:87` ArrowFunction (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:24:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:24` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:23:StringLiteral` - `.github/skills/pull-work/scripts/gate-core.mjs:23` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:112:EqualityOperator#2` - `.github/skills/pull-work/scripts/oracle-edit.mjs:112` EqualityOperator (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:126:ArrayDeclaration` - `.github/skills/pull-work/scripts/oracle-edit.mjs:126` ArrayDeclaration (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:136:StringLiteral` - `.github/skills/pull-work/scripts/oracle-edit.mjs:136` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:154:StringLiteral#2` - `.github/skills/pull-work/scripts/oracle-edit.mjs:154` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:Regex#3` - `.github/skills/pull-work/scripts/oracle-edit.mjs:166` Regex (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:StringLiteral` - `.github/skills/pull-work/scripts/oracle-edit.mjs:166` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:175:ConditionalExpression` - `.github/skills/pull-work/scripts/oracle-edit.mjs:175` ConditionalExpression (survived)
  - `.github/skills/pull-work/scripts/review-scope.mjs:53:Regex#2` - `.github/skills/pull-work/scripts/review-scope.mjs:53` Regex (survived)
  - `.github/skills/pull-work/scripts/review-scope.mjs:49:Regex#7` - `.github/skills/pull-work/scripts/review-scope.mjs:49` Regex (survived)
  - `.github/skills/pull-work/scripts/review-scope.mjs:49:Regex#5` - `.github/skills/pull-work/scripts/review-scope.mjs:49` Regex (survived)
  - `.github/skills/pull-work/scripts/review-scope.mjs:130:StringLiteral` - `.github/skills/pull-work/scripts/review-scope.mjs:130` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/review-scope.mjs:131:StringLiteral#2` - `.github/skills/pull-work/scripts/review-scope.mjs:131` StringLiteral (survived)
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction` - the default isDir result is only used for truthiness, so undefined and false behave the same
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:112:EqualityOperator#2` - the comparison is reached only when the two path strings differ, where less-than and less-or-equal agree
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:126:ArrayDeclaration` - an empty stdio array pipes all three streams; stdout and stderr are unchanged and none of the git commands run reads stdin
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:136:StringLiteral` - findMisses only tests sign === '-', so an empty string takes the same branch as '+'
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:154:StringLiteral#2` - an empty encoding returns a Buffer, and every use of the plan is a RegExp exec that decodes it as the same UTF-8 string
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:Regex#3` - greedy (.*) with the m flag always stops exactly where $ would match
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:StringLiteral` - the fallback text has no backtick, so it yields no code span, the same as an empty string
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:175:ConditionalExpression` - a missing assert line can reach here only in regression scope, where assertRe is never used and new RegExp(undefined) does not throw
  - `.github/skills/pull-work/scripts/review-scope.mjs:53:Regex#2` - the item is already trimmed, so the first element of a split on one or more whitespace characters is the same
  - `.github/skills/pull-work/scripts/review-scope.mjs:130:StringLiteral` - both an empty string and the replacement fail the slug pattern, and a missing slug already fails the argument count
  - `.github/skills/pull-work/scripts/review-scope.mjs:131:StringLiteral#2` - both an empty string and the replacement fail the phase ID pattern
- **Verdict:** reject
- **Claims:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction` - the default isDir result is only used for truthiness, so undefined and false behave the same
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:112:EqualityOperator#2` - the comparison is reached only when the two path strings differ, where less-than and less-or-equal agree
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:126:ArrayDeclaration` - an empty stdio array pipes all three streams; stdout and stderr are unchanged and none of the git commands run reads stdin
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:136:StringLiteral` - findMisses only tests sign === '-', so an empty string takes the same branch as '+'
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:154:StringLiteral#2` - an empty encoding returns a Buffer, and every use of the plan is a RegExp exec that decodes it as the same UTF-8 string
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:Regex#3` - greedy (.*) with the m flag always stops exactly where $ would match
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:StringLiteral` - the fallback text has no backtick, so it yields no code span, the same as an empty string
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:175:ConditionalExpression` - a missing assert line can reach here only in regression scope, where assertRe is never used and new RegExp(undefined) does not throw
  - `.github/skills/pull-work/scripts/review-scope.mjs:53:Regex#2` - the item is already trimmed, so the first element of a split on one or more whitespace characters is the same
  - `.github/skills/pull-work/scripts/review-scope.mjs:130:StringLiteral` - both an empty string and the replacement fail the slug pattern, and a missing slug already fails the argument count
  - `.github/skills/pull-work/scripts/review-scope.mjs:131:StringLiteral#2` - both an empty string and the replacement fail the phase ID pattern
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; commit
- **Done when:** `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction`, `.github/skills/pull-work/scripts/oracle-edit.mjs:112:EqualityOperator#2`, `.github/skills/pull-work/scripts/oracle-edit.mjs:126:ArrayDeclaration`, `.github/skills/pull-work/scripts/oracle-edit.mjs:136:StringLiteral`, `.github/skills/pull-work/scripts/oracle-edit.mjs:154:StringLiteral#2`, `.github/skills/pull-work/scripts/oracle-edit.mjs:166:Regex#3`, `.github/skills/pull-work/scripts/oracle-edit.mjs:166:StringLiteral`, `.github/skills/pull-work/scripts/oracle-edit.mjs:175:ConditionalExpression`, `.github/skills/pull-work/scripts/review-scope.mjs:53:Regex#2`, `.github/skills/pull-work/scripts/review-scope.mjs:130:StringLiteral`, `.github/skills/pull-work/scripts/review-scope.mjs:131:StringLiteral#2`
- **Rerun summary:** Mutation: stryker-node-esm - 4 files, 1022 killed, 11 survived, 0 no coverage, score 98.9%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 1 failed - reviewer rejected: tests/unit/gate-core.test.mjs:184 pins behavior the spec does not require and protects a real R152 defect: withTap of node --no-warnings "--test" a.mjs gets no TAP reporter, and the asserted node --title "--test" run.mjs is not a valid Node command; a test-only alternative is to assert withTap of node -- "--test" run.mjs is unchanged; tests/unit/review-scope.test.mjs:156 pins behavior contrary to R122: a Files part containing U+2028 names product paths, yet the test requires not a code Phase; remove that assertion

## S44 - Kill P28 mutation survivors, round 2

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 2 of 3
- **Round base:** `3521de66f03697fe7928d7a63844b0daa2945726`
- **Targets:** none
- **Critique:**
  - tests/unit/gate-core.test.mjs:184 pins behavior the spec does not require and protects a real R152 defect: withTap of node --no-warnings "--test" a.mjs gets no TAP reporter, and the asserted node --title "--test" run.mjs is not a valid Node command; a test-only alternative is to assert withTap of node -- "--test" run.mjs is unchanged
  - tests/unit/review-scope.test.mjs:156 pins behavior contrary to R122: a Files part containing U+2028 names product paths, yet the test requires not a code Phase; remove that assertion
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction` - the default isDir result is only used for truthiness, so undefined and false behave the same
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:112:EqualityOperator#2` - the comparison is reached only when the two path strings differ, where less-than and less-or-equal agree
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:126:ArrayDeclaration` - an empty stdio array pipes all three streams; stdout and stderr are unchanged and none of the git commands run reads stdin
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:136:StringLiteral` - findMisses only tests sign === '-', so an empty string takes the same branch as '+'
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:154:StringLiteral#2` - an empty encoding returns a Buffer, and every use of the plan is a RegExp exec that decodes it as the same UTF-8 string
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:Regex#3` - greedy (.*) with the m flag always stops exactly where $ would match
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:StringLiteral` - the fallback text has no backtick, so it yields no code span, the same as an empty string
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:175:ConditionalExpression` - a missing assert line can reach here only in regression scope, where assertRe is never used and new RegExp(undefined) does not throw
  - `.github/skills/pull-work/scripts/review-scope.mjs:53:Regex#2` - the item is already trimmed, so the first element of a split on one or more whitespace characters is the same
  - `.github/skills/pull-work/scripts/review-scope.mjs:130:StringLiteral` - both an empty string and the replacement fail the slug pattern, and a missing slug already fails the argument count
  - `.github/skills/pull-work/scripts/review-scope.mjs:131:StringLiteral#2` - both an empty string and the replacement fail the phase ID pattern
- **Verdict:** approve
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; commit
- **Done when:** `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction`, `.github/skills/pull-work/scripts/oracle-edit.mjs:112:EqualityOperator#2`, `.github/skills/pull-work/scripts/oracle-edit.mjs:126:ArrayDeclaration`, `.github/skills/pull-work/scripts/oracle-edit.mjs:136:StringLiteral`, `.github/skills/pull-work/scripts/oracle-edit.mjs:154:StringLiteral#2`, `.github/skills/pull-work/scripts/oracle-edit.mjs:166:Regex#3`, `.github/skills/pull-work/scripts/oracle-edit.mjs:166:StringLiteral`, `.github/skills/pull-work/scripts/oracle-edit.mjs:175:ConditionalExpression`, `.github/skills/pull-work/scripts/review-scope.mjs:53:Regex#2`, `.github/skills/pull-work/scripts/review-scope.mjs:130:StringLiteral`, `.github/skills/pull-work/scripts/review-scope.mjs:131:StringLiteral#2`
- **Rerun summary:** Mutation: stryker-node-esm - 4 files, 1022 killed, 11 survived, 0 no coverage, score 98.9%
- **Rerun log:** `reports/mutation/stryker.log`

## S45 - Regression cases for S46

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R128-16
- **Goal:** Add one case for this finding: the mutation round `check` treats a unit-suite directory as a folder only when the entry ends in `/`, but add-on gates send it without one. `[R128-16]`: with a `fake-mut` fixture that has a folder `tests/unit/` and a gate result `unitSuites` `["tests/unit"]` with one survivor, run `mutation-round.mjs open demo P01`, edit only `tests/unit/total.test.mjs`, then run `mutation-round.mjs check demo P01`. The fix Card gains no `- **Outcome:** round 1 failed - changed tests/unit/total.test.mjs outside unitSuites` line, and the edit is still on disk (today the round fails and the edit is reverted).
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s02.test.mjs`
- **Verdict:** approve

## S46 - Review round 2 fix: mutation round Files matcher ignores bare unit-suite directories

- **Kind:** fix
- **Goal:** `mutation-round.mjs check` accepts an edit under a unit-suite directory written without a trailing `/` (R128, R150).
- **Depends on:** S45
- **Tier:** junior - one predicate in one function
- **Restores:** review - M1: `matchesFiles` treats a directory entry as a folder only when it ends in `/`
- **Pre-fix:** 883ad8a2018d5a9a53aeb0f35ced8eb9f2c0dd7e
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round.mjs:202 - buildCard passes isDir`
- **Decisions:**
  - In `matchesFiles`, an entry with no glob characters is a folder when it ends in `/` or `isDir(entry)` is true. A path matches a folder entry when it equals the entry without its trailing slashes or starts with that value plus `/`.
  - Reuse the existing `isDir` function of this file.
  - Change no other behavior.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file; run the mutation gate or any mutation tool; /pull-work reruns it
- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S47 - Kill P28 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `b3c8c0c712e1ba068a1cde72ab81743f82d56317`
- **Targets:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:87` ArrowFunction (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:112:EqualityOperator#2` - `.github/skills/pull-work/scripts/oracle-edit.mjs:112` EqualityOperator (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:126:ArrayDeclaration` - `.github/skills/pull-work/scripts/oracle-edit.mjs:126` ArrayDeclaration (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:136:StringLiteral` - `.github/skills/pull-work/scripts/oracle-edit.mjs:136` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:154:StringLiteral#2` - `.github/skills/pull-work/scripts/oracle-edit.mjs:154` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:Regex#3` - `.github/skills/pull-work/scripts/oracle-edit.mjs:166` Regex (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:StringLiteral` - `.github/skills/pull-work/scripts/oracle-edit.mjs:166` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:175:ConditionalExpression` - `.github/skills/pull-work/scripts/oracle-edit.mjs:175` ConditionalExpression (survived)
  - `.github/skills/pull-work/scripts/review-scope.mjs:53:Regex#2` - `.github/skills/pull-work/scripts/review-scope.mjs:53` Regex (survived)
  - `.github/skills/pull-work/scripts/review-scope.mjs:130:StringLiteral` - `.github/skills/pull-work/scripts/review-scope.mjs:130` StringLiteral (survived)
  - `.github/skills/pull-work/scripts/review-scope.mjs:131:StringLiteral#2` - `.github/skills/pull-work/scripts/review-scope.mjs:131` StringLiteral (survived)
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction` - the default isDir result is only used for truthiness, so undefined and false behave the same
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:112:EqualityOperator#2` - the comparison is reached only when the two path strings differ, where less-than and less-or-equal agree
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:126:ArrayDeclaration` - an empty stdio array pipes all three streams; stdout and stderr are unchanged and none of the git commands run reads stdin
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:136:StringLiteral` - findMisses only tests sign === '-', so an empty string takes the same branch as '+'
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:154:StringLiteral#2` - an empty encoding returns a Buffer, and every use of the plan is a RegExp exec that decodes it as the same UTF-8 string
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:Regex#3` - greedy (.*) with the m flag always stops exactly where $ would match
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:StringLiteral` - the fallback text has no backtick, so it yields no code span, the same as an empty string
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:175:ConditionalExpression` - a missing assert line can reach here only in regression scope, where assertRe is never used and new RegExp(undefined) does not throw
  - `.github/skills/pull-work/scripts/review-scope.mjs:53:Regex#2` - the item is already trimmed, so the first element of a split on one or more whitespace characters is the same
  - `.github/skills/pull-work/scripts/review-scope.mjs:130:StringLiteral` - both an empty string and the replacement fail the slug pattern, and a missing slug already fails the argument count
  - `.github/skills/pull-work/scripts/review-scope.mjs:131:StringLiteral#2` - both an empty string and the replacement fail the phase ID pattern
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction` - the default isDir result is only used for truthiness, so undefined and false behave the same
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:112:EqualityOperator#2` - the comparison is reached only when the two path strings differ, where less-than and less-or-equal agree
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:126:ArrayDeclaration` - an empty stdio array pipes all three streams; stdout and stderr are unchanged and none of the git commands run reads stdin
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:136:StringLiteral` - findMisses only tests sign === '-', so an empty string takes the same branch as '+'
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:154:StringLiteral#2` - an empty encoding returns a Buffer, and every use of the plan is a RegExp exec that decodes it as the same UTF-8 string
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:Regex#3` - greedy (.*) with the m flag always stops exactly where $ would match
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:166:StringLiteral` - the fallback text has no backtick, so it yields no code span, the same as an empty string
  - `.github/skills/pull-work/scripts/oracle-edit.mjs:175:ConditionalExpression` - a missing assert line can reach here only in regression scope, where assertRe is never used and new RegExp(undefined) does not throw
  - `.github/skills/pull-work/scripts/review-scope.mjs:53:Regex#2` - the item is already trimmed, so the first element of a split on one or more whitespace characters is the same
  - `.github/skills/pull-work/scripts/review-scope.mjs:130:StringLiteral` - both an empty string and the replacement fail the slug pattern, and a missing slug already fails the argument count
  - `.github/skills/pull-work/scripts/review-scope.mjs:131:StringLiteral#2` - both an empty string and the replacement fail the phase ID pattern
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; commit
- **Done when:** `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction`, `.github/skills/pull-work/scripts/oracle-edit.mjs:112:EqualityOperator#2`, `.github/skills/pull-work/scripts/oracle-edit.mjs:126:ArrayDeclaration`, `.github/skills/pull-work/scripts/oracle-edit.mjs:136:StringLiteral`, `.github/skills/pull-work/scripts/oracle-edit.mjs:154:StringLiteral#2`, `.github/skills/pull-work/scripts/oracle-edit.mjs:166:Regex#3`, `.github/skills/pull-work/scripts/oracle-edit.mjs:166:StringLiteral`, `.github/skills/pull-work/scripts/oracle-edit.mjs:175:ConditionalExpression`, `.github/skills/pull-work/scripts/review-scope.mjs:53:Regex#2`, `.github/skills/pull-work/scripts/review-scope.mjs:130:StringLiteral`, `.github/skills/pull-work/scripts/review-scope.mjs:131:StringLiteral#2`
- **Rerun summary:** Mutation: stryker-node-esm - 4 files, 1022 killed, 11 survived, 0 no coverage, score 98.9%
- **Rerun log:** `reports/mutation/stryker.log`
