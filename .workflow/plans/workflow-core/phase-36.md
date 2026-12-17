# P36 - Cards run only their own tests

- **Outcome:** `/pull-work` runs only a Card's own tests before, during, and after the Card. A wrongly tagged regression draft gets one retry. A `Review` round locks all its regression tests, then runs its fix Cards in parallel.
- **Covers:** R150, R169, R147, R173, R145 (scoped, locked-first fix Cards), Q-flat-per-card-test-cost, Q-bounded-tag-retry
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; tests run from the Project Repo root.
  - A `-core.mjs` file is pure: no argv, environment, file, network, process, stdout, stderr, or exit status. Its unit suite starts no process and touches no file.
  - Every printed command means the same in POSIX sh and PowerShell 7+ (ADR 0005). Card code spans follow ADR 0006.
  - `done-when.mjs` is read-only and runs no git and no test.
  - A `Done when` line written before this phase, with `{regression-exclude}`, still materializes through `tap --card` unchanged.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R150-22]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R147, R150, R169, R173: that `/pull-work` dispatches agents in the pinned order and number, and runs nothing wider, is agent behavior. The skill-line scenarios of S04, S05, and S06 check the lines that order it.
- **Planning sweeps:**
  - Locked tests: [R150-02] .github/tools/workflow-core/tests/acceptance/p28-s02.test.mjs - S01; [R150-03] .github/tools/workflow-core/tests/acceptance/p28-s02.test.mjs - S01; [R150-04] .github/tools/workflow-core/tests/acceptance/p28-s02.test.mjs - S01; [R152-14] .github/tools/workflow-core/tests/acceptance/p28-s23.test.mjs - S01; [R150-07] .github/tools/workflow-core/tests/acceptance/p28-s05.test.mjs - S01; [R122-04] .github/tools/workflow-core/tests/acceptance/p08-s07.test.mjs - S01; [R150-08] .github/tools/workflow-core/tests/acceptance/p28-s07.test.mjs - S01; [R150-20] .github/tools/workflow-core/tests/acceptance/p30-s09.test.mjs - S01
  - Sibling rules: not applicable - no Card changes a rule about a clean tree, `git status --porcelain`, or reverting changes
  - Path case: not applicable - no Card compares paths reported by Git
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-36.md R150-22 R150-23 R150-24 R150-25 R150-26 R150-27 R150-28 R150-29 Q-flat-per-card-test-cost R169-01 R169-02 R169-03 R169-04 R169-05 R169-06 R150-30 R150-31 R150-32 R150-33 R150-34 R169-07 R169-08 R147-27 R147-28 R147-29 R147-30 R147-31 R147-32 Q-bounded-tag-retry R173-01 R173-02 R173-03 R173-04 R150-35 R169-09 R169-10 R150-36`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Retire the locked whole-Oracle `review` assertions

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** The locked tests stop asserting that a review fix Card runs the whole `Oracle` through `done-when.mjs review`, which R150 retires.
- **Depends on:** none
- **Tier:** main - the edit is the diff approved at Phase Review
- **Restores:** R150-02, R150-03, R150-04, R152-14, R150-07, R122-04, R150-08, R150-20
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p28-s02.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p28-s23.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p28-s05.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p08-s07.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p28-s07.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p30-s09.test.mjs`
- **Files:** none
- **Decisions:**
  - Both `USAGE` constants (`p28-s02`, `p28-s23`) become this line: `` usage: node done-when.mjs mutation <slug> <PNN> <path>... | own <slug> <PNN> <SNN> | before <slug> <PNN> <SNN> | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"] ``
  - R150-02 now asserts that `review calc P05 tests/unit/parser.test.mjs` exits 2 with the usage line and prints nothing on stdout.
  - R150-03 keeps its `mutation` half and drops its `review` half. R150-20 keeps its `tap --card` half and drops its `review` half; S02's R150-27 covers an `Oracle` line that holds U+2028.
  - R150-07 and R122-04 expect `node .github/skills/pull-work/scripts/done-when.mjs own <slug> <PNN> <SNN>` where they expected the `review` command.
  - R150-08 expects the marker `done-when.mjs own` where it expected `done-when.mjs review`.
- **Do not:** change any other test, title ID, or helper
- **Done when:** the Developer approves the diff at Phase Review

## S02 - `done-when.mjs own` prints a Card's own tests

- **Kind:** build
- **Goal:** `done-when.mjs own <slug> <PNN> <SNN>` reads the Card and prints one command line per group of its own tests, for every Card kind that R150 defines, and the `review` verb is gone.
- **Depends on:** S01
- **Tier:** senior - new parsing and selection rules that S03 builds on
- **Scenarios:**
  - R150-22: Given `build` Card S02 owning `R3-01` and `R3-02` with `Acceptance tests` `tests/acceptance/p04-s02.test.mjs` and the folder `tests/acceptance/fixtures/p04-s02/`, and `Files` `src/parser.mjs` and `tests/unit/parser.test.mjs`, when `own calc P04 S02` runs, then it exits 0 and prints exactly `node --test --test-reporter=tap --test-name-pattern="\[(R3-01|R3-02)\]" tests/acceptance/p04-s02.test.mjs` and then `node --test --test-reporter=tap tests/unit/parser.test.mjs`.
  - R150-23: Given a `verify` Card, a `Scope: regression` Card with `Adds: R3-05, R3-06`, and a `Scope: fixture` Card with `Restores: R3-01`, when `own` runs for each, then each prints one line that selects exactly those IDs in that Card's `Acceptance tests`.
  - R150-24: Given review fix Card S11 that depends on regression Card S10 (`Adds: R3-05` in `tests/acceptance/p04-s10.test.mjs`) and lists `tests/unit/parser.test.mjs` in `Files`, when `own calc P04 S11` runs, then it prints the `R3-05` line for `p04-s10.test.mjs` and the `tests/unit/parser.test.mjs` line, and nothing else.
  - R150-25: Given review fix Card S12 with `Files` `.github/skills/calc/SKILL.md` and no regression case, when `own calc P04 S12` runs, then it prints exactly `git diff --check HEAD -- .github/skills/calc/SKILL.md`.
  - R150-26: Given `Triage` fix Card S14 whose `Restores` names `R1-04` (owned by a `phase-01.md` Card), `R2-02` in `tests/ledger/total.test.mjs`, and the whole file `tests/integration/run.test.mjs`, when `own calc P04 S14` runs, then it prints one line selecting `R1-04` in the owner's test file, one line selecting `R2-02` in the ledger file, and one line running `tests/integration/run.test.mjs`.
  - R150-27: Given a Card whose `Files` lists `tests/unit/a.test.mjs`, `tests/cli/b.test.mjs`, a helper `tests/unit/helpers.mjs`, and one test file under each of two paths of a `Plan`'s `Oracle` line that U+2028 separates, when `own` runs, then its suite line names only `tests/unit/a.test.mjs` and `tests/cli/b.test.mjs`.
  - R150-28: Given the suite `npx mocha "test/**/*.spec.js"` and the Harness run line text ``select `--grep "<ids>"` ``, when `own` runs for a `build` Card, then it prints `npx mocha --grep "R3-01|R3-02" test/p04-s02.spec.js`. With no select text it exits 3 (failure).
  - R150-29: Given a `setup` Card, a mutation fix Card, an unknown Card ID, and a fix Card that restores an ID no Card owns, when `own` runs for each, then each exits 3 with its one stop line on stdout. `review calc P04` and a call with no arguments exit 2 with the usage line on stderr (failure).
  - Q-flat-per-card-test-cost: Given the R150-22 repository, when 3 test files are added to the `Oracle` and 1 to a sibling `Product`, then the `own` output for S02 is unchanged and holds no `*` and no `Oracle` folder.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p36-s02.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/own-tests-core.mjs`; create `tests/unit/own-tests-core.test.mjs`; edit `.github/skills/pull-work/scripts/done-when.mjs`; edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/oracle-edit-core.mjs:15 - parseCard: pure Card field parsing`; `.github/skills/pull-work/scripts/done-when.mjs:43 - scoped: reads the suite line and maps errors to exit 3`; `.github/skills/pull-work/scripts/gate-core.mjs:101 - scopeSegment: where the select option goes`; `tests/unit/oracle-edit.test.mjs:1 - unit suite of a -core file`
