# P32 - The Mutation Contract requires `diff` and `unitSuites`, and mutation fix Cards are compact

- **Outcome:** the Gate stops with a named contract breach when a survivor has no `diff` or a result with survivors has no `unitSuites`, and every mutation stop ends with the command that repairs it; a mutation fix Card lists each `survived` survivor on one line with its exact mutated code and sums up the `no-coverage` survivors in one line per file, in every round.
- **Covers:** R161, R126 (`diff`, `unitSuites` breaches), R153 (`Targets`, `No coverage`), Q-compact-fix-cards, R127 (defect fix: stop lines)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; tests run from the Project Repo root and read the real repository through `C/support/harness.mjs` (`repoRoot`, `read`, `lines`, `files`, `tempRepo`).
  - New mutation logic lives in the pure module `.github/skills/pull-work/scripts/mutation-result-core.mjs`, which reads no argv or environment, touches no file, network, or process, writes no stdout or stderr, and sets no exit status (R164). Its unit suite `tests/unit/mutation-result-core.test.mjs` starts no process and reads or writes no file.
  - A survivor is a no-coverage survivor when its `status` is `no-coverage`; every other survivor is a target survivor.
  - Lines are split on LF and CRLF only, never on U+2028, U+2029, or a lone CR.
  - `.github/` files never spell a mutation tool name; synthetic add-ons use names such as `fake-mut`. Fake gate scripts read their per-run exit code and stdout from a JSON file outside the temp repo, as `p30-s03.test.mjs` `setupFixture` does. Every survivor in a fixture carries a non-empty `diff` unless the missing `diff` is the scenario's fault.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R161-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:** none
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-32.md R161-01 R161-02 R161-03 R126-16 R127-16 R127-17 R153-03 R153-04 R153-05 R153-06 R153-07 R153-08 R153-09 R153-10 R127-18 Q-compact-fix-cards`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Give every survivor in the locked gate fixtures a `diff`

- **Kind:** test-fix
- **Scope:** fixture
- **Goal:** The fake gate results in the locked mutation tests carry a non-empty `diff` on every survivor, so the new breach check (S02) does not fire in fixtures whose fault is something else; every expectation stays the same.
- **Depends on:** none
- **Tier:** main - `test-author` applies the repair in Fixture Repair; no engineer dispatch
- **Restores:** R126-11, R128-01, R128-02, R128-03, R128-04, R128-05, R128-06, R128-07, R127-13, R128-08, R128-09, Q-bounded-mutation-repair, R129-01, R129-02, R129-03, R129-04, R129-05, R129-06, R128-10, R150-05, R150-06, R153-01, R150-14, R150-16, R155-01, Q-no-wiped-tests, R128-17, R155-02, R155-04, R156-01, R156-02, R156-03, R156-04, R126-14, R156-05 (their survivors have no `diff`, which R126 requires); serves S02
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s08.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p10-s01.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p10-s02.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p10-s03.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p10-s04.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p28-s03.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p28-s29.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p28-s33.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p29-s02.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p29-s03.test.mjs`
- **Files:** none
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p28-s03.test.mjs:273 - a survivor with a diff`
- **Decisions:**
  - Each survivor object in these files that has no `diff` gains one property, after `status`: `diff: 'true'` when its `mutator` is `Cond`, else `diff: 'n - 1'`. A helper that builds survivors (`makeSurvivor` in `p10-s04.test.mjs`) gains the property once, with the same rule.
  - A survivor that has a `diff` keeps it. `unitSuites` values stay as they are.
  - No `assert` line and no `test(` line is added, removed, or changed.
- **Do not:** edit any other oracle file or any product file
- **Done when:** the `Restores` tests pass before and after S02 lands
- **Stop and report if:** a listed test needs an expectation change; another locked test returns a survivor with no `diff` from a fake gate script
- **Verdict:** approve

## S02 - The Gate stops on a missing `diff` or `unitSuites`

- **Kind:** build
- **Goal:** `mutation-run.mjs` treats a survivor with no non-empty `diff`, or survivors with an empty `unitSuites`, as a contract breach on any exit code, and every `Mutation stopped:` output ends with its `Continue:` line.
- **Depends on:** S01
- **Tier:** junior - one check and two output lines, all pinned
- **Scenarios:**
  - R161-01: Given a first gate run that exits 2 with one survivor `src/a.mjs:2:10:Cond` that has no `diff`, when `mutation-round.mjs open demo P01` runs, then it exits 1, line 1 is `Mutation stopped: gate script broke the Mutation Contract - survivor src/a.mjs:2:10:Cond has no diff`, no fix Card exists, the plan still holds `- Next: gate P01`, and `git status --porcelain` is empty (failure).
  - R161-02: Given a first gate run that exits 2 with 3 survivors and `"unitSuites": []`, when `open` runs, then it exits 1, line 1 is `Mutation stopped: gate script broke the Mutation Contract - unitSuites is empty with survivors`, no fix Card exists, and the tree is clean (failure).
  - R161-03: Given round 1 is open with an edited unit suite, and its rerun exits 2 with two survivors of which the second, `src/a.mjs:3:10:Arith`, has `"diff": ""`, when `check` runs, then it exits 1, line 1 ends `survivor src/a.mjs:3:10:Arith has no diff`, no second fix Card exists, the unit suite equals HEAD, and the tree is clean (failure).
  - R126-16: Given round 1 is open and its rerun exits 1 with cause `tool crashed` and one survivor `src/a.mjs:2:10:Cond` that has no `diff`, when `check` runs, then it exits 1 with the line 1 of R161-01 and opens no second round, because a breach is never retried (failure).
  - R127-16: Given a gate script that exits 2 with a survivor that has no `diff` and the log `reports/m.log`, which exists, when `mutation-run.mjs demo P01` runs, then stdout is exactly the line 1 of R161-01, `Log: reports/m.log`, and `Continue: run /fake-mut in a fresh Conversation.`; with stdout that is not one JSON line, it is exactly `Mutation stopped: gate script broke the Mutation Contract - stdout is not one JSON line` and the same `Continue:` line (failure).
  - R127-17: Given the enabled Gate line `mutation: fake-mut (fake-stack)`, and a `Mutation Config` that is missing, then invalid (`{"addon": "fake-mut", "args": "x"}`), then names `fake-mut` while it is not installed, when `mutation-run.mjs demo P01` runs, then each stdout is exactly 2 lines: its `Mutation stopped:` line as today and `Continue: run /fake-mut in a fresh Conversation.` (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p32-s02.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`; create `.github/skills/pull-work/scripts/mutation-result-core.mjs`; create `tests/unit/mutation-result-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round-core.mjs:1 - a pure module beside its command line`; `tests/unit/mutation-round-core.test.mjs:1 - its unit suite`; `.github/skills/pull-work/scripts/mutation-run.mjs:166 - the three stop lines of an exit 1`
- **Decisions:**
  - `mutation-result-core.mjs` exports `resultBreach({ survivors, unitSuites })`. It returns `survivor <id> has no diff` for the first entry of `survivors` whose `diff` is not a string or is `''`, else `unitSuites is empty with survivors` when `survivors` is non-empty and `unitSuites` is empty, else `null`. Read an entry's fields with `?.`, so a `null` entry is a survivor with no `diff`. A `diff` of one space is valid.
  - `runGate` calls it right after the `exit 1 with no cause` check and before the log check, on exit codes 0, 1, and 2, so the existing `exit 0 with survivors` detail still comes first.
  - A breach prints its `Mutation stopped:` line, then `Log: <log>` when the parsed result's `log` is a string and that path exists, then `Continue: run /<addon> in a fresh Conversation.` with the `Mutation Config`'s `addon`. This applies to every breach detail.
  - A missing config, an invalid config, and an add-on that is not installed print their `Mutation stopped:` line, then the same `Continue:` line with `<A>` read from the Gate mutation line: the text before its first space.
  - Exit codes, stderr, and exit-0 and exit-2 stdout do not change.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `mutation-round.mjs`, or `mutation-contract.mjs`; add any other result validation; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R161-0[123]|R126-16|R127-1[67]" ".github/tools/workflow-core/tests/acceptance/p32-s02.test.mjs"` exits 0 and `node --test --test-reporter=tap tests/unit/mutation-result-core.test.mjs` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 6 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - The round 1 Card lists exact targets and sums up no-coverage survivors

- **Kind:** build
- **Goal:** The fix Card that `mutation-round.mjs open` writes has one `Targets` line per target survivor with its exact `diff`, and one `No coverage` line per file with no-coverage survivors.
- **Depends on:** S02
- **Tier:** junior - pure formatting functions with pinned output
- **Scenarios:**
  - R153-03: Given a result with 12 `survived` survivors and 200 `no-coverage` survivors in `src/report.mjs` and `src/format.mjs`, when `open` writes the Card, then `Targets` has 12 lines, `No coverage` has 2 lines, `src/format.mjs` first, and no `no-coverage` survivor's `id` is on the Card.
  - R153-04: Given `no-coverage` survivors on `src/report.mjs` lines 41, 10, 12, 31, 11, and 40, when `open` writes the Card, then `No coverage` is exactly ``  - `src/report.mjs` - 6 no-coverage mutants on lines 10-12, 31, 40-41``; and given two more on line 31, then the count is 8 and the ranges are the same.
  - R153-05: Given 4 `survived` survivors of `src/a.mjs` line 2 and mutator `Cond` whose `diff`s are `n >= 0`, the template literal `` `a${n}` `` with its backticks, the two lines `{` and `}` joined by LF, and ` x ` with one space at each end, when `open` writes the Card, then each `Targets` line is ``  - `<id>` - `src/a.mjs:2` Cond -> `` followed by, in order: `` `n >= 0` ``; ``` `` `a${n}` `` ```; `` `"{\n}"` (JSON string) `` with a backslash and an `n`; and `` `" x "` (JSON string) ``.
  - R153-06: Given a result whose survivors are all `survived`, when `open` writes the Card, then every survivor is under `Targets` and no line starts `- **No coverage:**`; given a result whose survivors are all `no-coverage`, then the Card holds `- **Targets:** none` and the `No coverage` lines.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p32-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`; edit `.github/skills/pull-work/scripts/mutation-result-core.mjs`; edit `tests/unit/mutation-result-core.test.mjs`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Patterns:** `.github/skills/pull-work/scripts/gate-core.mjs:187 - codeSpan, a pure helper to import`; `.github/skills/pull-work/scripts/mutation-round.mjs:209 - buildCard's optional labels`
- **Decisions:**
  - `mutation-result-core.mjs` exports `targetLines(survivors)`: one string per target survivor, in the gate result's order: `  - <id span> - <file:line span> <mutator> -> <diff>`. The spans use `codeSpan` from `gate-core.mjs`.
  - `<diff>` is `codeSpan(diff)`. When `diff` holds LF, CR, U+2028, or U+2029, or `diff !== diff.trim()`, it is `codeSpan(JSON.stringify(diff))` with U+2028 and U+2029 written as ` ` and ` `, followed by ` (JSON string)`.
  - `mutation-result-core.mjs` exports `noCoverageLines(survivors)`: one string per file with no-coverage survivors, files in ascending code-unit order: `  - <file span> - <n> no-coverage mutants on lines <ranges>`. `<n>` counts survivors. `<ranges>` joins with `, ` the ascending distinct line numbers, consecutive runs of 2 or more as `<a>-<b>`. The word `mutants` is the same for 1.
  - `buildCard` takes `noCoverage` (default `[]`) and, right after `Targets`, writes `- **No coverage:**` and those lines; an empty list writes no label. With the label, the `Goal` line gains the sentence ` A unit-suite assertion covers each line range under No coverage.` at its end.
  - The Card's `Decisions` line gains at its end `; in a Targets line the code after -> replaces the original code`.
  - `open` passes `targetLines(result.survivors)` and `noCoverageLines(result.survivors)`.
  - In `PHASE-FORMAT.md` `## Mutation Fix Card`, the `Targets` bullet becomes ``- `Targets`: one line per `survived` survivor the round must kill: its `id`, `file:line`, mutator, and exact mutated code; code holding a line break or outer spaces is a JSON string, marked `(JSON string)` ``, and after it a new bullet ``- `No coverage`: optional; one line per file with its count of `no-coverage` survivors and their line ranges; they have no `id` on the Card and cannot be claimed in that round``.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or `gate-core.mjs`; change `check`, `fail`, `verdict`, or `cap`; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R153-0[3456]" ".github/tools/workflow-core/tests/acceptance/p32-s03.test.mjs"` exits 0 and `node --test --test-reporter=tap tests/unit/mutation-result-core.test.mjs` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 4 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - Later rounds stay compact

- **Kind:** build
- **Goal:** `check`, `fail`, and `verdict` carry no-coverage survivors between rounds as per-file lines, never as `id`s, and count them in the round's result.
- **Depends on:** S03
- **Tier:** senior - changes how failed rounds choose the next targets, across four exits of one 710-line script
- **Scenarios:**
  - R153-07: Given round 1's Card S03 and a rerun that leaves `src/a.mjs:9:2:Arith` `survived` (`diff` `n - 1`) and 2 `no-coverage` survivors on `src/b.mjs` lines 4 and 5, when `check` runs, then it prints `Dispatch: S04`; S04's `Targets` is exactly the one line ``  - `src/a.mjs:9:2:Arith` - `src/a.mjs:9` Arith -> `n - 1` ``, its `No coverage` is exactly ``  - `src/b.mjs` - 2 no-coverage mutants on lines 4-5``; and S03's `Outcome` is `round 1 failed - survivors remain: src/a.mjs:9:2:Arith; src/b.mjs - 2 no-coverage mutants on lines 4-5`.
  - R153-08: Given round 1's Card sums up `src/b.mjs:4:1:Cond` as no-coverage, and the rerun returns only that mutant, now `survived`, when `check --claim "src/b.mjs:4:1:Cond=same result"` runs, then the claim is not accepted: it exits 3, S03 has no `Claims` label, stderr holds `claim ignored: src/b.mjs:4:1:Cond is not under Targets of S03`, and S04's `Targets` holds that mutant's exact line.
  - R153-09: Given round 2's Card S04 of R153-07, when its rerun exits 1 without a breach, then round 3's Card S05 has `Targets` and `No coverage` lines equal to S04's; and the same holds when round 2 ends with `fail --reason "card stopped"` instead.
  - R153-10: Given round 3's rerun still leaves the survivors of R153-07, when `check` runs, then it exits 5, prints ``Survivors: `src/a.mjs:9:2:Arith`; src/b.mjs - 2 no-coverage mutants on lines 4-5``, and the blocked Card's `Diagnosis` holds the same list after `remaining survivors: ` (failure).
  - R127-18: Given round 1's Card with 2 `Targets` lines and 3 no-coverage survivors in `src/b.mjs`, when the rerun exits 0 and the verdict is `approve`, then the Brief lines hold `Mutation fixes: 1 rounds, 5 survivors killed, 0 equivalents`.
  - Q-compact-fix-cards: Given a first gate run and a round 1 rerun that both return 29 `survived` and 200 `no-coverage` survivors in 3 files, when round 1's and round 2's Cards are written, then each Card's `Targets` and `No coverage` lines together number exactly 32.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p32-s04.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`; edit `.github/skills/pull-work/scripts/mutation-result-core.mjs`; edit `tests/unit/mutation-result-core.test.mjs`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round.mjs:418 - failRound picks the next targets from the last Rerun survivors`
- **Decisions:**
  - After a rerun that exits 2, `check` writes `- **Rerun survivors:**` with the target survivors' `id`s only, or `none`, and, right after it, when no-coverage survivors remain, `- **Rerun no coverage:**` with `noCoverageLines` as sub-bullets. A rerun that exits 0 writes no `Rerun no coverage`.
  - A round passes only when every target survivor is accounted for, as today, and no no-coverage survivor remains.
  - `check` accepts a `--claim` only when its `id` is under `Targets` of the open Card. Any other claim is not written under `Claims`, accounts for nothing, and prints `claim ignored: <id> is not under Targets of <SNN>` on stderr; the exit code does not change for it.
  - `failRound` takes the next Card's `No coverage` lines from the same Card it takes the targets from: the last Card of this run with `Rerun survivors` gives its `Rerun no coverage` lines (none when the label is absent); with no such Card, the failed Card's `No coverage` lines. It copies the lines unchanged.
  - The next Card's `Targets` lines come from `targetLines` for the rerun's survivors, replacing the `(<status>)` text in the `known` map.
  - A survivor list in text is `<ids joined with ", ">` and then each no-coverage line's text without its bullet and backticks, the parts joined with `; `; an empty part is left out. The `Outcome` line writes the `id`s plain; `Survivors:` and `Diagnosis` write them in backticks, and `none` when the whole list is empty.
  - `mutation-result-core.mjs` exports `noCoverageCount(lines)`, the sum of the counts in `No coverage` lines, read from the last ` - <n> no-coverage mutants on lines ` of each line. `passRound` counts `survivors killed` as the first Card's targets plus that sum, minus the equivalents.
  - In `PHASE-FORMAT.md` `## Mutation Fix Card`, the `Rerun survivors` bullet says it lists `survived` survivor `id`s only, and after it comes ``- `Rerun no coverage`: optional; the `No coverage` lines still left after the rerun``.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `gate-core.mjs`, or `mutation-run.mjs`; change `MAX_ROUNDS` or `WAIVER_CAP`; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R153-0[789]|R153-10|R127-18|Q-compact-fix-cards" ".github/tools/workflow-core/tests/acceptance/p32-s04.test.mjs"` exits 0 and `node --test --test-reporter=tap tests/unit/mutation-result-core.test.mjs` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 6 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - Kill P32 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `bd53bdb7185c0b436740dcc9bb360d2bf5596c8f`
- **Targets:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39` EqualityOperator (survived)
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39` ConditionalExpression (survived)
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39` ArithmeticOperator (survived)
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:67:Regex#2` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:67` Regex (survived)
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:76:Regex` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:76` Regex (survived)
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator` - j + 1 <= length only reads sorted[length] as undefined, and undefined === sorted[j] + 1 is always false, so the loop exits at the same j
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression` - replacing the bound check with true is the same case, because the out-of-range read makes the equality false
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator` - j - 1 < length is always true for j <= length-1, so it reduces to the true case
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator` - j + 1 < sorted.length changed to <= only reads sorted[j+1] as undefined at the end, and undefined === sorted[j] + 1 is always false, so the loop exits the same way
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression` - replacing the bound check j + 1 < sorted.length with true is unobservable: the out-of-range read gives undefined, which never equals a number plus 1
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator` - j + 1 changed to j - 1 in the bound check makes it always true, the same unobservable case as the out-of-range read
- **Files:** edit `tests/unit/**/*.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap "tests/unit/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator`
- **Rerun summary:** Mutation: stryker-node-esm - 3 files, 257 killed, 3 survived, 0 no coverage, score 98.9%
- **Rerun log:** `reports/mutation/stryker.log`

## S06 - Kill P32 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `b03aa9ddb405746851f233436916f3de45625843`
- **Targets:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39` EqualityOperator -> `j + 1 <= sorted.length`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39` ArithmeticOperator -> `j - 1`
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression` - the mutant true differs only when j + 1 >= sorted.length, where sorted[j+1] is undefined and sorted[j] + 1 is never undefined, so the equality is false and the loop stops as in the original
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator` - <= differs from < only at j + 1 === sorted.length, where the read is out of range and undefined === sorted[j] + 1 is false, so the loop stops the same way
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator` - j - 1 < sorted.length differs only when j = length - 1, where it reads sorted[length] as undefined, so the comparison is false and the loop stops at the same j
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression` - the bounds check can be true because sorted[j+1] is undefined past the end and undefined === number is false, so the loop ends the same way
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator` - j + 1 <= sorted.length only adds the case j + 1 === length where sorted[j+1] is undefined and the equality is false, so the loop ends the same way
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator` - j - 1 < sorted.length is always true while j < length, the same as the true mutant, and the undefined comparison still ends the loop at the end of the array
- **Files:** edit `tests/unit/mutation-config-core.test.mjs`; edit `tests/unit/mutation-gate-core.test.mjs`; edit `tests/unit/mutation-result-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/mutation-config-core.test.mjs tests/unit/mutation-gate-core.test.mjs tests/unit/mutation-result-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ConditionalExpression`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:EqualityOperator`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:39:ArithmeticOperator`
- **Rerun summary:** Mutation: stryker-node-esm - 3 files, 257 killed, 3 survived, 0 no coverage, score 98.9%
- **Rerun log:** `reports/mutation/stryker.log`
