# P10 - Stryker add-ons and /addon-author implement the Mutation Contract; protocol.md retired

- **Outcome:** `stryker-dotnet`, `stryker-javascript`, and `stryker-typescript` each carry one `Mutation stack` line naming their own stack folder and a gate script that prints one workflow-core `Mutation Contract` result line, so the `/pull-work` Gate runs them in both layouts; `/addon-author` scaffolds mutation add-ons that conform the same way; `language-addons/mutation-testing/` is gone and the Launch Script exposes only each named stack's own skill folders.
- **Covers:** R130, R45 (mutation role, scaffold gate script, failure categories), R38 (self-contained add-ons; restores `[R38-16]` as retargeted)
- **Invariants:**
  - Mutation Contract (workflow-core R126/R127, implemented in `.github/skills/pull-work/scripts/mutation-contract.mjs` and `mutation-run.mjs`): the gate script runs as `node <addon>/scripts/mutation-gate.mjs <Mutation Config args...> --since <ref>` with the Project Repo root as cwd; stdout is exactly one JSON-object line `{"files":[...],"unitSuites":[...],"counts":{"killed":n,"survived":n,"noCoverage":n,"timeout":n,"ignored":n},"survivors":[{"id","file","line","mutator","status"}],"cause":null|"...","log":null|"..."}`; exit `0` complete with no `survived`/`no-coverage` mutant or `files: []`, `2` complete with at least one, `1` unusable with a non-null `cause`. The run leaves `git status --porcelain` unchanged.
  - Every gate script and the scaffold template import only `node:` modules and relative paths; StrykerJS is found through the Project Repo's `node_modules/` with `createRequire`, never imported.
  - Each add-on `SKILL.md` keeps exactly one `- **Mutation stack:** <stack-id>` line and names no `.github/skills/` path, no Gate mutation command (`Mutation command:` line or `Gate:` mutation line), no `protocol.md`, and no `mutation-testing/`.
  - Files under `.github/tools/workflow-core/tests/`, `.github/skills/onboard-project/`, and `.github/skills/work-planner/scripts/mutation-addon.mjs` belong to the workflow-core plan; no card edits them.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[<scenario ID>]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R130 repair failure (a repair that cannot fix the cause stops naming the Developer action and leaves the `Mutation Config` byte-identical and `git status --porcelain` unchanged) is agent behavior; `[R130-13]` checks only the stable markers in each `SKILL.md` Repair section.
  - R45 question loop (invalid ID or no role repeats until a valid answer or the Developer stops; stopping writes nothing) is agent behavior; the helper's `invalid-id` and `no-roles` write-nothing outcomes stay covered by `[R45-07]` and `[R45-08]`, and `[R45-14]` checks the `SKILL.md` marker.