- **Decisions:**
  - A mutation fix Card is a `fix` Card whose `Restores` starts with `mutation`.
  - Usage line, printed on stderr with exit 2: `` usage: node done-when.mjs mutation <slug> <PNN> <path>... | own <slug> <PNN> <SNN> | before <slug> <PNN> <SNN> | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"] ``. Until S03 is built, `before` exits 2. `review` exits 2.
  - `own-tests-core.mjs` holds the pure logic: Card parsing, the test-file rule, and the selection rules. `done-when.mjs` reads the files and passes their text in. Card headings and fields split only at a line feed, so U+2028, U+2029, and a lone CR stay inside a line.
  - `scopeCommand(suite, paths, { select = '', isDir })`: `select` replaces `review`. A non-empty `select` goes right after the runner prefix, for every runner. Replace the two unit tests that use `review: true`; keep every other unit test.
  - A test file is a path whose base name matches `*.test.*`, `*.spec.*`, `*_test.*`, `test_*.*`, `*Test.*`, or `*Tests.*`.
  - Own IDs come from `Scenarios` (`build`, `verify`), `Adds` (`Scope: regression`), or `Restores` (other `test-fix`). They run in the Card's `Acceptance tests` that are test files. When none is a test file, every entry that does not end in `/` is used.
  - Suites are the test files in `Files` that lie under no `Oracle` path of any `.workflow/plans/*/plan.md`. They run whole, on one line, after the ID lines, for `build` and `fix` Cards.
  - `fix` with `Restores` starting `review`: the own IDs are the `Adds` of each `Depends on` Card with `Scope: regression`, in that Card's `Acceptance tests`. With no such ID and no suite, the line is `git diff --check HEAD -- <every Files path>`.
  - Any other `fix`: `Restores` entries are separated by a comma, and ` in ` binds only the ID directly before it. Entries are a bare `<ID>`, `<ID>` followed by ` in ` and one backticked path, or one backticked path. Other words, and a backticked path that is not a test file, are prose. A bare ID runs in the `Acceptance tests` of the Card that owns it through `Scenarios` or `Adds` in any phase file of the plan. A backticked path runs whole. IDs with the same path list share one line; lines follow first appearance.
  - Select text: for a Node runner `--test-name-pattern="\[(<ID>|<ID>)\]"`. One ID keeps the group: `"\[(R1-04)\]"`. For another runner, the code span after `select` or `select with` on the Harness `  - run:` line, with `<ids>` or `<regex>` replaced by the IDs joined with `|`.
  - Paths print through the quoting that `scopeCommand` uses, in the `git diff --check` line too. Every command gets `withTap`.
  - Stop lines (stdout, exit 3): `done-when: no Card <SNN> in <file>`; `done-when: no Gate suite line in <file>`; `done-when: <SNN> is a setup Card; name each suite file in its Done when by hand`; `done-when: <SNN> is a mutation fix Card; mutation-round.mjs writes its Done when`; `done-when: <SNN> has no own test`; `done-when: no Card owns <ID>; write it as <ID> in its backticked test path`; `done-when: no select option on the Harness run line`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change the output of `mutation` or `tap`; add dependencies; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-22|R150-23|R150-24|R150-25|R150-26|R150-27|R150-28|R150-29|Q-flat-per-card-test-cost)\]" .github/tools/workflow-core/tests/acceptance/p36-s02.test.mjs` exits 0 and `node --test --test-reporter=tap tests/unit/own-tests-core.test.mjs tests/unit/gate-core.test.mjs` exits 0; 9 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - `done-when.mjs before` prints the Pre-Dispatch tests

