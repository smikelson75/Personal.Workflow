# P17 - The locked suites read `core/`

- **Outcome:** every suite in `tests/skill-review/` loads the test support, the CLI, the skills, and the agents of this repository from `core/`. The suites pass in a checkout that has no `.github/`, `.claude/`, or `.codex/` folder, so home-repo-workflow P18 can delete the old copies.
- **Covers:** workflow-core R184 (the `skill-review` suites)
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only.
  - A source path is a path to a Workflow Core file of this repository. It starts with `core/` (workflow-core R184).
  - A runtime path stays as it is: command text, the `Question rules` line, and every path inside a fixture repository. A fixture that builds history from before the move keeps its `.github/` paths.
  - Every test keeps its scenario ID, title, assertions, and expected values. A source path inside them may change to `core/`.
  - The old copies under `.github/` stay in the repository. home-repo-workflow P18 deletes them.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R184-07]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R184, "the full suite passes after the move": this is the Gate suite step itself. At planning, all 801 tests of `tests/skill-review/` passed with the change of S01 in a clone without `.github/`, `.claude/`, and `.codex/`.
- **Planning sweeps:**
  - Locked tests: [R67-04] tests/skill-review/p05-s09.test.mjs - S01; [R68-16] tests/skill-review/p12-s10.test.mjs - S01; [R144-01] tests/skill-review/p16-s02.test.mjs - S01; [R144-02] tests/skill-review/p16-s02.test.mjs - S01
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: not applicable - no Card compares paths reported by Git
- **Card Check:** 2 Cards checked (S01, S02); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace skill-review P17` R184-07 R184-08 R184-09
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: stryker-node-esm (node-esm)

## S01 - The skill-review suites read core/

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** every suite in `tests/skill-review/` reads and runs the Workflow Core source of this repository from `core/`.
- **Depends on:** none
- **Tier:** main - test-fix work is the diff approved at Phase Review
- **Restores:** R67-04, R68-16, R144-01, R144-02
- **Acceptance tests:** `tests/skill-review/`, `tests/skill-review/p05-s09.test.mjs`, `tests/skill-review/p12-s10.test.mjs`, `tests/skill-review/p16-s02.test.mjs`
- **Files:** none
- **Decisions:**
  - The folder in `Acceptance tests` stands for all 109 suites that exist before this Phase. `tests/skill-review/p17-s02.test.mjs` belongs to S02.
  - Imports: `'../../.github/` becomes `'../../core/`.
  - Joined paths: `'.github'` becomes `'core'` directly after `repoRoot,` and directly after `import.meta.dirname, '..', '..',`. `repoRoot, '.github/` becomes `repoRoot, 'core/`.
  - Constants that hold a source path start with `core/`: `SKILL` in `p05-s08`, `p10-s14`, `p11-s10`, `p12-s10`, `p12-s13`, and `p12-s14`; `AGENT` in `p08-s04` and `p09-s12`; `PLANNER` in `p08-s04`; `OLD_SKILL` and `PULL_WORK` in `p12-s10`; `NAME` in `p16-s09`.
  - `[R67-04]` walks `core`, `home`, `scripts`, and `language-addons`, and leaves out the two docs below `core`. It no longer walks the old copies under `.github`.
  - `[R68-16]` walks `core` and leaves out the same two docs. Its failure message names `core/`, the folder that it walks. Its title stays, because R184 keeps every title.
  - `[R144-01]` and `[R144-02]` use the fixed doc paths `README.md`, `core/agents/README.md`, and `core/skills/skill-review/README.md`. The helper `docPaths`, which chose between the two folders, becomes the constant `DOCS`.
  - These stay, because they are runtime paths or fixture paths: `RULES` in `p12-s14`; the `Question rules` assertion in `p12-s10`; the marker list in `p10-s14`; `PART_FILE` and the fake repository in `p12-s02`; and every `.github/` path that a suite writes into a temporary repository.
- **Do not:** change a title, another assertion, or an expected value; add or remove a test; edit a file outside `tests/skill-review/`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R67-04|R68-16|R144-01|R144-02)\]" tests/skill-review/p05-s09.test.mjs tests/skill-review/p12-s10.test.mjs tests/skill-review/p16-s02.test.mjs` exit 0
- **Stop and report if:** a suite of another Product must change

## S02 - Old source paths stay out, and no test is lost

- **Kind:** verify
- **Goal:** a suite in `tests/skill-review/` that names a source path in an old folder is reported by file and line, and the switch to `core/` lost no test.
- **Depends on:** S01
- **Tier:** junior - verify Card; no product file changes
- **Scenarios:**
  - R184-07: Given the real repository, when every `.mjs` file under `tests/skill-review/` is checked, then no file names a source path under `.github/`, `.claude/`, or `.codex/`: not in a relative module path, not joined to the repository root, and not given to a function that reads or runs a repository file, directly or through a constant.
  - R184-08: Given a temporary repository that holds in turn a suite that imports from `../../.github/tools/`, a suite that joins `repoRoot` and `.github`, a suite that joins `'..'`, `'..'`, and `.github`, a suite that reads a constant holding `.github/skills/fix-cause/SKILL.md`, and a suite that joins `REPO` and such a constant, when the same check runs, then it names that file and line each time; a suite that writes `.github/skills/pull-work/SKILL.md` into a fixture repository is not named. (failure)
  - R184-09: Given the commit `c80e302`, the last one on `main` before this Phase, when its test titles under `tests/skill-review/` are compared with those of the commit that lands this Phase on `main` (the working tree until it lands), then every title is still there, word for word; the same comparison on two small samples names the file and title of a removed test. (failure)
- **Acceptance tests:** `tests/skill-review/p17-s02.test.mjs`
- **Files:** none
- **Decisions:**
  - R184 is in `.workflow/specs/workflow-core-spec.md`. `[R184-01]` and `[R184-02]` check the other test folders and leave `tests/skill-review/` to this plan.
  - The landing commit is the first commit on `main` that adds `tests/skill-review/p17-s02.test.mjs`. Both ends are fixed commits after landing, so a later Phase can retire a test without breaking `[R184-09]`.
  - The check does not see a list of folder names that a suite walks, such as the one in `[R67-04]`.
- **Do not:** edit any file
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R184-07|R184-08|R184-09)\]" tests/skill-review/p17-s02.test.mjs` exit 0
- **Stop and report if:** a scenario fails; same failure after 3 attempts
