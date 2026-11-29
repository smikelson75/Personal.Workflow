# P08 - Deep Review input and locked report

- **Outcome:** For a picked Conversation, `skill-review review-input` builds the folder a fresh `skill-reviewer` agent reads (full transcript with subagents, skill text at its version, `user-interaction.md`, the Impact rules, Handoff artifacts as committed before the Conversation started), and `skill-review lock` turns the agent's `report.json` into the locked four blind sections with checked quotes, Impacts, and the Verdict. The `skill-review` skill starts using these commands in P10.
- **Covers:** R52 (`log-missing`, `review-failed` for a missing report), R55 (which Handoffs, artifact version), R60 (blind sections, W order, Verdict, `None.`, Claude Code Not-checked line), R64 (quotes in the report and transcript; secret-mask edge forms), R67 (`home-layout-required` for `review-input`), R75 (reviewer inputs and non-inputs, records in full, Cause naming rules, unknown skill version), R76 (locked report, quote lookup), R81, R82, Q-quote-accuracy
- **Invariants:**
  - ES modules (`.mjs`), Node built-ins only, no dependencies, no network modules and no `fetch`.
  - Code in `.github/tools/skill-review/src/`; `cli.mjs` `main(argv, env, cwd)` returns `{lines, code}`. Failure is one stdout line `skill-review failed: <category>: <detail>`, exit 1.
  - `review-input` writes only its input folder; `lock` writes only `locked-report.md` and `locked-report.json` inside the input folder. Neither writes to the Home Repo or the Project Repo.
  - Project Repo root is `gitToplevel(cwd)` from `pool.mjs`; Home layout check and failure line as in `pool.mjs` `poolCommand`; the Review Record is read only through `readReviewRecord` (`review-record.mjs`).
  - Do not change `record.mjs`, `finish.mjs`, `slice.mjs`, `apply.mjs`, `findHandoffs`, or any flag-review behavior; their locked tests must keep passing.
  - Times: record timestamps shown as local `HH:mm:ss`; tests pass `TZ=UTC`.
  - Tests read stable markers only: stdout lines, exit codes, files in the input folder, record file bytes, agent file text, and `git status --porcelain`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/skill-review/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R75-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R29-01] Glossary defines the 13 added terms with Slice and Card separate` - owner outside this plan (Glossary term cap; see plan Carry-forward)
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (home-repo-workflow fixture and Glossary `Retired by` links)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (home-repo-workflow R47 vs the `pwf` rename in `a760c8f`)
- **Not expressible:**
  - R75 live examples (3-hour Conversation quotes from the first and last hour; S5 and S1 findings) need a real reviewer run; they are the Q-recall known-answer runs in P10.
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/**/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs" > <tap file>`, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <tap file> --phase-file .workflow/plans/skill-review/phase-08.md <scenario IDs of S01-S08>`
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Review input folder and full transcript

- **Kind:** build
- **Goal:** `skill-review review-input <skill> <copilot|claude> <Conversation ID>` writes a fresh input folder holding the whole Conversation and its subagents as a masked transcript, with records of any length in full, plus the Impact rules, and nothing about the Review Record or the pick.
- **Depends on:** none
- **Tier:** main - creates `transcript.mjs` and the input folder layout that S02-S07 and P09-P10 build on
- **Review:** required - creates a shared structure and parses untrusted log input; no mutation gate
- **Scenarios:** fixture as P07 S02 (`<home>`, `<proj>`, Copilot and Claude Code homes, `WORKFLOW_HOME`, `TZ=UTC`); `--out <dir>` unless stated
  - R75-01: Given a Claude Code `incubate` Conversation of 3 records and `<log folder>/<ID>/subagents/agent-1.jsonl` of 2 records, when `review-input incubate claude <ID>` runs, then stdout holds `skill-review: review input: <dir>` and `transcript: 5 records in 2 files`, exit 0, and `transcript.md` holds `## Subagent agent-1.jsonl` and one `[<n>] HH:mm:ss ` line per record
  - R75-02: Given a Copilot `user.message` of 5,000 characters ending `END-OF-LONG-RECORD`, when it runs, then one `transcript.md` line holds the whole text (boundary)
  - R75-03: Given a Claude Code `tool_use` `Bash` with input `{"command":"git push"}` and 2 `assistant` records of one `message.id` on `claude-sonnet-5.5` with usage input 10, cache read 2000000, cache write 5, output 7, when it runs, then `transcript.md` holds `tool: Bash {"command":"git push"}` and exactly one `usage: claude-sonnet-5.5 input 10, cache read 2000000, cache write 5, output 7` line
  - R75-04: Given a Copilot `session.usage_record` for `gpt-6.1-sol` with `totalNanoAiu` 17625600000, input 57547, cache read 0, cache write 0, output 241, when it runs, then `transcript.md` holds `usage: gpt-6.1-sol 17.63 AIU, input 57547, cache read 0, cache write 0, output 241`
  - R75-05: Given a format 2 Review Record with a `deep` mark, `<home>/skill-review/ledger.md` holding `LEDGER-MARKER`, a summary holding `SUMMARY-MARKER`, and a pool file holding `POOL-MARKER`, when it runs for an `incubate` Conversation, then the folder holds exactly `meta.json`, `transcript.md`, `skill.md`, `user-interaction.md`, `impact-rules.md`, and no file there holds a marker or `deep`
  - R75-06: Given it runs, then `impact-rules.md` holds a line starting `- Critical`, `- High`, `- Medium`, and `- Low`, and holds `1,400 AIU`, `350`, and `35`
  - R64-11: Given a user record `export OPENAI_KEY=sk-test-9f8e7d6c5b4a then rerun`, when it runs, then `transcript.md` holds `export OPENAI_KEY=[secret removed] then rerun` and no file in the folder holds `sk-test-9f8e7d6c5b4a` (failure)
  - R52-32: Given no Conversation `deadbeef` in `<proj>`, when `review-input incubate claude deadbeef` runs, then stdout is `skill-review failed: log-missing: Claude Code deadbeef`, exit 1, and `<dir>` does not exist (failure)
  - R67-09: Given `WORKFLOW_HOME` unset, when `review-input` runs, then stdout is `skill-review failed: home-layout-required: start the Harness with the Launch Script`, exit 1, and `<dir>` does not exist (failure)
