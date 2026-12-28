# P20 - /eslint-node-esm sets up and repairs a Project Repo

- **Outcome:** in a `node-esm` Project Repo, `/eslint-node-esm` installs the lint packages, writes the baseline and `lint.workflow.json` in one commit, asks only about an `eslint.config.mjs` that differs or cannot be loaded, repairs a stopped lint setup, and leaves every file as it was when it stops.
- **Covers:** R192 (baseline, setup, repair)
- **Invariants:**
  - `A` = `language-addons/node-esm/eslint-node-esm`. No file under `A` has a static import, a re-export, or a dynamic `import('<literal>')` of a package, and none imports a file outside `A`: the add-on is installed standalone (R132).
  - One script, `A/scripts/lint-setup.mjs`, does setup and repair. `SKILL.md` only runs it, asks its question, and shows its output.
  - Pure logic stands in `A/scripts/lint-setup-core.mjs` with the unit suite `tests/unit/lint-setup-core.test.mjs`. `lint-setup.mjs` holds file, process, and Git work and is covered by acceptance tests.
  - Exit codes of `lint-setup.mjs`: `0` finished, `1` stopped with one line, `2` usage, `3` the Developer must decide. After `1`, `2`, and `3` every file and the Git index are as before the run; only `node_modules/` may differ.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R192-43]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: none
  - Path case: not applicable - no Card compares paths reported by Git
- **Old lint errors:** none
- **Card Check:** 4 Cards checked (S14, S15, S16, S17); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace home-repo-workflow P20` R192-43 R192-44 R192-45 R192-46 R192-47 R192-48 R192-49 R192-50 R192-51 R192-52 R192-53 R192-54 R192-55 R192-56 R192-57 R192-58 R192-59 R192-60 R192-61 R192-62 R192-63 R192-64 R192-65 R192-66 R192-67 R192-68 R192-69 R192-70 R192-71 R192-72 R192-73 R192-74 R192-75 R192-76 R192-77 R192-78 R192-79 R192-80 R192-81 R192-82 R192-83 R192-84 R192-85 R192-86 R192-87 R192-88 R192-89 R192-90 R192-91 R192-92 R192-93 R192-94 R192-95 R192-96 R192-97 R192-98 R192-99 R192-100 R192-101 R192-102 R192-103 R192-104 R192-105 R192-106 R192-107 R192-108 R192-109 R192-110 R192-111 R192-112 R192-113 R192-114 R192-115 R192-116 R38-19
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: stryker-node-esm (node-esm)

## S01 - Setup writes the baseline in a repository without lint files

- **Kind:** build
- **Goal:** `lint-setup.mjs` turns a `node-esm` Project Repo without lint files into one with a usable lint setup, in one commit.
- **Depends on:** none
- **Tier:** senior - creates the script structure that S02 to S05 extend
- **Scenarios:**
  - R192-43: Given a committed `node-esm` repository whose `package.json` has no `"type"` and an unformatted `src/old.mjs`, when `lint-setup.mjs` runs, then it exits `0`; `lint.workflow.json` is `{"addon": "eslint-node-esm"}`; `.prettierrc.json` is `{}`; `.prettierignore`, `.editorconfig`, and `.gitattributes` hold the baseline; `"type"` is still missing; `src/old.mjs` is byte-identical; there is exactly 1 new commit, `chore(lint): set up eslint-node-esm`; and `git status --porcelain` is empty.
  - R192-44: Given that setup, when ESLint computes the settings of `src/a.mjs` and `tests/a.mjs`, then every rule of R192's baseline table has its value, no rule is a warning, the four structure rules are off only for `tests/a.mjs`, and `lint-check.mjs check` on `var x = 1` exits `2` with `no-var` and `no-unused-vars`.
  - R192-45: Given `--prettier singleQuote=true --prettier printWidth=60`, when setup runs, then `.prettierrc.json` holds exactly these two options with a boolean and a number, and `lint-check.mjs check -- eslint.config.mjs` exits `0`.
  - R192-46: Given no `package.json`, when setup runs, then it is created with `"private": true` and `devDependencies` with the six packages, and no other key.
  - R192-47: Given `AGENTS.md` with `Stack: csharp`, with no `Stack:` line, or no `AGENTS.md`, when setup runs, then it exits `1` with only `Stack: does not list node-esm - add it to AGENTS.md, then rerun /eslint-node-esm`, starts no npm, and changes no file. (failure)
  - R192-48: Given that four of the six packages are in `devDependencies` and installed in their major, when setup runs, then npm is started once with only the other two; given all six, npm is not started.
  - R192-49: Given an unknown argument, `--prettier` without a value, or `--prettier a=b;c`, when the script runs, then it exits `2` with the usage line on standard error and changes no file. (failure)
  - R192-50: Given this repository as the source, when the Update Script runs, then `references/BASELINE.md`, `scripts/lint-setup.mjs`, and `scripts/lint-setup-core.mjs` are installed under `.workflow-core/language-addons/node-esm/eslint-node-esm/`.
  - R192-82: Given an `npm.cmd` and an `npm` file in the root of the Project Repo, when setup runs, then neither of them runs, and the npm on `PATH` is started once. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p20-s01.test.mjs`
- **Files:** create `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs`; create `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs`; create `language-addons/node-esm/eslint-node-esm/references/BASELINE.md`; create `tests/unit/lint-setup-core.test.mjs`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/scripts/mutation-config.mjs:12 - parseArgs and the exit codes of a setup script`; `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:5 - PACKAGES, the names and their order`; `language-addons/node-javascript/eslint-javascript/references/BASELINE.md:1 - one heading and one fenced block per file`; `tests/unit/mutation-config-core.test.mjs:1 - unit suite of an add-on's pure module`
- **Decisions:**
  - Call: `node <skill folder>/scripts/lint-setup.mjs [--prettier <name>=<value>]... [--replace <file>]... [--keep eslint.config.mjs]`, run from the Project Repo root. Usage line: `usage: lint-setup.mjs [--prettier <name>=<value>]... [--replace <file>]... [--keep eslint.config.mjs]`. `<name>` matches `[A-Za-z][A-Za-z0-9]*` and `<value>` matches `[A-Za-z0-9._-]+`. `true`, `false`, and numbers become JSON booleans and numbers. S01 accepts `--replace` and `--keep` with the files `eslint.config.mjs` and `.prettierrc.json` (`--keep` only with `eslint.config.mjs`) and does nothing with them yet.
  - Versions, installed exactly: `eslint@10.17.0`, `@eslint/js@10.0.1`, `eslint-plugin-sonarjs@4.2.3`, `globals@17.15.1`, `prettier@3.10.3`, `eslint-config-prettier@10.2.0`. A package is ready when `devDependencies` names it and `node_modules/<name>/package.json` has the same major version (`globals`: any version). Only packages that are not ready are installed, in this order, in one call.
  - npm: `spawnSync('npm install --save-dev --save-exact --no-audit --no-fund <name>@<version> ...', { shell: true, cwd, env })`, one command string that holds only these constants, with `NoDefaultCurrentDirectoryInExePath=1` in `env`, so an `npm.cmd` in the Project Repo never runs.
  - `Stack:` comes from the first `AGENTS.md` line that matches `/^\s*(?:[-*]\s+)?Stack:\s*(.*)$/i`, the pattern of `home/launch.mjs:88`, split at commas and trimmed.
  - `references/BASELINE.md` holds one `## <file name>` heading and one fenced block for each of `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, and `.gitattributes`. `lint-setup.mjs` reads the texts from it, so each text exists once. The `eslint.config.mjs` block has the content of this repository's root `eslint.config.mjs`, in plain Prettier format and with no comment. The other blocks have the content of the root files, with `{}` for `.prettierrc.json` and with no comment line in `.gitattributes`.
  - After the settings files are written, `lint-setup.mjs` runs `lint-check.mjs format -- eslint.config.mjs` when it wrote that file, so its format follows the effective Prettier settings, and then the closing check `lint-check.mjs check --`. Both run as child processes of `process.execPath`.
  - A new `package.json` is `{ "private": true }` before npm runs. `/node_modules/` is added to `.gitignore` when `git check-ignore -q -- node_modules/` exits other than `0`; the trailing slash is needed while the folder does not exist.
  - Commit: `git add -- <changed paths>` and `git commit -m "chore(lint): set up eslint-node-esm" -- <changed paths>`, where the changed paths are the files that setup created or changed and that Git does not ignore. Without such a path there is no commit.
  - Standard output after exit `0`: `Set up: <path>[, <path>...]` with the changed files, then `Committed <short sha>: <subject>` or `No commit: no tracked file changed`. The lines of exit `0`, `1`, and `3` go to standard output, and the output of npm, Git, and `lint-check.mjs` is never passed through. Only the usage line goes to standard error.
  - Every file is written with LF. The files that a run may touch are `package.json`, `package-lock.json`, `npm-shrinkwrap.json`, `.gitignore`, `.gitattributes`, `.editorconfig`, `.prettierignore`, `.prettierrc.json`, `eslint.config.mjs`, and `lint.workflow.json`; keep them in one constant in this order.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, `scripts/update-home.mjs`, or the other scripts of the add-on; add a dependency; install into any folder but the Project Repo; format or lint another file
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-43|R192-44|R192-45|R192-46|R192-47|R192-48|R192-49|R192-50|R192-82)\]" tests/home-repo-workflow/p20-s01.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-setup-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 3 files

## S02 - Setup keeps the files that are already there

- **Kind:** build
- **Goal:** setup changes an existing file only as R192's table of existing files says.
- **Depends on:** S01
- **Tier:** junior - extends S01's script, and each file's rule is pinned
- **Scenarios:**
  - R192-51: Given `.prettierrc.json` `{"semi": false}` and an own `.editorconfig`, when setup runs with `--prettier printWidth=100`, then both files are byte-identical.
  - R192-52: Given a `.prettierignore` with `build/` and `dist/` and no final newline, when setup runs, then these lines stay first and unchanged, and the missing baseline lines follow in baseline order, each once.
  - R192-53: Given a `.gitattributes` without `* text=auto eol=lf`, when setup runs, then that line is the first line and the old lines follow unchanged; given that line on line 2, the file is byte-identical.
  - R192-54: Given a `.gitignore` that does not ignore `node_modules/`, when setup runs, then `/node_modules/` is added at the end; given one with `node_modules`, the file is byte-identical.
  - R192-55: Given a `package.json` with `"type": "module"`, `scripts`, `dependencies`, and an own key, when setup runs, then all of them have their old values.
  - R192-56: Given a repository after the setup of `/stryker-node-esm`, when setup runs, then the StrykerJS packages stay in `devDependencies`, the `.gitignore` lines stay, and `stryker.config.json` and `mutation.workflow.json` are byte-identical.
  - R192-57: Given one of `.eslintrc.json`, `eslint.config.js`, `eslint.config.old.mjs`, `.prettierrc`, `.prettierrc.yaml`, `prettier.config.mjs`, or a `package.json` with the key `eslintConfig` or `prettier`, when setup runs, then it exits `1` with only `<file> is another ESLint or Prettier settings file - move its settings to eslint.config.mjs or .prettierrc.json, or delete it, then rerun /eslint-node-esm`, starts no npm, and `git status --porcelain` is unchanged. (failure)
  - R192-58: Given a `lint.workflow.json` that names another add-on, or that is not JSON, when setup runs, then the file is `{"addon": "eslint-node-esm"}` and the output shows the old text.
  - R192-59: Given a committed file with CRLF line ends and no `.gitattributes`, when setup runs, then `git status --porcelain` is empty and the file is byte-identical.
  - R192-60: Given that Git ignores `package-lock.json`, when setup runs, then the commit does not hold it and `git status --porcelain` is empty.
- **Acceptance tests:** `tests/home-repo-workflow/p20-s02.test.mjs`
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs`; edit `tests/unit/lint-setup-core.test.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs:1 - the setup run that S01 built, by its function names`
- **Decisions:**
  - Another settings file, looked for in the root folder's file list before npm starts, first match in this order, by name within one group: any name that starts with `eslint.config.` except `eslint.config.mjs`; any name that starts with `.eslintrc`; any name that starts with `.prettierrc` except `.prettierrc.json`; any name that starts with `prettier.config.`; then `package.json` with the key `eslintConfig` or `prettier`, where `<file>` is `package.json`.
  - Lines are compared without their line end and without spaces at their end. An added line uses the file's first line end, or LF when the file has none. A missing final line end is added before a line is added at the end.
  - A replaced `lint.workflow.json` adds the output line `Replaced lint.workflow.json; it held:` and then the old text.
  - A kept `.prettierrc.json` with a given `--prettier` adds the output line `Kept .prettierrc.json; --prettier was not used`.
  - `lint.workflow.json` names the add-on when it is a JSON object whose `addon` is `eslint-node-esm`; every other content runs setup.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, or the other scripts of the add-on; change an existing line of a file; read the settings of the other tools
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-51|R192-52|R192-53|R192-54|R192-55|R192-56|R192-57|R192-58|R192-59|R192-60)\]" tests/home-repo-workflow/p20-s02.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-setup-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 3 files

