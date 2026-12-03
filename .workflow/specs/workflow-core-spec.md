# Behavior Spec - Workflow Core

## Sources
- Sessions: `context-2026-11-21-1442.md` (builds on `context-2026-11-20-1124.md`), `context-2026-11-29-1756.md` (R92-R101; builds on `context-2026-11-21-1442.md`), `context-2026-12-02-2019.md` (R15 amend, R115-R122; builds on `context-2026-11-29-1756.md`)
- Language: `.workflow/language.md`
- Companion specs: [workflow-check-spec.md](workflow-check-spec.md) holds R2, R11, and R18 from the same Session; [home-repo-workflow-spec.md](home-repo-workflow-spec.md) holds the Update Script and agent pins; [glossary-alignment-spec.md](glossary-alignment-spec.md) holds Glossary input contracts.

## Target Outcome
- once v1 is done, brain-storm -> behavior-spec -> `/work-planner` -> `/pull-work` reaches `done` with every stage starting from a clean working tree, stops only at Checkpoints, takes in spec changes and defect reports without hand edits, stops preventable upstream leaks before they reach `## Carry-forward`, verifies every `code-review` finding via a concrete failing input and 3-step proof ladder, and reaches `done` only when every spec rule has a passing acceptance test in each capability it governs and `## Carry-forward` is empty (with `work-planner` as its sole clearer). Planning and execution run in separate Conversations, and Cards are coded by the cheapest Tier that can do them.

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
  - permits `Next: done` only when every spec ID and every rule-by-capability pair (R16) is covered and `## Carry-forward` is empty (the section is omitted when empty)
- Failure:
  - `Next: done` with any uncovered spec ID, uncovered pair, or present `## Carry-forward` section -> rejected before the completion commit; `plan.md` is not committed as `done` until fixed.
- Examples:
  - Given P04 covers R11 and R12 and completes with no `## Carry-forward` section, when its completion commit is made, then `plan.md` names neither R11 nor R12 in the gap and has no `P04 slices` heading.
  - Given P02 covers `R2 (failure handling only)` and completes, then the gap still lists R2 with a partial marker.
  - Given the final Phase completes with `gap to spec: none` and a `## Carry-forward` section holding one closing hold, when `/pull-work` attempts to complete that Phase with `Next: done`, then completion is rejected naming the non-empty `## Carry-forward` section (failure).
  - Given the same final Phase with `Next: carry-forward` instead of `Next: done`, when `/pull-work` completes that Phase, then it passes.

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
  - `/work-planner` runs every planning mode and Checkpoint: Plan, Setup-Card Approval, setup Card builds (R96), Phase Review, Revise, Reconcile, Defect, and Carry-forward verification/closing (R119, R120). `/pull-work` runs only Dispatch, Fixture Repair, Gate, Review, and Triage, and never loads `work-planner`.
  - `Next` is executable when it is `fixture repair SNN`, or `PNN S..` naming only Cards that are not `setup` Cards.
  - `/work-planner` runs modes back to back (for example Plan, then setup builds, then Phase Review) until `Next` is executable, `done`, `carry-forward`, `carry-forward PNN`, or a stop in pull-work's Escalate Only list. It never dispatches a `build`, `fix`, `verify`, or `test-fix` Card, and never runs Fixture Repair, Gate, Review, or Triage.
  - When `Next` becomes executable, `/work-planner` commits, gives its brief, and ends with the line `Continue: run /pull-work <slug> in a fresh Conversation.`
  - Invoked with no planning due (`Next` executable, or `running ...`, `gate PNN`, `review PNN`, `triage PNN`) and an unchanged spec, `/work-planner` changes nothing and prints `Nothing to plan for <slug>: Next: <Next line>.` followed by the `/pull-work` Continue line. With `Next: done` and an unchanged spec, it reports the plan complete and changes nothing.
  - When Review, Triage, or a Dispatch stop sets `Next` to `phase review PNN` or `blocked SNN`, `/pull-work` commits and stops with `Continue: run /work-planner <slug> in a fresh Conversation.`
  - When `/pull-work` completes a Phase with `Next: plan PNN+1` or `Next: carry-forward` (R120), its brief ends with the same `/work-planner` Continue line; in the Home layout the skill-review line (skill-review R66) follows it and stays last. At `Next: done` it reports the plan complete and prints no Continue line.
- Examples:
  - Given a `standard`-lane spec with no plan, when `/work-planner calc` runs and the Developer approves Phase Review, then HEAD is the `docs(calc): start P01` commit, `Next` is `P01 S01` (or the first ready Cards), `git status --porcelain` is empty, no `build` Card's `Files` changed, and the last line is `Continue: run /pull-work calc in a fresh Conversation.`
  - Given `Next: P02 S03`, when `/work-planner calc` runs, then nothing changes and it prints `Nothing to plan for calc: Next: P02 S03.` and `Continue: run /pull-work calc in a fresh Conversation.`
  - Given P02 completes in the Home layout with `Next: plan P03`, when `/pull-work` stops, then its last two lines are `Continue: run /work-planner calc in a fresh Conversation.` and `Next: run /skill-review to review this Phase's Conversations.`
  - Given Triage adds a `build` Card and sets `Next: phase review P02`, when `/pull-work` stops, then HEAD holds the Triage commit, the tree is clean, and the last line is the `/work-planner` Continue line.

