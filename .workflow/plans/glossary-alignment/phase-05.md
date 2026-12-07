# P05 - Reconcile R30 with the retired mutation-testing protocol

- **Outcome:** the locked R30 test matches the reconciled spec: `language-addons/` must hold every stack Language Add-on folder, and the test passes whether or not `language-addons/mutation-testing/` exists, so home-repo-workflow R130 can remove that folder.
- **Covers:** R30 (stack add-on folders only)
- **Invariants:**
  - Only the expectations of `[R30-01]` change; every other test stays byte-identical.
  - No product file changes: `language-addons/` already meets the reconciled R30; the removal of `language-addons/mutation-testing/` belongs to home-repo-workflow R130.
- **Harness:**
  - run: `node --test --test-reporter=tap "tests/glossary-alignment/*.test.mjs"`; select `--test-name-pattern "<ids>"`
  - tag: test title starts with `[R30-01]`
  - count: `# pass N` and `# fail N` TAP summary lines
  - assert: `^\s*(assert\.|test\()`
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern "^\[(R126-2[23]|R127-1[12]|R128-(0[1-9]|1[0-5])|R129-(0[1-9]|1[01])|Q-clean-mutation-pass|Q-bounded-mutation-repair)\]" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; the skip pattern excludes the 32 workflow-core P10 locked tests (`[R126-22]`, `[R126-23]`, `[R127-11]`, `[R127-12]`, `[R128-01]`..`[R128-15]`, `[R129-01]`..`[R129-11]`, `[Q-clean-mutation-pass]`, `[Q-bounded-mutation-repair]`) that the workflow-core plan has locked but not built
  - traceability: `node --test --test-reporter=tap --test-reporter-destination=<tmp>/glossary-alignment.tap "tests/glossary-alignment/*.test.mjs"`, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <tmp>/glossary-alignment.tap --phase-file .workflow/plans/glossary-alignment/phase-05.md R30-01`, where `<tmp>` is a directory outside the repository
  - lock: `git diff --exit-code <Tests locked> -- tests/glossary-alignment`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Check stack add-on folders instead of the migrated file list

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R30-01]` passes when `language-skills/` is absent and every stack add-on skill folder exists under `language-addons/`, with or without `language-addons/mutation-testing/`; it still fails when `language-skills/` exists, `language-addons/` is missing, or any stack add-on skill folder is missing.
- **Depends on:** none
- **Tier:** main - changes locked assertions
- **Review:** none
- **Restores:** R30-01 (spec reconciled; the locked `mutation-testing/protocol.md` expectation contradicts home-repo-workflow R130, which removes that file)
- **Acceptance tests:** `tests/glossary-alignment/p01-s01.test.mjs`
- **Files:** none
- **Decisions:**
  - replace the `EXPECTED_ADDON_FILES` array with `EXPECTED_STACK_ADDONS`, an object mapping each stack ID to its skill folders: `csharp` -> `dotnet-editorconfig`, `stryker-dotnet`; `node-javascript` -> `eslint-javascript`, `stryker-javascript`, `vitest-javascript`; `node-typescript` -> `eslint-typescript`, `stryker-typescript`, `vitest-typescript`.
  - `[R30-01]` keeps the `language-skills/` absent and `language-addons/` present assertions, then asserts `language-addons/<stack>/<skill>/SKILL.md` exists for every pair, message `missing stack add-on: language-addons/<stack>/<skill>/`.
  - `[R30-01]` makes no assertion about `language-addons/mutation-testing/`; retitle to `[R30-01] language-addons/ holds every stack add-on folder and language-skills/ does not exist`.
- **Do not:** change any other test or fixture
- **Done when:** `node --test --test-reporter=tap "tests/glossary-alignment/*.test.mjs"` exits 0
