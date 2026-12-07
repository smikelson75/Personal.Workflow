# P10 - Mutation fix rounds and Mutation Reviewer

- **Outcome:** a Gate whose mutation run exits `2` runs at most 3 unit-suite-only `fix` rounds through `mutation-fix.mjs`, each passing round is judged once by the read-only `mutation-reviewer` agent, approved fixes commit as `test(<slug>): kill PNN mutation survivors` with the round summary and waived equivalents in the Brief, exhaustion and over-cap `decline` end in a `blocked` fix Card with a clean tree, and an `exit 1` during rounds reverts every round change; `.github/` names no mutation tool outside the still-locked `mutation-addon.mjs`.
- **Covers:** R126 (`.github/**` no-tool-name scan, except `mutation-addon.mjs`, which P11 deletes), R127 (round summary, exit 1 revert during rounds), R128, R129, Q-clean-mutation-pass, Q-bounded-mutation-repair
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), Node built-ins only, no dependencies.
  - Tests read skill and agent text only through stable markers (paths, commands, headings, `- **Label:**` line starts, spec-pinned output lines).
  - No file under `.github/` (tests and fixtures included) spells a mutation tool name; tests that search for the names build them from pieces (for example `['stry', 'ker'].join('')`). Synthetic add-ons are named `fake-mut` with stack `fake-stack`.
  - Script tests build a temp repo with `tempRepo()` from `C/support/harness.mjs`: slug `demo`, phase `P03`, `plan.md` with `- Phase base:`, `- Oracle:`, `- Next: gate P03`, and a `## P03 slices` table; `phase-03.md` with a Gate `suite:` line and `  - mutation: fake-mut (fake-stack)`; `mutation.workflow.json` `{"addon": "fake-mut"}`; `.github/skills/fake-mut/SKILL.md` (`- **Mutation stack:** fake-stack`) and `.github/skills/fake-mut/scripts/mutation-gate.mjs`, all committed; copy layout (`WORKFLOW_HOME` removed from the env).
  - The fake gate script reads the env `FAKE_RESULTS` (an absolute path outside the repo to a JSON array of `{"exit": <n>, "result": <gate result>}`), prints the first entry's `result` as one line, rewrites the file without that entry, and exits with its `exit`; it also appends one line to the file named by env `FAKE_MARKER` (outside the repo) per run.
  - Round state lives only in `<git rev-parse --git-path workflow-core/mutation/<slug>-<PNN>>/`: `state.json` and `snapshot/`. It never appears in `git status --porcelain`.
  - Scripts find the Project Repo root as `git rev-parse --show-toplevel` of `process.cwd()`. They never run `git clean`, `git reset`, or `git stash`, and never commit.
  - `.github/skills/work-planner/scripts/mutation-addon.mjs` and `tests/mutation-addon.test.mjs` stay (the locked `home-repo-workflow` test `[R45-03]` runs the script); P11 deletes them.
  - Never edit `.workflow/specs/`, `.workflow/sessions/`, `.workflow/language.md`, or another Product's plan.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R128-01]`, `[R129-01]`, `[Q-clean-mutation-pass]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap ".github/tools/workflow-core/tests/acceptance/*.test.mjs" | node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-10.md R126-22 R126-23 R127-12 R128-01 R128-02 R128-03 R128-04 R128-05 R128-06 R128-07 R128-08 R128-09 R128-10 R128-11 R128-12 R128-13 R128-14 R128-15 R129-01 R129-02 R129-03 R129-04 R129-05 R129-06 R129-07 R129-08 R129-09 R129-10 R129-11 Q-clean-mutation-pass Q-bounded-mutation-repair`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - onboard-project routes mutation setup by Mutation stack

