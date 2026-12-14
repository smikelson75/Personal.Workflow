# P30 - Unit suites stay pure, and lines holding U+2028, U+2029, or a lone CR are read whole

- **Outcome:** the mutation run loads only unit suites, and every reader below reads a line holding U+2028, U+2029, or a lone CR like any other line: guardrails, `Files`, `Gate` and fix-Card lines, slice rows, the locked-test guard, `Stack:` lines, `Tracked Doc` rows, and quality thresholds.
- **Covers:** R164 (integration suites leave `tests/unit/`; `review-scope.mjs` split), R156, R122, R150, R98, R128, R129, R147, R127, R126, R139, R15 (defect fixes)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; tests run from the Project Repo root and read the real repository through `C/support/harness.mjs` (`repoRoot`, `read`, `lines`, `files`, `tempRepo`).
  - A unit suite (`tests/unit/`) starts no process, runs no git, reads or writes no file, and runs no command line in-process. Every other suite of a script lives in `tests/integration/` (from S01).
  - A logic file that a unit suite imports reads no argv or environment, touches no file, network, or process, writes no stdout or stderr, and sets no exit status; its command-line shell is a separate file that no unit suite imports (R164).
  - Tests write the three characters as JavaScript escapes (code points 2028, 2029, and 000D), never as raw characters.
  - `.github/` tests and fixtures never spell a mutation tool name; synthetic add-ons use names such as `fake-mut`. Fake gate scripts read their per-run exit code and stdout from a JSON file outside the repo, as `p10-s01.test.mjs` `setupFixture` does.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R156-07]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:** none
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-30.md R156-07 R122-12 R150-19 R98-12 R128-18 R128-19 R129-13 R147-19 R150-20 R127-15 R126-15 R139-11 R15-12 R135-17 R143-14`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Move integration suites out of tests/unit

- **Kind:** setup
- **Goal:** Every suite in `tests/unit/` is a pure unit suite, and the process, git, and file-system tests run from `tests/integration/`.
- **Depends on:** none
- **Tier:** senior - sets the layout every later split follows
- **Files:** edit `tests/unit/review-scope-cli.test.mjs`; create `tests/integration/review-scope-cli.test.mjs`; edit `tests/unit/landing-audit-cli.test.mjs`; create `tests/integration/landing-audit-cli.test.mjs`; edit `tests/unit/oracle-edit-cli.test.mjs`; create `tests/integration/oracle-edit-cli.test.mjs`; edit `tests/unit/fixture-leak-cli.test.mjs`; create `tests/integration/fixture-leak-cli.test.mjs`; edit `tests/unit/review-round-cli.test.mjs`; create `tests/integration/review-round-cli.test.mjs`; edit `tests/unit/review-round.test.mjs`; edit `tests/unit/fixture-leak.test.mjs`; create `tests/integration/fixture-leak-files.test.mjs`
- **Patterns:** `tests/unit/review-scope-cli.test.mjs:1 - integration suite shape`
- **Decisions:**
  - Move the four `*-cli` suites of `review-scope`, `landing-audit`, `oracle-edit`, and `fixture-leak` whole, with `git mv`. Their relative import paths stay valid.
  - `review-round-cli.test.mjs`: the tests that only parse text in memory move to `tests/unit/review-round.test.mjs`; the tests that run the command line or use temp folders move to `tests/integration/review-round-cli.test.mjs`.
  - `fixture-leak.test.mjs`: the tests that write temp files or change the working folder move to `tests/integration/fixture-leak-files.test.mjs`; the pure tests stay.
  - Test titles and assertions stay as they are. A helper both halves need is copied into each.
  - No product file changes.
- **Do not:** edit `.github/**`, `stryker.config.json`, or any assertion; delete a test
- **Done when:** `node --test "tests/unit/*.test.mjs" "tests/integration/*.test.mjs"` exits 0 with 326 passing tests
- **Stop and report if:** a test cannot move without a product change; the passing count is not 326

## S02 - Split .github/skills/pull-work/scripts/review-scope.mjs into logic and shell

- **Kind:** setup
- **Goal:** The review-scope logic lives in `review-scope-core.mjs`, which the unit suite imports; `review-scope.mjs` keeps git, the file reads, and the command line, with the same behavior.
- **Depends on:** S01
- **Tier:** senior - creates the file S04 edits
- **Files:** edit `.github/skills/pull-work/scripts/review-scope.mjs`; create `.github/skills/pull-work/scripts/review-scope-core.mjs`; edit `tests/unit/review-scope.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round-core.mjs:1 - pure core beside its command line`
- **Decisions:**
  - `review-scope-core.mjs` exports `oraclePaths(planText)`, `excluded(path, oracle)`, and `codePhase(phaseText, oracle)`. It holds `CODE_KIND`, `FILES_LABEL`, `backticked`, and `writtenPaths` without exporting them, and imports only `codeSpans` from `./gate-core.mjs`.
  - Move those declarations with their bodies and comments unchanged. Every regular expression stays as it is; S04 changes one.
  - `review-scope.mjs` imports `codePhase`, `excluded`, and `oraclePaths` from `./review-scope-core.mjs`, drops its `codeSpans` import, and exports nothing. Its other lines stay.
  - In `tests/unit/review-scope.test.mjs` change the import path to the logic file. Where the integration suite alone asserts a behavior of the moved logic, add a unit test for it.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or `tests/integration/**`; change behavior, output, or exit codes
- **Done when:** `node --test tests/unit/review-scope.test.mjs tests/integration/review-scope-cli.test.mjs` exits 0 and `node --test --test-reporter=tap ".github/tools/workflow-core/tests/acceptance/p23-s02.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; an existing assertion must change; same failure after 3 attempts

## S03 - Guardrail bullets holding a separator are kept

- **Kind:** build
- **Goal:** Defect: guardrailBullets drops a bullet holding U+2028 or U+2029 (R156); review-scope.mjs misses a Files path on such a line (R122). Check the card field reader in mutation-round.mjs for the same pattern.
- **Depends on:** S01
- **Tier:** main - one-line change in one product file
- **Scenarios:**
  - R156-07: Given `.github/skills/fake-mut/SKILL.md` holding `## Fix-round guardrails` with four column-0 bullets in order, one holding U+2028, one U+2029, one a lone CR, and one plain, and round 1's Card open, when `mutation-round.mjs check demo P01` runs and the rerun exits `1`, then it exits 3 and the new Card's `Guardrails` holds all four bullets, verbatim and in order.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p30-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round-core.mjs`; edit `tests/unit/mutation-round-core.test.mjs`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p29-s03.test.mjs:1 - round fixture with a fake add-on`
- **Decisions:**
  - In `guardrailBullets`, the bullet pattern gets the flag `s`. The split, the heading test, and the section end stay as they are.
  - Add one unit test asserting with `deepEqual` that bullets holding the three characters come back whole and in order.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or `mutation-round.mjs`; change any other line of `mutation-round-core.mjs`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R156-07" ".github/tools/workflow-core/tests/acceptance/p30-s03.test.mjs"` exits 0 and `node --test tests/unit/mutation-round-core.test.mjs` exits 0; 1 target test
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - A `Files` line holding a separator still names its path

- **Kind:** build
- **Goal:** Defect: guardrailBullets drops a bullet holding U+2028 or U+2029 (R156); review-scope.mjs misses a Files path on such a line (R122). Check the card field reader in mutation-round.mjs for the same pattern.
- **Depends on:** S02
- **Tier:** main - one-line change in one product file
- **Scenarios:**
  - R122-12: Given a `Working Branch` whose completed `build` Card's `Files` line names `src/total.mjs` followed by a note holding U+2028 (then U+2029, then a lone CR), and a commit that changes that file, when `review-scope.mjs sweep calc P04` runs, then it exits 0 and prints `file: src/total.mjs` and `Review scope: main...HEAD (1 files)`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p30-s04.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/review-scope-core.mjs`; edit `tests/unit/review-scope.test.mjs`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p23-s02.test.mjs:1 - sweep fixture on a Working Branch`
- **Decisions:**
  - In `writtenPaths`, the verb pattern gets the flag `s`. The split on `;`, the backtick read, and the bare-path split stay as they are.
  - Add one unit test asserting `codePhase` is true for a `Files` line whose path, backticked and bare, is followed by a note holding each of the three characters.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or `review-scope.mjs`; change any other line of `review-scope-core.mjs`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R122-12" ".github/tools/workflow-core/tests/acceptance/p30-s04.test.mjs"` exits 0 and `node --test tests/unit/review-scope.test.mjs` exits 0; 1 target test
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - A `Gate` `suite` line holding a separator still opens a round

- **Kind:** build
- **Goal:** Defect: guardrailBullets drops a bullet holding U+2028 or U+2029 (R156); review-scope.mjs misses a Files path on such a line (R122). Check the card field reader in mutation-round.mjs for the same pattern.
- **Depends on:** S01
- **Tier:** main - one-line change in one product file
- **Scenarios:**
  - R150-19: Given a phase file whose `Gate` `suite` line holds a backticked `node --test` command followed by prose holding U+2028 (then U+2029, then a lone CR), when `mutation-round.mjs open demo P01` runs and the gate leaves a survivor, then it exits 3 with `Dispatch:` and the new Card's `Done when` holds the same scoped command as for a plain line.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p30-s05.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p28-s03.test.mjs:1 - open fixture that reads Done when`
- **Decisions:**
  - In `gateValue`, pass the flag `'s'` to `new RegExp`; the pattern text stays. `Doc.field` matches by prefix only and stays unchanged.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any other line of `mutation-round.mjs`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R150-19" ".github/tools/workflow-core/tests/acceptance/p30-s05.test.mjs"` exits 0; 1 target test
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - A running slice row holding a separator still counts

- **Kind:** build
- **Goal:** An `in progress` slice row holding U+2028, U+2029, or a lone CR is read as running, so reverting one Card never deletes another running Card's work.
- **Depends on:** S05
- **Tier:** junior - the same flag on two row patterns
- **Scenarios:**
  - R98-12: Given two `in progress` rows, `S02`'s name holding U+2028 (then U+2029, then a lone CR), and uncommitted files of both Cards, when `card-check.mjs demo S01 --revert` runs, then `S02`'s file keeps its content.
  - R128-18: Given an open mutation fix Card whose slice row name holds U+2028, when `mutation-round.mjs open demo P01` runs again, then it exits 2 with `mutation fix round already open:` and the Card ID (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p30-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/card-check.mjs`; edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:102 - inProgressIds`
- **Decisions:** in `inProgressIds` of both files, the row pattern gets the flag `s`. Nothing else changes.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change which paths a revert restores
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R98-12|R128-18" ".github/tools/workflow-core/tests/acceptance/p30-s06.test.mjs"` exits 0; 2 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - Fix-round records holding a separator are read and replaced whole

- **Kind:** build
- **Goal:** A confirmed equivalent whose reason holds a separator still counts toward the waiver cap, and a blocked Gate replaces the whole `Next` line.
- **Depends on:** S06
- **Tier:** junior - two pinned patterns in one file
- **Scenarios:**
  - R129-13: Given confirmed equivalents one more than the waiver cap, one reason holding U+2028, when the round completes, then `mutation-round.mjs` asks the over-cap question (exit 6) exactly as with a plain reason.
  - R128-19: Given a `- Next:` line ending in text that holds U+2028, when the last fix round is exhausted, then `plan.md` holds the line `- Next: blocked <SNN>` and no part of the old line remains.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p30-s07.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p10-s03.test.mjs:238 - exhaustion fixture`
- **Decisions:**
  - In `equivalents`, the `Confirmed equivalents` sub-line pattern gets the flag `s`.
  - In `failRound`, the `Next` replacement pattern becomes `/^- Next:(?:[^\r\n]|\r(?!\n))*/m`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change `MAX_ROUNDS` or `WAIVER_CAP`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R129-13|R128-19" ".github/tools/workflow-core/tests/acceptance/p30-s07.test.mjs"` exits 0; 2 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - The locked-test guard reads whole lines