- **Gate:**
  - suite: `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` (`tests/mutation-addon.test.mjs` is left out: it reads the Stryker `SKILL.md` alias and `Mutation command` lines S07 removes, sits in no plan's Oracle, and workflow-core P11 deletes it)
  - cross-plan: `node --test --test-reporter=tap ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` fails no test that passes at `Phase base` (workflow-core P10's locked tests fail by design until that phase gates)
  - traceability: every scenario ID in this file's cards ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Retarget [R38-16] to self-contained add-ons

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R38-16]` asserts that a `csharp` launch carries no `mutation-testing` skill folder even when a loaded skill links `../mutation-testing/protocol.md`, matching R38's amended rule that only skill folders under `language-addons/<id>/` for a named `<id>` are exposed.
- **Depends on:** none
- **Tier:** junior - test rewrite runs via `test-author`
- **Review:** none
- **Restores:** `[R38-16] csharp carries the mutation-testing protocol; an unknown stack carries no skill folder`, whose expectation R38's amendment (spec `88a7992`) reverses.
- **Acceptance tests:** `tests/home-repo-workflow/p03-s04.test.mjs`
- **Files:** none
- **Patterns:** `tests/home-repo-workflow/p03-s04.test.mjs:208 - the [R38-16] test body`
- **Decisions:**
  - New title: `[R38-16] csharp exposes only its own skill folders and no mutation-testing folder; an unknown stack carries no skill folder`.
  - Replace the `skills/mutation-testing/protocol.md` equality with: no key of `record.plugin` starts with `skills/mutation-testing/`, and the set of `skills/<name>/` folder names equals the fixture's csharp skill folders. Keep the fixture's protocol link and `mutation-testing/protocol.md` file, so the test proves a link no longer pulls the folder in.
  - Keep the `powershell` half unchanged. Change no other test in the file.
- **Do not:** edit any file other than `tests/home-repo-workflow/p03-s04.test.mjs`; change any other test's expectations.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R38-16" "tests/home-repo-workflow/*.test.mjs"` runs 1 test, which fails until S03 is built
- **Stop and report if:** the folder-name set cannot be derived from the fixture without hard-coding it twice.

## S02 - Retarget [R45-03] to a contract-conforming mutation role

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R45-03]` asserts that a three-role scaffold writes three folders and a mutation skill that conforms to the `Mutation Contract` shape, with no `protocol.md`, `Mutation command`, or `mutation-addon.mjs` dependency.
- **Depends on:** none
- **Tier:** junior - test rewrite runs via `test-author`
- **Review:** none
- **Restores:** `[R45-03] three roles write three folders and the mutation skill is found by mutation-addon`, whose expectations (protocol link, `Mutation command` line, `mutation-addon.mjs` lookup) R45's amendment (spec `88a7992`) retires; workflow-core P11 deletes `mutation-addon.mjs` once this test stops running it.
- **Acceptance tests:** `tests/home-repo-workflow/p05-s03.test.mjs`
- **Files:** none
- **Patterns:** `tests/home-repo-workflow/p05-s03.test.mjs:143 - the [R45-03] test body`
- **Decisions:**
  - New title: `[R45-03] three roles write three folders and a contract-shaped mutation skill`.
  - Keep the scaffold call and the three-folder `deepEqual`. Then assert: `mutx-fake-stack/SKILL.md` has exactly one line equal to `- **Mutation stack:** fake-stack`; it contains `mutation.workflow.json` and `"addon": "mutx-fake-stack"`; it contains none of `protocol.md`, `mutation-testing/`, `.github/skills/`, `Mutation command`; `mutx-fake-stack/scripts/mutation-gate.mjs` exists.
  - Remove the `cpSync` into `.github/skills` and the `mutation-addon.mjs` spawn. Change no other test in the file.
- **Do not:** edit any file other than `tests/home-repo-workflow/p05-s03.test.mjs`; reference `mutation-addon.mjs` anywhere.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R45-03" "tests/home-repo-workflow/*.test.mjs"` runs 1 test, which fails until S04 is built
- **Stop and report if:** another test in `p05-s03.test.mjs` asserts the protocol link or `Mutation command` line.

## S03 - Launch Script exposes only the named stacks' own skill folders

