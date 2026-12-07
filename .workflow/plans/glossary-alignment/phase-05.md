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
  - suite: `node --test --test-reporter=tap "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/glossary-alignment/*.test.mjs" | node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/glossary-alignment/phase-01.md R30-01`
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

## Triage - gate P05 (2026-12-07)

- **Lock:** passed; `git diff --exit-code c4c447a -- tests/glossary-alignment` exits 0. **Mutation:** unsupported for node, passed.
- **Suite:** 418 pass, 32 fail. The 172 tests under `tests/glossary-alignment`, `tests/acceptance`, and `workflow-check` all pass. The 32 failures are workflow-core P10 locked tests in `.github/tools/workflow-core/tests/acceptance` (`[R126-22]`, `[R126-23]`, `[R127-11]`, `[R127-12]`, `[R128-01]`..`[R128-15]`, `[R129-01]`..`[R129-11]`, `[Q-clean-mutation-pass]`, `[Q-bounded-mutation-repair]`) for slices workflow-core has not built yet (its `Next: P10 S01, S03, S08`). No P05 slice caused them, and this Phase lists no `Known failures`.
- **Traceability:** the Gate line pipes TAP into `trace.mjs`, which ignores stdin and, without `--tap`, runs workflow-core's own suite; it also names `phase-01.md`. Run as `node .github/tools/workflow-core/scripts/trace.mjs --tap <glossary-alignment TAP file> --phase-file .workflow/plans/glossary-alignment/phase-05.md R30-01`, it exits 0 (`[R30-01]` passes).
- **Revise needed (no card):** fix the Gate block. Either list the 32 tests as `Known failures` owned by workflow-core P10, or drop `.github/tools/workflow-core/tests/acceptance` from the suite step, since this plan's Oracle does not cover it. Also correct the traceability command as above.
