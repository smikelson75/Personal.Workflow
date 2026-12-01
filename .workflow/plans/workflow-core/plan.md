# workflow-core plan

- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)
- Lane: standard
- Next: phase review P07
- Tests locked: `a2b1dc4`
- Oracle: `.github/tools/workflow-core/tests`, `tests/acceptance/p01-s01.test.mjs`, `tests/acceptance/p01-s02.test.mjs`, `tests/acceptance/p01-s03.test.mjs`, `tests/home-repo-workflow/p04-s03.test.mjs`
- Phase base: `3c5328c`
- Reconciled: `b343bf7`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies); the product is markdown skills and agents under `.github/` plus small Node scripts. `C` = `.github/tools/workflow-core`.
- harness: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/**/*.test.mjs"` (every acceptance suite in the repository, 187 files, ~110s) - drives skill text and scripts through `C/support/harness.mjs`; runs
- suite baseline: 1078 of 1080 pass; failing `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` (fixture copies one Session; the Glossary now names two more - P07 S03) and `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` (README renamed `wf` to `pwf` in `a760c8f`; home-repo-workflow R41 names `wf` - P07 S08)
- mutation: unsupported for node - no mutation Language Add-on installed
- in place: six skills (adr-writer, behavior-spec, brain-storm, conventional-commit, pull-work, work-planner), agents `coder`, `junior-engineer`, `senior-engineer`, `planner`, `repo-scout`, `test-author`, `test-reviewer`, `code-review`, `skill-reviewer`, locked-tests hook, `.github/user-interaction.md`, `workflow-check`; `pull-work/scripts/` holds `route.mjs` (the one Preflight for `/work-planner` and `/pull-work`: arguments, Glossary, plan selection, planning-due redirect, clean-tree check via `git status --porcelain -z`, mode), `parse-args.mjs --command <work-planner|pull-work>`, `glossary-check.mjs`, `reconcile-check.mjs`, `plan-check.mjs`, `fixture-leak.mjs`, `card-check.mjs <slug> <SNN> [--revert]` (reports a Card's changes outside its `Files` or on the Oracle, counting both paths of a rename, and reverts them without touching other running Cards); `work-planner/scripts/mutation-addon.mjs`; `C/scripts/trace.mjs` honors Known Failures and takes scenario IDs, not requirement IDs; `work-planner` runs every planning mode (Plan, Phase Review, Revise, Reconcile, Defect, Setup Build), owns the planning commit rows, builds setup Cards through `senior-engineer` with one retry, and ends with `Continue: run /pull-work <slug> in a fresh Conversation.`; `planner` hands back with `Continue: run /work-planner <slug> in the main session.`; `pull-work` runs only Dispatch, Fixture Repair, Gate, Review, and Triage, dispatches `junior` Cards to `junior-engineer` and `senior` Cards to `senior-engineer`, implements `main` Cards inline, checks every return with `Done when`, the Oracle diff, and `card-check.mjs`, climbs a stop `junior` -> `senior` -> `blocked` (`## Escalation`), and hands planning back with `Continue: run /work-planner <slug> in a fresh Conversation.`; Tier values are `junior`, `senior`, and `main`; the former value `delegate` runs as `junior`
- gap to spec: R100, R101, Q-context-zone-observational-not-a-gate

## Decisions pinned by the plan
- tests read skill and agent text only through stable markers: paths, commands, commit templates, `- **Label:**` or `Label:` line starts, headings, and the exact `Continue:`, `Planning is due`, and `Nothing to plan` lines the spec pins. Never whole sentences.
- scripts live beside the skill that runs them (`.github/skills/<skill>/scripts/`); the test support lives outside the oracle at `C/support/` so it is not locked.
- the shared Preflight scripts stay in `.github/skills/pull-work/scripts/`; `/work-planner` runs them from there, which resolves in both layouts through the Core paths line.
- Preflight for both commands is one script, `.github/skills/pull-work/scripts/route.mjs <work-planner|pull-work> [<argument text>...]`: exit 0 prints one JSON line naming the mode, exit 2 a usage line on stderr, exit 3 lines the skill prints verbatim and stops, exit 4 the candidates for the one plan-selection question (ADR 0004).
- `parse-args.mjs` learns its caller from an optional leading `--command <work-planner|pull-work>`; without it, `pull-work`.
- planning commit rows (Plan, Revise, Phase Review approved, setup build, Reconcile, Defect, `small`-lane tests) move to a `## Commits` section in `work-planner`; `pull-work` keeps the execution rows.
- plan header gains a `Reconciled` line holding a commit sha (R20); phase-header `Known failures` entries are written `` `<test title>` - owner PNN `` (R14).
- phase files written by this plan use the Tier values `junior`, `senior`, and `main` that P06 shipped; P01-P06 cards keep `delegate`, which runs as `junior`.
- `coder.agent.md` is deleted in P07 S04; no locked test of the `glossary-alignment` or `home-repo-workflow` plans reads it (both reconciled at or after `b343bf7`), and workflow-core's `[R22-04]` is rewritten first by S01.
- the companion workflow-check spec's rules are planned in the workflow-check plan; this plan does not edit other plans' files. P07 rewrites locked tests other plans wrote (`tests/acceptance/p01-s0[1-3].test.mjs`, `tests/home-repo-workflow/p04-s03.test.mjs`) only because R100's "full acceptance suite passes" needs them; those paths join this plan's Oracle.
- cards that share a file depend on each other and never run in parallel.

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Interaction rules and stage commits | completed | R22, R23 (rules file and references), R13, R19 | [phase-01](phase-01.md) |
| P02 | Gate and plan scripts | completed | R14, R15, R17 | [phase-02](phase-02.md) |
| P03 | Reconcile, defects, pair coverage | completed | R20, R21, R16, R23, Q-clean-handoff, Q-checkpoint-cost | [phase-03](phase-03.md) |
| P04 | AGENTS.md allow-list (spec reconcile) | completed | R22 (allow-list only) | [phase-04](phase-04.md) |
| P05 | Command split: `/work-planner` plans, `/pull-work` executes | completed | R92, R93, R94, R95 (commit row), R13, R20, R21, R23 (Checkpoint location), Q-redirect-cost, Q-clean-handoff (`/work-planner`) | [phase-05](phase-05.md) |
| P06 | Three Tiers, engineer agents, escalation ladder | completed | R95, R96, R97, R98, R99, R17 (`senior`), R22 (never-ask list), Q-no-cold-start-on-small-work | [phase-06](phase-06.md) |
| P07 | Live docs and seamless transition | planned | R100, R101, Q-context-zone-observational-not-a-gate (not expressible) | [phase-07](phase-07.md) |

## P07 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | [R22-04] stops naming coder | planned |
| S02 | Walkthrough tests expect the /work-planner defect command | planned |
| S03 | [R42-05] fixture carries the Sessions its Glossary names | planned |
| S04 | Retire the coder agent | planned |
| S05 | Workflow Core skill docs name the engineers | planned |
| S06 | Root README and walkthroughs name the engineers | planned |
| S07 | Walkthroughs report defects through /work-planner | planned |
| S08 | README short command matches the spec | planned |
| S09 | Seamless transition holds | planned |
