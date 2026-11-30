# P10 - Records, commit, skill wiring, flag-review retirement

- **Outcome:** `/skill-review <skill>` runs end to end. At the Observation Review the Developer sees the draft Executive Summary with its spend. `approve all` writes the Executive Summary, the Review Record, and `ledger.md` to the Home Repo, marks the Conversation `deep`, and commits only those files. The flag-review commands and their tests are gone.
- **Covers:** R52, R54, R55, R57 (view), R58 (summary lines), R59 (view and notices), R60, R61, R63, R64, R65 (summary notices), R66 (unchanged; its P05 test stays), R67, R75 (Spend), R76 (skill step), R77 (draft, approval write), R83 (view), Q-ste, Q-privacy, Q-cost-visibility, Q-offline; R56, Q-recall, and Q-false-alarms are under Not expressible
- **Invariants:**
  - ES modules (`.mjs`), Node built-ins only, no dependencies, no network modules and no `fetch`.
  - Code in `.github/tools/skill-review/src/`; `cli.mjs` `main(argv, env, cwd)` returns `{lines, code}`. A failure is one stdout line `skill-review failed: <category>: <detail>`, exit 1. A bad model-written file is `skill-review: review-invalid: <where>: <problem>`, exit 1. A failed command writes no file.
  - Only `approve` and `record-install` write the Home Repo. `observation-review` writes only inside the input folder. Nothing writes the Project Repo.
  - Do not change `apply.mjs`, `ledger.mjs`, `summary.mjs`, `observations.mjs`, `lifecycle.mjs`, `record.mjs`, or the `apply-*`, `undo*`, and `mark-changed` behavior. P12 removes them.
  - Times come from `SKILL_REVIEW_NOW` when set. Tests pass `TZ=UTC`.
  - Tests read stable markers only: stdout lines, exit codes, files in the input folder and Home Repo, `git` output, and skill file text.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/skill-review/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R60-30]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R29-01] Glossary defines the 13 added terms with Slice and Card separate` - owner outside this plan (Glossary term cap; see plan Carry-forward)
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (home-repo-workflow fixture and Glossary `Retired by` links)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (home-repo-workflow R47 vs the `pwf` rename in `a760c8f`)
- **Not expressible:**
  - R56, the R75 examples for S5 and S1, Q-recall, and Q-false-alarms need a real reviewer run on real Conversations, judged by the Developer. They run after P10 and before P11 setup marks S1-S6 `deep`.
  - R52 (asking which skill and which entry), R76 (the same reviewer answers), R77 (the on-screen Checkpoint and follow-up answers), and R75 (the reviewer receives nothing else) are `skill-review` skill steps. S14 tests them by markers.
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/**/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs" > <tap file>`, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <tap file> --phase-file .workflow/plans/skill-review/phase-10.md <scenario IDs of S02-S15>`
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Retire the flag-review tests

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** no locked test expects the `prepare`, `slice`, `finish`, or `commit` commands, or the old flag-review skill text.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to `coder`
- **Review:** none
- **Restores:** the P01-P05 scenarios in the deleted files, plus R59-07 and the old Q-offline; finding: P10 retires the flag-review design (R52-R67 redesign)
- **Acceptance tests:** `tests/skill-review/p01-s01.test.mjs`, `tests/skill-review/p01-s02.test.mjs`, `tests/skill-review/p01-s03.test.mjs`, `tests/skill-review/p01-s04.test.mjs`, `tests/skill-review/p02-s01.test.mjs`, `tests/skill-review/p02-s02.test.mjs`, `tests/skill-review/p02-s03.test.mjs`, `tests/skill-review/p03-s01.test.mjs`, `tests/skill-review/p03-s02.test.mjs`, `tests/skill-review/p03-s03.test.mjs`, `tests/skill-review/p03-s04.test.mjs`, `tests/skill-review/p03-s05.test.mjs`, `tests/skill-review/p03-s06.test.mjs`, `tests/skill-review/p04-s02.test.mjs`, `tests/skill-review/p04-s03.test.mjs`, `tests/skill-review/p04-s04.test.mjs`, `tests/skill-review/p04-s05.test.mjs`, `tests/skill-review/p04-s06.test.mjs`, `tests/skill-review/p04-s07.test.mjs`, `tests/skill-review/p04-s08.test.mjs`, `tests/skill-review/p05-s01.test.mjs`, `tests/skill-review/p05-s02.test.mjs`, `tests/skill-review/p05-s03.test.mjs`, `tests/skill-review/p05-s04.test.mjs`, `tests/skill-review/p05-s05.test.mjs`, `tests/skill-review/p05-s06.test.mjs`, `tests/skill-review/p05-s07.test.mjs`, `tests/skill-review/p05-s10.test.mjs`
- **Files:** none
- **Decisions:**
  - Delete every listed file except `p03-s04.test.mjs` and `p04-s08.test.mjs`.
  - `p03-s04.test.mjs`: delete only the `[R59-07]` test and helpers only it used. R59-01 to R59-06 stay unchanged.
  - `p04-s08.test.mjs`: delete only the `[Q-offline]` test and helpers only it used. `[R63-05]` stays unchanged. S15 adds the new offline scenario.
- **Do not:** change any remaining assert or test title.

## S16 - Older rejection tests allow the new drafts to be removed

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the P09 tests of a rejected review expect the input folder unchanged apart from the three draft files a failed run removes.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to `coder`
- **Review:** none
- **Restores:** R58-44, R77-09, R55-50, R83-19, R83-20; finding: S05 removes `summary-draft.md` (and S08 `ledger-draft.md`) before any check, so a failed run no longer leaves the drafts of an earlier run
- **Acceptance tests:** `tests/skill-review/p09-s10.test.mjs`, `tests/skill-review/p09-s14.test.mjs`
- **Files:** none
- **Decisions:**
  - In each file, the `snapshot` helper leaves out `review-draft.json`, `summary-draft.md`, and `ledger-draft.md`. It left out only `review-draft.json`.
  - No assert, test title, or other line changes.
- **Do not:** edit any other file.

## S17 - The privacy test expects the current dismissed line

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the S09 test of a dismissed Cause expects the view line card S08 and its tests define.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to `coder`
- **Review:** none
- **Restores:** Q-privacy-05; finding: the test expects `Dismissed: model habit (<name>)`, which the S08 view layout replaced with the state line
- **Acceptance tests:** `tests/skill-review/p10-s09.test.mjs`
- **Files:** none
- **Decisions:**
  - The view assert of `[Q-privacy-05]` expects `State: dismissed (model habit, <name>)`.
  - No other line changes.
- **Do not:** edit any other file.

## S02 - Retire the flag-review commands

- **Kind:** build
- **Goal:** the CLI no longer has `prepare`, `slice`, `finish`, or `commit`.
- **Depends on:** S01
- **Tier:** delegate - deletes listed modules and one dispatch branch
- **Review:** required - changes a public interface
- **Scenarios:** fixture: `<home>` and `<proj>` temp git repos, `WORKFLOW_HOME=<home>`
  - R52-36: Given `skill-review prepare --out <file>`, then stdout is exactly `skill-review failed: usage: skill-review <command>`, exit 1, `<file>` does not exist, and `git status --porcelain` of both repos is empty (failure)
  - R52-37: Given `slice a b 1`, `finish a b`, and `commit a`, then each prints the same line and exits 1 (failure)
  - R52-38: Given no command and the command `frobnicate`, then each prints the same line and exits 1 (failure)
- **Acceptance tests:** `tests/skill-review/p10-s02.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/cli.mjs`; delete `.github/tools/skill-review/src/finish.mjs`; delete `.github/tools/skill-review/src/slice.mjs`; delete `.github/tools/skill-review/src/commit.mjs`; delete `.github/tools/skill-review/src/signals.mjs`; delete `.github/tools/skill-review/src/tokens.mjs`; delete `.github/tools/skill-review/src/ste.mjs`
- **Patterns:** `.github/tools/skill-review/src/cli.mjs:50 - command dispatch`
- **Decisions:**
  - Every command that stays keeps its dispatch line: `pool`, `pick`, `review-input`, `lock`, `recheck`, `recheck-lock`, `observation-review`, `record-install`, `mark-changed`, `apply-list`, `apply-check`, `apply-finish`, `undo-check`, `undo`.
  - Any other first argument returns the single usage line. Remove the inline `prepare` code and the imports only it used.
  - `cli.mjs` keeps `export { knownSkills }`.
  - `handoffs.mjs` and `privacy.mjs` stay unchanged; S09 and S12 use them.
- **Do not:** edit `tests/skill-review/**`; edit any module the header protects.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R52-36 to R52-38; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S03 - Mask secrets in all reviewer text

- **Kind:** build
- **Goal:** the locked report and the locked Recheck hold no secret in any field, and masking the same text twice changes nothing.
- **Depends on:** S01
- **Tier:** delegate - one function and two call sites, all fields listed
- **Review:** required - handles secrets; test literal in product code
- **Scenarios:** fixture: an input folder as the `lock` and `recheck-lock` tests build it; `<K>` is `token=abcd1234efgh5678`
  - R64-17: Given a report whose `behavior`, outcome `outcome` and `reason`, `rule.rule`, cause `step` and `sentence`, `change`, `wentWell[0].text`, `notChecked[0]`, and `verdict` each hold `<K>`, when `lock` runs, then `locked-report.md` and `locked-report.json` hold no `abcd1234efgh5678` and hold `token=[secret removed]`
  - R64-18: Given a `seen` Recheck answer whose outcome `outcome` and `reason` hold `<K>`, when `recheck-lock` runs, then `locked-recheck.json` holds no `abcd1234efgh5678`
  - R64-19: Given a `behavior` that already reads `Set token=[secret removed] first.`, when `lock` runs, then the locked file holds exactly that sentence (boundary)
  - R64-25: Given a `behavior` holding `token=[secret removed]zzz999secret`, when `lock` runs, then the locked files do not hold `zzz999secret` (failure)
- **Acceptance tests:** `tests/skill-review/p10-s03.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/secrets.mjs`; edit `.github/tools/skill-review/src/lock.mjs`; edit `.github/tools/skill-review/src/recheck.mjs`
- **Patterns:** `.github/tools/skill-review/src/lock.mjs:90 - quoteText masking`
- **Decisions:**
  - `maskSecrets` is idempotent: a value that is exactly `[secret removed]`, followed by the end, whitespace, a quote, or `.`, `,`, `;`, is left unchanged and not counted. Anything else after the mark is masked with it.
  - `lock` masks every free-text string it writes: behavior, outcomes, rule file and rule, Extra spend text, cause part, step, and sentence, area, change, wentWell text, notChecked, verdict text. Quote times and Handoff fields are unchanged.
  - The `notice: secret-removed: <n> quotes` line keeps counting masked quotes only.
  - `recheck-lock` masks the outcome `outcome` and `reason`.
- **Do not:** edit `tests/skill-review/**`; change any other output.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R64-17 to R64-19, R64-25; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S04 - The pool file records the pick and the notices

- **Kind:** build
- **Goal:** the pool file holds the run's notices and, after a pick, which Conversation was picked and from which list.
- **Depends on:** S01
- **Tier:** delegate - two small additions to existing commands
- **Review:** required - test literal in product code
- **Scenarios:** fixture as the `pool` and `pick` tests: a Pool of 4 or more Conversations, `--pool` and `--out` name the same file
  - R60-27: Given `pick incubate 2 --pool <file>`, then the file holds `picked: {harness, id, from: "triage 2"}` for entry 2, and its `skill`, `entries`, and `pool` are unchanged
  - R60-28: Given answer `5`, then `picked.from` is `tokens 5`
  - R60-29: Given answer `r` with `SKILL_REVIEW_RANDOM=0`, then `picked.from` is `random` and `picked.id` is the printed ID
  - R52-39: Given answer `none`, then the file bytes are unchanged (failure)
  - R65-10: Given a Conversation Log with an unknown record, when `pool incubate` runs, then the file's `notices` array equals the printed lines that start with `notice: `
- **Acceptance tests:** `tests/skill-review/p10-s04.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/pool.mjs`; edit `.github/tools/skill-review/src/pick.mjs`
- **Patterns:** `.github/tools/skill-review/src/pool.mjs:133 - pool command and pool file write`; `.github/tools/skill-review/src/pick.mjs:36 - pick checks`
- **Decisions:**
  - Pool file: `{skill, entries, pool, notices}`.
  - `pick` rewrites the pool file (2-space JSON, trailing newline) only for a successful pick. Numbers 1 to 3 give `triage <n>`; 4 to 6 give `tokens <n>`; `r` gives `random`.
  - Stdout of both commands is unchanged.
- **Do not:** edit `tests/skill-review/**`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R60-27 to R60-29, R52-39, R65-10; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S05 - Draft Executive Summary: header and locked sections

- **Kind:** build
- **Goal:** `observation-review` writes `summary-draft.md` with the R60 header and the four locked sections word for word.
- **Depends on:** S03, S04, S16
- **Tier:** main - creates the Executive Summary module S06 to S11 build on
- **Review:** required - creates a persisted format; no mutation gate
- **Scenarios:** fixture `<F>`: `<home>` with a `format: 2` record, `<proj>` folder `Sched`, an input folder locked by `lock` for Copilot Conversation `conv-1` (skill `incubate`, start `2026-11-29T09:14:00Z`, skillVersion `c1c1c1c`, log with a typed `please keep the old layout` and an `incubate` skill start), empty `recheck-questions.json`, matches; `SKILL_REVIEW_NOW=2026-11-30T14:05:00Z`
  - R60-30: Given `<F>`, a pool file picked `triage 2`, manifest version `1a2b3c4`, and an install `{version: "1a2b3c4", source: "fedcba9"}`, when `observation-review <dir> --pool <file>` runs, then `summary-draft.md` starts with the 8 header lines in Decisions
  - R60-31: Given no manifest, then `Workflow version: unknown (source unknown)`; given a version with no install record, then `Workflow version: 1a2b3c4 (source unknown)`
  - R60-32: Given `skillVersion: null`, then `Skill version: unknown`
  - R60-33: Given a High W1 and `changes.json` raising its outcome to Critical, then the draft holds the whole `locked-report.md` text unchanged after the header, with `W1 - High`
  - R64-20: Given an opening request of 40 words holding `password=hunter2hunter2`, then the header quote shows `password=[secret removed]`, 25 words, and `...`
  - R77-15: Given no `--pool`, then the command exits 0 and the draft holds `Picked from: unknown`
  - R77-16: Given a pool file whose `picked` names another Conversation, then `skill-review: review-invalid: pool: no pick for this Conversation`, exit 1, and no `summary-draft.md` or `review-draft.json` (failure)
  - R52-40: Given the log file deleted, then `skill-review failed: log-missing: Copilot CLI conv-1`, exit 1, no draft files (failure)
  - R77-17: Given `<F>`, then the last stdout line is `skill-review: draft Executive Summary: <dir>/summary-draft.md` (native path) and every `<home>` file is unchanged
- **Acceptance tests:** `tests/skill-review/p10-s05.test.mjs`
- **Files:** create `.github/tools/skill-review/src/executive-summary.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/entries.mjs`
- **Patterns:** `.github/tools/skill-review/src/review.mjs:110 - command checks and input reads`; `.github/tools/skill-review/src/entries.mjs:94 - openingRequest`
- **Decisions:**
  - Header, exactly: `# Skill Review - incubate - Sched - 2026-11-30 14:05`, blank, `Conversation: Copilot CLI conv-1, started 2026-11-29 09:14, opening request "please keep the old layout"`, `Picked from: triage 2`, `Skill version: c1c1c1c`, `Workflow version: 1a2b3c4 (source fedcba9)`, `Spend: unknown`, then a blank line and `locked-report.md` verbatim. S07 replaces `Spend: unknown`.
  - Folder name = `basename(meta.projectRoot)`; times are local `YYYY-MM-DD HH:mm` (`localTime`).
  - Opening request: export `openingRequest`; build `{harness, id, lines}` from `meta.logFiles[0]`, take the first `segmentUses` use of `meta.skill`, pass through `quote()`. No such use: empty quote.
  - Workflow version: `version` in `<home>/.git/personal-workflow/manifest.json`, a string other than `none`, else `unknown`. Source: `source` of the last `record.installs` entry with that version, else `unknown`.
  - `--pool`: JSON file whose `picked.harness` and `picked.id` equal `meta.harness` and `meta.conversation`; `pickedFrom` = `picked.from`. A missing file, bad JSON, or no `picked` gets the same `no pick for this Conversation` line.
  - Check order after the existing input checks: the pool file, then `meta.logFiles[0]` readable (else `log-missing`).
  - Delete old `review-draft.json` and `summary-draft.md` before any check. All other P09 output is unchanged.
- **Do not:** edit `tests/skill-review/**`; write outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R60-30 to R60-33, R64-20, R77-15 to R77-17, R52-40; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S06 - Draft Executive Summary: Recheck, record changes, notices

- **Kind:** build
- **Goal:** the draft adds `## Recheck`, `## Review Record changes`, and `## Notices`, and a moved or rejected Recheck Observation shows what the answer now does.
- **Depends on:** S05
- **Tier:** delegate - renders values `reviewRecord` already returns, formats listed
- **Review:** required - changes a persisted format; test literal in product code
- **Scenarios:** fixture `<F>` of S05 plus Recheck files made by `recheck` and `recheck-lock`
  - R76-25: Given C10 `seen` with a quote and C12 `no`, then `## Recheck` holds `- C10 <part> <step>: seen. Quote <HH:mm:ss>: "<text>"` and `- C12 <part> <step>: no`
  - R76-26: Given no Cause asked, then `## Recheck` holds `None.` (boundary)
  - R60-34: Given one High W1 matched new, then the sections follow `## Verdict` in the order `## Recheck`, `## Review Record changes`, and the last holds `- Observation O01 High: C01`, `- Cause C01 new -> watching, High, 1 Observations, 0 chances`, `- Deep mark: Copilot CLI:conv-1 deep for incubate`
  - R58-50: Given changed C03 installed before the start and answered `seen`, then `- Cause C03 changed -> unchanged -> confirmed, <Impact>, <n> Observations, 0 chances`
  - R60-35: Given changed C04 with 2 Observations, confidence 70, 1 chance, answered `no`, then its line reads `- Cause C04 changed -> improved, Medium, 2 Observations, 2 chances (offered at 70%)`
  - R60-36: Given `changes.json` lowering W1's outcome High to Medium, then `- Developer: W1 outcome 1 Impact High -> Medium`
  - R77-18: Given the Developer moves the C10 Recheck Observation `W2` to C12, then stdout holds `- C10: seen -> W2, moved to C12` and the summary line reads `: seen, moved to C12. Quote ...`
  - R77-19: Given the Developer rejects that `W2`, then stdout holds `- C10: seen -> W2, rejected`, the summary line reads `: seen, rejected. Quote ...`, and `- Developer: W2 rejected by the Developer` is listed
  - R55-60: Given a Handoff in `meta.json`, then `- Handoff reviewed: brain-storm:<artifact>`
  - R59-23: Given a pool file whose notices hold `notice: unrecorded-install: 1a2b3c4`, then `## Notices` is last and holds that line
  - R65-11: Given an `unknown-record` pool notice, then `## Notices` lists it
  - R64-21: Given `secret-removed: 1 quotes` from both the lock and the Recheck lock, then `## Notices` holds one `notice: secret-removed: 2 quotes`
  - R60-37: Given no notice, then the draft has no `## Notices` heading (boundary)
- **Acceptance tests:** `tests/skill-review/p10-s06.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/executive-summary.mjs`; edit `.github/tools/skill-review/src/review.mjs`
- **Patterns:** `.github/tools/skill-review/src/review.mjs:97 - section and Recheck line rendering`
- **Decisions:**
  - Sections follow the locked text, each `## <name>`, blank, body, `None.` when empty (`## Notices` is omitted when empty).
  - Recheck line: `- <id> <part> <step>: <effective>[, moved to <ids>|, rejected][. Quote <time>: "<text>"]`; the quote shows only when effective is `seen` or `partial` and a quote exists. Part and step come from the record Cause.
  - Moved: the asked ID's reserved label is a proposal and none of its traces has that Cause ID; `<ids>` are its trace Cause IDs joined `, `. Rejected: `changes.observations.<label>.reject` is true. The screen line gets the same suffix.
  - Record changes order: Observations (`- Observation <O> <Impact>: <C ids>`, or `: Area: <a, b>` with no Cause); every touched Cause (`- Cause <id> <before> -> <steps joined " -> ">, <Impact|no Impact>, <n> Observations, <k> chances`, plus ` (offered at <n>%)` when steps include `improved` or `unchanged` and the last `fixes` entry has a confidence); each `result.changes` line as `- Developer: <line>`; `- Handoff reviewed: <id>`; `- Deep mark: <key> deep for <skill>`.
  - Notice lines are written bare, one per line, with no list marker.
  - Notices: pool-file notices, then locked notices, then Recheck notices; drop exact duplicates; merge all `secret-removed` lines into one with the summed count.
- **Do not:** edit `tests/skill-review/**`; change `review-draft.json` keys.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R76-25, R76-26, R60-34 to R60-37, R58-50, R77-18, R77-19, R55-60, R59-23, R65-11, R64-21; 13 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S07 - Spend of the reviewer

- **Kind:** build
- **Goal:** the draft's `Spend:` line sums the tokens and minutes of this run's `skill-reviewer`, in both Harnesses.
- **Depends on:** S06
- **Tier:** delegate - one new reader module with both log layouts pinned
- **Review:** required - parses untrusted Conversation Logs; test literal in product code
- **Scenarios:** fixture `<F>` of S05; "reviewer log" is a subagent log under `SKILL_REVIEW_CLAUDE_HOME` or `SKILL_REVIEW_COPILOT_HOME` whose start prompt names `<dir>`
  - R75-18: Given a Claude Code reviewer log with two records sharing one `message.id` (input 100, cache creation 20, cache read 30, output 50) and one record with another ID (10, 0, 0, 5) one minute apart, then `Spend: 215 tokens, 1 minutes`
  - R75-19: Given a second turn whose new prompt comes 10 minutes after the first turn, then both turns' tokens are summed and the wait before the prompt adds no minutes
  - R75-20: Given a Copilot CLI `task` call with `agent_type: "skill-reviewer"`, its `subagent.started`, and two `session.usage_record` with that `agentId` (1000+200, 300+40) over 3 minutes, then `Spend: 1540 tokens, 3 minutes`
  - R75-21: Given also a `coder` subagent naming `<dir>`, a reviewer naming another folder, and a reviewer older than `meta.createdAt`, then none of them is counted
  - R75-22: Given no reviewer log, then the draft holds `Spend: unknown` and `## Notices` holds `notice: reviewer-log-missing` (failure)
  - R75-23: Given `review-input` with `SKILL_REVIEW_NOW=2026-11-30T14:00:00Z`, then `meta.json` holds `createdAt: "2026-11-30T14:00:00.000Z"`
  - R75-26: Given a Claude Code reviewer log with one line that is not JSON and a 20-minute gap between two records of one turn, then the tokens are counted and the gap adds no minutes
  - R75-27: Given only a reviewer whose prompt names `<dir>-2`, then `Spend: unknown` (boundary)
  - Q-cost-visibility-01: Given a reviewer log, then the draft holds exactly one line starting `Spend: ` and it matches `Spend: <digits> tokens, <digits> minutes`
- **Acceptance tests:** `tests/skill-review/p10-s07.test.mjs`
- **Files:** create `.github/tools/skill-review/src/reviewer-spend.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/review-input.mjs`; edit `.github/tools/skill-review/src/executive-summary.mjs`
- **Patterns:** `.github/tools/skill-review/src/entries.mjs:48 - Claude usage fields and once-per-message.id sum`; `.github/tools/skill-review/src/review-input.mjs:150 - meta.json`
- **Decisions:**
  - `reviewerSpend(dir, meta, env)` returns `{tokens, minutes}` or `null`. Homes default to `~/.claude` and `~/.copilot`. Paths compare with `\` as `/`, ignoring case; a prompt holds `dir` only when the next character is not a letter, digit, `_`, or `-`. Unreadable files and bad JSON lines are skipped.
  - Claude Code: `<claudeHome>/projects/*/*/subagents/agent-*.jsonl` whose sibling `agent-*.meta.json` has `agentType: "skill-reviewer"` and whose first `user` record text holds `dir`. Tokens: input + cache_creation_input + cache_read_input + output, once per `message.id`. A prompt is a `user` record with no `tool_result` item.
  - Copilot CLI: in `<copilotHome>/session-state/*/events.jsonl`, a `tool.execution_start` with `data.toolName: "task"`, `data.arguments.agent_type: "skill-reviewer"`, and `data.arguments.prompt` holding `dir`; the `subagent.started` with the same `data.toolCallId` gives top-level `agentId`. Tokens: `data.usage.inputTokens + outputTokens` of `session.usage_record` with that `agentId`. A prompt is a `user.message` with that `agentId`.
  - Skip an agent whose first record time is before `meta.createdAt` (no skip when absent).
  - Minutes: per agent, sum each gap between consecutive records of that agent that is at most 15 minutes and does not end at a prompt; sum all agents; `Math.round`.
- **Do not:** edit `tests/skill-review/**`; write any log file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R75-18 to R75-23, R75-26, R75-27, Q-cost-visibility-01; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S08 - Draft Review Record view

- **Kind:** build
- **Goal:** `observation-review` writes `ledger-draft.md`, the R60 view of the would-be Review Record.
- **Depends on:** S05
- **Tier:** delegate - one pure render function with the full layout listed
- **Review:** required - creates a persisted format; test literal in product code
- **Scenarios:** fixture `<F>` of S05 with an empty report (`wentWrong: []`) and the stored record named in each line
  - R57-17: Given a confirmed `part change` Cause with `fixType` and `fixReason`, then its entry holds `Fix type: <type>` and `Fix reason: <reason>`
  - R59-24: Given a changed Cause with no install, then `State: changed, not yet installed` and `Chances to recur: 0`
  - R59-25: Given an install whose `contains` holds its commit, then `State: changed, installed 1a2b3c4`
  - R59-26: Given a `trackerCommitAt` and no install, then `State: changed, installed at commit time`
  - R60-38: Given Causes in all five states, and in `confirmed` a High with 2, a Critical with 1, and a High with 3 Observations, then sections run confirmed, changed, watching, improved, dismissed, and `confirmed` lists Critical, High with 3, High with 2
  - R60-39: Given a `question gap` Cause, Causes dismissed for `model habit` and `not recurring`, a changed Cause with confidence 60, and a follower of C03, then entries hold `Question gap: 5: inputs`, `State: dismissed (model habit, <name>)`, `State: dismissed (not recurring)`, `Offered confidence: 60%`, `Follows: C03`
  - R60-46: Given a report with one High W1 matched new, then `## watching` of `ledger-draft.md` holds `### C01 <part> <step>` and `Observations: O01 (1)`
  - R60-40: Given an empty record, then every section holds `None.` (boundary)
  - R83-22: Given a stored requirements miss with Area `5: inputs` and no Cause, then `## Requirements misses` holds `### 5: inputs` and `- O01 <Impact>: <description>`
  - R55-61: Given a `pending` Handoff written 2 days and 23 hours ago, then `## Pending Handoffs` holds `- <artifact> (<writing> -> <using>), 2 days`
- **Acceptance tests:** `tests/skill-review/p10-s08.test.mjs`
- **Files:** create `.github/tools/skill-review/src/view.mjs`; edit `.github/tools/skill-review/src/review.mjs`
- **Patterns:** `.github/tools/skill-review/src/ledger.mjs:35 - whole-file render and pending ages`; `.github/tools/skill-review/src/causes.mjs - installedAt`
- **Decisions:**
  - `renderView(record, now)` returns the whole text; `observation-review` writes it to `ledger-draft.md` (deleted first, like the other drafts).
  - Layout: `# Review Record`; `## confirmed`, `## changed`, `## watching`, `## improved`, `## dismissed`; `## Requirements misses`; `## Pending Handoffs`. Blank lines separate blocks; an empty section holds `None.`.
  - Order in a section: Impact (Critical first), then Observation count descending, then ID number ascending.
  - Entry: `### <C> <part> <step>`, `State: <state>`, `Impact: <Impact|none>`, `Question gap: <gapArea>` when set, `Observations: <O ids, > (<n>)`, `Chances to recur: <n>`, `Outcome: <outcome>`, then `Fix type:` and `Fix reason:` when confirmed with a `fixType`; `Change commit:` and, when set, `Offered confidence: <n>%` when changed; `Follows: <C>` when set; blank; description. A dismissed entry's state line is `State: dismissed (<reason>[, <name>])`; a changed one is `State: changed, <installation>`.
  - Installed: earliest install whose `contains` holds `changeCommit` gives its version; else `trackerCommitAt` gives `at commit time`.
  - Misses: observations with `missLabel: "requirements miss"` and empty `causes`, listed under each of their Areas, Areas sorted.
  - Pending: `state: "pending"`, sorted by artifact, days = floor of age.
- **Do not:** edit `tests/skill-review/**`; edit `ledger.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R57-17, R59-24 to R59-26, R60-38 to R60-40, R60-46, R83-22, R55-61; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S09 - Privacy check, masking, and rewrites of record text

- **Kind:** build
- **Goal:** the draft record and view hold no copied Conversation Log text and no secret, and the main session can replace record text through `rewrites.json`.
- **Depends on:** S02, S06, S08, S17
- **Tier:** delegate - reuses the existing log index, fields listed
- **Review:** required - security protection; parses model-written input
- **Scenarios:** fixture `<F>` of S05; `<N>` is a sentence in the Conversation Log
  - Q-privacy-01: Given a report `behavior` copying 8 consecutive words of `<N>`, then `skill-review: review-invalid: privacy O01 description: copies Conversation Log text`, exit 1, and no draft file (failure)
  - Q-privacy-02: Given only 7 consecutive words copied, then the command exits 0 (boundary)
  - Q-privacy-03: Given the Q-privacy-01 report and `rewrites.json` replacing that string, then it exits 0, the draft record and `ledger-draft.md` hold the new text, and the summary's locked sections are unchanged
  - Q-privacy-04: Given a cause sentence holding `Xk29QmLp83Zt`, a string found only in the log, then a `privacy C01 description` line, exit 1 (failure)
  - Q-privacy-05: Given a `dismiss` with name `claude-sonnet-5-5` that the log also holds, then it exits 0
  - Q-privacy-07: Given a stored Cause, untouched by this review, whose description copies 8 consecutive words of `<N>`, then it exits 0 (boundary)
  - R64-22: Given a `matches.json` `fixReason` holding `token=abcd1234efgh5678`, then `review-draft.json` and `ledger-draft.md` hold `token=[secret removed]` and not the value
  - R64-23: Given a `changes.json` reason holding `ghp_abcdefgh12345678`, then no file in the input folder except `changes.json` holds it
  - R64-24: Given `rewrites.json` that is not JSON, or whose `rewrites` is not a list of `{from, to}` strings, then `skill-review: review-invalid: rewrites.json: <problem>`, exit 1 (failure)
- **Acceptance tests:** `tests/skill-review/p10-s09.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/privacy.mjs`; edit `.github/tools/skill-review/src/review.mjs`
- **Patterns:** `.github/tools/skill-review/src/privacy.mjs - logIndex, copiesWords, holdsSecret`; `.github/tools/skill-review/src/secrets.mjs - maskSecrets`
- **Decisions:**
  - Record text fields: Observation `description`, outcome `outcome` and `reason`; Cause `description`, `outcomeReason`, `fixReason`, `dismissed.name`.
  - Order: apply `rewrites.json` (optional, `{"rewrites": [{"from", "to"}]}`) to any record text field equal to `from`; mask secrets in every record text field and every Developer change line; then check fields of entries that are new or differ from the stored record.
  - Check against `meta.logFiles`: 8 or more consecutive words, or a secret-shaped string found in the log. `dismissed.name` gets the 8-word check only. Print one line per failing field, `<ID> <field>` with fields `description`, `outcomes.<n>.outcome`, `outcomes.<n>.reason`, `outcomeReason`, `fixReason`, `name`.
  - `privacy.mjs` replaces `checkPrivacy` (no caller left) with the new export.
- **Do not:** edit `tests/skill-review/**`; change the locked files.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets Q-privacy-01 to Q-privacy-05, Q-privacy-07, R64-22 to R64-24; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S10 - STE check

- **Kind:** build
- **Goal:** `observation-review` applies the STE limits, asks for rewrites up to 3 times, and after that proposes a Low Observation against `skill-review`.
- **Depends on:** S02, S09
- **Tier:** delegate - fields, limits, and the added proposal are listed
- **Review:** required - changes the shared Cause lifecycle module that writes the persisted record; test literal in product code
- **Scenarios:** fixture `<F>` of S05 with one High W1 matched new
  - Q-ste-01: Given a `matches.json` `fixReason` sentence of 26 words, then `skill-review: review-invalid: ste C01 fixReason: 26 words, limit 25`, exit 1, no draft file (failure)
  - Q-ste-02: Given a `fixReason` of 25 words and a locked `change` of 20 words, then it exits 0 with no STE notice (boundary)
  - Q-ste-03: Given a `fixReason` of 7 short sentences, then `ste C01 fixReason: 7 sentences, limit 6` (failure)
  - Q-ste-04: Given a `fixReason` whose 30 extra words sit inside `"..."`, then it exits 0
  - R60-41: Given a locked `change` of 23 words, then it exits 0, `## Notices` holds `STE check failed: 1 sentences`, stdout holds `W2 - Low` and a `skill-review STE check` cause line, and the locked sections are unchanged
  - R60-42: Given the Q-ste-01 input with `--rewrites 3`, then it exits 0 with that notice and the Low proposal
  - R60-43: Given the Q-ste-01 input fixed through `rewrites.json` and `--rewrites 1`, then it exits 0 with no notice
  - R60-44: Given R60-41 plus `changes.json` rejecting `W2`, then no `skill-review` Cause is in the draft record; given a stored watching `skill-review` `STE check` Cause with one Observation instead, then it gains this one and becomes confirmed
- **Acceptance tests:** `tests/skill-review/p10-s10.test.mjs`
- **Files:** create `.github/tools/skill-review/src/ste.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/causes.mjs`; edit `.github/tools/skill-review/src/executive-summary.mjs`
- **Patterns:** `.github/tools/skill-review/src/causes.mjs:233 - how a proposal and its trace are built`
- **Decisions:**
  - Option `--rewrites <0|1|2|3>`, default 0; any other value is the usage failure.
  - Quoted `"..."` text is removed first. Sentences split after `.`, `!`, `?` before whitespace; words split on whitespace. Word limits apply to each sentence, never to a whole field: 20 for a sentence of an outcome `reason` or of `change`, 25 for every other sentence. Sentence limits apply to a field: 6, and 3 for `behavior` and verdict text. A field prints one line per failure: its sentence count, and each over-long sentence (`<n> words`).
  - Locked fields (never rewritable): each Observation `behavior`, outcomes, `rule.rule`, cause sentences, `change`; wentWell text; notChecked; verdict text. Rewritable: the S09 record text fields of new or changed entries (not `name`), and each `changes.json` `reason` (where `changes <label> reason`).
  - A rewritable failure with rewrites below 3 prints one `review-invalid: ste <where>: <n> words|sentences, limit <m>` line each and stops. Otherwise any failure adds the notice (`n` = failing sentences plus over-long fields) and the proposal. The notice goes to the summary `## Notices` and the draft `notices`, and stays when the proposal is rejected.
  - Proposal: label after all Recheck labels; Impact Low; behavior `The run wrote text that failed the STE check.`; outcome `Some review text is hard to read.`; reason `A wording rule was broken with no other effect.`; kind `rule adherence`; skill `skill-review`; no quote; one trace part `skill-review`, step `STE check`, sentence `The run does not keep its text within the STE limits.`, matched to the highest existing Cause with that part and step, else new (`part change`, `clarified rule`, `A check already finds the failure.`). It can be rejected like any proposal.
- **Do not:** edit `tests/skill-review/**`; rewrite locked text.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets Q-ste-01 to Q-ste-04, R60-41 to R60-44; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S11 - approve writes and commits the records

- **Kind:** build
- **Goal:** `skill-review approve <input folder>` writes the approved Executive Summary, Review Record, and view to the Home Repo and commits only those files.
- **Depends on:** S07, S10
- **Tier:** main - creates the Home Repo write and commit path
- **Review:** required - writes and commits files; persisted format; no mutation gate
- **Scenarios:** fixture `<A>`: `<F>` of S05 after a successful `observation-review <dir> --pool <file>` picked `tokens 5`
  - R52-41: Given `<A>`, when `approve <dir>` runs, then exit 0, one new file `skill-review/summaries/2026-11-30-1405-Sched-incubate.md`, `deep.incubate["Copilot CLI:conv-1"].path` names it, and stdout holds `skill-review: Executive Summary: <path>` and `skill-review: committed <sha7>`
  - R77-20: Given `<A>` and a reviewer log added after the draft, then the summary file equals `summary-draft.md` except the `Spend:` line, which shows the numbers, and the `reviewer-log-missing` notice is gone
  - R61-07: Given `<A>`, then the record is `format: 2` and equals the draft record except the deep `path`, and `ledger.md` shows C01
  - R61-08: Given a `format: 1` record at the start, then the written record is `format: 2` and keeps `legacy`
  - R63-06: Given `<A>` and an uncommitted `<home>/notes.txt`, then the new commit's subject is `docs(skill-review): review incubate in Sched`, it holds exactly the three record paths, `notes.txt` stays untracked, and `<proj>` `git status --porcelain` is unchanged
  - R60-45: Given an earlier summary file with the same name, then the new one ends `-2.md` and the earlier one is unchanged
  - R54-16: Given an approved run, when `pool incubate` runs, then `conv-1` is in no list
  - R52-42: Given a pre-commit hook that fails, then `skill-review failed: commit-failed: <line>`, three `record: <path>` lines, exit 1, and the files stay on disk (failure)
  - R77-21: Given the Review Record changed after the draft, then `skill-review: review-invalid: review-draft.json: the Review Record changed; rerun observation-review`, and nothing is written (failure)
  - R77-22: Given `changes.json` added after the draft, then `skill-review: review-invalid: review-draft.json: changes.json changed; rerun observation-review`, nothing written (failure)
  - R77-23: Given a draft made without `--pool`, then `skill-review: review-invalid: pool: no pick recorded; rerun observation-review with --pool`, nothing written (failure)
  - R77-24: Given `approve` run twice, then the second prints `skill-review: review-invalid: meta.json: already marked deep` and makes no commit (failure)
  - R67-13: Given `WORKFLOW_HOME` unset, then the `home-layout-required` line (failure)
- **Acceptance tests:** `tests/skill-review/p10-s11.test.mjs`
- **Files:** create `.github/tools/skill-review/src/approve.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/cli.mjs`; edit `.github/tools/skill-review/src/executive-summary.mjs`
- **Patterns:** `.github/tools/skill-review/src/apply.mjs:184 - Home Repo commit by path`; `.github/tools/skill-review/src/review.mjs:110 - command check order`
- **Decisions:**
  - `observation-review` adds a `hashes` key to `review-draft.json`, written after `summary-draft.md`: `{at, picked, record: sha256|null, files: {<name>: sha256|null}}` for `matches.json`, `changes.json`, `rewrites.json`, `locked-report.json`, `summary-draft.md`. It writes no other file for this.
  - Check order: usage; Home layout; record; `meta.json`, `review-draft.json`, `summary-draft.md` (else `input-missing`); pick recorded (`hashes.picked`); not already deep; record hash; file hashes. The written record is `draft.record`.
  - Summary name: `<YYYY-MM-DD-HHmm of at>-<folder>-<skill>.md`, characters `\/:*?"<>|` become `-`, collisions `-2`, `-3`. Deep `path` is `skill-review/summaries/<name>`.
  - Printed paths are native absolute paths. `approve` recomputes the `Spend:` line and the `reviewer-log-missing` notice with `reviewerSpend`; a `## Notices` section left empty is dropped.
  - View: `renderView(record, now)`, `now` being the time of the `approve` run. Record: 2-space JSON, trailing newline. Each file is written to a temp file and renamed; the record last.
  - Commit: `git add -- <3 paths>`, then `git commit -m "docs(skill-review): review <skill> in <folder>" -- <3 paths>`. On failure print the first error line and `record: <path>` per file.
- **Do not:** edit `tests/skill-review/**`; write the Project Repo; stage any other Home Repo path.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R52-41, R52-42, R54-16, R60-45, R61-07, R61-08, R63-06, R67-13, R77-20 to R77-24; 13 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S12 - approve records pending Handoffs

- **Kind:** build
- **Goal:** an approved run records each unreviewed Handoff of the Project Repo as `pending`, so the view lists its age.
- **Depends on:** S11
- **Tier:** delegate - calls the existing finder and merges its entries
- **Review:** required - changes a persisted format; test literal in product code
- **Scenarios:** fixture `<A>` of S11 plus a `<proj>` graduated incubation written and committed in an `incubate` use found in the Copilot logs
  - R55-62: Given no `brain-storm` use read it, when `approve` runs, then the record holds `{id: "incubate:<artifact>", writingSkill, usingSkill: "brain-storm", artifact, state: "pending", writtenAt}` and `ledger.md` lists the artifact with its age
  - R55-63: Given that Handoff already `pending` with an older `writtenAt`, then the older `writtenAt` stays
  - R55-64: Given it already `reviewed`, then it stays `reviewed` and the view does not list it
  - R55-65: Given the incubation written with no skill use, then no Handoff is recorded
- **Acceptance tests:** `tests/skill-review/p10-s12.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/approve.mjs`
- **Patterns:** `.github/tools/skill-review/src/handoffs.mjs:136 - findHandoffs inputs and entries`; `.github/tools/skill-review/src/pool.mjs:83 - log homes and Harness groups`
- **Decisions:**
  - Before writing, call `findHandoffs({projectRoot: meta.projectRoot, groups, handoffs: record.handoffs})` with the Copilot group then the Claude Code group.
  - Add each returned ID the record lacks as `{id, writingSkill, usingSkill, artifact, state: "pending", writtenAt}`. Existing entries are never changed.
  - Render the view and write the record after this merge.
- **Do not:** edit `tests/skill-review/**`; change `handoffs.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R55-62 to R55-65; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S13 - review-input replaces only its own folder

- **Kind:** build
- **Goal:** `review-input --out` deletes an existing folder only when it is an earlier review input folder.
- **Depends on:** S07
- **Tier:** delegate - one stricter guard
- **Review:** required - deletes files; test literal in product code
- **Scenarios:** fixture as the `review-input` tests; `<D>` is an existing non-empty `--out` folder holding `keep.txt`
  - R63-07: Given `<D>/meta.json` is `{"name": "app"}`, then `skill-review failed: out-not-empty: <D>`, exit 1, and `keep.txt` stays (failure)
  - R63-08: Given `<D>/meta.json` is not JSON, then the same (failure)
  - R63-09: Given `<D>` holds a `meta.json` with string `conversation` and `skill`, then the command succeeds and `keep.txt` is gone
  - R63-12: Given `<D>/meta.json` is `null`, or holds only `conversation`, only `skill`, or a number for either, then the same line as R63-07 and `keep.txt` stays (failure)
- **Acceptance tests:** `tests/skill-review/p10-s13.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/review-input.mjs`
- **Patterns:** `.github/tools/skill-review/src/review-input.mjs:162 - current guard`
- **Decisions:**
  - A non-empty folder is replaced only when `meta.json` parses to an object whose `conversation` and `skill` are strings.
- **Do not:** edit `tests/skill-review/**`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R63-07 to R63-09, R63-12; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S14 - Wire the skill-review skill

- **Kind:** build
- **Goal:** the `skill-review` skill runs one Deep Review, Recheck, and Observation Review with the new commands, and the READMEs describe it.
- **Depends on:** S02, S11, S12
- **Tier:** main - model instructions need judgment
- **Review:** required - changes a public interface; no mutation gate
- **Scenarios:** read `.github/skills/skill-review/SKILL.md` unless named
  - R52-43: Then it names the commands `pool`, `pick`, `review-input`, `lock`, `recheck`, `recheck-lock`, `observation-review`, and `approve` in that first-use order, each as `skill-review.mjs <command>` or in a code span, and no code span or command line uses `prepare`, `slice`, or `finish`
  - R52-44: Then it holds `skill-review: no Conversation picked; nothing reviewed` and `skill-review failed: review-failed:`
  - R75-24: Then it dispatches `skill-reviewer`, holds `only the input folder path`, and passes `--pool` to `observation-review`
  - R76-27: Then it holds `the same reviewer`, `recheck-questions.md`, and `recheck-answers.json`
  - R77-25: Then it holds `.github/user-interaction.md`, `approve all`, `matches.json`, `changes.json`, `rewrites.json`, and `--rewrites`
  - R63-10: Then it holds `Never change the Project Repo` and `Never open a Conversation Log`
  - R67-14: Then it holds `skill-review failed: home-layout-required`
  - R77-26: Then `.github/skills/skill-review/README.md` names `approve` and `ledger.md` and neither it nor `README.md` holds `prepare`, `Depth 0`, or `flagged slices`
  - R52-46: Then it holds `ask which skill` and ``one number, `R`, or `none` ``
  - R75-25: Then it holds `never the lists, the reason, or the Review Record`
  - R77-27: Then it holds `at most 3 STE rewrites` and `stopping writes nothing`
- **Acceptance tests:** `tests/skill-review/p10-s14.test.mjs`
- **Files:** edit `.github/skills/skill-review/SKILL.md`; edit `.github/skills/skill-review/README.md`; edit `README.md`
- **Patterns:** `.github/skills/skill-review/SKILL.md - frontmatter, Core paths line, and failure list`
- **Decisions:**
  - Steps: (1) `pool [<skill>] --out <pool file>`; with no skill, ask which one before anything else. (2) Show the lists; ask one number, `R`, or `none`; `pick <skill> <answer> --pool <pool file>`. A targeted statement is not built yet. (3) `review-input <skill> <copilot|claude> <ID> --out <input folder>`; dispatch `skill-reviewer` with only the input folder path (absolute), never the lists, the reason, or the Review Record; on an early stop print `skill-review failed: review-failed: <reason>`. (4) `lock`, `recheck`, continue the same reviewer for `recheck-questions.md`, `recheck-lock`. (5) Write `matches.json`; `observation-review <input folder> --pool <pool file> --rewrites <n>`; answer each `review-invalid` privacy or STE line in `rewrites.json`, at most 3 STE rewrites. (6) Checkpoint per `.github/user-interaction.md`: draft Executive Summary, Recheck answers, proposals, matches, state changes. Record Developer changes in `changes.json` and rerun step 5. Follow-up questions go to the same reviewer, answered with a quote and time. (7) Only `approve all` runs `approve <input folder>`; stopping writes nothing.
  - Show every command's `notice:` and failure lines as printed.
- **Do not:** edit `tests/skill-review/**`; edit the `skill-reviewer` agent; edit the `apply-observation` skill.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R52-43, R52-44, R52-46, R75-24, R75-25, R76-27, R77-25, R77-27, R63-10, R67-14, R77-26; 11 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S15 - One full run, end to end

- **Kind:** verify
- **Goal:** a full run from `pool` to `approve` works offline, leaves the Project Repo unchanged, and keeps counting from the Review Record alone.
- **Depends on:** S03, S12
- **Tier:** delegate - checks only
- **Review:** none
- **Scenarios:** fixture `<R>`: two Copilot Conversations that used `incubate` in `<proj>`, one log holding `sk-test-9f8e7d6c5b4a`; "full run" is `pool`, `pick`, `review-input`, a written `report.json`, `lock`, `recheck`, answers and `recheck-lock` when asked, `matches.json`, `observation-review --pool`, `approve`
  - R52-45: Given `<R>`, when one full run ends, then exactly one Conversation is `deep` and exactly one summary file exists
  - Q-offline-01: Given every child process preloaded with `tests/skill-review/fixtures/block-network.mjs`, then every command exits 0 and no network marker exists
  - R63-11: Then `<proj>` `git status --porcelain` is the same before and after, and the Home commit holds only the record, `ledger.md`, and the summary
  - Q-privacy-06: Then `sk-test-9f8e7d6c5b4a` is in no record file and not in `git log -p` of `<home>`
  - Q-cost-visibility-02: Given a reviewer log for the input folder, then the summary holds one `Spend:` line with numbers
  - R61-09: Given the summaries and `ledger.md` deleted, when a second full run reviews the other Conversation, then the IDs continue from the record and `ledger.md` lists both runs' Causes
- **Acceptance tests:** `tests/skill-review/p10-s15.test.mjs`
- **Files:** none
- **Patterns:** `tests/skill-review/fixtures/block-network.mjs:1 - network block preload and its marker file`
- **Decisions:**
  - No product code changes. A failure becomes a `fix` card through Revise.
- **Do not:** edit `tests/skill-review/**`; edit product code.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R52-45, Q-offline-01, R63-11, Q-privacy-06, Q-cost-visibility-02, R61-09; 6 target tests run
- **Stop and report if:** a target test fails; a file would need to change.

## S18 - Every written text is privacy-checked and masked

- **Kind:** build
- **Goal:** Cause Part and Step names, Area values, and pool notices cannot carry copied Conversation Log text or a secret into the records.
- **Depends on:** S20
- **Tier:** delegate - extends the existing checks to listed fields
- **Review:** required - security protection
- **Scenarios:** fixture `<F>` of S05; `<N>` is a sentence in the Conversation Log
  - Q-privacy-08: Given a report cause whose `step` copies 8 consecutive words of `<N>`, when `observation-review` runs, then `skill-review: review-invalid: privacy C01 step: copies Conversation Log text`, exit 1, and no draft file (failure)
  - Q-privacy-09: Given a report cause whose `part` is `Xk29QmLp83Zt`, a string found only in the log, then a `privacy C01 part` line, exit 1 (failure)
  - Q-privacy-10: Given the Q-privacy-08 report and `rewrites.json` replacing that step, then it exits 0 and the draft record and `ledger-draft.md` hold the new step
  - Q-privacy-11: Given a requirements miss, with no `areas.md`, whose `area` value `5: <8 consecutive words of N>` is copied, then a `privacy O01 area.1` line, exit 1 (failure)
  - R64-26: Given a pool file notice holding `token=abcd1234efgh5678`, then `summary-draft.md` holds `token=[secret removed]` and not the value
  - R64-27: Given a pool file notice holding a line break followed by `## Injected`, then no line of `summary-draft.md` is `## Injected` (failure)
- **Acceptance tests:** `tests/skill-review/p10-s18.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/privacy.mjs`; edit `.github/tools/skill-review/src/review.mjs`
- **Patterns:** `.github/tools/skill-review/src/privacy.mjs - privacyProblems and rewriteRecord`
- **Decisions:**
  - Privacy fields grow by Cause `part`, `step`, `gapArea` and each Observation `area.<n>` (1-based), with both checks, on new or changed entries. The same fields accept `rewrites.json`.
  - Each pool-file notice is masked with `maskSecrets` and each run of line breaks becomes one space.
- **Do not:** edit `tests/skill-review/**`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets Q-privacy-08 to Q-privacy-11, R64-26, R64-27; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S19 - Only the locked report and the shown draft are written

- **Kind:** build
- **Goal:** a locked report or a draft record edited after it was made is refused.
- **Depends on:** S20
- **Tier:** delegate - two comparisons with stored hashes
- **Review:** required - trust boundary on files the model can write; test literal in product code
- **Scenarios:** fixture `<F>` of S05; `<A>` is `<F>` after a successful `observation-review <dir> --pool <file>`
  - R76-28: Given `locked-report.md` edited after `lock`, when `observation-review` runs, then `skill-review: review-invalid: locked-report.md: changed since lock`, exit 1, and no draft file (failure)
  - R76-29: Given an Observation `behavior` edited in `locked-report.json` after `lock`, then the same line, exit 1 (failure)
  - R77-28: Given `<A>` with a Cause description edited in `review-draft.json` `record`, when `approve` runs, then `skill-review: review-invalid: review-draft.json: the draft record changed; rerun observation-review`, exit 1, and the Home Repo is unchanged (failure)
  - R77-29: Given `<A>` with `deep.key` edited in `review-draft.json`, then the same line, nothing written (failure)
- **Acceptance tests:** `tests/skill-review/p10-s19.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/approve.mjs`; edit `.github/tools/skill-review/src/lock.mjs`
- **Patterns:** `.github/tools/skill-review/src/lock.mjs - renderLocked and the stored sha256`; `.github/tools/skill-review/src/approve.mjs - draftHashes and refusal`
- **Decisions:**
  - `observation-review`, after its input checks, requires that `locked-report.md`, `renderLocked(locked-report.json)`, and the stored `sha256` agree.
  - `hashes` gains `draft`: the SHA-256 of `JSON.stringify([record, deep])` of the draft. `approve` compares it after the record hash check.
- **Do not:** edit `tests/skill-review/**`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R76-28, R76-29, R77-28, R77-29; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S21 - Nothing reaches a record without the last checks

- **Kind:** build
- **Goal:** an edited input folder file cannot put a secret or unchecked text into the Home Repo.
- **Depends on:** S19
- **Tier:** delegate - listed checks at the write points
- **Review:** required - security protection
- **Scenarios:** fixture `<F>` of S05; `<V>` is `abcd1234efgh5678`; `<R>` is 8 consecutive words of a Conversation Log sentence
  - R76-30: Given `observations[0].kind`, or `notices`, edited in `locked-report.json` after `lock`, when `observation-review` runs, then `skill-review: review-invalid: locked-report.md: changed since lock`, exit 1, and no draft file (failure)
  - R64-28: Given a pool file notice holding `token=`, a line break, then `<V>`, then `summary-draft.md` holds `[secret removed]` and not `<V>`
  - R64-29: Given a `locked-recheck.json` notice holding `token=<V>`, then `summary-draft.md` holds `token=[secret removed]` and not `<V>`
  - R64-30: Given a pool file whose `picked.from` is `token=<V>`, then `skill-review: review-invalid: pool: no pick for this Conversation`, exit 1, and no draft file (failure)
  - Q-privacy-12: Given a new Cause whose `outcomeReason` in `matches.json` is a list holding `<R>`, then `skill-review: review-invalid: privacy C01 outcomeReason: not text`, exit 1, and no draft file (failure)
  - R57-18: Given a requirements miss that follows an improved `question gap` Cause and `matches.json` `gaps["5: inputs"].fixType` holding `<R>`, then `skill-review: review-invalid: gaps 5: inputs: unknown Fix type`, exit 1, and no draft file (failure)
- **Acceptance tests:** `tests/skill-review/p10-s21.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/approve.mjs`; edit `.github/tools/skill-review/src/lock.mjs`; edit `.github/tools/skill-review/src/privacy.mjs`; edit `.github/tools/skill-review/src/causes.mjs`; edit `.github/tools/skill-review/src/executive-summary.mjs`
- **Patterns:** `.github/tools/skill-review/src/secrets.mjs - maskSecrets`; `.github/tools/skill-review/src/review.mjs - lockedUnchanged and poolNotices`
- **Decisions:**
  - Last check: just before writing, `observation-review` passes the whole summary and view text through `maskSecrets`; `approve` does the same for the summary, the view, and every string of the record.
  - Every notice line (pool, locked, Recheck) first has each run of line breaks made one space, then is masked.
  - `lock` also stores `contentSha256`, the SHA-256 of `JSON.stringify({observations, wentWell, notChecked, verdict, notices})`; `observation-review` refuses a locked report whose content does not match it, or has none.
  - `picked.from` is accepted only as `random`, `triage <digits>`, or `tokens <digits>`.
  - A record text field whose value is neither a string nor `null` or absent fails the privacy check with the problem `not text`.
  - A follow-up `question gap` Cause refuses a given `fixType` outside the four Fix types.
- **Do not:** edit `tests/skill-review/**`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R76-30, R64-28 to R64-30, Q-privacy-12, R57-18; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S20 - The Review Record hash covers what the run read

- **Kind:** fix
- **Goal:** a Review Record that another run changes while this one works is never overwritten.
- **Depends on:** none
- **Tier:** delegate - move one hash and add one comparison
- **Review:** required - prevents loss of Review Record data
- **Restores:** review - the record hash stored in the draft is taken at the end of `observation-review`, not from the bytes the draft was built from, and `approve` compares it long before it writes
- **Files:** edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/approve.mjs`
- **Patterns:** `.github/tools/skill-review/src/approve.mjs - draftHashes and refusal`
- **Decisions:**
  - `observation-review` takes the record file hash immediately before it reads the record, and passes that value to `draftHashes`, which no longer reads the record itself.
  - `approve` repeats the record hash comparison immediately before its first Home Repo write, after the reviewer spend and the pending Handoffs are computed. On a mismatch it prints the same `the Review Record changed` line and writes nothing.
- **Do not:** edit `tests/skill-review/**`; change any output line or the draft format.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S22 - Masking keeps report text and artifact names

- **Kind:** build
- **Goal:** the secret check never removes report text that follows a quote, and never renames a Handoff artifact.
- **Depends on:** none
- **Tier:** delegate - two pinned changes to the patterns in one file
- **Review:** required - security protection
- **Scenarios:** fixture `<F>` of S05; `<K>` is `export API_KEY=`; `<H>` is the Handoff `behavior-spec:.workflow/specs/sk-learn-spec.md`, found from the fixture logs as in the S12 tests
  - R60-47: Given `<K>` in the Conversation Log and as a report quote, when `lock` and `observation-review` run, then `summary-draft.md` holds the whole text of `locked-report.md` unchanged, followed by `## Recheck`
  - R60-48: Given an opening request `<K>`, when `observation-review` runs, then the `Conversation:` line of `summary-draft.md` ends `opening request "export API_KEY="` and the next lines start `Picked from:` and `Skill version:`
  - R55-66: Given `<H>` is unreviewed, when `observation-review` and `approve` run, then `review-record.json` holds `<H>` as `pending` with that `id` and `artifact`, and `ledger.md` names `.workflow/specs/sk-learn-spec.md`
  - R55-67: Given the Review Record already holds `<H>` as `pending`, when `observation-review` and `approve` run, then `handoffs` holds exactly one entry with that `id`
  - R64-31: Given a pool file notice holding `see notes/sk-test-9f8e7d6c5b4a`, then `summary-draft.md` holds `see notes/[secret removed]` and not `sk-test-9f8e7d6c5b4a` (failure)
- **Acceptance tests:** `tests/skill-review/p10-s22.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/secrets.mjs`
- **Patterns:** `.github/tools/skill-review/src/secrets.mjs - ASSIGNED and PREFIXED`
- **Decisions:**
  - After a label (`password=`, `token=`, `secret=`, `key=`) and optional spaces or tabs, text made only of one or two quote characters (`"`, `'`, or `\"`) that ends a line or the whole text is not a value. Nothing is masked or counted there.
  - A quoted value that starts with other text keeps its current masking.
  - A prefixed key that starts directly after `.workflow/<folder>/` (`/` or `\` separators; `<folder>` is `incubations`, `sessions`, `specs`, or `plans`) is a file name and is kept. A prefixed key anywhere else is masked as now.
  - `maskSecrets` stays idempotent and keeps its `{text, count}` result.
- **Do not:** edit `tests/skill-review/**`; change any other file or output line.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R60-47, R60-48, R55-66, R55-67, R64-31; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S23 - Edited Recheck and meta files are refused

- **Kind:** build
- **Goal:** an edited `locked-recheck.json` or `meta.json` cannot put a secret or unchecked text into the Home Repo.
- **Depends on:** none
- **Tier:** delegate - listed checks and one added hashed file
- **Review:** required - trust boundary on files the model can write; test literal in product code
- **Scenarios:** fixture `<F>` of S05 with a stored `watching` Cause C01 that is asked, and a `locked-recheck.json` holding one `seen` row for C01; `<R>` is 8 consecutive words of a Conversation Log sentence; `<M>` is `skill-review: review-invalid: locked-recheck.json: answers[0]`; `<V>` is `abcd1234efgh5678`
  - R76-31: Given the row's `quote.time` is `<R>`, when `observation-review` runs, then `<M>.quote.time: not HH:mm:ss`, exit 1, and no draft file (failure)
  - R76-32: Given the row's `outcome` holds the added key `note` with `<R>`, then `<M>.outcome.note: unknown field`, exit 1, and no draft file (failure)
  - R76-33: Given the row's `impact` is `<R>`, then `<M>.impact: unknown Impact`, exit 1, and no draft file (failure)
  - R76-34: Given the row's `outcome.impact` is `<R>`, then `<M>.outcome.impact: unknown Impact`, exit 1, and no draft file (failure)
  - R76-35: Given the row's `effective` is `<R>`, then `<M>.effective: unknown`, exit 1, and no draft file (failure)
  - R64-32: Given `meta.json` `projectRoot` whose last folder is `token=<V>`, when `observation-review` runs, then `skill-review: review-invalid: meta.json: holds a secret`, exit 1, and no draft file (failure)
  - R64-33: Given `meta.json` `skill` is `token=<V>`, then the same line, exit 1, and no draft file (failure)
  - R77-30: Given a successful `observation-review <dir> --pool <file>`, then `meta.json` `projectRoot` edited to a folder named `token=<V>`, when `approve` runs, then `skill-review: review-invalid: review-draft.json: meta.json changed; rerun observation-review`, exit 1, and the Home Repo is unchanged (failure)
- **Acceptance tests:** `tests/skill-review/p10-s23.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/approve.mjs`
- **Patterns:** `.github/tools/skill-review/src/recheck.mjs - answersProblem`; `.github/tools/skill-review/src/lock.mjs - checkQuote`; `.github/tools/skill-review/src/approve.mjs - HASHED and refusal`
- **Decisions:**
  - Right after reading the input files, `observation-review` refuses `meta.json` when `maskSecrets` counts a secret in `meta.skill` or in the last folder name of `meta.projectRoot`.
  - Next, when Causes were asked, it checks each row of `locked-recheck.json` `answers` in order and prints only the first problem as `skill-review: review-invalid: locked-recheck.json: answers[<i>].<field>: <problem>`.
  - `answer` and `effective` are `seen`, `partial`, or `no`, else `unknown`. `impact` is `null` or one of `Critical`, `High`, `Medium`, `Low`, else `unknown Impact`.
  - `quote` is `null`, or an object with only `time` and `text`: an added key is `unknown field`, and `time` and `text` use `checkQuote` from `lock.mjs` and its problem texts.
  - `outcome` is `null`, or an object with only the keys `impact`, `outcome`, and `reason`: an added key is `unknown field`, and `impact` is one of the four, else `unknown Impact`.
  - `meta.json` joins `HASHED` in `approve.mjs`.
- **Do not:** edit `tests/skill-review/**`; change `lock.mjs` or `recheck.mjs`; change the format of any input or draft file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R76-31 to R76-35, R64-32, R64-33, R77-30; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S24 - A secret quoted over several lines is masked

- **Kind:** build
- **Goal:** a quoted secret that starts on one line and continues on the next is masked, and the draft summary still keeps all its report text.
- **Depends on:** none
- **Tier:** delegate - one pinned condition, one added function, and four call sites
- **Review:** required - security protection; test literal in product code
- **Scenarios:** fixture `<F>` of S05; `<V>` is `abcd1234efgh5678`; `<Q>` is a report `behavior` holding `secret="`, a line break, `<V>`, a line break, and `"`
  - R64-34: Given `<Q>`, when `lock` runs, then `locked-report.md` and `locked-report.json` do not hold `<V>` and do hold `secret=[secret removed]` (failure)
  - R64-35: Given `<Q>` and a report quote `export API_KEY=`, when `lock` and `observation-review` run, then `summary-draft.md` does not hold `<V>` and holds the whole text of `locked-report.md` unchanged
- **Acceptance tests:** `tests/skill-review/p10-s24.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/secrets.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/approve.mjs`
- **Patterns:** `.github/tools/skill-review/src/secrets.mjs - maskSecrets, PEM, and ASSIGNED`; `.github/tools/skill-review/src/review.mjs - the last check before the draft writes`
- **Decisions:**
  - In `ASSIGNED`, one or two quote characters after a label are not a value only when they end the whole text (one trailing `\r` is allowed). Before a line break inside the text they start a value, which is masked as a quoted value over the following lines.
  - `secrets.mjs` exports `maskLines(text)`, returning `{text, count}`: it masks private-key blocks over the whole text, then applies `maskSecrets` to each line split on `\n`, and joins the lines with `\n`.
  - The last checks on composed text use `maskLines`: the summary and view writes in `review.mjs` and in `approve.mjs`. Every other `maskSecrets` call stays.
- **Do not:** edit `tests/skill-review/**`; change any other file or output line.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R64-34, R64-35; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S25 - An incomplete or long Recheck row is refused

- **Kind:** build
- **Goal:** an edited Recheck row cannot add a long quote to the Executive Summary or break a run after its drafts are written.
- **Depends on:** S24
- **Tier:** delegate - three checks added to one function
- **Review:** required - trust boundary on files the model can write; test literal in product code
- **Scenarios:** fixture `<F>` of S23, with one `seen` row for C01; `<M>` is `skill-review: review-invalid: locked-recheck.json: answers[0]`
  - R76-36: Given the row's `quote.text` is 26 words, when `observation-review` runs, then `<M>.quote.text: more than 25 words`, exit 1, and no draft file (failure)
  - R76-37: Given the row's `quote.text` holds a line break, then `<M>.quote.text: not one line`, exit 1, and no draft file (failure)
  - R76-38: Given the row's `outcome` is `null`, then `<M>.outcome: missing`, exit 1, and no draft file (failure)
  - R76-39: Given the row's `quote` is `null`, then `<M>.quote: missing`, exit 1, and no draft file (failure)
  - R76-40: Given a `partial` row whose `impact` is `null`, then `<M>.impact: missing`, exit 1, and no draft file (failure)
  - R76-41: Given the row's `quote.text` is 25 words that end `...`, then it exits 0 and writes the drafts (boundary)
- **Acceptance tests:** `tests/skill-review/p10-s25.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/review.mjs`
- **Patterns:** `.github/tools/skill-review/src/review.mjs - recheckRowProblem`
- **Decisions:**
  - On a row whose `effective` is `seen` or `partial`, `quote`, `outcome`, and `impact` are not `null`; the problem is `missing` on that field. A row whose `effective` is `no` keeps today's checks.
  - A non-null `quote.text` holds no `\r` or `\n`, else `not one line`, and at most 25 space-separated words, else `more than 25 words`.
  - The check order stays: `answer`, `effective`, `impact`, `quote`, `outcome`.
- **Do not:** edit `tests/skill-review/**`; change `lock.mjs` or `recheck.mjs`; change any other output line.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R76-36 to R76-41; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S26 - Masking handles line ends, escapes, and empty values

- **Kind:** build
- **Goal:** the secret check keeps every transcript record, masks escaped and triple-quoted secrets, and leaves an empty quoted value unchanged.
- **Depends on:** none
- **Tier:** delegate - three pinned pattern changes and one call site
- **Review:** required - security protection; test literal in product code
- **Scenarios:** `<V>` is `abcd1234efgh5678`; lock scenarios use fixture `<F>` of S05 with the value in a report `behavior`
  - R75-28: Given a Copilot Conversation with a user message `export API_KEY="` and a later user message `KEEP-THIS-RECORD`, when `review-input` runs, then `transcript.md` holds `KEEP-THIS-RECORD` on its own stamped line and holds `export API_KEY="` (failure)
  - R64-36: Given a `behavior` holding `TOKEN="`, a backslash, a line break, `<V>`, and `"`, when `lock` runs, then both locked files do not hold `<V>` and do hold `TOKEN=[secret removed]` (failure)
  - R64-37: Given a `behavior` holding `token="""`, a line break, `<V>`, a line break, and `"""`, then the same for `token=[secret removed]` (failure)
  - R60-50: Given a report quote `export API_KEY=""`, when `lock` and `observation-review` run, then `summary-draft.md` holds the whole text of `locked-report.md` unchanged
- **Acceptance tests:** `tests/skill-review/p10-s26.test.mjs`, `tests/skill-review/p10-s26-transcript.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/secrets.mjs`; edit `.github/tools/skill-review/src/transcript.mjs`
- **Patterns:** `.github/tools/skill-review/src/secrets.mjs - ASSIGNED and maskLines`
- **Decisions:**
  - `renderTranscript` masks with `maskLines`, because each transcript line holds one record item.
  - In the `"` and `'` quoted alternatives of `ASSIGNED`, a backslash may escape a line break.
  - A value that starts with `"""` or `'''` runs to the next same three quotes, or to the end of the text. This alternative comes before the one-quote alternatives.
  - Any number of quote characters (`"`, `'`, or `\"`) that end the whole text (one trailing `\r` allowed) is not a value.
- **Do not:** edit `tests/skill-review/**`; change any other file or output line.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R75-28, R64-36, R64-37, R60-50; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.
