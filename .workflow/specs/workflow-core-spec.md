# Behavior Spec - Workflow Core

## Sources
- Sessions: `context-2026-11-21-1442.md` (builds on `context-2026-11-20-1124.md`), `context-2026-11-29-1756.md` (R92-R101; builds on `context-2026-11-21-1442.md`), `context-2026-12-02-2019.md` (R15 amend, R115-R122; builds on `context-2026-11-29-1756.md`), `context-2026-12-06-0922.md` (R17 amend, R126-R129; builds on `context-2026-11-26-1201.md`, `context-2026-12-02-2019.md`), `context-2026-12-07-2004.md` (R23 amend, R133-R137; builds on `context-2026-12-06-0922.md`), `context-2026-12-08-1611.md` (R100 amend, R138-R143; builds on `context-2026-12-07-2004.md`, `context-2026-12-06-0922.md`, `context-2026-12-01-0907.md`)
- Language: `.workflow/language.md`
- Companion specs: [workflow-check-spec.md](workflow-check-spec.md) holds R2, R11, and R18 from the same Session; [home-repo-workflow-spec.md](home-repo-workflow-spec.md) holds the Update Script, agent pins, the `Stack:` statement (R38), and the mutation `Language Add-ons` that implement the `Mutation Contract` (R45, R130-R132); [workflow-core-spec.md](workflow-core-spec.md) holds Glossary input contracts.

## Target Outcome
- once v1 is done, brain-storm -> behavior-spec -> `/work-planner` -> `/pull-work` reaches `done` with every stage starting from a clean working tree, keeps active `Phase` work off `main` on a plain Git `Working Branch` across both `Harness`es and coupled `Product`s (landing on `main` only after all modified `Product`s are green and the Developer approves `Branch Landing`), stops only at Checkpoints, takes in spec changes and defect reports without hand edits, stops preventable upstream leaks before they reach `## Carry-forward`, verifies every `code-review` finding via a concrete failing input and 3-step proof ladder, and reaches `done` only when every spec rule has a passing acceptance test in each capability it governs and `## Carry-forward` is empty (with `work-planner` as its sole clearer). Mutation gating is tool-blind, diffs against `main` (`main..HEAD`) on a `Working Branch`, and runs the same in Home and copy layouts; surviving mutants are fixed inside `/pull-work` by unit-suite-only `fix` Cards. Planning and execution run in separate Conversations, and Cards are coded by the cheapest Tier that can do them. Routine spec work routes into existing `Product`s and only a second-or-later new `Product` stops for the Developer; locked `Oracle`s hold only machine- and agent-read files while human-facing `Tracked Doc`s refresh once before `Branch Landing`; and `/retire-product` folds or drops a `Product` on a `Working Branch` with no tombstones.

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

