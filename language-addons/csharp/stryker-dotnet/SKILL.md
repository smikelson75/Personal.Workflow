---
name: stryker-dotnet
description: "Set up Stryker.NET mutation testing for C#/.NET and repair a stopped /pull-work mutation Gate run. Use when: setting up mutation testing, or after /pull-work prints Mutation stopped naming stryker-dotnet."
user-invocable: true
disable-model-invocation: false
---

# Stryker.NET Mutation Add-on for C#/.NET

The `/pull-work` Gate runs `scripts/mutation-gate.mjs` through workflow-core's `Mutation Contract`. This skill only sets up the tool and repairs a stopped run. It never runs the Gate itself.

- **Mutation stack:** csharp

## Setup

- Install the `dotnet-stryker` tool. Prefer a local tool manifest (`.config/dotnet-tools.json`) so the version is pinned, and restore it with `dotnet tool restore`.
- At least one unit-test project must reference the code to mutate. If none exists, stop and name the Developer action: add unit tests first.
- Stryker runs from the unit-test project folder (the folder that holds `MyApp.UnitTests.csproj`), never from the folder that holds the solution. In solution mode Stryker uses every test project, including integration and E2E tests, and ignores `test-projects`, so the score looks better than the unit tests deserve. Stryker mutates one project under test per run.
- Write `stryker-config.json` at the repository root with these keys:
  - `project`: the file name of the project under test, for example `MyApp.csproj` (not a path).
  - Leave out `test-projects`.
  - `mutate`: `["**/*.cs"]`, plus `!` patterns for exclusions. Patterns are relative to the project under test. Mutate projects with real logic (for example `Domain`, `Application`) and skip thin wiring projects.
  - `reporters`: `progress`, `html`, `json`. The JSON report is what the gate script reads.
  - Leave out `ignore-mutations`.
  - `thresholds` may stay in the config, but they do not decide the Gate.
- Write `mutation.workflow.json` at the repository root: `{"addon": "stryker-dotnet", "args": ["--config", "stryker-config.json", "--unit", "<unit project folder>"]}`, where `<unit project folder>` is the unit-test project folder.
- Git-ignore `reports/`.
- Commit with one Conventional Commit: `build(mutation): set up stryker-dotnet`.

## Run Completeness

The gate script exits 2 on any `survived` or `no-coverage` mutant, whatever the thresholds. It exits 1 (stop) when:

- compile errors exceed 10% of attempted mutants (all minus ignored);
- timeouts exceed 10% of attempted mutants (at or below 10% they count as killed);
- any runtime-error mutant remains;
- non-unit tests ran;
- no test or no mutant was measured;
- a changed file matched nothing;
- the build failed;
- Safe Mode dropped every mutant of a file.

## Repair

Runs after `/pull-work` prints `Mutation stopped: <cause>`. Fix the cause in tool setup or `mutation.workflow.json` and commit `fix(mutation): <cause summary>`, or stop and name the Developer action (for example installing the .NET SDK). Never edit production code, unit suites, or Oracle paths.

- **Compile errors above 10%:** Stryker.NET creates some mutants that can never compile (block removal of a value-returning method, `Count()` to `Sum()`, `Any()` to `All()` without a predicate, and neighbours rolled back with them). Up to 10% is normal and is left out of the score. Above that, look for a code shape Stryker cannot handle. Do not use `ignore-mutations`: it does not remove compile errors and hides real signal.
- **Timeouts above 10%:** look for slow or hanging unit tests.
- **Runtime-error mutants:** the run did not finish. Read the console log, rerun with `--verbosity trace --log-to-file`, and quote the exact error.
- **Non-unit tests ran:** the log shows `Identifying projects to mutate in <name>.sln` or `.slnx`. Fix `mutation.workflow.json` so `--unit` names the unit-test project folder. Project mode logs `Analyzing 1 test project(s).`
- **No test or no mutant measured:** `Number of tests found: 0` means test discovery failed. "No projects found to mutate" or "Project reference issue" means a wrong `project` or `mutate` setting, so fix `stryker-config.json`.
- **A changed file matched nothing:** fix `mutate` and the `project` setting.
- **Failed build:** the solution does not build in the chosen configuration. Stop and name the Developer action: fix the build. If `0x800711C7` or "An Application Control policy has blocked this file" appears, Windows Smart App Control or WDAC blocked `Stryker.CLI.dll`. Retry once, then stop and name the Developer action: allowlist the tool.
- **Safe Mode dropped a file's mutants:** the log shows `Safe Mode! Stryker will remove all mutations in <Method>`. Usually CS0165 (use of unassigned local variable) after a mutant removed a branch the compiler needed. This is a code-shape problem in production code, so stop and name the Developer action: initialize every local before any branch that could skip assignment (for example `var result = default(T);`), reporting each dropped method as `<file>::<Method>`. Reject any rewrite that adds a nullable warning when `TreatWarningsAsErrors` is on.
