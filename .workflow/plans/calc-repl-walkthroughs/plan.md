# Calc REPL Walkthroughs plan

- Spec: [calc-repl-walkthroughs-spec.md](../../specs/calc-repl-walkthroughs-spec.md)
- Lane: standard
- Next: P05 S01
- Tests locked: `a8fd91f`
- Oracle: `tests/acceptance`
- Phase base: `a8fd91f`
- Reconciled: `9e940210bff2f7e5d7e112caf07177ff114c74c1`

## Current state
- stack: Markdown walkthrough docs under `docs/`; acceptance tests in Node ES modules (`.mjs`, built-in `node:test`, zero dependencies) under `tests/acceptance/`, reusing `.github/tools/workflow-core/support/harness.mjs` read-only.
- harness: `node --test --test-reporter=tap "tests/acceptance/*.test.mjs"` - drives markdown files under `docs/`; runs
- suite baseline: green for this plan's oracle (50 walkthrough tests) and `workflow-check` (166 tests in the Gate suite); the `workflow-core` tests stay outside this plan's Gate suite (owned by the `workflow-core` plan)
- mutation: unsupported for node - no mutation Language Add-on installed
- in place: all three walkthroughs (`docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`) run on `calc-repl` and match the current Workflow Core: add-on-only Part 1.3 copy, `/<stryker add-on>` (no argument) writing `mutation.workflow.json`, a Step 3 note on the first Plan mode's mutation question, an `/agents-md` Stack step, the `/work-planner calc-repl` -> `/pull-work calc-repl` loop until `Next: done`, `/work-planner calc-repl bug:` intake with the four-step evolution pass, and Harness (Copilot CLI or Claude Code) naming; covered by `tests/acceptance/p01-s01..s03.test.mjs`, `p02-s04..s06.test.mjs`, and `p04-s02..s03.test.mjs`; the stale-reference threshold is traced as `Q-zero-stale-workflow-core-references` (P03)
- gap to spec: R27 rule 1 now uses the Glossary label "Phase Review"; all three Part 4 bug examples still say "shows it at the Phase Review Checkpoint" (`docs/walkthrough-node.md:324`, `docs/walkthrough-typescript.md:330`, `docs/walkthrough-csharp.md:328`), which also fails the glossary-alignment R31 avoided-label check in `tests/glossary-alignment/p02-s02.test.mjs`; P05

## Decisions pinned by the plan
- acceptance tests live in `tests/acceptance/` at the repo root so `.github/` is untouched (spec External Constraint).
- all three walkthroughs share one exact Part 3 Step 1 `/brain-storm` starter prompt (differing only by stack label: `Node.js`, `Node.js TypeScript`, `C# .NET`), one five-line Step 4 PowerShell here-string (`2 + 3 * 4`, `7 / 2`, `10 / 0`, `2 + * 3`, `exit`), one Part 4 v1 bug report (`/work-planner calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5`), and one Part 4 combined evolution prompt (unary negatives, parentheses, `^` integer exponents with negative-exponent error).
- P02 widens, never tightens, the P01 assertions the spec superseded, so P01 tests pass before and after the P02 doc edits; P02 scenarios alone assert the current Workflow Core wording.
- the `/agents-md` step is the last subsection of each walkthrough's Part 2; each Part names the Harness once as `your Harness (Copilot CLI or Claude Code)`, and every new Conversation is a `fresh Conversation`.

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Migrate all three walkthroughs to calc-repl | completed | R24, R25, R26, R27, R28, Q-cross-stack-consistency, Q-zero-stale-featured-app-leaks, Q-powershell-copy-pasteability | [phase-01](phase-01.md) |
| P02 | Align all three walkthroughs with the current Workflow Core | completed | R25, R26, R27, R28, Q-cross-stack-consistency, Q-zero-stale-workflow-core-references | [phase-02](phase-02.md) |
| P03 | Trace the stale-reference threshold under its spec ID | completed | Q-zero-stale-workflow-core-references | [phase-03](phase-03.md) |
| P04 | Run Stryker setup with no argument and explain the first Plan mode's mutation question | completed | R28, Q-zero-stale-workflow-core-references | [phase-04](phase-04.md) |
| P05 | Name Phase Review with its Glossary label in the Part 4 bug example | in progress | R27 (rule 1 Checkpoint label) | [phase-05](phase-05.md) |

## P05 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | Part 4 bug example names Phase Review | ready |
