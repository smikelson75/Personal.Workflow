# P07 - Pick a Conversation from a skill's Pool

- **Outcome:** In a Home-layout Project Repo, `skill-review pool` lists the skills with a non-empty Pool; `skill-review pool <skill>` shows that skill's Triage, Tokens, and random lists without `deep` or running Conversations; and `skill-review pick <skill> <answer>` turns the Developer's answer into one Conversation or `none`. The `skill-review` skill starts using these commands in P10.
- **Covers:** R52 (skill listing, nothing-to-review lines, `unknown-skill`, `records-unreadable` for `format: 2`, pick `none`), R54 (Pool exclusion of `deep` marks), R59 (`unrecorded-install` notice on Pool runs), R64 (masked, cut quotes on the R74 screen), R65, R67 (`home-layout-required` for `pool` and `pick`), R74, Q-recognition (Pool entries)
- **Invariants:**
  - ES modules (`.mjs`), Node built-ins only, no dependencies, no network modules and no `fetch`.
  - Code in `.github/tools/skill-review/src/`; `cli.mjs` `main(argv, env, cwd)` returns `{lines, code}`. Failure is one stdout line `skill-review failed: <category>: <detail>`, exit 1. `pool` and `pick` never write to the Home Repo or the Project Repo; `pool <skill>` writes only its pool file.
  - Project Repo root is `git rev-parse --show-toplevel` from `cwd` (existing `gitToplevel` in `cli.mjs`); Home layout is `homeFor(env)` from `record.mjs`.
  - Do not change `record.mjs`, `finish.mjs`, `slice.mjs`, `apply.mjs`, or any flag-review behavior; their locked tests must keep passing.
  - Clock: `SKILL_REVIEW_NOW` (ISO) else `Date.now()`. Screen times are local `YYYY-MM-DD HH:mm`; tests pass `TZ=UTC`.
  - Tests read stable markers only: stdout lines, exit codes, the pool file, record file bytes, and `git log` / `git status --porcelain`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/skill-review/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R74-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R29-01] Glossary defines the 13 added terms with Slice and Card separate` - owner outside this plan (Glossary term cap; see plan Carry-forward)
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (home-repo-workflow fixture and Glossary `Retired by` links)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (home-repo-workflow R47 vs the `pwf` rename in `a760c8f`)
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/**/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs" > <tap file>`, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <tap file> --phase-file .workflow/plans/skill-review/phase-07.md <scenario IDs of S02-S04>` (trace.mjs reads `--tap`, not stdin)
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Untrack committed worktree gitlinks

- **Kind:** setup
- **Goal:** `git ls-files -s .claude/worktrees` prints nothing and `.claude/worktrees/` is ignored, so `[Q-version-identity]` in `tests/home-repo-workflow/p02-s05.test.mjs` no longer reads a gitlink folder as a file.
- **Depends on:** none
- **Tier:** main - setup card with git index changes
- **Review:** required - runs git operations; no mutation gate
- **Files:** edit `.gitignore` (create it when missing); git index entries `.claude/worktrees/incubate-log-record-drift` and `.claude/worktrees/pull-work-session-review`
- **Patterns:** `tests/home-repo-workflow/p02-s05.test.mjs:67 - crlfCopy reads every tracked path as a file`
- **Decisions:**
  - Run `git rm --cached .claude/worktrees/incubate-log-record-drift .claude/worktrees/pull-work-session-review`; the worktree folders on disk stay untouched.
  - Add the line `.claude/worktrees/` to `.gitignore`.
  - Commit with `chore(repo): untrack worktree gitlinks`.
- **Do not:** delete or prune any worktree folder or branch; edit any test; run `git worktree remove`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="Q-version-identity" "tests/home-repo-workflow/*.test.mjs"` exits 0 with 1 passing test, and `git ls-files -s .claude/worktrees` prints nothing.
- **Stop and report if:** another tracked gitlink outside `.claude/worktrees/` exists; the test still fails with a different error; the same failure after 3 attempts.

## S02 - Review Record format 2 and Pool membership