- **Kind:** build
- **Goal:** The guard protects every `Oracle` path and reads the whole `Next` and `Acceptance tests` lines even when they hold a separator.
- **Depends on:** S01
- **Tier:** junior - the same capture change on four patterns
- **Scenarios:**
  - R147-19: Given a locked plan whose `- Oracle:` line holds U+2028 (then U+2029, then a lone CR) between two backticked paths, and in one more case before the first path, when the guard hook receives an edit of a locked test under any listed path, then it denies the edit (failure).
  - R147-20: Given `Next: fixture repair S06` and S06's `Acceptance tests` line holding U+2028 between two paths, when the hook receives an edit of the second path, then it allows the edit.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p30-s08.test.mjs`
- **Files:** edit `.github/hooks/scripts/guard-locked-tests.mjs`
- **Patterns:** `.github/hooks/scripts/guard-locked-tests.mjs:125 - readLocks`
- **Decisions:**
  - In the `Acceptance tests`, `- Next:`, and `- Oracle:` patterns, replace the capture `(.*)$` with `([^\n]*)`, with no `$`. Keep their flags.
  - In the patch-header pattern of `targetPaths`, replace `(.+)$` with `([^\n]+)`; the existing `trim` removes a trailing CR.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change what the hook allows or denies otherwise
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R147-(19|20)" ".github/tools/workflow-core/tests/acceptance/p30-s08.test.mjs"` exits 0; 2 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - Fix-Card and Gate lines holding a separator are read