- **Acceptance tests:** `tests/skill-review/p08-s01.test.mjs`
- **Files:** create `.github/tools/skill-review/src/transcript.mjs`; create `.github/tools/skill-review/src/review-input.mjs`; create `.github/tools/skill-review/reviewer/impact-rules.md`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/pool.mjs:133 - poolCommand checks and failure lines`; `.github/tools/skill-review/src/records.mjs:85 - renderParts per Harness`; `.github/tools/skill-review/src/entries.mjs:68 - subagentFiles and once-per-message.id usage`
- **Decisions:**
  - Command: `review-input <skill> <copilot|claude> <Conversation ID> [--out <dir>]`; default `<os.tmpdir()>/skill-review-input-<Project Repo folder name>-<skill>`; the folder is removed and recreated on success only. Check order: Home layout, `readReviewRecord`, skill in `knownSkills`, harness key (else `usage`), Conversation among `findCopilotConversations` / `findClaudeConversations` of the Project Repo (else `log-missing: <Harness> <ID>`).
  - `transcript.mjs` exports `transcriptLines(rec, harness, seenMessageIds)` (array of `<label>: <content>` strings, no newlines inside: `\r\n`, `\r`, `\n` become one space) and `renderTranscript(files, harness)` returning `{text, records}`. Line format `[<Position>] <HH:mm:ss or --:--:-->` + ` ` + each string; a record with several items gives several lines with the same Position. Never truncate.
  - Claude Code: user string or text items -> `user: <text>`; `tool_result` -> `tool-result: ` + `ERROR ` when `is_error` + text; assistant `text` -> `assistant: <text>`; `thinking` -> `thinking: <thinking>`; `tool_use` -> `tool: <name> <JSON.stringify(input)>`; then, the first time a `message.id` is seen, `usage: <model> input <n>, cache read <n>, cache write <n>, output <n>`. Copilot CLI: `user.message` -> `user:`; `assistant.message` -> `assistant:`; `tool.execution_start` -> `tool: <toolName> <JSON.stringify(arguments)>`; `tool.execution_complete` -> `tool-result:` as above; `skill.invoked` -> `skill: <name>`; `system.message` -> `system: <content>`; `session.usage_record` -> `usage: <model> <totalNanoAiu/1e9, 2 decimals> AIU, input <n>, cache read <n>, cache write <n>, output <n>` from `data.usage.model`, `data.usage.copilotUsage.totalNanoAiu`, `data.usage.inputTokens`, `cacheReadTokens`, `cacheWriteTokens`, `outputTokens` (missing numbers are 0). Anything else -> `other: <type>`.
  - `transcript.md`: `# Conversation <Harness> <ID>`, blank line, main log lines; then per subagent file (sorted) a blank line, `## Subagent <file name>`, blank line, its lines. The whole text goes through `maskSecrets` once.
  - `meta.json`: `{skill, harness, conversation, projectRoot, start, skillVersion, logFiles, handoffs}`; `start` = first timestamp of the main log; `logFiles` = absolute paths, main first; `skillVersion: null` and `handoffs: []` until S02 and S03.
  - `skill.md` (until S02): Copilot first `skill.invoked` with `data.name === <skill>` -> `data.content`; Claude Code first `user` record text holding `Base directory for this skill:` at or after the first use of the skill -> the text after that line, trimmed; else `Skill text not found in the Conversation Log.`. `user-interaction.md` = `<home>/.workflow-core/user-interaction.md`, or empty when missing.
  - `impact-rules.md`: the R81 and R82 rules in STE, one `- <Level>: ...` bullet per level with the AIU bands (`1,400 AIU or more`, `350 to 1,399 AIU`, `35 to 349 AIU`, `below 35 AIU`), the 8 Critical items, and the Claude Code conversion rule. Copied from `new URL('../reviewer/impact-rules.md', import.meta.url)`.
  - Stdout: `skill-review: review input: <dir>`, `transcript: <n> records in <m> files`, `skill version: unknown` (S02 changes it).
