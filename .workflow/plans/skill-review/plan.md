# skill-review plan

- Spec: [skill-review-spec.md](../../specs/skill-review-spec.md)
- Lane: standard
- Next: phase review P11
- Tests locked: `2adbe3f`
- Oracle: `tests/skill-review`
- Phase base: `2adbe3f`
- Review pending: S11, S12
- Reconciled: `e31061caac975dab63d49a389b92cd0560d248e2`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies, ADR 0001); node v25.9.0; no root `package.json`.
- harness: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs"` - drives the CLI `.github/tools/skill-review/bin/skill-review.mjs` as a child process against temp Home Repos, Project Repos, and fixture Conversation Logs; `.github/tools/workflow-core/support/harness.mjs` (`tempRepo`, `read`, `lines`, `files`) is the only shared test helper; runs
- suite baseline: failing: `[R29-01]` glossary-alignment (54 Glossary terms over the 40 cap), `[R42-05]` home-repo-workflow (its fixture copies the live Glossary, whose `Retired by` lines name Sessions the fixture lacks), `[R47-03]` home-repo-workflow (README renamed `wf` to `pwf` in `a760c8f`, against home-repo-workflow R47); 792 of 795 pass
- mutation: `unsupported for node - no mutation Language Add-on installed`
- in place: what P10 kept of the flag-review design from P01-P06: CLI `mark-changed`, `record-install`, `apply-*`, `undo*`; Review Record `format: 1` (`skill-review/review-record.json`); reusable modules `logs.mjs` (Conversation discovery by working folder), `uses.mjs` (skill-use spans), `records.mjs` (`classify`), `signals.mjs`, `handoffs.mjs`, `installs.mjs`; `.github/skills/skill-review/SKILL.md` and `.github/skills/apply-observation/SKILL.md`; `pull-work` suggestion line (R66, unchanged)
- in place from P07: CLI `pool [<skill>]` and `pick <skill> <answer>`; `review-record.mjs` (`readReviewRecord`, `format: 2`, in-memory `format: 1` upgrade); `pool.mjs` (`knownSkills`, `buildPools`, 15-minute running rule, `deep` exclusion, notices); `entries.mjs` (start, active minutes, tokens, opening request, Triage signals, `after:` Causes); `secrets.mjs` (`maskSecrets`: PEM, labelled values, prefixed keys); the pool file `{skill, entries, pool}`; `.gitignore` ignores `.claude/worktrees/`
- in place from P08: CLI `review-input <skill> <copilot|claude> <ID>` (input folder: `meta.json`, masked full `transcript.md` with subagents and `usage:` lines, `skill.md` and `user-interaction.md` at the install in effect at the start via `skill-version.mjs`, `impact-rules.md`, `handoffs/` via `handoffsReadBy`) and `lock <dir>` (`lock.mjs`: validates `report.json`, writes `locked-report.md` four blind sections and `locked-report.json` once; `quotes.mjs` `findQuote`; `spend.mjs` AIU rates and bands); agent `skill-reviewer` (strongest model, writes only `report.json`); `transcript.mjs` (`transcriptLines`, `renderTranscript`)
- in place from P09: CLI `recheck <dir>`, `recheck-lock <dir>`, and `observation-review <dir>` (reads `matches.json` and optional `changes.json`, writes only `review-draft.json`); `classify.mjs` (health kinds, Miss Labels, sides; used by `lock`), `areas.mjs` (`areas.md` from `review-input`), `recheck.mjs` (`selectRecheck`), `causes.mjs` (pure `reviewRecord` lifecycle, `installedAt`), `changes.mjs` (Developer changes), `review.mjs`; the Review Record `format: 2` Observation and Cause layout (phase-09 S06); `record-install` writes `format: 1` and `format: 2`; agent `skill-reviewer` classifies, answers the Recheck, and answers follow-up questions
- in place from P10: the flag-review commands `prepare`, `slice`, `finish`, and `commit` and their tests are retired; CLI `observation-review <dir> --pool <file>` writes `summary-draft.md` (header, locked sections, Recheck, record changes, notices, reviewer Spend), the draft Review Record view, `review-draft.json`, and `draft-hashes.json`; `approve <dir>` writes the Executive Summary, `review-record.json`, and `ledger.md` to the Home Repo, marks the Conversation `deep`, records pending Handoffs, and commits only those files; privacy and STE checks with `rewrites.json`; `secrets.mjs` `maskLines` (per-line masking, escaped, multi-line, and triple-quoted values) used by every composed-text write and by `renderTranscript`; `review-input` replaces only its own folder; the `skill-review` skill runs the whole flow
- Harness limits: Claude Code Conversation Logs hold no resume record, so `resumed` shows for Copilot CLI only (`session.resume`); Claude Code subagents live in `<log folder>/<Conversation ID>/subagents/agent-*.jsonl`; Claude Code replies repeat per content block and count once per `message.id`.
- gap to spec: R55 partial, R75 partial, R78, R79, R80, R84, Q-single-critical-path, Q-recognition partial
- reworked by the spec change (old scenarios pass; the new rules are not built): R68, R69, R70, R71, R72, R73

