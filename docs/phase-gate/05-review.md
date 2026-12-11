# After a Passing Gate — Review

[← Phase Gate hub](./README.md)

A fully passing Gate sets `Next: review PNN`. Review runs on every code Phase through three `Review Lens`es, dispatched as three `code-review` agents in one parallel batch, and it is deliberately narrow: only high-confidence defects, and every finding must carry a `failing input:` or `proof:` or it is dropped. A Card's `Review` line changes nothing, and there is no `Review: required` flag.

## The Pieces

| Piece | Where | What it contributes |
| --- | --- | --- |
| Review Lenses | [pull-work SKILL.md](../../.github/skills/pull-work/SKILL.md), Review section | `Contract & Edge Cases`, `Trust, OS & Resource Safety`, `Cross-File & Sibling Consistency`: one `code-review` agent each, run on every code Phase |
| [review-scope.mjs](../../.github/skills/pull-work/scripts/review-scope.mjs) | pull-work script | `sweep <slug> <PNN>` computes the Phase scope as `main...HEAD` over the Phase's files, `refix <slug> <pre-fix>` the re-review scope, `merge <slug> <merge>` the post-merge scope. Exit 0 prints `file:` lines and a `Review scope:` line; exit 3 stops; exit 4 means the Phase has no code, so no lens runs |
| [fixture-leak.mjs](../../.github/skills/pull-work/scripts/fixture-leak.mjs) | pull-work script | Runs after every passing `junior`/`senior` Card: flags test string literals (≥ 8 chars, absent from the spec) that reappear verbatim in product code — the signature of code special-cased to pass a test. It skips contract strings (names the spec or tooling defines) and test files, and writes no `Review` line: a hit is printed in the Brief and is only a clue for the `Cross-File & Sibling Consistency` lens; the slice still completes |
| `Review pending:` line | [plan.md](../../.github/skills/work-planner/references/PLAN-FORMAT.md) | Only the review-driven `fix` Cards; written when the first one is added, so the next pass is a re-review of the fixed state |
| `code-review` agent | [agents README](../../.github/agents/README.md) | Read-only reviewer, invoked once per Review Lens, returning only high-confidence defects; Copilot CLI substitutes its built-in code review, Claude Code runs the agent file |
| [plan-check.mjs](../../.github/skills/pull-work/scripts/plan-check.mjs) | pull-work script | Pre-completion check: Phase marked completed, no leftover slice table or `Review pending` line, gap line correct |

## How a Pass Works

```mermaid
flowchart TD
    Gate(["Gate passed → Next: review PNN"]) --> Scope["review-scope.mjs sweep &lt;slug&gt; &lt;PNN&gt;"]
    Scope -->|"exit 4: no code"| Done["Complete the phase"]
    Scope -->|"exit 3"| Stop["Stop; Next unchanged"]
    Scope -->|"exit 0: file: lines + Review scope:"| Dispatch["Three code-review agents, one parallel batch:<br/>Contract &amp; Edge Cases, Trust, OS &amp; Resource Safety,<br/>Cross-File &amp; Sibling Consistency<br/>git diff &lt;range&gt; -- &lt;files&gt; + spec + each card's Decisions<br/>(re-review also gets HEAD contents)"]
    Dispatch --> Findings["Findings — each must carry<br/>'failing input: &lt;concrete input&gt;' or 'proof: &lt;concrete mismatch&gt;'"]
    Findings -->|neither| Drop["Dropped as no failing input or proof:<br/>not a finding; written nowhere"]
    Findings -->|has one| Ladder["3-step proof ladder"]
```

### The 3-step proof ladder

Each finding with a failing input or proof is verified, stopping at the first step that settles it:

```mermaid
flowchart TD
    F["Finding + failing input or proof"] --> P1["Step 1 — Probe:<br/>temporary repro in the OS temp dir,<br/>outside Oracle and all tracked paths,<br/>try/finally, deleted before any commit"]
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
