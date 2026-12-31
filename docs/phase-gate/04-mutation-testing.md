# Gate Step 1 — Mutation Testing

[← Phase Gate hub](./README.md)

The first Gate step runs after [Review](./05-review.md) and before the full suite. It tests **the tests themselves**: it checks whether your unit tests would *notice* a behavior change, not just whether they pass. A mutation tool makes many small changes (**mutants**, such as `a > b` → `a >= b`) to the production code the Phase changed and reruns the unit tests against each mutant. A mutant that passes all unit tests (**survived**) or is never hit (**no coverage**) is a gap in the test suite. Only mutants on lines that the Phase changed count.

The Workflow Core names no mutation tool. It defines the **Mutation Contract**, and a mutation **Language Add-on** for your stack runs the tool.

When this step does not run:

- **`small` lane:** never runs it (its Gate is [Full Suite](./01-full-suite.md) only).
- **`mutation: none` or `mutation: skipped - <cause>` on the phase Gate:** no gate script runs and the Brief prints that line. Review is unchanged: every code Phase already gets all three Review Lenses, and `work-planner` writes no `Review` flag. A legacy `unsupported for <stack>` line counts as skipped.
- **Mutation Config changed to `{"addon": "none"}` after planning:** the Brief prints `Mutation: skipped - Mutation Config is none`.

When nothing in scope changed in the Phase, the step runs, the gate script reports no files and exits `0`, and the Brief prints `Mutation: <add-on> - nothing to mutate`.

## End-to-End Lifecycle (How the Pieces Connect)

Mutation testing spans four stages across a project. Only the last stage runs at the Phase Gate — the earlier stages set up the add-on, check it during planning, and make sure unit tests exist by Gate time.

```mermaid
flowchart TD
    S0["0. One-time repo setup<br/>Install the stack's mutation add-on;<br/>once unit tests exist, run its skill<br/>→ tool config + mutation.workflow.json"]
    S1["1. Plan time (/work-planner Plan step 2a)<br/>Runs mutation-check.mjs"]
    S2["2. Slice build (/pull-work Dispatch)<br/>Mutation does NOT run per Slice;<br/>build Cards include matching unit-test files<br/>in Files: so unit tests are written alongside code"]
    S3["3. Mutation step (/pull-work Gate, after Review)<br/>Runs mutation-round.mjs open &lt;slug&gt; &lt;PNN&gt;"]

    S0 --> S1
    S1 -->|"add-on resolves (exit 0)"| S1A["Gate line:<br/>mutation: &lt;add-on&gt; (&lt;stack&gt;)"]
    S1 -->|"config is none (exit 0)"| S1B["Gate line: mutation: none<br/>Review unchanged"]
    S1 -->|"config missing or unusable (exit 3)"| S1C["Developer chooses:<br/>continue without (skipped),<br/>record none, or exit to set up"]

    S1A --> S2 --> S3
    S3 -->|"exit 0"| Rev(["Full suite"])
    S3 -->|"exit 1 (unusable run)"| Inc["Stop: Mutation stopped: &lt;cause&gt;;<br/>Next stays gate PNN"]
    S3 -->|"exit 3 (targets on changed lines)"| Fix(["One mutation fix round"])
```

## The Pieces (and Where They Live)