- **Do not:** edit `tests/skill-review/**`; write outside the input folder; read Executive Summaries, `ledger.md`, or pool files; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R75-01 to R75-06, R64-11, R52-32, R67-09; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S02 - Skill text at the Conversation's version

- **Kind:** build
- **Goal:** `review-input` gives the reviewer the skill and `user-interaction.md` text from `Personal.Workflow` history at the install in effect when the Conversation started, and prints that source commit, or `unknown` with the log's skill text.
- **Depends on:** S01
- **Tier:** delegate - git lookups fully pinned below
- **Review:** required - spawns git processes; test literal in product code
- **Scenarios:** fixture as S01; `<proj>` is a `Personal.Workflow` source (holds `scripts/update-home.mjs` and `language-addons/`) with commit `c1` setting `.github/skills/incubate/SKILL.md` to `v1 text` and `.github/user-interaction.md` to `ui v1`, then `c2` setting them to `v2 text` and `ui v2`
  - R75-07: Given install records `{source: c1, at: <1 h before start>}` and `{source: c2, at: <1 h after start>}`, when `review-input incubate copilot <ID>` runs, then stdout holds `skill version: <c1, 7 chars>`, `skill.md` is `v1 text`, `user-interaction.md` is `ui v1`, and `meta.json` `skillVersion` is the 7-char `c1`
  - R75-08: Given no install record at or before the start and a Copilot `skill.invoked` `incubate` with `data.content` `LOG COPY`, when it runs, then stdout holds `skill version: unknown`, `skill.md` is `LOG COPY`, and `skillVersion` is `null`
  - R75-09: Given `<proj>` is not a `Personal.Workflow` source, `SKILL_REVIEW_SOURCE` unset, no `source` in the Review Record, and an install record before the start, when it runs, then stdout holds `skill version: unknown`
  - R75-10: Given `SKILL_REVIEW_SOURCE=<src>` naming a `Personal.Workflow` source holding `c1` and an install record `{source: c1}` before the start, when it runs from an unrelated `<proj>`, then stdout holds `skill version: <c1>` and `skill.md` is `v1 text`
- **Acceptance tests:** `tests/skill-review/p08-s02.test.mjs`
- **Files:** create `.github/tools/skill-review/src/skill-version.mjs`; edit `.github/tools/skill-review/src/review-input.mjs`
- **Patterns:** `.github/tools/skill-review/src/installs.mjs:80 - installOf over record.installs`; `.github/tools/skill-review/src/handoffs.mjs:105 - spawnSync git with cwd and status check`
- **Decisions:**
  - `skill-version.mjs` exports `sourceRoot({env, record, projectRoot})`: `env.SKILL_REVIEW_SOURCE` when set; else `record.source` when a string; else `projectRoot` when it holds `scripts/update-home.mjs` and a `language-addons` folder; else `null`.
  - It exports `skillAtVersion({root, record, skill, home, start})` returning `{version, skillText, uiText}` or `null`. Install = the record in `record.installs` with the greatest `at` that is `<= start`. Source path: `.github/skills/<skill>/SKILL.md`, or `language-addons/<a>/<b>/SKILL.md` when `<home>/.workflow-core/language-addons/<a>/<b>/SKILL.md` is the skill. Text by `git -C <root> show <source>:<path>` (`spawnSync`, `encoding: 'utf8'`); `uiText` by `<source>:.github/user-interaction.md`, `''` when that fails. `null` when `root` is `null`, no install qualifies, or the skill `git show` fails. `version` = first 7 characters of the install `source`.
  - `review-input` uses it first; on `null` it keeps the S01 log text and installed `user-interaction.md`. Stdout line becomes `skill version: <version>` or `skill version: unknown`; `meta.json` `skillVersion` is `<version>` or `null`.
- **Do not:** edit `tests/skill-review/**`; edit `transcript.mjs`; write outside the input folder; run any git command that writes.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R75-07 to R75-10; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S03 - Handoff artifacts as committed before the Conversation

