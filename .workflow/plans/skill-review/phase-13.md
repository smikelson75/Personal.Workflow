# P13 - Model Settings and plain pick lists

- **Outcome:** pool and search entries show `models:`, each Executive Summary shows a `Models:` header line and a `Ran on:` line per What went wrong entry and per `seen` or `partial` Recheck answer, the Review Record keeps those values, the reviewer's input holds no Model Setting, and the pick lists end in one plain question.
- **Covers:** R102, R103, R104, R105, R106; R60, R61, R64, R74, R75, R76, R79 (their Model Setting and R102 amendments); Q-recognition (`models:`), Q-model-settings; Q-plain-pick partial (skill text only, see Not expressible).
- **Invariants:**
  - ES modules (`.mjs`), Node built-ins only, no dependencies, no network modules and no `fetch`.
  - Code in `.github/tools/skill-review/src/`; `cli.mjs` `main(argv, env, cwd)` returns `{lines, code}`.
  - Only `approve`, `setup-approve`, `record-install`, `fix-commit`, `fix-finish`, and `fix-undo` write the Home Repo.
  - Times come from `SKILL_REVIEW_NOW` when set. Tests pass `TZ=UTC` and a temporary `WORKFLOW_HOME`, `SKILL_REVIEW_COPILOT_HOME`, and `SKILL_REVIEW_CLAUDE_HOME`.
  - Shown Model Setting: `<model>/<effort>`. `<model>`: the recorded model ID in lowercase, a leading `claude-` removed, a trailing `-YYYY-MM-DD` or `-YYYYMMDD` removed, then each `-` between two digits changed to `.`. `<effort>`: the recorded effort as written. A missing or empty model or effort shows `unknown` for that part.
  - A model reply is: Claude Code, a record with `type` `assistant` whose `message.model` is not `<synthetic>` (model `message.model`, effort the record's top-level `effort`); Copilot CLI, a record with `type` `assistant.message` (model `data.model`, effort the `data.reasoningEffort` of the latest earlier record in the file with the same top-level `agentId`, or none, that has a string `data.reasoningEffort`).
  - Agent: Claude Code `meta.logFiles[0]` is `main`; each other log file is one subagent run, named by the `agentType` string in the `.meta.json` file beside it, else `subagent`. Copilot CLI records without a top-level `agentId` are `main`; each distinct `agentId` is one subagent run, named by `data.agentName` of its `subagent.started` record, else `subagent`.
  - A test-fix S01 rewritten scenario restored by a card that is not `completed` is added to `{regression-exclude}` at dispatch.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/skill-review/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R103-01]`
  - count: the tap `ok` and `not ok` lines whose title starts with a target `[ID]`
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R29-01] Glossary defines the 13 added terms with Slice and Card separate` - owner outside this plan (Glossary term cap; see plan Carry-forward)
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (home-repo-workflow fixture and Glossary `Retired by` links)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (home-repo-workflow R47 vs the `pwf` rename in `a760c8f`)
- **Not expressible:**
  - R102: that the run's own message holds every printed line unchanged, that no `AskUserQuestion` or `ask_user` call comes before the answer, and that no entry is named as suggested are model steps. S07 tests the skill text by markers.
  - Q-plain-pick: one real run per Harness. Carried forward as a Developer action.
  - R105: that the main session's Recheck and follow-up questions name no model. S07 tests the skill text by marker; the script-written `recheck-questions.md` holds none (S03).
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/**/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs" > <tap file>`, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <tap file> --phase-file .workflow/plans/skill-review/phase-13.md <scenario IDs of S02-S07>`
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Rewrite the locked assertions that P13 changes

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** every locked assertion that a P13 rule changes expects the new text, and nothing else in the locked tests changes.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to an engineer agent
- **Review:** none
- **Restores:** R74-03, R74-07, R79-08, R79-11, R80-01, R80-02, R80-03, R75-29, R75-30, Q-offline-03 (by S02); R75-03, R75-04 (by S03); R60-30, R60-31, R60-32, R60-33, R60-48, R77-15 (by S04); R76-25, R77-18 (by S05); R61-05 (by S06); R74-12, R79-13 (by S07); finding: R74, R75, R102, R103, R104, and R106 change printed lines and records that P07-P12 tests assert exactly
- **Acceptance tests:** `tests/skill-review/p07-s03.test.mjs`, `tests/skill-review/p07-s04.test.mjs`, `tests/skill-review/p08-s01.test.mjs`, `tests/skill-review/p09-s06.test.mjs`, `tests/skill-review/p10-s05.test.mjs`, `tests/skill-review/p10-s06.test.mjs`, `tests/skill-review/p10-s09.test.mjs`, `tests/skill-review/p10-s10.test.mjs`, `tests/skill-review/p10-s22.test.mjs`, `tests/skill-review/p10-s24.test.mjs`, `tests/skill-review/p10-s26.test.mjs`, `tests/skill-review/p11-s07.test.mjs`, `tests/skill-review/p11-s08.test.mjs`
- **Files:** none
- **Decisions:** apply only these rewrites, each where an assert depends on it:
  - Pool and search entry text: `, models: <settings>` follows `after: <...>`, before `, <n> tokens`. `<settings>` is the main session's shown Model Settings in order of first use, joined by `, `, per the phase Invariants; a main session with no model reply shows `models: unknown`.
  - Transcript `usage:` lines lose the model: Claude Code `usage: input <n>, cache read ...`, Copilot CLI `usage: <aiu> AIU, input <n>, ...`.
  - `pick` with an answer that is not a listed choice prints exactly one line: `Answer with a number, R, or none.` for a triage pool file, `Answer with a number or none.` for a search pool file; exit 1, nothing written.
  - `summary-draft.md` and the written Executive Summary: a `Models: ...` line (S04) follows the `Conversation:` line, so header indexes after it grow by 1.
  - What went wrong entries gain `- Ran on: <pairs>` after their last `- Quote` line (after the outcome lines when they have no quote); `seen` and `partial` Recheck lines gain a next line `  - Ran on: <pairs>`. A comparison of the summary with `locked-report.md` removes those lines first.
  - The draft deep mark gains `models` (S06): `{date, path, models: [{agent, runs, settings}]}`.
  - A Copilot CLI `assistant.message` with no `data.model` is a model reply with Model Setting `unknown/unknown`.
