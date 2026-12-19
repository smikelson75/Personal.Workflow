# After a Failing Gate — Triage

[← Phase Gate hub](./README.md)

Any Gate failure, or a failed [deferred suite run](./01-full-suite.md#how-it-works) after Review, sets `Next: triage PNN`. Triage is a classification step, not a fixing step: every finding becomes a Card, a Revise, a spec redirect, or a user escalation — then the Phase goes back to `in progress` and the normal Dispatch → Gate loop resumes. Nothing is patched ad hoc.

## The Classification Table

From [pull-work SKILL.md](../../.github/skills/pull-work/SKILL.md), Triage:

| Gate finding | Action |
| --- | --- |
| Failing test of a completed Slice, where the only issue is extra output from this Phase's Rules, or the fixture breaks a further spec rule | `test-fix` Card with `Scope: fixture` → [Fixture Repair](./03-locked-tests.md#fixture-repair--the-sanctioned-exception) |
| Any other failing test of a completed Slice | `fix` Card; `Restores` that scenario ID |
| Owned scenario ID with no test that ran and passed | `fix` Card if the test exists but fails; Revise if the test is missing |
| Oracle file changed since the lock | **Report to the user; never write a Card that accepts the change** |
| Wrong Slice boundary, missing behavior, or spec gap | Revise, or redirect to [behavior-spec](../../.github/skills/behavior-spec/README.md) |

## How Findings Flow Back Into the Loop

```mermaid
flowchart TD
    Fail(["Gate failed → Next: triage PNN"]) --> Classify["Classify each finding<br/>(table above); group findings that<br/>share a root cause into one card"]
    Classify --> Cards["New cards continue the S numbering,<br/>added to the slice table as planned;<br/>phase back to in progress"]
    Classify --> Esc["Oracle changed outside an approved path:<br/>Escalate Only — ask the user"]
    Classify --> Spec["Spec gap: redirect to behavior-spec"]

    Cards --> Route{What was added?}
    Route -->|"only Scope: fixture cards"| FR["Next: fixture repair SNN<br/>(runs without the user)"]
    Route -->|anything else| PR["Next: phase review PNN<br/>(user approves new cards and tests<br/>at a Checkpoint, via /work-planner)"]
    FR --> Loop["Dispatch → commits → full Gate rerun"]
    PR --> Loop
    Esc -.->|user decides| Loop
```

Key mechanics:

- **Root-cause grouping.** Findings that share one cause become one Card, and new Cards continue the existing `S` numbering in dependency order — Triage output is indistinguishable in form from planned work.
- **The routing rule is mechanical.** When only `Scope: fixture` Cards were added, `Next: fixture repair SNN` and no user contact; anything else — a `fix` Card, a `test-fix` with `Scope: assertion`, a Revise — goes through `Next: phase review PNN`, because new Cards and new or changed expectations are Checkpoint material.
- **Each transition is committed.** Routing to triage, adding Cards, and blocking Slices each get a `docs(<slug>): …` commit, so the plan state in git always matches reality (pull-work's Commits table).
- **The Gate always reruns every step.** After Triage's Cards land, the next Gate pass runs all four steps again — suite, traceability, lock, mutation — never just the step that failed. After one full pass, a suite step whose line can be split leaves the sibling suites to the deferred run before completion.

## Escalate Only — When the User Is Pulled In

Triage touches three of pull-work's `Escalate Only` items:

- `test-fix` Cards with `Scope: assertion` — any change to what a locked test expects
- An oracle file changed since the lock outside an approved path
- A scenario or quality threshold no black-box test can express

Everything else proceeds without the user and appears in the brief. That asymmetry is the design: the user owns the oracle's meaning; the workflow owns everything mechanical around it.

<!-- tracked-doc: workflow-core -->
