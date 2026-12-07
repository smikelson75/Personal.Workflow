# Calc REPL Walkthroughs plan

- Spec: [calc-repl-walkthroughs-spec.md](../../specs/calc-repl-walkthroughs-spec.md)
- Lane: standard
- Next: blocked S06
- Tests locked: `19bebcf`
- Oracle: `tests/acceptance`
- Phase base: `19bebcf`
- Reconciled: `57ee9c9c7f565930747ff5a41a9f56e2790fcd4f`

## Current state
- stack: Markdown walkthrough docs under `docs/`; acceptance tests in Node ES modules (`.mjs`, built-in `node:test`, zero dependencies) under `tests/acceptance/`, reusing `.github/tools/workflow-core/support/harness.mjs` read-only.
- harness: `node --test --test-reporter=tap "tests/acceptance/*.test.mjs"` - drives markdown files under `docs/`; runs
- suite baseline: green for this plan's oracle (21 walkthrough tests) and `workflow-check`; the 32 red `workflow-core` tests (R126-R129, Q-clean-mutation-pass, Q-bounded-mutation-repair) are `workflow-core` P10's locked tests awaiting its in-progress cards, so this plan's Gate suite excludes `.github/tools/workflow-core/tests/`
- mutation: unsupported for node - no mutation Language Add-on installed
- in place: all three walkthroughs (`docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`) run on `calc-repl` with shared v1 + Day-2 prompts and PowerShell verification, covered by `tests/acceptance/p01-s01.test.mjs`, `p01-s02.test.mjs`, and `p01-s03.test.mjs`; they still describe the old Workflow Core: `/pull-work` alone plans and holds Checkpoints, bug intake is `/pull-work calc-repl bug:`, Part 1.3 copies `mutation-testing`, Part 2 wires the mutation Gate by hand (`mutation-addon.mjs` tip, `dotnet stryker` example), there is no `/agents-md` Stack step, and Harness steps say `Copilot Chat` and `new chat`
- gap to spec: R25 partial, R26 partial, R27 partial, R28 partial, Q-cross-stack-consistency partial, Q-zero-stale-workflow-core-refs

## Decisions pinned by the plan
- acceptance tests live in `tests/acceptance/` at the repo root so `.github/` is untouched (spec External Constraint).
- all three walkthroughs share one exact Part 3 Step 1 `/brain-storm` starter prompt (differing only by stack label: `Node.js`, `Node.js TypeScript`, `C# .NET`), one five-line Step 4 PowerShell here-string (`2 + 3 * 4`, `7 / 2`, `10 / 0`, `2 + * 3`, `exit`), one Part 4 v1 bug report (`/work-planner calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5`), and one Part 4 combined evolution prompt (unary negatives, parentheses, `^` integer exponents with negative-exponent error).
- P02 widens, never tightens, the P01 assertions the spec superseded, so P01 tests pass before and after the P02 doc edits; P02 scenarios alone assert the current Workflow Core wording.
- the `/agents-md` step is the last subsection of each walkthrough's Part 2; each Part names the Harness once as `your Harness (Copilot CLI or Claude Code)`, and every new Conversation is a `fresh Conversation`.

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Migrate all three walkthroughs to calc-repl | completed | R24, R25, R26, R27, R28, Q-cross-stack-consistency, Q-zero-stale-featured-app-leaks, Q-powershell-copy-pasteability | [phase-01](phase-01.md) |
| P02 | Align all three walkthroughs with the current Workflow Core | in progress | R25, R26, R27, R28, Q-cross-stack-consistency, Q-zero-stale-workflow-core-refs | [phase-02](phase-02.md) |

## P02 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | Widen superseded assertions in p01-s01 | completed |
| S02 | Widen superseded assertions in p01-s02 | completed |
| S03 | Widen superseded assertions in p01-s03 | completed |
| S04 | Project setup matches the current Workflow Core | completed |
| S05 | Part 3 Step 3 runs the /work-planner -> /pull-work loop | completed |
| S06 | Day-2, Quick Reference, and Harness naming match the current Workflow Core | blocked |