- **Do not:** change a test title, a fixture record, or any assert that these rewrites do not need; add tests.

## S02 - models: on pool and search entries

- **Kind:** build
- **Goal:** each pool entry and search candidate shows the main session's Model Settings over the whole Conversation.
- **Depends on:** S01
- **Tier:** senior - creates `models.mjs`, which S04 to S06 build on
- **Review:** required - test literal in product code; creates a shared structure; parses untrusted input
- **Scenarios:** `skill-review pool incubate --out <file>` and `search-show`, fixture logs in the temporary Harness homes
  - R74-13: Given a Claude Code main session whose replies ran `claude-sonnet-5-5` `medium`, then `claude-opus-5-5` `high`, then `claude-sonnet-5-5` `medium`, then its Triage entry ends `after: none, models: sonnet-5.5/medium, opus-5.5/high` and its Tokens entry holds `after: none, models: sonnet-5.5/medium, opus-5.5/high, <n> tokens`
  - R74-14: Given a Copilot CLI Conversation whose `assistant.message` records hold `data.model` `gpt-5.4-nano-2026-03-17` and no record has `reasoningEffort`, then its entry ends `models: gpt-5.4-nano/unknown`
  - R74-15: Given a Copilot CLI `session.start` with `reasoningEffort` `medium`, a reply on `claude-sonnet-5.5`, a `session.model_change` to `claude-opus-5.5` with `reasoningEffort` `xhigh`, and a reply on `claude-opus-5.5`, then the entry ends `models: sonnet-5.5/medium, opus-5.5/xhigh`
  - R74-16: Given Claude Code replies on `claude-opus-5-5` `medium` and then `claude-opus-5-5` `high`, then the entry ends `models: opus-5.5/medium, opus-5.5/high` (effort change alone)
  - R74-17: Given a `<synthetic>` reply between two `claude-opus-5-5` `high` replies, then the entry ends `models: opus-5.5/high`
  - R74-18: Given replies on `claude-haiku-4-5-20251001` `low`, then the entry ends `models: haiku-4.5/low`
  - R74-19: Given a Claude Code main session on `claude-opus-5-5` `high` and a subagent file on `claude-haiku-5-5` `low`, then the entry ends `models: opus-5.5/high`
  - R74-20: Given a Copilot CLI main session on `claude-opus-5.5` `high` and records with `agentId` on `gemini-4-neon`, then the entry ends `models: opus-5.5/high`
  - R74-21: Given a Claude Code reply on `claude-opus-5-5` with no `effort` field, then the entry ends `models: opus-5.5/unknown` (boundary)
  - R74-22: Given a main session with no model reply, then the entry ends `models: unknown` (boundary)
  - R74-23: Given the pool of R74-13 and the answer `R` picks that Conversation, then `pick` prints `R. <entry>` holding `models: sonnet-5.5/medium, opus-5.5/high`
  - R79-18: Given a search candidate on `claude-opus-5-5` `high`, then its numbered line holds `models: opus-5.5/high`
