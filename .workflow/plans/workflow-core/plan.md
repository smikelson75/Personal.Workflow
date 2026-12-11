# workflow-core plan

- Spec: [workflow-core-spec.md](../../specs/workflow-core-spec.md)
- Lane: standard
- Next: phase review P20
- Review pending: S11, S12
- Tests locked: `c3d8fb2`
- Oracle: `.github/tools/workflow-core/tests`
- Reconciled: `84925154f0b77e5349bef9ce0162aca24838e9c7`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies); the product is markdown skills and agents under `.github/` plus small Node scripts. `C` = `.github/tools/workflow-core`.
- harness: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` - drives skill text and scripts through `C/support/harness.mjs`; runs
- suite baseline: green (1552/1552 on the six-glob Gate suite, which adds `tests/skill-review`)
- mutation: stryker-node-esm (node-esm)
- in place: six skills (adr-writer, behavior-spec, brain-storm, conventional-commit, pull-work, work-planner), agents `junior-engineer`, `senior-engineer`, `planner`, `repo-scout`, `test-author`, `test-reviewer`, `code-review`, `skill-reviewer` (`coder.agent.md` deleted), locked-tests hook, `.github/user-interaction.md`, `workflow-check`; `pull-work/scripts/` holds `route.mjs` (the one Preflight for `/work-planner` and `/pull-work`: arguments, Glossary, plan selection, planning-due redirect, clean-tree check via `git status --porcelain -z`, mode), `parse-args.mjs --command <work-planner|pull-work>`, `glossary-check.mjs`, `reconcile-check.mjs`, `plan-check.mjs`, `fixture-leak.mjs`, `card-check.mjs <slug> <SNN> [--revert]` (reports a Card's changes outside its `Files` or on the Oracle, counting both paths of a rename, and reverts them without touching other running Cards); `mutation-round.mjs` (P10 Mutation Fix Rounds: open/check/fail/verdict/cap), agent `mutation-reviewer`; `branch.mjs` (P11: `checkHead`, `resumeFromMain`, `syncMain`, `candidates`, `changedPaths`, `folderLines`, `BranchStop`; CLI `cut <slug> <PNN>` and `head <command>`), run by `route.mjs` after the Glossary check and before plan selection, with switch and merge notes on stderr; `behavior-spec` runs `branch.mjs head behavior-spec`; `C/scripts/trace.mjs` honors Known Failures and takes scenario IDs, not requirement IDs; `retire-product/scripts/suite-paths.mjs` (P19: rewrites a moved suite's relative module, `require`, URL, and path references, and `retire-apply.mjs` stops `move-suite-paths` on one that points at something the run drops); `work-planner` runs every planning mode (Plan, Phase Review, Revise, Reconcile, Defect, Setup Build), owns the planning commit rows, builds setup Cards through `senior-engineer` with one retry, and ends with `Continue: run /pull-work <slug> in a fresh Conversation.`; `planner` hands back with `Continue: run /work-planner <slug> in the main session.`; `pull-work` runs only Dispatch, Fixture Repair, Gate, Review, and Triage, dispatches `junior` Cards to `junior-engineer` and `senior` Cards to `senior-engineer`, implements `main` Cards inline, checks every return with `Done when`, the Oracle diff, and `card-check.mjs`, climbs a stop `junior` -> `senior` -> `blocked` (`## Escalation`), and hands planning back with `Continue: run /work-planner <slug> in a fresh Conversation.`; Tier values are `junior`, `senior`, and `main`; the former value `delegate` runs as `junior`; live docs updated to `junior-engineer`/`senior-engineer` and `junior`/`senior`/`main`
- gap to spec: R141 support files, target-rule check, `Untested after fold:`, approval and move refusals; R142 per-target support-file writes; R143 `Untested after fold:` brief line (P20)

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
- the Mutation Contract is enforced by Core scripts, not skill text: `.github/skills/pull-work/scripts/mutation-contract.mjs` (shared library: `readConfig`, `resolveAddon`, `readStack`), `.github/skills/work-planner/scripts/mutation-check.mjs [--record-none]` (R17 Plan-mode check; exit 0 no question, 3 question, 2 usage), and `.github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>` (R126/R127 Gate runner; reads the phase Gate mutation line and `Phase base`, passes `--since <Phase base>`, runs the gate script with no shell and no time limit, validates the result, reverts tree changes; exit 0 pass, 1 stop, 2 survivors with a `Mutation result: <json>` line).
- locked `[R17-01]`-`[R17-09]` (`p02-s05.test.mjs`, `p02-s06.test.mjs`) are retired by P09 S01, a `test-fix` card with `Scope: assertion`; `[R17-10]` stays. New R17 scenarios start at `R17-11`.
- `mutation-check.mjs` prints the recorded mutation line as its last stdout line (`mutation: <A> (<stack>)`, `mutation: none`, or `mutation: skipped - <cause>`); on exit 3 that line is the default answer. The Stack reader builds the agent-instructions file name without spelling it, so locked `[R22-03]` keeps passing.
- `mutation-run.mjs` passes `Phase base` as `--since` until P12 changes the ref to the synced `main` commit (R137).
- tests that need the Home or copy layout spawn scripts with an explicit env (`WORKFLOW_HOME` set to a temp Home, or removed); no test or fixture under `.github/` spells a mutation tool name (R126), so synthetic add-ons use names such as `fake-mut`.
- until P10 lands, a Gate `exit 2` routes to Triage as any survivor did before.
- fix rounds run through `.github/skills/pull-work/scripts/mutation-round.mjs <open|check|fail|verdict|cap> <slug> <PNN>` (exit 0 pass, 1 stopped, 2 usage, 3 dispatch, 4 review, 5 exhausted, 6 over-cap question); it spawns `mutation-run.mjs` unchanged and keeps all round state on the uncommitted fix Cards (`## SNN - Kill PNN mutation survivors, round <r>`), so a Card absent from `HEAD`'s phase file belongs to the current Gate run; each Card's `Round base` is a git tree sha written through a temporary index. Caps `MAX_ROUNDS = 3` and `WAIVER_CAP = 3` live only in that script.
- Working Branch logic lives in `.github/skills/pull-work/scripts/branch.mjs`: a library `route.mjs` imports (`checkHead`, `resumeFromMain`, `syncMain`, `candidates`, `changedPaths`, `folderLines`, `BranchStop`) plus the CLI `branch.mjs <cut <slug> <PNN>|head <command>>`; `route.mjs` runs the branch step after the Glossary check (and `/pull-work`'s `bug:` redirect) and before plan selection, keeps its exit-0 stdout one JSON line, and prints switch and merge notes on stderr.
- `/pull-work` on `main` with an executable `Next` and no matching `Working Branch` stops (`active-work-on-main`); P11 S01 moves the locked `/pull-work` execution fixtures (`[R92-03]`, `[R94-17]`, `[R94-18]`, `[R94-19]`) onto `workflow/calc-p02` by Fixture Repair.
- P11 and P12 run on the checked-out branch `feat/workflow-core/branching-strategy` (R133 continuing rule); P12's `Branch Landing` lands them.
- `.github/` tests build mutation tool names from parts so they never spell one.
- `Tracked Doc` tag lines are read and written only through `.github/skills/pull-work/scripts/tracked-docs.mjs` (P13; CLI `find <slug>...`, `check`, `tag <path> <slug>`); P15's refresh and P16-P17's Keep rows reuse it. A new tag line goes at the end of the file, after one blank line; tests reach a `Tracked Doc` only through that script's output, never by reading the doc.
- Branch Landing lives in `.github/skills/pull-work/scripts/land.mjs` (library + CLI `status`, `sync <slug>`, `land <slug> [--subject <text>]`; exit 0 ok, 2 usage, 3 stop, 4 nothing to land, 5 `M` hook-rejected, 6 ref-sync hook-rejected); `route.mjs` imports its `landingReady()` and returns `/pull-work` mode `landing`; retries after a hook rejection are skill text, one each.
- modified `Product`s come from `git diff --name-only main...HEAD`; the landing summary, squash subject, and ref-sync rules are pinned on P12 S01 and S03; ref-sync writes `git rev-parse --short=7` refs; a rejected `M` is undone with `git reset --hard HEAD` on `main` (tree clean before the squash) and the run switches back to the `Working Branch`.
- on a `Working Branch`, `mutation-run.mjs` passes `git merge-base main HEAD` as `--since` and falls back to `Phase base` only on `main`; Review diffs `git diff main...HEAD -- <Files>`; `/work-planner` stops writing `Phase base`.

- `behavior-spec` placement routing lives in `.github/skills/behavior-spec/scripts/placement.mjs` (read-only CLI: `check [<slug>]`, `resolve <slug> <answer>`; exit 0 ok, 1 invalid/unknown Product, 2 usage, 3 `new-product-declined`); `/behavior-spec` runs `check` after input validation and sibling touchpoint grep, and `resolve` on the Developer's New Product answer.
- `Tracked Doc` refresh before `Branch Landing` (R140) splits deterministic discovery, single-commit creation, non-doc Gate safeguard, and `Tracked Docs:` summary formatting into `.github/skills/pull-work/scripts/doc-refresh.mjs` (`list [<slug>...]` and `commit [<slug>...] [--subject <text>]`; exit 0 ok, 2 usage, 3 non-doc paths changed -> rerun Gate, 5 `hook-rejected`), while `/pull-work` `## Branch Landing` handles section staleness judgment and rewriting against `main...HEAD`; optional `<slug>...` args let P17's `/retire-product` reuse the same script for its resting targets.
- `/retire-product` blast-radius planning lives in `.github/skills/retire-product/scripts/blast-radius.mjs` (read-only CLI: `plan <slug> [into <t1>[, <t2>...]] [--override "<expr>" ...] [--json]`; exit 0 ok, 2 usage, 3 stop) importing `branch.mjs` and `tracked-docs.mjs` via sibling relative paths (`../../pull-work/scripts/`) so it resolves identically in copy and Home layouts; P17's edit/verification scripts reuse its exported `parseArgs`, `checkPreconditions`, `buildPlan`, and `applyOverrides`.
- `/retire-product` fold rules (support-file sort, target-rule findings, `Untested after fold:`, approval refusal, per-target moves) live as pure functions in `.github/skills/retire-product/scripts/fold-rules.mjs`, unit-tested by `tests/unit/fold-rules.test.mjs`; `blast-radius.mjs plan ... --approve` exits 3 on a refusal (P20).
- `/retire-product` execution and landing split into `.github/skills/retire-product/scripts/retire-apply.mjs` (`apply` and `resume`; uses `git write-tree` before updating target `Reconciled:` so the single retire commit makes `reconcile-check status <target>` report `unchanged` until `Branch Landing` ref-syncs it to `M`) and `.github/skills/retire-product/scripts/retire-land.mjs` (`verify` and `land`; runs `workflow-check`, target suites, and failing-sibling `main`-vs-`HEAD` checks by switching cleanly to `main` and back with zero worktrees); `branch.mjs` excludes `workflow/retire-*` from `candidates()` and constructs the retire command name without spelling the literal substring so locked `[Q-no-everyday-cost-for-retire-product]` stays green.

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
| P09 | Tool-blind Mutation Contract: Plan-mode check and Gate exit 0/1 | completed | R17, R126 (all but the zero-tool-name rule), R127 (exit 0, exit 1, none, skipped), Q-native-logs-stay-off-the-context | [phase-09](phase-09.md) |
| P10 | Mutation fix rounds and Mutation Reviewer | completed | R127, R128, R129, R100 (fix-round docs), Q-clean-mutation-pass, Q-bounded-mutation-repair | [phase-10](phase-10.md) |
| P11 | Working Branch lifecycle, main sync, and /behavior-spec branch discipline | completed | R133, R134 (entry sync, conflict and merge-in-progress stops), R136, R93 (branch resume, active-work-on-main), R94 (branch check, main sync), Q-clean-handoff (merge-conflict stop) | [phase-11](phase-11.md) |
| P12 | Branch Landing, ref-sync, and main..HEAD diff scoping | completed | R134, R23 (Branch Landing), R92 (Branch Landing), R93 (Branch Landing routing), R135, R136 (`Reconciled: M`), R137, Q-checkpoint-cost (Branch Landing), Q-clean-plan-closing-overhead (Branch Landing), Q-zero-manual-branch-or-ref-cleanup | [phase-12](phase-12.md) |
| P13 | Tracked Docs and machine-read Oracles | completed | R139, R100 (checked files, `Tracked Doc` tags, prose assertions retired) | [phase-13](phase-13.md) |
| P14 | `/behavior-spec` places work in existing Products | completed | R138, Q-no-routine-product-detours | [phase-14](phase-14.md) |
| P15 | Tracked Doc refresh before Branch Landing | completed | R140, Q-tag-scoped-doc-refresh | [phase-15](phase-15.md) |
| P16 | `/retire-product` blast-radius plan | completed | R141, R143 (target-activity stop), Q-no-everyday-cost-for-retire-product, Q-read-only-blast-radius | [phase-16](phase-16.md) |
| P17 | `/retire-product` edits, verification, and landing | completed | R142, R143, R23 (`/retire-product` Branch Landing), R133 (`retire-branch` stop), Q-clean-handoff (`/retire-product`) | [phase-17](phase-17.md) |
| P18 | Workflow Core names no mutation tool | completed | R126 | [phase-18](phase-18.md) |
| P19 | Moved suites keep their relative paths | completed | R142 (Move suites, `retire-step-failed`), R143 (moved suites green) | [phase-19](phase-19.md) |
| P20 | `/retire-product` support files and target-rule check | in progress | R141 (support files, target-rule check, `Untested after fold:`, approval and move refusals), R142 (support files per target), R143 (`Untested after fold:` brief line) | [phase-20](phase-20.md) |

## P20 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | Support files follow the Move suites that reference them | completed |
| S02 | Target-rule findings and `Untested after fold:` | completed |
| S03 | Refuse `approve` and `-> move` onto broken target rules | completed |
| S04 | Write each support file once per target | completed |
| S05 | `Untested after fold:` in the `Branch Landing` summary | completed |
| S06 | Build the walkthrough path from parts in the P20 suites | completed |
| S07 | Fix the R141-16 fixture and the R141-23 Drop reader | completed |
| S08 | Give the R141-04 suite a scenario its move target owns | completed |
| S09 | Kill P20 mutation survivors, round 1 | completed |
| S10 | Kill P20 mutation survivors, round 2 | completed |
| S11 | Give each moved file its own new path | planned |
| S12 | Count a renamed suite as moved in `Untested after fold:` | planned |

## Carry-forward
- Landing hold (P19 -> P20): the Developer held Branch Landing at P19; offer it again when P20 completes, so P19 and P20 land together.