- **Kind:** build
- **Goal:** `review-input` for a using-skill Conversation adds every Handoff artifact that Conversation read and a writing-skill use wrote, as committed before the Conversation started, and adds none for `incubate`.
- **Depends on:** S01
- **Tier:** delegate - reuses `collectArtifacts` and touch matching in `handoffs.mjs`
- **Review:** required - spawns git processes; test literal in product code
- **Scenarios:** fixture as S01; `<proj>` is a git repo; commits use `GIT_COMMITTER_DATE` and `GIT_AUTHOR_DATE`
  - R55-39: Given a `brain-storm` use in one Conversation that wrote `.workflow/sessions/context-1.md` (`Status: final`), committed as `v1` before a `behavior-spec` Conversation started and as `v2` after, and that Conversation's use read it, when `review-input behavior-spec copilot <ID>` runs, then `handoffs/brain-storm--.workflow__sessions__context-1.md` holds the `v1` text and `meta.json` `handoffs` is `[{"writingSkill":"brain-storm","artifact":".workflow/sessions/context-1.md","commit":"<v1 full hash>"}]`
  - R55-40: Given a `work-planner` use that wrote `.workflow/plans/x/plan.md` and `.workflow/plans/x/phase-01.md`, both committed before a `pull-work` Conversation that read `plan.md`, when it runs, then `handoffs/work-planner--.workflow__plans__x/` holds `plan.md` and `phase-01.md` as committed
  - R55-41: Given an `incubate` Conversation that read a graduated incubation, when it runs, then the folder has no `handoffs` folder and `handoffs` is `[]`
  - R55-42: Given a `behavior-spec` Conversation that read a final Session no skill use wrote, when it runs, then `handoffs` is `[]`
  - R55-43: Given a final Session written by a `brain-storm` use and committed, and a `behavior-spec` Conversation that never read it, when it runs, then `handoffs` is `[]`
- **Acceptance tests:** `tests/skill-review/p08-s03.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/handoffs.mjs`; edit `.github/tools/skill-review/src/review-input.mjs`
- **Patterns:** `.github/tools/skill-review/src/handoffs.mjs:30 - collectArtifacts`; `.github/tools/skill-review/src/handoffs.mjs:67 - touchesIn`
- **Decisions:**
  - Add export `handoffsReadBy({projectRoot, groups, conv, skill})` to `handoffs.mjs`; `findHandoffs` stays unchanged. For each `collectArtifacts` entry with `usingSkill === skill`: it needs a write touch by a use of `writingSkill` in any Conversation of `groups`, and a read touch inside a use of `skill` in `conv`. Returns `[{writingSkill, artifact}]` sorted by `artifact`.
  - Commit: `git -C <projectRoot> log -1 --format=%H --before=<meta.start> -- <artifact>`; skip the artifact when empty. File: `git show <commit>:<artifact>`. Folder: each `.md` name from `git ls-tree --name-only <commit> <artifact>` (path without the trailing `/`), shown the same way.
  - Name: `handoffs/<writingSkill>--<artifact with / replaced by __, trailing / dropped>`; a folder artifact is a folder of that name. `meta.json` `handoffs`: `[{writingSkill, artifact, commit}]` in the same order. No `handoffs` folder when the list is empty.
- **Do not:** edit `tests/skill-review/**`; change `findHandoffs`; write outside the input folder; run any git command that writes.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R55-39 to R55-43; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; an older `findHandoffs` test fails; the same failure after 3 attempts.
- **Outcome:** `git ls-tree` takes `<artifact>/` (with the slash), since without it git lists only the folder entry; `handoffsReadBy` also returns `commit`, `name`, `isFolder`, and `files`, and computes the start from `conv.lines`; `meta.json` keeps exactly `{writingSkill, artifact, commit}`.

## S04 - skill-reviewer agent

- **Kind:** build
- **Goal:** a `skill-reviewer` agent on the strongest model reads only the input folder, every transcript line in full, and writes `report.json` in the schema `lock` reads.
- **Depends on:** S01
- **Tier:** main - the reviewer's instructions need judgment no card can pin
- **Review:** required - creates a shared structure (the report schema); no mutation gate
- **Scenarios:** read `.github/agents/skill-reviewer.agent.md` and `.github/agents/README.md`
  - R75-11: Given the agent file, then its frontmatter has `name: skill-reviewer`, the same `model:` list as `planner.agent.md`, `reasoning-effort: high`, and `tools: ['read', 'search', 'edit', 'Read', 'Grep', 'Glob', 'Write']`
  - R75-12: Given the agent body, then it names `meta.json`, `transcript.md`, `skill.md`, `user-interaction.md`, `impact-rules.md`, `handoffs/`, and `report.json`, and holds the lines `Read every line of transcript.md in full.`, `Read no file outside the input folder.`, and `Never name a C<nn> ID.`
  - R75-13: Given the agent body, then its fenced `json` block parses and has the keys `wentWrong`, `wentWell`, `notChecked`, `verdict`, and a `wentWrong` item with `behavior`, `outcomes` (`impact`, `outcome`, `reason`), `quotes` (`time`, `text`), `rule` (`file`, `rule`), `extraSpend`, `causes` (`part`, `step`, `sentence`), `area`, `change`
  - R75-14: Given `.github/agents/README.md`, then its Agent Roster and Pinned Model Lists tables each hold a `skill-reviewer` row
