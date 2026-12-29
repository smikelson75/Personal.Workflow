# P52 - One repair retry, changed calls, and rejected claims fixed in one pass

- **Outcome:** a missed or rejected `Oracle` edit gets one retry of any kind before `/pull-work` stops, a locked unit test can follow a listed public function whose shape has to change, and the fixes of rejected equivalence claims are built in one pass with no `Review` round and no second mutation run.
- **Covers:** R147, R145 (changed call), R149 (`Changed calls:`, `, no Review`), R204 (one pass, no `Review`), R146 (cap), R99 (`fixture repair` for a public function), R150 (changed-call check), R196 (one shared retry), Q-bounded-repair-retry, Q-no-round-for-a-rejected-claim
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; scripts run from the Project Repo root.
  - A `-core.mjs` file is pure: no argv, environment, file, network, process, stdout, stderr, exit status, or clock. Its unit suite starts no process and touches no file.
  - A changed call is written `<path>: <old shape> -> <new shape>`. A shape is `<name>(<parameters>)`, may end with `: <result>`, and never holds ` -> `. Only `changed-call-core.mjs` reads it.
  - `oracle-edit.mjs check` keeps every output line and exit code for `Scope: fixture` and `Scope: regression`.
  - The one retry of a Card is counted by the Card line `- **Repair retry:** <misses>`, so it also counts after a Conversation closed.
  - No file under `core/` names a mutation or lint tool, or spells the name of the agent-instructions file (locked `[R22-03]`).
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R147-102]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R147, R99: that `/pull-work` dispatches `test-author` at most twice for a Card and no `phase-lead` for a retry is session behavior. S03 checks the program that allows or refuses the retry, and S04 the markers that state the rule.
  - R147: that every changed line belongs to a call of the named function with the same input values is judged by `test-reviewer`. S02 checks what a program can see, and S05 the reviewer's markers.
  - R204: that `phase-lead` runs once per mutation step is session behavior. S06 checks the next step that the program names and the markers.
- **Planning sweeps:**
  - Locked tests: [R147-08] core/tools/workflow-core/tests/acceptance/p26-s01.test.mjs - S01; [R147-29] core/tools/workflow-core/tests/acceptance/p36-s05.test.mjs - S01; [R147-101] core/tools/workflow-core/tests/acceptance/p47-s08.test.mjs - S01; [Q-bounded-tag-retry-lint] core/tools/workflow-core/tests/acceptance/p47-s08.test.mjs - S01; [R201-11] core/tools/workflow-core/tests/acceptance/p49-s12.test.mjs - S01
  - Sibling rules: core/skills/pull-work/SKILL.md:109 - S04; core/skills/pull-work/SKILL.md:112 - S04
  - Path case: S02; S03
- **Product Map:** add workflow-core core/skills/pull-work/scripts/changed-call-core.mjs; add workflow-core tests/unit/changed-call-core.test.mjs
- **Old lint errors:** 2 in 1 files; in Cards: S02 (2); cleanup Cards: none
- **Card Check:** 7 Cards checked (S01, S02, S03, S04, S05, S06, S07); 6 faults fixed (S04, S05); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace workflow-core P52` R147-102 R147-103 R147-104 R147-105 R147-106 R147-107 R147-108 R147-109 R147-110 R147-111 R196-13 Q-bounded-repair-retry R147-112 R147-113 R147-114 R147-115 R99-36 R145-14 R147-116 R147-117 R147-118 R150-52 R204-07 R204-08 R204-09 R204-10 R146-09 Q-no-round-for-a-rejected-claim R149-27 R149-28 R149-29 R149-30 R149-31 R150-53 R150-54 R150-55 R150-56
  - lock: `git diff --exit-code <Tests locked> -- core/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Locked tests expect the new retry and claim rules

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** five locked tests stop expecting that every miss other than a tag, lint, or format miss rejects at once, that `oracle-edit.mjs` knows two scopes, and that rejected claims are fixed in a Review round.
- **Depends on:** none
- **Tier:** senior - changes what five locked tests expect
- **Restores:** R147-08, R147-29, R147-101, Q-bounded-tag-retry-lint, R201-11
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p26-s01.test.mjs`, `core/tools/workflow-core/tests/acceptance/p36-s05.test.mjs`, `core/tools/workflow-core/tests/acceptance/p47-s08.test.mjs`, `core/tools/workflow-core/tests/acceptance/p49-s12.test.mjs`
- **Files:** none
- **Decisions:**
  - `[R147-08]`: the stop line is `Oracle edit stopped: S04 is not a fixture, regression, or call test-fix Card`. The usage check stays.
  - `[R147-29]`: the `- Reject:` line names `second`, `miss lines`, and `no reviewer`, and no longer `any other miss` or `at once`. The title says that a second miss rejects.
  - `[R147-101]`: the `- Tag retry:` part stays. The `- Reject:` line no longer has to name a lint or format miss.
  - `[Q-bounded-tag-retry-lint]`: the `- Tag retry:` line keeps `share one retry` and `at most once per Card in a run`. Besides it, only the `- Repair retry:` line may hold `once more`.
  - `[R201-11]`: the `- Settle:` line holds `Claim fix` in place of `Review round`. Every other assertion of the test stays.
  - No other test in the four files changes.
- **Do not:** edit any other test; loosen an assertion that is not named above
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R147-08|R147-29|R147-101|Q-bounded-tag-retry-lint|R201-11)\]" core/tools/workflow-core/tests/acceptance/p26-s01.test.mjs core/tools/workflow-core/tests/acceptance/p36-s05.test.mjs core/tools/workflow-core/tests/acceptance/p47-s08.test.mjs core/tools/workflow-core/tests/acceptance/p49-s12.test.mjs` exits 0
- **Stop and report if:** a test needs a behavior that no Card pins; a file outside Acceptance tests must change
- **Lint checked:** 4 files

## S02 - `oracle-edit.mjs check` judges a changed call