| Piece | Where it lives | When it runs | What it does |
| --- | --- | --- | --- |
| `mutation.workflow.json` (**Mutation Config**) | Project Repo root, committed | Written at setup, read at Plan and Gate time | Names the add-on and its arguments: `{"addon": "<name>", "args": [...]}`, or `{"addon": "none"}`. An older `waiverCap` value is still read and has no effect |
| `.workflow/mutation-waivers.json` (**Waiver File**) | Project Repo, committed | Read at Gate time, written by `mutation-round.mjs` | Holds the confirmed equivalent mutants that later Gate runs filter out. The guard hook denies agent edits |
| [mutation-check.mjs](../../core/skills/work-planner/scripts/mutation-check.mjs) | Workflow Core | **Plan time** (`/work-planner` step 2a) | Reads the Mutation Config, resolves the add-on, and compares its stack with the `Stack:` line in `AGENTS.md` |
| [mutation-run.mjs](../../core/skills/pull-work/scripts/mutation-run.mjs) | Workflow Core | **Mutation step**, called by `mutation-round.mjs` in the same process | Runs the add-on's gate script with `--since` and validates its result |
| Add-on `scripts/mutation-gate.mjs` | [stryker-dotnet](../../language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs), [stryker-node-esm](../../language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs), [stryker-javascript](../../language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs), [stryker-typescript](../../language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs) | Called by `mutation-run.mjs` | Scopes the changed files, runs the tool against **unit tests only**, checks the run is complete, and prints one JSON line |
| Add-on `SKILL.md` | [stryker-dotnet](../../language-addons/csharp/stryker-dotnet/SKILL.md), [stryker-node-esm](../../language-addons/node-esm/stryker-node-esm/SKILL.md), [stryker-javascript](../../language-addons/node-javascript/stryker-javascript/SKILL.md), [stryker-typescript](../../language-addons/node-typescript/stryker-typescript/SKILL.md) | One-time setup and repair | Declares `- **Mutation stack:**`, installs the tool, writes the tool config and Mutation Config, and explains failure signals |
| `Gate: mutation:` & Card `Files:` | [phase-NN.md](../../core/skills/work-planner/references/PHASE-FORMAT.md) | Written at Plan time, read at Dispatch & Gate | `Gate: mutation:` holds `<add-on> (<stack>)`, `none`, or `skipped - <cause>`. When it names an add-on, `build` Cards that touch mutated production code also list matching unit-test files in `Files:` |
| [mutation-round.mjs](../../core/skills/pull-work/scripts/mutation-round.mjs) + [mutation-reviewer](../../core/agents/mutation-reviewer.agent.md) | Workflow Core | **Mutation step** (`/pull-work` Gate) and after a `Late Fix` | Makes the first gate run (`open`), holds the one fix round (`check`, `verdict`, `fail`), settles rejected claims (`settle`), measures a `Late Fix` (`late`), and prints the Brief lines. The reviewer judges the round's tests and claims before the rerun |

