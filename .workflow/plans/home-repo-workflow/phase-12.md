# P12 - node-esm stack gates Personal.Workflow's own .mjs files

- **Outcome:** a `node-esm` Project Repo gets a self-contained `stryker-node-esm` mutation add-on whose gate script mutates only changed, unit-covered `.mjs` files under the `Mutation Contract`, and `Personal.Workflow` itself declares `Stack: node-esm`, holds a dev-only `package.json`, a `mutation.workflow.json`, and a pilot unit suite, so later phases run a real mutation Gate.
- **Covers:** R131, R39 (`available:` list with `node-esm`), R130 (survivor `id` uniqueness, non-ASCII changed paths, default mutate scope, glob characters in names, exclude-only mutate list, unreadable config)
- **Invariants:**
  - Zero runtime dependencies: every `.mjs` file outside `tests/` imports only `node:` and relative specifiers; StrykerJS is reached by spawning its bin from the Project Repo's `node_modules/`, never imported.
  - Mutation Contract (workflow-core R126): the gate script prints exactly one JSON line `{files, unitSuites, counts, survivors, cause, log}` and exits `0`, `1`, or `2` only; `exit 1` always carries a non-empty `cause`; it never changes `git status --porcelain`.
  - The add-on is self-contained under `language-addons/node-esm/stryker-node-esm/`; no file names `.github/skills/`, `Mutation command`, `mutation-testing/`, or `protocol.md`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R131-01]`..`[R131-14]`, `[R130-24]`..`[R130-30]`, or `[R39-05]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R131 rule "`language-addons/README.md` lists a `node-esm` section (the `stryker-node-esm` row, code style and test harness rows marked `not applicable: <reason>`)": the Tracked Doc rule (workflow-core R139) bars locked tests from reading README prose; S01 writes the section, and P13 tags the file for the pre-landing refresh.
  - R131 rule "every existing `node --test` acceptance suite has the same pass or fail result as before adoption": checked by the Gate suite itself (baseline 787 of 787), not by one tagged test.
  - R131 example "real StrykerJS run on Personal.Workflow": needs `npm ci` and network, so offline locked tests use a fake Stryker bin; S02's `Done when` runs the real gate script once.