- **Kind:** build
- **Goal:** `oracle-edit.mjs check` accepts a `Scope: call` Card, passes a draft that changes only lines outside the assertions of tests that call the named function, and names every other change.
- **Depends on:** S01
- **Tier:** senior - creates the changed-call format that S03, S05, and S07 build on
- **Scenarios:**
  - Base: `calc` in the `standard` lane with P04, the phase-header assert regex `^\s*assert|\btest\(`, `Oracle` `tests/calc`, and the locked `tests/calc/unit/total.test.mjs` that imports `total`, calls it on a line of its own as `const sum = total([2, 3]);`, and asserts on `sum`. Card S10 `Changed calls for S04` has `Kind: test-fix`, `Scope: call`, that file as `Acceptance tests`, and the `Changed calls` entry `src/total.mjs: total(items) -> total({ items, currency })`.
  - R147-102: Given a draft that changes only the call line to `const sum = total({ items: [2, 3], currency: 'EUR' });`, when `oracle-edit.mjs check calc S10` runs, then it prints exactly `Oracle edit check: pass (call)` and exits 0; it does the same when the entry is `src/total.mjs: total(items) -> sumOf(items)` and the draft changes the import and the call to `sumOf`; and in the `small` lane with no lock.
  - R147-103: Given a draft that also changes `assert.equal(sum, 5);` to `assert.equal(sum, 6);`, when the check runs, then it exits 1 with one `Oracle edit check: fail - tests/calc/unit/total.test.mjs:<line> assert line changed` line for the removed line and one for the added line, and no other line (failure).
  - R147-104: Given a draft that also changes the locked `tests/calc/rate.test.mjs`, which is not in the Card, when the check runs, then it exits 1 with `Oracle edit check: fail - tests/calc/rate.test.mjs outside the Card's Acceptance tests`; given the Card names that file too and it holds neither `total` nor `sumOf` as a word (it holds `totals`), then the line is `Oracle edit check: fail - tests/calc/rate.test.mjs calls no changed function`; given the draft creates `tests/calc/unit/new.test.mjs`, which the Card names, then the line is `Oracle edit check: fail - tests/calc/unit/new.test.mjs is a new file` (failure).
  - R147-105: Given Card S10 with no `Changed calls` field, when the check runs, then it exits 1 with `Oracle edit check: fail - no Changed calls line`; given the entry `src/total.mjs: total(items)`, then the line is `Oracle edit check: fail - Changed calls line not usable: src/total.mjs: total(items)` (failure).
  - R147-106: Given `core.ignorecase` is `true` and the Card names `tests/calc/unit/Total.test.mjs`, when the check of the draft of R147-102 runs, then it passes; given `core.ignorecase` is `false`, then it exits 1 with an `outside the Card's Acceptance tests` line.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p52-s02.test.mjs`
- **Files:** create `core/skills/pull-work/scripts/changed-call-core.mjs`; edit `core/skills/pull-work/scripts/oracle-edit-core.mjs`; edit `core/skills/pull-work/scripts/oracle-edit.mjs`; create `tests/unit/changed-call-core.test.mjs`; edit `tests/unit/oracle-edit.test.mjs`; edit `tests/cli/oracle-edit-cli.test.mjs`
- **Old lint fixes:**
  - core/skills/pull-work/scripts/oracle-edit-core.mjs:80 sonarjs/cognitive-complexity - Refactor this function to reduce its Cognitive Complexity from 22 to the 15 allowed.
  - core/skills/pull-work/scripts/oracle-edit-core.mjs:99 sonarjs/no-nested-conditional - Extract this nested ternary operation into an independent statement.
- **Patterns:** `core/skills/pull-work/scripts/oracle-edit-core.mjs:80 - findMisses(): one located miss text per broken rule`; `core/skills/pull-work/scripts/added-lint-core.mjs:1 - a small pure module that reads one Card section and imports foldPath() from gate-core.mjs`; `tests/unit/oracle-edit.test.mjs:1 - the unit suite of findMisses()`
- **Decisions:**
  - `changed-call-core.mjs` exports `readChangedCalls(sectionText)`, which returns `{ calls, bad }`. It reads the lines that start with two spaces and `- ` directly below the line `- **Changed calls:**`. `calls` holds `{ path, from, to, fromName, toName }` in file order: `path` ends at the first `: `, and the rest splits at its one ` -> `. A name is the leading `[A-Za-z_$][\w$]*` of a shape and is followed by `(`. A line that does not fit is in `bad` as its text without the `  - `. Backticks around the whole entry are removed first. Lines end with `\n` or `\r\n`.
  - `parseCard` also returns `calls` and `bad` of its Card.
  - `findMisses` for `call`: every removed or added line that matches the assert regex gives `assert line changed`, as for `fixture`. Per changed path of the Card: an untracked file gives `<path> is a new file`; otherwise a file whose text at the base and in the working tree holds no `fromName` or `toName` as a whole word gives `<path> calls no changed function`, a check that runs only when the Card has at least one usable entry. `oracle-edit.mjs` reads both texts and hands them over; a deleted file has an empty text. These path misses are sorted with the others, with line 0.
  - The misses `no Changed calls line` (no field, or a field with no entry) and `Changed calls line not usable: <text>` come last, like the `Adds` misses.
  - A missing assert line in the phase header is the same error for `call` as for `fixture`.
  - The stop text is `<SNN> is not a fixture, regression, or call test-fix Card`.
  - The comparison of a Git path with the Card's `Acceptance tests` folds letter case with `foldPath()` of `gate-core.mjs` when `git config --bool core.ignorecase` is `true`, for every scope; the printed path is the one Git reports, and the diff of the Card's paths is taken with Git's paths.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change the `USAGE` line; parse JavaScript; change an output line of the scopes `fixture` and `regression`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R147-102|R147-103|R147-104|R147-105|R147-106)\]" core/tools/workflow-core/tests/acceptance/p52-s02.test.mjs` and `node --test --test-reporter=tap tests/unit/changed-call-core.test.mjs tests/unit/oracle-edit.test.mjs tests/cli/oracle-edit-cli.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 6 files

## S03 - `oracle-edit.mjs retry` allows or refuses the one retry

- **Kind:** build
- **Goal:** `oracle-edit.mjs retry <slug> <SNN> [--miss "<text>"]...` says whether the Card's draft is kept, is restored, or gets no retry, and prints the Brief line.
- **Depends on:** S02
- **Tier:** senior - one wrong branch would let a changed assertion be tried again
- **Scenarios:**
  - Base: `calc` as in the acceptance tests of `oracle-edit.mjs check`: P04 in the `standard` lane, assert regex `^\s*assert|\btest\(`, the locked `tests/calc/a.test.mjs`, and regression Card S09 with `Adds: R3-05, R3-06` that names `tests/calc/a.test.mjs` and the new file `tests/calc/b.test.mjs`.
  - R147-107: Given a draft whose new file holds a case tagged `[R3-05]` and none for `R3-06`, when `retry calc S09` runs, then stdout is exactly `Retry: keep` and `Tag retry: S09 - R3-06 has no new case`, and it exits 0.
  - R196-13: Given the same draft and `--miss "lint: tests/calc/b.test.mjs:3 acme/no-unused - x"`, when `retry` runs, then the second line is `Tag retry: S09 - R3-06 has no new case; lint: tests/calc/b.test.mjs:3 acme/no-unused - x`; a draft with no edit miss and only a `lint: `, `format: `, or `exception: ` miss is kept too.
  - R147-108: Given a draft that passes the check and `--miss "test-reviewer: the new case depends on the second of two commits"`, when `retry` runs, then stdout is exactly `Retry: restore` and `Repair retry: S09 - test-reviewer: the new case depends on the second of two commits`, and it exits 0; given the draft also misses `R3-06`, then the line holds both misses, joined by `; `, the edit miss first.
  - R147-109: Given a draft that changes the locked import line of `tests/calc/a.test.mjs`, when `retry` runs, then it prints `Retry: restore`; given a `Scope: fixture` Card whose draft adds an assert line and removes none, then it prints `Retry: restore`.
  - R147-110: Given a draft that removes a locked `assert.equal(...)` line and has no `R3-06` case, when `retry` runs, then stdout is exactly `Retry: none - locked assertion line changed: tests/calc/a.test.mjs:<line>`, and it exits 1; the same holds for a changed test title, for a `Scope: fixture` and a `Scope: call` Card, and for a removed assert line in a locked file outside the Card's `Acceptance tests` (failure).
  - R147-111: Given a draft with no edit miss and no `--miss`, when `retry` runs, then stdout is exactly `Oracle edit stopped: no miss for S09`, and it exits 3; given an unknown option, an empty `--miss`, or no Card ID, then it exits 2, and stderr holds the lines `usage: node oracle-edit.mjs check <slug> <SNN>` and `usage: node oracle-edit.mjs retry <slug> <SNN> [--miss "<text>"]...` (failure).
  - Q-bounded-repair-retry: Given a `Scope: fixture`, a `Scope: regression`, and a `Scope: call` Card that each hold the line `- **Repair retry:** R3-06 has no new case`, when `retry` runs with a tag miss, a lint miss, or a reviewer's reason, then stdout is exactly `Retry: none - <SNN> already had its retry`, and it exits 1; no file of the repository changed in any case of this Card.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p52-s03.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/oracle-edit.mjs`; edit `core/skills/pull-work/scripts/oracle-edit-core.mjs`; edit `tests/unit/oracle-edit.test.mjs`; edit `tests/cli/oracle-edit-cli.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/oracle-edit.mjs:79 - check(): the inputs and the diff of a Card`; `core/skills/pull-work/scripts/mutation-round-core.mjs:118 - parseSettle(): repeated options as a list or a problem`
- **Decisions:**
  - Pure `retryOf({ id, retried, removedAsserts, editMisses, given })` in `oracle-edit-core.mjs` returns `{ code, lines }`. The first match decides: `retried` -> `Retry: none - <id> already had its retry`, exit 1; a removed assert line -> `Retry: none - locked assertion line changed: <path>:<line>` with the first one in path and line order, exit 1; no miss at all -> the stop; every miss is a tag, lint, or format miss -> `Retry: keep` and `Tag retry: ...`; otherwise `Retry: restore` and `Repair retry: ...`, exit 0.
  - A tag miss ends with `has no new case`, or holds `new case tag ` and ends with ` is not in Adds`. A lint or format miss is a `--miss` text that starts with `lint: `, `format: `, or `exception: `. An edit miss never counts as one.
  - The misses stand in the order of `check`, then the `--miss` texts as given. Every run of white space in a `--miss` text becomes one space, and the ends are trimmed.
  - `parseCard` also returns `retried`: the Card has a line that starts with `- **Repair retry:**`.
  - `removedAsserts` comes from the diff of the Card's paths and of every changed tracked `Oracle` path outside them, against the same base as `check`. A deleted locked file counts with its removed lines. With no assert line in the phase header, a removed line of any text counts for `regression`, and the other scopes keep the error of `check`.
  - `retry` is read-only like `check`: it restores nothing and writes no Card line. `/pull-work` does both.
- **Do not:** edit `core/tools/workflow-core/tests/**`; change a line that `check` prints; write a file
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R147-107|R196-13|R147-108|R147-109|R147-110|R147-111|Q-bounded-repair-retry)\]" core/tools/workflow-core/tests/acceptance/p52-s03.test.mjs` and `node --test --test-reporter=tap tests/unit/oracle-edit.test.mjs tests/cli/oracle-edit-cli.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 4 files

