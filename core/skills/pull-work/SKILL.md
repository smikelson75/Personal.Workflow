---
name: pull-work
description: "Pull the next work item from the plan and run the workflow until it is done or the user is needed: clean-tree check, dispatch, commits, gate, three-lens review."
argument-hint: "Optional: the artifact slug when more than one plan is open. Plan with /work-planner."
user-invocable: true
---

# Pull Work

Question rules: follow `.github/user-interaction.md`.
Core paths: when the environment variable WORKFLOW_HOME is set (Home layout), read each Workflow Core path written here as follows: .github/skills/ is $WORKFLOW_HOME/.claude/skills/, .github/agents/ is $WORKFLOW_HOME/.claude/agents/, .github/tools/ is $WORKFLOW_HOME/.workflow-core/tools/, .github/hooks/ is $WORKFLOW_HOME/.workflow-core/hooks/, .github/user-interaction.md is $WORKFLOW_HOME/.workflow-core/user-interaction.md; run every command from the Project Repo root and never from $WORKFLOW_HOME. Without WORKFLOW_HOME (copy layout) read the paths as written.

The execution command. Each run decides its step with one script, then runs execution steps back to back until it reaches a point in Escalate Only, planning is due, or the active phase completes. Never wait for "go ahead" between steps; the `Next` line is the instruction. Planning (Plan, Phase Review, Revise, Reconcile, Defect, setup Cards) belongs to `/work-planner` ([work-planner](../work-planner/SKILL.md)); this skill never runs it.

Formats live with `work-planner`: [PLAN-FORMAT](../work-planner/references/PLAN-FORMAT.md) and [PHASE-FORMAT](../work-planner/references/PHASE-FORMAT.md).

Required input: `.workflow/language.md` (product vocabulary).

## Preflight

Run `node .github/skills/pull-work/scripts/route.mjs pull-work <arguments>` as a command, not reasoning; it checks the arguments, the Glossary, the selected plan, whether planning is due, and the working tree: exit 2 prints its stderr usage line and stops; exit 3 prints its stdout verbatim and stops with no question, change, commit, or dispatch (this covers a missing Glossary, a defect report, due planning, a complete plan, and uncommitted changes the plan does not expect); exit 4 asks one question listing each candidate line (`<slug>` and its `Next`), then reruns with the chosen slug; exit 0 prints JSON whose `mode` picks the step in Route.
On any exit, `route.mjs` may print `Switched to Working Branch <branch>.` and `Merged main into <branch> (<sha>).` on stderr; copy those lines into the brief.

## Route

| `mode` | Step |
|---|---|
| `dispatch` | Dispatch |
| `fixture-repair` | Fixture Repair |
| `gate` | Gate |
| `review` | Review |
| `triage` | Triage |
| `landing` | Branch Landing |

After each step, re-read `Next` and route again. Stop when:

- the next step needs the user (Escalate Only); ask the one question and wait
- a step sets `Next` to `phase review PNN` or `blocked SNN`, or a phase completes with `Next: plan PNN+1` or `Next: carry-forward`, or Branch Landing finishes or holds on a sibling: commit, give the brief, and end with the Continue line (Brief), because planning runs in `/work-planner` in a fresh Conversation, which costs less than carrying this one's context
- `Next` is `done`: give the brief with no Continue line

## Commits

Commit at every execution transition, without asking: a passing gate or a completed slice is the permission. Planning commits are in `work-planner`'s Commits. Stage only the transition's paths, never `git add -A`. Every commit also carries the `.workflow/` files the transition changed (`plan.md`, the phase file, new ADRs), except that lock commits hold `plan.md` back for the follow-up commit. Messages follow [conventional-commit](../conventional-commit/SKILL.md)'s Message Rules, with the plan's slug as scope.

| Transition | Paths besides `.workflow/` | Message |
|---|---|---|
| existing files formatted before a Dispatch (made by focused-lint.mjs, or by mutation-round.mjs in a mutation fix round) | the formatted files only, with no .workflow/ file | `style(<slug>): format files for SNN` |
| slice completed | the card's `Files` | `feat(<slug>): <slice name>`; `fix` for `fix` cards |
| mutation survivors killed (Mutation Fix Rounds exit 0) | the changed unit suites, `.workflow/mutation-waivers.json` when the script wrote it | `test(<slug>): kill PNN mutation survivors` |
| mutation fixes blocked (Mutation Fix Rounds exit 5) | `.workflow/mutation-waivers.json` when the script wrote it | `docs(<slug>): block SNN mutation fixes` |
| Fixture Repair passed | the card's `Acceptance tests` (without `plan.md`) | `test(<slug>): repair fixtures for <SMM>`, or `test(<slug>): add regression cases for <SMM>` for `Scope: regression` |
| then | none; `plan.md` records that commit as `Tests locked` | `docs(<slug>): relock tests after <SMM>` |
| Fixture Repair failed, review routed to triage, slice blocked, phase completed | none | `docs(<slug>): <what changed>` |
| gate or deferred suite run routed to triage | none | `docs(<slug>): triage PNN` |
| Tracked Doc refresh (before Branch Landing) | matched Tracked Docs | `docs(<slug>): refresh tracked docs` (or `docs: refresh tracked docs` for 2+ Products) |
| Branch Landing approved (made by `land.mjs`) | none | `feat(<slug>): land PNN` |
| then (made by `land.mjs`) | `plan.md` refs | `docs(<slug>): sync plan refs after landing` |

Moving the lock takes two commits because a commit cannot record its own hash. Once a transition's commits are done, `git status --porcelain` may list only the `Files` of other slices still `in progress`, plus the paths named by `Changed during the mutation run:` and any path the mutation step leaves in place because its rounds did not change it, which stay in place. After a formatting commit, `git status --porcelain` may also list `plan.md` and the phase file, which hold the `in progress` status of Cards of the same batch; never revert them or set a slice `blocked` for them. Anything else means a slice wrote outside its `Files`: revert those paths and set that slice `blocked`. Never revert the excepted paths or set a slice `blocked` for them. Nested Git repositories named by `Left in place:` lines are also excepted. `git status --porcelain` may list them as paths. Never revert them or set a slice `blocked` for them.

