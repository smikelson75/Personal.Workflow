---
name: stryker-javascript
description: "Set up StrykerJS mutation testing for Node.js JavaScript and repair a stopped /pull-work mutation Gate run. Use when: setting up mutation testing, or after /pull-work prints Mutation stopped naming stryker-javascript."
user-invocable: true
disable-model-invocation: false
---

# StrykerJS Mutation Add-on for Node.js JavaScript

The `/pull-work` Gate runs `scripts/mutation-gate.mjs` through workflow-core's `Mutation Contract`. This skill only sets up the tool and repairs a stopped run. It never runs the Gate itself.

- **Mutation stack:** node-javascript

## Setup

- `vitest-javascript` is set up: `vitest.unit.config.js` exists and `npm run test:unit` passes. If there is no unit suite, stop and name the Developer action: add unit tests first.
- Node.js 22 or later (StrykerJS engines).
- Install: `npm install --save-dev @stryker-mutator/core @stryker-mutator/vitest-runner`.
- Write `stryker.config.json` at the repository root with these keys:
  - `testRunner`: `vitest`.
  - `vitest.configFile`: `vitest.unit.config.js`, so acceptance tests never run against mutants. Do not scope with `vitest.dir`: with the default `related: true` it finds no tests and Stryker stops with `No tests were executed`.
  - `mutate`: `["src/**/*.js"]`, plus `!` patterns for thin entry points (`bin/*.js`, a `src/cli.js` that only wires modules). Their mutants always show `NoCoverage`.
  - `reporters`: `["progress", "clear-text", "html", "json"]`. The JSON report is what the gate script reads.
  - Leave out `ignoreStatic` and `mutator.excludedMutations`.
  - `thresholds` may stay in the config, but they do not decide the Gate.
- Write `mutation.workflow.json` at the repository root: `{"addon": "stryker-javascript", "args": ["--config", "stryker.config.json", "--unit", "tests/unit"]}`.
- Git-ignore `reports/` and `.stryker-tmp/`.
- Commit with one Conventional Commit: `build(mutation): set up stryker-javascript`.

## Run Completeness

The gate script exits 2 on any `survived` or `no-coverage` mutant, whatever the thresholds. It exits 1 (stop) when:

- compile errors exceed 10% of attempted mutants (all minus ignored);
- timeouts exceed 10% of attempted mutants (at or below 10% they count as killed);
- any runtime-error mutant remains;
- non-unit tests ran;
- no test or no mutant was measured;
- a changed file matched nothing.

## Repair

Runs after `/pull-work` prints `Mutation stopped: <cause>`. Fix the cause in tool setup or `mutation.workflow.json` and commit `fix(mutation): <cause summary>`, or stop and name the Developer action. Never edit production code, unit suites, or Oracle paths.

- **Compile errors above 10%:** StrykerJS builds mutants from the syntax tree, so they should parse. Without a type checker, a compile error means a code shape Stryker cannot instrument. Check the log for the file and mutator, and fix the Stryker setup.
- **Timeouts above 10%:** look for slow or hanging unit tests. Set `concurrency` (for example half the cores) in the config when the machine runs out of memory or times out.
- **Runtime-error mutants:** the run did not finish. Check `reports/mutation/stryker.log` for the first `ERROR` line. A cluster in one file is a code shape Stryker cannot instrument.
- **Non-unit tests ran:** point `vitest.configFile` at `vitest.unit.config.js`. Remove `vitest.dir`.
- **No test or no mutant measured:** `There were failed tests in the initial test run` means a unit test fails without any mutant, so stop and name the Developer action: fix that test. `No tests were executed` means config scoping found no tests, so check `vitest.configFile` and remove `vitest.dir`. `Vitest failed to find test files related to mutated files` means tests reach the code through an alias, barrel file, or child process. Only if unit tests cannot import the module directly, set `vitest.related: false`.
- **A changed file matched nothing:** the path is wrong or outside `mutate`. Fix `mutate` or its `!` patterns.