## S04 - Fixture Repair gives a Card one retry of any kind

- **Kind:** build
- **Goal:** `## Fixture Repair` runs `oracle-edit.mjs retry` after every miss and `reject`, dispatches `test-author` once more when it allows that, and rejects otherwise; both agents report what rules a retry out.
- **Depends on:** S03
- **Tier:** senior - rewrites the lines that decide when an `Oracle` edit is tried again
- **Scenarios:**
  - R147-112: Given the `## Fixture Repair` section of pull-work's `SKILL.md`, when it is read, then exactly one line starts with `- Repair retry:` and holds `oracle-edit.mjs retry <slug> <SNN>`, `Retry: restore`, `Tests locked`, `test-author`, `once more`, `Repair retry: SNN - <miss, or the reviewer's reason>`, `- **Repair retry:**`, `docs(<slug>): retry SNN`, `no phase-lead`, and `asks the Developer nothing`; and the `- Tag retry:` line holds `oracle-edit.mjs retry <slug> <SNN>` and `Retry: keep`.
  - R147-113: Given the same section, when it is read, then exactly one line starts with `- No retry:` and holds `Retry: none`, `Cannot pass:`, `spec silent`, and `/behavior-spec <slug>`; step 4 names `- Repair retry:` and `- Reject:`; and no line holds `On any miss or`.
  - R147-114: Given the agents, when they are read, then the report part of `test-reviewer.agent.md` holds `Retry: allowed` and `Retry: none - <changed expectation|other result needed|spec silent>`, and that of `test-author.agent.md` holds `Cannot pass: <other result needed|spec silent> - <why>`.
  - R147-115: Given PHASE-FORMAT, when it is read, then its `## Card Schema` holds a `- **Repair retry:**` field that names `/pull-work`, its `## Fixture Repair Check` names `oracle-edit.mjs retry <slug> <SNN>` and no longer holds `Any miss fails the repair.`, and the `## Brief` section of pull-work's `SKILL.md` names `Repair retry:`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p52-s04.test.mjs`
- **Files:** edit `core/skills/pull-work/SKILL.md`; edit `core/skills/work-planner/references/PHASE-FORMAT.md`; edit `core/agents/test-author.agent.md`; edit `core/agents/test-reviewer.agent.md`
- **Patterns:** `core/skills/pull-work/SKILL.md:114 - the - Tag retry: line`; `core/agents/test-reviewer.agent.md:26 - the Report list`
- **Decisions:**
  - Step 4 of `## Fixture Repair`: the approve part stays word for word. Its last part becomes: a miss of step 2, or a `reject` in step 3, goes to `- No retry:`, `- Tag retry:`, or `- Repair retry:`, and a rejected edit to `- Reject:`.
  - After any miss or `reject` that `- No retry:` does not settle, the session runs `node .github/skills/pull-work/scripts/oracle-edit.mjs retry <slug> <SNN>` once, before it restores anything, with one `--miss "<text>"` per `lint:`, `format:`, and `exception:` line, per failed own test, and per reviewer's reason (`test-reviewer: <reason>`). A `test-author` stop that is no `Cannot pass:` is a `--miss` too.
  - Exit 0: copy its second line into the Brief, write `- **Repair retry:** <the misses of that line>` on the Card, commit only the phase file as `docs(<slug>): retry SNN`, dispatch `test-author` once more with the misses, and rerun steps 2 and 3. `Retry: keep` keeps the draft (`- Tag retry:`). `Retry: restore` first returns every `Oracle` path that the draft changed to `Tests locked` (`HEAD` in the `small` lane) and removes its new files (`- Repair retry:`). A miss or `reject` after that goes to `- Reject:`.
  - The `- Tag retry:` line keeps every marker that locked `[R147-28]`, `[Q-bounded-tag-retry]`, `[R147-101]`, and `[Q-bounded-tag-retry-lint]` name: `exit 1`, `has no new case`, `is not in Adds`, `keeps the draft`, `test-author`, `once more`, `Tag retry: SNN - <miss>[; <miss>...]`, `at most once per Card in a run`, `asks the Developer nothing`, `focused-lint.mjs tests check`, `Scope: fixture` in backticks, and `share one retry`. All kinds of miss share the one retry.
  - `- No retry:`: exit 1 of `retry` (`Retry: none`), a `Cannot pass:` line of `test-author`, or a `Retry: none` line of `test-reviewer` rejects at once. For `spec silent` the Brief also prints `/behavior-spec <slug> — <observable gap>`.
  - `- Reject:`: a rejected edit, or a second miss or `reject`, restores every `Oracle` path of the draft, writes `- **Verdict:** reject` with the reviewer's report, or the miss lines when no reviewer ran, sets `Scope: assertion` and `Next: phase review PNN`, commits, dispatches no engineer, and ends with the `/work-planner` Continue line. No `test-reviewer` runs after a miss of step 2.
  - Only the lines `- Tag retry:` and `- Repair retry:` of the section hold `once more`.
  - PHASE-FORMAT, `## Fixture Repair Check`: the line `Any miss fails the repair.` becomes a line that says that a miss goes to `oracle-edit.mjs retry <slug> <SNN>`, which allows one retry per Card, and that a second miss, or a miss with no retry, fails the repair.
  - `test-reviewer` prints on `reject` one of the two `Retry:` lines: `none` when an assertion, test title, or expected value changed, when the case can pass only with another expected result, or when the spec does not say the result. `test-author` prints `Cannot pass:` for the last two.
  - The tag-retry sentence of `test-author`'s `Scope: regression` bullet stays; a new sentence says that on a `Retry: restore` it starts again from the locked files with the given misses.
