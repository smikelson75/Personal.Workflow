# P15 - Handoff re-read hint and left-out setting commands

- **Outcome:** the reviewer's input holds one `Handoff re-read:` line for each Handoff read 3 or more times in one context of one use, with its revision count, and holds no line of a `/model`, `/effort`, or `/fast` command or its reply; such a command is never a Pool entry's opening request.
- **Covers:** R112 (the Handoff count and the re-read line), R105 (model and effort commands), R75 (the re-read line in the reviewer's input), R74 (opening request skips left-out commands), R55 (the re-read hint is the reviewer's judgement).
- **Invariants:**
  - ES modules (`.mjs`), Node built-ins only, no dependencies, no network modules and no `fetch`.
  - Code in `.github/tools/skill-review/src/`; `cli.mjs` `main(argv, env, cwd)` returns `{lines, code}`.
  - Only `approve`, `setup-approve`, `record-install`, `fix-commit`, `fix-finish`, and `fix-undo` write the Home Repo. `review-input` writes only its own input folder.
  - Times come from `SKILL_REVIEW_NOW` when set. Tests pass `TZ=UTC` and a temporary `WORKFLOW_HOME`, `SKILL_REVIEW_COPILOT_HOME`, and `SKILL_REVIEW_CLAUDE_HOME`.
  - Left-out command (S02, `records.mjs` `leftOutCommands`): a Claude Code `user` record whose string content, or first `text` item, holds `<command-name>/model</command-name>`, `<command-name>/effort</command-name>`, or `<command-name>/fast</command-name>` (the leading `/` optional, the name trimmed), with or without `<command-args>`. Its output is each following record, skipping records whose `recordClass` is `ignore` or `unknown` and unreadable lines, while the record is a `user` record whose string content or first `text` item starts with `<local-command-stdout>` or `<local-command-stderr>`; the output stops at the first other record.
  - A scenario rewritten by the `test-fix` cards S01 or S06 and restored by a card that is not `completed` is added to `{regression-exclude}` at dispatch.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/skill-review/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R112-09]`
  - count: the tap `ok` and `not ok` lines whose title starts with a target `[ID]`
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R29-01] Glossary defines the 13 added terms with Slice and Card separate` - owner outside this plan (Glossary term cap; see plan Carry-forward)
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (home-repo-workflow fixture and Glossary `Retired by` links)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (home-repo-workflow R47 vs the `pwf` rename in `a760c8f`)
- **Not expressible:**
  - R105 Copilot CLI `/model`: no local Copilot CLI Conversation Log records a `/model` command, so no record shape is known to test; its `session.model_change` is already left out (R105-02).
  - R105 "never quoted as the Developer's words": the reviewer never sees the command (S02), so it cannot quote it; no further marker.
  - R112 and R55: that the reviewer decides whether a `restated or re-verified` `Observation` follows the hint is reviewer judgment; S04 tests the agent text by marker.
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/**/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs" > <tap file>`, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <tap file> --phase-file .workflow/plans/skill-review/phase-15.md <scenario IDs of S02-S05>`
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Rewrite the locked /model assertion

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the locked test `[R105-04]` expects a Claude Code `/model` command line to be left out of `transcript.md`, and nothing else in the locked tests changes.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to an engineer agent
- **Review:** none
- **Restores:** R105-04 (by S02); finding: R105 now leaves out the `/model` command record with its output, and `[R105-04]` asserts the command line stays
- **Acceptance tests:** `tests/skill-review/p13-s03.test.mjs`
- **Files:** none
- **Decisions:**
  - Retitle `[R105-04]` to `[R105-04] a Claude Code /model command and its Set model to output are both dropped`.
  - Replace the assert that some line matches `/user: .*\/model/` with an assert that no `transcript.md` line holds `/model` or `<command-name>`. Keep the `Set model to` and `a reply` asserts.
- **Do not:** change any other test, fixture record, or assert; add tests.

## S02 - Leave model and effort commands out of the transcript

