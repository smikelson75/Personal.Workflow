# Node.js JavaScript Workflow Walkthrough

This guide walks through setting up a brand-new Node.js JavaScript repository with the Personal Workflow, configuring the Node.js Language Add-ons, and building a small CLI application from initial idea to finished, verified code.

---

## Simple CLI Ideas to Practice the Workflow

Each of these uses zero external runtime dependencies, has clear black-box CLI behavior for Vitest acceptance tests, and has pure logic modules that make StrykerJS mutation testing meaningful:

1. **`calc-repl`** *(used throughout this walkthrough)* — Interactive integer calculator REPL that reads expressions from stdin, evaluates `+`, `-`, `*`, and `/` with standard precedence (truncating integer division), and recovers from divide-by-zero and invalid input. Great for practicing black-box REPL testing, precedence and parser unit tests, and error-recovery behavior.
2. **`env-check`** — Validates a `.env` file against a `.env.example` template (reports missing keys, empty values, and optionally extra undocumented keys; supports `--strict` and `--json`; returns distinct exit codes). Great for practicing validation rules, exit codes, and pure parser/validator unit tests.
3. **`csv-stats`** — Reads a CSV file and prints row count plus `min`, `max`, and `avg` for a chosen numeric column (`--column`, `--delimiter`, `--json`). Great for seeing StrykerJS catch boundary-condition bugs (`<` vs `<=`, empty rows, non-numeric cells).
4. **`todo-cli`** — Local JSON-backed task list (`add`, `list`, `done`, `remove`, `--file`). Great for practicing multi-phase planning and corrupted-file error handling.
5. **`slug-rename`** — Batch-renames files in a folder to lowercase kebab-case (`--dry-run` default, `--apply` to rename, refuses on filename collisions). Great for practicing destructive-action escalations in [behavior-spec](../core/skills/behavior-spec/SKILL.md) and the `Trust, OS & Resource Safety` Review Lens that `/pull-work` runs on every code Phase.

---

## Part 1: Set Up the New Repository (PowerShell)

Run these commands in **PowerShell** to create `C:\Projects\calc-repl`, initialize Git and Node.js (ESM + LTS), and copy the Workflow Core plus the Node.js JavaScript Language Add-ons.

### 1.1 Verify prerequisites (Node.js LTS 22.12+ or 24, and Git)

```powershell
node -v
git --version
```

> **Note:** Use an active Node.js LTS release (`22.12+` or `24`). Odd-numbered releases (`23`, `25`) fall outside Vitest's supported engines.

### 1.2 Create the project and initialize Git + `package.json`

```powershell
New-Item -ItemType Directory -Path C:\Projects\calc-repl | Out-Null
Set-Location C:\Projects\calc-repl

git init -b main
npm init -y
npm pkg set name="calc-repl" version="0.1.0" type="module" engines.node=">=22.12.0" bin.calc-repl="bin/calc-repl.js"
"22" | Set-Content -Path .nvmrc -NoNewline
```

### 1.3 Copy the Workflow Core and Node.js Language Add-ons

This copies the portable Workflow Core (`core/agents`, `core/hooks`, `core/skills`, `core/tools/workflow-check`, `core/user-interaction.md`, and `core/claude-settings.json`) and only this stack's own Language Add-on skill folders from `language-addons\node-javascript\` ([eslint-javascript](../language-addons/node-javascript/eslint-javascript/SKILL.md), [vitest-javascript](../language-addons/node-javascript/vitest-javascript/SKILL.md), [stryker-javascript](../language-addons/node-javascript/stryker-javascript/SKILL.md)).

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
Copy-Item -Recurse "$workflowSrc\language-addons\node-javascript\eslint-javascript"  ".github\skills\eslint-javascript"
Copy-Item -Recurse "$workflowSrc\language-addons\node-javascript\vitest-javascript"  ".github\skills\vitest-javascript"
Copy-Item -Recurse "$workflowSrc\language-addons\node-javascript\stryker-javascript" ".github\skills\stryker-javascript"
```

### 1.4 Add `.gitignore` and make the initial commit

`/pull-work` enforces a clean Git working tree before every run, so commit the initial scaffold first:

```powershell
@'
node_modules/
dist/
coverage/
reports/
.stryker-tmp/
'@ | Set-Content -Path .gitignore

