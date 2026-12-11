# P21 - `/retire-product` sweeps only lines that name the Product

- **Outcome:** `/retire-product`'s leftover-reference scan matches an outgoing `Oracle` path only as a whole repository-root path, reports lines that match only an `Oracle` path instead of sweeping them, and accepts a folder row as an override; the locked `[Q-suite-preservation]` check no longer requires root `tests/acceptance`, which only `calc-repl-walkthroughs` used.
- **Covers:** R141 (whole-path `Oracle` matching, Oracle-only lines are `report`, folder-row overrides)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`; `B` = `.github/skills/retire-product/scripts/blast-radius.mjs`; `A` = `.github/skills/retire-product/scripts/retire-apply.mjs`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; run from the Project Repo root.
  - Every plan run stays read-only: before `apply`, 0 files change, no branch is created, and `HEAD` does not move.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R141-26]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
  - git fixtures: temp repos from `C/support/harness.mjs` `tempRepo()`; scripts run with `repo.run(<script>, args)`; a no-target fixture has Product `calc` (`Oracle` `tests/acceptance`, `Next: done`) beside `workflow-core` (`Oracle` `.github/tools/workflow-core/tests`).
- **Not expressible:** none
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/workflow-core/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-21.md R141-26 R141-27 R141-28 R141-29`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Sweep only lines that name the outgoing Product

- **Kind:** build
- **Goal:** The leftover-reference scan and the sweep treat an outgoing `Oracle` path as a whole repository-root path, list lines that match only an `Oracle` path as `report` rows, rewrite or remove only lines that name the slug, `<slug>-spec.md`, or `.workflow/plans/<slug>`, and accept a printed folder row in `--override`. The implementation is on `main` at `8430afc`; this card confirms it against the locked tests.
- **Depends on:** none
- **Tier:** junior - the behavior already exists at `8430afc`; the card only confirms it
- **Review:** required - test literal in product code
- **Scenarios:**
  - R141-26: Given `calc` (Oracle `tests/acceptance`, no target) and `.workflow/plans/workflow-core/phase-01.md` holding the line `- suite: \`node --test ".github/tools/workflow-core/tests/acceptance/*.test.mjs"\``, when `blast-radius.mjs plan calc` runs, then exit 0 and `Leftover references:` has no row for `.workflow/plans/workflow-core/phase-01.md`.
  - R141-27: Given that fixture plus `docs/layout.md` holding `Verifies the \`tests/acceptance\` layout.` and `.workflow/specs/workflow-core-spec.md` holding `- Companion: [calc-spec.md](calc-spec.md)` on line 3, when the plan runs, then `- docs/layout.md (1): lines 1 - report` and `- .workflow/specs/workflow-core-spec.md (1): lines 3 - sweep` are printed and no `- sweep` row names `docs/layout.md`.
  - R141-28: Given that fixture, when `retire-apply.mjs apply calc` runs, then exit 0, `docs/layout.md` and `.workflow/plans/workflow-core/phase-01.md` are byte-identical to `main`, and `.workflow/specs/workflow-core-spec.md` no longer contains `calc-spec.md`.
  - R141-29: Given that fixture with `tests/acceptance/a.test.mjs` and `tests/acceptance/b.test.mjs`, when the plan runs with `--override "tests/acceptance -> keep"`, then exit 0, `Keep:` lists `- tests/acceptance/a.test.mjs` and `- tests/acceptance/b.test.mjs`, and `Drop:` has no `- tests/acceptance` row.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p21-s01.test.mjs`
- **Files:** edit `.github/skills/retire-product/scripts/blast-radius.mjs`; edit `.github/skills/retire-product/scripts/retire-apply.mjs`; edit `tests/unit/blast-radius.test.mjs`
- **Patterns:** `C/tests/acceptance/p16-s01.test.mjs` `setupFoldRepo` for fixtures; `C/tests/acceptance/p17-s02.test.mjs:310` for a no-target `apply`.
- **Decisions:**
  - `oracleRefPattern(oraclePath)` in `B`: an `Oracle` path matches when not preceded by a word character, `.`, `-`, `/`, or `\`, and not followed by a word character, `-`, or `.` plus a word character.
  - `namesProduct(line, slug)` in `B`: true when the line contains the slug, `<slug>-spec.md`, or `.workflow/plans/<slug>`.
  - A file with both kinds of lines prints one `sweep` row and one `report` row.
  - A folder row in `--override` applies to every outgoing file under it; `-> keep` on a folder leaves its support files to the suites that use them.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change the `Leftover references:` row format; add dependencies.
- **Done when:** `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/unit/*.test.mjs"` exits 0; targets R141-26, R141-27, R141-28, R141-29; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; an existing `[R141-*]`, `[R142-*]`, or `[R143-*]` test fails; the same failure after 3 attempts

## S02 - `[Q-suite-preservation]` runs only the suites that still exist

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Defect: `[Q-suite-preservation]` in `glossary-alignment-p02-s04.test.mjs` requires root `tests/acceptance`, which the `calc-repl-walkthroughs` retirement removes; check only the remaining acceptance suites.
- **Restores:** `Q-suite-preservation`; gate finding: `retire-land.mjs verify calc-repl-walkthroughs` stops with `new-sibling-failure` on this test.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/glossary-alignment-p02-s04.test.mjs`
- **Decisions:** the test keeps its `[Q-suite-preservation]` tag and checks `.github/tools/workflow-check/tests/acceptance` and `.github/tools/workflow-core/tests/acceptance` only; every other test in the file is unchanged.