- **Kind:** build
- **Goal:** `onboard-project` names no mutation tool: Rule 5 routes to the installed add-on by its `Mutation stack` line, and `.github/` holds no tool name outside `mutation-addon.mjs`.
- **Depends on:** none
- **Tier:** junior - text rewrite with pinned lines
- **Review:** none
- **Scenarios:**
  - R126-22: Given every file under `.github/` except `.github/skills/work-planner/scripts/mutation-addon.mjs`, when each is searched case-insensitively for the three tool names of R126, then there are 0 matches.
  - R126-23: Given `.github/skills/onboard-project/SKILL.md`, then the `## Rule 5: Route Mutation Testing Setup` section has a line containing `- **Mutation stack:** <stack>`, and no line of the file contains `mutation-testing/protocol.md`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s01.test.mjs`
- **Files:** edit `.github/skills/onboard-project/SKILL.md`; edit `.github/skills/onboard-project/references/ONBOARDING-HANDOFF.md`
- **Patterns:** `.github/skills/onboard-project/SKILL.md:101 - the Rule 5 body to replace`
- **Decisions:**
  - Replace the Rule 5 body (the `Delegate ...` line, the three stack bullets, and the `The mutation-testing adapter ...` line) with:
    - ``Delegate mutation testing setup to the installed mutation Language Add-on for the repository's stack: the skill whose `SKILL.md` has the line `- **Mutation stack:** <stack>`.``
    - `- A matching add-on -> route to that skill by its name; it sets up the tool and writes the Mutation Config.`
    - `- No matching add-on -> report the missing add-on plainly; continue routing other steps.`
  - `ONBOARDING-HANDOFF.md:31` becomes `- Mutation thresholds, test framework runner details, or mutation tool configs (owned by mutation Language Add-ons).`
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `mutation-addon.mjs` or any other skill
- **Done when:** `node --test --test-name-pattern="R126-2[23]" ".github/tools/workflow-core/tests/acceptance/p10-s01.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R126-22, R126-23; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - Retarget the Gate exit 2 assertion of R127-11

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the locked `[R127-11]` expects the `- **Mutation exit 2:**` line to run `mutation-fix.mjs` Mutation Fix Rounds instead of setting `Next: triage PNN`.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to an engineer agent
- **Review:** none
- **Restores:** R127-11 - R128 replaces the Triage route for exit 2 (`context-2026-12-06-0922.md`); S09 rewrites the line it reads
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p09-s07.test.mjs`
- **Files:** none
- **Decisions:** only the exit 2 assertion changes: a line starting `- **Mutation exit 2:**` contains `mutation-fix.mjs` and `Mutation Fix Rounds`, and no line of the file contains `Next: triage PNN` together with `Mutation`; every other assertion stays.

## S03 - Round state library and mutation-run opens the rounds on exit 2

- **Kind:** build
- **Goal:** `mutation-run.mjs` records a fresh round state on exit 2, clears stale state on exit 0 and 1, and exports a gate run later steps reuse.
- **Depends on:** none
- **Tier:** senior - creates the shared round-state structure S04-S07 build on
- **Review:** required - creates a shared structure later cards build on; destructive work: reverts files; no mutation gate
- **Scenarios:**
  - R128-01: Given an enabled Gate line and a gate script that exits 2 with one survivor `{"id": "src/total.mjs:12:9:ConditionalExpression", "file": "src/total.mjs", "line": 12, "mutator": "ConditionalExpression", "status": "survived"}` and `unitSuites: ["test/unit/**/*.test.mjs"]`, when `mutation-run.mjs demo P03` runs, then exit 2, stdout is the one `Mutation result:` line, `git status --porcelain` is empty, and `state.json` under `git rev-parse --git-path workflow-core/mutation/demo-P03` parses to `addon` `fake-mut`, `round` 0, `retriesLeft` 2, `confirmed` `[]`, `critique` null, `card` null, `changed` `[]`, with `first` and `result` deep-equal to the gate result.
  - R128-02: Given a stale `workflow-core/mutation/demo-P03/` folder with a `state.json`, when the gate script exits 0, then exit 0 and the folder no longer exists.
  - R128-03: Given the same stale folder and a gate script that exits 1 with cause `fake-mut core is not installed`, then exit 1, the stop lines are unchanged from P09, and the folder no longer exists (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s03.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/mutation-rounds.mjs`; edit `.github/skills/pull-work/scripts/mutation-run.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:281 - mutationRun flow to split into gateOnce`; `.github/skills/pull-work/scripts/mutation-contract.mjs:1 - shared-library layout and exports`