## Decisions pinned by the plan
- One CLI, `.github/tools/skill-review/bin/skill-review.mjs`, does all deterministic work; the `skill-review` and `fix-cause` skills run the model steps around it. `.github/tools/**` installs to `$WORKFLOW_HOME/.workflow-core/tools/`.
- The Review Record stays one JSON file, `<Home Repo>\skill-review\review-record.json`. New code reads it through `review-record.mjs` as `format: 2`; a `format: 1` file is upgraded in memory (its O01-O12, `skim` marks, and reviewed lines move under `legacy`) and written as `format: 2` only by an approved run. The R78 setup deletes `legacy` (R84). Old flag-review code keeps `record.mjs` until P12 retires it.
- Triage is script-only: fixed signals and fixed STE reasons (P07 S03); no model tokens before the pick.
- The Deep Review runs as a dedicated reviewer agent on the strongest model, reading a CLI-rendered transcript (P08). Matching proposed `Cause` records to existing `C<nn>` IDs is done by the main session after the report is locked, never by the reviewer.
- The Observation Review is script work on files in the input folder (P09): `recheck` and `recheck-lock` handle the answers; `observation-review` reads the locked files, the main session's `matches.json`, and the Developer's `changes.json`, and writes only `review-draft.json`. P10's approval writes that draft record to the Home Repo.
- New scenario IDs continue after the P01-P06 IDs of the same requirement. P10 S01 retires the locked tests of the flag-review design.
- `approve <input folder>` is the only review command that writes the Home Repo. It writes exactly what `observation-review --pool <file>` drafted (`summary-draft.md`, `review-draft.json`), and refuses when the record or an input file changed since (`draft-hashes.json`). Pick facts stay in the pool file, never in the reviewer's inputs.
- STE and privacy rewrites go in the input folder's `rewrites.json`; the locked report is never rewritten (P10 S09, S10).
- `record.mjs` and the `apply-*` modules stay until P12.
- Setup (P11): a model reads the hand-review document and writes `findings.json`, because the document names no Conversation ID and is too irregular to parse. The script matches, checks, drafts, and writes. Developer changes at the setup's Observation Review edit `findings.json` and redraft.
- Setup matches a review by Conversation ID, else by the start of an `incubate` skill use within 5 minutes; a Conversation can start earlier than the stated time (S5).
- Targeted search (P11): a `general-purpose` subagent reads script-written digests; no agent file is added.
- Times on screen are local; tests run the CLI with `TZ=UTC` and `SKILL_REVIEW_NOW`.
- Harness locations are overridable for tests with `SKILL_REVIEW_COPILOT_HOME` (default `~/.copilot`) and `SKILL_REVIEW_CLAUDE_HOME` (default `~/.claude`).

