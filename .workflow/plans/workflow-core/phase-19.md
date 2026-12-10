# P19 - Moved suites keep their relative paths

- **Outcome:** A suite that `/retire-product` moves into a target `Oracle` keeps every relative module, URL, and path reference pointing at the same repo file it pointed at before the move, so the moved suite passes R143's target-green check; a reference the move cannot keep stops the run as `retire-step-failed` and rolls back.
- **Covers:** R142 (Move suites, `retire-step-failed`), R143 (target suite includes moved suites)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`; `A` = `.github/skills/retire-product/scripts/retire-apply.mjs`; `P` = `.github/skills/retire-product/scripts/suite-paths.mjs`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; run from the Project Repo root.
  - Scripts import sibling helpers via relative paths so they resolve identically in copy and Home layouts.
  - No file under `.github/skills/` (outside `.github/skills/retire-product/`), `.github/agents/*.agent.md`, or `.github/user-interaction.md` contains the literal substrings `retire-product` or `Retire Product`. No file under `.github/` spells a mutation tool name or the literal Project Repo agent-instructions file name.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R142-10]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
  - git fixtures: temp repos from `C/support/harness.mjs` `tempRepo()` (`git init -b main`) with local `user.name` / `user.email`; scripts run with `repo.run(<script>, args)`.
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-19.md R142-10 R142-11 R142-12 R142-13`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Rewrite relative references in moved suites

- **Kind:** build
- **Goal:** Defect: retire-apply.mjs moves test suites without fixing their relative paths, and it doesn't check them against the rules the target Product enforces on its own tests.
- **Depends on:** S02
- **Tier:** senior - new source-rewriting module with path resolution and failure categories inside the retirement rollback
- **Review:** required - parses untrusted input and overwrites files during a git-branch retirement
- **Scenarios:**
  - R142-10: Given an approved fold of `glossary-alignment` (`Oracle` `tests/ga`) into `workflow-core` (`Oracle` `.github/tools/workflow-core/tests` with an `acceptance/` folder) whose suite `tests/ga/s01.test.mjs` sets `const REPO = resolve(import.meta.dirname, '..', '..');`, when `retire-apply.mjs apply glossary-alignment into workflow-core` runs, then it exits 0, the moved `.github/tools/workflow-core/tests/acceptance/glossary-alignment-s01.test.mjs` holds `resolve(import.meta.dirname, '..', '..', '..', '..', '..')`, and `node --test` on it passes.
  - R142-11: Given that fold where `tests/ga/s01.test.mjs` imports `'../../tools/lib.mjs'` (unmoved) statically and dynamically, imports the moved `'./helper.mjs'`, sets `new URL('../../', import.meta.url)`, and holds the plain string `'../not-a-path'`, when apply runs, then the moved suite holds `'../../../../../tools/lib.mjs'` twice, `'./glossary-alignment-helper.mjs'`, and `new URL('../../../../../', import.meta.url)`, keeps `'../not-a-path'`, and `node --test` on it passes.
  - R142-12: Given that fold where `tests/ga/s01.test.mjs` imports `'./helper.mjs'` on line 2 and the Developer changed `tests/ga/helper.mjs` to `-> drop`, when apply runs with `--override "tests/ga/helper.mjs -> drop"`, then it exits 3 printing `retire-step-failed (move-suite-paths)` naming `tests/ga/s01.test.mjs`, `line 2`, and `tests/ga/helper.mjs is dropped`, no `workflow/retire-glossary-alignment` branch exists, and `HEAD` is on unchanged clean `main` (failure).
  - R142-13: Given that fold where `tests/ga/s01.test.mjs` sets `resolve(import.meta.dirname, 'fixtures')` on line 4 and `tests/ga/fixtures/a.json` moves, when apply runs, then it exits 3 printing `retire-step-failed (move-suite-paths)` naming `tests/ga/s01.test.mjs`, `line 4`, and `tests/ga/fixtures is a moved folder`, and rolls back as in R142-12 (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p19-s01.test.mjs`
- **Files:** create `.github/skills/retire-product/scripts/suite-paths.mjs`; edit `.github/skills/retire-product/scripts/retire-apply.mjs`; create `tests/unit/suite-paths.test.mjs`
- **Patterns:**
  - `.github/skills/retire-product/scripts/retire-apply.mjs:444 - step 2 suite loop where the rewrite is applied`
  - `.github/skills/retire-product/scripts/retire-apply.mjs:14 - RetireStepError(step, detail)`
  - `.github/skills/retire-product/scripts/blast-radius.mjs:385 - plan.suites entry shape { path, oraclePath, action, target, destPath }`
  - `tests/unit/glossary-model.test.mjs:1 - unit-test file layout under node:test`
- **Decisions:**
  - `P` exports `class SuitePathError extends Error` with fields `literal`, `target`, and `line` (the 1-based line of the reference's first literal in the original text), and `rewriteSuitePaths(text, { fromPath, toPath, moves, dropped, tracked, oracles })` returning the new text. Inputs are repo-relative posix paths: `moves` is a `Map` old path -> new path of every `action: 'move'` suite; `dropped` is a `Set` of every `action: 'drop'` path; `tracked` is the `Set` of `git ls-files` output; `oracles` is `plan.outgoingOracles`. `P` imports only `node:path`'s `posix`.
  - `A` builds `moves`, `dropped`, and `tracked` once, before the step 2 loop. For each moved suite whose `path` ends in `.mjs`, `.js`, or `.cjs`, it writes `rewriteSuitePaths(readFileSync(path, 'utf8'), {...})` to `destPath`; other moved files keep the byte copy. A `SuitePathError` becomes `new RetireStepError('move-suite-paths', \`cannot rewrite ${e.literal} in ${suite.path} line ${e.line}: ${e.target} is dropped\`)` or `... is a moved folder`, which the existing rollback handles.
  - Rewritten forms, and only these: (a) a quoted literal starting with `./` or `../` in `from '<lit>'`, `import '<lit>'`, `import('<lit>')`, or `new URL('<lit>', import.meta.url)`; (b) `resolve(` or `join(` whose first argument is exactly `import.meta.dirname`, `__dirname`, or `dirname(fileURLToPath(import.meta.url))`, followed by one or more quoted literal arguments: the maximal leading run of literal arguments is the reference. Template literals and every other string are unchanged.
  - Target: `T = posix.normalize(posix.join(posix.dirname(fromPath), <lit or segments>))` with no trailing `/`; repo root is `.`. `T` is kept as is (left unchanged in the text) unless it is `.`, a `tracked` file, or a folder holding a `tracked` file.
  - Mapping: `T` in `dropped` -> throw `SuitePathError` (`is dropped`). `T` a folder equal to or inside any `oracles` path -> throw (`is a moved folder`). `T` in `moves` -> `T' = moves.get(T)`; else `T' = T`.
  - Emit `rel = posix.relative(posix.dirname(toPath), T')`. Form (a): `rel` prefixed `./` unless it starts with `../`; `''` becomes `./`; a `/` is appended when the original ended in `/`; the original quote character is kept. Form (b): the consumed literals are replaced by `rel.split('/')` (or `['.']` when `rel` is `''`), each in the original quote character, joined by `, `.
  - `tests/unit/suite-paths.test.mjs` covers each form, the unchanged cases, and both `SuitePathError` kinds by importing `P` directly.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or any other test file outside `Files`; edit `blast-radius.mjs` (`destPath` stays `<target test dir>/<slug>-<basename>`); check moved suites against target test rules, sort support files, or write a file to more than one target (P20); add dependencies.
- **Done when:** `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" {regression-exclude}` exits 0; targets R142-10, R142-11, R142-12, R142-13; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; an existing `[R142-*]` or `[R143-*]` test fails; the same failure after 3 attempts

## S02 - Drop the helper by override and name the line in move-suite-paths stops

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** R142-12 and R142-13 match the reconciled spec: a support file a Move suite imports moves by default (R141), so R142-12 reaches `-> drop` through the Developer's override, and a `move-suite-paths` stop names the line (R142).
- **Depends on:** none
- **Tier:** main - test diff only, approved at Phase Review
- **Review:** none
- **Scenarios:** R142-12, R142-13 (as written in S01)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p19-s01.test.mjs`
- **Files:** edit `.github/tools/workflow-core/tests/acceptance/p19-s01.test.mjs`
- **Decisions:**
  - R142-12 runs `apply glossary-alignment into workflow-core --override "tests/ga/helper.mjs -> drop"` and also asserts stdout includes `line 2`.
  - R142-13 also asserts stdout includes `line 4`.
  - R142-10 and R142-11 are unchanged.
- **Do not:** change any fixture text, exit code, or other assertion.
- **Done when:** the diff is approved at Phase Review.
