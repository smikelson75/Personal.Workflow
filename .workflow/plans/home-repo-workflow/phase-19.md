# P19 - The focused lint script checks, fixes, and formats node-esm files

- **Outcome:** in a `node-esm` Project Repo that has the packages, the root settings files, and `lint.workflow.json`, the focused check of Workflow Core works: `eslint-node-esm`'s lint script checks, fixes, and formats only the given files and lists their `Lint Exception`s. The Update Script installs the add-on and never installs lint or format settings files.
- **Covers:** R192 (lint script, `exceptions`), R132 (lint and format settings files), R131 (`devDependencies`, launch line), Q-offline-lint
- **Invariants:**
  - `A` = `language-addons/node-esm/eslint-node-esm`. No file under `A` has a static import, a re-export, or a dynamic `import('<literal>')` of a package: the Update Script rejects it (R132). ESLint and Prettier are loaded from the Project Repo by a computed file URL.
  - The lint script never installs or downloads anything, starts no program except `git`, and prints exactly one JSON line to standard output.
  - Pure logic stands in `A/scripts/*-core.mjs` files with unit suites under `tests/unit/`. The other scripts hold file, process, and tool work and are covered by acceptance tests.
  - This Phase adds no `lint.workflow.json`, `eslint.config.mjs`, `.prettierrc.json`, or `.prettierignore` to this repository. P21 adopts the add-on, after the Update Script has installed it into the Home Repo, because Workflow Core resolves the add-on from there.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R192-02]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Planning sweeps:**
  - Locked tests: [R131-09] tests/home-repo-workflow/p12-s02.test.mjs - S01; [R131-10] tests/home-repo-workflow/p12-s02.test.mjs - S01
  - Sibling rules: not applicable - no Card adds or changes a rule about `git status --porcelain`, a clean tree, or a reverted Card
  - Path case: not applicable - no Card compares paths reported by Git
- **Card Check:** 7 Cards checked (S01, S02, S03, S04, S05, S06, S07); 2 faults fixed (S03, S05); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace home-repo-workflow P19` R192-01 R192-02 R192-03 R192-04 R192-05 R192-06 R192-07 R192-08 R192-09 R192-10 R192-11 R192-12 R192-13 R192-14 R192-15 Q-offline-lint R192-16 R192-17 R192-18 R192-19 R192-20 R192-21 R192-22 R192-23 R192-24 R192-25 R192-26 R192-27 R192-28 R192-29 R192-30 R192-31 R192-32 R192-33 R192-34 R192-35 R192-36 R192-37 R192-38 R192-39 R192-40 R192-41 R192-42 R132-10 R132-11 R132-12
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: stryker-node-esm (node-esm)

## S01 - Locked tests expect eight dev packages and both add-ons

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the locked tests that pin the old dependency list and the old launch line expect the ones of R131.
- **Depends on:** none
- **Tier:** main - test-fix work is the diff approved at Phase Review
- **Restores:** R131-09, R131-10. R131 adds R192's six packages to `devDependencies` and a second add-on to the `node-esm` stack.
- **Acceptance tests:** `tests/home-repo-workflow/p12-s02.test.mjs`
- **Files:** none
- **Decisions:**
  - `p12-s02` `[R131-09]`: the sorted `devDependencies` names are `@eslint/js`, `@stryker-mutator/core`, `@stryker-mutator/tap-runner`, `eslint`, `eslint-config-prettier`, `eslint-plugin-sonarjs`, `globals`, `prettier`.
  - `p12-s02` `[R131-10]`: the launch line is `Language Add-on: node-esm (eslint-node-esm, stryker-node-esm)`.
  - Titles stay. No other expectation changes. `[R180-06]` in `p16-s03` keeps the old line, because its own synthetic source holds only `stryker-node-esm`.
- **Do not:** change any other test, title, or assertion
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R131-09|R131-10)\]" tests/home-repo-workflow/p12-s02.test.mjs` exit 0
- **Stop and report if:** another locked test must change

## S02 - Dev packages and the add-on folder

- **Kind:** fix
- **Goal:** root `package.json` holds R192's six packages as dev packages, and the `node-esm` stack holds the skill folder `eslint-node-esm`.
- **Depends on:** S01
- **Tier:** junior - one npm command and one short skill file, both pinned
- **Restores:** R131-09, R131-10; the packages and the add-on folder are missing.
- **Files:** edit `package.json`; edit `package-lock.json`; create `language-addons/node-esm/eslint-node-esm/SKILL.md`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/SKILL.md:1 - the frontmatter keys and the stack line of an add-on skill`
- **Decisions:**
  - Run at the repository root: `npm install --save-dev --save-exact eslint@10.17.0 @eslint/js@10.0.1 eslint-plugin-sonarjs@4.2.3 globals@17.15.1 prettier@3.10.3 eslint-config-prettier@10.2.0`. In `package.json` only `devDependencies` changes, and the two StrykerJS versions stay.
  - `SKILL.md` frontmatter: `name: eslint-node-esm`; a one-line `description` that names ESLint, Prettier, and Node.js ESM (`.mjs`) repositories; `user-invocable: true`; `disable-model-invocation: false`.
  - `SKILL.md` body: the title `# ESLint and Prettier Adapter for Node ESM`; exactly one line `- **Lint stack:** node-esm`; a section `## Lint script` with the call `node <this skill folder>/scripts/lint-check.mjs check|fix|format [--at <ref>] -- [<path>...]`, what each operation does, and the exit codes `0` clean, `1` unusable run with `cause`, `2` at least one error or unformatted file; and a section `## Setup` that says this version has no guided setup yet: the Project Repo needs the six packages above in `devDependencies`, a root `eslint.config.mjs` and `.prettierrc.json`, and `lint.workflow.json` with `{"addon": "eslint-node-esm"}`.
  - The text holds no `.github/skills/` path.
- **Do not:** edit `tests/home-repo-workflow/**`, `README.md`, or `language-addons/README.md` (refreshed before Branch Landing); create `lint.workflow.json` or a lint or format settings file at the root; add `"type"` or `scripts` to `package.json`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R131-09|R131-10)\]" tests/home-repo-workflow/p12-s02.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; npm cannot reach its registry; npm prints a peer dependency error; a locked test looks wrong; same failure after 3 attempts

## S03 - `check` reports lint errors and format of the given files

