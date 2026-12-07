# workflow-core plan

- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)
- Lane: standard
- Next: P10 S01, S03, S08
- Tests locked: `370f483`
- Oracle: `.github/tools/workflow-core/tests`
- Phase base: `370f483`
- Reconciled: `38377fddb3523d9c10dbe75460087a486c533813`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies); the product is markdown skills and agents under `.github/` plus small Node scripts. `C` = `.github/tools/workflow-core`.
- harness: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` - drives skill text and scripts through `C/support/harness.mjs`; runs
- suite baseline: failing: `[Q-speed] 10 valid final Sessions of about 1,000 words and a 40-Term Glossary finish within 2,000 ms` (workflow-check; 526/527; fails in the full suite, passes when run alone)
- mutation: unsupported for node - no mutation Language Add-on installed
- in place: six skills (adr-writer, behavior-spec, brain-storm, conventional-commit, pull-work, work-planner), agents `junior-engineer`, `senior-engineer`, `planner`, `repo-scout`, `test-author`, `test-reviewer`, `code-review`, `skill-reviewer` (`coder.agent.md` deleted), locked-tests hook, `.github/user-interaction.md`, `workflow-check`; `pull-work/scripts/` holds `route.mjs` (the one Preflight for `/work-planner` and `/pull-work`: arguments, Glossary, plan selection, planning-due redirect, clean-tree check via `git status --porcelain -z`, mode), `parse-args.mjs --command <work-planner|pull-work>`, `glossary-check.mjs`, `reconcile-check.mjs`, `plan-check.mjs`, `fixture-leak.mjs`, `card-check.mjs <slug> <SNN> [--revert]` (reports a Card's changes outside its `Files` or on the Oracle, counting both paths of a rename, and reverts them without touching other running Cards); `work-planner/scripts/mutation-addon.mjs`; `C/scripts/trace.mjs` honors Known Failures and takes scenario IDs, not requirement IDs; `work-planner` runs every planning mode (Plan, Phase Review, Revise, Reconcile, Defect, Setup Build), owns the planning commit rows, builds setup Cards through `senior-engineer` with one retry, and ends with `Continue: run /pull-work <slug> in a fresh Conversation.`; `planner` hands back with `Continue: run /work-planner <slug> in the main session.`; `pull-work` runs only Dispatch, Fixture Repair, Gate, Review, and Triage, dispatches `junior` Cards to `junior-engineer` and `senior` Cards to `senior-engineer`, implements `main` Cards inline, checks every return with `Done when`, the Oracle diff, and `card-check.mjs`, climbs a stop `junior` -> `senior` -> `blocked` (`## Escalation`), and hands planning back with `Continue: run /work-planner <slug> in a fresh Conversation.`; Tier values are `junior`, `senior`, and `main`; the former value `delegate` runs as `junior`; live docs updated to `junior-engineer`/`senior-engineer` and `junior`/`senior`/`main`; P09 shipped the Mutation Contract scripts: `pull-work/scripts/mutation-contract.mjs`, `work-planner/scripts/mutation-check.mjs` (Plan mode R17 check), `pull-work/scripts/mutation-run.mjs` (Gate step 4 runner; reverts every run change, submodules included), `agents-md/scripts/stack-line.mjs`
- gap to spec: R126 partial (`.github/**` tool-name scan), R127 partial (round summary, exit 1 revert during rounds), R128, R129, Q-clean-mutation-pass, Q-bounded-mutation-repair