## S03 - A stopped setup leaves everything as it was

- **Kind:** build
- **Goal:** each stop of `lint-setup.mjs` prints one line, makes no commit, and gives every file and the Git index their content from before the run.
- **Depends on:** S02
- **Tier:** senior - restoring files and the index needs care with partial states
- **Scenarios:**
  - R192-61: Given that npm changes `package.json`, creates `package-lock.json`, and then fails, when setup runs, then it exits `1` with only npm's first error line, every file it changed has its old bytes, every file it created is gone, and there is no new commit. (failure)
  - R192-62: Given an existing `.prettierrc.json` that is not valid JSON, when setup runs, then it exits `1` with only the closing check's `cause`, which starts with `.prettierrc.json cannot be loaded - `, and every file is as before. (failure)
  - R192-63: Given a pre-commit hook that prints `no commits today` and fails, and another file that is staged, when setup runs, then it exits `1` with only `no commits today`, every file is as before, and exactly the other file is still staged. (failure)
  - R192-64: Given a `package.json` with an uncommitted change, when setup runs, then it exits `1` with only `package.json has uncommitted changes - commit or undo them, then rerun /eslint-node-esm`, and that change is still there. (failure)
  - R192-65: Given an unrelated staged file, an unrelated changed file, and an unrelated untracked file, when setup runs, then it exits `0`, the commit holds none of them, and `git status --porcelain` is the same as before.
  - R192-66: Given that npm also changes `dependencies` in `package.json`, when setup runs, then it exits `1` with only `package.json: npm changed dependencies - move the lint packages to devDependencies by hand, then rerun /eslint-node-esm`, and every file is as before. (failure)
  - R192-67: Given a repository with no commit and an untracked `AGENTS.md`, when setup runs, then there is exactly 1 commit, and `AGENTS.md` is still untracked.
- **Acceptance tests:** `tests/home-repo-workflow/p20-s03.test.mjs`
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs`; edit `tests/unit/lint-setup-core.test.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs:151 - writeChanged, giving files their old bytes back`; `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:104 - firstLine, the first line of an error text`
- **Decisions:**
  - Before the first write, the script reads the bytes, or the absence, of every file in S01's list of files that a run may touch, and of the Git index at `git rev-parse --git-path index`. Every end other than exit `0`, an unexpected error included, writes the changed ones back and deletes the created ones.
  - npm's first error line is the first line of npm's standard error that starts with `npm error` or `npm ERR!`; without one, the first line that is not empty; without one, `npm install failed`.
  - A failed `git add` or `git commit` stops with the first line that is not empty of Git's standard error, else of its standard output.
  - Uncommitted changes: before the first write, `git status --porcelain -- <file>` runs for each file of the list that exists on disk. When the run then changes a file that had output there, it stops before the commit with the line of R192-64. `lint.workflow.json` is excepted, because its old text is shown. A file that a run does not change never stops it.
  - After npm, every key of the parsed `package.json` except `devDependencies` must have its value from before; the first one that differs is named in the line of R192-66. A `package.json` that is not a JSON object stops before npm with `package.json is not a JSON object - correct it, then rerun /eslint-node-esm`.
  - `git commit` keeps running the hooks of the Project Repo.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, or the other scripts of the add-on; run `git stash`, `git reset`, `git checkout`, or `git clean`; delete `node_modules/`; pass `--no-verify`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-61|R192-62|R192-63|R192-64|R192-65|R192-66|R192-67)\]" tests/home-repo-workflow/p20-s03.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-setup-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 3 files

## S04 - Setup asks about an eslint.config.mjs that differs

- **Kind:** build
- **Goal:** an existing `eslint.config.mjs` that differs from the baseline in more than format stops the run for one decision, and the answer is an argument of the next run.
- **Depends on:** S03
- **Tier:** junior - one comparison with pinned rules and two arguments
- **Scenarios:**
  - R192-68: Given an `eslint.config.mjs` with the extra rule `no-console`, when setup runs, then it exits `3`; the output starts with `eslint.config.mjs differs from the baseline`, holds a removed line with `no-console`, and ends with `Choices: replace it with the baseline | keep it | stop`; and every file, the commit count, and `git status --porcelain` are as before.
  - R192-69: Given an `eslint.config.mjs` with the baseline's content in double quotes, without semicolons, with other line breaks and quoted keys, when setup runs, then it exits `0` with no question and the file is byte-identical.
  - R192-70: Given the file of R192-68, when setup runs with `--keep eslint.config.mjs`, then it exits `0`, the file is byte-identical, and `lint.workflow.json` is in the new commit.
  - R192-71: Given the file of R192-68, when setup runs with `--replace eslint.config.mjs`, then it exits `0`, the file has the baseline's content, and it is in the new commit.
  - R192-72: Given an `eslint.config.mjs` that differs only in one added comment, or that is not valid JavaScript, when setup runs, then it exits `3` with the three choices.
- **Acceptance tests:** `tests/home-repo-workflow/p20-s04.test.mjs`
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs`; edit `tests/unit/lint-setup-core.test.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-tools.mjs:43 - load, a package of the Project Repo loaded by a computed URL`
- **Decisions:**
  - The comparison runs after the packages are installed and before a settings file is written. Two texts with the same bytes, apart from line ends, are the same without parsing.
  - Parser: `espree`, resolved with `createRequire(<path of the Project Repo's eslint>)`, called with `{ ecmaVersion: 'latest', sourceType: 'module', comment: true }`. Its default export or its namespace holds `parse`. A text that it cannot parse differs from the baseline.
  - The comparison is a pure function of `lint-setup-core.mjs` on two parsed programs. It ignores the keys `start`, `end`, `range`, `loc`, and `raw`; a property key that is not computed counts by its name, quoted or not; the comments must be the same, in order, by type and trimmed text. Every other difference counts.
  - The shown difference is the output of `git diff --no-index --no-color -- <old> <baseline>` from its first `@@` line on. `<old>` and `<baseline>` are files in a new folder below the OS temp folder, both in Prettier's format when they can be parsed; the folder is deleted afterwards. A line only in the Developer's file starts with `-`.
  - `--replace eslint.config.mjs` writes the baseline text as in a repository without the file. `--keep eslint.config.mjs` leaves the file. With either, no comparison runs. When the file does not exist, both have no effect.
  - In setup, `--replace .prettierrc.json` is a usage error (exit `2`), and so are `--replace` and `--keep` for the same file.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, or the other scripts of the add-on; compare texts with a regular expression; load the Developer's `eslint.config.mjs` to compare it
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-68|R192-69|R192-70|R192-71|R192-72)\]" tests/home-repo-workflow/p20-s04.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-setup-core.test.mjs` exit 0
- **Stop and report if:** `espree` does not resolve from ESLint's folder; a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 3 files

