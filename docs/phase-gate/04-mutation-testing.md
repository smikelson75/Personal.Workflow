# Gate Step 4 — Mutation Testing

[← Phase Gate hub](./README.md)

The fourth Gate step tests **the tests themselves**: it checks whether your unit tests would *notice* a behavior change, not just whether they pass. A mutation tool makes many small changes (**mutants**, such as `a > b` → `a >= b`) to the production code the Phase changed and reruns the unit tests against each mutant. A mutant that passes all unit tests (**survived**) or is never hit (**no coverage**) is a gap in the test suite.

When Step 4 does not run:

- **`small` lane:** never runs Step 4 (its Gate is [Full Suite](./01-full-suite.md) only).
- **No mutation Language Add-on installed:** `Gate: mutation:` reads `unsupported for <stack> - no mutation Language Add-on installed`, Step 4 is skipped and counts as passed, and `work-planner` compensates by widening `Review: required - no mutation gate` to every `senior` and `main` Card.
- **No mutated production files changed in this Phase:** `mutation-gate.mjs` prints `mutation: skipped` and exits `0`.

## End-to-End Lifecycle (How the Pieces Connect)

Mutation testing spans four stages across a project. Only the last stage runs at the Phase Gate — the earlier stages install the adapter, discover it during planning, and make sure unit tests exist by Gate time.

```mermaid
flowchart TD
    S0["0. One-time repo setup<br/>Copy stack add-on + protocol into .github/skills/;<br/>once unit tests exist, run /stryker-&lt;stack&gt; baseline<br/>→ creates root stryker config (measure-only)"]
    S1["1. Plan time (/work-planner Plan step 2a)<br/>Runs mutation-addon.mjs &lt;stack&gt;<br/>Scans .github/skills/*/SKILL.md for<br/>Mutation stack + Mutation command"]
    S2["2. Slice build (/pull-work Dispatch)<br/>Mutation does NOT run per Slice;<br/>build Cards include matching unit-test files<br/>in Files: so unit tests are written alongside code"]
    S3["3. Gate Step 4 (/pull-work Gate)<br/>Runs phase-NN.md's Gate: mutation: line verbatim<br/>(mutation-gate.mjs --since &lt;phase-base&gt;)"]

    S0 --> S1
    S1 -->|"add-on found (exit 0)"| S1A["Writes Gate: mutation: &lt;command&gt;<br/>into plan.md + phase-NN.md"]
    S1 -->|"no add-on, root config exists (exit 1)"| S1B["Stops and reports error to Developer<br/>(prevents silently skipping mutation)"]
    S1 -->|"no add-on, no root config (exit 0)"| S1C["Writes unsupported for &lt;stack&gt;;<br/>widens Review: required to senior &amp; main Cards"]

    S1A --> S2 --> S3
    S1C -.->|"Step 4 skipped (pass)"| Rev(["Review"])
    S3 -->|"exit 0 (complete &amp; ≥ break, measure-only, or skipped)"| Rev
    S3 -->|"exit 1 (INCOMPLETE / tool failure)"| Inc["Stop: report named causes + proposed fixes<br/>to user; phase does not close"]
    S3 -->|"exit 2 (below break) or actionable survivors"| Fix(["Mutation Fix Rounds"])
```

## The Pieces (and Where They Live)

Two scripts do the mechanical work — one at **Plan time** (discovery) and one at **Gate time** (execution and completeness checking):