- **Kind:** build
- **Goal:** `done-when.mjs before <slug> <PNN> <SNN>` prints what must run before Dispatch and the expected result, and nothing wider.
- **Depends on:** S02
- **Tier:** senior - removes paths from existing commands, where a wrong cut runs too much
- **Scenarios:**
  - R169-01: Given `build` Card S02 owning `R3-01` and `R3-02` with `tests/unit/parser.test.mjs` in `Files`, when `before calc P04 S02` runs, then it exits 0 and prints `Pre-Dispatch: fails` and then only the ID line for `tests/acceptance/p04-s02.test.mjs`.
  - R169-02: Given review fix Card S11 that depends on a regression Card, and a mutation fix Card, when `before` runs for each, then each prints exactly `Pre-Dispatch: none`.
  - R169-03: Given `Triage` fix Card S14 with `Restores: R1-04` and a unit suite in `Files`, when `before` runs, then it prints `Pre-Dispatch: fails` and only the `R1-04` line.
  - R169-04: Given a `verify` Card, when `before` runs, then it prints `Pre-Dispatch: passes` and its ID line.
  - R169-05: Given a `setup` Card whose `Done when` runs the existing `tests/unit/a.test.mjs` and `tests/unit/new.test.mjs`, which `Files` lists as `create`, when `before` runs, then it prints `Pre-Dispatch: runs` and one line without `new.test.mjs`. When `new.test.mjs` is the only test, it prints exactly `Pre-Dispatch: none`.
  - R169-06: Given review fix Card S12 with no regression case, when `before` runs, then it prints `Pre-Dispatch: runs` and its `Done when` command. For a `test-fix` Card and an unknown Card it exits 3 with one stop line (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p36-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/own-tests-core.mjs`; edit `tests/unit/own-tests-core.test.mjs`; edit `.github/skills/pull-work/scripts/done-when.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/done-when.mjs:59 - card: reads and materializes a Card's Done when`
- **Decisions:**
  - The first stdout line is `Pre-Dispatch: <word>`. `fails`: the listed IDs run and at least one fails. `passes`: they all pass. `runs`: each command only has to run. `none`: there is no test to run, and no command line follows.
  - `build` and `verify`: the ID line of `own`. `fix` other than review and mutation: the lines of `own` for `Restores`, without the `Files` suites.
  - `setup`, and a review fix Card with no regression dependency: the Card's own `Done when` through `materialize` with no exclusion IDs. Each test file that `Files` lists as `create` is removed from every command. A command that loses a path and has no argument left after its runner prefix is dropped.
  - Stop lines (stdout, exit 3): `done-when: no Card <SNN> in <file>`; `done-when: Card <SNN> has no Done when command`; `done-when: <SNN> is a test-fix Card; Fixture Repair runs it`; and the stops of `own`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change the output of `own`, `mutation`, or `tap`; add dependencies; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R169-01|R169-02|R169-03|R169-04|R169-05|R169-06)\]" .github/tools/workflow-core/tests/acceptance/p36-s03.test.mjs` exits 0 and `node --test --test-reporter=tap tests/unit/own-tests-core.test.mjs` exits 0; 6 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - The skills use a Card's own tests everywhere

- **Kind:** build
- **Goal:** `/work-planner` writes each new `Done when` from `done-when.mjs own`, and `/pull-work` runs only `before` before Dispatch and the same `Done when` after the Card.
- **Depends on:** S03
- **Tier:** junior - text edits with every marker pinned
- **Scenarios:**
  - R150-30: Given PHASE-FORMAT, then its `- **Done when:**` schema line names `done-when.mjs own <slug> <PNN> <SNN>` and `never an Oracle folder or a glob`, and the skeleton's `- **Done when:**` line holds no `{regression-exclude}`.
  - R150-31: Given PHASE-FORMAT `## Materializing Done When`, then one line states that a newly written `Done when` holds no `{regression-exclude}` and that a Card written earlier materializes as before.
  - R150-32: Given `work-planner` `SKILL.md`, then Plan mode has one `4b. Done when:` line that names `done-when.mjs own <slug> <PNN> <SNN>` and the by-hand rule for `setup` Cards.
  - R150-33: Given `pull-work` `SKILL.md` `## Dispatch`, then step 5 says the check runs the same `Done when` and `nothing wider`, and one `- Older tests:` line says a break outside the Card's own tests does not stop the Card and goes to `Triage`.
  - R150-34: Given `pull-work`, `work-planner`, and PHASE-FORMAT, then the Review `  - Exit 0: write one ` line names `done-when.mjs own <slug> <PNN> <SNN>`, and no file names `done-when.mjs review`.
  - R169-07: Given PHASE-FORMAT `## Pre-Dispatch Check`, then it names `done-when.mjs before <slug> <PNN> <SNN>` and has one bullet for each of `fails`, `passes`, `runs`, and `none`, and no line says the materialized `Done when` runs there.
  - R169-08: Given `pull-work` `## Dispatch` step 2, then it names `done-when.mjs before <slug> <PNN> <SNN>`, `at least one fails`, and `blocked`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p36-s04.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`; edit `.github/skills/work-planner/SKILL.md`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:67 - Dispatch step 2`; `.github/skills/work-planner/SKILL.md:91 - a lettered Plan step`; `.github/skills/work-planner/references/PHASE-FORMAT.md:78 - Pre-Dispatch Check`
- **Decisions:**
  - Every command in these files is written with its full path, `node .github/skills/pull-work/scripts/done-when.mjs <verb> <slug> <PNN> <SNN>`.
  - PHASE-FORMAT `Done when` schema line: each code span is one command, as today. Its commands are the output lines of `own`. They name test files one by one, never an Oracle folder or a glob. A `setup` Card names each suite its change affects by file path, written by hand. Keep the two sentences on code spans and fences. The skeleton shows the two-line `npx mocha` form: ID selection in the acceptance file, and no placeholder.
  - Marker words that the tests read, each set on its one line: `newly written`, `written earlier`, and `as before` with `{regression-exclude}` (Materializing); `by hand` and `setup` (`4b. Done when:`); `same Done when` and `nothing wider` (Dispatch step 5); `does not stop` and `Triage` (`- Older tests:`). Each Pre-Dispatch bullet starts with its word.
  - PHASE-FORMAT `Restores` line adds the entry forms: `<ID>`, `<ID>` in a backticked path (a sibling `Product`'s test), or a backticked path (a failing test with no scenario ID, run whole).
  - PHASE-FORMAT `## Materializing Done When`: the opening paragraph becomes the rule for a Card written earlier that holds `{regression-exclude}`. The last paragraph names `done-when.mjs own` for review fix Cards and keeps `done-when.mjs mutation`.
  - Pre-Dispatch bullets: `fails`: the expected number of tests runs and at least one fails; `passes`: a failure sets the slice `blocked`; `runs`: the commands only have to run; `none`: the test part passes. The three checks that run no test stay.
  - `pull-work` Dispatch step 2 runs the `before` command. When a `build` Card's scenarios all pass, the slice is `blocked` and no engineer is dispatched. Step 1 keeps its rule for interrupted slices.
  - `pull-work` `## Review`, the `  - Exit 0: write one ` line: the `Done when` is the output of `done-when.mjs own <slug> <PNN> <SNN>`, run after the Card's other fields and its regression Card are written, each output line as one code span.
  - Do not change the `- Full suite once:` line or any Gate step; P37 owns them.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change lines these Decisions do not name; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-30|R150-31|R150-32|R150-33|R150-34|R169-07|R169-08)\]" .github/tools/workflow-core/tests/acceptance/p36-s04.test.mjs` exits 0; 7 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - Fixture Repair runs its own tests in order and retries a tag miss once

