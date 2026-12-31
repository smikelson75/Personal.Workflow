---
name: work-planner
description: "Turn the behavior spec into a plan of Phases that each work end to end, cut into Cards by module, with pre-written acceptance tests and closed-world Cards a weaker model can execute."
argument-hint: "[<slug>] or [<slug>] bug: <description>. Use /pull-work to execute a plan."
user-invocable: true
---

# Work Planner

Question rules: follow `.github/user-interaction.md`.
Core paths: when the environment variable WORKFLOW_HOME is set (Home layout), read each Workflow Core path written here as follows: .github/skills/ is $WORKFLOW_HOME/.claude/skills/, .github/agents/ is $WORKFLOW_HOME/.claude/agents/, .github/tools/ is $WORKFLOW_HOME/.workflow-core/tools/, .github/hooks/ is $WORKFLOW_HOME/.workflow-core/hooks/, .github/user-interaction.md is $WORKFLOW_HOME/.workflow-core/user-interaction.md; run every command from the Project Repo root and never from $WORKFLOW_HOME. Without WORKFLOW_HOME (copy layout) read the paths as written.

After `behavior-spec`, plan the gap between the repo as it is and the spec's target. Deliver it as Phases that each work end to end, cut into Cards by module. Each Card closes when its pre-written acceptance tests pass.

Formats: [references/PLAN-FORMAT.md](references/PLAN-FORMAT.md) and [references/PHASE-FORMAT.md](references/PHASE-FORMAT.md). Artifacts live in `.workflow/plans/<artifact-slug>/`; the slug matches the spec's.

`/work-planner` owns every planning mode (Plan, Phase Review, Revise, Reconcile, Defect, Setup Build) and every planning commit. Execution (Dispatch, Fixture Repair, Gate, Review, Triage) and the list of times the user is asked (Escalate Only) live in [pull-work](../pull-work/SKILL.md). Run modes back to back until `Next` is executable, `done`, an Escalate Only stop, or a `Card Check` that failed twice; then commit, give the brief (Exit), and end with the Continue line.

## Preflight

Run `node .github/skills/pull-work/scripts/route.mjs work-planner <arguments>` as a command, not reasoning; it checks the arguments, the Glossary, the working tree, and the spec, and selects the plan: exit 2 prints its stderr usage line and stops; exit 3 prints its stdout verbatim and stops with no question and no change (this covers a `bug` with no plan, and nothing to plan); exit 4 asks one question listing each candidate line (`<slug>` and its `Next`), then reruns with the chosen slug; exit 0 prints JSON whose `mode` picks the mode below (`reconcile`, `defect` runs Defect for `/work-planner [<slug>] bug: <description>`, `plan`, `setup-build`, `phase-review`, `revise`), and after Reconcile you rerun `route.mjs` before routing again.
On any exit, `route.mjs` may print `Switched to Working Branch <branch>.` and `Merged main into <branch> (<sha>).` on stderr; copy those lines into the brief.
- Lint setup: after `route.mjs` exits 0 and before any file, branch, or commit is made, run `node .github/skills/pull-work/scripts/focused-lint.mjs ready work-planner <slug>` with the slug of the printed JSON; on exit 3 print its lines verbatim and stop: nothing is written or committed, no question is asked, and `Next` stays unchanged.

## Working Branch

Before Plan, Defect, a Reconcile that adds or revises Phase work, Setup Build, Phase Review, or Revise writes or commits a file, run `node .github/skills/pull-work/scripts/branch.mjs cut <slug> <PNN>` with the Phase it starts or changes; exit 3 prints its stdout and stops with no change; a Reconcile with no new work, a Carry-forward that adds no Phase, a cross-plan baseline halt, and read-only stops stay on `main`.

## Roles

Run this skill in the main session. The main session holds the conversation and runs every mode, so the user never switches agents. It delegates only when a subagent costs less than doing the work in place: every subagent start reloads its instructions and re-reads its inputs, so it pays off only for bulk reading or for cheap-model volume work. Anything deterministic goes to commands that spend no tokens.

| Role | Runs as | Job | Writes |
|---|---|---|---|
| main session | the user's chosen model | every mode; `main` cards; tests for small phases | `plan.md`, `phase-NN.md`, statuses, lock ref |
| `repo-scout` | agent, cheap | read-only survey; returns a fact sheet | nothing |
| `test-author` | agent, mid | failing acceptance tests for one card; fixture repairs | test files, fixtures |
| `test-reviewer` | agent, mid | approves or rejects one fixture repair, or the cases of a move Card | nothing |
| `junior-engineer` | agent, cheap | makes one `junior` card's tests pass | product code |
| `senior-engineer` | agent, mid | makes one `senior`, setup, or escalated card's tests pass | product code |
| `code-review` | built-in agent | runs the three Review Lenses on every code Phase | nothing |
| `card-reviewer` | agent, mid | checks due Cards against the spec and the files they edit | nothing |
| `planner` | agent, strongest; optional | Plan mode for a large or architecture-heavy first plan | `plan.md`, `phase-NN.md` |

The main session never reads the repo broadly. It asks `repo-scout` specific questions and plans from the fact sheet, opening a file only to pin a decision the fact sheet leaves ambiguous or to implement a `main` card.

The `planner` agent is opt-in: the user picks it when a first plan needs the strongest model. It runs Plan mode with the user directly and ends with `Continue: run /work-planner <slug> in the main session.`; the main session then continues from the planner's committed `Next` without asking, and runs every later mode.

## Lanes

Pick the lane in Plan mode and record it on `plan.md`'s `Lane` line.

- `small`: the whole change fits in at most 2 slices, adds no new product interface, and raises no ADR candidate. One phase. The main session writes the acceptance tests and the locked unit tests itself, there is no lock ref, and the gate is the full suite only. A split Card of `## Modules` is no slice for the limit of 2. Like every lane, it plans in `/work-planner` and executes in `/pull-work`.
- `standard`: everything else.

Move a `small` plan to `standard` as soon as any condition stops holding, and tell the user.

## Inputs

