# Phase Format

Purpose: `.workflow/plans/<artifact-slug>/phase-NN.md` holds what no single slice owns (invariants, harness, gate) and every Card for the phase. It is written just in time, when the phase becomes active, and kept after the phase completes.

A card is the brief. The main session sends a `junior` or `senior` card's section verbatim to `junior-engineer` or `senior-engineer`, adding only the materialized `Done when` command, and implements a `main` card itself. Either way, a weaker model given only that and the repo must finish without asking about intent.

## Phase Header

- **Outcome:** what a user can do when the phase completes
- **Covers:** requirement IDs and `Q-` threshold IDs; mark partial coverage (`R2 (failure handling only)`). The scenarios owned by this phase's cards are what the gate traces.
- **Move limit:** (optional; only a Phase whose requirement is to move slow tests): `off - <reason>`, which lifts the limit of one move Card (work-planner `## Slow Tests`).
- **Invariants:** rules every slice keeps (naming, error shape, layering). Copy what a card needs into that card.
- **Harness:**
  - run: `<command>`, one step of program words and options with no test path; select by scenario ID in its own code span (for example `--grep "<ids>"`) and exclude in its own code span (for example `--grep "<ids>" --invert`)
  - tag: how a test carries its scenario ID
  - count: how to read the number of tests that ran from the output
  - assert: a regex matching any line that states an expectation or a test title (for example `^\s*(assert|expect)|\btest\(`)
- **Known failures** (optional): pre-existing failing tests, each written as a sub-bullet `<test title>` - owner PNN, where `<test title>` is the title as the harness reports it and `PNN` is a later phase. Excluded only from the gates of phases before `PNN`.
  - `<test title>` - owner PNN
- **Not expressible** (optional): pairs and scenarios no black-box test can express, one sub-bullet each, presented at Phase Review for approval.
- **Planning sweeps:** one value per sweep, written by `/work-planner` at Phase Review step 0.
  - Locked tests: `none`, or each hit `[<ID>] <path> - <SNN>` or `[<ID>] <path> - owned by <slug>`, separated by `; `.
  - Sibling rules: `none`, `not applicable - <reason>`, or each hit `<path>:<line> - <SNN>`, separated by `; `.
  - Path case: `none`, `not applicable - <reason>`, or each hit `<SNN>`, separated by `; `.
- **Product Map:** only in a repository with two or more `Product`s: `none`, `created`, or the changes `add <slug> <path>` and `remove <slug> <path>`, separated by `; `, as `product-map.mjs propose` prints them.
  - No owner: <path> - <SNN>
- **Old lint errors:** <n> in <m> files; in Cards: <SNN> (<k>)[, ...]; cleanup Cards: <SNN> (<path>, <k>)[, ...]. An empty list is `none`. With 0 errors the line is `- **Old lint errors:** none`, and it is written only with a Lint Config.
- **Modules:** written by `/work-planner` (`## Modules`) and checked by `card-review.mjs ready`. Each value is its items separated by `; `, or `none`.
  - Made private: `none`, or each `<path>: <name>[, <name>...] - <SNN>`.
  - Split: `none`, or each `<path> - <SNN>`.
  - Wide, not split: `none`, or each `<path> - <SNN>`.
- **Card Check:** <n> Cards checked (<SNN>[, ...]); <f> faults fixed (<SNN>[, ...]); <u> unresolved. Written by `/work-planner` before the Checkpoint; `(none)` replaces the list when 0 faults were fixed. Each Card that a contradiction names is held.
  - <SNN>: disputed - the field, the quoted line, and the reason.
  - <SNN>[, <SNN>...]: contradiction - <spec path>:<line> "<quote>" vs <spec path>:<line> "<quote>"