### R93 - `/pull-work` redirects due planning in one turn
- Rules:
  - Planning is due in `/pull-work` when: the arguments contain `bug:`; the selected candidate is a spec with no plan; `reconcile-check` reports the selected plan's spec `changed`; `Next` is `plan PNN`, `phase review PNN`, `blocked SNN`, `carry-forward`, or `carry-forward PNN` (R119, R120); or `Next` names a `setup` Card that is not `completed`.
  - Preflight order: argument parsing, Glossary check (glossary-alignment R33), `bug:` redirect, plan selection, the other planning-due checks, then the clean-tree check. A planning-due redirect therefore happens whatever the working tree holds; `/work-planner` applies its own Preflight.
  - Planning due -> in the same turn, with no question, no file change, no commit, and no subagent dispatch, `/pull-work` prints exactly:
    - `Planning is due for <slug>: <reason>.`
    - `Continue: run /work-planner <slug> in a fresh Conversation.`
  - `<reason>` is one of: `Next: plan PNN`, `Next: phase review PNN`, `Next: blocked SNN`, `Next: carry-forward`, `Next: carry-forward PNN`, `setup Card SNN is not built`, `the spec has no Plan`, `the spec changed since the Plan last reconciled`.
  - A `bug:` argument redirects before plan selection and prints `Planning is due: defect report.` and `Continue: run /work-planner <slug> bug: <description> in a fresh Conversation.`, with the slug only when one was given and the description verbatim. An empty description prints the usage line `/work-planner [<slug>] bug: <description>` instead.
  - The plan-selection question (several candidates, no slug) is the only question a planning-due `/pull-work` may ask, and it precedes the redirect.
- Failure: a planning-due `/pull-work` leaves HEAD, the working tree, `plan.md`, and every phase file unchanged.
- Examples:
  - Given `Next: phase review P03` and P03's acceptance tests awaiting approval uncommitted, when `/pull-work calc` runs, then it prints `Planning is due for calc: Next: phase review P03.` and `Continue: run /work-planner calc in a fresh Conversation.`, and `git status --porcelain` lists the same files as before.
  - Given `Next: carry-forward`, when `/pull-work calc` runs, then it prints `Planning is due for calc: Next: carry-forward.` and `Continue: run /work-planner calc in a fresh Conversation.`, and nothing changes.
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
  - Due mode after Preflight: `bug:` -> Defect (R21); no plan or `Next: plan PNN` -> Plan; `Next: carry-forward` or `Next: carry-forward PNN` -> Carry-forward (R119, R120); `Next` naming an unbuilt `setup` Card -> setup builds (R96); `Next: phase review PNN` -> Phase Review; `Next: blocked SNN` -> Revise; otherwise R92's nothing-to-plan output.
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

### R115 - `brain-storm` traces to live `Product Interfaces`, checks sibling specs, and supports multi-product `amend`
- Data:
  - In a multi-product `amend` `Session`, `Builds on:` lists each affected `Product`'s latest active `Session` file in backticks separated by `, `, and each active requirement line prefixes its target `Product` slug in backticks: `` - R<n> - `<slug>`: <behavior>. Accept: <signal>. ``.
  - Single-product `Sessions` omit the `` `<slug>`: `` prefix. Retired requirement lines stay `- R<n> - retired.` or `- R<n> - retired, superseded by R<m>.` with no prefix, matching `workflow-check` R2/R3.
