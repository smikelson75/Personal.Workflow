# Node.js TypeScript Workflow Walkthrough

This guide walks through setting up a brand-new Node.js TypeScript repository with the Personal Workflow, configuring the TypeScript Language Add-ons (`eslint-typescript`, `vitest-typescript`, `stryker-typescript`), and building a small CLI application from initial idea to finished, verified code.

---

## Simple CLI Ideas to Practice the Workflow

Each of these uses zero external runtime dependencies, has clear black-box CLI behavior for Vitest acceptance tests against `dist/`, and has pure logic modules that make strict TypeScript + StrykerJS mutation testing meaningful:

1. **`calc-repl`** *(used throughout this walkthrough)* — Interactive integer calculator REPL that reads arithmetic expressions from stdin, applies `+`, `-`, `*`, and `/` with standard precedence, uses truncating integer division, re-prompts after errors, and exits cleanly on `exit`, `quit`, or EOF. Great for seeing strict TypeScript types and StrykerJS catch boundary-condition bugs (precedence, division toward zero, divide-by-zero).
2. **`env-check`** — Validates a `.env` file against a `.env.example` template (missing keys, empty values, extra keys, `--strict`, `--json`, distinct exit codes).
3. **`csv-stats`** — Reads a CSV file and prints row count plus `min`, `max`, and `avg` for a chosen numeric column (`--column`, `--delimiter`, `--json`). Good for boundary-condition practice (`<` vs `<=`, empty rows, non-numeric cells).
4. **`todo-cli`** — Local JSON-backed task list (`add`, `list`, `done`, `remove`, `--file`).
5. **`slug-rename`** — Batch-renames files in a folder to lowercase kebab-case (`--dry-run` default, `--apply` to rename, refuses on collisions).

---

## Part 1: Set Up the New Repository (PowerShell)

Run these commands in **PowerShell** to create `C:\Projects\calc-repl`, initialize Git and Node.js (ESM + LTS), and copy the Workflow Core plus the Node.js TypeScript Language Add-ons.

### 1.1 Verify prerequisites (Node.js LTS 22.12+ or 24, and Git)

```powershell
node -v
git --version
```

> **Note:** Use an active Node.js LTS release (`22.12+` or `24`). Odd-numbered releases (`23`, `25`) fall outside Vitest's supported engines.

### 1.2 Create the project and initialize Git + `package.json`

Acceptance tests in TypeScript drive the **built** output in `dist/`, so `bin` points to `dist/cli.js`:

```powershell
New-Item -ItemType Directory -Path C:\Projects\calc-repl | Out-Null
Set-Location C:\Projects\calc-repl

git init -b main
npm init -y
npm pkg set name="calc-repl" version="0.1.0" type="module" engines.node=">=22.12.0" bin.calc-repl="dist/cli.js"
npm install --save-dev typescript@~6.0.3
"22" | Set-Content -Path .nvmrc -NoNewline
```

### 1.3 Copy the Workflow Core and TypeScript Language Add-ons