- **Kind:** build
- **Goal:** `skill-review pool` lists each known skill with a non-empty Pool as `<skill> (<n> in Pool)`, and `pool <skill>` stops with the R52 empty-Pool, unknown-skill, and layout lines, all computed from a `format: 2` Review Record and both Harnesses' Conversation Logs.
- **Depends on:** S01
- **Tier:** main - creates `review-record.mjs` and `pool.mjs`, which P07 S03-S04 and P08-P12 build on
- **Review:** required - creates a shared structure later cards build on and a persisted format; no mutation gate
- **Scenarios:** fixture: `<home>` (with `.claude/skills/<name>/SKILL.md` for `brain-storm`, `conventional-commit`, `incubate`, `pull-work`), `<proj>` git repo, Copilot and Claude Code homes, `WORKFLOW_HOME=<home>`, `TZ=UTC`, `SKILL_REVIEW_NOW=2026-11-29T12:00:00Z`; every Conversation's last record is older than 15 minutes unless stated
  - R52-23: Given 2 `brain-storm` and 3 `incubate` Conversations in `<proj>` and none for `pull-work`, when `pool` runs, then stdout is exactly `brain-storm (2 in Pool)` then `incubate (3 in Pool)` and exit 0
  - R52-24: Given no Conversation in `<proj>` used a known skill, when `pool` runs, then stdout is `skill-review: nothing to review` and exit 0
  - R52-25: Given no `incubate` Conversation, when `pool incubate` runs, then stdout is `skill-review: nothing to review for incubate` and exit 0
  - R52-26: Given `pool pul-work`, when it runs, then stdout line 1 is `skill-review failed: unknown-skill: pul-work`, line 2 is `known skills: brain-storm, conventional-commit, incubate, pull-work`, exit 1, and the record file is byte-identical (failure)
  - R52-27: Given a Copilot `pull-work` Conversation whose `session.start` cwd is a sibling folder `<tmp>/Scheduler`, and one whose cwd is `<proj>/src`, when `pool` runs, then stdout is `pull-work (1 in Pool)`
  - R52-28: Given `<home>/.workflow-core/language-addons/node-javascript/vitest-javascript/SKILL.md` and one Conversation that used `vitest-javascript`, when `pool` runs, then stdout holds `vitest-javascript (1 in Pool)`
  - R52-29: Given `review-record.json` holding `{"format":3}`, when `pool incubate` runs, then stdout is `skill-review failed: records-unreadable: <absolute record path>` and exit 1 (failure)
  - R54-12: Given 3 `incubate` Conversations, one marked `deep` for `incubate` in a `format: 2` record, when `pool` runs, then stdout holds `incubate (2 in Pool)`
  - R54-13: Given a Conversation marked `deep` for `pull-work` that also used `conventional-commit`, when `pool` runs, then stdout holds `conventional-commit (1 in Pool)` and no `pull-work` line
  - R54-14: Given a `deep` `incubate` Conversation whose log gained 40 records dated after its mark date, when `pool` runs, then it is still not counted
  - R54-15: Given a `format: 1` record with 12 `observations` and `skim` positions for 2 `incubate` Conversations, when `pool` runs, then stdout holds `incubate (2 in Pool)`, exit 0, and the record file is byte-identical
  - R74-01: Given 2 `incubate` Conversations whose last records are 5 and 16 minutes before `SKILL_REVIEW_NOW`, when `pool` runs, then stdout holds `incubate (1 in Pool)` (boundary)
  - R65-07: Given a Claude Code `incubate` log with a record of type `thinking_v9` at line 12, when `pool` runs, then stdout holds `notice: unknown-record: Claude Code <id> line 12: type "thinking_v9"` before the skill lines
  - R65-08: Given only Copilot logs for `<proj>`, when `pool incubate` runs, then stdout holds `notice: no-conversation-log: Claude Code`
  - R65-09: Given logs holding records of types `agent-setting`, `api-request`, `ai-title`, `session.resume`, `model.response`, and `permission.requested`, when `pool` runs, then stdout holds no `notice: unknown-record` line
  - R59-11: Given `<home>/.git/personal-workflow/manifest.json` with version `7e8d9f0` and no install record for it, when `pool` runs, then stdout holds `notice: unrecorded-install: 7e8d9f0`; with a matching install record it holds no such line
  - R67-08: Given `WORKFLOW_HOME` unset, when `pool` runs, then stdout is `skill-review failed: home-layout-required: start the Harness with the Launch Script`, exit 1, and no file changes (failure)