- **Do not:** edit `core/tools/workflow-core/tests/**` or a script; add a second retry; dispatch `phase-lead` in this section; remove a commit subject of the section
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R147-112|R147-113|R147-114|R147-115)\]" core/tools/workflow-core/tests/acceptance/p52-s04.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - `Phase Lead` can order a changed call

- **Kind:** build
- **Goal:** `phase-lead` returns `fixture repair` for a listed public function that needs another shape, `/pull-work` writes a `Scope: call` Card for it and updates the Cards that list the function, and both test agents know the rules of the edit.
- **Depends on:** S04
- **Tier:** senior - adds a third kind of `Oracle` edit to every text that names two
- **Scenarios:**
  - R99-36: Given the `## Escalation` section of pull-work's `SKILL.md`, when it is read, then exactly one line starts with `- Changed call:` and holds `## SNN - Changed calls for <SMM>`, `Scope: call`, `- **Changed calls:**`, `Public functions`, `Files add:`, `focused-lint.mjs settings`, and `Next: fixture repair SNN`; and the `- Fixture repair:` line names `- Changed call:`.
  - R145-14: Given `phase-lead.agent.md`, when it is read, then the `fixture repair` bullet of `## Senior stop` names `listed public function`, `Changed call:`, and `Files add:`; the `adr-candidate` bullet of `## Review round` says `no public interface`; and the `## Output` block holds the line `Changed call: <M<n>|SNN> - <path>: <old shape> -> <new shape> - cases: <ID>[, <ID>...] - tests: <test path>[, <test path>...]`.
  - R147-116: Given pull-work's `SKILL.md`, when it is read, then the first paragraph of `## Fixture Repair` names `Scope: call`, step 4 and the commit table hold `test(<slug>): change calls for <SMM>`, and the line that starts ``When a `Scope: fixture` `` names `Scope: call`.
  - R147-117: Given the test agents, when they are read, then `test-author.agent.md` has one line that starts with ``- `test-fix` cards with `Scope: call` `` and names `Changed calls`, `assertion`, `import`, `same input values`, and `added argument`, and one line that starts with `- Call on its own line:` and names `assert` and `locked unit test`; and `test-reviewer.agent.md` has one line that starts with `- Call cards:` and names `Changed calls`, `belongs to a call`, and `input values`.
  - R147-118: Given the `## Review` section of pull-work's `SKILL.md`, when it is read, then one line that starts with `- Changed calls:` after its leading spaces holds `## SNN - Changed calls for <SMM>`, `Public functions`, `Files`, and `Next: fixture repair SNN`; the `- Lock first:` line names `Scope: call`; and the line that starts with `- Exit 0: write one` after its leading spaces names `Changed calls`.
  - R150-52: Given PHASE-FORMAT and PLAN-FORMAT, when they are read, then the `- **Scope:**` or `- **Scope**` line of `## Card Schema` defines `call`, `## Card Schema` holds a `- **Changed calls:**` field with `<path>: <old shape> -> <new shape>`, the `done-when.mjs own` line of `## Fixture Repair Check` says for `call` that every case is `reported` and that its result does not fail the check, and the `fixture repair S06` line of PLAN-FORMAT names `Scope: call`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p52-s05.test.mjs`
- **Files:** edit `core/skills/pull-work/SKILL.md`; edit `core/skills/work-planner/references/PHASE-FORMAT.md`; edit `core/skills/work-planner/references/PLAN-FORMAT.md`; edit `core/agents/phase-lead.agent.md`; edit `core/agents/test-author.agent.md`; edit `core/agents/test-reviewer.agent.md`
- **Patterns:** `core/skills/pull-work/SKILL.md:97 - the - Fixture repair: line of ## Escalation`; `core/skills/pull-work/SKILL.md:186 - the Regression cases: line of ## Review`; `core/agents/test-reviewer.agent.md:24 - the - Regression cards: rule`
- **Decisions:**
  - `- Changed call:` of `## Escalation`: when the `fixture repair` outcome has `Changed call:` lines, the Card is `## SNN - Changed calls for <SMM>` with `Kind: test-fix`, `Scope: call`, `Restores:` the scenario IDs after `cases:`, `Acceptance tests:` the paths after `tests:`, `Goal:` the outcome's what and why, and `- **Changed calls:**` with one sub-bullet `<path>: <old shape> -> <new shape>` per line. The session writes the new shape into the `Public functions` of every Card that lists the function, and adds the `Files add:` paths, the production files that call it, to `<SMM>`'s `Files` after the settings check and the `- Old lint errors:` run of `- Retry:`. The rest follows `- Fixture repair:`, whose own Card form stays for every other repair.
  - In `Changed call: <M<n>|SNN> - <path>: <old shape> -> <new shape> - cases: <ID>[, <ID>...] - tests: <test path>[, <test path>...]`, `M<n>` is the merged finding of a `Review` round, whose fix Card is `<SMM>`, and `SNN` is the stopped Card of a `senior` stop. There is one line per function.
  - A listed public function is one that a `- **Public functions:**` field of a Card in any phase file of the `Plan` names. When no Card names the function, `phase-lead` returns no `Changed call:` line.
  - `phase-lead`: a changed call covers every locked unit test of the active `Product` that calls the function. An added argument only takes a value that the case or its `Scenario` already gives; when it does not, the outcome is `stop`. A changed call may also stand beside a `Fix card:` line of a `Review` round.
  - `## Review`: the sub-bullet `- Changed calls:` below `- Regression cases:` writes that Card for each finding of a round with `Changed call:` lines, writes the new shape into the `Public functions` of every Card that lists the function, adds the production files that call it to the fix Card's `Files` (`phase-lead` names them in the `Fix card:` line), names the Card in the fix Card's `Depends on`, and locks it in the same step as the regression Cards.
  - `## Review`, `- Exit 0: write one`: `Next` goes to the lowest regression or `Changed calls` Card of the round (`Next: fixture repair SNN`), and to the first fix Card only when the round has neither.
  - `test-author`, `Scope: call`: change only the import, the name, the form of the arguments, or how the result is read, for the functions in `Changed calls`; keep the same input values; an added argument only takes a value that the case or its `Scenario` already gives; change no assertion line and no title. Write an import that may not exist yet so that every case is still reported, such as `import * as total from`.
  - `test-author`, `- Call on its own line:`: in a locked unit test no line that matches the `Harness` `assert` regex holds the call of a public function; the call has its own lines, and a case that expects an error wraps the call in a named function first.
  - `test-reviewer`, `- Call cards:`: in place of checks 1-3, every assertion line and title at the lock is unchanged, each changed line belongs to a call of a function in `Changed calls`, and the input values are the same.
  - Own-test rule for `call`: each `Restores` case has an `ok` or `not ok` line under its own title.