This copies the portable Workflow Core (`core/agents`, `core/hooks`, `core/skills`, `core/tools/workflow-check`, `core/user-interaction.md`, and `core/claude-settings.json`) and only this stack's own Language Add-on skill folders from `language-addons\node-typescript\` ([eslint-typescript](../language-addons/node-typescript/eslint-typescript/SKILL.md), [vitest-typescript](../language-addons/node-typescript/vitest-typescript/SKILL.md), [stryker-typescript](../language-addons/node-typescript/stryker-typescript/SKILL.md)).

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
Copy-Item -Recurse "$workflowSrc\language-addons\node-typescript\eslint-typescript"  ".github\skills\eslint-typescript"
Copy-Item -Recurse "$workflowSrc\language-addons\node-typescript\vitest-typescript"  ".github\skills\vitest-typescript"
Copy-Item -Recurse "$workflowSrc\language-addons\node-typescript\stryker-typescript" ".github\skills\stryker-typescript"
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
git commit -m "chore(calc-repl): initialize calc-repl repository with personal workflow"
git status --short
```

### 1.5 Open the new repository in VS Code

```powershell
code C:\Projects\calc-repl
```

---

## Part 2: Configure the TypeScript Language Add-ons (Harness)

Start your Harness (Copilot CLI or Claude Code) in `C:\Projects\calc-repl`. Configure the skills in order: **TypeScript + ESLint + Prettier** → **Vitest** → **StrykerJS**.

### 2.1 Configure TypeScript + typescript-eslint + Prettier

Run `eslint-typescript` **first** because `vitest-typescript` expects `tsconfig.json` and `tsconfig.build.json` to exist already.

Type in your **Harness**:

```text
/eslint-typescript baseline
```

The skill will ask you to confirm 3 inputs:

1. Node LTS line (sets `@types/node`) → answer: `Node 22` *(or `Node 24`, matching your `node -v`)*
2. Prettier defaults → answer: `keep defaults`
3. Enforcement level → answer: `all errors now`

It pins `typescript` to `~6.0.3` (required so typed linting and the Stryker TypeScript checker have the classic compiler API), installs `eslint`, `@eslint/js`, `typescript-eslint`, `prettier`, `eslint-config-prettier`, `globals`, and `@types/node`, writes `tsconfig.json`, `tsconfig.build.json`, `eslint.config.js`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, and `.gitattributes`, adds `typecheck`, `build`, `lint`, `lint:fix`, `format`, and `format:check` scripts to `package.json`, and verifies enforcement with a floating-promise smoke test.

Commit the setup cleanly in your **Harness**:

```text
/conventional-commit add typescript, eslint, and prettier baseline
```

*(Approve the proposed commit message when prompted.)*

### 2.2 Configure Vitest

Type in your **Harness**:

```text
/vitest-typescript setup
```

The skill installs `vitest`, creates `vitest.config.ts` and `vitest.unit.config.ts`, adds `"test": "vitest run"` and `"test:unit": "vitest run --config vitest.unit.config.ts"` to `package.json`, and verifies that `npm run typecheck`, `npx vitest run`, and `npm run test:unit` all pass.

> **Important:** Vitest strips types without type-checking them. That is why `vitest-typescript` puts `npm run typecheck && npm run build` in front of `npx vitest run` in the phase `Gate` suite line (the `Harness` `run` line has to be one step, so `/work-planner` keeps only `npx vitest run` there), and why relative imports inside `.ts` files use the `.js` extension (`import { evaluate } from "../src/evaluate.js";`) required by `"module": "nodenext"`.

Commit the harness setup in your **Harness**:

```text
/conventional-commit add vitest typescript test harness
```

### 2.3 Configure StrykerJS with the TypeScript Checker

Per [stryker-typescript/SKILL.md](../language-addons/node-typescript/stryker-typescript/SKILL.md), **wait to run `/stryker-typescript` until at least one unit test exists** (during or right after Phase 1 setup).

Once your first unit test exists and `npm run typecheck` passes, run in your **Harness**:

```text
/stryker-typescript
```

It installs `@stryker-mutator/core`, `@stryker-mutator/vitest-runner`, and `@stryker-mutator/typescript-checker`, and creates `stryker.config.json` with `"checkers": ["typescript"]`, `"tsconfigFile": "tsconfig.json"`, and `"vitest": { "configFile": "vitest.unit.config.ts" }`. It also writes the Mutation Config `mutation.workflow.json` at the repository root. The Gate in `/pull-work` reads `mutation.workflow.json` to run mutation testing, so you wire no mutation command by hand.

### 2.4 Record the Stack in AGENTS.md (/agents-md)

Before Part 3, start a fresh Conversation in your Harness (Copilot CLI or Claude Code) and run:

```text
/agents-md
```

It creates the repository's own root `AGENTS.md` containing the stack statement below and commits only `AGENTS.md`. `/work-planner` Plan mode reads this `Stack:` line.

```text
Stack: node-typescript
```

---

## Part 3: Build `calc-repl` End-to-End with the Workflow

Verify your working tree is clean before starting:

```powershell
git status --short
```

*(Should print nothing.)*

### Step 1 — Brainstorm Requirements (`/brain-storm`)

Type in your **Harness** (Copilot CLI or Claude Code):

```text
/brain-storm I want to build an interactive integer calculator REPL called calc-repl in Node.js TypeScript with zero external runtime dependencies. It reads arithmetic expressions from stdin, evaluates binary +, -, *, and / with standard operator precedence (* and / before + and -), uses truncating integer division toward zero (for example, 7 / 2 = 3), reports a clear error on divide-by-zero or invalid expressions and re-prompts without crashing the loop, and exits cleanly on exit, quit, or EOF.
```

**What happens:**

- The skill frames the work (`new`, `small`/`medium`) and walks the decision tree **one question at a time** (`Q1`, `Q2`, …).
- Answer in plain language; say `why?`, `example`, `park`, or `back to Q#` whenever you want to pause or revisit a choice.
- Confirm the readiness check when everything looks settled.

