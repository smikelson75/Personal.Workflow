# P05 - Name Phase Review with its Glossary label in the Part 4 bug example

- **Outcome:** each walkthrough's Part 4 Day-2 bug example says `/work-planner` shows the reproducing acceptance test "at Phase Review", the Glossary Checkpoint label, and no walkthrough says "Phase Review Checkpoint".
- **Covers:** R27 (rule 1 Checkpoint label only)
- **Invariants:**
  - Keep each walkthrough's five-part structure (`## Simple CLI Ideas`, `## Part 1`-`## Part 4`, `## Quick Reference`), `calc-repl` zero runtime dependencies, and Windows PowerShell with backslash (`\`) paths.
  - Keep every P01-P04 pinned prompt, block, and sentence verbatim except the one Part 4 sentence named in S01, including the `/work-planner calc-repl bug: chained subtraction like 10 - 3 - 2 returns 9 instead of 5` block.
  - Acceptance tests live in `tests/acceptance/*.test.mjs` (`node:test`, zero dependencies) and never modify `.github/`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R27-08]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` (excludes `workflow-core` tests: they belong to the `workflow-core` plan, and this plan edits only `docs/` and its own tests)
  - traceability: `node -e "import {spawnSync} from 'node:child_process'; import {writeFileSync,unlinkSync} from 'node:fs'; import {tmpdir} from 'node:os'; import {join} from 'node:path'; const f=join(tmpdir(),'calc-repl-p05.tap'); const r=spawnSync(process.execPath,['--test','--test-reporter=tap','tests/acceptance/*.test.mjs'],{encoding:'utf8'}); writeFileSync(f,r.stdout); const t=spawnSync(process.execPath,['.github/tools/workflow-core/scripts/trace.mjs','--tap',f,...process.argv.slice(1)],{stdio:'inherit'}); unlinkSync(f); process.exit(t.status??1);" R27-08 R27-09 R27-10 R27-11`
  - lock: `git diff --exit-code <Tests locked> -- tests/acceptance`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Part 4 bug example names Phase Review

- **Kind:** build
- **Goal:** the Part 4 Day-2 bug example in all three walkthroughs says the reproducing acceptance test is shown "at Phase Review".
- **Depends on:** none
- **Tier:** junior - one pinned literal replacement in three files
- **Review:** required - changes a Product Interface (the walkthrough docs)
- **Scenarios:**
  - R27-08: Given `docs/walkthrough-node.md`, when Part 4 is inspected, then the prose line containing `writes a reproducing acceptance test` also contains `shows it at Phase Review for your` `` `approve all` ``, and the file holds 0 occurrences of `Phase Review Checkpoint` (case-insensitive).
  - R27-09: the same as R27-08 for `docs/walkthrough-typescript.md`.
  - R27-10: the same as R27-08 for `docs/walkthrough-csharp.md`.
  - R27-11: Given a copy of `docs/walkthrough-node.md` whose Part 4 bug sentence reads `shows it at the Phase Review Checkpoint for your` `` `approve all` ``, when checked with the R27-08 check, then it is rejected (failure).
- **Acceptance tests:** `tests/acceptance/p05-s01.test.mjs`
- **Files:** edit `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`
- **Patterns:** `docs/walkthrough-node.md:324 - Part 4 bug example sentence`; `docs/walkthrough-typescript.md:330` and `docs/walkthrough-csharp.md:328` - the same sentence
- **Decisions:**
  - In each file replace `shows it at the Phase Review Checkpoint for your` with `shows it at Phase Review for your`. The rest of the sentence stays byte-identical, so it reads: "`/work-planner` routes to Defect mode, writes a reproducing acceptance test, and shows it at Phase Review for your `approve all`. Then run `/pull-work calc-repl` in a fresh Conversation: it fixes the defect, runs the Gate, and commits."
- **Do not:** edit any other line of the three walkthroughs, `tests/acceptance/**`, `tests/glossary-alignment/**`, or `.github/**`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R27-" "tests/acceptance/*.test.mjs"` exits 0; targets R27-08, R27-09, R27-10, R27-11 and keeps R27-01 to R27-07 green; 4 target tests run.
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.