## S05 - Repair fixes a stopped lint setup

- **Kind:** build
- **Goal:** with a `lint.workflow.json` that names `eslint-node-esm`, `lint-setup.mjs` fixes the cause that stops the lint script and changes nothing else.
- **Depends on:** S04
- **Tier:** senior - several causes in one run, with two sources for a missing file
- **Scenarios:**
  - R192-73: Given a committed `lint.workflow.json` `{"addon": "eslint-node-esm", "warn": true}`, or one with `"args": ["--quiet"]`, when the script runs, then the file is `{"addon": "eslint-node-esm"}`, every settings file and `src/old.mjs` are byte-identical, and there is 1 new commit, `fix(lint): repair eslint-node-esm setup`.
  - R192-74: Given a fresh clone with no `node_modules/`, when the script runs, then npm is started once as `npm install` without a package name, the lint script's `check --` exits `0`, and there is no commit.
  - R192-75: Given an own `eslint.config.mjs` that a commit deleted, when the script runs, then the file has its last committed content and there is 1 new commit; given one that is deleted only on disk, it has its committed content and there is no commit.
  - R192-76: Given a missing `.prettierrc.json` that was never committed, when the script runs, then the file is `{}` and it is in 1 new commit.
  - R192-77: Given an `eslint.config.mjs` with a syntax error, when the script runs, then it exits `3`, the output starts with `eslint.config.mjs cannot be loaded - ` and ends with `Choices: replace it with the baseline | stop`, and no file changed; with `--replace eslint.config.mjs` it exits `0`, the file has the baseline's content, and there is 1 new commit. The same holds for a `.prettierrc.json` that is not valid JSON.
  - R192-78: Given a usable lint setup with an own extra ESLint rule, when the script runs, then it exits `0` with only `The lint setup is usable; nothing changed.`, no npm starts, and no file or commit changes.
  - R192-79: Given a wrong key in `lint.workflow.json` and no `node_modules/`, when npm fails, then the script exits `1` with only npm's first error line, and `lint.workflow.json` has its old bytes; given `AGENTS.md` without `node-esm`, it exits `1` with the `Stack:` line of setup. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p20-s05.test.mjs`
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs`; edit `tests/unit/lint-setup-core.test.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-tools.mjs:36 - requireSetup, the order in which missing packages and files are found`; `language-addons/node-esm/eslint-node-esm/scripts/lint-tools.mjs:134 - textAt, reading a file at a commit`
- **Decisions:**
  - The script repairs when `lint.workflow.json` is a JSON object whose `addon` is `eslint-node-esm`, else it sets up. The `Stack:` check and the check for another settings file run first in both.
  - Order: (1) rewrite `lint.workflow.json` when it has a key other than `addon` and `args`, or an `args` that is not an empty list; (2) packages; (3) missing `eslint.config.mjs`, then missing `.prettierrc.json`; (4) the closing check `lint-check.mjs check --`. `.prettierignore`, `.editorconfig`, and `.gitattributes` are never restored, because their absence stops nothing.
  - Packages: a package is missing when `node_modules/<name>/package.json` does not exist. With at least one missing, `npm install --no-audit --no-fund` runs when `devDependencies` names every missing one; else S01's call runs for the missing ones. When a package is still missing afterwards, S01's call runs for it. npm runs with S01's options and environment.
  - Last committed content: the blob at the commit that `git log -1 --diff-filter=d --format=%H HEAD -- <file>` prints, read with `git cat-file blob <commit>:./<file>`. Without such a commit, the baseline text, for `eslint.config.mjs` formatted as in S01.
  - A closing check with a `cause` that starts with `<file> cannot be loaded - `, for `eslint.config.mjs` or `.prettierrc.json`, exits `3`: the cause, then the choices line. `--replace <file>` writes the baseline text of a file only when it cannot be loaded; a file that loads is never changed. `--replace` can be given once per file. Any other cause exits `1` with it.
  - `--keep` in repair is a usage error (exit `2`). `--prettier` in repair has no effect.
  - A run that fixed something prints `Repaired: <path>[, <path>...]`, with `node_modules` for an install, then S02's `Replaced lint.workflow.json; it held:` line and the old text when it rewrote that file, and then S01's commit line or `No commit: no tracked file changed`. S03's restore and uncommitted-changes rules hold; a file that is missing on disk never has uncommitted changes.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, or the other scripts of the add-on; change a settings file that loads; run `npm ci`; edit production code or tests of the Project Repo
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-73|R192-74|R192-75|R192-76|R192-77|R192-78|R192-79)\]" tests/home-repo-workflow/p20-s05.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-setup-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 3 files

## S06 - The skill runs the script and asks its question

- **Kind:** build
- **Goal:** `SKILL.md` leads an agent through setup and repair with the script, one question, and the stop lines.
- **Depends on:** S05
- **Tier:** junior - one text file with pinned markers
- **Scenarios:**
  - R192-80: Given the skill's `SKILL.md`, when it is read, then `## Setup` and `## Repair` each name the call `scripts/lint-setup.mjs`; the text holds the choices `replace it with the baseline`, `keep it`, and `stop`, the arguments `--replace`, `--keep eslint.config.mjs`, and `--prettier`, the exit codes `0` to `3`, and the stop line `<file> needs a decision - rerun /eslint-node-esm`; and it no longer says that there is no guided setup.
  - R192-81: Given the skill's `SKILL.md`, when it is read, then it has exactly one `- **Lint stack:** node-esm` line, holds no `.github/skills/`, and links `references/BASELINE.md`, whose blocks for `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, and `.gitattributes` are the texts that setup writes.
- **Acceptance tests:** `tests/home-repo-workflow/p20-s06.test.mjs`
- **Files:** edit `language-addons/node-esm/eslint-node-esm/SKILL.md`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/SKILL.md:42 - one question with fixed choices, and the stop without a Developer`
- **Decisions:**
  - `## Setup` and `## Repair` replace the old `## Setup` section; `## Lint script` stays unchanged. Both name the call `node <this skill folder>/scripts/lint-setup.mjs`, run from the Project Repo root; the script picks setup or repair itself from `lint.workflow.json`.
  - Prettier options that the Developer named in the command become `--prettier <name>=<value>`, one per option.
  - Exit `0`: show the output, the old `lint.workflow.json` text included. Exit `1`: show the one line unchanged and stop. Exit `2`: correct the arguments. Exit `3`: show the output and ask one question with exactly the choices that its last line names; then run the same call again with `--replace <file>` or `--keep eslint.config.mjs` added. On `stop`, or with no Developer to answer, print `<file> needs a decision - rerun /eslint-node-esm` and stop.
  - The agent edits no file, runs no npm or Git command itself, and makes no commit: the script does all of it.
  - Frontmatter: `description` also names setting up and repairing the lint setup; `argument-hint` is `"Say 'setup' or 'repair', and any Prettier options; or 'check', 'fix', or 'format' to run that operation"`. The other keys stay.
