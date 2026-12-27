# After a Break — Late Fix and Triage

[← Phase Gate hub](./README.md)

A test that breaks in the [full suite](./01-full-suite.md) is repaired in the same `/pull-work` run as a `Late Fix`, with no question and no trip back to planning. Only what a repair cannot settle sets `Next: triage PNN`: a missing test, or an oracle file that changed since the lock. Nothing is patched ad hoc: every repair is a Card.

## Late Fix

A **break** is a test that failed in the full suite and failed again by itself, or a failed run that named no failing test. A `Late Fix` applies when the spec and the Cards' `Decisions` already fix the correct behavior, and the repair changes no locked assertion, test title, or expected value, and nothing in another plan's `Oracle`.

```mermaid
flowchart TD
    Break(["A test breaks in the full suite"]) --> Open["late-fix.mjs open &lt;slug&gt; &lt;PNN&gt;<br/>one Card per shared cause"]
    Open --> Build["Cards are built"]
    Build --> Rev["Review of only the round's changes"]
    Rev -->|"confirmed finding"| Open
    Rev -->|clean| Mut["mutation-round.mjs late<br/>one run, no fix round"]
    Mut --> Rerun["gate-suites.mjs rerun:<br/>the broken tests and the Cards' own tests"]
    Rerun -->|"a test still fails"| Open
    Rerun -->|"Late Fix rerun: pass"| Trace(["Traceability"])
    Open -->|"stop reason, or 3 rounds used"| Block(["Next: blocked SNN<br/>→ /work-planner"])
```

- **Which Card.** A `fix` Card for faulty code, also when the broken test belongs to a sibling `Product`; a `fix` Card for a unit or CLI suite outside every `Oracle` that still expects behavior the spec changed; or a `test-fix` Card with `Scope: fixture` for a locked test, through [Fixture Repair](./03-locked-tests.md#fixture-repair--the-sanctioned-exception).
- **Small rerun.** Only the broken tests and the `Late Fix`es' own tests run again. When a `Late Fix` changed a file that `suite.workflow.json` lists as shared, one full suite run takes the place of the rerun.
- **At most 3 rounds per Phase.** After that, `/pull-work` prints a `Stall:` line and blocks the Phase for `/work-planner`. A `spec-gap`, `weakened-assertion`, `adr-candidate`, or `sibling-test-setup` stops the same way before any Card of the round is dispatched.

## Triage

Triage is a classification step, not a fixing step: every finding becomes a Card, a Revise, a spec redirect, or a user escalation.

## The Classification Table

From [pull-work SKILL.md](../../core/skills/pull-work/SKILL.md), Triage. A failing test of the full suite is no Triage finding; it is a [Late Fix](#late-fix).

| Gate finding | Action |
| --- | --- |
| Owned scenario ID with no test that ran and passed | Revise if the test is missing; a `Late Fix` if the test exists but fails |
| Oracle file changed since the lock | **Report to the user; never write a Card that accepts the change** |
| Wrong Slice boundary, missing behavior, or spec gap | Revise, or redirect to [behavior-spec](../../core/skills/behavior-spec/README.md) |

## How Findings Flow Back Into the Loop

```mermaid
flowchart TD
    Fail(["Missing test or changed oracle file<br/>→ Next: triage PNN"]) --> Classify["Classify each finding<br/>(table above); group findings that<br/>share a root cause into one card"]
    Classify --> Cards["New cards continue the S numbering,<br/>added to the slice table as planned;<br/>phase back to in progress"]
    Classify --> Esc["Oracle changed outside an approved path:<br/>Escalate Only — ask the user"]
    Classify --> Spec["Spec gap: redirect to behavior-spec"]

    Cards --> Route{What was added?}
    Route -->|"only Scope: fixture cards"| FR["Next: fixture repair SNN<br/>(runs without the user)"]
    Route -->|anything else| PR["Next: phase review PNN<br/>(user approves new cards and tests<br/>at a Checkpoint, via /work-planner)"]
    FR --> Loop["Dispatch → commits → phase-step.mjs<br/>names the next step"]
    PR --> Loop
    Esc -.->|user decides| Loop
```

Key mechanics:

- **Root-cause grouping.** Findings that share one cause become one Card, and new Cards continue the existing `S` numbering in dependency order — Triage output is indistinguishable in form from planned work.
- **The routing rule is mechanical.** When only `Scope: fixture` Cards were added, `Next: fixture repair SNN` and no user contact; anything else — a `test-fix` with `Scope: assertion`, a Revise — goes through `Next: phase review PNN`, because new Cards and new or changed expectations are Checkpoint material.
- **Each transition is committed.** Routing to triage, adding Cards, and blocking Slices each get a `docs(<slug>): …` commit, so the plan state in git always matches reality (pull-work's Commits table).
- **The next step is computed, not remembered.** After Triage's Cards land, `phase-step.mjs` reads Git, the plan, and the local record, and names what is due again. Saved results that no longer stand are produced anew.

## Escalate Only — When the User Is Pulled In

Triage touches three of pull-work's `Escalate Only` items:

- `test-fix` Cards with `Scope: assertion` — any change to what a locked test expects
- An oracle file changed since the lock outside an approved path
- A scenario or quality threshold no black-box test can express

Everything else proceeds without the user and appears in the brief. That asymmetry is the design: the user owns the oracle's meaning; the workflow owns everything mechanical around it.

<!-- tracked-doc: workflow-core -->
