# C# / .NET Workflow Walkthrough

This guide walks through setting up a brand-new C# / .NET repository with the Personal Workflow, configuring the C# Language Add-ons (`dotnet-editorconfig` and `stryker-dotnet`), and building a small CLI application from initial idea to finished, verified code.

---

## Simple CLI Ideas to Practice the Workflow

Each of these cleanly separates a pure-logic class library (`*.Core`, targeted by unit tests and Stryker.NET) from a thin console host (`*.Cli`, targeted by black-box acceptance tests):

1. **`calc-repl`** *(used throughout this walkthrough)* — Interactive integer calculator REPL that reads arithmetic expressions from stdin, evaluates `+`, `-`, `*`, and `/` with standard precedence, and reports clear errors without crashing. Great for practicing clean Core/CLI separation, black-box REPL testing, and multi-phase growth.
2. **`env-check`** — Validates a `.env` file against a `.env.example` template (missing keys, empty values, extra keys, `--strict`, `--json`, distinct exit codes).
3. **`csv-stats`** — Reads a CSV file and computes row count plus `min`, `max`, and `avg` for a chosen numeric column (`--column`, `--delimiter`, `--json`).
4. **`todo-cli`** — Local JSON-backed task manager (`add`, `list`, `done`, `remove`, `--file`, `--status`). Great for practicing clean Core/CLI separation, file persistence, corrupted-file error handling, and multi-phase growth.
5. **`slug-rename`** — Batch-renames files in a folder to lowercase kebab-case (`--dry-run` default, `--apply` to rename, refuses on collisions). Great for practicing destructive-action escalations in [behavior-spec](../core/skills/behavior-spec/SKILL.md) and the `Trust, OS & Resource Safety` Review Lens that `/pull-work` runs on every code Phase.

---

## Part 1: Set Up the New Repository (PowerShell)

Run these commands in **PowerShell** to create `C:\Projects\calc-repl`, scaffold a clean `.NET` solution with separate `Core`, `Cli`, `UnitTests`, and `AcceptanceTests` projects, and copy the Workflow Core plus the C# Language Add-ons.

### 1.1 Verify prerequisites (.NET SDK, Node.js, and Git)

```powershell
dotnet --version
node -v
git --version
```

> **Why Node.js is also needed for a C# repo:** The workflow's own deterministic helper scripts (`workflow-check.mjs`, `guard-locked-tests.mjs`, `reconcile-check.mjs`, `plan-check.mjs`, `fixture-leak.mjs`) run on Node.js with zero npm dependencies. Your C# application itself stays 100% .NET.

### 1.2 Create the solution, projects, and local `dotnet-stryker` tool manifest

Keeping business logic in `CalcRepl.Core` and thin read-eval-print wiring in `CalcRepl.Cli` matches [stryker-dotnet/SKILL.md](../language-addons/csharp/stryker-dotnet/SKILL.md): Stryker.NET mutates `CalcRepl.Core` using `CalcRepl.UnitTests`, while `CalcRepl.AcceptanceTests` drives the compiled REPL binary as a black box.

```powershell
New-Item -ItemType Directory -Path C:\Projects\calc-repl | Out-Null
Set-Location C:\Projects\calc-repl

git init -b main
dotnet new gitignore
dotnet new sln -n CalcRepl

# Production projects
dotnet new classlib -n CalcRepl.Core -o src\CalcRepl.Core
dotnet new console  -n CalcRepl.Cli  -o src\CalcRepl.Cli
dotnet add src\CalcRepl.Cli\CalcRepl.Cli.csproj reference src\CalcRepl.Core\CalcRepl.Core.csproj

# Test projects (xUnit)
dotnet new xunit -n CalcRepl.UnitTests       -o tests\CalcRepl.UnitTests
dotnet new xunit -n CalcRepl.AcceptanceTests -o tests\CalcRepl.AcceptanceTests
dotnet add tests\CalcRepl.UnitTests\CalcRepl.UnitTests.csproj reference src\CalcRepl.Core\CalcRepl.Core.csproj

# Register all projects in the solution
dotnet sln add src\CalcRepl.Core\CalcRepl.Core.csproj
dotnet sln add src\CalcRepl.Cli\CalcRepl.Cli.csproj
dotnet sln add tests\CalcRepl.UnitTests\CalcRepl.UnitTests.csproj
dotnet sln add tests\CalcRepl.AcceptanceTests\CalcRepl.AcceptanceTests.csproj

# Pin dotnet-stryker as a local .NET tool
dotnet new tool-manifest
dotnet tool install dotnet-stryker

# Verify the empty solution builds and runs tests
dotnet test
```