## Carry-forward
- P11: Developer action, not a card: run the known-answer Deep Reviews of S5, S1, and the agent-model-pin `brain-storm` Conversation (R56, R75 examples, Q-recall, Q-false-alarms) before approving `/skill-review setup`, and stop each at its Observation Review. An approved run before setup takes `O13` and `C01`.
- P12: `/fix-cause` replaces `mark-changed` and `apply-*`, which read only a `format: 1` record, so `apply-observation` stops working once the first P10 `approve` writes `format: 2`. Delete them with `record.mjs`, `apply.mjs`, `ledger.mjs`, `summary.mjs`, `observations.mjs`, `lifecycle.mjs`, and the P06 tests.
- P12: `view.mjs` imports `compareIds` from `observations.mjs`; move it before deleting that module.
- P12: `approve.mjs`, `review-record.mjs`, `pick.mjs`, `pool.mjs`, `review-input.mjs`, and `installs.mjs` import from `record.mjs`; move those functions before deleting it.
- P12: `/fix-cause` runs in `Personal.Workflow` and writes `source: <Personal.Workflow root>` into the Review Record, as setup does, so `review-input` (`skill-version.mjs` `sourceRoot`) finds skill versions from other Project Repos.
- P08-P12: the `pool` command's Conversation list is `buildPools` in `pool.mjs`; the per-Conversation facts are `conversationFacts` in `entries.mjs`; `pick` reads the pool file `{skill, entries, pool}`.
- P12: rename `apply-observation` to `fix-cause`; the Update Script removes the old installed skill folder on its next run.
- P12: setup gives every `Cause` fixed by one Signal Tracker commit the same `changeCommit`; `undo C<nn>` must detect a shared commit, because R72 leaves other `Cause` records and their commits untouched.
- P12: a setup `changed` `Cause` has `confidence: null` and later enters `fixes[]` in the same shape as a `/fix-cause` fix; the R69 track record must leave it out.
- P12: no `Observation` record (`causes.mjs` `observationRecord`, `setup-record.mjs`) stores the `Change to consider:` sentence that R68 shows for each offered `Cause`.
- Outside this plan: `[R29-01]` and `[R42-05]` need a Glossary decision (term cap, `Retired by` links in fixtures) from `brain-storm` or the glossary-alignment and home-repo-workflow plans; `[R47-03]` needs home-repo-workflow R47 to follow the `pwf` rename or the README to return to `wf`.

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Prepare finds unreviewed skill uses | completed | R52, R53, R54, R61 (read side), R65, R67 | [phase-01](phase-01.md) |
| P02 | Depth 0 signals, flags, slices, tokens | completed | R62, Q-model-reading | [phase-02](phase-02.md) |
| P03 | Finish: Observations, lifecycle, installs, Review Record | completed | R54, R57, R58, R59, R61 | [phase-03](phase-03.md) |
| P04 | Executive Summary, Ledger, STE check, commit | completed | R52, R55 (pending count and Ledger listing), R59, R60, R61, R62, R63, R64, R65, Q-readability, Q-ste, Q-privacy, Q-offline | [phase-04](phase-04.md) |
| P05 | Handoffs, skill-review skill, cleanup | completed | R55, R56, R62, R66, R67 | [phase-05](phase-05.md) |
| P06 | /apply-observation | completed | R68, R69, R70, R71, R72, R73, Q-ste | [phase-06](phase-06.md) |
| P07 | Pick a Conversation from a skill's Pool | completed | R52 partial, R54 partial, R59 partial, R64 partial, R65, R67 partial, R74, Q-recognition partial | [phase-07](phase-07.md) |
| P08 | Deep Review input and locked report | completed | R52 partial, R55 (which Handoffs, artifact version), R60 (blind sections, Verdict), R64 (quotes, mask edge forms), R67 partial, R75 (all but Spend), R76 (lock, quote lookup), R81, R82, Q-quote-accuracy | [phase-08](phase-08.md) |
| P09 | Recheck, Observation Review, Cause lifecycle | completed | R55 (side and Miss Label tracing), R57, R58, R59 (chances), R61, R76 (questions, answers, quote check; the skill step is P10), R77 (draft and Developer changes; the approval write is P10), R83 | [phase-09](phase-09.md) |
| P10 | Records, commit, skill wiring, flag-review retirement | completed | R52, R54, R55, R56, R57, R58, R59, R60, R61, R63, R64, R65, R66, R67, R75 (Spend), R76, R77, R83 (view), Q-ste, Q-privacy, Q-cost-visibility, Q-offline, Q-recall, Q-false-alarms | [phase-10](phase-10.md) |
| P11 | One-time setup and targeted search | in progress | R55 partial, R60 partial, R75 partial, R78, R79, R80, R84, Q-recognition (search) | [phase-11](phase-11.md) |
| P12 | /fix-cause | planned | R68, R69, R70, R71, R72, R73, Q-single-critical-path | |

## P11 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | setup-input checks the preconditions | completed |
| S02 | setup-draft matches reviews and lists marks and removals | completed |
| S03 | setup-draft proposes Observations and Causes | completed |
| S04 | The setup draft passes the secret, privacy, and STE checks | completed |
| S05 | setup-approve writes and commits the setup | completed |
| S06 | search-input writes the Conversations to compare | completed |
| S07 | search-show lists the candidates and the search spend | completed |
| S08 | A search pick continues the run and counts the search spend | completed |
| S09 | A commit-only skill use is a Handoff writing end | completed |
| S10 | Wire setup and targeted search into the skill | completed |
| S11 | setup-draft refuses invalid cause and finding entries | planned |
| S12 | setup-draft applies the fields and actions of a matched Cause | planned |