- **Kind:** build
- **Goal:** `review-input` writes no `transcript.md` line for a Claude Code `/model`, `/effort`, or `/fast` command or for any record of its output.
- **Depends on:** S01, S06
- **Tier:** senior - creates `leftOutCommands`, which S03 builds on
- **Review:** required - creates a shared structure later cards build on
- **Scenarios:** `review-input incubate claude <ID>`, reading `transcript.md` and every file in the input folder
  - R105-09: Given a `/effort` command with arguments `medium` followed by its reply `<local-command-stdout>Set effort level to medium (saved as your default for new sessions): Balanced approach with standard implementation and testing</local-command-stdout>`, then no line holds `/effort`, `<command-name>`, or `Set effort level`
  - R105-10: Given a `/model` command with arguments `haiku` followed by the reply `<local-command-stdout>Set model to Haiku 5.5</local-command-stdout>`, then no line holds `/model`, `haiku`, or `Haiku 5.5`
  - R105-11: Given a `/fast` command followed by the reply `<local-command-stdout>ZEBRA-FAST-REPLY</local-command-stdout>`, then no line holds `/fast` or `ZEBRA-FAST-REPLY`
  - R105-12: Given a `/effort` command whose content is a one-item array with a `text` item, followed by a reply `<local-command-stderr>ZEBRA-ERR</local-command-stderr>` and then a `file-history-snapshot` record and a second reply `<local-command-stdout>ZEBRA-TWO</local-command-stdout>`, then no line holds `/effort`, `ZEBRA-ERR`, or `ZEBRA-TWO`
  - R105-13: Given a `/model` command and its reply followed by the typed message `use opus for the next part`, then the transcript holds `user: use opus for the next part` (failure)
  - R105-14: Given a `/help` command followed by `<local-command-stdout>ZEBRA-HELP</local-command-stdout>`, then the transcript holds a `user:` line with `/help` and a line with `ZEBRA-HELP` (failure)
- **Acceptance tests:** `tests/skill-review/p15-s02.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/records.mjs`; edit `.github/tools/skill-review/src/transcript.mjs`
- **Patterns:** `.github/tools/skill-review/src/transcript.mjs:53 - claudeLines user-record branches`; `.github/tools/skill-review/src/transcript.mjs:169 - renderTranscript per-file loop`; `.github/tools/skill-review/src/entries.mjs:80 - commandText reads <command-name> and <command-args>`
- **Decisions:**
  - `records.mjs` exports `leftOutCommands(recs)`: `recs` is the array of parsed records of one Claude Code log file in line order (`null` for an unreadable line); it returns a `Set` of the array indexes that are a left-out command or its output, as the phase Invariants define them. It uses `recordClass` from `record-types.mjs` to skip `ignore` and `unknown` records while it looks for output.
  - `renderTranscript` calls `leftOutCommands` once per Claude Code file and gives no line for an index in the set. Copilot CLI files are unchanged.
  - The existing `MODEL_SETTING_PREFIX` check stays.
  - Every other command record and its output stays as today.
- **Do not:** edit `tests/skill-review/**`; edit any file but `records.mjs` and `transcript.mjs`; change Copilot CLI rendering; change `models.mjs` (Model Settings for `Ran on:` still read the `Set model to` record).
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R105-04, R105-09 to R105-14; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S03 - A left-out command is never the opening request

- **Kind:** build
- **Goal:** a Pool entry's opening request skips a Claude Code left-out command and its output and shows the next typed Developer message.
- **Depends on:** S02
- **Tier:** junior - one skip in an existing loop with a pinned helper
- **Review:** none
- **Scenarios:** `skill-review pool <skill>` in a temporary Project Repo, reading the entry's opening request in stdout
  - R105-15: Given a skill use whose first typed Developer line is the command `/model` with arguments `haiku`, followed by its reply and then the typed message `review the plan`, then the opening request is `review the plan`
  - R105-16: Given a skill use whose first typed lines are `/effort` with arguments `high`, its reply `<local-command-stdout>Set effort level to high</local-command-stdout>`, and then `explore an idea`, then the opening request is `explore an idea` and not `Set effort level to high`
  - R74-24: Given a skill use whose first typed line is the command `/help` and then `explore an idea`, then the opening request is `/help` (failure)
