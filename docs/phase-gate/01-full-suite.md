# Gate Step 2 — Full Suite

[← Phase Gate hub](./README.md)

The second Gate step runs the phase header's `suite:` command — the full test suite — and requires that no test breaks, excluding only the `Known failures` listed with an owning later Phase. `gate-suites.mjs run` starts it, after [Review](./05-review.md) and [Mutation Testing](./04-mutation-testing.md) are done. It runs once per Phase, with every sibling `Product` suite. It is the only numbered step the `small` lane runs.

## The Pieces

| Piece | Where | What it contributes |
| --- | --- | --- |
| `Gate: suite:` line | [phase-NN.md header](../../core/skills/work-planner/references/PHASE-FORMAT.md) | The full test command, written by `work-planner` at planning time. It names each `unit/` folder that holds [locked unit tests](./03-locked-tests.md). A runner other than `node --test` must be written to report TAP on stdout. The line is splittable, or the marker `- deferral: off - <reason>` stands directly under it |
| [suite-line.mjs](../../core/skills/pull-work/scripts/suite-line.mjs) `check` | pull-work script, run by `/work-planner` before it commits a phase file | Says whether the suite line is splittable and the Harness `run` command is usable. A failing line prints the reason and, when there is one fix, a `Corrected:` line |
| `Harness:` lines | phase-NN.md header | `run` (how to run and select/exclude tests), `tag` (how a test carries its scenario ID), `count` (how to read how many ran), `assert` (regex matching expectation lines) |
| `Known failures` | phase-NN.md header | Pre-existing failing tests, each `` `<test title>` - owner PNN `` where `PNN` is a later Phase |
| [gate-suites.mjs](../../core/skills/pull-work/scripts/gate-suites.mjs) | pull-work script | `run <slug> <PNN>` runs the suite step, applies the `Known failures` exclusions, runs each failing test once more by itself, and saves the results that [Traceability](./02-traceability.md) reads; `rerun` runs the tests of a [Late Fix](./06-triage.md#late-fix) round; `landing` names the Phases to re-verify after a `main` merge |
| `suite.workflow.json` | Project Repo root, optional | Lists shared test helpers and setup files as `{"shared": ["<path>", ...]}`. A `Late Fix` that changes one of them starts a new full suite run |
| [slow-tests.mjs](../../core/skills/work-planner/scripts/slow-tests.mjs) | work-planner script | Keeps the `Slow Test List`, `.workflow/slow-tests.json`. `fill <slug> <PNN>` adds the slow acceptance test files of the saved run and sets a `waiting` file back to `moved` when every case of it in the run is approved to stay, `commit <slug>` commits the list alone, and `list` prints its counts or only the entries that its options select. `moved` and `stays` record what a move Card did with a file |
| Language Add-on harness | e.g. [vitest-typescript](../../language-addons/node-typescript/vitest-typescript/SKILL.md) | Standardizes the unit vs. black-box acceptance test layout the suite command runs against |

## How It Works

```mermaid
flowchart TD
    PH["phase-NN.md header"] -->|"suite command +<br/>Known failures of later Phases"| CMD["gate-suites.mjs run &lt;slug&gt; &lt;PNN&gt;"]
    CMD --> SPLIT{"Suite line splittable,<br/>with no deferral marker?"}
    SPLIT -->|no| WHOLE["The whole line as written;<br/>Sibling deferral off: &lt;reason&gt; when<br/>there are sibling suites and no marker"]
    SPLIT -->|yes| FULL["Own suites, then each sibling<br/>Product's suites in a run of its own"]
    WHOLE --> RES["TAP results and the local record saved<br/>in the Git folder"]
    FULL --> RES
    RES -->|no test failed| PASS(["Step passes → Traceability"])
    RES -->|a test failed| SELF["Each failing test runs<br/>once by itself"]
    SELF -->|"passes: Passed by itself:"| PASS
    SELF -->|"exit 1: fails again"| FAIL(["A break → Late Fix"])
    CMD -->|"exit 3: Gate suites stopped"| STOP(["Stop; Next stays gate PNN"])
```

Key mechanics:

- **`Known failures` are scoped by owner.** An entry `` `<title>` - owner P05 `` is excluded only from the Gates of Phases *before* P05. When P05 gates, that test must pass. `gate-suites.mjs` compares the owner number with the gated Phase and excludes only the titles still owned by a later one. If the runner cannot exclude a title safely, the step stops before any command starts.
- **Splittable suite lines.** The Gate splits a line only when written rules say which words are the runner, its options, and its test paths: steps joined only by ` && `, exactly one step that names test paths, option values written with `=`, and options before the paths. It never guesses. A line that fails the rules, or that has the deferral marker, runs whole. Quoted words reach the test runner whole, on Windows and POSIX. A test list too long for one command runs in several commands, and each file runs once.
- **Files outside every `Oracle` run with the own suites.** When the split line names a test file that no plan's `Oracle` holds, that file runs in the active `Product`'s part.
- **Node results name their file.** On `node --test` steps, `gate-suites.mjs` uses its own TAP reporter, [gate-reporter.mjs](../../core/skills/pull-work/scripts/gate-reporter.mjs). It adds a `location:` line to each passing test and a `started:` line with the file that the runner started. When a helper file registers a failing test, the file that the runner started is run again, not the helper.
- **Once per Phase.** There is no smaller pass and no later run of the sibling suites. The step runs again only when `phase-step.mjs` prints `Step: suite`, because the saved results no longer stand, or when a `Late Fix` changed a file that `suite.workflow.json` lists.
- **A failing test gets one run by itself.** Each failing test runs once more, one file at a time, with no other test process. A test that passes then counts as passed, also for Traceability, and the Brief prints `Passed by itself: <path> - <title>`. A test that fails again is a break and goes to a [Late Fix](./06-triage.md#late-fix).
- **Results stay out of the working tree.** Results and the local record live in the folder `git rev-parse --git-path workflow-core/gate/<slug>-<PNN>` prints, so `git status` never changes.
- **Slow test files are recorded.** After every `gate-suites.mjs run` or `rerun` that exits 0 or 1, in both lanes and also at `Branch Landing`, `/pull-work` runs `slow-tests.mjs fill`. An acceptance test file with at least one case of 3 seconds or more becomes a `waiting` entry of the `Slow Test List`; locked unit suites never do. The Phase's completion commit carries the changed list. When no completion commit follows directly, `slow-tests.mjs commit` makes the commit `docs(<slug>): update slow test list` first. A list that is not valid, or a stop of the script, is named in the Brief and stops nothing. A later Phase that edits a module with `waiting` files takes them along with a [move Card](./03-locked-tests.md#fixture-repair--the-sanctioned-exception), and their entries become `moved` or `stays`. A `moved` file goes back to `waiting` only when a slow case of it is not one that its last `completed` move Card lists as staying. A `waiting` file with at least 1 case in the run, and with every one of its cases in the run on that list, becomes `moved` in the same step, without a Card or a question.
- **Deliberately failing tests never reach the Gate.** During Dispatch, each Card's `Done when` command runs only the tests named for that Card, so another Card's failing tests do not run there. When the Project Repo has a `lint.workflow.json`, `done-when.mjs tap --card` adds one more command, `focused-lint.mjs check`, which lints only the files in the Card's `Files`; it is no part of the Gate. On a fix Card that a Review or `Late Fix` round adds (a `Kind: fix` Card with a `Pre-fix:` line), the check fails only on misses that the Card added; every other Card fails on each miss in its files. The same check fails on a `Lint Exception` that names no rule or reason, and on a new one that the Card does not plan, unless `senior-engineer` added it for a line or function. Before each Card's Dispatch, `focused-lint.mjs format` also formats the Card's existing files and commits them on their own as `style(<slug>): format files for SNN`, so the Card's own diff and every Review diff show only behavior changes; without a `lint.workflow.json` no formatting commit is made. The `Done when` uses the suite line's runner when that line is splittable and the Harness `run` command otherwise; when neither can be used, `/pull-work` stops with `done-when: no usable runner - <reason>` and dispatches nothing. The engineers run no test outside the `Done when`; they name other tests that their change can break in a `Tests at risk` line, which `/pull-work` copies into the Brief. A break in an older test does not stop the Card. It surfaces in the full suite and becomes a [Late Fix](./06-triage.md#late-fix). A Card written earlier with `{regression-exclude}` still materializes as before. By Gate time every Slice is `completed`, so the only allowed failures are `Known failures` owned by later Phases.
- **`small` lane:** this step is the whole Gate after Review — no traceability, lock, or mutation.

## Relationship to the Other Steps

The suite proves "everything passes"; it cannot prove "the right things were tested" (that is [Traceability](./02-traceability.md)), that the tests are the ones that were approved (that is [Locked Tests](./03-locked-tests.md)), or that the tests would notice a behavior change (that is [Mutation Testing](./04-mutation-testing.md)). The four steps are complementary. Review fix Cards land before this step, so one run covers them all.

A test that fails here and again by itself becomes a [Late Fix](./06-triage.md#late-fix) in the same run: a `fix` Card, or a `test-fix` fixture Card when the fixture itself breaks a further spec rule.

<!-- tracked-doc: workflow-core -->