### R17 - Plan mode cross-checks the `Mutation Config` against the `Stack:` statement
- Rules:
  - Every Plan mode, before it writes the phase file, reads the `Mutation Config` (R126), resolves its add-on (R126), and reads the `Stack:` statement in the Project Repo's `AGENTS.md` (home-repo-workflow R38). It never looks for tool files (for example `stryker*.json`) and behaves the same in Home and copy layouts.
  - Outcome by case, first match wins:

    | Case | Warning line | Question | Recorded mutation line |
    |---|---|---|---|
    | `{"addon": "none"}` | `warning: mutation: Mutation Config is none` | none | `mutation: none` |
    | no `Mutation Config` file | `warning: mutation: no Mutation Config at mutation.workflow.json` | yes | per answer |
    | `Mutation Config` invalid (R126) | `warning: mutation: Mutation Config is invalid - <detail>` | yes | per answer |
    | add-on `<A>` does not resolve | `warning: mutation: add-on '<A>' is not installed` | yes | per answer |
    | `<A>`'s `Mutation stack` is not among the `Stack:` IDs, or `AGENTS.md` or its `Stack:` statement is missing | `warning: mutation: add-on '<A>' is for stack '<s>' but Stack: is '<ids or none>'` | yes | per answer |
    | otherwise | none | none | `mutation: <A> (<s>)` |

  - The question is one question with three choices, default first: `continue without mutation (default)` records `mutation: skipped - <warning cause>`; `exit to set up mutation` stops Plan mode before any file is written, with a brief naming the cause and the fix (run the add-on's setup skill, install the add-on, or run `/agents-md`) and ending with `Continue: run /work-planner <slug> in a fresh Conversation.`; `record none` writes `{"addon": "none"}` to `mutation.workflow.json`, records `mutation: none`, and commits the file with the Plan-mode commit.
  - When no Developer can answer (a non-interactive Harness run), the default applies with no question and the warning appears in the brief.
  - The recorded mutation line goes into Current state and each phase Gate's mutation line. A later change to the `Mutation Config`, the add-on, or the `Stack:` statement takes effect at the next Plan mode.
  - `/work-planner` writes the `Mutation Config` only on the `record none` choice, and only with the content `{"addon": "none"}`.
  - With `mutation: none` or `mutation: skipped - ...`, every `senior` and `main` Card carries `Review: required - no mutation gate`.
  - Legacy mutation lines in in-flight phase files run with no edit: `unsupported for <stack> ...` counts as `skipped`; a line naming a command counts as enabled, and the Gate resolves the add-on from the `Mutation Config` (R126), never from the line.
- Failure:
  - `exit to set up mutation` -> `plan.md`, phase files, and the `Mutation Config` unchanged; no commit; `git status --porcelain` unchanged.
- Examples:
  - Given `mutation.workflow.json` is `{"addon": "none"}`, when Plan mode runs, then it prints `warning: mutation: Mutation Config is none`, asks nothing about mutation, and P01's Gate line is `mutation: none`.
  - Given no `mutation.workflow.json` in the Home layout, when Plan mode runs and the Developer picks `continue without mutation (default)`, then P01's Gate line is `mutation: skipped - no Mutation Config at mutation.workflow.json` and a `senior` Card S02 carries `Review: required - no mutation gate`.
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
  - Checkpoints are: `Setup-Card Approval` in Plan mode, `Phase Review`, and an `ADR candidate` raised by `Revise` when no `Phase Review` follows (all three in `/work-planner`, or `Setup-Card Approval` in the `planner` agent), plus `Branch Landing` in `/pull-work` when all modified `Product`s on the `Working Branch` are green (R135) or in `/retire-product` when its pre-landing checks pass (R143). Each runs as one bundled question under `.github/user-interaction.md`.
  - `.github/user-interaction.md` and the workflow skills carry no conflicting rule stating that Phase completion is always a question-free stop; Phase completion stops without a question only when a sibling `Product` modified on the `Working Branch` is still mid-`Phase` (R135).
  - For planning Checkpoints (`Setup-Card Approval`, `Phase Review`, `Revise` `ADR candidate`), a Checkpoint presents every item at once, each with a label (card ID such as `S03`, ADR candidate such as `A1`, not-expressible scenario by its scenario ID), then asks one question: approve all, or name items.
  - Approve all -> every item is approved and the run continues with no further question.
  - Naming items -> unnamed items are approved; named items are discussed one at a time in the order named, following R22. Each ends approved, changed and approved, or rejected. After the last one, the Checkpoint completes without asking the bundle again.
  - A change agreed for a named item that alters another item's tests or Decisions adds that item to the discussion.
  - For `Branch Landing` (R135), the Checkpoint presents the landing summary at once and asks one question with two choices: `approve` or `hold`.
- Failure:
  - `.github/user-interaction.md`, `/work-planner`, `/pull-work`, or `/retire-product` omits `Branch Landing` from the Checkpoint list or keeps a blanket question-free Phase completion stop rule -> violates R23.
- Examples:
  - Given a Phase Review with S01-S04 and A1, when the Developer answers "approve", then exactly one question was asked and S01-S04 are `ready`.
  - Given the same Checkpoint, when the Developer answers "S03", then S01, S02, S04, and A1 are approved and the next message is one question about S03 only.
  - Given the answer "A1 and S02", then A1 is discussed first, then S02, one question at a time.
  - Given all modified `Product`s on `workflow/calc-p01` pass `Gate` and `Review`, when `/pull-work calc` finishes Phase P01, then it presents `Branch Landing` as one bundled Checkpoint asking `approve` or `hold` rather than stopping without a question.
  - Given `.github/user-interaction.md` still states that Phase completion always stops with no question and omits `Branch Landing`, when `/pull-work`'s Checkpoint rules in `.github/user-interaction.md` are checked, then R23 fails (failure).

### R29 - Glossary defines the 13 core workflow terms
- Data: `.workflow/language.md` contains `## Terms` (the 13 added terms plus every other active term) and `## Retired`, in Glossary format (`` - `Term` - meaning `` with optional `Avoid:`, `States:`, `Code:` parts).
- Rules:
  - `.workflow/language.md` defines all 13 added workflow terms: `Behavior Spec`, `Plan`, `Phase`, `Slice`, `Card`, `Scenario`, `Tier`, `Gate`, `Phase Review`, `Setup-Card Approval`, `Oracle`, `Traceability`, and `ADR`.
  - `Slice` (thin vertical unit of observable behavior) and `Card` (closed-world work brief in a Phase file) remain two separate canonical terms; no merged `Slice Card` term exists.
  - `Language Add-on` records `Code: language-addons/`.
  - Total Glossary term count is neither fixed nor capped by R29: later Sessions may add terms. Above 150 Terms `workflow-check` reports an `excess/glossary-size` warning, which does not fail R29 (workflow-check R90).
  - Running `node .github/tools/workflow-check/bin/workflow-check.mjs` on the Workflow Folder exits `0` with `0 errors`, and reports zero error Findings on `.workflow/language.md`. Warning Findings on `.workflow/language.md` do not fail R29.
- Failure:
  - any of the 13 terms missing, `Slice` and `Card` merged, invalid entry syntax, duplicate or conflicting Glossary term, or any `workflow-check` error Finding -> rejected as `glossary-invalid`; Workflow Folder stays unchanged and downstream stages do not proceed until corrected.
- Examples:
  - Given `.workflow/language.md` containing all 13 added terms with `Slice` and `Card` defined separately and `Language Add-on` pointing to `Code: language-addons/`, when `workflow-check` runs, then exit code is `0` and stdout ends with `workflow-check: 0 errors, ...`.
  - Given `.workflow/language.md` with 151 terms including all 13 added terms and no error Finding, when checked against R29, then `workflow-check` reports one `excess/glossary-size` warning, exits `0`, and R29 passes acceptance.
  - Given `.workflow/language.md` missing `Oracle` or merging `Slice` and `Card` into `Slice Card`, when checked against R29, then it fails acceptance (failure).

### R30 - Rename `language-skills/` to `language-addons/` and update active references
- Rules:
  - `language-addons/` exists at the repository root and holds every stack Language Add-on folder (`language-addons/<stack-id>/<skill>/`); `language-skills/` does not exist.
  - R30 requires no shared folder under `language-addons/`; home-repo-workflow R130 owns the removal of `language-addons/mutation-testing/`.
  - All active references to `language-skills/` point to `language-addons/`:
    - `.workflow/language.md` (`Code: language-addons/` on `Language Add-on`)
    - `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, and `docs/walkthrough-csharp.md` (all Markdown links `../language-addons/...` and PowerShell `Copy-Item` paths `$workflowSrc\language-addons\...`)
    - `tests/acceptance/p01-s03.test.mjs` (the PowerShell forward-slash path guard checks `language-addons/` instead of `language-skills/`)
  - Zero files inside `language-addons/` reference `language-skills/`; add-on-internal relative links (such as `references/BASELINE.md`, `references/ENFORCEMENT.md`, and `scripts/mutation-gate.mjs`) stay relative to the add-on's own skill folder.
  - Prior Session files are never modified or deleted; historical `language-skills/` references in them remain untouched. Prior Session files are `context-2026-11-20-1124.md`, `context-2026-11-21-1442.md`, `context-2026-11-21-1750.md`, and `context-2026-11-21-1859.md` in `.workflow/sessions/`. Adding new Session files to `.workflow/sessions/` does not violate this rule.
  - Existing acceptance suites (`tests/acceptance/*.test.mjs`, `.github/tools/workflow-check/tests/acceptance/*.test.mjs`, and `.github/tools/workflow-core/tests/acceptance/*.test.mjs`) pass.
- Failure:
  - `language-skills/` still exists, `language-addons/` is missing any stack add-on folder, any active documentation, Glossary entry, add-on file, or acceptance suite file still references `language-skills/`, any prior Session file is modified, or an acceptance suite fails -> rejected as `rename-incomplete`.
- Examples:
  - Given the renamed repository, when checked, then `language-addons/csharp/`, `language-addons/node-javascript/`, and `language-addons/node-typescript/` exist, `language-skills/` does not exist, zero occurrences of `language-skills` appear outside `.workflow/sessions/`, and all acceptance suites pass.
  - Given the repository after home-repo-workflow R130, with no `language-addons/mutation-testing/` folder, when checked against R30, then R30 passes.
  - Given `docs/walkthrough-typescript.md` or `tests/acceptance/p01-s03.test.mjs` still containing `language-skills`, when checked against R30, then it fails acceptance (failure).
  - Given `.workflow/sessions/context-2026-11-21-1442.md` edited to replace `language-skills/` with `language-addons/`, when checked against R30, then it fails acceptance because prior Sessions are immutable (failure).
  - Given a new Session file `.workflow/sessions/context-2026-11-25-1955.md` added and the four prior Session files unchanged, when checked against R30, then it passes acceptance.

### R32 - Align Workflow Core `.github/` prose without a duplicate glossary
- Rules:
  - Applies to Workflow Core skills, agents, and interaction rules under `.github/` (`.github/skills/**`, `.github/agents/**`, and `.github/user-interaction.md`).
  - Prose uses canonical Glossary terms consistently (`Workflow Core`, `Language Add-on`, `Setup-Card Approval`, `Phase Review`, `Card`, `Slice`, `Gate`, `Oracle`), matched case-insensitively so existing lowercase markers required by locked `workflow-core` tests (`setup-card approval` in `.github/user-interaction.md` and `setup-card` in `.github/agents/planner.agent.md`) remain intact.
  - Prose contains zero occurrences of avoided workflow synonyms (`language skill` / `language skills`, `core workflow`, `toolkit`, `approval step`, `validation step`, `design doc`, `language file`, `dictionary`, `flaky test`, `legacy failure`, `slice card` / `slice cards`) or variant Checkpoint labels (`Setup-Card Checkpoint`, `setup-card Checkpoint`, `Phase Review Checkpoint`, `phase review approval`).
  - Backticked compatibility literals (such as `` `deferred-to-PRD` `` in `.github/skills/behavior-spec/SKILL.md`), format exclusion lists (such as `SPEC-FORMAT.md`'s `## Exclude`), and test fixtures under `.github/tools/` are exempt from the prose word ban.
  - No duplicate workflow-terms glossary file (such as `language.md`, `glossary.md`, or `workflow-terms.md`) exists anywhere under `.github/`; format templates (such as `.github/skills/brain-storm/references/LANGUAGE-FORMAT.md`) remain.
  - Existing `workflow-core` and `workflow-check` acceptance suites pass.
- Failure:
  - any `.github/` skill, agent, or interaction-rules file retains a forbidden variant label or avoided synonym in prose, or any duplicate workflow-terms glossary file exists under `.github/` -> rejected as `core-vocabulary-drift`.
- Examples:
  - Given `.github/agents/planner.agent.md`, `.github/skills/work-planner/SKILL.md`, `.github/skills/pull-work/SKILL.md`, `.github/agents/junior-engineer.agent.md`, `.github/agents/senior-engineer.agent.md`, and `.github/agents/test-author.agent.md`, when inspected, then zero occurrences of `setup-card Checkpoint`, `Phase Review Checkpoint`, `phase review approval`, or `slice card` exist, and no workflow-terms glossary file exists under `.github/`.
  - Given `.github/workflow-terms.md` added or `slice card` left in `.github/agents/senior-engineer.agent.md`, when checked against R32, then it fails acceptance (failure).

### R33 - `pull-work`, `test-author`, and `test-reviewer` require `.workflow/language.md`
- Rules:
  - `.github/skills/pull-work/SKILL.md`, `.github/agents/test-author.agent.md`, and `.github/agents/test-reviewer.agent.md` each declare `.workflow/language.md` as a required input for product vocabulary.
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
  - `.github/skills/adr-writer/SKILL.md` (under `## Inputs`) and `.github/agents/repo-scout.agent.md` each declare `.workflow/language.md` as an optional input: when present, they read it and use its canonical terms; when absent, they proceed without stopping, redirecting, or reporting an error and skip Glossary grounding.
  - `.github/agents/junior-engineer.agent.md` and `.github/agents/senior-engineer.agent.md` stay closed-world: neither contains a reference to `.workflow/language.md` or a Glossary read step; canonical names reach them only through each Card's `Decisions`.
- Failure:
  - `adr-writer` or `repo-scout` omits `.workflow/language.md` as an optional input or stops when `.workflow/language.md` is absent -> rejected as `contract-mismatch`.
  - `junior-engineer.agent.md` or `senior-engineer.agent.md` references `.workflow/language.md` or instructs reading the Glossary -> rejected as `closed-world-breach`.
- Examples:
  - Given a repository with no `.workflow/language.md`, when `adr-writer` (ad hoc) or `repo-scout` runs, then it proceeds without stopping and skips Glossary grounding.
  - Given `.github/agents/junior-engineer.agent.md` and `.github/agents/senior-engineer.agent.md` inspected for `.workflow/language.md` or a Glossary read step, then zero matches exist; adding `.workflow/language.md` as an input to `senior-engineer.agent.md` fails acceptance (failure).

### R92 - `/work-planner` plans, `/pull-work` executes
- Rules:
  - `/work-planner` runs every planning mode and its Checkpoints: Plan, Setup-Card Approval, setup Card builds (R96), Phase Review, Revise, Reconcile, Defect, and Carry-forward verification/closing (R119, R120). `/pull-work` runs only Dispatch, Fixture Repair, Gate, Review, Triage, and `Branch Landing` (R23, R135), and never loads `work-planner`.
  - `Next` is executable when it is `fixture repair SNN`, or `PNN S..` naming only Cards that are not `setup` Cards.
  - `/work-planner` runs modes back to back (for example Plan, then setup builds, then Phase Review) until `Next` is executable, `done`, `carry-forward`, `carry-forward PNN`, or a stop in pull-work's Escalate Only list. It never dispatches a `build`, `fix`, `verify`, or `test-fix` Card, and never runs Fixture Repair, Gate, Review, Triage, or `Branch Landing`.
  - When `Next` becomes executable, `/work-planner` commits, gives its brief, and ends with the line `Continue: run /pull-work <slug> in a fresh Conversation.`
  - Invoked with no planning due (`Next` executable, or `running ...`, `gate PNN`, `review PNN`, `triage PNN`) and an unchanged spec, `/work-planner` changes nothing and prints `Nothing to plan for <slug>: Next: <Next line>.` followed by the `/pull-work` Continue line. With `Next: done` and an unchanged spec, it reports the plan complete and changes nothing.
  - When Review, Triage, or a Dispatch stop sets `Next` to `phase review PNN` or `blocked SNN`, `/pull-work` commits and stops with `Continue: run /work-planner <slug> in a fresh Conversation.`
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
  - `junior-engineer` and `senior-engineer` are closed-world: they read the Card, not the Glossary (workflow-core R34).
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

### R100 - Workflow Core stays free of stale terms; human-facing docs are `Tracked Doc`s
- Rules:
  - Checked files are `.github/skills/**`, `.github/agents/*.agent.md`, and `.github/skills/work-planner/references/PHASE-FORMAT.md`. In them, the whole word `coder` occurs 0 times, and `delegate` occurs as a Tier value (backticked, or after `Tier:`) only on a line that also names `junior` (R97's former-value statement).
  - `.github/agents/` has `junior-engineer.agent.md` and `senior-engineer.agent.md` and no `coder.agent.md`.
  - The phase format's Tier line lists `junior`, `senior`, and `main`.
  - `pull-work` names `/work-planner` as the next command for planning and never instructs loading `work-planner`; `work-planner` names `/pull-work` as the next command once `Next` is executable.
  - `README.md`, `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`, `.github/agents/README.md`, and every `docs/phase-gate/*.md` are `Tracked Doc`s whose tag line (R139) names `workflow-core`.
  - `workflow-core`'s locked suites contain 0 assertions that read any of those `Tracked Doc`s. A locked scenario that only asserted on them is removed, and a mixed scenario keeps its other assertions under the same scenario ID. Both changes go through `test-fix` Cards with `Scope: assertion`, approved at Phase Review.
  - The full `workflow-core` acceptance suite passes.
- Failure:
  - a checked file still names `coder`, or uses `delegate` as a Tier value without naming `junior` -> R100 fails; the locked suite reports the file.
  - a listed doc has no tag line naming `workflow-core`, or a `workflow-core` locked suite still reads it -> R100 fails.
- Examples:
  - Given `.github/skills/pull-work/SKILL.md` says `the coder agent`, when the `workflow-core` suite runs, then R100 fails naming that file (failure).
  - Given `.github/skills/work-planner/SKILL.md` says "it delegates bulk reading", when the suite runs, then it passes (`delegate` is not a Tier value there).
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

### R126 - `Workflow Core` owns the tool-blind `Mutation Contract`
- Data:
  - `Mutation Config`: the file `mutation.workflow.json` at the Project Repo root; one JSON object, either `{"addon": "none"}` or `{"addon": "<A>", "args": ["<arg>", ...]}`. `addon` matches `[a-z0-9][a-z0-9-]*`. `args` is optional (default `[]`), an array of strings, and contains no `--since`. No other keys are allowed.
  - Mutation add-on: a skill folder named `<A>` whose `SKILL.md` has the line `- **Mutation stack:** <stack-id>` and which holds the gate script `scripts/mutation-gate.mjs`.
  - Gate result: the gate script's stdout is exactly one line holding one JSON object:
    - `files`: array of repo-relative production paths it mutated (may be empty)
    - `unitSuites`: array of repo-relative paths or globs of the unit suites it ran
    - `counts`: object with integer `killed` and `survived`, and optional integer `noCoverage`, `timeout`, `ignored`
    - `survivors`: array; each entry has `id` (string, the same across runs while the production file is unchanged), `file`, `line` (integer), `mutator`, `status` (`survived` or `no-coverage`; a tool that does not split coverage uses `survived` for both), and optional `diff`
    - `cause`: `null`, or a non-empty string naming why the run is unusable
    - `log`: repo-relative path of the full native log, on disk and git-ignored
- Rules:
  - Resolution: in the Home layout (`WORKFLOW_HOME` set), `<A>` resolves only to a folder `<A>` under `$WORKFLOW_HOME/.workflow-core/language-addons/<stack-id>/`; in the copy layout, only to `.github/skills/<A>/`. Nothing else is read for resolution: not the Project Repo's `.github/skills/` in the Home layout, not the phase file, `AGENTS.md`, or any manifest. A folder without the `Mutation stack` line or the gate script does not resolve.
  - Invocation: `/pull-work` runs `node <resolved>/scripts/mutation-gate.mjs <args...> --since <ref>` from the Project Repo root without a shell, so each `args` string reaches the script as one literal argument. `<ref>` is a commit before every production change of the Phase, setup Cards included.
  - Exit codes: `0` complete with no unkilled mutant in scope, or nothing to mutate; `1` the run is unusable (tool missing or failed, incomplete run), with `cause` set; `2` complete with at least one entry in `survivors`.
  - Contract breach: any other exit code, stdout that is not one JSON line, `0` with survivors, `2` with no survivors, or `1` with no `cause` -> handled as exit `1` with cause `gate script broke the Mutation Contract - <detail>`.
  - A gate run changes nothing that `git status --porcelain` lists; a run that does is a contract breach, and its changes are reverted.
  - The Project Repo holds no gate script or command of its own: the `Mutation Config` names a logical add-on and arguments only, and Workflow Core runs no command from the `Mutation Config`, the phase file, or any repo manifest.
  - `Workflow Core` names no mutation tool: in the `Personal.Workflow` source, `.github/**` contains 0 case-insensitive matches of `stryker`, `gremlins`, or `cargo-mutants` (copied add-ons in a Project Repo's `.github/skills/` are not Workflow Core).
  - The `Mutation Config` is invalid when it is not one JSON object, has a key other than `addon` and `args`, has an `addon` that fails the pattern, or has `args` that is not an array of strings or contains `--since`.
- Failure:
  - invalid `Mutation Config` -> no gate script runs; Plan mode follows R17, the Gate follows R127's stop.
  - unresolvable add-on -> no script outside the trusted roots runs.
- Examples:
  - Given the copy layout, `mutation.workflow.json` `{"addon": "stryker-javascript", "args": ["--config", "stryker.config.json"]}`, and `.github/skills/stryker-javascript/scripts/mutation-gate.mjs`, when the Gate runs, then that script receives exactly `--config`, `stryker.config.json`, `--since`, `<ref>`.
  - Given the same config in the Home layout and a `stryker-javascript` folder only in the Project Repo's `.github/skills/`, when the Gate runs, then no script runs and the Gate stops with cause `add-on 'stryker-javascript' is not installed` (failure).
  - Given `{"addon": "../../tools/evil"}`, when read, then it is invalid and no script runs (failure).
  - Given `{"addon": "stryker-javascript", "args": ["; rm -rf ."]}`, when the Gate runs, then the gate script receives `; rm -rf .` as one argument and no shell interprets it.
  - Given a gate script that exits `0` with a non-empty `survivors`, when the Gate runs, then it stops with cause `gate script broke the Mutation Contract - exit 0 with survivors` (failure).
  - Given a Phase whose changed production files are not in the add-on's scope, when the gate script runs, then it exits `0` with `files: []`.

### R127 - `/pull-work` Gate acts on `exit 0` and `exit 1`
- Rules:
  - The mutation step runs only when the phase Gate's mutation line is enabled (R17). With `mutation: none` or `mutation: skipped - ...`, it runs no gate script and the Brief prints `Mutation: none` or `Mutation: skipped - <cause>`.
  - With an enabled line and a `Mutation Config` that is now `{"addon": "none"}`, it runs no gate script and prints `Mutation: skipped - Mutation Config is none`.
  - `exit 0` -> the Gate continues to `Review`, and the Brief holds the mutation summary:
    - `Mutation: <A> - <n> files, <killed> killed, <survived> survived, <noCoverage> no coverage, score <s>%` where `s` = (killed + timeout) / (killed + timeout + survived + noCoverage) x 100, one decimal; with `files: []` the line is `Mutation: <A> - nothing to mutate`
    - `Mutation log: <log>`
    - after R128 fix rounds: `Mutation fixes: <r> rounds, <k> survivors killed, <e> equivalents`
    - one line per waived equivalent (R129): `Equivalent: <id> - <reason>`, with ` (Developer-approved)` appended for over-cap approvals
  - `exit 1` (including contract breaches and an enabled line whose `Mutation Config` is missing, invalid, or does not resolve) -> `/pull-work` stops: it reverts every uncommitted change made by R128 rounds, leaves `Next: gate PNN`, commits nothing for the mutation step, and prints `Mutation stopped: <cause>` and `Log: <log>` (when a log exists), ending with `Continue: run /<A> in a fresh Conversation.` (the add-on's skill repairs its setup and `Mutation Config`).
  - `/pull-work` never edits the `Mutation Config`, and never classifies or retries an `exit 1`.
- Failure:
  - `exit 1` -> `Mutation Config` byte-identical, `git status --porcelain` empty, `Next` unchanged; the next `/pull-work` reruns the Gate.
- Examples:
  - Given an enabled line and a gate script that exits `0` with 3 files, 41 killed, 1 timeout, 0 survived, when the Gate finishes, then the Brief holds `Mutation: stryker-javascript - 3 files, 41 killed, 0 survived, 0 no coverage, score 100.0%` and `Review` starts.
  - Given a gate script that exits `1` with cause `@stryker-mutator/core is not installed`, when the Gate runs, then `/pull-work` prints `Mutation stopped: @stryker-mutator/core is not installed`, `Next` stays `gate P03`, the tree is clean, and the last line is `Continue: run /stryker-javascript in a fresh Conversation.` (failure).
  - Given `mutation: skipped - no Mutation Config at mutation.workflow.json`, when the Gate runs, then no gate script runs and the Brief prints `Mutation: skipped - no Mutation Config at mutation.workflow.json`.

### R128 - `exit 2` runs capped unit-suite-only `fix` rounds
- Rules:
  - On `exit 2`, `/pull-work` runs fix rounds. Each round adds one new `fix` Card (`Tier: senior`) to the phase file that names the round's target survivors (or the reviewer's critique), whose `Files` are only paths matching the result's `unitSuites`, and whose `Done when` is the full suite. The Card is dispatched once; it may claim a survivor `equivalent` with a reason instead of killing it.
  - After the Card's R98 checks pass, `/pull-work` reruns the gate script (R126). The round passes when the rerun exits `0`, or exits `2` with every survivor either claimed equivalent this run or already confirmed (R129); then `Mutation Reviewer` runs (R129). Otherwise the round fails.
  - A failed round is any of: the fix Card stops or fails a check (including a changed path outside `unitSuites`, an Oracle path, a tool config, production code, or the `Mutation Config`); the rerun leaves an unclaimed, unconfirmed survivor; `Mutation Reviewer` rejects the diff or finds a distinguishing input. A Card's own failed changes are reverted; diffs of earlier rounds stay uncommitted and are carried into the next round.
  - Retry cap: 2, shared by every kind of failed round, global in Workflow Core. The first round is free; each failed round spends 1 and starts a new round; a failed round with 0 retries left ends the loop. At most 3 rounds run per Gate run.
  - Unit-suite changes commit only after `Mutation Reviewer` approves: one commit `test(<slug>): kill PNN mutation survivors` holding the changed unit suites, `plan.md`, and the phase file; then the Gate continues to `Review` with R127's summary.
  - Exhaustion: every uncommitted change of every round is reverted; the last fix Card is `blocked` with a diagnosis listing the remaining survivor `id`s, the rounds run, and the reviewer's last critique; `Next: blocked SNN`; a `docs(<slug>)` commit holds `plan.md` and the phase file; the Brief repeats the survivors, attempts, and critique and ends with `Continue: run /work-planner <slug> in a fresh Conversation.`
  - A rerun that exits `1` follows R127's `exit 1` stop.
  - R99's escalation ladder does not apply to mutation fix Cards: a stop is a failed round, and each fix Card is dispatched once (within R99's two-dispatch limit).
- Failure:
  - exhaustion -> no unit-suite change committed; production code, Oracle paths, tool configs, and the `Mutation Config` equal HEAD before the Gate; `git status --porcelain` empty.
- Examples:
  - Given `exit 2` with survivor `src/total.mjs:12:9:ConditionalExpression`, when fix Card S08 adds a boundary assertion, the rerun exits `0`, and `Mutation Reviewer` approves, then HEAD is `test(calc): kill P03 mutation survivors` and `Review` starts.
  - Given S08 edits `src/total.mjs`, when its checks run, then the edit is reverted, 1 retry is spent, and round 2 starts with a new fix Card (failure).
  - Given three failed rounds in one Gate run, when the third fails, then no fourth Card is dispatched, the third fix Card is `blocked`, `tests/unit/` equals HEAD before the Gate, and the last line is `Continue: run /work-planner calc in a fresh Conversation.` (failure).

### R129 - `Mutation Reviewer` judges `exit 2` fixes and equivalence claims
- Rules:
  - `Mutation Reviewer` (`mutation-reviewer`) runs once per passing round (R128) and never otherwise: not on a first-run `exit 0`, not on `exit 1`, not on a failed round.
  - It receives the round's target survivors, the cumulative uncommitted unit-suite diff, and each equivalence claim with its reason; it may read production code; it changes no file.
  - It returns `approve` or `reject`. It rejects when any new assertion is brittle (pins incidental output such as formatting, ordering, or timing the spec does not require) or tautological (cannot fail for any production change). A rejection carries a critique naming each such assertion.
  - For each equivalence claim it searches for an input that makes the original and mutated code behave differently. Found -> the claim is rejected with that input. Not found -> the survivor is confirmed equivalent for the rest of the Gate run, with a one-line reason.
  - A run that returns no verdict counts as a rejection.
  - Waiver cap: 3 confirmed equivalents per Gate run, global in Workflow Core. Up to 3 -> waived and listed in the Brief (R127).
  - Over the cap -> `/pull-work` asks the Developer one question that lists every confirmed equivalent with its reason. `approve` -> all are waived, the R128 commit is made, the Gate continues, and the Brief marks them `(Developer-approved)`. `decline` -> R128's exhaustion outcome, with the over-cap equivalents in the diagnosis. With no Developer to answer (non-interactive run), `decline` applies.
- Failure:
  - rejection or found input -> the round fails (R128); nothing commits.
  - over-cap `decline` -> same state as R128 exhaustion.
- Examples:
  - Given a first Gate run that exits `0`, when the Gate finishes, then no `mutation-reviewer` dispatch occurred.
  - Given S08's new test asserts the full error text including a timestamp, when `Mutation Reviewer` runs, then it rejects with a critique naming that assertion and 1 retry is spent (failure).
  - Given a claim that `i < len` -> `i != len` is equivalent and the reviewer finds `len = -1` yields different behavior, when it returns, then the claim is rejected with input `len = -1` (failure).
  - Given 2 confirmed equivalents and an approved diff, when the Gate finishes, then the Brief lists 2 `Equivalent:` lines and no question is asked.
  - Given 4 confirmed equivalents, when the Developer answers `decline`, then the last fix Card is `blocked`, nothing from the rounds is committed, and the tree is clean (failure).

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
  - **Phase completion commit on the `Working Branch`**: after `Gate` and `Review` pass, `/pull-work` verifies `plan-check` (R15) and commits the completed Phase state on the `Working Branch` (`Next` set to `plan PNN+1`, `carry-forward`, or `done`; `## Carry-forward` kept when non-empty, omitted at `done`).
  - **Sibling mid-`Phase` hold**: if any modified `Product` on the `Working Branch` is still mid-`Phase`, `/pull-work` keeps the `Working Branch` open, asks no question, prints a brief naming each unfinished `Product` and its `Next` line, and stops cleanly.
  - **`Branch Landing` `Checkpoint`**: runs when all modified `Product`s on the `Working Branch` are green — both right after Phase completion and when `/pull-work` is invoked on a clean `Working Branch` with unlanded commits (`main..HEAD` non-empty) whose modified `Product`s are all already green (such as after a prior `hold`).
    - Before presenting the Checkpoint, if `main` moved ahead, merge `main` (R134) and re-verify green (`Gate` + `Review`); a conflict or failed re-verification stops before offering landing.
    - Present `Branch Landing` as one bundled Checkpoint (R23) showing: the `Working Branch` name, each modified `Product` with its completed Phase(s), green status, and `Next` line, whether `main` moved ahead, and the actions on approval (merge moved `main` if needed, squash-merge onto `main`, delete the `Working Branch`, and add one ref-sync commit when any modified `Plan` needs `Tests locked` or `Reconciled` updated).
    - Ask one question with two choices only: `approve` or `hold`.
  - **On `hold` (or a non-interactive Harness run with no Developer to answer)**: `main` is untouched, the `Working Branch` stays open and untouched, no squash-merge or deletion happens, and the brief notes that a later `/pull-work` will re-offer `Branch Landing`.
  - **On `approve`**:
    1. If `main` moved ahead while the Checkpoint waited, merge `main` into the `Working Branch` (R134) and re-verify green (`Gate` + `Review`), capped at 1 re-sync + re-verification pass per approval. A merge conflict stops per R134; a Gate or Review failure routes to normal `Triage` / `Review` on the `Working Branch`; if `main` moved again during that pass, stop without touching `main`, keep the `Working Branch` open, and tell the Developer to rerun `/pull-work` to re-sync and re-offer `Branch Landing`.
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
  - Given `standard`-lane `workflow-core` P11 passes `Gate` and `Review` on `workflow/workflow-core-p11` with `Next: done`, when the Developer answers `approve` at `Branch Landing`, then `main` holds `feat(workflow-core): land P11` (`M`) followed by `docs(workflow-core): sync plan refs after landing` updating `Tests locked` to `M`, `workflow/workflow-core-p11` is deleted, edits to locked `Oracle` paths are denied, and `/pull-work workflow-core` on `main` reports the Plan complete (`Next: done`).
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

### R137 - `main..HEAD` diff scoping for `Gate` mutation and `Review` on a `Working Branch`
- Rules:
  - On a `Working Branch`, `/pull-work` scopes both `Gate` mutation testing (R126) and `Review` (R122) against `main` (`main..HEAD`, using the synced `main` commit / `merge-base(main, HEAD)` so concurrent unmerged commits on `main` never pull untouched `main` files):
    - `Gate` mutation: invokes the resolved add-on's `scripts/mutation-gate.mjs` with `--since <ref>` referencing the synced `main` commit instead of `Phase base`, with zero changes to any `Language Add-on`.
    - `Review`: dispatches `code-review` with `git diff main..HEAD -- <pending cards' Files>` (equivalently `git diff main...HEAD -- <pending cards' Files>`), preserving the `Review pending` Cards' `Files` filter and the re-review current-file context.
  - Every file modified on the `Working Branch` and every resolved merge conflict whose content differs from `main` is verified (within the add-on's mutate scope for `Gate` mutation and within `Review pending` Cards' `Files` for `Review`); untouched files merged in from `main` (R134) are excluded from both.
  - `PLAN-FORMAT.md` marks `Phase base` optional/legacy (no longer used by `Gate` mutation or `Review` on a `Working Branch`); existing `plan.md` files that carry `Phase base` continue to run with zero manual edits.
  - Identical diff scoping applies across `Claude Code` and `Copilot CLI`, in Home and copy layouts.
- Failure:
  - passing `Phase base` instead of the synced `main` ref on a `Working Branch` -> pulls untouched merged `main` files into mutation or `Review` scope (violates R137).
  - dropping `-- <pending cards' Files>` from `Review`'s `main..HEAD` diff -> sweeps `Review: none` files into `code-review` (violates R137/Review scoping).
- Examples:
  - Given `workflow/calc-p02` modifies `src/total.mjs`, `main` merges an unrelated commit touching `src/format.mjs`, and R134 merges `main` cleanly into `workflow/calc-p02`, when `/pull-work calc` runs `Gate` mutation, then `--since` references synced `main`, `src/total.mjs` is mutated, `src/format.mjs` is excluded, and no `Language Add-on` file changed.
  - Given the same branch also resolved a merge conflict in `src/tax.mjs` (listed in a `Review: required` Card's `Files`) differently from `main`, when `/pull-work calc` runs `Gate` and `Review`, then `src/tax.mjs` is included in mutation and in `code-review`'s `main..HEAD -- <pending cards' Files>` diff while untouched `src/format.mjs` is excluded.
  - Given `workflow/calc-p02` edits `src/helper.mjs` (`Review: none`) and `src/parser.mjs` (`Review: required`), when `/pull-work calc` runs `Review`, then `code-review` receives `git diff main..HEAD -- src/parser.mjs` and does not receive `src/helper.mjs` (failure boundary: `Files` filter preserved).
  - Given an in-flight `plan.md` carrying `- Phase base: abc1234`, when `/work-planner` or `/pull-work` runs on a `Working Branch`, then it runs with zero manual edits and diffs against `main` instead of `abc1234`.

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
  - Human-facing prose doc: a Markdown file written for the Developer that no program and no agent reads as instructions. Examples: `README.md` files, `docs/**/*.md`, and `.github/agents/README.md`.
  - Machine- and agent-read files: `SKILL.md`, `*.agent.md`, skill `references/**`, `.github/user-interaction.md`, `.workflow/**`, scripts, configuration, and test files.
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
  - Safeguard: when the refresh commit changes only matched docs, `Gate` and `Review` do not rerun. When it changes any other path, `Gate` reruns for every modified `Product` before `Branch Landing` is presented.
  - The `Branch Landing` summary has one `Tracked Docs:` line:
    - `Tracked Docs: refreshed <path>, ...; unchanged <path>, ...` when matched docs exist.
    - `Tracked Docs: none tagged for <slug>, ...` when none match.
  - Re-offering `Branch Landing` after `hold` runs the refresh again. With no new branch changes, it finds 0 stale sections and makes 0 commits.
  - `/retire-product`'s `Branch Landing` (R143) runs the same refresh, using its resting target `Product`s as the modified `Product`s.
- Failure:
  - the refresh commit changed a non-doc path, and the `Gate` rerun fails -> landing is withheld as `refresh-gate-failed`; `main` is unchanged; the `Working Branch` stays open; normal `Triage` follows.
  - a commit hook rejects the refresh commit -> the skill fixes its own message and retries at most once. Otherwise it stops as `hook-rejected`, with the rewrites left on disk and `Branch Landing` not presented.
- Examples:
  - Given `workflow/workflow-core-p13` removes `/pull-work bug:`, and `README.md` (tag `workflow-core, home-repo-workflow`) still documents it under `## Commands` while `## Setup` is accurate, when `/pull-work workflow-core` prepares `Branch Landing`, then only `## Commands` is rewritten in one `docs(workflow-core): refresh tracked docs` commit, `Gate` does not rerun, and the summary shows `Tracked Docs: refreshed README.md`.
  - Given `docs/workflow-process.md` has no tag line, when the refresh runs, then that file is not read or changed.
  - Given the refresh commit also changed `.github/skills/pull-work/SKILL.md`, when `/pull-work` prepares `Branch Landing`, then `Gate` reruns first, and a failing `Gate` withholds landing (failure).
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
- Rules:
  - On demand: it loads only when `/retire-product` is invoked. No other skill, agent, or `.github/user-interaction.md` instructs loading or running it. It runs the same in `Claude Code` and `Copilot CLI`, in Home and copy layouts.
  - Preconditions are checked before the plan is built (failures below), including R143's target-activity stop.
  - Default sort:
    - An `R#` section governing machine- or agent-read files (R139) -> Move to the listed target whose spec shares the most touchpoints. Ties go to the first target listed. With 0 targets, it goes to Drop.
    - An `R#` governing only human-facing prose docs -> Drop.
    - A suite follows the `R#` whose scenarios it holds. A suite holding scenarios of both a Move `R#` and a Drop `R#` is moved, and the target-rule check flags it.
    - A support file follows the Move suites that reference it, directly or through other support files. It moves to every target those suites move to, one Move row per target. A support file that no Move suite references goes to Drop.
    - The outgoing spec and `Plan` folder are always Drop.
    - A `Tracked Doc` whose tag names the outgoing slug -> Keep. The outgoing slug is replaced by the resting targets (no duplicates). When no slug remains, the tag line is removed.
    - An outgoing `Oracle` path that also sits inside another `Product`'s `Oracle` -> `Keep: <path>: locked by <slug>`. It is never deleted or moved.
  - Leftover references: tracked files outside `.workflow/sessions/` and outside Drop rows are grepped for the outgoing slug, `<slug>-spec.md`, `.workflow/plans/<slug>`, and each outgoing `Oracle` path. An `Oracle` path matches only as a whole repository-root path: an outgoing `tests/acceptance` matches `tests/acceptance/a.test.mjs` but not `.github/tools/x/tests/acceptance` or `tests/acceptance-old`.
    - `report` rows: files under `.workflow/adr/`, `.workflow/incubations/`, `docs/research/`, and files locked by another `Product`; in every other file, lines that match only an `Oracle` path and do not name the slug, spec, or `Plan` folder.
    - `sweep` rows: in all other files, the lines that name the slug, spec, or `Plan` folder. Only these lines are rewritten or removed.
  - Target-rule check: each time the plan is printed or reprinted, every suite and support file in a Move row is checked against its current target. Each broken rule adds one finding to the row:
    - `R139`: the file holds a quoted string whose value is `docs`, starts with `docs/`, or is or ends with `README.md`. The evidence is that string.
    - `R126`: the new path is under `.github/`, and the file contains `stryker`, `gremlins`, or `cargo-mutants`, ignoring case. The evidence is the word as written.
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
  - Given `docs/walkthrough-node.md` is tagged `calc-repl-walkthroughs, workflow-core`, when `/retire-product calc-repl-walkthroughs` runs, then the plan shows `Retire calc-repl-walkthroughs (no resting target)`, `Move: - none`, `Keep: - docs/walkthrough-node.md: tag calc-repl-walkthroughs, workflow-core -> workflow-core`, and Drop rows for its spec, `Plan` folder, and `tests/acceptance`.
  - Given `/retire-product calc-repl-walkthroughs into calc-repl-walkthroughs`, when it runs, then it stops as `self-target` and nothing changes (failure).
  - Given `main` with an uncommitted `notes.txt`, when `/retire-product calc-repl-walkthroughs` runs, then it stops listing `notes.txt` before printing any plan (failure).
  - Given the printed plan, when the Developer answers `cancel`, then no branch exists and the working tree is unchanged (failure).
  - Given `tests/workflow-core/p01-s01.test.mjs` holds the only R29 and R30 scenarios and has `'docs/walkthrough-node.md'` on line 153, when `/retire-product workflow-core into workflow-core` prints its plan, then that suite's Move row includes `breaks: R139 docs/walkthrough-node.md line 153`, and `Untested after fold:` is `- none`.
  - Given that plan, when the Developer answers `approve`, then it prints `Approval refused: 1 Move rows break target rules; change each to -> drop, or cancel.`, reprints the plan, and no branch exists (failure).
  - Given that plan, when the Developer answers `tests/workflow-core/p01-s01.test.mjs -> drop`, then the suite is listed under `Drop:`, `Untested after fold:` lists `R29` and `R30` `-> workflow-core`, and a following `approve` proceeds.
  - Given that plan, when the Developer answers `tests/workflow-core/p01-s01.test.mjs -> move workflow-core`, then it prints `tests/workflow-core/p01-s01.test.mjs breaks workflow-core rules: R139 docs/walkthrough-node.md line 153` and the plan is unchanged (failure).
  - Given a Move suite whose new path is under `.github/tools/workflow-core/tests/acceptance/` and whose line 40 contains `Stryker`, when the plan prints, then its row includes `breaks: R126 Stryker line 40`.
  - Given a suite holding `R31-01` (Move to `workflow-core`) and `R35-02` on line 60, where R35 is a Drop `R#`, when the plan prints, then the suite is a Move row that includes `breaks: scenario R35-02 (drop) line 60`.
  - Given `tests/<slug>/support/helper.mjs` has no scenario ID and is imported by `tests/<slug>/p01-s01.test.mjs` (Move to `workflow-core`) and by `tests/<slug>/p02-s01.test.mjs` (Drop), when the plan prints, then `helper.mjs` has a Move row to `workflow-core`. When `p01-s01.test.mjs` is then changed to `-> drop`, the reprinted plan lists `helper.mjs` under `Drop:`.
  - Given a support file imported by Move suites going to `workflow-core` and to `workflow-check`, when the plan prints, then it has 2 Move rows, one per target.

### R142 - Approved `/retire-product` works on a `Working Branch` with no tombstones
- Rules:
  - After `approve`, in one pass:
    1. Cut `workflow/retire-<slug>` off clean `main`.
    2. Move rules: each moved `R#` section goes into its target spec in ascending `R#` order among the existing sections, with the same ID and title. Quality Threshold, External Constraint, `Left To Planning`, and `Assumptions` lines that cite only moved `R#`s move with it. The target's `## Sources` gains the outgoing `Product`'s Session files. No line names the outgoing `Product` as an origin ("from", "inherited", "formerly", or similar).
    3. Move suites and support files: each moved file goes to its new path inside a target `Oracle`. A support file with 2 or more target rows is written once per target. Inside each moved file, every reference to another file or to the repository root is rewritten so that it reaches the same place from the new path: the moved copy in the same target when that file moved there, otherwise its unchanged path. All other strings stay unchanged, and every moved suite passes as it did before the move. The target `Plan`'s `Oracle:` line gains each new path unless an existing path already covers it. Files already in a target `Oracle` are never edited.
    4. Each target `Plan`'s `Reconciled:` line is set so that `reconcile-check status <target>` reports `unchanged` on the `Working Branch`. `Tests locked:` lines are not changed before `Branch Landing`.
    5. Drop: the outgoing spec, `.workflow/plans/<slug>/`, and Drop suites and support files are deleted. No tombstone is added anywhere in `.workflow/`: no stub file, no retired-`Product` line, and no Glossary entry. `.workflow/sessions/` is unchanged.
    6. Keep: tag lines are rewritten as planned.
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
  - Given `calc-repl-walkthroughs` has `Next: plan P06`, when `/retire-product calc-repl-walkthroughs` prints its plan, then `Unfinished work:` lists `Next: plan P06`, and `approve` still proceeds.
  - Given a `skill-review` test fails at both synced `main` and `HEAD`, when verification runs, then `Branch Landing` is presented with that test under `Pre-existing holds:`.
  - Given a `home-repo-workflow` test passes at `main` but fails at `HEAD` after a sweep edit, when verification runs, then `Branch Landing` is not presented, the stop lists that test as `new-sibling-failure`, and the branch stays open (failure).
  - Given `/retire-product calc-repl-walkthroughs` passes verification, when the Developer answers `approve`, then `main` holds `refactor: retire calc-repl-walkthroughs` with 0 ref-sync commits, `workflow/retire-calc-repl-walkthroughs` is deleted, and `.workflow/specs/` has no `calc-repl-walkthroughs-spec.md`.

## Quality Thresholds
- Clean handoff -> given a clean tree at its start, `git status --porcelain` is empty when brain-storm, behavior-spec, the `planner` agent, `/work-planner`, `/pull-work`, or `/retire-product` stops, except while `/work-planner`'s Phase Review Checkpoint waits with acceptance tests awaiting approval or while `/work-planner`, `/pull-work`, or `/retire-product` stops on an unresolved `main` merge conflict (R134).
- Checkpoint cost -> a Checkpoint where the Developer names no items (or chooses `approve` / `hold` at `Branch Landing`) costs exactly 1 Developer question.
- Redirect cost -> a planning-due `/pull-work` with a slug, or with one candidate, ends in 1 turn with 0 questions, 0 commits, and 0 subagent dispatches.
- No cold start on small work -> a `small`-lane Phase and a `standard`-lane one-line `main` fix are executed with 0 `junior-engineer` or `senior-engineer` dispatches.
- Context zone (observational, not a Gate) -> on a `standard`-lane Phase of up to 9 Slices, each `/work-planner` and `/pull-work` Conversation peaks at 130K context tokens or fewer, read from the Phase's Conversation Logs.
- Touchpoint-scoped sibling-spec read -> when sibling `.workflow/specs/*.md` files yield 0 touchpoint grep hits, `behavior-spec` opens 0 sibling spec files; when hits occur, it opens only the matching section(s) rather than full-reading all sibling specs.
- Clean-Plan closing overhead -> when a `Plan`'s final `Phase` completes with `## Carry-forward` empty, `/pull-work` sets `Next: done` in that Phase's completion commit with 0 extra `/work-planner` runs and 0 `Carry-forward` closing ceremony (distinct from R135's `Branch Landing` Checkpoint and post-squash ref-sync commit).
- Clean mutation pass -> a Gate whose first gate run exits `0` makes 0 `mutation-reviewer` dispatches, 0 Developer questions about mutation, and adds at most 2 `Mutation` lines to the Brief.
- Native logs stay off the context -> the gate script's stdout is 1 line; the full native log exists on disk at the result's `log` path after every run that reports one.
- Bounded mutation repair -> at most 3 fix rounds and 3 `mutation-reviewer` dispatches per Gate run.
- Zero manual branch or ref cleanup -> across an approved `Working Branch` lifecycle (single- or multi-`Product`, multi-`Conversation`, either `Harness`), 0 Git worktrees are created, 0 manual branch deletions are required after `Branch Landing`, and 0 manual `Tests locked` or `Reconciled` edits are required on `main`.
- No routine `Product` detours -> a `/behavior-spec` run into an existing `Product` asks 0 `Product` questions and prints exactly 1 `Placement:` line.
- Tag-scoped doc refresh -> each `Branch Landing` presentation opens 0 Markdown files without a matching tag line and makes at most 1 refresh commit.
- No everyday cost for `/retire-product` -> 0 other Workflow Core skill, agent, or `.github/user-interaction.md` files instruct loading or running it.
- Read-only blast radius -> until `approve`, `/retire-product` leaves `git status --porcelain`, `HEAD`, and the local branch list unchanged.

## External Constraints
- Session and Glossary formats - owner: brain-storm.
- Plan and phase formats - owner: work-planner.
- Commit Message Rules - owner: conventional-commit skill.
- The workflow runs in a git repository; commits are the handoff between stages and between Conversations - Preflight and Commits of both commands.
- The Workflow Core is copied into target repositories without `AGENTS.md` and must not depend on it - session constraint; `onboard-project` and `agents-md` may name it per R22 but still run without it.
- No user steps beyond existing Checkpoints (`Setup-Card Approval`, `Phase Review`, `Revise` `ADR candidate`, and `Branch Landing`) - session constraint; the `/work-planner` -> `/pull-work` hand-off is a command, not a Checkpoint. Exceptions settled by `context-2026-12-06-0922.md`: R17's Plan-time mutation question and R129's over-cap question. Exceptions settled by `context-2026-12-08-1611.md`: R138's new-`Product` stop and R141's blast-radius approval; `/retire-product` also presents `Branch Landing` (R143).
- Plain Git branches only (zero Git worktrees), with full parity across `Claude Code` and `Copilot CLI` in Home and copy layouts - `context-2026-12-07-2004.md`.
- `guard-locked-tests.mjs` and `reconcile-check.mjs` stay untouched; ref-sync on `main` keeps commit refs valid after squash-merge - `context-2026-12-07-2004.md`.
- Branch trust boundary: never auto-stash, force-push, switch on a dirty tree, auto-resolve merge conflicts, or squash-merge/delete a `Working Branch` without explicit `Developer` approval at `Branch Landing` - `context-2026-12-07-2004.md`.
- `Working Branch` changes (R133-R137) leave `Language Add-ons` (`home-repo-workflow`) untouched - `context-2026-12-07-2004.md`.
- `Tracked Doc`s are found only by grepping their tag line; `.workflow/` holds no doc lists - `context-2026-12-08-1611.md`.
- `.workflow/sessions/` is never edited; retirement leaves no tombstones or provenance notes - `context-2026-12-08-1611.md`.
- Trust boundary: `/behavior-spec` never overrules the Developer's final call on a new `Product`; `/retire-product` edits nothing before approval and never unlocks untouched sibling `Oracle`s; a doc refresh that touches any non-doc file reruns `Gate` - `context-2026-12-08-1611.md`.
- `Tracked Doc` tag syntax is a CommonMark HTML comment - CommonMark.
- The `Mutation Contract` fits StrykerJS, Stryker.NET, Gremlins (Go), and `cargo-mutants` (Rust): `diff` optional, one `survived` status allowed when a tool does not split coverage - `context-2026-12-06-0922.md`.
- The retry and waiver caps live only in Workflow Core; no per-repo override - `context-2026-12-06-0922.md`.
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
- Copilot CLI uses its built-in `code-review` agent while Claude Code uses Workflow Core's `.github/agents/code-review.agent.md` - `home-repo-workflow-spec.md` R43.
- Step 1 review probes run outside the locked `Oracle` and are deleted before any commit so `Tests locked` stays intact - `context-2026-12-02-2019.md`.
- The Update Script mirrors installed files, deleting ones the source no longer ships - home-repo-workflow R36.
- Language Add-on internals (tool setup, Run Completeness rules, `Mutation Config` writes, `exit 1` repairs, trace scripts) are out of scope here; only the `Mutation Contract` they implement is specified - session scope; the add-ons belong to home-repo-workflow R45, R130-R132.

## Product Interfaces
- `/brain-storm <idea>`, `/behavior-spec [<slug>]`, `/work-planner [<slug>] [bug: <description>]`, and `/pull-work [<slug>]` (a `bug:` argument is redirected, R93): the commands the Developer runs; behavior as specified above.
- The `planner`, `junior-engineer`, `senior-engineer`, `code-review`, and `mutation-reviewer` agents: dispatchable by name in both Harnesses and layouts (with Copilot CLI using its built-in `code-review` per `home-repo-workflow-spec.md` R43).
- `Mutation Config` (`mutation.workflow.json`): the file format in R126, written by mutation add-ons and by `/work-planner` (`none` only).
- `Mutation Contract`: the add-on folder shape, gate-script invocation, exit codes, and gate result in R126, implemented by every mutation Language Add-on.
- `/retire-product <slug> [into <target>[, <target>...]]`: the on-demand command in R141-R143.
- `Tracked Doc` tag line (`<!-- tracked-doc: <slug>[, <slug>...] -->`): the format in R139, written by every `Product`'s Cards and read by R140's refresh and R141's Keep rows.

## Left To Planning
- Location and name of the user-interaction rules file, and how skills refer to it.
- How the plan records its reconcile point, and how the spec comparison runs.
- How Known Failures reach the traceability command.
- How resolution scans the trusted roots and reads the `Mutation stack` line (R126), and which commit `/pull-work` passes as `--since`, within R126's rule.
- The `mutation-reviewer` instruction text, model pins within the Mid tier at medium reasoning effort, and how fix-round state (claims, confirmed equivalents, spent retries) is carried between rounds.
- Exact wording of R17's question and of the fix Card's target and critique lines.
- Whether a gate-script run gets a time limit.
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
- Whether `Working Branch` detection, `main` sync, modified-`Product` detection, and ref-sync live in `route.mjs`, a new helper script under `.github/skills/pull-work/scripts/`, or skill instructions.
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

## Assumptions
- R142: `/work-planner` and `/pull-work` ignore and stop on `workflow/retire-*` branches - otherwise R133's detection (a branch that modifies the target's `plan.md`) would let `/pull-work` offer `Branch Landing` without R143's sibling and `workflow-check` checks, contradicting R143, where `/retire-product` presents its own `Branch Landing`.
- R142: `/retire-product` edits target `Plan`s' `Oracle:` and `Reconciled:` lines on the `Working Branch`, and sets `Reconciled` so the target stays green - the session's "moves chosen suites into target `Oracle`s" needs the `Oracle:` line, and without a `Reconciled` move `reconcile-check` reports `changed` and R135 holds landing; R135's ref-sync later moves both to `M`.
- R142: moved suites become new files in the target `Oracle`, files already locked there are never edited, and a step that cannot complete reverts to `main` with no branch left - the guard (`guard-locked-tests.mjs`) denies only edits to files tracked at a lock ref, so this keeps sibling and target locks denied with no guard change and leaves a clean tree.
- R141, R143: `/retire-product` starts only on clean `main` (or resumes on `workflow/retire-<slug>`), and stops on a target whose spec is unreconciled - starting on another `Working Branch` would mix unrelated work into the squash, and moving `Reconciled` over unreconciled changes would hide them from `/work-planner`.
- R143: a new sibling failure means a test (file path plus test name) that fails at `HEAD` but not at the synced `main` commit - compares like with like after R134's sync, so failures caused by `main` alone count as pre-existing holds.
- R143: retirement verification runs no mutation and no `code-review` - retirement moves suites and specs, not product code; sibling and target suites plus `workflow-check` cover the fallout the session names.
- R141: default sort sends machine- and agent-read `R#`s to Move (by most shared touchpoints) and prose-only `R#`s to Drop; a suite with mixed scenarios moves but is flagged by the `scenario` rule; a path also locked by another `Product` is kept - follows R139's split and the session's "never unlocks untouched sibling `Oracle`s".
- R141: the target-rule check runs at plan time and on every reprint, not at apply time or in R143 - nothing changes between approval and the move, so a plan-time finding needs no rollback and no new stop code.
- R141: only script-checkable rules count (R139 doc strings, R126 tool names under `.github/`, and scenario IDs owned by the target); a target `Plan`'s pinned Decisions and Invariants and its file-naming conventions do not - Plan prose cannot be checked by a script, and `/retire-product` chooses new paths itself.
- R141: any quoted `docs`, `docs/...`, or `README.md` string counts as R139, even in a suite that reads only a tag line - the fold rewrites the outgoing slug out of every tag line, so a moved tag-line test would fail anyway; a false positive costs one `-> drop`.
- R141: R126 applies to any new path under `.github/`, in any repository - the rule is cheap, and a flagged row is visible before approval.
- R141: scenario IDs are matched only as `R<n>-<nn>`; quality-threshold tags such as `[Q-...]` are not checked - they cite no `R#`, and the R139 check catches the prose-reading ones (for example `[Q-zero-vocabulary-drift]`'s `docs` string).
- R141: a support file referenced by Move suites going to 2 or more targets is copied into each - each target `Oracle` stays self-contained, with no cross-`Product` import.
- R141, R143: `Untested after fold:` is information only - the Developer has already acknowledged the loss with `-> drop`, and filling the gap is ordinary `/work-planner <target>` work.
- R141: approval accepts `approve`, `cancel`, or named row changes, and reprints the plan after each change - mirrors R23's "approve all or name items" so the Developer fixes one row without rerunning.
- R141: `report`-only references are in `.workflow/adr/`, `.workflow/incubations/`, `docs/research/`, and files locked by other `Product`s - ADRs and incubations are point-in-time records and research notes are not live docs (R100's former live-doc rule), and locked files cannot be edited.
- R141: a Keep doc whose tag would have no slug left loses its tag line - with 0 resting targets there is no owner to refresh it, and an empty tag line has no meaning.
- R142: moved `R#` sections keep their IDs, go in ascending `R#` order, and the target's `## Sources` gains the outgoing Session files - "never renumber", and `/behavior-spec` needs the Sessions to amend those `R#`s later; a Sources entry is not a provenance note.
- R142, R143: commit and squash subjects `refactor: retire <slug>` and `refactor: fold <slug> into <t1>, <t2>` - conventional-commit Message Rules; R135's `feat(<slug>): land PNN` assumes a Phase, and a retirement has none.
- R138: a new `Product` is detected by an absent target spec while at least 1 other spec exists, and the recommendation is `fold into` whenever no independent live `Product Interface` is found - the amended `Product` Glossary term requires an independent interface.
- R138: the `Placement:` line is the first line of the exit brief - "one-line placement summary" with no extra question.
- R139: the tag line is `<!-- tracked-doc: <slugs> -->`, at most 1 per file, and acceptance tests may read only that line - CommonMark comments are hidden when rendered, and one line keeps the grep exact and gives R47, R100, and R144 a shared format.
- R140: staleness is per section (heading to next same-or-higher heading), measured against the modified `Product`s' `main..HEAD` diff - "refreshes only stale sections" needs a unit, and the branch diff is what changed.
- R140: refresh commit subjects are `docs(<slug>): refresh tracked docs` / `docs: refresh tracked docs`, and the refresh reruns on each re-offer - conventional-commit rules; a re-offer with no new commits finds nothing stale, so it costs no commit.
- R100: the stale-term check covers `.github/skills/**`, `.github/agents/*.agent.md`, and `PHASE-FORMAT.md`, and no longer covers `language-addons/**` or `.workflow/language.md` - the session names "skills, agents, and `PHASE-FORMAT.md`"; add-ons belong to `home-repo-workflow`.
- R133: `Working Branch`es created from `main` use the naming pattern `workflow/<slug>-p<NN>` (lowercase `<slug>` and two-digit Phase number) - gives a distinct `workflow/` namespace for branch detection, names the initiating `Product` and starting Phase, and keeps stale branches from silently colliding with a new Phase.
- R133: when resuming from `main` with `<slug>`, branch detection matches local `workflow/<slug>` / `workflow/<slug>-*` branches and any local `workflow/*` branch whose `main..branch` diff touches `.workflow/plans/<slug>/plan.md`; without `<slug>`, it considers all local `workflow/*` branches - finds both single-`Product` and coupled multi-`Product` branches without guessing when 2+ match.
- R133: metadata-only `main` operations (`Reconcile` with no new work, `Carry-forward` clearing/closing on `main` adding no Phase, `Plan` baseline halt before `PNN` starts) and read-only stops stay on `main` without cutting a branch, while an in-flight legacy `Plan` with executable `Next` on `main` is stopped rather than executed on `main` - keeps `main` free of active `Phase` work without creating empty branches.
- R134: on a `Working Branch` carrying expected Preflight uncommitted files (Phase Review tests awaiting approval, interrupted `setup` Card or `running` slice `Files`), `main` sync is skipped on that entry - honors "clean `Working Branch`" in R134 and avoids disturbing uncommitted work; `main` still syncs once clean before `Branch Landing`.
- R135: a modified `Product` at `Next: carry-forward` (final Phase passed `Gate` and `Review`, closing hold in `## Carry-forward`) counts as green/landable alongside `Next: done` and `Next: plan PNN+1` (preserving `Next: carry-forward` and `## Carry-forward` on `main`), whereas `Next: carry-forward PNN` and any unreconciled spec change count as mid-`Phase` - matches R135's rule holding landing only when a modified `Product` is mid-`Phase` and avoids trapping completed Plans on an open branch; the Developer can still choose `hold` to resolve holds on the branch.
- R135, R93: on a clean `Working Branch` with unlanded commits (`main..HEAD` non-empty) where all modified `Product`s are green, `/pull-work` runs `Branch Landing` instead of redirecting `Next: plan PNN+1` / `carry-forward` or stopping on `Next: done` - required for post-`hold` re-entry ("a later `/pull-work` re-offers `Branch Landing`").
- R135: post-approval `main` re-sync and re-verification is capped at 1 pass per `Branch Landing` approval, and a non-interactive run defaults to `hold` - keeps the landing loop bounded (R118) and upholds the trust boundary prohibiting landing or branch deletion without explicit Developer approval.
- R135: squash-merge commits use `feat(<slug>): land PNN` (or `feat: land <slug1> PNN, <slug2> PMM` for coupled `Product`s) and ref-sync commits use `docs(<slug>): sync plan refs after landing` (or `docs: sync plan refs after landing`), deleting the `Working Branch` only after `M` succeeds on `main` - conforms to `conventional-commit` Message Rules, gives stable markers for R16, and prevents branch loss on a hook rejection.
- R137: `Gate` mutation `--since` passes the synced `main` commit (`merge-base(main, HEAD)`, which equals `main` after sync) and `Review` passes `git diff main..HEAD -- <pending cards' Files>` (equivalently `main...HEAD`) while `PLAN-FORMAT.md` marks `Phase base` optional/legacy - verified against `language-addons/*/scripts/mutation-gate.mjs` (`git diff --name-only --relative --diff-filter=AMR <since> --`) and `pull-work/SKILL.md` so untouched merged or concurrent `main` files are excluded, `Review: required` file filtering is preserved, and legacy `plan.md` files need zero manual edits.
- R128, R129: retry cap 2 (at most 3 fix rounds) and waiver cap 3 per Gate run - Developer's answer to Q1 (start with these, adjust from use).
- R129: over the waiver cap, one Developer question approves or declines; decline and non-interactive runs end as R128 exhaustion - Developer's answer to Q2.
- R128: a fix round passes only when every remaining survivor is claimed or confirmed equivalent; one `mutation-reviewer` dispatch per passing round, none on failed rounds - keeps a clean `exit 0` and failed rounds free of reviewer tokens.
- R128: diffs accumulate uncommitted across rounds and commit once after approval; exhaustion and `exit 1` revert them all - "unapproved diffs never commit" and the clean-tree handoff.
- R128: exhaustion ends as a `blocked` fix Card handed to `/work-planner` (Revise) - reuses R99's blocked path, so a rerun of `/pull-work` never loops on the same survivors.
- R128: mutation fix Cards are `senior`, one Card per round, dispatched once, outside R99's ladder - killing a mutant without brittle assertions and claiming equivalence need judgment; one dispatch per Card keeps R99's two-dispatch limit.
- R128: fix Card `Files` are limited to the gate result's `unitSuites` - Workflow Core is tool-blind and learns the unit-suite paths only from the add-on.
- R128: approved fixes commit as `test(<slug>): kill PNN mutation survivors` - a stable marker for R16 under conventional-commit's `test` type.
- R126: `Mutation Config` file is `mutation.workflow.json` at the repo root - the Glossary places it at the root; the `.workflow.json` suffix marks it as workflow-owned and avoids colliding with tool configs such as `stryker.config.json`.
- R126: `none` is written `{"addon": "none"}` and `args` cannot hold `--since` - one shape for both cases; Workflow Core owns `--since`.
- R126: add-ons are identified by a `- **Mutation stack:** <id>` line in `SKILL.md` and a gate script at `scripts/mutation-gate.mjs` - calibrated from the current `stryker-*` add-ons, which already use both.
- R126: in the copy layout the trusted root is `.github/skills/`; in the Home layout only `$WORKFLOW_HOME/.workflow-core/language-addons/` - the copy layout has no other place for add-ons, and the Home layout must not trust Project Repo content; "Project Repos hold no gate scripts" therefore means none outside a copied add-on.
- R126: exit `2` means at least one unkilled mutant in the Phase's changed files, not a score below a threshold - survivors are fixed inside `/pull-work` and equivalents are waived by count, so no score threshold remains.
- R126: survivor `id`s stay the same across reruns while the production file is unchanged - fix Cards never edit production code, so confirmed equivalents can be matched on rerun.
- R126: gate-script output must not dirty the tree, and a run that does is a contract breach - the clean-handoff threshold; current add-ons already write logs under git-ignored `reports/`.
- R126, R127: contract breaches are handled as `exit 1` with a named cause - one stop path, and the add-on skill owns repairs.
- R127: `exit 1` keeps `Next: gate PNN` and hands off with `Continue: run /<A> in a fresh Conversation.` - the add-on skill name equals the logical add-on name; rerunning `/pull-work` after repair resumes the Gate.
- R127: score = (killed + timeout) / (killed + timeout + survived + noCoverage), computed by Workflow Core - the formula in today's mutation protocol, kept tool-neutral.
- R17: the question is asked in Plan mode before files are written, not bundled into Phase Review - the Session places it at Plan time, and `exit` before acceptance tests exist wastes no work.
- R17: an invalid `Mutation Config` is handled like a missing one, and a missing `AGENTS.md` or `Stack:` statement like a mismatch - each still asks and defaults to continue, so Workflow Core runs without `AGENTS.md`.
- R17: non-interactive runs take the default (`continue without mutation`) - the Session's default.
- R17: legacy `unsupported for` lines count as `skipped`, and legacy command lines count as enabled but are never run - zero manual edits on in-flight Plans without running Project Repo commands.
- R17: `senior` and `main` Cards keep `Review: required - no mutation gate` when mutation is `none` or `skipped` - carried over from the earlier R17; review is then the only check beyond the tests.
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
- R23: `.github/user-interaction.md` preserves lowercase `setup-card approval` while adding `Branch Landing` and removing the blanket question-free Phase completion stop rule - preserves locked `[R23-02]` and `workflow-core` R32 compatibility.
- R22: rules content is AGENTS.md's User Interaction section; subagents never ask - the rules being moved; subagents already stop and report.
- R22: the `AGENTS.md` ban is narrowed to an allow-list of `onboard-project` and `agents-md` - their purpose is the Project Repo's `AGENTS.md`, and skill discovery locations are imposed by the Harnesses.
- R14: a Known Failure is excluded only before its owning phase; a passing one does not fail - "owning later phase" in the Glossary; debt fixed incidentally is not a defect.
- R14: applies to the Workflow Core's Gate and trace script; Language Add-on trace scripts are out of scope - Session scope.
- R15: partial coverage stays in the gap with a marker, and the gap reads `none` at `done` - matches PLAN-FORMAT's `R2 partial` example.
- R29: the Glossary has no exact term count; R29 requires only the 13 added terms, `Slice`/`Card` separation, and zero error Findings on `.workflow/language.md` - the Session's "total 28" described the Glossary when that Session was settled, and the later final Session `context-2026-11-25-1955.md` grew it to 35 terms. Pinning any exact count would make R29 fail every time a later Session adds a term.
- R30: "prior Session" means the four Session files in this spec's Session Chain; Session files added later are allowed - `brain-storm` adds a new Session file for each Session, and `context-2026-11-25-1955.md` was added rather than edited.
- R30: zero internal relative links inside `language-addons/` needed updating during the rename - verified across all 17 files in `language-skills/` at rename time: none referenced `language-skills/`.
- R33: `.workflow/language.md` is passed by path (not inline) to `test-author` and `test-reviewer` by both `work-planner` (Phase Review) and `pull-work` (Fixture Repair) - matches how both callers already pass the spec path, avoids duplicating Glossary content in prompts, and both agents have `read` access.