git add .
git commit -m "chore: initialize calc-repl repository with personal workflow"
git status --short
```

### 1.5 Open the new repository in VS Code

```powershell
code C:\Projects\calc-repl
```

---

## Part 2: Configure the Node.js Language Add-ons (Harness)

Start your Harness (Copilot CLI or Claude Code) in `C:\Projects\calc-repl`. Configure the three Node.js Language Add-ons in order: **ESLint + Prettier** → **Vitest** → **StrykerJS**.

### 2.1 Configure ESLint + Prettier

Type in your **Harness** (use Anthropic Sonnet 5.5 with medium effort):

```text
/eslint-javascript baseline
```

The skill will ask you to confirm 3 inputs:

1. Runtime environments → answer: `Node only`
2. Prettier defaults → answer: `keep defaults`
3. Enforcement level → answer: `all errors now`

It installs `eslint`, `@eslint/js`, `globals`, `prettier`, and `eslint-config-prettier`, writes `eslint.config.js`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, and `.gitattributes`, adds `lint`, `lint:fix`, `format`, and `format:check` scripts to `package.json`, runs `npm run lint` and `npm run format:check`, and verifies enforcement with a smoke test.

Commit the style setup cleanly in your **Harness**:

```text
/conventional-commit add eslint and prettier baseline
```

*(Approve the proposed commit message when prompted.)*

### 2.2 Configure Vitest

Type in your **Harness** (use Anthropic Sonnet 5.5 with medium effort):

```text
/vitest-javascript setup
```

The skill installs `vitest`, creates `vitest.config.js` and `vitest.unit.config.js`, adds `"test": "vitest run"` and `"test:unit": "vitest run --config vitest.unit.config.js"` to `package.json`, and verifies the `tests/unit` and `tests/acceptance` layout.

Commit the harness setup in your **Harness**:

```text
/conventional-commit add vitest test harness configuration
```

### 2.3 Configure StrykerJS (Mutation Testing)

Per [stryker-javascript/SKILL.md](../language-addons/node-javascript/stryker-javascript/SKILL.md), **wait to run `/stryker-javascript` until at least one unit test exists** (during or right after Phase 1 setup). Running it before any unit tests exist will stop with *"no unit tests"*.

Once your first unit test exists, run in your **Harness** (use Anthropic Sonnet 5.5 with medium effort):

```text
/stryker-javascript
```

It installs `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` and creates `stryker.config.json` pointing `vitest.configFile` at `vitest.unit.config.js`. It also writes the Mutation Config `mutation.workflow.json` at the repository root. The Gate in `/pull-work` reads `mutation.workflow.json` to run mutation testing, so you wire no mutation command by hand.

### 2.4 Record the Stack in AGENTS.md (/agents-md)

Before Part 3, start a fresh Conversation in your Harness (Copilot CLI or Claude Code) and run:

```text
/agents-md
```

It creates the repository's own root `AGENTS.md` containing the stack statement below and commits only `AGENTS.md`. `/work-planner` Plan mode reads this `Stack:` line.

```text
Stack: node-javascript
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
/brain-storm I want to build an interactive integer calculator REPL called calc-repl in Node.js with zero external runtime dependencies. It reads arithmetic expressions from stdin, evaluates binary +, -, *, and / with standard operator precedence (* and / before + and -), uses truncating integer division toward zero (for example, 7 / 2 = 3), reports a clear error on divide-by-zero or invalid expressions and re-prompts without crashing the loop, and exits cleanly on exit, quit, or EOF.
```

**What happens:**

- The skill frames the work (`new`, `small`/`medium`) and walks the decision tree **one question at a time** (`Q1`, `Q2`, …).
- You can answer in plain English, or say `why?`, `example`, `park`, or `back to Q#` at any time.
- Implementation details (libraries, internal file layout) stay out of brainstorming; behavioral details (exact CLI flags, exact exit codes) are marked `deferred-to-spec`.
- When the readiness check looks right, confirm it.

**Outputs created & auto-committed:**

