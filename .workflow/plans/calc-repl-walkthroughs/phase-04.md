# P04 - Run Stryker setup with no argument and explain the first Plan mode's mutation question

- **Outcome:** all three walkthroughs run the Stryker add-on as `/stryker-javascript`, `/stryker-typescript`, or `/stryker-dotnet` with no argument (Part 2, the Step 3 Gate item, and the Quick Reference's `/<stryker add-on>` row), describe its setup without the "measure-only thresholds" claim the add-ons no longer make, and tell the Developer in Step 3 to answer the first Plan mode's `no Mutation Config` question with `continue without mutation (default)`.
- **Covers:** R28 (no-argument Stryker setup, Quick Reference mutation row, first Plan mode mutation note), Q-zero-stale-workflow-core-references (the four `... baseline` Stryker strings, asserted per file by R28-12 to R28-14)
- **Invariants:**
  - Keep each walkthrough's five-part structure (`## Simple CLI Ideas`, `## Part 1`-`## Part 4`, `## Quick Reference`), `calc-repl` zero runtime dependencies, and Windows PowerShell with backslash (`\`) paths.
  - Keep every P01- and P02-pinned prompt, block, and sentence not named in a card below verbatim, including the csharp sentence "Stryker.NET mutates `CalcRepl.Core` using `CalcRepl.UnitTests` only, never `CalcRepl.AcceptanceTests`." and the Step 3 repeat paragraph (R25-07 requires it identical across files).
  - Lint and format add-on commands keep `baseline`: `/eslint-javascript baseline`, `/eslint-typescript baseline`, `/dotnet-editorconfig baseline`.
  - Stack values: node = `/stryker-javascript`, Part `2.3`; typescript = `/stryker-typescript`, Part `2.3`; csharp = `/stryker-dotnet`, Part `2.2`.
  - Acceptance tests live in `tests/acceptance/*.test.mjs` (`node:test`, zero dependencies) and never modify `.github/`. The locked `[Q-zero-stale-workflow-core-references]` test in `p02-s06.test.mjs` stays byte-identical.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R28-12]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` (excludes `workflow-core` tests: they belong to the `workflow-core` plan, and this plan edits only `docs/` and its own tests)
  - traceability: `node -e "import {spawnSync} from 'node:child_process'; import {writeFileSync,unlinkSync} from 'node:fs'; import {tmpdir} from 'node:os'; import {join} from 'node:path'; const f=join(tmpdir(),'calc-repl-p04.tap'); const r=spawnSync(process.execPath,['--test','--test-reporter=tap','tests/acceptance/*.test.mjs'],{encoding:'utf8'}); writeFileSync(f,r.stdout); const t=spawnSync(process.execPath,['.github/tools/workflow-core/scripts/trace.mjs','--tap',f,...process.argv.slice(1)],{stdio:'inherit'}); unlinkSync(f); process.exit(t.status??1);" R28-04 R28-05 R28-06 R28-12 R28-13 R28-14 R28-15 R28-16 R28-17 R28-18 R28-19 Q-zero-stale-workflow-core-references`
  - lock: `git diff --exit-code <Tests locked> -- tests/acceptance`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Widen the locked Stryker command check in p02-s04

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `tests/acceptance/p02-s04.test.mjs` passes on both the current walkthroughs (`/stryker-<x> baseline`) and the P04 target wording (`/stryker-<x>`).
- **Depends on:** none
- **Tier:** main - a three-constant locked-test change whose work is the approved diff; no engineer dispatch
- **Review:** none
- **Restores:** R28-04, R28-05, R28-06 (spec now runs Stryker setup with no argument)
- **Acceptance tests:** `tests/acceptance/p02-s04.test.mjs`
- **Files:** edit `tests/acceptance/p02-s04.test.mjs`
- **Patterns:** `tests/acceptance/p02-s04.test.mjs:14 - the STACKS baseline constants`
- **Decisions:**
  - `baseline: '/stryker-javascript baseline'` becomes `baseline: '/stryker-javascript'`; the same for `/stryker-typescript` and `/stryker-dotnet`. The `strykerText.includes(cfg.baseline)` check then accepts both wordings.
  - Change no other line, no key name, and no test title.
- **Do not:** edit any walkthrough doc or any other test file.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R28-0[4-7]" "tests/acceptance/*.test.mjs"` exits 0 on the current docs; targets R28-04, R28-05, R28-06; 4 target tests run.
- **Stop and report if:** any other assertion or test title must change.

## S02 - Stryker setup runs with no argument