- **Acceptance tests:** `tests/skill-review/p13-s02.test.mjs`
- **Files:** create `.github/tools/skill-review/src/models.mjs`; edit `.github/tools/skill-review/src/entries.mjs`
- **Patterns:** `.github/tools/skill-review/src/entries.mjs:213 - entry text`; `.github/tools/skill-review/src/logs.mjs:49 - Conversation object {harness, id, file, lines}`; `.github/tools/skill-review/src/reviewer-spend.mjs:115 - reading a subagent .meta.json`
- **Decisions:**
  - `models.mjs` exports `shownModel(id)`, `shownSetting(model, effort)`, `modelReplies(file, harness)` -> `[{line, agentId, setting}]` (1-based `line`; `agentId` is the Copilot top-level `agentId` or null), `inOrderOfFirstUse(settings)`, and `mainSettings(conv)` -> string array for the main session over the whole Conversation.
  - Shown Model Setting, model reply, and agent rules are the phase Invariants, copied: `<model>/<effort>`; lowercase, drop leading `claude-`, drop trailing `-YYYY-MM-DD` or `-YYYYMMDD`, then each `-` between two digits becomes `.`; missing part is `unknown`. Claude Code reply: `type` `assistant`, `message.model` not `<synthetic>`, effort is top-level `effort`. Copilot CLI reply: `type` `assistant.message`, model `data.model`, effort from the latest earlier record with the same `agentId` (or none) holding a string `data.reasoningEffort`.
  - `conversationFacts` appends `, models: ${settings.length ? settings.join(', ') : 'unknown'}` after the `after:` field of `text`. Nothing else in `text` changes.
- **Do not:** edit `tests/skill-review/**`; show subagent Model Settings on a list; read any file other than the Conversation's own log files.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R74-13 to R74-23, R79-18, and restores R74-03, R74-07, R79-08, R79-11, R80-01, R80-02, R80-03, R75-29, R75-30, Q-offline-03; 22 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S03 - Keep Model Settings out of the reviewer's input

- **Kind:** build
- **Goal:** `review-input` writes no model ID, recorded effort, model-change record, or model-switch output, and keeps every typed text word for word.
- **Depends on:** S01
- **Tier:** junior - three local edits to existing record renderers
- **Review:** required - test literal in product code; parses untrusted input; the reviewer's blindness depends on it
- **Scenarios:** `skill-review review-input incubate <claude|copilot> <ID> --out <dir>`
  - R105-01: Given a Claude Code Conversation whose replies change from `claude-sonnet-5-5` `medium` to `claude-opus-5-5` `high`, then `transcript.md` holds no `sonnet-5`, `opus-5`, or `effort`, no other input file holds `sonnet-5` or `opus-5`, and each usage line reads `usage: input <n>, cache read <n>, cache write <n>, output <n>`
  - R105-02: Given a Copilot CLI Conversation with a `session.model_change` record and replies on `claude-opus-5.5`, then `transcript.md` has no line for the `session.model_change` record, holds no `opus-5.5`, and its usage line reads `usage: <aiu> AIU, input <n>, cache read <n>, cache write <n>, output <n>`
  - R105-03: Given a Developer message `use opus for the next part`, then `transcript.md` holds `user: use opus for the next part`
  - R105-04: Given a Claude Code `/model` command record and the next `user` record `<local-command-stdout>Set model to \`Opus 5.5\` and saved as your default for new sessions</local-command-stdout>`, then `transcript.md` holds the `/model` command line and no `Set model to` text
  - R105-05: Given a Copilot CLI subagent with `subagent.configured` `reasoningEffort` `high` on `gemini-4-neon`, then no input file holds `gemini-4-neon`
  - R105-06: Given a Recheck question for a `Cause`, then `recheck-questions.md` holds no Model Setting