### 1.3 Copy the Workflow Core and C# Language Add-ons

This copies the portable Workflow Core (`core/agents`, `core/hooks`, `core/skills`, `core/tools/workflow-check`, `core/user-interaction.md`, and `core/claude-settings.json`) and only this stack's own Language Add-on skill folders from `language-addons\csharp\` ([dotnet-editorconfig](../language-addons/csharp/dotnet-editorconfig/SKILL.md), [stryker-dotnet](../language-addons/csharp/stryker-dotnet/SKILL.md)).

```powershell
$workflowSrc = "C:\Projects\Personal.Workflow"

New-Item -ItemType Directory -Path .github\agents, .github\hooks, .github\skills, .github\tools, .claude\skills, .claude\agents -Force | Out-Null

Copy-Item -Recurse -Force "$workflowSrc\core\agents\*"             ".github\agents"
Copy-Item -Recurse -Force "$workflowSrc\core\hooks\*"              ".github\hooks"
Copy-Item -Recurse -Force "$workflowSrc\core\skills\*"             ".github\skills"
Copy-Item -Recurse -Force "$workflowSrc\core\tools\workflow-check" ".github\tools"
Copy-Item -Force          "$workflowSrc\core\user-interaction.md"  ".github\user-interaction.md"
Copy-Item -Recurse -Force "$workflowSrc\core\skills\*"             ".claude\skills"
Copy-Item -Force          "$workflowSrc\core\agents\*.agent.md"    ".claude\agents"

# An older copy registered the guard here; a second registration would run it twice.
if (Test-Path ".github\hooks\locked-tests.json") { Remove-Item ".github\hooks\locked-tests.json" }

if (Test-Path ".claude\settings.json") {
  Write-Warning "Kept the existing .claude\settings.json; merge core\claude-settings.json into it by hand."
} else {
  Copy-Item "$workflowSrc\core\claude-settings.json" ".claude\settings.json"
}

# Copy this stack's Language Add-ons (its own skill folders only)
Copy-Item -Recurse "$workflowSrc\language-addons\csharp\dotnet-editorconfig" ".github\skills\dotnet-editorconfig"
Copy-Item -Recurse "$workflowSrc\language-addons\csharp\stryker-dotnet"      ".github\skills\stryker-dotnet"
```

### 1.4 Ignore Stryker output and make the initial commit

`/pull-work` enforces a clean Git working tree before every run, so add `reports/` to `.gitignore` and commit the scaffold first:

```powershell
Add-Content -Path .gitignore -Value "`nreports/"