- **Kind:** build
- **Goal:** Fixture Repair runs the edit check, then only the Card's own tests, then the reviewer, and gives a tag-format miss one retry without the Developer.
- **Depends on:** S04
- **Tier:** junior - text edits with every marker pinned
- **Scenarios:**
  - R147-27: Given `pull-work` `## Fixture Repair`, then step 2 names `oracle-edit.mjs check <slug> <SNN>` before `done-when.mjs own <slug> <PNN> <SNN>`, and step 3 dispatches `test-reviewer` `only after both pass` and `never in parallel`.
  - R147-28: Given the same section, then one `- Tag retry:` line names `exit 1`, `has no new case`, `is not in Adds`, `keeps the draft`, `test-author`, `once more`, and the Brief line `Tag retry: SNN - <miss>[; <miss>...]`.
  - Q-bounded-tag-retry: Given the same `- Tag retry:` line, then it says `at most once per Card in a run` and `asks the Developer nothing`.
  - R147-29: Given the same section, then one `- Reject:` line says a check that reports any other miss rejects at once, and that the Card gets the check's miss lines when no reviewer ran (failure).
  - R147-30: Given PHASE-FORMAT `## Fixture Repair Check`, then it names `done-when.mjs own <slug> <PNN> <SNN>` and holds no `gate suite`.
  - R147-31: Given `test-author`, then its `Scope: regression` bullet says each title holds its ID as a literal tag, `never built by a loop, template, or concatenation`.
  - R147-32: Given regression Card S09 with `Adds: R3-05, R3-06` and a draft that loops over titles built as `[${id}] ...`, when `oracle-edit.mjs check calc S09` runs, then it exits 1 with exactly one `R3-05 has no new case` miss and one `R3-06 has no new case` miss. This guard passes before the change and must keep passing.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p36-s05.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`; edit `.github/agents/test-author.agent.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:95 - the Fixture Repair steps`; `.github/agents/test-author.agent.md:24 - the Scope: regression bullet`
- **Decisions:**
  - Step 2: run the check, then the output of `done-when.mjs own`. `Scope: fixture`: the tests pass, but while `<SMM>` is not `completed` the result of `<SMM>`'s scenarios does not fail the check. `Scope: regression`: each `Adds` test fails as an assertion failure. No other test runs.
  - Add after step 4: `- Tag retry:` applies to a `Scope: regression` Card when the check exits 1 and every printed miss ends with `has no new case` or `is not in Adds`. `/pull-work` keeps the draft, dispatches `test-author` once more with the miss lines, reruns steps 2 and 3, and prints the `Tag retry:` line in the Brief. Any miss on that rerun rejects.
  - Add after it: `- Reject:` any other miss (a removed or changed locked line, a path outside the Card, `no Adds line`), a second tag miss, a failed own-test result, or the reviewer's `reject` follows step 4's reject path. The Card gets the reviewer's report, or the check's miss lines when no reviewer ran. No `test-reviewer` and no engineer is dispatched after a check miss.
  - Step 1 restores the paths to `Tests locked` only before the first `test-author` dispatch of the Card in a run.
  - Marker words that the tests read: `any other miss`, `at once`, `miss lines`, and `no reviewer` on the `- Reject:` line; `literal tag` on the `test-author` bullet.
  - Keep step 4's commit subjects, `- **Verdict:**` lines, and its one line that names `Scope: assertion`, `Next: phase review PNN`, and `no engineer is dispatched`.
  - `test-author` on a tag retry changes only the new cases' titles. Keep the words `Adds`, `byte-identical`, and `assertion failure` in its bullet.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or `oracle-edit.mjs`; change lines these Decisions do not name; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R147-27|R147-28|R147-29|R147-30|R147-31|R147-32|Q-bounded-tag-retry)\]" .github/tools/workflow-core/tests/acceptance/p36-s05.test.mjs` exits 0; 7 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - A Review round locks its tests first, then runs its fix Cards in parallel

- **Kind:** build
- **Goal:** `/pull-work` approves and locks every regression Card of a `Review` round before any fix Card starts, then dispatches the fix Cards with disjoint `Files` in one batch.
- **Depends on:** S05
- **Tier:** junior - text edits with every marker pinned
- **Scenarios:**
  - R173-01: Given `pull-work` `## Review`, then one `- Lock first:` line says every regression Card of the round runs Fixture Repair `one at a time in Card order`, and no fix Card of the round starts before the last one is locked, `including a fix Card with no regression case`.
  - R173-02: Given the same section, then one `- Then dispatch:` line names `one parallel batch`, says Cards that share a path run in Card order, says a `main` Card runs inline one at a time, and says `Gate` runs once after every fix Card of the round is `completed`.
  - R173-03: Given the same section, then one `- Rejected regression:` line says 0 fix Cards of the round are dispatched, tests already locked in the round stay, and `Next: phase review PNN` (failure).
  - R173-04: Given `## Fixture Repair` step 4, then it dispatches a fresh engineer for `<SMM>` only when no regression Card of the round is still `planned`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p36-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:165 - the Regression cases bullet`
- **Decisions:**
  - The three lines go in `## Review` directly after the `    - Regression cases:` bullet, as column-0 bullets.
  - The `  - Exit 0: write one ` line and the `    - Regression cases:` bullet set `Next: fixture repair SNN` for the round's lowest regression Card when the round has one, otherwise the first fix Card. Every fix Card of the round stays `planned` until the last regression Card is `completed`; then all become `ready` together.
  - Step 4 of `## Fixture Repair` holds the exact phrase `only when no regression Card of the round is still planned`.
  - A stop on one Card of the batch follows `## Escalation` and never reverts or cancels another Card's work.
  - A Review fix Card whose only wait is another round's Card keeps its `Depends on` line as today.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change lines these Decisions do not name; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R173-01|R173-02|R173-03|R173-04)\]" .github/tools/workflow-core/tests/acceptance/p36-s06.test.mjs` exits 0; 4 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - Kill P36 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `c1a380f2baa52b01542c2f2d684c82472b779c34`