- **Kind:** build
- **Goal:** `lint-check.mjs check -- <paths>` prints the lint result of the covered paths, or the first cause that makes the run unusable.
- **Depends on:** S02
- **Tier:** senior - creates the script structure that S04, S05, and S06 extend
- **Scenarios:**
  - R192-01: Given a set-up repository and `src/bad.mjs` holding `var x = 1`, when `check -- src/bad.mjs` runs, then it exits 2, `errors` holds `no-var` and `no-unused-vars` on line 1, `unformatted` is `["src/bad.mjs"]`, `cause` is `null`, and the file is byte-identical. (failure)
  - R192-02: Given `src/ok.mjs` holding `export const a = 1;` and a final newline, when `check -- src/ok.mjs README.md src/gone.mjs` runs, then it exits 0 with `files` `["src/ok.mjs"]`.
  - R192-03: Given the same function with 5 parameters in `src/f.mjs` and `core/x/tests/f.mjs`, when `check` runs on both, then `max-params` is reported only for `src/f.mjs`.
  - R192-04: Given `src/nested/eslint.config.mjs` that turns every rule off and `src/nested/.prettierrc.json` with `{"semi": false}`, when `check -- src/nested/v.mjs` runs on a file holding `export var y = 1;`, then `no-var` is reported and the file is not in `unformatted`. (failure)
  - R192-05: Given `src/broken.mjs` holding `/* eslint-disable no-var -- x */` and `export const = ;`, and `src/u.mjs` holding an `eslint-disable-next-line no-var` comment above a line without `var`, when `check` runs on both, then `src/broken.mjs` has exactly 1 entry, `parse-error` on line 2, and is not in `unformatted`, and `src/u.mjs` has 1 `unused-directive` entry. (failure)
  - R192-06: Given `.prettierignore` holding `vend/`, when `check -- src/b.cjs vend/d.mjs dist/c.mjs notes.txt src/a.js` runs on files that each hold unformatted `var` code, then `files` is `["src/b.cjs", "vend/d.mjs", "src/a.js"]`, `vend/d.mjs` has a `no-var` entry, and `unformatted` is `["src/b.cjs", "src/a.js"]`.
  - R192-07: Given a root `.editorconfig` with `indent_size = 2` and `src/.editorconfig` with `indent_size = 4`, when `check -- src/four.mjs lib/two.mjs` runs on files indented by 4 and by 2, then neither is unformatted and `settings` is `["eslint.config.mjs", ".prettierrc.json", ".editorconfig", "src/.editorconfig"]` with no `.prettierignore`.
  - R192-08: Given a set-up repository, when `check --` runs, then it exits 0 with empty `files`, `errors`, `unformatted`, and `exceptions`, and `settings` lists the root files; given `eslint.config.mjs` is missing, then it exits 1.
  - R192-09: Given each of the argument lists `lint -- a.mjs`, `check a.mjs`, `fix --at HEAD -- a.mjs`, `check --at -- a.mjs`, and `check --quiet -- a.mjs`, when the script runs, then it exits 1 with `cause` `usage: lint-check.mjs check|fix|format [--at <ref>] -- [<path>...]` and the four lists empty. (failure)
  - R192-10: Given `check -- src/ok.mjs ../other/a.mjs`, when it runs, then it exits 1 with `cause` `path is outside the repository: ../other/a.mjs`; the same holds for a path inside the repository that is a link to a folder outside it. (failure)
  - R192-11: Given no `node_modules/`, when `check --` runs, then it exits 1 with `cause` `eslint is not installed - run npm install` and `node_modules/` still does not exist; given every package except `prettier` and `eslint-config-prettier`, then the cause names `prettier`. (failure)
  - R192-12: Given in turn no `eslint.config.mjs`, no `.prettierrc.json`, an `eslint.config.mjs` that imports a missing package, an `eslint.config.mjs` that sets an unknown plugin's rule, a `.prettierrc.json` holding `{"semi": tru`, and one holding `{"printWidth": "x"}`, when `check --` runs, then it exits 1 with `<file> not found - run /eslint-node-esm` for the first two and a cause that starts with `<file> cannot be loaded - ` for the others. (failure)
  - R192-13: Given an `eslint.config.mjs` that prints a line to standard output and sets `no-console` to `warn`, when `check` runs on a file that calls `console.log`, then standard output is one JSON line, the exit is 2, and `errors` holds a `no-console` entry.
  - R192-14: Given a Project Repo with `Stack: node-esm`, `lint.workflow.json` `{"addon": "eslint-node-esm"}`, the add-on installed, and a Card whose `Files` name `src/bad.mjs` holding `var x = 1`, when Workflow Core's `focused-lint.mjs check` runs for that Card, then it exits 1 and prints a line that starts with `lint: src/bad.mjs:1 no-var - `; and the add-on's `SKILL.md` has exactly one `- **Lint stack:** node-esm` line and no `.github/skills/` path. (failure)
  - R192-15: Given an `eslint.config.mjs` with a local rule that throws `Error('boom')` on `src/a.mjs`, when `check -- src/a.mjs` runs, then it exits 1 with `cause` `eslint did not finish: boom`; given a `.prettierrc.json` plugin whose parser throws `Error('kaboom')` for that file, then the cause is `prettier did not finish: kaboom`. (failure)
  - Q-offline-lint: Given a preload that makes every network call throw, when `check` runs on `src/bad.mjs`, then its standard output and exit code equal the ones without the preload.
