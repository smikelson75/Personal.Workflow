# workflow-core plan

- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)
- Lane: standard
- Next: phase review P09
- Review pending: S15
- Tests locked: `622702d`
- Oracle: `.github/tools/workflow-core/tests`
- Phase base: `de0bf8a`
- Reconciled: `38377fddb3523d9c10dbe75460087a486c533813`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies); the product is markdown skills and agents under `.github/` plus small Node scripts. `C` = `.github/tools/workflow-core`.
- harness: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` - drives skill text and scripts through `C/support/harness.mjs`; runs
- suite baseline: failing: `[Q-speed] 10 valid final Sessions of about 1,000 words and a 40-Term Glossary finish within 2,000 ms` (workflow-check; 526/527; fails in the full suite, passes when run alone)
- mutation: unsupported for node - no mutation Language Add-on installed
- in place: six skills (adr-writer, behavior-spec, brain-storm, conventional-commit, pull-work, work-planner), agents `junior-engineer`, `senior-engineer`, `planner`, `repo-scout`, `test-author`, `test-reviewer`, `code-review`, `skill-reviewer` (`coder.agent.md` deleted), locked-tests hook, `.github/user-interaction.md`, `workflow-check`; `pull-work/scripts/` holds `route.mjs` (the one Preflight for `/work-planner` and `/pull-work`: arguments, Glossary, plan selection, planning-due redirect, clean-tree check via `git status --porcelain -z`, mode), `parse-args.mjs --command <work-planner|pull-work>`, `glossary-check.mjs`, `reconcile-check.mjs`, `plan-check.mjs`, `fixture-leak.mjs`, `card-check.mjs <slug> <SNN> [--revert]` (reports a Card's changes outside its `Files` or on the Oracle, counting both paths of a rename, and reverts them without touching other running Cards); `work-planner/scripts/mutation-addon.mjs`; `C/scripts/trace.mjs` honors Known Failures and takes scenario IDs, not requirement IDs; `work-planner` runs every planning mode (Plan, Phase Review, Revise, Reconcile, Defect, Setup Build), owns the planning commit rows, builds setup Cards through `senior-engineer` with one retry, and ends with `Continue: run /pull-work <slug> in a fresh Conversation.`; `planner` hands back with `Continue: run /work-planner <slug> in the main session.`; `pull-work` runs only Dispatch, Fixture Repair, Gate, Review, and Triage, dispatches `junior` Cards to `junior-engineer` and `senior` Cards to `senior-engineer`, implements `main` Cards inline, checks every return with `Done when`, the Oracle diff, and `card-check.mjs`, climbs a stop `junior` -> `senior` -> `blocked` (`## Escalation`), and hands planning back with `Continue: run /work-planner <slug> in a fresh Conversation.`; Tier values are `junior`, `senior`, and `main`; the former value `delegate` runs as `junior`; live docs updated to `junior-engineer`/`senior-engineer` and `junior`/`senior`/`main`
- gap to spec: R17, R126, R127, R128, R129, Q-clean-mutation-pass, Q-native-logs-stay-off-the-context, Q-bounded-mutation-repair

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
- until P10 lands, a Gate `exit 2` routes to Triage as any survivor did before.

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
| P09 | Tool-blind Mutation Contract: Plan-mode check and Gate exit 0/1 | in progress | R17, R126 (except the `.github/**` no-tool-name scan), R127 (exit 0, exit 1, none, skipped), Q-native-logs-stay-off-the-context | [phase-09](phase-09.md) |
| P10 | Mutation fix rounds and Mutation Reviewer | planned | R126 (`.github/**` no-tool-name scan), R127 (round summary, exit 1 revert), R128, R129, Q-clean-mutation-pass, Q-bounded-mutation-repair | |

## P09 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | Retire the mutation-addon scenarios R17-01 to R17-09 | completed |
| S02 | mutation-check reads the Mutation Config | completed |
| S03 | mutation-check resolves the add-on and cross-checks Stack | completed |
| S04 | mutation-run classifies the Gate line and the Mutation Config | completed |
| S05 | mutation-run invokes the gate script and relays exit 0, 1, and 2 | completed |
| S06 | mutation-run treats contract breaches as exit 1 and reverts tree changes | completed |
| S07 | pull-work Gate step 4 runs mutation-run | completed |
| S08 | work-planner Plan mode runs mutation-check and asks the R17 question | completed |
| S09 | mutation-run keeps exit 2 for survivors when the Gate line is unreadable | completed |
| S10 | mutation-run revert handles submodules and keeps ignored files | completed |
| S11 | mutation-run revert survives a staged nested repository | completed |
| S12 | mutation-run revert restores a submodule's commit | completed |
| S13 | mutation-run revert keeps a nested repository staged before the run | completed |
| S14 | mutation-run reverts a clean submodule the parent already listed | completed |
| S15 | mutation-run reverts changes inside a listed submodule that kept its commit | planned |

## Carry-forward
- P09 -> P10: once `home-repo-workflow` has reconciled `[R45-03]`, delete `.github/skills/work-planner/scripts/mutation-addon.mjs` and `tests/mutation-addon.test.mjs`, remove the tool names at `.github/skills/onboard-project/SKILL.md:104-105`, and own the R126 scenario that `.github/**` holds 0 case-insensitive matches of the three tool names.
