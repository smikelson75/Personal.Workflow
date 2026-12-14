# P29 - Fix-round `exit 1` retries in-session with add-on guardrails

- **Outcome:** a mutation fix-round rerun that exits `1` without a contract breach becomes a failed round: `mutation-round.mjs check` reverts only that round to its `Round base`, keeps earlier rounds' unit-suite changes, spends one retry, and opens the next fix Card whose `Critique` holds the rerun's `Mutation stopped:` lines and whose `Guardrails` holds the resolved add-on's `## Fix-round guardrails` bullets; a first-run `exit 1` and any contract breach still stop the Gate.
- **Covers:** R155, R156, R126 (`## Fix-round guardrails` section), R128 (`exit 1` is a failed round), R127 (first-run-only stop), Q-no-wiped-tests
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; tests run from the Project Repo root and read the real repository through `C/support/harness.mjs` (`repoRoot`, `read`, `lines`, `files`, `tempRepo`).
  - Tests read skill and agent text only through stable markers (paths, commands, labels, line starts, exact templates), never whole sentences.
  - New production logic that a unit suite imports lives in a file that reads no argv or environment, touches no file, network, or process, writes no stdout or stderr, and sets no exit status; its CLI shell is a separate file covered by acceptance tests (R164).
  - `.github/` tests and fixtures never spell a mutation tool name; synthetic add-ons use names such as `fake-mut`. Fake gate scripts read their per-run exit code and stdout from a JSON file outside the repo, as `p10-s01.test.mjs` `setupFixture` does.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R155-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:** none
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-29.md R155-01 R155-02 R155-03 R155-04 R128-17 Q-no-wiped-tests R156-01 R156-02 R156-03 R156-04 R156-05 R126-14 R127-14 R156-06`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Move locked R127-13 from a rerun `exit 1` to a contract breach

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Locked `[R127-13]` keeps asserting that a fix-round rerun stop reverts every round change and leaves `Next: gate P01`, but drives it with a contract breach, because R155 turns a non-breach rerun `exit 1` into a retried round (S02's R155-01).
- **Depends on:** none
- **Tier:** main - test-fix diff written at Phase Review; never dispatched
- **Restores:** R127-13 - R155 keeps the stop only for a contract breach inside a fix round
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s02.test.mjs`
- **Files:** none
- **Decisions:**
  - In `p10-s02.test.mjs`, test `[R127-13]`: rename the title to `[R127-13] check stops and reverts all round changes when rerun breaks the Mutation Contract`; replace the second `setGate(1, {...})` call with `setGate(0, { files: ['src/a.mjs'], unitSuites: ['test/unit/**/*.test.mjs'], counts: { killed: 0, survived: 1 }, survivors: [SURVIVOR_ARITH], cause: null, log: 'reports/m.log' })`; change the `out[0]` expectation to `'Mutation stopped: gate script broke the Mutation Contract - exit 0 with survivors'`; keep every other line of the file byte-identical.
- **Do not:** change any other test, fixture, or file
- **Done when:** `node --test --test-name-pattern="R127-13" ".github/tools/workflow-core/tests/acceptance/p10-s02.test.mjs"` exits 0 with 1 target test
- **Stop and report if:** another locked test asserts that a non-breach fix-round rerun `exit 1` stops the Gate

## S02 - A fix-round rerun `exit 1` retries in-session