- **Kind:** build
- **Goal:** the Launch Script copies only `language-addons/<id>/<skill>/` folders for named stack IDs into the session plugin and never copies `mutation-testing/` or any other shared folder.
- **Depends on:** S01
- **Tier:** junior - deletes one pinned branch of existing code
- **Review:** required - test literal in product code
- **Scenarios:**
  - R38-19: Given a Home Repo whose `language-addons/node-javascript/` holds `eslint-javascript`, `stryker-javascript`, `vitest-javascript` and whose `language-addons/mutation-testing/protocol.md` exists and is linked from `stryker-javascript/SKILL.md`, when `launch claude` runs in a repo with `Stack: node-javascript`, then `Language Add-on: node-javascript (eslint-javascript, stryker-javascript, vitest-javascript)` prints and the session plugin's `skills/` holds exactly those three folders.
  - R38-20: Given the same Home Repo, when `launch copilot` runs in a repo with `Stack: powershell`, then the `available:` list in the warning does not contain `mutation-testing`.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s03.test.mjs`
- **Files:** edit `home/launch.mjs`
- **Patterns:** `home/launch.mjs:154-165 - the add-on copy loop and the needsProtocol shared-folder copy`; `tests/home-repo-workflow/p03-s04.test.mjs:208 - plugin record assertions`
- **Decisions:**
  - Delete `needsProtocol`, the `SKILL.md` read in the copy loop, the `shared` constant, and the `mutation-testing` `cpSync`; keep the per-skill `cpSync` unchanged.
  - Leave `listAddons` unchanged unless `[R38-20]` fails; if it fails, `listAddons` skips any `language-addons/<id>/` folder that holds no subfolder with a `SKILL.md`.
- **Do not:** edit `tests/home-repo-workflow/**`; change any output line format.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R38-16, R38-19, R38-20; 3 target tests run
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.

## S04 - /addon-author scaffolds a contract-conforming mutation add-on

- **Kind:** build
- **Goal:** `scaffold.mjs --mutation "<tool>|<command>"` writes a mutation skill that conforms to the `Mutation Contract` and a placeholder `scripts/mutation-gate.mjs` that stops the Gate with a named scaffold cause.
- **Depends on:** S02
- **Tier:** senior - writes a generated script whose output a workflow-core runner parses
- **Review:** required - changes a public interface (`/addon-author` output) and generates a script the Gate spawns
- **Scenarios:**
  - R45-11: Given a source and `--id go --mutation "gremlins|gremlins unleash"` only, when the helper runs, then `language-addons/go/gremlins-go/SKILL.md` contains exactly one `- **Mutation stack:** go` line, `language-addons/go/gremlins-go/scripts/mutation-gate.mjs` exists, neither file contains `protocol.md` or `.github/skills/`, and the README `go` section lists code style and test harness as `not applicable`.
  - R45-12: Given that scaffolded gate script, when it runs as `node mutation-gate.mjs --since HEAD` in a git repo, then stdout is one JSON line with `files: []`, `survivors: []`, and `cause` `gremlins-go gate script is a scaffold - implement the gremlins run`, and it exits 1. (failure)
  - R45-13: Given the `go` add-on installed by the Update Script into a Home Repo and a Project Repo with `Stack: go`, `mutation.workflow.json` `{"addon": "gremlins-go"}`, and a phase file whose Gate mutation line is `- mutation: gremlins-go (go)`, when the installed `.claude/skills/pull-work/scripts/mutation-run.mjs <slug> P01` runs with `WORKFLOW_HOME` set, then it prints `Mutation stopped: gremlins-go gate script is a scaffold - implement the gremlins run` and `Continue: run /gremlins-go in a fresh Conversation.` and exits 1. (failure)
  - R45-14: Given the source, when `.github/skills/addon-author/SKILL.md` is read, then it names the four categories `not-a-workflow-source`, `addon-exists`, `invalid-id`, `no-roles`, says stopping writes nothing, and names neither `protocol.md` nor a Gate mutation line.
  - R45-15: Given the scaffolded gate script, when its import specifiers are listed, then each starts with `node:` or `.`.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s04.test.mjs`
- **Files:** edit `.github/skills/addon-author/scripts/scaffold.mjs`; edit `.github/skills/addon-author/SKILL.md`
- **Patterns:** `.github/skills/addon-author/scripts/scaffold.mjs:87 - skillText body for the mutation role`; `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:1 - gate script header style`
- **Decisions:**
  - Remove `MUTATION_PROTOCOL` and the adapter line. The mutation role's `SKILL.md` body is: the `- **Mutation stack:** <id>` line; `## Setup` saying the skill installs and configures `<tool>`, writes `mutation.workflow.json` as `{"addon": "<tool>-<id>"}` (exact text `{"addon": "<folder>"}`), git-ignores its log and temporary folders, and ends with one Conventional Commit; `## Repair` saying it runs after `/pull-work`'s `Mutation stopped` hand-off, fixes the named cause in the tool setup or `mutation.workflow.json` under the same commit rule, or stops naming the Developer action, and never edits production code, unit suites, or Oracle paths; then `Command: \`<command>\``. No `Gate:` line for the mutation role. Code-style and test-harness bodies stay unchanged.
  - Mutation role also writes `scripts/mutation-gate.mjs`: imports nothing; prints `JSON.stringify({files: [], unitSuites: [], counts: {killed: 0, survived: 0}, survivors: [], cause: '<folder> gate script is a scaffold - implement the <tool> run', log: null})` and exits 1, ignoring all arguments. `<tool>` is the tool text exactly as given.
  - README row for the mutation role: `| [<folder>](./<id>/<folder>/SKILL.md) | mutation testing with <tool>: \`<command>\`. | Mutation Contract gate script |`.
  - `SKILL.md` Failure Outcomes: keep the four categories; add that `invalid-id` and `no-roles` repeat until a valid answer or the Developer stops, and stopping ends the run with nothing written.
- **Do not:** edit `tests/home-repo-workflow/**`; touch `mutation-addon.mjs` or `.github/skills/onboard-project/`; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R45-03, R45-11, R45-12, R45-13, R45-14, R45-15; 6 target tests run
- **Stop and report if:** a file outside `Files` must change; `mutation-run.mjs` rejects the scaffold result line as a contract breach; a locked test looks wrong; same failure after 3 attempts.

## S05 - StrykerJS gate scripts print one Mutation Contract result

- **Kind:** build
- **Goal:** `stryker-javascript` and `stryker-typescript` `scripts/mutation-gate.mjs` map the StrykerJS JSON report to one contract result line and exit by R130's survivor and Run Completeness rules.
- **Depends on:** none
- **Tier:** senior - rewrites report mapping and exit policy that S06 and P12's `stryker-node-esm` copy
- **Review:** required - spawns processes and parses a tool report
- **Scenarios:**
  - R130-01: Given `stryker.config.json` with `thresholds.break: 60` and a run on `src/total.js` with 40 killed and 1 survived, when the gate script finishes, then it exits 2, `survivors` holds that survivor with `status` `survived`, and `files` is `["src/total.js"]`.
  - R130-02: Given 100 attempted mutants of which 12 timed out, when the gate script finishes, then it exits 1 with a `cause` naming 12% timeouts over the 10% limit. (failure)
  - R130-03: Given 100 attempted mutants of which 8 failed to compile and none survived, when the gate script finishes, then it exits 0 and `cause` is null.
  - R130-04: Given a report whose test files include `tests/acceptance/a.test.js` outside the unit folder, when the gate script finishes, then it exits 1 with a `cause` naming `tests/acceptance/a.test.js`. (failure)
  - R130-05: Given no `node_modules/@stryker-mutator/core`, when the gate script runs with a changed in-scope file, then it exits 1 with `cause` `@stryker-mutator/core is not installed - run npm install` and the tree is unchanged. (failure)
  - R130-06: Given no file changed since `--since` inside the config's `mutate` globs, when the gate script runs, then it exits 0 with `files: []` and does not start Stryker.
  - R130-07: Given a report with a `RuntimeError` mutant and 2 survivors, when the gate script finishes, then it exits 1 with a `cause` naming the runtime error. (failure)
  - R130-08: Given the copy layout with only `.github/skills/stryker-typescript/` copied and `mutation.workflow.json` `{"addon": "stryker-typescript", "args": ["--config", "stryker.config.json", "--unit", "tests/unit"]}`, when `mutation-run.mjs <slug> P01` runs, then it runs `.github/skills/stryker-typescript/scripts/mutation-gate.mjs` and prints no contract breach.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s05.test.mjs`, `tests/home-repo-workflow/fixtures/p10-s05/`
- **Files:** edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:44-60 - --since scope`, `:95-150 - report counting and 10% checks`; `.github/skills/pull-work/scripts/mutation-run.mjs:205-254 - result parsing and breach rules`
- **Decisions:**
  - Both files stay byte-identical. Arguments: `--config <path>` (default `stryker.config.json`), `--unit <dir>` (default `tests/unit`), `--since <ref>` (required; missing gives exit 1 cause `missing --since <ref>`). Drop `--mutate`, `--help`, and the no-`--since` baseline mode.
  - stdout is only the result line; nothing else prints. Log: `reports/mutation/stryker.log`; `log` is that repo-relative POSIX path, or null before Stryker starts. Do not write the HTML reporter.
  - Fields: `files` = in-scope changed files (sorted POSIX); `unitSuites` = `["<unit>/**"]`; `counts` = `killed` (Killed), `survived`, `noCoverage`, `timeout`, `ignored`; each survivor `{id: "<file>#<stryker mutant id>", file, line: location.start.line, mutator: mutatorName, status: "survived"|"no-coverage"}`.
  - `cause` = the first of: Stryker not installed (exact R130-05 text); no report written (`stryker did not finish: <first ERROR log line or exit code>`); non-unit test files ran (`non-unit tests ran against mutants: <paths>`); a requested file matched nothing; CompileError > 10% of attempted (attempted = total - Ignored - TypeRejected); Timeout > 10% of attempted (`timeouts <n>% of attempted mutants exceed the 10% limit`); any RuntimeError or Pending mutant (`<n> runtime-error mutants remain`); zero test files ran or zero measured mutants. Otherwise exit 2 if survived + noCoverage > 0, else 0. Stryker's own exit code and `thresholds.break` never decide the exit when a report exists.
- **Do not:** edit `tests/home-repo-workflow/**`, `.github/skills/**`, or either `SKILL.md`; import any package.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-01 to R130-08; 8 target tests run
- **Stop and report if:** a file outside `Files` must change; the fixture's fake Stryker report lacks a field the Decisions read; same failure after 3 attempts.

## S06 - Stryker.NET gate script prints one Mutation Contract result

- **Kind:** build
- **Goal:** `stryker-dotnet`'s `scripts/mutation-gate.mjs` maps the Stryker.NET report to one contract result line with R130's exit rules and keeps its native output under `reports/`.
- **Depends on:** S05
- **Tier:** senior - adapts S05's mapping to a second tool and its build step
- **Review:** required - spawns processes and parses a tool report
- **Scenarios:**
  - R130-09: Given a C# repo where Stryker.NET's report lists test files under `tests/CalcRepl.AcceptanceTests/`, when the gate script finishes, then it exits 1 with a `cause` naming `tests/CalcRepl.AcceptanceTests`. (failure)
  - R130-10: Given `dotnet build` fails, when the gate script runs with a changed in-scope file, then it exits 1 with a `cause` starting `build failed` and does not start Stryker. (failure)
  - R130-11: Given a complete report with 1 survived and 1 no-coverage mutant and `thresholds.break: 0`, when the gate script finishes, then it exits 2 with both in `survivors`, and `log` starts with `reports/`.
  - R130-12: Given the log line `Safe Mode! Stryker will remove all mutations in src/Calc.cs`, when the gate script finishes, then it exits 1 with a `cause` naming `src/Calc.cs`. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p10-s06.test.mjs`, `tests/home-repo-workflow/fixtures/p10-s06/`
- **Files:** edit `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs` (after S05) - result line, fields, cause order; `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs:86-140 - build, run, Safe Mode, solution-mode checks`
- **Decisions:**
  - Same result line, field mapping, survivor `id` format, cause order, and stdout rule as S05; `unitSuites` = `[<unit project folder, repo-relative>]`. Arguments: `--config`, `--unit`, `--configuration`, `--output` (default `reports/mutation/stryker-dotnet`), `--since` (required); drop `--mutate` and `--help`. `log` = `<output>/stryker.log`.
  - Tool host: when the environment variable `STRYKER_DOTNET_SHIM` is set, every `dotnet <args>` call runs `process.execPath <shim> <args>` with the same cwd; otherwise `dotnet`. A spawn `ENOENT` gives cause `dotnet is not installed - install the .NET SDK`.
  - Report `testFiles` keys and `files` keys may be absolute or relative; normalize each to a repo-relative POSIX path before any check or output.
  - Non-unit tests: any report `testFiles` key outside the unit project folder, or the solution-mode log line, gives cause `non-unit tests ran against mutants: <paths or project folders>`. Safe Mode gives `every mutant of <file> was dropped (Safe Mode)`.
- **Do not:** edit `tests/home-repo-workflow/**`, either JS/TS gate script, or `SKILL.md`; import any package.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-09 to R130-12; 4 target tests run
- **Stop and report if:** a file outside `Files` must change; same failure after 3 attempts.
- **Outcome:** beyond the Decisions, an in-scope file missing from the report's `files` counts as "requested file matched nothing". This assumes real Stryker.NET reports list zero-mutant files (unverified, no real tool run); if not, an interface-only change fails the Gate. Review checks this.

## S07 - Retire mutation-testing/protocol.md from add-ons and READMEs

- **Kind:** build
- **Goal:** the source holds no `language-addons/mutation-testing/`, and each Stryker `SKILL.md` carries one own-stack `Mutation stack` line plus Setup and Repair sections in place of protocol links and Gate commands.
- **Depends on:** S03, S05, S06
- **Tier:** senior - condenses three protocol-bound adapters into contract-bound Setup and Repair text
- **Review:** required - test literal in product code
- **Scenarios:**
  - R130-13: Given the source, when each of `language-addons/csharp/stryker-dotnet/SKILL.md`, `language-addons/node-javascript/stryker-javascript/SKILL.md`, `language-addons/node-typescript/stryker-typescript/SKILL.md` is read, then it has exactly one `Mutation stack` line naming `csharp`, `node-javascript`, `node-typescript` respectively; contains `mutation.workflow.json` and `"addon": "<its folder>"`, a `## Setup` and a `## Repair` heading; and contains none of `.github/skills/`, `Mutation command`, `protocol.md`.
  - R130-14: Given the source, when `language-addons/` is listed and every file under it plus `README.md` is searched, then `mutation-testing/` is absent and 0 files contain `protocol.md` or `mutation-testing/`.
  - R130-15: Given a Home Repo installed from a copy of the source that still holds `language-addons/mutation-testing/protocol.md`, when the Update Script runs from the source, then `.workflow-core/language-addons/mutation-testing/protocol.md` no longer exists and the `Files:` line's `removed` count is at least 1.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s07.test.mjs`
- **Files:** delete `language-addons/mutation-testing/protocol.md`; edit `language-addons/csharp/stryker-dotnet/SKILL.md`; edit `language-addons/node-javascript/stryker-javascript/SKILL.md`; edit `language-addons/node-typescript/stryker-typescript/SKILL.md`; edit `language-addons/README.md`; edit `README.md`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/SKILL.md:11-22 - protocol link and Mutation lines`; `language-addons/README.md:38 - protocol paragraph`; `README.md:204 - shared mutation-testing protocol mention`
- **Decisions:**
  - Delete `language-addons/mutation-testing/` (its only file is `protocol.md`).
  - Each Stryker `SKILL.md`: keep frontmatter `name`, `user-invocable`, `disable-model-invocation`; delete `argument-hint`; set `description` to `"Set up <tool> mutation testing for <stack name> and repair a stopped /pull-work mutation Gate run. Use when: setting up mutation testing, or after /pull-work prints Mutation stopped naming <folder>."` (`<tool>`: `Stryker.NET` or `StrykerJS`; `<stack name>`: `C#/.NET`, `Node.js JavaScript`, `Node.js TypeScript`). Replace the whole body with exactly these parts, in order:
    1. `# <tool> Mutation Add-on for <stack name>`, then one paragraph: the `/pull-work` Gate runs `scripts/mutation-gate.mjs` through workflow-core's `Mutation Contract`; this skill only sets up the tool and repairs a stopped run, and never runs the Gate itself.
    2. `- **Mutation stack:** <id>` (`csharp`, `node-javascript`, `node-typescript`).
    3. `## Setup`: the tool-specific prerequisites, install steps, and config keys from today's sections 1-3 (dotnet keeps "run from the unit test project folder, never solution mode"; TS keeps the typecheck and TypeScript `~6.0.3` checker facts); a missing unit suite stops and names the Developer action (add unit tests first); `thresholds` may stay in the config but do not decide the Gate; then writes `mutation.workflow.json` as `{"addon": "<folder>", "args": ["--config", "<config file>", "--unit", "<unit folder>"]}` (JS/TS: `stryker.config.json`, `tests/unit`; dotnet: `stryker-config.json`, the unit project folder); git-ignores `reports/` and `.stryker-tmp/` (dotnet: `reports/`); ends with one Conventional Commit `build(mutation): set up <folder>`.
    4. `## Run Completeness`: the gate script exits 2 on any `survived` or `no-coverage` mutant whatever the thresholds, and exits 1 (stop) when: compile errors exceed 10% of attempted mutants (TS: type-rejected mutants are not attempted); timeouts exceed 10% (at or below it they count as killed); any runtime-error mutant remains; non-unit tests ran; no test or no mutant was measured; a changed file matched nothing; dotnet also on a failed build and on Safe Mode dropping every mutant of a file.
    5. `## Repair`: runs after `/pull-work` prints `Mutation stopped: <cause>`; fixes the cause in tool setup or `mutation.workflow.json` and commits `fix(mutation): <cause summary>`, or stops naming the Developer action (for example installing the .NET SDK); never edits production code, unit suites, or Oracle paths. Then one bullet per stop cause in part 4 with its tool-specific fix, taken from today's sections 7-9 (known-invalid / type-rejected mutants, Safe Mode, other problems that stop a run).
  - Nothing else from today's body survives: no scope-per-phase, thresholds, run-command, what-to-report, or exit-condition sections; no `--mutate`, `mutation: skipped`, `break` exit policy, HTML report, `Mutation command`, `.github/skills/`, or any protocol mention.
  - `language-addons/README.md`: delete the protocol paragraph; copy-layout text copies only the stack's own skill folders into `.github/skills/`. `README.md`: drop the `mutation-testing` mention.
  - Protocol links outside `Files` stay as they are and are not a stop: `.github/skills/onboard-project/SKILL.md:103` (workflow-core P10 S01, `[R126-23]`, removes it), and `docs/phase-gate/README.md`, `docs/phase-gate/04-mutation-testing.md`, `docs/research/mutation-testing-changes.md` (not live docs). The only other test naming the folder, workflow-core `p10-s01.test.mjs`, asserts it is absent.
- **Do not:** edit `tests/home-repo-workflow/**`, any `scripts/mutation-gate.mjs`, `home/launch.mjs`, `scripts/update-home.mjs`, or `.github/**`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-13, R130-14, R130-15; 3 target tests run; and `git grep -niE "protocol|--mutate|mutation: skipped|thresholds\.break|html report" -- "language-addons/*/stryker-*/SKILL.md" language-addons/README.md README.md` prints no line
- **Stop and report if:** a file outside `Files` must change; a test outside this card asserts the protocol file exists; same failure after 3 attempts.

