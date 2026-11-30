# P12 - /fix-cause

- **Outcome:** in `Personal.Workflow`, `/fix-cause` lists the confirmed `Cause` records, shows one Checkpoint with confidence and tradeoffs, applies each pick in its own checked commit, installs once, and can undo one `Cause`. The flag-review commands and `apply-observation` are gone.
- **Covers:** R68, R69, R70, R71, R72, R73, Q-single-critical-path, R75, Q-recognition; R58, R61, R64, R78 (the stored `Change to consider:` sentence); pairs with R59, R67, Q-ste, Q-privacy. R75 and Q-recognition have passing scenarios from P07-P11 and need no card.
- **Invariants:**
  - ES modules (`.mjs`), Node built-ins only, no dependencies, no network modules and no `fetch`.
  - Code in `.github/tools/skill-review/src/`; `cli.mjs` `main(argv, env, cwd)` returns `{lines, code}`.
  - A `/fix-cause` failure is one stdout line `fix-cause failed: <category>: <detail>`, exit 1.
  - Only `fix-commit`, `fix-finish`, `fix-undo`, `approve`, `setup-approve`, and `record-install` write the Home Repo.
  - Times come from `SKILL_REVIEW_NOW` when set. Tests pass `TZ=UTC` and a temporary `WORKFLOW_HOME`.
  - Tests build a fake `Personal.Workflow` repo: `scripts/update-home.mjs`, `language-addons/`, `.github/tools/workflow-check/bin/workflow-check.mjs`, and a `tests/` suite, all stubs. No test runs the real ones.
  - Tests read stable markers only: stdout lines, exit codes, files in the fake repo and Home Repo, `git` output, and skill file text.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/skill-review/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R68-07]`
  - count: the tap `ok` and `not ok` lines whose title starts with a target `[ID]`; `# pass N` also counts each file with no matching test
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R29-01] Glossary defines the 13 added terms with Slice and Card separate` - owner outside this plan (Glossary term cap; see plan Carry-forward)
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (home-repo-workflow fixture and Glossary `Retired by` links)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (home-repo-workflow R47 vs the `pwf` rename in `a760c8f`)
- **Not expressible:**
  - R68 "the Developer picks any subset", R69's on-screen Checkpoint and a rejected pick, and R72's wait for approval or decline are skill steps. S10 tests them by markers.
  - R69: whether the other share truly names another source, and how a model sets the score. S05 checks that the text exists.
  - R70: whether the commit type and subject fit the edit. S05 checks the form only.
  - Q-ste: the skill's 3 rewrite rounds. S05 tests the check; S10 tests the limit by marker.
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/**/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs" > <tap file>`, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <tap file> --phase-file .workflow/plans/skill-review/phase-12.md <scenario IDs of S02-S11 and S13-S18>`
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Retire the apply-flow tests

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** no locked test expects `mark-changed`, `apply-*`, `undo`, `undo-check`, or the `apply-observation` skill.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to `coder`
- **Review:** none
- **Restores:** R68-01 to R68-06, R69-01, R70-01 to R70-05, R71-01 to R71-03, R72-01 to R72-06, R73-01, Q-ste-apply, R59-01, R59-02; finding: P12 replaces the flag-review apply flow with `/fix-cause`
- **Acceptance tests:** `tests/skill-review/p03-s04.test.mjs`, `tests/skill-review/p06-s02.test.mjs`, `tests/skill-review/p06-s03.test.mjs`, `tests/skill-review/p06-s04.test.mjs`, `tests/skill-review/p06-s05.test.mjs`, `tests/skill-review/p06-s06.test.mjs`
- **Files:** none
- **Decisions:**
  - Delete the five `p06-*` files.
  - `p03-s04.test.mjs`: delete only `[R59-01]`, `[R59-02]`, and helpers only they used. R59-03 to R59-06 stay unchanged.
- **Do not:** change any remaining assert or test title.

## S02 - Retire the apply-flow commands

- **Kind:** build
- **Goal:** the CLI no longer has `mark-changed`, `apply-list`, `apply-check`, `apply-finish`, `undo-check`, or `undo`.
- **Depends on:** S01
- **Tier:** delegate - deletes listed modules and moves two sets of functions
- **Review:** required - changes a public interface
- **Scenarios:**
  - R68-07: Given each of `mark-changed O01 abc1234`, `apply-list`, `apply-check O01`, `apply-finish`, `undo-check O01`, `undo O01`, then stdout is `skill-review failed: usage: skill-review <command>`, exit 1, and no repo changes (failure)
- **Acceptance tests:** `tests/skill-review/p12-s02.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/cli.mjs`; edit `.github/tools/skill-review/src/installs.mjs`; edit `.github/tools/skill-review/src/view.mjs`; edit `.github/tools/skill-review/src/approve.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/review-record.mjs`; edit `.github/tools/skill-review/src/pick.mjs`; edit `.github/tools/skill-review/src/pool.mjs`; edit `.github/tools/skill-review/src/review-input.mjs`; edit `.github/tools/skill-review/src/search.mjs`; edit `.github/tools/skill-review/src/setup.mjs`; create `.github/tools/skill-review/src/home.mjs`; create `.github/tools/skill-review/src/ids.mjs`; delete `.github/tools/skill-review/src/record.mjs`; delete `.github/tools/skill-review/src/apply.mjs`; delete `.github/tools/skill-review/src/ledger.mjs`; delete `.github/tools/skill-review/src/summary.mjs`; delete `.github/tools/skill-review/src/observations.mjs`; delete `.github/tools/skill-review/src/lifecycle.mjs`
- **Patterns:** `.github/tools/skill-review/src/record.mjs:1 - the whole file moves to home.mjs`; `.github/tools/skill-review/src/observations.mjs:26 - compareIds moves to ids.mjs`
- **Decisions:**
  - `home.mjs` holds `homeFor`, `writeRecord`, `recordPath`, `readRecord` with unchanged bodies. Every importer of `record.mjs` imports `home.mjs`.
  - `ids.mjs` exports `compareIds(a, b)` copied unchanged; `view.mjs` imports it from there.
  - `installs.mjs`: delete `markChanged` and `MARK_USAGE`. `recordInstall` and `installOf` stay unchanged, including format 1 support.
  - `cli.mjs`: delete the six routes and their imports; every other route stays.
- **Do not:** edit `tests/skill-review/**`; change behavior of any command that stays.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R68-07; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S03 - Store the Change to consider sentence

- **Kind:** build
- **Goal:** each recorded `Observation` that has a `Change to consider:` sentence keeps it in the Review Record.
- **Depends on:** S02
- **Tier:** delegate - mirrors how `description` is recorded, checked, and rewritten
- **Review:** required - changes a persisted format
- **Scenarios:** `observation-review <input folder>`; locked entry `W1` becomes `O01`
  - R61-10: Given `W1` with change `Ask before rewriting.`, then `O01` in `review-draft.json` holds `change` with that text
  - R61-11: Given `W1` with no change sentence, then `O01` has no `change` key (boundary)
  - R61-13: Given an `Observation` that only a Recheck answer proposed, then it has no `change` key (boundary)
  - R58-52: Given `W1` (Medium, change `Ask before rewriting.`) and a Recheck `seen` answer (Critical) for the same `Cause`, then one `Observation` is Critical and holds that change
  - Q-privacy-15: Given a change that copies 8 consecutive Conversation Log words, then stdout holds `skill-review: review-invalid: privacy O01 change: copies Conversation Log text` and no draft exists (failure)
  - Q-privacy-16: Given that change and a `rewrites.json` entry from it to a new sentence, then `O01.change` is the new sentence and `summary-draft.md` still shows the locked sentence under What went wrong
  - R64-41: Given a change holding `sk-test-9f8e7d6c5b4a`, then `O01.change` holds `[secret removed]` and not that string
  - Q-ste-08: Given that rewrite is 23 words long, then stdout holds `skill-review: review-invalid: ste O01 change: 23 words, limit 20` (failure)
  - R64-45: Given a change holding a secret-shaped string that no known prefix marks and a Conversation Log holds, then stdout holds a `skill-review: review-invalid: privacy O01 change:` line and no draft exists (failure)
- **Acceptance tests:** `tests/skill-review/p12-s03.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/causes.mjs`; edit `.github/tools/skill-review/src/privacy.mjs`; edit `.github/tools/skill-review/src/ste.mjs`
- **Patterns:** `.github/tools/skill-review/src/privacy.mjs:119 - check of description`; `.github/tools/skill-review/src/privacy.mjs:157 - rewriteFields keys`; `.github/tools/skill-review/src/ste.mjs:82 - record text checks`
- **Decisions:**
  - `observationRecord` adds `...(o.change ? { change: o.change } : {})`.
  - `privacyProblems` checks `o.change` with the secret check; `rewriteRecord` and `rewriteProposals` rewrite `change`.
  - `steProblems` checks a record `change` (20 words, rewritable, where `<O> change`) only when it equals no locked observation's `change`. A missing `locked.observations` (setup) counts as no locked change.
  - A Recheck proposal gets no `change`. The blind and Recheck merge in `causes.mjs` keeps the blind proposal's `change`.
- **Do not:** edit `tests/skill-review/**`; rewrite the locked report; add `change` to any other record.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R61-10, R61-11, R61-13, R58-52, Q-privacy-15, Q-privacy-16, R64-41, R64-45, Q-ste-08; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S04 - fix-list offers the confirmed Causes

- **Kind:** build
- **Goal:** `fix-list` prints the confirmed `part change` `Cause` records in R68 order, or why it cannot.
- **Depends on:** S02
- **Tier:** main - creates `fix.mjs`, which S05 to S08 build on
- **Review:** required - creates a shared structure; no mutation gate
- **Scenarios:** `skill-review fix-list` in the fake repo
  - R68-08: Given `C02` confirmed Low, `C05` confirmed Critical, `C07` watching, then `C05` prints first, then `C02`, and no line names `C07`
  - R68-09: Given confirmed High `C03` (1 Observation), `C06` (3), `C04` (3), then the order is `C04`, `C06`, `C03`
  - R68-10: Given only changed, improved, dismissed, and confirmed `Developer note` and `no action` records, then stdout is `fix-cause: nothing to fix`, exit 0, and no repo changes
  - R68-11: Given a confirmed question gap `Cause`, then it is listed
  - R68-12: Given a `Cause` with `O01` (change `Ask first.`) and `O03` (change `Check the file.`), then its second line is `Change to consider: Check the file.`
  - R68-17: Given `C05` with `O14` (change `Ask first.`) and a newer `O21` with no change, then its second line is `Change to consider: Ask first.` (boundary)
  - R68-18: Given a confirmed Critical `C06` whose only `Observation` has no change, then its second line is `Change to consider: none recorded` (boundary)
  - R68-13: Given an untracked `notes.txt`, then stdout is `fix-cause failed: dirty-tree: notes.txt` (failure)
  - R68-14: Given a Review Record that is not JSON, then stdout is `fix-cause failed: records-unreadable: <its path>` (failure)
  - R67-17: Given `WORKFLOW_HOME` unset, then stdout is `fix-cause failed: home-layout-required: start the Harness with the Launch Script` (failure)
  - R73-02: Given a repo without `scripts/update-home.mjs`, then stdout is `fix-cause failed: not-personal-workflow: run it in Personal.Workflow` and nothing changes (failure)
  - R64-42: Given a description and a change holding `sk-test-9f8e7d6c5b4a`, then output shows `[secret removed]` and never that string
- **Acceptance tests:** `tests/skill-review/p12-s04.test.mjs`
- **Files:** create `.github/tools/skill-review/src/fix.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/setup.mjs:33 - home and repo checks`; `.github/tools/skill-review/src/view.mjs:16 - byImpactThenCount`
- **Decisions:**
  - Exports: `fixFail(category, detail)`, `fixPreflight(env, cwd, {checkDirty = true})` -> `{home, root, record}` or `{failure}`, `offeredCauses(record)`, `fixListCommand(args, env, cwd)`.
  - Check order: home layout, repo root (git top level holding `scripts/update-home.mjs` and `language-addons/`), `readReviewRecord`, then `git status --porcelain` (paths joined `, `).
  - Two lines per `Cause`: `<id> <Impact> <part> <step> - <n> Observations` and `Change to consider: <sentence>`.
  - The sentence is the `change` of the highest `O` number, among the IDs in `cause.observations`, that has one (compare with `compareIds`). When none has one, the line is `Change to consider: none recorded`.
  - All output passes `maskLines`.
- **Do not:** edit `tests/skill-review/**`; write any file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R68-08 to R68-14, R68-17, R68-18, R67-17, R73-02, R64-42; 12 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S05 - fix-plan prints the Checkpoint

- **Kind:** build
- **Goal:** `fix-plan <plan file>` validates the model-written picks and prints the R69 statements without changing any repo.
- **Depends on:** S04
- **Tier:** delegate - formats pinned lines from a validated file
- **Review:** required - parses untrusted input
- **Scenarios:**
  - R69-02: Given picks `C03` and `C07`, then each block holds `Part:`, `Change:`, `Cause:`, `Confidence:`, `Track record:`, `Can go wrong:`, `Can go right:` in order, and neither repo has a change or new commit
  - R69-03: Given applied fixes offered at 70 improved, 30 improved, 90 unchanged, when a pick is offered at 60, then the line is `Track record: 2 improved, 1 unchanged; within 20 points of 60%: 1 improved, 0 unchanged`
  - R69-04: Given a `fixes[]` entry whose commit is in no `applied[]` (a setup change), then `Track record: none yet`
  - R69-05: Given one applied improved fix offered at 60, then a pick at 80 counts it within 20 points and a pick at 81 does not (boundary)
  - R69-06: Given a question gap pick for Area `5: inputs` with 2 misses, then it shows `Correlation: 2 requirements misses in Area 5: inputs followed questions from <skill>; the questions may not cause them.` and no `Confidence:` line
  - R69-07: Given confidence `70.5`, a missing `other`, or a watching `Cause`, then `fix-cause: plan-invalid: <where>: <problem>`, exit 1 (failure)
  - R69-08: Given type `wip`, or a subject that makes the header 101 characters, then `plan-invalid` (failure)
  - R69-11: Given a pick whose `files` is empty, or holds `../outside.txt`, an absolute path, or a path with `\`, then `fix-cause: plan-invalid: <where>: <problem>`, exit 1, and neither repo changes (failure)
  - R69-12: Given a plan that lists a `Cause` twice, confidence `101`, an empty `canGoWrong`, Impact `Severe`, or a subject that starts uppercase or ends in a period, then `plan-invalid`, exit 1 (failure)
  - Q-ste-09: Given a `change` sentence of 26 words, then the full text prints, then `STE check failed: 1 sentences` and `- picks.1.change: 26 words, limit 25`, exit 1 (failure)
  - Q-ste-10: Given a `canGoWrong` outcome of 21 words, then it fails with `limit 20` (failure)
  - R64-43: Given a `change` holding `sk-test-9f8e7d6c5b4a`, then output shows `[secret removed]`
  - R68-15: Given a dirty tree, then `fix-cause failed: dirty-tree: <paths>` (failure)
- **Acceptance tests:** `tests/skill-review/p12-s05.test.mjs`
- **Files:** create `.github/tools/skill-review/src/fix-plan.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/ste.mjs:25 - sentencesOf and wordsIn`
- **Decisions:**
  - Plan file: `{"picks":[{"cause","files":[],"change","confidence","other","canGoWrong":[{"behavior","impact","outcome"}],"canGoRight","type","subject"}]}`. A question gap pick has no `confidence` and no `other`.
  - Valid: each cause offered and listed once; `files` non-empty relative paths with `/`, no `..`; confidence an integer 0-100; `canGoWrong` non-empty; Impact one of Critical, High, Medium, Low; `type` a conventional-commit type; subject starts lowercase, no final period; header at most 100 characters.
  - Exports `readFixPlan(file, record)` -> `{picks}` or `{problem}`, and `subjectOf(pick, cause)` = `<type>(<part, spaces as ->): <subject> (<id>)`.
  - Block lines, blocks in `offeredCauses` order, a blank line between: `<id>`; `Part: <files joined ", "> - Step "<step>"`; `Change: <change>`; `Cause: <id>, <Impact>, <n> Observations: <description>`; `Confidence: <n>% that <part> step "<step>" causes this. The other <100-n>%: <other, one final period>.`; `Track record: ...`; one `Can go wrong: <behavior> - <Impact>: <outcome>` per item; `Can go right: <text>`.
  - Track record counts `fixes[]` entries whose `commit` is in that Cause's `applied[].commit`. The within clause counts numeric confidence at most 20 away. A question gap pick has no within clause.
  - STE: 25 words for `change`, description, the `The other ...` sentence, `behavior`, `canGoRight`; 20 for `outcome`; at most 6 sentences per field. All output passes `maskLines`.
- **Do not:** edit `tests/skill-review/**`; write any file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R69-02 to R69-08, R69-11, R69-12, Q-ste-09, Q-ste-10, R64-43, R68-15; 13 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S06 - fix-commit checks and commits one pick

- **Kind:** build
- **Goal:** `fix-commit <plan file> <C<nn>>` commits the pick's edit only when every check passes, else restores it.
- **Depends on:** S05
- **Tier:** delegate - a fixed sequence with pinned commands
- **Review:** required - destructive git operations and process spawns
- **Scenarios:** the edit is made in the fake repo before the command
  - R70-06: Given passing checks, then one new commit `<type>(<part>): <subject> (C05)` holds only the edited path, `C05` is `changed` with that commit and confidence 70, stdout is `fix-cause: fixed C05 in <sha>`, and the Home Repo has no new commit
  - R70-07: Given picks `C05`, `C03`, `C07` run in turn, then three new commits end in `(C05)`, `(C03)`, `(C07)`
  - R70-08: Given a failing suite, then `check-failed: C05: test suite failed`, the file is byte-identical to before, no commit, and `C05` stays confirmed (failure)
  - R70-09: Given `workflow-check` exits 1, then `check-failed: C05: workflow-check failed` and the same state (failure)
  - R70-10: Given a new planned file and a failing check, then the file is removed
  - R70-11: Given an unplanned `notes.txt` beside the edit, then `check-failed: C05: unplanned change: notes.txt`, the edit is restored, and `notes.txt` is kept (failure)
  - R70-12: Given no edit, then `check-failed: C05: no edit` (failure)
  - R70-13: Given `C03` fails and `C07` then passes, then only `C07` is committed
  - R69-09: Given a question gap pick, then the `Cause` is changed with `confidence` null
  - R61-12: Given a passing pick, then the record holds `source` = repo root and `applied` with the commit and time
  - R73-03: Given a repo without `language-addons/`, then the `not-personal-workflow` line and nothing changes (failure)
  - R70-16: Given a Git hook that rejects the commit, then `check-failed: C05: commit failed: <problem>`, the edit is restored, no commit exists, and `C05` stays confirmed (failure)
- **Acceptance tests:** `tests/skill-review/p12-s06.test.mjs`
- **Files:** create `.github/tools/skill-review/src/fix-commit.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/approve.mjs:132 - commitPaths`
- **Decisions:**
  - `fixPreflight` with `checkDirty: false`, then `readFixPlan`.
  - One plan file serves every pick of a run: `readFixPlan` gets a copy of the record in which each `changed` Cause other than the named `<C<nn>>` has state `confirmed`. A named Cause that is not confirmed is `plan-invalid`.
  - Every `check-failed` line exits 1.
  - Changed paths: `git status --porcelain=v1 -z --untracked-files=all` (both paths of a rename).
  - Checks: `node .github/tools/workflow-check/bin/workflow-check.mjs`, then `node --test` over every `*.test.mjs` under `tests`, `.github/tools/workflow-check/tests`, `.github/tools/workflow-core/tests`. Both children: `stdio: 'ignore'`, env without `NODE_TEST_CONTEXT` and `WORKFLOW_HOME`.
  - Read status again after the checks; an unplanned path then also fails.
  - Restore only planned changed paths: `git reset -q HEAD -- <path>`, then `git checkout HEAD -- <path>` when HEAD holds it, else delete the file.
  - Commit with `commitPaths(root, env, paths, subjectOf(...))`; a `problem` restores and prints `check-failed: <id>: commit failed: <problem>`.
  - `<sha>` in stdout, `changeCommit`, and `applied[].commit` are the 7-character `sha` that `commitPaths` returns.
  - Record: `state: "changed"`, `changeCommit`, `confidence` (null for a gap), `trackerCommitAt: null`, `chances: []`, `applied` appended `{commit, at}`, `source: root`; write with `writeRecord`.
- **Do not:** edit `tests/skill-review/**`; run `git clean` or restore the whole tree.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R70-06 to R70-13, R70-16, R69-09, R61-12, R73-03; 12 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S07 - fix-finish installs once and commits the records

- **Kind:** build
- **Goal:** `fix-finish [<C<nn>>...]` runs the Update Script once, records the install, rewrites the view, and commits the records.
- **Depends on:** S06
- **Tier:** delegate - a fixed sequence over existing functions
- **Review:** required - git operations and process spawns
- **Scenarios:** the record holds the named `Cause` records as `changed` with `applied` entries
  - R71-04: Given the script prints `Workflow version: 3f9a2c1 -> 7e8d9f0`, then its full output shows, the newest install is `7e8d9f0` from `HEAD`, the view shows `changed, installed 7e8d9f0`, and one Home commit `docs(skill-review): fix C03` holds only the record and view
  - R70-14: Given `fix-finish C05 C03`, then the script runs once and the subject is `docs(skill-review): fix C05, C03`
  - R71-05: Given no ID, then stdout is `fix-cause: nothing committed; Update Script not run`, the script does not run, and no commit is made
  - R71-06: Given the script exits 1, then its output shows, no install is added, the view shows `changed, not yet installed`, the records are committed, and the last line is `fix-cause failed: update-home-failed: exit 1` (failure)
  - R71-07: Given an ID whose `Cause` is confirmed, then `fix-cause failed: not-applied: C07` and the script does not run (failure)
  - R73-04: Given a repo without `scripts/update-home.mjs`, then the `not-personal-workflow` line (failure)
  - R71-09: Given the script exits 0 and prints no `Workflow version:` line, then no install is added, the records are committed, and the last line is `fix-cause failed: update-home-failed: no workflow version`, exit 1 (failure)
- **Acceptance tests:** `tests/skill-review/p12-s07.test.mjs`
- **Files:** create `.github/tools/skill-review/src/fix-finish.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/approve.mjs:117 - replaceFile and commitPaths`
- **Decisions:**
  - `fixPreflight` (dirty check on). Each ID: state `changed` and `changeCommit` in `applied`.
  - No ID: print `fix-cause: nothing committed; Update Script not run`, exit 0. The commit subject keeps the argument order.
  - Export `installAndCommit({env, root, home, subject})` -> `{lines, code}` for S08:
    1. `node <root>/scripts/update-home.mjs <home>`, `maxBuffer` 64 MB; keep every non-empty stdout and stderr line.
    2. Exit 0 and `/Workflow version:\s+\S+\s+->\s+([0-9a-f]{7})/m`: call `recordInstall([version, head7], env, root)` and keep its lines.
    3. Re-read with `readReviewRecord`, set `source`, `writeRecord`, replace `skill-review/ledger.md` with `maskLines(renderView(record, now)).text`.
    4. `commitPaths(home, env, ['skill-review/ledger.md', 'skill-review/review-record.json'], subject)`; a problem prints `fix-cause failed: commit-failed: <problem>`.
    5. Non-zero script exit adds `fix-cause failed: update-home-failed: exit <n>`, code 1. Exit 0 with no version line adds `fix-cause failed: update-home-failed: no workflow version`, code 1.
- **Do not:** edit `tests/skill-review/**`; change `installs.mjs` or `view.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R71-04 to R71-07, R71-09, R70-14, R73-04; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S08 - fix-undo reverts one fixed Cause

- **Kind:** build
- **Goal:** `fix-undo-check` states what an undo reverts, and `fix-undo` reverts it, confirms the `Cause`, and installs; both refuse a shared commit.
- **Depends on:** S07
- **Tier:** delegate - mirrors S07 with one `git revert`
- **Review:** required - destructive git operations
- **Scenarios:**
  - R72-07: Given `C03` fixed, when `fix-undo-check C03` runs, then it prints the Part, the commit, and the `Cause`, and nothing changes
  - R72-08: Given `C03` and `C05` fixed, when `fix-undo C03` runs, then one new commit `revert(<part>): undo C03` with body `Refs: <sha>`, `C03` confirmed, `C05` unchanged, one script run, one install record, and Home commit `docs(skill-review): undo C03`
  - R72-09: Given `C03` confirmed after `unchanged` (commit only in `fixes[]`), then undo reverts that commit
  - R72-10: Given an improved `C03`, then undo reverts its commit and confirms it
  - R72-11: Given `C99`, then `fix-cause failed: unknown-cause: C99` (failure)
  - R72-12: Given a never-fixed `Cause`, or one already undone, then `fix-cause failed: not-applied: <id>` (failure)
  - R72-13: Given a later commit on the same lines, then `fix-cause failed: revert-conflict: <files>` and both repos are unchanged (failure)
  - R72-14: Given a dirty tree, then `fix-cause failed: dirty-tree: <paths>` and nothing changes (failure)
  - R72-15: Given the script exits 1, then the revert commit stays, `C03` is confirmed, no install is added, and the last line is `update-home-failed`
  - R72-17: Given `C01`, `C02`, and `C04` each record commit `<sha>`, when `fix-undo-check C02` runs, then stdout is only `fix-cause failed: shared-commit: <sha> is shared with C01, C04`, exit 1, and both repos are unchanged (failure)
  - R72-18: Given the same record, when `fix-undo C02` runs, then the same line, no revert commit, no script run, and both repos are unchanged (failure)
  - R72-19: Given `C03`'s latest change commit is only in `fixes[]` of a dismissed `C05`, then `shared-commit` names `C05` (failure)
  - R72-20: Given a shared commit and a later commit on the same lines, then `shared-commit`, not `revert-conflict` (failure)
  - R72-21: Given `C03`'s latest change commit is its own and an earlier one is shared, then `fix-undo C03` reverts the latest (boundary)
  - R72-22: Given a Git hook that rejects the revert commit, then `fix-cause failed: commit-failed: <problem>`, both repos are unchanged, and the script does not run (failure)
  - R73-05: Given a repo without `language-addons/`, then the `not-personal-workflow` line (failure)
- **Acceptance tests:** `tests/skill-review/p12-s08.test.mjs`
- **Files:** create `.github/tools/skill-review/src/fix-undo.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/fix-finish.mjs:1 - installAndCommit`
- **Decisions:**
  - Latest change commit: the first of `changeCommit`, then `fixes[]` commits newest first, that is not in `cause.reverted`.
  - Shared: another `Cause`, in any state, holds the latest change commit as its `changeCommit`, a `fixes[].commit`, or an `applied[].commit`. Commits compare as stored strings.
  - Shared line: `fix-cause failed: shared-commit: <sha> is shared with <other IDs in compareIds order, joined ", ">`, exit 1.
  - Check order in both commands: `fixPreflight`, `unknown-cause`, `not-applied`, `shared-commit`, then the check lines or the revert.
  - Check lines: `Part: <part> - Step "<step>"`; `Commit to revert: <sha> <git subject>`; `Cause: <id>, <Impact>: <description>`.
  - `git revert --no-commit <sha>`; on failure list `git diff --name-only --diff-filter=U`, then `git reset -q --hard HEAD` (the tree was clean).
  - Commit `-m "revert(<part, spaces as ->): undo <id>" -m "Refs: <sha>"`; a failure resets and prints `commit-failed`.
  - Record: `state: "confirmed"`, `changeCommit`, `trackerCommitAt`, `confidence`, `dismissed` all null, `chances: []`, and the reverted sha string appended to `reverted[]`; then `installAndCommit`, whose lines and exit code are the output.
- **Do not:** edit `tests/skill-review/**`; touch another `Cause`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R72-07 to R72-15, R72-17 to R72-22, R73-05; 16 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S09 - Setup returns a not-recurring Cause to watching

- **Kind:** build
- **Goal:** a setup entry that matches a `dismissed (not recurring)` `Cause` follows R58 instead of leaving it dismissed.
- **Depends on:** none
- **Tier:** delegate - one branch in `settleCause`
- **Review:** required - test literal in product code
- **Scenarios:** `setup-draft <dir>`
  - R58-51: Given `C04` `dismissed (not recurring)` with one Medium Observation, and a matching entry with one Medium finding and no `dismiss` or `change`, then `C04` is `confirmed` with `dismissed` null and stdout holds `- C04 dismissed -> confirmed (2 Observations)`
- **Acceptance tests:** `tests/skill-review/p12-s09.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/setup-record.mjs`
- **Patterns:** `.github/tools/skill-review/src/causes.mjs:387 - settle leaves dismissed only for not recurring`
- **Decisions:**
  - Without `dismiss` or `change`, a `not recurring` Cause becomes `watching` with `dismissed: null`; then the existing confirm rule applies to it.
  - `model habit` and `Harness limit` stay dismissed. The refusal of `dismiss` or `change` on a dismissed Cause stays.
- **Do not:** edit `tests/skill-review/**`; change `causes.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R58-51; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S10 - The fix-cause skill replaces apply-observation

- **Kind:** build
- **Goal:** `/fix-cause` runs the whole flow, and `/apply-observation` no longer exists.
- **Depends on:** S08
- **Tier:** delegate - rewrites an existing skill file with pinned steps
- **Review:** required - changes a public interface
- **Scenarios:** text of `.github/skills/fix-cause/SKILL.md`
  - R68-16: `.github/skills/apply-observation/SKILL.md` does not exist, no file under `.github/` holds `apply-observation`, and the new file has `name: fix-cause` and `argument-hint: "[undo C<nn>]"`
  - R69-10: it runs `fix-list`, then `fix-plan`, then one `## Checkpoint`, and states that no file changes before approval and a rejected pick stays confirmed
  - R70-15: per approved pick in list order it edits only the plan's files, runs `fix-commit`, and continues after `check-failed`
  - R71-08: after the last pick it runs `fix-finish` once with the committed IDs and shows the full output
  - R72-16: undo mode runs `fix-undo-check`; on a `fix-cause failed:` line, including `shared-commit`, it shows it and asks for no approval; else it states Part, commit, and `Cause`, waits for approval, then runs `fix-undo`; a decline changes nothing
  - Q-ste-11: it states 25 words, 6 sentences, and at most 3 rewrites before showing the `STE check failed` line
  - R73-06: it stops and shows the output on any `fix-cause failed:` line
- **Acceptance tests:** `tests/skill-review/p12-s10.test.mjs`
- **Files:** create `.github/skills/fix-cause/SKILL.md`; delete `.github/skills/apply-observation/SKILL.md`
- **Patterns:** `.github/skills/apply-observation/SKILL.md:10 - copy the Question rules and Core paths lines verbatim and keep the section layout`
- **Decisions:**
  - Commands run as `node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" <command>`.
  - The skill writes the plan file in a temporary folder outside both repos, in the S05 shape: `{"picks":[{"cause","files","change","confidence","other","canGoWrong":[{"behavior","impact","outcome"}],"canGoRight","type","subject"}]}`; a question gap pick has no `confidence` or `other`.
  - `confidence` is the model's whole percent that the named Step causes the Observations; `other` names at least one other source (model habit, Harness limit, the Developer's input, or another Part).
  - A rejected pick is removed before `fix-commit`. `fix-finish` gets only IDs that printed `fix-cause: fixed`.
- **Do not:** edit `tests/skill-review/**`; edit any other skill.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R68-16, R69-10, R70-15, R71-08, R72-16, Q-ste-11, R73-06; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S11 - One Critical Observation reaches fix-cause

- **Kind:** verify
- **Goal:** an approved Critical `Observation` is offered by the next `/fix-cause` with confidence and tradeoffs.
- **Depends on:** S03, S05
- **Tier:** main - verify cards change no code
- **Review:** none
- **Scenarios:**
  - Q-single-critical-path-01: Given a locked report with one Critical `Observation` traced to a new `part change` `Cause`, when `observation-review --pool`, `approve`, `fix-list`, and `fix-plan` run, then `C01` is listed with the report's change sentence and its block holds `Confidence:`, `Can go wrong:`, and `Can go right:`
- **Acceptance tests:** `tests/skill-review/p12-s11.test.mjs`
- **Files:** none
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets Q-single-critical-path-01; 1 target test runs
- **Stop and report if:** the scenario fails.

## S12 - Add the change sentence to the setup test fixtures

- **Kind:** test-fix
- **Scope:** fixture
- **Goal:** every observation in the P11 setup test fixtures holds the `change` sentence that R78 requires.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to `coder`
- **Review:** none
- **Restores:** R78-11 to R78-31, R78-35 to R78-44, R84-03, R84-04, R63-13, R64-38, Q-privacy-13, Q-privacy-14, Q-ste-05, Q-ste-06, Q-offline-02; finding: R78 now requires one `Change to consider:` sentence on each setup `Observation`, and these fixtures have none
- **Acceptance tests:** `tests/skill-review/p11-s03.test.mjs`, `tests/skill-review/p11-s04.test.mjs`, `tests/skill-review/p11-s05.test.mjs`, `tests/skill-review/p11-s11.test.mjs`, `tests/skill-review/p11-s12.test.mjs`
- **Files:** none
- **Decisions:**
  - Add one key, `change`, to each observation a fixture writes to `findings.json`. The value is `Check the step before you continue.`
  - The `change` key on a `findings.json` cause is a commit hash. Leave cause objects unchanged.
  - The current code ignores the new observation key, so every restored test passes before and after S13.
- **Do not:** change any assert, expected line, or test title.

## S13 - Setup requires, shows, and stores the change sentence

- **Kind:** build
- **Goal:** `setup-draft` refuses an observation without one `Change to consider:` sentence, prints each sentence, and stores it in the Review Record.
- **Depends on:** S03, S12
- **Tier:** delegate - one new field beside the existing observation checks
- **Review:** required - parses untrusted input; changes a persisted format
- **Scenarios:** `setup-draft <dir>`; an observation's `change` is the sentence in `findings.json`
  - R78-45: Given two matched observations with change sentences, then each `W<n>` block prints `- Change to consider: <sentence>` after its last `- Cause` line, and after `setup-approve` each recorded `Observation` holds `change`
  - R78-46: Given observations whose `Cause` records start changed and dismissed, then each prints and holds its sentence (boundary)
  - R78-47: Given the first observation with no `change`, then stdout is `skill-review: review-invalid: findings.json observations.1.change: needs text`, exit 1, and no draft exists (failure)
  - R78-48: Given a `change` of two sentences, then stdout is `skill-review: review-invalid: findings.json observations.1.change: needs one sentence`, exit 1 (failure)
  - R78-49: the setup section of `.github/skills/skill-review/SKILL.md` shows `change` on the observation in the `findings.json` shape and states one sentence of at most 20 words for each observation
  - Q-ste-12: Given a `change` of 21 words, then stdout holds `skill-review: review-invalid: ste <O> change: 21 words, limit 20`, exit 1 (failure)
  - Q-privacy-17: Given a `change` that copies 8 consecutive Conversation Log words, then stdout holds `skill-review: review-invalid: privacy <O> change: copies Conversation Log text` (failure)
  - R64-44: Given a `change` holding `sk-test-9f8e7d6c5b4a`, then output and `setup-draft.json` show `[secret removed]` and never that string
- **Acceptance tests:** `tests/skill-review/p12-s13.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/setup-record.mjs`; edit `.github/skills/skill-review/SKILL.md`
- **Patterns:** `.github/tools/skill-review/src/setup-record.mjs:79 - behavior check`; `.github/tools/skill-review/src/ste.mjs:25 - sentencesOf`
- **Decisions:**
  - `observationProblem` checks `change` last, after `time`: not text -> `needs text`; `sentencesOf` returns more than 1 -> `needs one sentence`.
  - `proposeFindings` adds `change: o.change` to the observation and pushes `- Change to consider: <change>` after the proposal's `- Cause` lines.
  - The STE and privacy checks of the record `change` come from S03, and the existing masking covers secrets; add no second check.
  - `SKILL.md`: add `"change"` to the sample observation and one bullet under the sample. The cause `change` stays a commit hash.
- **Do not:** edit `tests/skill-review/**`; read `rewrites.json` in setup; edit any other skill.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R78-45 to R78-49, Q-ste-12, Q-privacy-17, R64-44; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S14 - fix-cause asks for picks and shows the full Checkpoint

- **Kind:** build
- **Goal:** `/fix-cause` asks which Causes to fix, shows every R69 line, follows the shared Checkpoint rules, and does not run on past a stray file.
- **Depends on:** S10
- **Tier:** delegate - adds pinned steps to one skill file
- **Review:** required - test literal in product code; changes a public interface
- **Scenarios:** text of `.github/skills/fix-cause/SKILL.md`
  - R68-19: after `fix-list` it shows the output, asks the Developer which Causes to fix, and ends the turn before it writes the plan file
  - R69-13: the `## Checkpoint` section shows each pick's `fix-plan` block unchanged and names `Part:`, `Change:`, `Cause:`, `Confidence:`, `Correlation:`, `Track record:`, `Can go wrong:`, and `Can go right:`
  - R69-14: the `## Checkpoint` section follows the Checkpoint rules of `.github/user-interaction.md`: approve all or name items, each named item discussed one at a time; a changed pick updates the plan file and runs `fix-plan` again
  - R70-18: on a `check-failed:` line with `unplanned change:` it shows the paths, asks the Developer to move or restore them, ends the turn, deletes nothing itself, and runs the next `fix-commit` or `fix-finish` only after they are gone
- **Acceptance tests:** `tests/skill-review/p12-s14.test.mjs`
- **Files:** edit `.github/skills/fix-cause/SKILL.md`
- **Patterns:** `.github/skills/fix-cause/SKILL.md:49 - the Checkpoint section to replace`; `.github/user-interaction.md:13 - Checkpoint rules`
- **Decisions:**
  - The pick question is a new step between `fix-list` and the plan file. Only the Causes the Developer picks go into the plan file.
  - The Checkpoint section shows the `fix-plan` blocks word for word and no shorter summary.
  - Remove the sentence "Ask one question: approve all picks, or name the picks to reject." and state the shared rules: one question, approve all or name items; each named item is discussed one at a time and ends approved, changed and approved, or rejected.
  - Keep the statements that no file changes before approval and that a rejected pick is removed and stays confirmed.
- **Do not:** edit `tests/skill-review/**`; edit any other skill or `.github/user-interaction.md`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R68-19, R69-13, R69-14, R70-18; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S15 - Refuse plan text and paths that break the commit or the restore

- **Kind:** build
- **Goal:** `fix-plan` refuses `.` path segments and line breaks, and `fix-commit` restores an edit whose planned path differs only in letter case.
- **Depends on:** none
- **Tier:** delegate - two validation rules and one path match
- **Review:** required - test literal in product code; parses untrusted input; destructive git operations
- **Scenarios:**
  - R69-15: Given a pick whose `files` holds `./a.txt` or `src/./a.txt`, then `fix-cause: plan-invalid: <where>: <problem>`, exit 1, and neither repo changes (failure)
  - R69-16: Given a line break in `subject`, `change`, `other`, `behavior`, `outcome`, or `canGoRight`, then `plan-invalid`, exit 1 (failure)
  - R70-17: Given `core.ignorecase` true, a planned path that differs only in letter case from the edited file, and a failing suite, then `check-failed: C05: test suite failed` and the file is restored (failure)
  - R70-21: Given `core.ignorecase` true, such a path, and passing checks, then `C05` is committed with git's spelling of the path (boundary)
- **Acceptance tests:** `tests/skill-review/p12-s15.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/fix-plan.mjs`; edit `.github/tools/skill-review/src/fix-commit.mjs`
- **Patterns:** `.github/tools/skill-review/src/fix-plan.mjs:36 - pathProblem`
- **Decisions:**
  - `pathProblem` also refuses a `.` segment.
  - Each listed text field is invalid when it holds `\n` or `\r`.
  - When `git config --bool core.ignorecase` prints `true`, `fix-commit` matches planned paths to changed paths without regard to case, in every comparison, and restores and commits git's spelling. Otherwise matching stays exact.
- **Do not:** edit `tests/skill-review/**`; run `git clean` or restore the whole tree.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R69-15, R69-16, R70-17, R70-21; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S16 - fix-commit keeps records written while the checks run

- **Kind:** build
- **Goal:** `fix-commit` never overwrites Review Record data written during its checks.
- **Depends on:** S15
- **Tier:** delegate - re-reads the record at two pinned points
- **Review:** required - test literal in product code; destructive git operations; writes a persisted format
- **Scenarios:** the fake repo's test suite edits the Review Record while the checks run
  - R61-14: Given the record gains an `Observation` during the checks, then `C05` is committed and `changed`, and the record still holds that `Observation` (boundary)
  - R70-19: Given `C05` is no longer confirmed when the checks end, then `check-failed: C05: record changed`, exit 1, the edit is restored, no commit exists, and the record is not written (failure)
  - R70-20: Given the record can no longer be read when the checks end, then `check-failed: C05: record changed`, exit 1, the edit is restored, no commit exists, and the record is not written (failure)
  - R61-15: Given the record gains an `Observation` during the commit, from a Git hook, then `C05` is `changed` and the record still holds that `Observation` (boundary)
- **Acceptance tests:** `tests/skill-review/p12-s16.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/fix-commit.mjs`
- **Patterns:** `.github/tools/skill-review/src/fix-finish.mjs:55 - re-read with readReviewRecord before writing`
- **Decisions:**
  - After the checks and the unplanned-path check, before the commit: re-read with `readReviewRecord`. When the named Cause is not `confirmed`, or the record cannot be read, restore the edit and print `check-failed: <id>: record changed`.
  - After the commit: re-read again, apply the S06 record changes to that fresh object, and write it with `writeRecord`. When that read fails or the named Cause is gone, write nothing, keep the commit, and return `fixFail('records-unreadable', <record path>)`.
- **Do not:** edit `tests/skill-review/**`; change `approve.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R61-14, R61-15, R70-19, R70-20; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S17 - A Cause that changes mid-run leaves the other picks working

- **Kind:** build
- **Goal:** `fix-commit` runs a pick even when another pick's `Cause` in the same plan file is no longer offered.
- **Depends on:** none
- **Tier:** delegate - narrows one validation call to the named pick
- **Review:** required - test literal in product code; parses untrusted input; destructive git operations
- **Scenarios:** one plan file with picks `C05`, `C03`, `C07`; the fake repo's test suite edits the Review Record while the checks of `C05` run
  - R70-22: Given `C05` becomes dismissed during its checks, when `fix-commit` then runs for `C03` and `C07` with passing checks, then both are committed and `changed`, and `C05` stays dismissed (failure)
  - R70-23: Given `C05` is gone from the record after its checks, when `fix-commit` then runs for `C03`, then `C03` is committed and `changed` (boundary)
- **Acceptance tests:** `tests/skill-review/p12-s17.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/fix-plan.mjs`; edit `.github/tools/skill-review/src/fix-commit.mjs`
- **Patterns:** `.github/tools/skill-review/src/fix-plan.mjs:57 - checkPicks`
- **Decisions:**
  - `readFixPlan(file, record, only)`: when `only` is a Cause ID, `checkPicks` checks the picks whose `cause` equals `only` and skips every other entry. Pick numbers in messages stay the position in the file. Without `only`, every pick is checked as now.
  - `fix-commit` calls `readFixPlan(file, record, id)` with the record from `fixPreflight`. Remove the record copy that turns `changed` Causes into `confirmed`.
  - A named Cause that is not `confirmed` stays `plan-invalid`. No pick for the named Cause stays `plan: no pick for <id>`. A named Cause listed twice stays `plan-invalid`.
  - `fix-plan` calls `readFixPlan` without `only`.
- **Do not:** edit `tests/skill-review/**`; run `git clean` or restore the whole tree.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R70-22, R70-23; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S18 - Refuse a line break in a plan file path

- **Kind:** build
- **Goal:** `fix-plan` refuses a `files` entry that would add lines to the Checkpoint.
- **Depends on:** none
- **Tier:** delegate - one validation rule
- **Review:** required - test literal in product code; parses untrusted input
- **Scenarios:**
  - R69-17: Given a pick whose `files` entry holds `\n` or `\r`, then `fix-cause: plan-invalid: <where>: <problem>`, exit 1, no `Part:` line prints, and neither repo changes (failure)
- **Acceptance tests:** `tests/skill-review/p12-s18.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/fix-plan.mjs`
- **Patterns:** `.github/tools/skill-review/src/fix-plan.mjs:36 - pathProblem`
- **Decisions:**
  - `pathProblem` refuses an entry that holds `\n` or `\r` with the problem `must be one line`.
- **Do not:** edit `tests/skill-review/**`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R69-17; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.
