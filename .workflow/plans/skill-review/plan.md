# skill-review plan

- Spec: [skill-review-spec.md](../../specs/skill-review-spec.md)
- Lane: standard
- Next: phase review P10
- Review pending: S26
- Tests locked: `14f8149`
- Oracle: `tests/skill-review`
- Phase base: `454ba57`
- Reconciled: `e31061caac975dab63d49a389b92cd0560d248e2`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies, ADR 0001); node v25.9.0; no root `package.json`.
- harness: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs"` - drives the CLI `.github/tools/skill-review/bin/skill-review.mjs` as a child process against temp Home Repos, Project Repos, and fixture Conversation Logs; `.github/tools/workflow-core/support/harness.mjs` (`tempRepo`, `read`, `lines`, `files`) is the only shared test helper; runs
- suite baseline: failing: `[R29-01]` glossary-alignment (54 Glossary terms over the 40 cap), `[R42-05]` home-repo-workflow (its fixture copies the live Glossary, whose `Retired by` lines name Sessions the fixture lacks), `[R47-03]` home-repo-workflow (README renamed `wf` to `pwf` in `a760c8f`, against home-repo-workflow R47); intermittent: `[R52-11]` skill-review (a random temp folder name can hold `k3`; P10 S01 retires it); with the three skipped, 821 of 821 pass
- mutation: `unsupported for node - no mutation Language Add-on installed`
- in place: flag-review design from P01-P06: CLI `prepare`, `slice`, `finish`, `commit`, `mark-changed`, `record-install`, `apply-*`, `undo*`; Review Record `format: 1` (`skill-review/review-record.json`); reusable modules `logs.mjs` (Conversation discovery by working folder), `uses.mjs` (skill-use spans), `records.mjs` (`classify`), `signals.mjs`, `handoffs.mjs`, `installs.mjs`, `commit.mjs`; `.github/skills/skill-review/SKILL.md` and `.github/skills/apply-observation/SKILL.md`; `pull-work` suggestion line (R66, unchanged)
- in place from P07: CLI `pool [<skill>]` and `pick <skill> <answer>`; `review-record.mjs` (`readReviewRecord`, `format: 2`, in-memory `format: 1` upgrade); `pool.mjs` (`knownSkills`, `buildPools`, 15-minute running rule, `deep` exclusion, notices); `entries.mjs` (start, active minutes, tokens, opening request, Triage signals, `after:` Causes); `secrets.mjs` (`maskSecrets`: PEM, labelled values, prefixed keys); the pool file `{skill, entries, pool}`; `.gitignore` ignores `.claude/worktrees/`
- in place from P08: CLI `review-input <skill> <copilot|claude> <ID>` (input folder: `meta.json`, masked full `transcript.md` with subagents and `usage:` lines, `skill.md` and `user-interaction.md` at the install in effect at the start via `skill-version.mjs`, `impact-rules.md`, `handoffs/` via `handoffsReadBy`) and `lock <dir>` (`lock.mjs`: validates `report.json`, writes `locked-report.md` four blind sections and `locked-report.json` once; `quotes.mjs` `findQuote`; `spend.mjs` AIU rates and bands); agent `skill-reviewer` (strongest model, writes only `report.json`); `transcript.mjs` (`transcriptLines`, `renderTranscript`)
- in place from P09: CLI `recheck <dir>`, `recheck-lock <dir>`, and `observation-review <dir>` (reads `matches.json` and optional `changes.json`, writes only `review-draft.json`); `classify.mjs` (health kinds, Miss Labels, sides; used by `lock`), `areas.mjs` (`areas.md` from `review-input`), `recheck.mjs` (`selectRecheck`), `causes.mjs` (pure `reviewRecord` lifecycle, `installedAt`), `changes.mjs` (Developer changes), `review.mjs`; the Review Record `format: 2` Observation and Cause layout (phase-09 S06); `record-install` writes `format: 1` and `format: 2`; agent `skill-reviewer` classifies, answers the Recheck, and answers follow-up questions
- Harness limits: Claude Code Conversation Logs hold no resume record, so `resumed` shows for Copilot CLI only (`session.resume`); Claude Code subagents live in `<log folder>/<Conversation ID>/subagents/agent-*.jsonl`; Claude Code replies repeat per content block and count once per `message.id`.
- gap to spec: R75 partial, R76 partial, R77 partial, R78, R79, R80, R84, Q-recall, Q-false-alarms, Q-single-critical-path, Q-recognition partial, Q-cost-visibility
- reworked by the spec change (old scenarios pass; the new rules are not built, or are built in part): R52, R54, R55, R56, R57, R59, R60, R61, R63, R64, R67, R68, R69, R70, R71, R72, R73, Q-ste, Q-privacy, Q-offline