- **Decisions:**
  - `mutation-rounds.mjs` exports: `RETRY_CAP = 2`, `WAIVER_CAP = 3`, `ROUND_CAP = 3`; `roundsDir(slug, phase)` (absolute path from `git rev-parse --git-path workflow-core/mutation/<slug>-<phase>`, resolved against the repo root); `readRounds(slug, phase)` (state object or `null`); `writeRounds(slug, phase, state)` (creates the folder, writes `state.json` with 2-space JSON); `clearRounds(slug, phase)` (removes the folder, no error when absent); `openRounds(slug, phase, addon, result)` (clears, then writes `{addon, round: 0, retriesLeft: RETRY_CAP, first: result, result, confirmed: [], critique: null, card: null, changed: []}`); `revertRounds(slug, phase, { workflow })` (every path listed by `git status --porcelain -z --untracked-files=all` outside `.workflow/`, both paths of a rename: tracked -> `git checkout HEAD -- <path>`, untracked -> deleted; with `workflow: true` also `git checkout HEAD -- .workflow/plans/<slug>/plan.md .workflow/plans/<slug>/phase-<NN>.md`).
  - `mutation-run.mjs` exports `gateOnce(slug, phase)` returning `{ code, lines, result, addon }` (`code` 0, 1, or 2; `lines` the exact stdout lines the CLI prints today) and runs its CLI only when it is the entry module (`process.argv[1]` resolves to its own file URL). Its CLI: exit 2 -> `openRounds(...)` before printing; exit 0 or 1 -> `clearRounds(...)`. stdout and exit codes are unchanged.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any P09 output line; run `git clean`, `git reset`, or `git stash`
- **Done when:** `node --test --test-name-pattern="R128-0[1-3]" ".github/tools/workflow-core/tests/acceptance/p10-s03.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R128-01-R128-03; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - mutation-fix card writes the round's fix Card

- **Kind:** build
- **Goal:** `mutation-fix.mjs card <slug> <PNN>` adds one `fix` Card for the next round to the phase file and its row to `plan.md`, and snapshots the uncommitted changes of earlier rounds.
- **Depends on:** S03
- **Tier:** senior - creates the round script S05-S07 extend
- **Review:** required - creates a shared structure later cards build on; no mutation gate
- **Scenarios:**
  - R128-04: Given an open round from R128-01's gate result, a phase file whose last card is `## S07 - ...`, and Gate line `` - suite: `node --test test/unit` ``, when `mutation-fix.mjs card demo P03` runs, then exit 0; stdout is exactly `Fix card: S08` then `Round: 1 of 3`; the phase file ends with a card headed `## S08 - Kill P03 mutation survivors, round 1` holding the lines `- **Kind:** fix`, `` - `src/total.mjs:12:9:ConditionalExpression` - src/total.mjs:12 ConditionalExpression (survived) ``, `` - **Files:** edit `test/unit/**/*.test.mjs` ``, `` - **Done when:** `node --test test/unit` exits 0 ``, and a line starting `- **Tier:** senior`; `plan.md` holds `| S08 | Kill P03 mutation survivors, round 1 | in progress |`; its `Next` line is unchanged; the state has `round` 1 and `card` `S08`.
  - R128-05: Given a state whose `result` has survivors `s1` and `s2`, `confirmed` `[{"id": "s2", "reason": "dead branch"}]`, and `critique` `asserts a timestamp`, then the card's targets list only `s1` and the card holds `- **Critique:** asserts a timestamp`.
  - R128-06: Given an uncommitted edit to `test/unit/a.test.mjs` from an earlier round, then the state's `changed` is `["test/unit/a.test.mjs"]` and `snapshot/test/unit/a.test.mjs` has the same bytes.
  - R128-07: Given no arguments, then exit 2 and stderr `usage: node mutation-fix.mjs <card|fail|rerun|verdict|decide> <slug> <PNN> [...]`; given no open round, `card demo P03` exits 2 with stderr `no open mutation round for demo P03` (failure).
  - Q-clean-mutation-pass: Given a gate script whose first run exits 0, when `mutation-run.mjs demo P03` and then `mutation-fix.mjs card demo P03` run, then `mutation-run.mjs` prints at most 2 lines, each starting `Mutation`, `card` exits 2, the phase file is unchanged, and no `review.md` exists under the round folder.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s04.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/mutation-fix.mjs`; edit `.github/skills/pull-work/scripts/mutation-rounds.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:34 - parseArgs, usage, and exit codes`; `.github/skills/pull-work/scripts/mutation-rounds.mjs:1 - round state`
- **Decisions:**
  - Exit codes of every step: 0 done, 1 R127 stop, 2 usage or no open round (stderr), 3 exhausted, 4 round failed with a retry left, 5 Developer question.
  - Targets = `result.survivors` whose `id` is not in `confirmed`; each written `` - `<id>` - <file>:<line> <mutator> (<status>) `` under `- **Targets:**`.
  - Card number = highest `## SNN` in the phase file + 1. Card lines in order: heading; `- **Kind:** fix`; `- **Goal:** kill or claim equivalent every target survivor by editing only unit suites.`; `- **Depends on:** none`; `- **Tier:** senior - mutation fix round <r>; dispatched once, outside the escalation ladder`; `- **Review:** none`; `- **Restores:** mutation - <target ids, comma-separated>`; `- **Targets:**`; `- **Critique:** <critique>` (only when not null); `- **Files:** edit `<suite>`` joined with `; ` per `unitSuites` entry; ``- **Decisions:** kill each target with an assertion on behavior the spec requires; when no input tells the mutant from the original, report one line `Equivalent: <id> - <reason>` instead of a test.``; ``- **Do not:** edit production code, the Oracle, tool configs, or `mutation.workflow.json`; pin formatting, ordering, or timing the spec does not require``; `- **Done when:** `<Gate suite command>` exits 0`; `- **Stop and report if:** a file outside Files must change; same failure after 3 attempts`.
  - Row appended to the `## <PNN> slices` table. `changed` = paths outside `.workflow/` listed by `git status --porcelain -z --untracked-files=all`; each copied to `snapshot/<path>`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change `Next`; commit