- **Gate:**
  - suite: `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: every `[R131-01]`..`[R131-14]`, `[R130-24]`..`[R130-30]`, and `[R39-05]` title ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: skipped - no Mutation Config at mutation.workflow.json

## S01 - stryker-node-esm add-on and gate script

- **Kind:** build
- **Goal:** `language-addons/node-esm/stryker-node-esm/` holds a conforming `SKILL.md` and a `scripts/mutation-gate.mjs` that mutates only changed `.mjs` files a `tests/unit/` suite imports directly, and the Launch Script lists `node-esm` among available add-ons.
- **Depends on:** none
- **Tier:** senior - creates the add-on structure S02 builds on, and the import scan needs judgment
- **Review:** required - test literal in product code
- **Scenarios:**
  - R131-01: Given the source, when `stryker-node-esm/SKILL.md` is read, then it has exactly one `- **Mutation stack:** node-esm` line, contains `"addon": "stryker-node-esm"` and `@stryker-mutator/tap-runner`, names none of `.github/skills/`, `Mutation command`, `mutation-testing/`, `protocol.md`, `scripts/mutation-gate.mjs` exists, and in a Project Repo with `Stack: node-esm` and `mutation.workflow.json` `{"addon": "stryker-node-esm"}` and `WORKFLOW_HOME` holding the add-on under `.workflow-core/language-addons/node-esm/`, `mutation-check.mjs` exits 0 printing `mutation: stryker-node-esm (node-esm)` and no `warning:` line.
  - R131-02: Given a repo where `.github/tools/workflow-check/src/glossary-model.mjs` (statically imported by `tests/unit/glossary-model.test.mjs`) and `scripts/update-home.mjs` (imported by none) changed since `<base>`, when the gate script runs with `--since <base>`, then `files` is `[".github/tools/workflow-check/src/glossary-model.mjs"]`, `unitSuites` is `["tests/unit/**/*.test.mjs"]`, and Stryker receives `--mutate` with only that file.
  - R131-03: Given only `scripts/update-home.mjs` changed, when the gate script runs, then it exits 0 with `files: []` and `cause: null` without starting Stryker, and `/pull-work`'s `mutation-run.mjs` in the copy layout prints `Mutation: stryker-node-esm - nothing to mutate`.
  - R131-04: Given changed files `lib/a.mjs` (imported statically by a unit suite), `lib/b.mjs` (imported only by `lib/a.mjs`), `lib/dyn.mjs` (only `await import(...)`ed by a unit suite), `lib/c.test.mjs` and `.github/tools/t/tests/helper.mjs` (both imported statically by a unit suite), and `lib/commented.mjs` (only in a commented-out import), when the gate script runs, then `files` is `["lib/a.mjs"]`.
  - R131-05: Given no `node_modules/`, when the gate script runs with a unit-covered file changed, then it exits 1 with cause `@stryker-mutator/core is not installed - run npm install`, `git status --porcelain` is unchanged, and `mutation-run.mjs` prints `Mutation stopped: @stryker-mutator/core is not installed - run npm install` and `Continue: run /stryker-node-esm in a fresh Conversation.` (failure)
  - R131-06: Given a Stryker report with 4 killed and 1 survived mutant on line 9 (`ConditionalExpression`) of the glossary file, when the gate script runs, then it exits 2 with one survivor whose `id` is `.github/tools/workflow-check/src/glossary-model.mjs:9:ConditionalExpression`, `log` is `reports/mutation/stryker.log` and exists, and `git status --porcelain` is unchanged.
  - R131-07: Given a report whose `testFiles` include `tests/home-repo-workflow/p11-s01.test.mjs`, when the gate script runs, then it exits 1 with a `cause` naming that file. (failure)
  - R131-08: Given 100 attempted mutants of which 12 timed out, when the gate script runs, then it exits 1 with a `cause` containing `12%` and `10%`. (failure)
  - R39-05: Given a Home Repo filled by `scripts/update-home.mjs` from this source and a Project Repo with `Stack: powershell`, when `launch.mjs claude` runs, then it prints `warning: no Language Add-on for stack 'powershell'; available: csharp, node-esm, node-javascript, node-typescript. Workflow Core only.`
- **Acceptance tests:** `tests/home-repo-workflow/p12-s01.test.mjs`
- **Files:** create `language-addons/node-esm/stryker-node-esm/SKILL.md`; create `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs`; edit `language-addons/README.md`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:27 - emit(), argument loop, changed-file listing (:73-76), Stryker bin lookup (:83-89), report mapping and cause order (:127-189)`; `language-addons/node-javascript/stryker-javascript/SKILL.md:1 - frontmatter, ownership list, Mutation stack line, Setup/Repair/Exit sections`; `language-addons/README.md:13 - per-stack section heading and table`
- **Decisions:**
  - Gate arguments: `--config <path>` (default `stryker.config.json`) and `--since <ref>`; any other argument exits 1 `unknown argument: <arg>`. There is no `--unit` option.
  - `unitSuites` is always `["tests/unit/**/*.test.mjs"]`. Unit suites are the files matching that glob, found by walking `tests/unit/`.
  - Scope rule: a candidate `.mjs` file is in scope when no path segment is `tests`, its name does not end `.test.mjs`, and at least one unit suite statically imports it. Static import: after removing `//` and `/* */` comments, a match of `/(?:^|[;\s])(?:import|export)\s+(?:[\w$*{},\s]+?\s+from\s+)?(['"])(\.{1,2}\/[^'"]+)\1/g`; the specifier resolves against the suite's folder to a repo-relative posix path. Dynamic `import(...)` and transitive imports do not count.
  - With `--since`, candidates are `git diff --name-only --relative --diff-filter=AMR <ref> --` plus `git ls-files --others --exclude-standard`, existing on disk; without `--since`, candidates are `git ls-files --cached --others --exclude-standard`. Empty scope exits 0 with `files: []` before the Stryker lookup.
  - Stryker run: `spawnSync(process.execPath, [<bin>, 'run', <config>, '--reporters', 'json,html', '--mutate', <files joined by ','>])`; bin lookup, not-installed cause, log path `reports/mutation/stryker.log`, report path, survivor `id` `<file>:<line>:<mutator>`, counts, 10% limits, and cause order are exactly those of the stryker-javascript gate script; a `testFiles` key not matching `tests/unit/**/*.test.mjs` is a non-unit test.
  - `SKILL.md` setup writes `package.json` devDependencies `@stryker-mutator/core` and `@stryker-mutator/tap-runner`, `stryker.config.json` (`testRunner: "tap"`, `tap.testFiles: ["tests/unit/**/*.test.mjs"]`, `tempDirName: ".stryker-tmp"`, json and html reporters under `reports/mutation/`), and `mutation.workflow.json` `{"addon": "stryker-node-esm", "args": ["--config", "stryker.config.json"]}`; root-anchored `.gitignore` lines `/node_modules/`, `/reports/`, `/.stryker-tmp/`; one commit `chore(mutation): set up stryker-node-esm`. Repair commits `fix(mutation): <cause>`.
  - `language-addons/README.md` gains `### Node ESM (\`language-addons/node-esm/\`)` after the Node TypeScript section, with rows for `stryker-node-esm`, `| code style | not applicable: node:test ESM repos here add only mutation | none |`, and `| test harness | not applicable: node:test needs no setup | none |`, plus a `stryker-node-esm` row in `## Recommended Models` copied from `stryker-javascript`'s.