- **Acceptance tests:** `tests/skill-review/p07-s02.test.mjs`
- **Files:** create `.github/tools/skill-review/src/review-record.mjs`; create `.github/tools/skill-review/src/pool.mjs`; edit `.github/tools/skill-review/src/cli.mjs`; edit `.github/tools/skill-review/src/logs.mjs`
- **Patterns:** `.github/tools/skill-review/src/record.mjs:21 - readRecord error shape`; `.github/tools/skill-review/src/logs.mjs:31 - Conversation discovery`; `.github/tools/skill-review/src/uses.mjs:4 - segmentUses with copilotSkillStart / claudeSkillStart`; `.github/tools/skill-review/src/finish.mjs:25 - unrecordedInstall`
- **Decisions:**
  - `review-record.mjs` exports `readReviewRecord(home)`: missing file -> `{format:2, deep:{}, handoffs:[], observations:[], causes:[], installs:[], nextObservation:1, nextCause:1}`; `format: 1` -> `{format:2, deep:{}, handoffs, observations:[], causes:[], installs, nextObservation, nextCause:1, legacy:{observations, conversations}}` copied from the v1 keys; `format: 2` returned as read; anything else throws `{category:'records-unreadable', detail:<absolute path>}`. It never writes.
  - `deep` shape: `{"<skill>": {"<Harness>:<Conversation ID>": {"date":"YYYY-MM-DD","path":"<Executive Summary path or doc#heading>"}}}`; Harness is `Copilot CLI` or `Claude Code`.
  - `pool.mjs` exports `knownSkills(home)` (sorted names of folders holding `SKILL.md` under `<home>/.claude/skills/*/` and `<home>/.workflow-core/language-addons/*/*/`) and `buildPools({home, projectRoot, env, now})` returning `{notices, pools: Map<skill, Conversation[]>}`. A Conversation joins a skill's Pool when a use from `segmentUses` names that skill, it is not in `deep[skill]`, and `now - last record timestamp >= 15 min`.
  - Notice order: `unrecorded-install`, then `no-conversation-log` (Copilot CLI before Claude Code), then `unknown-record` lines in file order, over every Conversation of the Project Repo.
  - Add to `COPILOT_TYPES`: `session.resume`, `session.auto_mode_resolved`, `session.usage_checkpoint`, `subagent.deselected`, `skill.invoked_ref`, `skill.context_delivered_ref`, `permission.requested`, `permission.completed`, `external_tool.requested`, `external_tool.completed`, and every `model.*` type (`model.turn_started`, `model.model_call_started`, `model.captured_assignment_context`, `model.model_call_success`, `model.message`, `model.response`, `model.turn_ended`, `model.messages_snapshot`). Add to `CLAUDE_TYPES`: `agent-setting`, `atis-latch`, `api-request`, `api-request-shape`, `api-request-blob`, `tools-used`, `ai-title`, `agent-name`, `relocated`, `worktree-state`, `file-history-delta`.
  - `cli.mjs` routes `pool [<skill>]` to `pool.mjs` `poolCommand(args, env, cwd)`. Check order: Home layout, record readable, skill known. With a skill and a non-empty Pool, S03 prints the lists; until S03, print nothing more.
- **Do not:** edit `tests/skill-review/**`; edit `record.mjs`; write any file; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R52-23 to R52-29, R54-12 to R54-15, R74-01, R65-07 to R65-09, R59-11, R67-08; 17 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; an older locked test fails after the `COPILOT_TYPES` or `CLAUDE_TYPES` change; the same failure after 3 attempts.

## S03 - Triage, Tokens, and random lists

