---
name: stryker-dotnet
description: "Configure, run, and read Stryker.NET mutation testing for C#/.NET (unit tests only). Use when: setting up stryker-config.json, choosing thresholds, running the phase mutation gate, reading a mutation score or survivors, or diagnosing compile-error mutants, Safe Mode, or an incomplete Stryker run."
argument-hint: "Say 'baseline' for typical thresholds, or 'walkthrough' to set them with guidance"
user-invocable: true
disable-model-invocation: false
---

# Stryker.NET Adapter

This is the C#/.NET adapter for Stryker.NET (unit tests only), implementing the R130 Mutation Contract.

This adapter owns four things in the target repository:

1. `stryker-config.json` at the repository root.
2. `mutation.workflow.json` at the repository root.
3. The gate script [`scripts/mutation-gate.mjs`](scripts/mutation-gate.mjs).
4. The `reports/` entry in `.gitignore`.

- **Mutation stack:** csharp

## 1. Setup

- The `dotnet-stryker` tool is installed. Prefer a local tool manifest (`.config/dotnet-tools.json`) so the version is pinned. Restore it with `dotnet tool restore`.
- At least one unit-test project (`tests/<Name>.UnitTests`) references the code to mutate and passes. If none exists, stop and add unit tests first.
- Write `stryker-config.json` at the repository root (see Section 3).
- Write `mutation.workflow.json` at the repository root:

```json
{"addon": "stryker-dotnet", "args": ["--config", "stryker-config.json", "--unit", "tests/<Name>.UnitTests"]}
```

- Add `reports/` to `.gitignore`.
- Commit the setup in one Conventional Commit (for example, `chore: configure stryker-dotnet mutation gate`).

## 2. Where to Run Stryker (Most Important Rule)

**Run `dotnet stryker` from the unit-test project folder** (the folder that holds `<Name>.UnitTests.csproj`). Pass the root config with `--config-file <repo-root>/stryker-config.json` and pick a fixed report folder with `--output <folder>`.

**Never run it from the folder that holds the solution (`.sln` or `.slnx`).** There, Stryker runs in "solution mode": it uses **every** test project in the solution, including integration and acceptance tests, and silently ignores `test-projects`. The score then looks better than the unit tests deserve.

How to tell which mode ran:

| Evidence | Where | OK? |
| --- | --- | --- |
| Every key of `testFiles` is under `tests/<Name>.UnitTests/` | JSON report (the gate script checks this) | Yes |
| `Analyzing 1 test project(s).` and `Building test project ...UnitTests.csproj` | Saved log | Yes |
| `Identifying projects to mutate in MyApp.slnx` or any `testFiles` key outside the unit dir | Saved log / JSON report | **No. Blocking.** |

Stryker mutates **one project under test per run**. If several production projects need mutation, run once per unit-test project.

## 3. Configure `stryker-config.json`

| Setting | Value | Why |
| --- | --- | --- |
| `project` | File **name** of the project under test, for example `MyApp.csproj` (not a path) | Required when the unit-test project references more than one project. Explicit is clearer anyway. |
| `test-projects` | **Leave it out** | Stryker only honors it when run from the project under test. Section 2 runs from the unit-test folder instead. |
| `mutate` | `**/*.cs`, plus `!` patterns for exclusions | Patterns are relative to the project under test, not the repository root. |
| `reporters` | `progress`, `html`, `json` (`markdown` optional) | The JSON report is what the gate script reads. The HTML report shows each survivor. |
| `thresholds` | See section 5 | First run: `break: 0` (measure-only). |
| `ignore-mutations` | **Leave it out** | Section 7. It does not remove compile errors and it hides real signal. |

Choose which production projects to mutate: projects with real logic (for example `Domain`, `Application`). Thin wiring projects (`Api`, `Console`, `Storage.*`) add cost and little signal; skip them by default. Record skipped projects and the reason in the repository's development docs.

Example (measure-only first run):

```json
{
  "stryker-config": {
    "project": "MyApp.csproj",
    "mutate": ["**/*.cs"],
    "reporters": ["progress", "html", "json"],
    "thresholds": { "high": 80, "low": 60, "break": 0 }
  }
}
```

## 4. Scope Each Run to the Phase

- **Per phase:** `node <this skill folder>/scripts/mutation-gate.mjs --config stryker-config.json --unit tests/<Name>.UnitTests --since <phase-start-ref>`. The script lists `.cs` files changed since that Git reference (plus untracked files) that match `mutate` and are not excluded by a `!` pattern (relative to `project` when set). If none remain, it prints one JSON line with `"files": []` and exits 0 without starting `dotnet build` or Stryker.
- **One-time baseline:** run the script without `--since` to mutate the whole `mutate` scope. Warn the user first that it can take much longer.

## 5. Thresholds

Ask the user **one question at a time**. Offer a default they can accept with one word.

1. Did a full baseline already run? What score? (Use it as the anchor for `low` and `break`.)
2. How critical is the code? (Business rules → higher bar. Generic utility → lower bar.)
3. Is this the first measured phase (measure-only), or has the survivor backlog been cleared (blocking allowed)?

Then propose values and **confirm before writing the file**. Do not pick silently.

| Situation | `high` | `low` | `break` |
| --- | --- | --- | --- |
| First measured phase | 80 | 60 | `0` (measure-only) |
| Backlog cleared (score at or above `low`, every unkilled mutant recorded as equivalent or deferred) | 80 | 60 | The score reached after the backlog, rounded down to a multiple of 5, never above `low` |
| Later phases | 80 | 60 | Raise `break` step by step (for example +5 per phase) until it equals `low` |