> **Where the add-on is found:** in the Home layout, `$WORKFLOW_HOME/.workflow-core/language-addons/<stack-id>/<add-on>/`; in the copy layout, `.github/skills/<add-on>/`. A folder resolves only when it has both the `Mutation stack` line and the gate script. See [language-addons/README.md](../../language-addons/README.md) and the walkthroughs ([C#](../walkthrough-csharp.md), [Node.js](../walkthrough-node.md), [TypeScript](../walkthrough-typescript.md)) for setup steps.

## Stage 1 — The Check at Plan Time (`mutation-check.mjs`)

During Plan mode (step 2a of [work-planner SKILL.md](../../core/skills/work-planner/SKILL.md)), `/work-planner` runs from the repository root:

```text
node .github/skills/work-planner/scripts/mutation-check.mjs
```

| Repo state | Exit code | Output & what `/work-planner` does |
| --- | --- | --- |
| Config names an installed add-on for the repository's stack | `0` | Prints `mutation: <add-on> (<stack>)`. Recorded in `plan.md` (`Current state`) and the `phase-NN.md` header (`Gate: mutation:`). |
| Config is `{"addon": "none"}` | `0` | Prints a warning and `mutation: none`. |
| Config is missing or invalid, the add-on is not installed, or its stack does not match | `3` | Prints a warning and a default `mutation: skipped - <cause>` line. The Developer chooses: continue without mutation (default), record `none` (`--record-none` writes the config), or exit to set up mutation. |

Setting up a mutation add-on later takes effect on the next Plan mode run.

## Stage 2 — Execution in the Mutation Step (`mutation-round.mjs`)

Once every Slice in the Phase is `completed` and [Review](./05-review.md) is clean, `/pull-work` runs:

```text
node .github/skills/pull-work/scripts/mutation-round.mjs open <slug> <PNN>
```

It calls `mutation-run.mjs` in the same process, which runs the resolved add-on as `node <add-on folder>/scripts/mutation-gate.mjs <args...> --since <ref>`. On a Working Branch, `<ref>` is the merge base with `main`.

### Exit codes of `mutation-gate.mjs`

| Exit code | Meaning | What happens next |
| --- | --- | --- |
| `0` | Complete run with no unkilled mutant in scope, or nothing to mutate | Step passes → [Full Suite](./01-full-suite.md). The Brief holds the summary line and log path. |
| `1` | The run is unusable: tool missing or failed, or an incomplete run (`cause` names it) | On the first run, `/pull-work` stops with `Mutation stopped: <cause>`. `Next` stays `gate PNN`, nothing is committed for this step, and the Brief ends with `Continue: run /<add-on> in a fresh Conversation.` On the round's rerun, the round's tests are reverted and the step ends (see Stage 3) |
| `2` | Complete run with one or more survivors | Survivors that a waiver covers, and survivors on lines the Phase did not change, are left out. If any remain, they are the targets of one fix round (see Stage 3). If none remain, the step passes → [Full Suite](./01-full-suite.md) |

Any other exit code, output that is not one JSON line, a result that contradicts its exit code, a survivor with no non-empty `diff` (the mutated code that replaces the original), a result with survivors and an empty `unitSuites`, or a run that changes the working tree is a **contract breach**. It is handled as exit `1` and stops the Gate, on the first run and on the round's rerun alike, and the Brief ends with `Continue: run /<add-on> in a fresh Conversation.` A breach is never retried.

A path that appears during a gate run stays in place. The stop prints `Changed during the mutation run: <path>` for each one, and `/pull-work` never reverts, stages, moves, or commits it.

### The score on changed lines

The score is the kills on changed lines divided by those kills plus the unproven survivors on changed lines. When the add-on's result has the optional `killedLines`, the score is exact. Otherwise it can be an upper limit, shown as `at most <s>%`. The target is 90% in every repository. It is information only: a score under it never stops the Phase and starts no further round.

### Persisted waivers

A waiver records one confirmed equivalent mutant in the Waiver File. It matches a survivor by file, mutator, the text of the source line, the mutated code, and which copy of that line it is. Editing the line ends the match.

When the Waiver File holds a waiver, the Brief prints `Mutation waivers: <n> persisted, <n> matched this run, <n> new`.

A malformed Waiver File stops the Gate with `Mutation stopped: Waiver File is malformed - <detail>`. Repair the file by hand or restore it from git, then rerun `/pull-work`.

### Rules the add-ons share

- **Unit tests only.** Integration and acceptance tests overstate unit-test quality and can have side effects. If logic is only reachable through integration tests, move it to a unit-testable layer rather than widening mutation scope.
- **Once per Phase, scoped to the Phase's changes.** Running mutation per Slice is too slow for the inner loop; waiting until release piles up weak tests across Phases. Which files are in scope is each add-on's rule (see its `SKILL.md`).
- **An incomplete run gives no score.** Non-unit tests ran, zero tests or zero testable mutants, runtime-error or untested mutants, or more than 10% compile errors or timeouts each end the run with exit `1`.
- **No survivor stops the Phase.** A survivor on a changed line gets one try to kill it or to prove it equivalent. What is left is counted as unproven and shown at Branch Landing. Never remove a survivor by weakening a test or quietly shrinking scope.

## Stage 3 — Handling Incomplete Runs and Survivors

**When the first run is unusable (`exit 1`), or any run breaks the contract:** do not report a score, and do not substitute a passing test suite. Run the add-on skill named in the `Continue:` line to repair the setup, then rerun `/pull-work`. A contract breach during the fix round also reverts the changes the round made, and no other path. No revert deletes a nested repository or worktree folder. The Gate stops the same way when no runner can be read for the round's `Done when`, with `done-when: no usable runner - <reason>`.

**When the lint setup is unusable:** in a Project Repo with a `lint.workflow.json`, `mutation-round.mjs` checks the lint setup before it hands out the fix Card. An unusable setup prints `Lint stopped: <cause>` with the next step, and stops the Gate with exit `1`; no fix Card is dispatched. With a usable setup, it formats the fix Card's unit suites and commits them as `style(<slug>): format files for SNN` before it prints `Formatted:` and `Dispatch:`; that commit stays when the round later fails. A formatter that stops, stops the Gate the same way. After formatting, the script lists the old lint errors of the unit suites on the fix Card as `Old lint fixes`, and the engineer fixes each one without changing what an assertion checks.

**When the round's rerun exits `1` without a contract breach:** the script reverts the round's tests, prints a line that starts with `Mutation rerun failed:`, and ends the step. There is no next round, and the Gate continues.

**When a complete run leaves targets on changed lines:**

```mermaid
flowchart LR
    Surv["Survivors on changed lines<br/>that no waiver covers"] --> Round["One mutation fix round<br/>(mutation-round.mjs open)<br/>senior-engineer fix Card,<br/>unit suites only"]
    Round --> Judge["mutation-reviewer<br/>judges tests and claims"]
    Judge --> Back["Rejected test cases are taken back;<br/>confirmed equivalents are waived"]
    Back --> Rerun["mutation-round.mjs verdict:<br/>one rerun of the gate script"]
    Rerun --> Commit["Commit<br/>test(&lt;slug&gt;): kill PNN mutation survivors"]
    Commit -->|"rejected claims"| Settle["phase-lead settles each claim:<br/>fixed / needs-test / dropped / open"]
    Commit -->|"none rejected"| Suite(["Full suite"])
    Settle -->|"fixed"| Claim["Claim fix Cards, one pass:<br/>regression cases locked first,<br/>no Review round, no second mutation run"]
    Settle -->|"no fixed claim"| Suite
    Claim --> Suite
    Round -->|"engineer stops, or a check fails"| Over["Round over: tests reverted"] --> Suite
```

The fix round is one `fix` Card described in [PHASE-FORMAT.md](../../core/skills/work-planner/references/PHASE-FORMAT.md#mutation-fix-card). A mutation step has at most one. Its `Files` never hold an `Oracle` path of any plan, so the round changes no locked unit suite. It edits the unit suites outside every `Oracle`. When there is none, it creates one under `tests/unit`, or under `unlocked/tests/unit` when `tests/unit` lies in an `Oracle`. Its `Targets` list holds one line per `survived` survivor with its exact mutated code; `no-coverage` survivors are summed up in one `No coverage` line per file (count and line ranges) and carry no `id`, so a Card stays short however many there are.

- **Judged before the rerun.** `mutation-reviewer` names each test case that pins something the spec does not require, and `/pull-work` takes back only those cases. The other new tests stay.
- **Equivalents ask nothing.** Every equivalent that the reviewer confirms is saved to the Waiver File and listed in the Brief, however many there are.
- **Rejected claims are settled, not retried.** When the reviewer finds an input on which the code and the mutant differ, `phase-lead` decides once per claim. `fixed` becomes a `Claim fix` Card, one per defect class, `needs-test` stays an unproven survivor, `dropped` leaves the count, and `open` becomes a spec question shown at Branch Landing. A sibling copy of a `fixed` defect that the active `Product` does not own is a follow-up in the `Landing Audit`.
- **`Claim fix` Cards are built in one pass.** Their regression cases are locked first, then the fixes run, then the full suite. They start no Review round and no second mutation run, and they do not count toward the 5 Review rounds. The `Landing Audit` ends the line of each one with `, no Review`.
- **A failed `verdict` can be repeated.** When Git cannot give the changed lines, the script stops with exit `2` and `git diff failed: <cause>` before it writes anything, so the same command can run again.
- **A `Late Fix` gets a run and no round.** `mutation-round.mjs late` measures only the lines that the [Late Fix](./06-triage.md#late-fix) changed. Its survivors are counted as unproven, and no Card is added for them.

## Relationship to the Other Steps

Mutation testing is the quality check *on the oracle itself*: the [Full Suite](./01-full-suite.md) proves the tests pass, [Traceability](./02-traceability.md) proves the right scenarios ran, [Locked Tests](./03-locked-tests.md) proves nobody edited them — and this step proves they actually constrain behavior. It runs before the full suite, so the one suite run also covers the tests that the fix round added. When the Gate's mutation line is `none` or `skipped`, nothing widens: [Review](./05-review.md) already runs its three Review Lenses on every code Phase, and it is then the remaining backstop on oracle strength.


<!-- tracked-doc: workflow-core -->