- **Kind:** build
- **Goal:** `done-when.mjs` and `mutation-run.mjs` read their `Done when`, `Oracle`, `mutation:`, and `Phase base` lines whole.
- **Depends on:** S01
- **Tier:** junior - pinned patterns
- **Scenarios:**
  - R150-20: Given a fix Card whose `Done when` line holds U+2028 in its prose, and an `Oracle` line holding U+2028 between two paths, when `done-when.mjs tap --card` and `done-when.mjs review` run, then each prints the same commands as for plain lines.
  - R127-15: Given a phase `Gate` line `mutation: skipped - <cause>` whose cause holds U+2028, when `mutation-run.mjs demo P01` runs, then it exits 0 and prints `Mutation: skipped - ` with that cause.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p30-s09.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`; edit `.github/skills/pull-work/scripts/done-when.mjs`; edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs:135 - cardDoneWhen`
- **Decisions:**
  - `cardDoneWhen`'s pattern gets the flag `s`; add one unit test for a `Done when` line holding each character.
  - In `done-when.mjs` `oraclePaths`, the capture `(.*)$` becomes `([^\n]*)` with no `$`.
  - In `mutation-run.mjs`, the `mutation:` and `Phase base` patterns get the flag `s`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any other line
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R150-20|R127-15" ".github/tools/workflow-core/tests/acceptance/p30-s09.test.mjs"` exits 0 and `node --test tests/unit/gate-core.test.mjs` exits 0; 2 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S10 - `Stack:` lines holding a separator are read