## S08 - Correct [R130-13] to expect the add-on folder name

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R130-13]` expects each Stryker `SKILL.md` to name its add-on folder in the `Mutation Config`, and its stack ID only on the `Mutation stack` line.
- **Depends on:** none
- **Tier:** junior - test rewrite runs via `test-author`
- **Review:** none
- **Restores:** `[R130-13]`, whose locked test asserts `"addon": "<stack ID>"` against R130 (Setup writes `mutation.workflow.json` naming the add-on itself). Review finding: following Setup stops the Gate with `add-on 'node-javascript' is not installed`.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s07.test.mjs`
- **Files:** none
- **Patterns:** `tests/home-repo-workflow/p10-s07.test.mjs:30 - the [R130-13] skill list and assertions`
- **Decisions:**
  - Pairs of stack ID and add-on folder: `csharp`/`stryker-dotnet`, `node-javascript`/`stryker-javascript`, `node-typescript`/`stryker-typescript`.
  - The `Mutation stack` line assertion keeps the stack ID. The `"addon": "..."` assertion uses the add-on folder.
  - Add two assertions per file: the text contains `Mutation stopped naming <folder>` and `build(mutation): set up <folder>`.
  - Keep the test title and every other assertion. Change no other test in the file.
- **Do not:** edit any file other than `tests/home-repo-workflow/p10-s07.test.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R130-13" "tests/home-repo-workflow/*.test.mjs"` runs 1 test, which fails until S09 is built
- **Stop and report if:** the spec names something other than the add-on folder for `"addon"`.