- **Acceptance tests:** `tests/skill-review/p13-s03.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/transcript.mjs`
- **Patterns:** `.github/tools/skill-review/src/transcript.mjs:66 - Claude Code usage line`; `.github/tools/skill-review/src/transcript.mjs:94 - Copilot CLI usage line`
- **Decisions:**
  - Claude Code usage line: `usage: input ${..}, cache read ${..}, cache write ${..}, output ${..}`; Copilot CLI: `usage: ${aiu} AIU, input ${..}, cache read ${..}, cache write ${..}, output ${..}`.
  - `transcriptLines` returns `[]` for a Copilot CLI `session.model_change` record and for a Claude Code `user` record whose string content, or whose first `text` item, starts with `<local-command-stdout>Set model to `.
  - No other line changes; the record numbers in `[n]` stay the log line numbers.
- **Do not:** edit `tests/skill-review/**`; change any user, assistant, tool, or tool-result text.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R105-01 to R105-06, and restores R75-03, R75-04; 8 target tests run (R105-03, R105-05, R105-06 already pass as guards)
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S04 - Models line in the Executive Summary header

- **Kind:** build
- **Goal:** `summary-draft.md`, and the Executive Summary `approve` writes from it, show the reviewed Conversation's agents and Model Settings after the `Conversation:` line.
- **Depends on:** S02
- **Tier:** junior - one new function in `models.mjs` and one header line
- **Review:** required - test literal in product code; changes a persisted format
- **Scenarios:** `observation-review <dir> --pool <file>`, then `approve <dir>` where stated
  - R103-01: Given main replies on `claude-sonnet-5-5` `medium` then `claude-opus-5-5` `high`, a `junior-engineer` subagent on `claude-haiku-5-5` `low`, and a `test-author` subagent on `claude-sonnet-5-5` `high`, then line 4 of `summary-draft.md` is `Models: main: sonnet-5.5/medium, opus-5.5/high; junior-engineer: haiku-5.5/low; test-author: sonnet-5.5/high`
  - R103-02: Given 3 `junior-engineer` subagent files, all on `claude-haiku-5-5` `low`, then the line holds `junior-engineer (3 runs): haiku-5.5/low` once
  - R103-03: Given a Copilot CLI main session on `claude-opus-5.5` with `reasoningEffort` `xhigh`, then the line is `Models: main: opus-5.5/xhigh`
  - R103-04: Given a Copilot CLI subagent whose `subagent.started` names `junior-engineer`, `subagent.configured` holds `reasoningEffort` `low`, and replies run on `claude-haiku-5.5`, then the line is `Models: main: <main>; junior-engineer: haiku-5.5/low`
  - R103-05: Given a Claude Code subagent file with no `.meta.json`, then it shows as `subagent: <settings>`
  - R103-06: Given a `skill-reviewer` subagent log of this review run in the Claude Code home, then the `Models:` line does not name `skill-reviewer`
  - R103-07: Given `approve` after R103-01, then the written Executive Summary holds the same `Models:` line
- **Acceptance tests:** `tests/skill-review/p13-s04.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/models.mjs`; edit `.github/tools/skill-review/src/executive-summary.mjs`; edit `.github/tools/skill-review/src/review.mjs`
- **Patterns:** `.github/tools/skill-review/src/executive-summary.mjs:155 - renderSummary header`; `.github/tools/skill-review/src/review.mjs:403 - renderSummary call`
- **Decisions:**
  - `models.mjs` exports `conversationAgents(meta)` -> `[{agent, runs, settings}]` from `meta.harness` and `meta.logFiles`, `main` first, then subagent names in order of each run's first record time (ties by file path or `agentId`); runs with one name join, `settings` in order of first use over their runs.
  - `modelsLine(agents)` -> `Models: ` + agents as `<agent>: <settings>` or `<agent> (<n> runs): <settings>` when `runs > 1`, settings joined `, `, agents joined `; `; an agent with no setting shows `unknown`.
  - `renderSummary` takes `models` (the line) and puts it right after the `Conversation:` line; `observationReviewCommand` passes `modelsLine(conversationAgents(meta))`.
  - Agent naming copies the phase Invariants: Claude Code `.meta.json` `agentType` else `subagent`; Copilot CLI `subagent.started` `data.agentName` else `subagent`.