## Decisions pinned by the plan
- tests read skill and agent text only through stable markers: paths, commands, commit templates, `- **Label:**` or `Label:` line starts, headings, and the exact `Continue:`, `Planning is due`, and `Nothing to plan` lines the spec pins. Never whole sentences.
- scripts live beside the skill that runs them (`.github/skills/<skill>/scripts/`); the test support lives outside the oracle at `C/support/` so it is not locked.
- the shared Preflight scripts stay in `.github/skills/pull-work/scripts/`; `/work-planner` runs them from there, which resolves in both layouts through the Core paths line.
- Preflight for both commands is one script, `.github/skills/pull-work/scripts/route.mjs <work-planner|pull-work> [<argument text>...]`: exit 0 prints one JSON line naming the mode, exit 2 a usage line on stderr, exit 3 lines the skill prints verbatim and stops, exit 4 the candidates for the one plan-selection question (ADR 0004).
- `parse-args.mjs` learns its caller from an optional leading `--command <work-planner|pull-work>`; without it, `pull-work`.
- planning commit rows (Plan, Revise, Phase Review approved, setup build, Reconcile, Defect, `small`-lane tests) move to a `## Commits` section in `work-planner`; `pull-work` keeps the execution rows.
- plan header gains a `Reconciled` line holding a commit sha (R20); phase-header `Known failures` entries are written `` `<test title>` - owner PNN `` (R14).
- phase files written by this plan use the Tier values `junior`, `senior`, and `main` that P06 shipped; P01-P06 cards keep `delegate`, which runs as `junior`.
- `coder.agent.md` is deleted only in P07, after the `glossary-alignment` and `home-repo-workflow` plans have reconciled their changed specs: their locked tests `[R32-03]`, `[R34-03]` (`tests/glossary-alignment/`), and `tests/home-repo-workflow/p04-s04.test.mjs` read the real `coder.agent.md`, and their rewrites need the `junior-engineer` and `senior-engineer` files P06 creates.
- the companion workflow-check spec's rules are planned in the workflow-check plan; this plan does not edit other plans.
- cards that share a file depend on each other and never run in parallel.
- the Mutation Contract is enforced by Core scripts, not skill text: `.github/skills/pull-work/scripts/mutation-contract.mjs` (shared library: `readConfig`, `resolveAddon`; the `Stack:` reader `readStack` lives in `.github/skills/agents-md/scripts/stack-line.mjs`, because R22 lets only `onboard-project` and `agents-md` name `AGENTS.md`), `.github/skills/work-planner/scripts/mutation-check.mjs [--record-none]` (R17 Plan-mode check; exit 0 no question, 3 question, 2 usage), and `.github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>` (R126/R127 Gate runner; reads the phase Gate mutation line and `Phase base`, passes `--since <Phase base>`, runs the gate script with no shell and no time limit, validates the result, reverts tree changes; exit 0 pass, 1 stop, 2 survivors with a `Mutation result: <json>` line).
- `mutation-addon.mjs` and `tests/mutation-addon.test.mjs` are deleted in P10, after the `home-repo-workflow` plan reconciles its changed spec: its locked `[R45-03]` (`tests/home-repo-workflow/p05-s03.test.mjs`) runs `mutation-addon.mjs`; P09 removes every Workflow Core call to it; locked `[R17-01]`-`[R17-09]` (`p02-s05.test.mjs`, `p02-s06.test.mjs`) are retired by a `test-fix` card with `Scope: assertion`; `[R17-10]` stays. New R17 scenarios start at `R17-11`.
- tests that need the Home or copy layout spawn scripts with an explicit env (`WORKFLOW_HOME` set to a temp Home, or removed); no test or fixture under `.github/` spells a mutation tool name (R126), so synthetic add-ons use names such as `fake-mut`.
- R128/R129 fix rounds run as steps of `.github/skills/pull-work/scripts/mutation-fix.mjs <card|fail|rerun|verdict|decide> <slug> <PNN>` (exit 0 done, 1 R127 stop, 2 usage or no open round, 3 exhausted, 4 round failed with a retry left, 5 over-cap question); `/pull-work` only dispatches agents, copies their lines onto the fix Card, asks the over-cap question, and commits.
- fix-round state (rounds run, retries left, first and latest gate result, confirmed equivalents, last critique, current Card, snapshot of earlier rounds' changes) lives in `<git-path workflow-core/mutation/<slug>-<PNN>>/state.json` and `snapshot/`, written by `.github/skills/pull-work/scripts/mutation-rounds.mjs`; `mutation-run.mjs` opens it on exit 2 and clears it on exit 0 and 1. It never shows in `git status`. The caps (`RETRY_CAP` 2, `WAIVER_CAP` 3, `ROUND_CAP` 3) are constants there.
- during fix rounds `Next` stays `gate PNN`; round Cards and unit-suite edits stay uncommitted until `test(<slug>): kill PNN mutation survivors` or exhaustion's `docs(<slug>): block SNN`; an exit 1 during rounds reverts them all, `.workflow/` included.
- engineer and reviewer reports reach `mutation-fix.mjs` only as fix-Card lines `/pull-work` writes: `- **Equivalent claims:**`, `- **Reviewer verdict:**`, `- **Reviewer critique:**`, `- **Confirmed equivalents:**`, `- **Rejected claims:**` (sub-bullets `` - `<id>` - <text> ``).
- `mutation-reviewer` is read-only with no shell (`tools: read, search`); it reads the `review.md` packet `mutation-fix.mjs rerun` writes in the round folder.

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Interaction rules and stage commits | completed | R22, R23 (rules file and references), R13, R19 | [phase-01](phase-01.md) |
| P02 | Gate and plan scripts | completed | R14, R15, R17 | [phase-02](phase-02.md) |
| P03 | Reconcile, defects, pair coverage | completed | R20, R21, R16, R23, Q-clean-handoff, Q-checkpoint-cost | [phase-03](phase-03.md) |
| P04 | AGENTS.md allow-list (spec reconcile) | completed | R22 (allow-list only) | [phase-04](phase-04.md) |
| P05 | Command split: `/work-planner` plans, `/pull-work` executes | completed | R92, R93, R94, R95 (commit row), R13, R20, R21, R23 (Checkpoint location), Q-redirect-cost, Q-clean-handoff (`/work-planner`) | [phase-05](phase-05.md) |
| P06 | Three Tiers, engineer agents, escalation ladder | completed | R95, R96, R97, R98, R99, R17 (`senior`), R22 (never-ask list), Q-no-cold-start-on-small-work | [phase-06](phase-06.md) |
| P07 | Live docs and seamless transition | completed | R100, R101, Q-context-zone | [phase-07](phase-07.md) |
| P08 | Carry-forward prevention, code-review proof ladder, and closing gate | completed | R15 (Carry-forward gate), R92-R94 (carry-forward routing), R115, R116, R117, R118, R119, R120, R121, R122, Q-context-zone-observational-not-a-gate, Q-touchpoint-scoped-sibling-spec-read, Q-clean-plan-closing-overhead | [phase-08](phase-08.md) |
| P09 | Tool-blind Mutation Contract: Plan-mode check and Gate exit 0/1 | completed | R17, R126 (except the `.github/**` no-tool-name scan), R127 (exit 0, exit 1, none, skipped), Q-native-logs-stay-off-the-context | [phase-09](phase-09.md) |
| P10 | Mutation fix rounds and Mutation Reviewer | in progress | R126 (`.github/**` no-tool-name scan, except `mutation-addon.mjs`), R127 (round summary, exit 1 revert), R128, R129, Q-clean-mutation-pass, Q-bounded-mutation-repair | [phase-10](phase-10.md) |
| P11 | Retire mutation-addon.mjs | planned | R126 (`.github/**` no-tool-name scan, full) | |

## P10 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | onboard-project routes mutation setup by Mutation stack | ready |
| S02 | Retarget the Gate exit 2 assertion of R127-11 | completed |
| S03 | Round state library and mutation-run opens the rounds on exit 2 | ready |
| S04 | mutation-fix card writes the round's fix Card | ready |
| S05 | mutation-fix fail spends a retry or ends in exhaustion | ready |
| S06 | mutation-fix rerun checks the round and reruns the gate script | ready |
| S07 | mutation-fix verdict and decide finish the rounds | ready |
| S08 | mutation-reviewer agent | ready |
| S09 | pull-work runs Mutation Fix Rounds on exit 2 | ready |

## Carry-forward
- P10 -> P11: once `home-repo-workflow` has reconciled its spec commit `88a7992` (R45 amend; its locked `[R45-03]` in `tests/home-repo-workflow/p05-s03.test.mjs` still runs `mutation-addon.mjs`), delete `.github/skills/work-planner/scripts/mutation-addon.mjs` and `tests/mutation-addon.test.mjs`, and own the R126 scenario that all of `.github/**` holds 0 case-insensitive matches of the three tool names (P10's `[R126-22]` excludes `mutation-addon.mjs`).
