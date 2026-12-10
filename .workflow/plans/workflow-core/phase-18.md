# P18 - Workflow Core names no mutation tool

- **Outcome:** The `Personal.Workflow` `.github/` tree names no mutation tool: the retired `mutation-addon.mjs` probe and its test are gone, and `onboard-project` routes mutation setup to the stack's mutation Language Add-on instead of naming one.
- **Covers:** R126 (`Workflow Core` names no mutation tool)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; run from the Project Repo root.
  - No file under `.github/` spells `stryker`, `gremlins`, or `cargo-mutants` in any letter case, in its path or its text; tests build those names from parts.
  - Tests read skill text only through stable markers (paths, commands, headings, exact labels). Never assert on whole sentences.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R126-12]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-18.md R126-12 R126-13`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Remove every mutation tool name from `.github/`

- **Kind:** build
- **Goal:** A case-insensitive search of `.github/**` for `stryker`, `gremlins`, and `cargo-mutants` finds 0 matches, in file paths and file text.
- **Depends on:** none
- **Tier:** junior - two file deletions and two pinned text replacements, no design choice
- **Review:** none
- **Scenarios:**
  - R126-12: Given the `Personal.Workflow` source, when every file under `.github/` is searched case-insensitively for `stryker`, `gremlins`, and `cargo-mutants` in its repo-relative path and in each line, then 0 matches are found.
  - R126-13: Given a `.github/` tree whose `skills/onboard-project/SKILL.md` line 3 holds an upper-case `stryker` and whose `skills/work-planner/scripts/` holds a file named after `cargo-mutants`, when the R126-12 search runs on it, then it reports exactly that line and that path (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p18-s01.test.mjs`
- **Files:** delete `.github/skills/work-planner/scripts/mutation-addon.mjs`; delete `tests/mutation-addon.test.mjs`; edit `.github/skills/onboard-project/SKILL.md`; edit `.github/skills/onboard-project/references/ONBOARDING-HANDOFF.md`
- **Patterns:** `.github/skills/onboard-project/SKILL.md:101 - the Rule 5 block replaced below`; `.github/skills/onboard-project/references/ONBOARDING-HANDOFF.md:31 - the Prohibited Contents bullet replaced below`
- **Decisions:**
  - Delete both files with `git rm`. Nothing under `.github/` or in the Gate suite imports or runs `mutation-addon.mjs`; the remaining test lines that spell `mutation-addon.mjs` assert it is absent and stay unchanged.
  - In `.github/skills/onboard-project/SKILL.md`, replace the body of `## Rule 5: Route Mutation Testing Setup` (every line from `Delegate mutation testing setup` through `reports its status.`) with exactly these three lines, keeping one blank line before the next `##` heading:
    - `Delegate mutation testing setup to the stack's mutation Language Add-on: the add-on whose \`SKILL.md\` holds the line \`- **Mutation stack:** <stack-id>\` for the repository's stack.`
    - `- Other stacks -> report missing add-on plainly; continue routing other steps.`
    - (blank line, then) `The mutation Language Add-on self-assesses test framework readiness, guides root configuration walkthrough, and reports its status.`
  - In `.github/skills/onboard-project/references/ONBOARDING-HANDOFF.md`, replace the line `- Mutation thresholds, test framework runner details, or Stryker configs (owned by mutation-testing adapters).` with `- Mutation thresholds, test framework runner details, or mutation tool configs (owned by mutation Language Add-ons).`
  - This card changes no `.mjs` production code that the mutation gate mutates, so it adds no unit-test file.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or any other test file; edit files under `language-addons/`, `docs/`, or `.workflow/`; change any other `onboard-project` rule; add dependencies
- **Done when:** `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" {regression-exclude}` exits 0; targets R126-12, R126-13; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; a test outside `tests/mutation-addon.test.mjs` fails because `mutation-addon.mjs` is gone; the same failure after 3 attempts
