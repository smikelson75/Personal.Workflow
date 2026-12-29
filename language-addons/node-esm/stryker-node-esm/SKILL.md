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

- At least one unit suite (see section 2) exists and passes. A new one goes under `tests/unit/` and is named `*.test.mjs`. If there is no unit suite in any folder, stop and add unit tests first.
- Node.js LTS (`22.12+` or `24`). The gate script needs `path.matchesGlob`, which early 22 releases do not have.
- Install: `npm install --save-dev @stryker-mutator/core @stryker-mutator/tap-runner`. This writes both to `package.json` `devDependencies`. If there is no `package.json`, first create one with `"private": true`.
- Write `stryker.config.json` at the repository root:

```json
{
  "testRunner": "tap",
  "concurrency": "50%",
  "tap": { "testFiles": ["tests/unit/**/*.test.mjs"] },
  "tempDirName": ".stryker-tmp",
  "reporters": ["json", "html"],
  "jsonReporter": { "fileName": "reports/mutation/mutation.json" },
  "htmlReporter": { "fileName": "reports/mutation/mutation.html" }
}
```

Unit suites in other `unit` folders need no entry in `tap.testFiles`, because the gate script runs them too.

- Write `mutation.workflow.json` at the repository root only with this command, run from the repository root: `node <this skill folder>/scripts/mutation-config.mjs [--config <path>] [--replace]`. `--config` defaults to `stryker.config.json`. The script sets only `addon` and `args` (`["--config", "stryker.config.json"]` by default) and keeps every other key.
- If the script exits `3`, show its output and ask the Developer one question with exactly these two choices:
  - ``replace mutation.workflow.json with {"addon": "stryker-node-esm", "args": [...]}`` (rerun with `--replace`, part of the run's one commit)
  - `keep it and stop`

  On `keep it and stop`, or with no Developer to answer, undo any other change of this run, commit nothing, and stop with `mutation.workflow.json is not a JSON object - fix or delete it by hand, then rerun /stryker-node-esm`.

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
- At least one unit suite that is not left out imports it directly.

- **Unit suite:** a `*.test.mjs` file with a folder named `unit` somewhere below a folder named `tests`, locked or not. A file that Git ignores is none.
- **Import rule:** a relative specifier in a static `import`, in `export ... from`, or in a dynamic `import(...)` of one plain quoted string. An import in a comment, a transitive import, a computed specifier, and a specifier given to a helper function do not count. To mutate a file, import it directly from a unit suite.
- **Left-out suite:** each unit suite runs once with no mutant active. One that fails or does not end within 60 seconds runs against no mutant and is not in `unitSuites`, and a file that only left-out suites import is not mutated. The script logs `stryker-node-esm: left out <suite path> - fails without a mutant` or `stryker-node-esm: left out <suite path> - no result after 60 seconds`, and `stryker-node-esm: not mutated <file path> - only left-out suites import it` for each file it skips.

## 3. Run

Run the gate script from the repository root:

```text
node <this skill folder>/scripts/mutation-gate.mjs --config stryker.config.json --since <phase-start-ref>
```

- Every unit suite that is not left out runs against the mutants, whatever `tap.testFiles` lists.
- The script writes its own StrykerJS configuration to `reports/mutation/stryker.config.json` and never edits `stryker.config.json`.
- With only left-out importers, the script exits `0` with `"files": []` and names the log.
- With `--since`, only files changed since that Git reference (plus untracked files) are considered.
- Without `--since`, every tracked and untracked file is considered (one-time baseline). Warn the user first that it can take much longer.
- If nothing is in scope, the script prints one JSON line with `"files": []` and exits 0 without starting Stryker.

Do not call `npx stryker run` directly for the gate: without the script, Stryker does not apply the scope rule above.

The script caps StrykerJS workers at 8: it passes `--concurrency` set to the lower of 8, the host CPU count, and the configured `concurrency` (a positive integer, or a `"1%"` to `"100%"` share of the host CPUs; absent counts as `"50%"`). The first line of `reports/mutation/stryker.log` records the count, host, and configured value.

The script deletes the old JSON report, runs Stryker, saves the full log to `reports/mutation/stryker.log`, prints one contract-valid JSON line to stdout, and exits:

- `0`: complete run with zero `Survived` and zero `NoCoverage` mutants (or nothing in scope).
- `1`: incomplete run or tool failure (`cause` names the first blocking signal).
- `2`: complete run with one or more `Survived` or `NoCoverage` mutants (`survivors` lists each one).

In that line, `unitSuites` lists the suites that import the mutated files, and each survivor's `diff` is StrykerJS's replacement.

Blocking signals checked in order (first match wins):

1. `@stryker-mutator/core is not installed - run npm install`
2. `invalid concurrency in stryker.config.json: <value as JSON>` (`concurrency` is not a positive integer or a `"1%"` to `"100%"` string; StrykerJS does not start)
3. `stryker did not finish: <first ERROR line or exited code>` (no JSON report written)
4. `non-unit tests ran against mutants: <files>` (a test file that is no unit suite and that `tap.testFiles` lists)
5. `compile errors <n> of <attempted> attempted mutants (<p>%) exceed the 10% limit`
6. `timeouts <n> of <attempted> attempted mutants (<p>%) exceed the 10% limit`
7. `runtime-error or untested mutants remain: <r> runtime-error, <u> untested`
8. `zero tests were discovered` (empty `testFiles`)
9. `zero testable mutants in <files>` (no Killed, Timeout, Survived, or NoCoverage mutants)
10. `survivor <id> has no replacement in the mutation report` (a `Survived` or `NoCoverage` mutant with a missing or empty `replacement`; `survivors` is empty)

## 4. Repair

When the gate script exits `1` or `2`, diagnose from `cause`, `reports/mutation/stryker.log`, `reports/mutation/mutation.json`, and `reports/mutation/mutation.html`:

| Signal | Meaning | Action |
| --- | --- | --- |
| `@stryker-mutator/core is not installed` | Missing Stryker dependency | Run `npm install`. If the packages are not in `devDependencies`, follow section 1. |
| `config not found` | Setup is missing | Follow section 1. |
| `There were failed tests in the initial test run` | A unit suite passes alone and fails inside StrykerJS | Stop and name the suite for the Developer. Repair edits no unit suite, no production code, and no `Oracle` path. |
| `invalid concurrency in stryker.config.json` | `concurrency` is not a positive integer or a `"1%"` to `"100%"` string | Set `concurrency` to a positive integer or `"1%"` to `"100%"`. |
| `non-unit tests ran against mutants` | Other test files ran | Set `tap.testFiles` to `["tests/unit/**/*.test.mjs"]`. |
| `zero tests were discovered` | The TAP runner found no tests | Check `tap.testFiles` and the suite file names. |
| `timeouts ... exceed the 10% limit` or OOM | Slow/hanging tests or too many worker processes | Lower `concurrency` and record it in `stryker.config.json`, or stop and name the slow suite. |
| `compile errors ... exceed the 10% limit` | Mutants failed to compile | Inspect `statusReason` in `reports/mutation/mutation.json`. |
| `runtime-error or untested mutants remain` | Run did not finish cleanly | Inspect `reports/mutation/stryker.log` and `reports/mutation/mutation.json`. |
| `survivor <id> has no replacement in the mutation report` | The report does not say what a surviving mutant changed | Inspect `reports/mutation/mutation.json` and reinstall the pinned StrykerJS version with `npm ci`. |
| Exit `2` (`survivors` non-empty) | `Survived` or `NoCoverage` mutants remain | Follow `Kill a survivor` below the table, or record equivalent/deferred mutants. |

When the cause names a `mutation.workflow.json` key other than `addon` and `args` (for example an invalid `waiverCap`), change nothing and stop with `<key> is Developer-owned - edit mutation.workflow.json by hand, then rerun /pull-work`.

- **Kill a survivor:** add or strengthen cases in a unit suite outside every `Oracle`, or in a new one under `tests/unit/`. Never edit a locked unit test.

After fixing, re-run `node <this skill folder>/scripts/mutation-gate.mjs --config stryker.config.json --since <phase-start-ref>` to confirm exit `0`, then commit the repair as `fix(mutation): <cause>`.

## Fix-round guardrails

- StrykerJS's TAP runner starts a separate `node` process for every unit test file on every mutant, so add cases to the module's existing unlocked unit test file instead of creating a new one.
- Never start a child process or run real `git` in a unit test (`spawnSync`, `execFileSync`, `spawn`, `exec`): call the exported pure function directly, because CLI and git behavior belongs in acceptance tests, not in mutated unit suites.
- Keep each unit test in-process and fast (no sleeps, real timers, network, or large temp trees): the per-mutant timeout comes from an uncontended dry run, so a test that is slow under parallel workers is reported as a timeout.

## 5. Exit Conditions

Done when all of these are true:

- `package.json` `devDependencies` holds `@stryker-mutator/core` and `@stryker-mutator/tap-runner`.
- `stryker.config.json` exists at the root with `testRunner` `tap`.
- `mutation.workflow.json` exists at the root with `addon` `stryker-node-esm` and `args` set; it may hold other keys.
- `/node_modules/`, `/reports/`, and `/.stryker-tmp/` are in `.gitignore`.
- The gate script ran and exited `0` (or survivors were resolved/recorded).