- **Do not:** edit `tests/home-repo-workflow/**`, `README.md`, or `language-addons/README.md` (refreshed before Branch Landing); repeat the baseline in `SKILL.md`; write the text `.github/skills/`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-80|R192-81)\]" tests/home-repo-workflow/p20-s06.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - Regression cases for S10

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R192-83, R192-84, R192-85, R192-86
- **Restores:** R192-83, R192-84, R192-85, R192-86
- **Verdict:** approve
- **Acceptance tests:** `tests/home-repo-workflow/p20-s07.test.mjs`
- **Goal:** the result of `lint-setup.mjs` does not depend on the Developer's Git diff settings (R192). The finding: the script runs `git diff` under these settings, so an external tool, a diff driver, or an attribute decides what the question shows and whether a commit is made. The repositories and the stand-in npm are built as in `p20-s04.test.mjs` and `p20-s05.test.mjs`; Git settings are written to the test repository or given in the environment of the run, never to the settings of the user. Failing inputs:
  - R192-83: setup on a committed `eslint.config.mjs` with the baseline's content and the extra rule `no-console`, once with `diff.external` set to a tool that exits `0`, once with `GIT_EXTERNAL_DIFF` set to it, and once with `diff.external` set to a tool that exits `3`: each run exits `3` and its output holds a line that starts with `-` and names `no-console`.
  - R192-84: the same file, with a `core.attributesFile` that gives `*.mjs` a diff driver with a `command`, then one with a `textconv`, then `-diff`: each run exits `3` and its output holds a line that starts with `-` and names `no-console`.
  - R192-85: setup in a committed `node-esm` repository without lint files, with `diff.trustExitCode=true` and a `diff.external` tool that exits `0`: it exits `0`, there is exactly 1 new commit, and `git status --porcelain` is empty.
  - R192-86: repair of a committed `lint.workflow.json` `{"addon": "eslint-node-esm", "warn": true}` under the settings of R192-85: it exits `0`, there is exactly 1 new commit, and `git status --porcelain` is empty.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-83|R192-84|R192-85|R192-86)\]" tests/home-repo-workflow/p20-s07.test.mjs` exit 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S08 - Regression cases for S11

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R192-87, R192-88, R192-89, R192-90
- **Restores:** R192-87, R192-88, R192-89, R192-90
- **Verdict:** approve
- **Acceptance tests:** `tests/home-repo-workflow/p20-s08.test.mjs`
- **Goal:** a UTF-8 byte order mark (BOM, the bytes `EF BB BF`) at the start of an existing file changes nothing in what `lint-setup.mjs` does with that file (R192). The finding: the line merge takes the BOM as part of the first line, and a valid `package.json` with a BOM stops the run. The repositories and the stand-in npm are built as in `p20-s02.test.mjs` and `p20-s05.test.mjs`; the stand-in npm strips a BOM from `package.json` before it parses the file, as npm does. Failing inputs:
  - R192-87: setup on a committed `.gitattributes` with a BOM and the line `*.dat binary`: afterwards `git check-attr text a.dat` still gives `unset`, and `* text=auto eol=lf` is the first line; with a BOM and `* text=auto eol=lf` on line 1, the file is byte-identical.
  - R192-88: setup on a committed `.prettierignore` with a BOM and the lines `dist/` and `build/`: afterwards the old bytes come first, `dist/` is there once, and the baseline lines that were missing follow in baseline order, each once.
  - R192-89: setup on a committed `package.json` with a BOM, `private`, and an own key: it exits `0`, and every key other than `devDependencies` has its old value; when all six packages are ready, npm is not started and `package.json` is byte-identical.
  - R192-90: repair of a usable lint setup whose committed `package.json` has a BOM: it exits `0` with only `The lint setup is usable; nothing changed.`, and no file or commit changes.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-87|R192-88|R192-89|R192-90)\]" tests/home-repo-workflow/p20-s08.test.mjs` exit 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S09 - Regression cases for S12

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R192-91, R192-92
- **Restores:** R192-91, R192-92
- **Verdict:** approve
- **Acceptance tests:** `tests/home-repo-workflow/p20-s09.test.mjs`
- **Goal:** a commit hook that passes never stops `lint-setup.mjs`, however much it prints (R192). The finding: the Git calls keep the default output limit of 1 MiB, so a hook that prints more is taken as a failed commit. The repositories, the hooks, and the stand-in npm are built as in `p20-s03.test.mjs` and `p20-s05.test.mjs`. Failing inputs:
  - R192-91: setup in a committed `node-esm` repository without lint files, once with a `pre-commit` hook and once with a `post-commit` hook that prints 2 MB to standard error and exits `0`: each run exits `0`, there is exactly 1 new commit, and `git status --porcelain` is empty.
  - R192-92: repair of a committed `lint.workflow.json` `{"addon": "eslint-node-esm", "warn": true}`, once with each hook of R192-91: each run exits `0`, there is exactly 1 new commit, and `git status --porcelain` is empty.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-91|R192-92)\]" tests/home-repo-workflow/p20-s09.test.mjs` exit 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S10 - Review round 1 fix: `git diff` result depends on the Developer's Git diff settings

- **Kind:** fix
- **Goal:** the difference that the question shows, and the decision whether to commit, are the same under every Git diff setting; reaches `diff.external`, `GIT_EXTERNAL_DIFF`, and a failing external tool; a diff driver with a `command` or a `textconv`, and the `-diff` attribute; `diff.trustExitCode` at the commit step in setup and in repair
- **Depends on:** S07
- **Tier:** junior - options on two Git calls
- **Restores:** review - `lint-setup.mjs` runs `git diff` under the Developer's own Git diff settings, so an external tool, a diff driver, or an attribute decides what the question shows and whether a commit is made; reaches `diff.external`, `GIT_EXTERNAL_DIFF`, and a failing external tool; a diff driver with a `command` or a `textconv`, and the `-diff` attribute; `diff.trustExitCode` at the commit step in setup and in repair
- **Pre-fix:** 6ab54b3b65e26b927166cf9199e7446ed2ade3d7
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs:205 - differenceLines(): the git diff --no-index call`; `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs:270 - commit(): the git diff --cached --quiet call`
- **Decisions:**
  - The `git diff --no-index` call in `differenceLines()` also gets `--no-ext-diff --no-textconv --text`.
  - The `git diff --cached --quiet` call in `commit()` also gets `--no-ext-diff`.
  - Output lines, exit codes, and every other Git call stay as they are.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, or the other scripts of the add-on; change a Git setting; add a dependency; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-83|R192-84|R192-85|R192-86)\]" tests/home-repo-workflow/p20-s07.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 1 files
- **Old lint errors left:** 0

## S11 - Review round 1 fix: UTF-8 BOM in an existing file of the Project Repo

- **Kind:** fix
- **Goal:** a UTF-8 byte order mark (BOM, `\uFEFF` in a decoded text) at the start of an existing file is kept and is never part of its first line; reaches `.gitattributes` with another rule or with the baseline line first; `.prettierignore` with a baseline line first; `package.json` in setup with npm, in setup without npm, and in repair
- **Depends on:** S08
- **Tier:** junior - two pure functions and one read, with pinned rules
- **Restores:** review - the line merge treats a UTF-8 BOM as part of the first line, so `.gitattributes` loses its first rule and a baseline line that is there is added again, and a valid `package.json` with a BOM stops the run as not a JSON object; reaches `.gitattributes` with another rule or with the baseline line first; `.prettierignore` with a baseline line first; `package.json` in setup with npm, in setup without npm, and in repair
- **Pre-fix:** 6ab54b3b65e26b927166cf9199e7446ed2ade3d7
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs`; edit `tests/unit/lint-setup-core.test.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:170 - appendMissing(): the merge at the end`; `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:180 - prependMissing(): the merge at the start`; `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs:90 - readManifest(): the read of package.json`
- **Decisions:**
  - `prependMissing` keeps the BOM as the first bytes of the file and puts an added line directly after it.
  - `prependMissing` and `appendMissing` compare the first line without the BOM. A text to which nothing is added stays byte-identical.
  - The BOM is stripped only where `package.json` is read, in `readManifest()`, and not inside `parseManifest`. Every other read of `package.json` in `lint-setup.mjs` goes through the same strip.
  - `namesAddon` and `hasWrongEntry` keep rejecting a BOM in `lint.workflow.json`, because Workflow Core rejects it too; such a file is written again without the BOM.
  - A `package.json` that npm does not rewrite stays byte-identical.
  - The unit suite gets cases for both merge functions with a BOM, and one that `parseManifest` gives `null` for a text with a BOM.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, or the other scripts of the add-on; remove a BOM from a file of the Developer; add a dependency; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-87|R192-88|R192-89|R192-90)\]" tests/home-repo-workflow/p20-s08.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-setup-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 3 files
- **Old lint errors left:** 0

## S12 - Review round 1 fix: output of a commit hook cut off at the default buffer

- **Kind:** fix
- **Goal:** a commit hook that exits `0` and prints up to 64 MiB does not stop the run; reaches a `pre-commit` and a `post-commit` hook, each in setup and in repair
- **Depends on:** S09
- **Tier:** junior - one option on one call
- **Restores:** review - `git()` keeps the 1 MiB default `maxBuffer`, so a commit hook that passes and prints more is taken as a failed commit; reaches a `pre-commit` and a `post-commit` hook, each in setup and in repair
- **Pre-fix:** 6ab54b3b65e26b927166cf9199e7446ed2ade3d7
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs:73 - git(): the call that every Git command goes through`; `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs:124 - runNpm(): the maxBuffer value`
- **Decisions:**
  - `git()` passes `maxBuffer: 64 * 1024 * 1024`, the value that `runNpm()` and `committedBytes()` use.
  - The three calls may share one constant for this value. Output lines and exit codes stay as they are.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, or the other scripts of the add-on; pass `--no-verify`; add a dependency; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-91|R192-92)\]" tests/home-repo-workflow/p20-s09.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 1 files
- **Old lint errors left:** 0

## S13 - Review round 1 fix: reference text contradicts the script

- **Kind:** fix
- **Goal:** the introduction of `references/BASELINE.md` states what the script does with a file that is already there; reaches the readers of `BASELINE.md`; no run mode
- **Depends on:** none
- **Tier:** junior - document text
- **Restores:** review - BASELINE.md:3 says that every existing file is kept; reaches the readers of `BASELINE.md`; no run mode
- **Pre-fix:** 6ab54b3b65e26b927166cf9199e7446ed2ade3d7
- **Files:** edit `language-addons/node-esm/eslint-node-esm/references/BASELINE.md`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/references/BASELINE.md:3 - the last sentence of the introduction`
- **Decisions:**
  - The sentence `It keeps a file that is already there.` is replaced by these facts: an existing `.prettierrc.json` or `.editorconfig` is kept; an existing `.prettierignore` or `.gitattributes` gets only the baseline lines that it lacks; an existing `eslint.config.mjs` that differs in more than format needs the Developer's decision; in repair, an `eslint.config.mjs` or `.prettierrc.json` that cannot be loaded is replaced only with `--replace`.
  - Every heading and every fenced block stays byte-identical, because setup reads its texts from them.