- Rules:
  - During Ground First on an existing solution, `brain-storm`'s `explore` subagent (within its `<=300` word summary) also:
    1. traces every existing behavior, flag, script, or command the idea references to a live `Product Interface` (listed in `## Product Interfaces` of `.workflow/specs/*-spec.md` or externally invocable); any referenced flag or behavior that is internal-only or unwired is reported in the grounding brief before Q1 begins
    2. checks sibling `.workflow/specs/*.md` by shared touchpoints (files, commands, formats, skills, or canonical terms the idea touches) without full-reading every spec, and reports any sibling `Product` whose rules overlap or conflict
  - When no `.workflow/specs/` directory exists, the sibling-spec check reports none and does not stop.
  - When an idea affects 2 or more `Products`:
    - `brain-storm` may write one multi-product `amend` `Session` using the per-`R#` `` `<slug>`: `` syntax and multi-file `Builds on:` header; each `R#` names one owning `<slug>`, and `CONTEXT-FORMAT.md` documents this syntax.
    - `brain-storm`'s exit brief states the downstream `/behavior-spec` run order: either a numbered sequence (`Run order: 1. /behavior-spec <slug-a>, 2. /behavior-spec <slug-b>` with a one-line dependency reason) or `Run order: any order`.
    - When `/behavior-spec <slug>` reads a multi-product `amend` `Session`, it specifies only the `R#` entries tagged `` `<slug>`: `` (plus untagged `R#` entries and retirements belonging to `<slug>`'s ancestry) and leaves other `Products`' `R#` entries to their own `/behavior-spec` runs.
  - `brain-storm` never edits any prior `Session` or any `Product`'s `plan.md`.
- Failure:
  - referenced flag or behavior has no live `Product Interface` -> reported as unexposed/dead in the grounding brief before Q1 so the Developer decides whether to expose or drop it.
  - malformed multi-product `amend` line or missing ancestor in `Builds on:` -> rejected by `workflow-check` (`structure/requirement-format`, `structure/link-format`, or `chain/duplicate-id`); `brain-storm` fixes its own `Session` before committing (workflow-check R11).
- Examples:
  - Given an idea referencing an internal helper flag `--raw-dump` not exposed on any `Product Interface`, when `/brain-storm` runs Ground First, then the grounding brief reports `--raw-dump` as having no live `Product Interface` before Q1 is asked.
  - Given a 2-product `amend` `Session` building on `` `context-2026-11-29-1756.md`, `context-2026-11-29-0926.md` `` with `` - R123 - `workflow-core`: ... Accept: ... `` and `` - R124 - `workflow-check`: ... Accept: ... ``, when `workflow-check` runs on the Workflow Folder, then it exits 0 with 0 errors and 0 new warnings, and `/brain-storm`'s exit brief prints the `/behavior-spec` run order (or `Run order: any order`).
  - Given a multi-product `amend` line `` - R123 (`workflow-core`) - ... `` that breaks `structure/requirement-format`, when `workflow-check` runs, then it exits 1 with a `structure/requirement-format` error at that line (failure).

### R116 - `behavior-spec` verifies `Product Interfaces` and inspects real external formats and renderers
- Rules:
  - Every Given/When/Then example in a `Behavior Spec` invokes a `Product Interface` listed in that spec's `## Product Interfaces` section and verified to exist (or explicitly introduced as a new `Product Interface` by an active requirement in that spec).
  - `behavior-spec`'s `Self-Check` rejects any example whose `when` clause drives an internal helper, unexposed flag, or unverified entry point; the draft is not written until every example invokes a verified `Product Interface`, or—when the requirement itself depends on a missing interface—`/behavior-spec` redirects to `/brain-storm`.
  - Whenever a requirement makes claims about an externally imposed format (for example Harness logs, CLI stdout/JSON, config files, or git output) or an existing renderer, formatter, or parser, `behavior-spec` inspects at least one real sample or the existing renderer/parser source before writing rules or examples about its shape.
  - `behavior-spec` remains read-only on `.workflow/sessions/`, never reads `.workflow/plans/`, and never edits any `Product`'s `plan.md`.
- Failure:
  - example drives an unverified or internal interface -> fails `Self-Check`; rewritten against a verified `Product Interface` or redirected to `/brain-storm` with nothing written or committed.
  - external format claim has no real sample or existing renderer available and is unpinned in sources -> not guessed; escalated or recorded as a blocking `Open Decision` (or redirected to `/brain-storm` if scope/constraints are unsettled).
- Examples:
  - Given a drafted example `when parseHeader() runs with bad input` where `parseHeader()` is not in `## Product Interfaces`, when `/behavior-spec` runs `Self-Check`, then `Self-Check` rejects the example and rewrites it against the live CLI/command `Product Interface` (failure).
  - Given a requirement making claims about `git status --porcelain` or a Harness `Conversation Log` record shape, when `/behavior-spec` drafts that requirement, then it inspects a real sample or existing renderer first and reads nothing under `.workflow/plans/`.

### R117 - `behavior-spec` checks sibling specs by touchpoint and handles collisions
- Rules:
  - During input validation and drafting, `behavior-spec` derives touchpoints from the requirements being specified (shared paths, commands, scripts, agents, skills, formats, or canonical terms) and greps sibling `.workflow/specs/*.md` (excluding the target `<slug>-spec.md`) for those touchpoints.
  - It never full-reads all sibling specs; it opens only the matching section(s) of sibling specs that produce grep hits. When no sibling spec exists or 0 touchpoints match, 0 sibling spec files are opened.
  - On a collision (a sibling spec rule conflicts with, duplicates, or is invalidated by the behavior being specified):
    - `behavior-spec` never silently edits the sibling spec and never edits any `plan.md`.
    - It states the 2+ `Product` run order (`Run order: 1. ..., 2. ...` with dependency reason, or `Run order: any order`).
    - If resolving the collision requires adding, changing, or retiring an `R#` in either `Product` -> it stops, writes and commits nothing, and redirects to `/brain-storm` naming the colliding sibling section, the run order, and a drafted `/brain-storm` prompt.
    - If resolving the collision stays within settled `R#` boundaries (observable contract alignment only, no `R#` change) -> it escalates to the Developer with the colliding sibling section, the run order, and a drafted black-box `/behavior-spec <sibling-slug>` prompt; after the Developer answers, it finishes the current spec and repeats the run order and drafted prompt in the exit brief.
- Failure:
  - collision requiring an `R#` change -> redirect to `/brain-storm`; no spec file written or committed.
  - collision within existing `R#` boundaries -> escalated before writing; sibling spec stays unchanged.
- Examples:
  - Given `/behavior-spec workflow-core` specifies `code-review` behavior and greps sibling `.workflow/specs/*.md` for `code-review`, when only `home-repo-workflow-spec.md` matches, then only its matching section is opened and non-matching sibling specs are not read.
  - Given a drafted rule in `workflow-core` collides with an existing requirement in `workflow-check-spec.md` requiring an `R#` change, when `/behavior-spec workflow-core` runs, then it stops without writing or committing, names the colliding section, prints the 2+ `Product` run order, and redirects to `/brain-storm` (failure).
  - Given a drafted rule collides with `home-repo-workflow-spec.md` on observable wording within existing `R#` boundaries, when `/behavior-spec workflow-core` runs, then it escalates with the run order and a drafted black-box `/behavior-spec home-repo-workflow` prompt, leaving `home-repo-workflow-spec.md` untouched.

### R118 - `behavior-spec` `Self-Check` catches shared-artifact conflicts and unbounded retries
- Rules:
  - `behavior-spec`'s `Self-Check` includes two mandatory checks in addition to Consistency, Acceptance, Planning, Self-impact, and R116's verified-interface check:
    1. **Shared-artifact conflict**: for every shared artifact (file, section, header line, exit code, output stream, or state transition) touched by two or more requirements in the spec (including unchanged requirements on an amendment), verify that no two requirements prescribe conflicting writes, formats, or ownership.
    2. **Bounded retry/loop termination**: for every retry, re-run, verification loop, or bounded repetition in the spec, verify that both the bound/stop condition and the terminal failure outcome (what happens when the bound is exhausted or the condition never clears) are explicitly stated.
  - A draft failing either check is not written until resolved: resolved directly when sources or experience settle it (recorded in `Assumptions` if unsourced), or escalated as a Contradiction when settled requirements genuinely disagree.
- Failure:
  - conflicting writes to one shared artifact -> fails `Self-Check`; draft is not written until reconciled or escalated.
  - retry or loop missing its exhaustion/terminal failure outcome -> fails `Self-Check`; draft is not written until the terminal failure outcome is specified.
- Examples:
  - Given a draft where R20 says `Next` is unchanged while R120 overwrites `Next` in the same commit on `plan.md`, when `/behavior-spec` runs `Self-Check`, then `Self-Check` fails on shared-artifact conflict for `plan.md` until resolved (failure).
  - Given a draft stating "retry the build up to 2 times" with no outcome stated after the 2nd failure, when `/behavior-spec` runs `Self-Check`, then `Self-Check` fails on missing terminal failure outcome until the exhaustion outcome is added (failure).

### R119 - `work-planner` `Plan` mode peeks at later-phase persisted shapes and halts on cross-plan baseline failures
- Data:
  - Waiting `Next:` value for a `Plan`-mode cross-plan baseline halt: `carry-forward PNN` (naming the halted Phase `PNN`).
  - A cross-plan failing-suite hold under `## Carry-forward` records: kind (failing suite), target `Product` slug (or `external` when no sibling `Product` owns the suite), the verification command to re-run, and the failing test/suite summary.
- Rules:
  - **Later-phase persisted-shape peek**: whenever a Card being planned in `Plan` mode pins a shared persisted shape (file layout, JSON structure, markdown section/header format, or directory structure that later Phases of the same Plan also read or write), `work-planner` inspects the spec requirements mapped to those later Phases before finalizing that Card's `Decisions` so later-phase needs do not force breaking rewrites. If the peek reveals an unresolved spec gap or conflict, `work-planner` redirects to `/behavior-spec <slug>` and leaves the Plan unchanged.
  - **Cross-plan baseline failure halt**: when `Plan` mode's baseline check finds any failing test outside R14's `Known Failures` (any failure belonging to another `Product`'s suite or outside this `Product`'s planned baseline):
    - `Plan` mode halts `PNN`: it creates no `ready` Cards, writes no acceptance tests, and does not advance to Setup Build or Phase Review.
    - It records the hold under `## Carry-forward` in `plan.md`, sets `Next: carry-forward PNN` (on a first `P01` halt with no prior `plan.md`, it writes a minimal `plan.md` with `Spec`, `Lane`, `Next: carry-forward PNN`, `Reconciled` set to HEAD's spec commit, `Current state`, and `## Carry-forward`), commits `plan.md` (`docs(<slug>): hold PNN on cross-plan failure`), and stops with a clean working tree.
    - The brief prints a ready-to-paste prompt naming the target skill and `Product` (for example `1. /work-planner <other-slug> bug: <failing test summary>` or `/work-planner <other-slug>` if open, or the failing suite command when no sibling `Product` owns it) followed by `Continue: run /work-planner <slug> in a fresh Conversation.`
  - **Verification on return**: when `/work-planner <slug>` runs at `Next: carry-forward PNN`, it re-runs each recorded failing-suite verification command once:
    - All recorded baseline holds pass -> removes them from `## Carry-forward` (omitting `## Carry-forward` when empty), sets `Next: plan PNN`, commits (`docs(<slug>): clear carry-forward`), and immediately resumes `Plan` mode for `PNN` in the same run.
    - Any hold still fails -> removes any holds that passed (committing incrementally if any cleared), keeps `Next: carry-forward PNN` and the still-failing hold(s), reprints the ready-to-paste prompt(s) with the failing output, and stops cleanly with the Continue line.
- Failure:
  - cross-plan baseline failure present at `Plan` mode -> `PNN` does not advance; `Next` is `carry-forward PNN`; no acceptance tests or product files are changed; tree is clean.
  - verification command still fails on return -> `PNN` stays halted at `Next: carry-forward PNN`; no internal retry loop runs.
- Examples:
  - Given `workflow-core` is at `Next: plan P07` and `skill-review`'s suite has a failing test not listed as a P07 `Known Failure`, when `/work-planner workflow-core` runs, then P07 halts, `plan.md` records the hold in `## Carry-forward` with `Next: carry-forward P07`, HEAD is a `docs(workflow-core)` commit with a clean tree, and the brief prints `/work-planner skill-review bug: ...` and `Continue: run /work-planner workflow-core in a fresh Conversation.` (failure).
  - Given the Developer fixes `skill-review` so its suite passes and then runs `/work-planner workflow-core`, when the verification command exits 0, then the hold is removed from `## Carry-forward`, `Next` returns to `plan P07`, and `Plan` mode for P07 runs in the same Conversation.
  - Given the Developer returns to `/work-planner workflow-core` while `skill-review`'s suite still fails, when verification runs, then `Next` stays `carry-forward P07`, the hold remains, and the prompt is reprinted (failure).

### R120 - `## Carry-forward` has one owner (`work-planner`) and verified exit before `Next: done`
- Data:
  - `## Carry-forward` in `plan.md` holds only two entry kinds:
    1. **Intra-plan staging note**: `P0N -> P0N+k: <note>` (legacy `PNN: <note>` on in-flight Plans remains accepted with zero manual edits).
    2. **Closing hold**: either a cross-plan failing-suite hold (target `Product` or `external`, verification command, failing test summary) or a rare late spec-gap hold (target `Product` slug, spec commit hash when recorded, black-box behavioral gap summary).
  - Waiting `Next:` value for closing holds after the final Phase: `carry-forward`.
- Rules:
  - **Strict scope**: unverified `code-review` notes (R122), casual manual smoke probes (R121), and freeform prose never enter `## Carry-forward`.
  - **Single clearing owner**: `/pull-work` may append an intra-plan staging note or a closing hold to `## Carry-forward`, and never deletes or clears any entry from it. `brain-storm`, `behavior-spec`, and other `Products`' `Plans` never edit this `Product`'s `plan.md`. Only this `Product`'s `/work-planner` removes entries from `## Carry-forward`.
  - **Final Phase completion in `/pull-work`**:
    - When `gap to spec: none` and `## Carry-forward` is empty (section omitted) -> `/pull-work` sets `Next: done`, verifies R15, commits, and reports the Plan complete with no Continue line and zero extra closing ceremony.
    - When `gap to spec: none` and `## Carry-forward` is non-empty -> `/pull-work` does not set `Next: done`; it sets `Next: carry-forward`, verifies R15, commits, and stops with `Continue: run /work-planner <slug> in a fresh Conversation.` (followed by the Home layout skill-review line when `WORKFLOW_HOME` is set).
  - **Carry-forward verification and closing in `/work-planner <slug>`** (`Next: carry-forward`):
    - Verifies each remaining entry once per run in dependency order:
      - Cross-plan failing-suite hold -> re-runs its recorded verification command; clears only if exit 0.
      - Spec-gap hold on this `Product` -> if `Reconcile` (R20) ran first and advanced `Reconciled` past the hold's recorded commit with a spec change addressing the gap (and either added a new Phase `PNN+1` or confirmed no new work is needed), clears the hold; if the spec commit is unchanged, never clears or silently drops it.
      - Spec-gap hold on a sibling `Product` -> checks the sibling spec's HEAD commit against the hold's recorded commit; if unchanged, never clears it; if changed and the diff addresses the gap, clears it.
      - Unconsumed intra-plan staging note (`P0N -> P0N+k`) -> never silently dropped; cleared only when `work-planner` verifies and cites in the brief the completed Phase/Card/scenario covering it or the retired/removed spec rule making it moot; if still uncovered real work, plans a follow-up Phase `PNN+1` (or records a spec-gap hold if a spec change is required first) and clears the note once planned.
    - **Incremental commit and prompts**:
      - If 1 or more entries remain after verification: commits any newly cleared entries (`docs(<slug>): clear carry-forward`; makes no empty commit if 0 cleared), keeps `Next: carry-forward`, prints ordered ready-to-paste prompts under `Next actions (in order):` (using `/work-planner <target-slug> bug: ...` or `/work-planner <target-slug>` for failing suites, and strictly black-box `/behavior-spec <target-slug> — <observable gap>` prompts for spec gaps, noting `any order` when holds are independent), and ends with `Continue: run /work-planner <slug> in a fresh Conversation.`
      - If all entries cleared and no new Phase was added: omits `## Carry-forward`, sets `Next: done`, verifies R15, commits (`docs(<slug>): close plan`), and reports the Plan complete with no Continue line.
- Failure:
  - `/pull-work` attempting to set `Next: done` with non-empty `## Carry-forward` -> rejected by R15; Plan stays open.
  - unchanged spec on a spec-gap hold -> hold stays in `## Carry-forward`; never silently dropped; black-box `/behavior-spec` prompt is reprinted.
  - any other skill or another `Product`'s Plan editing this `Product`'s `plan.md` -> prohibited.
- Examples:
  - Given final Phase P07 completes with `gap to spec: none` and no `## Carry-forward` section, when `/pull-work workflow-core` completes P07, then `Next` is `done`, HEAD is the P07 completion commit, and no `/work-planner` Continue line is printed.
  - Given final Phase P07 completes with 2 closing holds in `## Carry-forward` (Hold 1: failing `skill-review` suite; Hold 2: late spec gap on `workflow-core`), when `/pull-work workflow-core` finishes P07, then `Next` is `carry-forward` and it stops with `Continue: run /work-planner workflow-core in a fresh Conversation.`
  - Given the Developer fixes Hold 1 and runs `/work-planner workflow-core` while Hold 2's spec is unchanged, when `/work-planner` verifies both holds, then Hold 1 is removed and committed (`docs(workflow-core): clear carry-forward`), Hold 2 stays, `Next` stays `carry-forward`, and the brief prints the black-box `/behavior-spec workflow-core` prompt (failure: Plan stays open until Hold 2 clears).
  - Given the Developer then resolves Hold 2 via `/behavior-spec workflow-core` (clarification needing no new work) and reruns `/work-planner workflow-core`, when Reconcile and Carry-forward finish, then `## Carry-forward` is omitted, `Next` is `done`, HEAD is `docs(workflow-core): close plan`, and no Continue line is printed.

### R121 - Casual manual smoke probes print once in the completion brief and stay untracked
- Rules:
  - Optional manual Developer smoke probes (hand-run checks outside automated acceptance suites) print once in the Phase or Plan completion brief under `Manual smoke probes (optional):`, together with the note that any failure routes through `/work-planner <slug> bug: <description>`.
  - Casual smoke probes never enter `## Carry-forward`, `plan.md`, `phase-NN.md`, or any other tracked file, and never block `Next: done`.
  - If the Developer runs a smoke probe and observes a failure, the Developer reports it through `/work-planner <slug> bug: <description>` (R21).
- Failure:
  - placing a casual smoke probe in `## Carry-forward` or blocking `Next: done` on an unrun smoke probe -> violates R120/R121.
- Examples:
  - Given a completed final Phase with empty `## Carry-forward` and one suggested manual smoke check in Copilot CLI, when `/pull-work workflow-core` finishes, then the brief prints `Manual smoke probes (optional):` with the probe and `/work-planner workflow-core bug: <description>`, `plan.md` has no `## Carry-forward` section, and `Next` is `done`.
  - Given the Developer runs that smoke probe and sees a defect, when the Developer runs `/work-planner workflow-core bug: smoke probe shows wrong prompt`, then Defect mode (R21) plans fix work as usual.

### R122 - `code-review` requires a concrete failing input and `/pull-work` resolves findings via the 3-step proof ladder
- Data:
  - Every `code-review` finding line includes a concrete failing input: `path:line - class - what is wrong and why - failing input: <concrete input>`.
  - Brief lines for disproved or out-of-reach findings (printed in the `/pull-work` brief only):
    - Step 1 pass: `- <path>:<line> — checked, holds (probe: <input tested and passing result>)`
    - Step 2 out of reach: `- <path>:<line> — checked, holds (measured: <real value> vs limit <failure limit>; revisit if <concrete trigger>)`
- Rules:
  - **No input, no finding**: both `.github/agents/code-review.agent.md` (Claude Code) and `/pull-work`'s `Review` dispatch prompt (both Harnesses, including Copilot CLI's built-in `code-review`) require a concrete failing input for every finding; speculative concerns without a concrete failing input are omitted. If `code-review` still returns a note lacking a concrete failing input, `/pull-work` drops it and never writes it to `## Carry-forward`, `plan.md`, or `phase-NN.md`.
  - **No parking**: `/pull-work` never parks any `code-review` finding or note in `## Carry-forward`. Every finding with a concrete failing input is resolved before the Phase completes via the 3-step proof ladder:
    1. **Step 1 — Cheap to reproduce**: `/pull-work` runs a temporary probe for the reported concrete input strictly outside every `Oracle` path, then deletes every temporary probe file before any commit or stop so `Tests locked` and `git status --porcelain` stay intact.
       - Defect does not reproduce (code holds) -> print the Step 1 `"checked, holds"` line in the brief only; write nothing to `plan.md`, `phase-NN.md`, or `## Carry-forward`.
       - Defect reproduces (code fails) -> route to the existing `Review` defect protocol (`build` Card with a new scenario and `Next: phase review PNN` when expressible as a black-box test; `fix` Card with `Restores: review - <finding>` and full suite as `Done when` when not; redirect to `/behavior-spec` if code is right and spec is wrong/silent).
    2. **Step 2 — Too costly to reproduce directly** (for example extreme scale, memory cap, or large corpus): measure the current value on real repository/product data and compare against the failure limit.
       - **Far out of reach** (measured real value has strictly more than `100x` headroom below the failure limit) -> print the Step 2 `"checked, holds"` line (with measured value, failure limit, and concrete revisit trigger) in the brief only; write nothing to `plan.md`, `phase-NN.md`, or `## Carry-forward`.
       - **Within reach** (`100x` headroom or less, or no real data exists to measure) -> proceed to Step 3.
    3. **Step 3 — Fix cheaper than proof** (or within reach from Step 2): create a `fix` Card with `Restores: review - <finding>` and the full suite as `Done when`, and run it through normal Dispatch, Gate, and Re-review before the Phase completes.
- Failure:
  - finding returned without a concrete failing input -> dropped by `/pull-work`; nothing written to `## Carry-forward`, `plan.md`, or `phase-NN.md`.
  - Step 1 probe fails to run (execution/environment error) -> never reported as `"checked, holds"`; escalates to Step 2/Step 3 or stops without closing the Phase.
  - Step 1 probe modifies any `Oracle` path or leaves temporary files behind -> prohibited; fails the Oracle lock check / clean-tree handoff.
- Examples:
  - Given `code-review` returns `src/parser.mjs:42 - bug - might overflow on large files` with no concrete failing input, when `/pull-work` processes Review findings, then the note is dropped, `## Carry-forward` stays untouched, and no Card is created (failure: input-less note dropped).
  - Given `code-review` returns a finding with `- failing input: empty string ""` and the temporary probe outside `Oracle` passes (no defect), when `/pull-work` finishes Review, then the temporary probe is deleted, `Tests locked` is unchanged, `plan.md` and `phase-NN.md` contain no `"checked, holds"` text, and the brief prints `- src/parser.mjs:42 — checked, holds (probe: ...)`.
  - Given `code-review` returns a finding with `- failing input: slug "a--b"` and the temporary probe reproduces the defect, when `/pull-work` finishes Review, then the temporary probe is deleted and `/pull-work` routes the defect to a `build` or `fix` Card under the Review defect protocol (failure).
  - Given `code-review` flags a 1 MB buffer overflow requiring ~40,000 commits while real data has 6 commits (`>100x` headroom), when `/pull-work` runs Step 2 of the proof ladder, then the brief prints `- src/handoffs.mjs:153 — checked, holds (measured: 6 commits vs limit ~40,000; revisit if a Handoff file exceeds 4,000 commits)` and nothing is written to `plan.md` or `phase-NN.md`.
  - Given `code-review` flags a 1 MB cap where the largest real spec is 108 KB (~10x headroom, `<=100x`), when `/pull-work` runs Step 2 of the proof ladder, then `/pull-work` proceeds to Step 3 and creates a `fix` Card with the full suite as `Done when`.

## Quality Thresholds
- Clean handoff -> given a clean tree at its start, `git status --porcelain` is empty when brain-storm, behavior-spec, the `planner` agent, `/work-planner`, or `/pull-work` stops, except while `/work-planner`'s Phase Review Checkpoint waits with acceptance tests awaiting approval.
- Checkpoint cost -> a Checkpoint where the Developer names no items costs exactly 1 Developer question.
- Redirect cost -> a planning-due `/pull-work` with a slug, or with one candidate, ends in 1 turn with 0 questions, 0 commits, and 0 subagent dispatches.
- No cold start on small work -> a `small`-lane Phase and a `standard`-lane one-line `main` fix are executed with 0 `junior-engineer` or `senior-engineer` dispatches.
- Context zone (observational, not a Gate) -> on a `standard`-lane Phase of up to 9 Slices, each `/work-planner` and `/pull-work` Conversation peaks at 130K context tokens or fewer, read from the Phase's Conversation Logs.
- Touchpoint-scoped sibling-spec read -> when sibling `.workflow/specs/*.md` files yield 0 touchpoint grep hits, `behavior-spec` opens 0 sibling spec files; when hits occur, it opens only the matching section(s) rather than full-reading all sibling specs.
- Clean-Plan closing overhead -> when a `Plan`'s final `Phase` completes with `## Carry-forward` empty, `/pull-work` sets `Next: done` in that Phase's completion commit with 0 extra `/work-planner` runs, 0 extra commits, and 0 Developer questions.

## External Constraints
- Session and Glossary formats - owner: brain-storm.
- Plan and phase formats - owner: work-planner.
- Commit Message Rules - owner: conventional-commit skill.
- The workflow runs in a git repository; commits are the handoff between stages and between Conversations - Preflight and Commits of both commands.
- The Workflow Core is copied into target repositories without `AGENTS.md` and must not depend on it - session constraint; `onboard-project` and `agents-md` may name it per R22 but still run without it.
- No user steps beyond existing Checkpoints - session constraint; the `/work-planner` -> `/pull-work` hand-off is a command, not a Checkpoint.
- Full parity across Copilot CLI and Claude Code in the copy and Home layouts (`WORKFLOW_HOME`) - `context-2026-11-29-1756.md`, `context-2026-12-02-2019.md`.
- Only existing model tiers (Strongest, Mid, Cheap) - `context-2026-11-29-1756.md`.
- Zero manual edits on in-flight Plans (`plan.md` and completed `phase-NN.md` files) and prior `Sessions` - `context-2026-11-29-1756.md`, `context-2026-12-02-2019.md`.
- `behavior-spec` stays read-only on `Sessions` and never reads `.workflow/plans/` - `context-2026-12-02-2019.md`.
- `behavior-spec`, `brain-storm`, and other `Products`' `Plans` never edit this `Product`'s `plan.md` - `context-2026-12-02-2019.md`.
- Multi-product `amend` `Sessions` stay compatible with `workflow-check`'s existing `Requirement` and `Builds on:` syntax - `context-2026-12-02-2019.md` and `workflow-check` R2/R3.
- Copilot CLI uses its built-in `code-review` agent while Claude Code uses Workflow Core's `.github/agents/code-review.agent.md` - `home-repo-workflow-spec.md` R43.
- Step 1 review probes run outside the locked `Oracle` and are deleted before any commit so `Tests locked` stays intact - `context-2026-12-02-2019.md`.
- The Update Script mirrors installed files, deleting ones the source no longer ships - home-repo-workflow R36.
- Language Add-ons (their mutation protocol and trace scripts) are out of scope - session scope.

## Product Interfaces
- `/brain-storm <idea>`, `/behavior-spec [<slug>]`, `/work-planner [<slug>] [bug: <description>]`, and `/pull-work [<slug>]` (a `bug:` argument is redirected, R93): the commands the Developer runs; behavior as specified above.
- The `planner`, `junior-engineer`, `senior-engineer`, and `code-review` agents: dispatchable by name in both Harnesses and layouts (with Copilot CLI using its built-in `code-review` per `home-repo-workflow-spec.md` R43).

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
- Exact markdown line syntax of `## Carry-forward` hold bullets beyond the logical fields and heading required by R119 and R120.
- How `plan-check` detects a present `## Carry-forward` section and how Preflight routing parses `carry-forward` and `carry-forward PNN`.
- Where Step 1 temporary review probes are placed outside the `Oracle` and how cleanup is ensured if a probe fails.
- How `brain-storm` and `behavior-spec` execute the touchpoint-scoped sibling-spec grep and how `work-planner` extracts later-phase persisted-shape references during its forward peek.

## Assumptions
- R122: Step 2 "far out of reach" requires strictly more than `100x` headroom between the measured real-data value and the failure limit; `100x` or less (or no measurable real data) is "within reach" and goes to Step 3 - calibrated from the P15 worked example in `.workflow/incubations/carry-forward-routing.md` (~6,600x headroom judged out of reach; ~10x headroom judged within reach).
- R119, R120, R92-R94: waiting `Next:` values are `carry-forward` (closing holds after the final Phase) and `carry-forward PNN` (Plan-mode cross-plan baseline halt before `PNN`), routed as planning-due by `/pull-work` and to Carry-forward mode by `/work-planner` - matches `PLAN-FORMAT.md`'s existing `Next:` grammar and Glossary's `Carry-forward` term without colliding with `done` or `plan PNN`.
- R115: multi-product `amend` `Sessions` prefix each active requirement as `` - R<n> - `<slug>`: <behavior>. Accept: <signal>. `` while single-product `Sessions` omit the prefix and retirements stay unprefixed - verified compatible with `workflow-check` R2/R3 (`structure/requirement-format` and `chain/duplicate-id`), and backticking `<slug>` exempts it from `vocabulary` and `excess` scanning.
- R15, R120: at `Next: done`, a `## Carry-forward` heading must be omitted entirely (any present `## Carry-forward` section fails completion checks) - matches `PLAN-FORMAT.md`'s "omit the section when empty" rule and mirrors how `plan-check` rejects lingering `## PNN slices` and `Review pending`.
- R120: a spec-gap closing hold records the target spec's commit hash when written; on return, an unchanged commit never clears the hold, and a changed commit clears it only after confirming the diff addresses the gap (via `Reconcile` for this `Product` or direct diff inspection for a sibling `Product`) - gives deterministic verification without editing sibling `Plans` or silently dropping unchanged gaps.
- R120: an unconsumed intra-plan staging note (`P0N -> P0N+k`) remaining at closing is cleared only when `work-planner` cites covering completed work or a retired/removed spec rule in the brief, otherwise planned into a follow-up Card; legacy `PNN: <note>` entries on in-flight Plans stay valid - preserves zero manual edits while ensuring every entry has a verified exit.
- R119: when `Plan` mode halts on a cross-plan baseline failure before `P01` has a `plan.md`, it writes a minimal `plan.md` with `Next: carry-forward P01`, `Reconciled` set to HEAD's spec commit, and the hold under `## Carry-forward` - avoids a spurious `Reconcile` loop on return while keeping the halt durable across fresh Conversations.
- R122: `"checked, holds"` brief lines use `- <path>:<line> — checked, holds (probe: ...)` for Step 1 and `- <path>:<line> — checked, holds (measured: <real value> vs limit <failure limit>; revisit if <concrete trigger>)` for Step 2, printed in the brief only; an unexecutable Step 1 probe never reports `"checked, holds"` - ensures auditable brief output without waving away broken probes.
- R122: `/pull-work`'s `Review` dispatch prompt also enforces the concrete-failing-input requirement and drops input-less findings alongside `.github/agents/code-review.agent.md` - preserves full parity on Copilot CLI where the built-in `code-review` agent runs (`home-repo-workflow-spec.md` R43).
- R115, R117, R120: ordered prompts use a numbered `Next actions (in order):` list (or `Run order: any order` when independent) with pasteable `/work-planner ...` or `/behavior-spec <slug>` commands followed by `Continue: run /work-planner <slug> in a fresh Conversation.` - provides stable markers for R16 and matches R92/R96's existing `Continue:` convention.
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
