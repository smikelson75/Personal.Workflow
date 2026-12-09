# After a Passing Gate — Review

[← Phase Gate hub](./README.md)

A fully passing Gate sets `Next: review PNN`. Review is the one `code-review` pass per Phase, and it is deliberately narrow: only Cards marked `Review: required`, only high-confidence defects, and every finding must carry a concrete failing input or it is dropped.

## The Pieces

| Piece | Where | What it contributes |
| --- | --- | --- |
| `Review:` flag | Each Card in [phase-NN.md](../../.github/skills/work-planner/references/PHASE-FORMAT.md) | `required - <criterion>` set at planning: security, destructive operations, trust boundaries, shared structures, public interfaces or stored formats — plus every `main` Card when mutation testing is unavailable |
| [fixture-leak.mjs](../../.github/skills/pull-work/scripts/fixture-leak.mjs) | pull-work script | Runs after every passing `junior`/`senior` Card: flags test string literals (≥ 8 chars, absent from the spec) that reappear verbatim in product code — the signature of code special-cased to pass a test. A hit sets `Review: required - test literal in product code` |
| `Review pending:` line | [plan.md](../../.github/skills/work-planner/references/PLAN-FORMAT.md) | The Card IDs still to review; after classification it holds only review-driven `fix` Cards so the next pass re-reviews just those |
| `Phase base` ref | plan.md | The commit the Phase's changes start from; Review diffs `Phase base..HEAD` restricted to the pending Cards' `Files` |
| `code-review` agent | [agents README](../../.github/agents/README.md) | Read-only reviewer returning only high-confidence defects; Copilot CLI substitutes its built-in code review, Claude Code runs the agent file |
| [plan-check.mjs](../../.github/skills/pull-work/scripts/plan-check.mjs) | pull-work script | Pre-completion check: Phase marked completed, no leftover slice table or `Review pending` line, gap line correct |

## How a Pass Works

```mermaid
flowchart TD
    Gate(["Gate passed → Next: review PNN"]) --> First{"Review pending<br/>line exists?"}
    First -->|no| Write["First pass: write Review pending<br/>with every Review: required card ID"]
    Write --> Empty{List empty?}
    Empty -->|yes| Done["Complete the phase"]
    Empty -->|no| Dispatch
    First -->|"yes (re-review pass:<br/>only review-driven fix cards)"| Dispatch["Dispatch code-review agent:<br/>git diff Phase base..HEAD -- &lt;pending Files&gt;<br/>+ spec + each card's Decisions<br/>(re-review also gets HEAD contents)"]
    Dispatch --> Findings["Findings — each must carry<br/>'failing input: &lt;concrete input&gt;'"]
    Findings -->|no failing input| Drop["Dropped: not a finding;<br/>written nowhere"]
    Findings -->|has failing input| Ladder["3-step proof ladder"]
```

### The 3-step proof ladder

Each finding with a failing input is verified, stopping at the first step that settles it:

```mermaid
flowchart TD
    F["Finding + failing input"] --> P1["Step 1 — Probe:<br/>temporary repro in the OS temp dir,<br/>outside Oracle and all tracked paths,<br/>try/finally, deleted before any commit"]
    P1 -->|probe passes| H1["Brief only: 'checked, holds (probe: ...)'"]
    P1 -->|reproduces the defect| Route["Classify (table below)"]
    P1 -->|probe cannot settle it| P2["Step 2 — Headroom:<br/>measure real data vs the failure limit"]
    P2 -->|"headroom &gt; 100x"| H2["Brief only: 'checked, holds<br/>(measured ... revisit if ...)'"]
    P2 -->|"headroom ≤ 100x or unmeasurable"| P3["Step 3 — Fix:<br/>fix card, Restores: review - &lt;finding&gt;,<br/>Done when = full suite; Dispatch it"]
```

`/pull-work` never parks a `code-review` finding in `## Carry-forward` — a finding is proven harmless in the brief, or it becomes work.

### Classification

| Finding | Action |
| --- | --- |
| Behavior that violates the spec and a scenario should catch | Revise: a `build` Card owning a new scenario; `Next: phase review PNN` |
| Defect no black-box test can express (injection, leak, unsafe I/O, misleading shared structure) | `fix` Card, `Restores: review - <finding>`, full suite as `Done when`; dispatched immediately |
| Code is right but the spec is wrong or silent | Redirect to [behavior-spec](../../.github/skills/behavior-spec/README.md) |
| Style, naming, or preference | Dropped |

## Completing the Phase

With no actionable finding: remove `Review pending`, record non-review cross-phase reminders under `## Carry-forward` in `plan.md`, set the Phase `completed`, run [plan-check.mjs](../../.github/skills/pull-work/scripts/plan-check.mjs) and fix every line it prints, then commit. `Next` becomes `plan PNN+1` mid-plan, `carry-forward` on the final Phase with open reminders, or `done` once every requirement and quality threshold has a passing scenario. Review-driven `fix` Cards instead replace `Review pending`, the full [Gate](./README.md) reruns after they land, and the next Review pass checks only them against the fixed state at `HEAD`.

<!-- tracked-doc: workflow-core -->
