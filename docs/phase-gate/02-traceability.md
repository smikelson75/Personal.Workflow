# Gate Step 2 — Traceability

[← Phase Gate hub](./README.md)

The second Gate step proves coverage, not just passing: **every scenario ID owned by this Phase's Cards has a tagged test that ran and passed**, and every failing test is a `Known failures` entry of this Phase whose owner is a later Phase. A green suite with a missing scenario fails here.

## The Pieces

| Piece | Where | What it contributes |
| --- | --- | --- |
| `Scenarios:` lines | Each `build` / `verify` Card in [phase-NN.md](../../.github/skills/work-planner/references/PHASE-FORMAT.md) | `R3-01: Given …, when …, then …` — each scenario ID has exactly one owning Card |
| `Covers:` line | phase-NN.md header | The requirement IDs and `Q-` threshold IDs the Phase claims; the Cards' scenarios are what the Gate traces |
| `Harness: tag:` | phase-NN.md header | How a test carries its scenario ID (e.g. test title starts with `[R3-01]`) |
| `Gate: traceability:` | phase-NN.md header | The command or procedure listing scenario IDs with a test that ran and passed |
| [trace.mjs](../../.github/tools/workflow-core/scripts/trace.mjs) | Workflow Core tool | Reference implementation: reads TAP output, exits 0 only when every ID has a passing test and no unlisted test fails |
| [plan-check.mjs](../../.github/skills/pull-work/scripts/plan-check.mjs) | pull-work script | At Phase completion, verifies `plan.md`'s gap line lists exactly the IDs still uncovered (`none` when `Next: done`) |

## How It Works

```mermaid
flowchart TD
    Spec[".workflow/specs/&lt;slug&gt;-spec.md<br/>requirements R# and thresholds Q-#"] -->|Covers| PH["phase-NN.md header"]
    PH --> Cards["Cards own scenarios:<br/>R3-01, R3-02, ..."]
    Cards -->|written before coding,<br/>tagged per Harness tag rule| Tests["Acceptance tests<br/>titles carry scenario IDs"]
    Tests --> Run["Suite run → TAP / reporter output"]
    Run --> TR["trace.mjs &lt;scenario IDs&gt;<br/>(--tap, --phase-file)"]
    PH -->|Known failures,<br/>owner later phase| TR
    TR -->|"every ID passed AND<br/>no unlisted test failed"| PASS(["Step passes → Locked Tests"])
    TR -->|ID missing, failed,<br/>or unexpected failure| FAIL(["Gate fails → Next: triage PNN"])
```

Key mechanics:

- **Ownership is single and explicit.** Each scenario has exactly one owning `build` Card; `fix` and `test-fix` Cards reference scenarios through `Restores` and never own them. A `Scope: regression` Card instead lists new scenario IDs under `Adds`, which are appended to the phase header's `traceability:` line, so this step traces them too. Ownership makes "which Card must answer for this missing scenario" a lookup, not a judgment call.
- **Tags make the link machine-checkable.** The Harness `tag` rule (scenario ID in the test title) is what lets a script — not a model — assert the scenario→test link. `trace.mjs` exits non-zero when an ID has no passing test *or* when a test outside the expected set fails.
- **Same exclusions as the suite.** `trace.mjs --phase-file <phase> --skip-pattern` derives the suite's skip pattern from `Known failures`, so steps 1 and 2 agree on exactly which tests are out of scope.
- **Two failure shapes, two Triage rows.** An owned ID whose test *exists but fails* becomes a `fix` Card; an owned ID whose test is *missing* goes back to planning as a Revise (see [Triage](./06-triage.md)).

## Why It Exists

Traceability is the anti-drift check between spec and code: the Behavior Spec's requirements flow into `Covers`, `Covers` flows into Card scenarios, scenarios flow into tagged tests, and this step closes the loop by confirming the tests ran and passed. Without it, a Phase could go green while silently dropping a requirement. At plan completion, `Next: done` is only legal once every requirement and quality threshold in the spec has a passing scenario — checked by [plan-check.mjs](../../.github/skills/pull-work/scripts/plan-check.mjs) before the completion commit.

<!-- tracked-doc: workflow-core -->
