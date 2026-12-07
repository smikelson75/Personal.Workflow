---
name: stryker-typescript
description: "Set up StrykerJS mutation testing for Node.js TypeScript and repair a stopped /pull-work mutation Gate run. Use when: setting up mutation testing, or after /pull-work prints Mutation stopped naming stryker-typescript."
user-invocable: true
disable-model-invocation: false
---

# StrykerJS Mutation Add-on for Node.js TypeScript

The `/pull-work` Gate runs `scripts/mutation-gate.mjs` through workflow-core's `Mutation Contract`. This skill only sets up the tool and repairs a stopped run. It never runs the Gate itself.

- **Mutation stack:** node-typescript

## Setup

- `vitest-typescript` is set up: `vitest.unit.config.ts` exists and `npm run test:unit` passes. If there is no unit suite, stop and name the Developer action: add unit tests first.
- `npm run typecheck` passes. The checker cannot judge mutants in a project that already has type errors.
- TypeScript is on the 6.0 line (`"typescript": "~6.0.3"`). TypeScript 7 no longer ships the compiler API that the checker loads. Do not upgrade until `@stryker-mutator/typescript-checker` states TypeScript 7 support.
- Node.js 22 or later (StrykerJS engines).
- Install: `npm install --save-dev @stryker-mutator/core @stryker-mutator/vitest-runner @stryker-mutator/typescript-checker`.
- Write `stryker.config.json` at the repository root with these keys:
  - `testRunner`: `vitest`.
  - `vitest.configFile`: `vitest.unit.config.ts`, so acceptance tests never run against mutants. Do not scope with `vitest.dir`: with the default `related: true` it finds no tests and Stryker stops with `No tests were executed`.
  - `checkers`: `["typescript"]`, and `tsconfigFile`: `tsconfig.json` (the no-emit config covering `src` and `tests`).
  - Leave out `typescriptChecker.prioritizePerformanceOverAccuracy` and `disableTypeChecks`.
  - `mutate`: `["src/**/*.ts", "!src/**/*.d.ts"]`, plus `!` patterns for thin entry points (`src/cli.ts`, `src/server.ts`, `src/main.ts` that only wire modules). Their mutants always show `NoCoverage`.
  - `reporters`: `["progress", "clear-text", "html", "json"]`. The JSON report is what the gate script reads.
  - Leave out `ignoreStatic` and `mutator.excludedMutations`.
  - `thresholds` may stay in the config, but they do not decide the Gate.
- Write `mutation.workflow.json` at the repository root: `{"addon": "stryker-typescript", "args": ["--config", "stryker.config.json", "--unit", "tests/unit"]}`.
- Git-ignore `reports/` and `.stryker-tmp/`.
- Commit with one Conventional Commit: `build(mutation): set up stryker-typescript`.

## Run Completeness

The gate script exits 2 on any `survived` or `no-coverage` mutant, whatever the thresholds. It exits 1 (stop) when:

- compile errors that are not TypeScript diagnostics exceed 10% of attempted mutants (type-rejected mutants are not attempted);
- timeouts exceed 10% of attempted mutants (at or below 10% they count as killed);
- any runtime-error mutant remains;
- non-unit tests ran;
- no test or no mutant was measured;
- a changed file matched nothing.

## Repair

Runs after `/pull-work` prints `Mutation stopped: <cause>`. Fix the cause in tool setup or `mutation.workflow.json` and commit `fix(mutation): <cause summary>`, or stop and name the Developer action. Never edit production code, unit suites, or Oracle paths.

- **Compile errors above 10%:** a compile error whose reason has no `error TSxxxx:` diagnostic is a Stryker instrumentation failure. Check the log for the file, mutator, and reason. If every mutant is a compile error, `tsconfig.json` does not type-check or TypeScript is on 7.x: run `npm run typecheck` and check the version.
- **Type-rejected mutants:** the compiler rejected them (for example `""` where the type is a union, or a body that must return a value). They are not attempted and are not a problem. A high count means precise types. Never loosen a type to turn them into runnable mutants.
- **Timeouts above 10%:** look for slow or hanging unit tests. Each checker process holds a full TypeScript program in memory, so set `concurrency` (for example half the cores) when there is a long pause after `Creating N checker process(es)` or the machine runs out of memory.
- **Runtime-error mutants:** the run did not finish. Check `reports/mutation/stryker.log` for the first `ERROR` line.
- **Non-unit tests ran:** point `vitest.configFile` at `vitest.unit.config.ts`. Remove `vitest.dir`.
- **No test or no mutant measured:** `There were failed tests in the initial test run` means a unit test fails without any mutant, so stop and name the Developer action: fix that test. `No tests were executed` means config scoping found no tests, so check `vitest.configFile` and remove `vitest.dir`. `Vitest failed to find test files related to mutated files` means tests reach the code through an alias, barrel file, or child process. Only if unit tests cannot import the module directly, set `vitest.related: false`.
- **A changed file matched nothing:** the path is wrong or outside `mutate`. Fix `mutate` or its `!` patterns. A type-only file produces no mutants and needs no exclusion.