- **Gate:**
  - suite: `<full test command>`, excluding `Known failures`; a runner other than `node --test` must be written to report TAP on stdout. It names each `unit/` folder of locked unit suites once that folder holds a suite. The suite line is splittable, or it is followed by the marker line below, which names why the sibling suites stay off.
    - deferral: off - <reason>
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace <slug> <PNN>` followed by the owned scenario IDs as plain text
  - lock: `git diff --exit-code <Tests locked> -- <oracle paths>`
  - mutation: `<A> (<stack>) | none | skipped - <cause>`, copied from the recorded Current state line. A legacy `unsupported for` line runs as skipped.

## Card Schema

Write cards in plain, literal sentences. No pronouns pointing at other cards and no "as discussed". Fields are mandatory unless marked optional.

- **Kind:** `build` (adds scenarios), `verify` (adds scenarios for a quality threshold or cross-cutting check expected to pass on existing code; `Files: none`), `setup` (no scenarios), `fix` (restores failing scenarios, or fixes the old lint errors of one file as a cleanup Card), or `test-fix` (rewrites, strengthens, or repairs locked tests; never dispatched to an engineer agent)
- **Scope** (`test-fix` only): `fixture` (only fixture setup or harness-environment changes (environment variables, spawn options, temp folders, working folder), every expectation stays the same; applied by Fixture Repair without the user) or `assertion` (what a test expects changes; approved by the user at phase review) or `regression` (adds new tagged cases and changes no existing line; applied by Fixture Repair without the user) or `call` (changes only how a locked test calls a listed public function: the import, the name, the form of the arguments, or how the result is read; every expectation stays the same; applied by Fixture Repair without the user) or `move` (puts the logic cases of slow tests into locked unit suites and then removes them from their old files; a moved case keeps its `Scenario` ID, input values, and expected result; approved by the user at phase review; the old cases are removed by Fixture Repair)
- **Adds** (`Scope: regression` only): the new scenario IDs, comma-separated; each is added to the phase header's `traceability:` line.
- **Changed calls:** (`Scope: call` only; written only by `/pull-work`): one sub-bullet `<path>: <old shape> -> <new shape>` per function.
- **Moves:** (`Scope: move` only): one sub-bullet per slow test file, as `<old path> -> <unit suite>[, <unit suite>...]: moves <ID>[, <ID>...]; stays <none|ID[, ID...]>`, or as `<old path>: stays <ID>[, <ID>...] - <reason>` for a file none of whose cases can move.
- **Goal:** one sentence describing the observable result
- **Depends on:** card IDs, or `none`
- **Tier:** `junior` (`junior-engineer` agent; the default) | `senior` (`senior-engineer` agent) | `main` (the `/pull-work` session, inline) - one-line reason; the former value `delegate` runs as `junior`
- **Scenarios** (`build`, `verify` only): `R3-01 (acceptance): Given <concrete>, when <concrete>, then <concrete>` or `R3-02 (unit): Given <concrete>, when <concrete>, then <concrete>`, one per line, each with its kind after the ID (work-planner `## Slicing`); a scenario with no kind is an acceptance case of a Card approved earlier. This card owns them. The Given names only the fault; the rest of the fixture is implicitly valid under the whole spec.
- **Restores:** (`fix` and `test-fix` only): scenario IDs owned by other cards, plus the gate finding being addressed; or `review - <finding>` for a defect from Review that no black-box test can express; or `cleanup - old lint errors in <path>` for a cleanup Card. Each entry is `<ID>`, `<ID>` in a backticked path (a sibling `Product`'s test), or a backticked path (a failing test with no scenario ID, run whole).
- **Late Fix:** (`Late Fix` Cards only): `round <r>`; the Card also carries `- **Pre-fix:** <sha>`, `HEAD` before the round.
- **Pre-fix:** <sha> (`Review` fix, `Claim fix`, and `Late Fix` Cards only; written only by `/pull-work`): `HEAD` before the round of the Card.
- **Repair retry:** (`test-fix` Cards only; written only by `/pull-work`): the misses of the Card's one retry in Fixture Repair; a Card with this line gets no second retry.
- **Acceptance tests** (`build`, `verify`, `test-fix`): repo-relative paths in backticks, with no aliases, written during phase review, including fixtures (a folder ends in `/`). Each card's tests live in files no other card uses. A locked unit suite is named here too; it lies in `unit/` directly inside an `Oracle` path of the `Product`. They are locked; implementers never edit them. The locked-test guard hook reads this line during Fixture Repair.
- **Files:** `create <path>` / `edit <path>`, the complete list (or `none` for `verify` cards and `Scope: move` cards). When a mutation Language Add-on is installed, `build` cards that add or edit mutated production code include the matching unit-test file path(s) here.
- **Lint exceptions** (optional, only with a Lint Config): the Card's planned `Lint Exception`s, one sub-bullet each: `add <path> - <rule>[, <rule>...] - <line|function> - <reason>`, `add <path> - <rule>[, <rule>...] - file until <YYYY-MM-DD> - <reason>`, or `remove <path> - <rule>[, <rule>...] - <reason>`; a `file until` date is after the day of approval; approved with the Card at its Checkpoint.
- **Suites** (cleanup Cards only): the existing suites that exercise the file, each a backticked path, or `none`.
- **Old lint fixes** (optional, only with a Lint Config): the old lint errors this Card fixes, one sub-bullet `<path>:<line> <rule> - <message>` each; line numbers can move after formatting.
- **Lint checked** (optional, only with a Lint Config): the number of files that the check after the Card covered, with one sub-bullet per unplanned `Lint Exception` that the Card added; written only by `focused-lint.mjs record`.
- **Lint stops** (optional, only with a Lint Config): the number of engineer stops of the Card that lint caused; written only by `focused-lint.mjs record --stop`.
- **Old lint errors left** (optional, only with a Lint Config): the number of old lint errors in the files that the check after a `Review` fix, `Claim fix`, or `Late Fix` Card covered; written only by `focused-lint.mjs record`.
- **Patterns:** `<path>:<line> - <what to copy from it>`, at least one per new file; name the function or text at that line, so the place is found when lines move
- **Decisions:** pinned facts such as names, signatures, data shapes, and error categories, stated as facts and not as options
- **Public functions:** (a Card that creates or changes a module, or that writes locked unit tests): one sub-bullet `<path>: <name and parameters> -> <result> - used by <production path>` per public function of its modules; `none` when its modules offer nothing. An older Card without the field is built as approved.
- **Do not:** out-of-bounds files, behaviors, and dependencies; for engineer kinds this always includes the oracle paths
- **Done when:** the output lines of `node .github/skills/pull-work/scripts/done-when.mjs own <slug> <PNN> <SNN>`, written after the Card's other fields, each line one command that exits 0. Each code span on this line is one command. Each command names test files one by one, never an Oracle folder or a glob. A `setup` Card names each suite its change affects by file path, written by hand. Target IDs, regexes, counts, and expected output stay plain text. A command holding a backtick is fenced with one backtick more than its longest backtick run, with one space inside each fence.
- **Stop and report if:** conditions under which the agent must stop rather than improvise. Always includes needing a file outside `Files`, needing to change a locked test (engineer kinds), and the same failure after 3 attempts.
- **Outcome** (optional): written once on completion, only if the slice deviated from the card
- **Diagnosis** (optional): written when the Card is set `blocked`: what stopped, what was tried, and the cause

## Mutation Fix Card

`/pull-work`'s `mutation-round.mjs` writes these `fix` Cards during a Gate, and nobody else edits them. Each one is a Card Schema card. Its `Files` never holds an `Oracle` path of any Plan: it edits the unit suites outside every `Oracle`, or creates one new suite under `tests/unit`, or under `unlocked/tests/unit` when `tests/unit` lies in an Oracle, when there is none, and its `Done when` runs the `unitSuites` and the new suite. The Card also carries these labels, one bullet each:

- `Round base`: snapshot tree sha that the round's diff is measured from
- `Targets`: one line per `survived` survivor the round must kill: its `id`, `file:line`, mutator, and exact mutated code; code holding a line break or outer spaces is a JSON string, marked `(JSON string)`
- `No coverage`: optional; one line per file with its count of `no-coverage` survivors and their line ranges; they have no `id` on the Card and cannot be claimed in that round
- `Waived`: optional; the count of survivors a persisted `Waiver` removed, never their details
- `Critique`: `none` on a new Card
- `Claims`: equivalent-mutant claims made by the implementer, each with a reason
- `Waiver drafts`: optional; one line per claimed `Waiver` key with the JSON that `mutation-round.mjs` persists if the claim is confirmed, and the survivors it covers
- `Confirmed equivalents`: claims the reviewer accepted, or `none`
- `Rerun survivors`: the `survived` survivor `id`s still alive after the rerun, or `none`; `id`s only. Only Cards of the earlier flow hold this label, and no script writes it now.
- `Rerun no coverage`: optional; the `No coverage` lines still left after the rerun. Only Cards of the earlier flow hold this label, and no script writes it now.
- `Rerun waived`: optional; the rerun's `Waived` count. Only Cards of the earlier flow hold this label, and no script writes it now.
- `Rerun summary`: the `Mutation:` summary line of the rerun. Only Cards of the earlier flow hold this label, and no script writes it now.
- `Rerun log`: path to the rerun's log. Only Cards of the earlier flow hold this label, and no script writes it now.
- `Verdict`: the reviewer's decision; `approve` accepts the round. Only Cards of the earlier flow hold this label, and no script writes it now.
- `Taken back`: optional; one sub-bullet `<path> - <test case>` per test that the session took back, written only for `--took-back`
- `Outcome`: optional; `round over - <reason>`, written only when a round ends without a passed verdict

A mutation step has at most one fix round, and every confirmed equivalent is saved with no Developer question.

Its `Done when` runs only the gate result's `unitSuites`, and its `Do not` holds `run the mutation gate or any mutation tool; /pull-work reruns it`.

## Materializing Done When

The runner is the Gate `suite` line's split when that line is splittable, otherwise the Harness `run` command with its placeholder options removed.

A newly written `Done when` holds no `{regression-exclude}`, and a Card written earlier that holds one materializes as before. Just before dispatch, the main session replaces `{regression-exclude}` with the scenario IDs owned by cards that are not `completed`, other than this card's own. For this exclusion, a `Scope: regression` card's `Adds` IDs count as owned by the card it serves until that card is `completed`; the card being dispatched still runs its own. This snapshot is taken at dispatch time. The command then runs this card's targets plus every test of completed slices, and never runs another slice's deliberately failing tests. The sent command contains no placeholders. If there is nothing to exclude, remove the exclusion option entirely rather than passing an empty pattern. The main session passes those IDs as `--exclude "<IDs>"` to `node .github/skills/pull-work/scripts/done-when.mjs tap --card <slug> <PNN> <SNN>`, and `done-when.mjs tap --card` drops the option when there are none. When `senior-engineer` gets the Card, `tap --card` also takes `--engineer senior`, and the focused check line ends with `--engineer senior`.

With `lint.workflow.json` at the Project Repo root, `tap --card` adds the command `focused-lint.mjs check <slug> <PNN> <SNN>` after the Card's own; it is never written on the Card.

Every materialized command runs through `node .github/skills/pull-work/scripts/done-when.mjs tap --card <slug> <PNN> <SNN> --exclude "<IDs>"`, so a `node --test` command reports TAP only. A mutation fix Card's `Done when` is `done-when.mjs mutation <slug> <PNN> <unitSuites...>` and a review fix Card's is the output of `node .github/skills/pull-work/scripts/done-when.mjs own <slug> <PNN> <SNN>`; neither runs the phase `Gate` suite, which runs once per `Phase`.

## Pre-Dispatch Check

The main session runs these with plain file and command checks, not reasoning:

- every `edit` path and every `Patterns` path:line exists; a line past the end of a file that a commit `style(<slug>): format files for SNN` changed is no miss
- every `create` path does not exist yet
- oracle paths are unchanged since `Tests locked` (`standard` lane only)
- with a Lint Config (`lint.workflow.json` at the Project Repo root), `node .github/skills/pull-work/scripts/focused-lint.mjs format <slug> <PNN> <SNN>` runs after the path checks and before the test part
- the test part runs as `node .github/skills/pull-work/scripts/done-when.mjs before <slug> <PNN> <SNN>`, and its result is one of the four bullets below
- `fails`: the expected number of tests runs and at least one fails: this card's own for `build`, the `Restores` IDs for a `fix` Card that is no cleanup Card
- `passes`: every test passes, as for `verify` cards and cleanup Cards; a failure sets the slice `blocked`, and for `verify` cards Revise adds a `fix` card
- `runs`: the commands only have to run, as for `setup` cards and `review -` fix cards
- `none`: the test part passes when the card selects no test
- the focused check never runs here, also when a `Done when` is run, and a lint or format miss never sets a Card `blocked` here.

Any miss sets the slice to `blocked`.

## Fixture Repair Check

The main session runs these with commands, not reasoning, after `test-author` returns a `Scope: fixture`, `Scope: regression`, `Scope: call`, or `Scope: move` edit. `small` lane: diff against `HEAD` instead of `Tests locked`.

- `node .github/skills/pull-work/scripts/oracle-edit.mjs check <slug> <SNN>` exits 0 (it checks that only this card's paths changed, that a fixture edit adds or removes no assert line, that a regression edit removes no line and tags each new case with an `Adds` ID, and that a call edit adds or removes no assert line, adds no file, and changes only files that hold a name from `Changed calls`)
- with a Lint Config, `node .github/skills/pull-work/scripts/focused-lint.mjs tests check <slug> <PNN> <SNN>` exits 0
- `node .github/skills/pull-work/scripts/done-when.mjs own <slug> <PNN> <SNN>` runs this card's own tests and passes: for `fixture`, the tests pass, but while `<SMM>` (the card this card serves) is not `completed`, the result of `<SMM>`'s scenarios does not fail the check (a `Scope: regression` card's `Adds` IDs count as owned by the card it serves until that card is `completed`, the same rule as `Materializing Done When`); for `call`, every `Restores` case is reported, with an `ok` or `not ok` line under its own title, and its result does not fail the check; for `move`, the cases that stay and the new unit cases pass
- for `regression`, each `Adds` test fails on the current code with an assertion failure
- for `move`, `oracle-edit.mjs check` also checks that each moved case left its old file and stands in a unit suite of its line, and that each staying case is still there

A miss goes to `node .github/skills/pull-work/scripts/oracle-edit.mjs retry <slug> <SNN>`, which allows one retry per Card; a second miss, or a miss with no retry, fails the repair.

## Rules

- card IDs are `S01`, `S02`, ... in dependency order; fix cards from Triage continue the numbering
- each scenario has exactly one owning `build` card; `fix` and `test-fix` cards reference scenarios through `Restores` and never own them
- Walking skeleton: a phase in which two or more changed modules meet in one path starts its `build` cards with `## SNN - Walking skeleton: <command or entry point>` (work-planner `## Slicing`)
- slices whose `Files` overlap never run in parallel
- a card states its own context: copy the invariants it needs rather than linking to the header
- keep each card under ~60 lines
- no status anywhere in this file
- for a Driver `Slice Run` repository, `slices.json` is generated from the cards (ID, title, `Depends on`, scenario IDs, tier) and never hand-edited
- a legacy `Review:` line on a Card changes nothing and needs no edit

## Skeleton

```md
# P02 - <name>

- **Outcome:** ...
- **Covers:** R3, R4, Q-latency
- **Invariants:** ...
- **Harness:**
  - run: `npx mocha`; select `--grep "<ids>"`; exclude `--grep "<ids>" --invert`
  - tag: test title starts with `[R3-01]`
  - count: `N passing` line
  - assert: `^\s*(assert|expect)|\btest\(`
- **Planning sweeps:** one value per sweep, from `## Planning Sweeps`.
  - Locked tests: none
  - Sibling rules: not applicable - no Card changes such a rule
  - Path case: not applicable - no Card compares Git paths
- **Modules:**
  - Made private: none
  - Split: none
  - Wide, not split: none
- **Card Check:** 2 Cards checked (S01, S02); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `npx mocha --reporter=tap "tests/**/*.test.ts"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace <slug> <PNN>` R3-01 R3-02 Q-latency
  - lock: `git diff --exit-code <Tests locked> -- tests/acceptance`
  - mutation: `<A> (<stack>) | none | skipped - <cause>`

## S01 - <name>

- **Kind:** build
- **Goal:** ...
- **Depends on:** none
- **Tier:** junior - mirrors an existing command handler
- **Scenarios:**
  - R3-01 (acceptance): Given ..., when ..., then ...
  - R3-02 (acceptance): Given ..., when ..., then ... (failure)
- **Acceptance tests:** `tests/acceptance/p02-s01.test.ts`, `tests/acceptance/fixtures/p02-s01/`
- **Files:** create `src/...`; edit `src/...`; create `tests/unit/p02-s01.test.ts`
- **Patterns:** `src/cli/check.ts:12 - command registration and exit-code handling`
- **Decisions:** ...
- **Do not:** edit `tests/acceptance/**`; add dependencies
- **Done when:** `npx mocha --grep "R3-01|R3-02" tests/acceptance/p02-s01.test.ts` and `npx mocha tests/unit/p02-s01.test.ts` exit 0; targets R3-01, R3-02; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
```