- **Kind:** build
- **Goal:** `skill-review pool <skill>` with a non-empty Pool prints the R74 Triage, Tokens, and `R` lists with recognizable entries, and writes the pool file that `pick` reads.
- **Depends on:** S02
- **Tier:** main - pins the entry facts (tokens, active time, opening request, secret mask) that P08-P11 reuse
- **Review:** required - parses untrusted Conversation Log input; no mutation gate
- **Scenarios:** fixture as S02
  - R74-02: Given 7 `incubate` Conversations plus 1 `deep` and 1 running, when `pool incubate` runs, then stdout is `Triage`, 3 entries `1.`-`3.` each followed by a `   Why: ` line, `Tokens`, entries `4.`-`6.`, `R. Random: one Conversation from the Pool of 7`, then `skill-review: pool file: <path>`, and no line names the `deep` or running Conversation
  - R74-03: Given a Copilot Conversation started `2026-11-26T14:05:00Z` whose opening `user.message` is `explore an idea about pools`, when it shows, then its entry text is `2026-11-26 14:05 Copilot CLI <first 8 of ID> "explore an idea about pools" - <m> min, after: none` with `, <tokens>` appended in Tokens entries
  - R74-04: Given Claude Code `b5503bfa` whose use holds 2 records of one `message.id` and a subagent file `b5503bfa-.../subagents/agent-1.jsonl` starting inside the use, summing 11,800,000 tokens, the most in the Pool, and Triage rank 3, when the lists show, then entry 4 starts with that entry and ends `, 11.8M tokens (also 3)`
  - R74-05: Given use records from 09:00 to 09:10 and from 11:00 to 11:05, when the entry shows, then it reads `- 15 min` (boundary)
  - R74-06: Given a Copilot log holding a `session.resume` record, when the entry shows, then it reads `- <m> min, resumed, after: ...`
  - R74-07: Given Cause `C03` (part `incubate`, `changeCommit` `abc1234`) in an install record at `2026-11-20T10:00:00Z` whose `contains` holds `abc1234`, when Conversations started `2026-11-21` and `2026-11-19` show, then they read `after: C03` and `after: none`
  - R74-08: Given a Pool of 2, when the lists show, then Triage holds `1.`-`2.` and Tokens holds `4.`-`5.`
  - R74-09: Given one Conversation with a typed Developer message `no, that is wrong` and 2 failed tool calls and others with no signal, when Triage shows, then it is entry 1 with `   Why: The Developer corrected the assistant during this work.`, and no `Why:` line has more than 20 words or holds `token`, `min`, `active`, or `resumed`
  - R64-05: Given the opening request `export OPENAI_KEY=sk-test-9f8e7d6c5b4a then rerun`, when its entry shows, then it reads `"export OPENAI_KEY=[secret removed] then rerun"` and stdout holds no `sk-test-9f8e7d6c5b4a` (failure)
  - R64-06: Given a 40-word opening request, when its entry shows, then the quote is its first 25 words followed by `...`
  - Q-recognition-pool: Given the R74-02 Pool, when the lists show, then every numbered entry holds a `YYYY-MM-DD HH:mm` time, `Copilot CLI` or `Claude Code`, and a quoted opening request
- **Acceptance tests:** `tests/skill-review/p07-s03.test.mjs`
- **Files:** create `.github/tools/skill-review/src/entries.mjs`; create `.github/tools/skill-review/src/secrets.mjs`; edit `.github/tools/skill-review/src/pool.mjs`
- **Patterns:** `.github/tools/skill-review/src/signals.mjs:9 - per-use signal scan with classify`; `.github/tools/skill-review/src/records.mjs:1 - classify roles`; `.github/tools/skill-review/src/installs.mjs:80 - installOf`
- **Decisions:**
  - Facts per Conversation, over all its uses of the skill: start = first `timestamp` in the main log; active minutes = sum of gaps of at most 15 min between consecutive timestamped main-log records inside each use, rounded to whole minutes; `resumed` = a `session.resume` record (Copilot CLI only).
  - Tokens: Copilot CLI sums `data.usage.inputTokens + data.usage.outputTokens` of `session.usage_record` records inside the use lines. Claude Code sums `input_tokens + cache_creation_input_tokens + cache_read_input_tokens + output_tokens` of `assistant` records inside the use, once per `message.id`, plus every `<log folder>/<ID>/subagents/*.jsonl` whose first timestamp lies between the use's first and last timestamps. Format: `>= 1e6` -> one decimal `M tokens`; `>= 1e3` -> rounded `K tokens`; else `<n> tokens`.
  - Opening request: Copilot CLI uses the nearest `user.message` `data.content` at or before the use start, else the first after. Claude Code uses the first `user` record at or after the use start that is not `isMeta` and not a `tool_result`; `<command-name>/x</command-name>` text becomes `/x` plus ` <command-args>` when non-empty.
  - Quote: collapse whitespace, then `maskSecrets` (exported from `secrets.mjs`, returns `{text, count}`; prefixes `sk-`, `ghp_`, `github_pat_`, `AKIA`; values after case-insensitive `password=`, `token=`, `secret=`, `key=`; `-----BEGIN ... PRIVATE KEY-----` blocks; each becomes `[secret removed]`, never re-masked), then cut to 25 words plus `...`.
  - `after:` = IDs of `causes` with `part === <skill>` and a `changeCommit` whose earliest install `at` (install `contains` holds the commit), else `trackerCommitAt`, is before the start; sorted; `none` when empty.
  - Triage signals in this order, each with its reason: correction (a typed user message matching `/^(no|stop|wrong|don't|do not|that's not|that is not)\b/i`) `The Developer corrected the assistant during this work.`; tool errors >= 2 `Several tool calls failed during this work.`; question-tool calls >= 5 `The assistant asked the Developer many questions.`; an assistant text > 4000 chars `The assistant wrote some very long replies.`; wall minutes >= 60 and >= 4x active `The work stopped for long times and then went on.`; resumed `The Conversation ended and then went on later.` Score = signals present; order score desc, start desc, ID asc; reason = first signal present, else `No warning signs; this is among the newest work in the Pool.`
  - Tokens order: tokens desc, start desc, ID asc. Only Tokens entries add ` (also <n>)`.
  - Pool file: `--out <file>`, else `<os.tmpdir()>/skill-review-pool-<Project Repo folder name>-<skill>.json`, holding `{skill, entries:{"1":{harness,id},...}, pool:[{harness,id,text}]}` with every Pool member.