- **Acceptance tests:** `tests/skill-review/p08-s04.test.mjs`
- **Files:** create `.github/agents/skill-reviewer.agent.md`; edit `.github/agents/README.md`
- **Patterns:** `.github/agents/planner.agent.md:1 - frontmatter and model list`; `.github/agents/test-reviewer.agent.md - read-only reviewer body`
- **Decisions:**
  - The body says: inputs are the input folder path the caller gives; read `meta.json` first; read `transcript.md` in chunks until its last line; judge against `skill.md`, `user-interaction.md`, and each Handoff artifact; rate each bad outcome with `impact-rules.md`; quote at most 25 words copied exactly from one transcript line with its `HH:mm:ss`; name each `Cause` by Part, Step, and one STE sentence, or give `area` values for a requirements miss; never say a `Cause` is not visible; `extraSpend` is `{"aiu": <n>}` for Copilot CLI, `{"model": "<model>", "tokens": {"input": 0, "cacheRead": 0, "cacheWrite": 0, "output": 0}}` for Claude Code, or `null`; write only `<input folder>/report.json`; return one line `report written`.
  - Schema example as the fenced `json` block, matching S05's report schema exactly.
- **Do not:** edit `tests/skill-review/**`; edit any other agent file; edit `scripts/update-home.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R75-11 to R75-14; 4 target tests run
- **Stop and report if:** a file outside Files must change; `workflow-check` rejects the agent file; a locked test looks wrong; the same failure after 3 attempts.

## S05 - Lock the report into the blind sections

- **Kind:** build
- **Goal:** `skill-review lock <input folder>` validates `report.json` and writes the four blind sections once, with W entries by `Impact`, the Verdict word, `None.` sections, masked and cut quotes, and the fixed Not-checked lines.
- **Depends on:** S01
- **Tier:** main - creates the locked report format that P09-P10 copy word for word
- **Review:** required - creates a persisted format and parses untrusted model output; no mutation gate
- **Scenarios:** fixture: an S01 input folder (`meta.json` as S01; Copilot CLI and `skillVersion: "c1c1c1c"` unless stated) plus a hand-written `report.json`
  - R60-23: Given wentWrong [Low entry, High entry], when `lock <dir>` runs, then `locked-report.md` has `W1 - High` before `W2 - Low`, and its `## Verdict` section's first line is `High problems`
  - R81-01: Given one entry with outcomes High and Critical, when it locks, then it shows `W1 - Critical`, lines `- High: ...` and `- Critical: ...`, and the Verdict starts `Critical problems`
  - R60-24: Given empty `wentWrong`, `wentWell`, `notChecked`, when it locks, then each of the first three sections holds only `None.` and the Verdict's first line is `clean`
  - R60-25: Given `meta.json` harness `Claude Code`, when it locks, then `## Not checked` holds `- The Conversation Log holds no Harness instructions, so a finding may come from the Harness.`
  - R75-15: Given `skillVersion: null`, when it locks, then `## Not checked` holds `- The skill version was not found, so the review used the skill text from the Conversation Log.`
  - R60-26: Given any valid report, then `locked-report.md` headings are exactly `## What went wrong`, `## What went well`, `## Not checked`, `## Verdict`, in that order, and stdout holds `skill-review: report locked: <dir>/locked-report.md` and `verdict: <word>`
  - R64-12: Given a quote `export OPENAI_KEY=sk-test-9f8e7d6c5b4a then rerun` and a 40-word quote, when it locks, then they read `"export OPENAI_KEY=[secret removed] then rerun"` and the first 25 words plus `...`, stdout and `locked-report.json` `notices` hold `notice: secret-removed: 1 quotes`, and no file holds `sk-test-9f8e7d6c5b4a` (failure)
  - R76-01: Given a locked folder, when `lock <dir>` runs again with a changed `report.json`, then stdout is `skill-review failed: already-locked: <dir>/locked-report.md`, exit 1, and both locked files are byte-identical (failure)
  - R75-16: Given a `causes` item whose `step` holds `C04`, when it locks, then stdout is `skill-review: report-invalid: wentWrong[0].causes[0]: names a Cause ID`, exit 1, and no locked file exists (failure)
  - R75-17: Given an entry with empty `causes` and empty `area`, when it locks, then stdout is `skill-review: report-invalid: wentWrong[0]: no Cause and no Area` (failure)
  - R52-33: Given no `report.json`, when it locks, then stdout is `skill-review failed: review-failed: report.json missing`, exit 1 (failure)
