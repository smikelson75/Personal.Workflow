# workflow-core plan

- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)
- Lane: standard
- Next: gate P08
- Tests locked: `36ff50d`
- Oracle: `.github/tools/workflow-core/tests`
- Phase base: `36ff50d`
- Reconciled: `bbb2817c3c20e5800666767e1caa583266161d3e`
- Review pending: S08

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies); the product is markdown skills and agents under `.github/` plus small Node scripts. `C` = `.github/tools/workflow-core`.
- harness: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` - drives skill text and scripts through `C/support/harness.mjs`; runs
- suite baseline: green (1240 pass across all suites, 2 known failures excluded in `tests/home-repo-workflow/`)
- mutation: unsupported for node - no mutation Language Add-on installed
- in place: six skills (adr-writer, behavior-spec, brain-storm, conventional-commit, pull-work, work-planner), agents `junior-engineer`, `senior-engineer`, `planner`, `repo-scout`, `test-author`, `test-reviewer`, `code-review`, `skill-reviewer` (`coder.agent.md` deleted), locked-tests hook, `.github/user-interaction.md`, `workflow-check`; `pull-work/scripts/` holds `route.mjs` (the one Preflight for `/work-planner` and `/pull-work`: arguments, Glossary, plan selection, planning-due redirect, clean-tree check via `git status --porcelain -z`, mode), `parse-args.mjs --command <work-planner|pull-work>`, `glossary-check.mjs`, `reconcile-check.mjs`, `plan-check.mjs`, `fixture-leak.mjs`, `card-check.mjs <slug> <SNN> [--revert]` (reports a Card's changes outside its `Files` or on the Oracle, counting both paths of a rename, and reverts them without touching other running Cards); `work-planner/scripts/mutation-addon.mjs`; `C/scripts/trace.mjs` honors Known Failures and takes scenario IDs, not requirement IDs; `work-planner` runs every planning mode (Plan, Phase Review, Revise, Reconcile, Defect, Setup Build), owns the planning commit rows, builds setup Cards through `senior-engineer` with one retry, and ends with `Continue: run /pull-work <slug> in a fresh Conversation.`; `planner` hands back with `Continue: run /work-planner <slug> in the main session.`; `pull-work` runs only Dispatch, Fixture Repair, Gate, Review, and Triage, dispatches `junior` Cards to `junior-engineer` and `senior` Cards to `senior-engineer`, implements `main` Cards inline, checks every return with `Done when`, the Oracle diff, and `card-check.mjs`, climbs a stop `junior` -> `senior` -> `blocked` (`## Escalation`), and hands planning back with `Continue: run /work-planner <slug> in a fresh Conversation.`; Tier values are `junior`, `senior`, and `main`; the former value `delegate` runs as `junior`; live docs updated to `junior-engineer`/`senior-engineer` and `junior`/`senior`/`main`
- gap to spec: R115, R116, R117, R118, R119, R120, R121, R122, Q-context-zone-observational-not-a-gate, Q-touchpoint-scoped-sibling-spec-read, Q-clean-plan-closing-overhead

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
| P08 | Carry-forward prevention, code-review proof ladder, and closing gate | gating | R15 (Carry-forward gate), R92-R94 (carry-forward routing), R115, R116, R117, R118, R119, R120, R121, R122, Q-context-zone-observational-not-a-gate, Q-touchpoint-scoped-sibling-spec-read, Q-clean-plan-closing-overhead | [phase-08](phase-08.md) |

## P08 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | brain-storm Product Interfaces trace, sibling-spec check, and multi-product amend | completed |
| S02 | behavior-spec multi-product amend, Product Interfaces, and external format inspection | completed |
| S03 | behavior-spec sibling-spec touchpoint grep and Self-Check guards | completed |
| S04 | Carry-forward routing in route.mjs and Next: done gate in plan-check.mjs | completed |
| S05 | work-planner forward peek, cross-plan baseline halt, and Carry-forward mode | completed |
| S06 | pull-work Carry-forward closing gate and casual manual smoke probes | completed |
| S07 | code-review concrete failing input and pull-work 3-step proof ladder | completed |
| S08 | Include Spec and Reconciled in P01 cross-plan baseline halt minimal plan.md | completed |

## Carry-forward
- P08 -> closing hold (failing suite): target `home-repo-workflow`; command `node --test "tests/home-repo-workflow/*.test.mjs"`; failing: `[R42-05]` and `[R47-03]` (pre-existing known failures excluded from P07/P08 Gates, to verify or hold under R119/R120 before `Next: done`).