- **Do not:** edit `tests/home-repo-workflow/**`, `SKILL.md`, or a script of the add-on; add a heading or a fenced block; run the mutation gate; commit
- **Done when:** `git diff --check HEAD -- language-addons/node-esm/eslint-node-esm/references/BASELINE.md` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S14 - Regression cases for S15

- **Kind:** test-fix
- **Scope:** assertion
- **Depends on:** none
- **Adds:** R192-93, R192-94, R192-95, R192-96, R192-97, R192-98, R192-99, R192-100
- **Restores:** R192-93, R192-94, R192-95, R192-96, R192-97, R192-98, R192-99, R192-100
- **Draft:** `git cat-file blob caedf88f7af20acf6f5147cd3e2919c4abd0f6f5` prints an earlier draft while this clone keeps the object; its cases R192-93 to R192-98 passed the review of `test-reviewer`
- **Acceptance tests:** `tests/home-repo-workflow/p20-s14.test.mjs`
- **Goal:** the result of `lint-setup.mjs` does not depend on the Developer's `status.*` and `log.*` Git settings (R192). The finding: the script reads the output of `git status` and `git log` under these settings, so an untracked file counts as clean and is overwritten, and repair fails or restores the wrong content. Repair also skips content that a merge commit wrote, under every setting. The repositories and the stand-in npm are built as in `p20-s03.test.mjs` and `p20-s05.test.mjs`; Git settings are written to the test repository, never to the settings of the user. A signed commit is made with `gpg.format=ssh`, a key that `ssh-keygen -t ed25519 -N ''` writes to a temporary folder, `user.signingkey`, and `git commit -S`; it needs no allowed-signers file. Failing inputs:
  - R192-93: setup with `status.showUntrackedFiles=no` and an untracked `.prettierignore` that holds only `docs/`: it exits `1` with only `.prettierignore has uncommitted changes - commit or undo them, then rerun /eslint-node-esm`, there is no new commit, and the file is byte-identical.
  - R192-94: setup with `--replace eslint.config.mjs`, the same setting, and an untracked `eslint.config.mjs` with an own rule: it exits `1` with only the same line for `eslint.config.mjs`, there is no new commit, and the file is byte-identical.
  - R192-95: repair with `--replace .prettierrc.json`, the same setting, and an untracked `.prettierrc.json` that is not valid JSON: it exits `1` with only the same line for `.prettierrc.json`, there is no new commit, and the file is byte-identical.
  - R192-96: repair with `log.showSignature=true`, where a signed commit holds an own `eslint.config.mjs`, and once an own `.prettierrc.json`, that is deleted only on disk: it exits `0`, the file has its committed content, and there is no new commit.
  - R192-97: the setting and the files of R192-96, each deleted by a later commit: it exits `0`, the file has its last committed content, and there is exactly 1 new commit.
  - R192-98: repair with `log.showRoot=false`, where only the root commit holds an own `eslint.config.mjs`, and once an own `.prettierrc.json`: deleted only on disk, the file has its committed content and there is no new commit; deleted by a later commit, the file has its last committed content and there is exactly 1 new commit.
  - R192-99: repair with `log.follow=true`, where a side branch commits another text of an own `.prettierrc.json`, and once of an own `eslint.config.mjs`, `git merge -s ours` discards that text, and the file is deleted only on disk: it exits `0`, the file has the content of `HEAD`, and there is no new commit. The commit of the side branch gets a fixed `GIT_COMMITTER_DATE` later than the first commit, because with equal commit times Git can give the first commit and the defect stays hidden.
  - R192-100: repair with no such setting, where two branches commit different texts of an own `eslint.config.mjs`, and once of an own `.prettierrc.json`, and the merge commit holds a third text as the resolution: deleted only on disk, the file has the third text and there is no new commit; deleted by a later commit, the file has the third text and there is exactly 1 new commit.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-93|R192-94|R192-95|R192-96|R192-97|R192-98|R192-99|R192-100)\]" tests/home-repo-workflow/p20-s14.test.mjs` exit 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S15 - Review round 2 fix: Git calls of `lint-setup.mjs` follow the Developer's `status.*` and `log.*` settings

- **Kind:** fix
- **Goal:** the check for uncommitted changes and the search for the last committed content give the same result under every `status.*` and `log.*` setting; reaches `status.showUntrackedFiles=no` in setup, in setup with `--replace`, and in repair with `--replace`; `log.showSignature=true` with a signed commit, `log.showRoot=false` with a file that only the root commit holds, and `log.follow=true` with a discarded side branch, each in repair, for `eslint.config.mjs` and `.prettierrc.json`, deleted on disk or by a commit; content that only a merge commit wrote, in repair, under every setting
- **Depends on:** S14
- **Tier:** junior - one option on a Git call and one small lookup that Decisions pin
- **Restores:** review - `uncommittedFiles()` and `committedBytes()` read Git output under the Developer's `status.*` and `log.*` settings, so an untracked file is overwritten and committed, and repair stops or restores the wrong content; reaches `status.showUntrackedFiles=no` in setup, in setup with `--replace`, and in repair with `--replace`; `log.showSignature=true` with a signed commit, `log.showRoot=false` with a file that only the root commit holds, and `log.follow=true` with a discarded side branch, each in repair, for `eslint.config.mjs` and `.prettierrc.json`, deleted on disk or by a commit; content that only a merge commit wrote, in repair, under every setting
- **Pre-fix:** 60632c988bcee40968297b8659301c8a939b10c5
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs:290 - uncommittedFiles(): the git status call`; `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs:367 - committedBytes(): the git log call`
- **Decisions:**
  - The call in `uncommittedFiles()` becomes `git status --porcelain --untracked-files=normal -- <file>`.
  - `committedBytes()` runs no `git log`. It uses only commands that read no `log.*` setting, and picks the blob in this order:
    1. When `git rev-parse --verify --quiet HEAD:./<file>` exits `0`, the blob is `HEAD:./<file>`.
    2. Otherwise `git rev-list -1 HEAD -- <file>` names the commit that deleted the file, and the blob is `<commit>^:./<file>`, the first parent of that commit.
    3. When `git rev-list` prints nothing or fails, as in a repository with no commit, the function returns `null` and the caller still falls back to the baseline.
  - The blob is still read with the `spawnSync('git', ['cat-file', 'blob', ...])` call that is there, with its `maxBuffer` and its `Stop` on a failure. The comment above the function states the new order.
  - Every other Git call, every output line, and every exit code stay as they are.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, or the other scripts of the add-on; change a Git setting; add a dependency; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-93|R192-94|R192-95|R192-96|R192-97|R192-98|R192-99|R192-100)\]" tests/home-repo-workflow/p20-s14.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 1 files
- **Old lint errors left:** 0

## S16 - Review round 2 fix: sibling scripts parse Git output under the Developer's `status.*` and `log.*` settings

- **Kind:** fix
- **Goal:** the workflow scripts that parse the output of `git log`, `git show -s`, or `git status` read the same output under every `status.*` and `log.*` setting; reaches `log.showSignature=true` with signed commits in every call that `Decisions` lists; `log.showRoot=false` and `log.diffMerges` in `queue.mjs`; `log.follow=true` with a side branch that a merge discarded in `handoffs.mjs`; `status.showUntrackedFiles=no` in `fix.mjs`; no run mode of `lint-setup.mjs`
- **Depends on:** none
- **Tier:** junior - one or two options on each listed Git call
- **Restores:** review - sibling scripts parse `git log`, `git show -s`, or `git status` output under the Developer's settings, so a signature line is read as a subject, a path, a time, or a commit id, files of the root commit or of merges are missing, and a tree with untracked files counts as clean; reaches `log.showSignature=true` with signed commits in every call that `Decisions` lists; `log.showRoot=false` and `log.diffMerges` in `queue.mjs`; `log.follow=true` with a side branch that a merge discarded in `handoffs.mjs`; `status.showUntrackedFiles=no` in `fix.mjs`; no run mode of `lint-setup.mjs`
- **Pre-fix:** 60632c988bcee40968297b8659301c8a939b10c5
- **Files:** edit `core/skills/pull-work/scripts/fix-commits.mjs`; edit `core/skills/pull-work/scripts/late-fix.mjs`; edit `core/skills/pull-work/scripts/phase-record.mjs`; edit `core/skills/queue/scripts/queue.mjs`; edit `core/skills/retire-product/scripts/retire-apply.mjs`; edit `core/skills/retire-product/scripts/retire-land.mjs`; edit `core/tools/skill-review/src/fix.mjs`; edit `core/tools/skill-review/src/fix-undo.mjs`; edit `core/tools/skill-review/src/handoffs.mjs`; edit `core/tools/skill-review/src/setup-record.mjs`
- **Patterns:** `core/skills/pull-work/scripts/review-exceptions.mjs:32 - a git log call with --no-show-signature`
- **Decisions:**
  - Each of these calls also gets `--no-show-signature`: `git log` in `fix-commits.mjs:5`, `late-fix.mjs:62`, `phase-record.mjs:49`, `queue.mjs:177`, `retire-apply.mjs:633`, `retire-land.mjs:430`, `fix-undo.mjs:45`, and `handoffs.mjs:114`, `:190`, `:390`, and `:442`; and `git show -s` in `setup-record.mjs:27`.
  - The `git log` call in `queue.mjs:177` also gets `--root`, and `--diff-merges=first-parent` directly after its `-m`.
  - The `git log` calls in `handoffs.mjs:190`, `:390`, and `:442` also get `--no-follow`: each names one path, and `log.follow=true` makes Git list commits of a side branch that a merge discarded. The call in `handoffs.mjs:114` reads all branches with `--all` and does not need it.
  - The `git status` call in `fix.mjs:23` also gets `--untracked-files=normal`.
  - Line numbers are those before the formatting of the files; the named call is the one to change. Formats, parsing, output lines, and exit codes stay as they are.
  - `git show <ref>:<path>` prints a file, reads none of these settings, and stays as it is.
- **Do not:** edit a test file, or a file under `core/` that `Files` does not name; fix an old lint error of these files; change a Git setting; add a dependency; run the mutation gate; commit
- **Done when:** `git diff --check HEAD -- core/skills/pull-work/scripts/fix-commits.mjs core/skills/pull-work/scripts/late-fix.mjs core/skills/pull-work/scripts/phase-record.mjs core/skills/queue/scripts/queue.mjs core/skills/retire-product/scripts/retire-apply.mjs core/skills/retire-product/scripts/retire-land.mjs core/tools/skill-review/src/fix.mjs core/tools/skill-review/src/fix-undo.mjs core/tools/skill-review/src/handoffs.mjs core/tools/skill-review/src/setup-record.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 10 files
- **Old lint errors left:** 18

