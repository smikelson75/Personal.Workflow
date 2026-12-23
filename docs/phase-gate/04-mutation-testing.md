# Gate Step 4 — Mutation Testing

[← Phase Gate hub](./README.md)

The fourth Gate step tests **the tests themselves**: it checks whether your unit tests would *notice* a behavior change, not just whether they pass. A mutation tool makes many small changes (**mutants**, such as `a > b` → `a >= b`) to the production code the Phase changed and reruns the unit tests against each mutant. A mutant that passes all unit tests (**survived**) or is never hit (**no coverage**) is a gap in the test suite.

The Workflow Core names no mutation tool. It defines the **Mutation Contract**, and a mutation **Language Add-on** for your stack runs the tool.

When Step 4 does not run:

- **`small` lane:** never runs Step 4 (its Gate is [Full Suite](./01-full-suite.md) only).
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
    S3["3. Gate Step 4 (/pull-work Gate)<br/>Runs mutation-run.mjs &lt;slug&gt; &lt;PNN&gt;"]

    S0 --> S1
    S1 -->|"add-on resolves (exit 0)"| S1A["Gate line:<br/>mutation: &lt;add-on&gt; (&lt;stack&gt;)"]
    S1 -->|"config is none (exit 0)"| S1B["Gate line: mutation: none<br/>Review unchanged"]
    S1 -->|"config missing or unusable (exit 3)"| S1C["Developer chooses:<br/>continue without (skipped),<br/>record none, or exit to set up"]

    S1A --> S2 --> S3
    S3 -->|"exit 0"| Rev(["Review"])
    S3 -->|"exit 1 (unusable run)"| Inc["Stop: Mutation stopped: &lt;cause&gt;;<br/>Next stays gate PNN"]
    S3 -->|"exit 2 (survivors)"| Fix(["Mutation Fix Rounds"])
