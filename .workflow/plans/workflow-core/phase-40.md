# P40 - Path rules and live files follow `core/`

- **Outcome:** In `Personal.Workflow`, the three path rules treat `core/` like `.github/`, and a Project Repo's own `core/` folder stays ordinary project content. The locked suites of `workflow-check` and `workflow-core`, the shared suites, the test support, and the docs name the source as `core/`.
- **Covers:** R183, R184 (all but the `skill-review` suites and `[R42-07]`), Q-no-lost-checks-in-the-move
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; scripts run from the Project Repo root.
  - `core/` is the source. The old copies under `.github/agents`, `.github/skills`, `.github/hooks`, and `.github/tools` stay in the repository, unchanged, until home-repo-workflow P18 deletes them, because the `skill-review` suites still read them. Only `.github/tools/workflow-check/tests` and `.github/tools/workflow-core/tests` leave, because they move.
  - A runtime path stays `.github/` or `.claude/`: command text in skills, agents, and docs, the `Question rules` line, and every path inside a fixture repository that stands for a Project Repo, a Home Repo, or a copy layout.
  - No file under `core/` spells a mutation tool name (R126). Tests build such names from parts.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R183-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R184, wording of the docs: no acceptance test may read the prose of a human-facing doc (R139). S06 pins the edits, and `[R184-03]` checks only the `Tracked Doc` tag lines.
  - R184, "the full suite passes after the move": this is the Gate suite step itself. At planning, both moved suites and the shared suites passed in a clone without `.github/`, `.claude/`, and `.codex/`.
  - R184, the guard in a live `Launch Script` session: only a signed-in Harness shows it. `[R184-05]` runs the same guard script on a moved `Oracle`.
- **Planning sweeps:**
  - Locked tests: [R2-20] core/tools/workflow-check/tests/acceptance/p05-s03.test.mjs - S01; [R87-08] core/tools/workflow-check/tests/acceptance/p06-s09.test.mjs - S01; [R87-09] core/tools/workflow-check/tests/acceptance/p06-s09.test.mjs - S01; [R22-02] core/tools/workflow-core/tests/acceptance/p01-s03.test.mjs - S02; [R22-03] core/tools/workflow-core/tests/acceptance/p01-s03.test.mjs - S02; [R22-04] core/tools/workflow-core/tests/acceptance/p01-s03.test.mjs - S02; [R100-03] core/tools/workflow-core/tests/acceptance/p07-s01.test.mjs - S02; [R101-03] core/tools/workflow-core/tests/acceptance/p07-s03.test.mjs - S02; [R100-08] core/tools/workflow-core/tests/acceptance/p13-s03.test.mjs - S02; [R100-10] core/tools/workflow-core/tests/acceptance/p13-s03.test.mjs - S02; [Q-no-everyday-cost-for-retire-product] core/tools/workflow-core/tests/acceptance/p16-s02.test.mjs - S02; [R126-12] core/tools/workflow-core/tests/acceptance/p18-s01.test.mjs - S02; [R126-13] core/tools/workflow-core/tests/acceptance/p18-s01.test.mjs - S02; [R32-01] core/tools/workflow-core/tests/acceptance/p22-s03.test.mjs - S02; [R32-02] core/tools/workflow-core/tests/acceptance/p22-s03.test.mjs - S02; [R168-03] core/tools/workflow-core/tests/acceptance/p31-s02.test.mjs - S02; [R168-06] core/tools/workflow-core/tests/acceptance/p31-s03.test.mjs - S02; [R42-07] tests/home-repo-workflow/p05-s02.test.mjs - owned by home-repo-workflow
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: not applicable - no Card compares paths reported by Git
- **Card Check:** 1 Cards checked (S08); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace workflow-core P40` R183-01 R183-02 R183-03 R183-04 R183-05 R183-06 R183-07 R183-08 R183-09 R183-10 R183-11 R184-01 R184-02 R184-03 R184-04 R184-05 R184-06 Q-no-lost-checks-in-the-move
  - lock: `git diff --exit-code <Tests locked> -- core/tools/workflow-core/tests core/tools/workflow-check/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - The workflow-check suites move to core/

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** every `workflow-check` suite and its support live under `core/tools/workflow-check/tests/`, read Workflow Core source from `core/`, and stay locked there.
- **Depends on:** none
- **Tier:** main - test-fix work is the diff approved at Phase Review
- **Restores:** R2-20, R87-08, R87-09
- **Acceptance tests:** `core/tools/workflow-check/tests/`, `core/tools/workflow-check/tests/acceptance/p05-s03.test.mjs`, `core/tools/workflow-check/tests/acceptance/p06-s09.test.mjs`
- **Files:** none
- **Decisions:**
  - `git mv .github/tools/workflow-check/tests core/tools/workflow-check/tests`. The old folder is gone afterwards.
  - The support finds its CLI by relative path, so it runs `core/tools/workflow-check/bin/workflow-check.mjs` without an edit.
  - Only `p05-s03` and `p06-s09` change: the folder name `'.github'` of the format file they read becomes `'core'`. No title, assertion, or expected value changes.
  - `node .github/tools/workflow-check/bin/workflow-check.mjs` in `p05-s04` and `tests/support/skill-command.mjs` is command text of a skill and stays.
  - After approval, the commit that follows the lock commit sets these header lines of `.workflow/plans/workflow-check/plan.md`: `Oracle` to `core/tools/workflow-check/tests`, `Tests locked` to the lock commit, and `Reconciled` to the last commit of its spec, whose only change since is a renamed link to another spec. Nothing else in that plan changes.
