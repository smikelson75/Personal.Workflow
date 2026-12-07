# P02 - Align all three walkthroughs with the current Workflow Core

- **Outcome:** `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, and `docs/walkthrough-csharp.md` each copy only the stack's own Language Add-ons, record the stack with `/agents-md`, set up mutation through the add-on's `baseline` command, plan and build through the `/work-planner calc-repl` -> `/pull-work calc-repl` loop until `Next: done`, take Day-2 bugs through `/work-planner calc-repl bug:`, and name the Harness (Copilot CLI or Claude Code) with zero stale Workflow Core references.
- **Covers:** R25 (Step 3 loop), R26 (Checkpoints under `/work-planner`), R27 (`/work-planner` bug intake and four-step pass), R28 (add-on-only copy, `/agents-md`, add-on mutation baseline, Harness naming, Quick Reference), Q-cross-stack-consistency (Step 3 loop, via R25-07), Q-zero-stale-workflow-core-refs
- **Invariants:**
  - Keep each walkthrough's five-part structure (`## Simple CLI Ideas`, `## Part 1`-`## Part 4`, `## Quick Reference`), `calc-repl` zero runtime dependencies, and Windows PowerShell with backslash (`\`) paths.
  - Keep every P01-pinned prompt verbatim: the Part 3 Step 1 `/brain-storm` prompt, the Step 4 five-line here-string, the Part 4 bug description `chained subtraction like 10 - 3 - 2 returns 9 instead of 5`, and the Part 4 evolution `/brain-storm` prompt.
  - Part 1.3 never mentions `AGENTS.md`. C# keeps `CalcRepl.Core` / `CalcRepl.Cli` / `CalcRepl.UnitTests` / `CalcRepl.AcceptanceTests`, the Part 1.2 local `dotnet-stryker` tool manifest, and the literals `CalcRepl.Core.csproj` and `Phase Gate`.
  - Stack values: node = `node-javascript`, add-ons `eslint-javascript`, `vitest-javascript`, `stryker-javascript`, mutation `/stryker-javascript baseline`, runner `node bin/calc-repl.js`; typescript = `node-typescript`, `eslint-typescript`, `vitest-typescript`, `stryker-typescript`, `/stryker-typescript baseline`, `node dist/cli.js`; csharp = `csharp`, `dotnet-editorconfig`, `stryker-dotnet`, `/stryker-dotnet baseline`, the built `CalcRepl.Cli` executable.
  - Acceptance tests live in `tests/acceptance/*.test.mjs` (`node:test`, zero dependencies) and never modify `.github/`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R25-04]` or `[Q-zero-stale-workflow-core-refs]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` (excludes `workflow-core` tests: their red P10 tests belong to the `workflow-core` plan, and this plan edits only `docs/`)
  - traceability: `node -e "import {spawnSync} from 'node:child_process'; import {writeFileSync,unlinkSync} from 'node:fs'; import {tmpdir} from 'node:os'; import {join} from 'node:path'; const f=join(tmpdir(),'calc-repl-p02.tap'); const r=spawnSync(process.execPath,['--test','--test-reporter=tap','tests/acceptance/*.test.mjs'],{encoding:'utf8'}); writeFileSync(f,r.stdout); const t=spawnSync(process.execPath,['.github/tools/workflow-core/scripts/trace.mjs','--tap',f,...process.argv.slice(1)],{stdio:'inherit'}); unlinkSync(f); process.exit(t.status??1);" R25-04 R25-05 R25-06 R25-07 R25-08 R26-04 R26-05 R26-06 R27-04 R27-05 R27-06 R27-07 R28-04 R28-05 R28-06 R28-07 R28-08 R28-09 R28-10 R28-11 Q-zero-stale-workflow-core-refs`
  - lock: `git diff --exit-code <Tests locked> -- tests/acceptance`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Widen superseded assertions in p01-s01

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `tests/acceptance/p01-s01.test.mjs` passes on both the current `docs/walkthrough-node.md` and the P02 target wording.
- **Depends on:** none
- **Tier:** main - locked-test diff reviewed at Phase Review
- **Review:** none
- **Restores:** R27-01, R28-01 (spec now enters the bug through `/work-planner`, runs `/pull-work calc-repl`, and copies no `mutation-testing`)
- **Acceptance tests:** `tests/acceptance/p01-s01.test.mjs`
- **Files:** edit `tests/acceptance/p01-s01.test.mjs`
- **Patterns:** `tests/acceptance/p01-s01.test.mjs:120 - [R27-01] assertions`
- **Decisions:**
  - [R27-01]: replace the `part4.includes('/pull-work calc-repl bug: ...')` check with `assert.match(part4, /\/(?:pull-work|work-planner) calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5/)`.
  - [R27-01]: replace `/\/pull-work(?!\s+calc-repl)/` with `/\/pull-work/` and the message with `'/pull-work must follow /behavior-spec calc-repl'`.
  - [R28-01]: delete the `s13.includes('mutation-testing')` assertion.
  - Change no other line and no test title.
- **Do not:** edit any walkthrough doc or any other test file.
- **Done when:** `node --test "tests/acceptance/p01-s01.test.mjs"` exits 0 on the current docs, and the diff shows only the three changes above.
- **Stop and report if:** any other assertion or test title must change.

## S02 - Widen superseded assertions in p01-s02

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `tests/acceptance/p01-s02.test.mjs` passes on both the current `docs/walkthrough-typescript.md` and the P02 target wording.
- **Depends on:** none
- **Tier:** main - locked-test diff reviewed at Phase Review
- **Review:** none
- **Restores:** R27-02, R28-02 (spec now enters the bug through `/work-planner`, says `fresh Conversation`, copies no `mutation-testing`, and wires no `<phase-start-ref>` mutation command)
- **Acceptance tests:** `tests/acceptance/p01-s02.test.mjs`
- **Files:** edit `tests/acceptance/p01-s02.test.mjs`
- **Patterns:** `tests/acceptance/p01-s02.test.mjs:205 - [R27-02] assertions`
- **Decisions:**
  - Replace the `BUG_LINE` constant and its `flat.includes(BUG_LINE)` check with `assert.match(flat, /\/(?:pull-work|work-planner) calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5/, 'bug-report example present')`.
  - [R27-02]: replace `/new chat/i` with `/new chat|fresh Conversation/i`.
  - [R28-02]: remove `'mutation-testing'` from the Part 1.3 list, and remove `'/behavior-spec <slug>'`, `'/pull-work <slug> bug: <description>'`, and `'<phase-start-ref>'` from the Workflow Core list.
  - Change no other line and no test title.
- **Do not:** edit any walkthrough doc or any other test file.
- **Done when:** `node --test "tests/acceptance/p01-s02.test.mjs"` exits 0 on the current docs, and the diff shows only the changes above.
- **Stop and report if:** any other assertion or test title must change.

## S03 - Widen superseded assertions in p01-s03

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `tests/acceptance/p01-s03.test.mjs` passes on both the current `docs/walkthrough-csharp.md` and the P02 target wording.
- **Depends on:** none
- **Tier:** main - locked-test diff reviewed at Phase Review
- **Review:** none
- **Restores:** R27-03, R28-03, Q-cross-stack-consistency (spec now enters the bug through `/work-planner`, drops the hand-run `dotnet stryker` command, and copies no `mutation-testing`)
- **Acceptance tests:** `tests/acceptance/p01-s03.test.mjs`
- **Files:** edit `tests/acceptance/p01-s03.test.mjs`
- **Patterns:** `tests/acceptance/p01-s03.test.mjs:243 - bug regex in [R27-03]`
- **Decisions:**
  - [R27-03] and [Q-cross-stack-consistency]: change both bug regexes to `/\/(?:pull-work|work-planner) calc-repl bug: ([^`\r\n]+)/`, and the [R27-03] message to ``'Part 4 must contain `calc-repl bug: ...`'``; keep both `BUG` equality checks.
  - [R28-03]: delete the `Push-Location tests\\CalcRepl.UnitTests` and `dotnet stryker` assertions and the final `Part 3 Phase Gate must run dotnet stryker from tests\\CalcRepl.UnitTests` assertion; keep `dotnet new tool-manifest`, `dotnet tool install dotnet-stryker`, and `CalcRepl.Core.csproj`.
  - [R28-03]: remove `'mutation-testing'` from the add-on list, and `'/behavior-spec <slug>'` and `'/pull-work <slug> bug: <description>'` from the Workflow Core list.
  - Change no other line and no test title.
- **Do not:** edit any walkthrough doc or any other test file.
- **Done when:** `node --test "tests/acceptance/p01-s03.test.mjs"` exits 0 on the current docs, and the diff shows only the changes above.
- **Stop and report if:** any other assertion or test title must change.

## S04 - Project setup matches the current Workflow Core

- **Kind:** build
- **Goal:** Parts 1-2 of all three walkthroughs copy only the stack's own add-ons, set up mutation through the add-on's `baseline` command writing `mutation.workflow.json`, and end with an `/agents-md` step that records the stack.
- **Depends on:** S01, S02, S03
- **Tier:** junior - prose edits in three files with every sentence and command pinned below
- **Review:** required - test literal in product code
- **Scenarios:**
  - R28-04: Given `docs/walkthrough-node.md`, when Parts 1-2 are inspected, then Part 1.3 copies `.github\agents`, `.github\hooks`, `.github\skills`, `.github\tools\workflow-check`, `.github\user-interaction.md` and exactly `eslint-javascript`, `vitest-javascript`, `stryker-javascript` from `language-addons\node-javascript\`, with no `mutation-testing` or `protocol.md`; the Stryker subsection describes `/stryker-javascript baseline` as writing `mutation.workflow.json`; Parts 1-2 contain no `mutation-addon.mjs`, `Mutation stack`, `Mutation command`, or `mutation-gate.mjs`; and the last `###` subsection of Part 2 runs `/agents-md` and shows `Stack: node-javascript`.
  - R28-05: the same as R28-04 for `docs/walkthrough-typescript.md` with `eslint-typescript`, `vitest-typescript`, `stryker-typescript`, `language-addons\node-typescript\`, `/stryker-typescript baseline`, and `Stack: node-typescript`.
  - R28-06: the same as R28-04 for `docs/walkthrough-csharp.md` with `dotnet-editorconfig`, `stryker-dotnet`, `language-addons\csharp\`, `/stryker-dotnet baseline`, and `Stack: csharp`; the Stryker subsection also says Stryker.NET mutates `CalcRepl.Core` using `CalcRepl.UnitTests` only, and Parts 1-2 contain no `dotnet stryker` command line.
  - R28-07: Given a copy of `docs/walkthrough-node.md` whose Part 1.3 also has `Copy-Item -Recurse "$workflowSrc\language-addons\mutation-testing" ".github\skills\mutation-testing"`, when checked with the R28-04 check, then it is rejected (failure).
- **Acceptance tests:** `tests/acceptance/p02-s04.test.mjs`
- **Files:** edit `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`
- **Patterns:** `docs/walkthrough-node.md:44 - Part 1.3 prose and Copy-Item block`; `docs/walkthrough-node.md:138 - Stryker subsection`
- **Decisions:**
  - Part 1.3 prose: "This copies the portable Workflow Core (`.github/agents`, `.github/hooks`, `.github/skills`, `.github/tools/workflow-check`, and `.github/user-interaction.md`) and only this stack's own Language Add-on skill folders from `language-addons\<stack-id>\` (<linked add-on list>)." Delete the `mutation-testing` Copy-Item line; the add-on comment becomes `# Copy this stack's Language Add-ons (its own skill folders only)`.
  - Stryker subsection: delete the `protocol.md` link, the "wires the phase Gate's mutation command" clause and its PowerShell block, and the `mutation-addon.mjs` tip (node, typescript); for csharp delete the "Most Important Stryker.NET Rule" quote and its example block. End the subsection with: "It also writes the Mutation Config `mutation.workflow.json` at the repository root. The Gate in `/pull-work` reads `mutation.workflow.json` to run mutation testing, so you wire no mutation command by hand." Csharp adds before it: "Stryker.NET mutates `CalcRepl.Core` (`CalcRepl.Core.csproj`) using `CalcRepl.UnitTests` only, never `CalcRepl.AcceptanceTests`."
  - New last subsection of Part 2, numbered after the existing ones (node `2.4`, typescript `2.4`, csharp `2.3`): `### 2.N Record the Stack in AGENTS.md (/agents-md)`, then "Before Part 3, start a fresh Conversation in your Harness (Copilot CLI or Claude Code) and run:", a `text` block `/agents-md`, then "It creates the repository's own root `AGENTS.md` containing the stack statement below and commits only `AGENTS.md`. `/work-planner` Plan mode reads this `Stack:` line.", and a `text` block with `Stack: <stack-id>`.
  - In Parts 1-2 replace `**Copilot Chat**` with `your **Harness**`, the Part 2 heading suffix `(Copilot Chat)` with `(Harness)`, and the Part 2 opening sentence with "Start your Harness (Copilot CLI or Claude Code) in `C:\Projects\calc-repl`."
- **Do not:** edit Part 3, Part 4, Quick Reference, `tests/acceptance/**`, or `.github/**`; remove the C# Part 1.2 tool manifest; mention `AGENTS.md` in Part 1.3.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/acceptance/*.test.mjs"` exits 0; targets R28-04, R28-05, R28-06, R28-07; 4 target tests run.
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.
- **Outcome:** the csharp Stryker sentence omits the `(`CalcRepl.Core.csproj`)` parenthetical, because the locked R28-06 regex `[^.]*` cannot cross its dots; the same subsection still names `CalcRepl.Core.csproj` as the `stryker-config.json` target. fixture-leak flagged `mutation-gate.mjs` in Part 3 of node and typescript, which S05 replaces.

## S05 - Part 3 Step 3 runs the /work-planner -> /pull-work loop

- **Kind:** build
- **Goal:** Part 3 of all three walkthroughs plans and approves in `/work-planner calc-repl`, builds and gates in `/pull-work calc-repl`, and repeats the two until `Next: done`.
- **Depends on:** S04
- **Tier:** junior - restructures one existing Step with every heading, sentence, and command pinned below
- **Review:** required - changes a Product Interface (the walkthrough docs)
- **Scenarios:**
  - R25-04: Given `docs/walkthrough-node.md` Part 3 Step 3, when inspected, then a `text` block `/work-planner calc-repl` comes before a `text` block `/pull-work calc-repl`, each introduced by "fresh Conversation"; `Setup-Card Approval` and `Phase Review` appear only between the two blocks; and the Step ends with the repeat paragraph naming `Continue: run /work-planner calc-repl in a fresh Conversation.` and `Next: done`.
  - R25-05: the same as R25-04 for `docs/walkthrough-typescript.md`.
  - R25-06: the same as R25-04 for `docs/walkthrough-csharp.md`.
  - R25-07: Given all three walkthroughs, when the Step 3 repeat paragraphs are compared, then they are identical.
  - R25-08: Given a copy of `docs/walkthrough-node.md` whose Step 3 text after the `/pull-work calc-repl` block says `/pull-work` pauses at Phase Review for `approve all`, when checked with the R25-04 check, then it is rejected (failure).
  - R26-04: Given `docs/walkthrough-node.md` Part 3 Step 3, when inspected, then the black-box paragraph names `node bin/calc-repl.js` and says Setup-Card Approval and Phase Review run in `/work-planner`, and the Gate's mutation item names `mutation.workflow.json` with no `mutation-gate.mjs`.
  - R26-05: the same as R26-04 for `docs/walkthrough-typescript.md` with `node dist/cli.js`.
  - R26-06: the same as R26-04 for `docs/walkthrough-csharp.md` with the built `CalcRepl.Cli` executable and no `dotnet stryker`.
- **Acceptance tests:** `tests/acceptance/p02-s05.test.mjs`
- **Files:** edit `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`
- **Patterns:** `docs/walkthrough-node.md:218 - current Step 3 (numbered list 1-6 to restructure)`
- **Decisions:**
  - Heading: `### Step 3 — Plan, Lock Tests, Build, Gate, and Review (/work-planner → /pull-work)`, with both commands in backticks. Directly under the heading, before 3a, sits each file's existing `**Black-box REPL testing:**` paragraph (csharp: move it up from below its old `/pull-work` block), ending with one sentence that replaces any existing setup-card sentence in it: node "Setup-Card Approval and Phase Review (both in `/work-planner`) follow the same pattern, for example a `tests/support/repl.js` helper that spawns `node bin/calc-repl.js`."; typescript the same with `tests/support/repl.ts` and `node dist/cli.js`; csharp "Setup-Card Approval and Phase Review (both in `/work-planner`) follow the same pattern, for example a REPL process-runner helper in `tests/CalcRepl.AcceptanceTests/Support/` that spawns the built `CalcRepl.Cli` executable."
  - `**3a. Plan and approve (/work-planner calc-repl)**`: "Start a fresh Conversation in your Harness and type:", a `text` block `/work-planner calc-repl`, then the existing Plan Mode, Setup-Card Approval, and Phase Review items (each `approve all` block kept), noting Plan mode reads the `Stack:` line in `AGENTS.md`, and ending "It ends by printing `Continue: run /pull-work calc-repl in a fresh Conversation.`"
  - `**3b. Build and gate (/pull-work calc-repl)**`: "Start a fresh Conversation and type:", a `text` block `/pull-work calc-repl`, then the existing Dispatch and Phase Gate & Critical-Code Review items, ending "It stops with a Phase completion brief." Replace the Gate's mutation item with "**Mutation:** runs the add-on named in `mutation.workflow.json` (skipped until `/<stryker add-on> baseline` has written it)"; typescript keeps its `TypeRejected` note. No `approve all`, `Phase Review`, or `Setup-Card Approval` in 3b.
  - `**3c. Repeat until Next: done**`, then exactly: "Whenever `/pull-work` prints `Continue: run /work-planner calc-repl in a fresh Conversation.`, run `/work-planner calc-repl` in a fresh Conversation, and then `/pull-work calc-repl` again. The loop stops when the Plan reaches `Next: done`. If `/pull-work` stops and names an action only you can take (for example, a mutation add-on repair), do it as printed, then resume the loop." Delete the old "Next Phase" item.
  - In Part 3 Steps 1-2 replace "Type in **Copilot Chat**" with "Type in your **Harness** (Copilot CLI or Claude Code)" and "Start a **new Copilot Chat session**" with "Start a **fresh Conversation**".
- **Do not:** edit Parts 1-2, Step 1/Step 4 prompts and blocks, Part 4, Quick Reference, `tests/acceptance/**`, or `.github/**`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/acceptance/*.test.mjs"` exits 0; targets R25-04, R25-05, R25-06, R25-07, R25-08, R26-04, R26-05, R26-06; 8 target tests run.
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.
- **Outcome:** the 3b mutation item names each stack's own add-on (`/stryker-javascript baseline`, `/stryker-typescript baseline`, `/stryker-dotnet baseline`) in place of the `/<stryker add-on> baseline` placeholder; the kept Phase Review item says `/work-planner` (not `/pull-work`) commits and locks; node's "From here on, `/pull-work` is the only command you need" intro was removed; the kept "Reply in **Copilot Chat**" lines in 3a are left for S06's Harness-naming sweep.

## S06 - Day-2, Quick Reference, and Harness naming match the current Workflow Core

- **Kind:** build
- **Goal:** Part 4 and the Quick Reference of all three walkthroughs take bugs through `/work-planner calc-repl bug:` and features through a four-step pass, and no walkthrough keeps a stale Workflow Core reference.
- **Depends on:** S05
- **Tier:** junior - replaces two sections with pinned text
- **Review:** required - changes a Product Interface (the walkthrough docs)
- **Scenarios:**
  - R27-04: Given `docs/walkthrough-node.md` Part 4, when inspected, then it contains `/work-planner calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5`, says `/pull-work calc-repl` then fixes it, runs the Gate, and commits, has the four-step pass `/brain-storm` -> `/behavior-spec calc-repl` -> `/work-planner calc-repl` -> `/pull-work calc-repl` with each step in a fresh Conversation, and a split note naming `/work-planner calc-repl`.
  - R27-05: the same as R27-04 for `docs/walkthrough-typescript.md`.
  - R27-06: the same as R27-04 for `docs/walkthrough-csharp.md`.
  - R27-07: Given a copy of `docs/walkthrough-node.md` whose Part 4 reads `/pull-work calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5`, when checked with the R27-04 check, then it is rejected (failure).
  - R28-08: Given `docs/walkthrough-node.md`, when inspected, then the Quick Reference has separate rows for `/agents-md`, `/work-planner calc-repl`, `/pull-work calc-repl`, and `/work-planner calc-repl bug: <description>`; the file names `Copilot CLI` and `Claude Code`, says `fresh Conversation`, and contains no `Copilot Chat` and no `new chat`.
  - R28-09: the same as R28-08 for `docs/walkthrough-typescript.md`.
  - R28-10: the same as R28-08 for `docs/walkthrough-csharp.md`.
  - R28-11: Given a copy of `docs/walkthrough-node.md` whose Quick Reference plan-and-build row is only `/pull-work` with "reply `approve all` at checkpoints", when checked with the R28-08 check, then it is rejected (failure).
  - Q-zero-stale-workflow-core-refs: Given all three walkthroughs, when scanned, then `/pull-work calc-repl bug:`, `mutation-testing`, `protocol.md`, `mutation-addon.mjs`, `Mutation command`, and `Copilot Chat` occur 0 times.
- **Acceptance tests:** `tests/acceptance/p02-s06.test.mjs`
- **Files:** edit `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`
- **Patterns:** `docs/walkthrough-node.md:306 - Part 4 bullets`; `docs/walkthrough-node.md:330 - Quick Reference table`
- **Decisions:**
  - Part 4 bug bullet: "**Found a bug that violates the spec?** In a fresh Conversation, run:", a `text` block `/work-planner calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5`, then "`/work-planner` routes to Defect mode, writes a reproducing acceptance test, and shows it at the Phase Review Checkpoint for your `approve all`. Then run `/pull-work calc-repl` in a fresh Conversation: it fixes the defect, runs the Gate, and commits."
  - Part 4 feature bullet: "Use one combined pass, each step in a fresh Conversation:" then 1. the unchanged evolution `/brain-storm` block, 2. `/behavior-spec calc-repl`, 3. `/work-planner calc-repl` *(detects the changed spec, reconciles the Plan into a new phase, and runs Phase Review)*, 4. `/pull-work calc-repl` *(builds and gates the new phase; follow the Step 3 repeat rule until `Next: done`)*. The note reads "one `/brain-storm` → `/behavior-spec calc-repl` → `/work-planner calc-repl` → `/pull-work calc-repl` cycle per feature".
  - Quick Reference: keep each file's setup rows with Where `Harness`; end with these rows in order: `| Stack statement | Harness | /agents-md |`, `| Mutation testing | Harness *(once unit tests exist)* | /<stryker add-on> baseline |`, `| Requirements | Harness *(fresh Conversation)* | /brain-storm <idea> |`, `| Behavior spec | Harness *(fresh Conversation)* | /behavior-spec calc-repl |`, `| Plan + Checkpoints | Harness *(fresh Conversation)* | /work-planner calc-repl (reply approve all at Setup-Card Approval and Phase Review) |`, `| Build + Gate | Harness *(fresh Conversation)* | /pull-work calc-repl (repeat with /work-planner calc-repl until Next: done) |`, `| Report a bug | Harness *(fresh Conversation)* | /work-planner calc-repl bug: <description> |`, with commands in backticks.
  - Replace any `Copilot Chat` or `new chat` left anywhere in the file with `your Harness` or `a fresh Conversation`.
- **Do not:** change the pinned bug description or evolution prompt; edit `tests/acceptance/**` or `.github/**`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/acceptance/*.test.mjs"` exits 0; targets R27-04, R27-05, R27-06, R27-07, R28-08, R28-09, R28-10, R28-11, Q-zero-stale-workflow-core-refs; 9 target tests run.
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.
- **Diagnosis:** junior stopped, escalated senior stopped: a locked test conflicts with the pinned Decisions. The split-note Decision ("one `/brain-storm` → `/behavior-spec calc-repl` → ... cycle per feature") puts a second `/brain-storm` into Part 4, but locked `tests/acceptance/p01-s02.test.mjs:213` [R27-02] requires `flat.split('/brain-storm').length - 1 === 1` for typescript Part 4 (the pinned evolution block is already that one). With the Decisions followed exactly, all 9 S06 targets passed and only R27-02 failed (42 tests, 41 pass). `p02-s06.test.mjs` needs `/brain-storm` only in the evolution block (lines 114-116), so rewording the note without the literal `/brain-storm` (for example "one brain-storm → `/behavior-spec calc-repl` → ...") satisfies both, with no locked-test change. Changes reverted.
