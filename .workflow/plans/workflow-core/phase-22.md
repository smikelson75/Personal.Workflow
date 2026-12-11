# P22 - Folded glossary-alignment requirements are traced

- **Outcome:** every requirement the `glossary-alignment` fold added to `workflow-core` (R29, R30, R32, R33, R34) has a passing, traced scenario in the `workflow-core` Oracle.
- **Covers:** R29, R30, R32, R33, R34
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; tests run from the Project Repo root and read the real repository through `C/support/harness.mjs` (`repoRoot`, `read`, `lines`, `files`).
  - Every Card here is `verify`: the behavior is already on `main`, so no product file changes.
  - No test reads the prose of a `Tracked Doc` (README or `docs/**/*.md`) by path; a test that needs the old add-on folder name builds it from parts (`'language-' + 'skills'`).
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R29-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R29 failure `glossary-invalid` and R32 failure `core-vocabulary-drift` are verdicts on this repository's own files, not outputs of a command; R29-01, R29-02, R32-01, and R32-02 failing is how they show.
  - R30 failure `rename-incomplete` for an acceptance suite failing is the Gate suite itself.
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-22.md R29-01 R29-02 R30-01 R30-02 R30-03 R32-01 R32-02 R32-03 R33-01 R33-02 R33-03 R33-04 R33-05 R33-06 R34-01 R34-02 R34-03`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Folded R33 and R34 suites are traced

- **Kind:** verify
- **Goal:** The suites the `glossary-alignment` fold moved into the `workflow-core` Oracle pass and trace R33 and R34.
- **Depends on:** none
- **Tier:** junior - nothing to implement; the card runs existing locked tests
- **Review:** none
- **Scenarios:**
  - R33-01: Given `.workflow/language.md` exists, when `glossary-check.mjs` runs, then it exits 0 and prints nothing.
  - R33-02: Given no `.workflow/language.md`, when `glossary-check.mjs` runs, then it exits 2 and prints the `/brain-storm` redirect naming `.workflow/language.md` (failure).
  - R33-03: Given `.github/skills/pull-work/SKILL.md`, when read, then it declares `.workflow/language.md` as a required input and checks it in Preflight.
  - R33-04: Given `.github/agents/test-author.agent.md` and `.github/agents/test-reviewer.agent.md`, when read, then each declares `.workflow/language.md` as a required input and stops and reports to its caller when it is missing.
  - R33-05: Given `pull-work` Fixture Repair and `work-planner` Phase Review, when they dispatch `test-author` or `test-reviewer`, then each passes `.workflow/language.md` by path with the spec path.
  - R33-06: Given no `.workflow/language.md`, when `route.mjs` runs with an empty `bug:`, then it prints the usage line and nothing changes (failure).
  - R34-01: Given `.github/skills/adr-writer/SKILL.md`, when its `## Inputs` is read, then it lists `.workflow/language.md` as optional and non-blocking.
  - R34-02: Given `.github/agents/repo-scout.agent.md`, when read, then it declares an optional Glossary input that never blocks.
  - R34-03: Given `.github/agents/junior-engineer.agent.md` and `.github/agents/senior-engineer.agent.md`, when read, then neither references `.workflow/language.md` or a Glossary read step.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/glossary-alignment-p02-s01.test.mjs`, `.github/tools/workflow-core/tests/acceptance/glossary-alignment-p02-s03.test.mjs`, `.github/tools/workflow-core/tests/acceptance/glossary-alignment-p02-s04.test.mjs`
- **Files:** none
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/glossary-alignment-p02-s04.test.mjs:22 - existing R34-01 test`
- **Decisions:** these suites are already locked and unchanged by this card; their `[Q-suite-preservation]` test is a regression check whose ID the spec does not define, so traceability does not list it.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or any product file
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[R3[34]-0" {regression-exclude} ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R33-01 to R33-06, R34-01 to R34-03; 12 target tests run
- **Stop and report if:** any target test fails; a file must change; same failure after 3 attempts

## S02 - Glossary terms and `language-addons/` hold

- **Kind:** verify
- **Goal:** The repository's Glossary defines the 13 workflow terms and passes `workflow-check`, and the Language Add-ons live only under `language-addons/`.
- **Depends on:** none
- **Tier:** junior - nothing to implement; the behavior is on `main`
- **Review:** none
- **Scenarios:**
  - R29-01: Given this repository's `.workflow/language.md`, when its `## Terms` section is read, then it holds exactly one `` - `<Term>` - `` line for each of `Behavior Spec`, `Plan`, `Phase`, `Slice`, `Card`, `Scenario`, `Tier`, `Gate`, `Phase Review`, `Setup-Card Approval`, `Oracle`, `Traceability`, and `ADR`, no `` - `Slice Card` `` line, and its `` - `Language Add-on` `` line holds `` Code: `language-addons/` ``.
  - R29-02: Given this repository, when `node .github/tools/workflow-check/bin/workflow-check.mjs` runs from the repository root, then it exits 0 and its last stdout line starts with `workflow-check: 0 errors`.
  - R30-01: Given this repository, when its root is listed, then `language-addons/csharp/`, `language-addons/node-javascript/`, and `language-addons/node-typescript/` are folders and the old add-on folder does not exist.
  - R30-02: Given this repository, when `git grep -l -F` for the old add-on folder name (built as `'language-' + 'skills'`) runs over tracked files with pathspecs `:!.workflow/sessions/` and `:!.workflow/specs/`, then it lists no file.
  - R30-03: Given `.workflow/sessions/context-2026-11-20-1124.md`, `context-2026-11-21-1442.md`, `context-2026-11-21-1750.md`, and `context-2026-11-21-1859.md`, when `git log --format=%H -- <file>` runs for each, then each prints exactly 1 commit.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p22-s02.test.mjs`
- **Files:** none
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p07-s01.test.mjs:15 - repository scan through harness.mjs`
- **Decisions:** R30-02's two excluded pathspecs are R30's exempt locations; the walkthrough docs are covered only by R30-02's repository-wide absence check, never read by path (R139).
- **Do not:** edit `.github/tools/workflow-core/tests/**` or any product file
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[R(29|30)-0" {regression-exclude} ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R29-01, R29-02, R30-01, R30-02, R30-03; 5 target tests run
- **Stop and report if:** any target test fails; a file must change; same failure after 3 attempts

## S03 - Workflow Core prose uses canonical terms

- **Kind:** verify
- **Goal:** Workflow Core skills, agents, and interaction rules contain no avoided synonym or variant Checkpoint label, keep their lowercase locked markers, and `.github/` has no duplicate glossary file.
- **Depends on:** none
- **Tier:** junior - nothing to implement; the behavior is on `main`
- **Review:** none
- **Scenarios:**
  - R32-01: Given every file under `.github/skills/`, `.github/agents/`, and `.github/user-interaction.md`, with backticked spans removed, when matched case-insensitively against `language skill`, `core workflow`, `toolkit`, `approval step`, `validation step`, `design doc`, `language file`, `dictionary`, `flaky test`, `legacy failure`, `slice card`, `Setup-Card Checkpoint`, `Phase Review Checkpoint`, and `phase review approval`, then there are 0 matches.
  - R32-02: Given every path under `.github/`, when file names are listed, then none is named `language.md`, `glossary.md`, or `workflow-terms.md`, and `.github/skills/brain-storm/references/LANGUAGE-FORMAT.md` exists.
  - R32-03: Given `.github/user-interaction.md` and `.github/agents/planner.agent.md`, when read, then the first contains `setup-card approval` and the second contains `setup-card`, both matched case-insensitively.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p22-s03.test.mjs`
- **Files:** none
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p07-s01.test.mjs:15 - stale-term scan over checked files`
- **Decisions:** files under `.github/tools/` are exempt from R32-01 (test fixtures); a backticked span is text between a pair of single backticks on one line.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or any product file
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[R32-0" {regression-exclude} ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R32-01, R32-02, R32-03; 3 target tests run
- **Stop and report if:** any target test fails; a file must change; same failure after 3 attempts