- **Acceptance tests:** `tests/home-repo-workflow/p19-s03.test.mjs`
- **Files:** create `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs`; create `language-addons/node-esm/eslint-node-esm/scripts/lint-tools.mjs`; create `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs`; create `tests/unit/lint-check-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/lint-core.mjs:75 - readLintRun, the contract that the printed result must meet`; `core/skills/pull-work/scripts/lint-run.mjs:56 - runLint, how the script is called`; `tests/unit/mutation-config-core.test.mjs:1 - unit suite of an add-on's pure module`
- **Decisions:**
  - `lint-check-core.mjs` is pure and exports: `PACKAGES` (`eslint`, `@eslint/js`, `eslint-plugin-sonarjs`, `globals`, `prettier`, `eslint-config-prettier`, in this order); `parseArgs(argv)` -> `{ operation, at, paths }` (`at` is `null` without `--at`) or `null` for a usage error; `errorEntry(file, message)` for one ESLint message; `firstLine(error)`; `resultOf({ files, errors, unformatted, exceptions, settings })` with `cause: null`; `unusable(cause)` with every list empty, `settings` included; `exitCode(result)`.
  - `errorEntry`: `line` is the message's `line` when it is an integer of 0 or more, else 0. `rule` is `ruleId`; without one it is `parse-error` when `fatal` is `true`, else `unused-directive`. Severity is never read.
  - `firstLine`: the first non-empty line of the error's message, without terminal color codes, trimmed.
  - `lint-tools.mjs` exports the class `UnusableRun` (carries `cause`), `loadTools(root)`, and the functions that lint and format-check one text. `lint-check.mjs` reads arguments, runs the operation, and prints. Every `UnusableRun` becomes `unusable(cause)` and exit 1. No error leaves the script as a stack trace.
  - Order of causes: usage, path outside, package not installed, settings file not found, settings file that cannot be loaded, `eslint did not finish: ` or `prettier did not finish: `. Every setup check also runs with 0 paths.
  - Installed means that `node_modules/<package>/package.json` exists in the root itself. A `node_modules/` in a parent folder does not count.
  - Loading: `createRequire(join(root, 'package.json')).resolve(<name>)`, then `await import(pathToFileURL(<resolved>).href)`, and `default` when the module has one.
  - ESLint: `new ESLint({ cwd: root, overrideConfigFile: join(root, 'eslint.config.mjs') })`, and `lintText(text, { filePath })` per covered file. The settings file is loaded by `calculateConfigForFile` on a `.mjs` path in the root; an error there is `eslint.config.mjs cannot be loaded - <first line>`.
  - Prettier: `resolveConfig(file, { config: join(root, '.prettierrc.json'), editorconfig: true, useCache: false })`, then `check(text, { ...options, filepath: file })`. `getFileInfo(file, { ignorePath: join(root, '.prettierignore') })` decides what is ignored. The settings check resolves the options for a `.mjs` path in the root and runs `check('', ...)` with them; an error in either is `.prettierrc.json cannot be loaded - <first line>`.
  - A path is covered when it is a regular file, ends in `.js`, `.mjs`, or `.cjs`, and `isPathIgnored` is `false`. `files` and every entry use the path as it was given. A path given twice is handled once, at its first position.
  - A file that ESLint cannot parse is not format-checked. A `SyntaxError` from Prettier on a file that ESLint parsed adds 1 `parse-error` entry on the error's `loc.start.line` to ESLint's entries for that file, in line order. Such a file has no entry in `unformatted` or `exceptions`.
  - A path is outside when it resolves to a place outside the root, or when it exists and its real path is outside the root's real path.
  - `settings`: `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, and `.editorconfig` of the root, then every other `.editorconfig` in a parent folder of any given path, sorted, with `/` separators; only files that exist.
  - While the operation runs, `process.stdout.write` is sent to standard error, so a settings file cannot break the one JSON line. The script ends with `process.exit` after the line is written.
  - `exceptions` is `[]` until S04. `fix`, `format`, and `--at` are valid arguments; until S05 and S06 they end as an unusable run with `cause` `<operation> is not built yet`.
- **Do not:** edit `tests/home-repo-workflow/**` or `core/**`; add a dependency; install anything from the script; read a nested ESLint or Prettier settings file; write a file in the Project Repo
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-01|R192-02|R192-03|R192-04|R192-05|R192-06|R192-07|R192-08|R192-09|R192-10|R192-11|R192-12|R192-13|R192-14|R192-15|Q-offline-lint)\]" tests/home-repo-workflow/p19-s03.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-check-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - The result lists every Lint Exception

- **Kind:** build
- **Goal:** `exceptions` holds one entry for every comment that turns a lint or format rule off or sets one, with its scope, rules, reason, and date.
- **Depends on:** S03
- **Tier:** senior - scope rules need care with syntax trees
- **Scenarios:**
  - R192-16: Given `/* eslint-disable max-depth -- until 2027-03-31: parser rewrite */` at the top of `src/legacy.mjs` with no `eslint-enable`, when `check` runs, then its entry has `line` 1, `scope` `file`, `rules` `["max-depth"]`, `reason` `parser rewrite`, and `until` `2027-03-31`.
  - R192-17: Given `// eslint-disable-next-line` with no rule above a `var` line, when `check` runs, then its entry has `scope` `line`, `rules` `[]`, and `reason` `null`. (failure guard for workflow-core R197)
  - R192-18: Given `// format: matrix layout` directly above `// prettier-ignore` and a one-line array, when `check` runs, then its entry has `rules` `["format"]`, `scope` `line`, and `reason` `matrix layout`; with an empty line between the two comments, `reason` is `null`.
  - R192-19: Given `eslint-disable no-var, no-empty` comments that are closed by a bare `eslint-enable` inside the same function, closed by it directly around one exported function, closed by it around two functions, and closed inside one function only for `no-var`, when `check` runs, then the scopes are `function`, `function`, `file`, and `file`.
  - R192-20: Given `/* eslint no-var: "error" -- strict here */`, `/* global zed */`, and `/* exported k */`, when `check` runs, then the entries have the rules `["no-var"]`, `["no-undef"]`, and `["no-unused-vars"]`, `scope` `file`, and the reasons `strict here`, `null`, and `null`.
  - R192-21: Given `export const s = "/* eslint-disable */";`, a line comment `// eslint-disable no-var`, and a file that cannot be parsed and starts with `/* eslint-disable */`, when `check` runs on the three files, then `exceptions` is `[]`.
  - R192-22: Given `// prettier-ignore` above a function of 3 lines, above an array of 3 lines inside a function, and above an array of 3 lines at the top level, when `check` runs, then the scopes are `function`, `function`, and `file`.
  - R192-23: Given `// eslint-disable-line no-var -- until 2027-02-30: later` and `/* eslint-disable no-var -- until 2027-03-31 */`, when `check` runs, then the first has `until` `null` and `reason` `until 2027-02-30: later`, and the second has `until` `2027-03-31` and `reason` `null`. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p19-s04.test.mjs`
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-tools.mjs`; create `language-addons/node-esm/eslint-node-esm/scripts/lint-comments.mjs`; create `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs`; create `tests/unit/lint-exceptions-core.test.mjs`
- **Patterns:** `core/skills/pull-work/scripts/lint-core.mjs:55 - isException, the shape of one entry`; `tests/unit/mutation-config-core.test.mjs:1 - unit suite of an add-on's pure module`
- **Decisions:**
  - `lint-comments.mjs` exports `readComments(sourceCode)`: it turns ESLint's `SourceCode` into plain facts (offsets, lines, rule names, texts, ranges). `lint-exceptions-core.mjs` is pure and exports `exceptionEntries(file, facts)` and `splitReason(text)` -> `{ reason, until }`. The core decides scope, reason, and date; its unit suite uses plain facts and loads no package.
  - The `SourceCode` comes from a second `ESLint` instance with one local plugin rule that only reads it, `ruleFilter` for that rule alone, and `linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'off' }`, so a comment in the file cannot turn it off. Its messages are ignored.
  - Disable comments come from `sourceCode.getDisableDirectives().directives` (`type`, `value`, `justification`, `node`). Rule names are split at `,`, trimmed, and freed of one pair of quotes, as ESLint does; empty names are dropped.
  - `eslint`, `global`, `globals`, and `exported` comments come from `sourceCode.getInlineConfigNodes()`. The rules of an `eslint` comment are the keys that `sourceCode.applyInlineConfig().configs` gives for the same comment, else `[]`. Their reason is the text after the first `--` that has white space on both sides.
  - Closing of an `eslint-disable`: for each rule it names, the first later `eslint-enable` that is bare or names that rule; for one that names no rule, the first later bare `eslint-enable`. The last of these is its end. Without an end for every rule the scope is `file`.
  - `function` scope: one function holds both the comment and its end; or the code between them, from its first to its last token, is exactly one function: a function declaration, a `const`, `let`, or `var` statement with one function value, an assignment of a function, or a class or object member that is a function, each with its `export` part and without a trailing `,`.
  - `prettier-ignore`: a line or block comment whose trimmed text is exactly `prettier-ignore`. It covers the first node that begins after it among the children of the smallest node around it. No such node gives `line`. A one-line node gives `line` before any other rule.
  - The `// format: <reason>` comment is a line comment that ends on the line directly above the `prettier-ignore` comment.
  - `splitReason`: `until` needs `until `, a date `YYYY-MM-DD` that exists in the calendar, and then no further digit. The rest loses one leading `:` and is trimmed; an empty rest is `null`.
  - Entries follow the order of `files`, then line, then position. All three operations report them. An `eslint-enable` is never an entry.
