# P16 - Shipped Claude Code preferences reach launched sessions

- **Outcome:** `launch claude` starts every Claude Code session with the shipped preferences, in any folder, and refuses to start when they would be replaced or are damaged.
- **Covers:** R180, R36 (`invalid-settings` only), R38 (`settings-argument` and `settings-invalid` only)
- **Invariants:**
  - The shipped settings file is `core/claude-settings.json`. The installed file is `.workflow-core/claude-settings.json` in the Home Repo and never holds a `hooks` key.
  - The Update Script and the Launch Script import only `node:` modules, use no network, and print one failure line `<update|launch> failed: <category>: <detail>` with exit code 1.
  - A launch writes no file in the Project Repo or the Home Repo.
  - No locked test pins the content of the shipped denied-tool list or skill override list: the list is data.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<ids>"`; exclude `--test-skip-pattern="<ids>"`
  - tag: test title starts with `[R180-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R180 combination with other Claude Code settings (a denied tool stays denied for the main session and subagents, shipped values win, entries from both sides apply): only a signed-in Claude Code session shows this. The spec's Constraints record the probe on Claude Code 2.1.353. `[R180-07]` proves that the Harness gets the installed file through `--settings`.
  - R180 equality with `.claude/settings.json` at commit `d92e55e`: it holds once, at delivery, and the list is data after that. S02 pins a byte-identical copy, and no locked test repeats it.
- **Planning sweeps:**
  - Locked tests: [R38-01] tests/home-repo-workflow/p03-s02.test.mjs - S01; [R38-02] tests/home-repo-workflow/p03-s02.test.mjs - S01; [R38-08] tests/home-repo-workflow/p03-s03.test.mjs - S01; [R38-10] tests/home-repo-workflow/p03-s03.test.mjs - S01; [R38-11] tests/home-repo-workflow/p03-s03.test.mjs - S01; [R38-12] tests/home-repo-workflow/p03-s03.test.mjs - S01; [R38-13] tests/home-repo-workflow/p03-s03.test.mjs - S01; [R39-02] tests/home-repo-workflow/p03-s03.test.mjs - S01; [R39-03] tests/home-repo-workflow/p03-s03.test.mjs - S01; [R39-04] tests/home-repo-workflow/p03-s03.test.mjs - S01; [R38-14] tests/home-repo-workflow/p03-s04.test.mjs - S01; [R38-15] tests/home-repo-workflow/p03-s04.test.mjs - S01; [R38-16] tests/home-repo-workflow/p03-s04.test.mjs - S01; [R38-17] tests/home-repo-workflow/p03-s04.test.mjs - S01; [R38-18] tests/home-repo-workflow/p03-s04.test.mjs - S01; [Q-offline] tests/home-repo-workflow/p03-s05.test.mjs - S01; [Q-seamless-relay] tests/home-repo-workflow/p03-s05.test.mjs - S01; [R42-01] tests/home-repo-workflow/p04-s01.test.mjs - S01; [R42-02] tests/home-repo-workflow/p04-s01.test.mjs - S01; [R45-04] tests/home-repo-workflow/p05-s03.test.mjs - S01; [R130-23] tests/home-repo-workflow/p10-s06.test.mjs - S01; [R132-01] tests/home-repo-workflow/p11-s01.test.mjs - S01
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: not applicable - no Card compares paths reported by Git
- **Card Check:** 3 Cards checked (S01, S02, S03); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace home-repo-workflow P16` R180-01 R180-02 R180-03 R180-04 R180-05 R36-21 R36-22 R180-06 R180-07 R180-08 R180-09 R180-10 R180-11 R180-12 R180-13
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: stryker-node-esm (node-esm)

## S01 - Launch suites carry the installed preferences

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the locked suites that start `launch claude` give their Home Repo an installed preferences file with its record, and `[R38-14]` expects the `--settings` argument.
- **Depends on:** none
- **Tier:** main - test-fix work is the diff approved at Phase Review
- **Restores:** R38-01, R38-02, R38-08, R38-10, R38-11, R38-12, R38-13, R39-02, R39-03, R39-04, R38-14, R38-15, R38-16, R38-17, R38-18, Q-offline, Q-seamless-relay, R42-01, R42-02, R45-04, R130-23, R132-01. R180 makes `launch claude` fail with `settings-invalid` in a Home Repo without an installed preferences file, and adds an argument that `[R38-14]` does not expect.
- **Acceptance tests:** `tests/home-repo-workflow/p03-s02.test.mjs`, `tests/home-repo-workflow/p03-s03.test.mjs`, `tests/home-repo-workflow/p03-s04.test.mjs`, `tests/home-repo-workflow/p03-s05.test.mjs`, `tests/home-repo-workflow/p04-s01.test.mjs`, `tests/home-repo-workflow/p05-s03.test.mjs`, `tests/home-repo-workflow/p10-s06.test.mjs`, `tests/home-repo-workflow/p11-s01.test.mjs`
- **Files:** none
- **Decisions:**
  - `p03-s02`, `p03-s03`, `p03-s04`, `p03-s05`, `p04-s01`: the Home Repo helper writes `.workflow-core/claude-settings.json`, and the manifest gets `claudeSettings` with the SHA-256 hex digest of that file's bytes.
  - `p03-s04` `[R38-14]`: the expected arguments after the plugin folder are `--settings`, the absolute path of the installed preferences file, `--continue`. `[R38-15]` keeps its copilot expectation unchanged.
  - `p05-s03`, `p10-s06`: the synthetic source also copies the `core` folder.
  - `p11-s01` `[R132-01]`: the synthetic source also holds `core/claude-settings.json`, so the count is `Files: 9 installed, 0 replaced, 0 removed`.
  - Titles stay. No other expectation changes.