- `.workflow/sessions/context-YYYY-MM-DD-HHmm.md` (`Status: final`)
- `.workflow/language.md` (canonical domain terms)
- Runs `node .github/tools/workflow-check/bin/workflow-check.mjs` automatically and commits `docs(workflow): session calc-repl`.

---

### Step 2 — Write the Black-Box Behavior Spec (`/behavior-spec`)

Start a **fresh Conversation** (with recommended Anthropic Opus 5.5 and medium effort) and type:

```text
/behavior-spec calc-repl
```

**What happens:**

- Runs `node .github/tools/workflow-check/bin/workflow-check.mjs` first to verify the session and glossary.
- Expands every settled requirement (`R1`, `R2`, …) into observable rules, failure outcomes, exact CLI output/exit codes, and `Given / When / Then` examples.
- Decides experience-based defaults itself (listing them under `Assumptions`) and **only asks you** about true escalations (contradictions, destructive/security behavior, ungrounded UX forks, or uncalibrated thresholds).
- Places internal design choices under `Left To Planning`.

**Outputs created & auto-committed:**

- `.workflow/specs/calc-repl-spec.md`
- Auto-commits `docs(calc-repl): specify behavior`.

---

### Step 3 — Plan, Lock Tests, Build, Gate, and Review (`/work-planner` → `/pull-work`)

**Black-box REPL testing:** the acceptance tests treat `calc-repl` as a black box. Each test runs the REPL with multi-line input piped over `stdin` (or by spawning `node bin/calc-repl.js` with redirected `stdin`, `stdout`, and `stderr`) and asserts only on what comes out of `stdout`, `stderr`, and the exit code. Setup-Card Approval and Phase Review (both in `/work-planner`) follow the same pattern, for example a `tests/support/repl.js` helper that spawns `node bin/calc-repl.js`.

**3a. Plan and approve (/work-planner calc-repl)**

Start a fresh Conversation in your Harness and type:

```text
/work-planner calc-repl
```

1. **Plan Mode (automatic):**
   - Reads the `Stack:` line in `AGENTS.md`, then dispatches `repo-scout` to inspect your repo (`package.json`, Vitest config, ESLint config).
   - On the first plan no Mutation Config exists yet, so Plan mode prints `warning: mutation: no Mutation Config at mutation.workflow.json` and asks one question: pick `continue without mutation (default)`. Mutation gating starts at the next Plan mode after `/stryker-javascript` (Part 2.3) has written `mutation.workflow.json`.
   - Creates `.workflow/plans/calc-repl/plan.md` and `.workflow/plans/calc-repl/phase-01.md` with a Phase that works end to end, cut into Cards by module (`S01`, `S02`, …).
   - Commits `docs(calc-repl): plan P01`.

2. **Setup-Card Approval (if the phase needs harness setup, e.g., `tests/support/cli.js`):**
   - One `Card Check` compares the setup card(s) with the Behavior Spec and the files they edit before you see them.
   - Shows the setup card(s) and any ADR candidates in one bundled question.
   - Reply in your **Harness**:

     ```text
     approve all
     ```

     *(Or name a specific card ID like `S01` to discuss or adjust it first.)*

3. **Phase Review:**
   - Runs the planning sweeps, then one `Card Check`: the read-only `card-reviewer` compares the Cards with the Behavior Spec and the files they edit. Clear faults are fixed without a question; anything unresolved is shown at this checkpoint.
   - Authors failing black-box acceptance tests (`tests/acceptance/p01-s02.test.js`, etc.) with `[R1-01]` scenario tags—leaving them uncommitted so you can inspect the diff.
   - Also authors failing locked unit tests, in a `unit/` folder directly inside an `Oracle` path, for scenarios marked `(unit)`. They call only the functions that the card lists in `Public functions`.
   - Presents all cards, tests, `junior`/`senior`/`main` tiers, and any ADR candidates in one bundled checkpoint.
   - Reply in your **Harness**:

     ```text
     approve all
     ```

   - `/work-planner` commits and **locks** the acceptance tests (`test(calc-repl): lock P01 acceptance tests` + `docs(calc-repl): start P01`). From this point on, the pre-tool hook in [guard-locked-tests.mjs](../core/hooks/scripts/guard-locked-tests.mjs) blocks any agent from editing locked acceptance tests.