- **Do not:** edit `tests/home-repo-workflow/**` or `core/**`; search the file text for comments with a regular expression; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-16|R192-17|R192-18|R192-19|R192-20|R192-21|R192-22|R192-23)\]" tests/home-repo-workflow/p19-s04.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-exceptions-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - `fix` and `format` change only the covered files

- **Kind:** build
- **Goal:** `fix` applies ESLint's automatic fixes and the format, `format` applies only the format, and both report what `check` would report afterwards.
- **Depends on:** S04
- **Tier:** junior - extends S03's script, and the order of work is pinned
- **Scenarios:**
  - R192-24: Given `src/broken.mjs` holding `export const = ;` and an unformatted `src/a.mjs`, when `format -- src/broken.mjs src/a.mjs` runs, then `src/a.mjs` is formatted, `src/broken.mjs` is byte-identical, and the exit is 2 with 1 `parse-error`. (failure)
  - R192-25: Given `src/x.mjs` holding `var x = 1` and `export { x }`, and an unformatted `src/other.mjs` that is not given, when `fix -- src/x.mjs` runs, then `src/x.mjs` holds `const x = 1;` and `export { x };`, the exit is 0, and `git status --porcelain` names only `src/x.mjs`.
  - R192-26: Given the same `src/x.mjs`, when `format -- src/x.mjs` runs, then it holds `var x = 1;` and `export { x };`, and the exit is 2 with a `no-var` entry and `unformatted` `[]`.
  - R192-27: Given `fix -- ../other/a.mjs`, when it runs, then it exits 1 with `cause` `path is outside the repository: ../other/a.mjs`, and that file is unchanged. (failure)
  - R192-28: Given an unformatted `src/a.mjs` and an `eslint.config.mjs` with a local rule that throws on `src/z.mjs`, when `fix -- src/a.mjs src/z.mjs` runs, then it exits 1 with a cause that starts with `eslint did not finish: `, and both files are byte-identical. (failure)
  - R192-29: Given an unformatted `src/a.mjs` and an unformatted, write-protected `src/z.mjs`, when `format -- src/a.mjs src/z.mjs` runs, then it exits 1 with a cause that starts with `prettier did not finish: `, and both files are byte-identical; and given `.prettierignore` holding `vend/`, when `fix -- vend/d.mjs` runs on `var d=1` and `export { d }`, then the file holds `const d=1` and keeps its format. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p19-s05.test.mjs`
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-tools.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs`; edit `tests/unit/lint-check-core.test.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs:1 - the check operation that S03 built, by its function names`
- **Decisions:**
  - Order: compute the new text of every covered file in memory, check those texts, and only then write. A run that becomes unusable before the writes has changed nothing.
  - New text: `fix` takes the `output` of an `ESLint` instance with `fix: true` (the old text when there is none), then the format. `format` takes the format only. A file with a `parse-error` keeps its bytes. A file that `.prettierignore` ignores is not formatted.
  - A file is written only when its new text differs. When a write fails, every file already written and the file whose write failed get their old bytes back, and the cause is `prettier did not finish: <first line of the error>`.
  - The report is the one of `check` on the new texts, `exceptions` included.
  - `fix` and `format` with 0 paths behave like `check` with 0 paths.
- **Do not:** edit `tests/home-repo-workflow/**` or `core/**`; write a path that is not covered; leave a temporary file in the Project Repo
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-24|R192-25|R192-26|R192-27|R192-28|R192-29)\]" tests/home-repo-workflow/p19-s05.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-check-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - `check --at` reads the content of a commit