- **Done when:** `node --test --test-name-pattern="R128-0[4-7]|Q-clean-mutation-pass" ".github/tools/workflow-core/tests/acceptance/p10-s04.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R128-04-R128-07, Q-clean-mutation-pass; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - mutation-fix fail spends a retry or ends in exhaustion

- **Kind:** build
- **Goal:** `mutation-fix.mjs fail <slug> <PNN> <cause...>` reverts only the current round's changes and spends a retry, and with no retry left reverts every round, blocks the last fix Card, and hands off to `/work-planner`.
- **Depends on:** S04
- **Tier:** senior - destructive revert that must keep earlier rounds' diffs
- **Review:** required - destructive work: reverts and deletes files; no mutation gate
- **Scenarios:**
  - R128-08: Given round 1 card S08, a snapshot holding an earlier edit to `test/unit/a.test.mjs`, and then edits to `src/total.mjs`, `test/unit/a.test.mjs`, and a new `test/unit/b.test.mjs`, when `mutation-fix.mjs fail demo P03 changed src/total.mjs outside unitSuites` runs, then exit 4; stdout is exactly `Round failed: changed src/total.mjs outside unitSuites` then `Retries left: 1`; `src/total.mjs` equals HEAD, `test/unit/b.test.mjs` is gone, `test/unit/a.test.mjs` equals its snapshot; the S08 row is `completed` and S08 holds `- **Outcome:** round failed - changed src/total.mjs outside unitSuites`; the state has `retriesLeft` 1 and that cause as `critique` (failure).
  - R128-09: Given a state with `retriesLeft` 0, `round` 3, card S10, survivor `s1`, and an uncommitted edit to `test/unit/a.test.mjs`, when `fail demo P03 survivors remain: s1` runs, then exit 3; stdout is exactly `Mutation fixes exhausted: 3 rounds`, `Survivors: s1`, `Critique: survivors remain: s1`, `Continue: run /work-planner demo in a fresh Conversation.`; `test/unit/` equals HEAD; the S10 row is `blocked`; S10 holds `- **Diagnosis:** survivors s1; 3 rounds; last critique: survivors remain: s1`; `plan.md` holds `- Next: blocked S10`; the round folder is gone; `git status --porcelain` lists only `plan.md` and `phase-03.md` (failure).
  - Q-bounded-mutation-repair: Given a `mutation-run.mjs` exit 2, when `card` and `fail` run alternately, then the first two `fail` calls exit 4, the third exits 3, the phase file holds exactly 3 cards titled `Kill P03 mutation survivors`, and a fourth `card` exits 2.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s05.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-fix.mjs`; edit `.github/skills/pull-work/scripts/mutation-rounds.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-fix.mjs:1 - S04's step dispatch and card writer`