**Outputs created & auto-committed:**

- `.workflow/sessions/context-YYYY-MM-DD-HHmm.md` (`Status: final`)
- `.workflow/language.md`
- Runs `node .github/tools/workflow-check/bin/workflow-check.mjs` automatically and commits `docs(workflow): session calc-repl`.

---

### Step 2 — Write the Black-Box Behavior Spec (`/behavior-spec`)

Start a **fresh Conversation** and type:

```text
/behavior-spec calc-repl
```

**What happens:**

- Runs `node .github/tools/workflow-check/bin/workflow-check.mjs` first.
- Expands every active requirement (`R1`, `R2`, …) into observable CLI rules, failure outcomes, exact exit codes, and `Given / When / Then` examples.
- Records experience-based defaults in `Assumptions`, escalates only true user decisions, and leaves internal architecture/types in `Left To Planning`.

**Outputs created & auto-committed:**

- `.workflow/specs/calc-repl-spec.md`
- Auto-commits `docs(calc-repl): specify behavior`.

---

### Step 3 — Plan, Lock Tests, Build, Gate, and Review (`/work-planner` → `/pull-work`)

**Black-box REPL testing:** acceptance tests treat `calc-repl` as a black box. They either pipe multi-line input over `stdin` (for example, `2 + 3 * 4` followed by `exit`) into `node dist/cli.js`, or spawn `node dist/cli.js` with redirected `stdin`, `stdout`, and `stderr` and assert on the captured output and exit code. Tests never import `src/`, so the same scenarios hold regardless of internal structure. Setup-Card Approval and Phase Review (both in `/work-planner`) follow the same pattern, for example a `tests/support/repl.ts` helper that spawns `node dist/cli.js`.

**3a. Plan and approve (/work-planner calc-repl)**

Start a fresh Conversation in your Harness and type:

```text
/work-planner calc-repl
```

1. **Plan Mode (automatic):**
   - Reads the `Stack:` line in `AGENTS.md`, then `repo-scout` inspects `package.json`, `tsconfig.json`, `tsconfig.build.json`, `vitest.config.ts`, and `eslint.config.js`.
   - On the first plan no Mutation Config exists yet, so Plan mode prints `warning: mutation: no Mutation Config at mutation.workflow.json` and asks one question: pick `continue without mutation (default)`. Mutation gating starts at the next Plan mode after `/stryker-typescript` (Part 2.3) has written `mutation.workflow.json`.
   - Creates `.workflow/plans/calc-repl/plan.md` and `.workflow/plans/calc-repl/phase-01.md`.
   - Commits `docs(calc-repl): plan P01`.

2. **Setup-Card Approval (if the phase needs harness setup, e.g., `tests/support/cli.ts` spawning `dist/cli.js`):**
   - One `Card Check` compares the setup card(s) with the Behavior Spec and the files they edit before you see them.
   - Reply in your **Harness**:

     ```text
     approve all
     ```

3. **Phase Review:**
   - Runs the planning sweeps, then one `Card Check`: the read-only `card-reviewer` compares the Cards with the Behavior Spec and the files they edit. Clear faults are fixed without a question; anything unresolved is shown at this checkpoint.
   - Authors failing acceptance tests (`tests/acceptance/p01-s02.test.ts`, etc.) with `[R1-01]` scenario tags that spawn `node dist/cli.js` (never importing `src/`).
   - Also authors failing locked unit tests, in a `unit/` folder directly inside an `Oracle` path, for scenarios marked `(unit)`. They call only the functions that the card lists in `Public functions`.
   - Presents cards, tests, `junior`/`senior`/`main` tiers, and any ADR candidates in one checkpoint.
   - Reply in your **Harness**:

     ```text
     approve all
     ```

   - `/work-planner` commits and locks the acceptance tests (`test(calc-repl): lock P01 acceptance tests` + `docs(calc-repl): start P01`). The pre-tool hook in [guard-locked-tests.mjs](../core/hooks/scripts/guard-locked-tests.mjs) now blocks edits to locked acceptance tests.