It ends by printing `Continue: run /pull-work calc-repl in a fresh Conversation.`

**3b. Build and gate (/pull-work calc-repl)**

Start a fresh Conversation and type:

```text
/pull-work calc-repl
```

1. **Dispatch (automatic, no prompts unless blocked):**
   - `main` cards (e.g., core parser/module structure) are built in the main session.
   - `junior` cards (independent slices following an established pattern) are dispatched to the `junior-engineer` subagent—in parallel when their `Files` don't overlap.
   - After each card passes its `Done when` command, `/pull-work` runs [fixture-leak.mjs](../core/skills/pull-work/scripts/fixture-leak.mjs) on `junior` and `senior` cards and commits the slice (`feat(calc-repl): <slice name>`).

2. **Review & Phase Gate (automatic):**
   - Runs three `code-review` agents in one parallel batch, one per Review Lens (`Contract & Edge Cases`, `Trust, OS & Resource Safety`, `Cross-File & Sibling Consistency`), on the Phase's code, and fixes what they confirm.
   - Then runs the 4 gate steps, in this order:
     1. **Mutation:** runs the add-on named in `mutation.workflow.json`, with at most one fix round (skipped until `/stryker-javascript` has written it)
     2. **Suite, once:** `npm run lint && npm run format:check && npx vitest run tests/`, with Vitest set to report TAP (the line names its test path, so it passes the suite line check in `/work-planner`). A test that breaks here is repaired in the same run as a `Late Fix`
     3. **Traceability:** `node .github/skills/pull-work/scripts/gate-suites.mjs trace calc-repl P01`, which reads the saved suite results and starts no test
     4. **Lock check:** `git diff --exit-code <Tests locked> -- tests/acceptance`
   - Marks Phase 1 `completed`.

It stops with a Phase completion brief.

**3c. Repeat until Next: done**

Whenever `/pull-work` prints `Continue: run /work-planner calc-repl in a fresh Conversation.`, run `/work-planner calc-repl` in a fresh Conversation, and then `/pull-work calc-repl` again. The loop stops when the Plan reaches `Next: done`. If `/pull-work` stops and names an action only you can take (for example, a mutation add-on repair), do it as printed, then resume the loop.

### Step 4 — Verify Your Finished CLI (PowerShell)

Once `Next: done` is reached, test the REPL directly in PowerShell. Pipe a multi-line here-string into `node bin\calc-repl.js`:

```powershell
@'
2 + 3 * 4
7 / 2
10 / 0
2 + * 3
exit
'@ | node bin\calc-repl.js
Write-Host "Exit code: $LASTEXITCODE"

# Run the full local verification suite
npm run lint
npm run format:check
npx vitest run
npm run test:unit
```

Expected output: `14`, `3`, a divide-by-zero error, an invalid-expression error (the REPL re-prompts after each error without crashing), then a clean exit with code `0`.

> **Note:** Running `node bin\calc-repl.js` without piped input starts an interactive session that waits for you to type expressions. Type `exit` or `quit` (or press Ctrl+Z then Enter) to leave it.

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
| Repo + workflow copy | PowerShell | Commands in Part 1 (`git init`, `npm init`, `Copy-Item`, initial `git commit`) |
| Linting & formatting | Harness | `/eslint-javascript baseline` → `/conventional-commit ...` |
| Test harness | Harness | `/vitest-javascript setup` → `/conventional-commit ...` |
| Stack statement | Harness | `/agents-md` |
| Mutation testing | Harness *(once unit tests exist)* | `/<stryker add-on>` |
| Requirements | Harness *(fresh Conversation)* | `/brain-storm <idea>` |
| Behavior spec | Harness *(fresh Conversation)* | `/behavior-spec calc-repl` |
| Plan + Checkpoints | Harness *(fresh Conversation)* | `/work-planner calc-repl` (reply `approve all` at Setup-Card Approval and Phase Review) |
| Build + Gate | Harness *(fresh Conversation)* | `/pull-work calc-repl` (repeat with `/work-planner calc-repl` until `Next: done`) |
| Report a bug | Harness *(fresh Conversation)* | `/work-planner calc-repl bug: <description>` |

<!-- tracked-doc: workflow-core -->
