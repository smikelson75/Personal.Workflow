# P21 - Personal.Workflow adopts eslint-node-esm

- **Outcome:** `Personal.Workflow` is a normal Project Repo of `eslint-node-esm`: its root lint and format files are R192's baseline with two Prettier options, the lint script judges its files by them, and only the root `eslint.config.mjs` imports packages outside `tests/`.
- **Covers:** R131 (`Lint Config`, root settings files, import rule)
- **Invariants:**
  - The root lint files are in place since `fe6cd45`. No Card changes a product file or a root settings file.
  - No existing `.mjs` file is formatted or cleaned up.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R131-15]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R131, adopting `eslint-node-esm` changes no `.mjs` file that existed before: it is a fact of one commit, and a test cannot rely on the history of a clone or a zip. `git show --name-status fe6cd45` lists five added files and no changed file.
  - R131, every `node --test` acceptance case has the same result as before adoption: no single case can state it. The Gate's full suite proves that every case passes.
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: not applicable - no Card compares paths reported by Git
- **Old lint errors:** none
- **Card Check:** 2 Cards checked (S01, S02); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace home-repo-workflow P21` R131-15 R131-16 R131-17 R131-18 R131-19
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: stryker-node-esm (node-esm)

## S01 - The root lint setup is the baseline and the lint script uses it

- **Kind:** verify
- **Goal:** the root lint and format files of `Personal.Workflow` hold R192's baseline with `singleQuote: true` and `printWidth: 120`, and the lint script judges a new file by them.
- **Depends on:** none
- **Tier:** junior - verify Card; no product file changes
- **Scenarios:**
  - R131-15: Given the root of `Personal.Workflow`, when its files are read, then `lint.workflow.json` is `{"addon": "eslint-node-esm"}`, `.prettierrc.json` holds exactly `singleQuote: true` and `printWidth: 120`, `.prettierignore` and `.editorconfig` hold the format baseline of R192, and `.gitattributes` has the line `* text=auto eol=lf`.
  - R131-16: Given a committed copy of the root project files with the packages installed, when `lint-setup.mjs` runs in the copy without `lint.workflow.json`, then it exits `0` without a question about `eslint.config.mjs`, and its one commit holds only `lint.workflow.json`; and when it runs in the copy with `lint.workflow.json`, then it prints only `The lint setup is usable; nothing changed.` and makes no commit.
  - R131-17: Given that copy, when the lint script runs `check` on a new `scripts/x.mjs` holding `var x = 1`, then it exits `2` with a `no-var` entry; on a new file holding only `export const a = 'b';` and a final newline, or one line of more than 80 and at most 120 characters, it exits `0`; on a new file with double quotes, it exits `2` and names the file in `unformatted`.
- **Acceptance tests:** `tests/home-repo-workflow/p21-s01.test.mjs`
- **Files:** none
- **Decisions:**
  - `lint-setup.mjs` exits `3` with a question when an existing `eslint.config.mjs` differs from the baseline in more than format, so exit `0` proves that the root file holds the baseline.
  - The copy links `espree` beside the six lint packages, because npm puts that dependency of ESLint there. The npm on `PATH` always fails, so no case installs a package.
- **Do not:** edit `tests/home-repo-workflow/**`; edit a root settings file, `language-addons/**`, `core/**`, or `package.json`; format or lint another file
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R131-15|R131-16|R131-17)\]" tests/home-repo-workflow/p21-s01.test.mjs` exits 0
- **Stop and report if:** a file must change; a locked test looks wrong; same failure after 3 attempts

## S02 - Only the root eslint.config.mjs imports packages outside tests/

- **Kind:** verify
- **Goal:** every `.mjs` file of `Personal.Workflow` outside a `tests/` folder, except the root `eslint.config.mjs`, imports only `node:` modules and relative files.
- **Depends on:** none
- **Tier:** junior - verify Card; no product file changes
- **Scenarios:**
  - R131-18: Given every `.mjs` file of `Personal.Workflow` that Git does not ignore, outside each `tests/` folder and without the root `eslint.config.mjs`, when its static imports, its re-exports, and its dynamic imports of a literal are checked, then no specifier is neither `node:`-prefixed nor relative.
  - R131-19: Given that `scripts/update-home.mjs` also imports `prettier`, as a static import with or without a name, a re-export, or a dynamic import, when the same check runs, then it names exactly `scripts/update-home.mjs` and `prettier`. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p21-s02.test.mjs`
- **Files:** none
- **Decisions:**
  - The check reads the parsed program through ESLint's `Linter` and ignores inline ESLint comments, so a comment or a text in a string is no import, and no comment can hide one.
  - `tests/` means a folder of that name at any depth, as in R131's mutation scope rule.
  - R131-19 changes only the text in memory; the file on disk stays as it is.
- **Do not:** edit `tests/home-repo-workflow/**`; edit any `.mjs` file; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R131-18|R131-19)\]" tests/home-repo-workflow/p21-s02.test.mjs` exits 0
- **Stop and report if:** a file must change; a locked test looks wrong; same failure after 3 attempts