- **Kind:** build
- **Goal:** `check --at <ref> -- <paths>` reports on the content that the paths have at that commit, under the settings on disk.
- **Depends on:** S05
- **Tier:** junior - one more way to read a file's text in S03's script
- **Scenarios:**
  - R192-30: Given `src/a.mjs` that holds `export var a = 1;` at `HEAD` and `export const a = 1;` on disk, when `check --at HEAD -- src/a.mjs` runs, then it exits 2 with a `no-var` entry; when `eslint.config.mjs` on disk then turns `no-var` off without a commit, then it exits 0; and the file on disk is byte-identical.
  - R192-31: Given `src/new.mjs` only on disk and `src/old.mjs` only at `HEAD`, when `check --at HEAD -- src/new.mjs src/old.mjs` runs, then `files` is `["src/old.mjs"]`.
  - R192-32: Given `check --at no-such-ref -- src/a.mjs`, when it runs, then it exits 1 with `cause` `unknown ref: no-such-ref`. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p19-s06.test.mjs`
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-tools.mjs`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs:92 - git, a Git call without a shell`
- **Decisions:**
  - The ref is resolved once with `git rev-parse --verify --quiet --end-of-options <ref>^{commit}`; a failure is `unknown ref: <ref>`. This cause comes after the settings causes, and it also applies with 0 paths.
  - The text of a path is the output of `git cat-file blob <commit>:./<path relative to the root, with />`, read as UTF-8. A path that has no blob there is not in `files`.
  - With `--at`, a path need not exist on disk; the file ending, the ignore rules, and the outside check apply as before. Settings and `.editorconfig` files are always read from disk.
- **Do not:** edit `tests/home-repo-workflow/**` or `core/**`; check out, stash, or write any file
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-30|R192-31|R192-32)\]" tests/home-repo-workflow/p19-s06.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - The Update Script leaves lint and format settings files out

- **Kind:** build
- **Goal:** the Update Script installs `eslint-node-esm` and never a `Lint Config` or a lint or format settings file.
- **Depends on:** none
- **Tier:** junior - extends one existing name check
- **Scenarios:**
  - R132-10: Given a source holding root `lint.workflow.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, and `.editorconfig`, a stray `language-addons/node-esm/eslint-node-esm/eslint.config.mjs` that imports `eslint/config`, and `.eslintrc.json`, `prettier.config.mjs`, and `lint.workflow.json` in folders under `core/`, when the Update Script runs, then it exits 0, prints no `third-party-import`, none of these files is in the Home Repo or counted in `Files:`, and `.workflow-core/language-addons/node-esm/eslint-node-esm/SKILL.md` and `scripts/lint-check.mjs` are installed.
  - R132-11: Given `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs` containing `await import('eslint')`, when the Update Script runs, then it prints `update failed: third-party-import: language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs: eslint`, exits non-zero, and the Home Repo is unchanged. (failure)
  - R132-12: Given two sources that differ only in such settings files, when each fills its own Home Repo, then both print the same workflow version; and given a Home Repo whose manifest lists `.workflow-core/language-addons/stk/.prettierrc.json` from an older install, when the Update Script runs, then that file is removed.
- **Acceptance tests:** `tests/home-repo-workflow/p19-s07.test.mjs`
- **Files:** edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:148 - isExcludedFile, the name check to extend`; `scripts/update-home.mjs:9 - SKIPPED_FILES, the exact names`
- **Decisions:**
  - `SKIPPED_FILES` also holds `lint.workflow.json`, `.prettierignore`, and `.editorconfig`.
  - `isExcludedFile` also excludes names that start with `eslint.config.`, `prettier.config.`, `.eslintrc`, or `.prettierrc`.
  - The comment above `isExcludedFile` names lint and format settings files too. Nothing else changes: the walk, the import check, the mirror, and the version already use this check.
- **Do not:** edit `tests/home-repo-workflow/**`; change the import check; exclude any other file name
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R132-10|R132-11|R132-12)\]" tests/home-repo-workflow/p19-s07.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - Kill P19 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `2bd5174dece9231d5bd9e189b76a1269747dda77`
- **Targets:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:9:ArrayDeclaration` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:9` ArrayDeclaration -> `[]`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:9:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:9` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:11:ArrayDeclaration` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:11` ArrayDeclaration -> `[]`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:11:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:11` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:25:Regex` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:25` Regex -> `/:/`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32` Regex -> `/(['"]?)(.*)\1$/s`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex#4` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32` Regex -> `/^(['"]?)(.*)\1/s`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32` Regex -> `/^(['"])(.*)\1$/s`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:36:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:36` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:42:MethodExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:42` MethodExpression -> `facts.wholeFunctions.every(range => range[0] === start && range[1] === end)`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:42:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:42` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:46:MethodExpression#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:46` MethodExpression -> `facts.directives.filter(directive => directive.type === 'enable' && directive.range[0] > disable.range[0])`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:47:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:47` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:47:EqualityOperator#3` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:47` EqualityOperator -> `directive.range[0] >= disable.range[0]`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:48:ArrowFunction` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:48` ArrowFunction -> `() => undefined`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:48:ArithmeticOperator` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:48` ArithmeticOperator -> `a.range[0] + b.range[0]`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:55:EqualityOperator#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:55` EqualityOperator -> `end.range[0] >= last.range[0]`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:55:ConditionalExpression#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:55` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:59:StringLiteral#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:59` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:59:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:59` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:63:ConditionalExpression#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:63` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:63:EqualityOperator#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:63` EqualityOperator -> `token[0] > disable.range[1]`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:64:ConditionalExpression#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:64` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:64:EqualityOperator` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:64` EqualityOperator -> `token[1] < end.range[0]`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:65:LogicalOperator` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:65` LogicalOperator -> `first || last`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:69:ConditionalExpression#3` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:69` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:103:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:103` StringLiteral -> `"Stryker was here!"`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:105:ArrayDeclaration` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:105` ArrayDeclaration -> `[]`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:104:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:104` StringLiteral -> `"Stryker was here!"`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:105:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:105` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:15:MethodExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:15` MethodExpression -> `value.endsWith('-')`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:20:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:20` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:37:EqualityOperator#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:37` EqualityOperator -> `line > 0`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:44:OptionalChaining` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:44` OptionalChaining -> `error.message`
- **No coverage:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs` - 5 no-coverage mutants on lines 71
- **Critique:** none
- **Confirmed equivalents:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex` - with no m flag the optional quote group and dot-all .* always match at position 0, so dropping ^ changes nothing; a probe of 97,662 strings found 0 differences.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex#2` - the mutant fails to match only where the original takes the empty quote group and replaces the name with itself; the same probe found 0 differences.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:47:EqualityOperator#3` - >= differs only for an enable at the disable's start offset, which readComments cannot produce, because each directive comes from its own comment and has one type.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:55:EqualityOperator#2` - ends holds references from one enables array, and two entries with equal start are the same object, so either branch returns it.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:103:StringLiteral` - above only feeds startsWith('format:'), and both fallbacks fail it, so the reason is empty either way.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:37:EqualityOperator#2` - 0 gives 0 both ways; ESLint does not report -0, and the printed JSON is 0 for both.
- **Verdict:** approve
- **Claims:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex` - without ^, the match still always succeeds at position 0 (the quote group is optional and . matches everything with the s flag), so the result is the same.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex#2` - the only difference is that an unquoted name no longer matches, and the original replaces such a name with itself.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:47:EqualityOperator#3` - >= differs only if an enable comment starts at the same offset as the disable comment, and two different comments cannot.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:55:EqualityOperator#2` - two ends with equal start offsets are the same enable comment object, so either branch returns the same value.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:103:StringLiteral` - the replacement fallback does not start with format:, so the reason is empty, as with the empty string.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:37:EqualityOperator#2` - for line 0, line > 0 ? line : 0 also gives 0.
- **Waiver drafts:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs","mutator":"Regex","source":"  const names = value.split(',').map((name) => name.trim().replace(/^(['\"]?)(.*)\\1$/s, '$2'));","diff":"/(['\"]?)(.*)\\1$/s","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex#2` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs","mutator":"Regex","source":"  const names = value.split(',').map((name) => name.trim().replace(/^(['\"]?)(.*)\\1$/s, '$2'));","diff":"/^(['\"])(.*)\\1$/s","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex#2`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:47:EqualityOperator#3` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs","mutator":"EqualityOperator","source":"    .filter((directive) => directive.type === 'enable' && directive.range[0] > disable.range[0])","diff":"directive.range[0] >= disable.range[0]","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:47:EqualityOperator#3`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:55:EqualityOperator#2` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs","mutator":"EqualityOperator","source":"  return ends.reduce((last, end) => (end.range[0] > last.range[0] ? end : last));","diff":"end.range[0] >= last.range[0]","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:55:EqualityOperator#2`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:103:StringLiteral` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs","mutator":"StringLiteral","source":"    const above = comment.above?.trim() ?? '';","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:103:StringLiteral`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:37:EqualityOperator#2` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"EqualityOperator","source":"    line: Number.isInteger(line) && line >= 0 ? line : 0,","diff":"line > 0","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:37:EqualityOperator#2`
- **Files:** edit `tests/unit/lint-check-core.test.mjs`; edit `tests/unit/lint-exceptions-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `tests/home-repo-workflow`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/lint-check-core.test.mjs tests/unit/lint-exceptions-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:37:EqualityOperator#2`, `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex`, `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:32:Regex#2`, `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:47:EqualityOperator#3`, `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:55:EqualityOperator#2`, `language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs:103:StringLiteral`
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 299 killed, 6 survived, 0 no coverage, score 98.0%
- **Rerun log:** `reports/mutation/stryker.log`

## S09 - Regression cases for S10

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R192-33, R192-34
- **Restores:** R192-33, R192-34
- **Verdict:** approve
- **Acceptance tests:** `tests/home-repo-workflow/p19-s05.test.mjs`, `tests/home-repo-workflow/p19-s04.test.mjs`
- **Goal:** a file that ESLint parses but Prettier rejects with a `SyntaxError` is a file that cannot be parsed (R192). The finding: `fix` rewrites such a file, and its Lint Exceptions are still listed. In both cases `.prettierrc.json` is `{"overrides":[{"files":"src/x.mjs","options":{"parser":"json"}}]}`. Failing inputs:
  - R192-33, in `p19-s05.test.mjs`: `src/x.mjs` holds `var x = 1;\nexport { x };\n` and the unformatted `src/a.mjs` holds `export const a   =   1\n`. `fix -- src/x.mjs src/a.mjs` exits 2; `src/x.mjs` is byte-identical and has exactly 1 `parse-error` entry; `src/a.mjs` is formatted; `unformatted` is `[]`.
  - R192-34, in `p19-s04.test.mjs`: the committed `src/x.mjs` holds `// eslint-disable-next-line no-var -- x\nvar x = 1;\nexport { x };\n`. Each of `check`, `check --at HEAD`, `format`, and `fix` on it exits 2 with 1 `parse-error` on line 2, `exceptions` `[]`, and `unformatted` `[]`, and the file is byte-identical.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-33|R192-34)\]" tests/home-repo-workflow/p19-s05.test.mjs tests/home-repo-workflow/p19-s04.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts

## S10 - Review round 1 fix: a Prettier parse error is not handled as "cannot be parsed"

- **Kind:** fix
- **Goal:** a file that Prettier rejects with a `SyntaxError` has no `unformatted` or `exceptions` entry in `check`, `check --at`, `format`, or `fix`, and `fix` leaves it byte-identical while it still handles the other paths. This holds for a parser override and for a plugin parser that throws a `SyntaxError`, and for every kind of Lint Exception.
- **Depends on:** S09
- **Tier:** junior - two small changes on pinned lines
- **Restores:** review - a file that ESLint parses but Prettier rejects with a `SyntaxError` is not treated as a file that cannot be parsed; reaches Card Kinds: every Kind whose Files the focused lint covers; run modes: check, check --at, format (exceptions), fix (exceptions and rewritten bytes); inputs: a parser override that rejects JavaScript, a plugin parser that throws a SyntaxError, every Lint Exception kind
- **Pre-fix:** 8dfadb577c5963d5c45172c75f458cd8eda21637
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-tools.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs:64 - checkFile, the ESLint parse-error path that already returns no exceptions`; `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs:119 - nextText, the text that fix and format write`; `language-addons/node-esm/eslint-node-esm/scripts/lint-tools.mjs:174 - formatText, which hides the SyntaxError`
- **Decisions:**
  - When the format of ESLint's fixed text raises a `SyntaxError`, `fix` keeps the original text, and the report is the `check` of that original text.
  - `errors` keeps ESLint's own entries plus the 1 `parse-error` entry, in line order.
  - A Prettier error that is not a `SyntaxError` stays `prettier did not finish: <first line>`.
  - A file that `.prettierignore` ignores is not parsed by Prettier: `fix` still writes ESLint's fixes to it, and its exceptions stay listed.
- **Do not:** edit `tests/home-repo-workflow/**` or `core/**`; change what `check` reports for a file that both tools parse; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-33|R192-34)\]" tests/home-repo-workflow/p19-s05.test.mjs tests/home-repo-workflow/p19-s04.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S11 - Regression cases for S12

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R192-35, R192-36
- **Restores:** R192-35, R192-36
- **Verdict:** approve
- **Acceptance tests:** `tests/home-repo-workflow/p19-s04.test.mjs`
- **Goal:** code that is exactly one function has scope `function` (R192). The finding: a bare arrow or function expression and a default-exported arrow get scope `file`. Failing inputs, each with `check` and `scope` `function` expected for every entry:
  - R192-35: `// prettier-ignore` directly above a 3-line `(a) => {\n    return a;\n  }` as a call argument (`globalThis.register(...)`), as an array element, and as a `const` initializer; above a 3-line `function (a) {...}` as a call argument; and above a 3-line `export default (a) => {...};`.
  - R192-36: `/* eslint-disable no-var -- r */` and `/* eslint-enable no-var */` directly around `export default (a) => {\n  var b = a;\n  return b;\n};`, and directly around the same arrow as the only call argument with no trailing comma.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-35|R192-36)\]" tests/home-repo-workflow/p19-s04.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts

## S12 - Review round 1 fix: one-function code is not recognized

- **Kind:** fix
- **Goal:** a bare arrow or function expression (call argument, array element, initializer, expression statement) and a default-exported arrow count as exactly one function, for `prettier-ignore` and for a closed `eslint-disable`, in `check`, `check --at`, `fix`, and `format`.
- **Depends on:** S11
- **Tier:** junior - a small change to two functions, with the forms pinned
- **Restores:** review - code that is exactly one function gets scope `file` when it is a bare function value or a default-exported arrow; reaches Card Kinds: every Kind whose Files the focused lint covers; run modes: check, check --at, fix, format; inputs: prettier-ignore above a multi-line function as a call argument, array element, const initializer, expression statement, or default export, and eslint-disable with eslint-enable directly around a default-exported arrow or an arrow argument
- **Pre-fix:** 8dfadb577c5963d5c45172c75f458cd8eda21637
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-comments.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-comments.mjs:11 - isFunctionStatement, the forms that count now`; `language-addons/node-esm/eslint-node-esm/scripts/lint-comments.mjs:18 - isWholeFunction, the export and member forms`
- **Decisions:**
  - A whole function is also: a bare function node (`FunctionDeclaration`, `FunctionExpression`, `ArrowFunctionExpression`), an `ExpressionStatement` that holds only a function, and `export default` of a function value.
  - The forms that count now stay. A trailing `,` between the two comments still gives `file`. A class expression still gives `file`.