- **Acceptance tests:** `tests/skill-review/p08-s05.test.mjs`
- **Files:** create `.github/tools/skill-review/src/lock.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/summary.mjs:81 - renderSummary section layout`; `.github/tools/skill-review/src/entries.mjs - quote collapse, maskSecrets, 25-word cut`
- **Decisions:**
  - Report schema: `{wentWrong:[{behavior, outcomes:[{impact, outcome, reason}], quotes:[{time, text}], rule:{file, rule}, extraSpend, causes:[{part, step, sentence}], area:[string], change}], wentWell:[{text, quote:{time, text}}], notChecked:[string], verdict:string}`; `impact` is `Critical`, `High`, `Medium`, or `Low`.
  - Validation, first problem only, as `skill-review: report-invalid: <path>: <problem>`, exit 1, nothing written: `<key>: missing`; `...outcomes: empty`; `...impact: unknown Impact`; `wentWrong[i]: no Cause and no Area`; any `causes` field matching `/\bC\d{2,}\b/` -> `names a Cause ID`; a `sentence` matching `/not visible/i` -> `Cause not visible`; a quote `time` not `HH:mm:ss` -> `not HH:mm:ss`. Missing `meta.json` -> `skill-review failed: input-missing: <dir>`.
  - Observation `Impact` = highest outcome `Impact`; W order = `Impact` desc, then report order; IDs `W1`...
  - Entry: `W<n> - <Impact>`, behavior line, `- <Impact>: <outcome> - <reason>` per outcome, `- Quote <time>: "<text>"` per quote, `- Rule: <file>: <rule>`, `- Extra spend: none` (`null`) | `<n> AIU` (`aiu`, rounded, `en-US` separators) | `<sum> tokens, AIU unknown` (tokens), `- Cause: <part> <step>: <sentence>` per cause or `- Area: <a>, <b>`, `- Change to consider: <change>`; blank line between entries. Well: `- <text> Quote <time>: "<text>"`. Not checked: `- <item>` per item, then the Claude Code line, then the unknown-version line. Empty -> `None.`. Verdict: word line (`Critical problems`, `High problems`, `Medium problems`, `Low problems`, `clean`), then the verdict text line. A blank line follows each heading and separates sections.
  - Quote text: collapse whitespace, `maskSecrets`, cut to 25 words plus `...`. Notice `notice: secret-removed: <n> quotes` (quotes holding `[secret removed]`) only when n > 0.
  - `locked-report.json`: `{sha256, observations:[{id, impact, ...}], wentWell, notChecked, verdict:{word, text}, notices}`; `sha256` of `locked-report.md`. Both files exist -> `already-locked`.
- **Do not:** edit `tests/skill-review/**`; edit `report.json`; write outside the input folder; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R60-23 to R60-26, R81-01, R75-15 to R75-17, R64-12, R76-01, R52-33; 11 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S06 - Look up every quote in the Conversation Log

- **Kind:** build
- **Goal:** `lock` looks up each quote in the Conversation Log at its stated time and prints a `quote-not-found` notice for each quote it cannot find, without changing the locked sections.
- **Depends on:** S05
- **Tier:** delegate - one module and one call site, fully pinned below
- **Review:** required - test literal in product code
- **Scenarios:** fixture as S05, with the Copilot log of `meta.json` holding `user.message` `please keep the old layout` at `09:14:03Z` and `assistant.message` `I will rewrite the file now` at `09:15:10Z`
  - R76-02: Given W1 quotes `I will rewrite the file now` at `09:15:40`, when it locks, then stdout holds no `quote-not-found` line (boundary: 30 s away)
  - R76-03: Given W1 quotes `I never said that` at `09:15:10`, when it locks, then stdout and `locked-report.json` `notices` hold `notice: quote-not-found: W1 09:15:10`, and `locked-report.md` still shows the quote (failure)
  - R76-04: Given a well quote `please keep the old layout` at `09:16:30`, when it locks, then stdout holds `notice: quote-not-found: well 1 09:16:30` (more than 60 s away) (failure)
  - Q-quote-accuracy-01: Given 3 quotes, 2 present in the log at their times and 1 invented, when it locks, then exactly 1 `quote-not-found` line is printed, for the invented one
  - R76-05: Given a Claude Code subagent record holding the quoted text at the stated time, when it locks, then no `quote-not-found` line is printed
- **Acceptance tests:** `tests/skill-review/p08-s06.test.mjs`
- **Files:** create `.github/tools/skill-review/src/quotes.mjs`; edit `.github/tools/skill-review/src/lock.mjs`
- **Patterns:** `.github/tools/skill-review/src/transcript.mjs - transcriptLines (written in S01)`; `.github/tools/skill-review/src/secrets.mjs:12 - maskSecrets`
- **Decisions:**
  - `quotes.mjs` exports `findQuote(meta, time, text)` -> boolean. Candidates: records of every `meta.logFiles` file with a timestamp whose local `HH:mm:ss` is within 60 seconds of `time` (seconds of day, no date). Haystack: the record's `transcriptLines` content joined with a space, `maskSecrets`, whitespace collapsed. Needle: `text` with a trailing `...` removed, whitespace collapsed, split on `[secret removed]`; found when the parts occur in order in one haystack. Case-sensitive.
  - `lock` checks wentWrong quotes in W order, then well quotes in report order; notices `notice: quote-not-found: W<n> <time>` and `notice: quote-not-found: well <n> <time>` go to stdout after `report locked` and before `verdict:`, and to `locked-report.json` `notices` after any `secret-removed` notice. `locked-report.md` does not change.
- **Do not:** edit `tests/skill-review/**`; edit `transcript.mjs`; change the locked section text; add dependencies.
- **Outcome:** `well <n>` is the entry's position under What went well; a quote that is only `[secret removed]` counts as not found; an unreadable log file is skipped, so its quotes show as not found.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R76-02 to R76-05, Q-quote-accuracy-01; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S07 - Extra spend in AIU and the Impact bands