```

## The Pieces (and Where They Live)

| Piece | Where it lives | When it runs | What it does |
| --- | --- | --- | --- |
| `mutation.workflow.json` (**Mutation Config**) | Project Repo root, committed | Written at setup, read at Plan and Gate time | Names the add-on and its arguments: `{"addon": "<name>", "args": [...]}`, or `{"addon": "none"}`. An optional `waiverCap` (integer, 0 or more, default 3) sets the waiver cap |
| `.workflow/mutation-waivers.json` (**Waiver File**) | Project Repo, committed | Read at Gate time, written by `mutation-round.mjs` | Holds the confirmed equivalent mutants that later Gate runs filter out. The guard hook denies agent edits |
| [mutation-check.mjs](../../core/skills/work-planner/scripts/mutation-check.mjs) | Workflow Core | **Plan time** (`/work-planner` step 2a) | Reads the Mutation Config, resolves the add-on, and compares its stack with the `Stack:` line in `AGENTS.md` |
| [mutation-run.mjs](../../core/skills/pull-work/scripts/mutation-run.mjs) | Workflow Core | **Gate Step 4** (`/pull-work` Gate) | Runs the add-on's gate script with `--since`, validates its result, and prints the Brief lines |
| Add-on `scripts/mutation-gate.mjs` | [stryker-dotnet](../../language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs), [stryker-node-esm](../../language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs), [stryker-javascript](../../language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs), [stryker-typescript](../../language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs) | Called by `mutation-run.mjs` | Scopes the changed files, runs the tool against **unit tests only**, checks the run is complete, and prints one JSON line |
| Add-on `SKILL.md` | [stryker-dotnet](../../language-addons/csharp/stryker-dotnet/SKILL.md), [stryker-node-esm](../../language-addons/node-esm/stryker-node-esm/SKILL.md), [stryker-javascript](../../language-addons/node-javascript/stryker-javascript/SKILL.md), [stryker-typescript](../../language-addons/node-typescript/stryker-typescript/SKILL.md) | One-time setup and repair | Declares `- **Mutation stack:**`, installs the tool, writes the tool config and Mutation Config, and explains failure signals |
| `Gate: mutation:` & Card `Files:` | [phase-NN.md](../../core/skills/work-planner/references/PHASE-FORMAT.md) | Written at Plan time, read at Dispatch & Gate | `Gate: mutation:` holds `<add-on> (<stack>)`, `none`, or `skipped - <cause>`. When it names an add-on, `build` Cards that touch mutated production code also list matching unit-test files in `Files:` |
| [mutation-round.mjs](../../core/skills/pull-work/scripts/mutation-round.mjs) + [mutation-reviewer](../../core/agents/mutation-reviewer.agent.md) | Workflow Core | After a gate run with survivors | Runs capped fix rounds and judges each passing round |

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

## Stage 2 — Execution at Gate Step 4 (`mutation-run.mjs`)

Once every Slice in the Phase is `completed` and Gate Steps 1–3 pass, `/pull-work` runs:

```text
node .github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>
```

It runs the resolved add-on as `node <add-on folder>/scripts/mutation-gate.mjs <args...> --since <ref>`. On a Working Branch, `<ref>` is the merge base with `main`.

### Exit codes of `mutation-gate.mjs`

| Exit code | Meaning | What happens next |
| --- | --- | --- |
| `0` | Complete run with no unkilled mutant in scope, or nothing to mutate | Step passes → [Review](./05-review.md). The Brief holds the summary line and log path. |
| `1` | The run is unusable: tool missing or failed, or an incomplete run (`cause` names it) | On the first run, `/pull-work` stops with `Mutation stopped: <cause>`. `Next` stays `gate PNN`, nothing is committed for this step, and the Brief ends with `Continue: run /<add-on> in a fresh Conversation.` On a fix-round rerun, it is a failed round (see Stage 3) |
| `2` | Complete run with one or more survivors | `mutation-run.mjs` filters out the survivors that a waiver covers. If any remain, Mutation Fix Rounds (see Stage 3). If none remain, the step passes → [Review](./05-review.md) |

Any other exit code, output that is not one JSON line, a result that contradicts its exit code, a survivor with no non-empty `diff` (the mutated code that replaces the original), a result with survivors and an empty `unitSuites`, or a run that changes the working tree is a **contract breach**. It is handled as exit `1` and stops the Gate, on the first run and on a fix-round rerun alike, and the Brief ends with `Continue: run /<add-on> in a fresh Conversation.` A breach is never retried.

A path that appears during a gate run stays in place. The stop prints `Changed during the mutation run: <path>` for each one, and `/pull-work` never reverts, stages, moves, or commits it.

### Persisted waivers

A waiver records one confirmed equivalent mutant in the Waiver File. It matches a survivor by file, mutator, the text of the source line, the mutated code, and which copy of that line it is. Editing the line ends the match.

When the Waiver File holds a waiver, the Brief prints `Mutation waivers: <n> persisted, <n> matched this run, <n> new`. The `survived` count on the `Mutation:` line can still include waived mutants.

A malformed Waiver File stops the Gate with `Mutation stopped: Waiver File is malformed - <detail>`. Repair the file by hand or restore it from git, then rerun `/pull-work`.

### Rules the add-ons share

- **Unit tests only.** Integration and acceptance tests overstate unit-test quality and can have side effects. If logic is only reachable through integration tests, move it to a unit-testable layer rather than widening mutation scope.
- **Once per Phase, scoped to the Phase's changes.** Running mutation per Slice is too slow for the inner loop; waiting until release piles up weak tests across Phases. Which files are in scope is each add-on's rule (see its `SKILL.md`).
- **An incomplete run gives no score.** Non-unit tests ran, zero tests or zero testable mutants, runtime-error or untested mutants, or more than 10% compile errors or timeouts each end the run with exit `1`.
- **No score threshold at the Gate.** Any unkilled mutant in scope is a survivor to kill or to prove equivalent. Never remove it by weakening a test or quietly shrinking scope.

## Stage 3 — Handling Incomplete Runs and Survivors

**When the first run is unusable (`exit 1`), or any run breaks the contract:** do not report a score, and do not substitute a passing test suite. Run the add-on skill named in the `Continue:` line to repair the setup, then rerun `/pull-work`. A contract breach during a fix round also reverts the changes the fix rounds made, and no other path. No revert deletes a nested repository or worktree folder. The Gate stops the same way when no runner can be read for the round's `Done when`, with `done-when: no usable runner - <reason>`.

**When the lint setup is unusable:** in a Project Repo with a `lint.workflow.json`, `mutation-round.mjs` checks the lint setup before it hands out each fix Card. An unusable setup reverts the changes the fix rounds made, prints `Lint stopped: <cause>` with the next step, and stops the Gate with exit `1`; no fix Card is dispatched. With a usable setup, it formats the fix Card's unit suites and commits them as `style(<slug>): format files for SNN` before it prints `Formatted:` and `Dispatch:`; that commit stays when the rounds later fail. A formatter that stops reverts and stops the same way, with `Lint stopped: <cause>`. After formatting, the script lists the old lint errors of the unit suites on the fix Card as `Old lint fixes`, and the engineer fixes each one without changing what an assertion checks. Each round runs this list anew; a lint script that stops here reverts and stops the same way.

**When a fix-round rerun exits `1` without a contract breach:** the round has failed. `mutation-round.mjs check` reverts only that round, keeps the unit-suite changes of earlier rounds, and opens the next fix Card. That Card's `Critique` holds the rerun's `Mutation stopped:` lines, and its `Guardrails` holds the top-level bullets of the add-on `SKILL.md`'s `## Fix-round guardrails` section, when the add-on has one.