- **Do not:** edit `tests/skill-review/**`; write anything but the pool file; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R74-02 to R74-09, R64-05, R64-06, Q-recognition-pool; 11 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S04 - Resolve the Developer's pick

- **Kind:** build
- **Goal:** `skill-review pick <skill> <answer>` turns a number, `R`, or `none` into one picked Conversation or the R52 no-pick line, using the pool file from `pool <skill>`.
- **Depends on:** S03
- **Tier:** delegate - one command reading the pinned pool file
- **Review:** none
- **Scenarios:** fixture as S02, after `pool incubate --out <file>` has run
  - R74-10: Given Tokens entry 4 is Claude Code `b5503bfa-...`, when `pick incubate 4 --pool <file>` runs, then stdout is `picked: Claude Code <full ID>` and exit 0
  - R74-11: Given a Pool of 1 eligible Conversation plus 1 `deep` and 1 running, when `pick incubate R --pool <file>` runs with `SKILL_REVIEW_RANDOM` set to `0`, `0.5`, and `0.99`, then each time stdout line 1 is `picked: <Harness> <eligible ID> (random)` and line 2 is `R. <its entry text>`
  - R52-30: Given `pick incubate none --pool <file>`, when it runs, then stdout is `skill-review: no Conversation picked; nothing reviewed`, exit 0, the record file is byte-identical, and the Home Repo has no new commit
  - R74-12: Given entries 1-6, when `pick incubate 9 --pool <file>` runs, then stdout is `skill-review failed: bad-answer: 9` and exit 1 (failure)
  - R52-31: Given a pool file written for `brain-storm`, or none at the path, when `pick incubate 1 --pool <file>` runs, then stdout is `skill-review failed: pool-missing: run pool incubate first` and exit 1 (failure)
- **Acceptance tests:** `tests/skill-review/p07-s04.test.mjs`
- **Files:** create `.github/tools/skill-review/src/pick.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/pool.mjs - poolCommand argument and failure handling (written in S02)`; `.github/tools/skill-review/src/cli.mjs - subcommand routing`
- **Decisions:**
  - `cli.mjs` routes `pick <skill> <answer> [--pool <file>]` to `pick.mjs` `pickCommand(args, env, cwd)`; default pool path as in S03 (`<os.tmpdir()>/skill-review-pool-<Project Repo folder name>-<skill>.json`).
  - Checks in order: Home layout (`home-layout-required` line as in `pool`), pool file readable JSON with `skill === <skill>` (else `pool-missing`), answer.
  - Answer `none` (any case) -> the no-pick line, exit 0. A number that is a key of `entries` -> `picked: <harness> <id>`. `R` or `r` -> index `Math.floor(r * pool.length)` with `r = Number(env.SKILL_REVIEW_RANDOM)` when it is in `[0,1)`, else `Math.random()`; print `picked: <harness> <id> (random)` then `R. <text>`. Any other answer -> `bad-answer: <answer>`.
  - `pick` writes nothing and does not delete the pool file.