## S09 - Stryker skills name their add-on folder

- **Kind:** fix
- **Goal:** following any Stryker skill's Setup writes a `Mutation Config` that the `/pull-work` Gate resolves.
- **Depends on:** S08
- **Tier:** junior - three pinned substitutions in each of three files
- **Review:** required - review finding fix
- **Restores:** `[R130-13]`
- **Files:** edit `language-addons/csharp/stryker-dotnet/SKILL.md`; edit `language-addons/node-javascript/stryker-javascript/SKILL.md`; edit `language-addons/node-typescript/stryker-typescript/SKILL.md`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/SKILL.md:26 - the mutation.workflow.json line`
- **Decisions:**
  - Add-on folders: `stryker-dotnet`, `stryker-javascript`, `stryker-typescript`.
  - In each file replace the stack ID with the add-on folder in three places: `Mutation stopped naming <folder>` in the frontmatter `description`, `"addon": "<folder>"`, and `build(mutation): set up <folder>`.
  - The `- **Mutation stack:** <stack ID>` line stays unchanged.
- **Do not:** edit `tests/home-repo-workflow/**` or any `scripts/mutation-gate.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; target R130-13; 1 target test runs
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.

## S10 - StrykerJS gate scripts use the default mutate scope

- **Kind:** build
- **Goal:** a StrykerJS config with no `mutate` key still mutates changed production files under `src/` and `lib/`, instead of passing with `files: []`.
- **Depends on:** none
- **Tier:** junior - one pinned default in two identical files
- **Review:** required - test literal in product code
- **Scenarios:**
  - R130-16: Given `stryker.config.json` without a `mutate` key and `src/total.js` changed since `--since`, when either StrykerJS gate script finishes a run that kills every mutant, then it exits 0 and `files` is `["src/total.js"]`.
  - R130-17: Given the same config and only `src/total.test.js`, `src/__tests__/total.js`, and `scripts/build.js` changed, when the gate script runs, then it exits 0 with `files: []` and does not start Stryker.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s10.test.mjs`, `tests/home-repo-workflow/fixtures/p10-s10/`
- **Files:** edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:152 - the config.mutate read`
- **Decisions:**
  - Both files stay byte-identical.
  - When `mutate` is absent the patterns are `{src,lib}/**/*.{cjs,mjs,js,ts,jsx,tsx,html,vue,svelte}`, `!**/*.{spec,test,Spec,Test}.*`, and `!{src,lib}/**/__tests__/**`, which restate StrykerJS's default scope (from model knowledge; not checked against an installed StrykerJS).
  - A `mutate` key that is present, including `[]`, is used as written.
- **Do not:** edit `tests/home-repo-workflow/**`, `.github/**`, or any `SKILL.md`; import any package.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-16, R130-17; 2 target tests run
- **Stop and report if:** a file outside `Files` must change; same failure after 3 attempts.

## S11 - StrykerJS gate scripts pass only changed files to Stryker

- **Kind:** build
- **Goal:** a StrykerJS run is not stopped by comma-containing exclusion patterns, and the default scope covers every file type StrykerJS mutates by default.
- **Depends on:** none
- **Tier:** junior - two pinned changes in two identical files
- **Review:** required - test literal in product code
- **Scenarios:**
  - R130-18: Given `stryker.config.json` without a `mutate` key, `src/total.js` changed since `--since`, and a Stryker that splits the `--mutate` value on every comma and logs `Glob pattern "<p>" did not result in any files.` for each entry that does not start with `!` and matches no file, when either StrykerJS gate script finishes a run that kills every mutant, then it exits 0 and `cause` is null.
  - R130-19: Given the same Stryker, a config whose `mutate` is `["src/**/*.js", "!src/**/*.{gen,stub}.js"]`, and `src/total.js` and `src/total.gen.js` changed, when the gate script finishes a run that kills every mutant, then it exits 0 and `files` is `["src/total.js"]`.
  - R130-20: Given a config without a `mutate` key and only `src/a.mts` and `lib/b.cts` changed, when the gate script finishes a run that kills every mutant, then it exits 0 and `files` is `["lib/b.cts","src/a.mts"]`.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s11.test.mjs`, `tests/home-repo-workflow/fixtures/p10-s11/`
- **Files:** edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:19 - DEFAULT_MUTATE`, `:165 - the runStryker call that appends the exclusions`
- **Decisions:**
  - Both files stay byte-identical.
  - The `--mutate` value is `result.files` joined with `,`, with no `!` pattern. `result.files` is already filtered by the exclusions. StrykerJS 10.1.1 splits the value on every comma (`dist/src/stryker-cli.js`, `createSplitter(',')`).
  - `DEFAULT_MUTATE`'s include pattern becomes `{src,lib}/**/*.{cjs,mjs,js,ts,mts,cts,jsx,tsx,html,vue,svelte}`, matching the extensions of StrykerJS 10.1.1's default (`schema/stryker-schema.json`, `mutate.default`). Both exclusion patterns stay unchanged.
