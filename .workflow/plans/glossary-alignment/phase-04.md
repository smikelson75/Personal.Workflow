# P04 - Reconcile Glossary size warning, engineer agents, and route.mjs Preflight

- **Outcome:** the locked tests match the reconciled spec: the Glossary has no term cap and `excess/glossary-size` warnings never fail; `junior-engineer` and `senior-engineer` replace `coder` in the R32 and R34 checks; R33's Preflight checks drive `route.mjs`, whose missing-Glossary redirect comes before the `bug:` redirect.
- **Covers:** R29 (term cap and warnings only), R32 (engineer agents only), R33 (Preflight order and `bug:` only), R34 (engineer agents only), Q-zero-workflow-check-errors
- **Invariants:**
  - Only the expectations of `[R29-01]`, `[Q-zero-workflow-check-errors]`, `[R32-03]`, `[R33-03]`, `[R33-06]`, and `[R34-03]` change; every other test stays byte-identical.
  - No product file changes: `route.mjs`, `.github/agents/junior-engineer.agent.md`, and `.github/agents/senior-engineer.agent.md` already meet the reconciled spec.
- **Harness:**
  - run: `node --test --test-reporter=tap "tests/glossary-alignment/*.test.mjs"`; select `--test-name-pattern "<ids>"`
  - tag: test title starts with `[R29-01]`, `[Q-zero-workflow-check-errors]`, `[R32-03]`, `[R33-03]`, `[R33-06]`, or `[R34-03]`
  - count: `# pass N` and `# fail N` TAP summary lines
  - assert: `^\s*(assert\.|test\()`
- **Gate:**
  - suite: `node --test --test-reporter=tap "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/glossary-alignment/*.test.mjs" | node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/glossary-alignment/phase-01.md R29-01 Q-zero-workflow-check-errors`
  - lock: `git diff --exit-code <Tests locked> -- tests/glossary-alignment`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Drop the Glossary cap and allow warning Findings

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R29-01]` passes with any number of terms, and `[Q-zero-workflow-check-errors]` passes when `.workflow/language.md` has only warning Findings; both still fail on a missing added term, a merged `Slice Card`, or any error Finding on `.workflow/language.md`.
- **Depends on:** none
- **Tier:** main - changes locked assertions
- **Review:** none
- **Restores:** R29-01, Q-zero-workflow-check-errors (spec reconciled; the locked `<= 40` cap and the ban on `excess/glossary-size` contradict workflow-check R90)
- **Acceptance tests:** `tests/glossary-alignment/p01-s01.test.mjs`
- **Files:** none
- **Decisions:**
  - `[R29-01]`: drop the `names.length <= 40` assertion; keep the 13 added terms present, no `Slice Card`, and the `Language Add-on` `Code:` check.
  - `[Q-zero-workflow-check-errors]`: remove `excess/glossary-size` from the banned Finding ids (it is a warning); keep exit `0`, `0 errors`, and the other four error ids; retitle to `... zero errors and no Glossary error findings`.
- **Do not:** change any other test or fixture
- **Done when:** `node --test --test-reporter=tap "tests/glossary-alignment/p01-s01.test.mjs"` exits 0

## S02 - Engineer agents and route.mjs Preflight in the contract tests

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R32-03]`, `[R33-03]`, `[R33-06]`, and `[R34-03]` check `junior-engineer` and `senior-engineer` instead of `coder`, and check R33's Preflight through `route.mjs`, with the missing-Glossary redirect before the `bug:` redirect.
- **Depends on:** none
- **Tier:** main - changes locked assertions
- **Review:** none
- **Restores:** R32-03, R33-03, R33-06, R34-03 (spec reconciled; `coder` replaced by the engineer agents, and pull-work Preflight now runs `route.mjs` per workflow-core R93)
- **Acceptance tests:** `tests/glossary-alignment/p02-s02.test.mjs`, `tests/glossary-alignment/p02-s03.test.mjs`, `tests/glossary-alignment/p02-s04.test.mjs`
- **Files:** none
- **Decisions:**
  - `[R32-03]`: the key-file list replaces `.github/agents/coder.agent.md` with `.github/agents/junior-engineer.agent.md` and `.github/agents/senior-engineer.agent.md`.
  - `[R34-03]`: one test per engineer agent (`junior-engineer`, `senior-engineer`), each with no `language.md` and no `glossary` match; title `[R34-03] <name> stays closed-world: no language.md or glossary mention`.
  - `[R33-03]`: keep the `Required input` line before `## Preflight`; Preflight must contain `node .github/skills/pull-work/scripts/route.mjs pull-work` and name the Glossary among the checks; drop the `parse-args.mjs`/`glossary-check.mjs`/`reconcile-check.mjs` order and the in-prose message checks (order moves to `[R33-06]`).
  - `[R33-06]`: in an empty temp git repo without `.workflow/language.md`: `route.mjs pull-work bug:` exits 2 with stderr exactly `/work-planner [<slug>] bug: <description>`; `route.mjs pull-work calc bug: total ignores negatives` exits 3 with stdout exactly the missing-Glossary message and no `/work-planner`; both leave only `.git` in the directory.
- **Do not:** change any other test or fixture
- **Done when:** `node --test --test-reporter=tap "tests/glossary-alignment/*.test.mjs"` exits 0