- **Do not:** edit `tests/skill-review/**`; change `locked-report.md`, `review-input`, or any file the reviewer reads.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R103-01 to R103-07, and restores R60-30, R60-31, R60-32, R60-33, R60-48, R77-15; 13 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S05 - Ran on lines on What went wrong and Recheck entries

- **Kind:** build
- **Goal:** each What went wrong entry and each `seen` or `partial` Recheck answer in `summary-draft.md` shows the agent and Model Setting of each quote; the locked text is otherwise unchanged.
- **Depends on:** S04
- **Tier:** senior - ties quotes to records across files and agents
- **Review:** required - test literal in product code; no mutation gate
- **Scenarios:** `observation-review <dir> --pool <file>`; main changes from `claude-sonnet-5-5` `medium` to `claude-opus-5-5` `high` at 10:15:00
  - R104-01: Given W1 quotes a main reply at 10:20:12, then W1's quote line is followed by `- Ran on: main opus-5.5/high`
  - R104-02: Given W2 quotes a Developer message at 10:14:50 and main's next reply at 10:15:30 ran on `opus-5.5/high`, then W2 shows `- Ran on: main opus-5.5/high`
  - R104-03: Given W3 quotes a `junior-engineer` reply on `claude-haiku-5-5` `low`, then a main reply after 10:15:00, then W3 shows `- Ran on: junior-engineer haiku-5.5/low; main opus-5.5/high`
  - R104-04: Given W4's only quote is not in the Conversation Log, then W4 shows `- Ran on: unknown` (failure)
  - R104-05: Given W5 with two quotes from main replies after 10:15:00, then W5 shows `- Ran on: main opus-5.5/high` once
  - R104-06: Given W6 quotes the last tool result, with no main reply after it, then W6 shows the setting of main's last reply before it
  - R104-07: Given W7 with no quote, then W7 shows `- Ran on: unknown` after its outcome lines (boundary)
  - R104-08: Given a Recheck `seen` answer quoting a main reply at 10:20:12, then its Recheck line is followed by `  - Ran on: main opus-5.5/high`, and a `no` answer has no `Ran on:` line
  - R104-09: Given a Copilot CLI quote from a record whose `agentId` belongs to a `junior-engineer` run on `claude-haiku-5.5` `low`, then it shows `junior-engineer haiku-5.5/low`
  - R105-07: Given the draft of R104-03, when every `- Ran on:` line is removed, then the four blind sections equal `locked-report.md` word for word, and `locked-report.md` holds no `Ran on:`
- **Acceptance tests:** `tests/skill-review/p13-s05.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/models.mjs`; edit `.github/tools/skill-review/src/lock.mjs`; edit `.github/tools/skill-review/src/executive-summary.mjs`; edit `.github/tools/skill-review/src/review.mjs`
- **Patterns:** `.github/tools/skill-review/src/quotes.mjs:67 - locateQuote returns {file, line}`; `.github/tools/skill-review/src/lock.mjs:138 - entryLines`; `.github/tools/skill-review/src/executive-summary.mjs:66 - recheckLine`
- **Decisions:**
  - `models.mjs` exports `quotePair(meta, quote)` -> `<agent> <setting>` or `unknown`: `locateQuote` gives `{file, line}`; the agent is the file's agent (Claude Code) or the record's `agentId` agent (Copilot CLI); the setting is that record's own when it is a model reply, else the same agent's next model reply after it, else its last one before it, else `unknown`.
  - `ranOnLine(meta, quotes)` -> `Ran on: ` + the pairs in quote order, repeats removed, joined `; `; `Ran on: unknown` when `quotes` is empty.
  - `renderLocked(report, ranOnOf = null)`: when `ranOnOf` is given, each entry gets `- ${ranOnOf(o)}` after its last `- Quote` line, or after its outcome lines when it has none. `lock` and `lockedUnchanged` call it without `ranOnOf`, so `locked-report.md` is unchanged.
  - `observationReviewCommand` passes `renderLocked(locked, (o) => ranOnLine(meta, o.quotes))` to `renderSummary` as `locked`, in place of `inputs['locked-report.md']`, after `lockedUnchanged` passes.
  - `reviewSections` takes `ranOnOf`; `recheckLine` rows whose effective answer is `seen` or `partial` get a next line `  - ${ranOnOf(row.quote ? [row.quote] : [])}`.
