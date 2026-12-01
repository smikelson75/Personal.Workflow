# workflow-core plan

- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)
- Lane: standard
- Next: P06 S01, S02, S03
- Tests locked: `3c5328c`
- Oracle: `.github/tools/workflow-core/tests`
- Phase base: `3c5328c`
- Reconciled: `b343bf7`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies); the product is markdown skills and agents under `.github/` plus small Node scripts. `C` = `.github/tools/workflow-core`.
- harness: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` - drives skill text and scripts through `C/support/harness.mjs`; runs
- suite baseline: green (254 pass)
- mutation: unsupported for node - no mutation Language Add-on installed
- in place: six skills (adr-writer, behavior-spec, brain-storm, conventional-commit, pull-work, work-planner), agents `coder`, `planner`, `repo-scout`, `test-author`, `test-reviewer`, `code-review`, `skill-reviewer`, locked-tests hook, `.github/user-interaction.md`, `workflow-check`; `pull-work/scripts/` holds `route.mjs` (the one Preflight for `/work-planner` and `/pull-work`: arguments, Glossary, plan selection, planning-due redirect, clean-tree check via `git status --porcelain -z`, mode), `parse-args.mjs --command <work-planner|pull-work>`, `glossary-check.mjs`, `reconcile-check.mjs`, `plan-check.mjs`, `fixture-leak.mjs`; `work-planner/scripts/mutation-addon.mjs`; `C/scripts/trace.mjs` honors Known Failures and takes scenario IDs, not requirement IDs; `work-planner` runs every planning mode (Plan, Phase Review, Revise, Reconcile, Defect, Setup Build), owns the planning commit rows, and ends with `Continue: run /pull-work <slug> in a fresh Conversation.`; `planner` hands back with `Continue: run /work-planner <slug> in the main session.`; `pull-work` runs only Dispatch, Fixture Repair, Gate, Review, and Triage, dispatches `delegate` Cards to `coder`, and hands planning back with `Continue: run /work-planner <slug> in a fresh Conversation.`; Tier values are `delegate` and `main`
- gap to spec: R95 partial, R96, R97, R98, R99, R100, R101, Q-no-cold-start-on-small-work, Q-context-zone-observational-not-a-gate

## Decisions pinned by the plan
- tests read skill and agent text only through stable markers: paths, commands, commit templates, `- **Label:**` or `Label:` line starts, headings, and the exact `Continue:`, `Planning is due`, and `Nothing to plan` lines the spec pins. Never whole sentences.
- scripts live beside the skill that runs them (`.github/skills/<skill>/scripts/`); the test support lives outside the oracle at `C/support/` so it is not locked.
- the shared Preflight scripts stay in `.github/skills/pull-work/scripts/`; `/work-planner` runs them from there, which resolves in both layouts through the Core paths line.
- Preflight for both commands is one script, `.github/skills/pull-work/scripts/route.mjs <work-planner|pull-work> [<argument text>...]`: exit 0 prints one JSON line naming the mode, exit 2 a usage line on stderr, exit 3 lines the skill prints verbatim and stops, exit 4 the candidates for the one plan-selection question (ADR 0004).
- `parse-args.mjs` learns its caller from an optional leading `--command <work-planner|pull-work>`; without it, `pull-work`.
- planning commit rows (Plan, Revise, Phase Review approved, setup build, Reconcile, Defect, `small`-lane tests) move to a `## Commits` section in `work-planner`; `pull-work` keeps the execution rows.
- plan header gains a `Reconciled` line holding a commit sha (R20); phase-header `Known failures` entries are written `` `<test title>` - owner PNN `` (R14).
- until P06 ships the new phase format, phase files written by this plan use the installed Tier values `delegate` and `main` (R97 dispatches `delegate` as `junior`).
- `coder.agent.md` is deleted only in P07, after the `glossary-alignment` and `home-repo-workflow` plans have reconciled their changed specs: their locked tests `[R32-03]`, `[R34-03]` (`tests/glossary-alignment/`), and `tests/home-repo-workflow/p04-s04.test.mjs` read the real `coder.agent.md`, and their rewrites need the `junior-engineer` and `senior-engineer` files P06 creates.
- the companion workflow-check spec's rules are planned in the workflow-check plan; this plan does not edit other plans.
- cards that share a file depend on each other and never run in parallel.

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Interaction rules and stage commits | completed | R22, R23 (rules file and references), R13, R19 | [phase-01](phase-01.md) |
| P02 | Gate and plan scripts | completed | R14, R15, R17 | [phase-02](phase-02.md) |
| P03 | Reconcile, defects, pair coverage | completed | R20, R21, R16, R23, Q-clean-handoff, Q-checkpoint-cost | [phase-03](phase-03.md) |
| P04 | AGENTS.md allow-list (spec reconcile) | completed | R22 (allow-list only) | [phase-04](phase-04.md) |
| P05 | Command split: `/work-planner` plans, `/pull-work` executes | completed | R92, R93, R94, R95 (commit row), R13, R20, R21, R23 (Checkpoint location), Q-redirect-cost, Q-clean-handoff (`/work-planner`) | [phase-05](phase-05.md) |
| P06 | Three Tiers, engineer agents, escalation ladder | in progress | R95, R96, R97, R98, R99, R17 (`senior`), R22 (never-ask list), Q-no-cold-start | [phase-06](phase-06.md) |
| P07 | Live docs and seamless transition | planned | R100, R101, Q-context-zone | |

## P06 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | junior-engineer and senior-engineer agents | ready |
| S02 | card-check.mjs checks and reverts one Card's changes | ready |
| S03 | Three Tiers in the phase format and planning rules | ready |
| S04 | /work-planner builds setup Cards through senior-engineer | ready |
| S05 | The small lane hands execution to /pull-work | ready |
| S06 | /pull-work dispatches by three Tiers and checks every return | ready |
| S07 | Escalation ladder in /pull-work | ready |

## Carry-forward
- P07: write the phase Gate traceability line with scenario IDs (or a command that derives them from the phase file); `trace.mjs` matches exact scenario IDs, so the requirement-level list in phase-05's Gate line fails as written.
- P07: rewrite `[R22-04]` (`p01-s03.test.mjs`), which names `coder`, through a `test-fix` Card with `Scope: assertion` in the phase that deletes `coder.agent.md`; P06 S01 adds `[R22-05]` for the new agents, and rewriting `[R22-04]` before they exist would fail a completed scenario at every P06 Pre-Dispatch Check.
- P07: plan only once `glossary-alignment` and `home-repo-workflow` show `Reconciled` at or after `b343bf7`; its last gate runs every acceptance suite in the repository (R100 "full acceptance suite"), including `tests/`.
- P07: Q-context-zone is observational (read from Conversation Logs, not a Gate); present it at Phase Review as not expressible.