- **Do not:** edit `core/tools/workflow-core/tests/**` or a script; change the text for `Scope: fixture` and `Scope: regression` beyond naming the third scope; write planning rules for `Public functions`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R99-36|R145-14|R147-116|R147-117|R147-118|R150-52)\]" core/tools/workflow-core/tests/acceptance/p52-s05.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - Rejected claims are fixed in one pass before the full suite

- **Kind:** build
- **Goal:** a `Claim fix` Card starts no `Review` round and no second mutation run, and the `- Settle:` line locks the regression cases, builds the fix Cards, and goes on to the full suite.
- **Depends on:** S05
- **Tier:** senior - changes the order of the end of a `Phase`
- **Scenarios:**
  - Base: `calc` P04 with the `completed` build Card S01, the commit `docs(calc): complete P04 review`, a record whose mutation step ended at that commit, and then Card S09 `Claim fix: negative length` (`Kind: fix`, `Files: edit src/total.mjs`).
  - R204-07: Given S09 is `completed` in a commit after the mutation step, when `phase-step.mjs calc P04` runs, then it prints exactly `Step: suite`; it prints the same when the record is gone and a `docs(calc): record P04 mutation round` commit stands before S09's commit.
  - R204-08: Given S09 is `planned` or `ready`, or its regression Card S08 `Regression cases for S09` is `planned`, when `phase-step.mjs calc P04` runs, then it prints exactly `Step: cards`.
  - Q-no-round-for-a-rejected-claim: Given S08 `Regression cases for S09`, S09, and S10 `Claim fix: unsorted input` are planned and then `completed` one commit at a time, when `phase-step.mjs calc P04` runs after each commit, then no output holds `review` or `mutation`, and the last one is `Step: suite`; given a `build` Card that changed `src/total.mjs` is also `completed`, then the output starts with `Step: review refix `.
  - R146-09: Given a phase file with `Review round 5 fix: a` and `Claim fix: b`, when `review-round.mjs status calc P04` runs, then it prints `Review round: 5 of 5`; and the `- Settle:` line of pull-work's `SKILL.md` does not hold `review-round.mjs open`.
  - R204-09: Given the `- Settle:` line of `## Mutation Fix Rounds`, when it is read, then it holds `## SNN - Claim fix: <defect class>`, `Restores: review - `, `- **Pre-fix:**`, `docs(<slug>): plan PNN claim fixes`, ``no `Review` round``, `no second mutation run`, `- Lock first:`, and `Next: gate PNN`.
  - R204-10: Given `phase-lead.agent.md`, when `## Rejected claims` is read, then the `open` bullet names `the spec does not answer`, and the section holds `one Card per defect class`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p52-s06.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/phase-step-core.mjs`; edit `tests/unit/phase-step-core.test.mjs`; edit `core/skills/pull-work/SKILL.md`; edit `core/skills/work-planner/references/PHASE-FORMAT.md`; edit `core/agents/phase-lead.agent.md`
- **Patterns:** `core/skills/pull-work/scripts/phase-step-core.mjs:25 - kindOf(): one word per kind of Card`; `tests/unit/phase-step-core.test.mjs:58 - a unit case of a Card title`; `core/skills/pull-work/SKILL.md:146 - the - Settle: line`
- **Decisions:**
  - `kindOf` returns `claim` for a Card whose title starts with `Claim fix: `, after the `late` test. No step function counts a `claim` Card; an open one is still `cards` through `unfinishedStep`.
  - The `- Settle:` line keeps its first dispatch, the `settle` command, the owner command, the `review-scope.mjs sweep` diff, the follow-up rules, and every marker of locked `[R204-05]` and `[R145-13]`. `phase-lead` is not dispatched again when it returns no usable result; `settle` then runs with no `--result`.
  - Each `Fix card:` line becomes `## SNN - Claim fix: <defect class>`, written like a fix Card of `## Review` (`Kind: fix`, `Restores: review - <merged finding>`, `- **Pre-fix:** <sha>`, `Files` after the settings check, regression Card, `Done when`), but `review-round.mjs open` never runs for it. The commit is `docs(<slug>): plan PNN claim fixes`, with one `Audit-Sibling:` trailer per fix Card with a sibling copy and one `Audit-Follow-up:` per follow-up, and no `Audit-Review:` trailer.
  - Order: set `Next: fixture repair SNN` for the lowest regression Card, or the fix Cards when there is none; `- Lock first:`, `- Then dispatch:` without its re-review, and `- Rejected regression:` of `## Review` hold; a fix Card follows `## Escalation`. After the last fix Card `Next: gate PNN`, with no `Review` round and no second mutation run, so `phase-step.mjs` names the full suite. A later break is a `Late Fix`.
  - PHASE-FORMAT: `Pre-fix` names `Claim fix` Cards beside `Review` fix and `Late Fix` Cards.
  - `phase-lead`, `## Rejected claims`: `open` is for an input that the spec does not answer, and for a repair that needs a changed locked assertion or a hard-to-reverse decision. `fixed` gives one Card per defect class. No claim gives a `Stop:` line, also not `spec-gap`.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `mutation-round.mjs`, or `review-round.mjs`; change a step for a Card with another title
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R204-07|R204-08|Q-no-round-for-a-rejected-claim|R146-09|R204-09|R204-10)\]" core/tools/workflow-core/tests/acceptance/p52-s06.test.mjs` and `node --test --test-reporter=tap tests/unit/phase-step-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 2 files

## S07 - The `Landing Audit` names changed calls and fixes without `Review`

