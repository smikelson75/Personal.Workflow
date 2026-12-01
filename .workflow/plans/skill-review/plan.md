# skill-review plan

- Spec: [skill-review-spec.md](../../specs/skill-review-spec.md)
- Lane: standard
- Next: P13 S02, S03, S07
- Tests locked: `03b0ced`
- Oracle: `tests/skill-review`
- Phase base: `03b0ced`
- Reconciled: `e68a7f72b2ac9c62417a723d9fdce6262e70e8d7`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies, ADR 0001); node v25.9.0; no root `package.json`.
- harness: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs"` - drives the CLI `.github/tools/skill-review/bin/skill-review.mjs` as a child process against temp Home Repos, Project Repos, and fixture Conversation Logs; `.github/tools/workflow-core/support/harness.mjs` (`tempRepo`, `read`, `lines`, `files`) is the only shared test helper; runs
- suite baseline: failing: `[R29-01]` glossary-alignment (54 Glossary terms over the 40 cap), `[R42-05]` home-repo-workflow (its fixture copies the live Glossary, whose `Retired by` lines name Sessions the fixture lacks), `[R47-03]` home-repo-workflow (README renamed `wf` to `pwf` in `a760c8f`, against home-repo-workflow R47); 890 of 893 pass
- mutation: `unsupported for node - no mutation Language Add-on installed`
- in place: what is left of the P01-P06 design: CLI `record-install`; reusable modules `logs.mjs` (Conversation discovery by working folder), `uses.mjs` (skill-use spans), `records.mjs` (`classify`), `signals.mjs`, `handoffs.mjs`, `installs.mjs`; `.github/skills/skill-review/SKILL.md`; `pull-work` suggestion line (R66, unchanged)
- in place from P07: CLI `pool [<skill>]` and `pick <skill> <answer>`; `review-record.mjs` (`readReviewRecord`, `format: 2`, in-memory `format: 1` upgrade); `pool.mjs` (`knownSkills`, `buildPools`, 15-minute running rule, `deep` exclusion, notices); `entries.mjs` (start, active minutes, tokens, opening request, Triage signals, `after:` Causes); `secrets.mjs` (`maskSecrets`: PEM, labelled values, prefixed keys); the pool file `{skill, entries, pool}`; `.gitignore` ignores `.claude/worktrees/`
- in place from P08: CLI `review-input <skill> <copilot|claude> <ID>` (input folder: `meta.json`, masked full `transcript.md` with subagents and `usage:` lines, `skill.md` and `user-interaction.md` at the install in effect at the start via `skill-version.mjs`, `impact-rules.md`, `handoffs/` via `handoffsReadBy`) and `lock <dir>` (`lock.mjs`: validates `report.json`, writes `locked-report.md` four blind sections and `locked-report.json` once; `quotes.mjs` `findQuote`; `spend.mjs` AIU rates and bands); agent `skill-reviewer` (strongest model, writes only `report.json`); `transcript.mjs` (`transcriptLines`, `renderTranscript`)
- in place from P09: CLI `recheck <dir>`, `recheck-lock <dir>`, and `observation-review <dir>` (reads `matches.json` and optional `changes.json`, writes only `review-draft.json`); `classify.mjs` (health kinds, Miss Labels, sides; used by `lock`), `areas.mjs` (`areas.md` from `review-input`), `recheck.mjs` (`selectRecheck`), `causes.mjs` (pure `reviewRecord` lifecycle, `installedAt`), `changes.mjs` (Developer changes), `review.mjs`; the Review Record `format: 2` Observation and Cause layout (phase-09 S06); `record-install` writes `format: 1` and `format: 2`; agent `skill-reviewer` classifies, answers the Recheck, and answers follow-up questions
- in place from P10: the flag-review commands `prepare`, `slice`, `finish`, and `commit` and their tests are retired; CLI `observation-review <dir> --pool <file>` writes `summary-draft.md` (header, locked sections, Recheck, record changes, notices, reviewer Spend), the draft Review Record view, `review-draft.json`, and `draft-hashes.json`; `approve <dir>` writes the Executive Summary, `review-record.json`, and `ledger.md` to the Home Repo, marks the Conversation `deep`, records pending Handoffs, and commits only those files; privacy and STE checks with `rewrites.json`; `secrets.mjs` `maskLines` (per-line masking, escaped, multi-line, and triple-quoted values) used by every composed-text write and by `renderTranscript`; `review-input` replaces only its own folder; the `skill-review` skill runs the whole flow
- in place from P11: CLI `setup-input`, `setup-draft`, and `setup-approve` (`setup.mjs`, `setup-match.mjs`, `setup-record.mjs`; writes the Review Record and `ledger.md` only), `search-input` and `search-show` (`search.mjs`, `search-rules.md`; failure line `search-missing`); `pick` and `observation-review` handle `Picked from: search` and the search spend; a commit-only skill use is a Handoff writing end (`handoffs.mjs`); the `skill-review` skill sections 8 (targeted search) and 9 (setup)
- in place from P12: the apply flow is retired (`home.mjs` and `ids.mjs` hold the shared functions); CLI `fix-list` (`fix.mjs`: `fixPreflight`, `fixFail`, `offeredCauses`), `fix-plan` (`fix-plan.mjs`: `readFixPlan(file, record, only)` checks only the named Cause's picks when `only` is set, `subjectOf`; a `files` entry must be one line), `fix-commit` (checks only its own pick, so a Cause that changes mid-run leaves the other picks working), `fix-finish` (`installAndCommit`), `fix-undo-check`, and `fix-undo`; `.github/skills/fix-cause/SKILL.md`; each `Observation` stores its `change` sentence, and setup requires it
- Model Settings (P13): Claude Code logs `message.model` and a top-level `effort` on each `assistant` record, and a `/model` switch as a `user` record then a `<local-command-stdout>Set model to ...` record; Copilot CLI logs `data.model` on `assistant.message`, `data.reasoningEffort` on `session.start`, `session.model_change`, and `subagent.configured`, and subagent records inline in `events.jsonl` under a top-level `agentId` named by `subagent.started` `data.agentName`. No code reads effort or normalizes model names yet; the transcript prints the model in `usage:` lines.
- Harness limits: Claude Code Conversation Logs hold no resume record, so `resumed` shows for Copilot CLI only (`session.resume`); Claude Code subagents live in `<log folder>/<Conversation ID>/subagents/agent-*.jsonl`; Claude Code replies repeat per content block and count once per `message.id`.
- gap to spec: R102, R103, R104, R105, R106, R60 partial, R61 partial, R64 partial, R74 partial, R75 partial, R76 partial, R79 partial, Q-recognition partial, Q-model-settings, Q-plain-pick

## Decisions pinned by the plan
- One CLI, `.github/tools/skill-review/bin/skill-review.mjs`, does all deterministic work; the `skill-review` and `fix-cause` skills run the model steps around it. `.github/tools/**` installs to `$WORKFLOW_HOME/.workflow-core/tools/`.
- The Review Record stays one JSON file, `<Home Repo>\skill-review\review-record.json`. New code reads it through `review-record.mjs` as `format: 2`; a `format: 1` file is upgraded in memory (its O01-O12, `skim` marks, and reviewed lines move under `legacy`) and written as `format: 2` only by an approved run. The R78 setup deletes `legacy` (R84).
- Triage is script-only: fixed signals and fixed STE reasons (P07 S03); no model tokens before the pick.
- The Deep Review runs as a dedicated reviewer agent on the strongest model, reading a CLI-rendered transcript (P08). Matching proposed `Cause` records to existing `C<nn>` IDs is done by the main session after the report is locked, never by the reviewer.
- The Observation Review is script work on files in the input folder (P09): `recheck` and `recheck-lock` handle the answers; `observation-review` reads the locked files, the main session's `matches.json`, and the Developer's `changes.json`, and writes only `review-draft.json`. P10's approval writes that draft record to the Home Repo.
- New scenario IDs continue after the P01-P06 IDs of the same requirement. P10 S01 retires the locked tests of the flag-review design.
- `approve <input folder>` is the only review command that writes the Home Repo. It writes exactly what `observation-review --pool <file>` drafted (`summary-draft.md`, `review-draft.json`), and refuses when the record or an input file changed since (`draft-hashes.json`). Pick facts stay in the pool file, never in the reviewer's inputs.
- STE and privacy rewrites go in the input folder's `rewrites.json`; the locked report is never rewritten (P10 S09, S10).
- `/fix-cause` (P12): the script commands are `fix-list`, `fix-plan`, `fix-commit`, `fix-finish`, `fix-undo-check`, and `fix-undo`. The model writes the edit and a plan file; the script composes the Checkpoint, checks, commits, restores, installs, and writes records.
- A `Cause` gains `applied[]` (`{commit, at}`, written by `/fix-cause`) and `reverted[]`. The R69 track record counts only `fixes[]` entries whose commit is in `applied[]`, so setup changes stay out. A question gap track record has no within-20 clause.
- `fix-commit` restores only the paths its plan names; any other changed path fails the pick and is kept.
- Setup (P11): a model reads the hand-review document and writes `findings.json`, because the document names no Conversation ID and is too irregular to parse. The script matches, checks, drafts, and writes. Developer changes at the setup's Observation Review edit `findings.json` and redraft.
- Setup matches a review by Conversation ID, else by the start of an `incubate` skill use within 5 minutes; a Conversation can start earlier than the stated time (S5).
- Targeted search (P11): a `general-purpose` subagent reads script-written digests; no agent file is added.
- Times on screen are local; tests run the CLI with `TZ=UTC` and `SKILL_REVIEW_NOW`.
- Harness locations are overridable for tests with `SKILL_REVIEW_COPILOT_HOME` (default `~/.copilot`) and `SKILL_REVIEW_CLAUDE_HOME` (default `~/.claude`).
- An `Observation`'s `Change to consider:` sentence is its `change` key, in the Review Record and in setup's `findings.json`; a `Cause`'s `change` in `findings.json` stays a commit hash (P12 S03, S13).

## Carry-forward
- P13: Developer action, not a card: Q-plain-pick needs one real `/skill-review` run per Harness after P13, checking that every printed pick-list line is in the run's message and no question form comes before the pick.
- P12: Developer action, not a card: run the known-answer Deep Reviews of S5, S1, and the agent-model-pin `brain-storm` Conversation (R56, R75 examples, Q-recall, Q-false-alarms) before approving `/skill-review setup`, and stop each at its Observation Review. An approved run before setup takes `O13` and `C01`.
- Outside this plan: `[R29-01]` and `[R42-05]` need a Glossary decision (term cap, `Retired by` links in fixtures) from `brain-storm` or the glossary-alignment and home-repo-workflow plans; `[R47-03]` needs home-repo-workflow R47 to follow the `pwf` rename or the README to return to `wf`. Until all three pass, R70 makes every real `/fix-cause` pick fail its suite check.
- Outside this plan: the spec does not say what `/fix-cause` does when a stored `Cause` description still fails the STE check after 3 rewrites; the plan file cannot change it, so that `Cause` cannot reach the Checkpoint. Needs `behavior-spec`.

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
| P11 | One-time setup and targeted search | completed | R55 partial, R60 partial, R75 partial, R78, R79, R80, R84, Q-recognition (search) | [phase-11](phase-11.md) |
| P12 | /fix-cause | completed | R58, R61, R64, R68, R69, R70, R71, R72, R73, R75, R78, Q-single-critical-path, Q-recognition | [phase-12](phase-12.md) |
| P13 | Model Settings and plain pick lists | in progress | R102, R103, R104, R105, R106, R60, R61, R64, R74, R75, R76, R79, Q-recognition, Q-model-settings, Q-plain-pick partial | [phase-13](phase-13.md) |

## P13 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | Rewrite the locked assertions that P13 changes | completed |
| S02 | models: on pool and search entries | ready |
| S03 | Keep Model Settings out of the reviewer's input | ready |
| S04 | Models line in the Executive Summary header | ready |
| S05 | Ran on lines on What went wrong and Recheck entries | ready |
| S06 | Model Settings in the Review Record | ready |
| S07 | Plain pick question | ready |

