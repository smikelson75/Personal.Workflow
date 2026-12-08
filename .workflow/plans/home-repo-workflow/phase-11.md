# P11 - Update Script installs only runtime files and rejects package imports

- **Outcome:** the Update Script never copies a dev setup file (`package.json`, `package-lock.json`, `mutation.workflow.json`, a Stryker configuration, or anything under `node_modules/`, `reports/`, `.stryker-tmp/`) into a Home Repo at any depth, removes such a file an older install left, keeps the workflow version independent of them, and rejects the whole run as `third-party-import` before any write when a `.mjs` file it would install imports a package; a `mutation-reviewer` agent and a `node-esm` add-on in the source install like every other agent and add-on.
- **Covers:** R132 (except `node-esm` in R39's `available:` list, owned by P12), R36 (`third-party-import` category)
- **Invariants:**
  - The Update Script is `scripts/update-home.mjs`; it imports only `node:` modules and relative paths, and every check runs in `checkHome` before any write (first failing check wins).
  - A failure prints exactly one line `update failed: <category>: <detail>` to stdout, exits 1, and changes no file in the Home Repo (no manifest under `.git/personal-workflow/`, `.git/info/exclude` unchanged, `git status --porcelain` unchanged).
  - Source paths in output use forward slashes and are relative to the source root.
  - The source's own `tests/` folders, at any depth, stay uninstalled (existing `SKIPPED_DIRS` behavior); this phase does not change it.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[<scenario ID>]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R132 `mutation-reviewer` "dispatchable as `mutation-reviewer` in both Harnesses in the Home layout" and "Claude Code runs it on `sonnet` at `medium`" are live Harness behavior; `[R132-06]` checks the installed files' pins and the absence of an `Agent default:` line, and the dispatch path is the one R43/R48 live probes already cover (`scripts/probe-agent-pins.mjs`).
- **Gate:**
  - suite: `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"`
  - cross-plan: `node --test --test-reporter=tap ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` fails no test that passes at `Phase base` (workflow-core P10's locked tests fail by design until that phase gates)
  - traceability: every scenario ID in this file's cards ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Update Script skips the dev setup at any depth

- **Kind:** build
- **Goal:** the Update Script leaves every dev setup file and folder out of the install set at any depth, so it is never copied, never counted in `Files:`, never part of the workflow version, and removed from a Home Repo where an older install left it.
- **Depends on:** none
- **Tier:** junior - extends the existing `SKIPPED_DIRS` walk filter with pinned names
- **Review:** required - test literal in product code
- **Scenarios:**
  - R132-01: Given a source holding `.github/agents/mutation-reviewer.agent.md`, `language-addons/node-esm/stryker-node-esm/SKILL.md`, and at its root `package.json`, `package-lock.json`, `mutation.workflow.json`, `node_modules/@stryker-mutator/core/package.json`, `reports/mutation/stryker.log`, and `tests/unit/glossary-model.test.mjs`, when the Update Script runs, then exit is 0, no Home Repo path ends in or passes through any of those root names, and `.claude/agents/mutation-reviewer.agent.md`, `.github/agents/mutation-reviewer.agent.md`, and `.workflow-core/language-addons/node-esm/stryker-node-esm/SKILL.md` exist
  - R132-02: Given a source that also holds, inside walked folders, `language-addons/node-esm/stryker-node-esm/package.json`, `.github/tools/t/package-lock.json`, `.github/tools/t/mutation.workflow.json`, `language-addons/csharp/stryker-dotnet/stryker-config.json`, `language-addons/node-esm/stryker-node-esm/stryker.config.json`, `language-addons/node-esm/node_modules/x/index.js`, `.github/skills/demo/reports/r.txt`, and `.github/hooks/.stryker-tmp/s.txt`, when it runs against one Home Repo and the same source without those files runs against another, then neither Home Repo holds any of them and both print the same `Workflow version:` and `Files:` lines
  - R132-03: Given the same source run once with `node_modules/` populated (at the root and under `language-addons/node-esm/`) and once without, each against a separate fresh Home Repo, then both print the same new workflow version
  - R132-04: Given a Home Repo installed by a successful run, where the file `.workflow-core/language-addons/node-esm/stryker-node-esm/package.json` was then written and its path added to the manifest's `files` (as an older install would have left it), when the Update Script runs again from the same source, then that file no longer exists and the output reads `Files: 0 installed, 0 replaced, 1 removed`
  - R132-05: Given `language-addons/node-esm/stryker-node-esm/stryker.config.mjs` contains `import { defineConfig } from '@stryker-mutator/core';`, when the Update Script runs, then exit is 0 and `.workflow-core/language-addons/node-esm/stryker-node-esm/stryker.config.mjs` does not exist (an excluded file is never import-checked)
- **Acceptance tests:** `tests/home-repo-workflow/p11-s01.test.mjs`
- **Files:** edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:8 - SKIPPED_DIRS set; scripts/update-home.mjs:136 - walk(rel), where skipped names are tested per entry`
- **Decisions:**
  - `SKIPPED_DIRS` becomes `new Set(['tests', 'node_modules', '.git', 'reports', '.stryker-tmp'])`; folder names match exactly (case-sensitive), at any depth.
  - Add `const SKIPPED_FILE = /^(?:package\.json|package-lock\.json|mutation\.workflow\.json|stryker-config\.json|stryker\.config\.[^/]+)$/;` and in `walk` push a file entry only when `!SKIPPED_FILE.test(entry.name)`; file names match exactly (case-sensitive), at any depth.
  - Filtering lives only in `walk`, so `planInstall`, `fingerprint`, the `Files:` counts, the agent validation loop, and the mirror's removal of manifest-listed paths no longer planned all follow from it; change nothing else.
  - No notice prints for a skipped file.
- **Do not:** edit `tests/**`; add a dependency or an import that is not `node:` or relative; change output lines, categories, or the manifest format; edit any file outside `Files`.
- **Done when:** `node --test --test-reporter=tap {regression-exclude} "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R132-01, R132-02, R132-03, R132-04, R132-05; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; a real source file under a walked root matches a skipped name; same failure after 3 attempts

## S02 - Update Script rejects package imports before any write

- **Kind:** build
- **Goal:** before any write, the Update Script checks every `.mjs` file it would install and rejects the run as `third-party-import`, naming the source path and the specifier, when a static, side-effect, re-export, or dynamic import names a specifier that is neither `node:`-prefixed nor relative.
- **Depends on:** S01
- **Tier:** junior - adds one validation step following the `invalid-agent` pattern with a pinned regex and order
- **Review:** required - test literal in product code
- **Scenarios:**
  - R132-07: Given `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs` contains `import { Stryker } from '@stryker-mutator/core'`, when the Update Script runs against a fresh Home Repo, then stdout is exactly `update failed: third-party-import: language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs: @stryker-mutator/core`, exit is 1, and the Home Repo is unchanged (failure)
  - R36-21: Given a Home Repo already installed at version `v` from a valid source, when the Update Script runs from that source after `.github/tools/t/run.mjs` gains `export { a } from 'lodash';`, then it prints `update failed: third-party-import: .github/tools/t/run.mjs: lodash`, exits 1, and every Home Repo file, the manifest, `.git/info/exclude`, and `git status --porcelain` are byte-identical to before (failure)
  - R132-08: Given `.github/skills/demo/scripts/a.mjs` contains `const m = await import('chalk');`, when the Update Script runs, then it fails with `update failed: third-party-import: .github/skills/demo/scripts/a.mjs: chalk` (failure)
  - R132-09: Given `home/launch.mjs` contains `import 'zx/globals';`, when the Update Script runs, then it fails with `update failed: third-party-import: home/launch.mjs: zx/globals` (failure)
  - R132-10: Given `.github/hooks/h.mjs` contains a multi-line `import {\n  a,\n  b\n} from "@scope/pkg";`, when the Update Script runs, then it fails with `update failed: third-party-import: .github/hooks/h.mjs: @scope/pkg` (failure)
  - R132-11: Given `.github/tools/t/run.mjs` contains `import fs from 'fs';` (a built-in without `node:`), when the Update Script runs, then it fails with `update failed: third-party-import: .github/tools/t/run.mjs: fs` (failure)
  - R132-12: Given both `language-addons/stk/ad/scripts/z.mjs` importing `'zeta'` and `.github/tools/t/run.mjs` importing `'alpha'`, when the Update Script runs, then it names only `.github/tools/t/run.mjs: alpha` (the first offending source path in sorted order) (failure)
  - R132-13: Given `.mjs` files using only `import fs from 'node:fs'`, `import './a.mjs'`, `export * from '../b.mjs'`, `await import('./c.mjs')`, and `createRequire(import.meta.url).resolve('@stryker-mutator/core/package.json')`, and a `.md` file whose text reads `import x from 'pkg'`, when the Update Script runs, then exit is 0 and the files install
  - R132-14: Given this repository's own source tree, when its `scripts/update-home.mjs` runs against a fresh Home Repo, then exit is 0 (no shipped `.mjs` file is reported)
- **Acceptance tests:** `tests/home-repo-workflow/p11-s02.test.mjs`
- **Files:** edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:304 - invalid-agent loop inside checkHome returning { category, detail }`
- **Decisions:**
  - Add `function findPackageImport(text)` returning the first non-allowed specifier by match index in `text`, or `null`. It collects matches of three regexes with the `g` flag, sorts them by `index`, and returns the first specifier where `!/^(?:node:|\.\.?\/)/.test(specifier)`:
    - static and re-export: `/\b(?:import|export)\s[^'"`;]*?\bfrom\s*(['"])([^'"\r\n]+)\1/g`
    - side-effect: `/\bimport\s*(['"])([^'"\r\n]+)\1/g`
    - dynamic: `/\bimport\s*\(\s*(['"])([^'"\r\n]+)\1\s*\)/g`
    The specifier is capture group 2. `require(` and `createRequire` calls are not imports.
  - In `checkHome`, right after the `invalid-agent` loop and before the `tracked-workflow-files` check: for each unique source path in `planInstall().values()` ending in `.mjs`, sorted ascending, read it as UTF-8; the first file with a non-null `findPackageImport` returns `{ category: 'third-party-import', detail: `${rel}: ${specifier}` }`.
  - Only installed `.mjs` files are checked, so S01's skipped files are never read.
- **Do not:** edit `tests/**`; add a dependency or an import that is not `node:` or relative; change any other category, output line, or check order; edit any file outside `Files`.
- **Done when:** `node --test --test-reporter=tap {regression-exclude} "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R132-07, R36-21, R132-08, R132-09, R132-10, R132-11, R132-12, R132-13, R132-14; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; a shipped `.mjs` file is reported (R132-14 fails) and fixing it needs a change outside `scripts/update-home.mjs`; same failure after 3 attempts

## S03 - mutation-reviewer installs with its Claude and Copilot pins

- **Kind:** verify
- **Goal:** a `mutation-reviewer` agent file in the source installs into both agent locations with its Claude Code pins derived and its Copilot pins kept, with no `Agent default:` notice.
- **Depends on:** none
- **Tier:** junior - verify card; no code changes expected
- **Review:** none
- **Scenarios:**
  - R132-06: Given `.github/agents/mutation-reviewer.agent.md` with frontmatter `name: mutation-reviewer`, `model: [Claude Sonnet 5.5 (copilot)]`, and `reasoning-effort: medium`, when the Update Script runs, then `.claude/agents/mutation-reviewer.agent.md` has the frontmatter lines `model: sonnet` and `effort: medium` and no `reasoning-effort:` line, `.github/agents/mutation-reviewer.agent.md` is byte-identical to the source, and stdout has no line starting `Agent default: mutation-reviewer`
- **Acceptance tests:** `tests/home-repo-workflow/p11-s03.test.mjs`
- **Files:** none
- **Patterns:** `tests/home-repo-workflow/p02-s02.test.mjs:39 - makeSource fixture pattern`
- **Decisions:**
  - Expected to pass on existing code: the R48-R50 rendering in `scripts/update-home.mjs` applies to every top-level `*.agent.md`.
- **Do not:** edit `tests/**` or `scripts/update-home.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[R132-06\]" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R132-06; 1 target test runs
- **Stop and report if:** the target test fails (set the slice blocked so Revise adds a fix card)

## S04 - Import detection reads code, not text

- **Kind:** build
- **Goal:** the Update Script rejects every static, re-export, side-effect, and dynamic package import however it is spaced or argued, and never rejects a file because of words inside a string or comment.
- **Depends on:** S02
- **Tier:** senior - replaces the regex matching with a small scanner, which needs judgment the card cannot pin
- **Review:** required - test literal in product code
- **Scenarios:**
  - R132-15: Given `.github/tools/t/run.mjs` contains `import{ a } from 'lodash';`, when the Update Script runs, then it fails with `update failed: third-party-import: .github/tools/t/run.mjs: lodash` (failure)
  - R132-16: Given `.github/tools/t/run.mjs` contains `export*from'lodash';`, when the Update Script runs, then it fails with `update failed: third-party-import: .github/tools/t/run.mjs: lodash` (failure)
  - R132-17: Given `.github/tools/t/run.mjs` contains `await import('lodash', { with: { type: 'json' } });`, when the Update Script runs, then it fails with `update failed: third-party-import: .github/tools/t/run.mjs: lodash` (failure)
  - R132-18: Given `.github/tools/t/run.mjs` contains `const KEYWORDS = ['import', 'export'];`, when the Update Script runs, then exit is 0 and the file installs
  - R132-19: Given `.github/tools/t/run.mjs` contains an exported function whose body holds only the comment `// copied from "upstream"`, when the Update Script runs, then exit is 0 and the file installs
- **Acceptance tests:** `tests/home-repo-workflow/p11-s04.test.mjs`
- **Files:** edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:278 - findPackageImport, the function to rewrite; its caller in checkHome stays as is`
- **Decisions:**
  - `findPackageImport(text)` keeps its signature and result: the first specifier in source order that is neither `node:`-prefixed nor `./`/`../` relative, or `null`.
  - The three regexes pinned by S02 are replaced. The function scans the text into tokens, treating line comments, block comments, string literals, template literals (including code inside `${}`), and regular expression literals as units, and reads specifiers only from `import` and `export` tokens in code.
  - A dynamic `import(` counts when its first argument is a string literal, whatever follows it.
- **Do not:** edit `tests/**`; add a dependency or an import that is not `node:` or relative; change any category, output line, or check order; edit any file outside `Files`.
- **Done when:** `node --test --test-reporter=tap {regression-exclude} "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R132-15, R132-16, R132-17, R132-18, R132-19; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; a shipped `.mjs` file is reported (R132-14 fails) and fixing it needs a change outside `scripts/update-home.mjs`; same failure after 3 attempts

## S05 - Import detection has no known pass-through

- **Kind:** build
- **Goal:** the Update Script rejects a package import that follows a `'.'` string, follows a regular expression after `export default`, or names its specifier in a template literal without substitutions.
- **Depends on:** S04
- **Tier:** senior - changes the token rules of a hand-written scanner
- **Review:** required - a validation rule that rejects a whole run by parsing source text
- **Scenarios:**
  - R132-20: Given `.github/tools/t/run.mjs` contains `export const SEP = '.'` followed on the next line by `import x from 'lodash'`, when the Update Script runs, then it fails with `update failed: third-party-import: .github/tools/t/run.mjs: lodash` (failure)
  - R132-21: Given `.github/tools/t/run.mjs` contains ``export default /`/;`` followed on the next line by `export * from 'lodash';`, when the Update Script runs, then it fails with `update failed: third-party-import: .github/tools/t/run.mjs: lodash` (failure)
  - R132-22: Given `.github/tools/t/run.mjs` contains `export default /\/*/;` followed on the next line by `export * from 'lodash';`, when the Update Script runs, then it fails with `update failed: third-party-import: .github/tools/t/run.mjs: lodash` (failure)
  - R132-23: Given `.github/tools/t/run.mjs` contains ``await import(`lodash`);``, when the Update Script runs, then it fails with `update failed: third-party-import: .github/tools/t/run.mjs: lodash` (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p11-s05.test.mjs`
- **Files:** edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:284 - BEFORE_EXPRESSION; scripts/update-home.mjs:362 - specifierAt, the property-access test (the same test is in isProperty)`
- **Decisions:**
  - A `.` marks a property access only when the token is punctuation, never when it is a string literal whose value is `.`.
  - A `/` after `export default` starts a regular expression literal.
  - A dynamic `import(` whose first argument is a template literal with no `${}` substitution counts the same as a string literal. This extends the S04 string-literal rule.
- **Do not:** edit `tests/**`; add a dependency or an import that is not `node:` or relative; change any category, output line, or check order; edit any file outside `Files`.
- **Done when:** `node --test --test-reporter=tap {regression-exclude} "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R132-20, R132-21, R132-22, R132-23; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; a shipped `.mjs` file is reported (R132-14 fails) and fixing it needs a change outside `scripts/update-home.mjs`; same failure after 3 attempts