- **Do not:** change any other test, title, or assertion
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R38-01|R38-02|R38-08|R38-10|R38-11|R38-12|R38-13|R39-02|R39-03|R39-04|R38-14|R38-15|R38-16|R38-17|R38-18|Q-offline|Q-seamless-relay|R42-01|R42-02|R45-04|R130-23|R132-01)\]" tests/home-repo-workflow/p03-s02.test.mjs tests/home-repo-workflow/p03-s03.test.mjs tests/home-repo-workflow/p03-s04.test.mjs tests/home-repo-workflow/p03-s05.test.mjs tests/home-repo-workflow/p04-s01.test.mjs tests/home-repo-workflow/p05-s03.test.mjs tests/home-repo-workflow/p10-s06.test.mjs tests/home-repo-workflow/p11-s01.test.mjs` exits 0
- **Stop and report if:** another locked test must change

## S02 - Update Script installs the shipped preferences

- **Kind:** build
- **Goal:** a run of the Update Script installs the shipped preferences without `hooks` in the Home Repo, records them, and rejects a malformed shipped settings file before any write.
- **Depends on:** S01
- **Tier:** junior - every name, shape, and check position is pinned, and the change follows the agent-file handling in the same script
- **Scenarios:**
  - R180-01: Given a source whose `core/claude-settings.json` holds three preferences and `hooks`, when the Update Script runs, then `.workflow-core/claude-settings.json` parses to the three preferences with no `hooks` key, the `Files:` line counts it as installed, and `git status --porcelain` in the Home Repo is empty.
  - R180-02: Given an installed Home Repo, when one preference value changes in the source and the Update Script runs again, then the version changes and `Files: 0 installed, 1 replaced, 0 removed` prints.
  - R180-03: Given a Home Repo with a committed `.claude/settings.json` and an ignored `.claude/settings.local.json`, when the Update Script runs, then both files are byte-identical; given a Home Repo with neither file, then neither exists after the run.
  - R180-04: Given the installed preferences file was edited by hand, when the Update Script runs again from the same source, then the file has its earlier bytes and `1 replaced` prints.
  - R180-05: Given the real `Personal.Workflow` source, when the Update Script runs, then the installed file equals `core/claude-settings.json` without `hooks`, and the source file has a `hooks` key and a non-empty `permissions.deny` list.
  - R36-21: Given `core/claude-settings.json` that is in turn not JSON, a JSON list, `null`, without `permissions`, with `"deny": "PowerShell"`, with `"deny": []`, and with `"deny": ["PowerShell", 1]`, when the Update Script runs, then each run prints only `update failed: invalid-settings: core/claude-settings.json`, exits 1, and leaves the Home Repo unchanged. (failure)
  - R36-22: Given a source with both an agent file without frontmatter and a malformed `core/claude-settings.json`, when the Update Script runs, then it fails with `invalid-agent`. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p16-s02.test.mjs`
- **Files:** create `core/claude-settings.json`; edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:190 - contentFor renders installed bytes that differ from the source`; `scripts/update-home.mjs:450 - validation loop that returns a category before any write`; `.claude/settings.json:1 - the file to copy`
- **Decisions:**
  - `core/claude-settings.json` is a byte-identical copy of `.claude/settings.json`, `hooks` included. `.claude/settings.json` stays unchanged.
  - Constants: `SETTINGS_SOURCE = 'core/claude-settings.json'`, `SETTINGS_HOME = '.workflow-core/claude-settings.json'`.
  - `planInstall` maps `SETTINGS_HOME` to `SETTINGS_SOURCE` only when the source file exists. A source without the file installs as before, with no notice and no failure.
  - `contentFor(SETTINGS_HOME, ...)` returns `JSON.stringify(<parsed object without hooks>, null, 2) + '\n'` as UTF-8 bytes and no notices. Key order is the source order.
  - The `invalid-settings` check runs directly after the `invalid-agent` loop and before the `third-party-import` check. It fails when `JSON.parse` throws, the value is not a plain object, or `permissions.deny` is not a non-empty array that holds only strings. The detail is `core/claude-settings.json`.
  - The completed manifest gets a top-level `claudeSettings` field: the lowercase SHA-256 hex digest of the installed bytes. It is written only when the file is in the install plan. The `incomplete` manifest does not hold the field.
  - The file counts, the exclude block, the mirror, and the version come from the existing install plan with no special case.