- **Kind:** build
- **Goal:** `mutation-round.mjs check` treats a rerun `exit 1` without a contract breach as a failed round that reverts only the open round and opens the next Card with the `Mutation stopped:` lines as its `Critique`; a breach still stops and reverts every round.
- **Depends on:** none
- **Tier:** senior - creates `mutation-round-core.mjs` and the retry path S03 builds on
- **Scenarios:**
  - R155-01: Given round 1 Card S08 failed with survivors left and its edit to `test/unit/a.test.mjs` kept, and round 2 Card S09 open with its own edit to `test/unit/b.test.mjs`, when `mutation-round.mjs check demo P01` runs and the rerun exits `1` with cause `4 mutants errored at runtime`, then it exits 3, stdout is exactly `Dispatch: S10`, `test/unit/b.test.mjs` equals S09's `Round base`, S09 has `- **Outcome:** round 2 failed - gate rerun exited 1`, S10's `Critique` is exactly one sub-bullet `  - Mutation stopped: 4 mutants errored at runtime`, and S10's `Targets` sub-bullets equal S09's.
  - Q-no-wiped-tests: Given the R155-01 run, when it finishes, then `test/unit/a.test.mjs` is byte-identical to its content after S08's edit, and `git status --porcelain` still lists it.
  - R128-17: Given round 1 Card S03 open, when `check` runs and the rerun exits `1` with cause `incomplete run`, then it exits 3, stdout is `Dispatch: S04`, and S04 has `- **Restores:** mutation - round 2 of 3`.
  - R155-02: Given round 3 Card S10 open and earlier rounds' unit-suite edits uncommitted, when the rerun exits `1` with cause `4 mutants errored at runtime`, then it exits 5, no `## S11` heading exists, S10's `- **Diagnosis:**` line contains `last critique: Mutation stopped: 4 mutants errored at runtime`, `plan.md` holds `- Next: blocked S10`, `test/unit/` equals `HEAD`, and the last stdout line is `Continue: run /work-planner demo in a fresh Conversation.` (failure).
  - R155-03: Given no round open, when `mutation-round.mjs open demo P01` runs and the first gate run exits `1` with cause `fake-mut is not installed`, then it exits 1, stdout's first line is `Mutation stopped: fake-mut is not installed`, the phase file is unchanged, and `git status --porcelain` is empty (failure).
  - R155-04: Given round 2 Card S09 open and S08's unit-suite edit uncommitted, when the rerun exits `0` with a non-empty `survivors`, then `check` exits 1, stdout's first line is `Mutation stopped: gate script broke the Mutation Contract - exit 0 with survivors`, no `## S10` heading exists, and `git status --porcelain` lists no path outside `.workflow/plans/demo/` (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p29-s02.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/mutation-round-core.mjs`; create `tests/unit/mutation-round-core.test.mjs`; edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/fix-commits-core.mjs:1 - pure core beside its CLI`; `tests/unit/fix-commits-core.test.mjs:1 - unit suite shape`; `.github/skills/pull-work/scripts/mutation-round.mjs:376 - failRound`
- **Decisions:**
  - `mutation-round-core.mjs` exports `BREACH_PREFIX = 'Mutation stopped: gate script broke the Mutation Contract - '`, `stoppedLines(stdout)` (every line of `stdout`, split on `\r?\n`, that starts with `Mutation stopped: `, in order, verbatim) and `isBreach(lines)` (true when any line starts with `BREACH_PREFIX`).
  - In `check`, on rerun status 1: `const lines = stoppedLines(stdout)`; when `lines` is empty or `isBreach(lines)`, keep today's path (`revertAll()`, echo stdout, return 1). Otherwise `return failRound(ctx, doc, id, 'gate rerun exited 1', { revert: changed, base, critique: lines, lastCritique: lines })`; echo nothing from the rerun.
  - `failRound` gains option `lastCritique = null`: on exhaustion, when non-null, the `Diagnosis` and `Critique:` stdout line use `lastCritique.join('; ')` instead of the open Card's `Critique` field.
  - Targets of the next Card come from `failRound`'s existing lookup (last `Rerun survivors`, else the open Card's `Targets`); an `exit 1` round writes no `Rerun survivors`, so the failed round's targets carry over.
  - `open` is unchanged: a first-run `exit 1` stops (R127).
- **Do not:** change `mutation-run.mjs`, `mutation-contract.mjs`, `MAX_ROUNDS`, or any other `check` outcome
- **Done when:** `node --test --test-name-pattern="R155-0[1-4]|R128-17|Q-no-wiped-tests" ".github/tools/workflow-core/tests/acceptance/p29-s02.test.mjs"` exits 0 with 6 target tests; `node --test tests/unit/mutation-round-core.test.mjs` exits 0
- **Stop and report if:** a locked test asserts that a fix-round rerun `exit 1` stops the Gate

## S03 - The Card after a reverted `exit 1` round carries add-on guardrails