| Piece | Where it lives | When it runs | What it does |
| --- | --- | --- | --- |
| [mutation-addon.mjs](../../.github/skills/work-planner/scripts/mutation-addon.mjs) | Workflow Core: `.github/skills/work-planner/scripts/mutation-addon.mjs` (`$WORKFLOW_HOME/.claude/skills/work-planner/scripts/mutation-addon.mjs` in Home layout) | **Plan time** (`/work-planner` step 2a) | Scans `.github/skills/*/SKILL.md` for `- **Mutation stack:**` and `- **Mutation command:**`, prints the `mutation:` line for `plan.md` and `phase-NN.md`, or exits `1` if a root Stryker config exists with no matching add-on |
| Stack adapter `mutation-gate.mjs` | [stryker-dotnet](../../language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs), [stryker-javascript](../../language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs), [stryker-typescript](../../language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs) (copied into `.github/skills/stryker-<stack>/scripts/mutation-gate.mjs`) | **Gate Step 4** (`/pull-work` Gate) | Finds files changed since `<phase-base>`, runs Stryker against **unit tests only**, enforces Run Completeness on the log + JSON report, checks `thresholds.break`, and prints a concise summary |
| Stack adapter `SKILL.md` | [stryker-dotnet](../../language-addons/csharp/stryker-dotnet/SKILL.md), [stryker-javascript](../../language-addons/node-javascript/stryker-javascript/SKILL.md), [stryker-typescript](../../language-addons/node-typescript/stryker-typescript/SKILL.md) | One-time setup & troubleshooting | Declares `- **Mutation stack:**` and `- **Mutation command:**`, installs Stryker, writes the root config (`stryker-config.json` / `stryker.config.json`), proposes thresholds, and lists stack-specific failure signals |
| [Mutation Testing Protocol](../../language-addons/mutation-testing/protocol.md) | Language Add-ons (shared; copy to `.github/skills/mutation-testing/protocol.md`) | Reference for every stack | Stack-independent rules: scope, cadence, measure-only → blocking policy, run completeness, and survivor handling |
| `Gate: mutation:` & Card `Files:` | [phase-NN.md](../../.github/skills/work-planner/references/PHASE-FORMAT.md) | Written at Plan time, read at Dispatch & Gate | `Gate: mutation:` holds the verbatim Gate command (or `unsupported for <stack>`). When a mutation add-on is installed, `build` Cards that touch mutated production code also list matching unit-test files in `Files:` |
| [work-planner](../../.github/skills/work-planner/README.md) & [pull-work](../../.github/skills/pull-work/SKILL.md) | Workflow Core skills | Plan, Gate, Fix Rounds | `work-planner` wires discovery and plans survivor remediation Slices; `pull-work` executes Step 4 and runs Mutation Fix Rounds (`mutation-round.mjs`) for surviving mutants |