- **Kind:** build
- **Goal:** A `Stack:` or `Mutation stack` line holding a separator is still read.
- **Depends on:** S01
- **Tier:** junior - the same flag on three patterns
- **Scenarios:**
  - R126-15: Given an installed add-on whose `- **Mutation stack:** fake-stack` line and the Project Repo's `Stack: fake-stack` line each end in U+2028 (then U+2029, then a lone CR), when `mutation-check.mjs` and `stack-check.mjs` run, then both behave as for plain lines.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p30-s10.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-contract.mjs`; edit `.github/skills/agents-md/scripts/stack-check.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-contract.mjs:10 - stack line patterns`
- **Decisions:** `MUTATION_STACK_LINE` and `STACK_LINE` in `mutation-contract.mjs`, and `STACK_LINE` in `stack-check.mjs`, get the flag `s`. Captured values are still trimmed as today.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any other line
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R126-15" ".github/tools/workflow-core/tests/acceptance/p30-s10.test.mjs"` exits 0; 1 target test
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S11 - Report commands keep rows holding a separator

- **Kind:** build
- **Goal:** `tracked-docs.mjs` and `plan-check.mjs` report a row or threshold that holds a separator instead of skipping it.
- **Depends on:** S01
- **Tier:** junior - one flag in each of two files
- **Scenarios:**
  - R139-11: Given a `Tracked Doc` with two tag lines, one also holding U+2028 (then U+2029, then a lone CR), when `tracked-docs.mjs check` runs, then it reports `more than one tag line` for that file (failure).
  - R15-12: Given a spec `Quality Thresholds` bullet whose name holds U+2028, covered by no completed phase, when `plan-check.mjs` checks a plan at `Next: done`, then it reports that threshold's `Q-` ID as uncovered (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p30-s11.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/tracked-docs.mjs`; edit `.github/skills/pull-work/scripts/plan-check.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/tracked-docs.mjs:24 - grep row parsing`
