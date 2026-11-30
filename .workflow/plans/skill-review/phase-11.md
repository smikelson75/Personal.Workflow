# P11 - One-time setup and targeted search

- **Outcome:** in `Personal.Workflow`, `/skill-review setup` turns the hand reviews into `deep` marks, `Observation` and `Cause` records, removes the flag-review records, shows one Observation Review, and writes and commits only on `approve all`. `/skill-review <skill> "<statement>"` finds up to 3 Conversations by meaning, shows its spend, and continues the normal run from the pick.
- **Covers:** R55 partial (commit-only writing end), R60 (`Picked from: search`), R75 partial (search spend), R78, R79, R80, R84, Q-recognition (search); pairs with R54, R59, R63, R64, R65, R67, Q-ste, Q-privacy, Q-offline
- **Invariants:**
  - ES modules (`.mjs`), Node built-ins only, no dependencies, no network modules and no `fetch`.
  - Code in `.github/tools/skill-review/src/`; `cli.mjs` `main(argv, env, cwd)` returns `{lines, code}`. A failure is one stdout line `skill-review failed: <category>: <detail>`, exit 1. A bad model-written file is `skill-review: review-invalid: <where>: <problem>`, exit 1. A failed command writes no output file.
  - Only `setup-approve`, `approve`, and `record-install` write the Home Repo. Nothing writes the Project Repo. Other commands write only inside their temporary folder or pool file.
  - Do not change `apply.mjs`, `ledger.mjs`, `summary.mjs`, `observations.mjs`, `lifecycle.mjs`, `record.mjs`, or the `apply-*`, `undo*`, and `mark-changed` behavior. P12 removes them.
  - Times come from `SKILL_REVIEW_NOW` when set. Tests pass `TZ=UTC`, `SKILL_REVIEW_COPILOT_HOME`, and `SKILL_REVIEW_CLAUDE_HOME`.
  - Tests read stable markers only: stdout lines, exit codes, files in the temporary folder and Home Repo, `git` output, and skill file text.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/skill-review/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R78-01]`
  - count: the tap `ok` and `not ok` lines whose title starts with a target `[ID]`; `# pass N` also counts each file with no matching test
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R29-01] Glossary defines the 13 added terms with Slice and Card separate` - owner outside this plan (Glossary term cap; see plan Carry-forward)
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (home-repo-workflow fixture and Glossary `Retired by` links)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (home-repo-workflow R47 vs the `pwf` rename in `a760c8f`)
- **Not expressible:**
  - The R78 examples on the real file and logs (the six `incubate` IDs, "Heavy default acceptance"): a model reads the document and writes `findings.json`. The Developer checks them at the setup's Observation Review.
  - The R79 example (the S5 statement) and the "nothing matches" decision: a model compares by meaning. Tests drive the commands with a written `search-result.json`.
  - R78 "reads only the hand-review file", the on-screen setup Checkpoint, and the search subagent dispatch are skill steps. S10 tests them by markers.
  - R56, the R75 examples, Q-recall, and Q-false-alarms still need real Deep Reviews (plan Carry-forward).
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/**/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs" > <tap file>`, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <tap file> --phase-file .workflow/plans/skill-review/phase-11.md <scenario IDs of S01-S12>`
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - setup-input checks the preconditions

- **Kind:** build
- **Goal:** `setup-input` stops with the right line when setup cannot run, and otherwise makes the setup folder and names the one file to read.
- **Depends on:** none
- **Tier:** main - creates the `setup.mjs` structure that S02-S05 build on
- **Review:** required - changes a public interface and deletes a folder; no mutation gate
- **Scenarios:** `<pw>` is a git repo holding `scripts/update-home.mjs`, `language-addons/`, and a committed `docs/research/incubate-session-review.md`; `<home>` is a git Home Repo; the command is `setup-input --out <dir>` run in `<pw>`
  - R78-01: Given `<pw>` and no Review Record, then it exits 0, prints `skill-review: setup folder: <dir>` and `skill-review: read: docs/research/incubate-session-review.md`, and `<dir>/meta.json` holds `kind` `setup`
  - R78-02: Given a git repo without `scripts/update-home.mjs`, then it prints `skill-review failed: not-personal-workflow: run setup in Personal.Workflow`, exits 1, and `<dir>` does not exist (failure)
  - R78-03: Given `<pw>` without the document, then it prints `skill-review failed: hand-reviews-missing: docs/research/incubate-session-review.md` (failure)
  - R78-04: Given a format 2 Review Record with a `setup` key, then it prints `skill-review: setup already done`, exits 0, and no file changes (failure)
  - R67-15: Given no `WORKFLOW_HOME`, then it prints `skill-review failed: home-layout-required: start the Harness with the Launch Script` (failure)
  - R78-05: Given `<dir>` holding a file `keep.txt` and no `meta.json`, then it prints `skill-review failed: out-not-empty: <dir>` and `keep.txt` remains (failure)
- **Acceptance tests:** `tests/skill-review/p11-s01.test.mjs`
- **Files:** create `.github/tools/skill-review/src/setup.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/review-input.mjs:93 - replace only a folder this command made`; `.github/tools/skill-review/src/pool.mjs:133 - check order and failure lines`
- **Decisions:**
  - `setup.mjs` exports `HAND_REVIEWS = 'docs/research/incubate-session-review.md'`, `setupInputCommand(args, env, cwd)`, and an internal `setupChecks(env, cwd)` that S02 and S05 reuse.
  - Check order: Home layout (`homeFor`); `gitToplevel(cwd)` holds `scripts/update-home.mjs` and `language-addons` (else not-personal-workflow); `readReviewRecord` (records-unreadable); `record.setup` present; the document exists.
  - Default folder: `<tmpdir>/skill-review-setup-<project folder name>`. An existing folder is replaced only when empty or its `meta.json` has `kind: 'setup'`.
  - `meta.json`: `{kind: 'setup', projectRoot, file: HAND_REVIEWS, createdAt}`.
- **Do not:** edit `tests/skill-review/**`; read any Conversation Log.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R78-01, R78-02, R78-03, R78-04, R78-05, R67-15; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S02 - setup-draft matches reviews and lists marks and removals

- **Kind:** build
- **Goal:** `setup-draft <dir>` matches each review in `findings.json` to a local Conversation and shows the `deep` marks, unmatched reviews, and flag-review removals, writing `setup-draft.json` only.
- **Depends on:** S01
- **Tier:** main - creates the matching and draft structure that S03-S05 build on
- **Review:** required - changes a persisted format; no mutation gate
- **Scenarios:** `<dir>` from `setup-input`; `findings.json` is `{"reviews":[...],"causes":[],"observations":[],"notProposed":[]}`; a review is `{label, heading, conversation, start, date}`
  - R78-06: Given a Copilot log started `2026-11-24T01:25:44Z` whose `incubate` use starts `01:31:33Z`, and a review S5 with `start` `2026-11-24T01:31:00Z`, then stdout holds `deep mark: S5 Copilot CLI <id> 2026-11-24 docs/research/incubate-session-review.md#<heading>` and the draft record holds `deep.incubate["Copilot CLI:<id>"]` with that `path` and date
  - R78-07: Given the only `incubate` use starts 5 minutes 1 second after the stated start, then stdout holds `unmatched: <heading>: S3 no Conversation matches` and no mark (boundary)
  - R78-08: Given two Conversations with `incubate` uses within 5 minutes, then stdout holds `unmatched: <heading>: S4 2 Conversations match` (failure)
  - R78-09: Given a review naming the first 8 characters of a Claude Code Conversation ID whose working folder is outside `<pw>`, then that Conversation is marked
  - R78-10: Given a review `heading` that is no heading of the document, then `review-invalid: findings.json reviews.1.heading: not a heading of the hand reviews`, and no `setup-draft.json` (failure)
  - R84-01: Given a format 1 record with `O01`-`O12`, `conversations` `{"Copilot CLI:c1":{"incubate":12}}`, 2 `reviewed` Handoffs and 1 `pending`, then stdout holds `remove: O01` to `remove: O12`, `remove: reviewed state Copilot CLI:c1 incubate`, and `pending again: <id>` for both reviewed ones
  - R84-02: Given that record, then the draft record has no `legacy`, all 3 Handoffs are `pending`, `installs` is unchanged, and the Home Repo files are unchanged
  - R65-12: Given a matched log with a record of unknown type and no Claude Code log at all, then stdout holds the `notice: unknown-record:` line and `notice: no-conversation-log: Claude Code`
  - R59-27: Given a Home manifest version that no install records, then stdout holds `notice: unrecorded-install: <version>`
  - R54-17: Given a record that already marks the matched Conversation `deep` for `incubate`, then stdout holds `deep mark kept: <label> <Harness> <id>` and the mark is unchanged
- **Acceptance tests:** `tests/skill-review/p11-s02.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/setup.mjs`; create `.github/tools/skill-review/src/setup-match.mjs`; edit `.github/tools/skill-review/src/logs.mjs`; edit `.github/tools/skill-review/src/pool.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/pool.mjs:83 - Conversation discovery, notices, and skill uses`; `.github/tools/skill-review/src/review.mjs:284 - remove an old draft, write the draft last`
- **Decisions:**
  - `findCopilotConversations` and `findClaudeConversations` with `projectRoot === null` return every log, with no folder filter. `pool.mjs` exports `unrecordedInstall`.
  - `conversation` (8 or more characters) matches by ID prefix, ignoring case, in both Harnesses. Else `start` matches a Conversation with an `incubate` use whose first record is within 300 seconds (inclusive) of it.
  - Unmatched reasons: `<label> no Conversation matches`, `<label> <n> Conversations match`, `<label> no Conversation ID or start time`, `<label> matches the same Conversation as <other label>`.
  - Review checks: unique text `label`; `heading` equals a document heading without its `#` marks; `date` null or `YYYY-MM-DD`; `start` null or a parseable time. `findings.json` missing is `input-missing`; not JSON is `review-invalid: findings.json: not JSON`.
  - Mark: `{date: review.date ?? local date of now, path: '<HAND_REVIEWS>#<heading>'}`.
  - Draft record: the read record without `legacy`; each `reviewed` Handoff without a `conversation` field becomes `pending` (drop `reviewedAt`); add `setup: {at, file}` and `source: <project root>`; `installs` untouched.
  - `setup-draft.json`: `{record, hashes: {record, findings, document, draft}}` (SHA-256; `record` hashes the Review Record bytes or null). Delete an earlier one first.
  - Print order: notices, `deep mark` lines, `unmatched:`, `remove:`, `pending again:`, then `skill-review: setup draft: <file>`.
- **Do not:** edit `tests/skill-review/**`; write the Home Repo.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R78-06, R78-07, R78-08, R78-09, R78-10, R84-01, R84-02, R65-12, R59-27, R54-17; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S03 - setup-draft proposes Observations and Causes

- **Kind:** build
- **Goal:** `setup-draft` turns the findings of matched reviews into `Observation` and `Cause` records with their states, and shows each one.
- **Depends on:** S02
- **Tier:** delegate - the record shapes exist in `causes.mjs` and the state rules are pinned
- **Review:** required - parses model-written input, runs git, changes a persisted format
- **Scenarios:** `findings.json` causes are `{key, part, step, sentence, outcome, outcomeReason, fixType, fixReason, change, dismiss, match}`; observations are `{review, time, behavior, kind, outcomes:[{impact,outcome,reason}], causes:[key]}`
  - R78-11: Given one cause key used by Medium findings of two matched reviews, then the draft record holds 2 Observations, one per Conversation, and one `confirmed` Cause, and stdout holds `- C01 new -> confirmed (2 Observations)`
  - R78-12: Given one High finding for a cause, then it is `watching`; given one Critical, then `- C02 new -> confirmed (Critical)`
  - R78-13: Given a cause with `change` `<c>` named in the document and committed, observed in a Conversation started after that commit, then it is `changed` with `changeCommit` `<c>` (7 characters), `trackerCommitAt` its commit time, no chances, and stdout holds `- C01 new -> changed (<c>)`
  - R78-14: Given a cause with `dismiss` `{reason: "model habit", name: "gemini-4-neon"}`, then it is `dismissed` with both values and stdout holds `(model habit: gemini-4-neon)`
  - R78-15: Given a `notProposed` entry and a cause with outcome `Developer note`, then stdout holds `not proposed: Developer side: <heading>: <summary>` and the Cause is proposed with outcome `Developer note`
  - R78-16: Given a `change` hash that is not in the document, then `review-invalid: findings.json causes.1.change: not in the hand reviews` and no draft (failure)
  - R78-17: Given a `part change` cause that would be confirmed without `fixType`, then `review-invalid: findings.json causes.1.fixType: part change needs Fix type and reason` (failure)
  - R78-18: Given two findings of one review sharing a cause key, then `review-invalid: findings.json observations.2.causes: <key> already used by this review` (failure)
  - R78-19: Given a cause used only by findings of an unmatched review, then neither the findings nor the Cause is proposed
  - R84-03: Given the S02 format 1 record, then the first Observation is `O13` and the first Cause `C01`
  - R78-20: Given `time` `2026-11-24T01:41:04Z` and a log record at that second on line 7, then the Observation holds `time` `01:41:04` and `position` 7
  - R78-21: Given a record with a `watching` `C04` and a cause entry `match` `C04` with one finding, then `C04` gains the Observation and becomes `confirmed`, and no new Cause is made
  - R78-22: Then each shown finding prints `W<n> - <Impact>`, its behavior, one `- <impact>: <outcome> - <reason>` line per bad outcome, and `- Cause 1: C01 (new:<key>) <part> <step>: <sentence>`
- **Acceptance tests:** `tests/skill-review/p11-s03.test.mjs`
- **Files:** create `.github/tools/skill-review/src/setup-record.mjs`; edit `.github/tools/skill-review/src/setup.mjs`; edit `.github/tools/skill-review/src/causes.mjs`
- **Patterns:** `.github/tools/skill-review/src/causes.mjs:27 - newCause fields`; `.github/tools/skill-review/src/causes.mjs:273 - Observation record fields`; `.github/tools/skill-review/src/review.mjs:247 - proposal and state lines`
- **Decisions:**
  - `causes.mjs` only gains `export` on `newCause`. Use `idText`, `OUTCOMES`, `FIX_TYPES`, `higherImpact` (lock.mjs), `KINDS` (classify.mjs).
  - A `notProposed` entry is `{heading, summary}`, both text; other fields are ignored. An omitted optional field (`outcomeReason`, `fixType`, `fixReason`, `change`, `dismiss`, `match`) means null.
  - Checks, each `findings.json <list>.<1-based n>.<field>: <problem>`: text `key` (unique), `part`, `step`, `sentence`; known `outcome` (`no action` needs `outcomeReason`); not both `change` and `dismiss`; `dismiss.reason` `model habit` or `Harness limit` with a `name`; observation `review` and every cause key known (`unknown cause key <key>`); `behavior`; `kind` in `KINDS`; non-empty `outcomes` with known Impacts and text; `time` null or parseable. An unused cause is ignored.
  - `change`: `/^[0-9a-f]{7,40}$/`, its first 7 characters occur in the document, `git rev-parse --verify --short=7 <c>^{commit}` in the project root (else `unknown commit`), time from `git show -s --format=%cI`.
  - `W<n>` numbers the findings of matched reviews in file order; Observation IDs follow W order; Cause IDs follow first use. Record fields as `observationRecord`, `skill: 'incubate'`, `kind` from the finding, Handoff and Miss Label fields null, `area: []`; Impact is the highest outcome Impact.
  - `time` is stored as local `HH:mm:ss`; `position` is the first main-log line in `[time, time+60s)`, else null.
  - New Cause state: `dismiss` -> dismissed; else `change` -> changed; else confirmed on any Critical or 2 or more Observations; else watching. An existing Cause (`match`) moves only watching -> confirmed. No `chances` or `answers` are added.
  - Print after `unmatched:`: `not proposed:` lines, proposals, then `Causes` and `- <id> <before> -> <after>[ (<why>)]`.
- **Do not:** edit `tests/skill-review/**`; call `reviewRecord`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R78-11 to R78-22, R84-03; 13 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S04 - The setup draft passes the secret, privacy, and STE checks

- **Kind:** build
- **Goal:** no secret, copied log text, or over-long sentence reaches the setup draft.
- **Depends on:** S03
- **Tier:** delegate - reuses the three existing checks
- **Review:** required - touches secrets
- **Scenarios:** `setup-draft <dir>`
  - Q-privacy-13: Given a behavior holding `sk-test-9f8e7d6c5b4a`, then that string is in neither stdout nor `setup-draft.json`, and `[secret removed]` is in both
  - Q-privacy-14: Given a behavior copying 8 consecutive words of a matched Conversation Log, then `review-invalid: privacy O<nn> description: <problem>`, exit 1, and no draft (failure)
  - Q-ste-05: Given an outcome `reason` of 23 words, then `review-invalid: ste O<nn> outcomes.1.reason: 23 words, limit 20` and no draft (failure)
  - Q-ste-06: Given a `notProposed` summary of 30 words, then `review-invalid: ste notProposed.1.summary: 30 words, limit 25` and no draft (failure)
  - R64-38: Given a `not proposed` summary holding `password=hunter2`, then the printed line shows `password=[secret removed]`
- **Acceptance tests:** `tests/skill-review/p11-s04.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/setup.mjs`; edit `.github/tools/skill-review/src/setup-record.mjs`
- **Patterns:** `.github/tools/skill-review/src/review.mjs:353 - STE then privacy, refusing before any write`
- **Decisions:**
  - Mask first: `mapStrings(x, (t) => maskSecrets(t).text)` over the draft `observations`, `causes`, and `notProposed`; `installs` is never masked.
  - STE: `steProblems({locked: {}, record: draft, stored: read, changes: null})`, plus `sentencesOf`/`wordsIn` (25 words) over each `notProposed` summary. Line: `skill-review: review-invalid: ste <where>: <count> <kind>, limit <limit>`. No rewrite count: it refuses until the text passes.
  - Privacy after STE: `privacyProblems(draft, read, {logFiles: <every matched Conversation's log files>, conversation: ''})`, plus the same check on `notProposed` summaries. Line: `skill-review: review-invalid: privacy <ID> <field>: <problem>`.
- **Do not:** edit `tests/skill-review/**`; change `ste.mjs` or `privacy.mjs` behavior for existing callers.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets Q-privacy-13, Q-privacy-14, Q-ste-05, Q-ste-06, R64-38; 5 target tests run
- **Stop and report if:** a file outside Files or `privacy.mjs` must change; a locked test looks wrong; the same failure after 3 attempts.

## S05 - setup-approve writes and commits the setup

- **Kind:** build
- **Goal:** `setup-approve <dir>` writes exactly the shown draft to the Review Record and `ledger.md`, and commits only those two files.
- **Depends on:** S04
- **Tier:** delegate - mirrors `approve`
- **Review:** required - writes and commits the Home Repo
- **Scenarios:** after `setup-input` and a good `setup-draft` over the S02 format 1 record
  - R78-23: When `setup-approve <dir>` runs, then the record and `ledger.md` are written, no `summaries/` file exists, and the new Home commit has subject `docs(skill-review): set up from hand reviews` and holds only those two paths
  - R84-04: Then the record has no `legacy`, `O01`-`O12`, or reviewed line; both Handoffs are `pending`; and the `installs` JSON equals the one before
  - R78-24: Then `pool incubate` run in `<pw>` lists no marked Conversation
  - R78-25: Then `ledger.md` shows the `changed` Cause as `changed, installed at commit time`
  - R78-26: Then after `review-input` and `lock` of another `incubate` Conversation, `recheck` asks about the `changed` Cause
  - R78-27: Given `findings.json` edited after the draft, then `review-invalid: setup-draft.json: findings.json changed; rerun setup-draft` and no file or commit changes (failure)
  - R78-28: Given the Review Record changed after the draft, then the line names `the Review Record` and nothing is written (failure)
  - R78-29: Given a draft and no `setup-approve`, then the Home Repo is unchanged and `setup-input` still succeeds (failure)
  - R78-30: Given an approved setup, when `setup-approve <dir>` runs again, then `skill-review: setup already done` and no new commit
  - R63-13: Then `<pw>` `git status --porcelain` is the same before `setup-input` and after `setup-approve`
  - Q-offline-02: Given every child process preloaded with `tests/skill-review/fixtures/block-network.mjs`, then the three setup commands exit 0 and no network marker exists
  - R78-31: Given a Home `pre-commit` hook that fails, then `skill-review failed: commit-failed: <detail>` and `record: <file>` lines name both files (failure)
- **Acceptance tests:** `tests/skill-review/p11-s05.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/setup.mjs`; edit `.github/tools/skill-review/src/approve.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/approve.mjs:130 - refusals, write order, commit, output lines`
- **Decisions:**
  - `approve.mjs` only gains `export` on `replaceFile` and `commitPaths`.
  - Preconditions are `setupChecks`. A missing `meta.json`, `setup-draft.json`, or `findings.json` is `input-missing: <file>`.
  - Refusals compare the four hashes; names in the line: `the Review Record`, `findings.json`, `the hand reviews`, `the draft record`.
  - Write `skill-review/ledger.md` (`maskLines(renderView(record, now)).text`) first, then `skill-review/review-record.json` (2-space JSON plus newline) as drafted. No Executive Summary.
  - Success line: `skill-review: committed <sha>`.
- **Do not:** edit `tests/skill-review/**`; change `approve` behavior.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R78-23 to R78-31, R84-04, R63-13, Q-offline-02; 12 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S06 - search-input writes the Conversations to compare

- **Kind:** build
- **Goal:** `search-input <skill> <statement>` writes a folder holding the statement, the search instructions, and one masked digest per Conversation that used the skill.
- **Depends on:** none
- **Tier:** delegate - mirrors `pool` and `review-input`
- **Review:** required - parses Conversation Logs, handles secrets, deletes a folder
- **Scenarios:** `<proj>` has `incubate` Conversations; the command is `search-input incubate "<statement>" --out <dir>`
  - R79-01: Given 2 idle Conversations (one marked `deep`), one running, one in another folder, and one that did not use `incubate`, then `<dir>` holds `K1.md` and `K2.md` only, newest start first, `meta.json` lists both, and stdout holds `skill-review: search folder: <dir>` and `skill-review: 2 Conversations to compare`
  - R79-02: Then each `K<n>.md` holds its start time and the typed Developer and assistant text with `HH:mm:ss` times, and no tool result or the Review Record text
  - R79-03: Then `statement.txt` holds the statement and `instructions.md` holds `search-result.json`, `at most 3`, `at most 20 words`, and `"candidates": []`
  - R79-04: Given a statement of only spaces, then `skill-review failed: empty-statement`, exit 1, and no `<dir>` (failure)
  - R79-05: Given no Conversation that used the skill, then `skill-review: no Conversation matches the statement` and no `<dir>`
  - R79-06: Given `search-input pul-work "x"`, then `skill-review failed: unknown-skill: pul-work` and the known skills (failure)
  - R64-39: Given a log holding `sk-test-9f8e7d6c5b4a`, then no file in `<dir>` holds it
  - R65-13: Given a log with an unknown record type, then stdout holds its `notice: unknown-record:` line and `meta.json` `notices` holds it
  - R67-16: Given no `WORKFLOW_HOME`, then the `home-layout-required` line (failure)
  - R79-07: Given `<dir>` with an unrelated file and no search `meta.json`, then `skill-review failed: out-not-empty: <dir>` and the file remains (failure)
- **Acceptance tests:** `tests/skill-review/p11-s06.test.mjs`
- **Files:** create `.github/tools/skill-review/src/search.mjs`; create `.github/tools/skill-review/src/search-rules.md`; edit `.github/tools/skill-review/src/pool.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/review-input.mjs:106 - check order, own-folder replace, copied rules file`; `.github/tools/skill-review/src/transcript.mjs:25 - clockOf`
- **Decisions:**
  - Check order: Home layout; record; both arguments present (`usage`); known skill; statement trimmed non-empty (the line is exactly `skill-review failed: empty-statement`).
  - `buildPools` gains `includeDeep` (default false); search passes true.
  - Default folder `<tmpdir>/skill-review-search-<project>-<skill>`; replace only when empty or `meta.json` `kind` is `search`.
  - `meta.json`: `{kind: 'search', skill, projectRoot, createdAt, notices, candidates: {"K1": {harness, id, file}}}`.
  - Digest: `# K<n>`, `Started: <localTime>`, then per main-log record: role `user` (not `isMeta`) or `assistant` with non-empty text from `classify`, as `<clockOf> user|assistant: <text on one line>`, the whole text, masked with `maskLines`.
  - `search-rules.md` (copied as `instructions.md`): read `statement.txt` and every `K<n>.md` in this folder and no other file; compare by meaning; write only `search-result.json` as `{"candidates": [{"ref": "K1", "reason": "...", "quote": {"time": "HH:mm:ss", "text": "..."}}]}`, best match first, at most 3; `reason` is one Simplified Technical English sentence of at most 20 words saying why it matched; `quote` is optional, at most 25 words copied from one line; when nothing matches write `{"candidates": []}`.
- **Do not:** edit `tests/skill-review/**`; include the Review Record or deep marks in the folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R79-01 to R79-07, R64-39, R65-13, R67-16; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S07 - search-show lists the candidates and the search spend

- **Kind:** build
- **Goal:** `search-show <dir>` checks the search result and prints the spend, at most 3 candidates, and a pool file that `pick` can use.
- **Depends on:** S06
- **Tier:** delegate - mirrors the `pool` lists and the reviewer spend count
- **Review:** required - parses model-written input
- **Scenarios:** `<dir>` from `search-input`, a written `search-result.json`; the command is `search-show <dir> --out <pool file>`
  - R79-08: Given candidates `K2` then `K1`, then entries `1.` and `2.` follow that order, each with start time, Harness, opening request, and `Why it matched: <reason>`, and the pool file `entries` map `1` and `2` to them
  - Q-recognition-search: Then every candidate line shows the start time `YYYY-MM-DD HH:mm`, the Harness, and the quoted opening request
  - R79-09: Given `{"candidates": []}`, then `skill-review: no Conversation matches the statement` and no pool file, and an older pool file at that path is removed
  - R79-10: Given 4 candidates, an unknown `ref`, or a repeated `ref`, then `review-invalid: search-result.json candidates...` and no pool file (failure)
  - Q-ste-07: Given a reason of 23 words, then `review-invalid: ste candidates.1.reason: 23 words, limit 20` (failure)
  - R79-11: Given a quote found at its time, then the entry shows `"<quote>" (HH:mm:ss)`; given one not found, then `notice: quote-not-found: K1 <time>` and the entry shows no quote
  - R64-40: Given a reason and quote holding a secret, then stdout shows `[secret removed]` and never the secret
  - R80-01: Given `K1` marked `deep` with a summary `path`, then it shows with no number, then `reviewed deep <date> in <path>; it cannot be reviewed again`, and the other candidate is `1.`
  - R80-02: Given a setup mark, then the line names `docs/research/incubate-session-review.md#<heading>`
  - R80-03: Given every candidate `deep`, then each shows its line, then `skill-review: no Conversation picked; nothing reviewed`, and no pool file (failure)
  - R75-29: Given a Copilot `task` call and a Claude subagent log whose prompts name `<dir>`, then `skill-review: search spend: <their summed tokens> tokens` prints before the first entry
  - R75-30: Given no such subagent log, then `skill-review: search spend: unknown`
  - Q-offline-03: Given the network block preload, then `search-input` and `search-show` exit 0 and no network marker exists
- **Acceptance tests:** `tests/skill-review/p11-s07.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/search.mjs`; edit `.github/tools/skill-review/src/reviewer-spend.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/pool.mjs:166 - entry facts, numbering, pool file`; `.github/tools/skill-review/src/reviewer-spend.mjs:104 - subagent logs naming a folder`
- **Decisions:**
  - `reviewer-spend.mjs` exports `agentSpend(dir, createdAt, agentType, env)`; `agentType` null counts every subagent whose prompt names `dir`. `reviewerSpend` calls it with `skill-reviewer` and keeps its result.
  - A bad result is `skill-review: review-invalid: search-result.json <where>: <problem>`; the STE line is as in Q-ste-07, and more than one sentence is `<n> sentences, limit 1`.
  - Entry text is `conversationFacts(conv, skill, record).text`. Lines: `<n>. <text>` or, when deep, `- <text>`; `   Why it matched: <reason>[ "<quote>" (<time>)]`; `   reviewed deep <date> in <path>; it cannot be reviewed again`. Non-deep entries number 1, 2, 3.
  - Check a quote with `findQuote({harness, logFiles: [file]}, time, maskSecrets(text).text)`, because the lookup reads masked log text; print it through `quote()` from `entries.mjs`.
  - No match and all-`deep` results exit 0.
  - Print order: spend, notices, entries, `skill-review: pool file: <file>`. Default pool file is the `pool` command's path for that skill. Remove it before any check.
  - Pool file: `{skill, entries, pool: [], notices: <meta.notices>, search: {dir, spend}}`, `spend` `{tokens, minutes}` or null.
- **Do not:** edit `tests/skill-review/**`; change `pool` output.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R79-08 to R79-11, R80-01 to R80-03, R75-29, R75-30, R64-40, Q-ste-07, Q-recognition-search, Q-offline-03; 13 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S08 - A search pick continues the run and counts the search spend

- **Kind:** build
- **Goal:** a Conversation picked from a search runs like any pick, with `Picked from: search` and the search spend in `Spend:`.
- **Depends on:** S07
- **Tier:** delegate - small changes to `pick`, `observation-review`, and `approve`
- **Review:** required - changes a public interface
- **Scenarios:** a pool file written by `search-show`
  - R79-12: When `pick incubate 1 --pool <file>` runs, then it prints `picked: <Harness> <ID>` and the pool file `picked.from` is `search`
  - R79-13: When the answer is `R`, then `skill-review failed: bad-answer: R` (failure)
  - R79-14: When the answer is `none`, then `skill-review: no Conversation picked; nothing reviewed` and the Home Repo has no new commit
  - R60-51: Given that pick, when `observation-review --pool` and `approve` run, then the draft and written summaries hold `Picked from: search`
  - R75-31: Given search spend 1000 tokens and a reviewer log of 500 tokens, then both summaries hold `Spend: 1500 tokens, <summed minutes> minutes`
  - R75-32: Given a search spend of null, then `Spend: unknown` and `notice: reviewer-log-missing`
  - R75-33: Given a `pool` command pick, then `Spend:` counts the reviewer only
- **Acceptance tests:** `tests/skill-review/p11-s08.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/pick.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/approve.mjs`
- **Patterns:** `.github/tools/skill-review/src/review.mjs:127 - PICK_FROM and pickedFrom`; `.github/tools/skill-review/src/approve.mjs:156 - Spend is counted again at approve`
- **Decisions:**
  - `pick`: a pool file with a `search` key gives `from: 'search'` for a listed number and `bad-answer` for `R`.
  - `PICK_FROM` also accepts `search`.
  - When `from` is `search`, the total is reviewer spend plus pool `search.spend`; null when either is null. `draftHashes` stores `search: <pool search.spend or null>` only then, and `approve` adds it to the recounted reviewer spend.
  - A null total keeps today's `Spend: unknown` line and `MISSING_LOG_NOTICE`.
- **Do not:** edit `tests/skill-review/**`; give the reviewer the pick facts.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R79-12, R79-13, R79-14, R60-51, R75-31, R75-32, R75-33; 7 target tests run
- **Stop and report if:** a file outside Files must change; a P10 test fails; a locked test looks wrong; the same failure after 3 attempts.

## S09 - A commit-only skill use is a Handoff writing end

- **Kind:** build
- **Goal:** a writing-skill use that only committed an artifact counts as its writing end.
- **Depends on:** none
- **Tier:** delegate - one new touch source in `handoffs.mjs`
- **Review:** required - test literal in product code
- **Scenarios:** `<proj>` holds a graduated incubation committed at time T; no log record writes it with an edit tool; a later `brain-storm` Conversation reads it
  - R55-68: Given a Copilot `incubate` use with a `powershell` `git commit -m x` call 1 second before T, when `review-input brain-storm` runs for the reader, then `meta.json` `handoffs` lists the incubation
  - R55-69: Given a Claude Code `incubate` use with a `Bash` call `git add f && git commit -m x` before T, then the same
  - R55-70: Given the commit call 10 minutes before T, then `handoffs` is empty (boundary)
  - R55-71: Given the commit call inside a `pull-work` use, then `handoffs` is empty (failure)
  - R55-72: Given a `git status` call at T and no commit call, then `handoffs` is empty (failure)
- **Acceptance tests:** `tests/skill-review/p11-s09.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/handoffs.mjs`
- **Patterns:** `.github/tools/skill-review/src/handoffs.mjs:68 - touchesIn`; `.github/tools/skill-review/src/handoffs.mjs:108 - git log of an artifact`
- **Decisions:**
  - `touchesIn` with `write: true` also returns a touch for a shell record in the skill's use whose command matches `/\bgit\b[^\n;&|]*\bcommit\b/` when `git log --all --format=%cI -- <artifact>` has a committer time in `[t - 2s, t + 120s]`, `t` the record time. The touch time is `t`.
  - Shell records: Copilot `tool.execution_start` with `data.toolName` `powershell`, `bash`, or `shell` and string `data.arguments.command`; Claude `assistant` `tool_use` named `Bash` or `PowerShell` with string `input.command`.
  - Run git at most once per artifact per call; a git failure means no commit touch. Read touches are unchanged.
- **Do not:** edit `tests/skill-review/**`; change `records.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R55-68 to R55-72; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S10 - Wire setup and targeted search into the skill

- **Kind:** build
- **Goal:** the `skill-review` skill runs `setup` and the targeted search with the new commands, and the READMEs describe both.
- **Depends on:** S05, S08
- **Tier:** main - model instructions need judgment
- **Review:** required - changes a public interface; no mutation gate
- **Scenarios:** read `.github/skills/skill-review/SKILL.md` unless named
  - R78-32: Then it names `setup-input`, `setup-draft`, and `setup-approve` in that first-use order, each in a code span
  - R78-33: Then it holds `Read only docs/research/incubate-session-review.md`, `findings.json`, and `Only the answer \`approve all\` runs \`setup-approve`
  - R78-34: Then it holds every `findings.json` field name: `reviews`, `causes`, `observations`, `notProposed`, `heading`, `start`, `change`, `dismiss`, `match`, `kind`
  - R79-15: Then it names `search-input` and `search-show` in that first-use order and holds `general-purpose`, `instructions.md`, and `only the search folder path`
  - R79-16: Then it no longer holds `is not built yet`, and its `argument-hint` holds `<statement>` and `setup`
  - R80-04: Then it holds `it cannot be reviewed again`
  - R79-17: Then `.github/skills/skill-review/README.md` names `setup` and `<statement>`
- **Acceptance tests:** `tests/skill-review/p11-s10.test.mjs`
- **Files:** edit `.github/skills/skill-review/SKILL.md`; edit `.github/skills/skill-review/README.md`; edit `README.md`
- **Patterns:** `.github/skills/skill-review/SKILL.md:26 - numbered steps, one command per step, printed lines shown as printed`
- **Decisions:**
  - Add the new text after section 7 so the first use of the existing commands keeps its order; step 1.3 sends a statement to the search section and `setup` to the setup section. No code span uses `prepare`, `slice`, or `finish`.
  - Search: `search-input <skill> "<statement>" --out <search folder>`; dispatch one `general-purpose` subagent (a mid-tier model where the Harness lets you choose) with a prompt that is only the search folder path and `follow instructions.md`; `search-show <search folder> --out <pool file>`; fix a `review-invalid` line through the same subagent; then ask for a number or `none` and run `pick`. No pool file line ends the run. Continue at step 3.
  - Setup: `setup-input`; read only the document; write `findings.json` (show the full shape, with `notProposed` entries `{heading, summary}`, and: one `change` per cause whose fix the Signal Tracker lists, `dismiss` for a confirmed model habit, Developer-side findings only with a workflow `Cause` and outcome `Developer note`, else `notProposed`); `setup-draft`; show every printed item as one Checkpoint; apply each Developer change by editing `findings.json` and rerun; `setup-approve` only on `approve all`; stopping writes nothing.
- **Do not:** edit `tests/skill-review/**`; add or edit an agent file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R78-32, R78-33, R78-34, R79-15, R79-16, R79-17, R80-04; 7 target tests run
- **Stop and report if:** a file outside Files must change; a P10 test fails; a locked test looks wrong; the same failure after 3 attempts.

## S11 - setup-draft refuses invalid cause and finding entries

- **Kind:** build
- **Goal:** a `findings.json` entry that would record a wrong or untraced `Cause` or `Observation` stops `setup-draft` with one line.
- **Depends on:** none
- **Tier:** delegate - adds checks beside the existing ones
- **Review:** required - parses model-written input, changes a persisted format
- **Scenarios:** `setup-draft <dir>`; each refusal is `skill-review: review-invalid: findings.json <where>: <problem>`, exit 1, no draft, both repos unchanged
  - R78-35: Given a watching `C04` and two cause entries `recap` then `again`, each with `match` `C04` and each used by one finding of one review, then `causes.2.match: C04 already matched by recap` (failure)
  - R78-36: Given a `part change` cause with a committed `change` named in the document and no `fixType`, then `causes.1.fixType: part change needs Fix type and reason` (failure)
  - R78-37: Given a cause with `fixType` `banana` and one Medium finding, then `causes.1.fixType: unknown Fix type` (failure)
  - R78-38: Given an observation with `causes` `[]`, then `observations.1.causes: needs a cause` (failure)
  - R78-39: Given `causes` whose first entry is `null`, then `causes.1: not an object` (failure)
- **Acceptance tests:** `tests/skill-review/p11-s11.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/setup-record.mjs`
- **Patterns:** `.github/tools/skill-review/src/setup-record.mjs:41 - causeProblem checks`; `.github/tools/skill-review/src/causes.mjs:89 - unknown Fix type`
- **Decisions:**
  - Every non-object entry of `causes` is refused, used or not. Other checks of an unused cause stay skipped.
  - Among used causes, one existing Cause ID can be the `match` of one entry only.
  - A given (non-null) `fixType` must be in `FIX_TYPES`.
  - An empty `causes` list of an observation is refused after the list check.
  - The `part change needs Fix type and reason` check applies to a Cause that ends `confirmed` or `changed`.
- **Do not:** edit `tests/skill-review/**`; change `causes.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R78-35 to R78-39; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S12 - setup-draft applies the fields and actions of a matched Cause

- **Kind:** build
- **Goal:** a cause entry that matches a stored `Cause` gives it its outcome and fix fields, and its `dismiss` or `change` is applied or refused, never ignored.
- **Depends on:** S11
- **Tier:** delegate - mirrors `giveFields` and `dismissCause`
- **Review:** required - parses model-written input, changes a persisted format
- **Scenarios:** `setup-draft <dir>`; the record holds `C04` with one Medium `Observation` `O13`; one cause entry has `match` `C04` and one Medium finding
  - R78-40: Given a watching `part change` `C04` with no `fixType` and no `fixReason`, and an entry that gives both, then `C04` is `confirmed`, holds both, keeps its description, and stdout holds `- C04 watching -> confirmed (2 Observations)`
  - R78-41: Given a watching `C04` and an entry with `dismiss` `{reason: "model habit", name: "gemini-4-neon"}`, then `C04` is `dismissed` with both values, counts the new Observation, and stdout holds `- C04 watching -> dismissed (model habit: gemini-4-neon)`
  - R78-42: Given a confirmed `C04` and an entry with a committed `change` `<c>` named in the document, then `C04` is `changed` with `changeCommit` and `trackerCommitAt`, and stdout holds `- C04 confirmed -> changed (<c>)`
  - R78-43: Given a changed `C04` and an entry with `dismiss`, then `review-invalid: findings.json causes.1.dismiss: cannot dismiss a changed Cause` and no draft (failure)
  - R78-44: Given a dismissed `C04` and an entry with `change`, then `review-invalid: findings.json causes.1.change: cannot change a dismissed Cause` and no draft (failure)
- **Acceptance tests:** `tests/skill-review/p11-s12.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/setup-record.mjs`
- **Patterns:** `.github/tools/skill-review/src/causes.mjs:171 - dismissCause state rule and message`; `.github/tools/skill-review/src/causes.mjs:206 - giveFields`
- **Decisions:**
  - Each non-null `outcome`, `outcomeReason`, `fixType`, `fixReason` of a matching entry replaces the stored value. `part`, `step`, and `description` stay.
  - `dismiss` and `change` apply to a new, watching, or confirmed Cause. Any other stored state is refused: `causes.<n>.<dismiss|change>: cannot <dismiss|change> <a|an> <state> Cause`.
  - A matched entry without `dismiss` or `change` keeps today's state rule: watching -> confirmed only.
- **Do not:** edit `tests/skill-review/**`; change `causes.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R78-40 to R78-44; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.