- **Decisions:**
  - Export `failRound(slug, phase, cause, extra = [])` from `mutation-fix.mjs` for S06 and S07. Round revert: every path outside `.workflow/` changed vs HEAD is restored to HEAD (tracked) or deleted (untracked), then each `changed` path is written back from `snapshot/`.
  - Retry left: `retriesLeft - 1`, `critique = cause`, row `completed`, `- **Outcome:** round failed - <cause>` appended to the card, exit 4.
  - Exhaustion: `revertRounds(..., { workflow: false })`; row `blocked`; `- **Diagnosis:** survivors <ids>; <round> rounds; last critique: <critique or none>` plus `; ` and each `extra` item; `Next` line replaced by `- Next: blocked <card>`; `clearRounds`; survivors = `result.survivors` ids not in `confirmed`, comma-separated.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; touch `.workflow/` files other than this plan's `plan.md` and phase file; commit
- **Done when:** `node --test --test-name-pattern="R128-0[89]|Q-bounded-mutation-repair" ".github/tools/workflow-core/tests/acceptance/p10-s05.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R128-08, R128-09, Q-bounded-mutation-repair; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - mutation-fix rerun checks the round and reruns the gate script

- **Kind:** build
- **Goal:** `mutation-fix.mjs rerun <slug> <PNN>` fails a round that changed a path outside `unitSuites`, reruns the gate script, passes the round when every survivor is claimed or confirmed and writes the reviewer packet, and turns an exit 1 into R127's stop with every round change reverted.
- **Depends on:** S05
- **Tier:** senior - trust boundary between unit suites and production code
- **Review:** required - spawns processes and destructive revert; no mutation gate
- **Scenarios:**
  - R128-10: Given round 1 card S08 and a new `test/unit/total.test.mjs`, when the rerun gate exits 0, then exit 0; stdout is exactly `Round passed: 1` then `Mutation review packet: <path>`; that file contains `test/unit/total.test.mjs` and `src/total.mjs:12:9:ConditionalExpression`; the new test is still in the tree.
  - R128-11: Given S08 holds `- **Equivalent claims:**` with `` - `s1` - loop bound never negative `` and the rerun exits 2 with only `s1`, then exit 0 and the packet contains `` `s1` - loop bound never negative ``.
  - R128-12: Given the rerun exits 2 with unclaimed `s1`, then exit 4 and the first line is `Round failed: survivors remain: s1` (failure).
  - R128-13: Given S08 edited `src/total.mjs`, then exit 4, the first line is `Round failed: changed src/total.mjs outside unitSuites`, the gate script did not run, and `src/total.mjs` equals HEAD (failure).
  - R127-12: Given rounds S08 and S09 in the uncommitted phase file and an uncommitted `test/unit/a.test.mjs`, when the rerun gate exits 1 with cause `fake-mut core is not installed` and log `reports/mutation.log`, then exit 1; stdout is exactly `Mutation stopped: fake-mut core is not installed`, `Log: reports/mutation.log`, `Continue: run /fake-mut in a fresh Conversation.`; `git status --porcelain` is empty, `mutation.workflow.json` is byte-identical, and the round folder is gone (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-fix.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:281 - gateOnce`
- **Decisions:**
  - Path check first: a path changed vs HEAD outside `.workflow/` is allowed only when `path.matchesGlob(path, suite)` holds for some `unitSuites` entry, it is not under a path on `plan.md`'s `- Oracle:` line, it is not `mutation.workflow.json`, and it is not in `result.files`; the first other path, sorted, fails the round with cause `changed <path> outside unitSuites`.
  - Then `gateOnce`. Code 1 -> `revertRounds(..., { workflow: true })`, `clearRounds`, print `gateOnce`'s lines, exit 1. Code 0 or 2 -> `result` saved; survivors whose `id` is neither claimed on the current card nor in `confirmed` -> `failRound` with `survivors remain: <ids>`.
  - Pass: write `review.md` in the round folder: `# Mutation review packet`, `## Targets` (the card's targets), `## Claims` (each `` `<id>` - <reason> ``, or `none`), `## Diff` (`git diff HEAD` of the allowed paths plus each untracked allowed file's content). Print `Round passed: <round>` and `Mutation review packet: <absolute path>`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; run the gate script through a shell; commit
