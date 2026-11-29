# skill-review plan

- Spec: [skill-review-spec.md](../../specs/skill-review-spec.md)
- Lane: standard
- Next: phase review P09
- Review pending: S16
- Tests locked: `f8fda90`
- Oracle: `tests/skill-review`
- Phase base: `eb96c87`
- Reconciled: `e31061caac975dab63d49a389b92cd0560d248e2`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies, ADR 0001); node v25.9.0; no root `package.json`.
- harness: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs"` - drives the CLI `.github/tools/skill-review/bin/skill-review.mjs` as a child process against temp Home Repos, Project Repos, and fixture Conversation Logs; `.github/tools/workflow-core/support/harness.mjs` (`tempRepo`, `read`, `lines`, `files`) is the only shared test helper; runs
- suite baseline: failing: `[R29-01]` glossary-alignment (54 Glossary terms over the 40 cap), `[R42-05]` home-repo-workflow (its fixture copies the live Glossary, whose `Retired by` lines name Sessions the fixture lacks), `[R47-03]` home-repo-workflow (README renamed `wf` to `pwf` in `a760c8f`, against home-repo-workflow R47)
- mutation: `unsupported for node - no mutation Language Add-on installed`
- in place: flag-review design from P01-P06: CLI `prepare`, `slice`, `finish`, `commit`, `mark-changed`, `record-install`, `apply-*`, `undo*`; Review Record `format: 1` (`skill-review/review-record.json`); reusable modules `logs.mjs` (Conversation discovery by working folder), `uses.mjs` (skill-use spans), `records.mjs` (`classify`), `signals.mjs`, `handoffs.mjs`, `installs.mjs`, `commit.mjs`; `.github/skills/skill-review/SKILL.md` and `.github/skills/apply-observation/SKILL.md`; `pull-work` suggestion line (R66, unchanged)
- in place from P07: CLI `pool [<skill>]` and `pick <skill> <answer>`; `review-record.mjs` (`readReviewRecord`, `format: 2`, in-memory `format: 1` upgrade); `pool.mjs` (`knownSkills`, `buildPools`, 15-minute running rule, `deep` exclusion, notices); `entries.mjs` (start, active minutes, tokens, opening request, Triage signals, `after:` Causes); `secrets.mjs` (`maskSecrets`: PEM, labelled values, prefixed keys); the pool file `{skill, entries, pool}`; `.gitignore` ignores `.claude/worktrees/`
- in place from P08: CLI `review-input <skill> <copilot|claude> <ID>` (input folder: `meta.json`, masked full `transcript.md` with subagents and `usage:` lines, `skill.md` and `user-interaction.md` at the install in effect at the start via `skill-version.mjs`, `impact-rules.md`, `handoffs/` via `handoffsReadBy`) and `lock <dir>` (`lock.mjs`: validates `report.json`, writes `locked-report.md` four blind sections and `locked-report.json` once; `quotes.mjs` `findQuote`; `spend.mjs` AIU rates and bands); agent `skill-reviewer` (strongest model, writes only `report.json`); `transcript.mjs` (`transcriptLines`, `renderTranscript`)
- Harness limits: Claude Code Conversation Logs hold no resume record, so `resumed` shows for Copilot CLI only (`session.resume`); Claude Code subagents live in `<log folder>/<Conversation ID>/subagents/agent-*.jsonl`; Claude Code replies repeat per content block and count once per `message.id`.
- gap to spec: R75 partial, R76 partial, R77, R78, R79, R80, R83, R84, Q-recall, Q-false-alarms, Q-single-critical-path, Q-recognition partial, Q-cost-visibility
- reworked by the spec change (old scenarios pass; the new rules are not built): R52, R54, R55, R56, R57, R58, R59, R60, R61, R63, R64, R67, R68, R69, R70, R71, R72, R73, Q-ste, Q-privacy, Q-offline