- **Targets:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:5:Regex#10` - `.github/skills/pull-work/scripts/own-tests-core.mjs:5` Regex -> `/(?<![\w-])(?:R\d-\d+|Q-[a-z0-9-]+)(?![\w-])/g`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:5:Regex#5` - `.github/skills/pull-work/scripts/own-tests-core.mjs:5` Regex -> `/(?<![\w-])(?:R\d+-\d+|Q-[a-z0-9-])(?![\w-])/g`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:5:Regex#4` - `.github/skills/pull-work/scripts/own-tests-core.mjs:5` Regex -> `/(?<![\w-])(?:R\d+-\d+|Q-[^a-z0-9-]+)(?![\w-])/g`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:6:Regex` - `.github/skills/pull-work/scripts/own-tests-core.mjs:6` Regex -> `/\s+- (R\d+-\d+|Q-[a-z0-9-]+)(?![\w-])/`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:6:Regex#11` - `.github/skills/pull-work/scripts/own-tests-core.mjs:6` Regex -> `/^\s+- (R\d-\d+|Q-[a-z0-9-]+)(?![\w-])/`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:6:Regex#6` - `.github/skills/pull-work/scripts/own-tests-core.mjs:6` Regex -> `/^\s+- (R\d+-\d+|Q-[a-z0-9-])(?![\w-])/`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:7:Regex#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:7` Regex -> `/test_.*\./`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:7:Regex` - `.github/skills/pull-work/scripts/own-tests-core.mjs:7` Regex -> `/^test_.\./`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:14:ArrowFunction` - `.github/skills/pull-work/scripts/own-tests-core.mjs:14` ArrowFunction -> `() => undefined`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:14:LogicalOperator` - `.github/skills/pull-work/scripts/own-tests-core.mjs:14` LogicalOperator -> `text.match(ID) && []`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:14:ArrayDeclaration` - `.github/skills/pull-work/scripts/own-tests-core.mjs:14` ArrayDeclaration -> `["Stryker was here"]`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:19:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:19` StringLiteral -> `"Stryker was here!"`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:22:MethodExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:22` MethodExpression -> `line.endsWith('- **Scenarios:**')`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:23:LogicalOperator` - `.github/skills/pull-work/scripts/own-tests-core.mjs:23` LogicalOperator -> `start !== -1 || i < lines.length`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:23:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:23` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:23:ConditionalExpression#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:23` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:23:ConditionalExpression#4` - `.github/skills/pull-work/scripts/own-tests-core.mjs:23` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:23:EqualityOperator#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:23` EqualityOperator -> `i <= lines.length`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:25:ConditionalExpression#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:25` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:23:MethodExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:23` MethodExpression -> `lines[i].endsWith('- **')`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:33:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:33` StringLiteral -> `""`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:31:ArrayDeclaration` - `.github/skills/pull-work/scripts/own-tests-core.mjs:31` ArrayDeclaration -> `["Stryker was here"]`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:43` StringLiteral -> `"Stryker was here!"`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:55:Regex` - `.github/skills/pull-work/scripts/own-tests-core.mjs:55` Regex -> `/\r/`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:55:StringLiteral#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:55` StringLiteral -> `"Stryker was here!"`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:58:OptionalChaining` - `.github/skills/pull-work/scripts/own-tests-core.mjs:58` OptionalChaining -> `/^## (S\d{2,}) - /.exec(lines[start])[1]`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:58:Regex` - `.github/skills/pull-work/scripts/own-tests-core.mjs:58` Regex -> `/## (S\d{2,}) - /`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:59:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:59` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:59:LogicalOperator` - `.github/skills/pull-work/scripts/own-tests-core.mjs:59` LogicalOperator -> `heads[i + 1] && lines.length`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:65:MethodExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:65` MethodExpression -> `planText.split('\n')`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:65:MethodExpression#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:65` MethodExpression -> `"planText.split('\\n').filter(line => line.startsWith('- Oracle:')).flatMap(line => {\n  const text = line.slice('- Oracle:'.length);\n  const ticked = codeSpans(text);\n  return ticked.length > 0 ? ticked : text.split(',');\n}).map(value => value.trim())"` (JSON string)
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:67:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:67` StringLiteral -> `""`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:74:ConditionalExpression#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:74` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:74:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:74` StringLiteral -> `"Stryker was here!"`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:77:Regex` - `.github/skills/pull-work/scripts/own-tests-core.mjs:77` Regex -> `/\.\//`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:77:Regex#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:77` Regex -> `/\/$/`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:80:MethodExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:80` MethodExpression -> `` roots.every(root => bare(path) === bare(root) || bare(path).startsWith(`${bare(root)}/`)) ``
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:80:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:80` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:85:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:85` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:92:OptionalChaining` - `.github/skills/pull-work/scripts/own-tests-core.mjs:92` OptionalChaining -> `pieces[index].slice`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:115:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:115` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:ConditionalExpression#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:116` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:116` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator` - `.github/skills/pull-work/scripts/own-tests-core.mjs:116` EqualityOperator -> `id !== undefined`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:125:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:125` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:129:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:129` StringLiteral -> `""`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:129:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:129` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:130:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:130` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:134:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:134` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:138:ConditionalExpression#3` - `.github/skills/pull-work/scripts/own-tests-core.mjs:138` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:147:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:147` StringLiteral -> `""`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:147:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:147` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:148:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:148` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:148:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:148` StringLiteral -> `""`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:151:Regex#3` - `.github/skills/pull-work/scripts/own-tests-core.mjs:151` Regex -> `/(?:"[^"]*(?:")|[^\s"])+/g`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:152:Regex` - `.github/skills/pull-work/scripts/own-tests-core.mjs:152` Regex -> `/'(.*)'$/`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:152:Regex#3` - `.github/skills/pull-work/scripts/own-tests-core.mjs:152` Regex -> `/^'(.*)'/`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:152:Regex#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:152` Regex -> `/^'(.)'$/`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:152:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:152` StringLiteral -> `""`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:157:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:157` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:173:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:173` StringLiteral -> `""`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:182:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:182` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:187:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:187` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:187:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:187` StringLiteral -> `""`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:190:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:190` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:194:ConditionalExpression#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:194` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:200:ConditionalExpression#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:200` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:201:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:201` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:206:ConditionalExpression#5` - `.github/skills/pull-work/scripts/own-tests-core.mjs:206` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:206:StringLiteral#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:206` StringLiteral -> `""`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:211:ConditionalExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:211` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:130` ArrowFunction -> `() => undefined`
- **No coverage:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs` - 23 no-coverage mutants on lines 59, 92, 129-130, 148, 158, 167, 182, 187-192, 201, 211
- **Waived:** 2
- **Critique:** none
- **Confirmed equivalents:** none
- **Claims:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral` - the initial verb is only compared with 'create' and is replaced by the first verb found, so any initial string other than 'create' behaves the same
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator` - the boolean is only part of a grouping key, and negating it keeps the same groups of lines
  - `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction` - the default isDir result is only read as a truth value, and undefined and false are both falsy
- **Waiver drafts:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"StringLiteral","source":"  let verb = '';","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"EqualityOperator","source":"      const key = JSON.stringify([id === undefined, paths]);","diff":"id !== undefined","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator`
  - `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction` - `{"file":".github/skills/pull-work/scripts/gate-core.mjs","mutator":"ArrowFunction","source":"export function scopeCommand(suite, paths, { select = '', isDir = () => false } = {}) {","diff":"() => undefined","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction`
