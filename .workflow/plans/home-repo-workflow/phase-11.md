# P11 - Update Script installs only runtime files and rejects package imports

- **Outcome:** `scripts/update-home.mjs` installs `mutation-reviewer` and `language-addons/node-esm/` without installing dev-setup files or folders at any depth, removes any previously installed excluded paths via its mirror, and rejects any installed `.mjs` file that imports a non-`node:`, non-relative package specifier before writing anything.
- **Covers:** R132, R36 (`third-party-import`)
- **Invariants:**
  - Zero runtime dependencies: `scripts/update-home.mjs` imports only `node:` built-in modules.
  - Validate before write: every check in `checkHome()` completes before `main()` touches `manifest.json` or any file in the Home Repo.
  - Mirroring and version identity: excluded paths are never added to `planInstall()`, never counted in `Files:`, never hashed into `fingerprint(plan)`, and any older manifest entry at an excluded path is removed by the mirror.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R132-01]`..`[R132-09]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R132 rule "dispatchable as `mutation-reviewer` in both Harnesses in the Home layout": live Harness dispatch cannot be asserted in offline `node:test`; `[R132-01]` verifies the installed `.claude/agents/mutation-reviewer.agent.md` and `.github/agents/mutation-reviewer.agent.md` files and pins.
- **Gate:**
  - suite: `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: every `[R132-01]`..`[R132-09]` title ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: skipped - no Mutation Config at mutation.workflow.json

## S01 - Exclude dev setup from Home Repo installs

- **Kind:** build
- **Goal:** `scripts/update-home.mjs` silently skips dev-setup files and folders at any depth during install while installing `mutation-reviewer` and `language-addons/node-esm/`.
- **Depends on:** none
- **Tier:** junior - small, pinned filter addition to `walk()` in `scripts/update-home.mjs`
- **Review:** required - test literal in product code
- **Scenarios:**
  - R132-01: Given a source holding `package.json`, `package-lock.json`, `mutation.workflow.json`, `stryker.config.mjs`, `stryker-config.json`, `node_modules/@stryker-mutator/core/index.js`, `reports/mutation/stryker.log`, `.stryker-tmp/run.js`, and `tests/unit/a.test.mjs` at repo root and nested under `language-addons/` and `.github/tools/`, plus the real `.github/agents/mutation-reviewer.agent.md` and `language-addons/node-esm/stryker-node-esm/SKILL.md`, when `update-home.mjs` runs, then exit is 0, none of the excluded paths exist in the Home Repo, none are counted in `Files:`, `.claude/agents/mutation-reviewer.agent.md` has `model: sonnet` and `effort: medium` with no `Agent default:`/`Agent pin:` notice for `mutation-reviewer`, `.github/agents/mutation-reviewer.agent.md` matches the source byte-for-byte, `.workflow-core/language-addons/node-esm/stryker-node-esm/SKILL.md` exists, and `launch.mjs` lists `node-esm` in R39's `available:` warning.
  - R132-02: Given the same source run once with `node_modules/` and `reports/` populated under `language-addons/` and once without them, when `update-home.mjs` runs against two separate Home Repos, then both print the same new workflow version.
  - R132-03: Given a Home Repo whose previous manifest installed `.workflow-core/language-addons/stk/package.json`, when `update-home.mjs` runs from a source that still contains `language-addons/stk/package.json`, then `.workflow-core/language-addons/stk/package.json` is deleted from the Home Repo and counted in `removed`.
- **Acceptance tests:** `tests/home-repo-workflow/p11-s01.test.mjs`
- **Files:** edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:8 - SKIPPED_DIRS set used by walk(rel) at lines 136-150`
- **Decisions:**
  - Extend `SKIPPED_DIRS` in `scripts/update-home.mjs` to `new Set(['tests', 'node_modules', '.git', 'reports', '.stryker-tmp'])`.
  - Add `SKIPPED_FILES = new Set(['package.json', 'package-lock.json', 'mutation.workflow.json', 'stryker-config.json'])` and `isExcludedFile(name)` returning `SKIPPED_FILES.has(name) || /^stryker\.config\./.test(name)`.
  - In `walk(rel)`, skip any file where `isExcludedFile(entry.name)` is true.
  - Keep `'tests'` in `SKIPPED_DIRS` so locked `[R36-01]` (`.github/tools/t/tests/x.test.mjs` not installed) keeps passing; root `tests/` is already outside `planInstall()`.
- **Do not:** edit `tests/home-repo-workflow/**`; add dependencies; change `manifest.json` format or `Files:` output format
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R132-01, R132-02, R132-03; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - Reject third-party package imports in installed .mjs files