It ends by printing `Continue: run /pull-work calc-repl in a fresh Conversation.`

**3b. Build and gate (/pull-work calc-repl)**

Start a fresh Conversation and type:

```text
/pull-work calc-repl
```

1. **Dispatch (automatic):**
   - `main` cards build core structure/types in the main session; `junior` cards run in parallel on the `junior-engineer` subagent.
   - Each slice runs only its own tests, for example `npm run typecheck && npm run lint && npm run format:check && npm run build && npx vitest run -t "\[(...)\]" tests/acceptance/p01-s02.test.ts`, runs [fixture-leak.mjs](../core/skills/pull-work/scripts/fixture-leak.mjs) on `junior` and `senior` cards, and commits (`feat(calc-repl): <slice name>`).

2. **Review & Phase Gate (automatic):**
   - Runs three `code-review` agents in one parallel batch, one per Review Lens, on the Phase's code, and fixes what they confirm.
   - Then runs the 4 gate steps, in this order:
     1. **Mutation:** runs the add-on named in `mutation.workflow.json`, with at most one fix round (skipped until `/stryker-typescript` has written it) *(note: `TypeRejected` mutants are reported as a sign of strong types, not failures)*
     2. **Suite, once:** `npm run typecheck && npm run lint && npm run format:check && npm run build && npx vitest run tests/`, with Vitest set to report TAP (the line names its test path, so it passes the suite line check in `/work-planner`). A test that breaks here is repaired in the same run as a `Late Fix`
     3. **Traceability:** `node .github/skills/pull-work/scripts/gate-suites.mjs trace calc-repl P01`, which reads the saved suite results and starts no test
     4. **Lock check:** `git diff --exit-code <Tests locked> -- tests/acceptance`
   - Completes the phase.

It stops with a Phase completion brief.

**3c. Repeat until Next: done**

Whenever `/pull-work` prints `Continue: run /work-planner calc-repl in a fresh Conversation.`, run `/work-planner calc-repl` in a fresh Conversation, and then `/pull-work calc-repl` again. The loop stops when the Plan reaches `Next: done`. If `/pull-work` stops and names an action only you can take (for example, a mutation add-on repair), do it as printed, then resume the loop.

### Step 4 — Verify Your Finished CLI (PowerShell)

Once `Next: done` is reached, build and run the REPL directly in PowerShell:

```powershell
# Build dist/
npm run build

# Pipe a multi-line session into the built REPL
@"
2 + 3 * 4
7 / 2
10 / 0
2 + * 3
exit
"@ | node dist\cli.js
Write-Host "Exit code: $LASTEXITCODE"

# Run the full local verification suite
npm run typecheck
npm run lint
npm run format:check
npm run build
npx vitest run
npm run test:unit
```

The piped session should print `14` for `2 + 3 * 4`, `3` for `7 / 2`, a clear error for `10 / 0` and for `2 + * 3` (the REPL re-prompts after each error without crashing), and exit cleanly on `exit`, so `$LASTEXITCODE` should be `0`.

Running `node dist\cli.js` without piped input starts an interactive session: type one expression per line, and type `exit` (or `quit`, or press `Ctrl+Z` then `Enter` for end-of-input) to leave.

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
| TypeScript + ESLint + Prettier | Harness | `/eslint-typescript baseline` → `/conventional-commit ...` |
| Test harness | Harness | `/vitest-typescript setup` → `/conventional-commit ...` |
| Stack statement | Harness | `/agents-md` |
| Mutation testing | Harness *(once unit tests exist)* | `/<stryker add-on>` |
| Requirements | Harness *(fresh Conversation)* | `/brain-storm <idea>` |
| Behavior spec | Harness *(fresh Conversation)* | `/behavior-spec calc-repl` |
| Plan + Checkpoints | Harness *(fresh Conversation)* | `/work-planner calc-repl` (reply `approve all` at Setup-Card Approval and Phase Review) |
| Build + Gate | Harness *(fresh Conversation)* | `/pull-work calc-repl` (repeat with `/work-planner calc-repl` until `Next: done`) |
| Report a bug | Harness *(fresh Conversation)* | `/work-planner calc-repl bug: <description>` |

<!-- tracked-doc: workflow-core -->