- **Files:** edit `tests/unit/gate-core.test.mjs`; edit `tests/unit/own-tests-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/gate-core.test.mjs tests/unit/own-tests-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral`, `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral`, `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator`, `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration`, `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction`
- **Rerun no coverage:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs` - 1 no-coverage mutants on lines 158
- **Rerun waived:** 2
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 858 killed, 7 survived, 1 no coverage, score 99.1%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 1 failed - survivors remain: .github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral, .github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration; .github/skills/pull-work/scripts/own-tests-core.mjs - 1 no-coverage mutants on lines 158

## S08 - Kill P36 mutation survivors, round 2

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 2 of 3
- **Round base:** `fb42bdcad18b09d3a244b197f6613e964bbb5df7`
- **Targets:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:43` StringLiteral -> `"Stryker was here!"`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:92` StringLiteral -> `"Stryker was here!"`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator` - `.github/skills/pull-work/scripts/own-tests-core.mjs:116` EqualityOperator -> `id !== undefined`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration` - `.github/skills/pull-work/scripts/own-tests-core.mjs:167` ArrayDeclaration -> `["Stryker was here"]`
  - `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:130` ArrowFunction -> `() => undefined`
- **No coverage:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs` - 1 no-coverage mutants on lines 158
- **Waived:** 2
- **Critique:** none
- **Confirmed equivalents:** none
- **Claims:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral` - verb is only compared with 'create', and the first verb found replaces it, so any initial string other than 'create' gives the same result
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral` - the fallback is returned only for a span index past the last piece and only reaches isTestFile, which is false for both strings
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator` - the boolean is only part of a grouping key, and negating it keeps the same groups and line order
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration` - the fallback is used only for a command with no words; the extra word is not a test file, so the command is returned unchanged
  - `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction` - the default isDir result is only read as a truth value, and undefined and false are both falsy