- **Kind:** build
- **Goal:** `landing-audit.mjs` prints one line per changed public function, counts a call Card as an autonomous edit, and marks each `Claim fix` Card with `, no Review`.
- **Depends on:** S02
- **Tier:** junior - adds one part beside `Follow-ups:` and one title form; every line is pinned
- **Scenarios:**
  - Base: a `Working Branch` with completed P04 of `calc`, `Tests locked: abc1234`, and one commit with `Audit-Review: P04 sweep contract=0 trust=0 sibling=0 fix=0 dropped=0`.
  - R149-27: Given Card S10 `Changed calls for S04` with `- **Verdict:** approve` and the `Changed calls` entry `src/total.mjs: total(items) -> total({ items, currency })`, when `landing-audit.mjs` runs, then the lines after `Fixes: none` are exactly `Oracle: 1 autonomous edits, test-reviewer approve 1/1`, `- S10: changed call - approve`, `Changed calls: 1`, and `- S04: src/total.mjs: total(items) -> total({ items, currency })`; a `Follow-ups:` part comes after them.
  - R149-28: Given no call Card, or one whose last verdict is `reject`, when `landing-audit.mjs` runs, then no line starts with `Changed calls:`.
  - R149-29: Given the completed fix Card S09 `Claim fix: negative length` with one file, when `landing-audit.mjs` runs, then the output holds `Fixes: 1 fix Cards (S09), 0 sibling sweeps, 0 senior retries` and `- S09: negative length (1 files), no Review`; given S07 `Review round 1 fix: unquoted path` beside it, then S07's line ends with `(1 files)`.
  - R149-30: Given modified `Product`s `calc` and `ledger`, both with completed `Phase`s, and one changed call of `calc`, when `landing-audit.mjs` runs, then its item line is `- calc S04: src/total.mjs: total(items) -> total({ items, currency })`.
  - R149-31: Given S10 changes `total(items) -> total({ items })` and S12 `Changed calls for S06` changes `total({ items }) -> total({ items, currency })`, both in `src/total.mjs`, when `landing-audit.mjs` runs, then it prints `Changed calls: 1` and `- S04: src/total.mjs: total(items) -> total({ items, currency })`; two different functions of that file are 2 lines.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p52-s07.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/landing-audit-core.mjs`; edit `tests/unit/landing-audit.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/landing-audit-core.mjs:7 - ORACLE_KINDS: one title start per kind of edit`; `core/skills/pull-work/scripts/landing-audit-core.mjs:122 - followUpLines(): a part that appears only when it has items`
- **Decisions:**
  - `ORACLE_KINDS` gains `Changed calls for ` with the kind `changed call`. The served Card's ID is the rest of the title.
  - The entries of a call Card come from `readChangedCalls()` of `changed-call-core.mjs`, called with the Card's body. A call Card counts only when its last verdict is `approve`.
  - Entries of one `Product` stand in `Phase`, Card, and entry order. An entry whose path and old shape equal the path and new shape of an earlier line joins that line: the line keeps its place, its Card ID, and its old shape, and takes the new shape.
  - `Changed calls: <n>` and its lines come after the `Oracle` part and before `Follow-ups:`, only when `<n>` is not 0. With 2 or more `Product`s an item starts with `- <slug> `.
  - `FIX_TITLE` also matches `Claim fix: <defect class>`. Only the line of such a Card ends with `, no Review`.
- **Do not:** edit `core/tools/workflow-core/tests/**` or `landing-audit.mjs`; change a line of an audit that has no call Card and no `Claim fix` Card
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R149-27|R149-28|R149-29|R149-30|R149-31)\]" core/tools/workflow-core/tests/acceptance/p52-s07.test.mjs` and `node --test --test-reporter=tap tests/unit/landing-audit.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 2 files

## S08 - Review round 1 fix: copied text in a double-quoted shell argument

- **Kind:** fix
- **Goal:** pull-work's `SKILL.md` states once how text copied from tool output or an agent report is passed as one literal shell argument, and every line that passes such text points to that rule; reaches Card Kinds: `test-fix` with `Scope: fixture`, `regression`, or `call` (`--miss`), and mutation `fix` Cards (`--claim`, `--confirmed`, `--rejected`, `--took-back`, `--reason`, `--result`); lanes or run modes: Fixture Repair in the `standard` and `small` lanes, from `Review`, `Late Fix`, a `senior` stop, or Settle; Mutation Fix Rounds and Settle in the `standard` lane only; Bash and PowerShell; edge-case inputs: text with a backtick span, `$(...)`, `$NAME`, a double quote, or a single quote
- **Depends on:** S06
- **Tier:** junior - one rule and four pointers, all pinned
- **Restores:** review - `/pull-work` tells the session to put copied text inside a double-quoted shell argument and names no literal form, so the shell runs backtick and `$(...)` spans and the script gets changed text; reaches Card Kinds: `test-fix` with `Scope: fixture`, `regression`, or `call` (`--miss`), and mutation `fix` Cards (`--claim`, `--confirmed`, `--rejected`, `--took-back`, `--reason`, `--result`); lanes or run modes: Fixture Repair in the `standard` and `small` lanes, from `Review`, `Late Fix`, a `senior` stop, or Settle; Mutation Fix Rounds and Settle in the `standard` lane only; Bash and PowerShell; edge-case inputs: text with a backtick span, `$(...)`, `$NAME`, a double quote, or a single quote
- **Pre-fix:** d057b652f0d52f0d66ad73f23a5dd52487e75b78
- **Files:** edit `core/skills/pull-work/SKILL.md`
- **Patterns:** `core/skills/pull-work/SKILL.md:115 - the - Retry run: line, which passes copied text in --miss`
- **Decisions:**
  - A new section `## Copied Text` stands directly before `## Fixture Repair` and holds the rule once.
  - The rule: text copied from tool output or an agent report is passed to a script as one literal argument that the shell does not expand. In Bash and in PowerShell that is a single-quoted argument. In Bash each inner `'` is written `'\''`. In PowerShell each inner `'` is written `''`.
  - The section also says that the `"<...>"` in an option form of this file marks the value and is not the quoting to type.
  - These lines each name `## Copied Text` for their options: `- Retry run:` of `## Fixture Repair` (`--miss`), and `- Exit 3:` (`--reason`, `--claim`), `- Exit 4:` (`--confirmed`, `--rejected`, `--took-back`, `--reason`), and `- Settle:` (`--result`) of `## Mutation Fix Rounds`.
  - Every option form in the file stays as it is written, such as `--confirmed "<id>=<reason>"`.
- **Do not:** edit `core/tools/workflow-core/tests/**` or a script; change an option form; write `once more` in `## Fixture Repair` outside the lines `- Tag retry:` and `- Repair retry:`; write `review-round.mjs open` on the `- Settle:` line; state a rule for how Windows PowerShell passes an inner double quote
- **Done when:** `git diff --check HEAD -- core/skills/pull-work/SKILL.md` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - Review round 1 fix: `Claim fix` missing from a list of autonomous fix Cards

- **Kind:** fix
- **Goal:** each text that lists the fix Cards with a `Pre-fix:` line also names `Claim fix` Cards; reaches Card Kinds: `fix` Cards titled `Claim fix`; lanes or run modes: `standard` lane, Settle, with a `Lint Config`, at `focused-lint.mjs record` and at a retry with `Files add:` paths; edge-case inputs: a count of `0`, and a `Claim fix` Card that `/work-planner` revised
- **Depends on:** S08
- **Tier:** junior - two pinned text edits
- **Restores:** review - a list of the fix Cards that carry a `Pre-fix:` line leaves out the `Claim fix` Card; reaches Card Kinds: `fix` Cards titled `Claim fix`; lanes or run modes: `standard` lane, Settle, with a `Lint Config`, at `focused-lint.mjs record` and at a retry with `Files add:` paths; edge-case inputs: a count of `0`, and a `Claim fix` Card that `/work-planner` revised
- **Pre-fix:** d057b652f0d52f0d66ad73f23a5dd52487e75b78
- **Files:** edit `core/skills/work-planner/references/PHASE-FORMAT.md`; edit `core/skills/pull-work/SKILL.md`
- **Patterns:** `core/skills/work-planner/references/PHASE-FORMAT.md:51 - the - **Pre-fix:** line, which names all three kinds of Card`
- **Decisions:**
  - The `- **Old lint errors left**` line of PHASE-FORMAT names `Review` fix, `Claim fix`, and `Late Fix` Cards, as the `- **Pre-fix:**` line does.
  - The `- Old lint errors:` line of `## Dispatch` in pull-work's `SKILL.md` says that a `Review` fix Card, a `Claim fix` Card, and a `Late Fix` Card get no `Old lint fixes` line, also in a retry.
  - The rest of both lines stays word for word. The scripts already treat a `Claim fix` Card this way.
- **Do not:** edit `core/tools/workflow-core/tests/**` or a script; change any other line
- **Done when:** `git diff --check HEAD -- core/skills/work-planner/references/PHASE-FORMAT.md core/skills/pull-work/SKILL.md` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S10 - Regression cases for S11

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R150-53, R150-54, R150-55, R150-56
- **Restores:** R150-53, R150-54, R150-55, R150-56
- **Verdict:** approve
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p28-s25.test.mjs`, `core/tools/workflow-core/tests/acceptance/p36-s02.test.mjs`
- **Goal:** `done-when.mjs` prints a path so that PowerShell also reads it as one literal argument when the path holds a typographic quote (R150, ADR 0005). The finding: PowerShell reads U+2018, U+2019, U+201A, and U+201B as `'` and U+201C, U+201D, and U+201E as `"`, but `quoteArg()` treats only the ASCII quotes as quotes. Failing inputs:
  - R150-53, in `p28-s25.test.mjs`: `done-when.mjs mutation calc P05` with `tests/unit/list’s-$id.test.mjs` (U+2019 and `$`), and with U+2018, U+201A, or U+201B together with `$` or a backtick, must exit 3 with `done-when: cannot quote <path> for both POSIX sh and PowerShell`; now it exits 0.
  - R150-54, in `p28-s25.test.mjs`: `done-when.mjs mutation calc P05` with `tests/unit/a”b.test.mjs` (U+201D), and the same with U+201C and U+201E, must exit 0 and print the path in single quotes; now it prints the path in double quotes.
  - R150-55, in `p28-s25.test.mjs`: `done-when.mjs mutation calc P05` with `tests/unit/it's-“b”.test.mjs` (U+201C and U+201D with `'`), and with U+2019 in place of `'`, must exit 3 with the `cannot quote` line; now it exits 0.
  - R150-56, in `p36-s02.test.mjs`: `done-when.mjs own` for a `Review` fix Card with no regression case and no suite, whose `Files` path is `src/a”b.md` (U+201D), must print `git diff --check HEAD -- 'src/a”b.md'`; now it prints the path in double quotes.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-53|R150-54|R150-55|R150-56)\]" core/tools/workflow-core/tests/acceptance/p28-s25.test.mjs core/tools/workflow-core/tests/acceptance/p36-s02.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 2 files

## S11 - Review round 2 fix: PowerShell typographic quotes not treated as quotes

- **Kind:** fix
- **Goal:** the `## Copied Text` rule and `quoteArg()` keep an argument literal in PowerShell also when the text holds a typographic quote; reaches Card Kinds: `test-fix` with `Scope: fixture`, `regression`, or `call` (`--miss`), mutation `fix` Cards (`--claim`, `--confirmed`, `--rejected`, `--took-back`, `--reason`, `--result`), and every Card whose printed command holds such a path; lanes or run modes: Fixture Repair in the `standard` and `small` lanes, Mutation Fix Rounds and Settle in the `standard` lane, printed `Done when` commands in both lanes; PowerShell only; edge-case inputs: copied text with U+2018, U+2019, U+201A, or U+201B, alone, paired, or followed by `;` or `$(...)`; a path with one of these four together with `$` or a backtick; a path with U+201C, U+201D, or U+201E, alone or together with a single quote
- **Depends on:** S10
- **Tier:** junior - one rule sentence and two pinned conditions
- **Restores:** review - PowerShell quoting covers only the ASCII quotes, but PowerShell also reads U+2018, U+2019, U+201A, and U+201B as `'` and U+201C, U+201D, and U+201E as `"`, so text with one of them ends the literal argument early; reaches Card Kinds: `test-fix` with `Scope: fixture`, `regression`, or `call` (`--miss`), mutation `fix` Cards (`--claim`, `--confirmed`, `--rejected`, `--took-back`, `--reason`, `--result`), and every Card whose printed command holds such a path; lanes or run modes: Fixture Repair in the `standard` and `small` lanes, Mutation Fix Rounds and Settle in the `standard` lane, printed `Done when` commands in both lanes; PowerShell only; edge-case inputs: copied text with U+2018, U+2019, U+201A, or U+201B, alone, paired, or followed by `;` or `$(...)`; a path with one of these four together with `$` or a backtick; a path with U+201C, U+201D, or U+201E, alone or together with a single quote
- **Pre-fix:** 2c3518029b2fb018641388cbf2c035922a09fa90
- **Files:** edit `core/skills/pull-work/SKILL.md`; edit `core/skills/pull-work/scripts/gate-core.mjs`; edit `tests/unit/gate-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/gate-core.mjs:104 - quotePath() and unquotable(): the two conditions behind quoteArg()`; `tests/unit/gate-core.test.mjs:404 - the unit cases of quoteArg()`
- **Decisions:**
  - `## Copied Text` of pull-work's `SKILL.md`: in PowerShell each inner `'`, U+2018, U+2019, U+201A, and U+201B is doubled with the same character. The text names the code points, not the characters. The Bash rule and every other sentence of the section stay.
  - `unquotable` in `gate-core.mjs`: U+2018, U+2019, U+201A, and U+201B count as a single quote, as `'` does. A path that holds U+201C, U+201D, or U+201E takes single quotes, like a path with `$` or a backtick, and is unquotable when it also holds `'`, U+2018, U+2019, U+201A, or U+201B.
  - A path with only U+2018, U+2019, U+201A, or U+201B and no character that needs single quotes stays double-quoted, such as `"tests/unit/list’s.test.mjs"`.
  - The code writes these characters as `\u` escapes. The comments above both functions state the new rule.
  - The error text `cannot quote <path> for both POSIX sh and PowerShell` stays word for word. Every present assertion on `quoteArg()` in `tests/unit/gate-core.test.mjs` stays; the suite gains cases for the seven characters.
- **Do not:** edit `core/tools/workflow-core/tests/**` or another script; change an option form in `SKILL.md`; edit `core/hooks/`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R150-53|R150-54|R150-55|R150-56)\]" core/tools/workflow-core/tests/acceptance/p28-s25.test.mjs core/tools/workflow-core/tests/acceptance/p36-s02.test.mjs` and `node --test --test-reporter=tap tests/unit/gate-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 2 files
- **Old lint errors left:** 0

## S12 - Kill P52 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 1
- **Round base:** `d5530cfd19e4ab9acb992ceb530ef1bb75031e09`
- **Targets:**
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:99:ConditionalExpression#2` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:99` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:106:ConditionalExpression#2` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:106` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:124:LogicalOperator` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:124` LogicalOperator -> `calls.length === 0 || bad.length === 0`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:124:ConditionalExpression#4` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:124` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:124:ConditionalExpression` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:124` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:134:ArrayDeclaration` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:134` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:130:EqualityOperator` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:130` EqualityOperator -> `a.path <= b.path`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:134:ArrayDeclaration#3` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:134` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:152:StringLiteral#3` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:152` StringLiteral -> `""`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:162:Regex#2` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:162` Regex -> `/\s/g`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:166:StringLiteral#2` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:166` StringLiteral -> `""`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:166:StringLiteral#4` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:166` StringLiteral -> `""`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:167:StringLiteral#2` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:167` StringLiteral -> ``` `` ```
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:167:StringLiteral#3` - `core/skills/pull-work/scripts/oracle-edit-core.mjs:167` StringLiteral -> `""`
  - `core/skills/pull-work/scripts/changed-call-core.mjs:2:Regex#4` - `core/skills/pull-work/scripts/changed-call-core.mjs:2` Regex -> `/^- \*\*Changed calls:\*\*\s*/`
  - `core/skills/pull-work/scripts/changed-call-core.mjs:2:Regex#2` - `core/skills/pull-work/scripts/changed-call-core.mjs:2` Regex -> `/^- \*\*Changed calls:\*\*\S*$/`
  - `core/skills/pull-work/scripts/changed-call-core.mjs:2:Regex` - `core/skills/pull-work/scripts/changed-call-core.mjs:2` Regex -> `/- \*\*Changed calls:\*\*\s*$/`
  - `core/skills/pull-work/scripts/changed-call-core.mjs:10:ConditionalExpression` - `core/skills/pull-work/scripts/changed-call-core.mjs:10` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/changed-call-core.mjs:10:UnaryOperator` - `core/skills/pull-work/scripts/changed-call-core.mjs:10` UnaryOperator -> `+1`
  - `core/skills/pull-work/scripts/changed-call-core.mjs:13:UnaryOperator` - `core/skills/pull-work/scripts/changed-call-core.mjs:13` UnaryOperator -> `+1`
  - `core/skills/pull-work/scripts/changed-call-core.mjs:14:MethodExpression#2` - `core/skills/pull-work/scripts/changed-call-core.mjs:14` MethodExpression -> `line.slice(ENTRY.length)`
  - `core/skills/pull-work/scripts/changed-call-core.mjs:13:ConditionalExpression` - `core/skills/pull-work/scripts/changed-call-core.mjs:13` ConditionalExpression -> `false`
  - `core/skills/pull-work/scripts/changed-call-core.mjs:17:Regex#3` - `core/skills/pull-work/scripts/changed-call-core.mjs:17` Regex -> `` /`(.*)`$/ ``
  - `core/skills/pull-work/scripts/changed-call-core.mjs:17:Regex#2` - `core/skills/pull-work/scripts/changed-call-core.mjs:17` Regex -> `` /^`(.*)`/ ``
  - `core/skills/pull-work/scripts/changed-call-core.mjs:25:EqualityOperator` - `core/skills/pull-work/scripts/changed-call-core.mjs:25` EqualityOperator -> `colon <= 1`
  - `core/skills/pull-work/scripts/landing-audit-core.mjs:138:LogicalOperator#2` - `core/skills/pull-work/scripts/landing-audit-core.mjs:138` LogicalOperator -> `line.slug === card.slug && line.path === call.path || line.to === call.from`
  - `core/skills/pull-work/scripts/landing-audit-core.mjs:138:ConditionalExpression#4` - `core/skills/pull-work/scripts/landing-audit-core.mjs:138` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/landing-audit-core.mjs:138:ConditionalExpression#2` - `core/skills/pull-work/scripts/landing-audit-core.mjs:138` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/landing-audit-core.mjs:138:LogicalOperator` - `core/skills/pull-work/scripts/landing-audit-core.mjs:138` LogicalOperator -> `line.slug === card.slug || line.path === call.path`
  - `core/skills/pull-work/scripts/landing-audit-core.mjs:138:ConditionalExpression#6` - `core/skills/pull-work/scripts/landing-audit-core.mjs:138` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/landing-audit-core.mjs:138:ConditionalExpression` - `core/skills/pull-work/scripts/landing-audit-core.mjs:138` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/landing-audit-core.mjs:138:ConditionalExpression#5` - `core/skills/pull-work/scripts/landing-audit-core.mjs:138` ConditionalExpression -> `true`
  - `core/skills/pull-work/scripts/phase-step-core.mjs:27:StringLiteral#2` - `core/skills/pull-work/scripts/phase-step-core.mjs:27` StringLiteral -> `""`
