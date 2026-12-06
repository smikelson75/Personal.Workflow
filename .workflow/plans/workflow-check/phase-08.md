# P08 - Old term on several Retired lines

- **Outcome:** a Glossary that lists one old term on several Retired lines fails with a `vocabulary/glossary-conflict` error at each later line, while Sessions are exempted from that term up to the earliest Session any of those lines validly names, and each use of the term is reported once.
- **Covers:** R4 (old term on several Retired lines only), R85 (several Retired lines for one old term only)
- **Invariants:**
  - `R` = `.github/tools/workflow-check`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Old terms compare case-insensitively (`toLowerCase()`); Session names compare in ordinal string order.
  - Acceptance tests spawn the CLI through `R/tests/support/harness.mjs` `runCheck` from a temp Workflow Folder.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R4-13]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs"`
  - traceability: `node .github/tools/workflow-check/scripts/trace.mjs R4-13 R4-14 R85-05 R85-06 R85-07 R85-08 R85-09`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-check/tests`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Conflict for an old term on several Retired lines

- **Kind:** build
- **Goal:** `vocabulary/glossary-conflict` reports one error at each Retired line whose old term (case-insensitive) already appeared on an earlier Retired line.
- **Depends on:** none
- **Tier:** junior - one more loop beside the existing conflict loops in the same rule
- **Review:** none
- **Scenarios:**
  - R4-13: Given Retired lines, in this order, `` - `Ledger` -> `Review Record` - ... Retired by `context-2026-11-28-1748.md`. `` and `` - `ledger` -> `Executive Summary` - ... Retired by `context-2026-11-26-1201.md`. `` and no Session using either term, when run, then exactly one `vocabulary/glossary-conflict` error at the second line and exit code 1 (failure)
  - R4-14: Given three valid Retired lines for `Ledger`, `LEDGER`, and `ledger`, when run, then `vocabulary/glossary-conflict` errors at the second and third lines only (failure)
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p08-s01.test.mjs`
- **Files:** edit `.github/tools/workflow-check/src/rules/vocabulary-conflict.mjs`
- **Patterns:** `R/src/rules/vocabulary-conflict.mjs:13 - the seen-Set loop over terms that flags the later duplicate`
- **Decisions:**
  - Add, after the existing `for (const item of retired)` loop, a loop over `retired` in Glossary order with a `seenOld` Set of `lower(item.old)`: when `seenOld` already has it, push `{ path: doc.path, line: item.line, message: \`Retired term ${item.old} is on more than one Retired line\` }`; then add it.
  - The first line for an old term never gets this Finding; the existing Term and Avoid checks are unchanged.
- **Do not:** edit `R/tests/**`, `R/src/retirement.mjs`, or any other rule file; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R4-13, R4-14; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S02 - Earliest valid retiring Session and one Finding per use

- **Kind:** build
- **Goal:** with one old term on several Retired lines, the exemption runs up to the earliest Session any line validly names, whatever the lines' order, and each use or definition yields at most one Finding for that term.
- **Depends on:** S01
- **Tier:** junior - small, fully pinned changes to three existing functions
- **Review:** none
- **Scenarios:**
  - R85-05: Given Sessions `context-2026-11-26-1201.md`, `context-2026-11-26-1519.md`, `context-2026-11-28-1748.md`, Retired lines in this order `Ledger` by `context-2026-11-28-1748.md` and `ledger` -> `Executive Summary` by `context-2026-11-26-1201.md`, and Sessions 1201 and 1519 each writing "the Ledger", when run, then the Findings are exactly one `vocabulary/glossary-conflict` error at the second Retired line and one `vocabulary/retired-term` warning at the 1519 line, exit code 1 (failure)
  - R85-06: Given the R85-05 folder with the two Retired lines in the opposite order, when run, then the Findings are exactly one `vocabulary/glossary-conflict` error at the second Retired line and one `vocabulary/retired-term` warning at the 1519 line (failure)
  - R85-07: Given Retired lines `Ledger` by `context-2026-11-27-0000.md` (no such file) then `Ledger` by `context-2026-11-28-1748.md`, and `context-2026-11-26-1519.md` declaring `` `Ledger` - ... `` in its Language section, when run, then the Findings are exactly `chain/broken-link` at the first Retired line and `vocabulary/glossary-conflict` at the second (failure)
  - R85-08: Given two Retired lines for `Ledger` both naming missing Sessions and `context-2026-11-26-1519.md` declaring `` `Ledger` - ... ``, when run, then `chain/broken-link` at both lines, `vocabulary/glossary-conflict` at the second, and `vocabulary/missing-term` at the 1519 declaration (failure)
  - R85-09: Given Retired lines for `Ledger` and `ledger` and a Glossary Term whose definition uses "ledger", when run, then exactly one `vocabulary/retired-in-definition` error at that Term line, besides the conflict error (failure)
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p08-s02.test.mjs`
- **Files:** edit `.github/tools/workflow-check/src/retirement.mjs`; edit `.github/tools/workflow-check/src/rules/vocabulary-retired.mjs`; edit `.github/tools/workflow-check/src/rules/vocabulary-definition.mjs`
- **Patterns:** `R/src/retirement.mjs:3 - retirements() map keyed by lowercased old term`
- **Decisions:**
  - `retirements()` keeps its signature and Map shape (`lowercased old term -> Session name | null`). For each key it keeps the smallest valid `retiredBy` by ordinal string compare (`a < b`); a line with no valid Session sets `null` only when the key has no value yet and never replaces a string.
  - `vocabulary-retired.mjs` and `vocabulary-definition.mjs` build `entries` deduplicated by `old.toLowerCase()`, keeping the first spelling in Glossary order (that spelling is the one shown in messages).
  - `isExempt` and `vocabulary-missing.mjs` are unchanged.
- **Do not:** edit `R/tests/**` or `R/src/rules/vocabulary-conflict.mjs`; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R85-05, R85-06, R85-07, R85-08, R85-09; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.