- **Do not:** change any other test, title, or assertion; edit `.workflow/specs/**`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R2-20|R87-08|R87-09)\]" core/tools/workflow-check/tests/acceptance/p05-s03.test.mjs core/tools/workflow-check/tests/acceptance/p06-s09.test.mjs` exit 0
- **Stop and report if:** another locked test must change

## S02 - The workflow-core suites move to core/

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** every `workflow-core` suite lives under `core/tools/workflow-core/tests/`, reads and runs Workflow Core source from `core/`, and stays locked there.
- **Depends on:** S01
- **Tier:** main - test-fix work is the diff approved at Phase Review
- **Restores:** R22-02, R22-03, R22-04, R100-03, R101-03, R100-08, R100-10, Q-no-everyday-cost-for-retire-product, R126-12, R126-13, R32-01, R32-02, R168-03, R168-06
- **Acceptance tests:** `core/tools/workflow-core/tests/`, `core/tools/workflow-core/tests/acceptance/p01-s03.test.mjs`, `core/tools/workflow-core/tests/acceptance/p07-s01.test.mjs`, `core/tools/workflow-core/tests/acceptance/p07-s03.test.mjs`, `core/tools/workflow-core/tests/acceptance/p13-s03.test.mjs`, `core/tools/workflow-core/tests/acceptance/p16-s02.test.mjs`, `core/tools/workflow-core/tests/acceptance/p18-s01.test.mjs`, `core/tools/workflow-core/tests/acceptance/p22-s03.test.mjs`, `core/tools/workflow-core/tests/acceptance/p31-s02.test.mjs`, `core/tools/workflow-core/tests/acceptance/p31-s03.test.mjs`
- **Files:** none
- **Decisions:**
  - `git mv .github/tools/workflow-core/tests core/tools/workflow-core/tests`. The old folder is gone afterwards. The folder in `Acceptance tests` stands for every moved suite; the `p40-*` suites in it belong to S03 to S07.
  - A source path that starts with `.github/` starts with `core/`: what `read`, `lines`, `files`, and `run` take, what is joined to `repoRoot`, and the lists of files that a test checks.
  - Four titles change their folder name only: `[R100-03]`, `[R101-03]`, `[R126-12]`, and `[R32-02]`. `[R100-08]` expects `core/agents/README.md` in place of `.github/agents/README.md`.
  - `[R126-12]` scans `core/`, as R126 now says. The fault samples of `[R168-03]` and `[R168-06]` import from `../../core/`, because they stand for this repository's own unit suites.
  - Runtime paths stay: the `Question rules` line, command text, the copy-layout add-on folder `.github/skills/fake-mut/`, and the fold fixtures whose target `Oracle` is `.github/tools/workflow-core/tests`, because `.github/` keeps its treatment in every repository (R183).
  - After approval, the commit that follows the lock commit sets `Oracle` of this plan to `core/tools/workflow-core/tests` and `Tests locked` to the lock commit.
- **Do not:** change any other title, assertion, or expected value; remove a test
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R22-02|R22-03|R22-04|R100-03|R101-03|R100-08|R100-10|Q-no-everyday-cost-for-retire-product|R126-12|R126-13|R32-01|R32-02|R168-03|R168-06)\]" core/tools/workflow-core/tests/acceptance/p01-s03.test.mjs core/tools/workflow-core/tests/acceptance/p07-s01.test.mjs core/tools/workflow-core/tests/acceptance/p07-s03.test.mjs core/tools/workflow-core/tests/acceptance/p13-s03.test.mjs core/tools/workflow-core/tests/acceptance/p16-s02.test.mjs core/tools/workflow-core/tests/acceptance/p18-s01.test.mjs core/tools/workflow-core/tests/acceptance/p22-s03.test.mjs core/tools/workflow-core/tests/acceptance/p31-s02.test.mjs core/tools/workflow-core/tests/acceptance/p31-s03.test.mjs` exit 0
- **Stop and report if:** another locked test must change

## S03 - Shared suites and test support read core/