1. `.workflow/language.md`
2. `.workflow/specs/<artifact-slug>-spec.md`
3. `.workflow/plans/<artifact-slug>/plan.md` and the active `phase-NN.md`, if present
4. `.workflow/adr/` (Plan and Revise only): the title and `Status` line of each file; open a body only when its title touches what you are planning

Read session files only when the spec links one for a specific answer.

Stop and redirect to `behavior-spec` when the spec is missing, has a blocking `Open Decision` for a requirement you would plan, or contradicts the glossary. Stop and redirect to `brain-storm` when the user's direction adds a requirement.

## Contract

- The spec is the target; this skill owns all current-state truth, sequencing, and the implementation decisions in the spec's `Left To Planning`.
- Never edit the spec, sessions, or glossary. A discovery that changes observable behavior redirects to `behavior-spec`; anything else lands in the plan.
- Do not reopen settled product decisions. Ask the user only for what pull-work's Escalate Only lists.
- End every mode by committing what it wrote, per the Commits table below. Approval is the permission; never ask again before committing.
- Never runs: Dispatch, Fixture Repair, Gate, Review, Triage, or Branch Landing, and never dispatches a build, fix, verify, or test-fix Card.
- Never contradict an `Accepted` ADR silently: either follow it, or raise a superseding ADR candidate.
- Write current truth only; no history, no proposals.
- Checkpoints (setup-card approval, Phase Review, an ADR candidate from Revise with no Phase Review after it) are each one bundled question, run by the `## Checkpoint` rules in `.github/user-interaction.md`.

## Modes

Preflight's `mode` picks the mode. After each mode, re-read `Next` and continue with the mode it routes to.

### Plan (`Next: plan PNN`, or no plan yet)

0. Lint reminder: run `node .github/skills/pull-work/scripts/focused-lint.mjs remind` and copy the line it prints, if any, into the brief once.
1. Validate inputs.
2. Dispatch `repo-scout` with concrete questions: stack and build/test commands; full-suite baseline (pass, or the failing tests); whether a harness can drive the spec's product interfaces and whether it runs; existing code each requirement touches; candidate pattern pointers.
2a. Run `node .github/skills/work-planner/scripts/mutation-check.mjs` and print each `warning:` line it prints. Exit 0: record its line 2 (or line 1 when it prints no warning) in Current state and each phase Gate's mutation line. Exit 3: ask the Developer one question with three choices, default first: `continue without mutation (default)`, `record none`, `exit to set up mutation`. `continue without mutation (default)` records the printed `mutation: skipped - ...` line. `record none` runs the command with `--record-none`, records `mutation: none`, and stages `mutation.workflow.json` with the Plan-mode commit. `--record-none` keeps a valid `waiverCap`. `exit to set up mutation` stops before any file is written and ends with `Continue: run /work-planner <slug> in a fresh Conversation.` With no Developer to answer, the default applies and the warning goes in the brief. Any other exit: stop and report the script's stderr to the Developer. A later change to the mutation setup takes effect at the next Plan mode.
2b. Cross-plan baseline halt: when the baseline has a failing test outside `Known Failures`, halt `PNN` instead of planning it. On `P01` write a minimal `plan.md` (slug, Spec, Lane, Reconciled set to HEAD's spec commit, Current state). Record the hold in `## Carry-forward` (failing-suite command and failure), set `Next: carry-forward PNN`, commit `docs(<slug>): hold PNN on cross-plan failure`, then print a pasteable target prompt (`/work-planner <slug>` for the owning plan) and end with `Continue: run /work-planner <slug> in a fresh Conversation.`
3. Write or update `plan.md`: lane (see Lanes), current state, gap, phase roadmap. Shape phases around end-to-end value. On a new plan, map every requirement and every quality threshold to a phase. Consume any `Carry-forward` items in `plan.md` that belong to this phase and drop them once planned into a card. Follow `## Relief Phase` when the Product has an active `Relief`.
3a. Forward peek: before finalizing `Decisions` for any shared persisted-shape (a file format or data shape that later phases also read or write), inspect the later-phase spec requirements that touch it and pin the shape to serve them. On an unresolved gap or conflict, redirect to `/behavior-spec <slug>` and do not finalize.
4. Write the active `phase-NN.md`: header, then every card (see Slicing).
4a. Mixed-file check: only when the recorded line is `mutation: <A> (<stack>)`; with `mutation: none` or `skipped` skip it. For each file a Card would edit that is mixed (judgment against the Slicing rule; no detector script runs), print `warning: mixed file <path> - unit-tested logic and CLI or I/O in one file; S<NN> splits it first` and add one split Card `## SNN - Split <path> into logic and shell` (`Kind: setup`, `Tier: senior`; `Files`: the mixed file, a new logic file `<base>-core.mjs` beside it, and their unit suites; `Done when`: the file's existing unit and acceptance suites, passing unchanged) ahead of every Card that edits that file or its unit suites in the slice table.
4b. Done when: a `setup` Card's `Done when` is written by hand in Plan mode, naming each suite its change affects by file path. Each other new Card's `Done when` is written at Phase Review step 1, after its test paths are recorded, as the output of `node .github/skills/pull-work/scripts/done-when.mjs own <slug> <PNN> <SNN>`.
4c. Modules: when a planned Card edits an existing module, after step `4b.`, run `node .github/skills/pull-work/scripts/public-functions.mjs modules <slug> <PNN>` and then `## Modules`, so that a split Card is a setup Card of this Phase.
5. If the harness or the suite baseline needs work, or `## Modules` planned a split Card, the phase opens with setup cards, which run before any test authoring. Run `## Old Lint Errors` with `--setup`, then `node .github/skills/pull-work/scripts/public-functions.mjs modules <slug> <PNN>` for the setup Cards you will present (step `0b.` of Phase Review says how to read its lines), then `## Card Check` with `--setup` first. Present them, their tiers, and any `ADR candidates` to the user. On approval, record approved candidates (see ADR Gate), set the setup cards `ready`, the phase `in progress`, and `Next: PNN S01`, then run Setup Build. Otherwise set `Next: phase review PNN`.
6. Commit `plan.md` and the phase file, then continue straight into Phase Review when `Next` says so; don't ask whether to start it.

### Carry-forward (`Next: carry-forward PNN`, or `Next: carry-forward`)

`work-planner` is the sole owner that clears `## Carry-forward` entries; verify each entry once per run.

- `carry-forward PNN`: re-run each failing-suite command once. If all pass, clear those entries, set `Next: plan PNN`, commit `docs(<slug>): clear carry-forward`, and resume Plan mode. If any still fail, keep `Next: carry-forward PNN`, reprint the target prompts and `Continue: run /work-planner <slug> in a fresh Conversation.`
- `carry-forward`: verify each entry once. Failing-suite holds: re-run the command. Spec-gap holds: check the recorded spec commit hash, via Reconcile for a same-product spec or a sibling spec commit/diff check for a sibling product. Staging notes (`P0N -> P0N+k:`): cite the covering completed work, or plan `PNN+1` to cover it.
- Partial clear: remove the verified entries, commit `docs(<slug>): clear carry-forward`, and print `Next actions (in order):` for the remaining entries, keeping `Next: carry-forward`.
- All clear: omit `## Carry-forward`, set `Next: done`, and commit `docs(<slug>): close plan`.

### Phase Review (`Next: phase review PNN`)

0. Planning sweeps: run `## Planning Sweeps` for every `planned` Card before any acceptance case is written, in both lanes, and again after Revise, Reconcile, Defect, and Triage. Write the result to the phase header's `- **Planning sweeps:**` sub-bullets.
   - Old lint errors: run `## Old Lint Errors` after the planning sweeps, and write the result to the phase header's `- **Old lint errors:**` line.
0b. Public functions: run `node .github/skills/pull-work/scripts/public-functions.mjs modules <slug> <PNN>` before step `0a.` does its work. Its `Public only for tests:` and `Public but unused:` lines name functions that the Card can make private. Judge each `Not checked:` file by reading it. Its hits go through `## Modules`. This step asks no question. After it and before `## Card Check`, run `## Slow Tests`, which can add a move Card.
0a. Card Check: run `## Card Check` after the planning sweeps and before any acceptance case is written, in both lanes.
1. Get failing acceptance tests and locked unit tests for every `planned` card with scenarios, except a held or disputed Card, which gets no acceptance case, and the test diff for every `planned` `test-fix` card with `Scope: assertion`. Give each card its own test file paths, and pass the spec path and `.workflow/language.md` with each card. For a `planned` move Card, get the new unit cases and their comparison as `- Compare:` of `## Slow Tests` states.
   - `small` lane, or at most 2 such cards: write them yourself, following the rules in `.github/agents/test-author.agent.md`.
   - Otherwise: dispatch `test-author` once per card, in parallel.

   Record the test paths in each card's `Acceptance tests`. Then write the `Done when` of each `planned` `build`, `verify`, `fix`, and `test-fix` Card as the output of `node .github/skills/pull-work/scripts/done-when.mjs own <slug> <PNN> <SNN>`.
1a. Run `node .github/skills/pull-work/scripts/tracked-docs.mjs check`. Before the Checkpoint, redraft any card or test it names, and any test that reads human-facing prose, as a tag-line check; never present them.
1b. With a `Lint Config`, run `node .github/skills/pull-work/scripts/focused-lint.mjs tests fix <slug> <PNN> <SNN>` for each presented Card with `Acceptance tests`, also when an earlier run wrote them, and again for a Card whose tests are written or changed while the Checkpoint is discussed, before that Card is approved. On exit 1 the author corrects the files once and the same command runs again. When it still exits 1, the Checkpoint shows the miss lines with that Card and discusses it as a named item, also after approve all, and it stays `planned` until `tests check` exits 0. Exit 3 stops as Lint setup does.
1d. Unlisted functions: after step `1b.`, run `node .github/skills/pull-work/scripts/public-functions.mjs tests <slug> <PNN>`, and run it again for a Card whose tests are written or changed while the Checkpoint is discussed, before that Card is approved. On exit 1 the author corrects the tests once and the same command runs again. Show each `Unlisted function:` line that is left with its Card and discuss that Card as a named item, also after approve all. The Card stays `planned` until the line is gone. Show each `Not checked:` line with its Card.
1c. Product Map: after the `Card Check` fix pass and before `ready`, run `## Product Map`.
2. Run `node .github/skills/work-planner/scripts/card-review.mjs ready <slug> <PNN>` (see `## Card Check`), commit `plan.md` and the phase file (the tests stay uncommitted), then present to the user in one checkpoint: the `Planning sweeps` and `Card Check` lines with their sub-bullets, the `Product Map` line with its sub-bullets and a created map's `Entry:` lines, which get no question of their own, the cards, the tests (or the test diff for test-fix cards), proposed tiers with their one-line reasons, any `ADR candidates`, and any scenario that could not be expressed as a black-box test, and when the phase has the deferral marker, the check's `Sibling deferral off: <reason>` line with the Cards. Define `junior`, `senior`, and `main` in plain words the first time they appear in a session.
3. On approval, run `node .github/skills/work-planner/scripts/product-map.mjs apply <slug> <PNN>` before the commit that holds the phase file (see `## Product Map`), record approved ADR candidates (see ADR Gate), set the phase to `in progress`, reviewed `test-fix` cards with `Scope: assertion` to `completed` (their work is the approved diff), and the other reviewed cards to `ready`; only approved cards are set `ready`, and a held card stays `planned`. `Scope: fixture` cards stay `planned` for Fixture Repair. A move Card follows `- Approved:` of `## Slow Tests`. With a `Lint Config`, run `node .github/skills/pull-work/scripts/focused-lint.mjs record <slug> <PNN> <SNN>` for each `test-fix` card with `Scope: assertion` that is set `completed`, before the tests are committed. In the `standard` lane, commit the tests, then move the lock ref (see PLAN-FORMAT and Commits). In the `small` lane, commit the tests with `plan.md` and the phase file in one commit `test(<slug>): add PNN acceptance tests`; there is no lock. Set `Next` (a pending `Scope: fixture` card comes first) and commit; `Next` is now executable, so end the run with the Continue line.

### Setup Build (`Next` names a setup Card)

- Formatting: before each setup Card's Dispatch and before its second dispatch, run `node .github/skills/pull-work/scripts/focused-lint.mjs format <slug> <PNN> <SNN>`; exit 0 continues; exit 1 and exit 3 print their lines, and `plan.md` and the phase file go back to `HEAD`, also when the Card was tightened, so `git status --porcelain` is empty; the run stops, the Card is not dispatched, `Next` stays unchanged, and no question is asked.
- Dispatch: send each setup Card named in `Next`, in Card order, one at a time, verbatim with its materialized `Done when` command, run as `node .github/skills/pull-work/scripts/done-when.mjs tap --card <slug> <PNN> <SNN> --engineer senior --exclude "<IDs>"` (`<IDs>` joined by `|`; leave out `--exclude "<IDs>"` when nothing is excluded), to `senior-engineer`; never edit a setup Card's `Files` yourself. Copy the report's `Tests at risk` line into the brief as `Tests at risk (<SNN>): <paths>`; leave it out for `none` and write it to no tracked file. It starts no test run, Card, dispatch, or question.
- Pass: the `Done when` command exits 0 and `node .github/skills/pull-work/scripts/card-check.mjs <slug> <SNN>` exits 0; set the Card `completed`, recompute `Next`, and commit `build(<slug>): <slice name>` (Commits).
- Lint record: with a `Lint Config`, run `node .github/skills/pull-work/scripts/focused-lint.mjs record <slug> <PNN> <SNN>` after a pass and before its commit; after a stop that a `lint:`, `format:`, or `exception:` line or an old lint error caused, run it with `--stop` before the second dispatch or the blocked commit; exit 3 prints its lines in the brief and stops no Card.
- Stop: `senior-engineer` reports it cannot finish, `Done when` fails, or `card-check.mjs` exits 1; run `node .github/skills/pull-work/scripts/card-check.mjs <slug> <SNN> --revert`.
- Retry: on the first stop of a Card in this run, tighten the Card (pin the `Decisions` or `Do not` lines the stop showed missing) and dispatch it once more; a cause outside the repository (a missing tool, network, credential, or permission) gets no retry, and a `Lint stopped:` line from the focused check of the Card also counts as a cause outside the repository.
- Blocked: on a second stop in this run, or a cause outside the repository, write `- **Diagnosis:**` on the Card, set it `blocked` and `Next: blocked SNN`, commit, and stop with a brief naming the cause and what the Developer must do, ending with `Continue: run /work-planner <slug> in a fresh Conversation.` Ask no question.
- Nested repository: when `--revert` exits 1, it left nested Git repositories in place and printed one `Left in place: <path>/` line each. Block the Card on this stop (`- Blocked:`), with no tightening, no second dispatch, no `senior-engineer` escalation, no `phase-lead` dispatch, and no retry. Copy the `Left in place:` lines into the `Diagnosis` and the brief, then print `Move or delete each folder above before the next run.` before the `Continue:` line. Never delete, move, stage, or commit such a folder.
- Then: when every setup Card is `completed`, continue into Phase Review in the same run. A later run at `Next: blocked SNN` runs Revise, and the Card again gets at most one retry.

### Revise (`Next: blocked SNN`)

Edit only the affected cards. A revised Card keeps its `- **Pre-fix:**` line, and `/work-planner` writes none on a Card it adds. If the stop reveals a spec gap, redirect to `behavior-spec`. When the stop is a locked test of a completed slice:

- The test fails only with extra output from Rules this phase adds, and its fixture breaks a spec rule beyond its scenario's fault: add a `test-fix` card `## SNN - Repair fixtures for <SMM>` with `Scope: fixture` (`<SMM>` = the blocked slice) and set `Next: fixture repair SNN`. The blocked slice waits on it.
- Otherwise, if the fix changes what a locked test asserts: add a `test-fix` card with `Scope: assertion` and set `Next: phase review PNN`.
- Otherwise, the new code is wrong: revise the blocked card so it keeps the locked behavior, set it `ready`, and recompute `Next`. The approved tests are unchanged, so no new approval is needed.

Commit the revision (Commits), then continue from `Next`.

### Reconcile (spec changed since the plan's reconcile point)

- Trigger: `route.mjs` prints `mode` `reconcile` because `reconcile-check.mjs status <slug>` prints `changed`; rerun `route.mjs` after the Reconcile commit.
- Plan: Plan mode also writes the `Reconciled` header line.
- Relief: run the check in `## Relief Phase` first. Its `Own Phase` and `Order` lines decide where the requirements of an active `Relief` go, ahead of the `Done plan` and `Mid-phase` lines.
- Done plan: add a new phase `PNN+1` for the change, completed phases stay `completed`.
- Mid-phase: revise unstarted cards, and completed slices the change invalidates get `fix` or `test-fix` cards.
- No new work: move only the `Reconciled` line and leave `Next` unchanged.
- Redirect: a missing spec file, or a changed requirement with a blocking `Open Decision`, redirects to `behavior-spec` and leaves the plan unchanged.
- Record: set `Reconciled` to `git log -1 --format=%H -- <spec>`, update gap, phases, and cards, and commit `docs(<slug>): reconcile spec`.

### Defect (`/work-planner [<slug>] bug: <description>`)

- Classify: built behavior that breaks the spec becomes fix work; spec silent or wrong redirects to `behavior-spec`; new behavior redirects to `brain-storm`; a redirect leaves the plan unchanged.
- Scenario: the fix card's scenario reproduces the defect and fails before the fix.
- Place: the fix goes into the active phase, the one that is `in progress` or `gating` or that the `Next` line names as `phase review PNN`. With no active phase, a `done` plan gets a new phase `PNN+1` that holds only the fix. Any other plan gets a new phase that holds only the fix and runs before the phases that are not started.
- Order: a new phase that runs before phases that are not started follows the `Relief Phase` Order rule. It takes the lowest number among them, each of those phases moves up by 1 with its name and `Covers` unchanged, and `Next` and `## Carry-forward` get corrected where they name a moved number.
- Next: set `Next: phase review PNN` and run Phase Review in the same run, so the reproducing tests reach the Developer at its Checkpoint.
- Card: a `build` card owns the scenario and its Goal is `Defect: <description>` with the description verbatim.
- Commit: `docs(<slug>): plan fix PNN`.

## Slicing

- Cut by module: a Phase as a whole delivers at least one behavior that a user or caller can observe from the command to the result, and a Card can deliver one module of it. For every code change, a module's file is in the `Files` of one `build` Card, apart from the skeleton and split Cards. A changed module is a production file with public functions that a Card creates or changes. A thin command or I/O shell is no module, and one module with its command shell is one Card.
- Walking skeleton: the first `build` Card of a Phase in which two or more changed modules meet in one path, titled `## SNN - Walking skeleton: <command or entry point>`. It creates or edits the command and every such module, with the public functions in the shape that the module Cards list. It owns at least 1 acceptance `Scenario`, the simplest case of the path, which passes through the real functions. It is `Tier: senior`.
- No walking skeleton: text-only and `verify`-only Phases, fix Cards, the `small` lane, and a Phase in which no two changed modules meet in one path get none. One module with its command shell is one Card.
- After the skeleton: every module Card depends on it, has no Files path in common with another module Card, and does not name the command's file, so `/pull-work` runs them in parallel.
- Scenario owner: a `Scenario` that needs several modules is owned by the last Card that makes it pass. That Card depends on every other Card whose module the `Scenario` needs. When no module Card fits, a separate Card comes after them.
- Every scenario has exactly one owning card. IDs: `R<n>-<nn>` for requirements; `Q-<short-name>` for quality thresholds. They are stable across phases.
- Pair coverage: derive at least one scenario for every pair of a spec rule and a capability it governs (a Rule ID, command, skill, agent, or product interface; a class rule governs each enumerated member). The card that adds a capability owns the scenarios for every earlier rule that governs it, unless a scenario needs several modules; then `- Scenario owner:` decides. A rule about skill or agent behavior is tested through stable markers (commands, commit templates, file paths, labels); a pair with no stable marker and no other black-box test is presented at Phase Review and listed in the phase file's `Not expressible` line, never dropped.
- Derive scenarios from the spec's rules, failure outcomes, examples, and quality thresholds: at least one per failure outcome and per destructive, security, or validation rule. Use the spec's concrete values. A threshold no black-box test can measure goes to the user at phase review, never silently dropped.
- Acceptance tests drive the product boundary (the spec's `Product Interfaces`: CLI, API, file format). Add browser or multi-service E2E only when that boundary is a UI or a deployment. When the recorded line is `mutation: <A> (<stack>)`, every `build` card that creates or edits mutated production code must include the matching unit-test file path(s) in `Files` so the implementer writes unit tests alongside the implementation; otherwise unit tests are the implementer's choice, never a gate.
- Scenario kinds: give each `Scenario` one kind and show it after its ID, as `R3-01 (acceptance)` or `R3-02 (unit)`. It is `acceptance` when the outcome is a command's behavior (arguments, output, exit code), the content of a file or format, text that an agent or skill reads, or the connection between two or more parts, and `unit` for every other outcome; a result that a listed public function returns is never proven through a command. A command, file format, or connection that a Card adds or changes has at least 1 acceptance case, and its input variants that only change what a function returns are unit cases. This holds in both lanes, on every stack, and with `mutation: none`. A unit case calls only functions that its Card lists in `Public functions` and stands in a locked unit suite, in `unit/` directly inside an `Oracle` path of the `Product`; the Card names the suite in `Acceptance tests`, its file belongs to one Card, and the phase header's suite line names that folder once it holds a suite. Unlocked unit suites in `Files` keep the rule of the line above.
- Locked unit tests: where this skill, its formats, and the agents speak of a Card's acceptance tests, the rule also holds for its locked unit tests.
- Stub setup Card: on a stack that cannot start the test run while a listed function is missing, such as a compiled one, the `Phase` starts with a `setup` Card that creates the listed functions with bodies that only fail. It is built before the tests are written.
- Tracked Docs: no Card's Acceptance tests read the prose of a human-facing doc (a README or `docs/**/*.md`), and no `Oracle:` line names one. When a requirement's Accept names such a doc, the Card runs `node .github/skills/pull-work/scripts/tracked-docs.mjs tag <path> <slug>` so the doc carries `<!-- tracked-doc: <slug> -->`, and its test checks only `tracked-docs.mjs find <slug>` output.
- Setup cards (harness, suite repair) have no scenarios and run before test authoring. Scope legacy test debt to what this phase needs; list the rest as `Known failures` with an owning later phase.
- Pin every decision a weaker model would otherwise make: names, signatures, data shapes, error categories, file locations. A card with an open design choice is not ready.
- Mixed files: only when the recorded line is `mutation: <A> (<stack>)`. "A production file is mixed when it holds logic that a unit suite imports and also does any of: read the command line or environment, read or write files or the network, start processes, write to standard output or error, or set the process exit status." A `build` Card that creates production code with both kinds of work puts the unit-tested logic and the CLI or I/O shell in separate files in its `Files`: the logic file does none of those actions and is covered by unit suites; the shell is covered by acceptance tests.
- Keep a card under ~60 lines. If it needs more, the planning isn't finished; split or pin more.
- Propose a Tier per card with a one-line reason. `junior` (the default) goes to `junior-engineer`: the card follows an existing pattern and its Decisions pin everything. `senior` goes to `senior-engineer`: cards that create structure later cards build on or need judgment the card can't pin. Setup cards are `senior`. The user confirms Tiers at phase review.
- `main` is implemented inline by `/pull-work`: propose it only for every non-setup card of a `small`-lane plan and, in the `standard` lane, a `fix` card whose planned change is one line in one product file.
- Waiver File: no Card lists `.workflow/mutation-waivers.json` in `Files`; only the Gate's mutation step writes it.

## Relief Phase

The requirements of an active `Relief` on the Product go into one `Phase` of their own.

- Check: Plan and Reconcile run `node .github/skills/queue/scripts/relief.mjs <slug>` first. Output `none` or `"sessions":[]` changes nothing. An exit code other than 0 stops the run with the command's stderr.
- Own Phase: put the requirements that the listed Sessions add or change into one `Phase` that holds nothing else, and plan it before every `Phase` that is not started. Leave out only what an earlier `Phase` of the same `Relief` already delivers. A requirement still goes in when a `completed` `Phase` or a `Phase` that is not started also covers it.
- Order: a `Phase` that goes before `Phase`s that are not started takes the lowest number among them. Each of those `Phase`s moves up by 1 with its name and `Covers` unchanged. Correct `Next`, `## Carry-forward`, and the plan's own text where they name a moved number. The reason is that the newest phase file must be the active one.
- Too large: when the requirements do not fit in one `Phase`, plan the first `Phase` only, leave the rest in the gap to spec, and add this sentence to the brief: `Relief <name> does not fit in one Phase: extend it or queue the rest with /queue.`

## Planning Sweeps

Write the result to the phase header's `- **Planning sweeps:**` sub-bullets; each value is its hits separated by `; `, or `none`, or `not applicable - <reason>`. The sweeps add no question, and `/pull-work`'s Review rounds do not run them.

- Locked tests: for each spec rule that the Cards change or retire, search every Plan's `Oracle` for its scenario IDs and its old wording, and judge which tests assert the old behavior. Hit `[<ID>] <path> - <SNN>` gets a `test-fix` Card with `Scope: assertion` in this Phase, and every Card whose change breaks that test depends on it. A sibling Product's test is written `[<ID>] <path> - owned by <slug>` and gets no Card and no edit.
- Sibling rules: when a Card adds or changes a rule about `git status --porcelain`, a clean tree, or reverting changes, read every `SKILL.md` for a line that states the same kind of rule. Hit `<path>:<line> - <SNN>`: each file with a contradicting line goes into that Card's `Files`, and no `Do not` forbids it. With no such Card, or no `SKILL.md`, write `not applicable - <reason>`.
- Path case: each Card that compares paths reported by Git pins in `Decisions` that paths differing only in letter case are the same path when Git's `core.ignorecase` is `true`, and has a scenario or a unit case for it. Hit `<SNN>`; otherwise `not applicable - <reason>`.

## Old Lint Errors

- Run: with a `Lint Config`, in both lanes, run `node .github/skills/work-planner/scripts/card-review.mjs old <slug> <PNN>` (add `--setup` before `Setup-Card Approval`) after the planning sweeps and before `## Card Check`, and again when a Card's `Files` change. Exit 3 prints its lines and stops, as Lint setup does. Without a `Lint Config` it prints nothing, and no line or field is written.
- Place: an error joins the Card, as one sub-bullet `<path>:<line> <rule> - <message>` of its `Old lint fixes` field, when every old error of the file is marked `(automatic)`, stands in a function or top-level code the Card changes anyway, or is fixed in place with no function split, merge, or move and no parameter list changed. Otherwise the file gets one cleanup Card. The first Card in Card order that edits the file takes the fix. A `setup` Card always takes it itself.
- Cleanup Card: one per file: `## SNN - Clean up lint errors in <path>`, `Kind: fix`, `Restores: cleanup - old lint errors in <path>`, `Files: edit <path>`, and `Suites` with each existing suite that exercises the file; no behavior change. Every Card that edits the file names it in `Depends on`. A cleanup Card is no slice for the `small` lane's limit of 2.
- Exception: instead of a fix, propose a planned `add` or `remove` line in the Card's `Lint exceptions`; the error keeps its `Old lint fixes` line.
- Locked tests: no Card cleans up a locked test, and a cleanup changes none.
- Fix Cards of /pull-work: a `Kind: fix` Card with a `- **Pre-fix:**` line gets no `Old lint fixes` and no cleanup Card; `card-review.mjs` leaves it out.
- Header: write the phase header's `Old lint errors` line. `card-review.mjs ready` prints the line it must be. The Checkpoint shows it with the cleanup Cards and the Cards that take a fix, and adds no question.

## Modules

It applies when a planned Card edits an existing module, in both lanes, with or without a `Mutation Config`, except that its `- Header:` line applies to every Phase. It adds no question.

- Make private: the Card makes every function private that `public-functions.mjs modules` reports as `Public only for tests` or `Public but unused`, and its `Decisions` name them. Unlocked unit tests of such a function are rewritten in the same Card to reach it through a public function, or removed when another case already proves the same result. A function that a locked test uses stays public, unless a `test-fix` Card with `Scope: assertion` of the same Phase changes that test.
- Split: a module is wide when its public functions fall into two groups that serve different behaviors of the spec and each group makes sense without the other. A wide module gets one split Card `## SNN - Split <path> into <job> and <job>` (`Kind: setup`, `Tier: senior`) only when a planned Card adds or removes a public function of it, or changes a name, the parameters, or the result of one. Making a function private is no such change. Every Card that edits the module depends on it. It changes no behavior: the existing suites pass, with only import paths of unlocked suites changed. When the mixed-file rule also splits the file, one Card does both. It is no slice for the `small` lane's limit of 2. A split that is first needed at `Phase Review` goes through `Setup-Card Approval` and Setup Build before the Checkpoint.
- No split: a Card that changes only code inside a wide module gets no split Card, and the module is listed under `Wide, not split:`.
- Header: write the phase header's `Modules:` line (PHASE-FORMAT) in every Phase, with exactly three sub-bullets, each `none` when it has no item; when no planned Card edits an existing module, all three are `none`. `card-review.mjs ready` checks it. `Phase Review` shows it.
- Fix Cards: `Review` fix, `Late Fix`, `Claim fix`, and mutation fix Cards never make a function private, get no split Card, and are not listed.

## Slow Tests

A planned Card that edits a module with `waiting` slow tests takes them along: one move Card puts their logic cases into locked unit suites.

- Ask: at Phase Review, after step `0b.` and before `Card Check`, so that the planned Cards of Plan, Reconcile, and Defect are all covered: for each existing module that a planned Card edits, and for its command shell, run `node .github/skills/work-planner/scripts/slow-tests.mjs list --product <slug> --state waiting --for <module> --for <shell>`. Exit 3 or exit 2 plans no Card. With at least 1 line whose file is not left out by `- Approved to stay:`, add one move Card.
- Limit: one move Card per Phase, however many modules have `waiting` tests. It takes whole files, slowest first, while the Card stays under about 60 lines. A file that does not fit stays `waiting`. Only a Phase whose requirement is to move slow tests has more, with the header line `- **Move limit:** off - <reason>`.
- Never: a `Relief` Phase, the `small` lane, a Phase whose planned Cards edit no module, a Card that `/pull-work` writes, and a new Phase that holds only a defect fix (R21) get none; `waiting` tests of a sibling `Product` are never moved.
- Approved to stay: the last `completed` Card with a `->` line for a file approved the cases that it lists under `stays`; a case with no ID, or with an ID that is not listed there, is not approved. A `waiting` file whose every case is approved gets no line in `Moves` and starts no move Card, because the next `slow-tests.mjs fill` sets it to `moved`.
- Card: title `## SNN - Move slow tests of <module>`, `Kind: test-fix`, `Scope: move`, `Moves` (PHASE-FORMAT), `Restores` with every ID that the `->` lines name, `Acceptance tests` with each old file and each unit suite, `Public functions` with what the new cases call, `Files: none`, and `Depends on` with every Card that edits, narrows, or splits a listed module. A case moves when it proves only what a listed public function returns. A case for a command, a file, or a connection stays, and each of them that the file proved keeps at least 1 acceptance case. A file none of whose cases can move gets a `stays <IDs> - <reason>` line, unless `- Approved to stay:` leaves it out. Every ID that a file holds stands on its line.
- Compare: at Phase Review step 1, `test-author` (or the session, by the rule of that step) writes the new unit cases from the old ones and leaves the old files unchanged. Then `test-reviewer` compares each new case with its old one. On `reject` the author corrects the cases once and `test-reviewer` runs once more; a case that is still rejected does not move: its new case is removed and its ID goes under `stays`, and a file with no ID left to move leaves the Card and stays `waiting`. So the Card is never presented with a rejected case. The Checkpoint shows, per file, its IDs, the IDs that move, and the IDs that stay.
- Approved: run `node .github/skills/work-planner/scripts/slow-tests.mjs stays <slug> <PNN> <SNN>` when the Card has a line without `->`, before the commit that holds `plan.md`. The Card becomes `ready`, or `completed` when no line has `->`. A `ready` move Card never stands in a `PNN S..` part of `Next`.

## Card Check

One `Card Check` runs before every Card Checkpoint: before `Setup-Card Approval` (with `--setup`) and before `Phase Review`. The main session runs it, or the `planner` agent for `Setup-Card Approval`.

- Due: run `node .github/skills/work-planner/scripts/card-review.mjs due <slug> <PNN>` (add `--setup` before `Setup-Card Approval`). `Check due: none` starts no check. Show each `Unresolved:` line again at the Checkpoint. A held Card that is not due gets no check, no fix, and no acceptance case. When acceptance cases awaiting approval already exist for a due Card, the check still runs first, and the cases of every Card the fix pass changes are rewritten.
- Dispatch: one `card-reviewer` dispatch for all due Cards, with the spec path, `.workflow/language.md`, `plan.md`, the phase file, and the Card IDs, and with no explanation or opinion. Let a slow check finish.
- Report: save the agent's final text unchanged to a file in the OS temp folder, then run `node .github/skills/work-planner/scripts/card-review.mjs report <slug> <PNN> <report-file> <SNN>...`. Exit 0 prints the findings. Exit 1 prints `Card Check report unusable:` and the check failed. An agent that cannot be dispatched or ends with an error is a failed check too.
- Fix pass: a clear fault has a quoted line with one reading, and a change to the Card's own text alone makes the Card follow it. Fix every clear fault in one pass with no question. Cards may be changed, added, split, or removed, and the spec is never edited. Run `## Planning Sweeps` again for the changed Cards, then run `card-review.mjs record <slug> <PNN> <SNN>...` for them. They are not checked again. With 0 faults there is no fix pass.
- Disputed: the Card already follows the quoted line, or the line does not govern its change. Write `Disputed: <SNN> <field> - <spec: R# line n | file: path:n> "<quote>" - <reason in one line, quoting the line that supports the Card>`. The Card gets no acceptance case until the Developer decides. The Checkpoint shows its `Fault:` and `Disputed:` lines and discusses it as a named item, also after approve all: approve as written, change, or reject. After an approve or a change, write its acceptance cases and show them in the same discussion.
- Contradiction: also a fault whose only fix breaks another spec rule. Never pick a side. Every Card it names is held: it stays `planned`, gets no fix for it and no acceptance case, and approve all does not approve it. Show both spec lines, the held Cards, and one black-box `/behavior-spec <slug>` prompt, with no extra question. After the Checkpoint, `Next` follows the approved Cards; when none is approved it stays as it was. Reconcile makes held Cards due again.
- Header: write the phase header's `- **Card Check:**` line and its sub-bullets (PHASE-FORMAT) before the Checkpoint. When the Checkpoint completes, rewrite it: decided items leave it, and only contradictions that still hold Cards stay.
- Ready: run `node .github/skills/work-planner/scripts/card-review.mjs ready <slug> <PNN>` (add `--setup` before `Setup-Card Approval`) directly before the Checkpoint's commit. Exit 1 names each missing part: run that sweep or check, then run `ready` again. Present no Checkpoint before it prints `Checkpoint ready:`.
- Developer change: when the Developer changes a checked field (`Goal`, `Scenarios`, `Restores`, `Files`, `Patterns`, `Decisions`, `Public functions`, `Do not`) of any Card at a Checkpoint, check that Card once more before its acceptance cases are written or changed, with `report ... <SNN> --recheck`. Show each `Recheck: <SNN> - ` line in the discussion and in the brief. A finding gets no fix pass and no further check, and does not hold the Card. A change to `Tier` alone starts no recheck.
- Failed twice: a failed check or recheck gets one new dispatch. When that also fails, print `Card Check failed: <cause>`, present no Checkpoint, write no acceptance case, write no `Card Check` result, commit `plan.md` and the phase file when they changed, leave `Next` unchanged, and end with `Continue: run /work-planner <slug> in a fresh Conversation.` (in the `planner` agent, its own Continue line). Cards stay `planned`, acceptance cases from an earlier run stay on disk, and after a failed recheck the Cards already approved stay approved.
- Bounds: per Checkpoint 1 check, at most 1 fix pass, at most 1 recheck per Card the Developer changes, and 1 new dispatch per failed check or recheck. Ask nothing outside the Checkpoint and never dispatch `phase-lead`.

## Product Map

The `Product Map` says which `Product` owns a file. It is used only in a repository with two or more `Product`s. Only `/work-planner` adds a path to it. A created map covers every `Product`. The session never opens the map and works through `product-map.mjs`.

- Propose: run `node .github/skills/work-planner/scripts/product-map.mjs propose <slug> <PNN> [<add|remove|keep> <slug> <path>]...`. When it prints `Product Map: not used (1 Product)`, write no header line. Otherwise copy the `- **Product Map:**` line and its `No owner:` sub-bullets into the phase header. For a `No owner:` file that a `Product` owns, run `propose` again with `add`. Each run starts again from the file, so give every change you want.
- Show: the Checkpoint shows the header line, its sub-bullets, and a created map's `Entry:` lines. They get no question of their own.
- Rejected or changed: run `propose` again, then rewrite the header, then run `apply`. Leave out a rejected `add`. Give a rejected removal of a missing path `keep <slug> <path>`. Give a rejected entry of a created map `remove <slug> <path>`.
- Apply: on approval, run `node .github/skills/work-planner/scripts/product-map.mjs apply <slug> <PNN>` before the commit that holds the phase file. On exit 3 it prints `Product Map stopped:` with the reason and writes nothing.

## ADR Gate

Before finishing Plan or Revise, test each newly settled sequencing or architecture decision: hard to reverse, surprising without context, and a real trade-off among genuine alternatives. If all three hold, add it to `plan.md`'s `ADR candidates` (PLAN-FORMAT). Otherwise skip silently. A plan choice that reverses an `Accepted` ADR is always a candidate and names the ADR it supersedes.

Candidates go to the user at the next checkpoint (setup-card approval or phase review). If a Revise raises one and no phase review follows, ask the user before setting the affected card `ready`.

- Approved: load the `adr-writer` skill, write the ADR, and drop the candidate from `plan.md`.
- Rejected: the decision itself is rejected. Drop the candidate and revise the cards that relied on it before they are approved.

## Commits

Commit at every transition, without asking: an approval or a completed mode is the permission. Stage only the transition's paths, never `git add -A`. Every commit also carries the `.workflow/` files the transition changed (`plan.md`, the phase file, new ADRs), except that lock commits hold `plan.md` back for the follow-up commit. Messages follow [conventional-commit](../conventional-commit/SKILL.md)'s Message Rules, with the plan's slug as scope.

- Suite line check: before committing a phase file that the mode wrote, or whose suite line or `run` command it changed, in any mode, run `node .github/skills/pull-work/scripts/suite-line.mjs check <slug> <PNN>`. On exit 1, rewrite each line it names, using the `Corrected:` line when one is printed, and check again, at most 2 rewrites per line. A suite line that still prints `Suite line not splittable:` after its rewrites, or that no splittable line can replace while running the same tests, gets the marker `    - deferral: off - <reason>` on the line directly under it in the phase file; with no `Corrected:` line the marker may be added without a rewrite. A `run` command that still prints `Harness run line not usable:` stops the mode with its line, and nothing is committed.

| Transition | Paths besides `.workflow/` | Message |
|---|---|---|
| Plan, Revise, or tests ready for review | the tests awaiting review stay uncommitted | `docs(<slug>): plan PNN`, `docs(<slug>): revise SNN` |
| Phase Review approved | the reviewed cards' `Acceptance tests` (without `plan.md`) | `test(<slug>): lock PNN acceptance tests` |
| then | none; `plan.md` records that commit as `Tests locked` | `docs(<slug>): start PNN` |
| Phase Review approved (small lane) | the reviewed cards' `Acceptance tests`; there is no lock | `test(<slug>): add PNN acceptance tests` |
| existing files formatted before a Dispatch (made by focused-lint.mjs) | the formatted files only, with no .workflow/ file | `style(<slug>): format files for SNN` |
| setup Card built | the card's `Files` | `build(<slug>): <slice name>` |
| setup Card blocked | none | `docs(<slug>): block SNN` |
| Reconcile | none | `docs(<slug>): reconcile spec` |
| Cross-plan baseline halt | none | `docs(<slug>): hold PNN on cross-plan failure` |
| Carry-forward cleared (partial or resume Plan) | none | `docs(<slug>): clear carry-forward` |
| Carry-forward all clear | none | `docs(<slug>): close plan` |
| Defect | none | `docs(<slug>): plan fix PNN` |

Moving the lock takes two commits because a commit cannot record its own hash.

Clean handoff: every stop leaves `git status --porcelain` empty, except the tests awaiting approval at Phase Review, acceptance cases from an earlier run when a `Card Check` failed twice, or while a stop leaves an unresolved `main` merge conflict in progress (R134). A nested Git repository named by a `Left in place:` line is also excepted (R99).

## Exit

Write only when every card you touched is dispatch-ready or its gap is a question you are asking. Otherwise ask the next blocking question and do not write.

Return a brief: status changes, cards added or revised, tests written, tiers awaiting confirmation, ADR candidates awaiting approval, ADRs written, commits made, and the `Next` line. The artifacts are durable; the brief is disposable. When `Next` is executable, end the brief with this line, with the plan's slug in place of `<slug>`:

Continue: run /pull-work <slug> in a fresh Conversation.
