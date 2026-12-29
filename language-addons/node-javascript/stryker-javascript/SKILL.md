---
name: stryker-javascript
description: "Configure, run, and read StrykerJS mutation testing for Node.js JavaScript with the Vitest runner (unit tests only). Use when: setting up stryker.config.json, choosing thresholds, running the phase mutation gate, reading a mutation score or survivors, or diagnosing an incomplete Stryker run."
argument-hint: "Say 'baseline' for typical thresholds, or 'walkthrough' to set them with guidance"
user-invocable: true
disable-model-invocation: false
---

# StrykerJS Adapter for JavaScript

This is the JavaScript adapter for StrykerJS with Vitest (unit tests only), implementing the R130 Mutation Contract.

This adapter owns four things in the target repository:

1. `stryker.config.json` at the repository root.
2. `mutation.workflow.json` at the repository root.
3. The gate script [`scripts/mutation-gate.mjs`](scripts/mutation-gate.mjs).
4. The `reports/` and `.stryker-tmp/` entries in `.gitignore`.

- **Mutation stack:** node-javascript

## 1. Setup

- `vitest-javascript` is set up. `vitest.unit.config.js` exists and `npm run test:unit` passes. If there are no unit tests, stop and add unit tests first.
- Node.js LTS (`22.12+` or `24`). The gate script needs `path.matchesGlob`, which early 22 releases do not have.
- Install: `npm install --save-dev @stryker-mutator/core @stryker-mutator/vitest-runner`.
- Write `stryker.config.json` at the repository root (see Section 3).
- Write `mutation.workflow.json` at the repository root:

```json
{"addon": "stryker-javascript", "args": ["--config", "stryker.config.json", "--unit", "tests/unit"]}
```

- Add `reports/` and `.stryker-tmp/` to `.gitignore`.
- Commit the setup in one Conventional Commit (for example, `chore: configure stryker-javascript mutation gate`).

## 2. Unit Tests Only (Most Important Rule)

**Point `vitest.configFile` at `vitest.unit.config.js`.** If Stryker loads the default `vitest.config.js`, acceptance tests run against the mutants too, and the score looks better than the unit tests deserve. Acceptance tests that spawn the CLI usually do not import the mutated file, so Vitest's `related` filter often hides this. It surfaces as soon as one acceptance test imports a module or `related` is turned off.

Do not scope with `vitest.dir`. Combined with the default `related: true`, it finds no tests and Stryker stops with `No tests were executed`.

How to tell which tests ran:

| Evidence | Where | OK? |
| --- | --- | --- |
| Every key of `testFiles` is under `tests/unit/` | JSON report (the gate script checks this) | Yes |
| `Initial test run succeeded. Ran N tests` with N equal to the test count of `npm run test:unit` | Saved log | Yes |
| Any `testFiles` key under `tests/acceptance/` | JSON report | **No. Blocking.** |

## 3. Configure `stryker.config.json`

| Setting | Value | Why |
| --- | --- | --- |
| `testRunner` | `vitest` | Uses `@stryker-mutator/vitest-runner`. Coverage analysis is always `perTest`, the fastest mode. |
| `vitest.configFile` | `vitest.unit.config.js` | Section 2. |
| `mutate` | `["src/**/*.js"]`, plus `!` patterns for exclusions | Patterns are relative to the repository root. |
| `reporters` | `["progress", "clear-text", "html", "json"]` | The JSON report is what the gate script reads. The HTML report shows each survivor. The script drops the console reporters and keeps its own output short. |
| `thresholds` | See section 5 | First run: `"break": null` (measure-only). |
| `ignoreStatic` | **Leave it out** | Section 7. |
| `mutator.excludedMutations` | **Leave it out** | Section 7. Only with an explicit, recorded user decision (protocol non-negotiable 4). |

Choose what to mutate: modules with real logic. Thin entry points (`bin/*.js`, a `src/cli.js` or `src/server.js` that only wires modules together) are covered by acceptance tests, not unit tests. Their mutants always show `NoCoverage`. Exclude them with `!` patterns, keep logic out of them, and record each exclusion and its reason in the repository's development docs.

Example (measure-only first run):

```json
{
  "$schema": "./node_modules/@stryker-mutator/core/schema/stryker-schema.json",
  "testRunner": "vitest",
  "vitest": { "configFile": "vitest.unit.config.js" },
  "mutate": ["src/**/*.js", "!src/cli.js"],
  "reporters": ["progress", "clear-text", "html", "json"],
  "thresholds": { "high": 80, "low": 60, "break": null }
}
```

## 4. Scope Each Run to the Phase

- **Per phase:** `node <this skill folder>/scripts/mutation-gate.mjs --config stryker.config.json --unit tests/unit --since <phase-start-ref>`. The script lists the files changed since that Git reference (plus untracked files) and keeps only those that match `mutate` and are not excluded by a `!` pattern. If none remain, it prints one JSON line with `"files": []` and exits 0 without starting Stryker.
- **One-time baseline:** run the script without `--since` to mutate the whole `mutate` scope. Warn the user first that it can take much longer.

Do not call `npx stryker run --mutate` directly for the gate. Without the script, a `--mutate` list on the command line replaces the config's `mutate`, including its `!` exclusions.

## 5. Thresholds

Ask the user **one question at a time**. Offer a default they can accept with one word.