- **Done when:** `node --test --test-name-pattern="R128-1[0-3]|R127-12" ".github/tools/workflow-core/tests/acceptance/p10-s06.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R128-10-R128-13, R127-12; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - mutation-fix verdict and decide finish the rounds

- **Kind:** build
- **Goal:** `mutation-fix.mjs verdict` reads the reviewer's lines on the current fix Card and fails the round, finishes it with the R127 round summary, or asks the over-cap question; `decide approve|decline` settles that question.
- **Depends on:** S06
- **Tier:** senior - waiver cap and the last commit-ready state
- **Review:** required - decides which unit-suite changes reach a commit; no mutation gate
- **Scenarios:**
  - R129-01: Given S08 with `- **Reviewer verdict:** approve`, a first result with survivor `s1`, and a last result exiting 0 with 1 file, counts `{"killed": 5, "survived": 0}`, and log `reports/mutation.log`, when `verdict demo P03` runs, then exit 0; stdout is exactly `Mutation: fake-mut - 1 files, 5 killed, 0 survived, 0 no coverage, score 100.0%`, `Mutation log: reports/mutation.log`, `Mutation fixes: 1 rounds, 1 survivors killed, 0 equivalents`; the S08 row is `completed`; the round folder is gone; the unit-suite edit is still in the tree.
  - R129-02: Given approve and `- **Confirmed equivalents:**` with `` - `s2` - dead branch `` and `` - `s3` - same result for every input ``, then exit 0, no `Mutation question:` line, and the stdout ends `Equivalent: s2 - dead branch`, `Equivalent: s3 - same result for every input` after `Mutation fixes: 1 rounds, 0 survivors killed, 2 equivalents`.
  - R129-03: Given `- **Reviewer verdict:** reject` and `- **Reviewer critique:** test/unit/total.test.mjs:9 asserts the full error text including a timestamp`, then exit 4, the first line is `Round failed: test/unit/total.test.mjs:9 asserts the full error text including a timestamp`, and this round's test edit is reverted (failure).
  - R129-04: Given approve with `- **Rejected claims:**` and `` - `s3` - input len = -1 ``, then exit 4 and the first line is `Round failed: claim s3 rejected - input len = -1` (failure).
  - R129-05: Given S08 with no `- **Reviewer verdict:**` line, then exit 4 and the first line is `Round failed: reviewer returned no verdict` (failure).
  - R129-06: Given 2 confirmed equivalents in the state and 2 more on S08 with approve, then exit 5; stdout is `Mutation question: 4 confirmed equivalents exceed the cap of 3` followed by 4 `Equivalent: <id> - <reason>` lines; the tree and the round folder are unchanged.
  - R129-07: Given R129-06, when `decide demo P03 approve` runs, then exit 0 and stdout holds the summary with 4 lines ending ` (Developer-approved)`.
  - R129-08: Given R129-06, when `decide demo P03 decline` runs, then exit 3, `test/unit/` equals HEAD, S08 is `blocked`, and its Diagnosis contains `over-cap equivalents: <the 4 ids, comma-separated>` (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s07.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-fix.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:260 - passedLines for the summary`
- **Decisions:**
  - Card lines read from the current fix Card (from its `## SNN` heading to the next `## ` heading or the end of the file): `- **Reviewer verdict:** approve|reject`, `- **Reviewer critique:** <text>`, `- **Confirmed equivalents:**` and `- **Rejected claims:**` with sub-bullets `` - `<id>` - <text> `` indented by any whitespace; the same sub-bullet shape is read under `- **Equivalent claims:**`. Reject -> cause = critique (or `reviewer rejected the diff`); any rejected claim -> cause `claim <id> rejected - <text>` (first one); missing verdict -> `reviewer returned no verdict`. Each fails through `failRound`.
  - Approve: `confirmed` += the card's confirmed; above `WAIVER_CAP` -> exit 5 and save the state; else finish.
  - Finish: summary = `passedLines(addon, result)` (export it from `mutation-run.mjs` if needed; with survivors left the counts are printed as given), then `Mutation fixes: <round> rounds, <k> survivors killed, <e> equivalents` (`k` = ids in `first.survivors` not in `result.survivors`, `e` = `confirmed.length`), then `Equivalent: <id> - <reason>` per confirmed (` (Developer-approved)` after `decide approve`); row `completed`; `clearRounds`.
  - `decide decline` -> `failRound` exhaustion with extra `over-cap equivalents: <ids>` regardless of retries left.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; commit; ask anything