- **No coverage:**
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs` - 1 no-coverage mutants on lines 15
- **Waived:** 4
- **Critique:** none
- **Confirmed equivalents:**
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:106:ConditionalExpression#2` - `tagged` is local to `findMisses` and only read as `tagged.has(id)` for IDs in `adds`, so extra IDs never change the output.
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:130:EqualityOperator` - line 129 returns for equal paths in both uses of `byPathThenLine`, so `<` and `<=` agree on every pair of string paths that reaches line 130.
  - `core/skills/pull-work/scripts/phase-step-core.mjs:27:StringLiteral#2` - `kindOf` is module-private and its callers compare it only with `'mutation'`, `'round'`, `'late'`, and `'added'`, so `''` and `'claim'` take the same branches.
- **Claims:**
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:106:ConditionalExpression#2` - `tagged` is only queried for IDs in `adds`, so adding other IDs to it cannot change any result.
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:130:EqualityOperator` - equal paths already returned on the line above, so `<` and `<=` give the same result here.
  - `core/skills/pull-work/scripts/phase-step-core.mjs:27:StringLiteral#2` - no caller compares `kindOf` with `'claim'`, so returning `''` excludes the Card from the same branches.
- **Waiver drafts:**
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:106:ConditionalExpression#2` - `{"file":"core/skills/pull-work/scripts/oracle-edit-core.mjs","mutator":"ConditionalExpression","source":"    if (adds.includes(id)) tagged.add(id);","diff":"true","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/oracle-edit-core.mjs:106:ConditionalExpression#2`
  - `core/skills/pull-work/scripts/oracle-edit-core.mjs:130:EqualityOperator` - `{"file":"core/skills/pull-work/scripts/oracle-edit-core.mjs","mutator":"EqualityOperator","source":"  return a.path < b.path ? -1 : 1;","diff":"a.path <= b.path","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/oracle-edit-core.mjs:130:EqualityOperator`
  - `core/skills/pull-work/scripts/phase-step-core.mjs:27:StringLiteral#2` - `{"file":"core/skills/pull-work/scripts/phase-step-core.mjs","mutator":"StringLiteral","source":"  if (card.title.startsWith('Claim fix: ')) return 'claim';","diff":"\"\"","occurrences":[1]}` - 1 survivors: `core/skills/pull-work/scripts/phase-step-core.mjs:27:StringLiteral#2`
- **Files:** edit `tests/unit/changed-call-core.test.mjs`; edit `tests/unit/gate-core.test.mjs`; edit `tests/unit/landing-audit.test.mjs`; edit `tests/unit/oracle-edit.test.mjs`; edit `tests/unit/phase-step-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/changed-call-core.test.mjs tests/unit/gate-core.test.mjs tests/unit/landing-audit.test.mjs tests/unit/oracle-edit.test.mjs tests/unit/phase-step-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Lint checked:** 5 files