- **Do not:** edit `tests/home-repo-workflow/**`, `.github/**`, or any `SKILL.md`; import any package.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-18, R130-19, R130-20; 3 target tests run
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.

## S12 - StrykerJS gate scripts pass changed file paths as literal patterns

- **Kind:** build
- **Goal:** a changed file whose name holds glob characters or a comma is mutated like any other file.
- **Depends on:** none
- **Tier:** junior - one pinned expression in two identical files
- **Review:** required - test literal in product code
- **Scenarios:**
  - R130-21: Given a config whose `mutate` is `["src/**/*.js"]`, `src/routes/[slug].js` and `src/[...rest].js` changed since `--since`, and a Stryker that splits the `--mutate` value on every comma, resolves each entry as a glob, and logs `Glob pattern "<p>" did not result in any files.` for each entry that matches no file, when either StrykerJS gate script finishes a run that kills every mutant, then it exits 0, `cause` is null, and `files` is `["src/[...rest].js","src/routes/[slug].js"]`.
  - R130-22: Given the same Stryker and config, and `src/a,b.js` changed, when the gate script finishes a run that kills every mutant, then it exits 0, `cause` is null, and `files` is `["src/a,b.js"]`.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s12.test.mjs`, `tests/home-repo-workflow/fixtures/p10-s12/`
- **Files:** edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:81 - the --mutate argument`
- **Decisions:**
  - Both files stay byte-identical.
  - In the `--mutate` argument only, each path becomes `path.replace(/[*?[{(]/g, '[$&]').replaceAll(',', '?')`, in that order, then the paths are joined with `,`. `result.files` keeps the real paths.
  - Probed on StrykerJS 10.1.1: it matches entries with `minimatch` (`dist/src/config/file-matcher.js`). `[slug]` and `[...rest]` passed raw mutate nothing; the character-class form mutates them; backslash escapes mutate nothing on Windows; a comma cannot be escaped, and `?` in its place matches it.