- **Acceptance tests:** `tests/skill-review/p15-s03.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/entries.mjs`
- **Patterns:** `.github/tools/skill-review/src/entries.mjs:96 - openingRequest Claude Code loop`; `.github/tools/skill-review/src/records.mjs - leftOutCommands (S02)`
- **Decisions:**
  - `openingRequest` for Claude Code parses the whole `conv.lines` once, calls `leftOutCommands` on the parsed records, and skips a line whose index (line number minus 1) is in the set before the `isTypedClaudeUser` check.
  - The Copilot CLI branch is unchanged.
- **Do not:** edit `tests/skill-review/**`; edit any file but `entries.mjs`; change `commandText` or the correction-signal rule.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R105-15, R105-16, R74-24; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S04 - Handoff re-read line in the reviewer's input

- **Kind:** build
- **Goal:** `review-input` writes `handoff-rereads.md` with one `Handoff re-read:` line for each given Handoff read 3 or more times in one context of one use, and the reviewer agent reads it as a hint.
- **Depends on:** none
- **Tier:** senior - per-context counting and git revision counting need judgment on the log walk
- **Review:** required - spawns git processes
- **Scenarios:** `review-input behavior-spec <claude|copilot> <ID>` in a temporary Project Repo where an earlier `brain-storm` Conversation wrote and committed `.workflow/sessions/context-2026-12-01-0907.md` with `Status: final`; reading every file in the input folder. Line form: `Handoff re-read: .workflow/sessions/context-2026-12-01-0907.md was read <n> times with no compaction between. Revisions after it was written: <r>.`
  - R112-09: Given 4 reads of the Session in one Claude Code `behavior-spec` use with a `compact_boundary` after the second, then the input folder holds no `handoff-rereads.md` and no file holds `Handoff re-read:`
  - R112-10: Given 2 reads, a `compact_boundary`, then 3 reads in one use, then `handoff-rereads.md` holds exactly the line with `3 times` and `Revisions after it was written: 0.`
  - R112-11: Given 5 reads in one use with no compaction, then the line shows `5 times` and `0.`
  - R112-12: Given 2 commits change the Session after the `brain-storm` commit and before the use's last record, 1 commit after it, and 3 reads in the use, then the line shows `3 times` and `Revisions after it was written: 2.`
  - R112-13: Given 2 commits change the Session after the `brain-storm` commit and 2 reads in the use, then no file holds `Handoff re-read:` or `Revisions after it was written` (failure)
  - R112-14: Given 2 reads in each of two `behavior-spec` uses of one Conversation, then no `handoff-rereads.md` (failure)
  - R112-15: Given a Copilot CLI `behavior-spec` use with a `session.compaction_start` and no complete, then 3 reads, then the line shows `3 times`
  - R112-16: Given a Copilot CLI use with 2 reads, a `session.compaction_complete`, then 2 reads, then no `handoff-rereads.md` (failure)
  - R112-17: Given `pull-work` reads `.workflow/plans/alpha/plan.md`, `.workflow/plans/alpha/phase-01.md`, and `.workflow/plans/alpha/plan.md` again in one use after `work-planner` wrote the folder, when `review-input pull-work claude <ID>` runs, then the line names `.workflow/plans/alpha/` with `3 times`
  - R112-18: Given `.github/agents/skill-reviewer.agent.md`, then it names `handoff-rereads.md` and `restated or re-verified`