- **Kind:** build
- **Goal:** `scripts/update-home.mjs` validates every `.mjs` file in `planInstall()` before any write and fails with `third-party-import` on any static or dynamic import of a non-`node:`, non-relative specifier.
- **Depends on:** S01
- **Tier:** senior - lexical scanning of JS comments, strings, templates, and regexes without false positives requires careful judgment
- **Review:** required - test literal in product code
- **Scenarios:**
  - R132-04: Given a source where `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs` contains `import { Stryker } from '@stryker-mutator/core'`, when `update-home.mjs` runs, then exit is non-zero, stdout is `update failed: third-party-import: language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs: @stryker-mutator/core`, and the Home Repo is unchanged. (failure)
  - R132-05: Given a source where an installed `.mjs` file uses dynamic `await import('lodash')`, side-effect `import 'chalk'`, or re-export `export { x } from 'pkg'`, when `update-home.mjs` runs, then each fails with non-zero exit, prints `update failed: third-party-import: <source path>: <specifier>`, and leaves the Home Repo unchanged. (failure)
  - R132-06: Given a source where an installed `.mjs` file imports only `node:` and relative (`./`, `../`) specifiers while mentioning `import x from 'fake-pkg'` inside line comments, block comments, string literals, and regex literals, and where excluded files (`stryker.config.mjs`, `node_modules/pkg/index.mjs`) import bare package specifiers, when `update-home.mjs` runs, then exit is 0, the install succeeds, and neither excluded file is installed.
- **Acceptance tests:** `tests/home-repo-workflow/p11-s02.test.mjs`
- **Files:** edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:309-317 - invalid-agent validation loop in checkHome() returning { category, detail } before any write`
- **Decisions:**
  - Add `findThirdPartyImport(sourceText)` in `scripts/update-home.mjs` that tokenizes JS source skipping `//` line comments, `/* */` block comments, and regex literals (distinguished from `/` division by the previous token), and preserves string literals (`'...'`, `"..."`, and interpolation-free `` `...` ``) as string tokens.
  - Detect specifiers from: static `import ... from <str>`, side-effect `import <str>`, re-export `export ... from <str>`, and dynamic `import(<str>)` (ignoring property access like `obj.import('x')`).
  - A specifier is allowed iff `specifier.startsWith('node:') || specifier.startsWith('./') || specifier.startsWith('../')`. Return the first disallowed specifier, or `null` if all are allowed.
  - In `checkHome()`, after the `invalid-agent` loop and before `tracked-workflow-files`, iterate unique sorted `sourcePath` values from `planInstall().values()` ending in `.mjs`. On the first non-null specifier, return `{ category: 'third-party-import', detail: `${sourcePath}: ${specifier}` }`.
  - No Home Repo file or `manifest.json` is written when `third-party-import` fails.
- **Do not:** edit `tests/home-repo-workflow/**`; add dependencies; reject `node:` or `./` or `../` specifiers
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R132-04, R132-05, R132-06; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - Find a package import after a division that follows a parenthesis

- **Kind:** build
- **Goal:** `scripts/update-home.mjs` rejects a package import that sits on a line between two `/` divisions, when the first division follows `await (...)` or a call to a method named `if`, `while`, `for`, or `with`.
- **Depends on:** S02
- **Tier:** junior - one pinned condition on the line that sets `closesHead`
- **Review:** required - closes a bypass of the import check, which crosses a trust boundary
- **Scenarios:**
  - R132-07: Given an installed `.mjs` file containing `const n = await (a) / 2; const m = await import('lodash'); const k = n / 2;`, when `update-home.mjs` runs, then exit is non-zero, stdout is `update failed: third-party-import: <source path>: lodash`, and the Home Repo is unchanged. (failure)
  - R132-08: Given an installed `.mjs` file containing `const n = a.with(0, 1) / 2; const m = await import('lodash'); const k = n / 2;`, when `update-home.mjs` runs, then exit is non-zero, stdout is `update failed: third-party-import: <source path>: lodash`, and the Home Repo is unchanged. (failure)
  - R132-09: Given an installed `.mjs` file containing `for await (const x of xs) /import 'fake-pkg'/.test(x);` and no package import, when `update-home.mjs` runs, then exit is 0.
- **Acceptance tests:** `tests/home-repo-workflow/p11-s03.test.mjs`
- **Files:** edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:347 - the parens.push that decides whether a ( opens a control head`; `scripts/update-home.mjs:300 - the isMemberName(tokens, index) check for a word after a dot`
- **Decisions:**
  - A `(` opens a control head only when the word before it is `if`, `while`, `for`, or `with` and is not a member name, or is `await` directly preceded by the word `for`.
  - The `)` of any other parenthesis is followed by division, not a regex literal.
- **Do not:** edit `tests/home-repo-workflow/**`; add dependencies; change the allowed specifier prefixes or the `third-party-import` message
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R132-07, R132-08, R132-09; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
