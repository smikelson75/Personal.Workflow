# workflow-check plan

- Spec: [workflow-check-spec.md](../../specs/workflow-check-spec.md)
- Lane: standard
- Next: P08 S02
- Tests locked: `050d725`
- Oracle: `.github/tools/workflow-check/tests`
- Phase base: `050d725`
- Reconciled: `e13a668cb56910ff41a79dffbead592d3e98bc20`

## Current state
- stack: Node ES modules under `.github/tools/workflow-check/` (`R`); runtimes on the machine: node 25.9, python 3.13, dotnet 10, pwsh 7.6.
- harness: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` (quoted glob; a directory argument fails on Node 25) - drives the CLI via `R/tests/support/harness.mjs`; runs
- suite baseline: green (117 tests); trace: `node R/scripts/trace.mjs <IDs>`
- mutation: unsupported for node - no mutation Language Add-on installed
- git repository on `main`; accepted ADR: [0001](../../adr/0001-node-runtime-for-workflow-check.md)
- in place: CLI with folder discovery, Finding formatting/sorting/summary, exit codes, Rule registry `R/src/rules/index.mjs` (folder rules, Session header and body Rules)
- in place (P02): Glossary structure, Chain model `R/src/chain.mjs`, Chain Rules, file argument, warnings-only exit
- in place (P03-P05): vocabulary and excess Rules, skill command checks, required sections by Size
- in place (P06): `Retired by` format and broken-link check, retirement lookup `R/src/retirement.mjs` (Session-ordered exemptions), per-term Language declarations `R/src/language-terms.mjs`, `vocabulary/retired-in-definition`, 150-Term Glossary limit, LANGUAGE-FORMAT `Retired by` skeleton
- in place (P07): `[Q-speed]` checks the process's CPU time via the `R/tests/support/cpu-time.mjs` preload
- gap to spec: R4 partial, R85 partial

## Decisions pinned by the plan
- runtime: Node (zero dependencies, ES modules `.mjs`, built-in `node:test`); invoked `node .github/tools/workflow-check/bin/workflow-check.mjs [file]`; tool root `.github/tools/workflow-check/` (called `R` in cards)
- a missing section is anchored at line 1 (the spec's "heading line" has no heading to point at)
- Speed CPU time: a `--import` preload (`R/tests/support/cpu-time.mjs`) writes `process.cpuUsage()` user plus system at process exit to the file named by env `WFCHECK_CPU_FILE`; the same on Windows and Linux

## Carry-forward
- the Home Repo copy of `brain-storm/references/LANGUAGE-FORMAT.md` under `$WORKFLOW_HOME` was deliberately not edited in P06 (S09); it still shows the Retired line without `Retired by` until synced
- `pull-work/scripts/card-check.mjs` matches a Card's `Files` paths literally, so a path written with the `R/` alias is reported as `outside Files`; write `Files` with repo-relative paths

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Run, report, Session structure | completed | R1, R2, R6, R7, R9, R10, Q-agent-readable-output | [phase-01](phase-01.md) |
| P02 | Glossary structure, Chain, file argument | completed | R3, R6, R8 | [phase-02](phase-02.md) |
| P03 | Vocabulary and Excess | completed | R4, R5 | [phase-03](phase-03.md) |
| P04 | Skill integration and qualities | completed | R10 (no stdin/network), R11, R12, Q-speed, Q-determinism | [phase-04](phase-04.md) |
| P05 | Size-based sections and reword-proof skill checks | completed | R18 | [phase-05](phase-05.md) |
| P06 | Retirement-aware vocabulary | completed | R85, R86, R87, R88, R89, R90, R91, R2, R3, R4, R5, Q-repo-baseline-r85-r91 | [phase-06](phase-06.md) |
| P07 | Speed measured as CPU time | completed | Q-speed | [phase-07](phase-07.md) |
| P08 | Old term on several Retired lines | in progress | R4, R85 | [phase-08](phase-08.md) |

## P08 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | Conflict for an old term on several Retired lines | completed |
| S02 | Earliest valid retiring Session and one Finding per use | ready |
