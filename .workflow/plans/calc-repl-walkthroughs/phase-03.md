# P03 - Trace the stale-reference threshold under its spec ID

- **Outcome:** the passing test for the spec threshold "Zero stale Workflow Core references" carries the spec-derived ID `Q-zero-stale-workflow-core-references`, so traceability and `plan-check` count the threshold as covered.
- **Covers:** Q-zero-stale-workflow-core-references
- **Invariants:**
  - The stale-reference test body stays unchanged: the six stale strings (`/pull-work calc-repl bug:`, `mutation-testing`, `protocol.md`, `mutation-addon.mjs`, `Mutation command`, `Copilot Chat`) and the assertion that they occur 0 times across all three walkthroughs.
  - Acceptance tests live in `tests/acceptance/*.test.mjs` (`node:test`, zero dependencies) and never modify `.github/`; `docs/` stays unchanged.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[Q-zero-stale-workflow-core-references]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` (excludes `workflow-core` tests: they belong to the `workflow-core` plan, and this plan edits only `docs/` and its own tests)
  - traceability: `node -e "import {spawnSync} from 'node:child_process'; import {writeFileSync,unlinkSync} from 'node:fs'; import {tmpdir} from 'node:os'; import {join} from 'node:path'; const f=join(tmpdir(),'calc-repl-p03.tap'); const r=spawnSync(process.execPath,['--test','--test-reporter=tap','tests/acceptance/*.test.mjs'],{encoding:'utf8'}); writeFileSync(f,r.stdout); const t=spawnSync(process.execPath,['.github/tools/workflow-core/scripts/trace.mjs','--tap',f,...process.argv.slice(1)],{stdio:'inherit'}); unlinkSync(f); process.exit(t.status??1);" Q-zero-stale-workflow-core-references`
  - lock: `git diff --exit-code <Tests locked> -- tests/acceptance`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Retag the stale-reference test with its spec ID

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the stale-reference test in `tests/acceptance/p02-s06.test.mjs` is titled `[Q-zero-stale-workflow-core-references] no walkthrough keeps a stale Workflow Core reference` and still passes.
- **Depends on:** none
- **Tier:** main - a one-line test-title change whose work is the approved diff; no engineer dispatch
- **Review:** none
- **Restores:** Q-zero-stale-workflow-core-references (owned by P02 S06) - closing hold: the spec-derived ID had no traced test because the test was tagged `[Q-zero-stale-workflow-core-refs]`
- **Acceptance tests:** `tests/acceptance/p02-s06.test.mjs`
- **Files:** edit `tests/acceptance/p02-s06.test.mjs`
- **Patterns:** `tests/acceptance/p02-s06.test.mjs:226 - the test title to retag`
- **Decisions:**
  - Only the tag in the title changes: `[Q-zero-stale-workflow-core-refs]` becomes `[Q-zero-stale-workflow-core-references]`; the rest of the title and the whole test body stay byte-identical.
- **Do not:** edit `docs/**`, `.github/**`, the spec, or any other test.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="Q-zero-stale-workflow-core-references" "tests/acceptance/*.test.mjs"` exits 0; targets Q-zero-stale-workflow-core-references; 1 target test runs.
- **Stop and report if:** a file outside Files must change; the retagged test fails; same failure after 3 attempts.