- **Kind:** build
- **Goal:** The fix Card opened right after an `exit 1` round carries a `Guardrails` label with the resolved add-on's `## Fix-round guardrails` top-level bullets, verbatim and in order; no other fix Card does.
- **Depends on:** S02
- **Tier:** junior - extends S02's core and retry path; every choice pinned
- **Scenarios:**
  - R156-01: Given `.github/skills/fake-mut/SKILL.md` holding `## Fix-round guardrails` with 3 top-level bullets `- Keep each new test under 50 ms.`, `- Never stub \`Date\`.`, `- Assert return values, not logs.`, and round 1 Card S08 open, when the rerun exits `1`, then S09 has a `- **Guardrails:**` line directly after its `Critique` block followed by exactly `  - Keep each new test under 50 ms.`, ``  - Never stub `Date`.``, `  - Assert return values, not logs.` in that order, and S08 has no `- **Guardrails:**` line.
  - R156-02: Given the R156-01 state, when S09's rerun exits `2` with a survivor left unclaimed, then S10 has no `- **Guardrails:**` line.
  - R156-03: Given `fake-mut`'s `SKILL.md` with no `## Fix-round guardrails` heading, when round 1's rerun exits `1`, then `check` exits 3 and the new Card has no `- **Guardrails:**` line.
  - R156-04: Given the R156-01 `SKILL.md`, when `open` writes round 1's Card, and when a later Card follows a round failed by `fail --reason "card stopped"`, then neither Card has a `- **Guardrails:**` line.
  - R126-14: Given a section whose bullets include an indented sub-bullet `  - nested`, a `* star bullet`, and a following `## Repair` heading with `- later` under it, when the next Card is written, then `Guardrails` holds only the column-0 `- ` and `* ` bullets of the section, and contains no `nested` and no `later`.
  - R156-05: Given `WORKFLOW_HOME` set to a temp Home whose `.workflow-core/language-addons/node-esm/fake-mut/` holds a section with bullet `- home rule` and the repo's `.github/skills/fake-mut/SKILL.md` holding `- repo rule`, when the rerun exits `1`, then `Guardrails` holds `  - home rule` and no `repo rule`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p29-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round-core.mjs`; edit `tests/unit/mutation-round-core.test.mjs`; edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round.mjs:199 - buildCard Critique block`; `.github/skills/pull-work/scripts/mutation-contract.mjs:24 - resolveAddon`
- **Decisions:**
  - Core export `guardrailBullets(skillText)`: split on `\r?\n`; the section starts after the first line whose `trimEnd()` equals `## Fix-round guardrails` and ends before the next line starting `# ` or `## `; each line matching `/^[-*] (.*)$/` yields its capture, verbatim; every other line is skipped. No heading -> `[]`.
  - In `mutation-round.mjs`, `guardrailsFor(root)`: `readConfig(root)`; unless `kind === 'addon'` return `[]`; `resolveAddon(root, config.addon)`; `null` -> `[]`; else `guardrailBullets(readFileSync(join(dir, 'SKILL.md'), 'utf8'))`.
  - S02's `exit 1` branch passes `guardrails: guardrailsFor(process.cwd())` to `failRound`; `failRound` gains option `guardrails = []` and passes it to `buildCard`; no other caller passes it.
  - `buildCard` gains `guardrails = []` and writes, right after the `Critique` block, `- **Guardrails:**` plus one `  - <bullet>` per entry only when the array is non-empty.
