# P14 - Quiet runs and log record drift

- **Outcome:** no `notice:` line prints during a run; notices and one `## Unknown Record Types` table, with a `New` flag kept in a seen-types file, end the draft and the Executive Summary; the reviewer sees Developer form answers, interrupts, compactions, and Copilot CLI mode changes, and never sees `ignore` or `unknown` records or compaction summaries; Copilot CLI `Ran on:` pairs carry the active mode.
- **Covers:** R107, R108, R109, R110, R111, R112 (all but the Handoff count; see Not expressible), R113, R114; R59, R60, R61, R62, R65, R75, R76, R102, R104, R106 (their P14 amendments); Q-quiet-run, Q-unknown-types.
- **Invariants:**
  - ES modules (`.mjs`), Node built-ins only, no dependencies, no network modules and no `fetch`.
  - Code in `.github/tools/skill-review/src/`; `cli.mjs` `main(argv, env, cwd)` returns `{lines, code}`.
  - Only `approve`, `setup-approve`, `record-install`, `fix-commit`, `fix-finish`, and `fix-undo` write the Home Repo.
  - Times come from `SKILL_REVIEW_NOW` when set. Tests pass `TZ=UTC` and a temporary `WORKFLOW_HOME`, `SKILL_REVIEW_COPILOT_HOME`, and `SKILL_REVIEW_CLAUDE_HOME`.
  - Record Type: a record's `type` value. Classes (S02, `record-types.mjs`):
    - Copilot CLI `use`: `user.message`, `assistant.message`, `tool.execution_start`, `tool.execution_complete`, `skill.invoked`, `system.message`, `session.usage_record`, `session.model_change`, `abort`, `human_response.recorded`, `session.compaction_start`, `session.compaction_complete`, `session.mode_changed`.
    - Copilot CLI `ignore`: `system.notification`, `session.binary_asset`, `session.warning`, `session.mode_notice_delivered`, `session.task_complete`, and every other type in `logs.mjs` `COPILOT_TYPES`.
    - Claude Code `use`: `user`, `assistant`, `system`. Claude Code `ignore`: every other type in `logs.mjs` `CLAUDE_TYPES`.
    - Every other `type` is `unknown`. A line that is not a JSON object with a string `type` is Record Type `(unreadable)`. A file's last line with no line end after it is skipped.
  - Seen-types file: `<Home Repo>/skill-review/seen-record-types.json`, exactly `{"format":1,"types":[{"harness":"<Harness>","type":"<Record Type>"},...]}` written with 2-space indent and a final newline; `types` sorted `Copilot CLI` before `Claude Code`, then `type` A-Z by code unit. Any other content is unreadable.
  - A scenario rewritten by a `test-fix` card (S01, S11, S12) and restored by a card that is not `completed` is added to `{regression-exclude}` at dispatch.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/skill-review/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R107-01]`
  - count: the tap `ok` and `not ok` lines whose title starts with a target `[ID]`
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R29-01] Glossary defines the 13 added terms with Slice and Card separate` - owner outside this plan (Glossary term cap; see plan Carry-forward)
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (home-repo-workflow fixture and Glossary `Retired by` links)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (home-repo-workflow R47 vs the `pwf` rename in `a760c8f`)
- **Not expressible:**
  - R114 and Q-quiet-run: that the run's own messages show no `notice:` line is a model step; S04 tests every command's stdout and the skill text by marker.
  - R112: that the reviewer treats re-reads after a compaction as expected is reviewer judgment; S06 tests the `Compaction:` line it reads.
  - R113: that the reviewer applies the `autopilot` rule is reviewer judgment; S10 tests the rule file and the agent text by marker. "No other skill reads the active mode" has no marker beyond S09's view check.
  - R112-05 to R112-08 (a compaction restarts the Handoff `artifact-reread` count): no product interface shows the flag. `findHandoffs` computes it, `approve` drops `flags` and `signals` before writing the Review Record, and the command that printed them was retired in P10. Carried forward to `behavior-spec`; no card builds the rule.
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/**/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs" > <tap file>`, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <tap file> --phase-file .workflow/plans/skill-review/phase-14.md <scenario IDs of S02-S10>`
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Rewrite the locked assertions that P14 changes

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** every locked assertion that a P14 rule changes expects the new behavior, and nothing else in the locked tests changes.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to an engineer agent
- **Review:** none
- **Restores:** R59-23 (by S02); R60-45, R63-06, R52-42, R63-11 (by S03); R78-23, R78-31 (by S05); R65-07, R65-08, R65-10, R65-11, R65-12, R65-13, R59-11, R59-27, R64-12, R64-16, R64-21, R76-03, R76-04, R76-13, R76-19, R79-11, Q-quote-accuracy-01, R60-41, R60-42, R60-44, Q-ste-09, Q-ste-10 (by S04); finding: R65, R76, R109, R114, and R60 move notices off stdout, rename the STE notice, add a last section, and add a committed file, which P07-P12 tests assert exactly
- **Acceptance tests:** `tests/skill-review/p07-s02.test.mjs`, `tests/skill-review/p08-s05.test.mjs`, `tests/skill-review/p08-s06.test.mjs`, `tests/skill-review/p09-s05.test.mjs`, `tests/skill-review/p09-s07.test.mjs`, `tests/skill-review/p10-s04.test.mjs`, `tests/skill-review/p10-s06.test.mjs`, `tests/skill-review/p10-s10.test.mjs`, `tests/skill-review/p10-s11.test.mjs`, `tests/skill-review/p10-s15.test.mjs`, `tests/skill-review/p11-s02.test.mjs`, `tests/skill-review/p11-s05.test.mjs`, `tests/skill-review/p11-s06.test.mjs`, `tests/skill-review/p11-s07.test.mjs`, `tests/skill-review/p12-s05.test.mjs`
- **Files:** none
- **Decisions:** apply only these rewrites, each where an assert depends on it:
  - No stdout line of `pool`, `pick`, `search-input`, `search-show`, `lock`, `recheck-lock`, `approve`, or `setup-draft` starts with `notice:` (setup-draft's `## Notices` block is the exception, below). An assert that a notice printed becomes an assert that no stdout line starts with `notice:` plus an assert that the notice is in the file that carries it: the pool file `notices` (pool, search-show), `meta.json` `notices` (search-input), `locked-report.json` or `locked-recheck.json` `notices` (lock, recheck-lock), or the draft's `## Notices`.
  - `notice: unknown-record: ...` no longer exists anywhere: asserts expecting it expect its absence and no `line <n>` text.
  - A Harness with no Conversation Log: `pool` and `search-show` stdout starts with `No <Harness> Conversation Log for this Project Repo.` in place of `notice: no-conversation-log: <Harness>`; the notice stays in the pool file `notices`.
  - `STE check failed: <n> sentences` becomes `notice: ste-check-failed: <n> sentences`.
  - `summary-draft.md` and the written Executive Summary end with `## Unknown Record Types`; an assert that `## Notices` is last becomes: `## Notices` is second to last.
  - `setup-draft` stdout puts, before its last line `skill-review: setup draft: <file>`, a `## Notices` heading and its notice lines when there is a notice, then `## Unknown Record Types` and its rows or `None.`
  - `approve` commits `skill-review/seen-record-types.json` too (4 paths); `setup-approve` commits it too (3 paths); a commit failure prints one more `record:` line, for that file.
- **Do not:** change a test title, a fixture record, or any assert that these rewrites do not need; add tests.

## S02 - Unknown Record Types table in the draft

- **Kind:** build
- **Goal:** `observation-review` scans every Conversation Log of the Project Repo, classes each record, and ends `summary-draft.md` with the `## Unknown Record Types` table.
- **Depends on:** S01
- **Tier:** senior - creates `record-types.mjs`, which S03 to S06 build on
- **Review:** required - test literal in product code
- **Scenarios:** `skill-review observation-review <dir> --pool <file>` on an input folder whose `meta.json` `projectRoot` is the temporary Project Repo; no seen-types file exists, so every row is `yes`
  - R107-01: Given 3 `bridge-session` records in 2 Claude Code Conversation Logs of the Project Repo, one of them a Conversation already marked `deep`, then `## Unknown Record Types` holds `| Claude Code | `bridge-session` | 3 | 2 | yes |`
  - R107-03: Given type `bridge-session` in one Copilot CLI log and one Claude Code log, then the table has a `Copilot CLI` row and then a `Claude Code` row for it
  - R107-04: Given no `unknown` record in any log, then the draft's last section is `## Unknown Record Types` holding `None.`
  - R107-05: Given Claude Code `zeta` (5 records), `alpha` (5), `beta` (9) and Copilot CLI `gamma` (1), then rows read `gamma`, `beta`, `alpha`, `zeta`, in that order
  - R107-06: Given one `bridge-session` record in a Claude Code main log and one in its `subagents/agent-a1.jsonl`, then the row shows `| 2 | 2 |`
  - R107-07: Given `bridge-session` only in a log whose working folder is another Project Repo, then `## Unknown Record Types` holds `None.`
  - R107-08: Given `bridge-session` only in a Conversation whose last record is 2 minutes old, then the row counts it
  - R65-14: Given a Claude Code record of type `thinking_v9` at line 12, then a `Claude Code` row for `thinking_v9` shows, and neither stdout nor `summary-draft.md` holds `line 12`
  - R65-15: Given a Copilot CLI line `{not json` followed by a line end, then a `Copilot CLI` row for `(unreadable)` counts 1 (failure)
  - R65-16: Given a running Conversation whose last line is `{"type":"assi` with no line end, then no row counts it
  - R65-17: Given a Claude Code `system` record with subtype `brand_new_subtype`, then the table holds `None.`
  - R108-01: Given one record each of `system.notification`, `session.binary_asset`, `session.warning`, `session.mode_notice_delivered`, `session.task_complete`, then no row names them
  - R108-02: Given one `instruction.update_delivery` record, then a `Copilot CLI` row for it shows
  - R108-03: Given one `continued-in` record, then a `Claude Code` row for it shows
  - R108-04: Given one record each of `abort`, `human_response.recorded`, `session.compaction_start`, `session.compaction_complete`, `session.mode_changed`, then the table holds `None.`
  - R60-52: Given 8 `unknown` Record Types, then the STE check passes and `## Notices` holds no `ste-check-failed` line
  - Q-unknown-types-01: Given the same input folder with and without 20 `bridge-session` records, then the two drafts' `Spend:` lines are equal
- **Acceptance tests:** `tests/skill-review/p14-s02.test.mjs`
- **Files:** create `.github/tools/skill-review/src/record-types.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/executive-summary.mjs`; edit `.github/tools/skill-review/src/ste.mjs`
- **Patterns:** `.github/tools/skill-review/src/logs.mjs:82 - type sets`; `.github/tools/skill-review/src/pool.mjs:86 - finding a Project Repo's logs`; `.github/tools/skill-review/src/executive-summary.mjs:126 - reviewSections`
- **Decisions:**
  - `record-types.mjs` exports `recordClass(harness, rec)` -> `'use' | 'ignore' | 'unknown'` (phase Invariants classes; `rec` null is `unknown`), `recordTypeOf(rec)` -> the `type` string or `(unreadable)`, `scanLogs({projectRoot, env})` -> `[{harness, type, records, logs}]`, and `tableLines(rows)` -> the section body lines.
  - `scanLogs` uses `findCopilotConversations` and `findClaudeConversations` for `projectRoot`, plus each Claude Code Conversation's `<id>/subagents/*.jsonl`; no Idle, `deep`, skill, or Pool filter. A file's last line counts only when the file text ends with `\n`.
  - Row: `| <Harness> | `<type>` | <records> | <logs> | <yes|no> |`, `(unreadable)` without backticks. Header lines `| Harness | Record Type | Records | Logs | New |` and `|---|---|---|---|---|`. Order: `yes` first, then `Copilot CLI` before `Claude Code`, then most records, then type A-Z. In this card `new` is always `yes`; S03 sets it.
  - `observation-review` writes the rows to `unknown-types.json` (`{"rows":[{harness,type,records,logs,new}]}`) in the input folder and appends `## Unknown Record Types` as the last section after `## Notices`.
  - The STE check skips every line of the `## Unknown Record Types` section and every line that starts with `notice: `.
- **Do not:** edit `tests/skill-review/**`; print anything new on stdout; read files outside the Harness homes and the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R107-01, R107-03 to R107-08, R65-14 to R65-17, R108-01 to R108-04, R60-52, Q-unknown-types-01, and restores R59-23; 18 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S03 - New flag and the seen-types file

- **Kind:** build
- **Goal:** each table row is `New: yes` only for a pair the seen-types file lacks, and an approved run adds its pairs to that file and commits it with the records.
- **Depends on:** S02
- **Tier:** senior - a new persisted file and commit paths
- **Review:** required - test literal in product code
- **Scenarios:** `observation-review --pool` then `approve <dir>`
  - R109-01: Given `bridge-session` not in the seen-types file, when a run is approved, then its row is `yes`, and `skill-review/seen-record-types.json` then holds `{"harness":"Claude Code","type":"bridge-session"}` and is in the review commit
  - R109-02: Given that file, when a run in a second Project Repo finds `bridge-session`, then its row is `no`
  - R109-03: Given a run that showed `bridge-session` as `yes` and stopped after `observation-review`, then the file is unchanged and the next draft still shows `yes` (failure)
  - R109-04: Given a seen-types file holding `{{broken`, then every row is `yes`, `## Notices` lists `notice: seen-types-unreadable: <file path>`, and `observation-review` exits 0 (failure)
  - R109-05: Given no seen-types file, when the run is approved, then the file is created holding this run's pairs
  - R109-06: Given the unreadable file of R109-04, when the run is approved, then the file holds only this run's pairs
  - R109-07: Given `Copilot CLI` `old.type` in the file and not in any log, when a run is approved, then the file still holds it
  - R109-08: Given an approved run, then the file holds only the keys `format` and `types`, and each `types` entry only `harness` and `type`
  - R109-09: Given `unknown-types.json` edited after `observation-review`, when `approve` runs, then it prints `skill-review: review-invalid: review-draft.json: unknown-types.json changed; rerun observation-review`, exits 1, and writes nothing (failure)
  - R107-02: Given unseen `instruction.update_delivery` (14 records) and seen `session.permission_grants_recorded` (2), then the `instruction.update_delivery` row with `yes` comes first
  - R107-09: Given a draft with a `## Notices` section, when approved, then the written Executive Summary ends with `## Notices` and then `## Unknown Record Types`, equal to the draft's table
  - R107-10: Given no reviewer log, when approved, then `notice: reviewer-log-missing` is in `## Notices`, before `## Unknown Record Types` (failure)
  - R62-27: Given an approved run, then the commit holds exactly the summary, `ledger.md`, `review-record.json`, and `seen-record-types.json` under `skill-review/`
- **Acceptance tests:** `tests/skill-review/p14-s03.test.mjs`
- **Files:** create `.github/tools/skill-review/src/seen-types.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/approve.mjs`; edit `.github/tools/skill-review/src/executive-summary.mjs`
- **Patterns:** `.github/tools/skill-review/src/approve.mjs:24 - HASHED`; `.github/tools/skill-review/src/approve.mjs:201 - paths and commitPaths`; `.github/tools/skill-review/src/executive-summary.mjs:147 - withSpend`
- **Decisions:**
  - `seen-types.mjs` exports `seenTypesPath(home)`, `readSeenTypes(home)` -> `{pairs: Set<"<harness>\t<type>">, unreadable: boolean}` (missing file: empty, not unreadable), and `writeSeenTypes(home, pairs)` in the Invariants layout.
  - `observation-review` sets each row's `new` from `readSeenTypes`; an unreadable file adds `notice: seen-types-unreadable: <absolute file path>` to the draft notices.
  - `approve` adds `unknown-types.json` to `HASHED`; on approval it writes the file as: the earlier pairs plus this run's, or only this run's when the file was unreadable; written before the Review Record. `paths` gains `skill-review/seen-record-types.json`; a commit failure lists it as a `record:` line after the summary.
  - `withSpend` edits the `## Notices` block that ends where `\n## Unknown Record Types\n` starts, creating `## Notices` before that heading when it adds the first notice.
- **Do not:** edit `tests/skill-review/**`; change the Review Record layout; write the seen-types file from any command but `approve` and `setup-approve`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R109-01 to R109-09, R107-02, R107-09, R107-10, R62-27, and restores R60-45, R63-06, R52-42, R63-11; 17 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S04 - No notice during a run

- **Kind:** build
- **Goal:** no command prints a `notice:` line; a missing Conversation Log prints one plain line; every notice reaches `## Notices` of the draft.
- **Depends on:** S03, S11
- **Tier:** senior - one rule across seven commands and the skill text
- **Review:** required - changes a public interface; no mutation gate
- **Scenarios:**
  - R114-01: Given no Claude Code Conversation Log, when `pool incubate --out <file>` runs, then no stdout line starts with `notice:`, the first line is `No Claude Code Conversation Log for this Project Repo.`, the pool file `notices` holds `notice: no-conversation-log: Claude Code`, and the later draft's `## Notices` lists it
  - R114-02: Given a workflow version with no install record, when `pool incubate` runs, then no `unrecorded-install` line prints, and the approved Executive Summary's `## Notices` lists `notice: unrecorded-install: <version>`
  - R114-03: Given no Claude Code Conversation Log and an empty `incubate` Pool, when `pool incubate` runs, then stdout is exactly `No Claude Code Conversation Log for this Project Repo.` and `skill-review: nothing to review for incubate`
  - R114-04: Given no Copilot CLI Conversation Log, when `pool` runs with no skill, then the first line is `No Copilot CLI Conversation Log for this Project Repo.`
  - R114-05: Given no Claude Code Conversation Log, when `search-show` prints candidates, then its first line is `No Claude Code Conversation Log for this Project Repo.` and no line starts with `notice:`
  - R114-06: Given a locked report whose W1 quote is not in the log, when `lock` runs, then no stdout line starts with `notice:` and `## Notices` of the draft lists `notice: quote-not-found: W1 <time>`
  - R114-07: Given a Recheck answer quoting a secret, when `recheck-lock` runs, then no stdout line starts with `notice:` and the draft lists `notice: secret-removed: 1 quotes`
  - R114-08: Given a search candidate reason whose quote is not in the log, when `search-show` runs, then no stdout line starts with `notice:` and the pool file `notices` holds `notice: quote-not-found: <ref> <time>`
  - R114-09: Given no reviewer log, when `approve` succeeds, then stdout holds no `notice:` line
  - R60-53: Given text that still fails the STE check at `--rewrites 3`, then `## Notices` lists `notice: ste-check-failed: 1 sentences`
  - R114-10: Given `.github/skills/skill-review/SKILL.md`, then it holds no `Show every \`notice:\` line` and holds `No \`notice:\` line prints during a run.`
  - R102-08: Given SKILL.md section 2, then its list of printed lines to show names `No <Harness> Conversation Log for this Project Repo.` and not notices
  - Q-quiet-run-01: Given a full run (pool, review-input, lock, recheck, recheck-lock, observation-review, approve) with no Claude Code log, an unrecorded install, an unknown Record Type, a secret, and a quote not found, then no stdout line of any command starts with `notice:` and one line is the missing-log line
- **Acceptance tests:** `tests/skill-review/p14-s04.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/pool.mjs`; edit `.github/tools/skill-review/src/search.mjs`; edit `.github/tools/skill-review/src/lock.mjs`; edit `.github/tools/skill-review/src/recheck.mjs`; edit `.github/tools/skill-review/src/approve.mjs`; edit `.github/tools/skill-review/src/ste.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/skills/skill-review/SKILL.md`
- **Patterns:** `.github/tools/skill-review/src/pool.mjs:90 - notices`; `.github/tools/skill-review/src/search.mjs:274 - search-show lines`; `.github/tools/skill-review/src/ste.mjs:122 - steNotice`
- **Decisions:**
  - `buildPools` returns `{notices, missing, pools}`: `missing` holds `No <Harness> Conversation Log for this Project Repo.` per Harness, `Copilot CLI` first; `notices` keeps unrecorded-install and no-conversation-log, and loses unknown-record entirely.
  - `pool` prints `missing`, then its lists; it writes `notices` to the pool file as now. `search-input` keeps `notices` and `missing` in `meta.json` and prints neither; `search-show` prints `missing` first, writes `notices` plus its quote-not-found lines to the pool file, and prints no notice.
  - `lock`, `recheck-lock`, and `approve` print no notice; `locked-report.json` and `locked-recheck.json` keep theirs.
  - `observation-review` prints no notice: `reviewLines(result, changes)` in `review.mjs` loses its `recheckNotices` parameter, so stdout's `Recheck` section lists only the Recheck answer lines; `review-draft.json` `notices` and the summary's `## Notices` keep the Recheck notices as now.
  - `steNotice(n)` returns `notice: ste-check-failed: ${n} sentences`.
  - SKILL.md line 21 becomes: `No \`notice:\` line prints during a run. Show every failure line exactly as printed. After a \`skill-review failed:\` line, stop.`; section 2's list of printed lines to show replaces notices with the `No <Harness> Conversation Log for this Project Repo.` line, and section 2 then holds no word `notice` in any case; line 76 says `adds the \`notice: ste-check-failed\` notice`.
- **Do not:** edit `tests/skill-review/**`; drop a notice from the pool file, locked files, or draft; change `setup-draft` (S05).
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R114-01 to R114-10, R60-53, R102-08, Q-quiet-run-01, and restores R65-07, R65-08, R65-10, R65-11, R65-13, R59-11, R64-12, R64-16, R64-21, R76-03, R76-04, R76-13, R76-19, R79-11, Q-quote-accuracy-01, R60-41, R60-42, R60-44, Q-ste-09, Q-ste-10, R75-32; 34 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S05 - Notices and the table in setup

- **Kind:** build
- **Goal:** the setup Observation Review ends with `## Notices` and then `## Unknown Record Types`, and an approved setup adds its pairs to the seen-types file.
- **Depends on:** S04
- **Tier:** junior - reuses S02 and S03 functions in the setup commands
- **Review:** required - runs git operations; overwrites files
- **Scenarios:** `setup-draft <setup folder>` then `setup-approve <setup folder>`
  - R78-50: Given no Claude Code log and an unrecorded install, then setup-draft stdout holds no `notice:` line before the `## Notices` heading, and the `## Notices` block lists both notices
  - R78-51: Given a Claude Code `bridge-session` record in the Project Repo's log and a `continued-in` record in another folder's log, then `## Unknown Record Types` follows `## Notices` and holds only the `bridge-session` row with `yes`, and the last line is `skill-review: setup draft: <file>`
  - R78-52: Given no notice and no `unknown` record, then setup-draft prints no `## Notices` heading, and `## Unknown Record Types` is followed by `None.`
  - R109-10: Given the R78-51 draft, when `setup-approve` runs, then `seen-record-types.json` holds `Claude Code` `bridge-session` and the commit holds `ledger.md`, `review-record.json`, and `seen-record-types.json`
  - R109-11: Given the R78-51 draft and no `setup-approve`, then no seen-types file exists (failure)
- **Acceptance tests:** `tests/skill-review/p14-s05.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/setup.mjs`
- **Patterns:** `.github/tools/skill-review/src/setup.mjs:121 - noticeLines`; `.github/tools/skill-review/src/setup.mjs:275 - setup-approve commit`
- **Decisions:**
  - `noticeLines` keeps unrecorded-install and no-conversation-log and drops unknown-record. setup-draft prints, just before `skill-review: setup draft: <file>`: `## Notices` and the notices when there is one, then `## Unknown Record Types` and `tableLines` of `scanLogs({projectRoot, env})` with `new` from `readSeenTypes`.
  - `setup-draft.json` gains top-level `unknownTypes` (the rows). `setup-approve` merges those pairs with `writeSeenTypes` (only this run's when the file was unreadable) before the Review Record, and commits the three paths.
- **Do not:** edit `tests/skill-review/**`; edit any file but `setup.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R78-50 to R78-52, R109-10, R109-11, and restores R65-12, R59-27, R78-23, R78-31; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S06 - What the reviewer sees: classes, interrupts, compactions, mode

- **Kind:** build
- **Goal:** `review-input`'s transcript drops `ignore`, `unknown`, and unreadable records and compaction summaries, and shows one fixed line for each interrupt, compaction, and Copilot CLI mode change.
- **Depends on:** S02
- **Tier:** junior - per-record renderers following the existing switch
- **Review:** required - test literal in product code
- **Scenarios:** `review-input incubate <copilot|claude> <ID>`, reading `transcript.md`; a line is `[<n>] <HH:mm:ss> <text>`
  - R108-05: Given one record each of the 5 R108 `ignore` types and one `hook.start`, then `transcript.md` has no line for them
  - R75-34: Given a `bridge-session` record and a line `{not json`, then `transcript.md` has no line for either and no `other:` line
  - R111-01: Given a Copilot CLI `abort` with `data.reason` `user_initiated` at 10:02:03, then the transcript holds `10:02:03 Developer interrupt: the agent's turn ended early.`
  - R111-02: Given a Claude Code user record whose text is `[Request interrupted by user for tool use]`, then the transcript holds the interrupt line once and no line holding `Request interrupted`
  - R111-03: Given a Copilot CLI `abort` with reason `timeout`, then the transcript holds `Turn ended early: timeout.`
  - R112-01: Given a Claude Code `system` record with subtype `compact_boundary` followed by a `user` record with `isCompactSummary: true` of 1,800 words, then the transcript holds `Compaction: earlier records left the agent's context here; later re-reads are expected.` and no word of the summary
  - R112-02: Given a Copilot CLI `session.compaction_complete` whose `data.summaryContent` holds `ZEBRA-SUMMARY`, then the transcript holds the `Compaction:` line and not `ZEBRA-SUMMARY`
  - R112-03: Given a `session.compaction_start` with no complete, then the transcript has no line for it
  - R113-01: Given a `session.mode_changed` with `previousMode` `interactive` and `newMode` `autopilot`, then the transcript holds `Mode changed: interactive -> autopilot.`
- **Acceptance tests:** `tests/skill-review/p14-s06.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/transcript.mjs`
- **Patterns:** `.github/tools/skill-review/src/transcript.mjs:89 - copilotLines switch`; `.github/tools/skill-review/src/transcript.mjs:45 - claudeLines`
- **Decisions:**
  - `transcriptLines` returns `[]` for a null record and for any record whose `recordClass` is `ignore` or `unknown`; no `other:` line is ever returned.
  - Copilot CLI: `abort` -> `Developer interrupt: the agent's turn ended early.` when `data.reason` is `user_initiated`, else `Turn ended early: <data.reason or unknown>.`; `session.compaction_complete` -> the `Compaction:` line; `session.compaction_start` -> `[]`; `session.mode_changed` -> `Mode changed: <previousMode> -> <newMode>.` (`unknown` for a missing value).
  - Claude Code: a `user` record holding `[Request interrupted by user]` or `[Request interrupted by user for tool use]` as its string content, a text item, or a `tool_result` content gives one interrupt line and no other line; a `system` record with subtype `compact_boundary` gives the `Compaction:` line; any other `system` record gives `[]`; a `user` record with `isCompactSummary: true` gives `[]`. A `user` or `assistant` record with nothing to render gives `[]`.
- **Do not:** edit `tests/skill-review/**`; edit any file but `transcript.mjs`; render a form answer (S07).
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R108-05, R75-34, R111-01 to R111-03, R112-01 to R112-03, R113-01; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S07 - Developer form answers

- **Kind:** build
- **Goal:** each form answer is one Developer line per question in the reviewer's input, is quotable, and sets the correction signal when it reads as a correction.
- **Depends on:** S06
- **Tier:** senior - reads nested, untrusted answer shapes of two Harnesses
- **Review:** required - test literal in product code
- **Scenarios:** `review-input` (transcript), `pool incubate` (Triage `Why:` and opening request), `lock` (quote lookup)
  - R110-01: Given a Copilot CLI `human_response.recorded` whose `data.response.content` is `No, keep the old plan`, then the transcript holds `Developer form answer: No, keep the old plan` and the Triage entry's `Why:` line is `The Developer corrected the assistant during this work.`
  - R110-02: Given a Claude Code `AskUserQuestion` with header `Plan` answered `No, keep the old plan`, then the transcript holds `Developer form answer (Plan): No, keep the old plan` once, no `tool-result:` line for it, and the correction `Why:` line
  - R110-03: Given one `AskUserQuestion` with 2 questions answered `Opus` and `Yes`, then the transcript holds 2 form-answer lines in question order with the same time
  - R110-04: Given a Copilot CLI answer content `{"decision":"approve"}`, then the transcript holds `Developer form answer: {"decision":"approve"}` and no correction signal is set
  - R110-05: Given a use whose first Developer line is a form answer and whose first typed message, `Add the timer`, comes later, then the Pool entry's opening request is `Add the timer`
  - R110-06: Given a Copilot CLI `human_response.recorded` with `data.response.action` `decline`, then no form-answer line shows and the `ask_user` tool result shows as a `tool-result:` line
  - R110-07: Given a Claude Code answer `B` with note `No, wrong file`, then the line ends `B (note: No, wrong file)` and the correction signal is set
  - R110-08: Given a Copilot CLI answer content `{"no":"approve"}`, then no correction signal is set
  - R110-09: Given a Copilot CLI `ask_user` tool result repeating an answered form, then the transcript has no `tool-result:` line for that `toolCallId`
  - R110-10: Given W1 quoting `keep the old plan` at the answer's time, when `lock` runs, then `locked-report.json` `notices` holds no `quote-not-found`
- **Acceptance tests:** `tests/skill-review/p14-s07.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/transcript.mjs`; edit `.github/tools/skill-review/src/records.mjs`; edit `.github/tools/skill-review/src/entries.mjs`
- **Patterns:** `.github/tools/skill-review/src/records.mjs:75 - classify`; `.github/tools/skill-review/src/entries.mjs:181 - correction`; `.github/tools/skill-review/src/transcript.mjs:55 - tool_result items`
- **Decisions:**
  - Copilot CLI: a `human_response.recorded` with no `data.response.action` gives one line `Developer form answer: <answer>`; `<answer>` is `data.response.content` when it is a string, else its `JSON.stringify` (compact). A form with `action` gives no line. A `tool.execution_complete` whose `data.toolCallId` equals an answered `human_response.recorded` `data.toolCallId` in the same file gives no line.
  - Claude Code: a `user` record whose top-level `toolUseResult.answers` is an object gives, for each `toolUseResult.questions[i]` in order, `Developer form answer (<header>): <answer>` (`Developer form answer: <answer>` when `header` is not a non-empty string), where `<answer>` is `answers[questions[i].question]`, else the i-th value of `Object.values(answers)`, as text or compact JSON; ` (note: <n>)` follows when `annotations[questions[i].question].notes` is a non-empty string. That record's `tool_result` gives no line. Without `answers`, the record renders as now.
  - `classify` returns role `form-answer` with `text` = the answer and note text values joined by `\n` (string values only, depth-first, never keys); `entries.mjs` tests `CORRECTION` on each of those lines. A form answer is never `openingRequest`.
- **Do not:** edit `tests/skill-review/**`; change how typed messages are found; show an answer twice.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R110-01 to R110-10; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S08 - Interrupts and compaction summaries in Triage

- **Kind:** build
- **Goal:** a Developer interrupt sets the correction signal, and neither an interrupt nor a compaction summary is ever an opening request or a correction.
- **Depends on:** S07
- **Tier:** junior - two pinned checks in existing Triage code
- **Review:** required - test literal in product code
- **Scenarios:** `pool incubate --out <file>`, reading the Triage entry
  - R111-04: Given a Copilot CLI `abort` with reason `user_initiated` inside the use, then the entry's `Why:` line is `The Developer corrected the assistant during this work.`
  - R111-05: Given a Claude Code `[Request interrupted by user]` user record inside the use, then the same `Why:` line shows
  - R111-06: Given a Copilot CLI `abort` with reason `timeout` and no other signal, then the `Why:` line is not the correction reason
  - R111-07: Given a use whose first user record is `[Request interrupted by user]` and whose next typed message is `Add the timer`, then the opening request is `Add the timer`
  - R112-04: Given a `user` record with `isCompactSummary: true` whose text starts `No changes were made`, first in the use, then the opening request is the next typed message and no correction signal is set
- **Acceptance tests:** `tests/skill-review/p14-s08.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/entries.mjs`; edit `.github/tools/skill-review/src/records.mjs`
- **Patterns:** `.github/tools/skill-review/src/entries.mjs:88 - isTypedClaudeUser`; `.github/tools/skill-review/src/entries.mjs:181 - correction`
- **Decisions:**
  - `classify` gives role `interrupt` for a Copilot CLI `abort` with reason `user_initiated` and for a Claude Code `user` record holding either interrupt text (S06 rule); `entries.mjs` sets `correction` on role `interrupt`.
  - `isTypedClaudeUser` is false for an interrupt record and for `isCompactSummary: true`; neither is tested against `CORRECTION`.
- **Do not:** edit `tests/skill-review/**`; change any other Triage signal.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R111-04 to R111-07, R112-04; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S09 - Active mode on Copilot CLI Ran on pairs

- **Kind:** build
- **Goal:** each Copilot CLI `Ran on:` pair shows the quote's active mode, the Review Record keeps it, and the view and `/fix-cause` show none.
- **Depends on:** S06, S12
- **Tier:** junior - extends `quotePair` following its pattern
- **Review:** required - changes a persisted format
- **Scenarios:** `observation-review --pool`, `approve`
  - R113-02: Given `session.mode_changed` `interactive -> autopilot` at 09:30:00 and W1 quoting a main reply at 09:31:10 on `opus-5.5/high`, then W1 shows `Ran on: main opus-5.5/high (autopilot)`, and the approved Review Record's W1 `ranOn` holds `main opus-5.5/high (autopilot)`
  - R113-03: Given no mode change, then W1 shows `Ran on: main opus-5.5/high (interactive)`
  - R113-04: Given only `autopilot -> interactive` at 11:00:00 and W2 quoting a record at 10:45:00, then W2's pair ends `(autopilot)`
  - R113-05: Given a Claude Code Conversation, then W1's `Ran on:` line holds no `(`
  - R104-10: Given W1 quoting two main replies on `opus-5.5/high`, one before and one after a change to `autopilot`, then W1 shows `Ran on: main opus-5.5/high (interactive); main opus-5.5/high (autopilot)`
  - R104-11: Given a Copilot CLI quote not found, then its pair is `unknown`
  - R106-08: Given the approved record of R113-02, then `ledger.md` holds no `(autopilot)` and no `(interactive)`
- **Acceptance tests:** `tests/skill-review/p14-s09.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/models.mjs`
- **Patterns:** `.github/tools/skill-review/src/models.mjs:156 - quotePair`; `.github/tools/skill-review/src/models.mjs:178 - ranOnLine`
- **Decisions:** `activeMode(file, line)` returns the `data.newMode` of the last `session.mode_changed` before `line` in that file, else the `data.previousMode` of the first one after, else `interactive`; a mode value must pass `part()`, else `unknown`. `quotePair` appends ` (<mode>)` for a Copilot CLI quote that was found; repeat removal compares the whole pair with its mode.
- **Do not:** edit `tests/skill-review/**`; edit any file but `models.mjs`; add the mode to the `Models:` line or the deep mark.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R113-02 to R113-05, R104-10, R104-11, R106-08, and restores R104-09, R76-25, R77-18; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S10 - The autopilot rule for the reviewer

- **Kind:** build
- **Goal:** when the Conversation ran in `autopilot`, the reviewer's input folder holds the R113 rule, and the reviewer agent reads it.
- **Depends on:** S09
- **Tier:** junior - one conditional file write and one agent sentence
- **Review:** none
- **Scenarios:** `review-input incubate copilot <ID>`
  - R113-06: Given a `session.mode_changed` to `autopilot`, then the input folder holds `mode-rules.md` whose only line is ``In `autopilot` mode, not stopping to ask the Developer is not a rule break by itself.``
  - R113-07: Given no mode change, then no `mode-rules.md` exists
  - R113-08: Given only an `autopilot -> interactive` change, then `mode-rules.md` exists
  - R113-09: Given a Claude Code Conversation, then no `mode-rules.md` exists
  - R113-10: Given `.github/agents/skill-reviewer.agent.md`, then it holds ``When the input folder holds `mode-rules.md`, read it and apply it.``
- **Acceptance tests:** `tests/skill-review/p14-s10.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/review-input.mjs`; edit `.github/agents/skill-reviewer.agent.md`
- **Patterns:** `.github/tools/skill-review/src/review-input.mjs:194 - input files written`; `.github/agents/skill-reviewer.agent.md:23 - input file list`
- **Decisions:** a Copilot CLI Conversation ran in `autopilot` when any main or subagent record's `activeMode` (S09) is `autopilot`. Add the R113-10 sentence after the input file list line that names `impact-rules.md`.
- **Do not:** edit `tests/skill-review/**`; name a mode anywhere else in the reviewer's input.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R113-06 to R113-10; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S11 - approve prints no missing reviewer log notice

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the locked R75-32 expects `approve` to print no `notice:` line, as R114 requires, and keeps every other assert.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to an engineer agent
- **Review:** none
- **Restores:** R75-32 (by S04); finding: S04 stop - R75-32 expects `approve` to print `notice: reviewer-log-missing`, against R114, and S01 did not rewrite it
- **Acceptance tests:** `tests/skill-review/p11-s08.test.mjs`
- **Files:** none
- **Decisions:** in R75-32, `assert.ok(lines.includes(MISSING_LOG), ...)` becomes `assert.ok(!lines.some((l) => l.startsWith('notice:')), ...)` with the same message; the draft and written-summary `noticeCount` asserts stay, so the notice still reaches `## Notices`.
- **Do not:** change a test title, a fixture record, or any other assert; add tests.

## S12 - Copilot CLI Ran on pairs in locked tests carry the mode

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** locked asserts on a found Copilot CLI quote's `Ran on:` pair expect the R113 ` (interactive)` suffix, and nothing else changes.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to an engineer agent
- **Review:** none
- **Restores:** R104-09, R76-25, R77-18 (by S09); finding: S09 stop - these expect a found Copilot CLI pair with no mode change to show no mode, against R113 and spec line 638; a probe that adds ` (interactive)` to every found Copilot CLI pair fails only these three locked tests outside the S01 and P14 lists
- **Acceptance tests:** `tests/skill-review/p13-s05.test.mjs`, `tests/skill-review/p10-s06.test.mjs`
- **Files:** none
- **Decisions:** R104-09 expects `- Ran on: junior-engineer haiku-5.5/low (interactive)`; R76-25 and R77-18 expect `  - Ran on: main unknown/unknown (interactive)`. The fixtures hold no `session.mode_changed`, so the mode is `interactive`.
- **Do not:** change a test title, a fixture record, or any other assert; add tests.

## S13 - Escape a Record Type in the table row

- **Kind:** fix
- **Goal:** a log-supplied Record Type cannot break the `## Unknown Record Types` table or add lines or headings to the draft, the Executive Summary, or setup's printed output.
- **Depends on:** none
- **Tier:** junior - one display function, exact rewrite rules
- **Review:** required - trust boundary on log-supplied text
- **Restores:** review - `tableLines` writes `rec.type` into a markdown row unescaped (`record-types.mjs:117`); a type holding a newline, `|`, or a backtick adds lines, a heading, or columns
- **Acceptance tests:** `tests/skill-review/p14-s02.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/record-types.mjs`
- **Patterns:** `.github/tools/skill-review/src/record-types.mjs:117 - tableLines row`
- **Decisions:** in `tableLines` only, show a Record Type (not `(unreadable)`) as `` `<shown>` `` where `shown` is the type with every run of control characters (`\u0000-\u001f`, `\u007f`, ` `, ` `) replaced by one space, each `|` written `\|`, each backtick written `'`, and any text past the first 80 characters replaced by `...`. The row key, `unknown-types.json`, the seen-types file, and the sort stay on the raw type. Normal types (`[A-Za-z0-9._:-]`) show exactly as before.
- **Do not:** edit `tests/skill-review/**`; edit any file but `record-types.mjs`; change `scanLogs` or the stored type.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/skill-review/*.test.mjs"` exits 0 and a probe row for the type `a|b` + newline + `## Notices` prints on one line with `\|` and no heading; 717 tests pass
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.