- **Do not:** edit `tests/home-repo-workflow/**`; import any package; edit other add-ons, `home/launch.mjs`, or `scripts/update-home.mjs`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R131-01..R131-08, R39-05; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - Personal.Workflow adopts node-esm

- **Kind:** build
- **Goal:** `Personal.Workflow` declares `Stack: node-esm`, holds a dev-only `package.json`, `package-lock.json`, `stryker.config.json`, `mutation.workflow.json`, and a passing `tests/unit/glossary-model.test.mjs`, so the work-planner mutation check and the Launch Script report `stryker-node-esm`.
- **Depends on:** S01, S03
- **Tier:** senior - installs real devDependencies, configures the TAP runner, and must leave every acceptance suite unchanged
- **Review:** required - test literal in product code
- **Scenarios:**
  - R131-09: Given this repository, when its root is read, then `AGENTS.md`'s first `Stack:` line is `Stack: node-esm`; `package.json` has `"private": true`, `devDependencies` keys exactly `@stryker-mutator/core` and `@stryker-mutator/tap-runner`, and no `dependencies`, `peerDependencies`, or `optionalDependencies`; `mutation.workflow.json`'s `addon` is `stryker-node-esm`; `git check-ignore` matches `node_modules/x`, `reports/x`, and `.stryker-tmp/x`; `tests/unit/glossary-model.test.mjs` statically imports `.github/tools/workflow-check/src/glossary-model.mjs` and `node --test "tests/unit/**/*.test.mjs"` passes; and no `.workflow/plans/*/plan.md` `Oracle` path is `tests/unit` or contains it.
  - R131-10: Given a Home Repo filled by `scripts/update-home.mjs` from this repository, when `mutation-check.mjs` runs at this repository's root with `WORKFLOW_HOME` set to it, then it exits 0 printing `mutation: stryker-node-esm (node-esm)` with no `warning:` line, and `launch.mjs claude` (stub Harness) prints `Stack: node-esm` and `Language Add-on: node-esm (stryker-node-esm)`.
