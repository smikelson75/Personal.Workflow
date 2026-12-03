# P09 - Restore [R42-05] fixture and [R47-03] wf short command

- **Outcome:** the `[R42-05]` Home-layout helper test passes against the live Glossary's `## Retired` session links, and `README.md` documents the `wf` PowerShell short command per R41 and R47 so the full `home-repo-workflow` gate suite passes with no known failures.
- **Covers:** R42 (restores `[R42-05]`), R47 (restores `[R47-03]`)
- **Invariants:**
  - Every expectation in `[R42-05]` (`tests/home-repo-workflow/p04-s03.test.mjs`) and `[R47-03]` (`tests/home-repo-workflow/p05-s06.test.mjs`) stays unchanged.
  - `README.md` keeps the Remote Control section added in `a760c8f` intact.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R42-05]` or `[R47-03]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/mutation-addon.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `[R42-05]` and `[R47-03]` ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Copy Glossary Retired sessions in R42-05 fixture

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Defect: fix failing tests [R42-05] (workflow-check fails on broken Retired links in .workflow/language.md:65-66) and [R47-03] (README.md is missing a PowerShell block defining function wf) — copy every session file named in the live Glossary's `## Retired` entries into `projectRepo()`'s `.workflow/sessions/` so `workflow-check` exits 0 with 0 errors.
- **Depends on:** none
- **Tier:** junior - fixture repair runs via `test-author`
- **Review:** none
- **Restores:** `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing`, which fails because `projectRepo()` in `tests/home-repo-workflow/p04-s03.test.mjs` copies `.workflow/language.md` (whose `## Retired` lines 65-66 reference `context-2026-11-28-2052.md` and `context-2026-11-28-1748.md`) while copying only `context-2026-11-20-1124.md` into `.workflow/sessions/`.
- **Acceptance tests:** `tests/home-repo-workflow/p04-s03.test.mjs`
- **Files:** none
- **Patterns:** `tests/home-repo-workflow/p04-s03.test.mjs:40 - projectRepo() copies .workflow/language.md and .workflow/sessions/context-2026-11-20-1124.md`
- **Decisions:**
  - In `projectRepo()` (`tests/home-repo-workflow/p04-s03.test.mjs`), read `language` from `.workflow/language.md`, match every `Retired by \`(context-[^\`]+)\`` entry, and copy each referenced `.workflow/sessions/<file>` from `repoRoot` into the temp repo alongside `context-2026-11-20-1124.md`.
  - Change no `assert` or `test(` line in `tests/home-repo-workflow/p04-s03.test.mjs`.
- **Do not:** change any assertion, expectation, or test title in `tests/home-repo-workflow/p04-s03.test.mjs`; edit any file outside `tests/home-repo-workflow/p04-s03.test.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R42-05" "tests/home-repo-workflow/*.test.mjs"` exits 0; 1 target test runs
- **Stop and report if:** a copied Retired session file causes a `workflow-check` error; any assertion line would need to change.
- **Diagnosis:** `test-author` copied `context-2026-11-28-2052.md` and `context-2026-11-28-1748.md` into `projectRepo()`, which resolved `.workflow/language.md:65-66` `chain/broken-link` errors, but `context-2026-11-28-1748.md` failed `workflow-check` with 3 errors because its `Builds on` ancestor `context-2026-11-26-1519.md` is missing from the temp repo (`.workflow/sessions/context-2026-11-28-1748.md:6,36,43`). Needs `Builds on` ancestor closure or copying all `.workflow/sessions/*.md` files.

## S02 - Restore wf short command in README.md

- **Kind:** fix
- **Goal:** Defect: fix failing tests [R42-05] (workflow-check fails on broken Retired links in .workflow/language.md:65-66) and [R47-03] (README.md is missing a PowerShell block defining function wf) — restore `wf` in place of `pwf` in `README.md` so `[R47-03]` passes and `README.md` matches R41 and R47.
- **Depends on:** none
- **Tier:** junior - pinned three-line text replacement in `README.md`
- **Review:** required - test literal in product code
- **Restores:** `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path`, which fails because `README.md` lines 81, 84, and 87 say `pwf` instead of `wf`.
- **Acceptance tests:** `tests/home-repo-workflow/p05-s06.test.mjs`
- **Files:** edit `README.md`
- **Patterns:** `README.md:81 - Optional per-machine short command section`
- **Decisions:**
  - In `README.md` lines 81, 84, and 87, replace `pwf` with `wf`:
    - `Optional per-machine short command \`wf\` (add to your PowerShell profile):`
    - `function wf { & "<home>\launch.cmd" @args }` (keep indentation/fences valid)
    - `\`wf version\` prints the same output as \`<home>\launch version\`.`
  - Keep the `#### Remote Control (Claude Code)` section immediately below untouched.
- **Do not:** edit `tests/home-repo-workflow/**`; remove or alter the Remote Control section in `README.md`; touch any other file.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R47-03" --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; 1 target test runs
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.
