# Calc REPL Walkthroughs plan

- Spec: [calc-repl-walkthroughs-spec.md](../../specs/calc-repl-walkthroughs-spec.md)
- Lane: standard
- Next: carry-forward
- Tests locked: `19bebcf`
- Oracle: `tests/acceptance`
- Phase base: `19bebcf`
- Reconciled: `57ee9c9c7f565930747ff5a41a9f56e2790fcd4f`

## Current state
- stack: Markdown walkthrough docs under `docs/`; acceptance tests in Node ES modules (`.mjs`, built-in `node:test`, zero dependencies) under `tests/acceptance/`, reusing `.github/tools/workflow-core/support/harness.mjs` read-only.
- harness: `node --test --test-reporter=tap "tests/acceptance/*.test.mjs"` - drives markdown files under `docs/`; runs
- suite baseline: green for this plan's oracle (42 walkthrough tests) and `workflow-check` (166 tests in the Gate suite); the `workflow-core` tests stay outside this plan's Gate suite (owned by the `workflow-core` plan)
- mutation: unsupported for node - no mutation Language Add-on installed
- in place: all three walkthroughs (`docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`) run on `calc-repl` and match the current Workflow Core: add-on-only Part 1.3 copy, `/<stryker add-on> baseline` writing `mutation.workflow.json`, an `/agents-md` Stack step, the `/work-planner calc-repl` -> `/pull-work calc-repl` loop until `Next: done`, `/work-planner calc-repl bug:` intake with the four-step evolution pass, and Harness (Copilot CLI or Claude Code) naming; covered by `tests/acceptance/p01-s01..s03.test.mjs` and `p02-s04..s06.test.mjs`
- gap to spec: Q-zero-stale-workflow-core-references

## Decisions pinned by the plan
- acceptance tests live in `tests/acceptance/` at the repo root so `.github/` is untouched (spec External Constraint).
- all three walkthroughs share one exact Part 3 Step 1 `/brain-storm` starter prompt (differing only by stack label: `Node.js`, `Node.js TypeScript`, `C# .NET`), one five-line Step 4 PowerShell here-string (`2 + 3 * 4`, `7 / 2`, `10 / 0`, `2 + * 3`, `exit`), one Part 4 v1 bug report (`/work-planner calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5`), and one Part 4 combined evolution prompt (unary negatives, parentheses, `^` integer exponents with negative-exponent error).
- P02 widens, never tightens, the P01 assertions the spec superseded, so P01 tests pass before and after the P02 doc edits; P02 scenarios alone assert the current Workflow Core wording.
- the `/agents-md` step is the last subsection of each walkthrough's Part 2; each Part names the Harness once as `your Harness (Copilot CLI or Claude Code)`, and every new Conversation is a `fresh Conversation`.

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Migrate all three walkthroughs to calc-repl | completed | R24, R25, R26, R27, R28, Q-cross-stack-consistency, Q-zero-stale-featured-app-leaks, Q-powershell-copy-pasteability | [phase-01](phase-01.md) |
| P02 | Align all three walkthroughs with the current Workflow Core | completed | R25, R26, R27, R28, Q-cross-stack-consistency, Q-zero-stale-workflow-core-refs | [phase-02](phase-02.md) |

## Carry-forward
- ID mismatch (closing hold from P02 completion): the spec threshold "Zero stale Workflow Core references" derives the ID `Q-zero-stale-workflow-core-references`, but the plan, P02 cards, and locked test `tests/acceptance/p02-s06.test.mjs` use `Q-zero-stale-workflow-core-refs`. The behavior is tested and passes (all six stale strings occur 0 times across the three walkthroughs); only the ID does not trace, so `plan-check` holds `Next: done`. Align the ID (spec label or test title) and close the plan.