- **Acceptance tests:** `tests/home-repo-workflow/p12-s02.test.mjs`
- **Files:** edit `AGENTS.md`; edit `.gitignore`; create `package.json`; create `package-lock.json`; create `stryker.config.json`; create `mutation.workflow.json`; create `tests/unit/glossary-model.test.mjs`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/SKILL.md:1 - its setup section is the procedure to follow`; `.github/tools/workflow-check/src/glossary-model.mjs:46 - parseGlossary(doc) and retiredBy(text) at :7, the exports under test`
- **Decisions:**
  - `AGENTS.md`: add a `# Stack` section holding the single line `Stack: node-esm`, placed before `# Development Contract`.
  - `package.json`: `{"name": "personal-workflow", "private": true, "devDependencies": {"@stryker-mutator/core": "10.1.1", "@stryker-mutator/tap-runner": "10.1.1"}}` and nothing else besides an optional `description`; `package-lock.json` comes from `npm install` and is committed.
  - `stryker.config.json` and `mutation.workflow.json` are exactly what the `stryker-node-esm` setup section writes; `.gitignore` gains `/node_modules/`, `/reports/`, `/.stryker-tmp/`.
  - `tests/unit/glossary-model.test.mjs` imports `{ parseGlossary, retiredBy }` from `../../.github/tools/workflow-check/src/glossary-model.mjs` and covers: terms with and without `Avoid:`, definitions, retired lines with and without a retiring file, a missing `## Terms` section, and an `unreadable` doc. It also covers a definition whose split leaves an empty first part: the doc line ``- `widget` - . States: on`` under `## Terms` gives the term `widget` the `definition` exactly `States: on`, asserted with `assert.equal` (this kills the line 42 `part !== ''` mutants).
  - `tests/unit/` stays out of every plan's `Oracle`.
  - Unit suites run with the glob `"tests/unit/**/*.test.mjs"`; Node 25 `node --test` takes no directory argument.
  - The real gate run mutates the unchanged, pre-existing `glossary-model.mjs`, so it may exit 2. Survivors on lines 15, 16, 17, 39 (three mutants), and 41 are the known equivalent set (each changes no result for any string input); report every survivor id in the brief and do not edit `glossary-model.mjs` or chase them. Any survivor outside those lines, or exit 1, is a stop.
- **Do not:** edit `tests/home-repo-workflow/**` or any other Oracle path; edit `.github/tools/workflow-check/src/glossary-model.mjs`; add `dependencies`; import a package from any `.mjs` outside `tests/`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R131-09, R131-10; 2 target tests run; then `npm ci` and `node language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs --config stryker.config.json` exits 0 or 2 (never 1) printing `files` `[".github/tools/workflow-check/src/glossary-model.mjs"]`, `cause` `null`, a killed count above 0, and survivors only on lines 15, 16, 17, 39, 41, and `git status --porcelain` is unchanged by it
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the real gate run exits 1 or reports a survivor outside lines 15, 16, 17, 39, 41; `npm ci` cannot reach the registry; same failure after 3 attempts
## S03 - Unit-suite child run ignores the parent test context

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R131-09]`'s child `node --test` run executes the unit suites instead of skipping them because it inherited the parent's `NODE_TEST_CONTEXT`.
- **Depends on:** none
- **Tier:** main - test-only edit made at Phase Review
- **Review:** none
- **Restores:** R131-09; S02 stop - child run skipped every file and printed no `# pass` line
- **Acceptance tests:** `tests/home-repo-workflow/p12-s02.test.mjs`
- **Files:** edit `tests/home-repo-workflow/p12-s02.test.mjs`
- **Patterns:** `tests/home-repo-workflow/p12-s02.test.mjs:63 - the unit-suite spawnSync call`
- **Decisions:**
  - The unit-suite `spawnSync` call gains `env` equal to a copy of `process.env` with the `NODE_TEST_CONTEXT` key deleted; no other line changes and no assertion line is added or removed.
  - Scope is `assertion` only because the Fixture Repair Check needs R131-09 to pass, which waits on S02; the diff changes no expectation.