- **Kind:** build
- **Goal:** every suite under `tests/unit/`, `tests/integration/`, and `tests/cli/` and the shared test support load Workflow Core source from `core/`.
- **Depends on:** S01, S02
- **Tier:** junior - one path prefix changes in a fixed list of files
- **Scenarios:**
  - R184-01: Given the real repository, when every `.mjs` file under `tests/unit/`, `tests/integration/`, `tests/cli/`, `tests/home-repo-workflow/`, `core/tools/workflow-check/tests/`, `core/tools/workflow-core/tests/`, `core/tools/workflow-core/support/`, `scripts/`, and `home/` is checked, then no file names a source path under `.github/`, `.claude/`, or `.codex/`: not in a relative module or `new URL` path, not joined to `repoRoot`, and not given to `read`, `lines`, `files`, or `run`, directly or through a constant.
  - R184-02: Given a temp copy that holds in turn a unit suite importing from `../../.github/skills/`, a suite that joins `repoRoot` and `.github`, a suite that runs a constant holding `.github/skills/pull-work/scripts/route.mjs`, and the exported `SCRIPT` of the gate support naming `.github/`, when the same check runs, then it names that file and line each time; a fixture file written to `.github/skills/pull-work/SKILL.md` in a temp repository is not named. (failure)
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p40-s03.test.mjs`
- **Files:** edit `core/tools/workflow-core/support/gate-repo.mjs`; edit `tests/cli/landing-audit-cli.test.mjs`, `tests/cli/oracle-edit-cli.test.mjs`, `tests/cli/review-scope-cli.test.mjs`, `tests/integration/fixture-leak-cli.test.mjs`, `tests/integration/fixture-leak-files.test.mjs`, `tests/integration/review-round-cli.test.mjs`, `tests/unit/blast-radius.test.mjs`, `tests/unit/card-review-core.test.mjs`, `tests/unit/fix-commits-core.test.mjs`, `tests/unit/fixture-leak.test.mjs`, `tests/unit/fold-rules.test.mjs`, `tests/unit/gate-core.test.mjs`, `tests/unit/gate-suites-core.test.mjs`, `tests/unit/landing-audit.test.mjs`, `tests/unit/mutation-result-core.test.mjs`, `tests/unit/mutation-round-core.test.mjs`, `tests/unit/oracle-edit.test.mjs`, `tests/unit/own-tests-core.test.mjs`, `tests/unit/review-round.test.mjs`, `tests/unit/review-scope.test.mjs`, `tests/unit/suite-line-core.test.mjs`, `tests/unit/suite-paths.test.mjs`, `tests/unit/version-match-core.test.mjs`
- **Patterns:** `tests/unit/glossary-model.test.mjs:1 - a unit suite that already imports from ../../core/`
- **Decisions:**
  - In each listed suite, every `../../.github/` becomes `../../core/`. Nothing else in those files changes.
  - In `gate-repo.mjs`, `SCRIPT` becomes `core/skills/pull-work/scripts/gate-suites.mjs`.
  - The strings `.github/tools/x/tests/acceptance`, `.github/tools/workflow-core/tests/acceptance/*.test.mjs`, `.github/x`, and `tests/.github/x` in the `blast-radius` and `fold-rules` suites are test input, not source paths, and stay.
  - `tests/skill-review/` is locked by the `skill-review` plan. This Phase neither edits nor checks it. `[R42-07]` in `tests/home-repo-workflow/p05-s02.test.mjs` looks up each runtime path of a skill in this repository's own `.github/`. The `home-repo-workflow` plan locks it and fixes it before its P18 deletes that folder; the check of R184-01 cannot see it, because the path comes from the skill's text.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `core/tools/workflow-check/tests/**`, `tests/home-repo-workflow/**`, or `tests/skill-review/**`; edit a file under `.github/`; change a title or an assertion; add dependencies; run the mutation gate
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R184-01|R184-02)\]" core/tools/workflow-core/tests/acceptance/p40-s03.test.mjs` and `node --test --test-reporter=tap tests/cli/landing-audit-cli.test.mjs tests/cli/oracle-edit-cli.test.mjs tests/cli/review-scope-cli.test.mjs tests/integration/fixture-leak-cli.test.mjs tests/integration/fixture-leak-files.test.mjs tests/integration/review-round-cli.test.mjs tests/unit/blast-radius.test.mjs tests/unit/card-review-core.test.mjs tests/unit/fix-commits-core.test.mjs tests/unit/fixture-leak.test.mjs tests/unit/fold-rules.test.mjs tests/unit/gate-core.test.mjs tests/unit/gate-suites-core.test.mjs tests/unit/landing-audit.test.mjs tests/unit/mutation-result-core.test.mjs tests/unit/mutation-round-core.test.mjs tests/unit/oracle-edit.test.mjs tests/unit/own-tests-core.test.mjs tests/unit/review-round.test.mjs tests/unit/review-scope.test.mjs tests/unit/suite-line-core.test.mjs tests/unit/suite-paths.test.mjs tests/unit/version-match-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; a listed suite fails after the change; same failure after 3 attempts

## S04 - The doc check treats core/skills/ as skill files only in a Workflow source

- **Kind:** build
- **Goal:** `tracked-docs.mjs check` accepts a Markdown file under `core/skills/` in a Workflow source and still reports it in every other repository.
- **Depends on:** S03
- **Tier:** junior - the new file, its two functions, and the one changed call are pinned
- **Scenarios:**
  - R183-01: Given a Workflow source and a Card whose `Acceptance tests` line names `core/skills/pull-work/README.md`, when `tracked-docs.mjs check` runs, then it prints nothing and exits 0, as it does for `.github/skills/pull-work/README.md`.
  - R183-02: Given Project Repo `shop` with its own `core/skills/cart/README.md` and no `language-addons/`, and a Card whose `Acceptance tests` line names that file, when `check` runs, then it prints `.workflow/plans/shop/phase-01.md:5: Acceptance tests name human-facing doc core/skills/cart/README.md` and exits 1. (failure)
  - R183-03: Given a repository that holds only `core/skills/pull-work/SKILL.md`, and another that holds only `language-addons/README.md`, when `check` runs on a Card that names `core/skills/pull-work/README.md`, then each prints the finding for that path, exits 1, and prints nothing else. (failure)
  - R183-04: Given a Workflow source and a Card that names `packages/core/skills/a/README.md` and `core/agents/README.md`, when `check` runs, then it reports both paths, as it reports `.github/agents/README.md`.
  - R183-05: Given the repositories of R183-01 and R183-02, when `check` runs with `WORKFLOW_HOME` set to the other one and without it, and with a Git remote named `Personal.Workflow` in `shop`, then each output and exit code stays the same.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p40-s04.test.mjs`
- **Files:** create `core/skills/pull-work/scripts/workflow-source.mjs`; edit `core/skills/pull-work/scripts/tracked-docs.mjs`
- **Patterns:** `core/skills/pull-work/scripts/tracked-docs.mjs:56 - humanFacing, the one place that reads the folder`; `core/skills/addon-author/scripts/scaffold.mjs:13 - the two marker files`
- **Decisions:**
  - `workflow-source.mjs` exports `isWorkflowSource()`: true when both `core/skills/pull-work/SKILL.md` and `language-addons/README.md` exist as files relative to the current folder. It reads the file system on every call, reads no environment variable, and prints nothing.
  - It also exports `asRuntimePath(path, workflowSource)`: when `workflowSource` is true and `path` starts with `core/`, it returns `.github/` plus the rest; otherwise it returns `path` unchanged.
  - It has no command line and no unit suite. The acceptance tests cover it, so the file is not a mixed file.
  - `checkRepo` calls `isWorkflowSource()` once and hands the result down. `humanFacing` judges `asRuntimePath(path, workflowSource)`. The printed message keeps the path as written in the Card or the plan.
  - `humanFolder`, the tag-line checks, `find`, and `tag` stay as they are.
- **Do not:** edit `core/tools/workflow-core/tests/**`; edit a file under `.github/`; print a message when only one marker file exists; add dependencies; run the mutation gate
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R183-01|R183-02|R183-03|R183-04|R183-05)\]" core/tools/workflow-core/tests/acceptance/p40-s04.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - /retire-product sorts and checks core/ paths in a Workflow source

- **Kind:** build
- **Goal:** the `/retire-product` plan sorts an `R#` that names `core/` files, and reports the `R126` finding for a new path under `core/`, as it does for `.github/`, only in a Workflow source.
- **Depends on:** S04
- **Tier:** junior - two call sites and one condition change
- **Scenarios:**
  - R183-06: Given a Workflow source and an outgoing `R#` whose only path is `core/skills/pull-work/README.md`, when `blast-radius.mjs plan` runs, then that `R#` has a Move row; with `.github/skills/pull-work/README.md` as its only path it has a Move row too.
  - R183-07: Given `shop` and an outgoing `R#` whose only path is `core/skills/cart/README.md`, when `plan` runs, then that `R#` has a Drop row.
  - R183-08: Given a Workflow source and a Move suite whose new path is under `core/tools/workflow-core/tests/acceptance/` and whose line 40 holds a mutation tool name, when `plan` runs, then its row ends with `breaks: R126 <the word as written> line 40`.
  - R183-09: Given the same suite in `shop` with a new path under `core/tests/acceptance/`, when `plan` runs, then its row has no `R126` finding.
  - R183-10: Given a Project Repo that holds `core/skills/pull-work/SKILL.md` but no `language-addons/README.md`, when `plan` runs, then the `R#` whose only path is `core/skills/pull-work/README.md` has a Drop row, a Move suite whose new path is under `core/tools/workflow-core/tests/acceptance/` has no `R126` finding, and no line names a missing marker file. (failure)
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p40-s05.test.mjs`
- **Files:** edit `core/skills/retire-product/scripts/blast-radius.mjs`; edit `core/skills/retire-product/scripts/fold-rules.mjs`; edit `tests/unit/fold-rules.test.mjs`
- **Patterns:** `core/skills/retire-product/scripts/blast-radius.mjs:192 - the two tests on an R#'s paths`; `core/skills/retire-product/scripts/blast-radius.mjs:466 - the addFindings call`; `core/skills/retire-product/scripts/fold-rules.mjs:103 - the .github/ condition`; `tests/unit/fold-rules.test.mjs:123 - the R126 unit case`
- **Decisions:**
  - `blast-radius.mjs` imports `asRuntimePath` and `isWorkflowSource` from `../../pull-work/scripts/workflow-source.mjs`.
  - In `classifyRequirements`, `isHumanFacingProse` and `isMachineOrCommand` judge `asRuntimePath(token, workflowSource)`. The touchpoint score keeps the tokens as written.
  - The `addFindings` call passes `workflowSource: isWorkflowSource()`. `addFindings` and `checkTargetRules` take `workflowSource` with the default `false`, and `fold-rules.mjs` stays pure and imports no new file.
  - The `R126` condition in `checkTargetRules` is: `destPath` starts with `.github/`, or `workflowSource` is true and `destPath` starts with `core/`.
  - The comment above `MUTATION_TOOL_RE` names `core/` in place of `.github/`.
  - New unit cases: with `workflowSource: true`, `core/x` gives the findings of `.github/x`, and `tests/core/x` gives none; without it, `core/x` gives none.
- **Do not:** edit `core/tools/workflow-core/tests/**`; edit a file under `.github/`; change the output format, an existing unit case, or the `R139` and `scenario` findings; spell a mutation tool name; add dependencies; run the mutation gate
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R183-06|R183-07|R183-08|R183-09|R183-10)\]" core/tools/workflow-core/tests/acceptance/p40-s05.test.mjs` and `node --test --test-reporter=tap tests/unit/fold-rules.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - The docs name the source as core/

- **Kind:** build
- **Goal:** every link and copy step in the docs points to `core/`, and `docs/workflow-process.md` is a `Tracked Doc` of `workflow-core`.
- **Depends on:** S03
- **Tier:** junior - the replacements are pinned line by line
- **Scenarios:**
  - R184-03: Given the real repository, when `tracked-docs.mjs find workflow-core` runs, then its output holds the lines `docs/workflow-process.md: workflow-core` and `core/agents/README.md: workflow-core, skill-review`, and `tracked-docs.mjs check` prints no line that starts with `docs/` or `core/`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p40-s06.test.mjs`
- **Files:** edit `docs/walkthrough-csharp.md`, `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/phase-gate/01-full-suite.md`, `docs/phase-gate/02-traceability.md`, `docs/phase-gate/03-locked-tests.md`, `docs/phase-gate/04-mutation-testing.md`, `docs/phase-gate/05-review.md`, `docs/phase-gate/06-triage.md`, `docs/phase-gate/README.md`, `docs/workflow-process.md`, `core/agents/README.md`
- **Patterns:** `README.md:148 - the copy steps from core/`; `README.md:271 - a link into core/`
- **Decisions:**
  - Links: a link target `../.github/...` becomes `../core/...`, and `../../.github/...` becomes `../../core/...`. The link `[.github/skills/](../.github/skills)` in `docs/workflow-process.md` becomes `[core/skills/](../core/skills)`.
  - `locked-tests.json` no longer exists. In the three walkthroughs, its link becomes `[guard-locked-tests.mjs](../core/hooks/scripts/guard-locked-tests.mjs)`. In `docs/phase-gate/03-locked-tests.md` and `docs/phase-gate/README.md`, its link becomes `[claude-settings.json](../../core/claude-settings.json)`, and `03-locked-tests.md` says `PreToolUse` in place of `preToolUse` for that file.
  - Walkthrough copy steps: the lines from `# Create .github folders` up to, but not including, `# Copy this stack's Language Add-ons` are replaced by the code of `README.md` from its `New-Item` line to the end of its `if (Test-Path ".claude\settings.json")` block. The sentence above the code block lists `core/agents`, `core/hooks`, `core/skills`, `core/tools/workflow-check`, `core/user-interaction.md`, and `core/claude-settings.json` as what it copies.
  - `docs/workflow-process.md`: the `Core` node of the diagram says `core/ Workflow Core`. The `Alternative (copy layout)` sentence says to copy `core/` into the `.github/` and `.claude/` folders of one repository, with the steps in the top-level `README.md`.
  - `core/agents/README.md` line 3 says `The \`core/agents/\` folder`.
  - The tag: run `node .github/skills/pull-work/scripts/tracked-docs.mjs tag docs/workflow-process.md workflow-core`.
  - Command text such as `node .github/skills/pull-work/scripts/...`, the copy targets `.github\...`, and the copy-layout add-on path `.github/skills/<add-on>/` stay. They are runtime paths.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `docs/research/**`, or the top-level `README.md`; reword any other sentence; edit a file under `.github/`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R184-03)\]" core/tools/workflow-core/tests/acceptance/p40-s06.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - Locks, add-ons, Waivers, and tests hold after the move

- **Kind:** verify
- **Goal:** the moved suites stay locked at their new paths, `core/` never serves an add-on, a `Waiver` for an old path no longer matches, and the move lost no test.
- **Depends on:** S03, S04, S05, S06
- **Tier:** junior - verify Card; no product file changes
- **Scenarios:**
  - R183-11: Given a Workflow source in the copy layout, a Mutation Config that names `fake-mut`, and that add-on only under the repository's `core/skills/`, when `mutation-run.mjs` runs, then it prints `Mutation stopped: add-on 'fake-mut' is not installed`, exits 1, and the gate script did not run. (failure)
  - R184-04: Given the real `workflow-check` and `workflow-core` `plan.md`, when their `Oracle` lines are read, then every path starts with `core/`, exists, and holds a tracked `.test.mjs` file, and Git tracks no file under `.github/tools/workflow-check/tests/` or `.github/tools/workflow-core/tests/`; the same check on a plan whose `Oracle` line still names `.github/tools/workflow-check/tests` names that path. (failure)
  - R184-05: Given a repository whose plan has the `Oracle` line of the real `workflow-check` plan and a locked suite under `core/tools/workflow-check/tests/acceptance/`, when the guard gets an edit of that suite, then it denies it and the file is unchanged, and an edit of `core/tools/workflow-check/src/run.mjs` is allowed. (failure)
  - R184-06: Given a committed `Waiver` for `.github/skills/demo/a.mjs`, that file moved to `core/skills/demo/a.mjs`, and a gate result with the same mutant at the new path, when the `Gate`'s mutation step runs, then the survivor is not filtered and gets a fix Card; when it is claimed and confirmed as equivalent and the `Waiver File` is written, then that file holds the new path and not the old one.
  - Q-no-lost-checks-in-the-move: Given the two landings that make up the move, when the test titles of the last commit before each one are compared with those of its landing commit on `main` (for this Phase, until it lands, with the working tree), then every title is still there, with `.github` read as `core` and `.claude/settings.json` as `core/claude-settings.json`, apart from `[R35-16]`; a removed title is named with its file.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p40-s07.test.mjs`
- **Files:** none
- **Decisions:**
  - The two landings: `41b2a82` to `1e0469c` (home-repo-workflow P17 put the source in `core/`), and `fde193f` to the first commit on `main` that holds `core/tools/workflow-core/tests/acceptance/p40-s07.test.mjs`. Commit `7d4592a` (skill-review P16) lies between `307ed3a` and `41b2a82`. It retired `[R75-14]`, `[R77-26]`, and `[R79-17]` for skill-review R144, not for the move.
  - Because both ends are fixed commits after landing, a later Phase can retire a test without breaking this check.
- **Do not:** edit any file
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R183-11|R184-04|R184-05|R184-06|Q-no-lost-checks-in-the-move)\]" core/tools/workflow-core/tests/acceptance/p40-s07.test.mjs` exit 0
- **Stop and report if:** a scenario fails; same failure after 3 attempts

## S08 - Rename the unit helper that [R184-01] reads as a source reader

- **Kind:** fix
- **Goal:** `[R184-01]` finds no old source path in `tests/unit/fold-rules.test.mjs`, and the R126 unit case checks the same values as before.
- **Depends on:** S05
- **Tier:** junior - one local name changes
- **Restores:** R184-01 - gate finding: the check reports line 145 of the fold-rules unit suite, because the unit case that S05 added names its local helper "run" and calls it with the test input ".github/x"
- **Files:** edit `tests/unit/fold-rules.test.mjs`
- **Patterns:** `tests/unit/fold-rules.test.mjs:136 - the helper to rename`
- **Decisions:**
  - In the test `R126 under a Workflow source also applies to a destination under core/`, the local helper `run` becomes `findingsFor`, at its definition and at each of its calls. `.github/x` is test input, not a source path, and stays.
  - No title, value, or other line changes.
- **Do not:** edit `core/tools/workflow-core/tests/**`; edit a file under `.github/`; change an assertion's expected value; add dependencies; run the mutation gate
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R184-01)\]" core/tools/workflow-core/tests/acceptance/p40-s03.test.mjs` and `node --test --test-reporter=tap tests/unit/fold-rules.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - Kill P40 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `7ace69f9afc6c98250a231f8deb38fc9d1b61288`
- **Targets:**
  - `core/skills/retire-product/scripts/fold-rules.mjs:84:ArrayDeclaration` - `core/skills/retire-product/scripts/fold-rules.mjs:84` ArrayDeclaration -> `[]`
  - `core/skills/retire-product/scripts/fold-rules.mjs:84:StringLiteral` - `core/skills/retire-product/scripts/fold-rules.mjs:84` StringLiteral -> `""`
  - `core/skills/retire-product/scripts/fold-rules.mjs:90:BooleanLiteral` - `core/skills/retire-product/scripts/fold-rules.mjs:90` BooleanLiteral -> `true`
  - `core/skills/retire-product/scripts/fold-rules.mjs:121:MethodExpression` - `core/skills/retire-product/scripts/fold-rules.mjs:121` MethodExpression -> `[...found.values()]`
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArrowFunction` - `core/skills/retire-product/scripts/fold-rules.mjs:122` ArrowFunction -> `() => undefined`
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression` - `core/skills/retire-product/scripts/fold-rules.mjs:122` ConditionalExpression -> `false`
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression#2` - `core/skills/retire-product/scripts/fold-rules.mjs:122` ConditionalExpression -> `true`
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator` - `core/skills/retire-product/scripts/fold-rules.mjs:122` ArithmeticOperator -> `a.lines[0] + b.lines[0]`
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator#2` - `core/skills/retire-product/scripts/fold-rules.mjs:122` ArithmeticOperator -> `RULE_ORDER.indexOf(a.rule) + RULE_ORDER.indexOf(b.rule)`
  - `core/skills/retire-product/scripts/fold-rules.mjs:129:BooleanLiteral` - `core/skills/retire-product/scripts/fold-rules.mjs:129` BooleanLiteral -> `true`
  - `core/skills/retire-product/scripts/fold-rules.mjs:132:OptionalChaining` - `core/skills/retire-product/scripts/fold-rules.mjs:132` OptionalChaining -> `byId.get(rid).action`
  - `core/skills/retire-product/scripts/fold-rules.mjs:175:StringLiteral` - `core/skills/retire-product/scripts/fold-rules.mjs:175` StringLiteral -> `"Stryker was here!"`
- **Critique:** none
- **Confirmed equivalents:**
  - `core/skills/retire-product/scripts/fold-rules.mjs:84:ArrayDeclaration` - an empty RULE_ORDER makes every comparison tie, and a stable sort keeps the already-sorted insertion order. Probed with no difference.
  - `core/skills/retire-product/scripts/fold-rules.mjs:84:StringLiteral` - the empty string gives R139 index -1, so it still sorts first and still matches the insertion order. Probed with no difference.
  - `core/skills/retire-product/scripts/fold-rules.mjs:121:MethodExpression` - dropping the sort leaves the same order, because insertion order is already sorted. Probed with no difference.
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArrowFunction` - a comparator returning undefined counts as 0, so the stable sort keeps insertion order. Probed with no difference.
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression` - the comparator body becomes false, which ties everywhere and keeps the already-sorted order. Probed with no difference.
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression#2` - the comparator body becomes true, which is always positive, and V8 keeps the order. Probed with no difference on 300 random inputs.
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator` - lines + lines is always positive (line numbers are 1 or more), so the order is kept. Probed with no difference.
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator#2` - the line term decides unequal lines, and on equal lines the sum of two indexOf values is never negative, so the order is kept. Probed with no difference.
  - `core/skills/retire-product/scripts/fold-rules.mjs:132:OptionalChaining` - moveTargetOf is only reached through fate() for ids in outgoingRids, which equals byId.keys(), so byId.get(rid) is always defined.
  - `core/skills/retire-product/scripts/fold-rules.mjs:175:StringLiteral` - the replacement text contains no R heading, so headingIds returns the same empty set as for the empty string.
- **Verdict:** approve
- **Claims:**
  - `core/skills/retire-product/scripts/fold-rules.mjs:84:ArrayDeclaration` - the sort is redundant: findings are inserted in (first line, rule order) already, so an empty RULE_ORDER ties everywhere and the stable sort keeps the same order
  - `core/skills/retire-product/scripts/fold-rules.mjs:84:StringLiteral` - the R139 entry is already first in the insertion order, so changing it to an empty string (index -1) still sorts it first
  - `core/skills/retire-product/scripts/fold-rules.mjs:121:MethodExpression` - dropping the sort leaves the same order, since insertion order is already sorted
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArrowFunction` - a comparator returning undefined counts as 0, so the stable sort keeps the already-sorted insertion order
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression` - the comparator only matters if the order can change, and it cannot: insertion order is already sorted
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression#2` - the comparator only matters if the order can change, and it cannot: insertion order is already sorted
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator` - a comparator that is always positive keeps the original order in the V8 sort, and that order is already sorted
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator#2` - the sum of two indexOf values is never negative, so the V8 sort keeps the original order, which is already sorted
  - `core/skills/retire-product/scripts/fold-rules.mjs:132:OptionalChaining` - moveTargetOf is only called from fate() for ids in outgoingRids, which is byId.keys(), so byId.get(rid) is always defined
  - `core/skills/retire-product/scripts/fold-rules.mjs:175:StringLiteral` - (text ?? empty string) becomes a non-empty string with no R heading, so the result is the same as for the empty string
- **Waiver drafts:**
  - `core/skills/retire-product/scripts/fold-rules.mjs:84:ArrayDeclaration` - `{"file":"core/skills/retire-product/scripts/fold-rules.mjs","mutator":"ArrayDeclaration","source":"const RULE_ORDER = ['R139', 'R126', 'scenario'];","diff":"[]","occurrences":[1]}` - 1 survivors: `core/skills/retire-product/scripts/fold-rules.mjs:84:ArrayDeclaration`
  - `core/skills/retire-product/scripts/fold-rules.mjs:84:StringLiteral` - `{"file":"core/skills/retire-product/scripts/fold-rules.mjs","mutator":"StringLiteral","source":"const RULE_ORDER = ['R139', 'R126', 'scenario'];","diff":"\"\"","occurrences":[1]}` - 1 survivors: `core/skills/retire-product/scripts/fold-rules.mjs:84:StringLiteral`
  - `core/skills/retire-product/scripts/fold-rules.mjs:121:MethodExpression` - `{"file":"core/skills/retire-product/scripts/fold-rules.mjs","mutator":"MethodExpression","source":"  return [...found.values()].sort(","diff":"[...found.values()]","occurrences":[1]}` - 1 survivors: `core/skills/retire-product/scripts/fold-rules.mjs:121:MethodExpression`
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArrowFunction` - `{"file":"core/skills/retire-product/scripts/fold-rules.mjs","mutator":"ArrowFunction","source":"    (a, b) => a.lines[0] - b.lines[0] || RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule),","diff":"() => undefined","occurrences":[1]}` - 1 survivors: `core/skills/retire-product/scripts/fold-rules.mjs:122:ArrowFunction`
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression` - `{"file":"core/skills/retire-product/scripts/fold-rules.mjs","mutator":"ConditionalExpression","source":"    (a, b) => a.lines[0] - b.lines[0] || RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule),","diff":"false","occurrences":[1]}` - 1 survivors: `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression`
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression#2` - `{"file":"core/skills/retire-product/scripts/fold-rules.mjs","mutator":"ConditionalExpression","source":"    (a, b) => a.lines[0] - b.lines[0] || RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule),","diff":"true","occurrences":[1]}` - 1 survivors: `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression#2`
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator` - `{"file":"core/skills/retire-product/scripts/fold-rules.mjs","mutator":"ArithmeticOperator","source":"    (a, b) => a.lines[0] - b.lines[0] || RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule),","diff":"a.lines[0] + b.lines[0]","occurrences":[1]}` - 1 survivors: `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator`
  - `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator#2` - `{"file":"core/skills/retire-product/scripts/fold-rules.mjs","mutator":"ArithmeticOperator","source":"    (a, b) => a.lines[0] - b.lines[0] || RULE_ORDER.indexOf(a.rule) - RULE_ORDER.indexOf(b.rule),","diff":"RULE_ORDER.indexOf(a.rule) + RULE_ORDER.indexOf(b.rule)","occurrences":[1]}` - 1 survivors: `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator#2`
  - `core/skills/retire-product/scripts/fold-rules.mjs:132:OptionalChaining` - `{"file":"core/skills/retire-product/scripts/fold-rules.mjs","mutator":"OptionalChaining","source":"  const moveTargetOf = (rid) => (byId.get(rid)?.action === 'move' ? byId.get(rid).target : null);","diff":"byId.get(rid).action","occurrences":[1]}` - 1 survivors: `core/skills/retire-product/scripts/fold-rules.mjs:132:OptionalChaining`
  - `core/skills/retire-product/scripts/fold-rules.mjs:175:StringLiteral` - `{"file":"core/skills/retire-product/scripts/fold-rules.mjs","mutator":"StringLiteral","source":"const headingIds = (text) => new Set([...(text ?? '').matchAll(/^### (R\\d+)\\b/gm)].map((m) => m[1]));","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `core/skills/retire-product/scripts/fold-rules.mjs:175:StringLiteral`
- **Files:** edit `tests/unit/fold-rules.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/fold-rules.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/retire-product/scripts/fold-rules.mjs:84:ArrayDeclaration`, `core/skills/retire-product/scripts/fold-rules.mjs:84:StringLiteral`, `core/skills/retire-product/scripts/fold-rules.mjs:121:MethodExpression`, `core/skills/retire-product/scripts/fold-rules.mjs:122:ArrowFunction`, `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression`, `core/skills/retire-product/scripts/fold-rules.mjs:122:ConditionalExpression#2`, `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator`, `core/skills/retire-product/scripts/fold-rules.mjs:122:ArithmeticOperator#2`, `core/skills/retire-product/scripts/fold-rules.mjs:132:OptionalChaining`, `core/skills/retire-product/scripts/fold-rules.mjs:175:StringLiteral`
- **Rerun summary:** Mutation: stryker-node-esm - 1 files, 352 killed, 10 survived, 0 no coverage, score 97.3%
- **Rerun log:** `reports/mutation/stryker.log`