- **Kind:** build
- **Goal:** `lock` shows each Observation's extra spend in AIU, converting Claude Code tokens at the newest Project Repo Copilot CLI rates for the same model, and raises the Observation's `Impact` to its AIU band.
- **Depends on:** S06
- **Tier:** delegate - arithmetic over a pinned record shape
- **Review:** none
- **Scenarios:** fixture as S05; `SKILL_REVIEW_COPILOT_HOME` set; a rate record is a Copilot `session.usage_record` whose `data.usage.copilotUsage.tokenDetails` holds `{batchSize:1000000, costPerBatch, tokenCount, tokenType, model}` items
  - R82-01: Given a Copilot W1 with one High outcome and `extraSpend` `{"aiu":1520}`, when it locks, then it shows `W1 - Critical` and `- Extra spend: 1,520 AIU`, and the Verdict starts `Critical problems`
  - R82-02: Given `{"aiu":1390}` and one Medium outcome, when it locks, then it shows `W1 - High` (boundary)
  - R81-02: Given `{"aiu":2}` and one Low outcome, then `W1 - Low`; given `{"aiu":40}` and one Low outcome, then `W1 - Medium`
  - R82-03: Given a Claude Code W1 with `extraSpend` `{"model":"claude-sonnet-5.5","tokens":{"input":0,"cacheRead":2000000,"cacheWrite":0,"output":0}}` and a Project Repo Copilot log with `cache_read` `costPerBatch` 10000000000 for `claude-sonnet-5.5`, when it locks, then it shows `- Extra spend: 20 AIU`
  - R82-04: Given the same W1, one Low outcome, `cacheRead` 3000000000, and no Copilot log showing `claude-sonnet-5.5`, when it locks, then it shows `- Extra spend: 3,000,000,000 tokens, AIU unknown` and `W1 - Low` (failure)
  - R82-05: Given two Project Repo Copilot logs with `cache_read` rates 10 and 20 AIU per 1M for the model, the newer by last record timestamp at 20, when it locks, then it shows `- Extra spend: 40 AIU`
- **Acceptance tests:** `tests/skill-review/p08-s07.test.mjs`
- **Files:** create `.github/tools/skill-review/src/spend.mjs`; edit `.github/tools/skill-review/src/lock.mjs`
- **Patterns:** `.github/tools/skill-review/src/logs.mjs:31 - findCopilotConversations`; `.github/tools/skill-review/src/pool.mjs:55 - lastTimestamp`
- **Decisions:**
  - `spend.mjs` exports `copilotRates({projectRoot, copilotHome, model})` -> `{input, cacheRead, cacheWrite, output}` in AIU per token, or `null`: from the Project Repo Copilot Conversation with the latest last timestamp that has a `tokenDetails` item for `model`; per `tokenType` (`input`, `cache_read`, `cache_write`, `output`) the last such item in that log; rate = `costPerBatch / batchSize / 1e9`; a type with no item has rate 0.
  - `aiuOf(extraSpend, meta, env)`: `{aiu}` -> `aiu`; `{model, tokens}` -> sum of tokens x rate, or `null` when `copilotRates` is `null`; `null` -> `null`. `copilotHome` = `env.SKILL_REVIEW_COPILOT_HOME` else `~/.copilot`.
  - Band: `aiu >= 1400` Critical, `>= 350` High, `>= 35` Medium, else none. Observation `Impact` = higher of its highest outcome and its band; outcome lines keep their own `Impact`. W order and the Verdict use the raised `Impact`. No band when AIU is unknown.
  - Display: `<Math.round(aiu)> AIU` with `en-US` separators; unknown -> `<token sum, en-US> tokens, AIU unknown`.
- **Do not:** edit `tests/skill-review/**`; read Copilot logs outside the Project Repo; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R82-01 to R82-05, R81-02; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S08 - Secret mask edge forms

- **Kind:** build
- **Goal:** a secret label followed by spaces, an escaped-quote value holding a space, or a private-key block with no END line shows `[secret removed]` with nothing of the value left, on every screen and file that uses `maskSecrets`.
- **Depends on:** none
- **Tier:** delegate - two regexes in `secrets.mjs`, fully pinned below
- **Review:** required - touches secrets
- **Scenarios:** fixture as P07 S05 (`pool incubate --out <file>`, Copilot Conversations, opening request from the `user.message` before `skill.invoked`)
  - R64-13: Given the opening request `use password=  hunter2 now`, when `pool incubate` runs, then its entry quotes `"use password=[secret removed] now"` and neither stdout nor the pool file holds `hunter2` (failure)
  - R64-14: Given the opening request `key -----BEGIN RSA PRIVATE KEY----- MIIEabc more`, when it runs, then its entry quotes `"key [secret removed]"` and nothing holds `MIIEabc` (failure)
  - R64-15: Given the opening request `set password=\"a b\" then`, when it runs, then its entry quotes `"set password=[secret removed] then"` and nothing holds `b\"` (failure)