- **Done when:** `node --test --test-name-pattern="R129-0[1-8]" ".github/tools/workflow-core/tests/acceptance/p10-s07.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R129-01-R129-08; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - mutation-reviewer agent

- **Kind:** build
- **Goal:** the read-only `mutation-reviewer` agent judges one passing round's packet and returns pinned verdict lines; the agent roster lists it.
- **Depends on:** none
- **Tier:** junior - new agent file following `test-reviewer.agent.md`
- **Review:** none
- **Scenarios:**
  - R129-09: Given `.github/agents/mutation-reviewer.agent.md`, then its frontmatter has `name: mutation-reviewer`, `user-invocable: false`, `reasoning-effort: medium`, and a `tools:` line containing none of `edit`, `Edit`, `Write`, `execute`, `Bash`; its body has a line starting `Asks the Developer: never`, and lines containing `` `Verdict: approve` ``, `` `Verdict: reject` ``, `` `Critique: ``, `` `Confirmed: ``, and `` `Rejected: ``.
  - R129-10: Given `.github/agents/README.md`, then one roster row contains `` `mutation-reviewer` `` and `(./mutation-reviewer.agent.md)`, and one pinned-model row starts `` | `mutation-reviewer` | ``.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s08.test.mjs`
- **Files:** create `.github/agents/mutation-reviewer.agent.md`; edit `.github/agents/README.md`
- **Patterns:** `.github/agents/test-reviewer.agent.md:1 - frontmatter shape and model list`; `.github/agents/README.md:17 - roster row`
- **Decisions:**
  - Frontmatter: `description: "Read-only judge of one mutation fix round: rejects brittle or tautological unit-test assertions and searches for an input that breaks each equivalence claim."`; `tools: ['read', 'search', 'Read', 'Grep', 'Glob']`; `user-invocable: false`; the `model:` list copied from `test-reviewer.agent.md`; `reasoning-effort: medium`.
  - Body: `Asks the Developer: never - stop and report to the caller.`; you receive one `Mutation review packet:` file (targets, claims, cumulative unit-suite diff) and may read production code; never modify a file. Reject when any new assertion is brittle (pins formatting, ordering, or timing the spec does not require) or tautological (cannot fail for any production change). For each claim, search for an input that makes original and mutated code behave differently.
  - Output, one item per line, nothing else: `Verdict: approve` or `Verdict: reject`; `Critique: <file>:<line> - <why>` per rejected assertion; `Confirmed: <id> - <one-line reason>` per claim with no distinguishing input; `Rejected: <id> - input <input>` per claim with one.
  - README: roster row `` | `mutation-reviewer` | [mutation-reviewer.agent.md](./mutation-reviewer.agent.md) | Read-only judge of each passing mutation fix round in `/pull-work`: rejects brittle or tautological assertions and tests equivalence claims. | Mid | `medium` | No | `` after `code-review`; pinned row copies `test-reviewer`'s.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit other agents
- **Done when:** `node --test --test-name-pattern="R129-(09|10)" ".github/tools/workflow-core/tests/acceptance/p10-s08.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R129-09, R129-10; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - pull-work runs Mutation Fix Rounds on exit 2