- **Do not:** edit `tests/home-repo-workflow/**`, `.github/**`, or any `SKILL.md`; import any package.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-21, R130-22; 2 target tests run
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.

## S13 - Stryker gate scripts ignore the user's git rename and copy settings

- **Kind:** build
- **Goal:** a new in-scope file that git would report as a copy is mutated like any other new file, whatever `diff.renames` is set to.
- **Depends on:** none
- **Tier:** junior - one pinned git flag in three files
- **Review:** required - test literal in product code
- **Scenarios:**
  - R130-23: Given a git repo with `diff.renames` set to `copies`, a config whose `mutate` is `["src/**/*.js"]`, and, committed since `--since`, a modified `src/a.js` plus a new `src/b.js` copied from the old `src/a.js`, when either StrykerJS gate script finishes a run that kills every mutant, then it exits 0 and `files` is `["src/a.js","src/b.js"]`.
  - R130-24: Given a C# repo with `diff.renames` set to `copies` and, committed since `--since`, a modified `src/Calc.cs` plus a new `src/CalcCopy.cs` copied from the old `src/Calc.cs`, when the Stryker.NET gate script finishes a run that kills every mutant, then it exits 0 and `files` is `["src/Calc.cs","src/CalcCopy.cs"]`.
- **Acceptance tests:** `tests/home-repo-workflow/p10-s13.test.mjs`, `tests/home-repo-workflow/fixtures/p10-s13/`
- **Files:** edit `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs`; edit `language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs`; edit `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs`
- **Patterns:** `language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs:57 - the git diff call`; `language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs:108 - the same call`
- **Decisions:**
  - Each `git diff` call gains `--no-renames`; `--diff-filter=AMR` and every other argument stay.
  - The two StrykerJS files stay byte-identical.
  - Probed on the StrykerJS script with S12 applied: git reports `src/b.js` as `C100` and `files` is only `["src/a.js"]`. The Stryker.NET script has the same call; it was read, not probed.
- **Do not:** edit `tests/home-repo-workflow/**`, `.github/**`, or any `SKILL.md`; import any package.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R130-23, R130-24; 2 target tests run
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.