- **Acceptance tests:** `tests/skill-review/p08-s08.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/secrets.mjs`
- **Patterns:** `.github/tools/skill-review/src/secrets.mjs:6 - PEM and ASSIGNED regexes`
- **Decisions:**
  - `PEM` becomes `/-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----|[\s\S]*$)/g`.
  - `ASSIGNED` becomes `/(password=|token=|secret=|key=)[ \t]*(\\"(?:[^\\\u0000]|\\(?!"))*(?:\\")?|"(?:\\.|[^"\\\u0000])*"?|'(?:\\.|[^'\\\u0000])*'?|[^\s\u0000]+)/gi`; spaces after the label are masked with the value.
  - Pass order and everything else in `secrets.mjs` stay unchanged.
- **Do not:** edit `tests/skill-review/**`; edit any file but `secrets.mjs`; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R64-13 to R64-15; 3 target tests run
- **Stop and report if:** a file outside Files must change; a P07 R64 test fails; a locked test looks wrong; the same failure after 3 attempts.

## S09 - skill-reviewer tools follow the R43 mapping

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R75-11]` expects the `skill-reviewer` tools line `['read', 'search', 'edit', 'Read', 'Grep', 'Glob', 'Edit', 'Write']`, because home-repo-workflow R43 maps Copilot `edit` to both `Edit` and `Write`.
- **Depends on:** S04
- **Tier:** main - test-fix cards are never dispatched to `coder`
- **Review:** none
- **Restores:** `[R75-11]`; home-repo-workflow `[R43-01]` (P07 S01 adds `skill-reviewer` to its `COPILOT_NAMES`) and `[R43-03]` (P07 S01 counts seven agents)
- **Acceptance tests:** `tests/skill-review/p08-s04.test.mjs`
- **Files:** none
- **Decisions:**
  - The R75-11 expected tools string gains `'Edit'` before `'Write'`. No other line changes.
- **Do not:** edit any other test.

## S10 - Add Edit to the skill-reviewer tools

- **Kind:** fix
- **Goal:** `.github/agents/skill-reviewer.agent.md` lists `tools: ['read', 'search', 'edit', 'Read', 'Grep', 'Glob', 'Edit', 'Write']`, so it carries every Claude name its Copilot `edit` maps to.
- **Depends on:** S09; home-repo-workflow P07 S01
- **Tier:** main - one frontmatter line
- **Review:** none
- **Restores:** `[R75-11]`; home-repo-workflow `[R43-01]`
- **Files:** edit `.github/agents/skill-reviewer.agent.md`
- **Decisions:** only the `tools:` line changes; the body still says to write only `report.json`.
- **Do not:** edit any test; change the body or other frontmatter lines.
- **Done when:** `node --test --test-reporter=tap "tests/skill-review/*.test.mjs" "tests/home-repo-workflow/p04-s04.test.mjs"` exits 0
- **Stop and report if:** another home-repo-workflow test fails because of the agent.

## S11 - review-input never deletes a folder it did not make

- **Kind:** fix
- **Goal:** `review-input` replaces its `--out` folder only when that folder is missing, empty, or holds a `meta.json`; any other folder stops the run with `skill-review failed: out-not-empty: <dir>` and is left untouched.
- **Depends on:** S01
- **Tier:** main - one guard before `rmSync`
- **Review:** required - destructive file operation
- **Restores:** review - `review-input.mjs` `rmSync(outDir, {recursive: true})` deletes any user-given `--out` folder, such as `--out .`
- **Files:** edit `.github/tools/skill-review/src/review-input.mjs`
- **Decisions:** the check runs after every other check and before any write; a folder holding `meta.json` (one `review-input` made) is still replaced whole.
- **Do not:** edit any test; change the folder layout.
- **Done when:** `node --test --test-reporter=tap "tests/skill-review/*.test.mjs"` exits 0
- **Stop and report if:** a locked test writes into a non-empty `--out` folder with no `meta.json`.

## S12 - Only a commit hash reaches git show

- **Kind:** fix
- **Goal:** `skillAtVersion` treats an install whose `source` is not 7-40 lowercase hex as no install, so a Review Record value never reaches `git show` as an option.
- **Depends on:** S02
- **Tier:** main - one check in `skill-version.mjs`
- **Review:** required - spawns git with record-derived values
- **Restores:** review - `skill-version.mjs` passes `install.source` to `git show` unchecked; a value such as `--output=<file>` is read as an option
- **Files:** edit `.github/tools/skill-review/src/skill-version.mjs`
- **Decisions:** the check is `/^[0-9a-f]{7,40}$/` on `install.source`; a failing value gives `null` (`skill version: unknown`).
- **Do not:** edit any test; change the install choice rule.
- **Done when:** `node --test --test-reporter=tap "tests/skill-review/*.test.mjs"` exits 0
- **Stop and report if:** a locked test uses a non-hex install source.