**When a complete run leaves survivors that no waiver covers (`exit 2`):**

```mermaid
flowchart LR
    Surv["Surviving / no-coverage mutant"] --> Round["Mutation Fix Round<br/>(mutation-round.mjs open)<br/>senior-engineer fix Card,<br/>unit suites only"]
    Round --> Check{"Rerun the gate script"}
    Check -->|"every survivor killed<br/>or claimed equivalent"| Judge{"mutation-reviewer<br/>judges the round"}
    Check -->|"unclaimed survivors remain<br/>and rounds left"| Round
    Check -->|"exit 1, no breach, rounds left<br/>(this round reverted)"| Round
    Judge -->|approve| Commit["Commit<br/>test(&lt;slug&gt;): kill PNN mutation survivors"]
    Judge -->|"reject and rounds left"| Round
    Check -->|rounds exhausted| Block["Revert round changes;<br/>last fix Card blocked<br/>for /work-planner"]
    Judge -->|rounds exhausted| Block
```

Each Mutation Fix Round is a `fix` Card described in [PHASE-FORMAT.md](../../core/skills/work-planner/references/PHASE-FORMAT.md#mutation-fix-card). Its `Targets` list holds one line per `survived` survivor with its exact mutated code; `no-coverage` survivors are summed up in one `No coverage` line per file (count and line ranges) and carry no `id`, so a Card stays short however many there are. Up to 3 rounds run per Gate run. Confirmed equivalent mutants are waived, listed in the Brief, and saved to the Waiver File. Up to `waiverCap` new ones (default 3) pass without a question. More than that asks the Developer to approve or decline. Declined ones are not saved. The commit for a passing or blocked round includes the Waiver File when the script wrote it. After an approved round is committed, the Gate continues to Review.

## Relationship to the Other Steps

Mutation testing is the quality check *on the oracle itself*: the [Full Suite](./01-full-suite.md) proves the tests pass, [Traceability](./02-traceability.md) proves the right scenarios ran, [Locked Tests](./03-locked-tests.md) proves nobody edited them — and this step proves they actually constrain behavior. When the Gate's mutation line is `none` or `skipped`, nothing widens: [Review](./05-review.md) already runs its three Review Lenses on every code Phase, and it is then the remaining backstop on oracle strength.


<!-- tracked-doc: workflow-core -->