Clean handoff: every stop leaves `git status --porcelain` empty, except the tests awaiting approval at Phase Review (Preflight), or while a stop leaves an unresolved `main` merge conflict in progress (R134). The paths named by `Changed during the mutation run:`, and any path the mutation step leaves in place because its rounds did not change it, are also excepted (R126, R127). A nested Git repository named by a `Left in place:` line is also excepted (R99).

## Dispatch (`Next: PNN S..` or `running ...`)

One card at a time per implementer; never fold several cards into one pass. For each slice listed in `Next`:

1. If the slice is `running` from an interrupted run, or returns to `ready` after being `blocked`, run its materialized `Done when` command first. Exit 0 goes straight to step 5. Otherwise, skip the `create`-path check below, since partial work may exist, and re-dispatch noting that.
2. Run the card's Pre-Dispatch Check (PHASE-FORMAT), whose test part is `node .github/skills/pull-work/scripts/done-when.mjs before <slug> <PNN> <SNN>`. For a `build` Card, the `before` command must show that at least one fails; if every scenario passes, set the slice `blocked` and dispatch no engineer. On any other miss, set the slice `blocked`. When `before` exits 3 with `done-when: no usable runner - <reason>`, print that line and stop: the Card is not dispatched, and the phase file and `Next` stay unchanged.
3. Materialize the `Done when` command (PHASE-FORMAT), run `node .github/skills/pull-work/scripts/done-when.mjs tap --card <slug> <PNN> <SNN> --exclude "<IDs>"` (`<IDs>` = the exclusion scenario IDs joined by `|`; leave out `--exclude "<IDs>"` when nothing is excluded; whenever `senior-engineer` gets the Card, add `--engineer senior` to `tap --card`) and send its output lines as the materialized `Done when`, and set the slice `in progress`.
4. Route by `Tier`:
   - `junior`: send the card verbatim to `junior-engineer`, adding only the materialized command. A card with the former value `delegate` is a `junior` card; edit no phase file.
   - `senior`: send the card verbatim to `senior-engineer`, adding only the materialized command. `junior` and `senior` cards whose `Files` don't overlap run in parallel.
   - `main`: implement it inline in this session, with no engineer agent, under the rules in `.github/agents/junior-engineer.agent.md`. Never implement a `junior` or `senior` card inline.
5. Verify with commands after every card: rerun the same `Done when` command as step 3, with nothing wider (exit 0 with the expected test count), run `git diff --exit-code <Tests locked> -- <Oracle>` (`HEAD` in the `small` lane), and run `node .github/skills/pull-work/scripts/card-check.mjs <slug> <SNN>`. Any failure is a stop (Escalation). This rerun decides the result; an engineer's reported exit code, or `Exit code: not read`, never counts as a pass.
6. For a passing `junior` or `senior` card, run `node .github/skills/pull-work/scripts/fixture-leak.mjs --spec <spec> --phase <phase file> --card <SNN> --tests <card's Acceptance tests> --src <card's Files>`. Exit 1 prints its hits in the Brief and sets no `Review` line; the slice still completes.
7. Set the slice `completed`, recompute `Next`, run `- Lint record:` of this section for it before the commit, and commit.

- Lint setup: before every Dispatch of a Card, also of a Fixture Repair Card, an escalated Card, and a retry, run `node .github/skills/pull-work/scripts/focused-lint.mjs ready pull-work <slug>`; exit 0 continues; on exit 3 print its lines verbatim and stop: the Card is not dispatched, the phase file and `Next` stay unchanged, nothing is committed, and no question is asked. On a later Dispatch of the same Card, the Card is reverted first as its stop orders, and its uncommitted `in progress` status goes back to HEAD. Mutation fix Cards need no such run, because `mutation-round.mjs` does it.
- Formatting: before every Dispatch of a Card, also of an escalated Card and a retry, run `node .github/skills/pull-work/scripts/focused-lint.mjs format <slug> <PNN> <SNN>` after the path checks of step 2 and before its `done-when.mjs before` command. Every Card of a parallel batch is formatted before the first Dispatch of the batch. Exit 0 continues; copy a `Formatted:` or `Formatting skipped:` line into the Brief. Exit 1 and exit 3 print their lines verbatim and stop as `- Lint setup:` does. The commit asks nothing and stays when the Card later stops, is reverted, or is `blocked`. Mutation fix Cards need no such run, because `mutation-round.mjs` does it.
- Old lint errors: with a `Lint Config`, before a `Review` fix Card is committed, run `node .github/skills/pull-work/scripts/focused-lint.mjs old pull-work <slug> <Files paths>`, and for a retry with its `Files add:` paths only; on exit 1 each printed line, without `Old lint error: `, becomes a sub-bullet of the Card's `Old lint fixes` field; no cleanup Card is planned and no question is asked; exit 3 prints its lines and stops as the Lint setup stop does. Mutation fix Cards need no such run, because `mutation-round.mjs` does it.
- Lint record: with a `Lint Config`, run `node .github/skills/pull-work/scripts/focused-lint.mjs record <slug> <PNN> <SNN>` once for each Card whose checks passed, before the commit that completes it, and commit the field it writes with the phase file. For each engineer stop that lint caused, run it with `--stop` once, before the Card's next Dispatch or its blocked commit: step 5's rerun printed a `lint:`, `format:`, or `exception:` line, or the stop report names such a line or an old lint error that the Card does not name. A stop of a mutation fix Card counts too, also when its round fails on such a line. A `main` Card's stop is no engineer stop. Exit 3 prints its lines in the Brief and stops no Card. It asks no question.
- Cleanup Card: a `fix` Card with `Restores: cleanup - old lint errors in <path>` changes no behavior; its `Suites` pass before and after it. When a locked test fails after it, here or at the `Gate`, the cleanup is wrong: it is redone so that the test passes unchanged, or the line gets a `Lint Exception` within the engineer's limits; the locked test is never changed.
- Older tests: a break outside the Card's own tests does not stop the Card; it goes to `Triage`.

