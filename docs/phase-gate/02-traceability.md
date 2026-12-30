# Gate Step 3 — Traceability

[← Phase Gate hub](./README.md)

The third Gate step proves coverage, not just passing: **every scenario ID owned by this Phase's Cards has a tagged test that ran and passed**, and every failing test is a `Known failures` entry of this Phase whose owner is a later Phase. A green suite with a missing scenario fails here. The step reads the results that [Full Suite](./01-full-suite.md) saved and starts no test.

## The Pieces

| Piece | Where | What it contributes |
| --- | --- | --- |
| `Scenarios:` lines | Each `build` / `verify` Card in [phase-NN.md](../../core/skills/work-planner/references/PHASE-FORMAT.md) | `R3-01 (acceptance): Given …, when …, then …` or `R3-02 (unit): …`. Each scenario ID has exactly one owning Card. A scenario with no kind is an acceptance case of an older Card |
| `Covers:` line | phase-NN.md header | The requirement IDs and `Q-` threshold IDs the Phase claims; the Cards' scenarios are what the Gate traces |
| `Harness: tag:` | phase-NN.md header | How a test carries its scenario ID (e.g. test title starts with `[R3-01]`) |
| `Gate: traceability:` | phase-NN.md header | `gate-suites.mjs trace <slug> <PNN>` followed by the owned scenario IDs as plain text. `/pull-work` runs that command also for a header written earlier with another one |
| [gate-suites.mjs](../../core/skills/pull-work/scripts/gate-suites.mjs) `trace` | pull-work script | Reads the TAP results saved by the full suite run and by the runs of single failing tests; exits 0 only when every ID has a passing test and no unlisted test fails |
| [plan-check.mjs](../../core/skills/pull-work/scripts/plan-check.mjs) | pull-work script | At Phase completion, verifies `plan.md`'s gap line lists exactly the IDs still uncovered (`none` when `Next: done`) |

## How It Works

```mermaid
flowchart TD
    Spec[".workflow/specs/&lt;slug&gt;-spec.md<br/>requirements R# and thresholds Q-#"] -->|Covers| PH["phase-NN.md header"]
    PH --> Cards["Cards own scenarios:<br/>R3-01, R3-02, ..."]
    Cards -->|written before coding,<br/>tagged per Harness tag rule| Tests["Acceptance tests and locked unit tests<br/>titles carry scenario IDs"]
    Tests --> Run["Suite step → saved TAP results"]
    Run --> TR["gate-suites.mjs trace &lt;slug&gt; &lt;PNN&gt;<br/>(starts no test)"]
    PH -->|"owned scenario IDs"| TR
    PH -->|Known failures,<br/>owner later phase| TR
    TR -->|"every ID passed AND<br/>no unlisted test failed"| PASS(["Step passes → Locked Tests"])
    TR -->|ID missing| FAIL(["Next: triage PNN"])
    TR -->|"ID failed,<br/>or unexpected failure"| LATE(["Late Fix"])
    TR -->|"exit 3: no usable results for HEAD"| STOP(["Stop; Next stays gate PNN"])
```

Key mechanics:

- **Ownership is single and explicit.** Each scenario has exactly one owning `build` Card; `fix` and `test-fix` Cards reference scenarios through `Restores` and never own them. A `Scope: regression` Card instead lists new scenario IDs under `Adds`, which are appended to the phase header's `traceability:` line, so this step traces them too. Ownership makes "which Card must answer for this missing scenario" a lookup, not a judgment call.
- **Tags make the link machine-checkable.** The Harness `tag` rule (scenario ID in the test title) is what lets a script — not a model — assert the scenario→test link. `gate-suites.mjs trace` exits 1 when an ID has no passing test *or* when a test outside the expected set fails.
- **Same exclusions as the suite.** Both verbs of `gate-suites.mjs` read the same `Known failures`, so steps 2 and 3 agree on exactly which tests are out of scope.
- **Only standing results count.** The saved results must be complete and still stand for the current `HEAD`; the commits of `Late Fix`es whose reruns passed do not cancel them. A test that passed by itself after a failure counts as passed. Missing, cut-off, or older results print `Traceability stopped:` with exit 3.
- **Only tests in the active `Oracle` cover an ID.** A passing test counts when its file is in the active `Product`'s `Oracle`. A test in a sibling `Product`'s `Oracle`, or in a file outside every `Oracle`, never covers an ID, also when its title carries the tag. When a runner does not name the file of a result, the ID counts only if an `Oracle` file holds the tag and no file outside it can give that title.
- **Two failure shapes, two routes.** An owned ID whose test *exists but fails* becomes a [Late Fix](./06-triage.md#late-fix); an owned ID whose test is *missing* goes to Triage and back to planning as a Revise (see [Late Fix and Triage](./06-triage.md)).

## Why It Exists

Traceability is the anti-drift check between spec and code: the Behavior Spec's requirements flow into `Covers`, `Covers` flows into Card scenarios, scenarios flow into tagged tests, and this step closes the loop by confirming the tests ran and passed. Without it, a Phase could go green while silently dropping a requirement. At plan completion, `Next: done` is only legal once every requirement and quality threshold in the spec has a passing scenario — checked by [plan-check.mjs](../../core/skills/pull-work/scripts/plan-check.mjs) before the completion commit.

<!-- tracked-doc: workflow-core -->