- **Do not:** edit any other test file or line
- **Done when:** `git diff -U0 c2cf236 4a41416 -- tests/home-repo-workflow/p12-s02.test.mjs` adds or removes no line matching `^\s*assert|\btest\(`
- **Stop and report if:** an assertion line must change; a file outside Files must change

## S04 - node-esm gate script keeps the Mutation Contract on non-ASCII paths and a bad config

- **Kind:** build
- **Goal:** the `stryker-node-esm` gate script mutates a changed unit-covered file with a non-ASCII name, and reports an unreadable Stryker config as a contract-valid `exit 1` with a `cause`.
- **Depends on:** S01
- **Tier:** junior - two small, pinned changes in one script
- **Review:** required - test literal in product code
- **Scenarios:**
  - R131-11: Given a Project Repo with git's default `core.quotePath`, where `lib/é.mjs` is statically imported by `tests/unit/e.test.mjs` and has changed since `<base>`, when the gate script runs with `--since <base>`, then `files` is `["lib/é.mjs"]`.
  - R131-12: Given `stryker.config.json` containing `{"testRunner": "tap",}`, when the gate script runs, then it exits 1 and prints exactly one JSON line whose `cause` is `config is not valid JSON: stryker.config.json`. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p12-s04.test.mjs`
- **Files:** edit `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs:89 - the git() helper used by all three file listings`; `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs:112 - emit(1, { cause }) for a missing config`
- **Decisions:**
  - All three git listings pass `-z`, and `git()` splits stdout on `\0`, dropping empty entries.
  - A config that fails `JSON.parse` calls `emit(1, { cause: \`config is not valid JSON: ${opts.config}\` })`.
- **Do not:** edit `tests/home-repo-workflow/**`; edit the `stryker-dotnet`, `stryker-javascript`, or `stryker-typescript` gate scripts; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R131-11, R131-12; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - Mutation gate scripts give every survivor its own id

- **Kind:** build
- **Goal:** two distinguishable mutants never share a survivor `id` in any of the four Stryker gate scripts, so an equivalence claim or waiver covers exactly one mutation.
- **Depends on:** S04
- **Tier:** junior - one pinned change repeated in four report loops
- **Review:** required - test literal in product code
- **Scenarios:**
  - R131-13: Given a Stryker report where line 1 of a unit-covered `lib/a.mjs` holds three `EqualityOperator` mutants, `Killed` at column 1, `Survived` at column 11, and `Survived` at column 21, when the `stryker-node-esm` gate script runs, then the survivor ids are `lib/a.mjs:1:EqualityOperator#2` and `lib/a.mjs:1:EqualityOperator#3`.
  - R130-24: Given a Stryker report with two `Survived` mutants of one mutator on one line of one file, when the `stryker-dotnet`, `stryker-javascript`, or `stryker-typescript` gate script runs, then the survivor ids are `<file>:<line>:<mutator>` and `<file>:<line>:<mutator>#2`.
- **Acceptance tests:** `tests/home-repo-workflow/p12-s05.test.mjs`
- **Files:** edit `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs`; edit `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs`; edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs:175 - the survivor id in the report loop`; `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs:215 - the same loop shape`
- **Decisions:**
  - Group the mutants that share a file, start line, and `mutatorName`, counting every status. Within a group, a mutant's key is (start column, end line, end column, `replacement`), a missing value read as empty; keys sort numerically on the three numbers, then by string on `replacement`.
  - Ordinal n is the dense rank of the mutant's key among the group's distinct keys (1 for the smallest). n = 1 keeps the id `<file>:<line>:<mutator>`; n of 2 or more gets `<file>:<line>:<mutator>#<n>`.
  - Mutants with the same key are the same mutation and share one ordinal, so locked `[R130-01]` (41 `ArithmeticOperator` mutants on one identical span, one `Survived`) keeps the bare id `src/total.js:3:ArithmeticOperator`.
  - Counting every status keeps ids the same across reruns while the production file is unchanged.
- **Do not:** edit `tests/home-repo-workflow/**`; add dependencies; share code between add-ons (each add-on stays self-contained)
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R131-13, R130-24; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - Stryker gate scripts mutate changed files with non-ASCII names

- **Kind:** build
- **Goal:** a changed production file whose name holds a non-ASCII character is mutated by the `stryker-javascript`, `stryker-typescript`, and `stryker-dotnet` gate scripts instead of being dropped.
- **Depends on:** S05
- **Tier:** junior - the same pinned change in three scripts, copied from the node-esm script
- **Review:** required - test literal in product code
- **Scenarios:**
  - R130-25: Given a Project Repo with git's default `core.quotePath` where the only changed production file has a non-ASCII name inside the mutate scope (`src/café.js` for `stryker-javascript`, `src/café.ts` for `stryker-typescript`, `src/App/Café.cs` for `stryker-dotnet`), when the gate script runs with `--since <base>`, then `files` is exactly that path.
- **Acceptance tests:** `tests/home-repo-workflow/p12-s06.test.mjs`
- **Files:** edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`; edit `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs:89 - the git() helper and the -z listings`
- **Decisions:**
  - Both git listings (`git diff --name-only` and `git ls-files`) pass `-z`, and the `git()` helper splits stdout on `\0`, dropping empty entries.
- **Do not:** edit `tests/home-repo-workflow/**`; add dependencies; share code between add-ons
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-25; 1 target test run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - Node Stryker gate scripts apply Stryker's default mutate scope

- **Kind:** build
- **Goal:** with no `mutate` key in the Stryker config, the `stryker-javascript` and `stryker-typescript` gate scripts mutate the changed files inside StrykerJS's default scope instead of reporting no files.
- **Depends on:** S06
- **Tier:** junior - one pinned default in two scripts
- **Review:** required - test literal in product code
- **Scenarios:**
  - R130-26: Given a Stryker config with no `mutate` key, when the gate script runs with `--since <base>`, then for `stryker-javascript` with changed files `src/a.js`, `lib/b.mjs`, `src/a.test.js`, `src/__tests__/c.js`, and `app/d.js`, `files` is `["lib/b.mjs","src/a.js"]`; and for `stryker-typescript` with changed files `src/a.ts`, `lib/b.mts`, `src/a.spec.ts`, `src/__tests__/c.ts`, and `app/d.ts`, `files` is `["lib/b.mts","src/a.ts"]`.
- **Acceptance tests:** `tests/home-repo-workflow/p12-s07.test.mjs`
- **Files:** edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs:73 - a default scope used when the config has no mutate key`
- **Decisions:**
  - When the config has no `mutate` key, the patterns are these two, copied from StrykerJS 10.1.1's schema: `{src,lib}/**/!(*.+(s|S)pec|*.+(t|T)est).+(cjs|mjs|js|ts|mts|cts|jsx|tsx|html|vue|svelte)` and `!{src,lib}/**/__tests__/**/*.+(cjs|mjs|js|ts|mts|cts|jsx|tsx|html|vue|svelte)`.
  - A config that has a `mutate` key, including an empty list, is used as written.
- **Do not:** edit `tests/home-repo-workflow/**`; edit the `stryker-dotnet` or `stryker-node-esm` gate scripts; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-26; 1 target test run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - stryker-dotnet passes file names and paths to dotnet intact

- **Kind:** fix
- **Goal:** on Windows, a changed file name or a repository path can neither run a command nor split into several arguments when the `stryker-dotnet` gate script calls `dotnet`.
- **Depends on:** none
- **Tier:** senior - Windows process spawning and quoting at a trust boundary
- **Review:** required - crosses a trust boundary
- **Restores:** review - both `dotnet` spawns use `shell: true` with unquoted arguments; a changed file `src/Calc/x&mkdir pwned&.cs` runs `mkdir pwned`, and a repository path with a space splits `--config-file` and `--output`
- **Acceptance tests:** none
- **Files:** edit `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs:126 - spawnOpts with shell: true, used by both dotnet spawns`
- **Decisions:**
  - Off Windows nothing changes: `dotnet` is spawned without a shell.
  - On Windows, resolve `dotnet` by walking the `PATH` entries in order and, in each, the `PATHEXT` extensions in order; the first existing file wins. The `PATH` variable is found case-insensitively.
  - A resolved `.exe` or `.com` is spawned by its full path without a shell.
  - A resolved `.cmd` or `.bat` (the locked tests fake `dotnet` with a `dotnet.cmd`) is spawned with `shell: true`, with the command path and every argument each wrapped in double quotes.
  - When no `dotnet` is found, `exit 1` with cause `build failed: dotnet was not found on PATH`.
- **Do not:** edit `tests/**`; add dependencies; edit other add-ons
- **Done when:** `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - Node Stryker gate scripts mutate files whose names hold glob characters

- **Kind:** build
- **Goal:** a changed production file under a path holding `[`, `]`, or `,` is mutated by the `stryker-javascript`, `stryker-typescript`, and `stryker-node-esm` gate scripts instead of being listed in `files` with no mutants.
- **Depends on:** none
- **Tier:** junior - one pinned escape repeated in three scripts
- **Review:** required - test literal in product code
- **Scenarios:**
  - R130-27: Given a Project Repo whose changed in-scope production files are `src/app/[slug]/page.js` and `src/a,b.js` (`.ts` for `stryker-typescript`; `lib/[id].mjs` and `lib/a,b.mjs`, each imported by a unit suite, for `stryker-node-esm`), when the gate script runs with `--since <base>`, then `files` lists the real names and Stryker's `--mutate` argument, split on `,`, is exactly `src/a?b.js` and `src/app/[[]slug[]]/page.js` (respectively the `.ts` and `.mjs` forms).
- **Acceptance tests:** `tests/home-repo-workflow/p12-s09.test.mjs`
- **Files:** edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`; edit `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:103 - the comma-joined --mutate argument`; `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs:137 - the same join`
- **Decisions:**
  - Only the `--mutate` entries are escaped; `files`, survivor ids, and scope matching keep the real names.
  - In each entry, every one of `[ ] * ? { } ( )` is wrapped in a character class (`[` becomes `[[]`, `]` becomes `[]]`), then every `,` becomes `?`, because StrykerJS splits the argument on `,` before matching. Backslash escapes do not work: StrykerJS turns backslashes into `/`.
  - Verified against StrykerJS 10.1.1: unescaped, `src/app/[slug]/page.js` and `src/a,b.js` log `did not result in any files` and get no mutants; the escaped forms match themselves under its `minimatch`.
- **Do not:** edit `tests/home-repo-workflow/**` except at phase review; add dependencies; share code between add-ons; edit the `stryker-dotnet` gate script
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-27; 1 target test run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S10 - stryker-node-esm sees static imports written without spaces

- **Kind:** build
- **Goal:** a changed `.mjs` file that a unit suite imports with no spaces around the bindings or the specifier is mutated instead of being left out of `files`.
- **Depends on:** none
- **Tier:** junior - one pinned pattern replacement in one script
- **Review:** required - test literal in product code
- **Scenarios:**
  - R131-14: Given a Project Repo whose changed files since `<base>` are `lib/a.mjs`, `lib/b.mjs`, and `lib/c.mjs`, imported by a unit suite only as `import{a}from'../../lib/a.mjs';`, `export*from'../../lib/b.mjs';`, and `import'../../lib/c.mjs';`, when the `stryker-node-esm` gate script runs with `--since <base>`, then `files` is `["lib/a.mjs","lib/b.mjs","lib/c.mjs"]`.
- **Acceptance tests:** `tests/home-repo-workflow/p12-s10.test.mjs`
- **Files:** edit `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs:75 - STATIC_IMPORT`
- **Decisions:**
  - `STATIC_IMPORT` is exactly `/(?:^|[;\s])(?:import|export)(?![\w$])\s*(?:[\w$*{},\s]+?\s*(?<![\w$])from(?![\w$])\s*)?(['"])(\.{1,2}\/[^'"]+)\1/g`. This replaces the pattern S01 pinned, which required whitespace after `import`/`export` and before `from`.
  - Dynamic `import(...)` and transitive imports still do not count.
- **Do not:** edit `tests/home-repo-workflow/**`; add dependencies; edit other add-ons
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R131-14; 1 target test run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S11 - stryker-dotnet mutates changed files under an exclude-only mutate list

- **Kind:** build
- **Goal:** a `mutate` list that holds only `!` patterns leaves every other changed `.cs` file in scope in the `stryker-dotnet` gate script.
- **Depends on:** none
- **Tier:** junior - one pinned default in one script
- **Review:** required - test literal in product code
- **Scenarios:**
  - R130-28: Given `stryker-config.json` `{"stryker-config":{"project":"Calc.csproj","mutate":["!**/Migrations/*.cs"]}}` where `src/Calc/Calculator.cs` and `src/Calc/Migrations/Init.cs` changed since `<base>`, when the `stryker-dotnet` gate script runs with `--since <base>`, then `files` is `["src/Calc/Calculator.cs"]` and `dotnet` receives `--mutate Calculator.cs` and `--mutate !**/Migrations/*.cs`.
- **Acceptance tests:** `tests/home-repo-workflow/p12-s11.test.mjs`
- **Files:** edit `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs:73 - the default patterns and the include/exclude split`
- **Decisions:**
  - When no pattern without `!` exists (an exclude-only list or an empty list), the include list is `['**/*.cs']`; exclusions still apply. The `--mutate` arguments are built as they are today.
  - Stryker.NET does the same: `MutateInput.cs` adds an include-everything pattern when every supplied pattern is an exclude.
- **Do not:** edit `tests/home-repo-workflow/**`; edit the Node gate scripts (StrykerJS replaces its default scope with the list as written); add dependencies
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-28; 1 target test run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S12 - Stryker gate scripts report an unreadable config instead of crashing

- **Kind:** build
- **Goal:** the `stryker-dotnet`, `stryker-javascript`, and `stryker-typescript` gate scripts answer a malformed config with a contract-valid `exit 1`, and `stryker-dotnet` reads a config saved with a UTF-8 byte-order mark.
- **Depends on:** S11
- **Tier:** junior - the S04 handling repeated in three scripts
- **Review:** required - test literal in product code
- **Scenarios:**
  - R130-29: Given a tool config containing `{"testRunner": "tap",}` (`stryker-config.json` for `stryker-dotnet`, `stryker.config.json` for the two Node scripts), when each gate script runs, then it exits 1 and prints exactly one JSON line whose `cause` is `config is not valid JSON: <config>`. (failure)
  - R130-30: Given a valid `stryker-config.json` that starts with a UTF-8 byte-order mark and a changed `src/Calc/Calculator.cs`, when the `stryker-dotnet` gate script runs with `--since <base>`, then `files` is `["src/Calc/Calculator.cs"]`.
- **Acceptance tests:** `tests/home-repo-workflow/p12-s12.test.mjs`
- **Files:** edit `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs`; edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs:115 - JSON.parse wrapped with the invalid-JSON cause`
- **Decisions:**
  - A config that fails `JSON.parse` calls `emit(1, { cause: \`config is not valid JSON: ${opts.config}\` })`.
  - `stryker-dotnet` strips one leading U+FEFF before parsing (Windows PowerShell 5.1 writes one). The Node scripts do not strip it, so a byte-order mark there reports the invalid-JSON cause, as `stryker-node-esm` does.
- **Do not:** edit `tests/home-repo-workflow/**`; add dependencies; share code between add-ons
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-29, R130-30; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