When a `Scope: fixture` or `Scope: regression` card is `planned`, set `Next: fixture repair SNN` for the lowest such card before dispatching slices that wait on it. When nothing is `ready` or `in progress` and other `planned` cards remain, set `Next: phase review PNN`, also a card held by a contradiction on the header's Card Check line. When every slice is `completed`, set the phase `gating` and `Next: gate PNN`.

## Escalation

A stop is an agent stop, a failed check in Dispatch step 5, or an out-of-`Files` edit. An Oracle change counts as a stop.

- Junior stop: run `node .github/skills/pull-work/scripts/card-check.mjs <slug> <SNN> --revert`, then dispatch the card once to `senior-engineer` with `junior-engineer`'s stop report, its materialized `Done when` from `node .github/skills/pull-work/scripts/done-when.mjs tap --card <slug> <PNN> <SNN> --exclude "<IDs>" --engineer senior` (leave out `--exclude "<IDs>"` when nothing is excluded, as in Dispatch step 3). The `Tier` line stays; the brief names the escalation. A pass completes the slice normally. When lint caused the stop, run `- Lint record:` of `## Dispatch` with `--stop` before that dispatch.
- Senior stop (a `senior` card, or an escalated card's `senior-engineer` dispatch): keep the stop report, check output, and `git diff` of the card in this session (a read-only once-over, editing no product file); run `card-check.mjs <slug> <SNN> --revert`; when lint caused the stop, run `- Lint record:` of `## Dispatch` with `--stop` before the blocked commit; then follow `- Outside cause:`, `- Stall:`, or `- Phase Lead:`. The blocked path: write `- **Diagnosis:**` on the card (what stopped, each attempt with its `Phase Lead` outcome, the cause), set it `blocked` and `Next: blocked SNN`, commit `plan.md` and the phase file as `docs(<slug>): block SNN`, and end with `Continue: run /work-planner <slug> in a fresh Conversation.`
- Phase Lead: dispatch `phase-lead` once for that stop with the card, every stop report so far, the check output, the kept diff, the spec path, and `.workflow/language.md`; act on its one `Outcome:` line. This session asks no question and makes no `/work-planner` redirect for a `retry` or `fixture repair`.
- Retry: first run `node .github/skills/pull-work/scripts/focused-lint.mjs settings pull-work <slug> <Files add paths>` with the card's `Files add:` paths; exit 1 adds no path, writes its `Lint settings path:` lines into the Diagnosis, and takes the blocked path; exit 3 prints its lines and stops as the Lint setup stop does. Otherwise, after that settings check, run `- Old lint errors:` of Dispatch with the card's `Files add:` paths, then write each `Files add:` path to the card's `Files` and each `Decisions add:` fact to its `Decisions`, add `- **Retry <i>:** <diagnosis>` (`<i>` = 1 or 2), commit `plan.md` and the phase file as `docs(<slug>): retry SNN`, and dispatch a fresh `senior-engineer` (a new context, never the failed one) with the card and the guidance, its materialized `Done when` from `node .github/skills/pull-work/scripts/done-when.mjs tap --card <slug> <PNN> <SNN> --exclude "<IDs>" --engineer senior` (leave out `--exclude "<IDs>"` when nothing is excluded, as in Dispatch step 3).
- Fixture repair: add `## SNN - Repair fixtures for <SMM>` (`Kind: test-fix`, `Scope: fixture`, `Restores:` `<SMM>`'s scenario IDs, `Acceptance tests:` the outcome's test paths, `Goal:` the outcome's what and why), add it to `<SMM>`'s `Depends on`, set `Next: fixture repair SNN`, commit `docs(<slug>): plan fixture repair SNN`, and run Fixture Repair. Its approve path dispatches a fresh `senior-engineer` for `<SMM>`, which counts as a retry.
- Stop outcome: on `spec-gap`, `weakened-assertion`, or `adr-candidate` there is no retry; take the blocked path (`- Senior stop`), naming the trigger. A `spec-gap` also prints `/behavior-spec <slug> — <observable gap>`.
- Stall: a stop on the third `senior-engineer` dispatch of a card in this run reverts as above, dispatches no `phase-lead`, takes the blocked path, and prints `Stall: SNN stopped after 2 senior retries - <cause>`.
- Main stop: run `card-check.mjs <slug> <SNN> --revert` and take the blocked path, with no agent dispatch.
- Nested repository: when any `card-check.mjs <slug> <SNN> --revert` above exits 1, it left nested Git repositories in place and printed one `Left in place: <path>/` line each. This overrides every other line of this section: take the blocked path on this stop, with no `senior-engineer` escalation, no `phase-lead` dispatch, and no retry. Copy the `Left in place:` lines into the `Diagnosis` and the brief, then print `Move or delete each folder above before the next run.` before the `Continue:` line. Never delete, move, stage, or commit such a folder. A stop on the last allowed dispatch still prints its `Stall:` line.
- Outside cause: when the cause is a missing tool, network, credential, or permission, or an Escalate Only item, the brief names the cause and what the Developer must do; an Escalate Only item asks its one question. A `Lint stopped:` line from the focused check of a Card that was already dispatched is an outside cause. The card still ends `blocked` with the tree clean, with no `phase-lead` dispatch and no retry.
- Limit: at most 2 fresh `senior-engineer` retries per card per run, so a `senior` card gets at most 3 `senior-engineer` dispatches and `phase-lead` runs at most twice for it (an escalated `junior` card: 1 `junior-engineer` and 3 `senior-engineer` dispatches). A stop never reverts another card's `Files`, and this session never implements a `junior` or `senior` card's code.

## Fixture Repair (`Next: fixture repair SNN`)

This step runs `Scope: fixture` and `Scope: regression` cards without the user and never changes what a locked test expects.

1. Restore the card's `Acceptance tests` paths to `Tests locked` only before the first `test-author` dispatch of the Card in a run, then dispatch `test-author` with the card, the `Harness` lines, the spec path, and `.workflow/language.md`. With a `Lint Config`, `test-author` also gets the command `node .github/skills/pull-work/scripts/focused-lint.mjs tests fix <slug> <PNN> <SNN>` to run after it writes the tests; `/pull-work` only hands the command over and does not run it.
2. Run `node .github/skills/pull-work/scripts/oracle-edit.mjs check <slug> <SNN>`, then `node .github/skills/pull-work/scripts/focused-lint.mjs tests check <slug> <PNN> <SNN>`, then the output of `node .github/skills/pull-work/scripts/done-when.mjs own <slug> <PNN> <SNN>`, as the Fixture Repair Check (PHASE-FORMAT) states. `<SMM>` is the card this card serves. For `Scope: fixture`, the tests pass, but while `<SMM>` is not `completed` the result of `<SMM>`'s scenarios does not fail the check. For `Scope: regression`, each `Adds` test fails as an assertion failure. No other test runs.
3. Dispatch `test-reviewer` with the card, the spec path, `.workflow/language.md`, and the `Tests locked` ref, only after both pass, never in parallel with step 2.
4. If both pass, write `- **Verdict:** approve` on the card; run `- Lint record:` of `## Dispatch` for the approved card before its first commit; commit the card's paths as `test(<slug>): repair fixtures for <SMM>` (`Scope: fixture`) or `test(<slug>): add regression cases for <SMM>` (`Scope: regression`), where `<SMM>` is the card it serves; then set `Tests locked` to that commit, the card `completed`, the slices it unblocks `ready`, recompute `Next` (the next pending `Scope: fixture` or `Scope: regression` card first), and commit `docs(<slug>): relock tests after <SMM>`; then dispatch a fresh engineer for `<SMM>` only when no regression Card of the round is still `planned`, unless `<SMM>` is already `completed`. On any miss or `reject`, restore the paths to `Tests locked`, write `- **Verdict:** reject` and the reviewer's report on the card, set its `Scope: assertion` and `Next: phase review PNN`, and commit; no engineer is dispatched; end with `Continue: run /work-planner <slug> in a fresh Conversation.`

- Tag retry: applies to a `Scope: regression` Card when the check returns exit 1 and every printed miss ends with `has no new case` or `is not in Adds`. `/pull-work` keeps the draft, dispatches `test-author` once more with the miss lines, reruns steps 2 and 3, and prints the Brief line `Tag retry: SNN - <miss>[; <miss>...]`. It runs at most once per Card in a run and asks the Developer nothing. Any miss on that rerun rejects. With a `Lint Config`, an exit 1 of `focused-lint.mjs tests check` on a `Scope: fixture` or `Scope: regression` Card is handled the same way, with its `lint:`, `format:`, and `exception:` lines as the misses, when `oracle-edit.mjs check` reports no miss other than a tag miss; both kinds of miss share one retry. When `oracle-edit.mjs check` reports only tag misses, `tests check` still runs, so that `test-author` gets both kinds at once. Exit 3 stops as the Lint setup stop does.
- Reject: a check that reports any other miss (a removed or changed locked line, a path outside the Card, `no Adds line`) rejects at once, as does a second tag, lint or format miss, a failed own-test result, or the reviewer's `reject`, which follows step 4's reject path. The Card gets the reviewer's report, or the check's miss lines when no reviewer ran. No `test-reviewer` and no engineer is dispatched after a check miss.

`small` lane: `test-author` writes the repair, there is no lock to diff or move, and `test-reviewer` diffs the change against `HEAD`.

## Gate (`Next: gate PNN`)

Run every step of the phase header's `Gate` commands on every Gate pass (including after a review-driven `fix` card; never skip traceability or lock checks). The `small` lane runs step 1 and the deferred suite run in `## Review`, and no step 2 or later:

1. full suite passes, excluding only the `Known failures` listed with an owning phase: run `node .github/skills/pull-work/scripts/gate-suites.mjs run <slug> <PNN>`, which applies those exclusions and decides whether the pass is full or reduced. Copy its `Gate suites:` line into the Brief, with its `Sibling deferral off:` line when it prints one. Exit 1 is a failed step. Exit 3 prints its `Gate suites stopped:` line, commits nothing, and leaves `Next: gate PNN`.
2. traceability: every scenario ID owned by this phase's cards has a tagged test that ran and passed; every failing test is a `Known failures` entry of this phase whose owner is a later phase. Run `node .github/skills/pull-work/scripts/gate-suites.mjs trace <slug> <PNN>` in place of the command on the header's `traceability:` line, also for a header written earlier. It starts no test. Exit 1 is a failed step. Exit 3 prints its `Traceability stopped:` line, commits nothing, starts no test, and leaves `Next: gate PNN`.
3. locked oracle files are unchanged since the lock ref
4. mutation: run `node .github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>` and act on its exit code: 0 continues and copies the printed `Mutation` lines into the Brief; 1 stops the Gate, commits nothing for this step, leaves `Next: gate PNN`, and prints the script's lines verbatim as the last lines of the Brief (`Mutation stopped:` with the reason); 2 runs Mutation Fix Rounds. A `Mutation stopped: Waiver File is malformed` stop ends with the printed `Continue:` line, and `/pull-work` never edits the Waiver File. `/pull-work` never edits the `Mutation Config` and never classifies an exit 1; only `mutation-round.mjs check` retries a fix-round rerun's exit 1. A mutation line `unsupported for <stack>` is skipped and counts as passed. Paths named by `Changed during the mutation run:` stay in place; never revert, stage, move, or commit them.

Pass sets `Next: review PNN`. Any failure sets `Next: triage PNN`.
- Full suite once: step 1 runs the phase `Gate` `suite` command exactly once per Gate pass, and a later pass of the same `Phase` leaves out the sibling suites. No fix Card's `Done when` and no check after a fix Card runs it. Cross-`Product` breakage from a scoped fix surfaces here or in the deferred suite run.
- Fix commits: when any step fails, run `node .github/skills/pull-work/scripts/fix-commits.mjs <slug> <PNN>` and print its `Fix commit:` lines in the Brief before the Triage outcome.

## Mutation Fix Rounds

Runs only when Gate step 4 exits 2. Run `node .github/skills/pull-work/scripts/mutation-round.mjs open <slug> <PNN>` first, then act on each command's exit code:

- Exit 0: copy the printed lines into the Brief, commit the changed unit suites, `plan.md`, the phase file, and `.workflow/mutation-waivers.json` when the script wrote it as `test(<slug>): kill PNN mutation survivors`, then continue the Gate.
- Exit 1: the first gate run failed, a rerun broke the Mutation Contract, `done-when.mjs` prints `done-when: no usable runner - <reason>` for the round's `Done when`, or the script printed `Lint stopped:`; its lines end the Brief; stop as Gate step 4's exit 1 does; the script already reverted every round change. Paths named by `Changed during the mutation run:` stay in place; never revert, stage, move, or commit them.
- Rerun exit 1: a rerun that exits 1 without a contract breach is a failed round; `check` reverts only that round to its `Round base` and prints `Dispatch: SNN` for the next round, whose `Critique` holds the rerun's `Mutation stopped:` lines and whose `Guardrails` holds the add-on's `## Fix-round guardrails` bullets.
- Exit 3: copy a `Formatted:` line into the Brief; run `done-when.mjs tap --card <slug> <PNN> SNN --engineer senior` and dispatch Card `SNN` once to `senior-engineer` with its output lines as the materialized `Done when`; when it returns, run the same output again and the Oracle diff, skipping `card-check.mjs`. When the checks pass, run `- Lint record:` of `## Dispatch` for Card `SNN` before `mutation-round.mjs check`; when lint caused the stop or the failed check, run it with `--stop` before `mutation-round.mjs fail`. On a stop or failed check, run `node .github/skills/pull-work/scripts/mutation-round.mjs fail <slug> <PNN> --reason "<what failed>"`. Otherwise run `node .github/skills/pull-work/scripts/mutation-round.mjs check <slug> <PNN>` with one `--claim "<id>=<reason>"` per `Equivalent:` report line.
- Exit 4: dispatch `mutation-reviewer` once with the Card, `git diff HEAD` plus new files under the Card's `Files`, and the spec path. Then run `node .github/skills/pull-work/scripts/mutation-round.mjs verdict <slug> <PNN> approve|reject`, passing one `--confirmed "<id>=<reason>"` per `Confirmed:` line (`Confirmed: <id> - <reason>`) and each `Critique:` or `Rejected:` line as `--critique`.
- Exit 5: commit `plan.md`, the phase file, and `.workflow/mutation-waivers.json` when the script wrote it as `docs(<slug>): block SNN mutation fixes`, and end the Brief with the printed lines.
- Exit 6: ask the Developer one question listing the printed `Equivalent:` lines, with `approve` and `decline` (with no Developer to answer, `decline`), then run `node .github/skills/pull-work/scripts/mutation-round.mjs cap <slug> <PNN> approve|decline`.
- Ladder: the Escalation ladder does not apply to mutation fix Cards: each is dispatched once, a stop is a failed round, and no `phase-lead` runs for it.

## Review (`Next: review PNN`)

Reviews every code `Phase` after the gate passes, with three `Review Lens`es, and hands every finding to one `phase-lead` dispatch per round. A card's `Review` line changes nothing.

1. Scope: run `node .github/skills/pull-work/scripts/review-round.mjs status <slug> <PNN>`. Its `Review: sweep` line runs `node .github/skills/pull-work/scripts/review-scope.mjs sweep <slug> <PNN>`; its `Review: refix <sha>` line runs `node .github/skills/pull-work/scripts/review-scope.mjs refix <slug> <pre-fix>` with that sha. On exit 0 the scope script prints the `file:` lines and the `Review scope: <range>` line. On `review-scope.mjs` exit 4 no lens runs and the phase completes `Review` clean (last paragraph). Exit 3 stops with its line in the Brief and `Next` unchanged.

- Formatting commits: the scope script already leaves the changes of formatting commits out of the range it prints; give each lens and `phase-lead` every `Review part: <range> -- <path>` line too, to read as `git diff <range> -- <path>`; never replace the printed range with `main...HEAD` or `<pre-fix>..HEAD`.

- Lint Exceptions: with a `Lint Config`, run `node .github/skills/pull-work/scripts/review-exceptions.mjs sweep <slug> <PNN>` for a sweep, `node .github/skills/pull-work/scripts/review-exceptions.mjs refix <slug> <pre-fix>` for a refix, or `node .github/skills/pull-work/scripts/review-exceptions.mjs merge <slug> <merge>` for a merge, each with the arguments of the `review-scope.mjs` run; give each printed line, without `Lint Exception: `, only to the `Contract & Edge Cases` lens; no other lens, agent, or dispatch gets or is added for them. Exit 3 stops as the Lint setup stop of Dispatch does, with `Next` unchanged. Exit 4 comes only with an exit 4 of `review-scope.mjs`.

2. Clues: for each `build` card of the phase (on a re-review, only the latest round's fix Cards), run `node .github/skills/pull-work/scripts/fixture-leak.mjs --spec <spec> --phase <phase file> --card <SNN> --tests <Acceptance tests> --src <Files paths>`. Every hit line is a clue for the `Cross-File & Sibling Consistency` lens only, never a finding by itself.
3. Dispatch the lenses:

- Lenses: dispatch three `code-review` agents in one parallel batch, one each for `Contract & Edge Cases`, `Trust, OS & Resource Safety`, and `Cross-File & Sibling Consistency`, each given its lens name and focus list:
  - `Contract & Edge Cases`: behavior that breaks the spec or a card's `Decisions`, boundary and invalid inputs, and wrong output, exit code, or failure category; it alone also gets the `- Lint Exceptions:` lines.
  - `Trust, OS & Resource Safety`: input crossing a trust boundary, shell, quoting, injection, and path handling, Windows and POSIX differences, leaked handles or processes, unbounded growth, and data loss.
  - `Cross-File & Sibling Consistency`: sibling copies that handle the same case differently, a fix applied to one copy only, and broken contracts between files; only this lens also gets the step 2 clues.

   Give each lens the `review-scope.mjs` file list and range (`git diff <range> -- <files>`), the spec path, `.workflow/language.md`, and every card's `Decisions`. On a re-review (`Review: refix`) also pass each lens the content at `HEAD` of every scope file, so it verifies the fixed state rather than re-flagging resolved findings.

   Every lens prompt (same text in Copilot CLI and Claude Code) says: change no file; report only high-confidence defects, never style, naming, or preference; one line per finding, as `<path>:<line> - <lens> - <what is wrong and why> - failing input: <concrete input>` or `<path>:<line> - <lens> - <what is wrong and why> - proof: <concrete mismatch>`; for the `Contract & Edge Cases` lens, the one exception to that style rule: judge each listed `Lint Exception`, and report one only when the code can satisfy the rule with the same behavior, as `<path>:<line> - Contract & Edge Cases - avoidable Lint Exception <rule> - proof: <the change that satisfies the rule and keeps the behavior>`; on a re-review leave out one whose comment and covered code the range does not change; return `none` with no finding.
4. Drop every note with neither `failing input:` nor `proof:`, with the reason `no failing input or proof`. It is not a finding and is written nowhere: nothing goes to `## Carry-forward`, `plan.md`, or `phase-NN.md`. A note about an `avoidable Lint Exception` with no `proof:` is dropped the same way, also when it holds a `failing input:`.
5. Route the surviving findings:

- Routing: when all three lenses return `none` or only dropped notes, dispatch no `phase-lead` and `Review` completes (last paragraph). Otherwise record `<pre-fix>` = `git rev-parse HEAD`, then run the Phase Lead.
- Phase Lead: dispatch `phase-lead` once per round with every lens output, the range, the spec path, `.workflow/language.md`, the `Phase`'s Cards, and the `fixture-leak` clues. It merges, verifies, sweeps, and groups the findings, and returns `Dropped:`, `Merged:`, `Confirmed:`, `Stop:`, and `Fix card:` lines.

Act on its output:

- Dropped: print each `Dropped:` line in the Brief; a `Dropped:` line is never written to `## Carry-forward`, `plan.md`, or `phase-NN.md`.
- Audit: every round ends with one commit whose body ends with git trailers, one per line: `Audit-Review: <PNN> <sweep|refix|merge> contract=<c> trust=<t> sibling=<s> fix=<m> dropped=<d>` (lens lines per lens other than `none`, including notes step 4 drops; `fix=` the `Fix card:` lines; `dropped=` step 4 drops plus `Dropped:` lines), one `Audit-Dropped: <PNN> <path>:<line> - <reason>` per drop, and one `Audit-Sibling: <PNN> <SNN>` per fix Card whose `Files` name a path outside the round's `file:` lines. Trailers are written only in commit messages, never in a file. Each trailer line is at most 100 characters: shorten `<reason>` to fit, and never wrap a trailer.
- Audit commit: the round's ending commit is `docs(<slug>): plan PNN review round <r>` with fix Cards, `docs(<slug>): block SNN` on a stop or `Stall`, `docs(<slug>): triage PNN` after a failed deferred suite run, and otherwise the Phase's completion commit; a `review-scope.mjs` exit 4 records zero counts in the completion commit; a `merge` round with 1 or more drops and no fix Card or stop ends with one empty commit that carries its trailers, `docs(<slug>): record PNN merge review` (`git commit --allow-empty`); a `merge` round with 0 findings and 0 drops adds no commit.
- Stop: on any `Stop:` line (triggers `spec-gap`, `weakened-assertion`, `adr-candidate`), add `## SNN - Review stopped: <trigger>` with `Kind: fix` and a `- **Diagnosis:**` naming the trigger, its finding, and every `Merged:` line; set it `blocked`, set `Next: blocked SNN`, commit `docs(<slug>): block SNN`, and print `Review stopped: <trigger> - <finding>`. A `spec-gap` also prints `/behavior-spec <slug> — <observable gap>`. End with `Continue: run /work-planner <slug> in a fresh Conversation.`
- With no `Fix card:` line (and no `Stop:`), `Review` completes (last paragraph).
- Otherwise run `node .github/skills/pull-work/scripts/review-round.mjs open <slug> <PNN> <n>`, where `<n>` is the count of `Confirmed:` lines:
  - Exit 0: write one `fix` Card per `Fix card:` line, titled `## SNN - Review round <r> fix: <defect class>`, with `Kind: fix`, the `Tier` from the line, `Restores: review - <merged finding>; reaches <the Confirmed line's reaches text>`, `Goal` naming the same reaches list (for an `avoidable Lint Exception` finding, `Goal` says that the Card removes the comment at `<path>:<line>` and makes the code pass `<rule>` with the same behavior), `- **Pre-fix:** <sha>`, `Files` from the line, the `Oracle` under `Do not`, and as `Done when` the output of `node .github/skills/pull-work/scripts/done-when.mjs own <slug> <PNN> <SNN>`, run after the Card's other fields and its regression Card are written, each output line as one code span. Before any `Files` is written, for each `Fix card:` line run `node .github/skills/pull-work/scripts/focused-lint.mjs settings pull-work <slug> <Files paths>` on the line's `Files` (the `Review round <r> fix:` line): exit 1 leaves those paths out of `Files` and copies its `Lint settings path:` lines into the brief; exit 3 prints its lines and stops as the Lint setup stop does; after that settings check, run `- Old lint errors:` of Dispatch on each line's `Files` paths. Set the `Phase` `in progress` and `Next` to the lowest regression Card of the round when it has one, otherwise to the first fix Card, commit `docs(<slug>): plan PNN review round <r>`, and dispatch per `## Dispatch` with no question and no `/work-planner` redirect.
    - Regression cases: for each fix Card with `Regression:` lines, first add `## SNN - Regression cases for <SMM>` (`<SMM>` = that fix Card; `Kind: test-fix`, `Scope: regression`, `- **Adds:**` the lines' scenario IDs, `Acceptance tests:` their test paths, `- **Goal:**` the merged finding and each `Regression:` line's failing input), append each `Adds` ID to the phase header's `traceability:` line, add the test-fix card to the fix Card's `Depends on`, and set `Next: fixture repair SNN` for the round's lowest regression Card. Every fix Card of the round stays `planned` until the last regression Card is `completed`; then all become `ready` together.
- Lock first: every regression Card of the round runs Fixture Repair one at a time in Card order, and no fix Card of the round starts before the last one is locked, including a fix Card with no regression case.
- Then dispatch: the fix Cards of the round run as one parallel batch. Cards that share a path run in Card order, a `main` Card runs inline one at a time, and `Gate` runs once after every fix Card of the round is `completed`. A stop on one Card of the batch follows `## Escalation` and never reverts or cancels another Card's work.
- Rejected regression: when a regression Card is rejected, 0 fix Cards of the round are dispatched, the tests already locked in the round stay, and `Next: phase review PNN`.
  - Exit 5 (exit 5 means the round cap is reached): add `## SNN - Review stalled after 5 fix rounds` (`blocked`, `- **Diagnosis:**` lists every remaining finding), set `Next: blocked SNN`, commit `docs(<slug>): block SNN`, print the script's `Stall: review did not converge after 5 fix rounds` line then one line per finding, and end with the `/work-planner` Continue line.

After a round's Cards pass `Gate`, `Next: review PNN` re-enters `## Review` at step 1; a `Gate` failure goes to Triage as now. `/pull-work` never parks any `code-review` finding in `## Carry-forward`.

- Deferred suites: when `Review` completes clean, also on `review-scope.mjs` exit 4, and before the `Phase` is set `completed`, run `node .github/skills/pull-work/scripts/gate-suites.mjs deferred <slug> <PNN>` and copy its `Deferred suites:` line into the Brief. It also runs when a sibling `Product` then holds the branch. Pass `--second` on the second deferred run of the same `/pull-work` run. On exit 1 or 5, set the `Phase` `gating` and `Next: triage PNN`, commit `docs(<slug>): triage PNN`, whose body carries the round's `Audit-` trailers, and print the `Fix commit:` lines, with no completion commit and no Branch Landing. Exit 1 then goes to Triage. Exit 5 prints `Stall: deferred suites failed twice - <slug>[, <slug>...]` and stops. Exit 3 prints its line and stops with `Next: review PNN`. Until the run passes or routes to Triage, `Next` stays `review PNN`, so the next `/pull-work` still runs it.

With no actionable finding, record any non-review cross-phase reminders (never a `code-review` finding) under `## Carry-forward` in `plan.md` (not only in the brief), run `gate-suites.mjs deferred` as the `Deferred suites` line says, and only after it passes set the phase `completed`, and set the next `Next`. Mid-plan, set `Next: plan PNN+1`. On the final Phase, when `## Carry-forward` is non-empty, set `Next: carry-forward` (the brief then ends with the `/work-planner` Continue line, followed by the skill-review line in Home layout). When `## Carry-forward` is omitted or empty, set `Next: done` directly with no Continue line, once every requirement and quality threshold in the spec has a passing scenario. Then commit. After the completion commit, on a Working Branch, run Branch Landing (`land.mjs status`). `/pull-work` may append staging notes or closing holds to `## Carry-forward` and never deletes entries from it. Before the completion commit, run `node .github/skills/pull-work/scripts/plan-check.mjs <slug> PNN` and fix every line it prints; it checks that `plan.md` shows PNN completed and has no PNN slice table, and lists exactly the uncovered IDs in its gap (`none` when `Next: done`).

## Triage (`Next: triage PNN`)

Classify each gate finding, then act:

| Finding | Action |
|---|---|
| failing test of a completed slice, only extra output from this phase's Rules, fixture breaks a further spec rule | `test-fix` card `## SNN - Repair fixtures for <SMM>` with `Scope: fixture` (`<SMM>` = the completed slice whose test fails); Fixture Repair |
| any other failing test of a completed slice | `fix` card; `Restores` that scenario ID |
| owned scenario ID with no test that ran and passed | `fix` card if the test exists but fails; Revise if the test is missing |
| oracle file changed since the lock | report to the user; never write a card that accepts the change |
| wrong slice boundary, missing behavior, or spec gap | Revise, or redirect to `behavior-spec` for a spec gap |

Group findings that share a root cause into one card, and continue the `S` numbering. A finding a `Fix commit:` line can explain joins that fix's root cause. Add each card to the slice table as `planned` and set the phase back to `in progress`. Set `Next: fixture repair SNN` when only `Scope: fixture` cards were added, otherwise `Next: phase review PNN`.

## Branch Landing

Runs after a Phase completes on a Working Branch whose Products are all green, or on mode `landing`. Act on each `land.mjs` exit code:

1. Run `node .github/skills/pull-work/scripts/land.mjs sync <slug>`. Exit 3 or 4: print its stdout and stop. After exit 0, run `node .github/skills/pull-work/scripts/gate-suites.mjs landing`. `Re-verify: none` continues. Otherwise run the whole Gate of each `Phase` a `Re-verify:` line names, whose suite step is then full by itself, and `node .github/skills/pull-work/scripts/review-scope.mjs merge <slug> <merge>` with `<merge>` set to each `Merge:` sha; each such run is followed by `- Lint Exceptions:` of `## Review` with the same arguments. The three lenses run once over all files those runs list, followed by `## Review` from `- Routing:` on, and not at all when every run exits 4. A failure sets that Phase `gating`, `Next: triage PNN`, and commits.
2. Run `node .github/skills/pull-work/scripts/land.mjs status`. Exit 3: print the lines, ask no question, and end the brief as the Brief rules say (R92). Exit 0: run step 2a before printing anything else.
2a. Tracked Doc refresh, once per Branch Landing, before the Checkpoint is presented. Run `node .github/skills/pull-work/scripts/doc-refresh.mjs list`. If it prints `Tracked Docs: none tagged for ...`, open 0 Markdown files, make 0 commits, and include that `Tracked Docs:` line in the `Branch Landing` summary. Otherwise open only the listed files, check each section (heading to next same-or-higher heading) against `git diff main...HEAD`, rewrite only stale sections keeping every other section and the tag line exact, then run `node .github/skills/pull-work/scripts/doc-refresh.mjs commit`.
   - Exit 0: include its `Tracked Docs:` line in the `Branch Landing` summary; `Gate` and `Review` do not rerun.
   - Exit 3 (`refresh-gate-failed`, non-doc paths changed): rerun `Gate` for every modified `Product`, with the suite step as `node .github/skills/pull-work/scripts/gate-suites.mjs run <slug> <PNN> --full`; on failure stop as `refresh-gate-failed` (set failing Phase `gating`, `Next: triage PNN`, commit; `main` unchanged, `Working Branch` stays open; normal `Triage` follows).
   - Exit 5 (`hook-rejected`): fix the commit message and rerun `doc-refresh.mjs commit --subject "<msg>"` at most once; otherwise stop as `hook-rejected` with rewrites left on disk and `Branch Landing` not presented.
2b. Landing Audit: run `node .github/skills/pull-work/scripts/landing-audit.mjs` (read-only; it writes no file) and keep its lines; exit 3 or 1 prints its line and `Branch Landing` is not presented.
2c. Lint line: run `node .github/skills/pull-work/scripts/landing-lint.mjs` (read-only; it writes no file) at every presentation, also a re-offer after `hold`, and keep its lines; it prints nothing without a `Lint Config`. A `Lint: not available - <cause>` line takes the count line's place, and `Branch Landing` is still presented.
   Then print the Landing Audit lines, then the `land.mjs status` lines and the `Tracked Docs:` line, then the lines of step 2c, and ask one question, `approve` or `hold`; with no Developer to answer, `hold`.
3. On `hold`, print this brief line and stop:

Branch Landing held: main is unchanged and <branch> stays open; rerun /pull-work <slug> to re-offer it.

4. On `approve`, run `land.mjs sync <slug>` once more, with the same `gate-suites.mjs landing` check as step 1, then `node .github/skills/pull-work/scripts/land.mjs land <slug>`. Exit 5 whose hook output faults the message: rerun once with `--subject`. Exit 6: retry once with `git add` and `git commit -m`. Exit 3: print and stop.

Landing adds only `M` and the ref-sync commit after the completion commit.

## Escalate Only

Bring the user in only for:

- a dirty working tree at Preflight
- which plan to pull, when more than one is open and no slug was given
- Setup-Card Approval and Phase Review: cards, tests, and tiers
- ADR candidates
- `test-fix` cards with `Scope: assertion`, meaning any change to what a locked test expects
- an oracle file changed since the lock outside an approved path
- a scenario or quality threshold no black-box test can express
- a planning assumption that cannot be grounded
- mutation equivalents over the waiver cap (`mutation-round.mjs` exit 6)
- Branch Landing: approve or hold

Everything else proceeds without the user and appears in the brief. Spec gaps and new requirements redirect to `behavior-spec` or `brain-storm`. When you ask, follow the rules in `.github/user-interaction.md`: say where the plan stands, why the answer matters, and the options with a recommendation.

Setup-Card Approval, Phase Review, and an ADR candidate from Revise are Checkpoints: one bundled question each, run by `/work-planner` under the `## Checkpoint` rules in `.github/user-interaction.md`.

## Background Work

- End the turn: after starting background work (subagent dispatches, background `Done when` or `Gate` commands, parallel `Review Lens` batches), end the turn; make no tool call about that work (status, diff, file, or output reads) until its completion notice arrives.
- On a completion notice: process that result; when other background work still runs and nothing else can proceed, end the turn again.
- Foreground: a dispatch the Harness runs to completion before returning is unchanged.

## Brief

At every stop, report: slices completed with their commits, fixture repairs, review findings and what became of them, blocked slices with reasons, and the `Next` line. Include the `Gate suites:` and `Deferred suites:` lines that `gate-suites.mjs` printed. Define any workflow term the user hasn't seen in this session.

At every Gate stop, include the mutation lines: `Mutation:` holds the result lines `mutation-run.mjs` printed, `Mutation log:` holds the log path it reported, and `Mutation waivers:` holds the Waiver File counts. On exit 1, the `Mutation stopped:` lines come last. Fix rounds add the `Mutation fixes:` and `Equivalent:` lines.

When planning is due (`Next` is `phase review PNN`, `blocked SNN`, `plan PNN+1`, or `carry-forward`), end the brief with this line, with the plan's slug in place of `<slug>`; with `Next: done`, print no Continue line:
Continue: run /work-planner <slug> in a fresh Conversation.

Manual smoke probes (optional): when the Developer's manual checks surface casual probes, print them once in the completion brief under `Manual smoke probes (optional):`, each noting `/work-planner <slug> bug: <description>` as the way to file it. Casual manual smoke probes never enter `## Carry-forward` or tracked files, and never block `Next: done`.

In the Home layout (`WORKFLOW_HOME` is set), end the brief of a completed Phase with this line; in the copy layout, do not print it:
Next: run /skill-review to review this Phase's Conversations.
