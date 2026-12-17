# Gate Step 1 — Full Suite

[← Phase Gate hub](./README.md)

The first Gate step runs the phase header's `suite:` command — the full test suite — and requires exit 0, excluding only the `Known failures` listed with an owning later Phase. It is the only step the `small` lane runs.

## The Pieces

| Piece | Where | What it contributes |
| --- | --- | --- |
| `Gate: suite:` line | [phase-NN.md header](../../.github/skills/work-planner/references/PHASE-FORMAT.md) | The full test command, written by `work-planner` at planning time |
| `Harness:` lines | phase-NN.md header | `run` (how to run and select/exclude tests), `tag` (how a test carries its scenario ID), `count` (how to read how many ran), `assert` (regex matching expectation lines) |
| `Known failures` | phase-NN.md header | Pre-existing failing tests, each `` `<test title>` - owner PNN `` where `PNN` is a later Phase |
| [trace.mjs](../../.github/tools/workflow-core/scripts/trace.mjs) `--skip-pattern` | Workflow Core tool | Prints the exclusion pattern from `Known failures`, so the suite and traceability steps exclude the *same* tests |
| Language Add-on harness | e.g. [vitest-typescript](../../language-addons/node-typescript/vitest-typescript/SKILL.md) | Standardizes the unit vs. black-box acceptance test layout the suite command runs against |

## How It Works

```mermaid
flowchart TD
    PH["phase-NN.md header"] -->|"Known failures:<br/>&lt;test title&gt; - owner PNN"| TR["trace.mjs --phase-file &lt;phase&gt; --skip-pattern"]
    TR -->|"escaped regex of titles whose<br/>owner phase &gt; gated phase"| CMD["suite command with<br/>--test-skip-pattern &lt;pattern&gt;"]
    PH -->|"Gate: suite: &lt;full test command&gt;"| CMD
    CMD --> RUN["Run the full suite"]
    RUN -->|exit 0| PASS(["Step passes → Traceability"])
    RUN -->|any unexpected failure| FAIL(["Gate fails → Next: triage PNN"])
```

Key mechanics:

- **`Known failures` are scoped by owner.** An entry `` `<title>` - owner P05 `` is excluded only from the Gates of Phases *before* P05. When P05 gates, that test must pass. [trace.mjs](../../.github/tools/workflow-core/scripts/trace.mjs) compares the owner number against the `# PNN` heading of the phase file and emits only the still-excluded titles.
- **One pattern, two steps.** The same `--skip-pattern` output feeds both the suite command and the traceability check, so a test cannot be excluded in one step and counted in the other.
- **Deliberately failing tests never reach the Gate.** During Dispatch, each Card's `Done when` command runs only the tests named for that Card, so another Card's failing tests do not run there. A break in an older test does not stop the Card. It fails the Gate and goes to [Triage](./06-triage.md). A Card written earlier with `{regression-exclude}` still materializes as before. By Gate time every Slice is `completed`, so the only allowed failures are `Known failures` owned by later Phases.
- **`small` lane:** the Gate is this step alone — no traceability, lock, or mutation.

## Relationship to the Other Steps

The suite proves "everything passes"; it cannot prove "the right things were tested" (that is [Traceability](./02-traceability.md)), that the tests are the ones that were approved (that is [Locked Tests](./03-locked-tests.md)), or that the tests would notice a behavior change (that is [Mutation Testing](./04-mutation-testing.md)). The four steps are complementary, which is why a review-driven `fix` Card still reruns all four.

Any failure here routes to [Triage](./06-triage.md), where a failing test of a completed Slice becomes a `fix` Card (or a `test-fix` fixture Card when the fixture itself breaks a further spec rule).

<!-- tracked-doc: workflow-core -->