git add .
git commit -m "chore(calc-repl): initialize CalcRepl .NET solution with personal workflow"
git status --short
```

### 1.5 Open the new repository in VS Code

```powershell
code C:\Projects\calc-repl
```

---

## Part 2: Configure the C# Language Add-ons (Harness)

Start your Harness (Copilot CLI or Claude Code) in `C:\Projects\calc-repl`.

### 2.1 Configure `.editorconfig` and `Directory.Build.props`

Type in your **Harness** (use Anthropic Sonnet 5.5 with medium effort):

```text
/dotnet-editorconfig baseline
```

The skill will ask you to confirm 3 inputs:

1. Target framework(s) → answer: `net10.0` *(or `net8.0` / `net9.0`, matching your `dotnet --version`)*
2. Indent size → answer: `default (4 for C#, 2 for markup)`
3. Enforcement level → answer: `all errors now`

It creates `.editorconfig` and `Directory.Build.props` at the repository root (enforcing `EnforceCodeStyleInBuild`, `EnableNETAnalyzers`, `AnalysisLevel`, `Nullable`, and `TreatWarningsAsErrors` across every project), strips conflicting properties from individual `.csproj` files, and verifies with:

```powershell
dotnet build -c Release
dotnet format --verify-no-changes
```

Commit the code-style setup in your **Harness**:

```text
/conventional-commit add root editorconfig and Directory.Build.props enforcement
```

*(Approve the proposed commit message when prompted.)*

### 2.2 Configure Stryker.NET (Mutation Testing)

Per [stryker-dotnet/SKILL.md](../language-addons/csharp/stryker-dotnet/SKILL.md), **wait to run `/stryker-dotnet` until `CalcRepl.UnitTests` has at least one real unit test covering `CalcRepl.Core`** (during or right after Phase 1 setup).

Once your first unit test exists, run in your **Harness** (use Anthropic Sonnet 5.5 with medium effort):

```text
/stryker-dotnet
```

It writes `stryker-config.json` at the repository root targeting `CalcRepl.Core.csproj`. Stryker.NET mutates `CalcRepl.Core` using `CalcRepl.UnitTests` only, never `CalcRepl.AcceptanceTests`.

It also writes the Mutation Config `mutation.workflow.json` at the repository root. The Gate in `/pull-work` reads `mutation.workflow.json` to run mutation testing, so you wire no mutation command by hand.

### 2.3 Record the Stack in AGENTS.md (/agents-md)

Before Part 3, start a fresh Conversation in your Harness (Copilot CLI or Claude Code) and run:

```text
/agents-md
```

It creates the repository's own root `AGENTS.md` containing the stack statement below and commits only `AGENTS.md`. `/work-planner` Plan mode reads this `Stack:` line.

```text
Stack: csharp
```

---

## Part 3: Build `calc-repl` End-to-End with the Workflow

Verify your working tree is clean before starting:

```powershell
git status --short
```

*(Should print nothing.)*

### Step 1 — Brainstorm Requirements (`/brain-storm`)

Type in your **Harness** (Copilot CLI or Claude Code) (recommended: use Anthropic Opus 5.5 with medium effort):

```text
/brain-storm I want to build an interactive integer calculator REPL called calc-repl in C# .NET with zero external runtime dependencies. It reads arithmetic expressions from stdin, evaluates binary +, -, *, and / with standard operator precedence (* and / before + and -), uses truncating integer division toward zero (for example, 7 / 2 = 3), reports a clear error on divide-by-zero or invalid expressions and re-prompts without crashing the loop, and exits cleanly on exit, quit, or EOF.
```

**What happens:**

- The skill frames the work (`new`, `small`/`medium`) and walks the decision tree **one question at a time** (`Q1`, `Q2`, …).
- Answer in plain language; say `why?`, `example`, `park`, or `back to Q#` at any time.
- Confirm the readiness check when everything feels settled.

**Outputs created & auto-committed:**

- `.workflow/sessions/context-YYYY-MM-DD-HHmm.md` (`Status: final`)
- `.workflow/language.md` (canonical terms like *Expression*, *Operand*, *Operator*, *Result*)
- Runs `node .github/tools/workflow-check/bin/workflow-check.mjs` automatically and commits `docs(workflow): session calc-repl`.

---

### Step 2 — Write the Black-Box Behavior Spec (`/behavior-spec`)

Start a **fresh Conversation** (with recommended Anthropic Opus 5.5 and medium effort) and type:

```text
/behavior-spec calc-repl
```

**What happens:**

- Runs `node .github/tools/workflow-check/bin/workflow-check.mjs` first.
- Expands every active requirement (`R1`, `R2`, …) into observable REPL rules, failure outcomes (e.g., divide-by-zero prints an error, the prompt returns, and the loop keeps running), and `Given / When / Then` examples.
- Escalates only true user decisions (for example, what a blank line prints or how EOF is reported); records defensible defaults in `Assumptions`.

**Outputs created & auto-committed:**

- `.workflow/specs/calc-repl-spec.md`
- Auto-commits `docs(calc-repl): specify behavior`.

---

### Step 3 — Plan, Lock Tests, Build, Gate, and Review (`/work-planner` → `/pull-work`)

**Black-box REPL testing:** acceptance tests never import `CalcRepl.Core` internals. Each test drives the REPL from the outside by piping multi-line input over `stdin` (or spawning the built `CalcRepl.Cli` executable with redirected `stdin`/`stdout`/`stderr`) and then asserts on `stdout`, `stderr`, and the process exit code. Setup-Card Approval and Phase Review (both in `/work-planner`) follow the same pattern, for example a REPL process-runner helper in `tests/CalcRepl.AcceptanceTests/Support/` that spawns the built `CalcRepl.Cli` executable.

**3a. Plan and approve (/work-planner calc-repl)**

Start a fresh Conversation in your Harness and type:

```text
/work-planner calc-repl
```

1. **Plan Mode (automatic):**
   - Reads the `Stack:` line in `AGENTS.md`, then `repo-scout` surveys `CalcRepl.sln`, `Directory.Build.props`, `src\`, and `tests\`.
   - On the first plan no Mutation Config exists yet, so Plan mode prints `warning: mutation: no Mutation Config at mutation.workflow.json` and asks one question: pick `continue without mutation (default)`. Mutation gating starts at the next Plan mode after `/stryker-dotnet` (Part 2.2) has written `mutation.workflow.json`.
   - Creates `.workflow/plans/calc-repl/plan.md` and `.workflow/plans/calc-repl/phase-01.md`.
   - Sets up the .NET test harness conventions (for example, xUnit `[Fact(DisplayName = "[R1-01] ...")]` with `dotnet test --filter "DisplayName~[R1-01]"` and `dotnet build -c Release && dotnet format --verify-no-changes && dotnet test -c Release` in the phase Gate).
   - Commits `docs(calc-repl): plan P01`.

2. **Setup-Card Approval (if the phase needs a REPL process-runner helper in `tests/CalcRepl.AcceptanceTests/Support/`):**
   - One `Card Check` compares the setup card(s) with the Behavior Spec and the files they edit before you see them.
   - Reply in your **Harness**:

     ```text
     approve all
     ```

3. **Phase Review:**
   - Runs the planning sweeps, then one `Card Check`: the read-only `card-reviewer` compares the Cards with the Behavior Spec and the files they edit. Clear faults are fixed without a question; anything unresolved is shown at this checkpoint.
   - Authors failing black-box acceptance tests in `tests/CalcRepl.AcceptanceTests/` tagged with `[R1-01]`, `[R1-02]`, … that pipe expressions into the built `CalcRepl.Cli` executable (spawned with redirected stdin/stdout/stderr) and assert on its output and exit code (never referencing `CalcRepl.Core` internals).
   - Also authors failing locked unit tests, in a `unit/` folder directly inside an `Oracle` path, for scenarios marked `(unit)`. They call only the functions that the card lists in `Public functions`. Because C# is compiled, the phase then starts with a setup card that creates these functions with bodies that only fail.
   - Presents all cards, tests, `junior`/`senior`/`main` tiers, and any ADR candidates in one checkpoint.
   - Reply in your **Harness**:

     ```text
     approve all
     ```

   - `/work-planner` commits and locks the acceptance tests (`test(calc-repl): lock P01 acceptance tests` + `docs(calc-repl): start P01`). From this point on, the pre-tool hook in [guard-locked-tests.mjs](../core/hooks/scripts/guard-locked-tests.mjs) blocks edits to locked acceptance tests.

It ends by printing `Continue: run /pull-work calc-repl in a fresh Conversation.`

**3b. Build and gate (/pull-work calc-repl)**

Start a fresh Conversation and type:

```text
/pull-work calc-repl
```

1. **Dispatch (automatic):**
   - `main` cards establish core domain types (tokens, parser, evaluator) in `CalcRepl.Core`; `junior` cards implement individual behaviors (in parallel when files don't overlap).
   - Each completed slice is verified and committed (`feat(calc-repl): <slice name>`).

2. **Review & Phase Gate (automatic):**
   - Runs three `code-review` agents in one parallel batch, one per Review Lens, on the Phase's code, and fixes what they confirm.
   - Then runs the phase Gate, in this order:
     1. **Mutation:** runs the add-on named in `mutation.workflow.json`, with at most one fix round (skipped until `/stryker-dotnet` has written it)
     2. **Suite & Style, once:** `dotnet build -c Release && dotnet format --verify-no-changes && dotnet test -c Release` (it names no test path, so `/work-planner` marks it `deferral: off - no test path or glob`). A test that breaks here is repaired in the same run as a `Late Fix`
     3. **Traceability:** verifies every owned scenario ID has a passing tagged test
     4. **Lock check:** `git diff --exit-code <Tests locked> -- tests/CalcRepl.AcceptanceTests`
   - Completes the phase.

It stops with a Phase completion brief.

**3c. Repeat until Next: done**

Whenever `/pull-work` prints `Continue: run /work-planner calc-repl in a fresh Conversation.`, run `/work-planner calc-repl` in a fresh Conversation, and then `/pull-work calc-repl` again. The loop stops when the Plan reaches `Next: done`. If `/pull-work` stops and names an action only you can take (for example, a mutation add-on repair), do it as printed, then resume the loop.

### Step 4 — Verify Your Finished CLI (PowerShell)

Once `Next: done` is reached, pipe a multi-line session into the REPL in PowerShell. Expected output: `14`, `3`, a divide-by-zero error, an invalid-expression error, then a clean exit.

```powershell
# Build in Release configuration
dotnet build -c Release

# Pipe a multi-line session into the REPL (no scratch files needed)
$expressions = @'
2 + 3 * 4
7 / 2
10 / 0
2 + * 3
exit
'@
$expressions | dotnet run --project src\CalcRepl.Cli -c Release
if ($LASTEXITCODE -ne 0) { throw "calc-repl exited with code $LASTEXITCODE" }

# Run the full local verification suite
dotnet format --verify-no-changes
dotnet test -c Release
```

Running `dotnet run --project src\CalcRepl.Cli -c Release` without piped input starts an interactive session: type one expression per line and type `exit` (or `quit`, or press Ctrl+Z then Enter) to leave it.

---

## Part 4: Day-2 Usage (Bugs & New Features)

**Found a bug that violates the spec?** In a fresh Conversation, run:

  ```text
  /work-planner calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5
  ```

  `/work-planner` routes to Defect mode, writes a reproducing acceptance test, and shows it at Phase Review for your `approve all`. Then run `/pull-work calc-repl` in a fresh Conversation: it fixes the defect, runs the Gate, and commits.

- **Want to add new features (unary negatives, parentheses, and `^` exponents)?** Use one combined pass, each step in a fresh Conversation:
  1.
     ```text
     /brain-storm Add unary negative numbers (for example, -5 + 2 = -3), parentheses for grouping (for example, (2 + 3) * 4 = 20), and integer exponents using ^ (for example, 2 ^ 3 = 8), reporting negative exponents like 2 ^ -3 as an unsupported error and re-prompting without crashing.
     ```
  2. `/behavior-spec calc-repl`
  3. `/work-planner calc-repl` *(detects the changed spec, reconciles the Plan into a new phase, and runs Phase Review)*
  4. `/pull-work calc-repl` *(builds and gates the new phase; follow the Step 3 repeat rule until `Next: done`)*

  > **Note:** You can alternatively split these three features into separate smaller passes (one brain-storm → `/behavior-spec calc-repl` → `/work-planner calc-repl` → `/pull-work calc-repl` cycle per feature) if you want smaller reviews.

---

## Quick Reference: What You Type Where

| Stage | Where | Command |
| --- | --- | --- |
| Solution + workflow copy | PowerShell | Commands in Part 1 (`git init`, `dotnet new`, `Copy-Item`, initial `git commit`) |
| Code style & analyzers | Harness | `/dotnet-editorconfig baseline` → `/conventional-commit ...` |
| Stack statement | Harness | `/agents-md` |
| Mutation testing | Harness *(once unit tests exist)* | `/<stryker add-on>` |
| Requirements | Harness *(fresh Conversation)* | `/brain-storm <idea>` |
| Behavior spec | Harness *(fresh Conversation)* | `/behavior-spec calc-repl` |
| Plan + Checkpoints | Harness *(fresh Conversation)* | `/work-planner calc-repl` (reply `approve all` at Setup-Card Approval and Phase Review) |
| Build + Gate | Harness *(fresh Conversation)* | `/pull-work calc-repl` (repeat with `/work-planner calc-repl` until `Next: done`) |
| Report a bug | Harness *(fresh Conversation)* | `/work-planner calc-repl bug: <description>` |

<!-- tracked-doc: workflow-core -->