- **Do not:** edit `tests/home-repo-workflow/**` or `core/**`; edit `lint-exceptions-core.mjs`; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-35|R192-36)\]" tests/home-repo-workflow/p19-s04.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S13 - Regression cases for S14

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R192-37, R192-38
- **Restores:** R192-37, R192-38
- **Verdict:** approve
- **Acceptance tests:** `tests/home-repo-workflow/p19-s05.test.mjs`
- **Goal:** `format` changes the format only and `fix` applies only ESLint's fixes and the format (R192). The finding: both replace every byte that is not valid UTF-8 with `EF BF BD`. The files are written and compared as raw bytes (`Buffer`). Failing inputs:
  - R192-37: `src/n.mjs` holds the bytes `// caf` `E9` `\nexport const a="` `E9 FF` `";\n`. `format -- src/n.mjs` exits 0, and the file holds `// caf` `E9` `\nexport const a = "` `E9 FF` `";\n`.
  - R192-38: `src/m.mjs` holds the bytes `EF BB BF` `// ` `C3 A9` ` ok ` `E9` `\nvar a=1;\nexport { a };\n`. `fix -- src/m.mjs` exits 0, and the file holds `EF BB BF` `// ` `C3 A9` ` ok ` `E9` `\nconst a = 1;\nexport { a };\n`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-37|R192-38)\]" tests/home-repo-workflow/p19-s05.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts

## S14 - Review round 1 fix: `fix` and `format` lose bytes that are not UTF-8

