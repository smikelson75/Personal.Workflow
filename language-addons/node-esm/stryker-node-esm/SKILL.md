---
name: stryker-node-esm
description: "Configure, run, and read StrykerJS mutation testing for Node.js ESM (.mjs) repositories that use node:test, with the TAP runner (unit tests only). Use when: setting up stryker.config.json for node:test, running the phase mutation gate, reading survivors, or diagnosing an incomplete Stryker run."
argument-hint: "Say 'setup' to configure the repository, or 'repair' after a stopped mutation gate"
user-invocable: true
disable-model-invocation: false
---

# StrykerJS Adapter for Node ESM

This is the Node ESM adapter for StrykerJS with the TAP runner (`node:test`, unit tests only), implementing the R130 Mutation Contract.

This adapter owns four things in the target repository:

1. `stryker.config.json` at the repository root.
2. `mutation.workflow.json` at the repository root.
3. The gate script [`scripts/mutation-gate.mjs`](scripts/mutation-gate.mjs).
4. The `/node_modules/`, `/reports/`, and `/.stryker-tmp/` entries in `.gitignore`.

- **Mutation stack:** node-esm

## 1. Setup

- Unit suites live under `tests/unit/`, are named `*.test.mjs`, and `node --test "tests/unit/**/*.test.mjs"` passes. If there are no unit tests, stop and add unit tests first.
- Node.js 22 or later (StrykerJS engines).
- Install: `npm install --save-dev @stryker-mutator/core @stryker-mutator/tap-runner`. This writes both to `package.json` `devDependencies`. If there is no `package.json`, first create one with `"private": true`.
- Write `stryker.config.json` at the repository root:

```json
{
  "testRunner": "tap",
  "tap": { "testFiles": ["tests/unit/**/*.test.mjs"] },
  "tempDirName": ".stryker-tmp",
  "reporters": ["json", "html"],
  "jsonReporter": { "fileName": "reports/mutation/mutation.json" },
  "htmlReporter": { "fileName": "reports/mutation/mutation.html" }
}
```

- Write `mutation.workflow.json` at the repository root:

```json
{"addon": "stryker-node-esm", "args": ["--config", "stryker.config.json"]}
```

- Add these root-anchored lines to `.gitignore`:

```text
/node_modules/
/reports/
/.stryker-tmp/
```

- Commit the setup in one commit: `chore(mutation): set up stryker-node-esm`.

## 2. What Gets Mutated

The gate script picks the files; `stryker.config.json` has no `mutate` list. A `.mjs` file is in scope when all of these hold:

- No folder in its path is named `tests`.
- Its name does not end in `.test.mjs`.
- At least one suite matching `tests/unit/**/*.test.mjs` imports it directly with a static `import` or `export ... from` and a relative specifier.

A dynamic `import(...)`, a transitive import, or an import in a comment does not bring a file into scope. To mutate a file, import it directly from a unit suite.

## 3. Run

Run the gate script from the repository root:

```text
node <this skill folder>/scripts/mutation-gate.mjs --config stryker.config.json --since <phase-start-ref>
```

- With `--since`, only files changed since that Git reference (plus untracked files) are considered.
- Without `--since`, every tracked and untracked file is considered (one-time baseline). Warn the user first that it can take much longer.
- If nothing is in scope, the script prints one JSON line with `"files": []` and exits 0 without starting Stryker.

Do not call `npx stryker run` directly for the gate: without the script, Stryker does not apply the scope rule above.

The script deletes the old JSON report, runs Stryker, saves the full log to `reports/mutation/stryker.log`, prints one contract-valid JSON line to stdout, and exits:

- `0`: complete run with zero `Survived` and zero `NoCoverage` mutants (or nothing in scope).
- `1`: incomplete run or tool failure (`cause` names the first blocking signal).
- `2`: complete run with one or more `Survived` or `NoCoverage` mutants (`survivors` lists each one).

Blocking signals checked in order (first match wins):

1. `@stryker-mutator/core is not installed - run npm install`
2. `stryker did not finish: <first ERROR line or exited code>` (no JSON report written)
3. `non-unit tests ran against mutants: <files>` (a `testFiles` key not matching `tests/unit/**/*.test.mjs`)
4. `compile errors <n> of <attempted> attempted mutants (<p>%) exceed the 10% limit`
5. `timeouts <n> of <attempted> attempted mutants (<p>%) exceed the 10% limit`
6. `runtime-error or untested mutants remain: <r> runtime-error, <u> untested`
7. `zero tests were discovered` (empty `testFiles`)
8. `zero testable mutants in <files>` (no Killed, Timeout, Survived, or NoCoverage mutants)

## 4. Repair

When the gate script exits `1` or `2`, diagnose from `cause`, `reports/mutation/stryker.log`, `reports/mutation/mutation.json`, and `reports/mutation/mutation.html`:

| Signal | Meaning | Action |
| --- | --- | --- |
| `@stryker-mutator/core is not installed` | Missing Stryker dependency | Run `npm install`. If the packages are not in `devDependencies`, follow section 1. |
| `config not found` | Setup is missing | Follow section 1. |
| `There were failed tests in the initial test run` | A unit test fails without any mutant | Fix the failing unit test first. |
| `non-unit tests ran against mutants` | Other test files ran | Set `tap.testFiles` to `["tests/unit/**/*.test.mjs"]`. |
| `zero tests were discovered` | The TAP runner found no tests | Check `tap.testFiles` and the suite file names. |
| `timeouts ... exceed the 10% limit` or OOM | Slow/hanging tests or too many worker processes | Fix slow/hanging unit tests or lower `concurrency` and record it in `stryker.config.json`. |
| `compile errors ... exceed the 10% limit` | Mutants failed to compile | Inspect `statusReason` in `reports/mutation/mutation.json`. |
| `runtime-error or untested mutants remain` | Run did not finish cleanly | Inspect `reports/mutation/stryker.log` and `reports/mutation/mutation.json`. |
| Exit `2` (`survivors` non-empty) | `Survived` or `NoCoverage` mutants remain | Add or strengthen unit tests to kill the survivors, or record equivalent/deferred mutants. |

After fixing, re-run `node <this skill folder>/scripts/mutation-gate.mjs --config stryker.config.json --since <phase-start-ref>` to confirm exit `0`, then commit the repair as `fix(mutation): <cause>`.

## 5. Exit Conditions

Done when all of these are true:

- `package.json` `devDependencies` holds `@stryker-mutator/core` and `@stryker-mutator/tap-runner`.
- `stryker.config.json` exists at the root with `testRunner` `tap`.
- `mutation.workflow.json` exists at the root with `{"addon": "stryker-node-esm", "args": ["--config", "stryker.config.json"]}`.
- `/node_modules/`, `/reports/`, and `/.stryker-tmp/` are in `.gitignore`.
- The gate script ran and exited `0` (or survivors were resolved/recorded).