- **Kind:** build
- **Goal:** every Stryker command in all three walkthroughs is the add-on name with no argument, and the setup description makes no threshold claim.
- **Depends on:** S01
- **Tier:** junior - literal replacements in three files, every string pinned below
- **Review:** required - changes a Product Interface (the walkthrough docs)
- **Scenarios:**
  - R28-12: Given `docs/walkthrough-node.md`, when inspected, then Part 2's Stryker subsection has a `text` block whose only command line is `/stryker-javascript`; the Quick Reference row whose first cell is `Mutation testing` has the command cell `` `/<stryker add-on>` ``; and the file holds 0 occurrences of `stryker-javascript baseline`, `stryker-typescript baseline`, `stryker-dotnet baseline`, and `<stryker add-on> baseline`, while `/eslint-javascript baseline` still appears.
  - R28-13: the same as R28-12 for `docs/walkthrough-typescript.md` with `/stryker-typescript` and `/eslint-typescript baseline`.
  - R28-14: the same as R28-12 for `docs/walkthrough-csharp.md` with `/stryker-dotnet` and `/dotnet-editorconfig baseline`.
  - R28-15: Given a copy of `docs/walkthrough-csharp.md` whose Part 2 Stryker block reads `/stryker-dotnet baseline`, when checked with the R28-14 check, then it is rejected (failure).
- **Acceptance tests:** `tests/acceptance/p04-s02.test.mjs`
- **Files:** edit `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`
- **Patterns:** `docs/walkthrough-node.md:137 - Stryker subsection`; `docs/walkthrough-node.md:278 - Step 3 Gate mutation item`; `docs/walkthrough-node.md:346 - Quick Reference mutation row`
- **Decisions:**
  - In each file replace every `/stryker-javascript baseline`, `/stryker-typescript baseline`, and `/stryker-dotnet baseline` with `/stryker-javascript`, `/stryker-typescript`, and `/stryker-dotnet` (Part 2 bold sentence, Part 2 `text` block, Step 3 Gate item), and the Quick Reference cell `` `/<stryker add-on> baseline` `` with `` `/<stryker add-on>` ``.
  - node 2.3: "It installs `@stryker-mutator/core` and `@stryker-mutator/vitest-runner`, confirms measure-only thresholds (`high: 80`, `low: 60`, `break: null`), and creates" becomes "It installs `@stryker-mutator/core` and `@stryker-mutator/vitest-runner` and creates".
  - typescript 2.3: delete ", confirms measure-only thresholds (`high: 80`, `low: 60`, `break: null`)" so the sentence reads "It installs `@stryker-mutator/core`, `@stryker-mutator/vitest-runner`, and `@stryker-mutator/typescript-checker`, and creates".
  - csharp 2.2: "It confirms measure-only thresholds (`high: 80`, `low: 60`, `break: 0`) and writes" becomes "It writes".
- **Do not:** touch any `eslint-*` or `dotnet-editorconfig` `baseline` command, Part 1, the Step 3 Plan Mode list, Part 4, `tests/acceptance/**`, or `.github/**`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R28-(0[4-7]|1[2-5])" "tests/acceptance/*.test.mjs"` exits 0; targets R28-12, R28-13, R28-14, R28-15 and keeps R28-04 to R28-07 green; 8 target tests run.
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S03 - Step 3 explains the first Plan mode's mutation question

- **Kind:** build
- **Goal:** each walkthrough's Step 3 Plan Mode list tells the Developer what the first `/work-planner calc-repl` prints about mutation, which answer to pick, and when mutation gating starts.
- **Depends on:** S02
- **Tier:** junior - inserts one pinned bullet in three files
- **Review:** required - changes a Product Interface (the walkthrough docs)
- **Scenarios:**
  - R28-16: Given `docs/walkthrough-node.md`, when Part 3 Step 3 is inspected, then one prose line contains `` `warning: mutation: no Mutation Config at mutation.workflow.json` ``, `` `continue without mutation (default)` ``, `` `/stryker-javascript` ``, and `next Plan mode`.
  - R28-17: the same as R28-16 for `docs/walkthrough-typescript.md` with `` `/stryker-typescript` ``.
  - R28-18: the same as R28-16 for `docs/walkthrough-csharp.md` with `` `/stryker-dotnet` ``.
  - R28-19: Given a copy of `docs/walkthrough-node.md` whose Step 3 has that line removed, when checked with the R28-16 check, then it is rejected (failure).
- **Acceptance tests:** `tests/acceptance/p04-s03.test.mjs`
- **Files:** edit `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`
- **Patterns:** `docs/walkthrough-node.md:232 - Step 3 Plan Mode list`
- **Decisions:**
  - Insert one bullet directly after the "Reads the `Stack:` line in `AGENTS.md` ..." bullet of the `1. **Plan Mode (automatic):**` list, indented like its siblings (3 spaces, `- `), on one line: "On the first plan no Mutation Config exists yet, so Plan mode prints `warning: mutation: no Mutation Config at mutation.workflow.json` and asks one question: pick `continue without mutation (default)`. Mutation gating starts at the next Plan mode after `/<stryker-cmd>` (Part <N>) has written `mutation.workflow.json`."
  - `<stryker-cmd>` / `<N>`: node `stryker-javascript` / `2.3`; typescript `stryker-typescript` / `2.3`; csharp `stryker-dotnet` / `2.2`.
- **Do not:** edit the Step 3 repeat paragraph, the Gate list, any other section, `tests/acceptance/**`, or `.github/**`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R2[5-8]-" "tests/acceptance/*.test.mjs"` exits 0; targets R28-16, R28-17, R28-18, R28-19 and keeps the other R25-R28 scenarios green.
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.