- **Do not:** edit `tests/home-repo-workflow/**`; edit `.claude/settings.json`, `home/launch.mjs`, or `README.md`; add an entry to `REQUIRED_SOURCE`; read `.claude/` in the source; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R180-01|R180-02|R180-03|R180-04|R180-05|R36-21|R36-22)\]" tests/home-repo-workflow/p16-s02.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts

## S03 - Launch Script applies the shipped preferences

- **Kind:** build
- **Goal:** `launch claude` passes the installed preferences to Claude Code, and stops with one line when a `--settings` argument would replace them or when the installed file is missing or changed.
- **Depends on:** S02
- **Tier:** junior - the argument order, the two checks, their position, and their exact lines are pinned
- **Scenarios:**
  - R180-06: Given a Project Repo with no `.claude/` folder and an installed Home Repo, when `launch claude` runs, then it prints only the four R38 lines, `.claude/` still does not exist, and `git status --porcelain` in both repositories is unchanged.
  - R180-07: Given the same folders, when `launch claude --continue` runs in the Project Repo and then in the Home Repo, then each time Claude Code gets `--settings` exactly once, before `--continue`, with the absolute path of a file whose content is the installed preferences.
  - R180-08: Given the installed file is missing, when `launch copilot` and `launch version` run, then both succeed, and Copilot CLI gets no `--settings`.
  - R180-09: Given `launch claude --settings my.json`, and then `launch claude --continue --settings=my.json`, when each runs, then it prints only `launch failed: settings-argument: --settings would replace the shipped preferences; use the direct command in README.md`, exits 1, and starts no Harness. (failure)
  - R180-10: Given `launch claude -- --settings`, and then `launch copilot --settings my.json`, when each runs, then the Harness starts and gets those arguments unchanged.
  - R180-11: Given the installed file is in turn edited by hand, and deleted, when `launch claude` runs, then it prints only `launch failed: settings-invalid: <absolute path>; rerun the Update Script`, exits 1, and starts no Harness; after an Update Script run, `launch claude` starts. (failure)
  - R180-12: Given a completed manifest with no record of the preferences file and an intact installed file, when `launch claude` runs, then it fails with `settings-invalid`. (failure)
  - R180-13: Given a deleted installed file, when `launch claude --settings my.json` runs, then `settings-argument` prints; when Claude Code is also not on `PATH`, then `harness-not-installed` prints; when the manifest is also incomplete, then `update-incomplete` prints. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p16-s03.test.mjs`
- **Files:** edit `home/launch.mjs`
- **Patterns:** `home/launch.mjs:24 - checkInstall reads the manifest and prints one failure line`; `home/launch.mjs:227 - the Harness arguments`
- **Decisions:**
  - `checkInstall()` also returns `claudeSettings`, the manifest field written by the Update Script: the lowercase SHA-256 hex digest of the bytes of `.workflow-core/claude-settings.json`. It is `undefined` when the manifest does not hold it, and that alone does not fail `checkInstall()`.
  - The installed path is `join(home, '.workflow-core', 'claude-settings.json')`, with native separators in the failure line.
  - Both checks run for `claude` only, after the `harness-not-installed` check and before `announce`, so no other line prints. `settings-argument` runs first.
  - `settings-argument`: an argument after `<harness>` and before the first `--` is exactly `--settings` or starts with `--settings=`. The comparison is case-sensitive.
  - `settings-invalid`: the file cannot be read, or its SHA-256 digest differs from `claudeSettings`, or `claudeSettings` is not a string.
  - Claude Code arguments, in order: `--add-dir <home> --plugin-dir <plugin> --settings <installed path>`, then the user's arguments. Copilot CLI arguments stay as they are.
  - The Launch Script passes the installed file itself. It makes no copy and prints no line about the preferences.
- **Do not:** edit `tests/home-repo-workflow/**`; edit `scripts/update-home.mjs` or `README.md`; read the Project Repo's `.claude/` folder; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R180-06|R180-07|R180-08|R180-09|R180-10|R180-11|R180-12|R180-13)\]" tests/home-repo-workflow/p16-s03.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts
