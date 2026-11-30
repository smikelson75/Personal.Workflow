# Behavior Spec - Workflow Core

## Sources
- Sessions: `context-2026-11-21-1442.md` (builds on `context-2026-11-20-1124.md`), `context-2026-11-29-1756.md` (R92-R101; builds on `context-2026-11-21-1442.md`)
- Language: `.workflow/language.md`
- Companion specs: [workflow-check-spec.md](workflow-check-spec.md) holds R2, R11, and R18 from the same Session; [home-repo-workflow-spec.md](home-repo-workflow-spec.md) holds the Update Script and agent pins; [glossary-alignment-spec.md](glossary-alignment-spec.md) holds Glossary input contracts.

## Target Outcome
- once v1 is done, brain-storm -> behavior-spec -> `/work-planner` -> `/pull-work` reaches `done` with every stage starting from a clean working tree, stops only at Checkpoints, takes in spec changes and defect reports without hand edits, and reaches `done` only when every spec rule has a passing acceptance test in each capability it governs. Planning and execution run in separate Conversations, and Cards are coded by the cheapest Tier that can do them.

## Requirements

### R13 - planner commits and hands back
- Rules:
  - The `planner` agent runs work-planner's Plan mode only, including Setup-Card Approval when the Phase opens with setup Cards.
  - When `plan.md` and the active phase file are written, it commits them, with any ADR it wrote in the same run, as one commit `docs(<slug>): plan PNN`, staging by path only files it wrote.
  - It then ends its run by stating the `Next` line and, as its last line, `Continue: run /work-planner <slug> in the main session.` It never builds setup Cards, runs Phase Review, Dispatch, or any later mode, and never writes acceptance tests.
  - When `/work-planner` dispatched the planner, `/work-planner` continues from the committed `Next` in the same run without asking.
- Failure:
  - commit rejected (for example by a hook) -> the planner fixes the cause when it lies in its own message or files and retries; otherwise it stops and shows the rejection output. Written files stay on disk. It never bypasses hooks.
- Examples:
  - Given a clean tree and a spec with no plan, when the planner finishes Plan mode with `Next: phase review P01`, then HEAD is `docs(<slug>): plan P01` containing `plan.md` and `phase-01.md`, `git status --porcelain` is empty, no P01 acceptance test file exists, and the last line is `Continue: run /work-planner <slug> in the main session.`
  - Given the Developer approves setup Card S01 during the planner's run, when the planner finishes, then S01 is `ready`, `Next` names S01, and no product file changed.
  - Given a hook rejects the commit for a reason outside the planner's files, when the planner commits, then it stops, shows the hook output, and `plan.md` stays on disk uncommitted (failure).

### R14 - Traceability honors Known Failures
- Data: a `Known failures` entry in a phase header names one test as the harness reports it, and its owning phase `PNN`.
- Rules:
  - The Gate's traceability step passes when every scenario ID owned by the gated phase's cards has a test that ran and passed, and every failing test is a Known Failure listed in the gated phase with an owning phase later than it.
  - A Known Failure is excluded only from gates of phases before its owning phase; in its owning phase it counts like any other test.
  - A Known Failure never satisfies an owned scenario ID.
  - A listed Known Failure that passes does not fail traceability.
  - The suite step and the traceability step exclude the same tests.
- Failure:
  - an unlisted failing test -> traceability fails and names the test.
  - an owned scenario ID with no passing test -> traceability fails and names the ID.
  - either failure sets `Next: triage PNN` (existing Gate behavior).
- Examples:
  - Given P02 lists Known Failure `legacy import keeps BOM` owned by P04, and every P02 scenario passes, when the P02 gate runs traceability, then it passes.
  - Given the same P02 plus an unlisted failing test `[R3-02] duplicate ID errors`, when traceability runs, then it fails naming `[R3-02] duplicate ID errors` (failure).
  - Given P04 is gated and `legacy import keeps BOM` still fails, when traceability runs, then it fails naming that test (failure).

### R15 - Plan shows current truth after a phase completes
- Rules: in the commit that completes phase `PNN`, `plan.md`:
  - shows phase `PNN` as `completed` in the phase table
  - has no `PNN` slice table
  - has a gap to spec that lists exactly the requirement and threshold IDs not yet covered by completed phases, with a partial marker for partly covered IDs, and reads `none` when `Next: done`
  - has no `Review pending` line
  - has Current state lines (harness, suite baseline, in place) that describe the repository after the phase
- Examples:
  - Given P04 covers R11 and R12 and completes, when its completion commit is made, then `plan.md` names neither R11 nor R12 in the gap and has no `P04 slices` heading.
  - Given P02 covers `R2 (failure handling only)` and completes, then the gap still lists R2 with a partial marker.

### R16 - Every spec rule is tested in each capability it governs
- Data: a spec rule governs each capability it names or applies to: a Rule ID, command, skill, agent, product interface, or requirement. A rule that applies to a class (for example "every Rule except `structure`") governs each member the spec enumerates.
- Rules:
  - Planning derives at least one scenario per pair of spec rule and governed capability. The card that adds a capability owns the scenarios for every earlier spec rule that governs it.
  - A rule about how a skill or agent behaves is tested through stable markers in its text (commands, commit message templates, file paths, labels), never by matching sentences. A pair with no stable marker and no other black-box test is presented at Phase Review as not expressible and listed in the phase file; it is never dropped silently.
  - `Next: done` is set only when every pair has a passing scenario or an approved not-expressible entry; the plan's gap names any pair without one.
- Failure: a pair with neither a passing scenario nor an approved not-expressible entry -> the plan does not reach `done`.
- Examples:
  - Given workflow-check R3 exempts superseded Sessions from four Rules, when planned, then four scenarios exist, one per Rule, each with a superseded Session that would otherwise trigger that Rule and expecting no Finding from it.
  - Given a later phase adds `vocabulary/avoid-synonym` and workflow-check R1 limits superseded Sessions to `structure` and `chain/broken-link` Findings, when that phase is planned, then the card adding the Rule owns a scenario where a superseded Session uses an Avoid word and gets no warning.
  - Given one pair has no passing scenario, when the last planned phase completes, then `Next` is not `done` (failure).

### R17 - Mutation is unsupported without a mutation Language Add-on
- Rules:
  - A mutation Language Add-on is installed when `.github/skills/` contains a skill that supplies a mutation command for the repository's stack.
  - With none installed, Plan mode records `mutation: unsupported for <stack> - no mutation Language Add-on installed` in Current state and in each phase Gate's mutation line. The Gate skips mutation and treats it as passed. No question about mutation goes to the Developer.
  - With none installed, every `senior` and `main` Card carries `Review: required - no mutation gate`.
  - An add-on installed later takes effect at the next Plan mode.
- Examples:
  - Given a repository with no mutation Language Add-on, when the Plan runs to `done`, then `plan.md` records mutation unsupported, no Gate routes to triage for mutation, and no Developer question mentions mutation.
  - Given the same repository, when Phase Review presents a `senior` Card S02 and a `junior` Card S03 with no other Review criterion, then S02 carries `Review: required - no mutation gate` and S03 carries `Review: none`.

### R19 - brain-storm and behavior-spec commit their own output
- Rules:
  - When brain-storm finishes, it commits its Session file and, when changed, the Glossary, in one commit, without asking. A `draft` Session from an early exit is committed the same way.
  - When brain-storm stops on an error anchored at a prior Session (workflow-check R11), it still commits its own Session and Glossary, then reports.
  - When behavior-spec writes or updates specs, it commits every spec file it wrote in one commit, without asking. When it stops or redirects, it writes and commits nothing.
  - Each stage stages by path only files it wrote; other changes stay unstaged and unchanged. It never pushes.
  - Messages follow conventional-commit's Message Rules with type `docs`; behavior-spec uses the artifact slug as scope.
- Failure:
  - commit rejected -> same as R13: fix own cause and retry, otherwise stop and show the output; never bypass hooks; files stay on disk.
- Examples:
  - Given a clean tree, when brain-storm finishes a final Session, then HEAD holds the Session and `.workflow/language.md`, `git status --porcelain` is empty, and the next `/work-planner` passes Preflight.
  - Given the Developer ends brain-storm early, when it finishes, then the `Status: draft` Session is committed.
  - Given `src/app.js` is modified before behavior-spec starts, when it commits, then the commit holds only spec files and `src/app.js` stays modified and unstaged (failure).

### R20 - Spec changes route to planning
- Rules:
  - Each plan records the spec commit it last reconciled with (its reconcile point). Plan mode and every reconcile set it.
  - The spec changed when the spec file's content at HEAD differs from its content at the reconcile point. Uncommitted spec edits are not changes. A plan with no reconcile point counts as changed.
  - Preflight candidates (in both `/work-planner` and `/pull-work`) are: plans whose `Next` is not `done`, `done` plans whose spec changed, and specs with no plan. One candidate is selected directly; several mean one question listing them.
  - When the selected plan's spec changed, `/pull-work` redirects to `/work-planner` (R93). `/work-planner` runs Reconcile before any other mode: it maps changed rules to new or revised work, updates the gap, phases, and cards, records the new reconcile point, commits `docs(<slug>): reconcile spec`, and continues with the mode the new `Next` calls for.
  - A `done` plan gets a new phase `PNN+1` for the change; completed phases stay `completed`.
  - Mid-phase, the reconcile runs at the next Preflight of either command, before any Dispatch: unstarted cards are revised, and completed slices the change invalidates get fix or test-fix work.
  - A change that needs no new work moves only the reconcile point; `Next` is unchanged.
- Failure:
  - the plan's spec file is missing -> redirect to behavior-spec; plan unchanged.
  - a changed requirement has a blocking Open Decision -> redirect to behavior-spec (existing work-planner rule); plan unchanged.
- Examples:
  - Given the workflow-check plan at `Next: done` and its spec amended in a later commit, when `/pull-work workflow-check` runs, then it changes nothing and prints `Planning is due for workflow-check: the spec changed since the Plan last reconciled.`; when `/work-planner workflow-check` then runs, it plans the change and `Next` is no longer `done`.
  - Given a `done` plan whose reconcile point matches the spec at HEAD, when `/pull-work` or `/work-planner` runs, then it reports the plan complete and changes nothing.
  - Given a `done` plan with no reconcile point, when `/work-planner` runs, then it reconciles once and records a reconcile point.

### R21 - Defect reports through `/work-planner`
- Rules:
  - Form: `/work-planner [<slug>] bug: <description>`. The description is all text after `bug:`, trimmed, and must be non-empty.
  - Preflight (R94) runs first, including any spec reconcile.
  - Planning classifies the report: built behavior that breaks the spec -> fix work whose scenario reproduces the defect, failing before the fix; spec silent or wrong -> redirect to behavior-spec; new behavior -> redirect to brain-storm. A redirect leaves the plan unchanged.
  - Fix work goes into a new phase `PNN+1` for a `done` plan, otherwise into the active phase. Either way `Next` becomes `phase review PNN`, committed as `docs(<slug>): plan fix PNN`, and the same `/work-planner` run continues into the Phase Review Checkpoint, where the reproducing tests reach the Developer.
  - The Developer's description appears verbatim on the fix card.
- Failure:
  - empty description -> the usage line `/work-planner [<slug>] bug: <description>`; nothing changes; no question.
  - no plan exists for the slug, or none at all -> reported; nothing changes.
- Examples:
  - Given the `done` workflow-check plan, when `/work-planner bug: superseded Sessions get vocabulary warnings` runs, then a new phase holds a card whose scenario is a superseded Session using an Avoid word with no warning expected, HEAD is `docs(workflow-check): plan fix P05`, and the next message is the P05 Phase Review Checkpoint, with no hand edits.
  - Given `/work-planner bug:` with nothing after it, when run, then the usage line is shown and the plan is unchanged (failure).
  - Given `/work-planner bug: add CSV export`, when classified as new behavior, then it redirects to brain-storm and the plan is unchanged.

### R22 - User-interaction rules travel with the Workflow Core
- Rules:
  - One file under `.github/` holds the user-interaction rules:
    - give context with each question: where the work stands, why the answer matters, and options with tradeoffs plus a recommendation when the answer space is known
    - ask one question at a time in plain language, defining unfamiliar terms
    - keep a conversational, unrushed pace: discuss when the Developer is unsure or pushes back, and confirm brief answers before treating them as settled
    - token savings never come from shortening what the Developer reads
  - Every skill and agent under `.github/` that asks the Developer a question refers to that file: brain-storm, behavior-spec, work-planner, pull-work, adr-writer, conventional-commit, and the `planner` agent. Only the `onboard-project` and `agents-md` skills (and their reference files) may name `AGENTS.md`, because they assess or write a Project Repo's own `AGENTS.md`; no other file under `.github/` refers to it.
  - No Workflow Core skill or agent requires `AGENTS.md` to exist in order to run. `agents-md` creates one when absent; `onboard-project` reports it missing as a finding.
  - `junior-engineer`, `senior-engineer`, `test-author`, `test-reviewer`, and `repo-scout` never ask the Developer; they stop and report to their caller.
  - Skill-specific question formats (brain-storm's question format, behavior-spec's Conversation) add to the rules and never contradict them. A Checkpoint (R23) counts as one question.
- Examples:
  - Given `.github/` copied into a repository without `AGENTS.md`, when its files are searched for `AGENTS.md`, then every matching file is under `.github/skills/onboard-project/` or `.github/skills/agents-md/`, and each asking skill and agent names the rules file.
  - Given a repository without `AGENTS.md`, when `/agents-md` runs, then it creates one and does not stop for its absence; when `/brain-storm` runs there, it proceeds with no mention of `AGENTS.md` (failure boundary: no other skill is blocked).
  - Given a new reference to `AGENTS.md` in `.github/skills/pull-work/SKILL.md`, when files are searched, then the match is outside the two named skills and the rule is violated.

### R23 - A Checkpoint is one bundled question
- Rules:
  - Checkpoints are: Setup-Card Approval in Plan mode, Phase Review, and an ADR candidate raised by Revise when no Phase Review follows. All three run in `/work-planner` (or Setup-Card Approval in the `planner` agent). Phase completion is a planned `/pull-work` stop with a brief and no question.
  - A Checkpoint presents every item at once, each with a label (card ID such as `S03`, ADR candidate such as `A1`, not-expressible scenario by its scenario ID), then asks one question: approve all, or name items.
  - Approve all -> every item is approved and the run continues with no further question.
  - Naming items -> unnamed items are approved; named items are discussed one at a time in the order named, following R22. Each ends approved, changed and approved, or rejected. After the last one, the Checkpoint completes without asking the bundle again.
  - A change agreed for a named item that alters another item's tests or Decisions adds that item to the discussion.
- Examples:
  - Given a Phase Review with S01-S04 and A1, when the Developer answers "approve", then exactly one question was asked and S01-S04 are `ready`.
  - Given the same Checkpoint, when the Developer answers "S03", then S01, S02, S04, and A1 are approved and the next message is one question about S03 only.
  - Given the answer "A1 and S02", then A1 is discussed first, then S02, one question at a time.

### R92 - `/work-planner` plans, `/pull-work` executes
- Rules:
  - `/work-planner` runs every planning mode and Checkpoint: Plan, Setup-Card Approval, setup Card builds (R96), Phase Review, Revise, Reconcile, and Defect. `/pull-work` runs only Dispatch, Fixture Repair, Gate, Review, and Triage, and never loads `work-planner`.
  - `Next` is executable when it is `fixture repair SNN`, or `PNN S..` naming only Cards that are not `setup` Cards.
  - `/work-planner` runs modes back to back (for example Plan, then setup builds, then Phase Review) until `Next` is executable, `done`, or a stop in pull-work's Escalate Only list. It never dispatches a `build`, `fix`, `verify`, or `test-fix` Card, and never runs Fixture Repair, Gate, Review, or Triage.
  - When `Next` becomes executable, `/work-planner` commits, gives its brief, and ends with the line `Continue: run /pull-work <slug> in a fresh Conversation.`
  - Invoked with no planning due (`Next` executable, or `running ...`, `gate PNN`, `review PNN`, `triage PNN`) and an unchanged spec, `/work-planner` changes nothing and prints `Nothing to plan for <slug>: Next: <Next line>.` followed by the `/pull-work` Continue line. With `Next: done` and an unchanged spec, it reports the plan complete and changes nothing.
  - When Review, Triage, or a Dispatch stop sets `Next` to `phase review PNN` or `blocked SNN`, `/pull-work` commits and stops with `Continue: run /work-planner <slug> in a fresh Conversation.`
  - When `/pull-work` completes a Phase with `Next: plan PNN+1`, its brief ends with the same `/work-planner` Continue line; in the Home layout the skill-review line (skill-review R66) follows it and stays last. At `Next: done` it reports the plan complete and prints no Continue line.
- Examples:
  - Given a `standard`-lane spec with no plan, when `/work-planner calc` runs and the Developer approves Phase Review, then HEAD is the `docs(calc): start P01` commit, `Next` is `P01 S01` (or the first ready Cards), `git status --porcelain` is empty, no `build` Card's `Files` changed, and the last line is `Continue: run /pull-work calc in a fresh Conversation.`
  - Given `Next: P02 S03`, when `/work-planner calc` runs, then nothing changes and it prints `Nothing to plan for calc: Next: P02 S03.` and `Continue: run /pull-work calc in a fresh Conversation.`
  - Given P02 completes in the Home layout with `Next: plan P03`, when `/pull-work` stops, then its last two lines are `Continue: run /work-planner calc in a fresh Conversation.` and `Next: run /skill-review to review this Phase's Conversations.`
  - Given Triage adds a `build` Card and sets `Next: phase review P02`, when `/pull-work` stops, then HEAD holds the Triage commit, the tree is clean, and the last line is the `/work-planner` Continue line.

### R93 - `/pull-work` redirects due planning in one turn
- Rules:
  - Planning is due in `/pull-work` when: the arguments contain `bug:`; the selected candidate is a spec with no plan; `reconcile-check` reports the selected plan's spec `changed`; `Next` is `plan PNN`, `phase review PNN`, or `blocked SNN`; or `Next` names a `setup` Card that is not `completed`.
  - Preflight order: argument parsing, Glossary check (glossary-alignment R33), `bug:` redirect, plan selection, the other planning-due checks, then the clean-tree check. A planning-due redirect therefore happens whatever the working tree holds; `/work-planner` applies its own Preflight.
  - Planning due -> in the same turn, with no question, no file change, no commit, and no subagent dispatch, `/pull-work` prints exactly:
    - `Planning is due for <slug>: <reason>.`
    - `Continue: run /work-planner <slug> in a fresh Conversation.`
  - `<reason>` is one of: `Next: plan PNN`, `Next: phase review PNN`, `Next: blocked SNN`, `setup Card SNN is not built`, `the spec has no Plan`, `the spec changed since the Plan last reconciled`.
  - A `bug:` argument redirects before plan selection and prints `Planning is due: defect report.` and `Continue: run /work-planner <slug> bug: <description> in a fresh Conversation.`, with the slug only when one was given and the description verbatim. An empty description prints the usage line `/work-planner [<slug>] bug: <description>` instead.
  - The plan-selection question (several candidates, no slug) is the only question a planning-due `/pull-work` may ask, and it precedes the redirect.
- Failure: a planning-due `/pull-work` leaves HEAD, the working tree, `plan.md`, and every phase file unchanged.
- Examples:
  - Given `Next: phase review P03` and P03's acceptance tests awaiting approval uncommitted, when `/pull-work calc` runs, then it prints `Planning is due for calc: Next: phase review P03.` and `Continue: run /work-planner calc in a fresh Conversation.`, and `git status --porcelain` lists the same files as before.
  - Given `/pull-work calc bug: total ignores negatives`, when run, then it prints `Planning is due: defect report.` and `Continue: run /work-planner calc bug: total ignores negatives in a fresh Conversation.`, and nothing changes.
  - Given `/pull-work bug:` with nothing after it, when run, then it prints `/work-planner [<slug>] bug: <description>` and nothing changes (failure).
  - Given a spec `report-spec.md` with no plan and no other candidate, when `/pull-work` runs, then it prints `Planning is due for report: the spec has no Plan.` and dispatches nothing.

### R94 - `/work-planner` entry points and Preflight
- Rules:
  - Accepted arguments: none, `<slug>`, or `[<slug>] bug: <description>`. A slug matches `[a-z0-9][a-z0-9-]*`; the description is the trimmed text after `bug:` and is non-empty.
  - Any other argument text (for example `plan v1`, `S03 stopped: timeout`), an invalid slug, or an empty description prints the usage line `/work-planner [<slug>] bug: <description>` and stops with no question and no change.
  - Preflight runs first, in this order, before any mode:
    1. argument parsing (above)
    2. Glossary check: with `.workflow/language.md` missing, it prints `Missing required Glossary at .workflow/language.md. Run /brain-storm to establish it before continuing with /work-planner.` and changes nothing
    3. plan selection over the R20 candidates (slug, the only candidate, or one question listing each with its `Next`); no candidate and no spec redirects to brain-storm
    4. clean-tree check: `git status --porcelain` may list only, at `Next: phase review PNN`, the active phase's acceptance tests awaiting approval (Phase Review resumes by presenting their existing diff), or the `Files` of a `setup` Card interrupted mid-build (the build resumes, R96). Anything else stops, lists the files grouped by folder, recommends `/conventional-commit` or `git stash`, and changes nothing
    5. `reconcile-check`; on `changed`, Reconcile (R20) runs before any other mode
  - Due mode after Preflight: `bug:` -> Defect (R21); no plan or `Next: plan PNN` -> Plan; `Next` naming an unbuilt `setup` Card -> setup builds (R96); `Next: phase review PNN` -> Phase Review; `Next: blocked SNN` -> Revise; otherwise R92's nothing-to-plan output.
  - The shared argument parser prints JSON `{"slug": ..., "bug": ...}` and exits 0 on valid input; on invalid input it prints one usage line on stderr and exits 2. The usage line names the command that invoked it: `/work-planner [<slug>] bug: <description>` for `/work-planner`; for `/pull-work`, `/pull-work [<slug>]` for an invalid slug or text and `/work-planner [<slug>] bug: <description>` for an empty `bug:` description (R93).
- Failure:
  - invalid arguments -> usage line; nothing changes; no question.
  - missing Glossary -> redirect to `/brain-storm`; nothing changes; no subagent dispatched.
  - unexpected working-tree changes -> stop as above; nothing committed, stashed, or discarded.
- Examples:
  - Given `/work-planner plan v1`, when run, then it prints `/work-planner [<slug>] bug: <description>` and nothing changes (failure).
  - Given no `.workflow/language.md`, when `/work-planner calc` runs, then it prints the Glossary message naming `/work-planner` and dispatches nothing (failure).
  - Given `Next: blocked S04` and a clean tree, when `/work-planner calc` runs, then Revise runs for S04 after Preflight.
  - Given the shared parser invoked for `/work-planner` with `calc bug:   `, when it runs, then it exits 2 and stderr is `/work-planner [<slug>] bug: <description>` (failure).

### R95 - Every lane uses two Conversations
- Rules:
  - `small` and `standard` lanes both plan in `/work-planner` and execute in `/pull-work`; no lane runs Dispatch, Fixture Repair, Gate, Review, or Triage in the `/work-planner` Conversation.
  - `small` lane: on Phase Review approval, `/work-planner` commits the approved acceptance tests with `plan.md` and the phase file in one commit `test(<slug>): add PNN acceptance tests` (the lane has no `Tests locked` reference), sets `Next` executable, and stops with the `/pull-work` Continue line.
- Examples:
  - Given a `small`-lane spec, when `/work-planner calc` runs and the Developer approves Phase Review for S01-S02, then HEAD is `test(calc): add P01 acceptance tests`, `git status --porcelain` is empty, no S01 or S02 `Files` changed, and the last line is `Continue: run /pull-work calc in a fresh Conversation.`

### R96 - `/work-planner` builds setup Cards through `senior-engineer`
- Rules:
  - After Setup-Card Approval, or when `/work-planner` finds approved `setup` Cards not yet `completed`, it builds each in Card order, one at a time, by dispatching the Card verbatim with its materialized `Done when` command to `senior-engineer`. The `/work-planner` session never edits a setup Card's `Files` itself.
  - A build passes when the materialized `Done when` command exits 0, every changed path is in the Card's `Files`, and no Oracle path changed. It is then `completed` and committed as `build(<slug>): <slice name>` holding the Card's `Files`, `plan.md`, and the phase file.
  - A stop is: `senior-engineer` reports it cannot finish, `Done when` fails, or a path outside `Files` or an Oracle path changed. On a stop, every uncommitted change the build made (inside and outside `Files`) is reverted to HEAD.
  - First stop on a Card in a run: `/work-planner` tightens the Card (pins the Decisions or `Do not` lines the stop showed missing) and dispatches it once more.
  - Second stop on that Card in the same run, or a first stop caused outside the repository (a missing tool, network, credential, or permission): the Card is `blocked` with a diagnosis on the Card, `Next: blocked SNN`, a `docs(<slug>)` commit holds `plan.md` and the phase file, and `/work-planner` stops with a brief naming the cause and what the Developer must do, ending with `Continue: run /work-planner <slug> in a fresh Conversation.` No question is asked.
  - When every setup Card is `completed`, the same run continues into Phase Review.
  - A later `/work-planner` run at `Next: blocked SNN` runs Revise; the setup Card again gets at most one retry in that run.
- Failure: after a blocking stop, every product file and Oracle path equals HEAD before the build, and the tree is clean.
- Examples:
  - Given approved setup Card S01 whose first build passes, when `/work-planner` continues, then HEAD holds `build(calc): <S01 slice name>` and the next message is the Phase Review Checkpoint.
  - Given S01 stops twice in one run, when `/work-planner` stops, then S01 is `blocked` with a diagnosis, `Next: blocked S01`, S01's `Files` equal their pre-build content, `git status --porcelain` is empty, and no third dispatch happened (failure).
  - Given S01's first stop reports `dotnet` is not installed, when `/work-planner` stops, then no retry happened and the brief names the missing tool (failure).

### R97 - Three Tiers
- Rules:
  - Every Card has one `Tier`: `junior`, `senior`, or `main` (Glossary). Phase Review presents each Card's proposed Tier with a one-line reason, and the Developer confirms it there.
  - `junior` (implemented by `junior-engineer`): the default; the Card follows an existing pattern and its Decisions pin everything.
  - `senior` (implemented by `senior-engineer`): Cards that create structure later Cards build on or need judgment the Card cannot pin, every `setup` Card, and `junior` Cards escalated after a stop (R99).
  - `main` (implemented inline by the `/pull-work` session): every non-setup Card of a `small`-lane plan, and in the `standard` lane only a `fix` Card whose planned change is one line in one product file. Planning proposes `main` for no other Card.
  - `/pull-work` dispatches no engineer agent for a `main` Card, and never implements a `junior` or `senior` Card inline.
  - A Card that carries the former Tier value `delegate` is dispatched as `junior`.
  - The Glossary and the phase format define all three values.
- Examples:
  - Given a `small`-lane P01 with S01 and S02, when `/pull-work` runs P01, then both are implemented inline and no `junior-engineer` or `senior-engineer` dispatch occurs.
  - Given a `standard`-lane `fix` Card S07 changing one line of `src/total.js`, when Phase Review presents it, then `main` may be proposed; given a 30-line `build` Card in the same phase, `main` is never proposed (failure).
  - Given an in-progress phase with a `Tier: delegate` Card S04, when `/pull-work` dispatches it, then `junior-engineer` receives it and no phase file is edited.

### R98 - `senior-engineer` boundaries and post-Dispatch guards
- Rules:
  - `senior-engineer` may choose internal structure inside the Card's `Files` that the Decisions leave unpinned, and obeys every Decision.
  - It never edits a path outside `Files`, a locked acceptance test or other Oracle path, a public interface or persisted format, or anything a `Do not` line forbids, and never asks the Developer. When the Card cannot be done within these limits it stops and reports to its caller.
  - After every `junior` and `senior` Card returns, `/pull-work` runs the materialized `Done when` command (exit 0 with the expected test count), `git diff --exit-code <Tests locked> -- <Oracle>`, and `fixture-leak`; a `fixture-leak` exit 1 sets the Card's `Review` to `required - test literal in product code` and the slice still completes. A `main` Card gets the `Done when` and Oracle checks.
  - Any failed check is a stop handled by R99.
  - `junior-engineer` and `senior-engineer` are closed-world: they read the Card, not the Glossary (glossary-alignment R34).
- Examples:
  - Given `senior-engineer` edits `src/registry.js` outside S05's `Files`, when it returns, then the edit is reverted and S05 follows R99's stop path (failure).
  - Given a `senior` Card whose product code contains a fixture literal, when `fixture-leak` exits 1, then the Card's `Review` is `required - test literal in product code` and it completes.

### R99 - Escalation ladder in `/pull-work`
- Rules:
  - A stop on a `junior` Card (agent stop, failed check, or out-of-scope edit): every uncommitted change of that Card is reverted to HEAD, and the Card is dispatched once to `senior-engineer` with `junior-engineer`'s stop report. Its `Tier` line is unchanged; the brief names the escalation. A pass completes the slice normally.
  - A stop on a `senior` Card, or on an escalated Card's `senior-engineer` dispatch, starts a read-only once-over in the `/pull-work` session: it reads the Card, stop reports, and diff, and edits no product file. It reverts every uncommitted change of that Card to HEAD, records a diagnosis on the Card, sets the Card `blocked` and `Next: blocked SNN`, commits `plan.md` and the phase file, and stops with `Continue: run /work-planner <slug> in a fresh Conversation.`
  - A stop on a `main` Card reverts that Card's uncommitted changes and follows the same blocked path, with no agent dispatch.
  - When the cause is outside the repository (a missing tool, network, credential, or permission) or is an Escalate Only item, the stop's brief names the cause and what the Developer must do; an Escalate Only item asks its one question. The Card still ends `blocked` with the tree clean.
  - No Card is dispatched more than twice in one `/pull-work` run, and the `/pull-work` session never implements a `junior` or `senior` Card's code.
  - A stop on one Card never reverts another Card's `Files`.
- Failure: after a blocking stop, the Card's `Files` and every Oracle path equal HEAD before its Dispatch, and `git status --porcelain` is empty.
- Examples:
  - Given `junior-engineer` stops on S03, when `senior-engineer` then passes S03, then HEAD is `feat(calc): <S03 slice name>` and S03 is `completed`.
  - Given `senior-engineer` also stops on S03, when `/pull-work` stops, then S03 is `blocked` with a diagnosis, `Next: blocked S03`, `src/` equals its content before S03's Dispatch, the tree is clean, and the last line is `Continue: run /work-planner calc in a fresh Conversation.` (failure).
  - Given `senior-engineer` stops on S05 because `npm` cannot reach the registry, when `/pull-work` stops, then the brief names the network failure and S05 is `blocked` (failure).

### R100 - Live docs and suites match the split
- Rules:
  - Live docs are `.github/**`, `language-addons/**`, root `README.md`, `docs/walkthrough-*.md`, and `.workflow/language.md`. Sessions, completed phase files, `docs/research/`, and acceptance suites are not live docs.
  - In live docs, the whole word `coder` occurs 0 times, and `delegate` occurs as a Tier value (backticked, or after `Tier:`) only on a line that also names `junior` (R97's former-value statement).
  - `.github/agents/` has `junior-engineer.agent.md` and `senior-engineer.agent.md` and no `coder.agent.md`; `.github/agents/README.md` lists both with their Tier and job.
  - The phase format's Tier line lists `junior`, `senior`, and `main`.
  - `pull-work` names `/work-planner` as the next command for planning and never instructs loading `work-planner`; `work-planner` names `/pull-work` as the next command once `Next` is executable.
  - Locked scenarios whose expectation names `coder`, `delegate`, `/pull-work [<slug>] bug: <description>`, or `pull-work` loading `work-planner` are rewritten through `test-fix` Cards with `Scope: assertion` approved at Phase Review; scenario IDs stay.
  - The full acceptance suite passes.
- Examples:
  - Given `docs/walkthrough-node.md` still says `the coder agent`, when live docs are searched, then R100 fails (failure).
  - Given `.github/skills/work-planner/SKILL.md` says "it delegates bulk reading", when searched, then it passes (`delegate` is not a Tier value there).

### R101 - Seamless transition
- Rules:
  - Plans and phase files written before this change run with zero manual edits: planning `Next` values continue through `/work-planner`, execution `Next` values through `/pull-work`, `Tier: delegate` Cards run as `junior` (R97), and an approved `main` Card runs inline whatever its lane.
  - Running the Update Script from a source with this change installs `junior-engineer.agent.md` and `senior-engineer.agent.md` into the Home Repo, deletes the installed `coder.agent.md`, and counts it among `removed` on the `Files:` line (home-repo-workflow R36). A rerun from the same source reports 0 installed and 0 removed.
  - `junior-engineer` and `senior-engineer` can be dispatched by name in Copilot CLI and Claude Code, in the copy layout and the Home layout (home-repo-workflow R43). Their pins use existing model tiers only: `junior-engineer` the Cheap tier (Claude Code `haiku` in the Home layout), `senior-engineer` the Mid tier (Claude Code `sonnet`).
  - In the copy layout, a leftover `coder.agent.md` is never dispatched by any Workflow Core skill.
- Examples:
  - Given a plan at `Next: plan P10` written before this change, when `/pull-work` runs, then it prints the planning-due redirect; when `/work-planner` runs, P10 is planned with the new Tiers and no earlier phase file is edited.
  - Given a Home Repo installed from a source that shipped `coder.agent.md`, when the Update Script runs from a source with this change, then `.claude/agents/coder.agent.md` is absent, both new agent files exist, and the `Files:` line counts at least 1 removed.
  - Given Claude Code in the Home layout, when `/pull-work` dispatches a `senior` Card, then `/tasks` shows `senior-engineer` on Sonnet.

## Quality Thresholds
- Clean handoff -> given a clean tree at its start, `git status --porcelain` is empty when brain-storm, behavior-spec, the `planner` agent, `/work-planner`, or `/pull-work` stops, except while `/work-planner`'s Phase Review Checkpoint waits with acceptance tests awaiting approval.
- Checkpoint cost -> a Checkpoint where the Developer names no items costs exactly 1 Developer question.
- Redirect cost -> a planning-due `/pull-work` with a slug, or with one candidate, ends in 1 turn with 0 questions, 0 commits, and 0 subagent dispatches.
- No cold start on small work -> a `small`-lane Phase and a `standard`-lane one-line `main` fix are executed with 0 `junior-engineer` or `senior-engineer` dispatches.
- Context zone (observational, not a Gate) -> on a `standard`-lane Phase of up to 9 Slices, each `/work-planner` and `/pull-work` Conversation peaks at 130K context tokens or fewer, read from the Phase's Conversation Logs.

## External Constraints
- Session and Glossary formats - owner: brain-storm.
- Plan and phase formats - owner: work-planner.
- Commit Message Rules - owner: conventional-commit skill.
- The workflow runs in a git repository; commits are the handoff between stages and between Conversations - Preflight and Commits of both commands.
- The Workflow Core is copied into target repositories without `AGENTS.md` and must not depend on it - session constraint; `onboard-project` and `agents-md` may name it per R22 but still run without it.
- No user steps beyond existing Checkpoints - session constraint; the `/work-planner` -> `/pull-work` hand-off is a command, not a Checkpoint.
- Full parity across Copilot CLI and Claude Code in the copy and Home layouts (`WORKFLOW_HOME`) - `context-2026-11-29-1756.md`.
- Only existing model tiers (Strongest, Mid, Cheap) - `context-2026-11-29-1756.md`.
- Zero manual edits on in-flight Plans (`plan.md` and completed `phase-NN.md` files) - `context-2026-11-29-1756.md`.
- The Update Script mirrors installed files, deleting ones the source no longer ships - home-repo-workflow R36.
- Language Add-ons (their mutation protocol and trace scripts) are out of scope - session scope.

## Product Interfaces
- `/brain-storm <idea>`, `/behavior-spec [<slug>]`, `/work-planner [<slug>] [bug: <description>]`, and `/pull-work [<slug>]` (a `bug:` argument is redirected, R93): the commands the Developer runs; behavior as specified above.
- The `planner`, `junior-engineer`, and `senior-engineer` agents: dispatchable by name in both Harnesses and layouts.

## Left To Planning
- Location and name of the user-interaction rules file, and how skills refer to it.
- How the plan records its reconcile point, and how the spec comparison runs.
- How Known Failures reach the traceability command.
- How mutation Language Add-on detection works.
- How acceptance tests observe skill and agent text (R16's stable markers; the companion spec's R18 shows the reword-tolerance standard).
- Card kinds used for reconcile and defect-fix work.
- Commit subject wording within the Message Rules, beyond the subjects pinned above.
- Whether the shared Preflight scripts stay under `pull-work/scripts/` or move to a shared folder, as long as both commands resolve them in both layouts (home-repo-workflow R42).
- How the shared argument parser learns which command invoked it.
- Where on a Card the diagnosis is recorded and how a setup Card is tightened.
- The `junior-engineer` and `senior-engineer` instruction text, Copilot model lists, and effort values within their tiers.
- Whether `senior` Cards with disjoint `Files` run in parallel.

## Assumptions
- R96, R99: on a `senior-engineer` stop, every uncommitted change the Card made, inside its `Files` too, is reverted to HEAD; the diagnosis records what was tried - Developer's answer to Q1 (keeps HEAD green and the tree clean; Preflight guarantees no Developer work is present).
- R99: a `junior-engineer` stop also reverts the Card's changes before `senior-engineer` starts - same reasoning as Q1; the senior starts from a known state with the junior's stop report.
- R99: a `main` Card stop goes straight to `blocked` with no agent escalation - the session's ladder starts at `junior`; `main` Cards are one-line fixes or `small`-lane work where a blocked Revise is cheaper than an agent cold start.
- R93: the planning-due redirect runs before the clean-tree check - `/work-planner` has its own Preflight, and Phase Review's uncommitted tests would otherwise block the redirect.
- R93: a `bug:` argument redirects before plan selection, and an empty description prints the `/work-planner` usage - `/work-planner` selects the plan itself; the usage line tells the Developer the command that accepts defects.
- R93, R92: exact output lines `Planning is due ...`, `Continue: run ...`, and `Nothing to plan ...` - the session pins "prints the `/work-planner` command" but not wording; a fixed `Continue:` prefix gives tests a stable marker and does not collide with skill-review R66's `Next:` line.
- R92, R93: a `Next` naming an unbuilt `setup` Card counts as planning due - R96 makes setup builds planner-run, so `/pull-work` must not dispatch them.
- R92: `/work-planner` with nothing to plan changes nothing and points to `/pull-work` - mirrors R93 so a wrong command never Stalls.
- R94: free-text arguments such as `plan v1` are rejected with the usage line - R94 accepts only `[<slug>]` and `bug:`; the due mode comes from `Next`.
- R94: the Glossary message names `/work-planner` when `/work-planner` runs it - the existing message (glossary-alignment R33) names the command being continued.
- R95: the `small` lane commits its approved tests as `test(<slug>): add PNN acceptance tests` - the lane has no lock, and the two-Conversation split needs a clean tree before `/pull-work`.
- R96: the one-retry cap is per Card per `/work-planner` run; an external cause gets no retry - tightening a Card cannot fix a missing tool.
- R97: a `standard`-lane `main` Card must be a `fix` Card changing one line in one product file - calibrates "rare tiny 1-line `standard` fixes".
- R97, R101: `Tier: delegate` runs as `junior`, and an approved `main` Card runs inline in any lane - zero manual edits on in-flight phase files; R97's `main` limits bind planning, not execution of approved Cards.
- R98: `fixture-leak` runs on `junior` and `senior` Cards but not `main` - the session names "both tiers"; `main` Cards were never checked.
- R98: `junior-engineer` and `senior-engineer` stay closed-world - the `coder` contract (glossary-alignment R34) carries over; names reach them through Decisions.
- R100: `delegate` is allowed only on a line naming `junior`, and plain English "delegates" is not a Tier value - R97 needs the former-value statement, and `work-planner` uses the verb today.
- R101: `junior-engineer` on the Cheap tier and `senior-engineer` on the Mid tier, calibrated against `coder` (`Claude Haiku 5.5`) and `test-author`/`code-review` (`Claude Sonnet 5.5`) - the session's tier names.
- Context zone threshold: 130K tokens on Phases up to 9 Slices - the session's ~100K-130K zone, calibrated against P09 (`/pull-work` alone 161K-183K); observational because the session parks telemetry.
- R13: the planner never builds setup Cards and hands back to `/work-planner` - R96 puts setup builds in `/work-planner`, and a nested agent dispatch is not available in every Harness.
- R16: rules about skill or agent behavior are tested only through stable markers, and a pair without one is approved at Phase Review as not expressible - sentence matching breaks on rewording (R18), and running agents in tests spends tokens.
- R16: a class rule governs each enumerated member, and the card adding a capability owns scenarios for earlier rules governing it - the Session's aim is that every rule is tested wherever it applies, not only in its first card.
- R20: a plan with no reconcile point counts as changed - lets an existing `done` plan take in later amendments.
- R20: mid-phase changes reconcile at the next Preflight, not at phase end - building to a stale spec is the trust gap the Session targets.
- R20: only committed spec content counts; a change needing no work moves only the reconcile point - R19 commits every spec change, and dirty trees already stop Preflight.
- R21: entry moved from `/pull-work bug:` to `/work-planner [<slug>] bug: <description>` - `context-2026-11-29-1756.md` rejected keeping `/pull-work bug:` (R92-R94); R21's classification and placement are unchanged.
- R19: an early-exit draft Session is committed - it is the resume point and an uncommitted draft Stalls the next stage.
- R19: brain-storm commits its own output even when stopping on a prior-Session error - its own files are error-free, and leaving them uncommitted adds a Stall.
- R13, R19: stage only own files, never push, never bypass hooks, fix and retry own rejections - conventional-commit's rules for workflow commits.
- R21: a `done` plan gets a new phase; fix tests go through Phase Review - keeps completed phases as current truth (R15) and uses an existing Checkpoint.
- R21: an empty description shows a usage line rather than asking - nothing changes and the fix is one retyped command.
- R23: naming items approves the unnamed ones - "approve it all or name items" implies it, and avoids a second bundled question.
- R23: the Checkpoint list and phase completion as a question-free stop - taken from work-planner's existing checkpoints.
- R22: rules content is AGENTS.md's User Interaction section; subagents never ask - the rules being moved; subagents already stop and report.
- R22: the `AGENTS.md` ban is narrowed to an allow-list of `onboard-project` and `agents-md` - their purpose is the Project Repo's `AGENTS.md`, and skill discovery locations are imposed by the Harnesses.
- R17: an installed add-on whose tool cannot run is left to Plan mode - Language Add-ons are out of scope.
- R14: a Known Failure is excluded only before its owning phase; a passing one does not fail - "owning later phase" in the Glossary; debt fixed incidentally is not a defect.
- R14: applies to the Workflow Core's Gate and trace script; Language Add-on trace scripts are out of scope - Session scope.
- R15: partial coverage stays in the gap with a marker, and the gap reads `none` at `done` - matches PLAN-FORMAT's `R2 partial` example.
