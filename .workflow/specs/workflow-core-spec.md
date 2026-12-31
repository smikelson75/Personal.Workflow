# Behavior Spec - Workflow Core

## Sources
- Sessions: `context-2026-11-21-1442.md` (builds on `context-2026-11-20-1124.md`), `context-2026-11-29-1756.md` (R92-R101; builds on `context-2026-11-21-1442.md`), `context-2026-12-02-2019.md` (R15 amend, R115-R122; builds on `context-2026-11-29-1756.md`), `context-2026-12-06-0922.md` (R17 amend, R126-R129; builds on `context-2026-11-26-1201.md`, `context-2026-12-02-2019.md`), `context-2026-12-07-2004.md` (R23 amend, R133-R137; builds on `context-2026-12-06-0922.md`), `context-2026-12-08-1611.md` (R100 amend, R138-R143; builds on `context-2026-12-07-2004.md`, `context-2026-12-06-0922.md`, `context-2026-12-01-0907.md`), `context-2026-12-11-0735.md` (R99, R122, R137 amend; R145-R149; builds on `context-2026-12-08-1611.md`, `context-2026-12-07-2004.md`, `context-2026-12-02-2019.md`, `context-2026-11-29-1756.md`), `context-2026-12-12-2048.md` (R126-R129 amend; `workflow-core` R150-R161, R164; builds on `context-2026-12-11-0735.md`, `context-2026-12-06-0922.md`, `context-2026-12-02-2019.md`, `context-2026-11-29-1756.md`), `context-2026-12-13-0125.md` (R157 restated; builds on `context-2026-12-12-2048.md`, `context-2026-11-29-0926.md`), `context-2026-12-13-2115.md` (`workflow-core` R168; builds on `context-2026-12-13-0125.md`, `context-2026-12-12-2048.md`), `context-2026-12-16-2045.md` (R147, R150 restated; R169-R173; builds on `context-2026-12-13-2115.md`, `context-2026-12-13-0125.md`, `context-2026-12-12-2048.md`, `context-2026-12-11-0735.md`), `context-2026-12-16-2126.md` (R174-R178; builds on `context-2026-12-16-2045.md`, `context-2026-12-11-0735.md`), `context-2026-12-17-1810.md` (R145, R147, R174-R176, R178 restated; R177 retired; builds on `context-2026-12-16-2126.md`, `context-2026-12-16-2045.md`, `context-2026-12-11-0735.md`), `context-2026-12-19-2005.md` (R183, R184; builds on `context-2026-12-17-1810.md`, `context-2026-12-13-2115.md`, `context-2026-12-08-1611.md`, `context-2026-12-06-0922.md`, `context-2026-12-01-0907.md`, `context-2026-11-25-1955.md`), `context-2026-12-19-2243.md` (R185-R191; builds on `context-2026-12-19-2005.md`), `context-2026-12-22-1957.md` (`workflow-core` R193-R200; builds on `context-2026-12-19-2243.md`, `context-2026-12-19-2005.md`), `context-2026-12-26-2225.md` (R122, R127-R129, R137, R146, R155, R158, R170 restated; R160 retired; R201-R207; builds on `context-2026-12-22-1957.md`, `context-2026-12-16-2045.md`, `context-2026-12-12-2048.md`, `context-2026-12-11-0735.md`, `context-2026-12-06-0922.md`), `context-2026-12-27-1256.md` (R193, R195 restated; R208-R211; builds on `context-2026-12-26-2225.md`, `context-2026-12-22-1957.md`), `context-2026-12-28-2140.md` (R145, R147, R149, R204 restated; `workflow-core` R212-R218, R220; builds on `context-2026-12-27-1256.md`, `context-2026-12-22-1957.md`, `context-2026-12-19-2005.md`), `context-2026-12-30-2151.md` (R225-R227; builds on `context-2026-12-30-1255.md`)
- Language: `.workflow/language.md`
- Companion specs: [workflow-check-spec.md](workflow-check-spec.md) holds R2, R11, and R18 from the same Session; [home-repo-workflow-spec.md](home-repo-workflow-spec.md) holds the Update Script, agent pins, the `Stack:` statement (R38), and the mutation `Language Add-ons` that implement the `Mutation Contract` (R45, R130-R132), the `core/` source folder with its Workflow source definition (R179), and the lint add-on that implements the lint script (R131, R132, R192); [workflow-core-spec.md](workflow-core-spec.md) holds Glossary input contracts.

## Target Outcome
- once v1 is done, brain-storm -> behavior-spec -> `/work-planner` -> `/pull-work` reaches `done` with every stage starting from a clean working tree, keeps active `Phase` work off `main` on a plain Git `Working Branch` across both `Harness`es and coupled `Product`s (landing on `main` only after all modified `Product`s are green and the Developer approves `Branch Landing`), stops only at Checkpoints, takes in spec changes and defect reports without hand edits, stops preventable upstream leaks before they reach `## Carry-forward`, runs three fixed parallel read-only `Review Lens`es on every code `Phase` before its mutation step and its one full suite run (`main..HEAD` initially, `<pre-fix>..HEAD` on post-fix re-reviews capped at 5 rounds), resolves contract-preserving `senior` snags and post-build `Review` defects autonomously through a read-only strong-model `Phase Lead` and four-way `Oracle` separation (with zero weakened assertions and engineers denied on locked `Oracle` paths), prints an ephemeral scannable `Landing Audit` at `Branch Landing` without writing to `.workflow/`, and reaches `done` only when every spec rule has a passing acceptance test in each capability it governs and `## Carry-forward` is empty (with `work-planner` as its sole clearer). Mutation gating is tool-blind, diffs against `main` (`main..HEAD`) on a `Working Branch`, and runs the same in Home and copy layouts; surviving mutants on changed lines get one fix round inside `/pull-work` by a unit-suite-only `fix` Card, confirmed equivalents are saved as `Waiver`s without a question, and unproven survivors never stop the `Phase`; every Card runs only its own suites, the full suite runs once at the end of the `Phase`, `/pull-work` repairs a break as a `Late Fix` in the same run and reruns only what broke, a `Gate` suite line is split only in the splittable form that Plan mode checks, `/work-planner` sweeps for known rework causes and has every Card checked against the spec and the files it edits (`Card Check`) before acceptance cases are written, fixing clear faults once and showing disputed faults and spec contradictions to the Developer at the Checkpoint without stopping planning, and `/pull-work` never peeks at background work; the unit suites StrykerJS reruns per mutant never start a process for `landing-audit`, `oracle-edit`, or `review-scope`, whose CLI shells are tested only outside `tests/unit/`. Planning and execution run in separate Conversations, Cards are coded by the cheapest Tier that can do them, `Phase Review` drops redundant `Review` flag approval, and `fixture-leak.mjs` flags only non-contract synthetic literals as a `Review` clue. Routine spec work routes into existing `Product`s and only a second-or-later new `Product` stops for the Developer; locked `Oracle`s hold only machine- and agent-read files while human-facing `Tracked Doc`s refresh once before `Branch Landing`; and `/retire-product` folds or drops a `Product` on a `Working Branch` with no tombstones. Path rules give `core/` in `Personal.Workflow` the treatment that `.github/` has, and leave a `Project Repo`'s own `core/` folder alone; every live file names the source of `Workflow Core` as `core/`. `/queue` and its status script show, with no model call, the active `Feature`, the live stage of each of its `Product`s, queued work, parked `Incubation`s, and one command to paste next; one urgent `Relief` `Phase` runs at a `Phase` boundary, and the paused `Feature` then resumes by itself. With a `Lint Config`, every Card passes a lint and format check on only its own `Files`, existing files are formatted in commits that `Review` does not see, old lint errors are fixed when a planned Card touches their file, a `Review` fix or `Late Fix` stays as small as its finding, a script stops an engineer from silencing a rule, and `Branch Landing` shows one lint count line; without one, nothing changes. `Branch Landing` also shows the mutation score against a 90% target and short counts for the final checks, and none of them blocks the landing. An engineer runs only the tests of its Card's `Done when`, and the guard hook denies it waiting commands and copies of the repository. A `Phase` delivers behavior from end to end while its Cards are cut by module, a `Walking Skeleton` comes first only when two or more changed modules meet, logic is proven by locked unit tests that call only listed public functions, and acceptance tests cover commands, files, and connections. `Phase Lead` fixes sibling copies only in the active `Product` and reports the others as follow-ups, a program answers who owns a file, one failed test repair is retried without the Developer, and the slowest acceptance tests move to locked unit tests with their `Scenario` IDs kept.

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
  - A test that failed in the full suite counts as passed when it then passed by itself (R202) or in the rerun after a `Late Fix` (R201).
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

### R17 - Plan mode cross-checks the `Mutation Config` against the `Stack:` statement
- Rules:
  - Every Plan mode, before it writes the phase file, reads the `Mutation Config` (R126), resolves its add-on (R126), and reads the `Stack:` statement in the Project Repo's `AGENTS.md` (home-repo-workflow R38). It never looks for tool files (for example `stryker*.json`) and behaves the same in Home and copy layouts.
  - Outcome by case, first match wins:

    | Case | Warning line | Question | Recorded mutation line |
    |---|---|---|---|
    | `addon` is `none` | `warning: mutation: Mutation Config is none` | none | `mutation: none` |
    | no `Mutation Config` file | `warning: mutation: no Mutation Config at mutation.workflow.json` | yes | per answer |
    | `Mutation Config` invalid (R126) | `warning: mutation: Mutation Config is invalid - <detail>` | yes | per answer |
    | add-on `<A>` does not resolve | `warning: mutation: add-on '<A>' is not installed` | yes | per answer |
    | `<A>`'s `Mutation stack` is not among the `Stack:` IDs, or `AGENTS.md` or its `Stack:` statement is missing | `warning: mutation: add-on '<A>' is for stack '<s>' but Stack: is '<ids or none>'` | yes | per answer |
    | otherwise | none | none | `mutation: <A> (<s>)` |

  - The question is one question with three choices, default first: `continue without mutation (default)` records `mutation: skipped - <warning cause>`; `exit to set up mutation` stops Plan mode before any file is written, with a brief naming the cause and the fix (run the add-on's setup skill, install the add-on, or run `/agents-md`) and ending with `Continue: run /work-planner <slug> in a fresh Conversation.`; `record none` writes `{"addon": "none"}` to `mutation.workflow.json`, records `mutation: none`, and commits the file with the Plan-mode commit.
  - When no Developer can answer (a non-interactive Harness run), the default applies with no question and the warning appears in the brief.
  - The recorded mutation line goes into Current state and each phase Gate's mutation line. A later change to the `Mutation Config`, the add-on, or the `Stack:` statement takes effect at the next Plan mode.
  - `/work-planner` writes the `Mutation Config` only on the `record none` choice: with no file or an invalid one, the content is `{"addon": "none"}`; over a valid file it sets `addon` to `none`, removes `args`, and keeps `waiverCap` (R126) unchanged.
  - With `mutation: none` or `mutation: skipped - ...`, Cards still carry no `Review` flag: post-build `Review` runs all three `Review Lens`es on every code `Phase` (R122, R148).
  - Legacy mutation lines in in-flight phase files run with no edit: `unsupported for <stack> ...` counts as `skipped`; a line naming a command counts as enabled, and the Gate resolves the add-on from the `Mutation Config` (R126), never from the line.
- Failure:
  - `exit to set up mutation` -> `plan.md`, phase files, and the `Mutation Config` unchanged; no commit; `git status --porcelain` unchanged.
- Examples:
  - Given `mutation.workflow.json` is `{"addon": "none"}`, when Plan mode runs, then it prints `warning: mutation: Mutation Config is none`, asks nothing about mutation, and P01's Gate line is `mutation: none`.
  - Given no `mutation.workflow.json` in the Home layout, when Plan mode runs and the Developer picks `continue without mutation (default)`, then P01's Gate line is `mutation: skipped - no Mutation Config at mutation.workflow.json` and no `Review:` flag is added to S02.
  - Given `{"addon": "stryker-typescript"}`, an installed `stryker-typescript` add-on for stack `node-typescript`, and `AGENTS.md` with `Stack: node-javascript`, when Plan mode runs, then it prints `warning: mutation: add-on 'stryker-typescript' is for stack 'node-typescript' but Stack: is 'node-javascript'` and asks the question (failure).
  - Given the same mismatch, when the Developer picks `exit to set up mutation`, then no file changes, no commit is made, and the last line is `Continue: run /work-planner <slug> in a fresh Conversation.` (failure).
  - Given no `mutation.workflow.json`, when the Developer picks `record none`, then the Plan-mode commit contains `mutation.workflow.json` with `{"addon": "none"}` and the next Plan mode asks nothing.
  - Given `{"addon": "stryker-javascript"}` with the add-on installed only under `$WORKFLOW_HOME` (Home layout) and `Stack: node-javascript`, when Plan mode runs, then no warning prints and the Gate line is `mutation: stryker-javascript (node-javascript)`.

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
  - Fix work goes into the active phase when the plan has one: a phase that is `in progress` or `gating`, or that `Next: phase review PNN` names. Otherwise it goes into a new phase that holds only the fix: `PNN+1` for a `done` plan; for a plan with phases that are not started, a phase that runs before them, and they keep their intent. Either way `Next` becomes `phase review PNN`, committed as `docs(<slug>): plan fix PNN`, and the same `/work-planner` run continues into the Phase Review Checkpoint, where the reproducing tests reach the Developer.
  - The Developer's description appears verbatim on the fix card.
- Failure:
  - empty description -> the usage line `/work-planner [<slug>] bug: <description>`; nothing changes; no question.
  - no plan exists for the slug, or none at all -> reported; nothing changes.
- Examples:
  - Given the `done` workflow-check plan, when `/work-planner bug: superseded Sessions get vocabulary warnings` runs, then a new phase holds a card whose scenario is a superseded Session using an Avoid word with no warning expected, HEAD is `docs(workflow-check): plan fix P05`, and the next message is the P05 Phase Review Checkpoint, with no hand edits.
  - Given `/work-planner bug:` with nothing after it, when run, then the usage line is shown and the plan is unchanged (failure).
  - Given `/work-planner bug: add CSV export`, when classified as new behavior, then it redirects to brain-storm and the plan is unchanged.
  - Given `calc` at `Next: plan P03` with P01 and P02 `completed`, when `/work-planner calc bug: total ignores negative rows` runs, then the fix is in a phase of its own that covers none of the waiting work, and after it completes `Next` is the `plan` line for that waiting work.

### R22 - User-interaction rules travel with the Workflow Core
- Rules:
  - One file, `core/user-interaction.md`, holds the user-interaction rules:
    - give context with each question: where the work stands, why the answer matters, and options with tradeoffs plus a recommendation when the answer space is known
    - ask one question at a time in plain language, defining unfamiliar terms
    - keep a conversational, unrushed pace: discuss when the Developer is unsure or pushes back, and confirm brief answers before treating them as settled
    - token savings never come from shortening what the Developer reads
  - Every skill and agent under `core/` that asks the Developer a question refers to that file: brain-storm, behavior-spec, work-planner, pull-work, adr-writer, conventional-commit, and the `planner` agent. Only the `onboard-project` and `agents-md` skills (and their reference files) may name `AGENTS.md`, because they assess or write a Project Repo's own `AGENTS.md`; no other file under `core/` refers to it.
  - No Workflow Core skill or agent requires `AGENTS.md` to exist in order to run. `agents-md` creates one when absent; `onboard-project` reports it missing as a finding.
  - `junior-engineer`, `senior-engineer`, `test-author`, `test-reviewer`, and `repo-scout` never ask the Developer; they stop and report to their caller.
  - Skill-specific question formats (brain-storm's question format, behavior-spec's Conversation) add to the rules and never contradict them. A Checkpoint (R23) counts as one question.
- Examples:
  - Given Workflow Core copied from `core/` into a repository without `AGENTS.md` (home-repo-workflow R47), when its files under `.github/` are searched for `AGENTS.md`, then every matching file is under `.github/skills/onboard-project/` or `.github/skills/agents-md/`, and each asking skill and agent names the rules file.
  - Given a repository without `AGENTS.md`, when `/agents-md` runs, then it creates one and does not stop for its absence; when `/brain-storm` runs there, it proceeds with no mention of `AGENTS.md` (failure boundary: no other skill is blocked).
  - Given a new reference to `AGENTS.md` in `core/skills/pull-work/SKILL.md`, when files are searched, then the match is outside the two named skills and the rule is violated.

### R23 - A Checkpoint is one bundled question
- Rules:
  - Checkpoints are: `Setup-Card Approval` in Plan mode, `Phase Review`, and an `ADR candidate` raised by `Revise` when no `Phase Review` follows (all three in `/work-planner`, or `Setup-Card Approval` in the `planner` agent), plus `Branch Landing` in `/pull-work` when all modified `Product`s on the `Working Branch` are green (R135) or in `/retire-product` when its pre-landing checks pass (R143). Each runs as one bundled question under `.github/user-interaction.md`.
  - `core/user-interaction.md` and the workflow skills carry no conflicting rule stating that Phase completion is always a question-free stop; Phase completion stops without a question only when a sibling `Product` modified on the `Working Branch` is still mid-`Phase` (R135).
  - For planning Checkpoints (`Setup-Card Approval`, `Phase Review`, `Revise` `ADR candidate`), a Checkpoint presents every item at once, each with a label (card ID such as `S03`, ADR candidate such as `A1`, not-expressible scenario by its scenario ID), then asks one question: approve all, or name items.
  - Approve all -> every item is approved and the run continues with no further question.
  - Naming items -> unnamed items are approved; named items are discussed one at a time in the order named, following R22. Each ends approved, changed and approved, or rejected. After the last one, the Checkpoint completes without asking the bundle again.
  - A change agreed for a named item that alters another item's tests or Decisions adds that item to the discussion.
  - For `Branch Landing` (R135), the Checkpoint presents the landing summary at once and asks one question with two choices: `approve` or `hold`.
- Failure:
  - `core/user-interaction.md`, `/work-planner`, `/pull-work`, or `/retire-product` omits `Branch Landing` from the Checkpoint list or keeps a blanket question-free Phase completion stop rule -> violates R23.
- Examples:
  - Given a Phase Review with S01-S04 and A1, when the Developer answers "approve", then exactly one question was asked and S01-S04 are `ready`.
  - Given the same Checkpoint, when the Developer answers "S03", then S01, S02, S04, and A1 are approved and the next message is one question about S03 only.
  - Given the answer "A1 and S02", then A1 is discussed first, then S02, one question at a time.
  - Given all modified `Product`s on `workflow/calc-p01` pass `Gate` and `Review`, when `/pull-work calc` finishes Phase P01, then it presents `Branch Landing` as one bundled Checkpoint asking `approve` or `hold` rather than stopping without a question.
  - Given `core/user-interaction.md` still states that Phase completion always stops with no question and omits `Branch Landing`, when `/pull-work`'s Checkpoint rules in `core/user-interaction.md` are checked, then R23 fails (failure).

### R29 - Glossary defines the 13 core workflow terms
- Data: `.workflow/language.md` contains `## Terms` (the 13 added terms plus every other active term) and `## Retired`, in Glossary format (`` - `Term` - meaning `` with optional `Avoid:`, `States:`, `Code:` parts).
- Rules:
  - `.workflow/language.md` defines all 13 added workflow terms: `Behavior Spec`, `Plan`, `Phase`, `Slice`, `Card`, `Scenario`, `Tier`, `Gate`, `Phase Review`, `Setup-Card Approval`, `Oracle`, `Traceability`, and `ADR`.
  - `Slice` (thin vertical unit of observable behavior) and `Card` (closed-world work brief in a Phase file) remain two separate canonical terms; no merged `Slice Card` term exists.
  - `Language Add-on` records `Code: language-addons/`.
  - Total Glossary term count is neither fixed nor capped by R29: later Sessions may add terms. Above 150 Terms `workflow-check` reports an `excess/glossary-size` warning, which does not fail R29 (workflow-check R90).
  - Running `node core/tools/workflow-check/bin/workflow-check.mjs` on the Workflow Folder exits `0` with `0 errors`, and reports zero error Findings on `.workflow/language.md`. Warning Findings on `.workflow/language.md` do not fail R29.
- Failure:
  - any of the 13 terms missing, `Slice` and `Card` merged, invalid entry syntax, duplicate or conflicting Glossary term, or any `workflow-check` error Finding -> rejected as `glossary-invalid`; Workflow Folder stays unchanged and downstream stages do not proceed until corrected.
- Examples:
  - Given `.workflow/language.md` containing all 13 added terms with `Slice` and `Card` defined separately and `Language Add-on` pointing to `Code: language-addons/`, when `workflow-check` runs, then exit code is `0` and stdout ends with `workflow-check: 0 errors, ...`.
  - Given `.workflow/language.md` with 151 terms including all 13 added terms and no error Finding, when checked against R29, then `workflow-check` reports one `excess/glossary-size` warning, exits `0`, and R29 passes acceptance.
  - Given `.workflow/language.md` missing `Oracle` or merging `Slice` and `Card` into `Slice Card`, when checked against R29, then it fails acceptance (failure).

### R30 - Rename `language-skills/` to `language-addons/` and update active references
- Data:
  - Exempt locations: `.workflow/sessions/` (every Session file) and `.workflow/specs/` (every Behavior Spec). These are the only places that may still name `language-skills`.
  - Active file: any tracked file outside the exempt locations.
- Rules:
  - `language-addons/` exists at the repository root and holds every stack Language Add-on folder (`language-addons/<stack-id>/<skill>/`); `language-skills/` does not exist.
  - R30 requires no shared folder under `language-addons/`; home-repo-workflow R130 owns the removal of `language-addons/mutation-testing/`.
  - No active file contains the string `language-skills`. This one repository-wide rule covers `.workflow/language.md` (`Code: language-addons/` on `Language Add-on`), every file inside `language-addons/`, every skill, agent, tool, and test, and every human-facing prose doc such as `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, and `docs/walkthrough-csharp.md`.
  - R30 places no rule on the wording, links, or command paths of any human-facing prose doc (R139). It names no doc as a `Tracked Doc` and adds no tag line.
  - Add-on-internal relative links (such as `references/BASELINE.md`, `references/ENFORCEMENT.md`, and `scripts/mutation-gate.mjs`) stay relative to the add-on's own skill folder.
  - Prior Session files are never modified or deleted; historical `language-skills/` references in them remain untouched. Prior Session files are `context-2026-11-20-1124.md`, `context-2026-11-21-1442.md`, `context-2026-11-21-1750.md`, and `context-2026-11-21-1859.md` in `.workflow/sessions/`. Adding new Session files to `.workflow/sessions/` does not violate this rule.
  - The acceptance suites under `core/tools/workflow-check/tests/acceptance/` and `core/tools/workflow-core/tests/acceptance/` pass.
- Failure:
  - `language-skills/` still exists, `language-addons/` is missing any stack add-on folder, any active file contains `language-skills`, any prior Session file is modified, or an acceptance suite fails -> rejected as `rename-incomplete`.
- Examples:
  - Given the renamed repository, when checked, then `language-addons/csharp/`, `language-addons/node-javascript/`, and `language-addons/node-typescript/` exist, `language-skills/` does not exist, zero files outside `.workflow/sessions/` and `.workflow/specs/` contain `language-skills`, and both acceptance suites pass.
  - Given this spec's own R30 text and a new Session file both containing `language-skills`, and no other file containing it, when checked against R30, then R30 passes because both files sit in exempt locations.
  - Given the repository after home-repo-workflow R130, with no `language-addons/mutation-testing/` folder, when checked against R30, then R30 passes.
  - Given `docs/walkthrough-typescript.md` or `.workflow/language.md` still containing `language-skills`, when checked against R30, then it fails acceptance as `rename-incomplete` (failure).
  - Given `.workflow/sessions/context-2026-11-21-1442.md` edited to replace `language-skills/` with `language-addons/`, when checked against R30, then it fails acceptance because prior Sessions are immutable (failure).
  - Given a new Session file `.workflow/sessions/context-2026-11-25-1955.md` added and the four prior Session files unchanged, when checked against R30, then it passes acceptance.

### R32 - Align Workflow Core `core/` prose without a duplicate glossary
- Rules:
  - Applies to Workflow Core skills, agents, and interaction rules under `core/` (`core/skills/**`, `core/agents/**`, and `core/user-interaction.md`).
  - Prose uses canonical Glossary terms consistently (`Workflow Core`, `Language Add-on`, `Setup-Card Approval`, `Phase Review`, `Card`, `Slice`, `Gate`, `Oracle`), matched case-insensitively so existing lowercase markers required by locked `workflow-core` tests (`setup-card approval` in `core/user-interaction.md` and `setup-card` in `core/agents/planner.agent.md`) remain intact.
  - Prose contains zero occurrences of avoided workflow synonyms (`language skill` / `language skills`, `core workflow`, `toolkit`, `approval step`, `validation step`, `design doc`, `language file`, `dictionary`, `flaky test`, `legacy failure`, `slice card` / `slice cards`) or variant Checkpoint labels (`Setup-Card Checkpoint`, `setup-card Checkpoint`, `Phase Review Checkpoint`, `phase review approval`).
  - Backticked compatibility literals (such as `` `deferred-to-PRD` `` in `core/skills/behavior-spec/SKILL.md`), format exclusion lists (such as `SPEC-FORMAT.md`'s `## Exclude`), and test fixtures under `core/tools/` are exempt from the prose word ban.
  - No duplicate workflow-terms glossary file (such as `language.md`, `glossary.md`, or `workflow-terms.md`) exists anywhere under `core/`; format templates (such as `core/skills/brain-storm/references/LANGUAGE-FORMAT.md`) remain.
  - Existing `workflow-core` and `workflow-check` acceptance suites pass.
- Failure:
  - any `core/` skill, agent, or interaction-rules file retains a forbidden variant label or avoided synonym in prose, or any duplicate workflow-terms glossary file exists under `core/` -> rejected as `core-vocabulary-drift`.
- Examples:
  - Given `core/agents/planner.agent.md`, `core/skills/work-planner/SKILL.md`, `core/skills/pull-work/SKILL.md`, `core/agents/junior-engineer.agent.md`, `core/agents/senior-engineer.agent.md`, and `core/agents/test-author.agent.md`, when inspected, then zero occurrences of `setup-card Checkpoint`, `Phase Review Checkpoint`, `phase review approval`, or `slice card` exist, and no workflow-terms glossary file exists under `core/`.
  - Given `core/workflow-terms.md` added or `slice card` left in `core/agents/senior-engineer.agent.md`, when checked against R32, then it fails acceptance (failure).

### R33 - `pull-work`, `test-author`, and `test-reviewer` require `.workflow/language.md`
- Rules:
  - `core/skills/pull-work/SKILL.md`, `core/agents/test-author.agent.md`, and `core/agents/test-reviewer.agent.md` each declare `.workflow/language.md` as a required input for product vocabulary.
  - Both `work-planner` (Phase Review) and `pull-work` (Fixture Repair) pass `.workflow/language.md` by path alongside the spec path when dispatching `test-author` or `test-reviewer`.
  - In `pull-work` Preflight (after argument syntax parsing per `workflow-core` R93 and R94, and before the `bug:` redirect, plan selection, any other planning-due redirect, routing on `Next`, or dispatching any subagent): if `.workflow/language.md` is missing, `pull-work` stops immediately, names `.workflow/language.md` as missing, and redirects the Developer to `/brain-storm` (for example: `Missing required Glossary at .workflow/language.md. Run /brain-storm to establish it before continuing with /pull-work.`).
  - If `test-author` or `test-reviewer` runs when `.workflow/language.md` is missing, it stops without writing tests or approving a repair and reports the missing `.workflow/language.md` to its caller (never asking the Developer, per `workflow-core` R22).
- Failure:
  - `.workflow/language.md` missing when `/pull-work` runs -> rejected as `glossary-missing`; stops and redirects to `/brain-storm`; working tree, Plan, and Phase files stay unchanged; no subagent is dispatched; `/pull-work` works normally once `/brain-storm` creates `.workflow/language.md`.
  - `.workflow/language.md` missing when `test-author` or `test-reviewer` runs -> stops and reports to caller; no test files or approvals are written.
  - any of the three files omits `.workflow/language.md` as a required input, or `pull-work` omits the missing-Glossary `/brain-storm` redirect -> rejected as `contract-missing`.
- Examples:
  - Given a repository with `.workflow/language.md`, when `work-planner` (Phase Review) or `pull-work` (Fixture Repair) dispatches `test-author` or `test-reviewer`, then `.workflow/language.md` is passed by path alongside the spec path and execution proceeds.
  - Given a repository with no `.workflow/language.md`, when `/pull-work` runs, then it stops before routing or dispatching, names `.workflow/language.md` as missing, redirects to `/brain-storm`, and leaves all Plan, Phase, and repository files unchanged (failure).
  - Given `/pull-work calc bug: total ignores negatives` in a repository without `.workflow/language.md`, when run, then it prints the missing-Glossary `/brain-storm` redirect instead of the `/work-planner` defect redirect, and nothing changes (failure).
  - Given `/pull-work bug:` (empty description) in a repository without `.workflow/language.md`, when run, then argument validation still shows `/work-planner [<slug>] bug: <description>` (workflow-core R93) and leaves all files unchanged (failure).

### R34 - `adr-writer` and `repo-scout` read `.workflow/language.md` optionally; `junior-engineer` and `senior-engineer` stay closed-world
- Rules:
  - `core/skills/adr-writer/SKILL.md` (under `## Inputs`) and `core/agents/repo-scout.agent.md` each declare `.workflow/language.md` as an optional input: when present, they read it and use its canonical terms; when absent, they proceed without stopping, redirecting, or reporting an error and skip Glossary grounding.
  - `core/agents/junior-engineer.agent.md` and `core/agents/senior-engineer.agent.md` stay closed-world: neither contains a reference to `.workflow/language.md` or a Glossary read step; canonical names reach them only through each Card's `Decisions`.
- Failure:
  - `adr-writer` or `repo-scout` omits `.workflow/language.md` as an optional input or stops when `.workflow/language.md` is absent -> rejected as `contract-mismatch`.
  - `junior-engineer.agent.md` or `senior-engineer.agent.md` references `.workflow/language.md` or instructs reading the Glossary -> rejected as `closed-world-breach`.
- Examples:
  - Given a repository with no `.workflow/language.md`, when `adr-writer` (ad hoc) or `repo-scout` runs, then it proceeds without stopping and skips Glossary grounding.
  - Given `core/agents/junior-engineer.agent.md` and `core/agents/senior-engineer.agent.md` inspected for `.workflow/language.md` or a Glossary read step, then zero matches exist; adding `.workflow/language.md` as an input to `senior-engineer.agent.md` fails acceptance (failure).

### R92 - `/work-planner` plans, `/pull-work` executes
- Rules:
  - `/work-planner` runs every planning mode and its Checkpoints: Plan, Setup-Card Approval, setup Card builds (R96), Phase Review, Revise, Reconcile, Defect, and Carry-forward verification/closing (R119, R120). `/pull-work` runs only Dispatch, Fixture Repair, Gate, Review, Triage, and `Branch Landing` (R23, R135), and never loads `work-planner`.
  - `Next` is executable when it is `fixture repair SNN`, or `PNN S..` naming only Cards that are not `setup` Cards.
  - `/work-planner` runs modes back to back (for example Plan, then setup builds, then Phase Review) until `Next` is executable, `done`, `carry-forward`, `carry-forward PNN`, a stop in pull-work's Escalate Only list, or a `Card Check` that failed twice (R174, R176). It never dispatches a `build`, `fix`, `verify`, or `test-fix` Card, and never runs Fixture Repair, Gate, Review, Triage, or `Branch Landing`.
  - When `Next` becomes executable, `/work-planner` commits, gives its brief, and ends with the line `Continue: run /pull-work <slug> in a fresh Conversation.`
  - Invoked with no planning due (`Next` executable, or `running ...`, `gate PNN`, `review PNN`, `triage PNN`) and an unchanged spec, `/work-planner` changes nothing and prints `Nothing to plan for <slug>: Next: <Next line>.` followed by the `/pull-work` Continue line. With `Next: done` and an unchanged spec, it reports the plan complete and changes nothing.
  - When Review, Triage, a `Late Fix` stop (R201), or a Dispatch stop sets `Next` to `phase review PNN` or `blocked SNN`, `/pull-work` commits and stops with `Continue: run /work-planner <slug> in a fresh Conversation.`
  - When `/pull-work` completes a Phase (after approved `Branch Landing` on `main`, or when holding on a `Working Branch` for an unfinished sibling `Product` per R135) with `Next: plan PNN+1` or `Next: carry-forward` (R120), its brief ends with the same `/work-planner` Continue line; in the Home layout the skill-review line (skill-review R66) follows it and stays last. At `Next: done` (after approved `Branch Landing`) it reports the plan complete and prints no Continue line.
- Examples:
  - Given a `standard`-lane spec with no plan, when `/work-planner calc` runs and the Developer approves Phase Review, then HEAD is the `docs(calc): start P01` commit, `Next` is `P01 S01` (or the first ready Cards), `git status --porcelain` is empty, no `build` Card's `Files` changed, and the last line is `Continue: run /pull-work calc in a fresh Conversation.`
  - Given `Next: P02 S03`, when `/work-planner calc` runs, then nothing changes and it prints `Nothing to plan for calc: Next: P02 S03.` and `Continue: run /pull-work calc in a fresh Conversation.`
  - Given P02 completes and lands in the Home layout with `Next: plan P03`, when `/pull-work` stops, then its last two lines are `Continue: run /work-planner calc in a fresh Conversation.` and `Next: run /skill-review to review this Phase's Conversations.`
  - Given Triage adds a `build` Card and sets `Next: phase review P02`, when `/pull-work` stops, then HEAD holds the Triage commit, the tree is clean, and the last line is the `/work-planner` Continue line.

### R93 - `/pull-work` redirects due planning in one turn
- Rules:
  - Planning is due in `/pull-work` when: the arguments contain `bug:`; the selected candidate is a spec with no plan; `reconcile-check` reports the selected plan's spec `changed`; `Next` is `plan PNN`, `phase review PNN`, `blocked SNN`, `carry-forward`, or `carry-forward PNN` (R119, R120); or `Next` names a `setup` Card that is not `completed` — except when `/pull-work` is on a `Working Branch` with unlanded commits (`main..HEAD` non-empty) where every modified `Product` is green (`done`, `plan PNN+1`, or `carry-forward`), in which case `/pull-work` runs `Branch Landing` (R135) instead of redirecting or reporting complete.
  - Preflight order: argument parsing, Glossary check (workflow-core R33), `bug:` redirect, branch check/resume from `main` and clean `main` sync (R133, R134), plan selection, the other planning-due checks, then the clean-tree check. A planning-due redirect therefore happens whatever the working tree holds when no branch switch is required; `/work-planner` applies its own Preflight.
  - Planning due -> in the same turn, with no question, no file change, no commit, and no subagent dispatch, `/pull-work` prints exactly:
    - `Planning is due for <slug>: <reason>.`
    - `Continue: run /work-planner <slug> in a fresh Conversation.`
  - `<reason>` is one of: `Next: plan PNN`, `Next: phase review PNN`, `Next: blocked SNN`, `Next: carry-forward`, `Next: carry-forward PNN`, `setup Card SNN is not built`, `the spec has no Plan`, `the spec changed since the Plan last reconciled`.
  - A `bug:` argument redirects before plan selection and prints `Planning is due: defect report.` and `Continue: run /work-planner <slug> bug: <description> in a fresh Conversation.`, with the slug only when one was given and the description verbatim. An empty description prints the usage line `/work-planner [<slug>] bug: <description>` instead.
  - The plan-selection question (several candidates, no slug) is the only question a planning-due `/pull-work` may ask, and it precedes the redirect.
- Failure: a planning-due `/pull-work` leaves HEAD, the working tree, `plan.md`, and every phase file unchanged.
- Examples:
  - Given `Next: phase review P03` and P03's acceptance tests awaiting approval uncommitted, when `/pull-work calc` runs, then it prints `Planning is due for calc: Next: phase review P03.` and `Continue: run /work-planner calc in a fresh Conversation.`, and `git status --porcelain` lists the same files as before.
  - Given `Next: carry-forward` on `main`, when `/pull-work calc` runs, then it prints `Planning is due for calc: Next: carry-forward.` and `Continue: run /work-planner calc in a fresh Conversation.`, and nothing changes.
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
    3. branch state check: if on `main` with a matching existing `Working Branch` for `<slug>`, switch when clean or stop if dirty/ambiguous (R133); if on a clean `Working Branch`, sync moved `main` (R134)
    4. plan selection over the R20 candidates (slug, the only candidate, or one question listing each with its `Next`); no candidate and no spec redirects to brain-storm
    5. clean-tree check: `git status --porcelain` may list only, at `Next: phase review PNN`, the active phase's acceptance tests awaiting approval (Phase Review resumes by presenting their existing diff), or the `Files` of a `setup` Card interrupted mid-build (the build resumes, R96). Anything else stops, lists the files grouped by folder, recommends `/conventional-commit` or `git stash`, and changes nothing
    6. `reconcile-check`; on `changed`, Reconcile (R20) runs before any other mode (cutting a `Working Branch` off `main` per R133 before committing when active Phase work starts)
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
  - A nested Git repository is never deleted by that revert. R99's **Nested repository** rules apply to a `setup` Card's stop too: when one is left in place, the Card is `blocked` on that stop, with no tightening and no second dispatch.
  - First stop on a Card in a run: `/work-planner` tightens the Card (pins the Decisions or `Do not` lines the stop showed missing) and dispatches it once more.
  - Second stop on that Card in the same run, or a first stop caused outside the repository (a missing tool, network, credential, or permission): the Card is `blocked` with a diagnosis on the Card, `Next: blocked SNN`, a `docs(<slug>)` commit holds `plan.md` and the phase file, and `/work-planner` stops with a brief naming the cause and what the Developer must do, ending with `Continue: run /work-planner <slug> in a fresh Conversation.` No question is asked.
  - When every setup Card is `completed`, the same run continues into Phase Review.
  - A later `/work-planner` run at `Next: blocked SNN` runs Revise; the setup Card again gets at most one retry in that run.
- Failure: after a blocking stop, every product file and Oracle path equals HEAD before the build, and the tree is clean, except for a nested Git repository left in place (R99).
- Examples:
  - Given approved setup Card S01 whose first build passes, when `/work-planner` continues, then HEAD holds `build(calc): <S01 slice name>` and the next message is the Phase Review Checkpoint.
  - Given S01 stops twice in one run, when `/work-planner` stops, then S01 is `blocked` with a diagnosis, `Next: blocked S01`, S01's `Files` equal their pre-build content, `git status --porcelain` is empty, and no third dispatch happened (failure).
  - Given S01's first stop reports `dotnet` is not installed, when `/work-planner` stops, then no retry happened and the brief names the missing tool (failure).
  - Given the first build of S01 stops and leaves a nested Git repository `vendor/lib/` holding a commit, when `/work-planner calc` handles the stop, then `vendor/lib/` and its commit are unchanged, S01's `Files` equal HEAD, no second dispatch happened, S01 is `blocked`, and the brief prints `Left in place: vendor/lib/` (failure).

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
  - After every `junior` and `senior` Card returns, `/pull-work` runs the materialized `Done when` command (exit 0 with the expected test count), `git diff --exit-code <Tests locked> -- <Oracle>`, and `fixture-leak` (R148); a `fixture-leak` exit 1 passes its hits as clues to the next `Review` (R148), sets no `Review` line, and the slice still completes. A `main` Card gets the `Done when` and Oracle checks. With a `Lint Config`, `Done when` includes the focused check of R193 for every Tier.
  - Any failed check is a stop handled by R99.
  - `junior-engineer` and `senior-engineer` are closed-world: they read the Card, not the Glossary (workflow-core R34).
- Examples:
  - Given `senior-engineer` edits `src/registry.js` outside S05's `Files`, when it returns, then the edit is reverted and S05 follows R99's stop path (failure).
  - Given a `senior` Card whose product code contains a non-contract synthetic test literal, when `fixture-leak` exits 1, then the hit is passed as a `Review` clue into the Phase's initial `Review` sweep, no `Review:` flag is written, and the slice completes.

### R99 - Escalation ladder in `/pull-work`
- Rules:
  - **Junior stop** (agent stop, failed post-Dispatch check, out-of-`Files` edit, or `Oracle` change on a `junior` Card): every uncommitted change of that Card is reverted to HEAD, and the Card is dispatched once to `senior-engineer` with `junior-engineer`'s stop report. Its `Tier` line is unchanged; the brief names the escalation. A pass completes the slice normally.
  - **Senior stop** (a stop on a `senior` Card, or on an escalated Card's `senior-engineer` dispatch): `/pull-work` keeps the stop report, check output, and the Card's diff, then reverts every uncommitted change of that Card to HEAD, including out-of-`Files` and `Oracle` edits. It never implements the Card's code inline. Then:
    - **Outside cause** (missing tool, network, credential, or permission): no `Phase Lead` dispatch and no retry; the Card takes the blocked path, and the brief names the cause and what the Developer must do.
    - **Any other cause**: `/pull-work` dispatches `phase-lead` (R145) once for that stop, with the Card, every stop report so far, the check output, the kept diff, the spec path, and `.workflow/language.md`. `Phase Lead` returns exactly one outcome:
      - `retry`: contract-preserving guidance. It may add non-`Oracle`, non-`.workflow/` paths to the Card's `Files` and add facts to its `Decisions` that the spec and Glossary already fix; every such change is written to the Card in the phase file. With a `Lint Config`, an added path follows R194 and R195, and is never a lint or format settings file (R197). A fresh `senior-engineer` (new context, never the failed one) then gets the Card and the guidance.
      - `fixture repair`: the stop comes from a locked test or harness fault that needs zero assertion change, or from a listed public function (R214) that cannot do its work in its planned shape; R147 repairs it, and after approval and re-lock a fresh `senior-engineer` gets the Card.
      - `stop` with one trigger, `spec-gap`, `weakened-assertion`, or `adr-candidate` (R145): no retry; the Card takes the blocked path, and the brief names the trigger (`spec-gap` also prints a black-box `/behavior-spec <slug>` prompt naming the observable gap).
  - **Retry cap**: at most 2 fresh `senior-engineer` retries per Card per `/pull-work` run. A `senior` Card gets at most 3 `senior-engineer` dispatches and 2 `phase-lead` dispatches; an escalated `junior` Card gets at most 1 `junior-engineer` and 3 `senior-engineer` dispatches.
  - **Exhaustion (`Stall`)**: a stop on the last allowed `senior-engineer` dispatch reverts as above, dispatches no `phase-lead`, takes the blocked path, and prints `Stall: SNN stopped after 2 senior retries - <cause>`.
  - **Blocked path**: `/pull-work` writes `- **Diagnosis:**` on the Card (what stopped, each attempt with its `Phase Lead` outcome, and the cause), sets the Card `blocked` and `Next: blocked SNN`, commits `plan.md` and the phase file, and stops with `Continue: run /work-planner <slug> in a fresh Conversation.` An Escalate Only item asks its one question first.
  - **`main` Card stop**: reverts that Card's uncommitted changes and takes the blocked path with no agent dispatch.
  - **Isolation**: a stop on one Card never reverts another Card's `Files`.
  - **Nested repository**: a nested Git repository is a folder with its own `.git` that Git reports as one changed path: a clone, a `git init` folder with or without commits, a worktree folder, or a submodule. When a Card's changes are reverted and one is among the changed paths:
    - It is left in place, whoever created it and also when it lies inside the Card's `Files`: the folder, its files, and its commits stay exactly as they were. Only its entry in the Project Repo's staging area is set back to HEAD.
    - When it stands where HEAD has a file, it still stays, and that file is not restored.
    - Every other changed path of the Card is still reverted to HEAD, whatever the order of the paths. A nested repository never ends the revert early.
    - The Card then takes the blocked path on that stop: no `senior-engineer` escalation, no `phase-lead` dispatch, and no retry, whatever the stop's cause and the Card's `Tier`.
    - The brief and the Card's Diagnosis hold one line `Left in place: <path>/` per nested repository, in ascending path order. The brief then prints `Move or delete each folder above before the next run.` ahead of its `Continue:` line.
    - While the folder remains, the next `/work-planner` stops at its clean-tree check (R94), which lists it and changes nothing.
    - A nested repository inside another running Card's `Files` is that Card's change (Isolation): it is not touched, gets no line, and does not block this Card. One that Git ignores is not a changed path, so it is not touched and gets no line.
    - When `.git` is added to a folder whose files HEAD tracks, Git still reports those files one by one: they are reverted as usual, and the added `.git` is not touched. Mutation fix rounds follow R127 and R128 instead of this rule.
- Failure:
  - after a blocked path or `Stall`, the Card's `Files` and every `Oracle` path equal HEAD before its first Dispatch in the run, and `git status --porcelain` is empty. The only exception is nested Git repositories left in place: `git status --porcelain` then lists only those paths.
  - a retry of an outside cause, a third fresh `senior-engineer` retry, a resumed failed agent context, or inline implementation of a `junior` or `senior` Card -> violates R99.
- Examples:
  - Given `junior-engineer` stops on S03, when `senior-engineer` then passes S03, then HEAD is `feat(calc): <S03 slice name>` and S03 is `completed`.
  - Given `senior-engineer` stops on S03 because the locked test's child process inherits `NODE_TEST_CONTEXT`, when `phase-lead` returns `fixture repair`, then R147 repairs and re-locks the test with no assertion change, a fresh `senior-engineer` completes S03, and the Developer is asked nothing.
  - Given `senior-engineer` stops on S04 because `src/total.mjs` also needs `src/round.mjs`, when `phase-lead` returns `retry` adding `edit src/round.mjs` to S04's `Files`, then the phase file's S04 lists `src/round.mjs` and a fresh `senior-engineer` gets S04.
  - Given `phase-lead` returns `stop` with `spec-gap` for S04, when `/pull-work calc` acts, then no retry runs, S04 is `blocked` with a Diagnosis naming `spec-gap`, `Next` is `blocked S04`, and the brief prints a `/behavior-spec calc` prompt and the `/work-planner` Continue line (failure).
  - Given S05's first `senior-engineer` dispatch and 2 fresh retries all stop, and the last one also edited `README.md` outside `Files`, when `/pull-work calc` handles the third stop, then `README.md` and S05's `Files` equal HEAD, no `phase-lead` runs for that stop, S05 is `blocked` with a Diagnosis listing 3 attempts, the tree is clean, and the brief prints `Stall: S05 stopped after 2 senior retries - ...` (failure).
  - Given `senior-engineer` stops on S06 because `npm` cannot reach the registry, when `/pull-work calc` stops, then no `phase-lead` dispatch or retry happens, the brief names the network failure, and S06 is `blocked` (failure).
  - Given `junior-engineer` stops on S07 after editing S07's `src/total.mjs`, creating `zz.txt`, and creating the nested Git repository `nested/fix/` with a commit and the file `a.txt`, when `/pull-work calc` handles the stop, then `src/total.mjs` equals HEAD, `zz.txt` is gone, `nested/fix/`, its commit, and `a.txt` are unchanged, `git status --porcelain` lists only `?? nested/fix/`, no `senior-engineer` or `phase-lead` is dispatched, S07 is `blocked`, and the brief prints `Left in place: nested/fix/` (failure).
  - Given a stopped Card deleted the tracked file `src/a.mjs` and left a nested Git repository with a commit in a folder of that same name, when `/pull-work calc` reverts the Card, then the folder and its commit still exist and the brief prints `Left in place: src/a.mjs/` (failure).
  - Given a stopped Card left `nested/fix/` staged with `git add`, when `/pull-work calc` reverts the Card, then `nested/fix/` is no longer staged and its content and commits are unchanged (failure).

### R100 - Workflow Core stays free of stale terms; human-facing docs are `Tracked Doc`s
- Rules:
  - Checked files are `core/skills/**`, `core/agents/*.agent.md`, and `core/skills/work-planner/references/PHASE-FORMAT.md`. In them, the whole word `coder` occurs 0 times, and `delegate` occurs as a Tier value (backticked, or after `Tier:`) only on a line that also names `junior` (R97's former-value statement).
  - `core/agents/` has `junior-engineer.agent.md` and `senior-engineer.agent.md` and no `coder.agent.md`.
  - The phase format's Tier line lists `junior`, `senior`, and `main`.
  - `pull-work` names `/work-planner` as the next command for planning and never instructs loading `work-planner`; `work-planner` names `/pull-work` as the next command once `Next` is executable.
  - `README.md`, `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`, `core/agents/README.md`, and every `docs/phase-gate/*.md` are `Tracked Doc`s whose tag line (R139) names `workflow-core`.
  - `workflow-core`'s locked suites contain 0 assertions that read any of those `Tracked Doc`s. A locked scenario that only asserted on them is removed, and a mixed scenario keeps its other assertions under the same scenario ID. Both changes go through `test-fix` Cards with `Scope: assertion`, approved at Phase Review.
  - The full `workflow-core` acceptance suite passes.
- Failure:
  - a checked file still names `coder`, or uses `delegate` as a Tier value without naming `junior` -> R100 fails; the locked suite reports the file.
  - a listed doc has no tag line naming `workflow-core`, or a `workflow-core` locked suite still reads it -> R100 fails.
- Examples:
  - Given `core/skills/pull-work/SKILL.md` says `the coder agent`, when the `workflow-core` suite runs, then R100 fails naming that file (failure).
  - Given `core/skills/work-planner/SKILL.md` says "it delegates bulk reading", when the suite runs, then it passes (`delegate` is not a Tier value there).
  - Given `docs/walkthrough-node.md` still says `the coder agent` and carries `<!-- tracked-doc: workflow-core -->`, when the `workflow-core` suite runs, then it passes, and the next `Branch Landing` that modifies `workflow-core` checks that doc for staleness (R140).
  - Given `docs/phase-gate/05-review.md` has no tag line, when the `workflow-core` suite runs, then R100 fails naming that file (failure).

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
  - **Strict scope**: `Review Lens` findings and notes (R122, R145), casual manual smoke probes (R121), and freeform prose never enter `## Carry-forward`.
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

### R122 - Post-build `Review` runs three fixed read-only `Review Lens`es in parallel
- Data:
  - The three `Review Lens`es and their focus:
    1. `Contract & Edge Cases`: behavior that breaks the spec or a Card's `Decisions`, boundary and invalid inputs, and wrong output, exit code, or failure category.
    2. `Trust, OS & Resource Safety`: input crossing a trust boundary, shell, quoting, injection, and path handling, Windows and POSIX differences, leaked handles or processes, unbounded growth, and data loss.
    3. `Cross-File & Sibling Consistency`: sibling copies that handle the same case differently, a fix applied to one copy only, and broken contracts between files; it also receives the `fixture-leak` clues (R148).
  - A finding line is `<path>:<line> - <lens> - <what is wrong and why> - failing input: <concrete input>` or `... - proof: <concrete mismatch>` (for example `<pathA>:<line> vs <pathB>:<line>`, or a spec rule against a code line). A lens with no finding returns `none`.
  - A code `Phase` is a `Phase` with at least one completed `build`, `fix`, or `setup` Card whose `Files` names a path outside the `Oracle` and `.workflow/`.
- Rules:
  - **Every code `Phase`, once**: when the last planned Card is `completed`, and before the mutation step and the full suite (R170), `Review` runs the initial sweep on every code `Phase`, in both lanes, whatever `Review` lines its Cards carry (R148). A `Phase` that is not a code `Phase` dispatches no lens and completes `Review` clean.
  - **Parallel and read-only**: the initial sweep dispatches all three lenses in one parallel batch through `code-review` (Copilot CLI's built-in agent, Claude Code's `core/agents/code-review.agent.md`; home-repo-workflow R43), each with its lens name and focus, the diff (R137), the spec path, `.workflow/language.md`, and the `Phase`'s Card `Decisions`. No lens changes a file.
  - **No input or proof, no finding**: `code-review.agent.md` and `/pull-work`'s lens prompt (same text in both Harnesses) require a `failing input:` or `proof:` on every finding and omit style, naming, and preference. A returned note without one is dropped with the reason `no failing input or proof`; it is never written to `## Carry-forward`, `plan.md`, or `phase-NN.md`.
  - **`Lint Exception`s**: with a `Lint Config`, the `Contract & Edge Cases` lens also judges unplanned `Lint Exception`s (R198), the one exception to omitting style.
  - **Routing**: when all three lenses return `none` or only dropped notes, no `phase-lead` runs and `Review` completes. Otherwise every finding goes to `phase-lead` (R145); no finding goes to `## Carry-forward` (R120).
- Failure:
  - a note without `failing input:` or `proof:` -> dropped; nothing written to `## Carry-forward`, `plan.md`, or `phase-NN.md`; listed as dropped in the `Landing Audit` (R149).
  - a code `Phase` whose mutation step or full suite starts before all three lenses ran, or a lens that changes a file -> violates R122.
- Examples:
  - Given code `Phase` P04 on `workflow/calc-p04`, whose Cards carry no `Review:` line, when its last planned Card is `completed`, then `/pull-work calc` runs no full suite and dispatches the three lenses in one parallel batch, each naming its lens.
  - Given the three lenses all return `none`, when `Review` finishes, then 0 `phase-lead` dispatches happen and the mutation step starts.
  - Given a `verify`-only P05 whose Cards are all `completed` and have `Files: none`, when `Review` is due, then no lens runs and `Next` is `gate P05`.
  - Given lens 1 returns `src/parser.mjs:42 - Contract & Edge Cases - might overflow on large files` with no `failing input:` or `proof:`, when `/pull-work` processes it, then it is dropped, `## Carry-forward` is untouched, and no Card is created (failure).
  - Given lens 3 returns `scripts/a.mjs:18 - Cross-File & Sibling Consistency - unquoted path - proof: scripts/a.mjs:18 passes the path unquoted vs scripts/b.mjs:21 quotes it`, when `/pull-work` processes it, then it goes to `phase-lead`.

### R126 - `Workflow Core` owns the tool-blind `Mutation Contract`
- Data:
  - `Mutation Config`: the file `mutation.workflow.json` at the Project Repo root; one JSON object, either `{"addon": "none"}` or `{"addon": "<A>", "args": ["<arg>", ...]}`, each optionally with `waiverCap`. `addon` matches `[a-z0-9][a-z0-9-]*`. `args` is optional (default `[]`), an array of strings, and contains no `--since`. `waiverCap` is optional, a JSON integer `>= 0`. It has no effect, because `Waiver`s have no limit (R158); it stays allowed so that an existing file needs no edit, and only the Developer edits it. No other keys are allowed.
  - Mutation add-on: a skill folder named `<A>` whose `SKILL.md` has the line `- **Mutation stack:** <stack-id>` and which holds the gate script `scripts/mutation-gate.mjs`. Its `SKILL.md` may hold a `## Fix-round guardrails` section, whose top-level bullets are the add-on's fix-round guardrails (R156).
  - Gate result: the gate script's stdout is exactly one line holding one JSON object:
    - `files`: array of repo-relative production paths it mutated (may be empty)
    - `unitSuites`: array of repo-relative paths or globs of the unit suites that import at least one path in `files` (R161); non-empty whenever `survivors` is non-empty
    - `counts`: object with integer `killed` and `survived`, and optional integer `noCoverage`, `timeout`, `ignored`
    - `survivors`: array; each entry has `id` (string, the same across runs while the production file is unchanged), `file`, `line` (integer), `mutator`, `status` (`survived` or `no-coverage`; a tool that does not split coverage uses `survived` for both), and `diff` (non-empty string: the mutated code that replaces the original, R161)
    - `killedLines`: optional object that gives the line of each kill (R205). Each key is a path in `files`, and its value is an array of integers with one start line per killed or timed-out mutant in that file, repeats included. The number of entries over all keys equals `killed` plus `timeout`.
    - `cause`: `null`, or a non-empty string naming why the run is unusable
    - `log`: repo-relative path of the full native log, on disk and git-ignored
- Rules:
  - Resolution: in the Home layout (`WORKFLOW_HOME` set), `<A>` resolves only to a folder `<A>` under `$WORKFLOW_HOME/.workflow-core/language-addons/<stack-id>/`; in the copy layout, only to `.github/skills/<A>/`. Nothing else is read for resolution: not the Project Repo's `.github/skills/` in the Home layout, not the phase file, `AGENTS.md`, or any manifest. A folder without the `Mutation stack` line or the gate script does not resolve.
  - Invocation: `/pull-work` runs `node <resolved>/scripts/mutation-gate.mjs <args...> --since <ref>` from the Project Repo root without a shell, so each `args` string reaches the script as one literal argument. `<ref>` is a commit before every production change of the Phase, setup Cards included, or, for a `Late Fix` run (R203), the commit before that `Late Fix` (R137).
  - Exit codes: `0` complete with no unkilled mutant in scope, or nothing to mutate; `1` the run is unusable (tool missing or failed, incomplete run), with `cause` set; `2` complete with at least one entry in `survivors`.
  - Contract breach: any other exit code, stdout that is not one JSON line, `0` with survivors, `2` with no survivors, `1` with no `cause`, a survivor without a non-empty `diff` (detail `survivor <id> has no diff`), survivors with an empty `unitSuites` (detail `unitSuites is empty with survivors`), or a `killedLines` that breaks its rules (detail `result field killedLines is invalid`) -> handled as exit `1` with cause `gate script broke the Mutation Contract - <detail>`; a breach always stops the `Gate` (R127), also on the rerun after a fix round (R155) and on a `Late Fix` run (R203).
  - A gate run changes nothing that `git status --porcelain` lists. A path that `git status --porcelain --untracked-files=all` lists after the run and did not list before it is a contract breach with detail `run changed the working tree`, whoever made the change: Workflow Core cannot tell the gate script's change from one that another session made during the run. When another breach of this rule list also applies, that breach's detail is the one printed.
  - Workflow Core never reverts, deletes, moves, stages, or commits such a path. It stays exactly as the run left it, and the stop prints `Changed during the mutation run: <path>` for each one, in ascending path order (both paths of a rename; a nested Git repository or worktree folder is one path ending in `/`, and nothing inside it is listed or touched).
  - The Project Repo holds no gate script or command of its own: the `Mutation Config` names a logical add-on and arguments only, and Workflow Core runs no command from the `Mutation Config`, the phase file, or any repo manifest.
  - `Workflow Core` names no mutation tool: in the `Personal.Workflow` source, `core/**` contains 0 case-insensitive matches of `stryker`, `gremlins`, or `cargo-mutants` (copied add-ons in a Project Repo's `.github/skills/` are not Workflow Core).
  - The `Mutation Config` is invalid when it is not one JSON object, has a key other than `addon`, `args`, and `waiverCap`, has an `addon` that fails the pattern, has `args` that is not an array of strings or contains `--since`, or has a `waiverCap` that is not a JSON integer `>= 0`.
- Failure:
  - invalid `Mutation Config` -> no gate script runs; Plan mode follows R17, the Gate follows R127's stop.
  - unresolvable add-on -> no script outside the trusted roots runs.
  - a path that appears during a gate run -> the `Gate` stops (R127); the path keeps its content and its state in `git status --porcelain`.
- Examples:
  - Given the copy layout, `mutation.workflow.json` `{"addon": "stryker-javascript", "args": ["--config", "stryker.config.json"]}`, and `.github/skills/stryker-javascript/scripts/mutation-gate.mjs`, when the Gate runs, then that script receives exactly `--config`, `stryker.config.json`, `--since`, `<ref>`.
  - Given the same config in the Home layout and a `stryker-javascript` folder only in the Project Repo's `.github/skills/`, when the Gate runs, then no script runs and the Gate stops with cause `add-on 'stryker-javascript' is not installed` (failure).
  - Given `{"addon": "../../tools/evil"}`, when read, then it is invalid and no script runs (failure).
  - Given `{"addon": "stryker-javascript", "args": ["; rm -rf ."]}`, when the Gate runs, then the gate script receives `; rm -rf .` as one argument and no shell interprets it.
  - Given a gate script that exits `0` with a non-empty `survivors`, when the Gate runs, then it stops with cause `gate script broke the Mutation Contract - exit 0 with survivors` (failure).
  - Given a Phase whose changed production files are not in the add-on's scope, when the gate script runs, then it exits `0` with `files: []`.
  - Given `{"addon": "stryker-node-esm", "waiverCap": -1}` or `{"addon": "stryker-node-esm", "waiverCap": "5"}`, when read, then it is invalid with detail naming `waiverCap` and no script runs (failure).
  - Given a gate script that exits `2` with survivor `src/total.mjs:12:9:ConditionalExpression` carrying no `diff`, when the Gate runs, then it stops with `Mutation stopped: gate script broke the Mutation Contract - survivor src/total.mjs:12:9:ConditionalExpression has no diff` (failure).
  - Given a gate result with 41 killed and a `killedLines` that holds 40 entries, when the mutation step reads it, then it stops with `Mutation stopped: gate script broke the Mutation Contract - result field killedLines is invalid` (failure).
  - Given a clean tree and a gate script that exits `0` with `files: []`, when `notes.md` is created and the tracked `README.md` is edited while it runs, then the Gate stops with `Mutation stopped: gate script broke the Mutation Contract - run changed the working tree`, prints `Changed during the mutation run: README.md` and then `Changed during the mutation run: notes.md`, and both files keep their new content (failure).
  - Given the same gate script, when a nested Git repository `.worktrees/fix/` holding a commit and the file `a.txt` is created while it runs, then the Gate stops with the same cause, prints exactly one `Changed during the mutation run: .worktrees/fix/` line, and the folder, its commit, and `a.txt` are unchanged (failure).

### R127 - The mutation step acts on `exit 0` and `exit 1`
- Rules:
  - The mutation step runs once per `Phase`, after `Review` completes (R122) and before the full suite (R170). It runs only when the phase Gate's mutation line is enabled (R17). With `mutation: none` or `mutation: skipped - ...`, it runs no gate script and the Brief prints `Mutation: none` or `Mutation: skipped - <cause>`.
  - With an enabled line and a `Mutation Config` that is now `{"addon": "none"}`, it runs no gate script and prints `Mutation: skipped - Mutation Config is none`.
  - Before the gate script runs, the `Waiver File` is checked (R157). Survivors that match a `Waiver` (R158) and survivors on unchanged lines (R205) are removed from the result. An `exit 2` whose survivors are all removed is handled as `exit 0`.
  - `exit 0` -> `/pull-work` continues to the full suite, and the Brief holds the mutation summary. The same summary is printed after an `exit 2` once its fix round has ended (R128):
    - `Mutation: <A> - <n> files, <killed> killed, <u> unproven survivors, score <s>% on changed lines`, where `<killed>` is the gate result's count, and `<u>` and the score follow R205. When R205 can only give an upper limit, the last part is `score at most <s>% on changed lines`.
    - with `files: []` the line is `Mutation: <A> - nothing to mutate`; with files but nothing to score (R205) it is `Mutation: <A> - <n> files, nothing to score on changed lines`
    - `Mutation log: <log>`
    - when the `Waiver File` holds at least 1 `Waiver` after the step: `Mutation waivers: <t> persisted, <w> matched this run, <n> new` (R158)
    - after a fix round: `Mutation fix round: closed <c> of <t> survivors, <e> equivalents` (R205)
    - one line per equivalent newly confirmed in this step (R129): `Equivalent: <id> - <reason>`; survivors removed by a persisted `Waiver` get no line
  - `exit 1` on the step's first gate run (including contract breaches and an enabled line whose `Mutation Config` is missing, invalid, or does not resolve), and any contract breach in a later run -> `/pull-work` stops: it reverts every uncommitted change made by the fix round and no other path, leaves `Next: gate PNN`, commits nothing for the mutation step (a formatting commit that R194 made before the round stays), and prints `Mutation stopped: <cause>`, `Log: <log>` (when a log exists), and, when paths appeared during the run (R126), its `Changed during the mutation run:` lines followed by `If another session made these changes, commit or move them, then rerun /pull-work <slug>.`, ending with `Continue: run /<A> in a fresh Conversation.` (the add-on's skill repairs its setup and `Mutation Config`). A non-breach `exit 1` on the rerun after the fix round follows R155, and one on a `Late Fix` run follows R203.
  - The changes made by the fix round are exactly: the fix Card and status changes in the `Plan`'s `plan.md` and phase file, the `Waiver File`, and the paths in the fix Card's `Files`. A revert of the mutation step restores only those paths. Any other uncommitted path stays as it is, and no nested Git repository or worktree folder is ever deleted.
  - `/pull-work` never edits the `Mutation Config`, and never classifies an `exit 1`.
- Failure:
  - `exit 1` stop -> `Mutation Config` and `Waiver File` byte-identical, `git status --porcelain` empty except for paths the round did not change, `Next` unchanged; the next `/pull-work` starts again at the mutation step and does not repeat `Review`. While such a path remains, that `/pull-work` stops at its clean-tree check (R94), which lists it and changes nothing.
- Examples:
  - Given an enabled line and a gate script that exits `0` with 3 files, 41 killed, 1 timeout, 0 survived, when the mutation step finishes, then the Brief holds `Mutation: stryker-javascript - 3 files, 41 killed, 0 unproven survivors, score 100.0% on changed lines` and the full suite starts.
  - Given a gate script that exits `1` with cause `@stryker-mutator/core is not installed`, when the mutation step runs, then `/pull-work` prints `Mutation stopped: @stryker-mutator/core is not installed`, `Next` stays `gate P03`, the tree is clean, no full suite runs, and the last line is `Continue: run /stryker-javascript in a fresh Conversation.` (failure).
  - Given fix Card S08 left an uncommitted edit in `tests/unit/total.test.mjs`, when another session creates `notes.md` during the rerun, then the step stops, `tests/unit/total.test.mjs`, `plan.md`, and the phase file equal HEAD, `git status --porcelain` lists only `?? notes.md`, and the last 3 lines are `Changed during the mutation run: notes.md`, `If another session made these changes, commit or move them, then rerun /pull-work calc.`, and `Continue: run /stryker-javascript in a fresh Conversation.` (failure).
  - Given another session creates `notes.md` and a nested Git repository `.worktrees/fix/` while `Mutation Reviewer` works, when it rejects S08's tests and they are reverted, then `tests/unit/` equals HEAD, both new paths still exist unchanged, and neither is in the round's commit (failure).
  - Given `mutation: skipped - no Mutation Config at mutation.workflow.json`, when the mutation step is due, then no gate script runs and the Brief prints `Mutation: skipped - no Mutation Config at mutation.workflow.json`.

### R128 - `exit 2` runs one unit-suite-only `fix` round
- Data: the round's **targets** are the first gate run's survivors that match no `Waiver` (R158) and lie on changed lines (R205). An **unproven** survivor is a target that is not killed, not confirmed equivalent (R129), and not settled by R204.
- Rules:
  - On `exit 2` with at least 1 target, `/pull-work` runs exactly one fix round per mutation step, in this order:
    1. **Fix Card**: one new `fix` Card (`Tier: senior`) in the phase file lists the targets (R153). Its `Files` are only paths matching the result's `unitSuites` that lie outside every `Plan`'s `Oracle`; it never edits a locked unit test (R213). When no such path exists, `Files` holds one new unit suite instead, listed as `create`, outside every `Oracle` at a path that the mutation run reads. Its `Done when` runs only the `unitSuites`, locked ones included, and that new suite (R150). It is dispatched once. It may claim a target `equivalent` with a reason instead of killing it. A claim covers every target with the same `Waiver` key (R159).
    2. **Checks**: the Card's R98 checks. They fail when the Card stops or changes a path outside its `Files`, such as production code, an `Oracle` path, a tool config, or the `Mutation Config`.
    3. **`Mutation Reviewer`** judges the new tests and the claims once (R129). `/pull-work` takes back each rejected test and saves each confirmed equivalent (R158).
    4. **Rerun**: the gate script runs once more (R126) when at least one new or changed test remains. Without one there is no rerun, and the first run's numbers stand.
  - **Taking back a rejected test**: the test case that holds a rejected assertion returns to its state before the round, and a new case is removed. The other new tests stay. When cases were taken back, the Card's `Done when` runs once more. When it fails, every test change of the round is reverted.
  - **The round never stops the `Phase`**: when the checks fail, or `Mutation Reviewer` returns no verdict, the round's test changes are reverted, its claims are not accepted, and the round is over. In every case the `Phase` continues in the same run with the unproven survivors counted (R205, R207). There is no second round, no `blocked` Card, and no redirect to `/work-planner`.
  - **Stray path while the engineer works**: a path outside the fix Card's `Files` and outside the `Plan`'s own folder that is added or changed between the Card's Dispatch and its checks fails the checks and is reverted to the Card's `Round base`, whoever made the change. A file added in that time is deleted, even when another session wrote it and has not committed it, such as a new Session or incubation note. When that session already committed the file, its commit stays. One exception: a committed change to the `Feature Queue` (R191) is not a stray path; it does not fail the checks and is not reverted. A nested Git repository or worktree folder is never deleted. Paths that appear during the gate run follow R126, and paths that appear while `Mutation Reviewer` works follow R127: both stay in place.
  - **Commit**: the round ends with one commit that holds `plan.md`, the phase file with the fix Card `completed`, the changed unit suites, and the `Waiver File` when R158 wrote it. Its subject is `test(<slug>): kill PNN mutation survivors` when a unit suite changed, otherwise `docs(<slug>): record PNN mutation round`. Test changes that `Mutation Reviewer` has not judged are never committed.
  - The mutation step runs again, with one new round, only when a Card that `/work-planner` added after the step changed code (R170).
  - R99's escalation ladder does not apply to mutation fix Cards.
- Failure:
  - failed checks or a missing verdict -> no unit-suite change committed, except R194's formatting commit; production code, `Oracle` paths, tool configs, and the `Mutation Config` equal HEAD before the round; the `Phase` continues.
  - a second mutation fix Card in one mutation step, or a `Phase` stopped because a survivor is unproven -> violates R128.
- Examples:
  - Given `exit 2` with target `src/total.mjs:12:9:ConditionalExpression`, when fix Card S08 adds a boundary assertion, `Mutation Reviewer` approves, and the rerun exits `0`, then HEAD is `test(calc): kill P03 mutation survivors` and the full suite starts.
  - Given 48 targets, when the round kills 35, 3 are confirmed equivalent, and the rerun exits `2` with the other 10, then no second fix Card is written, S08 is `completed`, the full suite starts in the same run, and the Developer is asked nothing.
  - Given `unitSuites` names the locked `tests/calc/unit/total.test.mjs` and the unlocked `tests/unit/total.test.mjs`, when fix Card S08 is written, then its `Files` holds only `tests/unit/total.test.mjs`, and its `Done when` runs both.
  - Given `unitSuites` names only the locked `tests/calc/unit/total.test.mjs`, when S08 is written, then its `Files` holds one `create` path outside every `Oracle`, and an S08 that edits the locked file fails its checks (failure).
  - Given S08 adds 3 test cases and `Mutation Reviewer` rejects an assertion in one of them, when the round continues, then that case is gone, the other 2 stay, the rerun measures only those 2, and the commit holds only those 2.
  - Given S08 edits `src/total.mjs`, when its checks run, then `src/total.mjs` and `tests/unit/` equal HEAD before the round, no `mutation-reviewer` and no rerun runs, and the full suite starts with every target counted as unproven (failure).
  - Given S08 is with `senior-engineer`, when another session creates the uncommitted file `.workflow/incubations/idea.md` and S08's checks then run, then `.workflow/incubations/idea.md` no longer exists, S08's test changes are reverted, and the full suite starts (failure).
  - Given the same running fix Card, when the Developer approves a `Relief` with `/queue` and its script commits `.workflow/feature-queue.json`, then S08's checks do not fail on that file, and the file keeps the `Relief`.

### R129 - `Mutation Reviewer` judges the fix round's tests and equivalence claims
- Rules:
  - `Mutation Reviewer` (`mutation-reviewer`) runs at most once per mutation step: after the fix Card's checks pass (R128), when the Card changed a test or made a claim. It never runs on a first-run `exit 0`, on an `exit 1`, after failed checks, or for a `Late Fix` run (R203).
  - It receives the round's targets, the uncommitted unit-suite diff, and each equivalence claim with its reason; it may read production code; it changes no file.
  - It rejects each new assertion that is brittle (pins incidental output such as formatting, ordering, or timing the spec does not require) or tautological (cannot fail for any production change). The rejection names the assertion and its test case. Every assertion that it does not reject is approved.
  - For each equivalence claim it searches for an input that makes the original and mutated code behave differently. Found -> the claim is rejected with that input, and `Phase Lead` settles it (R204). Not found -> the survivor is confirmed equivalent with a one-line reason. That confirmation is final: it is saved as a `Waiver` (R158), and nobody asks the Developer about it.
  - A run that returns no verdict confirms no claim and approves no test (R128). It is not dispatched again.
- Failure:
  - a question to the Developer about a confirmed equivalent, or a second `mutation-reviewer` dispatch in one mutation step -> violates R129.
- Examples:
  - Given a first gate run that exits `0`, when the mutation step finishes, then no `mutation-reviewer` dispatch occurred.
  - Given S08's new test asserts the full error text including a timestamp, when `Mutation Reviewer` runs, then it rejects that assertion by name, and the test case is taken back before the rerun (failure).
  - Given a claim that `i < len` -> `i != len` is equivalent and the reviewer finds `len = -1` yields different behavior, when it returns, then the claim is rejected with input `len = -1`, no `Waiver` is written for it, and `phase-lead` gets it (failure).
  - Given 25 confirmed equivalents, when the mutation step finishes, then the Brief lists 25 `Equivalent:` lines, 25 equivalents are saved, and no question is asked.

### R133 - Active `Phase` work runs on a plain Git `Working Branch`, never on `main`
- Data:
  - `Working Branch` name created from `main`: `workflow/<slug>-p<NN>` (lowercase `<slug>` and two-digit Phase number, for example `workflow/workflow-core-p11`).
- Rules:
  - Plain Git branches only; zero Git worktrees (`git worktree`, `--worktree`); identical behavior across `Claude Code` and `Copilot CLI`, in Home and copy layouts, and in both `standard` and `small` lanes.
  - Active `Phase` work never runs on `main`.
  - **Starting from `main` in `/work-planner`**:
    - Before creating a branch, check for an existing `Working Branch` for `<slug>` (detection below): 1 match -> switch when clean (or stop if dirty); 2+ matches -> stop as ambiguous.
    - With 0 matching `Working Branch`es and a due mode that starts or modifies active `Phase` work (`Plan`, `Defect`, `Reconcile` adding or revising Phase work, `Setup Build`, `Phase Review`, `Revise`): verify the working tree is clean (`git status --porcelain` empty; if dirty, stop without creating a branch, stashing, or editing files), then create and switch to `workflow/<slug>-p<NN>` off `main` before writing or committing Phase files. `main` stays untouched.
    - Read-only stops (`Next: done` with unchanged spec, `Nothing to plan`) and metadata-only `main` operations (`Reconcile` with no new work, `Carry-forward` clearing/closing on `main` when no new Phase is added, or a `Plan` cross-plan baseline halt before `PNN` starts) stay on `main` and create no `Working Branch`.
  - **Continuing on a `Working Branch`**: whenever `HEAD` is on any local branch other than `main`, `/work-planner` and `/pull-work` stay on that checked-out branch across `Conversation`s and coupled `Product`s; they never cut a nested branch off it or switch away from it.
  - **Resuming from `main` in `/pull-work` (and `/work-planner` with `<slug>`)**:
    - Candidate `Working Branch`es for `<slug>`: local branches (excluding `main`) whose name is `workflow/<slug>` or matches `workflow/<slug>-*`, OR local `workflow/*` branches whose `main..branch` diff modifies `.workflow/plans/<slug>/plan.md`. For `/pull-work` invoked on `main` with no `<slug>`: all local `workflow/*` branches.
    - 1 candidate and clean working tree (`git status --porcelain` empty) -> switch to that `Working Branch` before reading `plan.md`, then continue (including R134 `main` sync).
    - 1 candidate and dirty working tree -> stop without switching, auto-stashing, or modifying files; list uncommitted files grouped by folder, name the target `Working Branch`, and recommend `/conventional-commit` or `git stash`.
    - 2+ candidates -> stop without switching or guessing; print `Ambiguous Working Branches for <slug>: <branch1>, <branch2>, ...` (or `Ambiguous Working Branches: <branch1>, <branch2>, ...` when no slug was given) and tell the Developer to switch to the intended branch or delete stale branches and rerun.
    - 0 candidates -> stay on `main` and run normal routing (planning-due redirect or complete report). If an in-flight legacy `Plan` on `main` has an executable `Next`, `/pull-work` refuses to execute on `main` and stops naming `main` and suggesting cutting `workflow/<slug>-p<NN>` off `main`.
  - Trust boundary: never auto-stash, never switch on a dirty tree, never force-push.
- Failure:
  - dirty working tree on `main` when creating or switching -> rejected as `dirty-tree`; `HEAD`, `main`, and uncommitted files unchanged; no branch created and no stash made.
  - 2+ matching `Working Branch`es on `main` -> rejected as `ambiguous-branch`; `HEAD` stays on `main`; every matching branch listed.
  - detached `HEAD` -> rejected as `detached-head`; prints `Detached HEAD stops /<command>: switch to main or a Working Branch and rerun.`; nothing changes.
  - local `main` branch missing -> rejected as `missing-main`; prints `Branch 'main' not found: /<command> requires a local 'main' branch.`; nothing changes.
  - executable `Next` on `main` with 0 matching `Working Branch`es -> rejected as `active-work-on-main`; `main` unchanged.
- Examples:
  - Given clean `main` and an amended `workflow-core-spec.md` (`standard` lane) or a new `small`-lane spec, when `/work-planner workflow-core` runs, then it creates `workflow/workflow-core-p11` off `main`, commits the Plan on that branch, creates 0 worktrees, and leaves `main` at its prior commit.
  - Given `main` with an uncommitted edit in `src/app.mjs`, when `/work-planner calc` runs to start P01, then it stops listing `src/: app.mjs`, creates no branch, creates no stash, and leaves `main` and `src/app.mjs` unchanged (failure).
  - Given `HEAD` is on `workflow/workflow-core-p11` and the Developer runs `/work-planner home-repo-workflow` for coupled work, when it runs, then it stays on `workflow/workflow-core-p11` and creates no second branch.
  - Given `HEAD` is on clean `main` and `workflow/calc-p02` exists, when `/pull-work calc` runs, then it switches to `workflow/calc-p02` before reading `plan.md` and resumes P02.
  - Given `HEAD` is on `main` with an uncommitted file `notes.txt` and `workflow/calc-p02` exists, when `/pull-work calc` runs, then it stops without switching or stashing and names `workflow/calc-p02` and `notes.txt` (failure).
  - Given `HEAD` is on clean `main` and both `workflow/calc-p01` and `workflow/calc-p02` exist, when `/pull-work calc` runs, then it stays on `main` and prints `Ambiguous Working Branches for calc: workflow/calc-p01, workflow/calc-p02` (failure).
  - Given detached `HEAD`, when `/pull-work calc` runs, then it prints `Detached HEAD stops /pull-work: switch to main or a Working Branch and rerun.` and changes nothing (failure).

### R134 - Clean `main` sync on `Working Branch` entry and before `Branch Landing`, stopping on conflicts
- Rules:
  - `main` has moved ahead when `main` is not an ancestor of `HEAD` on the `Working Branch`. When `main` is already an ancestor of `HEAD`, sync is a no-op.
  - Automatic `main` merge into the `Working Branch` runs at two points:
    1. On fresh `/work-planner` or `/pull-work` entry onto a clean `Working Branch` (`git status --porcelain` empty, including right after an R133 switch from `main`). When the `Working Branch` carries expected uncommitted files allowed by Preflight (Phase Review tests awaiting approval, interrupted `setup` Card `Files`, or interrupted `running SNN` `Files`), sync is skipped on that entry so uncommitted work is untouched.
    2. Before `Branch Landing` (R135), and once more after Developer approval if `main` moved during the Checkpoint (bounded per R135).
  - Clean merge -> merges `main` into the `Working Branch` without asking, commits the merge, notes the merge in the brief, and continues the run.
  - Merge conflict -> never auto-resolves conflicts; stops immediately, leaves the merge in progress with conflict markers in the working tree, lists every conflicting file path, and tells the Developer to resolve the conflicts, commit the merge, and rerun `/work-planner <slug>` or `/pull-work <slug>`.
  - Invoked while a merge is already in progress -> stops immediately listing the unresolved conflicting files without editing, committing, or dispatching.
  - Trust boundary: never auto-stashes, never auto-resolves merge conflicts, never discards uncommitted edits.
- Failure:
  - merge conflict while merging `main` -> rejected as `merge-conflict`; merge remains in progress on the `Working Branch` with conflict markers intact, `main` unchanged, every conflicting file listed, and no planning/dispatch/landing action proceeds.
  - `/work-planner` or `/pull-work` invoked while a merge is already in progress -> rejected as `merge-in-progress`; working tree and `HEAD` unchanged.
- Examples:
  - Given clean `workflow/calc-p02` and a new commit on `main` that updates `README.md`, when `/pull-work calc` starts, then `main` merges cleanly into `workflow/calc-p02` and Dispatch runs.
  - Given clean `workflow/calc-p02` and a new commit on `main` that edits the same lines of `src/parser.mjs` as the branch, when `/pull-work calc` starts, then it stops without auto-resolving, leaves the merge in progress on `workflow/calc-p02`, prints `src/parser.mjs` in the conflicting file list, and dispatches nothing (failure).
  - Given `workflow/calc-p02` at `Next: phase review P02` with uncommitted acceptance tests awaiting approval while `main` moved ahead, when `/work-planner calc` runs, then it skips `main` merge on that entry and resumes Phase Review with the uncommitted tests intact.
  - Given `workflow/calc-p02` with an unresolved merge in progress, when `/work-planner calc` runs, then it stops reporting the unresolved merge and changes nothing (failure).

### R135 - Multi-`Product` green check and `Branch Landing` (`Checkpoint`, squash-merge, delete, ref-sync)
- Data:
  - Modified `Product`s on a `Working Branch`: every `<slug>` whose `.workflow/plans/<slug>/**` or `.workflow/specs/<slug>-spec.md` differs in `main..HEAD`.
  - A modified `Product` is **green** when its `Plan` has no `in progress` or `gating` row in `Phases`, its `Next` is `done`, `plan PNN+1`, or `carry-forward`, and its spec is reconciled (`reconcile-check` reports `unchanged`); a newly authored spec with no `Plan` is not mid-`Phase`. Any other modified `Product` with a `Plan` (including `phase review PNN`, `PNN S..`, `running ...`, `fixture repair SNN`, `gate PNN`, `review PNN`, `triage PNN`, `blocked SNN`, `carry-forward PNN`, or an unreconciled spec change) is **mid-`Phase`**.
  - Squash-merge commit subject (`M`) on `main`: `feat(<slug>): land PNN` (single `Product`, one Phase; `feat(<slug>): land PNN-PMM` for multiple Phases on one branch) or `feat: land <slug1> PNN, <slug2> PMM` (coupled `Product`s; falls back to `feat: land <branch>` when over 100 characters), obeying `conventional-commit` Message Rules.
  - Ref-sync commit subject on `main`: `docs(<slug>): sync plan refs after landing` (single `Product`) or `docs: sync plan refs after landing` (multiple `Product`s).
- Rules:
  - **Phase completion commit on the `Working Branch`**: after `Review` and then `Gate` pass (R170), `/pull-work` verifies `plan-check` (R15) and commits the completed Phase state on the `Working Branch` (`Next` set to `plan PNN+1`, `carry-forward`, or `done`; `## Carry-forward` kept when non-empty, omitted at `done`).
  - **Sibling mid-`Phase` hold**: if any modified `Product` on the `Working Branch` is still mid-`Phase`, `/pull-work` keeps the `Working Branch` open, asks no question, prints a brief naming each unfinished `Product` and its `Next` line, and stops cleanly.
  - **`Branch Landing` `Checkpoint`**: runs when all modified `Product`s on the `Working Branch` are green — both right after Phase completion and when `/pull-work` is invoked on a clean `Working Branch` with unlanded commits (`main..HEAD` non-empty) whose modified `Product`s are all already green (such as after a prior `hold`).
    - Before presenting the Checkpoint, if `main` moved ahead, merge `main` (R134) and re-verify green (`Review` of the merged files, then the full suite, `Traceability`, and the lock check, R170). A break sets the latest completed Phase of its `Product` back to `gating` and is repaired as a `Late Fix` (R201). A conflict, or a break that R201 stops on, stops before offering landing. Landing is offered only on results that stand (R170).
    - Present `Branch Landing` as one bundled Checkpoint (R23) showing: the `Working Branch` name, each modified `Product` with its completed Phase(s), green status, and `Next` line, whether `main` moved ahead, and the actions on approval (merge moved `main` if needed, squash-merge onto `main`, delete the `Working Branch`, and add one ref-sync commit when any modified `Plan` needs `Tests locked` or `Reconciled` updated).
    - Ask one question with two choices only: `approve` or `hold`.
  - **On `hold` (or a non-interactive Harness run with no Developer to answer)**: `main` is untouched, the `Working Branch` stays open and untouched, no squash-merge or deletion happens, and the brief notes that a later `/pull-work` will re-offer `Branch Landing`.
  - **On `approve`**:
    1. If `main` moved ahead while the Checkpoint waited, merge `main` into the `Working Branch` (R134) and re-verify green in the same way, capped at 1 re-sync + re-verification pass per approval. A merge conflict stops per R134; a break or a confirmed defect is handled on the `Working Branch` as before the Checkpoint, and `Branch Landing` is then presented again; if `main` moved again during that pass, stop without touching `main`, keep the `Working Branch` open, and tell the Developer to rerun `/pull-work` to re-sync and re-offer `Branch Landing`.
    2. Switch to `main`, squash-merge the `Working Branch` onto `main`, and create commit `M` with the squash-merge commit subject (never `--no-verify`, never force-push).
    3. Only after `M` succeeds on `main`, delete the local `Working Branch`.
    4. Inspect every `Plan` modified by `M`: update `Tests locked` to `M` when it holds a commit hash (never overwriting `none (small lane)`), update `Reconciled` to `M` when that `Product`'s spec changed on the `Working Branch` (or when `Reconciled` is not reachable from `main~1`), and drop any branch-only `Phase base` line if present. When at least one `plan.md` changes, commit all updated `plan.md` files in one ref-sync commit on `main`. When no modified `Plan` needs `Tests locked` or `Reconciled` updated, skip the ref-sync commit (0 extra commits on `main`).
    5. Print the brief naming `M`, the ref-sync commit (if created), and the deleted branch, ending with R92's Continue line when `Next` is `plan PNN+1` or `carry-forward` (none at `Next: done`) and, in the Home layout, the skill-review line last.
  - Post-landing invariants: `guard-locked-tests.mjs` and `reconcile-check.mjs` stay untouched; on `main`, locked `Oracle` edits are denied against `M` and `reconcile-check` reports `unchanged` for every landed `Product`.
- Failure:
  - Developer chooses `hold` or non-interactive run -> landing withheld as `landing-held`; `main` unchanged, `Working Branch` open and untouched.
  - sibling `Product` mid-`Phase` -> landing withheld as `sibling-mid-phase`; `main` unchanged, `Working Branch` open, unfinished `Product`s named.
  - commit hook rejects squash-merge commit `M` -> fix own commit message and retry at most once; otherwise restore `main` cleanly to pre-squash `HEAD`, keep the `Working Branch` undeleted, show hook output, and stop (`hook-rejected`).
  - commit hook rejects ref-sync commit -> fix own commit message and retry at most once; otherwise leave updated `plan.md` files on disk with `M` landed on `main`, show hook output, and stop (`hook-rejected`).
  - `main` moved again after the 1 post-approval re-sync pass -> rejected as `main-moved-during-landing`; `main` unchanged, `Working Branch` stays open.
- Examples:
  - Given `standard`-lane `workflow-core` P11 passes `Review` and `Gate` on `workflow/workflow-core-p11` with `Next: done`, when the Developer answers `approve` at `Branch Landing`, then `main` holds `feat(workflow-core): land P11` (`M`) followed by `docs(workflow-core): sync plan refs after landing` updating `Tests locked` to `M`, `workflow/workflow-core-p11` is deleted, edits to locked `Oracle` paths are denied, and `/pull-work workflow-core` on `main` reports the Plan complete (`Next: done`).
  - Given `small`-lane `calc` P01 passes `Gate` on `workflow/calc-p01` with `Tests locked: none (small lane)` and no spec edit on the branch, when the Developer approves `Branch Landing`, then `main` holds `feat(calc): land P01` (`M`) with 0 ref-sync commit and `workflow/calc-p01` is deleted.
  - Given `workflow/workflow-core-p11` modifies both `workflow-core` (P11 finishes green) and `home-repo-workflow` (`Next: P11 S02`), when `/pull-work workflow-core` completes P11, then it keeps the branch open, asks no question, and names `home-repo-workflow` (`Next: P11 S02`); when `/pull-work home-repo-workflow` then finishes green and the Developer approves `Branch Landing`, both `Plan`s sync to `M` in one `docs: sync plan refs after landing` commit.
  - Given `workflow/calc-p02` completes P02 with `Next: carry-forward` and one closing hold in `## Carry-forward`, when the Developer answers `approve` at `Branch Landing`, then `main` holds `M` and the ref-sync commit with `Next: carry-forward` and `## Carry-forward` intact, `workflow/calc-p02` is deleted, and the brief ends with `Continue: run /work-planner calc in a fresh Conversation.`
  - Given the Developer answers `hold` at `Branch Landing` on `workflow/calc-p02`, when `/pull-work calc` stops, then `main` is unchanged and `workflow/calc-p02` stays open; when `/pull-work calc` runs later on that clean branch, it re-offers `Branch Landing` (failure/hold).
  - Given a pre-commit hook rejects the squash-merge commit on `main` for a cause outside the message, when `/pull-work calc` runs `Branch Landing` after approval, then `main` stays at its pre-squash commit, `workflow/calc-p02` is not deleted, and the hook output is shown (failure).

### R136 - `/behavior-spec` commits on the checked-out branch
- Rules:
  - `/behavior-spec` writes and commits `.workflow/specs/<slug>-spec.md` (`docs(<slug>): specify behavior`, R19) on the currently checked-out local branch; it never creates a branch, switches branches, or merges `main`.
  - When `HEAD` is on an active `Working Branch` (for example after a mid-`Phase` redirect from `Revise` or `Review`), the spec commit and any subsequent `/work-planner` `Reconcile` stay on that `Working Branch`, keeping `main` unchanged until approved `Branch Landing` (R135) lands spec and code together and syncs `Reconciled` to `M`.
  - When `HEAD` is on `main` (fresh work before planning), the spec commit stays on `main`.
- Failure:
  - detached `HEAD` -> rejected as `detached-head`; writes and commits nothing; instructs the Developer to check out `main` or a `Working Branch`.
  - commit hook rejection -> follows R19 failure rules; never switches branches or bypasses hooks.
- Examples:
  - Given `HEAD` is on `workflow/calc-p02` after a mid-`Phase` redirect, when `/behavior-spec calc` amends `calc-spec.md`, then `docs(calc): specify behavior` commits on `workflow/calc-p02`, `main`'s `calc-spec.md` is unchanged, and after `/work-planner calc` reconciles and `/pull-work calc` finishes approved `Branch Landing` (`M`), `plan.md` on `main` records `Reconciled: M` and `/work-planner calc` sees the spec as unchanged.
  - Given `HEAD` is on `main`, when `/behavior-spec calc` amends `calc-spec.md`, then the commit lands on `main` and no new branch is created.
  - Given detached `HEAD`, when `/behavior-spec calc` runs, then it stops without writing or committing any file (failure).

### R137 - Diff scoping for mutation and `Review` on a `Working Branch`
- Rules:
  - **`Gate` mutation**: on a `Working Branch`, `/pull-work` invokes the resolved add-on's `scripts/mutation-gate.mjs` with `--since <ref>` naming the synced `main` commit (`merge-base(main, HEAD)`) instead of `Phase base`, with zero changes to any `Language Add-on`.
  - **Initial `Review` sweep** (R122): every lens gets `git diff main...HEAD` limited to paths outside `.workflow/` and the plan's `Oracle`. This holds every file modified on the `Working Branch`, including earlier `Phase`s on the same branch and every resolved merge conflict whose content differs from `main`. Files that only `main` changed (merged in by R134) are not in it.
  - **`Late Fix` mutation** (R203): `--since` names the commit before the first `Late Fix` that no mutation run has measured, so no file that those `Late Fix`es did not change is mutated.
  - **Post-fix re-review** (R146) and **`Late Fix` review** (R201): every lens gets `git diff <pre-fix>..HEAD` limited to the files the round's own commits changed, outside `.workflow/` and the `Oracle`. Earlier branch code the round did not touch, and files a `main` merge brought in during the round, are not in it. Each lens also gets those files' content at HEAD. For a `Late Fix` round, `<pre-fix>` is HEAD before the round's first commit. For Cards that `/work-planner` added after `Review` completed (R170), it is HEAD when `Review` last completed.
  - **Re-verify after a `main` merge** (R134, R135): `Review` covers `git diff main..HEAD` limited to the files the merge commit changed, outside `.workflow/` and the `Oracle`; with no such file, no lens runs. Its findings follow R145 and R146 like any other round.
  - **Formatting commits**: with a `Lint Config`, each of the `Review` diffs above leaves out the changes that formatting commits made (R194). `Gate` mutation still gets the whole range.
  - `PLAN-FORMAT.md` marks `Phase base` optional and legacy; a `plan.md` that still carries it runs with zero manual edits.
  - The same scoping applies in Claude Code and Copilot CLI, in the Home and copy layouts.
- Failure:
  - `Phase base` passed instead of the synced `main` ref -> untouched merged `main` files enter mutation or `Review` (violates R137).
  - a post-fix re-review or a `Late Fix` review that receives `main..HEAD` or files the round did not change -> violates R137.
  - a `Late Fix` mutation run that mutates a file no `Late Fix` changed -> violates R137.
- Examples:
  - Given `workflow/calc-p02` modifies `src/total.mjs`, and R134 merges a `main` commit touching only `src/format.mjs`, when `/pull-work calc` runs `Gate` mutation, then `--since` names synced `main`, `src/total.mjs` is mutated, `src/format.mjs` is excluded, and no `Language Add-on` file changed.
  - Given the same branch resolved a conflict in `src/tax.mjs` differently from `main`, when the initial sweep runs, then the lenses' diff includes `src/tax.mjs` and `src/total.mjs` and excludes `src/format.mjs`.
  - Given P11 changed `src/a.mjs` and P12 changed `src/b.mjs` on `workflow/calc-p11`, when P12's initial sweep runs, then the diff holds both files; when fix round 1 changes only `src/b.mjs`, then the re-review diff is `<pre-fix>..HEAD` for `src/b.mjs` only.
  - Given a re-review receives `git diff main..HEAD` (failure), then R137 fails.
  - Given P04 changed `src/a.mjs` and `src/b.mjs`, and `Late Fix` S14 then changes only `src/b.mjs`, when S14's mutation run starts, then `--since` names the commit before S14, and only `src/b.mjs` is mutated.
  - Given an in-flight `plan.md` with `- Phase base: abc1234`, when `/pull-work` runs on a `Working Branch`, then it runs with zero manual edits and diffs against `main`, not `abc1234`.

### R138 - `/behavior-spec` routes routine work into existing `Product`s and stops only for a second-or-later new `Product`
- Rules:
  - Target `Product` of a run: the `<slug>` argument; else the existing spec whose `## Sources` lists a Session in the newest Session's `Builds on:` ancestry; else the existing artifact-naming rule (product name in `.workflow/language.md`, then the Session Chain).
  - **Existing `Product`** (`.workflow/specs/<slug>-spec.md` exists): no `Product` question. The exit brief's first line is `Placement: <slug> (existing Product) - <R# list>`.
  - **First `Product`** (`.workflow/specs/` is absent or holds 0 `*-spec.md` files): no stop. The first brief line is `Placement: <slug> (first Product) - <R# list>`.
  - **New `Product`** (the target spec is absent and at least 1 other `*-spec.md` exists): this applies when the skill derives the slug, when the Developer names it (`/behavior-spec <new-slug>`), or when a multi-product `amend` tags it. After input validation and the sibling touchpoint grep (R117), and before drafting or writing, `/behavior-spec` stops and asks one question that shows:
    - `New Product proposed: <slug> (<R# list>)`
    - `- Interface: <the independent live Product Interface the R#s introduce, or none found>`
    - `- Coupling: <existing-slug>: <n> shared touchpoints (<touchpoint>, ...)` on one line per existing `Product` with at least 1 hit, or `- Coupling: none`
    - `- Fold-into alternative: <existing-slug> - <one-line reason>` (the existing `Product` with the most shared touchpoints)
    - `- Recommendation: create <slug>` or `fold into <existing-slug>`, with a one-line reason. The recommendation is `fold into` whenever `Interface` is `none found`.
    - choices: `create <slug>`, `fold into <existing-slug>` (any existing `Product`), or `stop`.
  - The Developer's final call is never overruled:
    - `create` -> the new spec is written, and the placement line reads `(new Product)`.
    - `fold into <x>` -> the R#s are specified into `<x>-spec.md`, and the placement line reads `<x> (existing Product)`.
    - `stop` -> nothing is written.
  - Discussion before the final call follows `.github/user-interaction.md`.
- Failure:
  - `stop`, or a non-interactive run -> ends as `new-product-declined`; nothing is written or committed; the working tree is unchanged.
  - `fold into` names a `Product` with no spec -> the answer is rejected with `Unknown Product <x>: choose create <slug>, fold into <existing-slug>, or stop.`, and the question is asked again; nothing is written.
- Examples:
  - Given 6 existing specs and a Session whose R100 and R138-R143 are tagged `workflow-core`, when `/behavior-spec workflow-core` runs, then it asks 0 `Product` questions and the brief starts with `Placement: workflow-core (existing Product) - R100, R138-R143`.
  - Given a repository with no `.workflow/specs/`, when `/behavior-spec calc` runs, then it asks no `Product` question and writes `.workflow/specs/calc-spec.md`.
  - Given `workflow-core-spec.md` exists and `doc-refresh-spec.md` does not, when the Developer runs `/behavior-spec doc-refresh`, then it stops before drafting, prints the `New Product proposed: doc-refresh` block, and asks for `create doc-refresh`, `fold into <existing-slug>`, or `stop`.
  - Given that stop, when the Developer answers `stop`, then no file is written and `git status --porcelain` is unchanged (failure).
  - Given that stop recommends `fold into workflow-core`, when the Developer answers `create doc-refresh`, then `doc-refresh-spec.md` is written and the brief starts with `Placement: doc-refresh (new Product)`.

### R139 - Locked `Oracle`s hold only machine- and agent-read files; `Tracked Doc`s carry one hidden tag line
- Data:
  - Tag line: `<!-- tracked-doc: <slug>[, <slug>...] -->` alone on its own line. It is a CommonMark HTML comment, so it does not show when rendered. Slugs are existing `Product` slugs, separated by `, `, and each slug appears once. A file has at most 1 tag line; a doc owned by several `Product`s lists every slug on that one line.
  - Human-facing prose doc: a Markdown file written for the Developer that no program and no agent reads as instructions. Examples: `README.md` files outside a skill folder, `docs/**/*.md`, and `core/agents/README.md`.
  - Machine- and agent-read files: `SKILL.md`, `*.agent.md`, skill `references/**`, `core/user-interaction.md`, `.workflow/**`, every Markdown file under `.github/skills/` (or under `core/skills/` in a Workflow source, R183) with its `README.md`, scripts, configuration, and test files.
- Rules:
  - `/work-planner` writes no Card whose `Acceptance tests` read the prose of a human-facing doc, and no `Oracle:` line names a human-facing doc. `test-author` writes no assertion that reads that prose.
  - When a requirement's Accept names a human-facing doc, the Card makes the doc a `Tracked Doc`: it adds the tag line, or adds its slug to the existing tag line. An acceptance test may read only that tag line, never the doc's prose.
  - Adding a slug keeps the other slugs on the same line and never adds a second tag line.
  - No file under `.workflow/` lists `Tracked Doc` paths. `Tracked Doc`s are found only by the tag grep (R140).
- Failure:
  - a drafted Card or test reads human-facing prose -> it is not presented at Phase Review; `/work-planner` redrafts it as a tag-line check before the Checkpoint.
  - a file with 2 or more tag lines -> R139 fails for that file.
- Examples:
  - Given R47's Accept names `README.md`, when `/work-planner home-repo-workflow` plans it, then the Card's acceptance test checks only that `README.md`'s tag line names `home-repo-workflow`, and no assertion reads `README.md` prose.
  - Given `README.md` carries `<!-- tracked-doc: workflow-core -->`, when a `skill-review` Card tags it, then `README.md` has exactly one tag line, `<!-- tracked-doc: workflow-core, skill-review -->`.
  - Given a drafted Card asserting that `docs/walkthrough-node.md` contains `/pull-work`, when `/work-planner` prepares Phase Review, then that assertion is not presented (failure).

### R140 - `/pull-work` refreshes stale `Tracked Doc` sections once before `Branch Landing`
- Rules:
  - When every modified `Product` on the `Working Branch` is green and `Branch Landing` is about to be presented (after R135's pre-Checkpoint `main` sync and re-verification), `/pull-work` runs the refresh once for that presentation.
  - Discovery: it greps tracked `*.md` files for tag lines that name at least 1 modified `Product` slug. Only those matched docs are opened; a file with no matching tag line is never read.
  - A section is the text from one heading to the next heading of the same or higher level. A section is stale when it states a command, argument, file path, Glossary term, step, or behavior that the modified `Product`s' `main..HEAD` diff added, changed, or removed. Only stale sections are rewritten. Every other section and the tag line keep their exact content.
  - All rewrites go into one commit on the `Working Branch`: `docs(<slug>): refresh tracked docs` (1 modified `Product`) or `docs: refresh tracked docs` (2 or more). With 0 stale sections, no commit is made.
  - Safeguard: when the refresh commit changes only matched docs, no check reruns and the suite results stand. When it changes any other path, the suite results are cancelled (R170), and the full suite, `Traceability`, and the lock check run again for every modified `Product` before `Branch Landing` is presented.
  - The `Branch Landing` summary has one `Tracked Docs:` line:
    - `Tracked Docs: refreshed <path>, ...; unchanged <path>, ...` when matched docs exist.
    - `Tracked Docs: none tagged for <slug>, ...` when none match.
  - Re-offering `Branch Landing` after `hold` runs the refresh again. With no new branch changes, it finds 0 stale sections and makes 0 commits.
  - `/retire-product`'s `Branch Landing` (R143) runs the same refresh, using its resting target `Product`s as the modified `Product`s.
- Failure:
  - the refresh commit changed a non-doc path, and the new full suite has a break that R201 stops on, or `Traceability` or the lock check fails -> landing is withheld as `refresh-gate-failed`; `main` is unchanged; the `Working Branch` stays open.
  - a commit hook rejects the refresh commit -> the skill fixes its own message and retries at most once. Otherwise it stops as `hook-rejected`, with the rewrites left on disk and `Branch Landing` not presented.
- Examples:
  - Given `workflow/workflow-core-p13` removes `/pull-work bug:`, and `README.md` (tag `workflow-core, home-repo-workflow`) still documents it under `## Commands` while `## Setup` is accurate, when `/pull-work workflow-core` prepares `Branch Landing`, then only `## Commands` is rewritten in one `docs(workflow-core): refresh tracked docs` commit, no suite runs, and the summary shows `Tracked Docs: refreshed README.md`.
  - Given `docs/workflow-process.md` has no tag line, when the refresh runs, then that file is not read or changed.
  - Given the refresh commit also changed `core/skills/pull-work/SKILL.md`, when `/pull-work` prepares `Branch Landing`, then the full suite runs again first, and a break that cannot be repaired withholds landing (failure).
  - Given `Branch Landing` was held after a refresh, when `/pull-work` re-offers it with no new branch commits, then it makes 0 refresh commits.

### R141 - `/retire-product` shows a blast-radius plan and changes nothing before approval
- Data:
  - Arguments: `/retire-product <slug>` (retire, with 0 resting targets) or `/retire-product <slug> into <target>[, <target>...]` (fold, with 1 or more resting targets). Every slug names an existing `Product` (its spec exists).
  - `Working Branch` name: `workflow/retire-<slug>`.
  - Blast-radius plan, printed in this order, with an empty group printed as `- none`:
    - `Retire <slug> into <t1>, <t2>`, or `Retire <slug> (no resting target)`
    - `Working Branch: workflow/retire-<slug>`
    - `Move:` one row per item: `- R<n> - <title> -> <target>`, or `- <file path> -> <target> <new path>` for a suite or support file, with ` - breaks: <finding>; <finding>...` appended when the file breaks a target rule
    - `Keep:` one row per item: `- <doc path>: tag <old slugs> -> <new slugs>`, `- <doc path>: tag removed`, or `- <path>: locked by <slug>`
    - `Drop:` the outgoing spec, `.workflow/plans/<slug>/ (<n> files)`, and every dropped `R<n> - <title>`, suite path, and support file path
    - `Untested after fold:` one row per moved `R#` with 0 scenario IDs in the files moving to its target: `- R<n> - <title> -> <target>`
    - `Unfinished work:` the outgoing `Next` line, each `in progress` or `gating` Phase, the number of `## Carry-forward` holds, and each unlanded `workflow/<slug>-*` branch
    - `Leftover references:` one row per file: `- <path> (<n>): lines <a>, <b>, ... - sweep` or `- report`
  - Suite: a tracked file inside an outgoing `Oracle` path that holds at least 1 scenario ID (`R<n>-<nn>`). Support file: a tracked file there with 0 scenario IDs, such as a shared `helper.mjs`.
  - Reference: a relative path in a file that resolves to another file (a static import, a dynamic import, or a path built from the file's own location).
  - Target-rule finding: `<rule> <evidence> line <a>[, <b>...]`, where `<rule>` is `R139`, `R126`, or `scenario`, and the lines are 1-based lines in the file.
  - Spacing tolerance:
    - Row-change answers: leading and trailing whitespace is ignored, `->` may have any number of spaces (including none) on either side, and `move` and `<target>` are separated by 1 or more spaces. `tests/a.test.mjs->drop`, `  R31 ->  keep  `, and `R31 -> move   workflow-check` are each one valid change.
    - Requirement headings: an outgoing spec line `### R<n> - <title>` is read as an `R#` section with any number of spaces (including none) on either side of the `-`. Trailing whitespace is not part of `<title>`. Every printed row uses the normalized form `R<n> - <title>`, with one space on each side of the `-`.
- Rules:
  - On demand: it loads only when `/retire-product` is invoked. No other skill, agent, or `core/user-interaction.md` instructs loading or running it. It runs the same in `Claude Code` and `Copilot CLI`, in Home and copy layouts.
  - Preconditions are checked before the plan is built (failures below), including R143's target-activity stop.
  - Default sort:
    - An `R#` section governing machine- or agent-read files (R139) -> Move to the listed target whose spec shares the most touchpoints. Ties go to the first target listed. With 0 targets, it goes to Drop.
    - An `R#` governing only human-facing prose docs -> Drop.
    - A suite follows the `R#` whose scenarios it holds. A suite holding scenarios of both a Move `R#` and a Drop `R#` is moved, and the target-rule check flags it.
    - A support file follows the Move suites that reference it, directly or through other support files. It moves to every target those suites move to, one Move row per target. A support file that no Move suite references goes to Drop.
    - The outgoing spec and `Plan` folder are always Drop.
    - A `Tracked Doc` whose tag names the outgoing slug -> Keep. The outgoing slug is replaced by the resting targets (no duplicates). When no slug remains, the tag line is removed.
    - An outgoing `Oracle` path that also sits inside another `Product`'s `Oracle` -> `Keep: <path>: locked by <slug>`. It is never deleted or moved.
    - A `Product Map` that names the outgoing slug, and a `Slow Test List` that names an outgoing file, each get one Keep row (R212, R217) and no Leftover references row.
  - Leftover references: tracked files outside `.workflow/sessions/` and outside Drop rows are grepped for the outgoing slug, `<slug>-spec.md`, `.workflow/plans/<slug>`, and each outgoing `Oracle` path. An `Oracle` path matches only as a whole repository-root path: an outgoing `tests/acceptance` matches `tests/acceptance/a.test.mjs` but not `core/tools/x/tests/acceptance` or `tests/acceptance-old`.
    - `report` rows: files under `.workflow/adr/`, `.workflow/incubations/`, `docs/research/`, and files locked by another `Product`; in every other file, lines that match only an `Oracle` path and do not name the slug, spec, or `Plan` folder.
    - `sweep` rows: in all other files, the lines that name the slug, spec, or `Plan` folder. Only these lines are rewritten or removed.
  - Target-rule check: each time the plan is printed or reprinted, every suite and support file in a Move row is checked against its current target. Each broken rule adds one finding to the row:
    - `R139`: the file holds a quoted string whose value is `docs`, starts with `docs/`, or is or ends with `README.md`. The evidence is that string.
    - `R126`: the new path is under `.github/`, or under `core/` in a Workflow source (R183), and the file contains `stryker`, `gremlins`, or `cargo-mutants`, ignoring case. The evidence is the word as written.
    - `scenario` (suites only): a scenario ID `R<n>-<nn>` whose `R<n>` will not be in that target's spec after the fold, because it is neither already there nor a Move `R#` to that target. The evidence is `R<n>-<nn> (drop)`, `R<n>-<nn> (moves to <other target>)`, or `R<n>-<nn> (unknown)`.
    - A support file with a finding also flags every Move suite that references it, as `via <support path>`.
  - `Untested after fold:` is recomputed on every reprint. It is information only and never blocks approval.
  - Approval is one question: `approve`, `cancel`, or name rows to change (`<row> -> move <target>`, `-> keep`, or `-> drop`). `<row>` is any printed row: an `R#`, a file, or a folder row, which applies the change to every file under it. Each change reprints the plan and asks again. The loop ends on `approve` or `cancel`.
  - `approve` while any Move row has a `breaks:` finding is refused: it prints `Approval refused: <n> Move rows break target rules; change each to -> drop, or cancel.`, reprints the plan, and asks again. Nothing changes.
  - `<row> -> move <target>` onto a target whose rules that file breaks is refused: it prints `<path> breaks <target> rules: <findings>` and reprints the unchanged plan.
  - With 0 `breaks:` findings, approval still costs exactly 1 question.
  - Before `approve`: 0 files change, no branch is created, and `HEAD` does not move.
- Failure:
  - no argument or a malformed one -> prints `Usage: /retire-product <slug> [into <target>[, <target>...]]` (`usage`); nothing changes.
  - an outgoing or target slug with no spec -> `unknown-product`, naming the slug and listing the existing `Product`s; nothing changes.
  - the outgoing slug also listed as a target -> `self-target`; nothing changes.
  - dirty working tree -> `dirty-tree`, listing uncommitted files grouped by folder; nothing changes.
  - `HEAD` on a branch other than `main` or `workflow/retire-<slug>` -> `not-on-main`; nothing changes.
  - detached `HEAD`, missing `main`, or a merge in progress -> `detached-head`, `missing-main`, or `merge-in-progress` (R133, R134); nothing changes.
  - a target whose `reconcile-check` is not `unchanged` -> `target-unreconciled`; prints `/work-planner <target>` to run first; nothing changes.
  - `cancel`, or a non-interactive run -> `retire-cancelled`; nothing changes.
- Examples:
  - Given clean `main`, when `/retire-product workflow-core into workflow-core` runs, then it prints the plan. The plan has Move rows to `workflow-core` for `workflow-core`'s machine- and agent-read `R#`s, Drop rows for `.workflow/specs/workflow-core-spec.md` and `.workflow/plans/workflow-core/`, and a `sweep` row for `.workflow/specs/workflow-core-spec.md` (its companion-spec line). It then asks one question, and `git status --porcelain`, `HEAD`, and the branch list are unchanged.
  - Given the printed plan, when the Developer answers `cancel`, then no branch exists and the working tree is unchanged (failure).
  - Given `tests/workflow-core/p01-s01.test.mjs` holds the only R29 and R30 scenarios and has `'docs/walkthrough-node.md'` on line 153, when `/retire-product workflow-core into workflow-core` prints its plan, then that suite's Move row includes `breaks: R139 docs/walkthrough-node.md line 153`, and `Untested after fold:` is `- none`.
  - Given that plan, when the Developer answers `approve`, then it prints `Approval refused: 1 Move rows break target rules; change each to -> drop, or cancel.`, reprints the plan, and no branch exists (failure).
  - Given that plan, when the Developer answers `tests/workflow-core/p01-s01.test.mjs -> drop`, then the suite is listed under `Drop:`, `Untested after fold:` lists `R29` and `R30` `-> workflow-core`, and a following `approve` proceeds.
  - Given that plan, when the Developer answers `tests/workflow-core/p01-s01.test.mjs -> move workflow-core`, then it prints `tests/workflow-core/p01-s01.test.mjs breaks workflow-core rules: R139 docs/walkthrough-node.md line 153` and the plan is unchanged (failure).
  - Given a Move suite whose new path is under `core/tools/workflow-core/tests/acceptance/` and whose line 40 contains `Stryker`, when the plan prints, then its row includes `breaks: R126 Stryker line 40`.
  - Given a suite holding `R31-01` (Move to `workflow-core`) and `R35-02` on line 60, where R35 is a Drop `R#`, when the plan prints, then the suite is a Move row that includes `breaks: scenario R35-02 (drop) line 60`.
  - Given `tests/<slug>/support/helper.mjs` has no scenario ID and is imported by `tests/<slug>/p01-s01.test.mjs` (Move to `workflow-core`) and by `tests/<slug>/p02-s01.test.mjs` (Drop), when the plan prints, then `helper.mjs` has a Move row to `workflow-core`. When `p01-s01.test.mjs` is then changed to `-> drop`, the reprinted plan lists `helper.mjs` under `Drop:`.
  - Given a support file imported by Move suites going to `workflow-core` and to `workflow-check`, when the plan prints, then it has 2 Move rows, one per target.
  - Given a printed plan with `tests/workflow-core/p01-s01.test.mjs` as a Move row, when the Developer answers `tests/workflow-core/p01-s01.test.mjs->drop`, then the result is the same as for `tests/workflow-core/p01-s01.test.mjs -> drop`: the suite is listed under `Drop:` and the plan is reprinted.
  - Given the outgoing spec holds `### R31-Fold rules  ` and `### R32   -   Tag lines`, both governing machine-read files, when `/retire-product workflow-core into workflow-core` prints its plan, then their rows read `- R31 - Fold rules -> workflow-core` and `- R32 - Tag lines -> workflow-core`.

### R142 - Approved `/retire-product` works on a `Working Branch` with no tombstones
- Rules:
  - After `approve`, in one pass:
    1. Cut `workflow/retire-<slug>` off clean `main`.
    2. Move rules: each moved `R#` section goes into its target spec in ascending `R#` order among the existing sections, with the same ID and title. Quality Threshold, External Constraint, `Left To Planning`, and `Assumptions` lines that cite only moved `R#`s move with it. The target's `## Sources` gains the outgoing `Product`'s Session files. No line names the outgoing `Product` as an origin ("from", "inherited", "formerly", or similar).
    3. Move suites and support files: each moved file goes to its new path inside a target `Oracle`. A support file with 2 or more target rows is written once per target. Inside each moved file, every reference to another file or to the repository root is rewritten so that it reaches the same place from the new path: the moved copy in the same target when that file moved there, otherwise its unchanged path. All other strings stay unchanged, and every moved suite passes as it did before the move. The target `Plan`'s `Oracle:` line gains each new path unless an existing path already covers it. Files already in a target `Oracle` are never edited.
    4. Each target `Plan`'s `Reconciled:` line is set so that `reconcile-check status <target>` reports `unchanged` on the `Working Branch`. `Tests locked:` lines are not changed before `Branch Landing`.
    5. Drop: the outgoing spec, `.workflow/plans/<slug>/`, and Drop suites and support files are deleted. No tombstone is added anywhere in `.workflow/`: no stub file, no retired-`Product` line, and no Glossary entry. `.workflow/sessions/` is unchanged.
    6. Keep: tag lines, the `Product Map`, and the `Slow Test List` are rewritten as planned.
    7. Sweep: each `sweep` reference is rewritten to its target equivalent or removed. `report` references stay unchanged and are repeated in the brief.
    8. One commit on the `Working Branch`: `refactor: retire <slug>` (0 targets) or `refactor: fold <slug> into <t1>, <t2>`.
  - Lock scope: for every `Product` other than the outgoing one, edits to files tracked at its `Tests locked` ref inside its `Oracle` stay denied by the locked-test guard throughout. No such `Oracle:` line loses a path, and the guard hook stays enabled.
  - `main` is unchanged until `Branch Landing` (R143).
  - `workflow/retire-*` branches are never `Working Branch` candidates for `/work-planner` or `/pull-work` (R133). When `HEAD` is on `workflow/retire-<slug>`, both commands stop as `retire-branch`, print `Continue: run /retire-product <slug>.`, and change nothing.
  - Resume: `/retire-product <slug>` with `HEAD` on `workflow/retire-<slug>`, or on clean `main` while that branch exists (it switches, as in R133), finds the retire commit present. It skips the plan and the edits and goes straight to R143 verification.
- Failure:
  - a step cannot complete (guard denial, a move onto an existing path, or a denied sweep edit) -> `retire-step-failed`: uncommitted changes are reverted, the `Working Branch` (still with 0 commits) is deleted, `HEAD` returns to `main`, and `main` is unchanged. The brief names the failed step and path.
  - a moved file references a file the plan drops, or a folder inside an outgoing `Oracle` path -> `retire-step-failed (move-suite-paths)`, reverted as above. The brief names the moved file, the line, and the referenced path.
  - a commit hook rejects the retire commit -> the skill fixes its own message and retries at most once. Otherwise it reverts as above and stops as `hook-rejected`, showing the hook output.
- Examples:
  - Given an approved fold of `workflow-core` into `workflow-core`, when the edits finish, then `workflow/retire-workflow-core` holds one commit, `refactor: fold workflow-core into workflow-core`. `.workflow/specs/workflow-core-spec.md` and `.workflow/plans/workflow-core/` are absent, the moved `R#` sections are in `workflow-core-spec.md` with no origin note, `reconcile-check status workflow-core` prints `unchanged`, and `main` is at its prior commit.
  - Given that fold in progress, when any edit to an existing file under `tests/home-repo-workflow/` is attempted, then the guard denies it.
  - Given a moved suite's new path already exists in the target `Oracle`, when the move runs, then the run stops as `retire-step-failed`, `workflow/retire-workflow-core` does not exist, and `HEAD` is on unchanged `main` (failure).
  - Given an approved plan where moved suite `tests/<slug>/p01-s01.test.mjs` imports `./support/helper.mjs` (Move to the same target), when the edits finish, then the moved suite's import resolves to the moved `helper.mjs` in the target `Oracle`, and the target's full suite passes.
  - Given an approved plan where the Developer changed `tests/<slug>/support/helper.mjs` to `-> drop` while a moved suite imports it, when the move runs, then it stops as `retire-step-failed (move-suite-paths)`, naming the suite, the import line, and `tests/<slug>/support/helper.mjs`, and `main` is unchanged (failure).

### R143 - `/retire-product` stops on active targets and lands only with green targets and no new sibling failures
- Rules:
  - Target-activity stop: when any target `Plan`'s `## Phases` table has a row `in progress` or `gating`, `/retire-product` stops before building the plan. The outgoing `Product` may be in any state; its unfinished work is listed under `Unfinished work:` (R141).
  - Pre-landing verification on `workflow/retire-<slug>`, after the R142 commit and on every resume:
    1. If `main` moved ahead, merge `main` (R134). A conflict stops as in R134.
    2. `workflow-check` reports 0 `error` Findings (`warning` Findings are allowed).
    3. Every target is green: its full acceptance suite (including moved suites) passes, `reconcile-check` reports `unchanged`, and no Phase is `in progress` or `gating`.
    4. Untouched siblings are every `Product` other than the outgoing one and the targets. Each sibling's acceptance suite runs at `HEAD` and at the synced `main` commit. A failure is identified by test file path plus test name:
       - fails at `HEAD` but not at `main` -> new failure
       - fails at both -> pre-existing hold
    5. Run the `Tracked Doc` refresh (R140) for the targets.
  - No mutation run and no `code-review` run as part of this verification.
  - When every step passes (pre-existing holds allowed), `/retire-product` presents `Branch Landing` (R23) as one bundled Checkpoint. The summary shows:
    - the branch
    - the outgoing slug and its targets
    - Move, Keep, and Drop counts
    - `Untested after fold: R<n>, ...` or `Untested after fold: none`
    - the `workflow-check` result
    - each target's green status
    - `Pre-existing holds: <file> > <test>, ...` or `Pre-existing holds: none`
    - the `Tracked Docs:` line
    - the approval actions
    It asks `approve` or `hold`.
  - On `approve`, it follows R135's approval steps:
    - at most 1 post-approval `main` re-sync and re-verification pass
    - squash-merge `M`, with the R142 commit subject
    - delete the branch only after `M` succeeds
    - one ref-sync commit for the target `Plan`s (`docs(<target>): sync plan refs after landing` or `docs: sync plan refs after landing`), skipped when no target `Plan` needs it (always skipped with 0 targets)
  - On `hold`, or in a non-interactive run: the result is `landing-held`. `main` is unchanged and the branch stays open. A later `/retire-product <slug>` re-verifies and re-offers `Branch Landing`.
- Failure:
  - a target with a Phase `in progress` or `gating` -> `target-mid-phase`, naming the target, the Phase, and its `Next` line; nothing changes.
  - `workflow-check` reports an `error` -> `workflow-check-failed`, showing the error Findings; the branch stays open; `main` is unchanged.
  - a target suite fails or its spec is unreconciled -> `target-not-green`, listing the failing tests; the branch stays open; `main` is unchanged.
  - an untouched sibling has a new failure -> `new-sibling-failure`, listing each new failure; `Branch Landing` is not presented; the branch stays open; `main` is unchanged.
  - `main` moved again after the post-approval pass -> `main-moved-during-landing` (R135).
- Examples:
  - Given `workflow-core` has P13 `in progress`, when `/retire-product workflow-core into workflow-core` runs, then it stops naming `workflow-core`, P13, and its `Next` line before printing a plan, and nothing changes (failure).
  - Given a `skill-review` test fails at both synced `main` and `HEAD`, when verification runs, then `Branch Landing` is presented with that test under `Pre-existing holds:`.
  - Given a `home-repo-workflow` test passes at `main` but fails at `HEAD` after a sweep edit, when verification runs, then `Branch Landing` is not presented, the stop lists that test as `new-sibling-failure`, and the branch stays open (failure).

### R145 - `Phase Lead` merges findings into sibling-sweeping fix `Card`s and enforces the stop boundary
- Data:
  - `phase-lead` (`Phase Lead`): a read-only agent on the Strongest tier, dispatchable by that name in both Harnesses and layouts. It changes no repository file, asks the Developer nothing, and runs probes only in the OS temp folder, deleting each one before it returns.
  - Stop triggers, the only three:
    - `spec-gap`: the spec is wrong, silent, or contradictory about the correct behavior.
    - `weakened-assertion`: the fix needs an existing locked assertion, test title, or expected value changed, removed, or loosened.
    - `adr-candidate`: the fix changes a public interface, a persisted format, or another hard-to-reverse decision. A public function of a module (R214) is no public interface here.
  - A **sibling copy**: a place with the same defect class that the round's `Review` diff (R137) does not hold, whether a lens reported it or the sweep found it.
  - A **follow-up**: one file outside the active `Product` that holds at least 1 sibling copy of a confirmed defect. It names the first copy's line, the defect class, and the file's owner.
- Rules:
  - `/pull-work` dispatches `phase-lead` once per `Review` round that has at least 1 finding (R122, R146), with every lens output, the diff range, the spec path, `.workflow/language.md`, the active `Phase`'s Cards, and the `fixture-leak` clues; once per `senior` stop (R99), and once per mutation step with a claim that `Mutation Reviewer` rejected (R204). `/work-planner` never dispatches it; `Card Check` items go to the Developer (R175, R176).
  - **Merge**: findings with the same cause, from any lens or line, become one merged finding citing each source finding.
  - **Verify** each merged finding with the proof ladder, stopping at the first step that settles it:
    1. Probe: run the failing input in the OS temp folder. A pass drops it with `checked, holds (probe: <what was run>)`; a reproduction confirms it; a probe that cannot run never counts as a pass.
    2. Headroom, when no probe can settle it: measure real repository or product data against the failure limit. Strictly more than 100x headroom drops it with `checked, holds (measured: <real value> vs limit <failure limit>; revisit if <concrete trigger>)`; 100x or less, or no real data, confirms it.
    3. Otherwise it is confirmed: a fix is cheaper than more proof.
  - **Trigger coverage**: each confirmed finding names its trigger (the input or state that makes the defect happen) and every Card `Kind`, every lane or run mode, and every edge-case input in which that trigger reaches the defect, not only the one the lens reported. The fix Card's `Restores: review - <merged finding>` and `Goal` name all of them, and its regression cases (R147) cover each one that a black-box test can show.
  - **Drop** every other note (duplicate, style, out of scope) with a one-line reason. Each dropped item is one line, `<path>:<line> - <reason>`, in the brief and the `Landing Audit` (R149), and never in a tracked file.
  - **Sibling sweep**: for each confirmed defect, search the repository outside the `Oracle` and `.workflow/` for sibling copies of the same defect class, including files outside the diff. `Phase Lead` asks the `Product Map` program (R212) who owns each file that holds one, and never opens the map:
    - The active `Product` is the only owner or one of several: the copy joins the same fix Card.
    - Only other `Product`s own the file, or nobody does: the copy becomes a follow-up. The file is not changed and gets no Card and no regression case.
    - The repository has no `Product Map`: every copy joins the same fix Card.
    - The map is not valid: every copy becomes a follow-up with `owner: unknown`.
  - A defect inside the round's `Review` diff is fixed whoever owns the file, because this `Phase` wrote or changed it. The same rules hold for `Late Fix` rounds (R201) and rejected claims (R204).
  - **Group**: one fix Card per defect class: `Kind: fix`, `Restores: review - <merged finding>`, `Files` naming every copy that is no follow-up, the scoped `Done when` of R150 (its regression cases plus the unit and CLI suites in `Files`), and the `Oracle` paths under `Do not`. `Tier` is `junior` or `senior` (fresh engineer context) in the `standard` lane, and `main` in the `small` lane (R97). When the spec or the Card's `Decisions` pin the correct behavior and a black-box test can show the defect, the fix Card has an additive regression case (R147), locked before any fix Card of the round is dispatched (R173).
  - **Run autonomously**: `/pull-work` writes the fix Cards to the phase file (continuing the `S` numbering), sets the `Phase` back to `in progress` and `Next` to those Cards, commits, locks the round's regression cases, and dispatches the fix Cards (R97, R99, R173). It asks no question and does not redirect to `/work-planner`.
  - **Stop immediately** on any trigger in a `Review` round (R201 names the stops of a `Late Fix` round, and R204 has none): `/pull-work` dispatches no fix Card from that round. It adds one `blocked` Card whose Diagnosis names the trigger, its finding, and every other merged finding of the round, sets `Next: blocked SNN`, commits, prints the trigger, and ends with the `/work-planner` Continue line; `spec-gap` also prints a black-box `/behavior-spec <slug>` prompt. Fixes committed in earlier rounds stay.
  - `phase-lead` never writes `## Carry-forward`, plans a `build` Card, or chooses an outcome outside R99's three (`retry`, `fixture repair`, `stop`) for a `senior` stop.
- Failure:
  - a trigger in the round -> stopped as `<trigger>`; 0 fix Cards from that round dispatched; tree clean; `Next: blocked SNN`.
  - a dropped finding later printed as `checked, holds` from a probe that did not run, a `phase-lead` file change, or a `phase-lead` dispatch by `/work-planner` -> violates R145.
  - a confirmed finding that names one Card `Kind` or mode when its trigger also reaches the defect in another -> violates R145.
  - a sibling copy that only another `Product` owns and that a fix Card changes, or one that is neither fixed nor a follow-up -> violates R145.
- Examples:
  - Given lens 1 reports `scripts/gate-esm.mjs:40 - ... - failing input: path "a b/x.mjs"`, lens 2 reports the same quoting defect at `scripts/gate-esm.mjs:41`, and `scripts/gate-ts.mjs`, `scripts/gate-js.mjs`, and `scripts/gate-net.mjs` spawn the same way, when `phase-lead` runs, then one merged finding cites both, and one fix Card S07 lists all 4 scripts in `Files`.
  - Given a lens reports that a `build` Card's revert leaves an untracked file in place, and the same revert path runs for `fix` and `test-fix` Cards and in the `small` lane, when `phase-lead` confirms it, then the merged finding and fix Card S07's `Restores` and `Goal` name `build`, `fix`, `test-fix`, and the `small` lane, and S07 has a regression case for each.
  - Given active `Product` `calc`, a confirmed quoting defect in `src/calc/run.mjs`, and copies in `src/calc/list.mjs` (owner `calc`), `src/shared/spawn.mjs` (owners `calc`, `ledger`), `src/ledger/run.mjs` (owner `ledger`), and `tools/old.mjs` (no owner), when `/pull-work calc` runs the round, then fix Card S07 lists the first 3 files, and `src/ledger/run.mjs` and `tools/old.mjs` equal HEAD and are 2 follow-ups.
  - Given lens 3 itself reports the copy in `src/ledger/run.mjs`, which P04 did not change, when `phase-lead` runs, then it is a follow-up and the file is unchanged (failure guard).
  - Given a finding with `failing input: empty string ""` whose probe passes, when `phase-lead` runs, then the brief and `Landing Audit` show `src/parser.mjs:42 - checked, holds (probe: ...)`, and no Card is added.
  - Given a 1 MB cap finding where real data has 6 commits against a limit of ~40,000, when `phase-lead` runs, then it is dropped with `checked, holds (measured: 6 commits vs limit ~40,000; revisit if a Handoff file exceeds 4,000 commits)`.
  - Given a 1 MB cap where the largest real spec is 108 KB (~10x headroom), when `phase-lead` runs, then it is confirmed and becomes a fix Card.
  - Given 3 confirmed findings and a fourth whose fix needs `[R3-02]`'s expected count changed, when `/pull-work calc` acts, then 0 fix Cards from the round are dispatched, S08 is `blocked` with a Diagnosis naming `weakened-assertion` and all 4 findings, and `Next` is `blocked S08` (failure).

### R146 - Post-fix re-review converges within 5 rounds or stops as a `Stall`
- Rules:
  - A fix round is: `phase-lead`'s fix Cards for one sweep or re-review, with their regression cases (R147), dispatched and passing their own tests (R150). `<pre-fix>` is HEAD when `Review` handed those findings to `phase-lead`.
  - After every fix Card of the round is `completed`, `/pull-work` re-reviews: all three lenses in one parallel batch on the R137 re-review diff. No full suite and no mutation run happens between rounds. Findings go to `phase-lead` (R145). A confirmed defect starts the next round; no confirmed defect completes `Review`.
  - **Cap**: at most 5 fix rounds per `Phase`. A fix that R204 orders is no round. `Late Fix` rounds have their own limit (R201). The count holds across `/pull-work` runs and Conversations for the same `Phase`, and restarts only after `/work-planner` Revise acts on a `blocked` Card of that `Phase`.
  - **`Stall`**: a confirmed defect in round 5's re-review dispatches no sixth round. `/pull-work` adds one `blocked` Card whose Diagnosis lists the remaining findings, sets `Next: blocked SNN`, commits, prints `Stall: review did not converge after 5 fix rounds - <n> findings remain` and one line per finding, and ends with the `/work-planner` Continue line.
  - `fixture-leak` hits on a round's fix Cards become clues for that round's re-review only; they never add a round (R148).
- Failure:
  - a sixth fix round, a re-review on a diff wider than R137's, or a full suite or mutation run between two rounds -> violates R146.
  - after a `Stall`, fixes from rounds 1-5 stay committed, the tree is clean, and `main` is unchanged.
- Examples:
  - Given round 1's fix S07 passes its own tests and its re-review confirms a new defect in S07's diff, when `/pull-work calc` continues, then round 2 adds fix S08; when round 2's re-review returns only `none`, then the mutation step starts, and P04 runs the full suite once in total.
  - Given round 5's re-review confirms 2 defects, when `/pull-work calc` acts, then no sixth round runs, S15 is `blocked` with both findings, `Next` is `blocked S15`, and the brief prints `Stall: review did not converge after 5 fix rounds - 2 findings remain` (failure).
  - Given round 3 ends when a Conversation closes, when `/pull-work calc` resumes P04, then the next round is round 4.

### R147 - Autonomous `Oracle` edits keep every locked assertion, and `test-author` writes with synthetic tool names and real helper shapes
- Data: three kinds of autonomous `Oracle` edit are allowed. Each keeps every existing case and every expected result:
  - **Fixture or harness repair**: changes only fixture setup or the test harness environment (environment variables, spawn options, temp folders, the working folder of the process under test) in the Card's acceptance test files or a shared support file. It adds or removes 0 lines matching the `Harness` `assert` regex, keeps every test title and expected value at the lock, removes or skips no test, and changes no test-runner option.
  - **Additive regression case**: adds new test cases, each tagged with a scenario ID that `Traceability` checks. Every existing case, test title, assertion, and helper stays byte-identical to the lock. The source text of each new case's title holds its scenario ID as a literal tag, such as `[R3-05]`, never one built by a loop, template, or concatenation. A new case fails on the code before its fix with the finding's failing input, as an assertion failure and not a harness error.
  - **Changed call** (`Scope: call`): changes how a locked unit test calls a listed public function whose shape has to change: its import, its name, the form of its arguments, or how its result is read. It adds, removes, or changes 0 lines matching the `Harness` `assert` regex. Every changed line belongs to such a call, and every input value stays the same. An added argument only takes a value that the case or its `Scenario` already gives. It covers every locked unit test of the active `Product` that calls the function.
- Rules:
  - **Four-way separation**:
    1. `phase-lead` specifies the edit: kind, test paths, and what changes and why (R99, R145). For a changed call it also gives the function's old and new shape. `/pull-work` writes the new shape into the `Public functions` of every Card that lists the function, and adds the production files that call it to the served Card's `Files`.
    2. `/pull-work` writes it as a Card and opens the existing `Oracle`-only window, `Next: fixture repair SNN`. While the window is open, the locked-tests guard allows edits only to that Card's `Acceptance tests` paths and denies every other locked `Oracle` path. No `junior-engineer` or `senior-engineer` is dispatched.
    3. `test-author` makes the edit inside the window and changes nothing outside the Card's `Acceptance tests` paths.
    4. The Fixture Repair Check runs: first `oracle-edit.mjs check <slug> <SNN>`, then the Card's own tests (R150). Only after both pass does `/pull-work` dispatch read-only `test-reviewer`, never in parallel with them. `test-reviewer` returns `approve` or `reject` with a per-check `pass` or `fail - <path:line> <what changed>`. For a regression case it also checks that existing content is unchanged, that the change only adds, that each new case is tagged, and that each new case fails on the current code for the finding's reason. For a changed call it checks that each changed line belongs to a call of the named function and that the input values are the same.
  - **Approve**: `/pull-work` commits the tests, then moves `Tests locked` to that commit in a second commit (the existing Fixture Repair commit pair), and only then dispatches a fresh engineer for the retried Card, or for the fix Card once every regression case of the round is locked (R173).
  - **One retry**: a Card gets at most 1 retry per run, whatever the reason: a miss of the Fixture Repair Check, R196's lint check included, or a `reject` by `test-reviewer`. `/pull-work` dispatches `test-author` once more with the miss lines or the reviewer's report, reruns the whole Fixture Repair Check, and dispatches `test-reviewer` when it passes. It dispatches no `phase-lead` for it and asks the Developer nothing.
    - When every reported miss is about a new case's tag (an `Adds` ID with no new case that holds its literal tag, or a new case whose tag is not in `Adds`), lint, or format, the draft is kept, and the Brief prints `Tag retry: SNN - <miss>[; <miss>...]`.
    - For every other miss or `reject`, the Card's test paths first return to `Tests locked`, and the Brief prints `Repair retry: SNN - <miss, or the reviewer's reason>`.
  - **No retry**: the edit is rejected at once when:
    - the draft removes or changes a locked line that matches the `Harness` `assert` regex, or the reviewer reports a changed assertion, test title, or expected value
    - `test-author` or `test-reviewer` reports that the case can only pass with another expected result, or that the spec does not say what the result is
  - **Rejected**: an edit rejected at once, or a second miss or `reject` for the same Card in a run. Every `Oracle` path of the Card returns to `Tests locked`, and `/pull-work` stops on the existing Fixture Repair failure path: the Card becomes `Scope: assertion` with the reviewer's report (or the miss lines when no reviewer ran), `Next: phase review PNN`, a commit, and the `/work-planner` Continue line. When the reason is a silent spec, the brief also prints a black-box `/behavior-spec <slug>` prompt. No engineer is dispatched.
  - Outside an open window, every locked `Oracle` edit is denied for every agent. An engineer's `Oracle` change is always an R99 stop.
  - The `small` lane follows the same four roles, with no lock to move; `test-reviewer` diffs against HEAD.
  - A changed call that a `Review` round needs is locked in the same step as the round's regression cases (R173).
  - **Writing rules**: on every `test-author` run, in `/work-planner` and `/pull-work` and in both lanes, it follows three rules before the `Oracle` is locked. These are writing rules, not an extra check or an extra dispatch.
    - **Synthetic tool names**: every tool name that a fixture writes as data for the code under test (in a config, a manifest, a `Stack:` line, or a command line the code reads) is a synthetic name that is no real tool, package, or command, such as `acme-mut`. A real name, such as `stryker`, never appears there.
    - **Real helper shape**: before an acceptance case asserts on what a shared helper returns (a helper that other tests or the product code also call), `test-author` reads that helper and asserts only the return shape, field names, and order the helper returns.
    - **Call on its own line**: in a locked unit test, no line that matches the `Harness` `assert` regex holds the call of a public function. The call stands on lines of its own, and the assertion uses its result. A case that expects an error wraps the call in a named function first. So a changed call never touches an assertion line.
- Failure:
  - a locked fixture that writes a real tool name as data -> violates R147.
  - a locked acceptance case that fails on correct code because it assumes a helper shape or order the helper does not return -> violates R147.
  - a reviewed edit that changes an existing assertion, test title, or expected value -> rejected at once; `Oracle` restored; `Next: phase review PNN`; no engineer dispatched.
  - an engineer edit to a locked `Oracle` path -> denied by the guard, and the Card's `Oracle` check fails (R99).
  - a second miss or `reject` for the same Card in a run, whatever the first one was -> `Oracle` restored; `Next: phase review PNN`; no engineer dispatched.
  - a third `test-author` dispatch for one Card in a run, or a changed call on an assertion line -> violates R147.
  - a `test-reviewer` dispatch before `oracle-edit.mjs check` exits 0 -> violates R147.
- Examples:
  - Given S03's locked test spawns the CLI with an inherited `NODE_TEST_CONTEXT`, when `phase-lead` specifies a repair that clears that variable in the shared helper's spawn options, then `test-author` changes only that helper, `test-reviewer` approves, HEAD gains `test(calc): repair fixtures for S03` and then `docs(calc): relock tests after S03`, and a fresh `senior-engineer` gets S03.
  - Given a confirmed defect for input `"a--b"` and fix Card S09, when `test-author` adds `[R3-05] slug "a--b" is rejected` in a new file, then `test-reviewer` approves after it fails on the current code, the lock moves, and S09 is then dispatched.
  - Given a repair that changes `assert.equal(count, 3)` to `assert.equal(count, 4)`, when `oracle-edit.mjs check` runs, then it exits 1, there is no retry, the test file equals `Tests locked`, `Next` is `phase review P04`, and no engineer is dispatched (failure).
  - Given `Next: P04 S09`, when `senior-engineer` edits the locked `tests/acceptance/p04-s02.test.mjs`, then the edit is denied (failure).
  - Given regression Card S09 with `Adds: R3-05, R3-06`, when `test-author` first writes one loop over titles built as `[${id}] ...`, then `oracle-edit.mjs check` reports `R3-05 has no new case` and `R3-06 has no new case`, `test-author` is dispatched once more, the second check passes, `test-reviewer` runs once, and the Developer is asked nothing.
  - Given the same S09 whose retry again has no literal `[R3-06]` title, when the second check exits 1, then the test paths equal `Tests locked`, `Next` is `phase review P04`, and `test-reviewer` was dispatched 0 times (failure).
  - Given a draft for S09 that removes a locked assertion line and also has no `[R3-06]` case, when the check exits 1, then there is no retry and the edit is rejected (failure).
  - Given `test-reviewer` rejects S09 because its new case passes or fails depending on whether two commits fall in the same second, when `/pull-work calc` continues, then S09's test paths return to `Tests locked`, the Brief prints `Repair retry: S09 - ...`, `test-author` is dispatched once more with that reason, and after approval S09 is locked with 0 Developer questions.
  - Given S09 first had a tag miss and `test-reviewer` then rejects the corrected draft, when `/pull-work calc` acts, then there is no second retry, the test paths equal `Tests locked`, and `Next` is `phase review P04` (failure).
  - Given S04's engineers stop because the listed `total(items)` also needs a currency, which S04's scenarios already give, when `phase-lead` returns `fixture repair` with the new shape `total({ items, currency })`, then `test-author` changes only the call lines, every assertion line equals `Tests locked`, S04's `Public functions` holds the new shape, a fresh `senior-engineer` gets S04, and the Developer is asked nothing.
  - Given S10's scenario needs a `Mutation Config` fixture with a tool, when `test-author` writes it in `/work-planner`, then the fixture names a synthetic tool such as `acme-mut`, and no locked file under S10's `Acceptance tests` holds `stryker`.
  - Given the shared helper `readPhase()` returns `{ cards: [...], header }` with Cards in file order, when `test-author` writes a case that asserts on its result, then the case reads `result.cards` in file order and passes on correct code.

### R148 - `fixture-leak` ignores contract strings, and `Phase Review` drops `Review` flags
- Rules:
  - A `fixture-leak` hit is a string literal of at least 8 characters from the Card's acceptance tests that appears verbatim in the Card's product code: its `Files` excluding test files (`*.test.*`, `*.spec.*`, and anything under `test/`, `tests/`, or `__tests__/`).
  - A literal is never a hit when it:
    - appears in the `Behavior Spec` or in the Card's section of the phase file
    - holds a whitespace-separated token starting with `-` and a letter (CLI flags and command strings such as `--since` or `git diff --name-only`)
    - contains `/` or `\`, or is a file name with an extension (`config.json`)
    - is one token of letters, digits, `_`, `.`, or `-` that starts with a letter or `_` (config keys and identifiers such as `NODE_TEST_CONTEXT`)
    - starts with words and `: ` (error and diagnostic strings such as `update failed: invalid-agent`)
  - The output lines (`<path>:<line>: test literal "<literal>"`, then `fixture-leak: <n> hits`) and exit codes (1 with hits, 0 without) stay the same.
  - Hits never block a slice, set a `Review` line, or add a `Review` round. A `build` Card's hits become clues for the `Phase`'s initial sweep; a fix Card's hits become clues for its round's re-review (R146).
  - `Phase Review` presents Cards, tests, Tiers, ADR candidates, and not-expressible items, with no `Review` flag. `PHASE-FORMAT.md` and `/work-planner` write no `Review:` line on new Cards. A legacy `Review:` line or `Review pending` line changes nothing and needs no manual edit; no `Review pending` line remains after the `Phase` completes (R15).
- Failure:
  - a contract literal reported as a hit, or a hit that sets a `Review` line or adds a round -> violates R148.
- Examples:
  - Given S02's tests and `src/gate.mjs` both contain `--diff-filter=AMR`, `NODE_TEST_CONTEXT`, `reports/mutation.log`, and `update failed: invalid-agent`, none of them in the spec or Card, when `/pull-work` runs S02's post-Dispatch checks, then `fixture-leak` prints `fixture-leak: 0 hits` and exits 0.
  - Given S02's test and `src/total.mjs` both contain `"Alice Example total"`, not in the spec or Card, when `/pull-work` runs S02's post-Dispatch checks, then `fixture-leak` prints one hit and exits 1, S02 still completes, no `Review` line is written, and the hit reaches the initial sweep's lens 3.
  - Given a Phase Review Checkpoint for P05, when it is presented, then no Card shows a `Review` flag and no question asks about one.

### R149 - `Branch Landing` prints a terse, ephemeral `Landing Audit`
- Data: the `Landing Audit` covers every `Phase` completed on the `Working Branch` for every modified `Product`, printed before R135's landing lines:

  ```text
  Landing Audit:
  Review: <phases>: <n> findings (<c> contract, <t> trust, <s> sibling) -> <m> fix Cards, <d> dropped, <r> re-review rounds
  - dropped <path>:<line> - <reason>
  Fixes: <k> fix Cards (<SNN list>), <w> sibling sweeps, <q> senior retries
  - <SNN>: <defect class> (<n> files)
  - <SNN>: senior retry <i> - <Phase Lead diagnosis>
  Oracle: unchanged since <Tests locked> | <e> autonomous edits, test-reviewer approve <a>/<e>
  - <SNN>: <fixture repair|regression case|changed call> - <verdict>
  Changed calls: <n>
  - <SNN>: <path>: <old shape> -> <new shape>
  Follow-ups: <n>
  - <path>:<line> - <defect class> - owner: <slug>[, <slug>...]
  ```

  - `Changed calls:` has one line per public function whose call changed in a locked test (R147), and `Follow-ups:` one line per follow-up (R145). `owner:` is `none` for a file with no owner and `unknown` when the `Product Map` is not valid. Each of the two parts appears only when its count is not 0.

  - Clean parts collapse to one line each: `Review: <phases>: clean (3 lenses, 0 findings)`, `Fixes: none`, `Oracle: unchanged since <Tests locked>`.
  - A `small`-lane `Product` (its `Plan` holds `Tests locked: none (small lane)`) with no `Oracle` edit Card on the `Working Branch` has no lock ref: alone, its line is `Oracle: unchanged, no lock (small lane)`; with 2 or more modified `Product`s, its entry in the `unchanged since` list is `<slug> no lock (small lane)`, and other `Product`s keep `<slug> <Tests locked>`.
  - With 2 or more modified `Product`s, each item line starts with `<slug>`.
  - A `Phase` completed before this change, with no audit facts, shows `Review: <phase>: not recorded`.
- Rules:
  - The `Landing Audit` appears at every `Branch Landing` presentation by `/pull-work`, including re-offers after `hold` in a later Conversation. Then come R135's existing landing lines and R140's `Tracked Docs:` line, with a `Lint Config` the lint lines of R200, the final-check lines of R207, and the `approve` / `hold` question.
  - `Late Fix`es (R201), and the findings of their `Review`, count in the `Review`, `Fixes`, and `Oracle` parts like those of any other round. A fix Card from R204 counts in `Fixes` and `Oracle`, and its line ends with `, no Review`.
  - A follow-up asks the Developer nothing, adds no Card, and does not remove `approve`.
  - It writes no file under `.workflow/`, leaves no untracked file, and adds no question.
  - `/retire-product`'s `Branch Landing` (R143) prints no `Landing Audit`.
- Failure:
  - a `Landing Audit` that writes or leaves any file -> violates R149; `git status --porcelain` stays as it was before `Branch Landing`.
  - a `small`-lane `Oracle` line showing `since none`, `since main`, or a commit hash -> violates R149.
  - a follow-up or a changed call with no line -> violates R149.
- Examples:
  - Given P04 landed clean with no snag, when `Branch Landing` is presented, then `Landing Audit:` is followed by exactly 3 lines, `Review: P04: clean (3 lenses, 0 findings)`, `Fixes: none`, and `Oracle: unchanged since <ref>`, then the existing landing lines.
  - Given P04 had 7 findings, 2 dropped, one 4-file sibling-sweep fix Card S07, one `senior` retry on S05, and one approved fixture repair S03, when `Branch Landing` is presented, then the `Review` line counts 7 findings and 2 dropped with 2 `- dropped` lines, `Fixes` lists S07 (4 files) and S05's retry, and `Oracle` shows `1 autonomous edits, test-reviewer approve 1/1`.
  - Given the follow-ups of R145's `calc` example, when `Branch Landing` is presented, then the audit holds `Follow-ups: 2`, `- src/ledger/run.mjs:41 - unquoted path - owner: ledger`, and `- tools/old.mjs:18 - unquoted path - owner: none`, and `approve` is available.
  - Given S04's changed call from R147, when `Branch Landing` is presented, then the audit holds `Changed calls: 1` and `- S04: src/total.mjs: total(items) -> total({ items, currency })`.
  - Given the Developer answers `hold` and reruns `/pull-work calc` in a new Conversation, when `Branch Landing` is re-offered, then the same `Landing Audit` prints and `git status --porcelain` is empty.
  - Given `small`-lane `calc` with `Tests locked: none (small lane)` landed P01 clean with no `Oracle` edit Card, when `Branch Landing` is presented, then `Landing Audit:` is followed by exactly `Review: P01: clean (3 lenses, 0 findings)`, `Fixes: none`, and `Oracle: unchanged, no lock (small lane)`, and no line reads `Oracle: unchanged since none` (failure guard).
  - Given modified `Product`s `calc` (`Tests locked: abc1234`) and `small`-lane `ledger`, neither with an `Oracle` edit Card, when `Branch Landing` is presented, then the `Oracle` line is `Oracle: unchanged since calc abc1234, ledger no lock (small lane)`.

### R150 - Every Card's `Done when` runs only its own suites
- Data:
  - A Card's **own tests**, by kind:
    - `build`: its own scenarios in its `Acceptance tests`, plus every unit and CLI suite in its `Files`.
    - `verify`: its own scenarios in its `Acceptance tests`.
    - `setup` (including a split Card, R164): the suites its change affects, each named by file path on the Card.
    - `fix` from `Review` (R145): the regression cases in the `Adds` of the `test-fix` Card it depends on, plus every unit and CLI suite in its `Files`.
    - `fix` from `Triage` or Revise, every `Late Fix` with `Kind: fix` (R201) included: the scenarios in its `Restores`, every other failing test it was written for, plus every unit and CLI suite in its `Files`.
    - `fix` from a mutation round (R128): exactly the gate result's `unitSuites` entries (the unit suites importing the mutated files, R161), and the new suite that R128 allows.
    - `test-fix`, any `Scope`: its `Restores` or `Adds` scenarios in its `Acceptance tests`.
    - a cleanup Card (R195), whatever its `Kind`: the existing suites that exercise the file, each named by file path on the Card.
  - A unit or CLI suite in `Files` is a test file listed there that is outside every `Plan`'s `Oracle`. It runs whole. A failing test with no scenario ID runs through its whole test file.
- Rules:
  - The `Done when` names its test files one by one, uses the phase `Gate` suite line's test runner, and selects scenarios by their IDs. It never names an `Oracle` folder or a glob, and never runs a test that is not one of the Card's own tests.
  - **Which runner**: when the phase `Gate` suite line is a splittable suite line (R170), the `Done when` uses its runner prefix, and the line's other steps keep their text and place. When the line is not splittable, with or without the deferral marker, the `Done when` uses the phase header's `Harness` `run` command and its select form instead. A `Done when` is never built by guessing which words of a line that is not splittable are options and which are test paths. This holds for every Card kind, mutation fix Cards included.
  - With a `Lint Config`, the sent `Done when` also runs the focused check on the Card's `Files` (R193). It runs no test and changes nothing in the rules above.
  - `/pull-work`'s check after the Card (R152) reruns the same `Done when` and nothing wider.
  - A newly written `Done when` holds no `{regression-exclude}`: no other Card's unfinished scenario is ever selected. A Card written earlier that holds it is materialized as before and needs no edit.
  - A `Review` fix Card with no regression case and no unit or CLI suite in `Files` runs no test: its `Done when` is `git diff --check HEAD -- <Files>`, and the re-review (R146) and the full suite judge the fix.
  - The Fixture Repair Check (R147) runs only the Card's own tests. While the Card that a `Scope: fixture` repair serves is not `completed`, the result of that Card's scenarios does not fail the check. For a changed call (`Scope: call`), every case must run and be reported, and its result does not fail the check, because the function gets its new shape only afterwards.
  - Both lanes follow these rules.
  - A change that breaks an older test outside the Card's own tests does not stop the Card. It surfaces in the full suite at the end of the `Phase` (R170), and `/pull-work` repairs it as a `Late Fix` (R201) with R151's commit lines.
- Failure:
  - a `Done when` that equals the `Gate`'s `suite` command, runs a whole `Oracle`, or runs a suite that is not the Card's own -> violates R150.
  - the suite line is not splittable and the `Harness` `run` command is not usable (R170) -> the Card is not dispatched; `/pull-work` stops and prints `done-when: no usable runner - <reason>`; the phase file and `Next` stay unchanged.
- Examples:
  - Given `build` Card S02 owning `R3-01` and `R3-02` in `tests/acceptance/p04-s02.test.mjs` with `Files: edit src/parser.mjs; edit tests/unit/parser.test.mjs`, when `/pull-work calc` dispatches S02, then its `Done when` runs those 2 scenarios and `tests/unit/parser.test.mjs`, and no other test file.
  - Given a gate result with `unitSuites: ["tests/unit/total.test.mjs"]` and a `Gate` suite line that uses `node --test`, when the round's fix Card S08 is written, then its `Done when` is `node --test --test-reporter=tap tests/unit/total.test.mjs`.
  - Given `Review` fix Card S11 with `Files: edit src/parser.mjs; edit tests/unit/parser.test.mjs` that depends on regression Card S10 (`Adds: R3-05` in `tests/acceptance/p04-s10.test.mjs`), when S11 is written, then its `Done when` runs `R3-05` and `tests/unit/parser.test.mjs`, and neither the rest of `tests/acceptance/` nor a `ledger` suite.
  - Given P05's suite line `npm test` with the deferral marker and the `Harness` `run` command `npx mocha` with the select form `--grep "<ids>"`, when `/pull-work calc` dispatches `build` Card S02 owning `R3-01` in `tests/acceptance/p05-s02.test.mjs`, then its `Done when` is `npx mocha --grep "R3-01" tests/acceptance/p05-s02.test.mjs`.
  - Given `Review` fix Card S12 with `Files: edit .github/skills/calc/SKILL.md` and no regression case, when S12 is written, then its `Done when` is `git diff --check HEAD -- .github/skills/calc/SKILL.md`.
  - Given S02's change breaks the completed scenario `R1-04` in `tests/acceptance/p01-s01.test.mjs`, when S02's `Done when` passes, then S02 is `completed`, the full suite at the end of P04 fails naming `R1-04`, and a `Late Fix` repairs it in the same run (failure).

### R151 - A break in the full suite names the fix commits
- Rules:
  - When a break remains after R202's run, and one or more `fix` Cards of the `Phase` completed since the previous full suite run of the `Phase` (or since its start, when there was none), the Brief prints one line per such Card's completion commit, oldest first, before the outcome: `Fix commit: <sha7> <subject>`.
  - When the rerun after a `Late Fix` fails (R201), the same lines name the `Late Fix` commits of that round.
  - `/pull-work` uses the same commits to find the cause, so that a break caused by a fix is grouped with it.
  - With no such `fix` Card, no `Fix commit:` line is printed.
- Examples:
  - Given review fix Cards S11 (`a1b2c3d fix(calc): quote parser path`) and S12 (`e4f5a6b fix(calc): guard empty total`) completed, when the full suite breaks on `tests/acceptance/ledger.test.mjs`, then the Brief holds `Fix commit: a1b2c3d fix(calc): quote parser path` then `Fix commit: e4f5a6b fix(calc): guard empty total` before it names the `Late Fix`.
  - Given P04's full suite breaks with no `fix` Card completed, when the Brief prints, then it holds no `Fix commit:` line.
  - Given a test that failed in the full suite and passed by itself, when the Brief prints, then it holds no `Fix commit:` line for it.

### R152 - TAP reporting and read exit codes
- Rules:
  - Every materialized `Done when` that runs `node --test` contains `--test-reporter=tap` exactly once: it is added when absent, and any other `--test-reporter` value (with its `--test-reporter-destination`) is replaced, so TAP is the only reporter.
  - `junior-engineer.agent.md` and `senior-engineer.agent.md` state, as stable markers, that the engineer: runs `Done when` with a timeout above the suite's expected length, or starts it in the background and waits for the `Harness`'s completion notice; never polls output for summary lines and never calls a tool its agent definition does not grant; and reports `Exit code: <n>` only from a completed run it read, otherwise `Exit code: not read`.
  - `/pull-work`'s own rerun of `Done when` after every Card (step 5) decides the Card's result; an engineer's `Exit code: not read` is never treated as a pass.
- Failure:
  - an engineer report with `Exit code: 0` for a run it did not read -> violates R152; `/pull-work`'s rerun still decides the result.
- Examples:
  - Given a fix Card whose `Done when` is `node --test tests/unit/total.test.mjs`, when it is materialized, then the sent command is `node --test --test-reporter=tap tests/unit/total.test.mjs`.
  - Given a `Done when` `node --test --test-reporter=spec tests/unit/a.test.mjs`, when it is materialized, then it holds `--test-reporter=tap` and no `--test-reporter=spec`.
  - Given a `Done when` that runs `dotnet test`, when it is materialized, then no reporter flag is added.
  - Given an engineer whose run timed out before completing, when it reports, then the report holds `Exit code: not read` and `/pull-work` reruns `Done when` itself (failure).

### R153 - Compact fix Cards; engineers never run the mutation tool
- Rules:
  - A mutation fix Card's `Targets` lists each target (R128) with `status: survived` on one line: `` - `<id>` - `<file>:<line>` <mutator> -> `<diff>` ``, with `diff` exact.
  - Targets with `status: no-coverage` are not listed one by one: the Card's `No coverage` label holds one line per file, files in ascending path order: `` - `<file>` - <n> no-coverage mutants on lines <ranges> ``, where `<ranges>` lists ascending line numbers with consecutive runs merged as `<a>-<b>`.
  - Claims name survivor `id`s listed under `Targets`; a summarized no-coverage mutant has no `id` on the Card and cannot be claimed. When it still survives after the rerun, it counts as unproven (R205).
  - The Card's `Do not` holds `run the mutation gate or any mutation tool; /pull-work reruns it`, and `junior-engineer.agent.md` and `senior-engineer.agent.md` carry the same rule. Only `/pull-work`'s mutation step runs the gate script.
- Examples:
  - Given 12 `survived` targets and 200 `no-coverage` targets in `src/report.mjs` and `src/format.mjs`, when the fix Card is written, then `Targets` has 12 lines and `No coverage` has 2 lines.
  - Given no-coverage survivors on `src/report.mjs` lines 10, 11, 12, 31, 40, and 41, when summarized, then the line is `` - `src/report.mjs` - 6 no-coverage mutants on lines 10-12, 31, 40-41 ``.
  - Given a tool that reports every unkilled mutant as `survived`, when the Card is written, then every target is listed under `Targets` and no `No coverage` label appears.

### R154 - `/pull-work` ends its turn while background work runs
- Rules:
  - After `/pull-work` starts background work (subagent dispatches, background `Done when` or `Gate` commands, parallel `Review Lens` batches), its next step is to end its turn. It makes no tool call (status, diff, file, or output reads) about that work until a completion notice arrives.
  - On a completion notice it processes that result; when other background work is still running and nothing else can proceed, it ends its turn again.
  - Foreground work (a dispatch the `Harness` runs to completion before returning) is unchanged.
- Failure:
  - a tool call about running background work between its start and its completion notice -> an idle peek; violates R154.
- Examples:
  - Given `/pull-work` dispatches the three `Review Lens`es in one background batch, when the batch starts, then the turn ends with 0 further tool calls until the first completion notice.
  - Given lens 1 completes while lenses 2 and 3 still run, when `/pull-work` has processed lens 1, then it ends its turn with no `git status` or output read about lenses 2 and 3.

### R155 - An `exit 1` on the rerun reverts the round's tests and continues
- Rules:
  - Applies only to the rerun after the fix round (R128), when the step's first gate run exited `2` within the `Mutation Contract`.
  - A rerun that exits `1` without a contract breach reverts only the round's test changes. Equivalents that `Mutation Reviewer` confirmed stay saved (R158). The first run's other targets count as unproven, and the score uses the first run's numbers (R205).
  - The Brief prints `Mutation rerun failed: <cause> - the round's tests were reverted`, and the `Phase` continues to the full suite in the same run. The gate script is not run a third time.
  - An `exit 1` on the first gate run, any contract breach (R126), and a malformed `Waiver File` (R157) stop as R127 says.
- Failure:
  - non-breach `exit 1` on the rerun -> every unit suite equals its state before the round; the round's commit holds no test change (R128).
- Examples:
  - Given 12 targets, S08's new tests, and 2 confirmed equivalents, when the rerun exits `1` with cause `4 mutants errored at runtime`, then S08's tests are gone, the 2 equivalents are in the `Waiver File`, 10 survivors are unproven, HEAD is `docs(calc): record P03 mutation round`, and the full suite starts.
  - Given the first gate run exits `1` with cause `@stryker-mutator/core is not installed`, when the mutation step runs, then no fix round opens and R127's stop applies (failure).
  - Given the rerun exits `2` with a survivor that has no `diff`, when `/pull-work` reads it, then the step stops with `Mutation stopped: gate script broke the Mutation Contract - survivor <id> has no diff` (failure).

### R156 - Add-on guardrails join only a Card that follows a reverted round
- Rules:
  - A mutation fix Card carries a `Guardrails` label only when it follows a round that R155 reverted. The label then holds, verbatim and in order, every top-level bullet of the resolved add-on's `## Fix-round guardrails` section (R126).
  - R128 allows one round per mutation step, so no fix Card follows a reverted round, and no Card carries the label. The add-on's section stays valid and causes no error.
  - `Workflow Core` writes no guardrail text of its own and names no tool (R126's 0-match check).
- Examples:
  - Given the resolved add-on's section holds 3 bullets, when the round's fix Card S08 is written, then S08 has no `Guardrails` label.

### R157 - `Waiver`s live in the `Waiver File`, written only by the `Gate`
- Data:
  - `Waiver File`: `.workflow/mutation-waivers.json`; one JSON object with exactly one key, `waivers`, an array. A missing file means no `Waiver`s; `{"waivers": []}` is valid.
  - Each `Waiver` is an object with exactly these keys:
    - `file`: non-empty repo-relative path with `/` separators, not absolute, with no `.` or `..` segment
    - `mutator`: non-empty string
    - `source`: the exact text of the mutated source line, without its line terminator; non-empty, no line break
    - `diff`: non-empty string, the survivor's `diff` (R126)
    - `occurrences`: non-empty array of distinct integers `>= 1`, ascending (R159)
    - `reason`: non-empty one-line string, the confirmation reason
    - `approvedBy`: `mutation-reviewer`, or `developer` in a `Waiver` from an earlier version (R158)
  - Key: (`file`, `mutator`, `source`, `diff`); no two `Waiver`s share a key.
  - Written as 2-space-indented JSON ending in one line feed, `Waiver`s sorted by `file`, `mutator`, `source`, then `diff`.
- Rules:
  - Only `/pull-work`'s mutation step (`mutation-round.mjs`) writes the `Waiver File`. The locked-tests guard hook denies every file-edit tool call that targets `.workflow/mutation-waivers.json`, in every `Next` mode and both `Harness`es, with a reason naming the path. No Card lists it in `Files`; a Card whose diff changes it fails its checks (R98, R128) and the change is reverted.
  - Shape check: the mutation step checks the `Waiver File` before the gate script runs. A file that breaks any Data rule above (not JSON, an extra or missing key, a wrong type, an empty value, unsorted or duplicate `occurrences`, a duplicate key) stops the `Gate` before any `Waiver` is read or written: no gate script runs, `Next: gate PNN` stays, nothing commits, and the Brief ends with `Mutation stopped: Waiver File is malformed - <detail>` and `Continue: repair .workflow/mutation-waivers.json by hand or restore it from git, then rerun /pull-work <slug>.`
  - `workflow-check` reports the same shape breaks as warnings (`workflow-check` R165); the shape is defined here only.
- Failure:
  - malformed `Waiver File` -> `Gate` stopped; the `Waiver File` byte-identical; `git status --porcelain` empty.
  - agent edit tool call on the `Waiver File` -> denied; the file unchanged.
- Examples:
  - Given a mutation fix Card S08 dispatched to `senior-engineer`, when `senior-engineer` calls an edit tool on `.workflow/mutation-waivers.json`, then the guard hook denies the call with a reason naming the path and the file is unchanged (failure).
  - Given a `Waiver File` whose second `Waiver` has `"occurrences": [2, 1]`, when the `Gate`'s mutation step starts, then no gate script runs, the file is unchanged, and the Brief ends with `Mutation stopped: Waiver File is malformed - waivers[1].occurrences is not ascending` and the repair `Continue:` line (failure).
  - Given no `.workflow/mutation-waivers.json`, when the mutation step runs, then no survivor is filtered and no error prints.

### R158 - Confirmed equivalents are saved without a question or a limit
- Rules:
  - Every equivalent that `Mutation Reviewer` confirms (R129) is saved as a `Waiver` with `approvedBy: mutation-reviewer`. There is no limit on their number and no question. A `Waiver` with `approvedBy: developer` from an earlier version stays valid and matches as before.
  - `Waiver`s are written in the round's commit (R128), also when the round's tests were reverted by R155. A stop (R127, R157) writes nothing.
  - A new `Waiver` takes its `source` from the survivor's line at confirmation and its `occurrences` per R159. A `Waiver` with the same key as an existing one is merged: `occurrences` become the union, and `reason` and `approvedBy` take the new values.
  - Filtering: after every gate run, `Late Fix` runs included, a script removes each survivor matching a `Waiver` (R159) before anything else sees the result. Fix Cards, `Mutation Reviewer`, `phase-lead`, `Review Lens`es, and engineers receive no waived survivor's `id`, `file`, `line`, or `reason`; a fix Card shows only `Waived: <w>` when `w >= 1`.
  - When the `Waiver File` holds at least 1 `Waiver` after the mutation step, the Brief prints `Mutation waivers: <t> persisted, <w> matched this run, <n> new`: `t` = `Waiver`s in the file, `w` = survivors filtered in the step's last completed gate run, `n` = `Waiver`s added or merged by this step.
  - An unproven survivor is never saved as a `Waiver`.
- Failure:
  - a rejected claim, or a claim of a Card whose checks failed, that is saved as a `Waiver` -> violates R158.
- Examples:
  - Given a round with 25 confirmed equivalents and `"waiverCap": 3` in the `Mutation Config`, when the round ends, then no question is asked and all 25 are saved.
  - Given 2 equivalents saved in P26 and still on changed lines in P27, when P27's mutation step runs and the same 2 survivors return, then they are filtered, no Card claims them, no `mutation-reviewer` judges them, and no question is asked.
  - Given every survivor of a first gate run matches a `Waiver`, when the mutation step finishes, then no fix round opens and the step continues as `exit 0`.
  - Given a claim that `Mutation Reviewer` rejects with input `len = -1`, when the round ends, then the `Waiver File` holds no `Waiver` for it (failure).

### R159 - Occurrences, expiry, and pruning
- Rules:
  - Occurrence number: the 1-based position of a survivor's line among the lines of its file whose text (without line terminator) equals that line's text, counted from the top.
  - Match: a survivor matches a `Waiver` when `file`, `mutator`, and `diff` are equal, the survivor's current line text equals `source` exactly (whitespace included), and its occurrence number is in `occurrences`.
  - One confirmation covers all occurrences present then: a new `Waiver`'s `occurrences` are the occurrence numbers of every survivor with the same key in the confirming gate run. A later occurrence number not in the list is a new decision and returns as a survivor.
  - Editing the line changes its text, so the `Waiver` no longer matches that line (expiry).
  - Pruning: every write of the `Waiver File` drops occurrence numbers greater than the current count of lines equal to `source` in `file`, and drops `Waiver`s left with no occurrence or whose `file` no longer exists. Between writes, a `Waiver` whose `source` reappears matches again.
- Examples:
  - Given `src/paths.mjs` holds `  return s.replace(/\\/g, '/');` on lines 16 and 40, both surviving the same `Regex` mutant with the same `diff`, when the reviewer confirms the claim on line 16, then one `Waiver` with `"occurrences": [1, 2]` is written and both are filtered on the next run.
  - Given that `Waiver` and a third copy added on line 60, when the next mutation step's first gate run reports 3 such survivors, then only the occurrence-3 survivor, which lies on a changed line, is a target (failure).
  - Given line 16 is edited to `  return s.replaceAll('\\', '/');`, when the next gate run reports its mutant, then it is not filtered; line 40 is now occurrence 1 and stays filtered; the next write drops occurrence 2.
  - Given `src/old.mjs` is deleted, when the `Waiver File` is next written, then every `Waiver` for `src/old.mjs` is gone.

### R161 - The `Mutation Contract` requires `diff` and the unit-suite list
- Rules:
  - Every survivor in a gate result carries a non-empty `diff`, and a result with survivors carries a non-empty `unitSuites` naming the unit suites that import the mutated files (R126).
  - A result missing either is a contract breach: the `Gate` stops with `Mutation stopped: gate script broke the Mutation Contract - <detail>` (R127), whether it is the first gate run, the rerun after the fix round, or a `Late Fix` run, and no fix round opens or continues.
  - Add-ons not upgraded to emit `diff` stop their `Gate` this way; `Workflow Core` has no fallback.
- Examples:
  - Given an add-on whose survivors have no `diff`, when its first gate run exits `2`, then the `Gate` stops with `Mutation stopped: gate script broke the Mutation Contract - survivor <id> has no diff` and the tree is clean (failure).
  - Given a gate result with 3 survivors and `"unitSuites": []`, when the `Gate` runs, then it stops with `Mutation stopped: gate script broke the Mutation Contract - unitSuites is empty with survivors` (failure).

### R164 - `work-planner` separates pure logic from thin CLI and I/O shells
- Rules:
  - Applies only when the `Plan`'s recorded mutation line is `mutation: <A> (<stack>)` (R17); with `mutation: none` or `skipped`, R164 adds nothing.
  - Mixed-file rule, carried as this stack-neutral text in `work-planner`: "A production file is mixed when it holds logic that a unit suite imports and also does any of: read the command line or environment, read or write files or the network, start processes, write to standard output or error, or set the process exit status."
  - New work: a `build` Card that creates production code with both kinds of work puts the unit-tested logic and the CLI or I/O shell in separate files in its `Files`; the logic file does none of the mixed-file actions and is covered by unit suites, and the shell is covered by acceptance tests.
  - Existing mixed file: when a `Phase`'s Card would edit a file that is mixed, Plan mode prints `warning: mixed file <path> - unit-tested logic and CLI or I/O in one file; S<NN> splits it first` and schedules one split Card, `## SNN - Split <path> into logic and shell`, ahead of every Card that edits that file or its unit suites in the slice table. The split Card's `Files` holds the mixed file, the new logic file, and their unit suites; its `Done when` runs the file's existing unit and acceptance suites, which pass unchanged.
  - Detection is by judgment against the rule; no detector script runs.
- Failure:
  - a dependent Card ordered before its split Card, or an edited mixed file with no warning and no split Card while mutation is active -> violates R164.
- Examples:
  - Given mutation `stryker-node-esm (node-esm)` and P28 whose S03 edits `core/skills/pull-work/scripts/review-scope.mjs`, which holds pure parsing plus `git` spawns and a CLI block, when Plan mode writes P28, then it prints `warning: mixed file core/skills/pull-work/scripts/review-scope.mjs - unit-tested logic and CLI or I/O in one file; S03 splits it first`, S03 is the split Card, and the edit moves to S04.
  - Given the same Phase with `mutation: none`, when Plan mode writes it, then no mixed-file warning prints and no split Card is added.
  - Given a new CLI `bin/total.mjs` that parses arguments and sums values, when its `build` Card is written, then `Files` creates `src/total.mjs` with `tests/unit/total.test.mjs` and a separate `bin/total.mjs` shell.

### R168 - `landing-audit`, `oracle-edit`, and `review-scope` split into a pure module and a thin CLI shell
- Rules:
  - Scope: one-time catch-up for exactly `core/skills/pull-work/scripts/landing-audit.mjs`, `oracle-edit.mjs`, and `review-scope.mjs` (`<name>` below). It adds no rule, check, or Plan-mode warning for any other script or suite; new mixed files are R164's.
  - Pure module: `core/skills/pull-work/scripts/<name>-core.mjs` holds the logic the unit suite tests. It does none of R164's mixed-file actions: it imports none of `node:child_process`, `node:fs`, `node:fs/promises`, `node:net`, `node:http`, or `node:https`, does not use the `process` global, and imports no CLI shell.
  - CLI shell: `core/skills/pull-work/scripts/<name>.mjs` keeps its file name and its command-line behavior. For the same arguments and repository state it prints the same stdout and stderr lines and exits with the same code as before the split, so every `/pull-work` and `PHASE-FORMAT.md` invocation stays the same, word for word.
  - Unit suite: `tests/unit/<name>.test.mjs` keeps its file name, imports `<name>-core.mjs` instead of the shell, and keeps every test title. The one exception is a test of the shell's direct-run behavior (for example `importing the library does not run the command line`), which moves to the CLI suite.
  - CLI suite: `tests/unit/<name>-cli.test.mjs` moves to `tests/cli/<name>-cli.test.mjs` and keeps every test title, assertion, and expected value. Only references to file paths may change.
  - Unit scope: afterwards no suite under `tests/unit/` names any of the three shell paths in any form (static `import`, `export ... from`, dynamic `import()`, `new URL(...)`, or a spawned command), and none of the three `tests/unit/<name>.test.mjs` suites imports `node:child_process`.
  - The three `tests/cli/` suites run and pass in every full suite run (R170). They are not in StrykerJS's unit suite set (home-repo-workflow R131), so they never run once per mutant.
- Failure:
  - any of these -> violates R168: one of the three `*-cli.test.mjs` suites is still under `tests/unit/`; a `tests/unit/` suite names a shell path; a pure module imports a listed module or uses `process`; a test title from the six suites before the split is missing afterwards; a `tests/cli/` suite is not run by the `Gate` `suite` command; or a shell's stdout, stderr, or exit code changes for the same input.
- Examples:
  - Given the split is done, when `/pull-work`'s `Gate` runs its `suite` command, then `tests/cli/landing-audit-cli.test.mjs`, `tests/cli/oracle-edit-cli.test.mjs`, and `tests/cli/review-scope-cli.test.mjs` run and pass, and `tests/unit/` holds none of the three.
  - Given a Phase that changes `core/skills/pull-work/scripts/review-scope-core.mjs` and `core/skills/pull-work/scripts/review-scope.mjs`, when `/pull-work`'s mutation step runs the `stryker-node-esm` gate script, then the result's `files` is `["core/skills/pull-work/scripts/review-scope-core.mjs"]` and its `unitSuites` is `["tests/unit/review-scope.test.mjs"]`.
  - Given a repository where `node .github/skills/pull-work/scripts/review-scope.mjs sweep calc P04` printed 3 `file:` lines and `Review scope: main..HEAD` and exited `0` before the split, when `/pull-work`'s `Review` runs the same command afterwards, then it prints the same 4 lines and exits `0`.
  - Given `oracle-edit-core.mjs` imports `execFileSync` from `node:child_process`, when `/pull-work`'s `Gate` runs its `suite` command, then the R168 check fails and names `oracle-edit-core.mjs` (failure).
  - Given `tests/unit/landing-audit.test.mjs` still imports `core/skills/pull-work/scripts/landing-audit.mjs`, when `/pull-work`'s `Gate` runs its `suite` command, then the R168 check fails and names that suite (failure).

### R169 - The Pre-Dispatch Check runs only the Card's target tests
- Rules:
  - The checks that run no test stay for every Card: `edit` and `Patterns` paths exist, `create` paths do not, and the `Oracle` equals `Tests locked` (`standard` lane).
  - Tests before Dispatch, by kind:
    - `build`: only the Card's own scenarios. The expected number of tests runs, and at least one fails.
    - `fix` from `Review` whose regression cases were approved in this round (R147): no test. The Fixture Repair Check just proved that each case fails.
    - `fix` from a mutation round: no test. The gate run just listed its survivors.
    - `fix` from `Triage` or Revise: its `Restores` scenarios and the other failing tests it was written for; at least one fails.
    - `verify`: its own tests, which pass; a failure sets the Card `blocked` as before.
    - `setup`, and any other `Review` `fix`: its `Done when`, which only has to run.
    - a cleanup Card (R195): its own tests, which pass; a failure sets the Card `blocked`.
  - The focused check never runs here, also when a `Done when` is run (R193). With a `Lint Config`, the formatting commit comes between the path checks and the tests (R194).
  - A suite file that the Card's `Files` lists as `create` is left out, because it does not exist yet. When nothing is left to run, the test part passes.
  - A miss sets the Card `blocked`, as before.
- Failure:
  - a Pre-Dispatch Check that runs a whole `Oracle`, the `Gate`'s `suite` command, or a test that is not the Card's own -> violates R169.
  - a `build` Card whose own scenarios all pass before any work -> `blocked`; no engineer dispatched.
- Examples:
  - Given `build` Card S02 owning `R3-01` and `R3-02`, when `/pull-work calc` checks it, then exactly those 2 tests run, at least one fails, and S02 is dispatched.
  - Given `Review` fix Card S11 whose regression case `R3-05` was approved and locked in this round, when `/pull-work calc` checks S11, then 0 tests run before its engineer is dispatched.
  - Given `build` Card S02 whose `R3-01` and `R3-02` both pass before any work, when `/pull-work calc` checks it, then S02 is `blocked` and no engineer is dispatched (failure).

### R170 - The full suite runs once at the end of the `Phase`, and its results stand through `Late Fix`es
- Data:
  - **Full suite**: one run of the whole phase `Gate` `suite` command, sibling `Product` suites included.
  - **Results that stand**: the results of a full suite run that ended, made on commit `H`, while every later commit on the `Working Branch` is one of these:
    - a commit that changes only paths under `.workflow/`
    - a commit of a `Late Fix` (R201), with its formatting, test, and relock commits, that changes no listed shared file (R206)
    - a `Tracked Doc` refresh that changed only matched docs (R140)
  - **Cancelled results**: every other commit after `H` cancels them: any merge of `main`, another Card, or a commit made by hand, also when it changes only a document.
  - **Splittable suite line**: a `Gate` `suite` command that breaks none of the rules below. Its words are read as follows:
    - a **step** is one command of the line; steps are joined by ` && `.
    - an **option** is a word that starts with `-`.
    - a word is **path-shaped** when it is quoted, holds `/` or `\` or one of `*`, `?`, `[`, `{`, or is a file name with an extension (`smoke.test.mjs`). This matches the path reading of R148.
    - a step's **program words** are its leading words up to its first option or first path-shaped word, such as `node`, `npx mocha`, `npm test`, or `dotnet test`.
    - a **test path or glob** is a word after a step's program words that is not an option and is path-shaped or names a file or folder that exists.
    - the **runner step** is the step that holds a test path or glob: its program words, then its options, then its test paths and globs. The program words and options are its **runner prefix**. A step that starts with `cd`, `pushd`, `export`, `set`, `source`, or `.` is never a runner step.
  - **Splittable rules**, checked in this order. The check reports only the first rule the line breaks, as `<reason>`:
    1. A `;`, `|`, `||`, `&`, `>`, or `<` outside double quotes: `only && joins steps`.
    2. A step that starts with `cd`, `pushd`, `export`, `set`, `source`, or `.` comes before the runner step: `<word> step before the runner step`.
    3. No step holds a test path or glob: `no test path or glob`. More than one does: `<n> runner steps`.
    4. A word after the runner step's first option that is neither an option nor a test path or glob: `<word> is not a test path or glob`. Every option is written as `--name=value` or as a flag that takes no value.
    5. For a `node` runner, a word directly after a Node option that takes a value (such as `--import`, `--require`, or `--test-reporter-destination`) written without `=`: `<option> value written without =`.
    6. An option after the first test path or glob: `option <option> after a test path`.
  - **Corrected line**: printed only for rules 4 to 6. For rules 4 and 5 it joins the word to the option before it with `=` when that option has no `=`; for a `node` runner, rule 4 joins only to an option that takes a value. For rule 6 it moves the option to the end of the runner prefix. Every other case, rules 1 to 3 included, has no corrected line.
  - **Usable `Harness` `run` command**: the `run` command of the phase header's `Harness` line, read by the same rules with no test path: one step of program words and options only. It breaks rule 1 or 2 as a suite line does, and any other word after its first option breaks rule 4 with the reason `<word> is not an option`.
  - **Deferral marker**: the line `    - deferral: off - <reason>` directly under the `  - suite:` line, where `<reason>` is the check's reason for that line.
- Rules:
  - **Order at the end of a `Phase`**: when the last planned Card is `completed`, `Review` runs with its fix rounds (R122, R146), then the mutation step (R127, R128) with R204, then the full suite with R202's runs and any `Late Fix`es (R201), then `Traceability` and the lock check (R171), then the `Phase`'s completion commit. No full suite run happens before `Review` and the mutation step have ended.
  - **`Next`**: it is `review PNN` from the last planned Card until `Review` completes, then `gate PNN`. An interrupted run continues at the first step that has not ended. It never repeats `Review`, the mutation step, or a full suite run whose results stand.
  - **`small` lane**: the order is `Review`, the full suite with R202 and R201, and completion. It has no mutation step, no mutation run for a `Late Fix`, no `Traceability`, and no lock check.
  - **When the full suite runs again**: only when its results are cancelled, when a run did not end or its results are gone, or when a failed run named no failing test and its `Late Fix` is done (R201). `/pull-work` never adds a run for another reason. When it cannot tell whether results stand, they do not.
  - **Cards that `/work-planner` adds after `Review` completed**: when they are `completed`, the lenses review only the changes since `Review` last completed (R137). When they changed code, the mutation step runs again with one new round, and the full suite follows.
  - **`main` merge before landing**: a merge made when every modified `Product` is green cancels the results. The re-verification (R135) is `Review` of the files that the merge changed (R137), then the full suite, `Traceability`, and the lock check. The mutation step does not run again.
  - **Several `Product`s or `Phase`s on one `Working Branch`**: each `Phase` runs the full suite at its own end. `Branch Landing` needs, for each modified `Product` with a completed `Phase` on the branch, results that stand and cover its latest completed `Phase`: every test file that its `suite` command selects ran in that run. One run can cover several `Product`s. For a line that is not splittable or is marked, only a run of the same command covers it. A `Phase` that is not covered gets a full suite run before landing.
  - **`Phase` in progress when this order is installed**: `/pull-work` uses this order from the next step on, with no edit to a `Plan` by hand. Suite and mutation results from the old order never count. Whatever `Next` says, a `Phase` whose Cards are all `completed` starts at `Review` unless this order has already completed it. `Review` rounds that already ran still count toward R146's limit.
  - **Plan mode check**: before `/work-planner` commits a phase file that it wrote, or whose `Gate` `suite` line or `Harness` `run` command it changed, in any mode, it checks both with a script. A failing suite line prints `Suite line not splittable: <reason>`; a failing `run` command prints `Harness run line not usable: <reason>`. Either prints `Corrected: <line>` when there is a corrected line. `/work-planner` rewrites the line, using the corrected line when one is printed, and checks again.
    - **Limit**: at most 2 rewrites per line. A suite line that is still not splittable, or one that no splittable line can replace while running the same tests, is committed only with the deferral marker. `/work-planner` may add the marker without rewriting when the check prints no corrected line.
    - A `run` command still not usable after 2 rewrites stops Plan mode with `Harness run line not usable: <reason>`, and nothing is committed.
    - A suite line with the deferral marker is not reported, whether or not it is splittable.
    - `Phase Review` shows `Sibling deferral off: <reason>` for a phase whose suite line has the deferral marker.
  - **Splitting**: a full suite may run a splittable line without the deferral marker as several commands, such as one per `Product`. Each command keeps every other step's text and place, and its runner step keeps the runner prefix. Together they run every test file of the line exactly once. A line that is marked or not splittable is never split, and always runs whole.
  - The Brief holds `Gate suites: full` once per full suite run.
- Failure:
  - a break -> R201; until it is repaired there is no completion commit and no `Branch Landing`, and `main` is unchanged.
  - a `Harness` `run` command still not usable after 2 rewrites -> Plan mode stops with `Harness run line not usable: <reason>`; no phase file is committed; earlier commits stay unchanged; the next `/work-planner` run checks again.
  - a committed phase file whose suite line is neither splittable nor marked, or a full suite that splits a line that is not splittable or has the deferral marker -> violates R170.
  - `Branch Landing` presented without results that stand for every modified `Product` with a completed `Phase` -> violates R170.
- Examples:
  - Given `calc` P04 with two `Review` fix rounds and `ledger`'s `Oracle` `tests/ledger/`, when P04 reaches `Branch Landing`, then the whole `suite` command, `tests/ledger/` included, ran exactly once, after the last review and the mutation step, and the Brief holds `Gate suites: full` once.
  - Given the full suite passed on commit `H` and `Late Fix` S14 then landed on the branch, when `Branch Landing` is prepared, then the results stand and no full suite runs.
  - Given the full suite passed on `H` and the Developer then commits a change to `src/total.mjs` by hand, when `/pull-work calc` runs, then the results are cancelled, and the full suite runs again before `Branch Landing` (failure guard).
  - Given the same with a hand commit that changes only `docs/notes.md`, when `/pull-work calc` runs, then the results are cancelled as well.
  - Given the full suite passed on `H` and a new Session was then committed under `.workflow/sessions/`, when `/pull-work calc` runs, then the results stand.
  - Given P04 is `completed`, when `main` moves ahead before `Branch Landing`, then after the merge the lenses review the files the merge changed, the whole `suite` command runs again, and the mutation step does not run.
  - Given `calc` P04 passed its full suite and `ledger` P02 then changed code on the same branch, when P02's full suite passes and its command also selects every test file of P04's command, then `Branch Landing` is offered with no further run.
  - Given a P04 from the old order at `Next: gate P04` with a saved full pass and no completed `Review`, when `/pull-work calc` runs, then `Review` starts first, the saved pass does not count, and no file is edited by hand.
  - Given `/pull-work` ends after the mutation step of P04, when it runs again in a new Conversation, then it starts with the full suite and repeats neither `Review` nor the mutation step.
  - Given P05's suite line `node --test --test-reporter tap tests/calc/*.test.mjs tests/ledger/*.test.mjs`, when `/work-planner calc` writes P05, then it prints `Suite line not splittable: tap is not a test path or glob` and `Corrected: node --test --test-reporter=tap tests/calc/*.test.mjs tests/ledger/*.test.mjs`, and P05 is committed with the corrected line and no deferral marker.
  - Given P05's suite line `node --test --import ./setup.mjs tests/calc/*.test.mjs`, when `/work-planner calc` checks it, then it prints `Suite line not splittable: --import value written without =` and `Corrected: node --test --import=./setup.mjs tests/calc/*.test.mjs`.
  - Given P05's suite line `cd tools && node --test tests/*.test.mjs`, when `/work-planner calc` checks it, then it prints `Suite line not splittable: cd step before the runner step` and no `Corrected:` line, and the rewritten line `node --test tools/tests/*.test.mjs` passes the check.
  - Given P05's suite line `npm test`, when `/work-planner calc` writes P05, then it prints `Suite line not splittable: no test path or glob`, P05 is committed with `    - deferral: off - no test path or glob` under the suite line, and `Phase Review` shows `Sibling deferral off: no test path or glob`.
  - Given that P05, when `/pull-work calc` runs its full suite, then `npm test` runs whole and once.
  - Given P05's `Harness` `run` command `npx mocha --reporter tap`, when `/work-planner calc` checks it, then it prints `Harness run line not usable: tap is not an option` and `Corrected: npx mocha --reporter=tap`.
  - Given P05's `Harness` `run` command still fails the check after 2 rewrites, when `/work-planner calc` checks it the third time, then Plan mode stops with `Harness run line not usable: <reason>` and P05 is not committed (failure).
  - Given P05's suite line `npm test` in a repository with a `test/` folder, when `/work-planner calc` checks it, then `test` is a program word, not a test path, and the check prints `Suite line not splittable: no test path or glob`.

### R171 - `Traceability` reuses the results of the full suite
- Rules:
  - `Traceability` and the lock check run once per full suite run, after no break remains (R201, R202). `Traceability` reads the results of that run and starts no test. R14's pass and fail rules apply to them.
  - A later result of the same test replaces its result in the full run: its run by itself (R202), and its rerun after a `Late Fix` (R201). A regression case that a `Late Fix` added counts through the rerun that ran it.
  - Only a passing test of the active `Product` satisfies an owned scenario ID. A sibling `Product`'s test with the same ID never does.
  - Cancelled results (R170) are never used.
  - Keeping the results leaves `git status --porcelain` unchanged.
  - A suite step that runs `node --test` reports TAP by R152's rule, so its results always hold the test titles.
- Failure:
  - the results are missing, unreadable, or cut off -> `/pull-work` starts no test to replace them and treats no ID as covered. It stops with `Traceability stopped: no suite results - <cause>`, commits nothing, and leaves `Next: gate PNN`; the next `/pull-work` runs the full suite again.
  - an owned scenario ID with no test that ran and passed, or a changed locked file -> `Next: triage PNN`, and `Triage` acts as before: a missing test goes to `/work-planner`, and a changed locked file is reported to the Developer.
- Examples:
  - Given P04 owns `R3-01` to `R3-04` and the full suite ran and passed them, when `Traceability` runs, then it passes, and `calc`'s acceptance suite ran once.
  - Given `[R3-04]` failed in the full suite and passed by itself, when `Traceability` runs, then `R3-04` counts as covered.
  - Given the results hold no passing `[R3-04]` test, when `Traceability` runs, then it fails naming `R3-04` and `Next` is `triage P04` (failure).
  - Given the only passing `[R3-04]` test is in `tests/ledger/`, when `calc`'s `Traceability` runs, then it fails naming `R3-04` (failure).
  - Given the suite results are gone when `Traceability` starts, when `/pull-work calc` runs that step, then it prints `Traceability stopped: no suite results - ...`, `Next` stays `gate P04`, and no test runs (failure).

### R172 - `/work-planner` sweeps for known rework causes before `Phase Review`
- Data: the phase file's header holds `- **Planning sweeps:**` with exactly three sub-bullets, in this order. Each value is its hits separated by `; `, or `none`, or `not applicable - <reason>`.
  - `Locked tests:` one hit per conflicting test, `[<ID>] <path> - <SNN>`, or `[<ID>] <path> - owned by <slug>` for a test in a sibling `Product`'s `Oracle`.
  - `Sibling rules:` one hit per conflicting line, `<path>:<line> - <SNN>`.
  - `Path case:` one hit per Card that compares Git paths, `<SNN>`.
- Rules:
  - The three sweeps run before every `Phase Review` is presented, in both lanes, also after Revise, Reconcile, Defect, and `Triage`. They cover every Card that awaits approval.
  - **Locked tests**: for each spec rule the Cards change or retire, find every test in any `Plan`'s `Oracle` that asserts the old behavior. A hit in the active `Plan`'s `Oracle` gets a `test-fix` Card with `Scope: assertion` in this `Phase`, and every Card whose change breaks that test depends on it. A hit in a sibling's `Oracle` gets no Card and no edit; the line shows the Developer the conflict before approval.
  - **Sibling rules**: when a Card adds or changes a rule about `git status --porcelain`, a clean tree, or reverting changes, read every `SKILL.md` in the repository for a line that states the same kind of rule. Each file with a line that would contradict the change goes into the `Files` of the named Card, and no `Do not` forbids it. With no such Card, or no `SKILL.md`, the value is `not applicable - <reason>`.
  - **Path case**: each Card that compares paths reported by Git pins in its `Decisions` that paths differing only in letter case are the same path when Git's `core.ignorecase` is `true` (the Windows default), and has a scenario or a unit case for it. With no such Card the value is `not applicable - <reason>`.
  - `Phase Review` shows the three lines with the Cards, and adds no question. `/pull-work`'s `Review` rounds do not run these sweeps; `Phase Lead`'s sibling sweep (R145) covers them.
- Failure:
  - a missing or empty sweep line -> `Phase Review` is not presented until that sweep has run.
  - a hit in the active `Plan`'s `Oracle` with no `test-fix` Card -> violates R172.
- Examples:
  - Given P05 retires the rule that `[R2-04]` in `tests/acceptance/p02-s02.test.mjs` asserts, when `/work-planner calc` reaches `Phase Review`, then the header holds `Locked tests: [R2-04] tests/acceptance/p02-s02.test.mjs - S01`, and S01 is a `test-fix` Card with `Scope: assertion`.
  - Given S03 lets a revert leave files in place and `core/skills/pull-work/SKILL.md` line 58 says that any leftover path is reverted, when `/work-planner` runs the sweeps, then the header holds `Sibling rules: core/skills/pull-work/SKILL.md:58 - S03` and S03's `Files` lists that file.
  - Given S04 compares `git status` paths with a Card's `Files`, when `/work-planner` runs the sweeps, then the header holds `Path case: S04`, and S04 pins that `src/A.mjs` and `src/a.mjs` are the same path when `core.ignorecase` is `true`.
  - Given a `Phase` that only adds a new CLI option, when `/work-planner calc` presents `Phase Review`, then the header still holds all three sub-bullets, such as `Locked tests: none`.
  - Given the phase header has no `Path case:` line, when `/work-planner calc` reaches `Phase Review`, then it runs that sweep and writes the line before it presents the Cards (failure).

### R173 - A `Review` round locks all its regression tests, then runs its fix Cards in parallel
- Rules:
  - **Lock first**: after `Phase Lead` returns a round's fix Cards, `/pull-work` runs Fixture Repair (R147) for every regression Card of the round, one at a time in Card order, until each is approved and its tests are locked (`small` lane: committed). No fix Card of the round starts before that, including a fix Card with no regression case.
  - **Then dispatch**: every `junior` or `senior` fix Card of the round whose `Files` share no path with another one is dispatched in one parallel batch. Cards that share a path run in Card order, each after the earlier one is `completed`. A `main` fix Card runs inline, one at a time.
  - Each Card keeps its own checks, escalation, and commit. A stop on one Card follows R99 and never reverts or cancels another Card's work.
  - When every fix Card of the round is `completed`, the re-review of R146 follows, with no full suite and no mutation run between.
- Failure:
  - a rejected regression Card (R147) -> 0 fix Cards of the round dispatched; regression tests already locked in the round stay; `Next: phase review PNN`.
  - a fix Card dispatched while a regression Card of its round is not `completed` -> violates R173.
- Examples:
  - Given a round with regression Cards S10 and S12, fix Card S11 (`Files: edit src/parser.mjs`), and fix Card S13 (`Files: edit src/total.mjs`), when `/pull-work calc` runs the round, then S10 and S12 are both locked first, and S11 and S13 are then dispatched in one batch.
  - Given S13 also edits `src/parser.mjs`, when `/pull-work calc` runs the round, then S13 is dispatched only after S11 is `completed`.
  - Given S10 is approved and S12 is rejected, when `/pull-work calc` stops, then S11 and S13 were not dispatched, S10's locked test stays, and `Next` is `phase review P04` (failure).

### R174 - `Card Check` compares every Card with the spec and the files it edits before acceptance cases are written
- Data:
  - `card-reviewer`: a read-only agent, dispatchable by that name in both Harnesses and layouts, with no edit tool and no tool that runs commands. It asks the Developer nothing.
  - It receives the spec path, `.workflow/language.md`, `plan.md`, the active phase file, and the IDs of the Cards to check. It receives no explanation or opinion from the session that wrote the Cards.
  - Checked fields: the parts of a Card that steer code: `Goal`, `Scenarios`, `Restores`, `Files`, `Patterns`, `Decisions`, `Public functions` (R214), and `Do not`.
  - Its report has these lines. Every quote is exact text from one line of the named file and is never empty.
    - `Checked: <SNN>[, <SNN>...]`, naming every Card it was given
    - per spec fault: `Fault: <SNN> <field> - card: "<quote>" - spec: <R#> line <n> "<quote>" - <what the code would do wrong>`
    - per file fault: `Fault: <SNN> <field> - card: "<quote>" - file: <path>:<n> "<quote>" - <what the code would do wrong>`
    - per contradiction (R175): `Contradiction: <SNN>[, <SNN>...] - spec: line <n> "<quote>" - spec: line <n> "<quote>" - <why both cannot be true>`
    - `Faults: none` when it has no fault and no contradiction
  - The phase file's header holds one `- **Card Check:**` line (R178).
- Rules:
  - **When**: in both lanes, `/work-planner` (and the `planner` agent, for `Setup-Card Approval`) runs `Card Check` before it presents `Setup-Card Approval` or `Phase Review`, after the sweeps of R172 where they apply, and before any acceptance case for those Cards is written.
  - **Which Cards**: every Card that the next of those Checkpoints presents, of any `Kind`, `Tier`, and size, also after Revise, Reconcile, Defect, and `Triage`. A Card is skipped only when it was already checked with the same text in its checked fields, the same spec commit, and no change since then to a file its `Files` or `Patterns` name. A change to another field, such as `Tier` or `Acceptance tests`, makes no new check due.
  - **Out**: Cards that no Checkpoint presents, such as fix Cards that `/pull-work` adds during `Review`, mutation fix Cards, and a `setup` Card tightened after a stop (R96).
  - **What is read** for a Card:
    - Spec: every requirement it names; every requirement those refer to; every other requirement, quality threshold, external constraint, or product interface whose rule governs a file, command, agent, or Glossary term the Card changes. Only the active `Product`'s spec is read, and no Session is read.
    - Files: every `edit` path in `Files`, read whole, and the line each `Patterns` entry names. `create` paths do not exist yet and are not read.
  - **Spec fault**: an engineer who follows the Card exactly would write code that breaks a spec rule. This includes a dropped condition, wording broader or narrower than the rule, and a rule that governs the Card's change but is missing from the Card. For a missing rule, the report quotes the Card line that should hold it, or the `Goal`. This includes a `Patterns` line whose copied code would break a spec rule, and a listed public function that is an internal step and not behavior that the spec describes (R214). For such a function the report quotes the spec rule that the Card's scenarios for the module prove.
  - **File fault**: following the Card's `Decisions` would remove, reorder, skip, or contradict an existing step, ordering rule, or sibling rule in a file the Card edits, and the Card does not name that line as one it replaces. A Card whose `Decisions` quote the line and state its replacement has no file fault for it; the spec check still judges the replacement.
  - **Not a fault**: style, size, `Tier`, or order; a choice the spec leaves open (`Left To Planning`) or does not mention; a rule that another Card of this `Phase`, a completed `Phase`, or a later `Phase` in the roadmap covers, when this Card's code does not break it.
  - The check reports every fault and contradiction in one pass. It never stops at the first one.
  - A slow check runs to its end. No time limit lets an unchecked Card reach the Developer.
  - When acceptance cases awaiting approval already exist and no check is recorded for their Cards, the check still runs before `Phase Review`, and the cases of every Card that the fix pass changes are rewritten.
- Failure:
  - **A failed check**: the agent cannot be dispatched, ends with an error, or returns an unusable report (no `Checked:` line, a given Card missing from it, neither a finding nor `Faults: none`, or a quote that is not in the named file). The check gets one new dispatch. When that dispatch also fails, the check has failed twice, and planning stops:
    - The brief prints `Card Check failed: <cause>`. No Checkpoint is presented, and no acceptance case is written. Cards stay `planned`.
    - The header records no result, so the next run checks again. `/work-planner` commits `plan.md` and the phase file when it changed them. Acceptance cases from an earlier run that await approval stay on disk, uncommitted.
    - `Next` is `plan PNN` when the stop comes before `Setup-Card Approval`, otherwise `phase review PNN`. The brief's last line is `Continue: run /work-planner <slug> in a fresh Conversation.` (in the `planner` agent, the `Continue:` line of R13).
  - a file changed or an acceptance case run by `card-reviewer` -> violates R174.
  - a Checkpoint that presents a Card whose current checked fields have no recorded check -> violates R174.
- Examples:
  - Given spec line 40 `A refund over 100 needs a manager, except for a damaged item.` and S05's `Decisions` say `A refund over 100 needs a manager.`, when `/work-planner calc` runs `Card Check`, then the report holds a `Fault: S05 Decisions` line that quotes both lines, before any acceptance case of S05 exists.
  - Given `core/skills/pull-work/SKILL.md` line 58 says `Revert every leftover path before the next Card.`, S05 edits that file, and S05's `Decisions` say `Leave leftover paths for the Developer.` without naming line 58, when `card-reviewer` runs, then the report holds `Fault: S05 Decisions - card: "Leave leftover paths for the Developer." - file: core/skills/pull-work/SKILL.md:58 "Revert every leftover path before the next Card." - ...`.
  - Given the same S05 whose `Decisions` say `Replaces SKILL.md:58 "Revert every leftover path before the next Card." with: leave leftover paths for the Developer.`, when `card-reviewer` runs, then it reports no file fault for line 58.
  - Given a `small`-lane plan with one `main` Card S01, when `/work-planner calc` runs, then `card-reviewer` checks S01 before its acceptance cases are written.
  - Given S02 says nothing about a rule of R4 that S03 of the same `Phase` implements, and S02's code does not break that rule, when `card-reviewer` runs, then it reports no fault for S02.
  - Given S01-S04 passed the check and the Developer changes only S03's `Tier` at `Phase Review`, when the Checkpoint continues, then no new check runs.
  - Given P02 opens with setup Card S01, when the `planner` agent reaches `Setup-Card Approval`, then S01 was checked first, and S02-S04 are checked later, before their acceptance cases are written.
  - Given `card-reviewer` returns a report whose spec quote is not in the spec, and a second dispatch returns no `Checked:` line, when `/work-planner calc` continues, then it prints `Card Check failed: ...`, presents no `Phase Review`, writes no acceptance case, `Next` is `phase review P02`, and `git status --porcelain` is empty (failure).

### R175 - `Card Check` treats the spec as the authority, and a contradiction holds only its own Cards
- Rules:
  - `card-reviewer` reports on the spec in one case only: two spec rules that the checked Cards use cannot both be true for the same input or state. It reports them as a `Contradiction:` line, not as a fault.
  - An unclear rule, a missing rule, a rule it would write differently, or a difference between the spec and a Session gives no report line.
  - `/work-planner` never picks one side of a contradiction, never edits the spec, and does not stop planning for it. A fault whose only fix would break another spec rule is shown as a contradiction that quotes both rules.
  - **Held Cards**: every Card that a contradiction names is held. A held Card gets no fix for that contradiction and no acceptance case. It stays `planned`, and the Checkpoint does not approve it, also when the Developer approves all. Every other Card is fixed, written, and approved as usual.
  - The Checkpoint (`Phase Review` or `Setup-Card Approval`) shows each contradiction with both spec lines, the Cards it holds, and one black-box `/behavior-spec <slug>` prompt that names the observable behavior to decide. It asks no extra question for it.
  - After the Checkpoint, `Next` follows the approved Cards. When the Checkpoint approves no Card, `Next` stays `plan PNN` before `Setup-Card Approval`, otherwise `phase review PNN`. `/pull-work` never completes a `Phase` that holds a held Card: when only held Cards remain, `Next` is `phase review PNN`.
  - **Resume**: after the spec changes, the next `/work-planner <slug>` run reconciles (R20) and checks every held Card again before the next Checkpoint. With an unchanged spec, the run shows the same contradictions again and dispatches no check for the held Cards.
- Failure:
  - a spec edit by any agent during `Card Check`, a contradiction settled without the Developer, or an acceptance case written for a held Card -> violates R175.
- Examples:
  - Given S02 uses spec line 30 `An empty cart totals 0.` and spec line 88 `An empty cart is rejected as empty-cart.`, and S01, S03, and S04 have no item, when `/work-planner calc` presents `Phase Review` and the Developer approves all, then S01, S03, and S04 are `ready` with acceptance cases, S02 stays `planned` with none, the Checkpoint showed both lines and a `/behavior-spec calc` prompt, and exactly 1 question was asked.
  - Given the spec does not say how long a name may be and S03 pins 80 characters, when `card-reviewer` runs, then it reports nothing about the length.
  - Given S02 is held and the spec is unchanged, when `/work-planner calc` runs again, then it shows the same contradiction and dispatches 0 `card-reviewer` runs for S02 (failure).

### R176 - One fix pass, disputed faults go to the Developer, and a Developer change is checked once more
- Data:
  - A **clear fault**: the quoted spec or file line states its rule with one reading, and a change to the Card's own text alone makes the Card follow it.
  - A **disputed fault**: `/work-planner` finds the Card already follows the quoted line, or finds that the quoted line does not govern the Card's change. A dispute is one line, `Disputed: <SNN> <field> - <spec: R# line n | file: path:n> "<quote>" - <reason in one line, quoting the line that supports the Card>`.
- Rules:
  - After the one check, `/work-planner` fixes every clear fault in one pass and asks the Developer nothing. It may change, add, split, or remove Cards, and it never edits the spec. The sweeps of R172 run again for the changed Cards inside the pass.
  - Fixed Cards are not checked again. The Checkpoint lists them (R178).
  - Every fault that is not clear is either disputed or, when its only fix breaks another spec rule, a contradiction (R175).
  - **Disputed Cards at the Checkpoint**: a Card with a disputed fault gets no acceptance case until the Developer decides. The Checkpoint shows the `Fault:` line and the `Disputed:` line with the Card, and the Card is discussed as a named item (R23) even when the Developer approves all. The Developer decides: approve the Card as written, change it, or reject it. After an approve or a change, its acceptance cases are written and shown in the same discussion before it ends approved.
  - **Recheck**: a Card whose checked fields the Developer changes at a Checkpoint, for a disputed fault or any other named item, is checked once more before its acceptance cases are written or changed. A fault or contradiction from that recheck does not stop planning and does not hold the Card. It gets no fix pass and no further check. It is shown with the changed Card in the discussion and printed in the brief as one line per finding, `Recheck: <SNN> - <the Fault: or Contradiction: line>`. A clean recheck prints `Recheck: <SNN> - no fault`.
  - With 0 faults in the check, no fix pass runs.
  - A recheck that fails twice (R174) stops planning as R174 describes. Cards that the Developer approved earlier in that Checkpoint stay approved, and the changed Card stays `planned` with the Developer's change.
- Failure:
  - a second fix pass, a check of a Card that the fix pass changed, or a second recheck of the same Developer change -> violates R176.
  - an acceptance case written for a Card with a disputed fault before the Developer decides -> violates R176.
- Examples:
  - Given the check reports 2 clear faults on S02 and 1 on S05, when `/work-planner calc` continues, then it fixes all 3 with 0 questions, dispatches 0 more `card-reviewer` runs, and `Phase Review` lists S02 and S05 as fixed.
  - Given the check reports `Fault: S04 Decisions` for a rule that S04 already follows, when `/work-planner calc` disputes it, then `Phase Review` shows the `Fault:` and `Disputed:` lines, S04 has no acceptance case, and after the Developer answers `approve` S04 is discussed alone and ends approved as written with its cases written.
  - Given the Developer changes S04's `Decisions` in that discussion and the recheck reports a new fault, when the discussion continues, then S04's acceptance cases are written, S04 is shown for approval with the `Recheck: S04 - Fault: ...` line, the brief repeats that line, and planning does not stop.

### R178 - Each Checkpoint that presents Cards shows the `Card Check` result
- Data: the phase file's header holds `- **Card Check:** <n> Cards checked (<SNN>[, ...]); <f> faults fixed (<SNN>[, ...]); <u> unresolved`.
  - `<n>` counts the Cards that the Checkpoint presents, all of them checked. `<f>` counts the faults that the fix pass fixed, followed by the fixed Cards, or `(none)`. `<u>` counts the unresolved items: each disputed fault and each contradiction is one item.
  - One sub-bullet per unresolved item:
    - `<SNN>: disputed - <the Disputed: line's source, quote, and reason>`
    - `<SNN>[, <SNN>...]: contradiction - <spec path>:<line> "<quote>" vs <spec path>:<line> "<quote>"`
- Rules:
  - The line is written before `Setup-Card Approval` and `Phase Review`, and rewritten when the Checkpoint completes: decided items leave it, and only contradictions that still hold Cards stay. It is committed with the phase file. All three counts are always written, also when they are 0.
  - `Phase Review` shows the line and its sub-bullets with the Cards, and adds no question. `Setup-Card Approval` shows the same for its `setup` Cards.
  - The line shows no rulings and no `Held:` sub-bullet. The Checkpoint shows no report quote or check detail beyond the `Fault:`, `Disputed:`, and `Contradiction:` lines of unresolved items, unless the Developer asks.
- Failure: a missing line -> no Checkpoint is presented; the check runs first.
- Examples:
  - Given 4 Cards with no fault, when `/work-planner calc` presents `Phase Review`, then it shows `Card Check: 4 Cards checked (S01, S02, S03, S04); 0 faults fixed (none); 0 unresolved` and asks one question.
  - Given 3 faults fixed on S02 and S05, one disputed fault on S04, and one contradiction holding S06, when `Phase Review` is presented, then the line ends with `3 faults fixed (S02, S05); 2 unresolved`, followed by one `S04: disputed - ...` and one `S06: contradiction - ...` sub-bullet.
  - Given the phase header has no `Card Check:` line, when `/work-planner calc` reaches `Phase Review`, then it runs the check before it presents the Cards (failure).

### R183 - Path rules treat `core/` in a Workflow source like `.github/`
- Data:
  - Workflow source: a repository root that holds both `core/skills/pull-work/SKILL.md` and `language-addons/README.md` (home-repo-workflow spec). In practice this is `Personal.Workflow`.
  - Path rule: a Workflow Core rule that gives a path its own treatment because it starts with `.github/`. There are three:
    - R139: a Markdown file under `.github/skills/`, its `README.md` included, is not a human-facing prose doc.
    - R141 default sort: how a `.github/` path that an `R#` names counts towards Move or Drop.
    - R141 target-rule check: the `R126` finding for a new path under `.github/`.
- Rules:
  - In a Workflow source, a path that starts with `core/` gets the same result from each path rule as the same path with `.github/` in place of `core/`.
  - In every other repository, a path that starts with `core/` gets the result of ordinary project content, such as `src/`.
  - Paths that start with `.github/` keep their result in every repository, a Workflow source included.
  - Only a `core/` folder at the repository root counts. `packages/core/skills/a/README.md` is ordinary project content everywhere.
  - The repository that a command runs in decides, from its two marker files, each time the command runs. `WORKFLOW_HOME`, the repository's name, its `AGENTS.md`, and its Git remote do not decide. The result is the same in both `Harness`es and both layouts.
  - `core/` is never a root from which a mutation add-on resolves, in any repository (R126).
- Failure:
  - only one marker file exists, or neither -> the repository is not a Workflow source. Its `core/` folder is ordinary project content; no error, warning, or question appears.
- Examples:
  - Given a Workflow source and a Card whose `Acceptance tests` line names `core/skills/pull-work/README.md`, when `/work-planner workflow-core` prepares `Phase Review`, then the Card is presented and not redrafted, as it was for `.github/skills/pull-work/README.md`.
  - Given Project Repo `shop` with its own `core/skills/cart/README.md` and no `language-addons/`, and a Card whose `Acceptance tests` line names that file, when `/work-planner shop` prepares `Phase Review`, then the Card is redrafted as a tag-line check before the Checkpoint (failure).
  - Given a Workflow source and an outgoing `R#` whose only path is `core/skills/pull-work/README.md`, when `/retire-product` prints its fold plan, then that `R#` has a Move row. Given `shop` and an outgoing `R#` whose only path is `core/skills/cart/README.md`, then that `R#` has a Drop row.
  - Given a Workflow source and a Move suite whose new path is under `core/tools/workflow-core/tests/acceptance/` and whose line 40 contains `Stryker`, when `/retire-product` prints its plan, then the row includes `breaks: R126 Stryker line 40`. Given the same suite in `shop` with a new path under `core/tests/acceptance/`, then the row has no `R126` finding.
  - Given a Project Repo that holds `core/skills/pull-work/SKILL.md` but no `language-addons/README.md`, when `/retire-product` prints its plan there, then every `core/` path is treated as ordinary project content (failure).
  - Given the copy layout, `mutation.workflow.json` naming `stryker-javascript`, and that add-on only under the repository's `core/skills/`, when the `Gate` runs, then no script runs and it stops with cause `add-on 'stryker-javascript' is not installed` (failure).

### R184 - Live files name the `Workflow Core` source as `core/`
- Data:
  - Source path: a path to a `Workflow Core` file in `Personal.Workflow`. It starts with `core/`.
  - Runtime path: a path to an installed or copied `Workflow Core` file, such as `.github/skills/...` in a skill's text, or `.github/` and `.claude/` in a copy-layout `Project Repo`, a `Home Repo`, or a test repository that stands for one of them.
  - Live files: every test with its support files, every script, the Markdown docs outside `docs/research/`, `.workflow/language.md`, `.workflow/specs/`, and the header lines of the `workflow-check` and `workflow-core` `plan.md`.
  - Historical files: `.workflow/sessions/`, `.workflow/incubations/`, `.workflow/adr/`, every `phase-NN.md` written before the move, and `docs/research/`.
- Rules:
  - No live file gives a source path under `.github/`, `.claude/`, or `.codex/`. A live file may name the old location where it describes the move itself or a version from before it (skill-review R181).
  - Runtime paths do not change. A skill or agent names `core/` only where it means a Workflow source, as `/addon-author` does (home-repo-workflow R45).
  - The move changes no historical file.
  - Tests:
    - The only tests removed are those that check nothing but `locked-tests.json`. A test that checks it and something else keeps its other assertions under the same scenario ID.
    - Every other test keeps its scenario ID, title, assertions, and expected values. A source path inside them may change to `core/`, and an expected value may change where R35, R36, R45, or R179-R183 changes the behavior that the test checks.
    - The full suite passes after the move: every test file under `tests/` and under `core/tools/*/tests/`.
  - Plan headers:
    - Each `Oracle` path of the `workflow-check` and `workflow-core` `Plan`s names an existing file or folder, and none starts with `.github/`.
    - `main` never holds a commit in which a suite that was locked before the move lies outside its `Plan`'s `Oracle`. The suites and the header lines therefore land together.
    - After the move, the `Gate`'s lock verification passes for both `Plan`s, and the guard denies an edit to a moved locked suite in a `Launch Script` session.
  - `Waiver`s: a moved file has a new path, so a `Waiver` for its old path no longer matches, and the next write of the `Waiver File` drops it (R159). Neither the workflow nor an agent rewrites `file` in a `Waiver` for the move. Its mutants are judged again under R129, with no question to the Developer.
- Failure:
  - a live test reads a source path that no longer exists, or a `Plan` header names one -> the suite or the lock verification fails, the `Gate` does not pass, and `Branch Landing` is not presented.
  - a test other than the ones named above is missing after the move -> R184 fails, naming its file and title.
- Examples:
  - Given the moved source, when `/pull-work`'s `Gate` runs its full `suite` command, then it passes, `[R35-16]` (which reads only `locked-tests.json`) is gone, and every other scenario ID from before the move ran and passed.
  - Given a test that builds a copy-layout repository holding `.github/skills/pull-work/SKILL.md`, when the source moves, then that path in the test stays.
  - Given the moved source, when `core/skills/pull-work/SKILL.md` is read, then its commands still name `.github/skills/pull-work/scripts/...`.
  - Given the `workflow-check` suites moved to `core/tools/workflow-check/tests/acceptance/` while that `Plan`'s `Oracle` line still names `.github/tools/workflow-check/tests/acceptance/`, when the `Gate` runs, then it does not pass and `main` is unchanged (failure).
  - Given a `Launch Script` session in `Personal.Workflow` after the move, when an agent edits a locked suite under `core/tools/workflow-check/tests/acceptance/`, then the guard denies the edit and the file is unchanged (failure).
  - Given a `Waiver` for `.github/skills/pull-work/scripts/gate-core.mjs` and that file moved to `core/skills/pull-work/scripts/gate-core.mjs`, when the next `Gate` reports the same mutant, then it is not filtered and goes to `Mutation Reviewer` if it is claimed equivalent; when the `Waiver File` is next written, the old `Waiver` is gone.

### R185 - `/queue` and a status script that costs no tokens
- Data:
  - Status script: `node .github/skills/queue/scripts/queue.mjs status`, run from the repository root. In the Home layout its path is `$WORKFLOW_HOME/.claude/skills/queue/scripts/queue.mjs`.
  - Entry: one `Feature` or one `Relief` in the `Feature Queue`.
  - Output, in this order. A part with nothing to show is left out, except the first and the last line:
    1. `Feature Queue: <branch>`, where `<branch>` is the branch that was read (R186), or `detached HEAD`; ` - empty` follows when there is no Entry to show
    2. `Relief: <name> on <slug> (<route>) - <state>`, then its Product line (R186) when it is active. `<state>` is `active`, or `pending until <branch> lands on main`
    3. `Active: <name>`, or `Paused: <name>` while a `Relief` is active, then one Product line for each of its `Product`s in declared order
    4. `Queued:`, then `<n>. <name> - <slug>[, <slug>...]` for each queued `Feature`. `<n>` is its position among the `Feature`s that are not done, so the first queued one is 2
    5. `Parked Incubations: <slug>[, <slug>...]`, sorted by name
    6. `Mismatch: <text>` and `Warning: <text>` lines
    7. the `Next:` line (R187), always last and always exactly 1
- Rules:
  - The script makes 0 model calls and 0 network calls. It changes no file, branch, index entry, or commit. The same repository state gives byte-identical output in both `Harness`es and both layouts.
  - `/queue` with no argument runs the status script, shows its output word for word, and ends its turn with 0 questions.
  - `/queue <text>` starts triage (R188). `/queue` is listed and runs in both `Harness`es and both layouts. It works in any `Project Repo`, with or without `.workflow/incubations/`.
  - A missing `.workflow/feature-queue.json` is an empty `Feature Queue`, not an error. Status never creates the file.
  - Exit codes of the script, for every subcommand: 0 success; 1 malformed `Feature Queue` or a failed Git command; 2 usage; 3 a rejected change or a missing precondition. For 1, 2, and 3 the message is on stderr and stdout is empty.
- Failure:
  - no `.workflow/` folder -> exit 3, `queue: no-workflow-folder: run /brain-storm to start.`
  - not a Git repository -> exit 3, `queue: not-a-git-repository`.
  - no local `main` branch -> exit 3, `queue: missing-main: /queue requires a local 'main' branch.`
  - unknown subcommand or extra argument -> exit 2 with one usage line.
  - In each case nothing changes, and a later valid run works.
- Examples:
  - Given clean `main`, no `.workflow/feature-queue.json`, and `.workflow/incubations/dark-mode.md` with `Status: incubating`, when the status script runs, then it exits 0, creates no file, and prints exactly `Feature Queue: main - empty`, `Parked Incubations: dark-mode`, and `Next: none - the Feature Queue is empty. Add work with /queue <idea>.`
  - Given the same repository with no `.workflow/incubations/` folder, when the status script runs, then the output has no `Parked Incubations:` line and the exit code is 0.
  - Given a folder that is not a Git repository but holds `.workflow/`, when the status script runs, then it exits 3 with `queue: not-a-git-repository` on stderr and nothing on stdout (failure).

### R186 - The `Feature Queue` holds declared intent; stages are computed
- Data:
  - `Feature Queue` file: `.workflow/feature-queue.json`, one JSON object, 2-space indent, ending in one line feed:
    - `features`: an array in priority order. Each `Feature` has:
      - `name`: lowercase kebab-case, unique among all Entries
      - `products`: non-empty array of distinct `Product` slugs, in working order. A slug with no `Behavior Spec` yet is allowed
      - exactly one of `source` (`.workflow/incubations/<slug>.md` or `.workflow/sessions/<file>.md`) or `focus` (one non-empty line of text with no control characters)
    - `relief`: `null`, or one object with `name`, `product` (one slug), `route` (`defect` or `change`), `focus` (as above), and `phases` (integer `>= 1`; 1 unless extended, R190)
  - The file holds no stage, status, date, or `Next` value. It may also hold bookkeeping keys that planning names (see Left To Planning). A file without them is valid, and they never carry a stage.
  - Product line: `- <slug>: <stage>`, with ` (Next: <Next line of the Plan>)` after it when the `Product` has a `Plan`, or ` (new Product)` when it has no `Behavior Spec`.
  - Stages. The first row that applies wins:

    | Stage | When | Command |
    |---|---|---|
    | `landed` | a commit on `main` holds the `Plan` at `Next: done` or `Next: carry-forward`, reconciled with a spec that names every final Session that belongs to the Entry for this `Product` (at least 1) | none |
    | `draft session` | the newest Session that belongs to the Entry for this `Product` is a `draft` | `/brain-storm` |
    | `needs session` | no Session belongs to the Entry for this `Product` | `/brain-storm` |
    | `needs spec` | the spec is missing, or its `## Sources` does not name one of those Sessions | `/behavior-spec` |
    | `needs plan` | no `Plan`, or the spec changed since the `Plan` last reconciled (R20) | `/work-planner` |
    | `planning` | planning is due for another reason in R93 | `/work-planner` |
    | `ready to land` | the `Plan` is green (R135) on a `Working Branch` that has not landed | `/pull-work` |
    | `building` | any other `Next` | `/pull-work` |

    A green `Plan` on an open `Working Branch` is `ready to land`, not `planning`, whatever its `Next` is.
- Rules:
  - **What is read**: on `main` with at least 1 open `Working Branch` (R187), status reads the `.workflow/` files as committed on the leading one, because that is where the open `Phase` lives. In every other case it reads the working tree. `landed` is always judged on `main`. The `Relief` of a branch that is behind `main` on it is read from `main` (R189).
  - **Which Entry a Session belongs to** (at most one; the first rule that applies):
    1. the Entry whose `source` is that Session
    2. the one Entry whose `source` is an `Incubation` path that the Session's text names
    3. the Entry that was current when the Session was first committed, or the Entry that is current now for an uncommitted Session. The current Entry is the active `Relief`, else the active `Feature`.
    - A Session that was committed while no Entry was current belongs to none.
  - **Which `Product` a Session is for**: the slugs that tag its active `R#` lines (R115). With no tags: the declared `Product`s whose spec names the Session; else the first declared `Product` that has no other Session; else the first declared `Product`.
  - A superseded Session is ignored.
  - A `Feature` is done when all of its `Product`s are `landed`. Done is final: later work on the same `Product` never reopens it.
  - `Next: carry-forward` counts as `landed`, because all of the code is on `main`. Its Product line shows the `Plan`'s `Next`. `carry-forward PNN` does not count.
  - Done and dropped Entries are in no status output.
  - A parked `Incubation` is a file directly in `.workflow/incubations/` whose `Status:` starts with `incubating`. Graduated and dropped notes, and files in subfolders, are not shown. A file without a `Status:` line is shown as `<slug> (no Status)`.
  - A change to a Session, spec, `Plan`, `Incubation`, or Git ref shows in the next status run with no edit to the `Feature Queue`, a `Plan`, or a spec.
  - `Mismatch:` lines:
    - `<session file> names <slug>, which <entry> does not list.`
    - `<entry> lists <slug>, but <session file> has no requirement for it.` This is printed when the Entry has a final Session with tags and none of its Sessions is for that `Product`; `<session file>` is the newest such Session.
    - `<entry> source <path> is missing.` Status continues.
- Failure:
  - malformed `Feature Queue` -> R191; no partial status is printed.
- Examples:
  - Given `Feature` `feature-queue` with `products` `["workflow-core"]` and `source` `.workflow/incubations/feature-queue.md`, the untagged final Session `context-2026-12-19-2243.md` that names that path, and a `workflow-core` spec that does not name the Session, when status runs, then it prints `- workflow-core: needs spec (Next: done)` and `Next: /behavior-spec workflow-core`.
  - Given the same repository after `/behavior-spec workflow-core` commits a spec that names the Session, when status runs again, then it prints `- workflow-core: needs plan (Next: done)` and the `Feature Queue` file is unchanged.
  - Given active `Feature` `export` with `products` `["calc", "report"]` and one final Session `context-2026-12-21-0900.md` whose requirements all have the tag `calc`, when status runs, then it prints `Mismatch: export lists report, but context-2026-12-21-0900.md has no requirement for it.`
  - Given `Feature` `a` on `calc` that is done, and the next `Feature` `b` on `calc` whose new Session is in `calc-spec.md` but not planned, when status runs before any write to the `Feature Queue`, then `Active: b` shows `calc` at `needs plan` and `a` is not shown.
  - Given `report` at `Next: carry-forward` on `main` with the active `Feature`'s Session in its reconciled spec, when status runs, then its line is `- report: landed (Next: carry-forward)` and it does not keep the `Feature` open.

### R187 - One active `Feature` and one `Next:` command
- Data:
  - Open `Working Branch`: the checked-out branch when it is not `main`, or, on `main`, each local `workflow/*` branch, in both cases only when `main...<branch>` changes a file under `.workflow/plans/<slug>/` or a `.workflow/specs/<slug>-spec.md`. A `workflow/retire-*` branch is always open. A branch that changes only other files is not open `Phase` work.
  - Leading `Working Branch`: the checked-out one if it is open. On `main`: the first by name that changes a `Product` of the active `Feature` or `Relief`, else the first by name.
  - `Next:` line forms:
    - `Next: /brain-storm <lead> - Feature <name>, Products: <slug>[, <slug>...]`, or `Next: /brain-storm <lead> - Relief <name>, Product: <slug>, one Phase only`. A `Feature`'s line lists only the `Product`s at that stage. `<lead>` is `finish the draft <path>` at `draft session`, else `from <source path>` for a `source`, else the `focus` text.
    - `Next: /behavior-spec <slug>`
    - `Next: /work-planner <slug>`, or `Next: /work-planner <slug> bug: <focus>` (R190)
    - `Next: /pull-work <slug>`
    - `Next: /retire-product <slug>` on a `workflow/retire-<slug>` branch
    - `Next: none - <reason>` when there is nothing to run
- Rules:
  - The active `Feature` is the first one in the `Feature Queue` that is not done. It is `paused` while a `Relief` is active. All later ones are queued. So the next `Feature` becomes active without a write when the one before it is done.
  - `Next:` is chosen in this order:
    1. HEAD is detached, or a merge is in progress -> `none`, with the reason and what to do
    2. an open `Working Branch` -> finish the leading one. Take its modified `Product`s (R135) in the declared order of the active `Feature`, then by name. The first that is mid-`Phase` gets `/work-planner` when planning is due (R93), else `/pull-work`. When none is mid-`Phase`, the first one with a `Plan` gets `/pull-work`, which offers `Branch Landing`. When none has a `Plan`, the first one gets `/work-planner`
    3. an active `Relief` -> R190
    4. the active `Feature`: the earliest stage goes first across all of its `Product`s, in the order `draft session`, `needs session`, `needs spec`, `needs plan`, `planning`, `ready to land`, `building`. Within a stage, the declared order decides
    5. nothing is left -> `none`
  - With 2 or more open `Working Branch`es, a `Warning: open Working Branches: <a>, <b>` line lists them all.
  - The text after `Next: ` runs the right skill, `Product`, and scope when it is pasted unchanged. It never needs an edit and holds no placeholder except in a `none` reason.
  - Status only prints a command. No part of `/queue` runs a delivery skill.
- Failure:
  - detached HEAD -> exit 0, `Next: none - HEAD is detached: switch to main or a Working Branch.`
  - merge in progress -> exit 0, `Next: none - a merge is in progress: resolve the conflicts and commit the merge.`
  - every `Feature` is done -> `Next: none - every Feature is done. Add work with /queue <idea>.`
- Examples:
  - Given active `Feature` `export` with `products` `["calc", "report"]`, `calc` at `needs plan` and `report` at `needs spec`, and no open `Working Branch`, when status runs, then the last line is `Next: /behavior-spec report`.
  - Given the same `Feature` and open `workflow/calc-p02` with `calc` at `Next: P02 S03`, when status runs on `main`, then the first line is `Feature Queue: workflow/calc-p02` and the last line is `Next: /pull-work calc`.
  - Given `workflow/calc-p02` with `calc` green at `Next: plan P03` and not landed, when status runs, then the last line is `Next: /pull-work calc`.
  - Given `main` and a local `workflow/notes` branch that changes only `.workflow/incubations/notes.md` and `docs/notes.md`, when status runs, then that branch changes nothing in the output.
  - Given `Feature` `export` with `source` `.workflow/incubations/export.md`, `products` `["calc", "report"]`, and no Session, when status runs, then the last line is `Next: /brain-storm from .workflow/incubations/export.md - Feature export, Products: calc, report`.
  - Given a detached HEAD, when status runs, then the last line is `Next: none - HEAD is detached: switch to main or a Working Branch.` and nothing changes (failure).

### R188 - `/queue` triages work into the `Feature Queue`
- Data:
  - Changes that triage can propose: add a `Feature` (at the end, or at a given position); amend a `Feature`'s `products`, `source`, or `focus`; move a `Feature`; drop an Entry; add a `Relief`; amend a `Relief`'s `route`, `focus`, or `phases`.
  - Name of a new Entry: `<words>-<ending>`, for example `fix-total-k3f9a`. `<words>` is lowercase kebab-case, and `<ending>` is 5 random characters, each one of `a` to `z` or `0` to `9`.
- Rules:
  - `/queue <text>` runs in this order:
    1. run status
    2. work out the changes that the text asks for, from a graduated `Incubation`, a Session in flight, or the text itself
    3. propose the `Product`s: match the request's touchpoints (files, commands, skills, formats, terms) against `## Product Interfaces` and by search over `.workflow/specs/*.md`, and open only the matching sections. Give the matched touchpoint for each proposed `Product`. With no match, say so and ask which `Product`, or whether it is a new one
    4. show the preview (R191) with each change in plain words, any `Product` that has no spec marked `new Product`, and each `Mismatch:`
    5. ask one question with the choices `approve`, `change`, and `cancel`. `change` goes back to step 2 with the Developer's correction. Only `approve` writes
  - Urgent need: `/queue` proposes a `Relief` when the text describes harm that happens now and one minimal `Phase` on one `Product` stops it. Broader work that remains becomes a separate queued `Feature` in the same proposal. Otherwise it proposes a `Feature`. It gives its reason in one line, and the Developer decides.
  - Random ending: `/queue` gives every `Feature` and `Relief` that it proposes to add its own ending, also when the Developer or an `Incubation` gives the words of the name.
    - A command makes the ending; the model never makes one up. The command runs in both `Harness`es and both layouts, uses no network, and changes no file in the repository.
    - The ending is made in step 2, so the preview shows the full name and `approve` writes that same name. After `change`, an Entry that stays in the proposal keeps its ending, also when its words change.
    - Entries already in the `Feature Queue` keep their names. Amend, move, and drop use the full name that status shows. The Developer can leave the ending out of the text. A full name always means that Entry; when words without an ending fit more than one Entry, `/queue` asks which one before the preview.
    - `queue.mjs` never adds, removes, or requires an ending. A name without one stays valid in the file and in a change (R186, R191), and the name checks below stay.
  - A queued `Feature` stays out of every spec until it is active: `/queue` never writes a Session, a spec, or a `Plan`, and status never prints a command for a queued `Feature`.
  - A drop removes only the Entry. Its Sessions, specs, `Plan`s, and branches stay, and the preview says so when any exist.
  - Nothing goes ahead of a `Feature` in flight. A `Feature` is in flight when it is active or paused and any of its `Product`s is past `needs session`. Before that, another `Feature` can be added or moved ahead of it.
- Failure (exit 3; the `Feature Queue` and HEAD stay unchanged):
  - move or add ahead of a `Feature` in flight -> `queue: feature-in-flight: <name> is in progress; add a Relief, or drop it first.`
  - a name that is already used -> `queue: duplicate-name: <name>`
  - an unknown name in amend, move, or drop -> `queue: unknown-entry: <name>`
  - `drop` or `amend-relief` of a `Relief` that is newer on `main` -> `queue: relief-behind-main: ...` (R189)
  - an `Incubation` source that is not `graduated` -> `queue: not-graduated: <path>: finish it with /incubate, or add the work with a focus.`
  - a source file that does not exist when it is added -> `queue: source-missing: <path>`
  - a `Feature` whose `Product`s are all `landed` already -> `queue: already-landed: <name>`
  - the command that makes the ending fails -> `/queue` shows its output and stops before the preview. It does not retry and proposes no name without an ending.
  - `cancel`, or no Developer to answer -> nothing is written.
- Examples:
  - Given `calc-spec.md` with the Product Interface `calc export --csv`, when `/queue csv export drops the last row for every user, stop it now; also redesign export later` runs, then it proposes a `Relief` on `calc` and a queued `Feature` on `calc`, names `calc export --csv` as the match, asks 1 question, and has written nothing.
  - Given the same request, when `/queue` shows the preview, then both new names match `^[a-z0-9]+(-[a-z0-9]+)*-[a-z0-9]{5}$`, each with its own ending, and after `approve` the `Feature Queue` holds exactly those two names.
  - Given a proposal to add `Relief` `fix-total-k3f9a`, when the Developer answers `change` and corrects only its `focus`, then the next preview still shows `fix-total-k3f9a`.
  - Given two open branches cut from the same `main`, when `/queue` adds a `Relief` with the words `fix-total` on one and a `Feature` with the same words on the other, then the two Entries have different names.
  - Given a `Feature Queue` that holds `Feature` `export` with no ending, when `/queue drop export` is approved, then `export` is dropped and no other name changes.
  - Given a `Feature Queue` that holds `export-a1b2c` and `export-9zk4q`, when `/queue drop export` runs, then it asks which of the two is meant, and nothing is written (failure).
  - Given the command that makes the ending exits with an error, when `/queue add a dark mode` runs, then it shows that output, asks 0 questions, and HEAD and `git status --porcelain` are unchanged (failure).
  - Given active `Feature` `export` with `calc` at `building` and `dark-mode` at position 2, when a change moves `dark-mode` to position 1, then it exits 3 with `queue: feature-in-flight: export is in progress; add a Relief, or drop it first.` and the file is unchanged (failure).
  - Given `.workflow/incubations/idea.md` with `Status: incubating`, when a `Feature` with that source is added, then it exits 3 with `queue: not-graduated: .workflow/incubations/idea.md: finish it with /incubate, or add the work with a focus.` and nothing is written (failure).
  - Given the Developer answers `cancel`, when `/queue` stops, then HEAD and `git status --porcelain` are unchanged (failure).

### R189 - A `Relief` waits for the `Phase` boundary
- Data:
  - States: `pending` -> `active` -> done; a `Relief` can be dropped from `pending` or `active`. All are computed and none is stored.
  - Behind on the `Relief`: a branch is behind when its `relief` value is the same as in its merge base with `main`, and `main` now holds a different one. Values are compared in every key, bookkeeping keys included, and `null` or a missing file counts as a value. So a branch is behind when another landing added, amended, dropped, removed, or replaced the `Relief` after the branch last took `main` in.
- Rules:
  - A `Relief` is `active` when `main` holds it in the `Feature Queue` and every open `Working Branch` was cut from a `main` commit that already held it, because such a branch holds its own `Phase`. Otherwise it is `pending`.
  - A `Relief` that is added on an open `Working Branch` is committed there and reaches `main` with that branch's `Branch Landing`. That landing is the `Phase` boundary, so the `Phase` that lands with it never counts as the `Relief`'s own.
  - While a `Relief` is `pending`, `Next:` is the command that finishes the open `Working Branch` (R187), and the `Feature` shows as `Active:`. Nothing about the open `Phase` changes: not its Cards, `Next`, tests, or branch.
  - While a `Relief` is `active`, the `Feature` shows as `Paused:` with its live Product lines. Its `Product`s and position stay.
  - At most one `Relief` exists that is not done. A `Relief` can exist with no `Feature`; it then pauses nothing.
  - On a branch that is behind, `main` decides: status, `preview`, and `apply` take the `Relief`, or its absence, from `main`, and an older copy on the branch never brings a `Relief` back.
  - On a branch that is behind, `drop` and `amend-relief` are refused when they name the `Relief` that the branch holds or the one that `main` holds, also when that `Relief` is done. The script never applies them to the older copy and never copies `main`'s `Relief` into the branch. After `main` is merged into the branch (by R134's sync or by the Developer), the same change works on the current `Relief`.
    - A name that a `Feature` in the branch's file has means that `Feature`, and a `Relief` that an earlier change in the same array added is not affected. Every other change follows its own rules.
  - A branch that changed its `relief` value itself is not behind. `drop` and `amend-relief` work on its own version, and when `main` changed the `Relief` too, the two versions meet as a merge conflict (R134).
- Failure:
  - a second `Relief` -> exit 3, `queue: relief-exists: <name> is <pending or active>; finish or drop it first.`; nothing changes.
  - `drop` or `amend-relief` of a `Relief` on a branch that is behind -> `preview` and `apply` exit 3, `queue: relief-behind-main: <name>: merge main into <branch>, then rerun.` `<name>` is the name in the change and `<branch>` is the checked-out branch. No change in the array is written. This comes before `unknown-entry` and before the check of the `phases` number.
- Examples:
  - Given `workflow/calc-p02` checked out with `calc` at `Next: P02 S03`, when the Developer approves `defect` `Relief` `fix-total` on `calc`, then the commit is on `workflow/calc-p02`, status prints `Relief: fix-total on calc (defect) - pending until workflow/calc-p02 lands on main`, and the last line is `Next: /pull-work calc`.
  - Given that branch then lands P02 on `main` and the `Relief`'s `focus` is `total ignores negative rows`, when status runs with no other change, then it prints `Relief: fix-total on calc (defect) - active` and `Paused: export`, and the last line is `Next: /work-planner calc bug: total ignores negative rows`.
  - Given clean `main` with no open `Working Branch`, when a `Relief` is approved, then the next status shows it as `active`.
  - Given `Relief` `fix-total` is `pending`, when a second `Relief` is added, then it exits 3 with `queue: relief-exists: fix-total is pending; finish or drop it first.` (failure).
  - Given open `workflow/calc-p03` that holds no `Relief`, and `Relief` `fix-total` that reached `main` later with `workflow/report-p01`, when `apply` runs on `workflow/calc-p03` with `drop` of `fix-total`, then it exits 3 with `queue: relief-behind-main: fix-total: merge main into workflow/calc-p03, then rerun.`, and the file and HEAD are unchanged (failure).
  - Given the same repository after `main` is merged into `workflow/calc-p03`, when the same `drop` is applied, then it commits on `workflow/calc-p03` and status there shows no `Relief`.
  - Given `workflow/calc-p03` that holds `fix-total` with `phases` 1, and `main` that holds it with `phases` 2 since a later landing, when `amend-relief` sets `phases` to 2 on `workflow/calc-p03`, then it exits 3 with the same `relief-behind-main` line (failure). After `main` is merged in, `phases` 3 is accepted.
  - Given `workflow/calc-p03` that holds `fix-total`, and `main` where a later landing dropped it, when `amend-relief` changes its `focus` on `workflow/calc-p03`, then it exits 3 with the same `relief-behind-main` line, and status there still shows no `Relief` (failure).
  - Given `workflow/calc-p03` that holds `fix-total` unchanged, and `main` that holds the same value while other files on `main` moved ahead, when `drop` of `fix-total` is applied on `workflow/calc-p03`, then it commits there.

### R190 - `Relief` routes, completion, and resume
- Rules:
  - Route `defect`: `Next:` is `/work-planner <slug> bug: <focus>` until its `Phase` is planned on a `Working Branch`. Then R187's open-branch rule applies.
  - Route `change`: the `Product` goes through R186's stages with the Sessions that belong to the `Relief`, and `Next:` is that stage's command.
  - R21 redirect on a `defect`:
    - to `/behavior-spec`: the Developer amends the spec. `Next:` stays the same `bug:` command, which reconciles first (R94).
    - to `/brain-storm`: as soon as a Session belongs to the `Relief`, status follows the `change` stages whatever `route` says. Before that, `/queue` can change the `route`, and `Next:` is then the `/brain-storm` command.
  - Own `Phase`: a `Relief`'s `Phase` holds only the `Relief`'s work, also when the same `Product` has `Phase`s of the paused `Feature` still to plan.
    - `defect`: R21 gives the fix its own `Phase`, because no `Phase` is active at the boundary.
    - `change`: while a `Relief` is active on `<slug>`, `/work-planner <slug>` puts the requirements of the `Relief`'s Sessions into one `Phase` of their own and plans it before any other planned `Phase`. When they do not fit in one `Phase`, it plans the first one only, leaves the rest in the gap to spec, and adds to its brief `Relief <name> does not fit in one Phase: extend it or queue the rest with /queue.`
  - Completion: the `Relief` is done when `main` holds at least `phases` `completed` `Phase`s for its `Product` that were not `completed` in the `main` commit that first held this `Relief`. The `Plan` does not have to be at `Next: done`.
  - Resume: when the `Relief` is done, the next status shows the `Feature` as `Active:` again, with its `Next:` command, and no write is needed. This also holds when the `Relief` and the `Feature` are on the same `Product`.
  - Overflow: before or after the first `Phase` lands, `/queue` can raise `phases` by 1 per approval, or put the rest in a queued `Feature`. Raising `phases` on a done `Relief` that is still in the file makes it active again.
- Failure:
  - the `Relief`'s `Phase` is held, blocked, or not landed -> the `Relief` stays active and the `Feature` stays paused. Status shows the live `Next:`.
- Examples:
  - Given `calc` at `Next: plan P03` for paused `Feature` `export` and active `defect` `Relief` `fix-total` on `calc`, when its own `Phase` lands on `main` and `calc` again waits to plan the `Feature`'s `Phase`, then status shows no `Relief`, prints `Active: export`, and the last line is `Next: /work-planner calc`.
  - Given the same `Relief` and its fix on an open `Working Branch` whose `Phase` is `completed` but held at `Branch Landing`, when status runs, then the `Relief` is still `active` and the last line is `Next: /pull-work calc` (failure).
  - Given active `change` `Relief` `cap-rows` on `calc` with final Session S1, and the paused `Feature`'s requirement R7 specified but not planned, when `/work-planner calc` runs, then the next planned `Phase` covers only S1's requirements, and R7 stays in a later `Phase` or the gap to spec.
  - Given a `Relief` with `phases` 2 and one new `completed` `Phase` on `main`, when status runs, then the `Relief` is still `active`.

### R191 - Only the script writes the `Feature Queue`, after approval
- Data:
  - `queue.mjs preview` and `queue.mjs apply` read a JSON array of changes from stdin. Each change is one object with `op` and its fields:
    - `add-feature`: `name`, `products`, `source` or `focus`, optional `position` (the end when absent)
    - `amend-feature`: `name`, and 1 or more of `products`, `source`, `focus`; a new `source` replaces `focus`, and the reverse
    - `move-feature`: `name`, `position`
    - `drop`: `name`
    - `add-relief`: `name`, `product`, `route`, `focus`
    - `amend-relief`: `name`, and 1 or more of `route`, `focus`, `phases`
  - `position` counts from 1 among the `Feature`s that are not done, as status numbers them (R185). A value past the end means the end.
  - Commit subject: `docs(workflow): update feature queue`.
- Rules:
  - No skill, agent, or other script writes `.workflow/feature-queue.json`. `/queue` runs `apply` only after the Developer answers `approve` to the preview of the same changes.
  - `preview` checks the changes like `apply`, prints `Preview: nothing is written.` and then the status that the changes would give, and changes nothing.
  - `apply` reads the file as it is at that moment, applies all of the changes in order or none, removes every Entry that is done after the changes, writes the file, and commits only that file on the checked-out branch. It prints `Committed <short sha> on <branch>.` and then the status. An empty array only removes done Entries; with nothing to remove it makes no commit and prints only the status.
  - Every read and write checks the whole file against R186's Data rules. `apply` also checks the result before it writes.
  - On `main`, `apply` writes only when there is no open `Working Branch`. With one open, it writes only on the checked-out open `Working Branch`, so the file does not change on both sides of a landing.
  - Other changes, staged or not, stay exactly as they were and are not in the commit. It never uses `git add -A` or `--no-verify`, and never pushes, stashes, or switches a branch.
- Failure (HEAD, the index, and every file stay unchanged):
  - the file breaks a Data rule, is not JSON, or holds conflict markers -> `status`, `preview`, and `apply` exit 1 with `queue: malformed: <detail>` and `Repair .workflow/feature-queue.json by hand or restore it from git, then rerun.` The file stays byte-identical.
  - a change with an unknown `op`, a missing or extra field, or a bad value, or stdin that is not a JSON array -> exit 3, `queue: invalid-change: <detail>`.
  - the file has uncommitted changes -> exit 3, `queue: queue-uncommitted: commit or restore .workflow/feature-queue.json first.`
  - on `main` with an open `Working Branch` -> exit 3, `queue: open-working-branch: switch to <branch>, then rerun.`, naming the leading one.
  - detached HEAD or a merge in progress -> exit 3, `queue: detached-head` or `queue: merge-in-progress`.
  - a hook rejects the commit, or Git fails -> exit 1, `queue: commit-failed` and the output of the hook or Git. The file is put back as it was before, or removed when it is new. `/queue` shows the output and stops; it does not retry.
- Examples:
  - Given `src/app.mjs` staged and `notes.txt` modified, when an approved `add-feature` is applied, then HEAD is `docs(workflow): update feature queue` and holds only `.workflow/feature-queue.json`, `src/app.mjs` is still staged, and `notes.txt` is still modified and unstaged.
  - Given a `Feature Queue` whose second `Feature` has `"products": []`, when `apply` runs with a valid change, then it exits 1 with `queue: malformed: features[1].products is empty`, and the file and HEAD are unchanged (failure).
  - Given a pre-commit hook that rejects every commit and a repository with no `Feature Queue`, when `apply` runs, then it exits 1 with the hook output, `.workflow/feature-queue.json` does not exist, and `git status --porcelain` is as before (failure).
  - Given `main` checked out and open `workflow/calc-p02`, when `apply` runs, then it exits 3 with `queue: open-working-branch: switch to workflow/calc-p02, then rerun.` (failure).
  - Given two changes of which the second names an unknown Entry, when `apply` runs, then neither change is written (failure).

### R193 - Every Card is linted and format-checked on only its own `Files`
- Data:
  - `Lint Config`: the file `lint.workflow.json` at the Project Repo root; one JSON object, `{"addon": "<A>"}` or `{"addon": "<A>", "args": ["<arg>", ...]}`. `addon` matches `[a-z0-9][a-z0-9-]*`. `args` is optional (default `[]`) and an array of strings. No other keys are allowed.
  - Lint add-on: a skill folder named `<A>` whose `SKILL.md` has the line `- **Lint stack:** <stack-id>` and which holds the lint script `scripts/lint-check.mjs`.
  - Lint script call: `node <resolved>/scripts/lint-check.mjs <operation> <args...> [--at <ref>] -- [<path>...]`, run from the Project Repo root without a shell. `<args...>` are the `Lint Config`'s `args`. The operations are:
    - `check`: lints the paths and checks their format; changes no file. With `--at <ref>` it checks the content that the paths have at that commit, under the lint settings on disk.
    - `fix`: applies every automatic lint fix and the format to the paths, then reports what `check` would report.
    - `format`: applies only the format to the paths, then reports the same way.
  - Lint result: the lint script's stdout is exactly one line holding one JSON object:
    - `files`: the given paths that the add-on covers: they exist, have a type it lints, and are not ignored by its settings
    - `errors`: array of `{"file", "line", "rule", "message"}`; a file that cannot be parsed is one error
    - `unformatted`: array of the paths in `files` that are not formatted
    - `exceptions`: array of every `Lint Exception` in `files`: `{"file", "line", "scope", "rules", "reason", "until"}`; `scope` is `line`, `function`, or `file` (R197), `rules` is an array of rule names (empty when the comment names none), and `reason` and `until` are strings or `null`
    - `settings`: repo-relative paths of the existing files that steer the add-on's linting, formatting, or ignore lists
    - `cause`: `null`, or a non-empty string naming why the run is unusable
  - Lint exit codes: `0` with no `errors` and no `unformatted`; `1` for an unusable run, with `cause` set; `2` with at least 1 entry in `errors` or `unformatted`.
  - The **focused check** of a Card: `check` on the paths in the Card's `Files`, plus the `Lint Exception` rules of R197.
  - An **autonomous fix Card**: a `Kind: fix` Card that `/pull-work` adds in a `Review` round (R145), the Card that R204 orders included, or in a `Late Fix` round (R201), in either lane.
    - Its mark is the `- **Pre-fix:** <sha>` line that `/pull-work` writes on it. It stays an autonomous fix Card through every retry, and also after `/work-planner` revises it.
    - Every other Card is not one. This includes a Card that `/work-planner` adds, also when its `Restores` names a `Review` finding, a cleanup Card, and a mutation fix Card. `/work-planner` never writes a `Pre-fix:` line on a Card that it adds.
  - An **added** miss of an autonomous fix Card, compared with `HEAD` at the time of the check:
    - lint: for each path and rule, the entries in `errors` beyond the number that the path has for that rule at `HEAD`
    - format: a path in `unformatted` that is not unformatted at `HEAD`
    - `Lint Exception`: a new one (R197) that breaks an R197 rule, or one that a `remove` line of the Card names and that is still there
    - A path that does not exist at `HEAD` has nothing old, also when the Card renamed the file or moved code into it.
- Rules:
  - **Resolution**: `<A>` resolves only from the roots that R126 names for a mutation add-on, in both layouts. A folder without the `Lint stack` line or the lint script does not resolve.
  - **Where it runs**: with a `Lint Config`, the focused check is part of every Card's `Done when`, beside its own tests (R150), and `/pull-work` (or `/work-planner` for a `setup` Card, R96) runs it again after the Card. It covers every Card `Kind`, `Tier`, and lane:

    | Card | What the focused check covers |
    |---|---|
    | `build`, `setup`, and every `fix` Card that is not an autonomous fix Card, including `Triage`, cleanup, and mutation fix Cards | every path in `Files` |
    | an autonomous fix Card | every path in `Files`, but only added misses fail |
    | `verify` (`Files: none`) | nothing |
    | `test-fix`, any `Scope` | its `Acceptance tests`, by R196's rule for locked tests |

  - **What passes**: a path that the lint script does not list in `files` passes. This covers non-code files, deleted files, and ignored files. An error in a path outside the Card's `Files` never fails the Card and is not printed.
  - **What fails**: any entry in `errors` or `unformatted`, and any broken R197 rule. On an autonomous fix Card, only an added miss fails. The check exits non-zero and prints one line per miss: `lint: <path>:<line> <rule> - <message>`, `format: <path>`, or `exception: <path>:<line> <rule> - <broken rule>`. A miss after the Card is a stop (R98, R99). In a mutation fix round the Card's checks fail (R128).
  - **Old errors on an autonomous fix Card**: an error that moved to another line, and an old error that got worse, such as a function whose complexity rises from 16 to 17, is not added and prints no line. The check prints exactly one line per added miss. For a path and rule with both old and added errors, it names an error whose message also stands at `HEAD` only when no other one is left. `fix` on such a Card reports by the same comparison.
  - **Not before Dispatch**: the Pre-Dispatch Check (R169) runs no focused check, and a lint or format miss never sets a Card `blocked` there.
  - **Not in the `Gate`**: the `Gate` gains no lint step, and its `suite` line stays as written. A suite line that already lints, from another stack's add-on, is unchanged.
  - **Automatic fixes**: an engineer may run `fix` on paths in its Card's `Files` and on no other path. `junior-engineer.agent.md` and `senior-engineer.agent.md` state this as a stable marker.
  - **Stack-neutral**: Workflow Core names no lint or format tool for this check: in the `Personal.Workflow` source, `core/skills/pull-work/`, `core/skills/work-planner/`, and `core/agents/` contain 0 case-insensitive matches of `eslint` or `prettier`.
  - **Setup is checked first**: `/work-planner` checks that the lint setup is usable before a run writes or presents Cards, and `/pull-work` checks it before it dispatches a Card. The check is a `check` call with 0 paths. The causes are:
    - `Lint Config is invalid - <detail>`
    - `add-on '<A>' is not installed`
    - `add-on '<A>' is for stack '<s>' but Stack: is '<ids or none>'`
    - the lint script's own `cause`, such as a lint tool that is not installed
    - `lint script broke its contract - <detail>`: stdout that is not one JSON line, another exit code, `0` with errors, `1` with no `cause`, or `2` with neither errors nor unformatted paths
- Failure:
  - an unusable setup in `/work-planner` -> it prints `Lint stopped: <cause>`, writes and commits nothing, asks no question, and leaves `Next` unchanged.
  - an unusable setup before a Dispatch in `/pull-work` -> the same line; the Card is not dispatched, the phase file and `Next` stay unchanged, and nothing is committed. Inside a mutation fix round, the uncommitted round changes are also reverted as R127 describes.
  - both stops end with `Continue: run /<A> in a fresh Conversation.` When the `Lint Config` names no valid `addon`, they end with `Correct or delete lint.workflow.json, then rerun /<command> <slug>.`
  - a lint setup that becomes unusable while a Card is being built -> an outside cause in R99.
  - a run that skips the focused check while a `Lint Config` exists -> violates R193.
- Examples:
  - Given `lint.workflow.json` `{"addon": "eslint-node-esm"}` and `build` Card S02 with `Files: edit src/total.mjs; edit README.md`, when S02 is done and `src/total.mjs` holds `var x = 1`, then `/pull-work calc`'s check after the Card prints a `lint: src/total.mjs:<line> no-var - ...` line and S02 follows R99 (failure).
  - Given the same S02 with a clean `src/total.mjs` and 5 lint errors in `src/old.mjs`, which S02 does not list, when `/pull-work calc` checks S02, then S02 is `completed` and no line names `src/old.mjs`.
  - Given Card S03 with `Files: edit docs/notes.md; edit src/gone.mjs`, and S03 deletes `src/gone.mjs`, when `/pull-work calc` checks S03, then the focused check passes.
  - Given mutation fix Card S08 leaves an unused variable in `tests/unit/total.test.mjs`, when its checks run, then the round fails and 1 retry is spent (failure).
  - Given `Review` fix Card S11 changes one line of `src/total.mjs`, which has 3 functions over the complexity limit at `HEAD`, when `/pull-work calc` checks S11, then S11 is `completed`, no `lint:` line is printed, and the 3 functions are unchanged.
  - Given the same S11 also leaves a new unused variable, when `/pull-work calc` checks S11, then it prints exactly 1 `lint:` line, for that variable, and S11 follows R99 (failure).
  - Given S11 inserts 20 lines above those 3 functions, or raises one of them from complexity 16 to 17, when `/pull-work calc` checks S11, then the focused check passes.
  - Given `Late Fix` S14 creates `src/round.mjs` with 1 unused variable, when `/pull-work calc` checks S14, then it prints 1 `lint:` line for `src/round.mjs` (failure).
  - Given `/work-planner calc` adds Card S03 with `Restores: review - quoting defect` and no `Pre-fix:` line, and S03 leaves an old error in its file, when `/pull-work calc` checks S03, then the focused check fails (failure).
  - Given `Review` fix Card S11 edits only `docs/use.md` and deletes `src/gone.mjs`, when `/pull-work calc` checks S11, then the focused check passes.
  - Given P04 whose suite line is `node --test tests/acceptance/`, when `/pull-work calc` runs the `Gate`, then no lint or format command runs.
  - Given `lint.workflow.json` `{"addon": "eslint-node-esm", "warn": true}`, when `/work-planner calc` runs, then it prints `Lint stopped: Lint Config is invalid - ...` naming `warn`, `git status --porcelain` is empty, and `HEAD` is unchanged (failure).
  - Given a fresh clone where the lint tool is not installed, when `/pull-work calc` is about to dispatch S02, then it prints `Lint stopped: <the lint script's cause>` and `Continue: run /eslint-node-esm in a fresh Conversation.`, S02 is not dispatched, and `Next` still names S02 (failure).

### R194 - Existing files are formatted in their own commit before Dispatch
- Rules:
  - With a `Lint Config`, before a Card's Dispatch the session that dispatches it runs `format` on every existing path in the Card's `Files`. Only covered files change (R193); for `node-esm` these are `.js`, `.mjs`, and `.cjs` files. Each file is formatted in full.
  - **Order**: the path checks of R169, then the formatting commit, then R169's test part, then Dispatch.
  - When at least 1 file changed, those files, and nothing else, go into one commit `style(<slug>): format files for SNN`. With no changed file there is no commit. The commit asks nothing.
  - Cards that are dispatched in one parallel batch are all formatted before the batch's first Dispatch, with one commit per Card.
  - The step runs before every Dispatch of a Card, so a path that a `retry` adds to `Files` (R99) is formatted too. It is skipped while the Card's `Files` hold uncommitted changes from an interrupted run.
  - The formatting commit stays when the Card later stops, is reverted, or is `blocked`: "equal to HEAD" in R96 and R99 means HEAD after this commit.
  - **Mutation fix rounds**: the unit suites in the fix Card's `Files` are formatted and committed the same way before the round's Dispatch. That commit stays when the round's tests are reverted or the mutation step stops (R127, R128, R155).
  - Paths in the `Oracle` are never formatted (R196).
  - **The Card's own diff**: the Card's completion commit holds no change of the formatting commit.
  - **Review**: the diff that every `Review Lens` and `phase-lead` gets (R137) holds every change of its range except the changes that formatting commits made. A file whose only change in the range is formatting is left out, and with no file left no lens runs.
  - **Landing**: `Branch Landing` squashes formatting commits into `M` like every other commit (R135). `main` gets no separate formatting commit.
- Failure:
  - `format` ends with exit `1` -> the stop of R193 before a Dispatch; the files equal HEAD and nothing is committed.
  - a formatting commit that holds a path outside the Card's `Files`, a new file, or a change other than format -> violates R194.
- Examples:
  - Given S02 with `Files: edit src/total.mjs; create src/round.mjs` and an unformatted `src/total.mjs`, when `/pull-work calc` dispatches S02, then HEAD is first `style(calc): format files for S02` holding only `src/total.mjs`, S02's own tests then run, and `feat(calc): <S02 slice name>` holds only S02's behavior change.
  - Given that `Phase` reaches `Review`, when the lenses are dispatched, then their diff of `src/total.mjs` shows S02's change and none of the 80 lines that only the formatting commit changed.
  - Given S03 whose `Files` are all formatted, when it is dispatched, then no `style(calc)` commit is made.
  - Given S02 stops and is reverted, when `senior-engineer` gets it, then `src/total.mjs` is the formatted version, and no second formatting commit is made.
  - Given S05 with `Files: edit config/app.json; edit docs/use.md`, when it is dispatched in a `node-esm` Project Repo, then neither file is changed by formatting.
  - Given `src/total.mjs` cannot be formatted because the formatter crashes, when `/pull-work calc` is about to dispatch S02, then it prints `Lint stopped: <cause>`, `git status --porcelain` is empty, and S02 is not dispatched (failure).

### R195 - `/work-planner` finds old lint errors and plans their fix
- Data:
  - An **old lint error** of a Card: an entry in `errors`, or a `Lint Exception` that names no rule, gives no reason, or whose date is before today, in an existing file that the Card's `Files` lists as `edit`. An unformatted file is not one, because R194 formats it.
  - A **cleanup Card**: a Card that only fixes old lint errors in one file and changes no behavior. Its own tests (R150) are the existing suites that exercise the file, each named by file path; they pass before and after it, unchanged.
  - With a `Lint Config`, the phase file's header holds `- **Old lint errors:** <n> in <m> files; in Cards: <SNN> (<k>)[, ...]; cleanup Cards: <SNN> (<path>, <k>)[, ...]`. An empty list is written `none`, and with 0 errors the line is `- **Old lint errors:** none`.
- Rules:
  - `/work-planner` checks every Card that the next Checkpoint presents, except an autonomous fix Card (R193), in both lanes, before `Card Check` (R174), and again when a Card's `Files` change. It runs the lint script and does not judge by reading.
  - **Where the fix goes**: the fix joins the Card when every old error in the file is one of these; otherwise the file gets one cleanup Card that runs before every Card that edits the file:
    - an error that `fix` removes by itself
    - an error in a function, or in top-level code, that the Card changes anyway
    - an error that is fixed in place, such as an unused variable: no function is split, merged, or moved, and no parameter list changes
  - A `setup` Card, a split Card (R164) included, always takes the fix itself, because it is built before `Phase Review`.
  - When several Cards edit the file, the first one in Card order takes the fix. The Card that takes it names each error's rule and line in its text.
  - Instead of a fix, `/work-planner` may propose a planned `Lint Exception` (R197). The Developer approves it with the Card.
  - A cleanup Card is not a slice for the `small` lane's limit of 2 slices.
  - `Phase Review` shows the header line, the cleanup Cards, and the Cards that take a fix, and adds no question. `Setup-Card Approval` shows the same for its `setup` Cards.
  - **Locked tests win**: a cleanup changes no locked test. When a locked test fails after a cleanup, the cleanup is wrong: it is redone so that the test passes unchanged, or the production line gets a `Lint Exception` under R197.
  - **Autonomous fix Cards** (R193): `/pull-work` looks for no old lint error in their `Files`, also not in a path that a `retry` adds, and writes no `Old lint fixes` on them. An old error stays unless the finding itself needs its line changed, and no old error stops the engineer. An automatic `fix` may still remove old errors of the file. How many are left is recorded (R208).
  - **Other Cards that `/pull-work` writes or extends** (mutation fix Cards, and paths that a `retry` adds to a Card that is not an autonomous fix Card): `/pull-work` runs the lint script on those files first, and every old lint error joins that Card. It plans no cleanup Card and asks nothing.
  - **A missed old error**: on a Card that is not an autonomous fix Card, an engineer that meets an old lint error in its `Files` which the Card does not name, in code that the Card does not change, stops and reports it. It neither fixes nor excepts it. The stop follows R99: the `senior-engineer` that gets the Card with that stop report may fix the reported error, and for a `senior` Card `phase-lead` may return `retry` with the error added to `Decisions`. R99's caps end the loop. Both engineer agent files state the stop as a stable marker.
- Failure:
  - a `Lint Config` and no `Old lint errors:` line -> no Checkpoint is presented until the check has run.
  - a cleanup Card that changes behavior or a locked test -> violates R195.
  - an engineer that stops for a missed old error on its last allowed Dispatch -> the Card is `blocked` as a `Stall` (R99).
  - an autonomous fix Card with an `Old lint fixes` line, or an engineer stop on one for an error that stands at `HEAD` -> violates R195.
- Examples:
  - Given S02 edits only `parse()` in `src/total.mjs`, and that file has 1 unused variable in `format()`, when `/work-planner calc` plans P04, then S02 names that error, no cleanup Card is added, and the header holds `Old lint errors: 1 in 1 files; in Cards: S02 (1); cleanup Cards: none`.
  - Given `report()` in the same file is over the complexity limit and S02 does not change it, when `/work-planner calc` plans P04, then a cleanup Card S01 for `src/total.mjs` is presented at `Phase Review`, and S02 depends on S01.
  - Given S01 splits `report()` and the locked `[R2-04]` then fails, when `/pull-work calc` handles it, then `[R2-04]` equals `Tests locked`, and S01's change is redone or `report()` gets a `Lint Exception` (failure).
  - Given `junior-engineer` meets an unlisted nested-conditional error in a function that S03 does not change, when it returns, then it reports `stopped` with that error, and `senior-engineer` gets S03 with the report.
  - Given `Review` fix Card S11 lists the sibling copy `src/b.mjs`, which has 12 old lint errors, when `/pull-work calc` writes, builds, and checks S11, then S11 has no `Old lint fixes` line, its engineer does not stop for them, and S11 completes with the 12 errors still there.
  - Given `phase-lead` returns `retry` for S11 and adds `edit src/c.mjs`, which has 2 old lint errors, when the fresh engineer gets S11, then S11 names neither error, and the check after S11 passes with both still there.
  - Given `phase-lead` returns `retry` for the planned `build` Card S04 and adds the same path, when `/pull-work calc` extends S04, then S04 names both errors.

### R196 - New acceptance tests pass lint and format; locked tests are never changed for them
- Rules:
  - With a `Lint Config`, every new acceptance test file passes `check` in full, and its `Lint Exception`s follow R197, before the Developer approves its Card at `Phase Review`. This holds in both lanes, whoever wrote the file.
  - Files in a fixture folder, an `Acceptance tests` path that ends in `/`, are data and are not checked.
  - `/work-planner` runs `fix` on the new test files, then `check`. When a miss is left, the author (`test-author`, or the session itself) corrects the file once and the check runs again. When a miss is still left, `Phase Review` shows the miss lines with that Card and the Card is discussed as a named item (R23), even when the Developer approves all. It ends approved only after the check passes; otherwise it stays `planned`.
  - **Locked tests**: no agent changes a locked test only for lint or format, `fix` and `format` never run on one, and no Card is planned to clean one up. In the `small` lane, a committed acceptance test counts as locked.
  - **A later edit to a locked test** (a `test-fix` Card of any `Scope`) only has to add no new lint error: for each rule, the edited file has at most as many entries in `errors` as it had at the lock. Its format is not checked. A new `Lint Exception` in it follows R197. A new file that the Card adds follows the rule for new files.
  - **In Fixture Repair** (R147), a lint or format miss is handled like a tag-format miss: `test-author` is dispatched once more with the miss lines. Every kind of miss shares the Card's one retry, and any miss on the rerun rejects.
- Failure:
  - a Card approved while a new acceptance test of it fails the check -> violates R196.
  - an old lint error or old format in a locked test that stops a Card, a fixture repair, or a `Phase` -> violates R196.
- Examples:
  - Given `test-author` writes `tests/acceptance/p04-s02.test.mjs` with an unused import, when `/work-planner calc` prepares `Phase Review`, then the import is gone or the author is dispatched once more, and the Checkpoint shows S02 with no miss line.
  - Given the locked `tests/acceptance/p01-s01.test.mjs` is unformatted and holds 3 unused variables, when a `Scope: fixture` Card changes one spawn option in it, then the check passes with 3 unused variables, and the file's other lines stay byte-identical.
  - Given the same edit adds a fourth unused variable, when the Fixture Repair Check runs, then it prints that rule's `lint:` line, and `test-author` is dispatched once more (failure).
  - Given the retry again leaves 4 unused variables, when the check runs, then the test paths equal `Tests locked`, `Next` is `phase review P04`, and `test-reviewer` was dispatched 0 times (failure).
  - Given the new test file still has 1 error after its author's correction, when `Phase Review` is presented and the Developer approves all, then S02 is discussed alone with its `lint:` line, and every other Card is approved (failure).
  - Given S04's `Acceptance tests` list `tests/acceptance/fixtures/p04-s04/`, which holds `bad.mjs` with `var x = 1`, when `/work-planner calc` prepares `Phase Review`, then `bad.mjs` causes no miss.

### R197 - A `Lint Exception` names its rule and reason, and a script enforces who may add it
- Data:
  - Every comment that turns a lint or format rule off, or loosens one, is a `Lint Exception`. A comment that turns formatting off has the rule name `format`.
  - Scope: `line` covers one line; `function` covers one function or a part of it; every wider or unclosed comment is `file`.
  - A Card's optional `- **Lint exceptions:**` field holds its planned ones, one sub-bullet each:
    - `add <path> - <rule>[, <rule>...] - <line|function> - <reason>`
    - `add <path> - <rule>[, <rule>...] - file until <YYYY-MM-DD> - <reason>`
    - `remove <path> - <rule>[, <rule>...] - <reason>`
  - A `Lint Exception` is **new** when the file holds more of them with the same rules and scope than at the Card's Dispatch. One that only moved to another line in its file is not new; one that moved to another file is new there.
  - A new one is **planned** when an `add` line of the Card names its path, rules, and scope. Every other new one is **unplanned**.
- Rules:
  - **The script decides**: these rules are part of the focused check (R193). An engineer's report or a reviewer's opinion never replaces the script's result. A Card fails when:

    | Broken rule | Applies to |
    |---|---|
    | the `Lint Exception` names no rule | every one in the Card's `Files`; on an autonomous fix Card (R193), new ones |
    | it gives no reason | every one in the Card's `Files`; on an autonomous fix Card, new ones |
    | it is unplanned, and the Card was not built by `senior-engineer` | new ones |
    | it is unplanned and its scope is `file` | new ones |
    | its scope is `file`, and its comment holds no valid date or another date than the Card's `add` line | new ones |
    | a `remove` line names one that is still there | the Card's `remove` lines |

  - **Who may add an unplanned one**: only `senior-engineer`, for a `line` or `function`, on any Card it is dispatched with, an escalated `junior` Card included. `junior-engineer`, `test-author`, and the session that builds a `main` Card may add only planned ones. The focused check in the sent `Done when` applies the limits of the engineer that gets the Card.
  - **Planned ones** are approved with their Card at `Phase Review` or `Setup-Card Approval`, with no extra question. A `Lint Exception` in a new acceptance test is planned on that test's Card.
  - **Whole-file date**: the date is a calendar date after the day of approval, written in the comment and in the Card's `add` line. After that date, the exception is an old lint error for the next Card planned on the file (R195): `/work-planner` plans a `remove`, or an `add` with a new date for approval. A date that passes while a Card is being built does not fail that Card.
  - **No way around the rules**: a Card that `/pull-work` writes or extends (`Review` and mutation fix Cards, and `retry` paths, R99) never lists the `Lint Config` or a path in the lint result's `settings`. Only a Card approved at a Checkpoint may change them. A change to one outside `Files` is a stop (R98).
- Failure:
  - any broken rule -> the focused check prints its `exception:` line and the Card is a stop (R99).
  - an engineer that passes by turning a rule off outside these rules -> violates R197.
- Examples:
  - Given `junior-engineer` adds a comment that turns `no-shadow` off for one line of `src/total.mjs` and S02 has no `Lint exceptions` field, when `/pull-work calc` checks S02, then it prints `exception: src/total.mjs:<line> no-shadow - ...`, and S02 goes to `senior-engineer` (failure).
  - Given `senior-engineer` adds the same comment with the reason `callback API fixes the name`, when S02 is checked, then the check passes, and the exception is unplanned (R198).
  - Given `senior-engineer` adds the comment with no reason, when S02 is checked, then the Card fails (failure).
  - Given `src/total.mjs` holds a `Lint Exception` with no reason at `HEAD`, when `Review` fix Card S11 edits another line of that file, then the focused check passes; when S11 adds a second one with no reason, then it fails with 1 `exception:` line (failure).
  - Given `senior-engineer` turns `max-depth` off for the whole of `src/legacy.mjs` and S05 has no `add` line for it, when S05 is checked, then the Card fails (failure).
  - Given S05 has `add src/legacy.mjs - max-depth - file until 2027-03-31 - parser rewrite is planned`, when the comment holds the rule, a reason, and `2027-03-31`, then the check passes; when the comment holds no date, then the Card fails (failure).
  - Given that exception still stands on 2027-04-01, when `/work-planner calc` plans a Card that edits `src/legacy.mjs`, then the header line counts it as an old lint error.
  - Given a `small`-lane `main` Card whose code gets an unplanned `Lint Exception`, when `/pull-work calc` checks it, then the Card fails and takes R99's `main` Card stop (failure).
  - Given `phase-lead` returns `retry` for S06 and names `eslint.config.mjs` as a path to add, when `/pull-work calc` acts, then that path is not added to `Files`, and S06 takes the blocked path (failure).

### R198 - `Review` judges unplanned `Lint Exception`s
- Rules:
  - The `Contract & Edge Cases` lens also gets every unplanned `Lint Exception` in its diff range, each as `<path>:<line> - <rule> - <reason>`. No other lens, agent, or dispatch is added.
  - The lens reports one as a finding when the code can satisfy the rule with the same behavior. The finding is `<path>:<line> - Contract & Edge Cases - avoidable Lint Exception <rule> - proof: <the change that satisfies the rule and keeps the behavior>`. This is the one exception to R122's rule to omit style. A note without that proof is dropped.
  - A finding goes through R145 like any other. When it is confirmed, the fix Card removes the exception and makes the code pass the rule, and locked tests stay unchanged. Once the comment is gone, the error that it hid counts as added (R193).
  - Planned `Lint Exception`s are not judged: the Developer approved them. One that a round judged and kept is not judged again in the `Phase` unless its comment or its code changes.
  - R146's cap of 5 fix rounds also covers these findings.
  - `Branch Landing` lists every unplanned `Lint Exception` that remains (R200).
- Failure:
  - an avoidable exception confirmed with no fix Card, or a separate agent dispatched only for exceptions -> violates R198.
- Examples:
  - Given `senior-engineer` turned `no-shadow` off for `src/total.mjs:14` with a reason, when `Review` runs and the lens shows that renaming the inner variable keeps the behavior, then `phase-lead` confirms it, and a fix Card removes the comment and renames the variable.
  - Given an exception at `src/api.mjs:30` that an external callback signature forces, when the lens finds no such change, then it reports nothing for it, and `Branch Landing` lists it.
  - Given S05's planned whole-file exception, when `Review` runs, then no lens gets it as an item to judge.
  - Given the lens returns `src/api.mjs:30 - Contract & Edge Cases - avoidable Lint Exception max-params` with no `proof:`, when `/pull-work` processes it, then it is dropped and no Card is created (failure).

### R199 - Without a `Lint Config` the workflow stays as it is
- Rules:
  - With no `lint.workflow.json` at the Project Repo root, `/work-planner` and `/pull-work` run no lint script, make no formatting commit, write no `Old lint errors:` line or `Lint exceptions` field, print no `Lint` line except the reminder below, and ask nothing about lint.
  - When `Stack:` in `AGENTS.md` lists `node-esm`, each `/work-planner` run that enters Plan mode prints one line in its brief: `Reminder: no Lint Config at lint.workflow.json - the focused lint check is off; the node-esm code-style add-on turns it on.`
  - On every other stack, and with no `Stack:` statement, no reminder is printed.
  - The `Lint Config` is read again in each run. When it is added or removed, Cards that already exist need no manual edit: the focused check joins each `Done when` when it is sent. A missing `Old lint errors:` line on a `Phase` that was approved before the `Lint Config` existed stops nothing, and its old errors follow the rule for a missed old error (R195).
- Failure:
  - a question, stop, or commit about lint in a repository without a `Lint Config` -> violates R199.
- Examples:
  - Given `Stack: node-esm` and no `lint.workflow.json`, when `/work-planner calc` plans P04, then its brief holds the `Reminder:` line exactly once, and it asks 0 questions about lint.
  - Given `Stack: csharp` and no `lint.workflow.json`, when `/work-planner calc` and `/pull-work calc` run P04, then no output line starts with `Lint` or `Reminder: no Lint Config`, and no `style(calc)` commit exists.
  - Given P04 is `in progress` when a `Lint Config` is committed, when `/pull-work calc` dispatches S03, then S03's sent `Done when` holds the focused check, and no phase file was edited by hand.

### R200 - `Branch Landing` shows one lint count line
- Data: `Lint: Cards checked <c>; escalations <e>; Lint Exceptions <x> (<u> unplanned); cleanup Cards <k>`
  - `<c>`: completed Cards whose check after the Card covered at least 1 file
  - `<e>`: engineer stops caused by a lint or format miss, a broken R197 rule, or a missed old lint error
  - `<x>`: `Lint Exception`s added on the `Working Branch` that are still in the code; `<u>` of them are unplanned
  - `<k>`: completed cleanup Cards
- Rules:
  - With a `Lint Config` at HEAD, every `Branch Landing` presentation by `/pull-work` shows this line once, after the `Tracked Docs:` line and before the question. Re-offers after `hold` in a later Conversation show the same counts.
  - It counts every `Phase` completed on the `Working Branch`, summed over all modified `Product`s. A count of 0 is written as `0`.
  - Under it comes one line per remaining unplanned `Lint Exception`, in ascending path and line order: `- <path>:<line> - <rule> - <reason>`.
  - A script makes these lines. They write no file, add no question, and are no part of the `Landing Audit` (R149); the lines of R207 follow them. Without a `Lint Config`, and in `/retire-product`'s `Branch Landing`, they are not printed.
- Failure:
  - the counts cannot be read -> `Lint: not available - <cause>` takes the line's place, and `Branch Landing` is still presented.
- Examples:
  - Given P04 landed 6 Cards of which 5 covered code files, 1 `junior` stop on a lint error, 1 planned and 1 unplanned `Lint Exception`, and 1 cleanup Card, when `Branch Landing` is presented, then it shows `Lint: Cards checked 5; escalations 1; Lint Exceptions 2 (1 unplanned); cleanup Cards 1`, followed by exactly 1 `- <path>:<line> - <rule> - <reason>` line.
  - Given a `Phase` with no lint event and 3 checked Cards, when `Branch Landing` is presented, then the line is `Lint: Cards checked 3; escalations 0; Lint Exceptions 0 (0 unplanned); cleanup Cards 0`, with no line under it.
  - Given a Project Repo with no `Lint Config`, when `Branch Landing` is presented, then no line starts with `Lint:` (failure guard).

### R201 - `/pull-work` repairs a suite break as a `Late Fix` in the same run
- Data:
  - A **break**: a test that failed in the full suite and failed again by itself (R202), or a failed run whose results name no failing test.
  - A **`Late Fix` round**: the `Late Fix`es for all open breaks, one Card per shared cause, followed by the steps below.
- Rules:
  - **When it applies**: the spec and the Cards' `Decisions` already fix the correct behavior, and the repair needs no change to an existing locked assertion, test title, or expected value, and no change to a path in another `Plan`'s `Oracle`. `/pull-work` then asks nothing and does not redirect. The Card is one of:
    - a `fix` Card for faulty code, also when the broken test belongs to a sibling `Product`
    - a `fix` Card for a unit or CLI suite outside every `Oracle` that still expects behavior which the spec or a Card's `Decisions` changed. The Card names that rule. A test is never changed only to make it pass.
    - a `test-fix` Card with `Scope: fixture` for the active `Product`'s locked tests, through Fixture Repair with `test-reviewer` (R147)
  - **Steps of a round**, in this order:
    1. The Cards are built. Each follows R99 with its retry cap, R150's own tests for a `fix` from `Triage`, and the dispatch order of R173. In the `small` lane they are `main` Cards.
    2. `Review` runs all three lenses on only the round's changes (R137). A confirmed defect starts the next round with a `Late Fix` for it, before step 3.
    3. The mutation run of R203.
    4. The rerun: only the tests that broke, and the own tests of every `Late Fix` since the full suite. A test that still fails starts the next round. When a listed shared file changed, or the full suite named no failing test, a full suite run takes the place of this rerun (R206, R170).
  - A round that changes no file outside `.workflow/` and every `Oracle` runs no lens and no mutation run. `test-reviewer` has already judged it.
  - **Limit**: at most 3 rounds per `Phase`, whatever started them. The count holds across `/pull-work` runs and Conversations. It restarts only after `/work-planner` Revise acts on a `blocked` Card of that `Phase`, or after a `main` merge cancelled the results.
  - **Stop for planning**: `/pull-work` dispatches no further `Late Fix`, adds one `blocked` Card whose Diagnosis names the reason and every open break, sets `Next: blocked SNN`, commits, prints the reason, and ends with the `/work-planner` Continue line. The reasons are:
    - `spec-gap`, `weakened-assertion`, or `adr-candidate`, with R145's meanings
    - `sibling-test-setup`: the repair needs a change to another `Plan`'s `Oracle`, such as out-of-date test setup
    - a `Late Fix` Card that exhausts R99
    - `Stall: late fixes did not converge after 3 rounds - <n> breaks remain`
  - When one break of a round has a stop reason, no `Late Fix` of that round is dispatched. `Late Fix`es that earlier rounds committed stay.
  - The Brief prints one line per rerun: `Late Fix rerun: pass - <n> tests` or `Late Fix rerun: fail - <n> of <m> tests`.
- Failure:
  - a stop for planning -> the tree is clean, `main` is unchanged, the `Working Branch` stays open, and `Branch Landing` is not presented.
  - `Branch Landing` presented while a break is open -> violates R201.
  - a full suite run after a `Late Fix` for any reason other than R206's list, a full suite that named no failing test, or cancelled results (R170) -> violates R201.
- Examples:
  - Given P04's full suite breaks on `[R1-04]` because S02 dropped a guard that the spec requires, when `/pull-work calc` continues, then it adds `fix` Card S14, reviews only S14's diff, runs mutation on S14's files, reruns `[R1-04]` and S14's own tests, and presents `Branch Landing` with no `/work-planner` run and no second full suite.
  - Given the break is in `tests/ledger/total.test.mjs`, a sibling `Product`'s locked test, and `src/total.mjs` is at fault, when `/pull-work calc` repairs it, then S14 changes only `src/total.mjs`, and no `ledger` test file changes.
  - Given the break is in `tests/ledger/total.test.mjs` because its fixture lacks a field that `calc` now requires, when `/pull-work calc` acts, then no `Late Fix` is dispatched, S14 is `blocked` with a Diagnosis naming `sibling-test-setup`, `Next` is `blocked S14`, and the last line is `Continue: run /work-planner calc in a fresh Conversation.` (failure).
  - Given the lenses confirm a defect in S14, when `/pull-work calc` continues, then round 2 adds S15, and the mutation run and the rerun happen once, after S15's review is clean.
  - Given round 3's rerun still fails on 1 test, when `/pull-work calc` acts, then no fourth round runs, a Card is `blocked`, and the brief prints `Stall: late fixes did not converge after 3 rounds - 1 breaks remain` (failure).
  - Given a repair that would change the expected value of the locked `[R1-04]`, when `/pull-work calc` acts, then it stops with `weakened-assertion` and `[R1-04]` is unchanged (failure).

### R202 - A test that fails in the full suite runs once by itself first
- Rules:
  - After a full suite run with failing tests that are not `Known Failure`s, `/pull-work` runs each failing test once more before any repair: one test file at a time, with no other test process running. In each file it selects only the failing tests by their scenario IDs. A failing test with no scenario ID runs through its whole file (R150).
  - A test that now passes is accepted: it counts as passed for the full suite and for `Traceability` (R171), no Card is written for it, and the Brief prints `Passed by itself: <path> - <test title>`. A test that fails again is a break (R201).
  - It applies after every full suite run. It never applies to a rerun after a `Late Fix`, which is already small.
  - Each test gets one such run per full suite run.
- Failure:
  - a `Late Fix` for a test that has not failed by itself, or a second run by itself after a failure -> violates R202.
- Examples:
  - Given `[R194-31]` passes its time limit alone and misses it under a full parallel suite, when P04's full suite fails only on it, then it runs once by itself and passes, no `Late Fix` starts, and `Branch Landing` shows `Tests that passed only by themselves: 1`.
  - Given `[R1-04]` and `[R3-02]` fail in the full suite, when each runs by itself, `[R1-04]` fails, and `[R3-02]` passes, then a `Late Fix` starts for `[R1-04]` only (failure).

### R203 - A `Late Fix` gets one mutation run and no fix round
- Rules:
  - When a `Late Fix` round's `Review` is clean and the mutation line is enabled, the gate script runs once with `--since` naming the commit before the first `Late Fix` that no mutation run has measured (R137). So each `Late Fix` is in exactly one run, and a file that no such `Late Fix` changed is not mutated.
  - Survivors that match no `Waiver` (R158) and lie on lines that those `Late Fix`es changed (R205) count as unproven. No fix Card, no equivalence claim, and no `mutation-reviewer` or `phase-lead` dispatch follows.
  - A non-breach `exit 1` does not stop the `Phase`: the Brief prints `Mutation of Late Fix <SNN>[, <SNN>...] failed: <cause>`, and `Branch Landing` shows these Cards as not measured (R207). A contract breach stops as R127 says.
- Failure:
  - a fix Card added for a survivor of a `Late Fix` run -> violates R203.
- Examples:
  - Given `Late Fix` S14 changes 6 lines of `src/total.mjs` and leaves 1 survivor on them, when its mutation run ends, then no Card is added, and `Branch Landing` counts 1 unproven survivor from `Late Fix`es.
  - Given P04 also changed `src/tax.mjs` before the full suite, when S14's mutation run starts, then `--since` names the commit before S14, and `src/tax.mjs` is not mutated.
  - Given S14's mutation run exits `1` with cause `timeouts 3 of 20 attempted mutants (15.0%) exceed the 10% limit`, when `/pull-work calc` continues, then the rerun of the broken tests still happens, and `Branch Landing` shows `S14 not measured` (failure).

### R204 - `Phase Lead` settles rejected equivalence claims
- Rules:
  - When `Mutation Reviewer` rejected at least 1 claim with a distinguishing input, `/pull-work` dispatches `phase-lead` once after the round's commit (R128), with every rejected claim, its input, both behaviors, the spec path, `.workflow/language.md`, and the `Phase`'s Cards.
  - It compares each difference with the `Behavior Spec` and returns one of four results:
    - **The code breaks the spec** for that input: a `fix` Card with a regression case (R145, R147) repairs it. The survivor is settled.
    - **The spec requires the code's behavior**, and only a test is missing: the survivor stays unproven.
    - **The spec does not care** about the difference: the claim is dropped with a one-line reason in the Brief. The survivor is settled, and no `Waiver` is written.
    - **The spec does not answer**: the survivor stays unproven, and `Branch Landing` shows it as an open spec question (R207). A repair that needs a changed locked assertion or a hard-to-reverse decision is shown the same way.
  - **Order**: every regression case is locked first, then the fix Cards run (R173), and then the full suite starts. No `Review` round and no second mutation run follows. The Cards' own tests, `test-reviewer`, and the full suite are the only checks of these fixes.
  - **Limit**: one pass per mutation step. Its Cards come from the one `phase-lead` dispatch, one Card per defect class, and their number has no limit. A break that the full suite finds afterwards is a `Late Fix` (R201).
  - No rejected claim stops the `Phase`, sets a `blocked` Card, or asks the Developer before `Branch Landing`. A `fix` Card from the first result follows R99 like any other Card.
- Failure:
  - no usable `phase-lead` result for a claim -> the survivor stays unproven, and the `Phase` continues; `phase-lead` is not dispatched again.
  - a `Phase` stopped by a rejected claim, a `Review` round started for one, or a full suite started before every fix Card of the pass is `completed` -> violates R204.
- Examples:
  - Given a rejected claim with input `len = -1`, where the spec says a negative length is rejected and the code accepts it, when `phase-lead` returns, then S09's regression case is locked, S09 is built, and the full suite starts with 0 `Review Lens` dispatches and 0 gate script runs in between.
  - Given 3 rejected claims where the code breaks the spec in 2 defect classes, when `phase-lead` returns, then 2 fix Cards are built in one pass, and `Landing Audit` ends both lines with `, no Review`.
  - Given a rejected claim whose two versions differ only in the order of a set that the spec leaves unordered, when `phase-lead` returns, then the claim is dropped with a reason, and the survivor is not counted as unproven.
  - Given a rejected claim for an empty currency code that the spec does not mention, when P04 reaches `Branch Landing`, then it shows `Open spec questions: 1` and one line with that input, and `approve` is available.
  - Given `phase-lead` returns no result for a rejected claim, when `/pull-work calc` continues, then that survivor counts as unproven, `phase-lead` is not dispatched again, and the full suite starts (failure).

### R205 - The fix round, score, and survivor count use only changed lines
- Data:
  - **Changed line**: a line of a mutated file that Git reports as added or changed between the gate run's `--since` commit (R137) and HEAD. A moved or reformatted line is a changed line. A deleted line has no mutants.
  - **Counted survivors** `<u>`: the unproven survivors of the mutation step (R128).
  - **Counted kills**: the killed and timed-out mutants on changed lines.
- Rules:
  - A survivor belongs to the `line` that the gate result gives. A mutant that covers several lines therefore counts by that line only. A survivor on an unchanged line is never a target, never counted, and never shown.
  - Score = counted kills / (counted kills + counted survivors) x 100, rounded to one decimal. Waived and settled survivors (R158, R204) are left out. The numbers come from the step's last completed gate run.
  - **Exact score**: the score is exact when one of these holds:
    - the gate result has `killedLines` (R126), which gives the line of each kill
    - every line of every file in `files` is a changed line
    - `<u>` is 0; the score is then 100.0
  - **Upper limit**: otherwise the counted kills are all the kills in the gate result, because the add-on does not say on which lines they are. The true score is then never higher than the result, and it is always shown as `at most <s>%`.
  - **Target**: 90.0% on changed lines, the same in every repository. The shown number is compared with it, and gives one of three verdicts:
    - `below the 90% target`: the number is under 90.0, exact or not
    - `meets the 90% target`: an exact score of 90.0 or more
    - `90% target not verified`: an upper limit of 90.0 or more
  - The verdict is information only. It never stops the `Phase`, starts a fix round, or removes `approve`.
  - **Nothing to score**: when no file in `files` has a changed line, or `killedLines` and the survivors show no mutant on one, there is no score and no fix round, and `Branch Landing` has a `Mutation:` line only for `Late Fix`es (R207).
  - **Fix round result**: `closed <c> of <t> survivors`, where `<t>` is the number of targets and `<c>` is `<t>` minus the targets that are still unproven.
- Failure:
  - a target or a counted survivor on an unchanged line, or an upper limit shown without `at most` -> violates R205.
- Examples:
  - Given `git diff` reports lines 10 to 14 of `src/total.mjs` as changed and survivors on lines 12 and 40, when the fix Card is written, then its `Targets` hold only the survivor on line 12.
  - Given 440 kills in the changed files, no `killedLines`, files that also have unchanged lines, and 10 unproven survivors, when the score is made, then it is `at most 97.8%` with the verdict `90% target not verified`.
  - Given the same run with `killedLines` that puts 40 of the kills on changed lines, when the score is made, then it is `80.0%` with the verdict `below the 90% target`, and `approve` is available.
  - Given only new files, 43 kills, and 3 unproven survivors, when the score is made, then it is `93.5%` with the verdict `meets the 90% target`.
  - Given every survivor lies on an unchanged line, when the gate script exits `2`, then no fix round opens and the step continues as `exit 0`.
  - Given a `Phase` that only deleted lines from `src/total.mjs`, when the mutation step ends, then the Brief holds `Mutation: stryker-node-esm - 1 files, nothing to score on changed lines`.
  - Given an upper limit of 89.4%, when the score is made, then it is `at most 89.4%` with the verdict `below the 90% target`, no second fix round starts, and the `Phase` continues (failure).

### R206 - A `Late Fix` to a listed shared file starts one full suite run
- Data: the shared-file list is `suite.workflow.json` at the Project Repo root: one JSON object with exactly one key, `shared`, an array of repo-relative file paths with `/` separators. A path is not absolute and holds no `.` or `..` segment and no glob. `{"shared": []}` is valid.
- Rules:
  - The list names test helpers that many tests share and project setup files. The Project Repo states it, because `Workflow Core` knows no stack's file names. For `Personal.Workflow` it holds exactly these 11 paths:
    - `package.json` and `package-lock.json`
    - `cpu-time.mjs`, `fixtures.mjs`, `harness.mjs`, `retired-skeleton.mjs`, and `skill-command.mjs` in `core/tools/workflow-check/tests/support/`
    - `gate-repo.mjs` and `harness.mjs` in `core/tools/workflow-core/support/`
    - `core/tools/workflow-core/tests/support/queue-repo.mjs`
    - `tests/skill-review/fixtures/block-network.mjs`
  - A script compares the paths that a `Late Fix` round changed, renamed, or deleted with the list as it was before the round. No agent judges what is shared. Paths that differ only in letter case are the same path when Git's `core.ignorecase` is `true`.
  - A match cancels the suite results (R170): after the round's `Review` and mutation run, one full suite run takes the place of the rerun, and the Brief prints `Shared file changed: <path> - full suite runs again`. With no match, no full suite runs.
  - With no `suite.workflow.json`, no file is listed. The Brief then prints `Shared files: no list at suite.workflow.json` once per `Phase` that has a `Late Fix`.
  - `/pull-work` never edits the list, and no `Late Fix` names it in `Files`.
- Failure:
  - a list that breaks the Data rules -> it counts as a match for every `Late Fix` round, and the Brief prints `Shared files: suite.workflow.json is not valid - <detail>; full suite runs again`. The `Phase` does not stop.
- Examples:
  - Given `Late Fix` S14 changes `core/tools/workflow-core/support/harness.mjs`, when its review and mutation run end, then exactly one full suite run follows.
  - Given S14 changes only `core/skills/pull-work/SKILL.md`, when its review ends, then only the broken tests and S14's own tests run.
  - Given `{"shared": ["tests/**"]}`, when S14's round ends, then the Brief names the invalid entry and the full suite runs again (failure).

### R207 - `Branch Landing` shows short count lines for the final checks
- Data: the lines, in this order:
  - `Mutation: score <s>% on changed lines - <verdict>; fix round closed <c> of <t> survivors; <u> unproven` (R205)
    - `score at most <s>%` replaces `score <s>%` for an upper limit
    - the `fix round` part is left out when no fix round ran
    - `<u>` includes the survivors of `Late Fix` runs (R203). When there are any, `, <x> of them from Late Fixes` follows
    - without a score, the line starts `Mutation: no score on changed lines`, followed by the parts that apply
    - `; <SNN>[, <SNN>...] not measured` is added at the end for `Late Fix`es whose mutation run failed
  - `Tests that passed only by themselves: <n>` (R202)
  - `Late Fixes: <n> (<SNN>[, <SNN>...])` (R201)
  - `Open spec questions: <n>` (R204), followed by one line per question: `- <path>:<line> - input: <input> - code: <behavior>; mutant: <behavior>`
- Rules:
  - The `Mutation:` line appears whenever there is a score, also at 100.0% with 0 unproven survivors, so that the Developer always sees the result against the 90% target. Without a score it appears only when a `Late Fix` left survivors or was not measured. Each other line appears only when its count is not 0.
  - The `Mutation:` line comes from the latest mutation step on the `Working Branch`, because that step covers every line changed since `main`, plus the `Late Fix`es after it. The other lines are summed over every `Phase` completed on the branch and every modified `Product`; with 2 or more modified `Product`s each `<SNN>` is written as `<slug> <SNN>`.
  - They come after the lint lines (R200) and before the question. They are no part of the `Landing Audit` (R149).
  - None of them blocks the landing, adds a question, or removes `approve`.
  - The counts are never written to a tracked file, a commit message, the `Waiver File`, or `## Carry-forward`. They are kept in the same place outside Git history as the suite results (R170), so a re-offer after `hold` in a later Conversation shows the same lines. When that record is gone, the suite results are gone too, and the full suite runs again before landing. The first line is then `Mutation: not available - no saved result`.
  - `/retire-product`'s `Branch Landing` (R143) prints none of them.
- Failure:
  - the record cannot be read while the suite results stand -> `Final checks: not available - <cause>` takes the lines' place, and `Branch Landing` is still presented.
- Examples:
  - Given an upper limit of 97.8%, 48 targets, and 10 unproven survivors, when `Branch Landing` is presented, then it shows `Mutation: score at most 97.8% on changed lines - 90% target not verified; fix round closed 38 of 48 survivors; 10 unproven`.
  - Given an exact score of 84.2%, 20 targets, 12 unproven survivors of the round, and 2 more from `Late Fix` S14, when `Branch Landing` is presented, then it shows `Mutation: score 84.2% on changed lines - below the 90% target; fix round closed 8 of 20 survivors; 14 unproven, 2 of them from Late Fixes` and `Late Fixes: 1 (S14)`, and asks `approve` or `hold`.
  - Given a first gate run with no survivor and a clean full suite, when `Branch Landing` is presented, then the only line is `Mutation: score 100.0% on changed lines - meets the 90% target; 0 unproven`.
  - Given a `Phase` with nothing to score and 1 survivor from `Late Fix` S14, when `Branch Landing` is presented, then it shows `Mutation: no score on changed lines; 1 unproven, 1 of them from Late Fixes` and `Late Fixes: 1 (S14)`.
  - Given `mutation: none` and a full suite with no failing test, when `Branch Landing` is presented, then none of these lines appears.
  - Given the Developer answers `hold` and reruns `/pull-work calc` in a new Conversation with no new commit, when `Branch Landing` is re-offered, then the same lines appear, no test runs, and `git status --porcelain` is empty.
  - Given the suite results stand but the saved counts cannot be read, when `Branch Landing` is presented, then it shows `Final checks: not available - <cause>` in place of the lines, and still asks `approve` or `hold` (failure).

### R208 - A completed autonomous fix Card records its old lint errors
- Data: `- **Old lint errors left:** <n>` on the Card in the phase file. `<n>` is the number of old lint errors, as R195 defines them, that the covered files (R193) among the Card's `Files` hold when the Card completes.
- Rules:
  - With a `Lint Config`, `/pull-work` writes the line on every autonomous fix Card (R193) whose checks passed, in the commit that completes the Card. A script counts and writes it.
  - A count of zero is written as `0`. A Card whose `Files` have no covered file gets no line.
  - The count is information only. It fails no check, starts no Card, asks no question, and is not shown at `Branch Landing` (R200).
  - No other Card gets the line, and without a `Lint Config` no Card gets it.
- Failure:
  - the errors cannot be counted -> the Card completes without the line, and the Brief prints the cause.
- Examples:
  - Given `Review` fix Card S11 edits `src/total.mjs` and `src/b.mjs`, which still hold 3 and 12 old lint errors, when S11 completes, then its completion commit holds `- **Old lint errors left:** 15` on S11, and `Branch Landing` does not show the count.
  - Given `Late Fix` S14 edits only `src/round.mjs`, which has no lint error, when S14 completes, then S14 holds `- **Old lint errors left:** 0`.
  - Given `Review` fix Card S12 edits only `docs/use.md`, when S12 completes, then S12 has no such line.
  - Given the lint tool becomes unusable after S11's checks passed, when S11 completes, then S11 is `completed` without the line, and the Brief names the cause (failure).

### R209 - Engineers run only the tests of their Card's `Done when`
- Rules:
  - `junior-engineer`, `senior-engineer`, and the session that builds a `main` Card run no test outside the Card's `Done when`. They may run a part of it, such as one scenario or one of its suites.
  - They never compare the Card's result with a copy of the repository, however the copy is made: `git archive`, `git clone`, a Git worktree, or a copied folder.
  - A test outside the `Done when` that may break because of the Card's change is a **test at risk**. The engineer finds these tests by reading and searching, never by running them. A test at risk is no reason to stop.
  - The engineer's report holds one line `Tests at risk: <path>[, <path>...]` or `Tests at risk: none`. With more than 5 paths, the line names 5 and ends with `and <n> more`.
  - The command that dispatched the Card copies the line into its Brief as `Tests at risk (<SNN>): <paths>`, and leaves it out for `none`. A `main` Card gets the same Brief line. The line is written to no tracked file, and starts no test run, Card, dispatch, or question: the full suite at the end of the `Phase` runs these tests (R170), and a break becomes a `Late Fix` (R201).
  - `junior-engineer.agent.md` and `senior-engineer.agent.md` each state these rules under one stable marker, `- **Test scope:**`. The marker's text also gives the reason: tests that belong to later Cards fail until those Cards are built, so a failure outside the `Done when` does not show a fault of this Card.
- Failure:
  - an engineer run of a test outside its Card's `Done when` -> violates R209; `/pull-work`'s rerun of the `Done when` still decides the Card (R152).
- Examples:
  - Given `senior-engineer` builds S08 and changes the shared `src/round.mjs`, which `tests/unit/tax.test.mjs` also imports, when it reports, then the report holds `Tests at risk: tests/unit/tax.test.mjs`, that suite was not run, and the Brief holds `Tests at risk (S08): tests/unit/tax.test.mjs`.
  - Given S08's change breaks that suite, when P04's full suite runs, then it names the suite, and a `Late Fix` repairs it (failure).
  - Given 8 suites import `src/round.mjs`, when the engineer reports, then the line names 5 paths and ends with `and 3 more`.
  - Given a `small`-lane `main` Card S01, when `/pull-work calc` builds it inline, then the session runs no test outside S01's `Done when`.
  - Given either engineer agent file without the `- **Test scope:**` marker, when its text is checked, then the check fails (failure).

### R210 - `/pull-work` sends a Card with its `Done when` and no other command to run
- Rules:
  - A dispatch to `junior-engineer` or `senior-engineer` holds the Card as written in the phase file and its materialized `Done when`. When they apply, it also holds the note that partial work exists, `junior-engineer`'s stop report, and `phase-lead`'s guidance (R99).
  - `/pull-work` adds no test run, probe, or other command to run: not in the dispatch, not in the Card's fields, and not in a later message to the same engineer. This holds for every Card `Kind`, retry, and escalation.
  - When `phase-lead`'s guidance asks for a test run or a probe, `/pull-work` leaves that request out. A command in a stop report stays as a record of what was tried, and the dispatch does not ask the engineer to run it.
  - The dispatch may name what to watch for, such as a caller of the changed code, but not a way to test it.
  - `core/skills/pull-work/SKILL.md` states the rule as a stable marker.
- Failure:
  - a dispatch or a later message that asks an engineer to run anything except the Card's `Done when` -> violates R210.
- Examples:
  - Given `Review` fix Card S11 whose `Done when` runs `R3-05`, when `/pull-work calc` dispatches S11, then the engineer gets S11 and that command, and no request to run another suite.
  - Given `phase-lead` returns `retry` for S04 with the guidance `round before the sum; then run tests/acceptance/ to confirm`, when `/pull-work calc` dispatches S04 again, then the engineer gets `round before the sum` and no request to run `tests/acceptance/` (failure).
  - Given S08's engineer is still running, when `/pull-work calc` sends it a message, then the message holds no command to run.

### R211 - The guard hook denies engineers waiting commands and repository copies
- Data:
  - **Denied commands**: `sleep`, `Start-Sleep`, `git archive`, and `git clone`.
  - A shell call **runs** a denied command when its name stands where a command starts: at the start of the text or of a line, after `;`, `&`, `&&`, `|`, `||`, `(`, `$(`, `{`, or a backtick, or after the shell words `do`, `then`, and `else`.
    - Upper and lower case are the same, `.exe` may follow `sleep` or `git`, and the name ends there: `sleep-test` and `sleep.mjs` are other commands.
    - Global Git options between `git` and `archive` or `clone`, with their values, do not hide the command: `git -C ../calc archive HEAD` runs `git archive`.
    - Text inside quotes and the body of a here-document do not count.
- Rules:
  - When `senior-engineer` or `junior-engineer` makes a shell call that runs a denied command, the guard hook denies the whole call in both `Harness`es and both layouts. No part of the call runs.
  - The denial holds for every Card and every state of the `Plan`, also without a `Plan` or a `Lint Config`.
  - The engineer sees one of these reasons. `<command>` is the first denied command in the call, spelled as in Data, and `<agent>` is the agent's name:
    - for `sleep` and `Start-Sleep`: `<command> is not allowed for <agent>. Run the command with a timeout above its expected length, or start it in the background and wait for the Harness's completion notice. This is not a stop: continue the Card.`
    - for `git archive` and `git clone`: `<command> is not allowed for <agent>. Do not compare with a copy of the repository: run only the tests of the Card's Done when, and name other tests at risk in your report. This is not a stop: continue the Card.`
  - The engineer continues its Card after the denial. Both engineer agent files state this in the `- **Test scope:**` marker (R209), beside the rule that a denied edit of a locked test is always a stop.
  - A call by any other agent, or with no agent name, such as one by the main session, is allowed. An agent name counts only when it equals `senior-engineer` or `junior-engineer`.
  - The guard's rules for file edits (home-repo-workflow R35, R157) do not change, and it still runs once per tool call.
- Failure:
  - an internal error of the guard, or a call whose input cannot be read -> the call is allowed, as for edits.
- Examples:
  - Given `senior-engineer` builds S12, when it runs `cd /c/Projects/calc && sleep 170; cat out.log`, then the call is denied with the reason that starts `sleep is not allowed for senior-engineer.`, `out.log` is not printed, and the engineer continues S12 (failure).
  - Given `junior-engineer` in Copilot CLI, when it runs `Start-Sleep -Seconds 60`, then the call is denied with the reason that starts `Start-Sleep is not allowed for junior-engineer.` (failure).
  - Given `senior-engineer`, when it runs `d=$(mktemp -d) && git archive HEAD | tar -x -C "$d"`, then the call is denied, and the new folder does not exist (failure).
  - Given `senior-engineer`, when it runs `until [ -f done.txt ]; do sleep 5; done` or `git -C ../calc clone . /tmp/base`, then each call is denied (failure).
  - Given `senior-engineer`, when it runs `grep -rn "sleep 5" src`, `git commit -m "drop git clone; sleep"`, `git log --grep archive`, or `node sleep.mjs`, then the guard allows each call.
  - Given the main session, `phase-lead`, or `test-author`, when it runs `sleep 5` or `git archive HEAD`, then the guard allows the call.
  - Given a repository with no `.workflow/` folder, when `senior-engineer` runs `sleep 5`, then the call is denied (failure).

### R212 - The `Product Map` answers who owns a file
- Data:
  - The `Product Map` is `.workflow/product-map.json`: one JSON object with exactly one key, `products`. Its value is an object with one key per `Product` slug, and each value is an array of repo-relative source paths with `/` separators.
  - A path that ends in `/` is a folder and covers every file under it. Any other path is one file. A path is not absolute and holds no `.` or `..` segment and no glob. It is not inside `.workflow/` or a `Plan`'s `Oracle`. Each slug has a spec in `.workflow/specs/`.
  - **Owner** of a file: every `Product` that lists the longest path covering the file. Two `Product`s that list the same path both own it. A file inside a `Plan`'s `Oracle` is owned by that `Plan`'s `Product`, without an entry in the map. Paths that differ only in letter case are the same path when Git's `core.ignorecase` is `true`.
  - `product-map.mjs owner <path>...` prints one line per path, in the order given: `<path>: <slug>[, <slug>...]` with the slugs in alphabetical order, or `<path>: no owner`. It exits `0`.
  - The phase file's header holds `- **Product Map:** <changes>` when the repository has two or more `Product`s. `<changes>` is `none`, or `created`, or the changes separated by `; `, each `add <slug> <path>` or `remove <slug> <path>`. One sub-bullet `No owner: <path> - <SNN>` follows per file that a Card's `Files` names and nobody owns.
- Rules:
  - A repository has two or more `Product`s when `.workflow/specs/` holds two or more `*-spec.md` files. With one, no map is created, no header line is written, and nothing asks for one.
  - **Create**: when a repository has two or more `Product`s and no map, the next `/work-planner` run that reaches `Phase Review` proposes one that covers every `Product`.
  - **Keep current**: before every `Phase Review`, `/work-planner` runs the program on the `Files` of the Cards it presents. For each file with no owner, `create` paths included, it proposes an entry or leaves the file under `No owner:`. It also proposes to remove an entry whose path no longer exists.
  - **Approve**: `Phase Review` shows the header line and its sub-bullets, a created map with one line per entry, and adds no question. The Developer can name `Product Map` as an item. The program writes the approved changes, and they are committed with the phase file. A rejected change is not written.
  - `/work-planner` is the only skill that adds a path. `/pull-work` never changes the map. A file that a fix Card creates has no owner until the next `Phase Review` that names it.
  - **`/retire-product`**: the outgoing slug leaves the map, by the rule for `Tracked Doc` tags (R141): each of its paths goes to every resting target, without duplicates, and is removed when there is no target. The blast-radius plan shows this as the Keep row `.workflow/product-map.json: <slug> -> <targets>` or `.workflow/product-map.json: <slug> removed`. When one `Product` remains, the map is deleted.
  - **No agent opens the map**: skills and agents name the program and never the file as something to read.
- Failure:
  - no map -> `product-map.mjs owner` prints `No Product Map` and exits `3`. The sibling sweep then covers the whole repository (R145).
  - a map that breaks the Data rules -> the program prints `Product Map not valid - <detail>`, exits `2`, and changes nothing. `/pull-work` does not stop (R145), and the Brief prints that line. The next `/work-planner` run proposes the repair at `Phase Review`.
  - a map change that the Developer did not see at `Phase Review` or in a blast-radius plan -> violates R212.
- Examples:
  - Given `calc` lists `src/` and `ledger` lists `src/ledger/`, when `product-map.mjs owner src/total.mjs src/ledger/run.mjs tools/old.mjs` runs, then it prints `src/total.mjs: calc`, `src/ledger/run.mjs: ledger`, and `tools/old.mjs: no owner`, and exits `0`.
  - Given `calc` and `ledger` both list `src/shared/spawn.mjs`, when the program is asked for that file, then it prints `src/shared/spawn.mjs: calc, ledger`.
  - Given a repository with only `calc-spec.md`, when `/work-planner calc` presents `Phase Review`, then `.workflow/product-map.json` does not exist, and the header holds no `Product Map:` line.
  - Given 2 `Product`s, no map, and P05 with S02 that edits `tools/old.mjs`, when `/work-planner calc` presents `Phase Review`, then the header holds `Product Map: created`, the proposed entries are shown, and after approval the map is in the phase file's commit.
  - Given S03 creates `src/tax.mjs`, no entry covers it, and `/work-planner calc` proposes none, when `Phase Review` is presented, then the header holds `No owner: src/tax.mjs - S03`.
  - Given a map entry `../other/`, when `/pull-work calc` runs a `Review` round with 1 sibling copy, then the Brief prints `Product Map not valid - ...`, the copy is a follow-up with `owner: unknown`, and the `Phase` continues (failure).
  - Given `calc` and `ledger` in the map, when an approved `/retire-product ledger` finishes, then `.workflow/product-map.json` does not exist.

### R213 - Acceptance tests cover commands, files, and connections; logic gets locked unit tests
- Data:
  - A **locked unit test**: a test case that calls listed public functions (R214) directly and starts no process, opens no network connection, and reads or writes no file. Its file is a **locked unit suite** inside the `Product`'s `Oracle`.
  - An **unlocked unit suite**: a unit suite outside every `Oracle`, such as one that an engineer or a mutation fix round writes. Its rules do not change.
  - In `Personal.Workflow`, a locked unit suite of a `Product` lies in the folder `unit/` directly inside its `Oracle` folder, such as `core/tools/workflow-core/tests/unit/` or `tests/skill-review/unit/`. The root `tests/unit/` stays outside every `Oracle`.
- Rules:
  - **Which kind**: `/work-planner` gives each `Scenario` one kind and shows it on the Card.
    - `acceptance`: the outcome is a command's behavior (arguments, output, exit code), the content of a file or format, agent- or skill-read text, or the connection between two or more parts.
    - `unit`: every other outcome. A result that a listed public function returns is never proven through a command.
  - A command, file format, or connection that a Card adds or changes has at least 1 acceptance case. Its input variants that only change what a function returns are unit cases.
  - `test-author` writes both kinds before the build, on every stack, with or without a `Mutation Config`. The Developer approves them at `Phase Review`, and one lock covers both.
  - Every case in a locked unit suite holds its `Scenario` ID as a literal tag. `Traceability` (R14, R171) counts an ID that an acceptance case or a locked unit case proves. A case in a file outside the `Product`'s `Oracle` never counts.
  - **Same rules as acceptance tests**: wherever this spec has a rule for a Card's acceptance tests, it also holds for its locked unit tests. This covers the lock and the locked-tests guard, a Card's own tests (R150), the Pre-Dispatch Check (R169), Fixture Repair (R147), lint and format (R196), `fixture-leak` (R148), and the `Gate` `suite` line, which runs them.
  - **Fails for the right reason**: before the build, each locked unit case runs, is reported under its own title, and fails because the public function is missing or does not do its work yet. A missing module therefore never stops the other cases of the file from being reported.
  - **Stacks that cannot start the test run while a listed function is missing**, such as compiled ones: the `Phase` starts with a `setup` Card that creates the listed functions with bodies that only fail. It is built before the tests are written (R96).
  - **Regression cases** (R147) follow the same choice of kind.
  - **`small` lane**: the same two kinds. The session that runs `/work-planner` writes both, as it does for acceptance tests today. There is no lock ref and no `Traceability`. The committed locked unit tests count as locked: a `main` Card that changes one fails its check against `HEAD`.
  - A Card that was approved before this rule was installed is built as approved, with no edit to its phase file.
- Failure:
  - an engineer edit to a locked unit test -> denied by the guard, and the Card's `Oracle` check fails (R99).
  - an owned ID whose only passing case is in an unlocked unit suite -> `Traceability` fails and names the ID.
  - a locked unit case that starts a process or writes a file -> violates R213.
- Examples:
  - Given S02 adds `total` to `bin/calc.mjs`, with `R3-01` "prints the total and exits 0", `R3-02` "an empty list totals 0", and `R3-03` "a refund is subtracted", when `/work-planner calc` presents `Phase Review`, then `R3-01` is an acceptance case that runs `bin/calc.mjs`, and `R3-02` and `R3-03` are cases in a locked unit suite that call `total()`.
  - Given `mutation: none`, when the same Card is planned, then the same locked unit suite is written and locked.
  - Given `Next: P04 S02`, when `junior-engineer` edits the locked unit suite of S02, then the edit is denied (failure).
  - Given P04 owns `R3-01` to `R3-03` and the full suite passed them in both kinds of file, when `Traceability` runs, then it passes.
  - Given `[R3-02]` passes only in `tests/unit/total.test.mjs`, outside `calc`'s `Oracle`, when `Traceability` runs, then it fails naming `R3-02` (failure).
  - Given `src/total.mjs` does not exist yet, when the Pre-Dispatch Check of S02 runs, then `R3-01` to `R3-03` are all reported and fail, and S02 is dispatched.
  - Given a `small`-lane P01, when `/work-planner calc` presents `Phase Review`, then its logic scenarios are unit cases, `Tests locked` reads `none (small lane)`, and a `main` Card that changes one of them fails its check (failure guard).

### R214 - A module makes public only what production code uses
- Data:
  - A **public function**: a function, or another value, that a module offers to other files.
  - A **production file**: a tracked file outside every `Oracle` and `.workflow/` that is no test file by R148's rule.
  - A Card that creates or changes a module, or that writes locked unit tests, holds `- **Public functions:**` with one sub-bullet per function: `<path>: <name and parameters> -> <result> - used by <production path>`. The using file exists or is created by a Card of the `Phase`. The value is `none` when the Card's modules offer nothing.
- Rules:
  - A function is never public only for a test. An engineer who needs another public function than the listed ones stops (R99).
  - Locked unit tests call only the functions that their Card lists.
  - `Card Check` judges whether each listed function is behavior that the spec describes, and reports an internal step as a fault (R174).
  - **The program** runs with no model call and prints one line per hit:
    - `Public only for tests: <path>: <name>`: test files use the function, and no production file other than its own module does.
    - `Public but unused: <path>: <name>`: no other file uses it.
    - `Unlisted function: <test path>:<line> <name> - <SNN>`: a locked unit test uses a function of a production file that its Card does not list.
    - `Not checked: <path> - <reason>`: the program cannot read the file.
  - It reads the `import` and `export` statements of `.mjs` files, dynamic imports included. A production file that imports a whole module uses all its functions. Every other file type gives `Not checked: <path> - no reader for <extension>`, and the run continues. `Card Check` and `/work-planner` then judge those files by reading them.
  - **When it runs**:
    - in `/work-planner`, on each existing module that a planned Card edits, before `Card Check` (R215)
    - in `/work-planner`, on the new locked unit tests, before `Phase Review` is presented. On an `Unlisted function:` hit the author corrects the test once, and the program runs again. A hit that is left is shown with its Card, and the Card is discussed as a named item (R23), also when the Developer approves all. The Card ends approved only when the hit is gone.
    - in `/pull-work`, once when the last planned Card is `completed`, on the modules that the `Phase` changed. The Brief prints its lines. They start no `Review` round, no Card, and no question. The next planned Card on that module acts on them (R215).
- Failure:
  - a listed function with no production file that uses it -> a fault of its Card, and `/work-planner` corrects the list before `Phase Review`.
  - a Card approved with an `Unlisted function:` hit -> violates R214.
- Examples:
  - Given S02 lists `src/total.mjs: total(items) -> number - used by bin/calc.mjs` and its locked unit suite also imports `roundHalf`, when `/work-planner calc` prepares `Phase Review`, then the program prints `Unlisted function: tests/calc/unit/p04-s02.test.mjs:3 roundHalf - S02`, and the author rewrites the case through `total`.
  - Given the hit is still there after that correction, when the Developer approves all, then S02 is discussed alone and stays `planned` until the hit is gone (failure).
  - Given S02 lists `splitWords(text)`, a step that no spec rule describes, when `card-reviewer` runs, then the report holds a `Fault: S02 Public functions` line.
  - Given `src/total.mjs` exports `parseRow`, which only `tests/unit/total.test.mjs` imports, when the program runs on that module, then it prints `Public only for tests: src/total.mjs: parseRow`.
  - Given a `Project Repo` with `Stack: csharp` and S02 that edits `src/Total.cs`, when `/work-planner calc` runs, then the program prints `Not checked: src/Total.cs - no reader for .cs`, planning continues, and `Card Check` still judges S02's list.

### R215 - A planned Card narrows the module it edits
- Data:
  - A **wide module**: an existing module with two jobs. Its public functions fall into two groups that serve different behaviors of the spec, and each group makes sense without the other.
  - The Card **changes public functions** when it adds or removes one, or changes a name, the parameters, or the result of one. Making a function private under this rule is no such change.
  - The phase file's header holds `- **Modules:**` with exactly three sub-bullets, in this order. Each value is its items separated by `; `, or `none`:
    - `Made private: <path>: <name>[, <name>...] - <SNN>`
    - `Split: <path> - <SNN>`
    - `Wide, not split: <path> - <SNN>`
- Rules:
  - It applies when a planned Card edits an existing module, in both lanes, with or without a `Mutation Config`.
  - **Make private**: the Card makes every function private that the program reports as `Public only for tests` or `Public but unused` (R214). Unlocked unit tests of such a function are rewritten in the same Card to reach it through a public function, or removed when another case already proves the same result. A function that a locked test uses stays public, unless a `test-fix` Card of the same `Phase`, approved at `Phase Review`, changes that test.
  - **Split**: a wide module gets one split Card only when a planned Card changes its public functions. The split Card is a `setup` Card before every Card that edits the module. It changes no behavior, and the existing suites pass, with only import paths of unlocked suites changed. When R164 also splits the file, one Card does both. A split Card is no slice for the `small` lane's limit of 2 slices.
  - **No split**: a Card that changes only code inside a wide module gets none, and the module is listed under `Wide, not split:`.
  - `Review` fix, `Late Fix`, and mutation fix Cards never make a function private, get no split Card, and are not listed.
  - `Phase Review` shows the three lines and adds no question. When no planned Card edits an existing module, all three are `none`.
- Failure:
  - a split Card for a module whose public functions no Card changes, or a missing `Modules:` line at `Phase Review` -> violates R215.
  - a split after which an existing suite fails -> the split Card is a stop (R96).
- Examples:
  - Given `src/report.mjs` both formats and saves reports, and S03 changes only the inside of `format()`, when `/work-planner calc` presents `Phase Review`, then no split Card exists, and the header holds `Wide, not split: src/report.mjs - S03`.
  - Given S03 instead adds a parameter to `save()`, when P05 is planned, then setup Card S01 splits `src/report.mjs`, S03 depends on S01, and the header holds `Split: src/report.mjs - S01`.
  - Given S02 edits `src/total.mjs` and the program reports `Public only for tests: src/total.mjs: parseRow`, when P05 is planned, then S02's `Decisions` make `parseRow` private, and the header holds `Made private: src/total.mjs: parseRow - S02`.
  - Given `Late Fix` S14 edits `src/report.mjs`, when `/pull-work calc` writes S14, then no function becomes private and no split Card is added (failure guard).

### R216 - A `Phase` delivers end to end, and its Cards are cut by module
- Data:
  - A **changed module** is a production source file that offers public functions and that a Card of the `Phase` creates or changes. A thin command or I/O shell (R164) is no module here.
  - A `Walking Skeleton` Card has the title `## SNN - Walking skeleton: <command or entry point>`.
- Rules:
  - The `Phase` as a whole delivers at least one behavior that a user or caller can observe from the command to the result. A Card can deliver one module of it.
  - For every code change, `/work-planner` cuts Cards by module: a module's file is in the `Files` of one `build` Card, apart from the `Walking Skeleton` and split Cards.
  - **`Walking Skeleton`**: the first `build` Card of a `Phase` in which two or more changed modules meet in one path. It creates or edits the command and every such module, with the public functions in the shape that the module Cards list. It owns at least 1 acceptance `Scenario`, the simplest case of the path, and that case passes through the real functions when the Card is `completed`. Its `Tier` is `senior`.
  - **No `Walking Skeleton`**: text-only and `verify`-only `Phase`s, fix Cards, the `small` lane, and a `Phase` in which no two changed modules meet in one path. One module with its command shell is one Card.
  - **After it**: every module Card depends on it, has no `Files` path in common with another module Card, and does not name the command's file. `/pull-work` dispatches `ready` Cards whose `Files` share no path in one parallel batch.
  - **A `Scenario` that needs several modules** is owned by the last Card that makes it pass. That Card depends on every other Card whose module the `Scenario` needs. When no module Card fits, a separate Card comes after them.
- Failure:
  - a `Phase` with a `Walking Skeleton` and only one changed module, a module Card that edits the command after it, or a `Scenario` owned by a Card that does not depend on a module it needs -> violates R216.
- Examples:
  - Given P05 adds `bin/calc.mjs tax`, which uses the new `src/rates.mjs` and `src/tax.mjs`, when `/work-planner calc` plans P05, then S01 is `Walking skeleton: bin/calc.mjs tax`, S02 edits only `src/rates.mjs` and its tests, S03 edits only `src/tax.mjs` and its tests, both depend on S01, and `/pull-work calc` dispatches S02 and S03 in one batch.
  - Given `R7-04` needs the finished rates and the finished tax rules, when P05 is planned, then one Card that depends on the others owns `R7-04`, and its locked test is not among the own tests of any earlier Card.
  - Given P06 changes only `src/total.mjs` and its shell `bin/calc.mjs`, when `/work-planner calc` plans P06, then there is no `Walking Skeleton` Card.
  - Given P07 edits only `SKILL.md` files, when it is planned, then there is no `Walking Skeleton` Card.
  - Given S03 lists `bin/calc.mjs` in `Files` after the `Walking Skeleton` S01, when `/work-planner calc` cuts P05, then S03 is cut again before `Phase Review` (failure).

### R217 - The `Slow Test List` records every slow test file
- Data:
  - The `Slow Test List` is `.workflow/slow-tests.json`: one JSON object with exactly one key, `tests`, an array sorted by `path`. Each entry has:
    - `path`: repo-relative path of an acceptance test file inside a `Plan`'s `Oracle`, unique in the list
    - `state`: `waiting`, `moved`, or `stays`
    - `seconds`: the file's time when the entry was last set to `waiting`, with one decimal
    - `reason`: only with `stays`, a non-empty text
    - `to`: only with `moved`, a non-empty array of the locked unit suites that hold the moved cases
  - A **file's time**: the sum of the times of its top-level test cases in one full suite run.
  - **Slow**: at least one top-level case of the file took 3.0 seconds or more in that run. Locked unit suites and test files outside every `Oracle` are never listed.
  - **Approved to stay**: a case whose `Scenario` ID stands under the IDs that stay of its file in the last `completed` Card that moved cases of that file (R218). The Developer approved this list at `Phase Review`. A case with no ID, or with an ID that the Card does not list there, is not approved to stay.
  - `slow-tests.mjs list [--product <slug>] [--for <path>]... [--state <state>] [--top <n>]` prints one line per matching entry, slowest first and then by path: `<path> - <state> - <seconds>s`, followed by ` - <reason>` for `stays`. `--for` selects the entries whose test file names that source file. Without an option it prints only `Slow tests: <w> waiting, <m> moved, <s> stays`.
- Rules:
  - **Fill**: after every full suite run that ended, in both lanes, the program reads the run's times. A slow file with no entry gets one as `waiting`. A `moved` file becomes `waiting` only when at least one of its slow cases is not approved to stay. No other entry changes, except by **Set back to `moved`**: a `waiting` file keeps its `seconds` and its state in a faster run, and a `stays` file stays.
  - **Set back to `moved`**: in the same step, a `waiting` file becomes `moved` when a `completed` Card moved cases of it (the last one, when there are several), the run holds at least 1 case of the file, and every case of the file in the run, slow or not, is approved to stay. `to` names the locked unit suites that this Card lists for the file, and `seconds` stays as it is. This needs no Card and no question. It also covers every file that an earlier run set to `waiting` only because of cases that are approved to stay.
  - No Card is planned to move cases of a `waiting` file whose every case is approved to stay (R218, R220). The next fill sets it to `moved`.
  - A `waiting` or `stays` entry whose file no longer exists is removed. A `moved` entry is kept.
  - The first fill creates the file when at least one test file is slow.
  - The changed list is committed with the `Phase`'s completion commit, or, after a run that no completion commit follows, alone as `docs(<slug>): update slow test list`. It changes only `.workflow/`, so the suite results stand (R170). The Brief then prints `Slow tests: <a> added, <w> waiting`. A run that changes nothing prints no line.
  - A slow case whose file the program cannot tell is never guessed: the Brief prints `Slow test without a file: <title>`.
  - **States change** only through the program: to `moved` when the Card that moves the file's cases is `completed` or by **Set back to `moved`**, and to `stays` when the Developer approves the reason at `Phase Review`.
  - A file is `moved` when each of its cases that proves only logic is in a locked unit suite. The file is then gone or holds only cases for commands, files, and connections. A file `stays` when none of its cases can move.
  - `/retire-product` rewrites the path of a moved suite and removes the entries of dropped ones. The Keep row is `.workflow/slow-tests.json: <n> entries`.
  - **No agent opens the list**: skills and agents name the program with an option that limits what it prints.
- Failure:
  - no list -> `slow-tests.mjs list` prints `No Slow Test List` and exits `3`; `/work-planner` plans no Card from it (R220).
  - a run that reports no times -> no entry changes, and the Brief prints `Slow tests: not measured - <cause>`.
  - no readable `completed` Card that moved cases of the file -> none of its cases is approved to stay: a `moved` file with a slow case becomes `waiting`, and a `waiting` file stays `waiting`.
  - a list that breaks the Data rules -> the program prints `Slow Test List not valid - <detail>`, exits `2`, and changes nothing. The `Phase` continues, and `/work-planner` plans no Card from the list until it is repaired.
- Examples:
  - Given no list and a full suite in which `tests/calc/p01-s01.test.mjs` has cases of 3.0 and 1.5 seconds and `tests/calc/p01-s02.test.mjs` has 9 cases of 2.9 seconds, when `/pull-work calc` completes P04, then the list holds only `p01-s01.test.mjs` as `waiting` with `4.5`, and it is in the completion commit.
  - Given that entry and a later run in which the file's longest case takes 2.8 seconds, when P05 completes, then the list is byte-identical.
  - Given a `moved` file whose move Card lists `R7-04` as staying, and a run in which `R7-04` takes 3.4 seconds, when P05 completes, then its entry is unchanged and still `moved`.
  - Given the same file with a later case `R7-09` that the Card does not list, and a run in which `R7-09` takes 3.4 seconds, when P05 completes, then its entry is `waiting` with the file's time of that run.
  - Given a `waiting` entry with `39.9` for a file whose `completed` move Card moved 5 cases to `tests/calc/unit/p04-s03.test.mjs` and lists `R7-04` and `R7-05` as staying, and the file holds only these two, when P05 completes, then its entry is `moved` with `39.9` and `to` holds only that suite, whether the two cases are slow or not.
  - Given the same `waiting` entry, but the file also holds `R7-09`, which takes 0.2 seconds and is not listed, when P05 completes, then its entry stays `waiting` (failure).
  - Given 40 entries, when `slow-tests.mjs list --product calc --state waiting --top 3` runs, then it prints exactly 3 lines, the slowest first.
  - Given a runner whose results hold no times, when P04 completes, then the Brief prints `Slow tests: not measured - ...`, and P04 is `completed` (failure).

### R218 - The 40 slowest `workflow-core` acceptance test files move to locked unit tests
- Data: the **40 files** are the `workflow-core` entries with the highest `seconds` in the first committed `Slow Test List`, equal times by path. Later fills do not change the set.
- Rules:
  - Each of the 40 ends as `moved` or `stays` (R217). The modules that its cases test are narrowed first (R215), so that the moved cases call only listed public functions.
  - **What a move keeps**: each moved case keeps its `Scenario` ID, its input values, and its expected result. Its spec rule does not change. A case whose outcome is a command's behavior, a file, or a connection stays an acceptance case (R213).
  - Every command, file format, or connection that the 40 files proved before keeps at least 1 acceptance case.
  - The moved cases pass on the code before and after the old cases are removed.
  - The Developer approves each move Card at `Phase Review`, because it edits locked tests. The Card lists each file with its `Scenario` IDs, the IDs that move, and the IDs that stay.
  - R220's limit of one Card per `Phase` does not apply to the `Phase`s that deliver this requirement.
- Failure:
  - a `Scenario` ID of the 40 files that no passing case in `workflow-core`'s `Oracle` holds afterwards, or a moved case with another expected result -> violates R218.
  - one of the 40 still `waiting` when the last `Phase` of this requirement completes -> the requirement stays in the `Plan`'s gap.
- Examples:
  - Given one of the 40 has 8 cases, of which 7 differ only in the `Next` value that a table lookup returns and 1 proves the printed line and exit code, when its move Card is `completed`, then 7 IDs are in a locked unit suite, 1 stays in the acceptance file, all 8 pass, and the entry is `moved`.
  - Given one of the 40 only proves how two commands work on one Git repository, when `Phase Review` shows it with the reason `connection between two commands`, then after approval its entry is `stays` with that reason.
  - Given a move Card whose new case expects `3` where the old case expects `4`, when `/work-planner workflow-core` prepares `Phase Review`, then the case is corrected before the Card is presented (failure).

### R220 - A planned Card on a module takes its `waiting` tests along
- Rules:
  - When a planned Card edits a module, `/work-planner` asks the `Slow Test List` program for the `waiting` entries of the active `Product` that name that module or its command shell (R217). With at least 1, it adds one Card that moves their cases, under the rules of R218 for what a move keeps and how it is approved.
  - **Limit**: at most 1 such Card per `Phase`, however many modules have `waiting` tests. It takes whole files, slowest first, as long as the Card keeps to the size limit of the phase format. A file that does not fit stays `waiting`.
  - The Card runs after the Cards that narrow or split the module (R215).
  - A `Relief` `Phase`, the `small` lane, a `Phase` whose planned Cards edit no module, and Cards that `/pull-work` writes never get one.
  - `waiting` tests of a sibling `Product` are never moved.
- Failure:
  - a second such Card in one `Phase`, or an entry set to `moved` while a case that proves only logic is still in its file -> violates R220.
- Examples:
  - Given P06 edits `src/total.mjs` and 3 `waiting` files of `calc` name it, when `/work-planner calc` plans P06, then one Card moves the slowest files that fit, and the others stay `waiting`.
  - Given P06 edits 2 modules that each have `waiting` tests, when it is planned, then there is still only 1 such Card.
  - Given a `Relief` `Phase` edits `src/total.mjs`, when `/work-planner calc` plans it, then no such Card is added (failure guard).

### R225 - Test helpers copy a template instead of building each repository
- Data:
  - **Shared test helpers**: `core/tools/workflow-core/support/harness.mjs` and `core/tools/workflow-core/support/gate-repo.mjs`.
  - **Git start**: one `git` process that the measured Node process starts itself. A process that Git starts on its own does not count.
  - **Template**: a repository that one test process builds once, outside the Project Repo, and then copies.
  - **Temporary repository**: what `tempRepo()` returns. It is on branch `main`, has no commit and an empty working tree, and its own Git config holds `core.autocrlf` `false`, `user.name` `t`, and `user.email` `t@t`.
  - **Default gate repository**: what `gateRepo()` returns when none of `products`, `suite`, `known`, and `trace` is passed. An option with the value `undefined` counts as not passed. It has the commit `docs: start main` on `main` and the commit `docs(calc): start P04` on `workflow/calc-p04`, which is checked out, and `git status --porcelain` is empty.
- Rules:
  - The first `tempRepo()` call of a test process builds the template, and the first default `gateRepo()` call builds its own. Importing a helper builds nothing. Every later such call in that process makes 0 Git starts.
  - A `gateRepo()` call that passes one of the 4 options starts from a copy of the temporary repository and makes its own commits, because the options change committed content.
  - **Copies are independent**: a file, commit, branch, or config change in one copy, or its `cleanup()`, changes neither the template nor another copy. `cleanup()` removes the copy and never the template.
  - **Run log**: each `gateRepo()` result has its own run log outside its repository. `ran()` returns only the test files that ran in that repository, also for the test files that came with the template.
  - **Template lifetime**: the templates are removed when the test process exits, also after a failed test, an uncaught error, or `process.exit()`. A process that is killed can leave one behind; no other process ever reads it.
  - `commit(message)` makes exactly 2 Git starts (`git add`, `git commit`) and returns the full commit ID that `git rev-parse HEAD` gives. Author and committer stay `t <t@t>`, also when a test changed the user in the repository's config.
    - The ID is read in this order: a detached `HEAD` file holds it; else the file of the branch that `HEAD` names; else that branch's line in `packed-refs`.
    - **Fallback**: when `.git` is not a folder, or none of these gives a full commit ID, `commit()` asks `git rev-parse HEAD`. This is the only case with a third Git start.
  - `results()` makes 0 Git starts when `.git` is a folder. When `.git` is a file, as in a linked worktree, it asks `git rev-parse --git-path`. The returned path is the same in both ways.
  - The names, arguments, return values, and error texts of both helpers stay as they are. No existing file in an `Oracle` changes, and every existing suite of every `Product` passes.
- Failure:
  - Git fails while a template is built -> the call throws the same `git <args> failed: <stderr>` error as before. The unfinished template is never copied; the next call builds a new one.
  - `git add` or `git commit` fails in `commit()` -> it throws the same error as before and returns no ID.
- Examples:
  - Given a test process that called `tempRepo()` once, when it calls `tempRepo()` again, then the second call makes 0 Git starts, and the new repository is on `main` with no commit.
  - Given two default gate repositories A and B in one process, when `gate-suites.mjs run calc P04` runs only in A, then `A.ran()` holds `tests/calc/sum.test.mjs` and `B.ran()` is empty.
  - Given the same A and B, when A commits a change to `.workflow/plans/calc/plan.md` and calls `cleanup()`, then B still has its 2 commits and a clean tree, and a third `gateRepo()` equals the first as it was when it was made (failure guard).
  - Given a temporary repository after `git pack-refs --all`, when `commit('feat: x')` returns, then its value equals `git rev-parse HEAD`.
  - Given a temporary repository with a detached `HEAD`, when `commit('feat: x')` returns, then its value equals `git rev-parse HEAD`, and the call made 2 Git starts.
  - Given a repository with a pre-commit hook that exits 1, when `commit('feat: x')` runs, then it throws an error that starts with `git -c user.name=t -c user.email=t@t commit` and HEAD is unchanged (failure).
  - Given a test file with a failing test that called `tempRepo()`, when its process has exited, then the template's folder no longer exists (failure).

### R226 - The Git-heavy scripts do the same work with fewer processes
- Data:
  - The scripts: `phase-record.mjs`, `mutation-round.mjs`, and `mutation-run.mjs` under `.github/skills/pull-work/scripts/`, and `queue.mjs` under `.github/skills/queue/scripts/`.
  - Git start: as in R225. **Node start**: the same for a `node` process.
- Rules:
  - **Same behavior**: for the same repository state and input, stdout, stderr, exit code, written files, index, refs, and commits are the same as before this requirement, in every stack, both layouts, and both `Harness`es. Only the number of Git and Node starts goes down.
  - **`phase-record.mjs`**: in one process, the results folder is asked from Git at most once for each working directory, slug, and `Phase`. An answer is never used for another working directory, slug, or `Phase`, and a failed answer is not kept.
  - **`queue.mjs`**:
    - The check that the folder is a Git repository with a local `main` makes 1 Git start when it passes. It runs once per `status`, `preview`, or `apply`.
    - `preview` and `apply` ask Git once for the checked-out branch. After `apply` commits, everything that the new commit can change is read again.
    - The matching files of one folder at one commit are read with at most 2 Git starts, however many files there are: one to list and one to read.
    - The check for uncommitted changes makes 2 Git starts when the working file's bytes are the same as the committed file. It starts a third one to read the committed text only when they differ, and then compares both with CRLF read as LF. It never uses `git status` or `git diff`.
  - **`mutation-round.mjs`**:
    - It runs the work of `mutation-run.mjs` in its own process. The add-on's gate script is then its only Node start for a gate run, and still runs as a process of its own (R126).
    - Restoring several paths to `HEAD` makes at most 3 Git starts for each group of paths that fits one command line: one to look the paths up, one to restore, and one to unstage. Restoring to the Card's `Round base` makes at most 2.
  - **`mutation-run.mjs`** stays a command with the same usage. It acts as a command whenever Node starts it as the main script, whatever path names it: relative, absolute, or through a symbolic link or Windows junction. When another script imports it, it prints nothing, starts no process, and sets no exit code.
  - **Fallbacks**: a shorter way that cannot give the answer is followed by the old calls, never by a new message or a guess. The limits above do not apply to a run that needs one. The cases are:

    | Shorter way | Falls back when | Then |
    |---|---|---|
    | one call for repository and `main` | it does not succeed | the two old checks decide between `not-a-git-repository`, `missing-main`, and `git-failed` |
    | one read of a folder's files | a file name holds a line feed, or the read fails | those files are read one by one; a file that cannot be read is left out, as before |
    | comparing by blob ID | the ID differs, or the repository does not use SHA-1 | the committed text is read and compared with CRLF read as LF |
    | restoring paths together | Git refuses the group | each path of the group is restored by itself, so one bad path never keeps another from being restored |
- Failure:
  - an unexpected error inside the in-process mutation run -> handled as the failed child process was: exit status 1, empty stdout, and the error's message on stderr. `mutation-round.mjs` still prints its own stop and ends its step in the same way. Only stack-trace lines and Node's version line can differ.
  - a mutation run that stops (exit 1 or 2) -> its lines and exit code reach the step once, and never go directly to the output or exit code of `mutation-round.mjs`.
- Examples:
  - Given a clean `main` with a valid `Feature Queue`, when `queue.mjs apply` adds a `Feature`, then its output has the same lines as before, the repository-and-`main` check made 1 Git start, and `git symbolic-ref` was started once.
  - Given `workflow/calc-p02` open with 12 Sessions and `main` checked out, when `queue.mjs status` runs, then no `git show` is started for a Session file, and the output is unchanged.
  - Given a committed `Feature Queue` with LF line ends and the same text with CRLF in the working tree, when `queue.mjs preview` runs, then it does not stop with `queue-uncommitted`.
  - Given a committed `Feature Queue` and one changed letter in the working tree, when `queue.mjs apply` runs, then it exits 3 with `queue: queue-uncommitted: commit or restore .workflow/feature-queue.json first.` and nothing changes (failure).
  - Given a repository with a `.workflow/` folder and only the branch `trunk`, when `queue.mjs status` runs, then it exits 3 with `queue: missing-main: /queue requires a local 'main' branch.` (failure).
  - Given an enabled mutation line, when `mutation-round.mjs open calc P04` runs, then the parent process of the add-on's gate script is the `mutation-round.mjs` process.
  - Given a fix round that changed 5 suites that `HEAD` holds and added 2 new ones, when the round is reverted, then the 5 equal `HEAD`, the 2 are gone, and at most 3 Git starts looked up, restored, or unstaged these 7 paths.
  - Given the same revert with one path that Git refuses, when it runs, then the other 6 paths are still restored or removed (failure).
  - Given `.github/skills/pull-work` is a Windows junction or a symbolic link and the gate script exits `1`, when `node .github/skills/pull-work/scripts/mutation-run.mjs calc P04` runs, then it prints `Mutation stopped: <cause>` and exits 1. An empty output with exit 0 violates R226 (failure).
  - Given only `mutation-run.mjs`, `mutation-contract.mjs`, `mutation-result-core.mjs`, and `gate-core.mjs` in one folder, when `mutation-run.mjs` runs there, then it works as before.

### R227 - This repository's full suite runs 26 test files at a time
- Data:
  - **Gate wall time**: the sum of the total times that the commands of one full suite run report (`# duration_ms` in Node's TAP output), in minutes with one decimal. The mutation step and the runs of a failing test by itself are not in it.
  - **Record**: one line in the phase file of the `Phase` that delivers this requirement: `Gate wall time: before <m>, <m>, <m> min (<PNN>, <PNN>, <PNN>); after <m> min`.
- Rules:
  - The `Gate` `suite` line of that `Phase`, and of every phase file written later for any `Product` of `Personal.Workflow`, has the option `--test-concurrency=26` before its first test path. The line stays splittable (R170), so each command of a split run has the option too.
  - The option is written only in this repository's `Gate` `suite` lines. No mutation setting, skill, agent, or script holds it, so other repositories are not affected.
  - A `Done when` that uses the runner prefix of such a line has the option too, because the prefix includes the line's options (R150, R170). It is never removed from a `Done when` or added to one by a separate step. A `Done when` that does not use the prefix, such as `git diff --check`, does not have it.
  - `gate-suites.mjs` is byte-identical before and after the `Phase`, and still runs sibling suites one after the other.
  - **Before**: the last 3 full suite runs on this machine that ended before the `Phase`'s own, oldest first, each with its `Phase`. They are read from the kept results; no extra full suite run is made to measure them.
  - **After**: the `Phase`'s own full suite run whose results stand at completion (R170). It has all of R225, R226, and R227 in it.
  - The line is in the `Phase`'s completion commit, and the Brief shows it.
  - The times have no pass mark. A slower run never fails or holds the `Phase`.
- Failure:
  - fewer than 3 earlier results, or results with no time -> the values that exist are recorded, or `before not measured - <cause>`. For the own run it is `after not measured - <cause>`. The `Phase` continues.
  - a test that fails only because more files run at the same time -> it is a failing test like any other (R201, R202).
- Examples:
  - Given kept results of P58, P59, and P60 that add up to 21.5, 21.9, and 25.7 minutes, when P61 completes with a run of 14.2 minutes, then its completion commit holds `Gate wall time: before 21.5, 21.9, 25.7 min (P58, P59, P60); after 14.2 min`.
  - Given a gate result with `unitSuites: ["tests/unit/total.test.mjs"]` and a `Gate` suite line that starts with `node --test --test-concurrency=26`, when the round's fix Card is written, then its `Done when` is `node --test --test-reporter=tap --test-concurrency=26 tests/unit/total.test.mjs`. The same command without `--test-concurrency=26` violates R150 (failure).
  - Given the own run takes 26.3 minutes, when P61 completes, then the line holds `after 26.3 min`, and P61 is `completed` (failure guard).
  - Given a clone with no kept results, when the `Phase` completes, then the line starts with `Gate wall time: before not measured - ` and the `Phase` is `completed` (failure).

## Quality Thresholds
- Clean handoff -> given a clean tree at its start, `git status --porcelain` is empty when brain-storm, behavior-spec, the `planner` agent, `/work-planner`, `/pull-work`, or `/retire-product` stops, except while `/work-planner`'s Phase Review Checkpoint waits with acceptance tests awaiting approval, or a `Card Check` that failed twice leaves such tests from an earlier run in place (R174), or while `/work-planner`, `/pull-work`, or `/retire-product` stops on an unresolved `main` merge conflict (R134), and except for paths that the mutation step leaves in place because its fix round did not change them (R126, R127). A nested Git repository left in place after a Card stop (R99) is also excepted.
- Checkpoint cost -> a Checkpoint where the Developer names no items (or chooses `approve` / `hold` at `Branch Landing`) costs exactly 1 Developer question.
- Redirect cost -> a planning-due `/pull-work` with a slug, or with one candidate, ends in 1 turn with 0 questions, 0 commits, and 0 subagent dispatches.
- No cold start on small work -> a `small`-lane Phase and a `standard`-lane one-line `main` fix are executed with 0 `junior-engineer` or `senior-engineer` dispatches.
- Context zone (observational, not a Gate) -> on a `standard`-lane Phase of up to 9 Slices, each `/work-planner` and `/pull-work` Conversation peaks at 130K context tokens or fewer, read from the Phase's Conversation Logs.
- Touchpoint-scoped sibling-spec read -> when sibling `.workflow/specs/*.md` files yield 0 touchpoint grep hits, `behavior-spec` opens 0 sibling spec files; when hits occur, it opens only the matching section(s) rather than full-reading all sibling specs.
- Clean-Plan closing overhead -> when a `Plan`'s final `Phase` completes with `## Carry-forward` empty, `/pull-work` sets `Next: done` in that Phase's completion commit with 0 extra `/work-planner` runs and 0 `Carry-forward` closing ceremony (distinct from R135's `Branch Landing` Checkpoint and post-squash ref-sync commit).
- Clean mutation pass -> a mutation step whose first gate run exits `0` makes 0 `mutation-reviewer` dispatches, 0 Developer questions about mutation, and adds at most 2 `Mutation` lines to the Brief, or at most 3 when the `Waiver File` holds `Waiver`s (R158).
- One full suite run per `Phase` -> without cancelled results (R170) or a failed run that names no failing test, a `Phase` runs its `suite` command exactly once, however many `Review` rounds and `Late Fix`es it has, and each test file in it runs at most once in that run (R170, R171).
- Bounded `Late Fix`es -> at most 3 `Late Fix` rounds per `Phase`, at most 1 run by itself per failing test and full suite run, and 0 Developer questions (R201, R202).
- Mutation score target -> 90.0% on changed lines after one fix round, shown with its verdict at every `Branch Landing` whose latest mutation step has a score; 0 `Phase`s stop because of it (R205, R207).
- No trip back to planning (observational, not a Gate) -> the first `Phase` built with R170's order makes 0 redirects to `/work-planner` because of mutation or a suite break in its own `Product`; its time is compared with `home-repo-workflow` P19 (2h 36m) and `workflow-core` P48 (3h 27m), with no pass mark.
- Flat per-Card test cost -> 0 `Done when` runs, Pre-Dispatch Checks, or post-Card checks run a whole `Oracle` or the `Gate`'s `suite` command; adding a test file to another Card or `Product` adds 0 test files to what a Card runs (R150, R169).
- Manageable `Phase` run (observational, not a Gate) -> on a `standard`-lane `Phase` of up to 9 Slices, less than 60 active minutes pass from the start of `/pull-work` to the `Branch Landing` question, summed over its Conversations and not counting time waiting for the Developer, read from the Conversation Logs (baseline: P34 113, P35 77).
- Bounded repair retry -> at most 1 retry of any kind per `Scope: fixture`, `Scope: regression`, or `Scope: call` Card per run, with 0 Developer questions (R147, R196).
- Zero idle peeks -> 0 tool calls about running background work between its start and its completion notice, read from Conversation Logs (R154; P26 baseline: 7 peeks).
- Zero repeated equivalent approvals -> a survivor matching a persisted `Waiver` causes 0 claims, 0 `mutation-reviewer` judgments, and 0 Developer questions in any later mutation run (R158).
- Compact fix Cards -> a mutation fix Card's target lines number at most the `survived` targets plus 1 per file with no-coverage survivors (R153; P26 baseline: 229 target lines, about 37 KB).
- No lost confirmations -> an `exit 1` on the rerun leaves every confirmed equivalent saved (R155, R158).
- Mutation engine runs only in the Gate -> 0 mutation-tool or gate-script runs by `junior-engineer` or `senior-engineer` (R153).
- Native logs stay off the context -> the gate script's stdout is 1 line; the full native log exists on disk at the result's `log` path after every run that reports one.
- Bounded mutation repair -> per mutation step at most 1 fix Card, 1 `mutation-reviewer` dispatch, 1 rerun, and 1 `phase-lead` dispatch; per `Late Fix` round at most 1 mutation run; 0 Developer questions (R128, R129, R203, R204).
- Zero manual branch or ref cleanup -> across an approved `Working Branch` lifecycle (single- or multi-`Product`, multi-`Conversation`, either `Harness`), 0 Git worktrees are created, 0 manual branch deletions are required after `Branch Landing`, and 0 manual `Tests locked` or `Reconciled` edits are required on `main`.
- No routine `Product` detours -> a `/behavior-spec` run into an existing `Product` asks 0 `Product` questions and prints exactly 1 `Placement:` line.
- Tag-scoped doc refresh -> each `Branch Landing` presentation opens 0 Markdown files without a matching tag line and makes at most 1 refresh commit.
- No everyday cost for `/retire-product` -> 0 other Workflow Core skill, agent, or `core/user-interaction.md` files instruct loading or running it.
- Read-only blast radius -> until `approve`, `/retire-product` leaves `git status --porcelain`, `HEAD`, and the local branch list unchanged.
- One parallel sweep -> each code `Phase`'s initial `Review` makes exactly 3 lens dispatches in one parallel batch, and 0 `phase-lead` dispatches when every lens returns `none`.
- Bounded autonomy -> at most 5 `Review` fix rounds and 3 `Late Fix` rounds per `Phase`, at most 2 fresh `senior-engineer` retries per Card per run, and at most 1 `phase-lead` dispatch per `Review` round, `senior` stop, or mutation step.
- Bounded `Card Check` -> per Checkpoint that presents Cards, 1 check, at most 1 fix pass, and at most 1 recheck per Card the Developer changes there; 0 `phase-lead` dispatches and 0 Developer questions outside the Checkpoint; each check or recheck gets at most 1 new dispatch after a failure, and planning stops only when a check fails twice (R174, R176).
- Fast `Card Check` (observational, not a Gate) -> a check that finds no fault adds 30 to 60 seconds to a plan, and never more than 60 seconds, from its dispatch to its report, read from Conversation Logs; a slower check is never cut off and still finishes.
- No spec-breaking Cards (observational, not a Gate) -> 0 `Review` fix Cards per `Phase` are caused by a Card that went against the spec, read from the `Review` findings (baseline: P34 S05, 2 extra fix rounds and 1 extra `Gate` pass).
- No courier bounce -> a contract-preserving `senior` snag, confirmed `Review` defect, or suite break is resolved with 0 Developer questions and 0 `/work-planner` redirects; only R145's three triggers, R201's stop reasons, an `Oracle` edit that R147 rejects, or a `Stall` stop.
- Zero weakened assertions -> every autonomous `Oracle` commit leaves every test title, assertion, and expected value at the previous `Tests locked` unchanged.
- Terse audit -> in a clean `Landing Audit`, the `Review`, `Fixes`, and `Oracle` parts are exactly 1 line each; every item is 1 line; 0 files are written.
- Contract-string precision -> `fixture-leak` reports 0 hits for literals in R148's exclusion classes.
- Spawn-free mutated suites -> after R168, 0 suites under `tests/unit/` import `node:child_process` for `landing-audit`, `oracle-edit`, or `review-scope`, and 0 test titles of their six suites are lost (pre-split baseline: 3 spawning suites).
- No lost checks in the move -> comparing the last commit before the move with the first commit on `main` after it, 0 scenario IDs are lost apart from tests that check only `locked-tests.json` (1 test at commit `307ed3a`: `[R35-16]`) (R184).
- Zero-token status -> a status run makes 0 model calls, 0 network calls, 0 file changes, and 0 commits (R185).
- Instant status (observational, not a Gate) -> on this repository (165 `main` commits to the largest `Plan`), a status run ends in 3 seconds or less on a normal dev machine.
- Cheap triage -> `/queue` full-reads 0 `Behavior Spec`s, and a proposal approved as shown costs 1 Developer question when at least one `Product` matches and each existing Entry that the text names fits only one (R188).
- Zero bookkeeping -> 0 writes to the `Feature Queue` are needed for a stage change, a `Relief` start, a resume, or the start of the next `Feature` (R186, R189, R190).
- Lint costs no tokens of its own -> the lint script and R200's script make 0 model calls and 0 network calls, and lint adds 0 agents, 0 extra lens dispatches, and 0 Developer questions outside a Checkpoint (R193-R200).
- Fast focused check (observational, not a `Gate`) -> one focused check of a Card with up to 10 code files ends in 5 seconds or less on a normal dev machine (baseline: all 575 code files of this repository take 2.7 seconds to lint and 2.4 seconds to format-check).
- No whole-repository lint -> 0 lint script runs cover a path outside the `Files` and `Acceptance tests` of the Cards at hand (R193-R196).
- Locked tests stay as they are -> 0 locked test files are changed only for lint or format (R196).
- No forced cleanup in a fix -> autonomous fix Cards hold 0 `Old lint fixes` lines, and 0 engineer stops on them come from an error that stands at `HEAD` (R193, R195; P49 baseline: 29 old lint fixes on `Review` fix Cards).
- Live proof of the guard -> before the `Phase` that delivers R211 is `completed`, 1 live check in each `Harness` with the real agents shows a `sleep` or `Start-Sleep` call denied for `senior-engineer` and for `junior-engineer`, and the same call allowed for the main session. The Brief prints both results. No test suite runs the live check, and no tracked file holds it (R211).
- Smaller `Phase` runs (observational, not a Gate) -> the next normal `Phase` is compared with P49 by active time (6 h 31 min), Cards (17 grew to 42), test runs outside a `Done when` (at most 90 minutes), waiting and copy commands by `senior-engineer` (14), and the number of `Late Fix`es, with no pass mark (R193, R195, R208-R211).
- Records cost no context -> 0 skills or agents read `.workflow/product-map.json` or `.workflow/slow-tests.json` directly, and each program call prints only the asked paths or matching entries (R212, R217).
- No edits across `Product`s -> 0 sibling copies outside the `Review` diff are changed in a file that only another `Product` owns, and every such copy has 1 line in the `Landing Audit` (R145, R149).
- No round for a rejected claim -> 0 `Review` rounds and 0 gate script runs start because of a rejected equivalence claim (R204).
- No lost IDs in a move -> comparing the last commit before a move Card with the commit that completes it, 0 `Scenario` IDs and 0 expected results are lost or changed (R218, R220).
- Shorter full suite (observational, not a `Gate`) -> after R218 and `skill-review` R219, the full suite takes a little more than 12 minutes on the machine that took 21.0 minutes for P21. This is an estimate with no pass mark.
- Better than P20 and P21 (observational, not a `Gate`) -> a later normal `Phase` is compared with P20 (4 `Review` rounds, 6 Cards that grew to 23, 2 returns to `/work-planner`) and P21 (21.1 minutes of full suite) by `Gate` time, `Review` rounds, and interruptions, with no pass mark.
- No repeated setup in tests -> in one test process, every `tempRepo()` call after the first and every default `gateRepo()` call after the first makes 0 Git starts; `commit()` makes 2 and `results()` 0 in a normal repository (R225).
- Zero locked edits -> 0 files that an `Oracle` held before the `Phase` of R225-R227 are changed by it; new test files are allowed (R225-R227).
- Shorter `Gate` (observational, not a `Gate`) -> the expected drop in Gate wall time is about 2.8 to 3.7 minutes from R225, 1.5 to 3.0 from R226, and 1.0 to 2.0 from R227, with no pass mark.

## External Constraints
- Session and Glossary formats - owner: brain-storm.
- Plan and phase formats - owner: work-planner.
- Commit Message Rules - owner: conventional-commit skill.
- The workflow runs in a git repository; commits are the handoff between stages and between Conversations - Preflight and Commits of both commands.
- The Workflow Core is copied into target repositories without `AGENTS.md` and must not depend on it - session constraint; `onboard-project` and `agents-md` may name it per R22 but still run without it.
- No user steps beyond existing Checkpoints (`Setup-Card Approval`, `Phase Review`, `Revise` `ADR candidate`, and `Branch Landing`) - session constraint; the `/work-planner` -> `/pull-work` hand-off is a command, not a Checkpoint. Exception settled by `context-2026-12-06-0922.md`: R17's Plan-time mutation question. Exceptions settled by `context-2026-12-08-1611.md`: R138's new-`Product` stop and R141's blast-radius approval; `/retire-product` also presents `Branch Landing` (R143).
- Plain Git branches only (zero Git worktrees), with full parity across `Claude Code` and `Copilot CLI` in Home and copy layouts - `context-2026-12-07-2004.md`.
- The `Working Branch` changes (R133-R137) leave `guard-locked-tests.mjs` and `reconcile-check.mjs` untouched; ref-sync on `main` keeps commit refs valid after squash-merge - `context-2026-12-07-2004.md`.
- Branch trust boundary: never auto-stash, force-push, switch on a dirty tree, auto-resolve merge conflicts, or squash-merge/delete a `Working Branch` without explicit `Developer` approval at `Branch Landing` - `context-2026-12-07-2004.md`.
- `Working Branch` changes (R133-R137) leave `Language Add-ons` (`home-repo-workflow`) untouched - `context-2026-12-07-2004.md`.
- `Tracked Doc`s are found only by grepping their tag line; `.workflow/` holds no doc lists - `context-2026-12-08-1611.md`.
- `.workflow/sessions/` is never edited; retirement leaves no tombstones or provenance notes - `context-2026-12-08-1611.md`.
- Trust boundary: `/behavior-spec` never overrules the Developer's final call on a new `Product`; `/retire-product` edits nothing before approval and never unlocks untouched sibling `Oracle`s; a doc refresh that touches any non-doc file runs the full suite again - `context-2026-12-08-1611.md`.
- `Tracked Doc` tag syntax is a CommonMark HTML comment - CommonMark.
- The `Mutation Contract` fits StrykerJS, Stryker.NET, and `cargo-mutants` (Rust), with one `survived` status allowed when a tool does not split coverage - `context-2026-12-06-0922.md`; `diff` and the unit-suite list are required, and Gremlins (Go) fit is unverified and unclaimed - `context-2026-12-12-2048.md`.
- The limits on fix rounds and retries live only in Workflow Core with no per-repo override, and `Waiver`s have no limit - `context-2026-12-06-0922.md`, `context-2026-12-26-2225.md`.
- Tool-blind `Waiver`s: keyed on file, mutator, source line text, and `diff`, never on tool-specific IDs; worker ceilings, guardrail text, and unit-suite lists come from the add-on - `context-2026-12-12-2048.md`.
- Trust boundary: `/pull-work` never edits the `Mutation Config`, tool configs, or production files at the `Gate`; no agent edits the `Waiver File` - `context-2026-12-12-2048.md` (R127), `context-2026-12-13-0125.md`.
- The other three Stryker add-ons (`stryker-dotnet`, `stryker-javascript`, `stryker-typescript`) are not upgraded; their `Gate` stops on a missing `diff` - `context-2026-12-12-2048.md`.
- Sequence: R150-R161 and R164 land after Track A and before Tracks B and C, with no parallel worktree - `context-2026-12-12-2048.md`.
- Sequence: R147, R150, and R169-R173 are the next `workflow-core` work, also before Tracks B and C - `context-2026-12-16-2045.md`.
- Sequence: R174-R176 and R178 are planned together with R172, before Tracks B and C - `context-2026-12-16-2126.md`.
- Trust boundary: `Card Check` only reads; it changes no file and runs no acceptance case. Only the Developer decides a spec change or a disputed fault, and `Phase Review` still presents every Card for approval - `context-2026-12-16-2126.md`, `context-2026-12-17-1810.md`.
- No quality or security control is lowered to save time: the locked `Oracle`, independent verification after each Card, Card checks, one mutation step per `Phase`, three `Review Lens`es, `Phase Lead`, and every suite before landing stay; no existing test is removed or merged for speed, and a move to a locked unit test keeps its `Scenario` ID and expected result (R218, R220) - `context-2026-12-16-2045.md`, `context-2026-12-26-2225.md`, `context-2026-12-28-2140.md`.
- Trust: nothing lands with a failing test, and an agent never changes an expected result that the Developer approved - `context-2026-12-26-2225.md`, `context-2026-12-28-2140.md`.
- Accepted risk: a `Late Fix` can break a test that is not rerun, and the break reaches `main` until the next full suite run. No extra full suite run is added to prevent it - `context-2026-12-26-2225.md`.
- R122, R127-R129, R137, R146, R155, R158, R170, and R201-R207 are one `Phase` (the `Relief` `late-phase-checks-g51p5`), and the mutation `Language Add-on`s do not change in it. When the work does not fit, R206 is cut first; R170 and R201 stay - `context-2026-12-26-2225.md`.
- Out of scope for that `Phase`: repairs to another `Product`'s test setup, spec gaps, wrong locked tests, and every change to the tests' own design, `Card` slicing, and `Card Check` - `context-2026-12-26-2225.md`.
- `--test-reporter=tap` and TAP output - Node.js `node:test`.
- Zero runtime dependencies in Workflow Core `.mjs` files and every file copied to a Home Repo - `context-2026-12-06-0922.md`.
- Trust boundary: gate scripts resolve only from trusted add-on roots by logical name and run without a shell; `fix` Cards edit only unit suites; `Mutation Reviewer` is read-only - `context-2026-12-06-0922.md`.
- `Stack:` statement format - owner: home-repo-workflow R38 and `agents-md`.
- Native mutation reports and logs - owner: each mutation tool; Workflow Core reads only the gate result.
- Full parity across Copilot CLI and Claude Code in the copy and Home layouts (`WORKFLOW_HOME`) - `context-2026-11-29-1756.md`, `context-2026-12-02-2019.md`.
- Only existing model tiers (Strongest, Mid, Cheap) - `context-2026-11-29-1756.md`.
- Zero manual edits on in-flight Plans (`plan.md` and completed `phase-NN.md` files) and prior `Sessions` - `context-2026-11-29-1756.md`, `context-2026-12-02-2019.md`.
- `behavior-spec` stays read-only on `Sessions` and never reads `.workflow/plans/` - `context-2026-12-02-2019.md`.
- `behavior-spec`, `brain-storm`, and other `Products`' `Plans` never edit this `Product`'s `plan.md` - `context-2026-12-02-2019.md`.
- Multi-product `amend` `Sessions` stay compatible with `workflow-check`'s existing `Requirement` and `Builds on:` syntax - `context-2026-12-02-2019.md` and `workflow-check` R2/R3.
- Copilot CLI uses its built-in `code-review` agent while Claude Code uses Workflow Core's `core/agents/code-review.agent.md` - `home-repo-workflow-spec.md` R43.
- Step 1 review probes run outside the locked `Oracle` and are deleted before any commit so `Tests locked` stays intact - `context-2026-12-02-2019.md`.
- The Update Script mirrors installed files, deleting ones the source no longer ships - home-repo-workflow R36.
- Language Add-on internals (tool setup, Run Completeness rules, `Mutation Config` writes, `exit 1` repairs, trace scripts) are out of scope here; only the `Mutation Contract` they implement is specified - session scope; the add-ons belong to home-repo-workflow R45, R130-R132.
- Track A changes (R99, R122, R137, R145-R149) leave `home-repo-workflow` and every `Language Add-on` untouched, keep upfront `Phase Review`, and add no Checkpoint - `context-2026-12-11-0735.md`.
- Trust boundary: `junior-engineer` and `senior-engineer` never edit locked `Oracle` paths; autonomous `Oracle` edits run only through `test-author` in an `Oracle`-only window and pass read-only `test-reviewer` before the lock moves - `context-2026-12-11-0735.md`.
- The `Landing Audit` writes no `.workflow/` file; prior Sessions and completed `phase-NN.md` files are never edited - `context-2026-12-11-0735.md`.
- Diff ranges `main..HEAD`, `main...HEAD`, and `<pre-fix>..HEAD` follow Git's revision-range semantics - Git.
- R168 is a one-time catch-up limited to three `workflow-core` scripts and their suites; it touches no `Language Add-on` and does not change which unit suites StrykerJS runs - `context-2026-12-13-2115.md`, home-repo-workflow R131.
- StrykerJS's TAP runner starts a separate `node` process for every unit suite on every mutant - StrykerJS.
- The source folder is `core/`, and the Workflow source definition and the `core/` layout belong to home-repo-workflow R179 - `context-2026-12-19-2005.md`.
- The move edits the header lines of the `workflow-check` and `workflow-core` `plan.md`; this is the one exception to zero manual edits on in-flight Plans and to other `Products` never editing this `Product`'s `plan.md` - `context-2026-12-19-2005.md` (R184).
- The `Feature Queue` is additive: `/queue` changes no `plan.md` or `*-spec.md` body format, no `skill-review`, `workflow-check`, or `onboard-project` behavior, and no `Branch Landing` step - `context-2026-12-19-2243.md`.
- Trust boundary: status never writes or commits; only an approved `/queue` change does. The `/queue` approval is one more exception to no user steps beyond existing Checkpoints, and it is not a Checkpoint - `context-2026-12-19-2243.md` (R191).
- `Workflow Core` stays stack-neutral: lint rules, tools, file types, and format settings belong to the `Language Add-on`, which `home-repo-workflow` R192 specifies; only `node-esm` has a lint add-on in v1 - `context-2026-12-22-1957.md`.
- Trust boundary: a script, not agent goodwill, stops an engineer from passing by silencing a rule; the lint script resolves only from the trusted add-on roots and runs without a shell - `context-2026-12-22-1957.md`, R126.
- No whole-repository lint per Card, no warning-only rules, no one-time cleanup or reformat, no new review agent, and no lint report beyond R200's lines and R208's count on the Card - `context-2026-12-22-1957.md`, `context-2026-12-27-1256.md`.
- Sequence: `home-repo-workflow` R131, R132, and R192 build on R193's lint script call and lint result - `context-2026-12-22-1957.md`.
- Hook input inside a subagent, which R211 relies on - Anthropic and GitHub. Probed on 2026-12-27 on Claude Code and Copilot CLI 1.0.129, with the real engineer agents in a Home layout session:
  - Both `Harness`es run the `PreToolUse` hook for a subagent's tool calls and obey its denial. The subagent sees the reason.
  - For a shell call, both send `tool_name` `Bash` and the command text in `tool_input.command`, also when Copilot CLI runs the command in PowerShell.
  - Inside an engineer, both send `agent_type` with exactly `senior-engineer` or `junior-engineer`, beside an `agent_id`. The main session's calls have neither key.
- The locked tests of R211 use exactly these input keys - `context-2026-12-27-1256.md`.
- Accepted risk: a `Harness` update that renames or drops the agent name turns R211 off without a message. The locked-path guard and R209's written rule still hold, and the live check can be repeated after a large update - `context-2026-12-27-1256.md`.
- Accepted risk: a break outside the `Done when` tests is found only by the full suite at the end of the `Phase` - `context-2026-12-27-1256.md`.
- R193, R195, and R208-R211 are one `Phase` of at most 4 Cards (the `Relief` `scoped-card-checks-38dqr`). When the work does not fit, R208 is cut first - `context-2026-12-27-1256.md`.
- Out of scope for that `Phase`: planned `build` Cards, cleanup Cards, old lint errors on mutation fix Cards and on retries of planned Cards, the lint rules for locked tests, a hook that blocks wide test runs, `Phase Lead`'s scope, and every change to `home-repo-workflow` - `context-2026-12-27-1256.md`.
- Sequence: R145, R147, R149, R204, and R212 come first, then R213-R217 and R220, then R218 and `skill-review` R219, in `Phase`s of 3 to 5 Cards - `context-2026-12-28-2140.md`.
- Which unit suites the mutation run uses, locked ones included, belongs to `home-repo-workflow` R131. `Workflow Core` only keeps mutation fix Cards away from locked ones (R128) - `context-2026-12-28-2140.md`.
- `Workflow Core` stays stack-neutral: a file type that R214's program cannot read never stops a run - `context-2026-12-28-2140.md`.
- Out of scope: the other 284 slow test files that the Session counted, which are a later `Feature`, and every item that the incubation `lean-verification-and-module-cards.md` lists as Rejected / Deferred - `context-2026-12-28-2140.md`.
- Accepted risk: no `Review Lens` reads the fix of a defect that the mutation step found - `context-2026-12-28-2140.md` (R204).
- R225-R227 are one `Phase` (the `Relief` `cut-suite-and-git-spawn-overhead-r2pwh`) with one requirement per Card - `context-2026-12-30-2151.md`.
- How the work is made shorter is settled and not reopened: a template copied per test process, the named calls merged or batched, `mutation-run.mjs` run in-process, and 26 test files at a time - `context-2026-12-30-2151.md`.
- The existing files under `core/tools/workflow-core/tests/`, `tests/skill-review/`, and `tests/home-repo-workflow/` stay unchanged in that `Phase`; the shared test helpers lie outside every `Oracle` and stay in `suite.workflow.json` (R206) - `context-2026-12-30-2151.md`.
- `mutation-run.mjs`, `mutation-contract.mjs`, `mutation-result-core.mjs`, and `gate-core.mjs` are copied without any other file by the test `[R130-11]`, so none of them imports a file outside these four, apart from Node built-ins - `context-2026-12-30-2151.md`.
- Out of scope for that `Phase`: running sibling suites at the same time, every `SKILL.md` and agent, and `public-functions.mjs` - `context-2026-12-30-2151.md`.

## Product Interfaces
- `/brain-storm <idea>`, `/behavior-spec [<slug>]`, `/work-planner [<slug>] [bug: <description>]`, and `/pull-work [<slug>]` (a `bug:` argument is redirected, R93): the commands the Developer runs; behavior as specified above.
- The `planner`, `junior-engineer`, `senior-engineer`, `code-review`, `mutation-reviewer`, `phase-lead`, and `card-reviewer` agents: dispatchable by name in both Harnesses and layouts (with Copilot CLI using its built-in `code-review` per `home-repo-workflow-spec.md` R43).
- `Mutation Config` (`mutation.workflow.json`): the file format in R126, including the `waiverCap` key, which has no effect, written by mutation add-ons and by `/work-planner` (`none` only).
- `Mutation Contract`: the add-on folder shape (including the optional `## Fix-round guardrails` section, R156), gate-script invocation, exit codes, and gate result (required `diff` and `unitSuites`, R161; optional `killedLines`, R205) in R126, implemented by every mutation Language Add-on.
- `Waiver File` (`.workflow/mutation-waivers.json`): the committed format in R157-R159, written only by `/pull-work`'s mutation step and shape-checked by `workflow-check` (R165).
- Shared-file list (`suite.workflow.json`): the committed file format in R206, written by the Developer or by a planned Card.
- `/retire-product <slug> [into <target>[, <target>...]]`: the on-demand command in R141-R143.
- `Tracked Doc` tag line (`<!-- tracked-doc: <slug>[, <slug>...] -->`): the format in R139, written by every `Product`'s Cards and read by R140's refresh and R141's Keep rows.
- `/queue [<text>]`: status with no argument, triage with text (R185, R188).
- `queue.mjs status`, `queue.mjs preview`, and `queue.mjs apply` under `.github/skills/queue/scripts/`: the status output, exit codes, and change format in R185-R191.
- `Feature Queue` (`.workflow/feature-queue.json`): the committed file format in R186, written only by `queue.mjs apply`.
- `Lint Config` (`lint.workflow.json`): the committed file format in R193, written by a lint add-on's setup.
- Lint script (`scripts/lint-check.mjs` of a lint add-on): the add-on folder shape, operations, exit codes, and lint result in R193, implemented by every lint `Language Add-on`.
- `Product Map` (`.workflow/product-map.json`): the committed file format in R212.
- `product-map.mjs owner <path>...` under `.github/skills/work-planner/scripts/`: the output and exit codes in R212.
- `Slow Test List` (`.workflow/slow-tests.json`): the committed file format in R217.
- `slow-tests.mjs list` under `.github/skills/work-planner/scripts/`: the options, output, and exit codes in R217.
- `mutation-round.mjs` and `mutation-run.mjs` under `.github/skills/pull-work/scripts/`: the commands of the mutation step, with the usage, output, and exit codes in R126-R129, R203-R205, and R226.
- Shared test helpers (`tempRepo()` in `core/tools/workflow-core/support/harness.mjs` and `gateRepo()` in `core/tools/workflow-core/support/gate-repo.mjs`): the functions that the suites of `workflow-core`, `home-repo-workflow`, and `skill-review` import, as specified in R225.

## Left To Planning
- How skills refer to the user-interaction rules file.
- How the plan records its reconcile point, and how the spec comparison runs.
- How Known Failures reach the traceability command.
- How resolution scans the trusted roots and reads the `Mutation stack` line (R126), and which commit `/pull-work` passes as `--since`, within R126's rule.
- The `mutation-reviewer` instruction text, model pins within the Mid tier at medium reasoning effort, and how fix-round state (claims, confirmed equivalents, the first run's result) is carried between the steps of the round.
- Exact wording of R17's question and of the fix Card's target and critique lines.
- Whether a gate-script run gets a time limit.
- How acceptance tests observe skill and agent text (R16's stable markers; the companion spec's R18 shows the reword-tolerance standard).
- Card kinds used for reconcile and defect-fix work.
- Commit subject wording within the Message Rules, beyond the subjects pinned above.
- Whether the shared Preflight scripts stay under `pull-work/scripts/` or move to a shared folder, as long as both commands resolve them in both layouts (home-repo-workflow R42).
- How the shared argument parser learns which command invoked it.
- Where on a Card the diagnosis is recorded and how a setup Card is tightened.
- The `junior-engineer` and `senior-engineer` instruction text, Copilot model lists, and effort values within their tiers.
- How the Card revert (`card-check.mjs --revert`) tells its caller which nested Git repositories it left in place (R99): its output lines and exit code.
- Exact markdown line syntax of `## Carry-forward` hold bullets beyond the logical fields and heading required by R119 and R120.
- How `plan-check` detects a present `## Carry-forward` section and how Preflight routing parses `carry-forward` and `carry-forward PNN`.
- Where Step 1 temporary review probes are placed outside the `Oracle` and how cleanup is ensured if a probe fails.
- How `brain-storm` and `behavior-spec` execute the touchpoint-scoped sibling-spec grep and how `work-planner` extracts later-phase persisted-shape references during its forward peek.
- Whether `Working Branch` detection, `main` sync, modified-`Product` detection, and ref-sync live in `route.mjs`, a new helper script under `core/skills/pull-work/scripts/`, or skill instructions.
- Exact SHA length (7-char short vs 40-char full) written to `Tests locked` and `Reconciled` during ref-sync, within `guard-locked-tests.mjs` and `reconcile-check.mjs`'s 7–40 hex pattern.
- Exact merge commit message when `main` merges cleanly into a `Working Branch` (squashed away at `Branch Landing`), provided it passes repository commit hooks.
- Exact wording of `Branch Landing`'s summary lines beyond the required fields and `approve` / `hold` choices.
- How quoted strings, scenario IDs, and references are found in a non-JavaScript suite or support file for R141's target-rule check and R142's reference rewrite, and where a moved support file's new path sits relative to the suites that reference it.
- How `/pull-work` judges a section stale and rewrites it (agent instruction or script), within R140's rules.
- How `/retire-product` computes its default Move / Drop sort and touchpoint counts, and where its scripts live in both layouts.
- Whether `guard-locked-tests.mjs` changes, provided R142's lock scope holds.
- How the untouched-sibling result at the synced `main` commit is obtained without worktrees or stashing, leaving the working tree clean.
- How each `Product`'s acceptance suite command is found for R143 (`Language Add-on` harness or `Plan`).
- Exact wording of the new-`Product` stop and the blast-radius plan beyond the required lines.
- How R29–R34 are sliced and sequenced across phases and Cards.
- `Review Lens` prompt text within R122's focus lists and line format, and `phase-lead` instruction text and model pins within the Strongest tier.
- Exact `phase-lead` output syntax for merged findings, drops, fix Cards, outcomes, and triggers, as long as it gives R16 stable markers.
- How the fix-round count and `<pre-fix>` ref persist across Conversations (R146), and how `Landing Audit` facts reach a later Conversation's `Branch Landing` (R149), without a new `.workflow/` file for the audit.
- Card `Kind`/`Scope` and scenario numbering for additive regression cases, as long as `Traceability` checks each one (R147).
- Whether `fixture-leak`'s exclusions are regular expressions or a tokenizer, within R148's classes.
- How `test-reviewer`'s regression checks are worded and how it runs the new case against the code before the fix.
- How a scoped `Done when` is built from the phase `Gate` suite line for each test runner, and how it selects scenario IDs (R150), and how a `diff` holding backticks or line breaks is quoted exactly on one Card line (R153).
- How `/pull-work` finds the `fix` Card commits since the previous full suite run (R151).
- Engineer instruction wording around R152's and R153's markers, and how an engineer estimates a suite's expected length.
- Where the mutation step keeps the step's `Waiver` changes until the round's commit (R158), and how the guard hook recognizes the `Waiver File` path (R157).
- How `/pull-work` remembers across Conversations which steps of R170's order have ended, on which commit the results stand, which tests broke, and the counts of R207; how it recognizes a `Late Fix` commit; and how it decides that one run covers another `Product`'s `suite` command (R170, R201, R207).
- Whether the code and commit lines of the old deferred suite run are removed or left unused, and how a `Late Fix` is marked on its Card (R170, R201).
- How a rejected test case is taken back, and who does it (R128).
- How the changed lines are read from Git and matched with survivors and kills (R205).
- The name of the script that reads `suite.workflow.json` (R206).
- The suite-line check script's name, location, and how `/pull-work` gets the reason it prints, the full list of Node options that take a value, and the rewrite of the `PHASE-FORMAT.md` example lines (`npx mocha --reporter tap`) into the splittable form (R170).
- Where the suite results are kept, and how they tell the active `Product`'s tests from a sibling's (R171).
- How `/work-planner` finds conflicting locked tests and sibling rules (search terms, `repo-scout`, or a script), and whether a script checks the `Planning sweeps` lines (R172).
- The `card-reviewer` instruction text and model pins within the Mid tier; how it finds the spec rules that govern a Card; and whether one check runs as one dispatch or as parallel dispatches merged into one report (R174).
- How `/work-planner` knows that a Card, the spec, or a file a Card names changed since the last check, also in a later Conversation, and whether a script checks the report's quotes and the `Card Check` line (R174, R178).
- How `/work-planner` tells a clear fault from a disputed one beyond R176's definitions, and how `card-reviewer` reads a large `edit` file (R174, R176).
- How the two `test-author` writing rules reach its instructions in both Harnesses, and how the trigger coverage of a confirmed finding reaches `phase-lead`'s instructions (R145, R147).
- The split Card's `Kind` and `Tier`, the new logic file's name and location, and how Plan mode orders dependent Cards behind it (R164).
- Whether the phase `Gate` `suite` line already matches `tests/cli/` or gains a path for it; how R168 is sliced (one Card per script or one Card); which functions move into each `<name>-core.mjs` and how the shell passes I/O results to them; and how the R168 check finds shell-path references (R168).
- How the three path rules share one Workflow source check, and where it lives (R183).
- How locked suites are unlocked, changed to `core/` paths, and locked again, and how the `Tests locked` reference of both `Plan`s moves with them (R184).
- How the removed and kept tests are compared before and after the move, and in what order the files, tests, and docs are changed on the `Working Branch` (R184).
- How status finds which Entry was current when a Session was committed, and that a `Product` landed earlier: from Git history, or from bookkeeping keys that `apply` writes when it removes a done Entry. Those keys' names and shape are free; R186's results must also hold when no write happened in between (R186, R190).
- Which existing scripts the status script reuses for R20, R93, and R135 facts, and the exact wording of `<detail>` texts beyond the pinned examples (R185-R191).
- Which number the `Phase` of a `Relief` or of a defect gets when later `Phase` rows are already planned, and how `/work-planner` learns that a `Relief` is active (R21, R190).
- How `mutation-round.mjs` recognizes a committed `Feature Queue` change (R128).
- Which command makes the random ending: a script of the `queue` skill or a one-line `node` command in its text, within R188's rules. `queue.mjs preview` and `queue.mjs apply` stay as they are.
- The name and location of the script that runs the focused check, how it joins a `Done when`, and how it learns which engineer gets the Card (R193, R197).
- How the `Review` diff leaves out formatting commits, and how a formatting commit is recognized later (R194).
- The cleanup Card's `Kind` and title, within R195: it is presented at `Phase Review`, and `/pull-work` builds it (R195).
- How `Patterns` and `Decisions` lines that name a line number stay useful after a file is formatted or cleaned up (R194, R195).
- Where unplanned `Lint Exception`s and the counts of R200 are kept so that a later Conversation can read them, without a new `.workflow/` file (R198, R200).
- Engineer, `test-author`, `code-review`, and `phase-lead` instruction wording for R193-R198, as long as it gives R16 stable markers.
- Whether the comparison with `HEAD` reuses the count that locked tests use (R196), and how the focused check reads the `Pre-fix:` line (R193).
- Which script counts and writes R208's line, and its place on the Card.
- How the guard hook finds quotes, here-documents, and command starts, within R211's rules, and whether the denial lives in `guard-locked-tests.mjs` or in a file that it loads.
- How the live check of R211 is started before the `Phase` lands, given that a Home layout session loads the installed guard and not the one on the `Working Branch`.
- The wording around the `- **Test scope:**` marker and of R210's marker, within their rules.
- The commands that write the `Product Map` and the `Slow Test List`, and how the program drafts a first map (R212, R217).
- How the slow-test program finds the file of a passing case, since TAP results name a file only for failing ones, and how `--for` finds the test files that name a source file (R217).
- How the slow-test program finds the last `completed` Card that moved cases of a file, and matches a case of the run to its `Scenario` ID (R217).
- How a Card shows the kind of each `Scenario` and tells acceptance files from locked unit suites, as long as the locked-tests guard and `done-when.mjs` cover both (R213).
- How a locked unit case loads a module that does not exist yet, and whether a module Card still lists an unlocked unit suite (R213).
- The name and location of the program of R214, and how it reads dynamic imports.
- How `/work-planner` judges that a module has two jobs, within R215's definition.
- How `oracle-edit.mjs check` tells a changed assertion line from another locked line, how it checks a changed call, and how the one retry is counted across Conversations (R147).
- The path of the new unit suite that a mutation fix Card may create, within R128's rule.
- The exact `phase-lead` output line for a follow-up and for a changed call (R145, R147).
- The `Kind` of a Card that moves tests, how the old and new cases are compared, and how the 40 files are grouped into Cards and `Phase`s (R218, R220).
- How the committed test files of a copied gate repository find their own run log, and how a template folder is copied and named (R225).
- How the restore of several paths is gathered, given that the locked in-memory repository of the mutation tests offers only `resetPath` and `restorePath` for one path (R226).
- How `mutation-run.mjs` finds out that it is the main script, within R226's rule for links and junctions.
- How `/pull-work` learns to write the Gate wall time without a change to its `SKILL.md`, and where in the phase file the line stands (R227).

## Assumptions
- R145: a copy in a file with several owners is fixed when the active `Product` is one of them - the active `Product` runs that file, so leaving the copy would leave its own defect.
- R145: a copy that a lens reports outside the round's diff follows the same rule as one that the sweep finds - otherwise the lens would bring back the edits in other `Product`s that the session stops. A defect inside the diff is always fixed, because the `Phase` itself wrote or changed it.
- R145: with an invalid map, every sibling copy becomes a follow-up with `owner: unknown` - a follow-up can be fixed later, and an edit in another `Product` is what the session wants to prevent.
- R204: one pass per mutation step with no limit on the number of fixes - the mutation step already has one fix round and one `phase-lead` dispatch, and leaving out a known break of the spec would land it.
- R204, R149: the audit line of such a fix ends with `, no Review` - the session accepts that risk, and the Developer sees at `Branch Landing` where it applies.
- R147: one retry per Card and run covers every kind of miss, tag, lint, and format included - the session allows "one retry" and rejects a second one, because a second failure points to the Card or the spec.
- R147: a draft that changes a locked assertion line gets no retry, and one that changes another locked line does - "a changed expected result always stops", while a touched import or helper line changes no expected result.
- R147: a call never shares a line with an assertion in a locked unit test - the existing check for changed assertion lines then also protects changed calls on every stack, with no parser.
- R212: the longest path decides the owner - a `Product` can own a folder inside another `Product`'s folder without a list of every other file.
- R212: a fold gives the outgoing `Product`'s paths to every resting target - it is R141's rule for `Tracked Doc` tags, and `/work-planner` can remove an extra owner later.
- R213: in the `small` lane the session that plans writes the locked unit tests too, and a committed one counts as locked - R196 already treats acceptance tests there in this way.
- R213: compiled stacks get a `setup` Card that creates the listed functions - one missing function would otherwise stop the test run of every parallel module Card.
- R213: in `Personal.Workflow`, locked unit suites lie in `unit/` inside each `Oracle` folder - the folders are already locked, and one rule tells `home-repo-workflow` R131 where to find them.
- R214: the program reads `.mjs` files only and names every other file as not checked - `node-esm` is the stack the session counted, `Card Check` judges the other stacks by reading, and no `Language Add-on` has to change.
- R214: hits after the build go only to the Brief - a `Review` round for each extra public function would cost more than the next planned Card on that module.
- R215: the session's cleanup Card that splits a module is called a split Card here - in this spec a cleanup Card only fixes old lint errors (R195), and R164 already has a split Card that changes no behavior.
- R215: a split is a `setup` Card - it is built before the tests are written, so the locked unit tests are written against the narrow modules.
- R216: a command shell does not count as a module - R164 gives nearly every command its own shell, so every `Phase` would otherwise need a `Walking Skeleton`.
- R216: the last Card that makes a `Scenario` pass owns it - it is the session's own proposal, and the `Done when` of an earlier Card could never pass.
- R217: slow means one case of 3.0 seconds or more - this limit gives exactly the session's counts on the P21 results: 196, 83, and 65 files. `workflow-check` has 1 more, so the first list holds 345 and not 344.
- R217, R218: files are ordered by the sum of their case times - on the P21 results the top 40 and top 20 by this order hold about half of each `Product`'s test time, which fits the session's estimate of a little more than 12 minutes. The order by longest case gives about 13.
- R217: an entry keeps its `seconds` and its state in later runs - times change with the load of the machine, and a new diff in every `Phase` would change no decision.
- R217: the approved move Card is the only record of the cases that stay, and the list gets no new field - the Card already names them for each file, and a second record could differ from it. When `/retire-product` drops that Card with its `Plan`, a slow case of a kept file sets the file to `waiting` once more.
- R217: a file goes back to `moved` only when all its cases are approved to stay, not only the slow ones - a case near 3.0 seconds would otherwise switch the state from run to run.
- R217: files that were set to `waiting` wrongly recover in the next fill, not by a hand edit or a Card - the committed Cards already hold the approval, so asking again would change no decision.
- R217: only acceptance test files inside an `Oracle` are listed - the P21 results hold 2 slow files outside every `Oracle`, and the session did not count them.
- R218: the set of 40 is fixed by the first committed list - a new slow file would otherwise move the target.
- R220: a `Relief` `Phase` and the `small` lane get no move Card - both exist to stay small.
- R226: `mutation-run.mjs` works as a command through a link or junction - it does so today, and the usual comparison of the script path with the module path is false through a Windows junction (probed on Node 25.9), which would end a mutation step with exit 0 and no output.
- R226: a refused group is restored path by path - `git restore` restores nothing when one of its paths is unknown (probed on Git 2.56), while today each path stands alone.
- R226: a file name with a line feed is read by itself, and a repository without SHA-1 IDs compares texts - the batch read takes one name per line, and the Session's blob-ID shortcut needs a known hash.
- R226: `preview` and `status` follow the same once-per-run rule as `apply` - the Session names only `apply`, and the repeated check is the same one.
- R226: a commit hook that switches the branch while `apply` runs is not covered by "same behavior" - the Session settles that `apply` reuses the branch it verified.
- R226: stack-trace lines of an unexpected error can differ - they name the process that failed, and no caller reads them.
- R226: nothing more than the import rule is asked of `mutation-run.mjs` - the Session names no repeated call in it.
- R225: the "default user" is `t <t@t>`, written in the repository's config - `commit()` uses these values today, and it keeps passing them so that a test's own user config changes no result.
- R225: templates are built at the first call and not at import - many test files import the helpers only to read files.
- R225: a `gateRepo()` call with any option makes its own commits - the Session caches only the default repository.
- R225: `git rev-parse HEAD` is the last fallback of `commit()` - the Session names only `packed-refs`, and a wrong or empty ID would hide in a test.
- R227: a `Done when` keeps the option it gets from the suite line's runner prefix - R150 builds every `Done when` from that prefix, the session limits where the option is set and not what is built from it, and removing it would need a script change outside the session's scope; which tests a Card runs stays the same.
- R227: Gate wall time counts only the full suite - the option does not reach the mutation step, whose time depends on the changed code.
- R227: 3 earlier runs instead of 1 - the kept results of P58, P59, and P60 give 21.5, 21.9, and 25.7 minutes, and in P60 the `home-repo-workflow` part alone took 12.7 minutes against 3.8 before, so one run can mislead.
- R227: the record is one line in the phase file and the Brief - the phase file is the committed record of a `Phase`, and it needs no new file.
- R227: later phase files of every `Product` here keep the option - they all run the same full suite, and without it the gain would end with this `Phase`.
- R225, R226: the shared test helpers and the two mutation scripts are listed as `Product Interfaces` - they are live entry points that three `Product`s' suites already import or run.
- R211: only the four named commands at a command start are denied; a command hidden in quotes, such as `bash -c "sleep 60"`, and other ways to wait or copy, such as `setTimeout` in `node -e` or a Git worktree, pass the hook - the forms match all 42 engineer calls in this repository's Claude Code Conversation Logs that used one of the four, a wrong denial would cost more than a missed one, and R209's written rule covers the rest.
- R211: every call with a denied command is denied, also a one-second `sleep` - the session names no lower limit, and short waits in a loop were part of the P49 cost.
- R211: a name with a prefix, such as `plugin:senior-engineer`, is another agent - both `Harness`es sent the plain name in the probe.
- R211: the live check runs outside every suite - it needs model calls and a network, which a `Gate` cannot rely on.
- R193: lint errors are compared as a count per file and rule - it is the rule that locked tests already use (R196), and it needs no match between old and new lines. So a Card that fixes one old error and adds another of the same rule in the same file passes.
- R193: a renamed file, or code moved to another file, has nothing old - R197 treats a moved `Lint Exception` the same way, and 0 of the 65 `Review` fix Cards in completed `Phase`s created a file.
- R193: a file that was unformatted at `HEAD` passes - R194 formats every file before Dispatch, so this only matters when that step was skipped.
- R193: the `Pre-fix:` line marks an autonomous fix Card - `/pull-work` already writes it on exactly these Cards, while `Restores: review -` can also stand on a planned Card.
- R193: an autonomous fix Card that `/work-planner` revises keeps its rule - the session includes its retries, and a revision still repairs the same finding.
- R208: zero is written as `0` - a missing line then means that the Card has no covered file or that the Brief names a cause.
- R209: the tests at risk go only to the Brief - the full suite runs all of them anyway, so a saved list would change no decision.
- R209: at most 5 paths are named - shared code can have over 100 tests, and the line is a hint, not a list to work through.
- R209: running a part of the `Done when` is allowed - it is narrower than the Card's own tests, never wider.
- R210: `/pull-work` drops a test request from `phase-lead`'s guidance - the session allows the engineer no other command, whoever asked for it.
- R128, R129: `Mutation Reviewer` judges the tests and claims before the rerun, not after it - the session allows one rerun, and only a rerun made after rejected tests are gone gives true numbers.
- R128: a rejected assertion takes back only its test case, and the other new tests stay - with one round, one brittle test would otherwise undo every good one.
- R128: a mutation fix Card ends `completed` also when its tests were reverted, and `plan.md` and the phase file record the round - a `blocked` Card would send the `Phase` to `/work-planner`, which the session rules out.
- R155: a contract breach on the rerun still stops - the result cannot be trusted, and the session changes only a plain `exit 1`.
- R156: stays active but applies to no Card, because the session allows one round while `context-2026-12-13-2115.md` settled twice that guardrails belong only on a Card after a reverted round - giving them to the one Card would reverse that decision. A later `brain-storm` can retire it.
- R158, R126: an existing `waiverCap` is still allowed and still checked for its shape, but has no effect - no file needs an edit, and home-repo-workflow R167 relies on the key and on the stop for an invalid value.
- R170: only `.workflow/` changes, `Late Fix`es, and a docs-only `Tracked Doc` refresh leave the results standing; a hand-made docs commit cancels them - some tests read `SKILL.md` text, and one P46 break was exactly that.
- R170: the re-verification after a `main` merge has no mutation run - the session cancels only suite results, and code from `main` had its own mutation step before it landed.
- R170: a `Phase` in progress starts at `Review` in the new order, and old results do not count - one extra run once is cheaper than reading results made under other rules.
- R170: one full suite run covers another `Product` when it ran every test file of that `Product`'s command - this keeps coupled `Product`s to one last run without landing an untested one.
- R170: the Plan mode check and the deferral marker stay as they are - R150 still chooses the runner by them, and `/work-planner` is outside the scope of the `Relief`.
- R201: at most 3 `Late Fix` rounds per `Phase` - calibrated against R99's 2 retries after a first try; all 6 breaks in the 25 counted `Phase`s had small repairs.
- R201: `/pull-work` finds the cause itself, and `phase-lead` joins only through R99 and `Review` - `Triage` already sorts these failures, and a further dispatch per break costs tokens.
- R201: a unit or CLI suite outside every `Oracle` may be corrected when the spec changed the rule it checks - it is not locked, and the expected behavior in the spec stays the same.
- R201: the rerun covers the own tests of every `Late Fix` since the full suite - a later round can undo an earlier one.
- R202: failing tests run one file at a time - a test that only fails under load needs an unloaded run.
- R203: a plain `exit 1` on a `Late Fix` run does not stop the `Phase` - the tool worked earlier in the same `Phase`, and R155 continues for the same reason.
- R204: a survivor that only lacks a test stays unproven, a dropped one is not counted, and a spec-breaking fix gets no second mutation run - the session names only the other results, and allows one round and one rerun.
- R204: a `fix` Card for spec-breaking code still follows R99 and can stop there - landing code that is known to break the spec would be worse than a stop, and the stop comes from the Card, not from the claim.
- R205: changed lines are measured from `main`, so an earlier unlanded `Phase` on the same branch counts too - R137 already gives mutation that range.
- R205: moved and reformatted lines count as changed, and a mutant over several lines counts by its first line - Git reports the former, and the gate result gives only the latter.
- R205: waived and settled survivors are left out of the score - no test can or should kill them, so a `Phase` with nothing unproven scores 100%.
- R205: `killedLines` is optional - the session keeps the add-ons unchanged, and an add-on that reports it later gives the exact score with no change to `/pull-work`.
- R206: the list is its own file `suite.workflow.json` at the repository root - it follows `mutation.workflow.json` and `lint.workflow.json`, and `Workflow Core` stays stack-neutral.
- R206: an invalid list counts as a match - one full run too many is the safe error.
- R207: "not saved" means not in a tracked file, a commit message, or the `Waiver File`; a local record outside Git history keeps the lines for a re-offer - the suite results already live there.
- R194: `Branch Landing` still squashes everything into one commit, so `main` shows formatting and behavior together - R135 settles one commit `M` with its ref-sync, and a second landing commit would change it. The separation helps the Card diff and `Review`, which is what R194 asks for.
- R194: formatting a file expires its `Waiver`s whose source line changed, and those mutants are judged again - R159 expires a `Waiver` on any changed line, and following a reformat would be new behavior (the same choice as R184).
- R194: mutation fix rounds make the formatting commit too, and it stays when the round's tests are reverted - the session wants every Card checked on its own `Files`, and mixing a reformat into a round's diff would hide the change that `Mutation Reviewer` judges.
- R193: the add-on side is one script with a fixed call and a JSON result, like the `Mutation Contract` - it keeps Workflow Core stack-neutral, and both Harnesses and layouts already resolve add-ons this way.
- R193: a broken `Lint Config` or a missing lint tool stops the run instead of skipping the check - a silent skip would let an engineer pass unchecked, and the session allows "off" only when there is no `Lint Config`.
- R193: there is no `none` value - deleting the file turns the check off, and `none` would only hide R199's one-line reminder.
- R193: mutation fix Cards and `Review` fix Cards get the focused check too - the session says "every `Card`".
- R195: the fix joins the Card when it is automatic, in place, or in code that the Card changes anyway - a separate engineer Dispatch for an unused variable costs more than the fix, while splitting a function hides the Card's own change. The incubation counted about 3 errors per affected production file.
- R195: one cleanup Card per file, placed before every Card that edits it - Cards that share a file already run in order, and a small Card is easy to redo when a locked test fails.
- R195: mutation fix Cards, and paths that a `retry` adds to a planned Card, still take their old errors with them - the session parks both cases because they cost nothing in P49, and a stop for each old error would block an autonomous round.
- R195: a cleanup Card does not count toward the `small` lane's 2 slices - it adds no observable behavior, and old code should not push a small change into the `standard` lane.
- R196: fixture folders are not checked - fixtures often need broken code on purpose.
- R196: "no new lint errors" is counted per rule and file - line numbers move with every edit, and a count needs no match between old and new lines.
- R196: a lint miss in Fixture Repair shares the Card's one retry - a rejected repair brings the Developer in, which an unused variable does not justify.
- R197: a `main` Card may not add an unplanned `Lint Exception` - the session names only `senior-engineer`, and the `main` session both builds and checks its Card.
- R197: a whole-file date has no upper limit - the Developer sees and approves each date, and nothing gives a measured limit.
- R197: a passed date acts at the next planning, not during a build - otherwise a Card could fail overnight with no change to its code.
- R197: Cards that `/pull-work` writes or extends may not touch lint settings - loosening the settings is the other way to silence a rule, and no Developer approves those Cards.
- R198: the `Contract & Edge Cases` lens judges them - the question is whether the behavior stays the same without the exception, and that lens already holds the spec and the `Decisions`.
- R199: the reminder prints only in Plan mode - `/work-planner` prints its mutation warnings there, and one line per planned `Phase` is enough.
- R200: the lint lines stand outside the `Landing Audit` - R149 fixes a clean audit at exactly 3 lines.
- R128: a `Feature Queue` change that its script committed does not count as a stray path - R189 lets the Developer add a `Relief` during a `Phase`, and without this exception a fix round's checks would fail and undo it. Uncommitted changes to the file still count, so the Developer's rule on stray edits stays.
- R21: with no active `Phase`, a defect gets its own `Phase` even when the `Plan` is not `done` - R21 named only `done` Plans and active `Phase`s, and R190 needs the gap closed so a `Relief` on the paused `Feature`'s `Product` stays a single `Phase`.
- R190: `/work-planner` plans an active `change` `Relief` in its own `Phase`, before the `Feature`'s other work - without this, the next `Phase` could hold the `Feature`'s work, and the `Relief` would count as done while the harm goes on.
- R191: writes are refused on `main` while a `Working Branch` is open - the file would change on both sides and cause a merge conflict at landing, and R189 depends on the `Relief` reaching `main` with that landing.
- R189: `drop` and `amend-relief` are refused on a branch that is behind on the `Relief`, and are not applied to `main`'s version - a drop on a branch that never held the `Relief` changes nothing at landing, an amend of an older copy overwrites or conflicts with the newer one, and R191 keeps the file from changing on both sides of a landing.
- R189: the script names the merge and does not run it - `/pull-work` already syncs `main` (R134), and `/queue` commits only the `Feature Queue` (R191).
- R189: an old copy of a `Relief` that `main` dropped is refused too, not reported as `unknown-entry` - one rule covers every way to be behind, and the merge removes the old copy.
- R189: a branch that changed its `Relief` itself keeps its own version - the Developer approved that change there, and Git shows a conflict with `main`'s version instead of losing one silently.
- R189: only the `Relief` is taken from `main`, not the `Feature`s - at most one `Relief` may exist across all branches, while status shows the `Feature`s that the branch's own file holds, so their names always match a change.
- R186: `Next: carry-forward` counts as `landed` - `skill-review` stays at `carry-forward` after P17 with only Developer actions and notes left, and that would keep every `Feature` on it open.
- R186: a done `Feature` stays done when a later one changes the same `Product` - the live `Plan` would otherwise show the old `Feature` as unplanned again and make it active.
- R186: Sessions are matched by `source`, by the `Incubation` path in their text, then by the Entry that was current - real Sessions name their `Incubation` under Existing Solution (`context-2026-12-19-2243.md`, `context-2026-12-19-2005.md`), and no Session format change is in scope.
- R186: a spec covers a Session when its `## Sources` names the file - every `Product` tagged in `context-2026-12-13-2115.md` and `context-2026-12-19-2005.md` has a spec that does.
- R187: a `workflow/*` branch counts as open work only when it changes a `Plan` or a spec - on 2026-12-20 this repository had two such branches with no `Phase` work, and they would otherwise take over `Next:`.
- R187: "stage-first" means the earliest stage across all `Product`s goes first - the incubation's live miss was a `Product` that still needed `/behavior-spec` while the others had moved on.
- R188: a `Feature` in flight cannot be passed - the session allows one `Feature` in flight, and `Relief` is the settled way to go first.
- R188: an `incubating` note cannot be a source - the Glossary keeps `Incubation` outside delivery until it graduates, and a `focus` gives a direct way in.
- R188: `/queue` adds the ending, not `queue.mjs` - `preview` and `apply` are separate runs and would make different endings, so the Developer would approve a name that is not written.
- R188: a name that the Developer or an `Incubation` gives also gets an ending - the rule is for every new Entry, and a given name can clash with another branch just as easily.
- R188: an Entry keeps its ending through `change` - a name that changes in every preview is harder to follow and gives no more protection.
- R188: `/queue` finds an Entry by its words alone and asks when more than one fits - nobody remembers an ending, and a guess could drop the wrong Entry.
- R188: a failed command stops the run, and `duplicate-name` causes no new attempt - with about 60 million endings a clash is too rare to need a retry.
- R191: the file is JSON at `.workflow/feature-queue.json` with a fixed shape - the `Waiver File` is the same kind of script-only record (R157).
- R191: a failed commit puts the file back, unlike R19, which leaves files on disk - a left-over change would block the next write as `queue-uncommitted`, and the change is cheap to apply again.
- R191: the locked-tests guard hook is not extended to the `Feature Queue` - the shape check and `queue-uncommitted` catch a hand edit, and the session keeps this work additive.
- R185: status exits 0 and prints `Next: none` for a detached HEAD or a merge in progress - the rest of the status is still useful there, and status writes nothing.
- Q-instant-status: 3 seconds - reading all 165 versions of the largest `Plan` from Git took 0.3 seconds here, and a status run reads a few such histories.
- R184: `Waiver`s for moved files expire, and their mutants are judged again - the session bars agents from editing the `Waiver File`, `context-2026-11-21-1442.md` bars user steps beyond the Checkpoints, and following a rename would be new behavior. At commit `307ed3a` this affects all 29 `Waiver`s, 23 of them Developer-approved. The Developer may still change the 29 `file` values to `core/` by hand; the `Waiver`s then match again under R159.
- R184: the moved suites and the `Plan` header lines reach `main` in one landing - the lock works by path, so a gap between them would leave locked suites unprotected.
- R184: `docs/research/` is historical, like `.workflow/incubations/` - the incubation that the session takes as settled input leaves research docs untouched, and R141 already treats them as records.
- R184: an expected value may change only for a source path or for a behavior that the same session changes - the session drops only `locked-tests.json` checks, and some kept tests check messages that name source paths.
- R183: a Workflow source is recognized by two files - home-repo-workflow already defines it this way for `/addon-author`, and one definition keeps every tool's answer the same.
- R183: `.github/` keeps its treatment inside a Workflow source - older specs and Plans there still name `.github/` paths, and `.github/` is also the runtime path.
- R183: there is no message when only one marker file exists - a `core/` folder is common in Project Repos, and a warning there would be noise.
- R176: a fault is clear when its quoted line has one reading and a change to the Card alone fixes it; every other fault is disputed or, when its only fix breaks another spec rule, a contradiction - the session leaves "clear fault" to the spec, and this split leaves `/work-planner` only fixes that cannot reopen the spec.
- R176: a Card with a disputed fault is discussed as a named item even when the Developer approves all - no acceptance case exists for it yet, so "approve all" cannot approve cases the Developer has not seen; the 1-question Checkpoint cost still holds when no item is unresolved.
- R176: a recheck runs for every Card whose checked fields the Developer changes at a Checkpoint, not only for a disputed fault - the session gives the reason "the Developer also makes mistakes", which applies to any change.
- R176: a recheck finding is shown with the changed Card in the discussion as well as in the brief - the Developer is present and approves that Card in the same discussion.
- R175: a held Card stays `planned`, the other Cards go ahead, and `/pull-work` never completes a `Phase` with a held Card - "only the Cards it affects wait" leaves the rest free, and completing would drop the held Card's scenarios.
- R175: a contradiction is shown with a drafted `/behavior-spec` prompt - only the Developer changes the spec, and the prompt saves a trip back to find the lines.
- R174, R176: a check or recheck that fails twice stops planning; it never goes on with a warning - the session keeps "the check fails twice -> planning stops", and an unchecked Card must not reach the Developer.
- R174: checked fields are `Goal`, `Scenarios`, `Restores`, `Files`, `Patterns`, `Decisions`, and `Do not` - the session scopes "every part of a Card that steers code"; `Tier`, `Depends on`, `Acceptance tests`, and `Done when` steer no code.
- R174: `edit` files are read whole and `Patterns` only at the named line - the P34-P35 miss sat at `pull-work/SKILL.md:58`, far from the lines the Card changed, while a `Patterns` entry steers only what is copied from its line.
- R174: a Card that quotes a file line in its `Decisions` and states its replacement has no file fault for it - the check stops accidental conflicts, not changes a Card makes on purpose; the spec check still judges the change.
- R174: a change to a file that a Card's `Files` or `Patterns` names makes the Card due again - the check now reads those files, and a result against old content proves nothing about the new.
- R174: `setup` Cards are checked before `Setup-Card Approval` - they await the Developer's approval there and are built before `Phase Review`.
- R174: a spec change makes every Card awaiting approval due again - a result against the old spec proves nothing about the new one.
- R174: a missing rule is a fault only when the Card's own code would break it, not when another Card covers it - a `Phase` may cover a requirement in parts.
- R174: `card-reviewer` runs on the Mid tier with no command tool - the other read-only reviewers (`code-review`, `test-reviewer`) use that tier, and it fits the 30-to-60-second target.
- R174: the checker reads only the active `Product`'s spec - Cards are planned from that spec, and sibling conflicts belong to `/behavior-spec` (R117).
- R178: the result is one fixed header line with all counts written out and the fixed Cards named - the same form as the `Planning sweeps` (R172), it survives a `Phase Review` resumed in a later Conversation, and it lists fixed Cards as R176 requires.
- R145: "mode" means a lane or a run mode of the code path, such as a `Late Fix` round, and the fix Card's `Restores` and `Goal` carry the names - R145 leaves the place open, and the fix Card is what the engineer and the next `Review` read.
- R147: "tool name" means a tool name that a fixture writes as data for the code under test, not the command a test spawns as the product under test - the P36 S10 fault was a real mutation tool name in fixture data, and the product's own commands must still be run by name.
- R147: a shared helper is one that other tests or the product code also call - the P37 fault came from a helper the case did not own.
- R158: survivors removed by a persisted `Waiver` get no `Equivalent:` line; only this run's new confirmations do - "only counts reach any agent", and the Developer already decided the persisted ones.
- R159: occurrences are counted among identical lines in the same file, top to bottom; a `Waiver` covers the survivors with its key present in the confirming run, not every identical line in the file - "identical occurrences present at approval" names survivors, and a copy whose mutant was killed was never judged.
- R159: pruning runs only when the `Waiver File` is written, so a `Waiver` whose `source` reappears before the next write matches again - an identical key is the same mutant identity, and pruning on every gate run would dirty the tree on clean passes that commit nothing.
- R157: the `Waiver File` is one object `{"waivers": [...]}` with `file`, `mutator`, `source`, `diff`, `occurrences`, `reason`, and `approvedBy`, written sorted with 2-space indent - the session's key plus what the Brief needs (`reason`); sorted output keeps commit diffs small and stable.
- R157: a malformed `Waiver File` is checked before the gate script runs and ends with a repair line pointing at a hand fix or `git` restore, not `/<A>` - agents may not edit the file, and the add-on skill does not own it; checking first saves a full mutation run.
- R157: agent edits are blocked by the existing locked-tests guard hook for file-edit tool calls, plus Card checks for any diff - the hook already runs on every edit tool call in both `Harness`es; shell writes are caught by R98 and R128's diff checks.
- R153: the no-coverage summary is per file with line ranges, not per function - the `Mutation Contract` carries no function name, and line ranges stay tool-neutral.
- R153: a summarized no-coverage mutant cannot be claimed equivalent until it appears under `Targets` - claims name `id`s; covering the line converts it to killed or to an exact survivor.
- R170: the check reports one reason, the first rule the line breaks in the listed order - one reason and one fix per check gives the 2-rewrite limit a fixed meaning.
- R170: a test path or glob is a path-shaped word, or a word after the program words that names an existing file or folder - acceptance test files do not exist yet when Plan mode checks the line, so their path shape marks them, and R148 already reads path shape this way. An existing folder never turns a program word such as `npm test` or a `cd tools` step into a runner step.
- R170: for a runner other than `node`, a path-shaped word after a flag is read as a test path - Workflow Core knows which options take a value only for `node`; a misread value drops out of a scoped command and fails visibly in `Done when`, not silently.
- R170: `.` counts as `source`, and `;`, `|`, `||`, `&`, `>`, `<` make a line not splittable - `.` is the POSIX form of `source`, and a step boundary other than ` && ` hides where the runner step starts and ends.
- R170: a corrected line is printed only for an option value or option order - only those have one fix that runs the same tests; `cd` steps and `npm test` need the planner's judgment.
- R170: at most 2 rewrites per line, then the deferral marker; a `Harness` `run` command still failing stops Plan mode - every loop needs a bound; the marker is the chosen fallback for a suite line, and nothing replaces a missing runner for `Done when` (R150).
- R170: the check runs in every `/work-planner` mode that writes or changes the suite line or the `run` command - Revise and Triage can change the `Gate` block too, and an unchecked line would bring back the guessing.
- R170: a marked line is not reported even when it is splittable, and the marker reason is the check's reason - the marker records a decision the Developer saw at `Phase Review`; one source for the text keeps `Phase Review` and the `Gate` in step.
- R170: every other step keeps its text and place in each command made from the line - a `Done when` already keeps non-runner steps, and a build step before the tests must still run when the line is split.
- R171: missing results stop the `Gate` instead of going to `Triage` or rerunning tests - no code is at fault, and a silent rerun is the double run this rule removes.
- R171: a sibling `Product`'s test cannot satisfy an owned scenario ID - `Traceability` used to read only the active `Product`'s suite, so reading shared results must not lower that check.
- R169: a `build` Card whose scenarios all pass before any work is `blocked` - a test that passes without the change proves nothing; a passing guard scenario beside a failing one is fine.
- R169: mutation fix Cards run no test before Dispatch - the gate run that listed the survivors already needed the same unit suites to pass.
- R172: the sweep result is one fixed header field in the phase file, and `none` or `not applicable` is written out - "the plan shows the result of all three sweeps"; a written value shows that the sweep ran.
- R172: the locked-test sweep also reads sibling `Oracle`s but only reports those hits - a sibling's tests belong to its own `Plan`, yet seeing the conflict at `Phase Review` is cheaper than a break in the full suite.
- R173: regression Cards are locked one at a time - the `Oracle`-only window allows one Card's paths (R147), and their tests are short once scoped.
- R150: a `Review` fix Card with no test of its own uses `git diff --check` - engineers need a `Done when` command, and a wider suite would bring back the cost R150 removes; the re-review and the full suite judge the fix.
- R150: new Cards drop `{regression-exclude}`, and older Cards still materialize - a Card that selects only its own tests has nothing to exclude, and completed or in-flight phase files are never edited by hand.
- R150: the Fixture Repair Check runs only the Card's own tests instead of the `Gate` suite - "every Card's `Done when`" includes `test-fix` Cards; a shared helper that breaks another test surfaces in the full suite, as the session accepts for every Card.
- R147: a wrong tag counts as a tag miss beside a missing one - both are title typos that a new title fixes, so the draft is kept.
- Quality Thresholds: a typical `Phase` is a `standard`-lane one of up to 9 Slices - the size the context-zone threshold already uses; the baselines are P34's and P35's active minutes in `docs/research/pull-work-session-review-p34-p35.md`.
- R152: the TAP flag is added only to `node --test` commands, replacing any other reporter - `--test-reporter=tap` is a `node:test` flag that would break other runners, and two stdout reporters would interleave.
- R152: an engineer that could not read the exit code reports `Exit code: not read` - gives a stable marker, and `/pull-work`'s own rerun already decides the Card.
- R154: the rule covers background work only; a foreground dispatch has nothing to peek at - Copilot CLI and Claude Code differ in which dispatches return early.
- R156: guardrails are a `## Fix-round guardrails` section in the add-on's `SKILL.md` - the add-on is already identified by a `SKILL.md` line (R126), so the contract adds no new file.
- R164: the split Card is scheduled in the same `Phase`, before its dependent Cards, with a Plan-mode warning line - "warns and schedules a refactor slice ... before the dependent Cards".
- R168: the moved CLI suites live in `tests/cli/` with unchanged file names - like `tests/unit/` (home-repo-workflow R131), root `tests/` sits inside no `Plan`'s `Oracle` and is never installed into a Home Repo (R132), so the move needs no lock change or `test-author` window (R147); `core/tools/workflow-core/tests/` would ship to every Home Repo and might fall under the locked `Oracle`; `cli` is not a `Product` slug, so R30's `tests/<slug>/` convention does not claim it.
- R168: pure modules are `<name>-core.mjs` beside a shell that keeps its path, and the existing unit suites keep their file names - follows `gate-core.mjs`, `fix-commits-core.mjs`, and `mutation-round-core.mjs` in the same folder; `/pull-work`'s `SKILL.md` and `PHASE-FORMAT.md` call the shells by path; unchanged suite names keep `unitSuites` stable.
- R168: "pure" means no use of the `process` global and no import of process, file, or network modules - R164's mixed-file rule turned into a list a test can check.
- R168: a test of the shell's direct-run behavior moves to the CLI suite, and every other test title survives - after the split the pure module has no direct-run guard, and "every moved check passes" forbids dropping tests.
- R168: "no unit suite imports a CLI shell" covers only the three shells, but any form of reference - the session makes R168 a one-time catch-up and rules a general spawning rule out of scope; `fixture-leak-cli.test.mjs` and `review-round-cli.test.mjs` import no `node:child_process` and stay where they are.
- R17: `record none` over a valid `Mutation Config` keeps `waiverCap` - the session's outcome is that no Developer setting is silently lost.
- R142: `/work-planner` and `/pull-work` ignore and stop on `workflow/retire-*` branches - otherwise R133's detection (a branch that modifies the target's `plan.md`) would let `/pull-work` offer `Branch Landing` without R143's sibling and `workflow-check` checks, contradicting R143, where `/retire-product` presents its own `Branch Landing`.
- R142: `/retire-product` edits target `Plan`s' `Oracle:` and `Reconciled:` lines on the `Working Branch`, and sets `Reconciled` so the target stays green - the session's "moves chosen suites into target `Oracle`s" needs the `Oracle:` line, and without a `Reconciled` move `reconcile-check` reports `changed` and R135 holds landing; R135's ref-sync later moves both to `M`.
- R142: moved suites become new files in the target `Oracle`, files already locked there are never edited, and a step that cannot complete reverts to `main` with no branch left - the guard (`guard-locked-tests.mjs`) denies only edits to files tracked at a lock ref, so this keeps sibling and target locks denied with no guard change and leaves a clean tree.
- R141, R143: `/retire-product` starts only on clean `main` (or resumes on `workflow/retire-<slug>`), and stops on a target whose spec is unreconciled - starting on another `Working Branch` would mix unrelated work into the squash, and moving `Reconciled` over unreconciled changes would hide them from `/work-planner`.
- R143: a new sibling failure means a test (file path plus test name) that fails at `HEAD` but not at the synced `main` commit - compares like with like after R134's sync, so failures caused by `main` alone count as pre-existing holds.
- R143: retirement verification runs no mutation and no `code-review` - retirement moves suites and specs, not product code; sibling and target suites plus `workflow-check` cover the fallout the session names.
- R141: default sort sends machine- and agent-read `R#`s to Move (by most shared touchpoints) and prose-only `R#`s to Drop; a suite with mixed scenarios moves but is flagged by the `scenario` rule; a path also locked by another `Product` is kept - follows R139's split and the session's "never unlocks untouched sibling `Oracle`s".
- R141: the target-rule check runs at plan time and on every reprint, not at apply time or in R143 - nothing changes between approval and the move, so a plan-time finding needs no rollback and no new stop code.
- R141: only script-checkable rules count (R139 doc strings, R126 tool names under `.github/` or a Workflow source's `core/`, and scenario IDs owned by the target); a target `Plan`'s pinned Decisions and Invariants and its file-naming conventions do not - Plan prose cannot be checked by a script, and `/retire-product` chooses new paths itself.
- R141: any quoted `docs`, `docs/...`, or `README.md` string counts as R139, even in a suite that reads only a tag line - the fold rewrites the outgoing slug out of every tag line, so a moved tag-line test would fail anyway; a false positive costs one `-> drop`.
- R141: R126 applies to any new path under `.github/`, in any repository, and to `core/` only in a Workflow source (R183) - the rule is cheap, and a flagged row is visible before approval.
- R141: scenario IDs are matched only as `R<n>-<nn>`; quality-threshold tags such as `[Q-...]` are not checked - they cite no `R#`, and the R139 check catches the prose-reading ones (for example `[Q-zero-vocabulary-drift]`'s `docs` string).
- R141: a support file referenced by Move suites going to 2 or more targets is copied into each - each target `Oracle` stays self-contained, with no cross-`Product` import.
- R141, R143: `Untested after fold:` is information only - the Developer has already acknowledged the loss with `-> drop`, and filling the gap is ordinary `/work-planner <target>` work.
- R141: approval accepts `approve`, `cancel`, or named row changes, and reprints the plan after each change - mirrors R23's "approve all or name items" so the Developer fixes one row without rerunning.
- R141: row-change answers and `### R<n> - <title>` headings tolerate missing or extra spaces around `->` and `-`, and printed rows normalize them - the Developer accepted the current scripts' tolerance (a typed answer or hand-edited heading should not fail on spacing), and pinning it makes the behavior testable.
- R141: `report`-only references are in `.workflow/adr/`, `.workflow/incubations/`, `docs/research/`, and files locked by other `Product`s - ADRs and incubations are point-in-time records and research notes are not live docs (R100's former live-doc rule), and locked files cannot be edited.
- R141: a Keep doc whose tag would have no slug left loses its tag line - with 0 resting targets there is no owner to refresh it, and an empty tag line has no meaning.
- R142: moved `R#` sections keep their IDs, go in ascending `R#` order, and the target's `## Sources` gains the outgoing Session files - "never renumber", and `/behavior-spec` needs the Sessions to amend those `R#`s later; a Sources entry is not a provenance note.
- R142, R143: commit and squash subjects `refactor: retire <slug>` and `refactor: fold <slug> into <t1>, <t2>` - conventional-commit Message Rules; R135's `feat(<slug>): land PNN` assumes a Phase, and a retirement has none.
- R138: a new `Product` is detected by an absent target spec while at least 1 other spec exists, and the recommendation is `fold into` whenever no independent live `Product Interface` is found - the amended `Product` Glossary term requires an independent interface.
- R138: the `Placement:` line is the first line of the exit brief - "one-line placement summary" with no extra question.
- R139: the tag line is `<!-- tracked-doc: <slugs> -->`, at most 1 per file, and acceptance tests may read only that line - CommonMark comments are hidden when rendered, and one line keeps the grep exact and gives R47, R100, and R144 a shared format.
- R140: staleness is per section (heading to next same-or-higher heading), measured against the modified `Product`s' `main..HEAD` diff - "refreshes only stale sections" needs a unit, and the branch diff is what changed.
- R140: refresh commit subjects are `docs(<slug>): refresh tracked docs` / `docs: refresh tracked docs`, and the refresh reruns on each re-offer - conventional-commit rules; a re-offer with no new commits finds nothing stale, so it costs no commit.
- R100: the stale-term check covers `core/skills/**`, `core/agents/*.agent.md`, and `PHASE-FORMAT.md`, and no longer covers `language-addons/**` or `.workflow/language.md` - the session names "skills, agents, and `PHASE-FORMAT.md`"; add-ons belong to `home-repo-workflow`.
- R133: `Working Branch`es created from `main` use the naming pattern `workflow/<slug>-p<NN>` (lowercase `<slug>` and two-digit Phase number) - gives a distinct `workflow/` namespace for branch detection, names the initiating `Product` and starting Phase, and keeps stale branches from silently colliding with a new Phase.
- R133: when resuming from `main` with `<slug>`, branch detection matches local `workflow/<slug>` / `workflow/<slug>-*` branches and any local `workflow/*` branch whose `main..branch` diff touches `.workflow/plans/<slug>/plan.md`; without `<slug>`, it considers all local `workflow/*` branches - finds both single-`Product` and coupled multi-`Product` branches without guessing when 2+ match.
- R133: metadata-only `main` operations (`Reconcile` with no new work, `Carry-forward` clearing/closing on `main` adding no Phase, `Plan` baseline halt before `PNN` starts) and read-only stops stay on `main` without cutting a branch, while an in-flight legacy `Plan` with executable `Next` on `main` is stopped rather than executed on `main` - keeps `main` free of active `Phase` work without creating empty branches.
- R99: at most 2 fresh `senior-engineer` retries per Card per run - calibrated against the Developer-chosen retry cap of 2 for the earlier mutation rounds and R96's one setup retry; a third failure is a `Stall`.
- R99: an outside cause (tool, network, credential, permission) gets no `phase-lead` dispatch or retry - a fresh engineer cannot fix it (same reason as R96).
- R99: `Phase Lead`'s `retry` may add non-`Oracle` paths to `Files` and spec-implied facts to `Decisions`, written to the Card - "contract-preserving snag" covers a missing file or unpinned fact; the change stays visible in the phase file.
- R99, R145, R146: every autonomous stop (trigger or `Stall`) ends as a `blocked` Card with `Next: blocked SNN` - reuses the existing blocked path, so `/work-planner` Revise (and its `ADR candidate` Checkpoint, R23) picks it up with no new `Next` value.
- R145: `phase-lead` runs on the Strongest tier, and lenses stay on `code-review`'s Mid tier - the session says "strong-model" for `Phase Lead`; only existing tiers are allowed.
- R145: a trigger anywhere in a round stops the whole round before any fix Card is dispatched, and the Diagnosis lists every merged finding - "stops immediately"; listing them keeps the other findings for Revise.
- R145: sibling copies are searched across the repository outside the `Oracle` and `.workflow/`, not only in the diff - the P12 copy-paste lag sat in files the diff did not touch.
- R145: `standard`-lane fix Cards are `junior` or `senior`; `small`-lane ones stay `main` - "fresh-context fix Cards" in the session; R97 keeps the `small` lane inline.
- R145: a defect that a black-box test can show, with behavior already pinned, gets an additive regression case before its fix - replaces the earlier `build` Card plus `Phase Review` route with R147's autonomous path; an unpinned behavior is a `spec-gap`.
- R146: all three lenses run again on each re-review - fix diffs are small, and a fix can bring a defect of any lens class.
- R146: the round count holds across runs and restarts only after Revise acts on a `blocked` Card - otherwise a rerun would reset the cap and loop without bound.
- R147: the existing `fixture repair SNN` window is the `Oracle`-only window - the guard already allows only that Card's `Acceptance tests` paths there, so the guard needs no change and no new `Next` value is added.
- R147: a rejected autonomous edit takes the existing Fixture Repair failure path (`Scope: assertion`, `Next: phase review PNN`) - "rejection reverts and stops"; `Phase Review` is where the Developer judges assertion changes.
- R147: the `small` lane uses the same four roles, diffing against HEAD - the session's separation names no lane exception.
- R148: exclusion classes are flags/command strings, paths and file names, single-token identifiers, and `<words>: ` diagnostic strings, plus spec and Card text - the session's list (CLI flags, paths, config keys, error/command strings, spec or Card strings) made testable; this trades some recall for precision, and the session parks a later value review.
- R148: unit-test files in `Files` are not product code for `fixture-leak` - the session says "in product code".
- R149: a clean `small`-lane `Oracle` line reads `unchanged, no lock (small lane)` instead of naming a ref - the lane has no `Tests locked` ref (R95, R135; R147 diffs against HEAD), so `since none` reads as a missing value, and `since main` or a test-commit hash would claim a lock the lane never takes.
- R149: the `Landing Audit` covers every `Phase` on the branch, shows `not recorded` for legacy `Phase`s, and is not printed by `/retire-product` - landing can follow a `hold` in a later Conversation, and retirement has no code `Phase`.- R134: on a `Working Branch` carrying expected Preflight uncommitted files (Phase Review tests awaiting approval, interrupted `setup` Card or `running` slice `Files`), `main` sync is skipped on that entry - honors "clean `Working Branch`" in R134 and avoids disturbing uncommitted work; `main` still syncs once clean before `Branch Landing`.
- R135: a modified `Product` at `Next: carry-forward` (final Phase passed `Review` and `Gate`, closing hold in `## Carry-forward`) counts as green/landable alongside `Next: done` and `Next: plan PNN+1` (preserving `Next: carry-forward` and `## Carry-forward` on `main`), whereas `Next: carry-forward PNN` and any unreconciled spec change count as mid-`Phase` - matches R135's rule holding landing only when a modified `Product` is mid-`Phase` and avoids trapping completed Plans on an open branch; the Developer can still choose `hold` to resolve holds on the branch.
- R135, R93: on a clean `Working Branch` with unlanded commits (`main..HEAD` non-empty) where all modified `Product`s are green, `/pull-work` runs `Branch Landing` instead of redirecting `Next: plan PNN+1` / `carry-forward` or stopping on `Next: done` - required for post-`hold` re-entry ("a later `/pull-work` re-offers `Branch Landing`").
- R135: post-approval `main` re-sync and re-verification is capped at 1 pass per `Branch Landing` approval, and a non-interactive run defaults to `hold` - keeps the landing loop bounded (R118) and upholds the trust boundary prohibiting landing or branch deletion without explicit Developer approval.
- R135: squash-merge commits use `feat(<slug>): land PNN` (or `feat: land <slug1> PNN, <slug2> PMM` for coupled `Product`s) and ref-sync commits use `docs(<slug>): sync plan refs after landing` (or `docs: sync plan refs after landing`), deleting the `Working Branch` only after `M` succeeds on `main` - conforms to `conventional-commit` Message Rules, gives stable markers for R16, and prevents branch loss on a hook rejection.
- R137: `Gate` mutation `--since` passes the synced `main` commit (`merge-base(main, HEAD)`, which equals `main` after sync) while `PLAN-FORMAT.md` marks `Phase base` optional/legacy - verified against `language-addons/*/scripts/mutation-gate.mjs` (`git diff --name-only --relative --diff-filter=AMR <since> --`), so untouched merged or concurrent `main` files are excluded and legacy `plan.md` files need zero manual edits.
- R137, R146: every `Review` diff excludes `.workflow/` and the plan's `Oracle` - locked tests were approved at `Phase Review`, and any finding on them would be a `weakened-assertion` or `spec-gap` stop anyway; lenses may still read those files for context.
- R137, R146: the post-fix re-review is limited to the files the round's own commits changed, and the post-merge re-verify to the files the merge commit changed - `<pre-fix>..HEAD` alone would pull in a `main` merge made during the round, which the session excludes.
- R128: mutation fix Cards are `senior`, one Card, dispatched once, outside R99's ladder - killing a mutant without brittle assertions and claiming equivalence need judgment; one dispatch per Card, outside R99's retry cap.
- R128: fix Card `Files` are limited to the gate result's `unitSuites` - Workflow Core is tool-blind and learns the unit-suite paths only from the add-on.
- R128: approved fixes commit as `test(<slug>): kill PNN mutation survivors` - a stable marker for R16 under conventional-commit's `test` type.
- R126: `Mutation Config` file is `mutation.workflow.json` at the repo root - the Glossary places it at the root; the `.workflow.json` suffix marks it as workflow-owned and avoids colliding with tool configs such as `stryker.config.json`.
- R126: `none` is written `{"addon": "none"}` and `args` cannot hold `--since` - one shape for both cases; Workflow Core owns `--since`.
- R126: add-ons are identified by a `- **Mutation stack:** <id>` line in `SKILL.md` and a gate script at `scripts/mutation-gate.mjs` - calibrated from the current `stryker-*` add-ons, which already use both.
- R126: in the copy layout the trusted root is `.github/skills/`; in the Home layout only `$WORKFLOW_HOME/.workflow-core/language-addons/` - the copy layout has no other place for add-ons, and the Home layout must not trust Project Repo content; "Project Repos hold no gate scripts" therefore means none outside a copied add-on.
- R126: exit `2` means at least one unkilled mutant in the Phase's changed files, not a score below a threshold - survivors are fixed inside `/pull-work` and equivalents are waived by count, so no score threshold remains.
- R126: survivor `id`s stay the same across reruns while the production file is unchanged - fix Cards never edit production code, so confirmed equivalents can be matched on rerun.
- R126: gate-script output must not dirty the tree, and a run that does is a contract breach - the clean-handoff threshold; current add-ons already write logs under git-ignored `reports/`.
- R126, R127: paths that appear during a gate run are left in place and named, never reverted - their author cannot be known, deleting another session's work cannot be undone, and a leftover file costs the Developer one cleanup.
- R126: a change that appears during a gate run still stops the `Gate`, even when another session made it - the mutation result may have been measured on changed code, so it cannot be trusted.
- R126: a file that was already changed before a gate run and changes again during it is not detected - `git status --porcelain` lists it both times, and the Clean handoff threshold keeps the tree clean before the first run.
- R127: when another session edits a path that is in a fix Card's `Files`, a revert still restores that path - the round owns it, and unapproved diffs never stay.
- R128: a stray path that appears while a fix Card's engineer works is deleted or reverted even when another session made it, uncommitted notes included - Developer's decision: its author cannot be known, and the Card check must undo an engineer's stray edit.
- R126, R127: contract breaches are handled as `exit 1` with a named cause - one stop path, and the add-on skill owns repairs.
- R127: `exit 1` keeps `Next: gate PNN` and hands off with `Continue: run /<A> in a fresh Conversation.` - the add-on skill name equals the logical add-on name; rerunning `/pull-work` after repair resumes the Gate.
- R127: score = (killed + timeout) / (killed + timeout + survived + noCoverage), computed by Workflow Core - the formula in today's mutation protocol, kept tool-neutral.
- R17: the question is asked in Plan mode before files are written, not bundled into Phase Review - the Session places it at Plan time, and `exit` before acceptance tests exist wastes no work.
- R17: an invalid `Mutation Config` is handled like a missing one, and a missing `AGENTS.md` or `Stack:` statement like a mismatch - each still asks and defaults to continue, so Workflow Core runs without `AGENTS.md`.
- R17: non-interactive runs take the default (`continue without mutation`) - the Session's default.
- R17: legacy `unsupported for` lines count as `skipped`, and legacy command lines count as enabled but are never run - zero manual edits on in-flight Plans without running Project Repo commands.
- R17: `mutation: none` or `skipped` adds no `Review` flag - R122 now reviews every code `Phase`, so the flag would have no effect (R148).
- R145: proof-ladder Step 2 "far out of reach" requires strictly more than `100x` headroom between the measured real-data value and the failure limit; `100x` or less (or no measurable real data) is "within reach" and goes to Step 3 - calibrated from the P15 worked example in `.workflow/incubations/carry-forward-routing.md` (~6,600x headroom judged out of reach; ~10x headroom judged within reach).
- R119, R120, R92-R94: waiting `Next:` values are `carry-forward` (closing holds after the final Phase) and `carry-forward PNN` (Plan-mode cross-plan baseline halt before `PNN`), routed as planning-due by `/pull-work` and to Carry-forward mode by `/work-planner` - matches `PLAN-FORMAT.md`'s existing `Next:` grammar and Glossary's `Carry-forward` term without colliding with `done` or `plan PNN`.
- R115: multi-product `amend` `Sessions` prefix each active requirement as `` - R<n> - `<slug>`: <behavior>. Accept: <signal>. `` while single-product `Sessions` omit the prefix and retirements stay unprefixed - verified compatible with `workflow-check` R2/R3 (`structure/requirement-format` and `chain/duplicate-id`), and backticking `<slug>` exempts it from `vocabulary` and `excess` scanning.
- R15, R120: at `Next: done`, a `## Carry-forward` heading must be omitted entirely (any present `## Carry-forward` section fails completion checks) - matches `PLAN-FORMAT.md`'s "omit the section when empty" rule and mirrors how `plan-check` rejects lingering `## PNN slices` and `Review pending`.
- R120: a spec-gap closing hold records the target spec's commit hash when written; on return, an unchanged commit never clears the hold, and a changed commit clears it only after confirming the diff addresses the gap (via `Reconcile` for this `Product` or direct diff inspection for a sibling `Product`) - gives deterministic verification without editing sibling `Plans` or silently dropping unchanged gaps.
- R120: an unconsumed intra-plan staging note (`P0N -> P0N+k`) remaining at closing is cleared only when `work-planner` cites covering completed work or a retired/removed spec rule in the brief, otherwise planned into a follow-up Card; legacy `PNN: <note>` entries on in-flight Plans stay valid - preserves zero manual edits while ensuring every entry has a verified exit.
- R119: when `Plan` mode halts on a cross-plan baseline failure before `P01` has a `plan.md`, it writes a minimal `plan.md` with `Next: carry-forward P01`, `Reconciled` set to HEAD's spec commit, and the hold under `## Carry-forward` - avoids a spurious `Reconcile` loop on return while keeping the halt durable across fresh Conversations.
- R145: the proof ladder (from the earlier R122) stays as `Phase Lead`'s check of each merged finding, and its `checked, holds` lines become dropped-item reasons - the session keeps "failing input" and "drops noise with one-line reasons" without retiring the ladder; `Phase Lead` can run probes read-only in the OS temp folder, as `mutation-reviewer` does.
- R122: `/pull-work`'s lens dispatch prompt also enforces the failing-input-or-proof requirement and drops input-less findings alongside `core/agents/code-review.agent.md` - preserves full parity on Copilot CLI where the built-in `code-review` agent runs (`home-repo-workflow-spec.md` R43).
- R115, R117, R120: ordered prompts use a numbered `Next actions (in order):` list (or `Run order: any order` when independent) with pasteable `/work-planner ...` or `/behavior-spec <slug>` commands followed by `Continue: run /work-planner <slug> in a fresh Conversation.` - provides stable markers for R16 and matches R92/R96's existing `Continue:` convention.
- R96, R99: a Card revert leaves a nested Git repository in place and names it - same rule as R127 and R128: its author cannot be known, its commits may exist nowhere else, and a leftover folder costs the Developer one cleanup.
- R96, R99: a nested Git repository left in place sends the Card straight to `blocked` - the leftover folder fails the next dispatch's changed-path check whatever the engineer does, so a retry only spends tokens; only the Developer can decide to remove it.
- R99: a nested Git repository where HEAD has a file wins over restoring that file - the file can be restored from HEAD at any time, the deleted commits cannot.
- R96, R99: on a `senior-engineer` stop, every uncommitted change the Card made, inside its `Files` too, is reverted to HEAD; the diagnosis records what was tried - Developer's answer to Q1 (keeps HEAD green and the tree clean; Preflight guarantees no Developer work is present).
- R99: a `junior-engineer` stop also reverts the Card's changes before `senior-engineer` starts - same reasoning as Q1; the senior starts from a known state with the junior's stop report.
- R99: a `main` Card stop goes straight to `blocked` with no agent escalation - the session's ladder starts at `junior`; `main` Cards are one-line fixes or `small`-lane work where a blocked Revise is cheaper than an agent cold start.
- R93: the planning-due redirect runs before the clean-tree check - `/work-planner` has its own Preflight, and Phase Review's uncommitted tests would otherwise block the redirect.
- R93: a `bug:` argument redirects before plan selection, and an empty description prints the `/work-planner` usage - `/work-planner` selects the plan itself; the usage line tells the Developer the command that accepts defects.
- R93, R92: exact output lines `Planning is due ...`, `Continue: run ...`, and `Nothing to plan ...` - the session pins "prints the `/work-planner` command" but not wording; a fixed `Continue:` prefix gives tests a stable marker and does not collide with skill-review R66's `Next:` line.
- R92, R93: a `Next` naming an unbuilt `setup` Card counts as planning due - R96 makes setup builds planner-run, so `/pull-work` must not dispatch them.
- R92: `/work-planner` with nothing to plan changes nothing and points to `/pull-work` - mirrors R93 so a wrong command never Stalls.
- R94: free-text arguments such as `plan v1` are rejected with the usage line - R94 accepts only `[<slug>]` and `bug:`; the due mode comes from `Next`.
- R94: the Glossary message names `/work-planner` when `/work-planner` runs it - the existing message (workflow-core R33) names the command being continued.
- R95: the `small` lane commits its approved tests as `test(<slug>): add PNN acceptance tests` - the lane has no lock, and the two-Conversation split needs a clean tree before `/pull-work`.
- R96: the one-retry cap is per Card per `/work-planner` run; an external cause gets no retry - tightening a Card cannot fix a missing tool.
- R97: a `standard`-lane `main` Card must be a `fix` Card changing one line in one product file - calibrates "rare tiny 1-line `standard` fixes".
- R97, R101: `Tier: delegate` runs as `junior`, and an approved `main` Card runs inline in any lane - zero manual edits on in-flight phase files; R97's `main` limits bind planning, not execution of approved Cards.
- R98: `fixture-leak` runs on `junior` and `senior` Cards but not `main` - the session names "both tiers"; `main` Cards were never checked.
- R98: `junior-engineer` and `senior-engineer` stay closed-world - the `coder` contract (workflow-core R34) carries over; names reach them through Decisions.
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
- R23: `core/user-interaction.md` preserves lowercase `setup-card approval` while adding `Branch Landing` and removing the blanket question-free Phase completion stop rule - preserves locked `[R23-02]` and `workflow-core` R32 compatibility.
- R22: rules content is AGENTS.md's User Interaction section; subagents never ask - the rules being moved; subagents already stop and report.
- R22: the `AGENTS.md` ban is narrowed to an allow-list of `onboard-project` and `agents-md` - their purpose is the Project Repo's `AGENTS.md`, and skill discovery locations are imposed by the Harnesses.
- R14: a Known Failure is excluded only before its owning phase; a passing one does not fail - "owning later phase" in the Glossary; debt fixed incidentally is not a defect.
- R14: applies to the Workflow Core's Gate and trace script; Language Add-on trace scripts are out of scope - Session scope.
- R15: partial coverage stays in the gap with a marker, and the gap reads `none` at `done` - matches PLAN-FORMAT's `R2 partial` example.
- R29: the Glossary has no exact term count; R29 requires only the 13 added terms, `Slice`/`Card` separation, and zero error Findings on `.workflow/language.md` - the Session's "total 28" described the Glossary when that Session was settled, and the later final Session `context-2026-11-25-1955.md` grew it to 35 terms. Pinning any exact count would make R29 fail every time a later Session adds a term.
- R30: "prior Session" means the four Session files in this spec's Session Chain; Session files added later are allowed - `brain-storm` adds a new Session file for each Session, and `context-2026-11-25-1955.md` was added rather than edited.
- R30: zero internal relative links inside `language-addons/` needed updating during the rename - verified across all 17 files in `language-skills/` at rename time: none referenced `language-skills/`.
- R30: the exempt locations are all of `.workflow/sessions/` and `.workflow/specs/` - Sessions are immutable history and later Sessions may quote it, and a spec must name the old folder to forbid it; this matches the locked P22 test R30-02.
- R30: the walkthrough docs are covered only by the repository-wide string rule, not by per-doc link or `Copy-Item` checks - R139 forbids acceptance tests that read human-facing prose, and an absence check across every active file does not depend on any doc's wording.
- R30: the passing-suite rule names only the two `core/tools/*/tests/acceptance/` folders - `tests/acceptance/` and `tests/acceptance/p01-s03.test.mjs` were deleted when calc-repl-walkthroughs was retired (commit 583022e); suites under `tests/<slug>/` belong to other Products.
- R33: `.workflow/language.md` is passed by path (not inline) to `test-author` and `test-reviewer` by both `work-planner` (Phase Review) and `pull-work` (Fixture Repair) - matches how both callers already pass the spec path, avoids duplicating Glossary content in prompts, and both agents have `read` access.