- **Acceptance tests:** `tests/skill-review/p15-s04.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/handoffs.mjs`; edit `.github/tools/skill-review/src/review-input.mjs`; edit `.github/agents/skill-reviewer.agent.md`
- **Patterns:** `.github/tools/skill-review/src/handoffs.mjs:163 - readsInUse walk and read test`; `.github/tools/skill-review/src/handoffs.mjs:152 - revisionsAfter git log`; `.github/tools/skill-review/src/review-input.mjs:216 - mode-rules.md written only when needed`
- **Decisions:**
  - `handoffsReadBy` adds `reread: {n, r}` or `reread: null` to each returned Handoff. `meta.json` `handoffs` entries are unchanged.
  - A read is one record in a use of `skill` in the reviewed Conversation's main log with a non-write touch matching the artifact (`classify` and `matchesArtifact`, as in `readsInUse`). A completed compaction (Claude Code `system` with subtype `compact_boundary`; Copilot CLI `session.compaction_complete`) sets the count to 0; `session.compaction_start` changes nothing. `n` is the highest count over every context of every use; reads of different uses never add. `reread` is set only when `n >= 3`.
  - `r` uses the first use, in log order, that reaches `n`. Use end: the `timestamp` of that use's last record that has one. Write time: the latest write touch by the writing skill (`touchesIn`, `write: true`) at or before that use's start. List `git log --reverse --format=%H %cI -- <artifact without trailing />` in the Project Repo; the write commit is the first entry whose time, in whole seconds, is at or after the write time in whole seconds; `r` counts the later entries whose time, in whole seconds, is at or before the use end in whole seconds. When no write commit is found, `r` is 0.
  - `review-input` writes `handoff-rereads.md` only when a Handoff has `reread`: one line per such Handoff, in the Handoff order, exactly `Handoff re-read: <artifact> was read <n> times with no compaction between. Revisions after it was written: <r>.`, `<artifact>` as in `meta.json`, final newline.
  - The agent file adds to Inputs: `- \`handoff-rereads.md\`: when present, one line for each Handoff the skill read 3 or more times in one context. It is a hint, not an Observation: decide from the transcript whether a \`restated or re-verified\` efficiency entry follows.`
  - `findHandoffs` and its `artifact-reread` flag are unchanged.
- **Do not:** edit `tests/skill-review/**`; edit any file outside Files; change the `handoffs/` artifact text; add the line to `transcript.md`, `meta.json`, the pool file, or any Home Repo file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R112-09 to R112-18; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S05 - The hint and left-out commands stay out of records and signals

- **Kind:** verify
- **Goal:** confirm that an approved run writes no re-read flag or line, and that a left-out command sets no correction signal.
- **Depends on:** S03, S04
- **Tier:** junior - checks only, no product change
- **Review:** none
- **Scenarios:**
  - R112-19: Given an approved Deep Review whose input folder held `handoff-rereads.md` with a `Handoff re-read:` line, when `approve <dir>` runs, then the Executive Summary, `review-record.json`, and the Review Record view hold neither `artifact-reread` nor `Handoff re-read:`
  - R105-17: Given a Claude Code skill use whose only typed lines are the command `/effort` with arguments `stop`, its reply, and `continue please`, when `skill-review pool <skill>` runs, then the entry shows no correction signal
- **Acceptance tests:** `tests/skill-review/p15-s05.test.mjs`
- **Files:** none
- **Patterns:** `tests/skill-review/p10-s06.test.mjs - approve fixture`; `tests/skill-review/p13-s02.test.mjs:31 - pool fixture`
- **Decisions:** a failure sets the card `blocked` so Revise adds a `fix` card.
- **Do not:** edit any product file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R112-19, R105-17; 2 target tests run
- **Stop and report if:** a target test fails; the same failure after 3 attempts.

## S06 - Narrow the /model assertion to the /model command

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the locked test `[R105-04]` rejects only a `transcript.md` line that holds `/model`, and expects the kept `/incubate` skill command line; nothing else in the locked tests changes.
- **Depends on:** S01
- **Tier:** main - test-fix cards are never dispatched to an engineer agent
- **Review:** none
- **Restores:** R105-04 (by S02); finding: S01's assert rejects every line holding `<command-name>`, but the fixture's first record is the `/incubate` skill command, which R105 keeps, so `[R105-04]` cannot pass
- **Acceptance tests:** `tests/skill-review/p13-s03.test.mjs`
- **Files:** none
- **Decisions:**
  - In `[R105-04]`, replace the assert that no line holds `/model` or `<command-name>` with an assert that no `transcript.md` line holds `/model`.
  - Add one assert that some `transcript.md` line holds `/incubate`.
  - Keep the title, the fixture, and the `Set model to` and `a reply` asserts.
- **Do not:** change any other test, fixture record, or assert; add tests.