- **Do not:** edit `tests/skill-review/**`; change `lock` output or `locked-report.json`; pass Model Settings to `review-input` or the reviewer.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R104-01 to R104-09, R105-07, and restores R76-25, R77-18; 12 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S06 - Model Settings in the Review Record

- **Kind:** build
- **Goal:** an approved run stores each new `Observation`'s `Ran on:` pairs and the Conversation's `Models:` agents in the Review Record, and nothing else reads them.
- **Depends on:** S05
- **Tier:** senior - the Recheck merge path needs care
- **Review:** required - test literal in product code; changes a persisted format
- **Scenarios:** `observation-review <dir> --pool <file>`, then `approve <dir>`; main on `claude-sonnet-5-5` `medium`, then `claude-opus-5-5` `high` from 10:15:00
  - R106-01: Given W1 shows `Ran on: main opus-5.5/high`, then its `Observation` in `review-record.json` holds `"ranOn": ["main opus-5.5/high"]`, and `deep.incubate["<harness>:<id>"].models` is `[{"agent":"main","runs":1,"settings":["sonnet-5.5/medium","opus-5.5/high"]}]`
  - R106-02: Given W2 shows `Ran on: unknown`, then its `Observation` holds `"ranOn": ["unknown"]`
  - R106-03: Given blind W1 (Medium) quoting a main reply at 10:20:12 and a Recheck `seen` answer (Low) for W1's `Cause` quoting a `junior-engineer` reply on `claude-haiku-5-5` `low` at 10:05:00, then W1's `Observation` holds `"ranOn": ["junior-engineer haiku-5.5/low", "main opus-5.5/high"]`
  - R106-04: Given a Recheck-only `seen` `Observation` quoting a main reply at 10:20:12, then it holds `"ranOn": ["main opus-5.5/high"]`
  - R106-05: Given a Review Record with `O01` to `O12` and no `ranOn`, then after approval `O01` to `O12` are byte-identical in the record and hold no `ranOn`
  - R106-06: Given the same Review Record with and without `ranOn` and `models`, then `fix-list` prints identical lines and `ledger.md` is identical
  - R106-07: Given a run stopped after `observation-review`, then `review-record.json` in the Home Repo is unchanged (failure)
- **Acceptance tests:** `tests/skill-review/p13-s06.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/causes.mjs`; edit `.github/tools/skill-review/src/review.mjs`
- **Patterns:** `.github/tools/skill-review/src/causes.mjs:273 - observationRecord`; `.github/tools/skill-review/src/causes.mjs:657 - Recheck merge into a blind Observation`; `.github/tools/skill-review/src/causes.mjs:746 - deep mark`
- **Decisions:**
  - `reviewRecord` takes `pairsOf(quotes)` -> pair strings in the given order, repeats removed (from `models.mjs` `quotePair`), and `agents` (from `conversationAgents(meta)`); `observationReviewCommand` passes both.
  - `observationRecord` adds `ranOn: pairsOf(o.ranOnQuotes ?? o.quotes ?? [])`, or `["unknown"]` when that is empty.
  - In the Recheck merge, always set `target.observation.ranOnQuotes` to the target's `ranOnQuotes ?? quotes` plus `row.quote`, sorted by `time` (stable), whatever the Impact; `quotes`, `time`, and `position` keep their current rules.
  - The deep mark becomes `{date, path: null, models: agents}`.
  - The privacy and STE checks do not read `ranOn` or `models`; `view.mjs` and `fix.mjs` stay unchanged.
- **Do not:** edit `tests/skill-review/**`; touch earlier `Observation` records; show `ranOn` or `models` in `ledger.md`, `fix-*` output, or `observation-review` stdout.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R106-01 to R106-07, and restores R61-05; 8 target tests run (R106-06, R106-07 already pass as guards)
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S07 - Plain pick question