## Decisions pinned by the plan
- One CLI, `.github/tools/skill-review/bin/skill-review.mjs`, does all deterministic work; the `skill-review` and `fix-cause` skills run the model steps around it. `.github/tools/**` installs to `$WORKFLOW_HOME/.workflow-core/tools/`.
- The Review Record stays one JSON file, `<Home Repo>\skill-review\review-record.json`. New code reads it through `review-record.mjs` as `format: 2`; a `format: 1` file is upgraded in memory (its O01-O12, `skim` marks, and reviewed lines move under `legacy`) and written as `format: 2` only by an approved run. The R78 setup deletes `legacy` (R84). Old flag-review code keeps `record.mjs` until P10 retires it.
- Triage is script-only: fixed signals and fixed STE reasons (P07 S03); no model tokens before the pick.
- The Deep Review runs as a dedicated reviewer agent on the strongest model, reading a CLI-rendered transcript (P08). Matching proposed `Cause` records to existing `C<nn>` IDs is done by the main session after the report is locked, never by the reviewer.
- The Observation Review is script work on files in the input folder (P09): `recheck` and `recheck-lock` handle the answers; `observation-review` reads the locked files, the main session's `matches.json`, and the Developer's `changes.json`, and writes only `review-draft.json`. P10's approval writes that draft record to the Home Repo.
- New scenario IDs continue after the P01-P06 IDs of the same requirement. Locked tests of the flag-review design stay until P10 retires them with `test-fix` cards.
- Times on screen are local; tests run the CLI with `TZ=UTC` and `SKILL_REVIEW_NOW`.
- Harness locations are overridable for tests with `SKILL_REVIEW_COPILOT_HOME` (default `~/.copilot`) and `SKILL_REVIEW_CLAUDE_HOME` (default `~/.claude`).

## Carry-forward
- P10: the approval step writes `review-draft.json` `record` to the Home Repo, fills `deep.<skill>.<key>.path` with the Executive Summary path, and adds the draft Executive Summary to what `observation-review` shows (R77).
- P10: the skill writes `matches.json` (main-session matching, with Fix type and reason) and `changes.json`, continues the same reviewer for the Recheck and follow-up questions, and records new `pending` Handoffs so the view can list their age (R55).
- P10: Q-privacy must check record descriptions (Observation `description` is the reviewer's behavior text) for 8 or more consecutive Conversation Log words.
- P10: `[R52-11]` (`p01-s03.test.mjs`) fails when the random temp folder name holds `k3`, because it scans every output line; retiring the `prepare` tests removes it.
- P10: after the Developer moves a Recheck Observation to another Cause, the Recheck section still shows `<old id>: seen -> W<n>`; show what the answer now does (R77).
- P12: `/fix-cause` replaces `mark-changed` and `apply-*`, which read only a `format: 1` record, so `apply-observation` stops working once P10 writes `format: 2`.
- P10: the `Spend:` line (R75) sums the `skill-reviewer` tokens and minutes; the Executive Summary copies `locked-report.md` word for word, and its `## Notices` takes `locked-report.json` `notices`.
- P10: when the skill wires `review-input`, harden the `--out` guard (P08 S11): replace a folder only when its `meta.json` parses with `conversation` and `skill` keys, not merely when a file of that name exists.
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
| P09 | Recheck, Observation Review, Cause lifecycle | in progress | R55 (side and Miss Label tracing), R57, R58, R59 (chances), R61, R76, R77, R83 | [phase-09](phase-09.md) |
| P10 | Records, commit, skill wiring, flag-review retirement | planned | R52, R56, R75 (Spend), R60, R61, R63, R64, R66, R67, Q-ste, Q-privacy, Q-cost-visibility, Q-offline, Q-recall, Q-false-alarms | |
| P11 | One-time setup and targeted search | planned | R78, R79, R80, R84, Q-recognition (search) | |
| P12 | /fix-cause | planned | R68, R69, R70, R71, R72, R73, Q-single-critical-path | |

## P09 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | P08 lock fixtures classify each entry | completed |
| S02 | lock classifies each Observation and checks its side | completed |
| S03 | review-input gives the brain-storm Area list | completed |
| S04 | Recheck question | completed |
| S05 | Lock the Recheck answers | completed |
| S06 | Observation Review draft: Observations, Causes, confirmation | completed |
| S07 | Recheck answers in the Observation Review | completed |
| S08 | Changed Causes: chances, improved, unchanged | completed |
| S09 | record-install on a format 2 record | completed |
| S10 | Developer changes at the Observation Review | completed |
| S11 | Requirements misses and question gaps | completed |
| S12 | skill-reviewer judges kinds, answers the Recheck and follow-ups | completed |
| S13 | matches.json is checked as untrusted input | completed |
| S14 | Developer changes work on every proposed Observation | completed |
| S15 | Counting and answer history follow the final review | completed |
| S16 | A shared new Cause keeps each Observation on its side | planned |
