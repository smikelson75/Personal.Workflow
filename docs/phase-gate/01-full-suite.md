# Gate Step 1 — Full Suite

[← Phase Gate hub](./README.md)

The first Gate step runs the phase header's `suite:` command — the full test suite — and requires exit 0, excluding only the `Known failures` listed with an owning later Phase. `gate-suites.mjs run` starts it. The first pass of a Phase runs every suite; when the suite line can be split, later passes leave out the sibling `Product` suites, which then run once before the Phase completes. It is the only numbered step the `small` lane runs.

## The Pieces

| Piece | Where | What it contributes |
| --- | --- | --- |
| `Gate: suite:` line | [phase-NN.md header](../../core/skills/work-planner/references/PHASE-FORMAT.md) | The full test command, written by `work-planner` at planning time. A runner other than `node --test` must be written to report TAP on stdout. The line is splittable, or the marker `- deferral: off - <reason>` stands directly under it |
| [suite-line.mjs](../../core/skills/pull-work/scripts/suite-line.mjs) `check` | pull-work script, run by `/work-planner` before it commits a phase file | Says whether the suite line is splittable and the Harness `run` command is usable. A failing line prints the reason and, when there is one fix, a `Corrected:` line |
| `Harness:` lines | phase-NN.md header | `run` (how to run and select/exclude tests), `tag` (how a test carries its scenario ID), `count` (how to read how many ran), `assert` (regex matching expectation lines) |
| `Known failures` | phase-NN.md header | Pre-existing failing tests, each `` `<test title>` - owner PNN `` where `PNN` is a later Phase |
| [gate-suites.mjs](../../core/skills/pull-work/scripts/gate-suites.mjs) | pull-work script | `run <slug> <PNN> [--full]` runs the suite step, applies the `Known failures` exclusions, and saves the results that [Traceability](./02-traceability.md) reads; `deferred` runs the sibling suites that later passes left out; `landing` names the Phases to re-verify after a `main` merge |
| Language Add-on harness | e.g. [vitest-typescript](../../language-addons/node-typescript/vitest-typescript/SKILL.md) | Standardizes the unit vs. black-box acceptance test layout the suite command runs against |

## How It Works

```mermaid
flowchart TD
    PH["phase-NN.md header"] -->|"suite command +<br/>Known failures of later Phases"| CMD["gate-suites.mjs run &lt;slug&gt; &lt;PNN&gt;"]
    CMD --> SPLIT{"Suite line splittable,<br/>with no deferral marker?"}
    SPLIT -->|no| WHOLE["Full pass: the whole line as written;<br/>Sibling deferral off: &lt;reason&gt; when<br/>there are sibling suites and no marker"]
    WHOLE --> RES
    SPLIT -->|yes| MODE{"Full pass already ran on this<br/>merge base with main?"}
    MODE -->|"no, or --full"| FULL["Full pass: own suites,<br/>then each sibling Product's suites"]
    MODE -->|yes| RED["Reduced pass: own suites only<br/>Gate suites: deferred &lt;slugs&gt;"]
    FULL --> RES["TAP results and pass state saved<br/>in the Git folder"]
    RED --> RES
    RES -->|exit 0| PASS(["Step passes → Traceability"])
    RES -->|"exit 1: a test failed"| FAIL(["Gate fails → Next: triage PNN"])
    CMD -->|"exit 3: Gate suites stopped"| STOP(["Stop; Next stays gate PNN"])
```

Key mechanics:

- **`Known failures` are scoped by owner.** An entry `` `<title>` - owner P05 `` is excluded only from the Gates of Phases *before* P05. When P05 gates, that test must pass. `gate-suites.mjs` compares the owner number with the gated Phase and excludes only the titles still owned by a later one. If the runner cannot exclude a title safely, the step stops before any command starts.
- **Splittable suite lines.** The Gate splits a line only when written rules say which words are the runner, its options, and its test paths: steps joined only by ` && `, exactly one step that names test paths, option values written with `=`, and options before the paths. It never guesses. A line that fails the rules, or that has the deferral marker, runs whole on every pass, and no deferred suite run follows. Quoted words reach the test runner whole, on Windows and POSIX.
- **Full and reduced passes.** For a line that can be split, a pass is full when the Phase has no earlier full pass, when the merge base with `main` changed, when the saved state is lost, or with `--full`. Otherwise it is reduced and runs only the active `Product`'s suites. Missing state always leads to more suites, never fewer.
- **The deferred suite run.** When [Review](./05-review.md) ends clean after a reduced pass, `gate-suites.mjs deferred` runs the sibling suites once before the Phase is set `completed`, so breakage in a sibling `Product` still blocks completion. When no run is due, it starts no test.
- **Results stay out of the working tree.** Results and pass state live in the folder `git rev-parse --git-path workflow-core/gate/<slug>-<PNN>` prints, so `git status` never changes.
- **Deliberately failing tests never reach the Gate.** During Dispatch, each Card's `Done when` command runs only the tests named for that Card, so another Card's failing tests do not run there. When the Project Repo has a `lint.workflow.json`, `done-when.mjs tap --card` adds one more command, `focused-lint.mjs check`, which lints only the files in the Card's `Files`; it is no part of the Gate. The same check fails on a `Lint Exception` that names no rule or reason, and on a new one that the Card does not plan, unless `senior-engineer` added it for a line or function. Before each Card's Dispatch, `focused-lint.mjs format` also formats the Card's existing files and commits them on their own as `style(<slug>): format files for SNN`, so the Card's own diff and every Review diff show only behavior changes; without a `lint.workflow.json` no formatting commit is made. The `Done when` uses the suite line's runner when that line is splittable and the Harness `run` command otherwise; when neither can be used, `/pull-work` stops with `done-when: no usable runner - <reason>` and dispatches nothing. A break in an older test does not stop the Card. It fails the Gate and goes to [Triage](./06-triage.md). A Card written earlier with `{regression-exclude}` still materializes as before. By Gate time every Slice is `completed`, so the only allowed failures are `Known failures` owned by later Phases.
- **`small` lane:** the Gate is this step, plus the deferred suite run after Review — no traceability, lock, or mutation.

## Relationship to the Other Steps

The suite proves "everything passes"; it cannot prove "the right things were tested" (that is [Traceability](./02-traceability.md)), that the tests are the ones that were approved (that is [Locked Tests](./03-locked-tests.md)), or that the tests would notice a behavior change (that is [Mutation Testing](./04-mutation-testing.md)). The four steps are complementary, which is why a review-driven `fix` Card still reruns all four.

Any failure here routes to [Triage](./06-triage.md), where a failing test of a completed Slice becomes a `fix` Card (or a `test-fix` fixture Card when the fixture itself breaks a further spec rule).

<!-- tracked-doc: workflow-core -->
