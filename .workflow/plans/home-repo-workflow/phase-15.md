# P15 - Restore the [R130-11] copy-layout fixture

- **Outcome:** `[R130-11]` runs `mutation-run.mjs` in its temp copy layout with every module that script loads, so the full Gate suite passes again.
- **Covers:** R130 (restores `[R130-11]`)
- **Invariants:**
  - Every expectation and every test title in `tests/home-repo-workflow/p10-s04.test.mjs` stays unchanged.
  - No product file changes: a real copy layout copies the whole `.github/skills/pull-work/scripts/` folder, so only this fixture's partial copy is wrong.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R130-11]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: the `[R130-11]` title ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: stryker-node-esm (node-esm)

## S01 - Repair fixtures for P10 S04

- **Kind:** test-fix
- **Scope:** fixture
- **Goal:** Defect: tests/home-repo-workflow/p10-s04.test.mjs [R130-11] copies only mutation-run.mjs and mutation-contract.mjs into its temp copy layout. workflow-core P32 S02 made mutation-run.mjs import mutation-result-core.mjs, so the test fails with ERR_MODULE_NOT_FOUND. Repair the fixture: add 'mutation-result-core.mjs' to the copy list at line 97. No expectation changes.
- **Depends on:** none
- **Tier:** main - `test-author` applies the repair in Fixture Repair; no engineer dispatch
- **Restores:** R130-11, owned by P10 S04, which is `completed`
- **Verdict:** approve
- **Acceptance tests:** `tests/home-repo-workflow/p10-s04.test.mjs`
- **Files:** none
- **Patterns:** `tests/home-repo-workflow/p10-s04.test.mjs:97 - the copy list to extend`
- **Decisions:**
  - Line 97 becomes exactly `    for (const file of ['mutation-run.mjs', 'mutation-contract.mjs', 'mutation-result-core.mjs', 'gate-core.mjs']) {`. No other line changes.
  - `gate-core.mjs` is needed too: `mutation-result-core.mjs` line 2 imports `codeSpan` from `./gate-core.mjs`. With only `mutation-result-core.mjs` added, the test still fails with `ERR_MODULE_NOT_FOUND`, now for `gate-core.mjs`. `gate-core.mjs` and `mutation-contract.mjs` import no other repository file, so these four files are the whole set.
  - No `assert` line and no `test(` line is added, removed, or changed.
- **Do not:** edit any other file under `tests/home-repo-workflow/`; edit any product file; change any expectation or test title
- **Done when:** `node --test --test-reporter=tap tests/home-repo-workflow/p10-s04.test.mjs` exits 0; 4 tests run, R130-11 among them
- **Stop and report if:** the test still fails with the four-file list; an expectation would have to change

## S02 - Kill P15 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `61a08f4a56d6e4a0eb3ac6f24c605f2e8af94b78`
- **Targets:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39` ConditionalExpression (survived)
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39` EqualityOperator (survived)
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39` ArithmeticOperator (survived)
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression` - out-of-range sorted[j+1] is undefined and never equals sorted[j]+1, so a true guard ends the loop at the same j
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator` - with <=, j+1 === length reads undefined and the strict comparison is false, so the loop ends the same
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator` - j - 1 < length is always true, reduces to the true-guard case, and the past-the-end read never matches
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression` - guard j + 1 < sorted.length replaced by true; out-of-range sorted[j+1] is undefined and never equals sorted[j]+1, so the loop ends the same
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator` - < changed to <= in the guard; j + 1 === length reads undefined and the strict comparison is false, so the result is the same
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator` - j + 1 changed to j - 1 in the guard; the guard is always true and the past-the-end read is undefined, so the loop result is the same
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `tests/home-repo-workflow`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap "tests/unit/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator`
- **Rerun summary:** Mutation: stryker-node-esm - 3 files, 257 killed, 3 survived, 0 no coverage, score 98.9%
- **Rerun log:** `reports/mutation/stryker.log`