## S17 - Uncommitted work stays as it is in setup and repair

- **Kind:** verify
- **Goal:** setup and repair never change or commit a root file that has uncommitted changes or is untracked, and stop only when the run must change such a file (R192, Uncommitted work).
- **Depends on:** S15
- **Tier:** main - runs existing code; Files is none
- **Scenarios:**
  - R192-101: Given a committed `.prettierignore` that lacks `coverage/` and has the uncommitted new line `docs/`, once not staged and once staged, when setup runs, then it exits `1` with only `.prettierignore has uncommitted changes - commit or undo them, then rerun /eslint-node-esm`, the file still holds `docs/` and no `coverage/`, `lint.workflow.json` does not exist, and `HEAD` and `git status --porcelain` are unchanged. (failure)
  - R192-102: Given an untracked `.prettierignore` that holds only `docs/`, when setup runs, then it exits `1` with only the line of R192-101, and the file is byte-identical and still untracked. (failure)
  - R192-103: Given an untracked `.prettierignore` that holds every baseline line and an uncommitted edit in `.editorconfig`, when setup runs, then it exits `0` with 1 new commit that holds neither file, both are byte-identical, and `git status --porcelain` still lists both.
  - R192-104: Given an `eslint.config.mjs` with the uncommitted extra rule `no-console` and an untracked `.prettierignore` that holds only `docs/`, when setup runs, then it exits `3`, and the output starts with `eslint.config.mjs differs from the baseline` and does not name `.prettierignore`.
  - R192-105: Given an `eslint.config.mjs` with the uncommitted extra rule `no-console`, when setup runs with `--replace eslint.config.mjs`, then it exits `1` with only `eslint.config.mjs has uncommitted changes - commit or undo them, then rerun /eslint-node-esm` and the file is byte-identical; with `--keep eslint.config.mjs` it exits `0` with 1 new commit that does not hold the file, and the file is byte-identical and still listed by `git status --porcelain`. (failure)
  - R192-106: Given uncommitted changes in a `.prettierignore` without `coverage/`, a `.gitattributes` without `* text=auto eol=lf`, and a `.gitignore` that does not ignore `node_modules/`, when setup runs, then the one line names `.gitignore`; with an uncommitted change in `package.json` too, it names `package.json`. (failure)
  - R192-107: Given a `lint.workflow.json` that names another add-on, once untracked and once with an uncommitted change, when setup runs, then it exits `0`, the output shows the old text, the 1 new commit holds `{"addon": "eslint-node-esm"}`, and `git status --porcelain` is empty.
  - R192-108: Given a `.prettierignore` that Git ignores and that holds only `docs/`, when setup runs, then it exits `0`, the file holds `docs/` and then every baseline line, and the 1 new commit does not hold the file.
  - R192-109: Given a committed `.prettierignore` that holds only `docs/` and whose deletion is not committed, once deleted only on disk and once with the deletion staged, when setup runs, then it exits `0`, the file has the baseline's content, the 1 new commit holds it, and `git status --porcelain` is empty.
  - R192-110: Given a committed `.prettierrc.json` with an uncommitted change after which it is not valid JSON, when repair runs with `--replace .prettierrc.json`, then it exits `1` with only the line of R192-101 for `.prettierrc.json`, and the file is byte-identical; given a committed `lint.workflow.json` with a wrong key and an uncommitted edit in a `.prettierrc.json` that loads, repair exits `0` with 1 new commit that does not hold `.prettierrc.json`, and that file is byte-identical. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p20-s17.test.mjs`
- **Files:** none
- **Patterns:** `tests/home-repo-workflow/p20-s03.test.mjs:1 - stand-in npm, committed repository, and snapshot of the files and the Git state`; `tests/home-repo-workflow/p20-s05.test.mjs:1 - a repository in the state that setup leaves, for repair`
- **Decisions:** tests only; expected to pass on existing code once S15 is complete. R192-93 to R192-95 of S14 cover the same rule when a Git setting hides untracked files.
- **Do not:** edit `tests/home-repo-workflow/**`; change product code
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-101|R192-102|R192-103|R192-104|R192-105|R192-106|R192-107|R192-108|R192-109|R192-110)\]" tests/home-repo-workflow/p20-s17.test.mjs` exit 0
- **Stop and report if:** a target test fails (set blocked so Revise adds a `fix` card); a locked test looks wrong; same failure after 3 attempts

## S18 - Regression cases for S19

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R192-111, R192-112, R192-113, R192-114, R192-115
- **Restores:** R192-111, R192-112, R192-113, R192-114, R192-115
- **Verdict:** approve
- **Acceptance tests:** `tests/home-repo-workflow/p20-s18.test.mjs`
- **Goal:** repair restores the last committed content of a missing settings file also when a merge is part of its deletion, and takes the baseline only when the file was never committed (R192). The finding: `git rev-list -1 HEAD -- <file>` simplifies history to one parent, so repair restores an older text, or commits the baseline over content that was committed. The repositories and the stand-in npm are built as in `p20-s05.test.mjs` and `p20-s14.test.mjs`. Each case runs once for an own `eslint.config.mjs` and once for an own `.prettierrc.json`, needs no Git setting, and gives its commits fixed, increasing `GIT_COMMITTER_DATE` values in the order that the case states. In each case repair exits `0`, the file has the expected text, and there is exactly 1 new commit. Failing inputs:
  - R192-111: `main` commits the own text A; branch `side` forks there; `main` commits text B; after that by committer date, `side` commits an unrelated file and then deletes the settings file; `main` merges `side` with `--no-commit`, `git rm` removes the file, and the merge is committed. Expected: text B. Today: text A.
  - R192-112: `main` commits the own text A; branch `side` commits text B; `main` deletes the file; `main` merges `side` and keeps the deletion. Expected: text B. Today: text A.
  - R192-113: branch `old` forks before the own file is committed on `main` and gets a commit of its own; on `main`, `git merge --no-ff --no-commit old`, `git rm` of the file, commit. Expected: the own text. Today: the baseline.
  - R192-114: only branch `side` commits the own file, and `main` gets another commit; `main` merges `side` with `--no-commit`, `git rm` removes the file, and the merge is committed. Expected: the own text. Today: the baseline.
  - R192-115: branch `side` commits the own file and then deletes it; `main` merges `side` with `--no-ff`. Expected: the own text. Today: the baseline.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-111|R192-112|R192-113|R192-114|R192-115)\]" tests/home-repo-workflow/p20-s18.test.mjs` exit 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S19 - Review round 3 fix: last committed content lost when a merge is part of the deletion

- **Kind:** fix
- **Goal:** repair finds the last committed content of a missing settings file through merges; reaches repair only, under every Git setting, for `eslint.config.mjs` and `.prettierrc.json`, when (a) a side branch deletes the file, `main` commits a newer text, and the merge keeps the deletion; (b) `main` deletes it, the side branch commits a newer text, and the merge keeps the deletion; (c) the merge itself deletes a file that its other parent never had; (d) only the side branch had the file and the merge drops it; (e) the side branch adds and deletes the file and is then merged
- **Depends on:** S18
- **Tier:** junior - Decisions pin the lookup step by step
- **Restores:** review - `git rev-list -1 HEAD -- <file>` simplifies history to one parent, so repair restores an older text, or commits the baseline over content that was committed; reaches repair only, under every Git setting, for `eslint.config.mjs` and `.prettierrc.json`, when (a) a side branch deletes the file, `main` commits a newer text, and the merge keeps the deletion; (b) `main` deletes it, the side branch commits a newer text, and the merge keeps the deletion; (c) the merge itself deletes a file that its other parent never had; (d) only the side branch had the file and the merge drops it; (e) the side branch adds and deletes the file and is then merged
- **Pre-fix:** 4f69b5411fca77117934e09500531cbb2c3e384d
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs`; edit `tests/unit/lint-setup-core.test.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-setup.mjs:373 - committedBlob(): the lookup to replace`; `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:271 - an exported pure function with its comment`; `tests/unit/lint-setup-core.test.mjs:1 - the unit suite of the pure module`
- **Decisions:**
  - `committedBlob()` picks the blob in this order. It replaces steps 2 and 3 of S15's Decisions:
    1. When `git rev-parse --verify --quiet HEAD:./<file>` exits `0`, the blob is `HEAD:./<file>`, as today.
    2. Otherwise run `git rev-list --topo-order --full-history --parents HEAD -- <file>`. Each line is a commit and then its parents. When it prints nothing or fails, the function returns `null` and the caller still falls back to the baseline.
    3. `git cat-file --batch-check=%(objecttype)`, with one line `<commit>:./<file>` on standard input for each listed commit, tells which of them hold the file: the answer line is `blob`. The call uses the 64 MiB `maxBuffer` of the other calls.
    4. Walk from the first listed commit through the parents. Stop on each path at the first commit that holds the file, and collect these commits, each once. When there is none, return `null`.
    5. `git rev-list --date-order -1 <collected commits> -- <file>` names the commit, and the blob is `<commit>:./<file>`.
  - Step 4 is a pure function in `lint-setup-core.mjs`, without recursion. It takes the listed lines and the set of commits that hold the file, and returns the collected commits. Its unit cases cover a linear deletion, a merge with the file on one parent, a merge with it on both parents, a commit reached on two paths, no commit that holds it, and a merge that discards a side text before a later deletion, where only the text that the merge kept is collected.
  - The newest commit that holds the file is not enough: an unrelated commit on a side branch can still hold an older text (R192-111).
  - The comment above `committedBlob()` states the new order. `committedBytes()`, every other Git call, every output line, and every exit code stay as they are.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, or the other scripts of the add-on; use `git log`; change a Git setting; add a dependency; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-111|R192-112|R192-113|R192-114|R192-115)\]" tests/home-repo-workflow/p20-s18.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-setup-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 3 files
- **Old lint errors left:** 0

## S20 - Review round 3 fix: path-limited `git log` output follows the Developer's `log.*` settings

- **Kind:** fix
- **Goal:** the Handoff search and the Card review state read the same commits under every `log.*` setting; reaches the Handoff search and the Handoff read of `/skill-review`, and `due`, `ready`, `record`, and the state that `report` saves in `card-review.mjs`, with (a) `log.follow=true` and a renamed single-file artifact in `.workflow/specs/`, `.workflow/sessions/`, or `.workflow/incubations/`; (b) `log.showSignature=true` and a signed spec commit; (c) `log.follow=true` and a spec text on a side branch that a merge discarded; no run mode of `lint-setup.mjs`
- **Depends on:** none
- **Tier:** junior - one or two options on four Git calls
- **Restores:** review - path-limited `git log` calls that S16 left out still follow the Developer's `log.*` settings, so a commit of a file's old name counts as a write of the artifact, and an unchanged spec makes a checked Card due again; reaches the Handoff search and the Handoff read of `/skill-review`, and `due`, `ready`, `record`, and the state that `report` saves in `card-review.mjs`, with (a) `log.follow=true` and a renamed single-file artifact in `.workflow/specs/`, `.workflow/sessions/`, or `.workflow/incubations/`; (b) `log.showSignature=true` and a signed spec commit; (c) `log.follow=true` and a spec text on a side branch that a merge discarded; no run mode of `lint-setup.mjs`
- **Pre-fix:** 4f69b5411fca77117934e09500531cbb2c3e384d
- **Files:** edit `core/tools/skill-review/src/handoffs.mjs`; edit `core/skills/work-planner/scripts/card-review.mjs`
- **Patterns:** `core/tools/skill-review/src/handoffs.mjs:190 - a git log call with --no-show-signature and --no-follow`
- **Decisions:**
  - The `git log` call in `handoffs.mjs:114` also gets `--no-follow` and keeps `--all`. This replaces the statement of S16 that the call does not need it: `--all` does not turn following off.
  - The `git log` calls in `card-review.mjs:120`, `:152`, and `:190` each get `--no-show-signature` and `--no-follow`.
  - Formats, parsing, output lines, and exit codes stay as they are.
- **Do not:** edit a test file, or a file under `core/` that `Files` does not name; change a Git setting; add a dependency; run the mutation gate; commit
- **Done when:** `git diff --check HEAD -- core/tools/skill-review/src/handoffs.mjs core/skills/work-planner/scripts/card-review.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 2 files
- **Old lint errors left:** 0

## S21 - Kill P20 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 1
- **Round base:** `baf8fd0d3257624b8bdc70acb8518f9c07f3e81f`
- **Targets:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:11:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:11` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:16:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:16` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:14:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:14` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:13:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:13` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:10:ArrayDeclaration` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:10` ArrayDeclaration -> `[]`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:12:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:12` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:7:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:7` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:15:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:15` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:17:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:17` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:18:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:18` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:19:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:19` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:20:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:20` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:30:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:30` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:28:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:28` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:27:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:27` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:26:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:26` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:36:Regex#6` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:36` Regex -> `/^([A-Za-z][^A-Za-z0-9]*)=([A-Za-z0-9._-]+)$/`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:37:Regex#5` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:37` Regex -> `/^-?\d+(\.\d)?$/`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:37:Regex#4` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:37` Regex -> `/^-?\d+(\.\D+)?$/`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38:Regex#9` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38` Regex -> `/^\s*(?:[-*]\s+)?Stack:\s*(.*)/i`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38:Regex#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38` Regex -> `/^\S*(?:[-*]\s+)?Stack:\s*(.*)$/i`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38:Regex#10` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38` Regex -> `/^\s*(?:[-*]\s+)Stack:\s*(.*)$/i`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38:Regex#5` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38` Regex -> `/^\s*(?:[-*]\s)?Stack:\s*(.*)$/i`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38:Regex#6` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38` Regex -> `/^\s*(?:[-*]\s+)?Stack:\S*(.*)$/i`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:EqualityOperator#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67` EqualityOperator -> `i + 1 > argv.length`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:ArithmeticOperator` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67` ArithmeticOperator -> `i - 1`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:77:Regex` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:77` Regex -> `/\r\n/`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:91:Regex` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:91` Regex -> ```` /## `?([^`\n]+)`?\n+```[^\n]*\n([\s\S]*?\n)```$/gm ````
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:91:Regex#12` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:91` Regex -> ```` /^## `?([^`\n]+)`\n+```[^\n]*\n([\s\S]*?\n)```$/gm ````
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:91:Regex#6` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:91` Regex -> ```` /^## `?([^`\n]+)`?\n+```[^\n]*\n([\s\S]*?\n)```/gm ````
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:91:Regex#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:91` Regex -> ```` /^## `([^`\n]+)`?\n+```[^\n]*\n([\s\S]*?\n)```$/gm ````
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:103:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:103` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:113:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:113` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:110:StringLiteral#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:110` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:133:ConditionalExpression#5` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:133` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:143:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:143` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:150:OptionalChaining` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:150` OptionalChaining -> `JSON.parse(stdout).cause`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:180:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:180` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:193:StringLiteral#3` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:193` StringLiteral -> `"Stryker was here!"`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:215:ConditionalExpression#5` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:215` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:237:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:237` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:237:StringLiteral#3` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:237` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:237:StringLiteral#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:237` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:237:StringLiteral#4` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:237` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:241:OptionalChaining` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:241` OptionalChaining -> `node.type`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:242:ConditionalExpression#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:242` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:242:OptionalChaining` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:242` OptionalChaining -> `node.type`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:250:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:250` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:249:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:249` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:255:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:255` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:278:MethodExpression#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:278` MethodExpression -> `text`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:271:StringLiteral#4` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:271` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:278:MethodExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:278` MethodExpression -> `listed.map(text => text.trim())`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:278:ConditionalExpression#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:278` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:278:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:278` StringLiteral -> `"Stryker was here!"`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:279:Regex#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:279` Regex -> `/\s/`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:287:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:287` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:288:CallExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:288` CallExpression -> `;`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:290:ArrayDeclaration` - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:290` ArrayDeclaration -> `["Stryker was here"]`
- **Critique:** none
- **Confirmed equivalents:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:EqualityOperator#2` - At i + 1 == argv.length the value is undefined. addFlag refuses it for every flag (OPTION does not match the text "undefined"), so both return null.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:ArithmeticOperator` - i - 1 >= argv.length is never true inside the loop, and addFlag refuses the undefined value, so both return null.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:ConditionalExpression` - The mutant replaces only `i + 1 >= argv.length`. addFlag still refuses the undefined value, so both return null.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:133:ConditionalExpression#5` - The mutant replaces `value !== null`. A null value then returns itself, which is null.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:150:OptionalChaining` - Only the stdout text "null" reaches a different path. The mutant's TypeError is caught, and both return null.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:215:ConditionalExpression#5` - A string, number or boolean manifest has no own `eslintConfig` or `prettier` key. Only an undefined manifest differs (the mutant throws), and the caller passes an object or null.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:241:OptionalChaining` - Every node with a `key` property in a parsed tree has a non-null key node. Only a hand-built tree such as {key: null} differs.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:242:OptionalChaining` - A null or undefined key never occurs in a parsed tree, so `node.type` never throws there.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:249:ConditionalExpression` - Arrays on both sides become index-keyed objects with the same entries, holes included as null. A parsed tree never has such an object where the other tree has a list.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:279:Regex#2` - Repeated spaces only add "" parents. `holding` never contains "", and "" has no listed parents, so the returned commits and their order stay the same.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:287:ConditionalExpression` - On an acyclic history a repeat visit adds nothing new to `found`, so the returned array is the same. Only the amount of work differs, and it can grow exponentially with stacked merges.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:288:CallExpression` - Without `seen.add` the result on an acyclic history is the same, with the same extra work as for 287.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:290:ArrayDeclaration` - The placeholder is not a commit id, so `holding` never contains it, and `seen` stops its repeat.
- **Claims:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38:Regex#9` - `(.*)` is greedy, so dropping `$` matters only for a line holding a lone CR, U+2028 or U+2029, and the spec defines no Stack line behavior for those (not equivalent for such input).
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:EqualityOperator#2` - when `i + 1 == argv.length` the value is `undefined`, which `addFlag` refuses for every flag, so the result is still null.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:ArithmeticOperator` - `i - 1 >= argv.length` is never true inside the loop, and `addFlag` refuses the `undefined` value anyway.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:ConditionalExpression` - `addFlag` refuses the `undefined` value of a flag that has none, so the guard changes no result.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:133:ConditionalExpression#5` - with `value !== null` forced true, a null value passes the test and is returned as itself, which is still null.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:143:ConditionalExpression` - for parsed JSON a key present on one side only never compares deep-equal to the missing side, so `isDeepStrictEqual` alone finds it.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:150:OptionalChaining` - only the text `null` differs, and the resulting TypeError is caught and returns the same null.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:215:ConditionalExpression#5` - a non-null primitive manifest has no own `eslintConfig` or `prettier` key, so the result is null either way.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:241:OptionalChaining` - a parsed node never has a null or undefined `key`.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:242:OptionalChaining` - a parsed node never has a null or undefined `key`.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:249:ConditionalExpression` - without the array branch an array becomes an index-keyed object on both sides, and parsed trees never hold a list on one side and such an object on the other.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:279:Regex#2` - repeated spaces only add empty-string parents, which are never in `holding` and have no parents, so the result is the same.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:287:ConditionalExpression` - revisiting a commit in an acyclic history only adds to the `found` set again, so only the work done changes.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:288:CallExpression` - `seen` only saves repeat visits, and the returned set is the same on an acyclic history.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:290:ArrayDeclaration` - the added placeholder is not a commit id, so `holding` never contains it and `seen` stops its repeat.
- **Waiver drafts:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38:Regex#9` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"Regex","source":"const STACK_LINE = /^\\s*(?:[-*]\\s+)?Stack:\\s*(.*)$/i;","diff":"/^\\s*(?:[-*]\\s+)?Stack:\\s*(.*)/i","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38:Regex#9`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:EqualityOperator#2` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"EqualityOperator","source":"    if (i + 1 >= argv.length || !addFlag(opts, argv[i], argv[i + 1])) return null;","diff":"i + 1 > argv.length","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:EqualityOperator#2`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:ArithmeticOperator` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"ArithmeticOperator","source":"    if (i + 1 >= argv.length || !addFlag(opts, argv[i], argv[i + 1])) return null;","diff":"i - 1","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:ArithmeticOperator`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:ConditionalExpression` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"ConditionalExpression","source":"    if (i + 1 >= argv.length || !addFlag(opts, argv[i], argv[i + 1])) return null;","diff":"false","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:67:ConditionalExpression`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:133:ConditionalExpression#5` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"ConditionalExpression","source":"    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : null;","diff":"true","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:133:ConditionalExpression#5`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:143:ConditionalExpression` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"ConditionalExpression","source":"    Object.hasOwn(before, key) !== Object.hasOwn(after, key) || !isDeepStrictEqual(before[key], after[key]);","diff":"false","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:143:ConditionalExpression`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:150:OptionalChaining` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"OptionalChaining","source":"    return JSON.parse(stdout)?.cause ?? null;","diff":"JSON.parse(stdout).cause","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:150:OptionalChaining`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:215:ConditionalExpression#5` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"ConditionalExpression","source":"    manifest !== null && typeof manifest === 'object' && OTHER_KEYS.some((key) => Object.hasOwn(manifest, key));","diff":"true","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:215:ConditionalExpression#5`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:241:OptionalChaining` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"OptionalChaining","source":"  if (node?.type === 'Identifier') return node.name;","diff":"node.type","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:241:OptionalChaining`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:242:OptionalChaining` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"OptionalChaining","source":"  if (node?.type === 'Literal') return String(node.value);","diff":"node.type","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:242:OptionalChaining`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:249:ConditionalExpression` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"ConditionalExpression","source":"  if (Array.isArray(value)) return value.map(shape);","diff":"false","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:249:ConditionalExpression`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:279:Regex#2` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"Regex","source":"    const [commit, ...rest] = line.split(/\\s+/);","diff":"/\\s/","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:279:Regex#2`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:287:ConditionalExpression` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"ConditionalExpression","source":"    if (seen.has(commit)) continue;","diff":"false","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:287:ConditionalExpression`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:288:CallExpression` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"CallExpression","source":"    seen.add(commit);","diff":";","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:288:CallExpression`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:290:ArrayDeclaration` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs","mutator":"ArrayDeclaration","source":"    else pending.push(...(parents.get(commit) ?? []));","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:290:ArrayDeclaration`
- **Files:** edit `tests/unit/lint-setup-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `tests/home-repo-workflow`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/lint-setup-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Lint checked:** 1 files

## S22 - Regression cases for S23

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R192-116, R38-19
- **Restores:** R192-116, R38-19
- **Verdict:** approve
- **Acceptance tests:** `tests/home-repo-workflow/p20-s22.test.mjs`
- **Goal:** a `Stack:` line of `AGENTS.md` that ends in U+2028, U+2029, or a lone CR is read like the plain line (R192, R38). The finding: the pattern `(.*)$` of two readers does not match such a line, so setup and repair refuse a repository whose stack Workflow Core accepts, and the Launch Script reads no stack. In the tests the characters are written as escapes; the lone CR stands before the CRLF of its line. Failing inputs:
  - R192-116: `AGENTS.md` with `Stack: node-esm` that ends in U+2028, then U+2029, then a lone CR, each once for setup in a committed repository without lint files and once for repair of a committed `lint.workflow.json` `{"addon": "eslint-node-esm", "warn": true}`. Expected: each run exits `0` with exactly 1 new commit, as for the plain line. Today: exit `1` with only `Stack: does not list node-esm - add it to AGENTS.md, then rerun /eslint-node-esm`. The repositories and the stand-in npm are built as in `p20-s03.test.mjs` and `p20-s05.test.mjs`.
  - R38-19: `AGENTS.md` with a `Stack:` line that names one stack with an installed Language Add-on and ends in each of the three characters, once for `launch.mjs claude` and once for `launch.mjs copilot`. Expected: the output has the same `Stack:` and `Language Add-on:` lines as for the plain line and no `names no stack` warning. Today: the warning. The Home Repo and the stand-in Harness are built as in `p03-s03.test.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-116|R38-19)\]" tests/home-repo-workflow/p20-s22.test.mjs` exit 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S23 - Review round 4 fix: Stack line reader drops a line holding U+2028, U+2029 or a lone CR

- **Kind:** fix
- **Goal:** a `Stack:` line that holds U+2028, U+2029, or a lone CR is read like a plain line; reaches setup and repair of `/eslint-node-esm` (both run the `Stack:` check first), and `launch claude` and `launch copilot`, with one of these characters at the end of the line or between IDs, also a CR before the line's own CRLF
- **Depends on:** S22
- **Tier:** senior - two readers with different patterns in two products of the install
- **Restores:** review - a `Stack:` line that holds U+2028, U+2029 or a lone CR is read as no Stack line; reaches setup and repair of `/eslint-node-esm` (both run the `Stack:` check first), and `launch claude` and `launch copilot`, with one of these characters at the end of the line or between IDs, also a CR before the line's own CRLF
- **Pre-fix:** 262f2cd7c9920f74d7e655fccb840241bc1063dd
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs`; edit `home/launch.mjs`; edit `tests/unit/lint-setup-core.test.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-setup-core.mjs:38 - STACK_LINE of setup`; `home/launch.mjs:88 - STACK_LINE of the Launch Script`; `core/skills/pull-work/scripts/mutation-contract.mjs:13 - a reader in Workflow Core whose Stack pattern has the s flag`
- **Decisions:**
  - `lint-setup-core.mjs` uses `/^\s*(?:[-*]\s+)?Stack:\s*(.*)$/is`, and `home/launch.mjs` uses `/^\s*(?:[-*]\s+)?stack:(.*)$/is`. Only the `s` flag is new, and the `$` stays. This replaces the pattern that S01's Decisions quote.
  - The split into lines, the split at commas, the trimming, every output line, and every exit code stay as they are. The trimming removes the character at the end.
  - Unit cases: `stackIds('Stack: node-esm\u2028')`, `stackIds('Stack: node-esm\u2029')`, and `stackIds('Stack: node-esm\r')` each give `['node-esm']`; with `\u2028` between two IDs after the comma, both IDs are returned. The characters are written as escapes.
- **Do not:** edit `tests/home-repo-workflow/**`, `core/**`, or the other scripts of the add-on; change `home/launch.cmd`; add a dependency; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-116|R38-19)\]" tests/home-repo-workflow/p20-s22.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-setup-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 3 files
- **Old lint errors left:** 4