- **Decisions:** the `git grep` row pattern in `tracked-docs.mjs` and the threshold bullet pattern in `plan-check.mjs` `specIds` get the flag `s`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any other line
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R139-11|R15-12" ".github/tools/workflow-core/tests/acceptance/p30-s11.test.mjs"` exits 0; 2 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S12 - Kill P30 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `5b7a75c20c532cc3094f55d06a3cf9261d03db7a`
- **Targets:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:87` ArrowFunction (survived)
  - `.github/skills/pull-work/scripts/gate-core.mjs:141:Regex#3` - `.github/skills/pull-work/scripts/gate-core.mjs:141` Regex (survived)
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:27:Regex#3` - `.github/skills/pull-work/scripts/mutation-round-core.mjs:27` Regex (survived)
  - `.github/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#7` - `.github/skills/pull-work/scripts/review-scope-core.mjs:30` Regex (survived)
  - `.github/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#5` - `.github/skills/pull-work/scripts/review-scope-core.mjs:30` Regex (survived)
  - `.github/skills/pull-work/scripts/review-scope-core.mjs:34:Regex#2` - `.github/skills/pull-work/scripts/review-scope-core.mjs:34` Regex (survived)
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction` - the default isDir result is only tested for truthiness, so undefined and false behave the same
  - `.github/skills/pull-work/scripts/gate-core.mjs:141:Regex#3` - a greedy (.*) with s and no m always reaches the end of the string, so removing the anchor changes no match or capture
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:27:Regex#3` - removing the anchor after a greedy dot-all (.*) changes nothing
  - `.github/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#7` - removing the anchor after a greedy dot-all (.+) changes nothing
  - `.github/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#5` - one whitespace only leaves extra leading whitespace in the capture, which code-span reading ignores and trim removes
  - `.github/skills/pull-work/scripts/review-scope-core.mjs:34:Regex#2` - the item is trimmed first and only element 0 is used, so both split patterns give the same prefix
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction` - the default isDir returns undefined instead of false, and its only use is a truthiness test, so the output is the same
  - `.github/skills/pull-work/scripts/gate-core.mjs:141:Regex#3` - dropping the end anchor changes nothing: the greedy (.*) with the s flag and no m flag always runs to the end of the string
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:27:Regex#3` - dropping the end anchor changes nothing: the greedy (.*) with the s flag and no m flag always runs to the end of the string
  - `.github/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#7` - dropping the end anchor changes nothing: the greedy (.+) with the s flag and no m flag always runs to the end of the string
  - `.github/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#5` - one whitespace class instead of one-or-more only leaves extra leading whitespace in the capture, which code-span reading ignores and the bare-path trim removes
  - `.github/skills/pull-work/scripts/review-scope-core.mjs:34:Regex#2` - only element 0 of the split is used, and the text before the first whitespace is the same for one or one-or-more whitespace
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap "tests/unit/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/gate-core.mjs:87:ArrowFunction`, `.github/skills/pull-work/scripts/gate-core.mjs:141:Regex#3`, `.github/skills/pull-work/scripts/mutation-round-core.mjs:27:Regex#3`, `.github/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#7`, `.github/skills/pull-work/scripts/review-scope-core.mjs:30:Regex#5`, `.github/skills/pull-work/scripts/review-scope-core.mjs:34:Regex#2`
- **Rerun summary:** Mutation: stryker-node-esm - 3 files, 456 killed, 6 survived, 0 no coverage, score 98.7%
- **Rerun log:** `reports/mutation/stryker.log`

## S13 - Regression cases for S14

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R135-17, R143-14
- **Goal:** Cover the finding that `syncedPlan`, in `land.mjs` and `retire-land.mjs`, does not match a `Tests locked` or `Reconciled` plan line holding U+2028, U+2029, or a lone CR, so the line keeps its old hash after landing. R135-17 failing input: a green `workflow/calc-p02` whose `plan.md` holds `- Tests locked: <sha in backticks> re-locked<U+2028>after repair` and, after a spec edit, `- Reconciled: <sha in backticks> ok<U+2028>done`; after `land.mjs land calc` approves, both lines on `main` hold the landed commit and the rest of each line is unchanged. R143-14 failing input: an approved green fold landed by `retire-land.mjs` whose target `plan.md` holds `- Tests locked: <sha in backticks> re-locked<U+000D>after repair`; after landing, that line on `main` holds the landed commit and the rest is unchanged.
- **Depends on:** none
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p30-s13.test.mjs`
- **Decisions:** tests write U+2028, U+2029, and U+000D as JavaScript escape text, never as raw characters; each new test title starts with its ID in square brackets.
- **Verdict:** approve

## S14 - Review round 1 fix: plan ref-line sync skips a line holding a separator

- **Kind:** fix
- **Goal:** After landing, a `Tests locked` or `Reconciled` plan line holding U+2028, U+2029, or a lone CR holds the landed commit like a plain line (R135, R143).
- **Depends on:** S13
- **Tier:** junior - the same flag on two patterns in two copies
- **Restores:** review - M1: `syncedPlan` matches the `- Tests locked:` and `- Reconciled:` plan lines with `(`.*)$` and no `s` flag, so a line holding a separator keeps its old hash after landing
- **Pre-fix:** 9234d59d33bae71f6c6838c7ad561ce4f165e8ac
- **Files:** edit `.github/skills/pull-work/scripts/land.mjs`; edit `.github/skills/retire-product/scripts/retire-land.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/land.mjs:187 - syncedPlan`
- **Decisions:** in `syncedPlan` of both files, the `- Tests locked:` pattern and the `- Reconciled:` pattern get the flag `s`. The `Phase base` pattern and every other line stay.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any other line
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; targets R135-17, R143-14
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