- **Do not:** write guardrail text of its own or name a mutation tool; change `mutation-contract.mjs`
- **Done when:** `node --test --test-name-pattern="R156-0[1-5]|R126-14" ".github/tools/workflow-core/tests/acceptance/p29-s03.test.mjs"` exits 0 with 6 target tests; `node --test tests/unit/mutation-round-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change

## S04 - `/pull-work` and PHASE-FORMAT describe the in-session retry

- **Kind:** build
- **Goal:** `/pull-work`'s Gate and Mutation Fix Rounds text says only a first-run `exit 1` or a contract breach stops, and a fix-round rerun `exit 1` comes back as `Dispatch: SNN`; PHASE-FORMAT lists the `Guardrails` label.
- **Depends on:** none
- **Tier:** junior - text edits with exact wording pinned
- **Scenarios:**
  - R127-14: Given `.github/skills/pull-work/SKILL.md`, when read, then the `## Gate` step-4 line contains `mutation-round.mjs check` and does not contain `classifies or retries`, and the `## Mutation Fix Rounds` section has a line starting `- Rerun exit 1:` that contains `Round base`, `Dispatch: SNN`, `Mutation stopped:`, and `Guardrails`.
  - R156-06: Given `.github/skills/work-planner/references/PHASE-FORMAT.md`, when read, then its `## Mutation Fix Card` section has a line starting `` - `Guardrails`: `` containing `## Fix-round guardrails`, and its `` - `Critique`: `` line contains `Mutation stopped:`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p29-s04.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Decisions:**
  - SKILL.md Gate step 4: replace `` `/pull-work` never edits the `Mutation Config` and never classifies or retries an exit 1. `` with `` `/pull-work` never edits the `Mutation Config` and never classifies an exit 1; only `mutation-round.mjs check` retries a fix-round rerun's exit 1. ``
  - SKILL.md Mutation Fix Rounds: replace the `- Exit 1:` bullet with `- Exit 1: the first gate run failed or a rerun broke the Mutation Contract; stop as Gate step 4's exit 1 does; the script already reverted every round change.` and add right after it `` - Rerun exit 1: a rerun that exits 1 without a contract breach is a failed round; `check` reverts only that round to its `Round base` and prints `Dispatch: SNN` for the next round, whose `Critique` holds the rerun's `Mutation stopped:` lines and whose `Guardrails` holds the add-on's `## Fix-round guardrails` bullets. ``
  - PHASE-FORMAT: `Critique` bullet becomes `` - `Critique`: the reviewer's critique of the previous round, the rerun's `Mutation stopped:` lines after an `exit 1` round, or `none` ``; add after it `` - `Guardrails`: optional; the resolved add-on's `## Fix-round guardrails` bullets, only on the Card right after an `exit 1` round ``.
- **Do not:** change any other line of either file
- **Done when:** `node --test --test-name-pattern="R127-14|R156-06" ".github/tools/workflow-core/tests/acceptance/p29-s04.test.mjs"` exits 0 with 2 target tests
- **Stop and report if:** a locked test reads the replaced step-4 or `- Exit 1:` wording

## S05 - Kill P29 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `b72f75f8a84c1e40ddbcab8f15cccef0f9b30978`
- **Targets:**
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:23:UnaryOperator` - `.github/skills/pull-work/scripts/mutation-round-core.mjs:23` UnaryOperator (survived)
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:23:ConditionalExpression` - `.github/skills/pull-work/scripts/mutation-round-core.mjs:23` ConditionalExpression (survived)
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:25:EqualityOperator` - `.github/skills/pull-work/scripts/mutation-round-core.mjs:25` EqualityOperator (survived)
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:27:Regex#3` - `.github/skills/pull-work/scripts/mutation-round-core.mjs:27` Regex (survived)
- **Critique:** none
- **Confirmed equivalents:** none
- **Verdict:** reject
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap "tests/unit/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** none
- **Rerun summary:** stryker-node-esm - 1 files, 45 killed, 0 survived, 0 no coverage, score 100.0%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 1 failed - reviewer rejected: tests/unit/mutation-round-core.test.mjs:53 - The expected `['whole']` requires that a column-0 bullet containing U+2028 be dropped. R156 requires every top-level bullet, verbatim and in order, so this pins behavior contrary to the spec. Assert only that the truncated part is never returned, e.g. assert.ok(!guardrailBullets('## Fix-round guardrails\n- head\u2028tail\n- whole').includes('head')); and write the separator as the \u2028 escape.

## S06 - Kill P29 mutation survivors, round 2

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 2 of 3
- **Round base:** `0ce9c393fecaf1592092e6ecaace7a9173ee2324`
- **Targets:** none
- **Critique:**
  - tests/unit/mutation-round-core.test.mjs:53 - The expected `['whole']` requires that a column-0 bullet containing U+2028 be dropped. R156 requires every top-level bullet, verbatim and in order, so this pins behavior contrary to the spec. Assert only that the truncated part is never returned, e.g. assert.ok(!guardrailBullets('## Fix-round guardrails\n- head\u2028tail\n- whole').includes('head')); and write the separator as the \u2028 escape.
- **Confirmed equivalents:** none
- **Verdict:** approve
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap "tests/unit/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** none
- **Rerun summary:** stryker-node-esm - 1 files, 45 killed, 0 survived, 0 no coverage, score 100.0%
- **Rerun log:** `reports/mutation/stryker.log`