Stryker bands: `high` and above is high, `low` to below `high` is medium, below `low` is low. The gate script passes `--break-at 0` to Stryker and enforces survivors via exit code `2`.

## 6. Run and Check Completeness

Run the gate script from the repository root:

```text
node <this skill folder>/scripts/mutation-gate.mjs --config stryker-config.json --unit tests/<Name>.UnitTests --since <phase-start-ref>
```

The script builds the solution (`dotnet build`), runs Stryker from the unit-test folder, saves the combined log to `reports/stryker-dotnet/stryker.log`, prints one contract-valid JSON line to stdout, and exits:

- `0`: complete run with zero `Survived` and zero `NoCoverage` mutants (or nothing in scope changed since `<phase-start-ref>`).
- `1`: incomplete run or tool failure (`cause` names the first blocking signal).
- `2`: complete run with one or more `Survived` or `NoCoverage` mutants (`survivors` lists each one).

Blocking signals checked in order (first match wins):

1. `dotnet-stryker is not installed - run dotnet tool restore`
2. `build failed: <first error line>` (`dotnet build` exited non-zero; Stryker is not started)
3. `stryker did not finish: <first ERR/ERROR line or exited code>` (no JSON report written)
4. `non-unit tests ran against mutants: <folders or solution mode ran>`
5. `every mutant of <file> was dropped` (Safe Mode log line)
6. `compile errors <n> of <attempted> attempted mutants (<p>%) exceed the 10% limit`
7. `timeouts <n> of <attempted> attempted mutants (<p>%) exceed the 10% limit`
8. `runtime-error or untested mutants remain: <r> runtime-error, <u> untested`
9. `zero tests were discovered` (`Number of tests found: 0` or empty `testFiles`)
10. `zero testable mutants in <files>` (no Killed, Timeout, Survived, or NoCoverage mutants)

## 7. Known-Invalid Mutations (Report Only, Do Not Fix)

Stryker.NET creates some mutants that can never compile. Stryker marks them `CompileError` and leaves them out of the score. **This is normal. Do not change production code to avoid them.**

| `mutatorName` in the report | Example | Why it cannot compile |
| --- | --- | --- |
| `Block removal mutation` | Removes the body of a method that returns a value | CS0161: not all code paths return a value. |
| `Linq method mutation (Count() to Sum())` | `list.Count` (a property) becomes `list.Sum` | A collection has no `Sum` property. |
| `Linq method mutation (Any() to All())` | `items.Any()` with no predicate | `All` needs a predicate. |
| `Equality`, `Arithmetic`, `Negate expression`, or others, in the same expression as one of the above | `list.Count == 0`, where `Count` → `Sum` is invalid | Stryker rolls back every mutant inside the expression that failed to compile, so valid neighbours are marked `CompileError` too. |

Only ignore a mutation kind (`ignore-mutations`) with an explicit, recorded user decision.

## 8. Repair

When the gate script exits `1` or `2`, diagnose from `cause`, `reports/stryker-dotnet/stryker.log`, `reports/stryker-dotnet/reports/mutation-report.json`, and `reports/stryker-dotnet/reports/mutation-report.html`:

| Signal | Meaning | Action |
| --- | --- | --- |
| `dotnet-stryker is not installed - run dotnet tool restore` | Missing `dotnet-stryker` tool | Run `dotnet tool restore` (or install `dotnet-stryker` in `.config/dotnet-tools.json`). |
| `build failed: ...` | Solution does not build in the chosen configuration | Fix the build error first and rerun. |
| `non-unit tests ran against mutants` | Solution mode ran or non-unit `testFiles` appeared | Run from the unit-test folder (`--unit tests/<Name>.UnitTests`) and omit `test-projects` from `stryker-config.json`. |
| `every mutant of <file> was dropped` | Safe Mode dropped all mutations in a file/method (usually CS0165 unassigned local) | Initialize local variables before branching (or return directly from each branch) without adding nullable warnings. |
| `zero tests were discovered` | Test discovery found 0 tests | Check unit-test project references and `dotnet test --list-tests`. |
| `compile errors ... exceed the 10% limit` | Too many mutants failed to compile | Inspect `reports/stryker-dotnet/reports/mutation-report.json` for a code shape Stryker cannot mutate cleanly. |
| `timeouts ... exceed the 10% limit` | Slow or hanging unit tests | Fix slow or hanging unit tests. |
| `runtime-error or untested mutants remain` | Run did not finish cleanly | Inspect `reports/stryker-dotnet/stryker.log` and `reports/stryker-dotnet/reports/mutation-report.json`. |
| `0x800711C7` or "An Application Control policy has blocked this file" | Windows Smart App Control or WDAC blocked `Stryker.CLI.dll` | Check `Microsoft-Windows-CodeIntegrity/Operational` (events 3033/3077), retry once, or ask the user about an allowlist. |
| Exit `2` (`survivors` non-empty) | `Survived` or `NoCoverage` mutants remain | Add or strengthen unit tests to kill the survivors, or record equivalent/deferred mutants. |

After fixing, re-run `node <this skill folder>/scripts/mutation-gate.mjs --config stryker-config.json --unit tests/<Name>.UnitTests --since <phase-start-ref>` to confirm exit `0`.

## 9. Exit Conditions

Done when all of these are true:

- `stryker-config.json` exists at the root, with scope and threshold decisions recorded.
- `mutation.workflow.json` exists at the root with `{"addon": "stryker-dotnet", "args": ["--config", "stryker-config.json", "--unit", "tests/<Name>.UnitTests"]}`.
- `reports/` is in `.gitignore`.
- The gate script ran and exited `0` (or survivors were resolved/recorded).