1. Did a full baseline already run? What score? (Use it as the anchor for `low` and `break`.)
2. How critical is the code? (Business rules → higher bar. Generic utility → lower bar.)
3. Is this the first measured phase (measure-only), or has the survivor backlog been cleared (blocking allowed)?

Then propose values and **confirm before writing the file**. Do not pick silently.

| Situation | `high` | `low` | `break` |
| --- | --- | --- | --- |
| First measured phase | 80 | 60 | `null` (measure-only) |
| Backlog cleared (score at or above `low`, every unkilled mutant recorded as equivalent or deferred) | 80 | 60 | The score reached after the backlog, rounded down to a multiple of 5, never above `low` |
| Later phases | 80 | 60 | Raise `break` step by step (for example +5 per phase) until it equals `low` |

Stryker bands: `high` and above is high, `low` to below `high` is medium, below `low` is low. The thresholds cannot be overridden from the command line; `stryker.config.json` is the only source.

## 6. Run and Check Completeness

Run the gate script from the repository root:

```text
node <this skill folder>/scripts/mutation-gate.mjs --config stryker.config.json --unit tests/unit --since <phase-start-ref>
```

The script deletes the old JSON report, runs Stryker, saves the full log to `reports/mutation/stryker.log`, prints one contract-valid JSON line to stdout, and exits:

- `0`: complete run with zero `Survived` and zero `NoCoverage` mutants (or nothing in scope changed since `<phase-start-ref>`).
- `1`: incomplete run or tool failure (`cause` names the first blocking signal).
- `2`: complete run with one or more `Survived` or `NoCoverage` mutants (`survivors` lists each one).

Blocking signals checked in order (first match wins):

1. `@stryker-mutator/core is not installed - run npm install`
2. `stryker did not finish: <first ERROR line or exited code>` (no JSON report written)
3. `non-unit tests ran against mutants: <files>` (a `testFiles` key outside `--unit`)
4. `compile errors <n> of <attempted> attempted mutants (<p>%) exceed the 10% limit`
5. `timeouts <n> of <attempted> attempted mutants (<p>%) exceed the 10% limit`
6. `runtime-error or untested mutants remain: <r> runtime-error, <u> untested`
7. `zero tests were discovered` (empty `testFiles`)
8. `zero testable mutants in <files>` (no Killed, Timeout, Survived, or NoCoverage mutants)

## 7. JavaScript-Specific Mutant Behavior

- **No compile step.** StrykerJS builds mutants from the syntax tree, so they parse. Without a type checker, `CompileError` should not appear at all. A `RuntimeError` cluster in one file means a code shape Stryker cannot instrument; report the file and the mutator.
- **Static mutants.** A mutant in code that runs once at import (module-level constants, top-level `await`, registries) is `static`. Stryker must reload every test for it, so it is slow. Do not set `ignoreStatic: true` without a recorded user decision; it hides real signal. Moving setup into a function called at startup is the usual fix.
- **Equivalent mutants** are common around `console` output, default parameter values, and logging strings. Record them in the backlog with the reason; do not contort code to kill them.

## 8. Repair

When the gate script exits `1` or `2`, diagnose from `cause`, `reports/mutation/stryker.log`, `reports/mutation/mutation.json`, and `reports/mutation/mutation.html`:

| Signal | Meaning | Action |
| --- | --- | --- |
| `@stryker-mutator/core is not installed` | Missing Stryker dependency | Run `npm install --save-dev @stryker-mutator/core @stryker-mutator/vitest-runner`. |
| `There were failed tests in the initial test run` | A unit test fails without any mutant | Fix the failing unit test first. |
| `Vitest failed to find test files related to mutated files` | Tests reach the code through a path alias, barrel file, or child process, so `related` finds nothing | Import the module directly in unit tests. Only if that is impossible, set `vitest.related: false` and record why. |
| `No tests were executed` / `zero tests were discovered` | Config scoping found no tests | Check `vitest.configFile` and section 2. Do not use `vitest.dir`. |
| `non-unit tests ran against mutants` | Acceptance or integration tests ran | Point `vitest.configFile` in `stryker.config.json` at `vitest.unit.config.js`. |
| `timeouts ... exceed the 10% limit` or OOM | Slow/hanging tests or too many worker processes | Fix slow/hanging unit tests or lower `concurrency` (for example half the cores) and record it in `stryker.config.json`. |
| `compile errors ... exceed the 10% limit` | Mutants failed to compile | Inspect `statusReason` in `reports/mutation/mutation.json`. |
| `runtime-error or untested mutants remain` | Run did not finish cleanly | Inspect `reports/mutation/stryker.log` and `reports/mutation/mutation.json`. |
| Exit `2` (`survivors` non-empty) | `Survived` or `NoCoverage` mutants remain | Add or strengthen unit tests to kill the survivors, or record equivalent/deferred mutants. |

After fixing, re-run `node <this skill folder>/scripts/mutation-gate.mjs --config stryker.config.json --unit tests/unit --since <phase-start-ref>` to confirm exit `0`.

## 9. Exit Conditions

Done when all of these are true:

- `stryker.config.json` exists at the root, with scope, exclusions, and threshold decisions recorded.
- `mutation.workflow.json` exists at the root with `{"addon": "stryker-javascript", "args": ["--config", "stryker.config.json", "--unit", "tests/unit"]}`.
- `vitest.configFile` points at the unit-only config.
- `reports/` and `.stryker-tmp/` are in `.gitignore`.
- The gate script ran and exited `0` (or survivors were resolved/recorded).