> **Copy layout vs. Home layout:** `mutation-addon.mjs` is part of `work-planner` (`.github/skills/work-planner/scripts/mutation-addon.mjs`, installed to `$WORKFLOW_HOME/.claude/skills/work-planner/scripts/mutation-addon.mjs` in Home layout). Currently, `mutation-addon.mjs` scans only `.github/skills/*/SKILL.md` inside the Project Repo, and the bundled Stryker adapters point their `- **Mutation command:**` at `.github/skills/stryker-<stack>/scripts/mutation-gate.mjs`. To have `work-planner` auto-wire mutation testing today, the stack's Stryker add-on and `mutation-testing/protocol.md` must be present under the Project Repo's `.github/skills/`. See [language-addons/README.md](../../language-addons/README.md) and the walkthroughs ([C#](../walkthrough-csharp.md), [Node.js](../walkthrough-node.md), [TypeScript](../walkthrough-typescript.md)) for setup steps.

## Stage 1 — Discovery at Plan Time (`mutation-addon.mjs`)

During Plan mode (step 2a of [work-planner SKILL.md](../../.github/skills/work-planner/SKILL.md)), `/work-planner` runs from the repository root:

```text
node .github/skills/work-planner/scripts/mutation-addon.mjs <stack>
```

The script reads `.github/skills/*/SKILL.md` (one folder level deep, sorted alphabetically) looking for two exact metadata lines:

```markdown
- **Mutation stack:** dotnet, csharp
- **Mutation command:** node .github/skills/stryker-dotnet/scripts/mutation-gate.mjs --since <phase-base>
```

Stack aliases are comma-separated and case-insensitive (`dotnet, csharp`; `javascript, node-javascript, node`; `typescript, node-typescript`). The script produces one of three results:

| Repo state | Exit code | Output & what `/work-planner` does |
| --- | --- | --- |
| Matching skill found | `0` | Prints `mutation: <command>`. Copied into `plan.md` (`Current state`) and every `phase-NN.md` header (`Gate: mutation:`). `build` Cards touching mutated code include unit-test paths in `Files:`. |
| No matching skill, **and** a Stryker config exists at repo root (`stryker-config.json`, `stryker.config.json`, `stryker.config.mjs`, or `stryker.config.js`) | `1` | Prints an error to stderr naming the config file. `work-planner` **stops and reports it** to the Developer instead of quietly marking mutation unsupported. |
| No matching skill, and no root Stryker config | `0` | Prints `mutation: unsupported for <stack> - no mutation Language Add-on installed`. Gate Step 4 skips it; `work-planner` adds `Review: required - no mutation gate` to every `senior` and `main` Card. |

Installing a mutation Language Add-on later takes effect on the next Plan mode run.

## Stage 2 — Execution at Gate Step 4 (`mutation-gate.mjs`)

Once every Slice in the Phase is `completed` and Gate Steps 1–3 pass, `/pull-work` runs the phase header's `Gate: mutation:` command verbatim — for the bundled adapters, `mutation-gate.mjs --since <phase-base>`.

```mermaid
flowchart TD
    Diff["1. Scope via git:<br/>files changed since &lt;phase-base&gt; (+ untracked)<br/>filtered by config mutate globs &amp; ! exclusions"]
    Diff -->|no files match| Skip(["mutation: skipped (exit 0)<br/>Step passes → Review"])
    Diff -->|files in scope| Mutate["2. Run Stryker (unit tests ONLY):<br/>generate mutants in changed files,<br/>save full log + JSON/HTML reports"]

    Mutate --> Status{Per-mutant status}
    Status -->|"Killed / Timeout"| Det["Detected"]
    Status -->|"Survived / NoCoverage"| Und["Not detected"]
    Status -->|"CompileError / TypeRejected (TS) /<br/>RuntimeError / Ignored / Pending"| Out["Outside the score"]

    Det --> Score["3. Score = detected / (detected + survived + no coverage)"]
    Und --> Score
    Out --> Complete
    Score --> Complete{"4. Run Completeness check<br/>(log + JSON report)"}

    Complete -->|"any blocking signal<br/>(exit 1)"| Block["mutation: INCOMPLETE<br/>Score NOT reported; named causes +<br/>proposed fixes to user; phase does not close"]
    Complete -->|"complete, score &lt; break<br/>(exit 2)"| FailBreak(["Mutation Fix Rounds"])
    Complete -->|"complete, measure-only or score ≥ break<br/>(exit 0)"| SurvCheck{"Unfixed survivors<br/>in scope?"}
    SurvCheck -->|"none (or measure-only:<br/>recorded as backlog)"| Pass(["Step passes → Review"])
    SurvCheck -->|"yes (blocking phase)"| FailBreak
```

### Exit codes of `mutation-gate.mjs`

Stryker's own exit code cannot distinguish an incomplete/broken run from a clean run below threshold, so the Gate uses `mutation-gate.mjs` to separate them:

| Exit code | Meaning | What happens next |
| --- | --- | --- |
| `0` | `mutation: skipped` (no mutated files changed), **or** `mutation: complete` with score ≥ `break` (or measure-only where `break` is `0` / `null`) | Step passes → [Review](./05-review.md) when no unfixed survivors remain (on a measure-only run, record survivors as `work-planner` backlog; on a blocking run, unfixed actionable survivors route to Mutation Fix Rounds, see Stage 3) |
| `1` | `mutation: INCOMPLETE`, missing config/tool, build failure, or unexpected Stryker crash | **Blocks immediately.** Score is not reported as a result; report causes and proposed fixes to the user; phase stays open |
| `2` | `mutation: complete`, but score is below the blocking `break` threshold | Gate fails → Mutation Fix Rounds (see Stage 3) |

### Key Rules from the Protocol

These rules come from [mutation-testing/protocol.md](../../language-addons/mutation-testing/protocol.md) and are enforced by `mutation-gate.mjs` and the adapters:

- **Unit tests only, verified in the report/log.** Integration and acceptance tests overstate unit-test quality and can have side effects. `stryker-dotnet` must run from the unit-test project folder (never the solution folder, which triggers solution mode); `stryker-javascript` and `stryker-typescript` must point `vitest.configFile` at `vitest.unit.config.*` and verify every `testFiles` entry is under `tests/unit/`. If logic is only reachable through integration tests, move it to a unit-testable layer rather than widening mutation scope.
- **Once per Phase, scoped to the Phase's changes.** Running Stryker per Slice is too slow for the inner loop; waiting until release piles up weak tests across Phases. Scoping to `--since <phase-base>` keeps the run focused on what this Phase changed.
- **Measure-only first, blocking later.** The first run on newly enabled code uses `break: 0` (.NET) or `break: null` (JS/TS): it reports the score and surviving mutants without failing the command, and hands survivors to `work-planner` as backlog. Turn on a blocking `break` threshold only after the backlog is cleared (score ≥ the `low` band, default 60%, and every remaining unkilled mutant either killed or recorded as an equivalent with a reason). Never raise a score by weakening a test, lowering `break`, or quietly shrinking scope.
- **Run Completeness gates the score itself.** A score is invalid — and exits `1` (`mutation: INCOMPLETE`) — if any blocking signal fires:
  - Build failed, Stryker crashed, or no JSON report was written.
  - Non-unit tests ran (Stryker.NET solution mode, or a Vitest test outside `--unit`).
  - Stryker Safe Mode dropped all mutations in a method/class/file (C#/.NET).
  - Zero tests discovered, zero files with mutants, or zero measured mutants (`Killed` + `Timeout` + `Survived` + `NoCoverage`).
  - Any `RuntimeError` or `Pending` mutant.
  - `CompileError` > 10% of attempted mutants, or `Timeout` > 10% of attempted mutants.
    - *TypeScript exception:* mutants rejected by `tsc` (`error TSxxxx:`) are classified as `TypeRejected` — report-only at any rate and excluded from both the score and the 10% check, because the type system already rules those changes out.
- **Don't aim for 100%.** Equivalent mutants change syntax without changing observable behavior. Record them with the reason instead of contorting production code.

## Stage 3 — Handling Incomplete Runs and Survivors

**When a run is incomplete (`exit 1`):** do not report the score as a result, and do not substitute a passing test suite. Report each blocking cause, the affected file/method (for example Safe Mode's `<file>::<Method>`), and a concrete proposed fix to the user. Fix it and rerun until `mutation-gate.mjs` prints `mutation: complete`; the Phase does not close on an incomplete run.

**When a complete run leaves surviving mutants:**

```mermaid
flowchart LR
    Surv["Surviving / no-coverage mutant"] --> Mode{"Measure-only<br/>first run?"}
    Mode -->|yes| Backlog["Record in work-planner backlog<br/>(remediation Slices);<br/>enable break once cleared"]
    Mode -->|no — Gate fix round| Round["Mutation Fix Round<br/>(mutation-round.mjs open)<br/>senior-engineer fix Card,<br/>unit suites only"]
    Round --> Judge{"mutation-reviewer<br/>judges the round"}
    Judge -->|"approve: survivors killed"| Commit["Commit<br/>test(&lt;slug&gt;): kill PNN mutation survivors"]
    Judge -->|"survivors remain and<br/>rounds left (max 3)"| Round
    Judge -->|"rounds exhausted"| Block["Last fix Card blocked<br/>for /work-planner"]
    Judge -->|"equivalent claims<br/>(max 3 waived)"| EQ["Record reason;<br/>leave code alone"]
```

Each Mutation Fix Round is a `fix` Card described in [PHASE-FORMAT.md](../../.github/skills/work-planner/references/PHASE-FORMAT.md#mutation-fix-card). Up to 3 rounds run per Gate run, each judged by `mutation-reviewer`, and the Gate reruns in full after an approved round is committed.

Backlogs too large to clear in the closing pass go to [work-planner](../../.github/skills/work-planner/README.md) as remediation Slices rather than silently expanding the Phase. Hard-to-reverse enforcement choices (for example, turning on blocking across a large legacy codebase or permanently excluding a layer) go through [adr-writer](../../.github/skills/adr-writer/README.md).

## Relationship to the Other Steps

Mutation testing is the quality check *on the oracle itself*: the [Full Suite](./01-full-suite.md) proves the tests pass, [Traceability](./02-traceability.md) proves the right scenarios ran, [Locked Tests](./03-locked-tests.md) proves nobody edited them — and this step proves they actually constrain behavior. That is also why `Review: required - no mutation gate` widens to every `senior` and `main` Card when mutation testing is unsupported for the stack: human-directed review is then the remaining backstop on oracle strength.


<!-- tracked-doc: workflow-core -->