- **Waiver drafts:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"StringLiteral","source":"  let verb = '';","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"StringLiteral","source":"  const span = (index) => pieces[index]?.slice(1, -1) ?? '';","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"EqualityOperator","source":"      const key = JSON.stringify([id === undefined, paths]);","diff":"id !== undefined","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"ArrayDeclaration","source":"    for (const word of command.match(WORDS) ?? []) {","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration`
  - `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction` - `{"file":".github/skills/pull-work/scripts/gate-core.mjs","mutator":"ArrowFunction","source":"export function scopeCommand(suite, paths, { select = '', isDir = () => false } = {}) {","diff":"() => undefined","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction`
- **Files:** edit `tests/unit/gate-core.test.mjs`; edit `tests/unit/own-tests-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/gate-core.test.mjs tests/unit/own-tests-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral`, `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral`, `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator`, `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration`, `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction`
- **Rerun no coverage:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs` - 1 no-coverage mutants on lines 158
- **Rerun waived:** 2
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 858 killed, 7 survived, 1 no coverage, score 99.1%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 2 failed - survivors remain: .github/skills/pull-work/scripts/own-tests-core.mjs - 1 no-coverage mutants on lines 158

## S09 - Kill P36 mutation survivors, round 3

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 3 of 3
- **Round base:** `c04ecefb145f74dc8fa1d3f1d7d0f31f7c9d9bce`
- **Targets:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:43` StringLiteral -> `"Stryker was here!"`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:92` StringLiteral -> `"Stryker was here!"`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator` - `.github/skills/pull-work/scripts/own-tests-core.mjs:116` EqualityOperator -> `id !== undefined`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration` - `.github/skills/pull-work/scripts/own-tests-core.mjs:167` ArrayDeclaration -> `["Stryker was here"]`
  - `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction` - `.github/skills/pull-work/scripts/gate-core.mjs:130` ArrowFunction -> `() => undefined`
- **No coverage:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs` - 1 no-coverage mutants on lines 158
- **Waived:** 2
- **Critique:** none
- **Confirmed equivalents:** none
- **Claims:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral` - the initial verb is only compared with 'create', and neither the empty string nor the replacement equals it
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral` - the fallback for a missing span only reaches isTestFile, which is false for both strings
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator` - the boolean only keeps ID lines and whole-file lines apart in a private Map key; negating it keeps the same grouping and order
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration` - the fallback runs only for a command with no words; the injected word is not a test file, so the command is returned unchanged
  - `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction` - the default isDir result is only used as a truth value, and undefined is falsy like false
- **Waiver drafts:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"StringLiteral","source":"  let verb = '';","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"StringLiteral","source":"  const span = (index) => pieces[index]?.slice(1, -1) ?? '';","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"EqualityOperator","source":"      const key = JSON.stringify([id === undefined, paths]);","diff":"id !== undefined","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"ArrayDeclaration","source":"    for (const word of command.match(WORDS) ?? []) {","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration`
  - `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction` - `{"file":".github/skills/pull-work/scripts/gate-core.mjs","mutator":"ArrowFunction","source":"export function scopeCommand(suite, paths, { select = '', isDir = () => false } = {}) {","diff":"() => undefined","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction`
- **Files:** edit `tests/unit/gate-core.test.mjs`; edit `tests/unit/own-tests-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/gate-core.test.mjs tests/unit/own-tests-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral`, `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral`, `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator`, `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration`, `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction`
- **Rerun no coverage:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs` - 1 no-coverage mutants on lines 158
- **Rerun waived:** 2
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 858 killed, 7 survived, 1 no coverage, score 99.1%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 3 failed - survivors remain: .github/skills/pull-work/scripts/own-tests-core.mjs - 1 no-coverage mutants on lines 158
- **Diagnosis:** remaining survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:43:StringLiteral`, `.github/skills/pull-work/scripts/own-tests-core.mjs:92:StringLiteral`, `.github/skills/pull-work/scripts/own-tests-core.mjs:116:EqualityOperator`, `.github/skills/pull-work/scripts/own-tests-core.mjs:167:ArrayDeclaration`, `.github/skills/pull-work/scripts/gate-core.mjs:130:ArrowFunction`; .github/skills/pull-work/scripts/own-tests-core.mjs - 1 no-coverage mutants on lines 158; rounds: 3; last critique: none

## S10 - Repair fixtures for S02

- **Kind:** test-fix
- **Scope:** fixture
- **Goal:** The fake phase file in the locked S02 tests names a synthetic mutation add-on, so no file under `.github/` spells a mutation tool name (R126); every expectation stays the same.
- **Depends on:** none
- **Tier:** junior - one fixture line, replacement pinned
- **Restores:** R150-22, R150-23, R150-24, R150-25, R150-26, R150-27, R150-28, R150-29, Q-flat-per-card-test-cost (their shared fixture fails the Gate's zero-tool-name scan in `p18-s01.test.mjs`); serves S02
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p36-s02.test.mjs`
- **Files:** edit `.github/tools/workflow-core/tests/acceptance/p36-s02.test.mjs`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p36-s02.test.mjs:32 - the fixture line to change`
- **Decisions:**
  - Line 32 becomes `'  - mutation: fake-mut (node-esm)',` with its indentation and trailing comma kept. No other line changes.
- **Do not:** change any expectation, test title, or other line; edit any other file; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-22|R150-23|R150-24|R150-25|R150-26|R150-27|R150-28|R150-29|Q-flat-per-card-test-cost)\]" .github/tools/workflow-core/tests/acceptance/p36-s02.test.mjs` exits 0 and `node --test --test-reporter=tap .github/tools/workflow-core/tests/acceptance/p18-s01.test.mjs` exits 0; 9 target tests and 2 scan tests
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Verdict:** approve

## S11 - Remove the dead fallbacks that no unit test can reach

- **Kind:** fix
- **Goal:** `own-tests-core.mjs` and `gate-core.mjs` hold no unreachable fallback and no default value whose change nothing can observe, so the Gate's mutation step can pass without a new `Waiver`. Every output stays the same.
- **Depends on:** none
- **Tier:** junior - every edit is pinned
- **Restores:** review - the mutation step of the P36 Gate stopped after S07, S08, and S09: the fallback on `own-tests-core.mjs` line 158 is dead code, and five more survivors are equivalent mutants, which is over the cap of 3
- **Files:** edit `.github/skills/pull-work/scripts/own-tests-core.mjs`; edit `.github/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/own-tests-core.test.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/own-tests-core.mjs:90 - restoreEntries`; `.github/skills/pull-work/scripts/gate-core.mjs:114 - scopeSegment`
- **Decisions:**
  - First restore the unit tests written in the stopped rounds: `git restore --source=fb42bdcad18b09d3a244b197f6613e964bbb5df7 --worktree -- tests/unit/own-tests-core.test.mjs`. It adds 168 lines and removes none. Keep every one of those tests unchanged.
  - Line numbers below are those before any edit. Make exactly these edits.
  - `own-tests-core.mjs` line 43: `let verb;`
  - `own-tests-core.mjs` line 92: `const span = (index) => pieces[index].slice(1, -1);`
  - `own-tests-core.mjs` line 101 becomes two lines: `const last = index + 1 === pieces.length;` and `const binds = !last && piece.slice(match.index + match[0].length) === ' in ' && isTestFile(span(index + 1));`
  - `own-tests-core.mjs` line 116: `const key = JSON.stringify([typeof id, paths]);`
  - `own-tests-core.mjs` line 158: `const prefix = scopeCommand(segment.join(' '), []).match(WORDS);` A segment always has a first word, and `scopeCommand` always keeps it, so `match` is never null.
  - `own-tests-core.mjs` line 167: `for (const [word] of command.matchAll(WORDS)) {`
  - `gate-core.mjs` line 130: the options parameter is `{ select = '', isDir } = {}`. Line 118 calls `isDir?.(path)` in place of `isDir(path)`.
  - `tests/unit/gate-core.test.mjs` needs no edit when its tests pass.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, a tool config, or `mutation.workflow.json`; change any other production line; run the mutation gate or any mutation tool; add dependencies; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/own-tests-core.test.mjs tests/unit/gate-core.test.mjs` exits 0; 100 tests pass
- **Stop and report if:** the `git restore` source does not exist; a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S12 - Review round 1 fix: Done when is written before the Acceptance tests exist

- **Kind:** fix
- **Goal:** A `build`, `verify`, or `test-fix` Card written in Plan mode gets its `Done when` from `done-when.mjs own` after Phase Review records its `Acceptance tests`, so its scenarios are selected.
- **Depends on:** S14
- **Tier:** junior - text edits to two lines of one skill
- **Restores:** review - `work-planner` Plan mode step 4b runs `done-when.mjs own` before Phase Review records `Acceptance tests`, and no later step runs it again. With the field empty, every scenario ID is dropped without a message: a `build` Card with a unit suite gets a `Done when` that runs only that suite, and a Card without one stops with `has no own test` (R150).
- **Pre-fix:** 74525d06cacbc189a6b1b5defc49d2caef667ed5
- **Files:** edit `.github/skills/work-planner/SKILL.md`
- **Decisions:**
  - `### Plan` keeps exactly one `4b. Done when:` line that names `done-when.mjs own <slug> <PNN> <SNN>`, `setup`, and `by hand` (locked R150-32).
  - That line says a `setup` Card's `Done when` is written by hand in Plan mode, and the other new Cards' `Done when` is written at Phase Review, after the test paths are recorded.
  - Phase Review step 1, after it records the test paths in each Card's `Acceptance tests`, writes each `build`, `verify`, and `test-fix` Card's `Done when` as the output of `node .github/skills/pull-work/scripts/done-when.mjs own <slug> <PNN> <SNN>`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change other lines; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S13 - Review round 1 fix: a command left with no test path still runs

- **Kind:** fix
- **Goal:** After `done-when.mjs before` removes a created test file, a command with no test file left is dropped, so no runner discovers its whole default suite.
- **Depends on:** S15
- **Tier:** senior - a wrong rule runs too much or drops a command that must run
- **Restores:** review - `withoutPaths` keeps a segment that lost its only test path when any word, even an option, follows the runner prefix, so the runner runs its whole default suite before Dispatch (R169).
- **Pre-fix:** 74525d06cacbc189a6b1b5defc49d2caef667ed5
- **Files:** edit `.github/skills/pull-work/scripts/own-tests-core.mjs`; edit `tests/unit/own-tests-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/own-tests-core.mjs:155 - withoutPaths`
- **Decisions:**
  - A segment that loses a created path is kept only when a word after its runner prefix that does not start with `-` is still a test file (`isTestFile` on the unquoted word). This replaces the S03 Decision "has no argument left after its runner prefix".
  - The runner prefix is measured on the segment without the dropped paths.
  - A segment that loses no path is unchanged.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change the output of `own`, `mutation`, or `tap`; add dependencies; run the mutation gate or any mutation tool; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs" tests/unit/own-tests-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S14 - Regression cases for S12

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R150-35
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p36-s04.test.mjs`
- **Goal:** `work-planner` writes `Done when` before the `Acceptance tests` exist (R150). Failing input (R150-35): `work-planner` `SKILL.md` `### Phase Review` has no line that names `done-when.mjs own <slug> <PNN> <SNN>` after step 1 records the `Acceptance tests` paths.
- **Verdict:** approve

## S15 - Regression cases for S13

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R169-09, R169-10
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p36-s03.test.mjs`
- **Goal:** A command left with no test path still runs before Dispatch (R169).
  - R169-09: a `setup` Card with `Files` "create `tests/unit/new.test.js`" and `Done when` `npx mocha tests/unit/new.test.js --exit`, under a Harness run line `npx mocha`: `before` prints exactly `Pre-Dispatch: none`.
  - R169-10: a `setup` Card with `Files` "create `tests/unit/new.test.mjs`" and `Done when` `node --test tests/unit/new.test.mjs --test-only`: `before` prints exactly `Pre-Dispatch: none`.
- **Verdict:** approve

## S16 - Kill P36 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `c49a064cf07a6d9a877c7e2ebc35aac08941475d`
- **Targets:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:155:ConditionalExpression#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:155` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:155:MethodExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:155` MethodExpression -> `unquoted(word).endsWith('-')`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:155:LogicalOperator` - `.github/skills/pull-work/scripts/own-tests-core.mjs:155` LogicalOperator -> `!unquoted(word).startsWith('-') || isTestFile(unquoted(word))`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:162:StringLiteral` - `.github/skills/pull-work/scripts/own-tests-core.mjs:162` StringLiteral -> `""`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:162:ArrayDeclaration#2` - `.github/skills/pull-work/scripts/own-tests-core.mjs:162` ArrayDeclaration -> `["Stryker was here"]`
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:163:MethodExpression` - `.github/skills/pull-work/scripts/own-tests-core.mjs:163` MethodExpression -> `kept`
- **Waived:** 2
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:162:ArrayDeclaration#2` - scopeCommand keeps token 0 of a non-empty segment, so match returns null only when kept is empty, and slicing an empty array at 0 or 1 is empty either way
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:162:ArrayDeclaration#2` - the empty-array fallback is reached only when kept is empty (scopeCommand returns an empty string), and then kept.slice(n) is empty whatever the fallback length, so the result is null either way
- **Waiver drafts:**
  - `.github/skills/pull-work/scripts/own-tests-core.mjs:162:ArrayDeclaration#2` - `{"file":".github/skills/pull-work/scripts/own-tests-core.mjs","mutator":"ArrayDeclaration","source":"  const prefix = scopeCommand(kept.join(' '), []).match(WORDS) ?? [];","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `.github/skills/pull-work/scripts/own-tests-core.mjs:162:ArrayDeclaration#2`
- **Files:** edit `tests/unit/gate-core.test.mjs`; edit `tests/unit/own-tests-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/gate-core.test.mjs tests/unit/own-tests-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/own-tests-core.mjs:162:ArrayDeclaration#2`
- **Rerun waived:** 2
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 865 killed, 3 survived, 0 no coverage, score 99.7%
- **Rerun log:** `reports/mutation/stryker.log`

## S17 - Review round 2 fix: fix Cards get no Done when

- **Kind:** fix
- **Goal:** Phase Review writes the `Done when` of every `planned` `fix` Card, as it does for `build`, `verify`, and `test-fix` Cards.
- **Depends on:** S18
- **Tier:** junior - one sentence of one skill
- **Restores:** review - `work-planner` Phase Review step 1 writes `Done when` only for `build`, `verify`, and `test-fix` Cards, while step 4b defers every non-`setup` Card to that step, so a new `fix` Card from Plan mode, Reconcile, or Triage gets none and Dispatch stops with `has no Done when command` (R150).
- **Pre-fix:** d827322
- **Files:** edit `.github/skills/work-planner/SKILL.md`
- **Decisions:**
  - Change only the second sentence of the Phase Review step 1 line that starts "Record the test paths": it writes the `Done when` of each `planned` `build`, `verify`, `fix`, and `test-fix` Card.
  - The command `node .github/skills/pull-work/scripts/done-when.mjs own <slug> <PNN> <SNN>` stays after the `Acceptance tests` sentence (locked R150-35).
  - The `4b. Done when:` line stays as it is (locked R150-32).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change other lines; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S18 - Regression cases for S17

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R150-36
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p36-s04.test.mjs`
- **Goal:** Phase Review writes no `Done when` for `fix` Cards (R150). Failing input (R150-36): in `work-planner` `SKILL.md` `### Phase Review` step 1, the line that names `done-when.mjs own <slug> <PNN> <SNN>` does not hold the `` `fix` `` code span.
- **Verdict:** approve