## Decisions pinned by the plan
- One CLI, `.github/tools/skill-review/bin/skill-review.mjs`, does all deterministic work; the `skill-review` and `fix-cause` skills run the model steps around it. `.github/tools/**` installs to `$WORKFLOW_HOME/.workflow-core/tools/`.
- The Review Record stays one JSON file, `<Home Repo>\skill-review\review-record.json`. New code reads it through `review-record.mjs` as `format: 2`; a `format: 1` file is upgraded in memory (its O01-O12, `skim` marks, and reviewed lines move under `legacy`) and written as `format: 2` only by an approved run. The R78 setup deletes `legacy` (R84). Old flag-review code keeps `record.mjs` until P10 retires it.
- Triage is script-only: fixed signals and fixed STE reasons (P07 S03); no model tokens before the pick.
- The Deep Review runs as a dedicated reviewer agent on the strongest model, reading a CLI-rendered transcript (P08). Matching proposed `Cause` records to existing `C<nn>` IDs is done by the main session after the report is locked, never by the reviewer.
- The Observation Review is script work on files in the input folder (P09): `recheck` and `recheck-lock` handle the answers; `observation-review` reads the locked files, the main session's `matches.json`, and the Developer's `changes.json`, and writes only `review-draft.json`. P10's approval writes that draft record to the Home Repo.
- New scenario IDs continue after the P01-P06 IDs of the same requirement. P10 S01 retires the locked tests of the flag-review design.
- `approve <input folder>` is the only review command that writes the Home Repo. It writes exactly what `observation-review --pool <file>` drafted (`summary-draft.md`, `review-draft.json`), and refuses when the record or an input file changed since (`draft-hashes.json`). Pick facts stay in the pool file, never in the reviewer's inputs.
- STE and privacy rewrites go in the input folder's `rewrites.json`; the locked report is never rewritten (P10 S09, S10).
- `record.mjs` and the `apply-*` modules stay until P12.
- Times on screen are local; tests run the CLI with `TZ=UTC` and `SKILL_REVIEW_NOW`.
- Harness locations are overridable for tests with `SKILL_REVIEW_COPILOT_HOME` (default `~/.copilot`) and `SKILL_REVIEW_CLAUDE_HOME` (default `~/.claude`).

## Carry-forward
- P10: the Known failures in phase headers read `owner outside this plan`, so `trace.mjs --skip-pattern` prints nothing; run the Gate with the header's `suite` pattern.
- P11: before the setup is approved (it marks S1-S6 `deep`), the Developer runs the known-answer Deep Reviews of S5, S1, and the agent-model-pin `brain-storm` Conversation (R56, R75 examples, Q-recall, Q-false-alarms).
- P12: `/fix-cause` replaces `mark-changed` and `apply-*`, which read only a `format: 1` record, so `apply-observation` stops working once the first P10 `approve` writes `format: 2`. Delete them with `record.mjs`, `apply.mjs`, `ledger.mjs`, `summary.mjs`, `observations.mjs`, `lifecycle.mjs`, and the P06 tests.
- P11: `PICK_FROM` in `review.mjs` accepts only `random`, `triage <n>`, and `tokens <n>`; the targeted search must add `search` (R60, R79), or its pick is refused.
- P11: `findHandoffs` counts only write touches, so a skill use that only committed an artifact yields no Handoff (R55 "wrote or committed").
- P12: `view.mjs` imports `compareIds` from `observations.mjs`; move it before deleting that module.
- P12: `approve.mjs`, `review-record.mjs`, `pick.mjs`, `pool.mjs`, `review-input.mjs`, and `installs.mjs` import from `record.mjs`; move those functions before deleting it.
- P11-P12: setup and `/fix-cause` run in `Personal.Workflow`; each writes `source: <Personal.Workflow root>` into the Review Record, so `review-input` (`skill-version.mjs` `sourceRoot`) finds skill versions from other Project Repos.
- P08-P12: the `pool` command's Conversation list is `buildPools` in `pool.mjs`; the per-Conversation facts are `conversationFacts` in `entries.mjs`; `pick` reads the pool file `{skill, entries, pool}`.
- P10: retire the flag-review commands (`prepare`, `slice`, old `finish`), `record.mjs`, and their locked tests (R53, R62, and the old R52-R67 scenarios the redesign replaced) with `test-fix` cards of `Scope: assertion`.
- P12: rename `apply-observation` to `fix-cause`; the Update Script removes the old installed skill folder on its next run.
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
| P10 | Records, commit, skill wiring, flag-review retirement | in progress | R52, R54, R55, R56, R57, R58, R59, R60, R61, R63, R64, R65, R66, R67, R75 (Spend), R76, R77, R83 (view), Q-ste, Q-privacy, Q-cost-visibility, Q-offline, Q-recall, Q-false-alarms | [phase-10](phase-10.md) |
| P11 | One-time setup and targeted search | planned | R78, R79, R80, R84, Q-recognition (search) | |
| P12 | /fix-cause | planned | R68, R69, R70, R71, R72, R73, Q-single-critical-path | |

## P10 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | Retire the flag-review tests | completed |
| S02 | Retire the flag-review commands | completed |
| S03 | Mask secrets in all reviewer text | completed |
| S04 | The pool file records the pick and the notices | completed |
| S05 | Draft Executive Summary: header and locked sections | completed |
| S06 | Draft Executive Summary: Recheck, record changes, notices | completed |
| S07 | Spend of the reviewer | completed |
| S08 | Draft Review Record view | completed |
| S09 | Privacy check, masking, and rewrites of record text | completed |
| S10 | STE check | completed |
| S11 | approve writes and commits the records | completed |
| S12 | approve records pending Handoffs | completed |
| S13 | review-input replaces only its own folder | completed |
| S14 | Wire the skill-review skill | completed |
| S15 | One full run, end to end | completed |
| S16 | Older rejection tests allow the new drafts to be removed | completed |
| S17 | The privacy test expects the current dismissed line | completed |
| S18 | Every written text is privacy-checked and masked | completed |
| S19 | Only the locked report and the shown draft are written | completed |
| S20 | The Review Record hash covers what the run read | completed |
| S21 | Nothing reaches a record without the last checks | completed |
| S22 | Masking keeps report text and artifact names | completed |
| S23 | Edited Recheck and meta files are refused | completed |
| S24 | A secret quoted over several lines is masked | completed |
| S25 | An incomplete or long Recheck row is refused | completed |
| S26 | Masking handles line ends, escapes, and empty values | planned |