- **Kind:** build
- **Goal:** a wrong pick answer prints the R102 prompt, and the `skill-review` skill shows the lists as plain text and asks one fixed plain question.
- **Depends on:** S01
- **Tier:** junior - one message change and pinned skill sentences
- **Review:** required - test literal in product code; changes a public interface
- **Scenarios:**
  - R102-01: Given triage pool output, then `.github/skills/skill-review/SKILL.md` section 2 holds `Which Conversation? Answer with a number, R, or none.` and tells the run to show every printed line in its own message, unchanged and in order
  - R102-02: Given search candidates, then section 8 holds `Which Conversation? Answer with a number or none.` and the same show-as-printed rule
  - R102-03: Given the skill text, then it holds `Do not call AskUserQuestion or ask_user for the pick` and `Do not name a default, recommended, or suggested entry`
  - R102-04: Given every search candidate is `deep`, then section 8 says to show the candidates and ask no question
  - R102-05: Given `pick incubate 7 --pool <triage pool file>`, then stdout is exactly `Answer with a number, R, or none.`, exit 1, and the pool file is unchanged (failure)
  - R102-06: Given `pick incubate R --pool <search pool file>`, then stdout is exactly `Answer with a number or none.`, exit 1, and the pool file is unchanged (failure)
  - R102-07: Given the skill text, then section 2 says to show the printed `Answer with ...` line and wait for a new answer
  - R105-08: Given the skill text, then the Recheck and follow-up steps hold `Never name a model or a reasoning effort to the reviewer`
- **Acceptance tests:** `tests/skill-review/p13-s07.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/pick.mjs`; edit `.github/skills/skill-review/SKILL.md`
- **Patterns:** `.github/tools/skill-review/src/pick.mjs:66 - search R answer`; `.github/tools/skill-review/src/pick.mjs:78 - bad answer`; `.github/skills/skill-review/SKILL.md:32 - section 2 Pick`
- **Decisions:**
  - `pick` returns `{lines: ['Answer with a number, R, or none.'], code: 1}` for a bad answer to a triage pool file and `{lines: ['Answer with a number or none.'], code: 1}` for a search pool file; it writes nothing.
  - SKILL.md section 2 step 1 becomes: show every line `pool` printed in your own message as plain text, unchanged and in order, then end that message with the exact question. Add the two `Do not` sentences of R102-03 there. Step 2: on an `Answer with ...` line, show it and wait for a new answer.
  - Section 8 step 6 gets the same rules with its own question; when no `skill-review: pool file:` line prints because every candidate is `deep`, show the candidates and ask no question.
  - Section 4 (Recheck) and section 6 step 4 (follow-up questions) get the R105-08 sentence.
  - The locked tests also pin these exact phrases: section 2 holds ``every line `pool` printed in your own message as plain text, unchanged and in order`` and the literal `` `Answer with ...` `` with `show it and wait for a new answer`; section 8 holds ``every line `search-show` printed in your own message as plain text, unchanged and in order`` and `show the candidates and ask no question`; both `Do not` sentences of R102-03 stand in section 2 and in section 8.
- **Do not:** edit `tests/skill-review/**`; change any other skill section or command.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R102-01 to R102-07, R105-08, and restores R74-12, R79-13; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S08 - Keep log-supplied names from forging summary lines

- **Kind:** fix
- **Goal:** a model ID, reasoning effort, or agent name read from a Conversation Log or `.meta.json` cannot add a line, a `;`-separated agent, or Markdown to the `Models:` or `Ran on:` lines or to `ranOn` and `models` in the Review Record.
- **Depends on:** S06
- **Tier:** junior - one rule in one private helper
- **Review:** required - parses untrusted input
- **Restores:** review - `models.mjs` `part()` only trims untrusted `message.model`, `effort`, `data.model`, `reasoningEffort`, `agentType`, and `agentName`, so a value holding a newline, `;`, or Markdown is written unchanged into `summary-draft.md`, the Executive Summary, and the Review Record (for example `agentType` `"x\n## Verdict"` forges a heading)
- **Acceptance tests:** none - the full suite guards the existing behavior
- **Files:** edit `.github/tools/skill-review/src/models.mjs`
- **Patterns:** `.github/tools/skill-review/src/models.mjs:7 - part()`
- **Decisions:**
  - `part(v)` returns `null` unless `v` is a string whose trimmed value is 1 to 64 characters and matches `^[A-Za-z0-9._:\[\]-]+$`; otherwise it returns the trimmed value, as now.
  - A `null` part keeps its current fallback: the model or effort shows `unknown`, and an agent name shows `subagent`.
  - Nothing else changes: `shownModel` rules, reply rules, agent grouping, and line formats stay as they are.
- **Do not:** edit `tests/**`; change any file other than `models.mjs`; escape or rewrite a value in place of dropping it.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/**/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; 1127 tests run
- **Stop and report if:** a file outside Files must change; a locked test fails after the change; the same failure after 3 attempts.
