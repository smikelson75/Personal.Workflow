# Behavior Spec - Calc REPL Walkthroughs

## Sources
- Sessions: `context-2026-11-21-1750.md` (builds on `context-2026-11-21-1442.md`)
- Language: `.workflow/language.md`
- Companion specs (current Workflow Core truth for R28): [workflow-core-spec.md](workflow-core-spec.md), [home-repo-workflow-spec.md](home-repo-workflow-spec.md), [glossary-alignment-spec.md](glossary-alignment-spec.md)

## Target Outcome
- once v1 is done, all three stack walkthroughs (`docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, and `docs/walkthrough-csharp.md`) guide a Developer from repository setup through v1 build, interactive REPL verification, and Day-2 bug and feature evolution on one shared zero-dependency integer calculator REPL (`calc-repl`), with copy-pasteable PowerShell commands, preserved stack conventions, the current brain-storm -> behavior-spec -> `/work-planner` -> `/pull-work` flow, and no stale references to prior featured apps.

## Requirements

### R24 - All three walkthroughs feature `calc-repl` end-to-end
- Rules:
  - Applies to `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, and `docs/walkthrough-csharp.md`.
  - Each walkthrough's practice-ideas section lists five ideas in order: `#1` is `calc-repl` (marked as used throughout the walkthrough), followed by `env-check`, `csv-stats`, `todo-cli`, and `slug-rename` as alternates `#2`–`#5`.
  - Parts 1–4 in every walkthrough reference `calc-repl` consistently across directory paths (`C:\Projects\calc-repl`), package/solution/project identifiers, runnable commands, workflow artifact paths (`.workflow/specs/calc-repl-spec.md`, `.workflow/plans/calc-repl/`), and commit message examples:
    - `docs/walkthrough-node.md`: `package.json` `name="calc-repl"`, `bin.calc-repl="bin/calc-repl.js"`, and `node bin\calc-repl.js`.
    - `docs/walkthrough-typescript.md`: `package.json` `name="calc-repl"`, `bin.calc-repl="dist/cli.js"`, and `node dist\cli.js`.
    - `docs/walkthrough-csharp.md`: solution `CalcRepl`, projects `CalcRepl.Core`, `CalcRepl.Cli`, `CalcRepl.UnitTests`, and `CalcRepl.AcceptanceTests`, paths `src\CalcRepl.Core`, `src\CalcRepl.Cli`, `tests\CalcRepl.UnitTests`, and `tests\CalcRepl.AcceptanceTests`, and `dotnet run --project src\CalcRepl.Cli -c Release`.
  - Parts 1–4 and the Quick Reference contain no stale references to prior featured apps (`env-check`, `csv-stats`, `todo-cli`, `TodoCli`, `.env.example`, `sample.csv`, `todo-demo.json`); the four alternate app names appear only in the practice-ideas section.
- Failure:
  - any walkthrough missing `calc-repl` as `#1`, omitting any of the four alternate ideas, or retaining a prior featured app name, path, or sample filename in Parts 1–4 or Quick Reference -> rejected as spec mismatch.
- Examples:
  - Given `docs/walkthrough-csharp.md`, when Parts 1–4 are inspected, then `CalcRepl.Core`, `CalcRepl.Cli`, `CalcRepl.UnitTests`, and `CalcRepl.AcceptanceTests` appear and `todo-cli` / `TodoCli` appear nowhere outside the practice-ideas list.
  - Given `docs/walkthrough-node.md`, when Parts 1–4 and Quick Reference are searched for `env-check` or `.env.example`, then zero matches exist (failure if any match appears).

### R25 - Step 1 brain-storm prompt specifies v1 `calc-repl` behavior
- Rules:
  - In all three walkthroughs, Part 3 Step 1 provides a `/brain-storm` starter prompt for `calc-repl` using one shared behavioral specification that differs only by stack label (`Node.js`, `Node.js TypeScript`, `C# .NET`) and includes every v1 behavior:
    - an interactive integer calculator REPL called `calc-repl` with zero external runtime dependencies
    - binary `+`, `-`, `*`, and `/` with standard operator precedence (`*` and `/` before `+` and `-`)
    - truncating integer division toward zero (e.g., `7 / 2 = 3`)
    - divide-by-zero and invalid expressions report a clear error and re-prompt without crashing the loop
    - clean exit on `exit`, `quit`, or EOF
  - Part 3 Step 2 in every walkthrough invokes `/behavior-spec calc-repl`.
  - Part 3 Step 3 in every walkthrough plans and builds in two commands, each in a fresh Conversation: `/work-planner calc-repl` (Plan mode, Setup-Card Approval, setup Card builds, Phase Review) and then `/pull-work calc-repl` (Dispatch, Gate, Review, Triage, ending in a Phase completion brief). It states the repeat rule: whenever `/pull-work` prints `Continue: run /work-planner calc-repl in a fresh Conversation.`, the Developer runs that command, and then `/pull-work calc-repl` again. The loop stops when the Plan reaches `Next: done`. A `/pull-work` stop that names an action only the Developer can take (for example a mutation add-on repair) is followed as printed before the loop resumes.
- Failure:
  - any walkthrough's Step 1 prompt omits any required v1 behavior (interactive REPL loop, `+`/`-`/`*`/`/` precedence, truncating integer division, divide-by-zero recovery, invalid-expression recovery, or clean exit on `exit`/`quit`/EOF) -> rejected as incomplete prompt.
  - any walkthrough's Step 3 omits `/work-planner calc-repl`, places Setup-Card Approval or Phase Review inside `/pull-work`, or gives no stop condition for the `/work-planner` <-> `/pull-work` loop -> rejected as stale workflow.
- Examples:
  - Given all three walkthroughs, when their Part 3 Step 1 `/brain-storm` prompts are inspected, then each names `calc-repl`, includes all required v1 behaviors, and differs only in the stack phrase (`Node.js` / `Node.js TypeScript` / `C# .NET`).
  - Given a Step 1 prompt that omits EOF or truncating integer division, when checked against R25, then it fails acceptance (failure).
  - Given `docs/walkthrough-typescript.md` Part 3 Step 3, when inspected, then `/work-planner calc-repl` appears before `/pull-work calc-repl`, `Phase Review` is described under `/work-planner`, and the text names `Next: done` as the point where the loop ends.
  - Given a Step 3 that says `/pull-work` pauses at Phase Review for `approve all`, when checked against R25, then it fails acceptance (failure).

### R26 - Interactive REPL acceptance guidance and Step 4 PowerShell verification
- Rules:
  - Part 3 Step 3 in each walkthrough explains how automated black-box acceptance runs drive an interactive REPL without importing internal modules: piping multi-line input over `stdin` or spawning the process with redirected `stdin`/`stdout`/`stderr` to exchange lines and assert on output and exit code.
  - Part 3 Step 3's Setup-Card Approval and Phase Review descriptions (both in `/work-planner`) reflect the stack's REPL process-runner helper (spawning `node bin/calc-repl.js` in Node.js, `node dist/cli.js` in TypeScript, and the built `CalcRepl.Cli` executable in C#).
  - Part 3 Step 4 in each walkthrough provides copy-pasteable PowerShell verification that runs `calc-repl` with piped multi-line input (requiring no scratch files) and exercises all five v1 cases in one session:
    1. Operator precedence: `2 + 3 * 4` (expected `14`)
    2. Truncating integer division: `7 / 2` (expected `3`)
    3. Divide-by-zero recovery: `10 / 0` (reports an error and continues the REPL loop)
    4. Invalid expression recovery: `2 + * 3` (reports an error and continues the REPL loop)
    5. Clean exit: `exit` (exits cleanly with code `0`, verified via `$LASTEXITCODE`)
  - Step 4 notes that running the command without piped input starts an interactive session, and includes the stack's full local verification suite (`npm run lint`, `npm run format:check`, `npx vitest run`, `npm run test:unit` for Node.js; plus `npm run typecheck` and `npm run build` for TypeScript; `dotnet build -c Release`, `dotnet format --verify-no-changes`, `dotnet test -c Release` for C#).
- Failure:
  - any walkthrough omits Part 3 interactive-REPL black-box guidance (piped `stdin` or spawned process I/O) or omits any of the five Step 4 verification cases -> rejected as incomplete verification.
- Examples:
  - Given `docs/walkthrough-typescript.md` Part 3 Step 4, when the PowerShell block is inspected, then it runs `npm run build`, pipes a multi-line here-string containing `2 + 3 * 4`, `7 / 2`, `10 / 0`, `2 + * 3`, and `exit` into `node dist\cli.js`, checks `$LASTEXITCODE`, and runs the TypeScript verification suite.
  - Given a Step 4 PowerShell block that covers `2 + 3 * 4`, `7 / 2`, and `exit` but omits `10 / 0` or `2 + * 3`, when checked against R26, then it fails acceptance (failure).

### R27 - Part 4 Day-2 bug report and combined evolution pass
- Rules:
  - Part 4 in all three walkthroughs includes:
    1. A `calc-repl` Day-2 bug-report example entered as `/work-planner calc-repl bug: <description>` in a fresh Conversation, for a concrete v1 defect that uses only v1 operators: `/work-planner calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5`. The example states that `/work-planner` writes a reproducing acceptance test, shows it at the Phase Review Checkpoint, and that `/pull-work calc-repl` in a fresh Conversation then fixes it, runs the Gate, and commits.
    2. One combined Day-2 evolution pass shown as four steps, each in a fresh Conversation: `/brain-storm ...` -> `/behavior-spec calc-repl` -> `/work-planner calc-repl` -> `/pull-work calc-repl`. Its `/brain-storm` prompt adds all three features together:
       - unary negative numbers (e.g., `-5 + 2 = -3`)
       - parentheses for grouping (e.g., `(2 + 3) * 4 = 20`)
       - integer exponents using `^` (e.g., `2 ^ 3 = 8`), reporting negative exponents (e.g., `2 ^ -3`) as an unsupported error and re-prompting without crashing
    3. A note stating that these three features can alternatively be split into separate smaller brain-storm -> behavior-spec -> `/work-planner` -> `/pull-work` passes.
  - No walkthrough contains `/pull-work calc-repl bug:` or `/pull-work <slug> bug:`, because that form only prints a redirect to `/work-planner` (workflow-core R93).
- Failure:
  - any walkthrough's Part 4 omits the `calc-repl` bug-report example, enters it through `/pull-work`, uses Day-2 syntax in the v1 bug example, omits `/work-planner calc-repl` from the evolution pass, omits any of the three evolution features (unary negatives, parentheses, `^` exponents with negative-exponent error), uses an exponent operator other than `^`, or omits the split-pass note -> rejected as incomplete Day-2 guidance.
- Examples:
  - Given `docs/walkthrough-node.md` Part 4, when inspected, then it contains `/work-planner calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5`, one combined `/brain-storm` -> `/behavior-spec calc-repl` -> `/work-planner calc-repl` -> `/pull-work calc-repl` pass adding unary negative numbers, parentheses, and `^` exponents (with negative exponents reporting an unsupported error without crashing), and a note on splitting passes.
  - Given a Part 4 that still reads `/pull-work calc-repl bug: chained subtraction ...`, when checked against R27, then it fails acceptance (failure).
  - Given a Part 4 evolution prompt that uses `**` instead of `^` or omits the negative-exponent error behavior, when checked against R27, then it fails acceptance (failure).

### R28 - Preserve stack conventions and current Workflow Core accuracy
- Rules:
  - Each walkthrough preserves the existing five-part structure: practice-ideas list, Part 1 (PowerShell setup), Part 2 (Language Add-on configuration), Part 3 (end-to-end build Steps 1–4), Part 4 (Day-2 usage), and Quick Reference table.
  - Each walkthrough preserves its stack's conventions:
    - zero external runtime dependencies for `calc-repl` across all three guides
    - PowerShell setup and verification commands throughout
    - Node.js JavaScript: ESM (`type="module"`), Node LTS `22.12+` or `24`, `eslint-javascript`, `vitest-javascript`, `stryker-javascript`
    - Node.js TypeScript: ESM, `dist/cli.js` build target, `typescript` `~6.0.3`, `eslint-typescript`, `vitest-typescript`, `stryker-typescript`
    - C# / .NET: `CalcRepl.Core` / `CalcRepl.Cli` / `CalcRepl.UnitTests` / `CalcRepl.AcceptanceTests` separation, `dotnet-editorconfig`, `stryker-dotnet`; `stryker-dotnet` mutates `CalcRepl.Core` using `CalcRepl.UnitTests` only
  - Part 1.3 copies the Workflow Core (`.github/agents`, `.github/hooks`, `.github/skills`, `.github/tools/workflow-check`, `.github/user-interaction.md`) plus only the stack's own Language Add-on skill folders (from `language-addons/<stack-id>/`) into `.github/skills/`. It copies no `mutation-testing` folder or `protocol.md` (home-repo-workflow R130) and does not copy `Personal.Workflow`'s `AGENTS.md`.
  - Before Part 3 Step 1, each walkthrough runs `/agents-md`, which creates the Project Repo's own root `AGENTS.md` containing the stack statement `Stack: node-javascript`, `Stack: node-typescript`, or `Stack: csharp` (home-repo-workflow R44; read by Plan mode per workflow-core R17).
  - Mutation setup is the stack add-on's own setup command with no argument (`/stryker-javascript`, `/stryker-typescript`, `/stryker-dotnet`; home-repo-workflow R130), run once the stack's unit suite holds at least one unit test, and described as writing the `Mutation Config` `mutation.workflow.json` that the Gate uses (workflow-core R126). No walkthrough appends `baseline` to a Stryker add-on command, tells the Developer to add `Mutation stack` or `Mutation command` lines by hand, cites `mutation-addon.mjs`, or wires a Gate mutation command by hand.
  - Part 3 Step 3 tells the Developer that the first `/work-planner calc-repl` Plan mode, which runs before any `Mutation Config` exists, prints `warning: mutation: no Mutation Config at mutation.workflow.json` and asks one question, and that the Developer picks `continue without mutation (default)`. It states that mutation gating starts at the next Plan mode after the Stryker add-on's setup has written `mutation.workflow.json` (workflow-core R17).
  - Harness steps name a Harness from the Glossary (Copilot CLI or Claude Code) and say "fresh Conversation" wherever a step starts a new one; no walkthrough names `Copilot Chat` as where Workflow Core commands run.
  - All Workflow Core commands, commit handoffs, and Checkpoints match the current Workflow Core: `/brain-storm`, `/behavior-spec calc-repl`, `/agents-md`, `/work-planner calc-repl`, `/work-planner calc-repl bug: <description>`, `/pull-work calc-repl`, `/conventional-commit`, `workflow-check.mjs`, Checkpoints (Setup-Card Approval, Phase Review) answered with `approve all` or named items inside `/work-planner`, and the Gate inside `/pull-work`.
  - The Quick Reference lists `/work-planner calc-repl` (plan, Checkpoints, defect reports) and `/pull-work calc-repl` (build and Gate) as separate rows, and its mutation-testing row gives the Stryker add-on command with no argument (`/stryker-javascript`, `/stryker-typescript`, `/stryker-dotnet`, or the placeholder `/<stryker add-on>`).
- Failure:
  - any walkthrough drops a section of the five-part structure, adds an external runtime dependency for `calc-repl`, copies `Personal.Workflow`'s `AGENTS.md` or a `mutation-testing` folder into the Project Repo, omits the `/agents-md` stack statement step, breaks C# Core/CLI separation, cites an outdated or non-existent Workflow Core or Language Add-on command (including `/stryker-<x> baseline`), or leaves the first Plan mode's mutation question unexplained -> rejected as convention violation.
- Examples:
  - Given Part 1.3 in all three walkthroughs, when inspected, then `.github/user-interaction.md` is copied, the stack's own add-on skill folders are copied, and neither `AGENTS.md` nor `mutation-testing` is copied.
  - Given `docs/walkthrough-csharp.md`, when Parts 1–2 are inspected, then `/agents-md` produces an `AGENTS.md` containing `Stack: csharp`, `CalcRepl.Cli` is a thin console host referencing `CalcRepl.Core`, and `/stryker-dotnet` (no argument) is described as writing `mutation.workflow.json`.
  - Given `docs/walkthrough-node.md` still containing the `mutation-addon.mjs` tip or `Copy-Item ... language-addons\mutation-testing`, when checked against R28, then it fails acceptance (failure).
  - Given a Quick Reference whose only plan-and-build row is `/pull-work` with "reply `approve all` at checkpoints", when checked against R28, then it fails acceptance (failure).
  - Given `docs/walkthrough-node.md`, when its mutation setup step and Quick Reference are inspected, then the command is `/stryker-javascript` with no argument and `/stryker-javascript baseline` appears nowhere, while `/eslint-javascript baseline` is unaffected.
  - Given `docs/walkthrough-csharp.md` still telling the Developer to run `/stryker-dotnet baseline`, when checked against R28, then it fails acceptance (failure).
  - Given `docs/walkthrough-typescript.md` Part 3 Step 3, when inspected, then it names the `warning: mutation: no Mutation Config at mutation.workflow.json` question at the first `/work-planner calc-repl`, tells the Developer to pick `continue without mutation (default)`, and says mutation starts at the next Plan mode after `/stryker-typescript` has run.
  - Given a Part 3 Step 3 that runs `/work-planner calc-repl` with no mention of the mutation question, when checked against R28, then it fails acceptance (failure).

## Quality Thresholds
- Cross-stack consistency -> all three walkthroughs specify the same `calc-repl` v1 behavior set (R25), the same Step 3 `/work-planner` -> `/pull-work` loop (R25), all five Step 4 verification expressions (R26), and the same Day-2 bug + combined evolution feature set with `^` exponent notation (R27), differing only in stack-specific tooling, paths, stack IDs, and commands.
- Zero stale featured-app leaks -> 0 occurrences of prior featured app names (`env-check`, `csv-stats`, `todo-cli`, `TodoCli`) or their sample filenames (`.env.example`, `sample.csv`, `todo-demo.json`) in Parts 1–4 and Quick Reference across all three files.
- Zero stale Workflow Core references -> 0 occurrences across all three files of `/pull-work calc-repl bug:`, `mutation-testing`, `protocol.md`, `mutation-addon.mjs`, `Mutation command`, `Copilot Chat`, `stryker-javascript baseline`, `stryker-typescript baseline`, `stryker-dotnet baseline`, or `<stryker add-on> baseline`.
- PowerShell copy-pasteability -> every PowerShell code block in Parts 1–4 uses valid Windows PowerShell syntax with backslash paths (`\`) and requires no manual edits except template placeholders explicitly shown in angle brackets (such as `<phase-start-ref>`).

## External Constraints
- Existing five-part walkthrough structure (ideas list, Parts 1–4, Quick Reference) - owner: `docs/`.
- `calc-repl` stays zero external runtime dependencies in all three walkthroughs - session constraint.
- The walkthroughs stay copy-layout guides; Home layout walkthroughs are parked - `context-2026-11-25-1955.md`.
- Planning, Checkpoints, and defect intake run in `/work-planner`; `/pull-work` runs only Dispatch, Fixture Repair, Gate, Review, and Triage, and redirects `bug:` - workflow-core R23, R93, R94.
- The Project Repo's `AGENTS.md` carries the `Stack:` statement; Plan mode reads it in both layouts - workflow-core R17, home-repo-workflow R38, R44.
- Mutation gating runs through the add-on-written `Mutation Config` (`mutation.workflow.json`); no shared `mutation-testing` folder exists; each Stryker add-on is invoked as `/<add-on>` for setup and repair, and its setup stops when no unit test exists - workflow-core R126, home-repo-workflow R130, `language-addons/*/stryker-*/SKILL.md`.
- Every Plan mode warns and asks when no `Mutation Config` exists, defaulting to `continue without mutation`; a later `Mutation Config` takes effect at the next Plan mode - workflow-core R17.
- Harnesses are Copilot CLI and Claude Code - `.workflow/language.md`.
- Scope is limited to `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, and `docs/walkthrough-csharp.md`; building a `calc-repl` app in this repository, changing `.github/`, or adding other language walkthroughs is out of scope - session scope.

## Product Interfaces
- `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`: Developer-facing stack walkthroughs, read section by section (practice ideas, Parts 1–4, Quick Reference) and copied from verbatim (prompts, PowerShell blocks, slash commands).

## Left To Planning
- Exact prose wording of explanatory paragraphs outside the pinned prompts, commands, and structural sections.
- Where in Part 1 or Part 2 the `/agents-md` step sits, as long as it precedes Part 3 Step 1.
- Where the Stryker add-on setup step sits (Part 2 with a deferral note, or inside Part 3 once the first unit test exists), as long as it follows a unit test and matches the Step 3 mutation-question note.
- How automated acceptance tests inspect the markdown walkthrough files (section parsing, marker checks, PowerShell snippet checks), including reconciling existing locked `calc-repl-walkthroughs` tests that still expect `/pull-work calc-repl bug:`, and the locked `[R28-04]`-`[R28-06]` scenarios that still expect `/stryker-<x> baseline`.
- How the three walkthrough updates are sliced and sequenced into phases and cards.

## Assumptions
- R28: Stryker add-ons are invoked with no argument (`/stryker-javascript`, not `/stryker-javascript baseline`) - each Stryker `SKILL.md` defines only Setup and Repair and has no argument hint, and home-repo-workflow R130 names setup as `/<A>`; the lint and format add-ons (`eslint-*`, `dotnet-editorconfig`) still take `baseline` and keep it.
- R28: at the first Plan mode the walkthrough has the Developer pick `continue without mutation (default)`, not `exit to set up mutation` or `record none` - Stryker setup stops when no unit test exists, and none exists before P01 is built; `record none` would switch mutation off until the config is edited by hand.
- R27: the bug example is entered as `/work-planner calc-repl bug: ...` rather than `/pull-work calc-repl bug: ...` (the session's original Workflow wording) - R27's requirement text names no command, R28 requires current Workflow Core accuracy, and workflow-core R93 makes the `/pull-work` form print only a redirect.
- R25, R27: every pass that ends in building inserts `/work-planner calc-repl` before `/pull-work calc-repl` - workflow-core R93 redirects `/pull-work` on a spec with no Plan or a changed spec, so the session's three-step brain-storm -> behavior-spec -> `/pull-work` sequence would otherwise stall on a redirect.
- R28: the walkthroughs are Harness-neutral (Copilot CLI or Claude Code) rather than tied to one Harness - the slash commands are identical in both, and the Glossary lists both and does not include `Copilot Chat`.
- R28: `/agents-md` is a walkthrough step even in the copy layout - workflow-core R17 reads the `Stack:` statement in both layouts.
- R25: Step 1 `/brain-storm` prompts use one shared behavioral wording across all three walkthroughs, differing only in stack label (`Node.js`, `Node.js TypeScript`, `C# .NET`) - matches the parallel phrasing of the existing guides and maximizes cross-stack comparability.
- R26: Step 4 PowerShell verification pipes a concrete five-line here-string (`2 + 3 * 4`, `7 / 2`, `10 / 0`, `2 + * 3`, `exit`) into `calc-repl` and checks `$LASTEXITCODE` - exercises all five required v1 cases non-interactively with no scratch files left behind.
- R27: Part 4's Day-2 bug-report example uses a v1-only defect (`chained subtraction like 10 - 3 - 2 returns 9 instead of 5`) - keeps the bug example valid against v1 before Day-2 features (unary negatives, parentheses, exponents) exist.
