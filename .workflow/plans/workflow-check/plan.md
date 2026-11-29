# workflow-check plan

- Spec: [workflow-check-spec.md](../../specs/workflow-check-spec.md)
- Lane: standard
- Next: fixture repair S08
- Tests locked: `3e7b633`
- Oracle: `.github/tools/workflow-check/tests`
- Phase base: `3e7b633`
- Reconciled: `4a67ae1b978c3c7229997a4702b3349fe120991e`

## Current state
- stack: Node ES modules under `.github/tools/workflow-check/` (`R`); runtimes on the machine: node 25.9, python 3.13, dotnet 10, pwsh 7.6.
- harness: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` (quoted glob; a directory argument fails on Node 25) - drives the CLI via `R/tests/support/harness.mjs`; runs
- suite baseline: green (89 tests); trace: `node R/scripts/trace.mjs <IDs>`
- mutation: unsupported for node - no mutation Language Add-on installed
- git repository on `main`; accepted ADR: [0001](../../adr/0001-node-runtime-for-workflow-check.md)
- in place: CLI with folder discovery, Finding formatting/sorting/summary, exit codes, Rule registry `R/src/rules/index.mjs` (folder rules, Session header and body Rules)
- in place (P02): Glossary structure, Chain model `R/src/chain.mjs`, Chain Rules, file argument, warnings-only exit
- in place (P03-P05): vocabulary and excess Rules, skill command checks, required sections by Size
- in place (repo data): `.workflow/language.md` already holds the R88 Terms and the two Retired lines with `Retired by`
- gap to spec: R85, R86, R87, R88, R89, R90, R91, Q-repo-baseline-r85-r91

## Decisions pinned by the plan
- runtime: Node (zero dependencies, ES modules `.mjs`, built-in `node:test`); invoked `node .github/tools/workflow-check/bin/workflow-check.mjs [file]`; tool root `.github/tools/workflow-check/` (called `R` in cards)
- a missing section is anchored at line 1 (the spec's "heading line" has no heading to point at)

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Run, report, Session structure | completed | R1, R2, R6, R7, R9, R10, Q-agent-readable-output | [phase-01](phase-01.md) |
| P02 | Glossary structure, Chain, file argument | completed | R3, R6, R8 | [phase-02](phase-02.md) |
| P03 | Vocabulary and Excess | completed | R4, R5 | [phase-03](phase-03.md) |
| P04 | Skill integration and qualities | completed | R10 (no stdin/network), R11, R12, Q-speed, Q-determinism | [phase-04](phase-04.md) |
| P05 | Size-based sections and reword-proof skill checks | completed | R18 | [phase-05](phase-05.md) |
| P06 | Retirement-aware vocabulary | in progress | R85, R86, R87, R88, R89, R90, R91, R2, R3, R4, R5, Q-repo-baseline-r85-r91 | [phase-06](phase-06.md) |

## P06 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | Retired lines name their retiring Session | ready |
| S02 | A Retired by naming a missing Session is a broken link | ready |
| S03 | Every term a Language bullet declares is checked | ready |
| S04 | Retirements apply only to Sessions after the retiring one | ready |
| S05 | Glossary definitions never use a retired term | ready |
| S06 | Glossary size warns above 150 Terms | ready |
| S07 | Retire the 40-Term scenarios | completed |
| S08 | Locked Retired-line fixtures name their retiring Session | planned |
| S09 | LANGUAGE-FORMAT shows Retired by | ready |
| S10 | This repo's Glossary and Sessions meet the baseline | ready |