- **Kind:** build
- **Goal:** `/pull-work` answers a mutation exit 2 with Mutation Fix Rounds driven by `mutation-fix.mjs`, dispatches each fix Card once and `mutation-reviewer` once per passing round, and commits or blocks per the script's exit code.
- **Depends on:** S02, S04
- **Tier:** junior - text rewrite with pinned lines
- **Review:** none
- **Scenarios:**
  - R128-14: Given `.github/skills/pull-work/SKILL.md`, then it has the heading `## Mutation Fix Rounds`, whose section has lines containing each of `mutation-fix.mjs card <slug> <PNN>`, `mutation-fix.mjs fail <slug> <PNN> <cause>`, `mutation-fix.mjs rerun <slug> <PNN>`, `mutation-fix.mjs verdict <slug> <PNN>`, `mutation-fix.mjs decide <slug> <PNN>`, `test(<slug>): kill PNN mutation survivors`, and `docs(<slug>): block SNN`, and one line containing `senior-engineer`, `once`, and `Equivalent claims`.
  - R128-15: Given the same file, then the `## Commits` section has a row containing `test(<slug>): kill PNN mutation survivors`; the `## Triage` section has no line containing `surviving mutant`; the `## Escalation` section has a line starting `- Mutation fix:`.
  - R129-11: Given the same file, then the `## Mutation Fix Rounds` section has a line containing `mutation-reviewer` and `Mutation review packet:`, and a line containing `mutation-reviewer`, `never`, `exit 0`, `exit 1`, and `failed round`; the `## Escalate Only` section has a line containing `mutation-fix.mjs` and `exit 5`; and a line contains `non-interactive` and `decline`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s09.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:102 - the exit 2 line to replace`
- **Decisions:**
  - Line 102 becomes ``- **Mutation exit 2:** survivors remain; run Mutation Fix Rounds (below) with `node .github/skills/pull-work/scripts/mutation-fix.mjs`; never route survivors to Triage.``
  - New `## Mutation Fix Rounds` after `## Gate`, numbered: 1. ``Run `mutation-fix.mjs card <slug> <PNN>`; it prints `Fix card: SNN`.`` 2. ``Dispatch SNN to `senior-engineer` once, verbatim; never escalate or redispatch it. Copy each `Equivalent: <id> - <reason>` line of its report to the card under `- **Equivalent claims:**` as `` - `<id>` - <reason> ``.`` 3. ``On an agent stop, a failing `Done when`, or an Oracle diff, run `mutation-fix.mjs fail <slug> <PNN> <cause>`; otherwise run `mutation-fix.mjs rerun <slug> <PNN>`.`` 4. ``On rerun exit 0, dispatch `mutation-reviewer` once with the `Mutation review packet:` path; copy its `Verdict:`, `Critique:`, `Confirmed:`, and `Rejected:` lines to the card as `- **Reviewer verdict:**`, `- **Reviewer critique:**`, `- **Confirmed equivalents:**`, and `- **Rejected claims:**`; run `mutation-fix.mjs verdict <slug> <PNN>`.`` 5. ``On exit 5, ask the Developer one question listing the `Equivalent:` lines, `approve` or `decline`; a non-interactive run takes `decline`; run `mutation-fix.mjs decide <slug> <PNN> <answer>`.``
  - Exit handling bullets: 0 after `verdict`/`decide` -> commit the changed unit suites, `plan.md`, and the phase file as `test(<slug>): kill PNN mutation survivors`, print the script lines in the Brief, continue the Gate; 4 -> step 1; 3 -> commit `plan.md` and the phase file as `docs(<slug>): block SNN`, print the lines, stop; 1 -> the `Mutation exit 1` stop.
  - Rule line: ```mutation-reviewer` runs only at step 4, once per passing round, and never after a first-run exit 0, an exit 1, or a failed round.``
  - `## Escalation`: add ``- Mutation fix: a Mutation Fix Rounds card is dispatched once and never escalates; its stop is a failed round (`mutation-fix.mjs fail`).`` `## Escalate Only`: add ``- more than 3 confirmed mutation equivalents in one Gate run (`mutation-fix.mjs` exit 5)``. `## Commits`: rows `` | mutation fix rounds approved | the changed unit suites | `test(<slug>): kill PNN mutation survivors` | `` and `` | mutation fix rounds exhausted | none | `docs(<slug>): block SNN` | ``. `## Triage`: delete both `surviving mutant` rows.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change Gate steps 1-3 or the exit 0 and exit 1 lines
- **Done when:** `node --test --test-name-pattern="R128-1[45]|R129-11|R127-11" ".github/tools/workflow-core/tests/acceptance/p10-s09.test.mjs" ".github/tools/workflow-core/tests/acceptance/p09-s07.test.mjs"` exits 0 and the full suite with `--test-skip-pattern="{regression-exclude}"` exits 0; targets R128-14, R128-15, R129-11 (R127-11 restored); 4 tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