- **Kind:** fix
- **Goal:** `fix` and `format` still fix and format a file that holds bytes that are not valid UTF-8, and every byte that is not part of a fix or of the format keeps its value: in comments, in strings, in a file that mixes valid and invalid UTF-8, and in a file with a BOM.
- **Depends on:** S13, S10
- **Tier:** senior - a reversible decoding that must survive ESLint and Prettier
- **Restores:** review - `fix` and `format` replace bytes that are not valid UTF-8 with U+FFFD; reaches Card Kinds: every Kind whose Files the focused lint covers; run modes: fix and format; inputs: invalid bytes in a comment or a string, a file that mixes valid and invalid UTF-8, a file with a BOM
- **Pre-fix:** 8dfadb577c5963d5c45172c75f458cd8eda21637
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs`; edit `tests/unit/lint-check-core.test.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs:152 - apply, which decodes, computes, reports, and writes`; `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:43 - firstLine, a small pure helper with unit cases`
- **Decisions:**
  - `fix` and `format` work on a reversible text: each invalid byte `b` becomes the lone surrogate `U+DC00 + b`, and writing turns it back into that byte. Valid UTF-8, also a BOM, decodes as before.
  - The encode and decode pair is pure and stands in `lint-check-core.mjs`, with unit cases in `tests/unit/lint-check-core.test.mjs`: plain ASCII, valid multi-byte text, a BOM, a lone invalid byte, two invalid bytes in a row, a cut-off multi-byte sequence, and valid next to invalid bytes.
  - Do not decode as latin1: in valid UTF-8 such as `C3 A0`, the byte `A0` would become a no-break space that can be trimmed at the end of a comment.
  - `check` and `check --at` keep reading as UTF-8. The report of `fix` and `format` is what `check` gives for the bytes that are written.
  - A file that is not valid UTF-8 adds no error entry and no `cause`.
  - A file whose new text equals its old text is not written, as before.
- **Do not:** edit `tests/home-repo-workflow/**` or `core/**`; edit `lint-tools.mjs`; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-37|R192-38)\]" tests/home-repo-workflow/p19-s05.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-check-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S15 - Kill P19 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `c031e0235ad3dc4b41fc422b1ccdac7497876f90`
- **Targets:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:41:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:41` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:41:EqualityOperator#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:41` EqualityOperator -> `lead > 0xe0`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:42:EqualityOperator#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:42` EqualityOperator -> `lead > 0xc0`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:46:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:46` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:52:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:52` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64` StringLiteral -> `""`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ArithmeticOperator#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64` ArithmeticOperator -> `part.charCodeAt(0) + ESCAPE_BASE`
- **Waived:** 6
- **Critique:** none
- **Confirmed equivalents:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:42:EqualityOperator#2` - only lead 0xC0 differs, and it is escaped as one byte either way; no decode difference on any input of 0-2 bytes, all sequences of up to 5 edge bytes, or 300k random inputs.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:46:ConditionalExpression` - without the fast path the output is identical; checked every non-surrogate code point (BOM included) and the byte inputs above.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:52:ConditionalExpression` - the surviving mutant replaces only the left operand sequence.length === length with true; isUtf8 accepts none of the possible cut-off sequences (checked exhaustively).
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:StringLiteral` - an empty encoding gives the same bytes as utf8 in encodeText for every single code unit, every code point, and 300k random strings with lone surrogates.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ArithmeticOperator#2` - an odd-index part is always one unit in U+DC80..U+DCFF, and 0x1B800 + b truncates to b.
- **Verdict:** approve
- **Claims:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:42:EqualityOperator#2` - only lead 0xC0 changes (length 1 instead of 2), and no sequence containing C0 is valid UTF-8, so both lengths escape that one byte and advance by 1.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:46:ConditionalExpression` - without the fast path, the loop splits valid UTF-8 into exactly its own characters and decodes each one unchanged, BOM included, so the returned string is the same.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:52:ConditionalExpression` - the length test only fails for a sequence cut off at the end of the buffer, and isUtf8 is already false for every such sequence.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:StringLiteral` - Buffer.from(string, empty string) treats an empty encoding as UTF-8.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ArithmeticOperator#2` - the odd-index part is always U+DC00 + b, and Buffer.from([n]) keeps only n & 0xFF, which is b whether 0xDC00 is added or subtracted.
- **Waiver drafts:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:42:EqualityOperator#2` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"EqualityOperator","source":"  return lead >= 0xc0 ? 2 : 1;","diff":"lead > 0xc0","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:42:EqualityOperator#2`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:46:ConditionalExpression` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"ConditionalExpression","source":"  if (isUtf8(bytes)) return bytes.toString('utf8');","diff":"false","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:46:ConditionalExpression`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:52:ConditionalExpression` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"ConditionalExpression","source":"    const valid = sequence.length === length && isUtf8(sequence);","diff":"true","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:52:ConditionalExpression`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:StringLiteral` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"StringLiteral","source":"      index % 2 === 1 ? Buffer.from([part.charCodeAt(0) - ESCAPE_BASE]) : Buffer.from(part, 'utf8')","diff":"\"\"","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:StringLiteral`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ArithmeticOperator#2` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"ArithmeticOperator","source":"      index % 2 === 1 ? Buffer.from([part.charCodeAt(0) - ESCAPE_BASE]) : Buffer.from(part, 'utf8')","diff":"part.charCodeAt(0) + ESCAPE_BASE","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ArithmeticOperator#2`
- **Files:** edit `tests/unit/lint-check-core.test.mjs`; edit `tests/unit/lint-exceptions-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `tests/home-repo-workflow`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/lint-check-core.test.mjs tests/unit/lint-exceptions-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:42:EqualityOperator#2`, `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:46:ConditionalExpression`, `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:52:ConditionalExpression`, `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ArithmeticOperator#2`, `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:StringLiteral`
- **Rerun waived:** 6
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 334 killed, 11 survived, 0 no coverage, score 96.8%
- **Rerun log:** `reports/mutation/stryker.log`

## S16 - Regression cases for S17

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R192-39, R192-40, R192-41, R192-42
- **Restores:** R192-39, R192-40, R192-41, R192-42
- **Verdict:** approve
- **Acceptance tests:** `tests/home-repo-workflow/p19-s05.test.mjs`
- **Goal:** `fix` and `format` report what `check` would report afterwards, and a formatted file is clean (R192). The finding: `fix` and `format` count each byte of a cut-off UTF-8 sequence as one column, but `check` counts the whole sequence as one, so the written file fails the check of its own bytes and a second run does not repair it. The files are written and compared as raw bytes (`Buffer`). `.prettierrc.json` is `{}` (width 80). `a*54` means 54 times the letter `a`, and hex pairs are raw bytes. Each case expects exit 0 and `unformatted` `[]`. Failing inputs:
  - R192-39: `format -- src/c.mjs` on `export const v = ["` a*54 `E2 82` `", 1];\n` leaves the bytes unchanged.
  - R192-40: `fix -- src/d.mjs` on `var v = ["` a*61 `F0 9F 98` `", 1];\nexport { v };\n` gives `const v = ["` a*61 `F0 9F 98` `", 1];\nexport { v };\n`.
  - R192-41: `format -- src/e.mjs` on `export const v = [/* ` a*46 `E2 82` ` */ "b", 1];\n` leaves the bytes unchanged.
  - R192-42: `format -- src/g.mjs` on the already broken `export const v = [\n  "` a*54 `F0 9F` `",\n  1,\n];\n` gives `export const v = ["` a*54 `F0 9F` `", 1];\n`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-39|R192-40|R192-41|R192-42)\]" tests/home-repo-workflow/p19-s05.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts

## S17 - Review round 2 fix: the text of `fix` and `format` has other unit counts than the text that `check` reads

- **Kind:** fix
- **Goal:** a file with cut-off UTF-8 sequences that `fix` or `format` writes is clean under `check`, in strings, template literals, and block comments, with one or several sequences per line, and every byte that is not part of a fix or of the format still keeps its value.
- **Depends on:** S16
- **Tier:** senior - a reversible decoding whose lengths must match the UTF-8 read
- **Restores:** review - `fix` and `format` give Prettier one unit per invalid byte, but `check` sees one U+FFFD per cut-off sequence, so the written file fails the check of its own bytes; reaches every Card Kind whose covered Files get format before Dispatch or fix, and new acceptance tests under fix; run modes: format and fix; both lanes; inputs: 2 bytes of a 3-byte sequence, 2 or 3 bytes of a 4-byte sequence, one or several per line, in a string, a template literal, or a block comment, on one line or already broken
- **Pre-fix:** 14a47a386fb54a6263e7297eb939a594e8940d20
- **Files:** edit `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs`; edit `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs`; edit `tests/unit/lint-check-core.test.mjs`
- **Patterns:** `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:45 - decodeBytes and encodeText, the pair to change`; `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs:164 - apply, their only caller`; `tests/unit/lint-check-core.test.mjs:79 - BYTE_CASES, the table of unit cases`
- **Decisions:**
  - The reversible text has exactly one UTF-16 unit wherever `bytes.toString('utf8')` has one U+FFFD for invalid bytes, so both texts have the same length, and valid UTF-8 decodes as before. This replaces the rule of one lone surrogate `U+DC00 + b` per invalid byte.
  - `decodeBytes(bytes)` returns `{ text, sequences }`: each distinct invalid sequence of the file gets its own low surrogate, from U+DC00 up to U+DFFF in order of first use, and `sequences` holds the bytes for each. `encodeText(text, sequences)` writes the bytes back. High surrogates are not used, because a high one before a low one is one character.
  - A file with more than 1024 distinct invalid sequences cannot be held this way: `decodeBytes` returns `null`, and `fix` and `format` keep that file's bytes unchanged and report what `check` reports for it. No byte is lost, and there is no `cause`.
  - The pair stays pure in `lint-check-core.mjs`. The unit case `a cut-off multi-byte sequence` changes to the new rule. New unit cases: the text length equals the length of the UTF-8 read for cut-off, overlong, and encoded-surrogate bytes; the same sequence twice uses one surrogate; two different sequences use two; exactly 1024 distinct sequences round-trip; 1025 give `null`.
  - Do not decode as latin1. `check` and `check --at` keep reading as UTF-8. The report of `fix` and `format` is what `check` gives for the bytes that are written. A file that is not valid UTF-8 adds no error entry. A file whose new text equals its old text is not written.
- **Do not:** edit `tests/home-repo-workflow/**` or `core/**`; edit `lint-tools.mjs` or `.workflow/mutation-waivers.json`; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R192-39|R192-40|R192-41|R192-42)\]" tests/home-repo-workflow/p19-s05.test.mjs` and `node --test --test-reporter=tap tests/unit/lint-check-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S18 - Kill P19 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `4561ca0175ce4a0c594f2101c62ae7e9c78cac5e`
- **Targets:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:EqualityOperator#2` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50` EqualityOperator -> `length >= 1`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:56:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:56` ConditionalExpression -> `false`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:56:ArrayDeclaration` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:56` ArrayDeclaration -> `["Stryker was here"]`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ConditionalExpression` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64` ConditionalExpression -> `true`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:87:StringLiteral` - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:87` StringLiteral -> `""`
- **Waived:** 7
- **Critique:** none
- **Confirmed equivalents:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:ConditionalExpression` - invalidLength is reached only with a lead byte >= 0x80, whose one-byte read is U+FFFD, so the loop also stops at 1 without the guard; no differing input found.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:EqualityOperator#2` - length >= 1 adds only the test at length 1, where the read is U+FFFD and the loop stops; no differing input found.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:56:ConditionalExpression` - the byte loop returns the same text (BOM kept) and empty sequences for every scalar value and every valid input tried.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ConditionalExpression` - isUtf8 accepted none of the cut-off characters, checked for every lead byte >= 0xC0 with every possible shorter tail.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:87:StringLiteral` - Buffer.from(part, empty string) gave the same bytes as utf8 for every UTF-16 code unit, lone surrogates included.
- **Verdict:** approve
- **Claims:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:ConditionalExpression` - invalidLength is only reached where bytes[at] >= 0x80, and a one-byte read of such a byte is always U+FFFD, so the loop stops at length 1 without the length > 1 guard.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:EqualityOperator#2` - length >= 1 differs only at length 1, where the one-byte read is always U+FFFD, so the second operand is false and the length is never lowered to 0.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:56:ConditionalExpression` - for valid UTF-8 the byte loop decodes every character to the same text (a BOM included) and records no sequences, so only speed differs from the early return.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ConditionalExpression` - without the length check, a character shorter than its lead byte requires is a truncated sequence, which isUtf8 always rejects.
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:87:StringLiteral` - Buffer.from(part, empty string) uses UTF-8, because Node treats an empty encoding name as the default.
- **Waiver drafts:**
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:ConditionalExpression` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"ConditionalExpression","source":"  while (length > 1 && bytes.toString('utf8', at, at + length) !== '\\ufffd') length -= 1;","diff":"true","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:ConditionalExpression`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:EqualityOperator#2` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"EqualityOperator","source":"  while (length > 1 && bytes.toString('utf8', at, at + length) !== '\\ufffd') length -= 1;","diff":"length >= 1","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:EqualityOperator#2`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:56:ConditionalExpression` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"ConditionalExpression","source":"  if (isUtf8(bytes)) return { text: bytes.toString('utf8'), sequences: [] };","diff":"false","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:56:ConditionalExpression`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ConditionalExpression` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"ConditionalExpression","source":"    if (character.length === length && isUtf8(character)) {","diff":"true","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ConditionalExpression`
  - `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:87:StringLiteral` - `{"file":"language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs","mutator":"StringLiteral","source":"      index % 2 === 1 ? sequences[part.charCodeAt(0) - FIRST_SURROGATE] : Buffer.from(part, 'utf8')","diff":"\"\"","occurrences":[1]}` - 1 survivors: `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:87:StringLiteral`
- **Files:** edit `tests/unit/lint-check-core.test.mjs`; edit `tests/unit/lint-exceptions-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `tests/home-repo-workflow`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/lint-check-core.test.mjs tests/unit/lint-exceptions-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:EqualityOperator#2`, `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:50:ConditionalExpression`, `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:56:ConditionalExpression`, `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:64:ConditionalExpression`, `language-addons/node-esm/eslint-node-esm/scripts/lint-check-core.mjs:87:StringLiteral`
- **Rerun waived:** 7
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 356 killed, 12 survived, 0 no coverage, score 96.8%
- **Rerun log:** `reports/mutation/stryker.log`