- **Do not:** edit `tests/skill-review/**`; edit `pool.mjs` or `entries.mjs`; write any file; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R74-10 to R74-12, R52-30, R52-31; 5 target tests run
- **Stop and report if:** a file outside Files must change; the pool file lacks a field this card needs; a locked test looks wrong; the same failure after 3 attempts.

## S05 - Mask whole values after secret labels

- **Kind:** build
- **Goal:** a quote whose secret label (`password=`, `token=`, `secret=`, `key=`) is followed by a quoted value, or by an unquoted value holding `;`, `,`, `&`, or a quote, shows `[secret removed]` for the whole value on the R74 screen and in the pool file.
- **Depends on:** S03
- **Tier:** delegate - one regex in `secrets.mjs`, fully pinned below
- **Review:** required - touches secrets
- **Scenarios:** fixture as S03 (`pool incubate --out <file>`, Copilot Conversations, opening request from the `user.message` before `skill.invoked`)
  - R64-07: Given opening requests `set password="hunter2 now" and go` and `export TOKEN='abc123xyz' then`, when `pool incubate` runs, then their entries quote `"set password=[secret removed] and go"` and `"export TOKEN=[secret removed] then"`, and neither stdout nor the pool file holds `hunter2` or `abc123xyz` (failure)
  - R64-08: Given the opening request `password=ab;cd,ef&gh"ij rest`, when `pool incubate` runs, then its entry quotes `"password=[secret removed] rest"`, and neither stdout nor the pool file holds `cd,ef` or `gh"ij` (failure)
- **Acceptance tests:** `tests/skill-review/p07-s05.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/secrets.mjs`
- **Patterns:** `.github/tools/skill-review/src/secrets.mjs:9 - ASSIGNED regex`
- **Decisions:**
  - `ASSIGNED` becomes `/(password=|token=|secret=|key=)("[^"\u0000]*"?|'[^'\u0000]*'?|[^\s\u0000]+)/gi`: a value starting with `"` or `'` runs to its closing quote (or to the end of the text when unclosed) and the quotes are masked with it; any other value runs to the next whitespace.
  - The label is kept; the value, quotes included, becomes `[secret removed]`; `count` grows by one per value. Nothing else in `secrets.mjs` changes.
- **Do not:** edit `tests/skill-review/**`; edit any file but `secrets.mjs`; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R64-07, R64-08; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S06 - Mask each secret once, through escaped quotes

- **Kind:** build
- **Goal:** a quoted value after a secret label that holds a prefixed secret, or a backslash-escaped quote, shows as exactly one `[secret removed]` with nothing of the value left on the R74 screen and in the pool file.
- **Depends on:** S05
- **Tier:** delegate - pass order and one regex in `secrets.mjs`, fully pinned below
- **Review:** required - touches secrets
- **Scenarios:** fixture as S05
  - R64-09: Given opening requests `use token="sk-abcdefghij" now` and `use key=foo,sk-abcdefghij now`, when `pool incubate` runs, then their entries quote `"use token=[secret removed] now"` and `"use key=[secret removed] now"` (failure)
  - R64-10: Given the opening request `set password="ab\"cdef ghij" then`, when `pool incubate` runs, then its entry quotes `"set password=[secret removed] then"`, and neither stdout nor the pool file holds `cdef` or `ghij` (failure)
- **Acceptance tests:** `tests/skill-review/p07-s06.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/secrets.mjs`
- **Patterns:** `.github/tools/skill-review/src/secrets.mjs:8 - ASSIGNED regex`; `.github/tools/skill-review/src/secrets.mjs:19 - pass order`
- **Decisions:**
  - Pass order becomes `PEM`, then `ASSIGNED`, then `PREFIXED`, so a value masked by `ASSIGNED` is a single placeholder that `PREFIXED` cannot match.
  - `ASSIGNED` becomes `/(password=|token=|secret=|key=)("(?:\.|[^"\\u0000])*"?|'(?:\.|[^'\\u0000])*'?|[^\s\u0000]+)/gi`: inside a quoted value a backslash and the character after it belong to the value.
  - Nothing else in `secrets.mjs` changes.
- **Do not:** edit `tests/skill-review/**`; edit any file but `secrets.mjs`; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R64-09, R64-10; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.
