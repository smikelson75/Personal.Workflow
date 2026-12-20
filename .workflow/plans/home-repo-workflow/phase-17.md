# P17 - Workflow Core source lives in `core/`

- **Outcome:** the Update Script, `/addon-author`, and the copy layout take Workflow Core from `core/` only, and a copy-layout repository has one guard registration that works from any folder.
- **Covers:** R179 (`core/` holds the source and no name a Harness loads; removal of the old folders is P18), R35 (one registration), R36 (`core/` only, `incomplete-source`, first run after the move), R45 (Workflow source markers), R47 (copy steps, through the Tracked Doc refresh), R48, R131, and R162 (new paths only)
- **Invariants:**
  - `core/` is the source. `.github/`, `.claude/`, and `.codex/` stay in this repository, unchanged, until P18 deletes them, because the locked suites of `workflow-core`, `workflow-check`, and `skill-review` still read them.
  - No installed location changes. A runtime path in a skill, an agent, or a test that stands for a Project Repo or a Home Repo stays `.github/` or `.claude/`.
  - The guard script and its deny output stay unchanged.
  - Scripts import only `node:` modules and relative paths, and use no network.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<ids>"`; exclude `--test-skip-pattern="<ids>"`
  - tag: test title starts with `[R36-23]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R35 in a live session (the guard runs exactly once per tool call in each Harness, and Claude Code shows a hook error and lets the call through when the script is missing): only a signed-in Harness shows it. `[R35-20]` proves that one registration exists, and `[R35-21]` and `[R35-22]` prove what its command does in both shells. P18 probes both Harnesses (Q-one-guard-run).
  - R35 worktree failure (the main checkout's guard script runs): it follows from the value that Claude Code gives `CLAUDE_PROJECT_DIR`, which the spec's External Constraints record.
- **Planning sweeps:**
  - Locked tests: [R35-15] tests/home-repo-workflow/p01-s02.test.mjs - S02; [R35-16] tests/home-repo-workflow/p01-s02.test.mjs - S02; [R35-17] tests/home-repo-workflow/p01-s02.test.mjs - S02; [R45-05] tests/home-repo-workflow/p05-s03.test.mjs - S02; [R45-01] tests/home-repo-workflow/p05-s03.test.mjs - S02; [R45-03] tests/home-repo-workflow/p05-s03.test.mjs - S02; [R45-04] tests/home-repo-workflow/p05-s03.test.mjs - S02; [R45-06] tests/home-repo-workflow/p05-s03.test.mjs - S02; [R45-08] tests/home-repo-workflow/p05-s03.test.mjs - S02; [R45-09] tests/home-repo-workflow/p05-s03.test.mjs - S02; [R130-22] tests/home-repo-workflow/p10-s06.test.mjs - S02; [R130-23] tests/home-repo-workflow/p10-s06.test.mjs - S02; [R45-11] tests/home-repo-workflow/p10-s07.test.mjs - S02; [R45-12] tests/home-repo-workflow/p10-s07.test.mjs - S02; [R36-01] tests/home-repo-workflow/p02-s01.test.mjs - S02; [R36-02] tests/home-repo-workflow/p02-s01.test.mjs - S02; [R36-03] tests/home-repo-workflow/p02-s01.test.mjs - S02; [R36-04] tests/home-repo-workflow/p02-s01.test.mjs - S02; [R36-05] tests/home-repo-workflow/p02-s01.test.mjs - S02; [R36-06] tests/home-repo-workflow/p02-s01.test.mjs - S02; [R36-07] tests/home-repo-workflow/p02-s01.test.mjs - S02; [R36-08] tests/home-repo-workflow/p02-s01.test.mjs - S02; [R36-09] tests/home-repo-workflow/p02-s01.test.mjs - S02; [R36-14] tests/home-repo-workflow/p02-s02.test.mjs - S02; [R36-15] tests/home-repo-workflow/p02-s02.test.mjs - S02; [R36-16] tests/home-repo-workflow/p02-s02.test.mjs - S02; [R36-17] tests/home-repo-workflow/p02-s03.test.mjs - S02; [R36-18] tests/home-repo-workflow/p02-s03.test.mjs - S02; [R36-19] tests/home-repo-workflow/p02-s03.test.mjs - S02; [R36-20] tests/home-repo-workflow/p02-s03.test.mjs - S02; [R37-01] tests/home-repo-workflow/p02-s04.test.mjs - S02; [R37-02] tests/home-repo-workflow/p02-s04.test.mjs - S02; [R37-03] tests/home-repo-workflow/p02-s04.test.mjs - S02; [R37-04] tests/home-repo-workflow/p02-s04.test.mjs - S02; [R37-05] tests/home-repo-workflow/p02-s04.test.mjs - S02; [R37-06] tests/home-repo-workflow/p02-s04.test.mjs - S02; [R42-04] tests/home-repo-workflow/p04-s03.test.mjs - S02; [R49-01] tests/home-repo-workflow/p06-s02.test.mjs - S02; [R48-01] tests/home-repo-workflow/p06-s02.test.mjs - S02; [R48-02] tests/home-repo-workflow/p06-s02.test.mjs - S02; [R48-03] tests/home-repo-workflow/p06-s02.test.mjs - S02; [R48-04] tests/home-repo-workflow/p06-s02.test.mjs - S02; [R48-05] tests/home-repo-workflow/p06-s02.test.mjs - S02; [R48-06] tests/home-repo-workflow/p06-s02.test.mjs - S02; [R51-01] tests/home-repo-workflow/p06-s02.test.mjs - S02; [R51-02] tests/home-repo-workflow/p06-s02.test.mjs - S02; [R51-03] tests/home-repo-workflow/p06-s02.test.mjs - S02; [R48-07] tests/home-repo-workflow/p06-s03.test.mjs - S02; [R48-08] tests/home-repo-workflow/p06-s03.test.mjs - S02; [R48-09] tests/home-repo-workflow/p06-s03.test.mjs - S02; [R48-10] tests/home-repo-workflow/p06-s03.test.mjs - S02; [R50-01] tests/home-repo-workflow/p06-s04.test.mjs - S02; [R50-02] tests/home-repo-workflow/p06-s04.test.mjs - S02; [R50-03] tests/home-repo-workflow/p06-s04.test.mjs - S02; [R50-04] tests/home-repo-workflow/p06-s04.test.mjs - S02; [R50-05] tests/home-repo-workflow/p06-s04.test.mjs - S02; [R50-06] tests/home-repo-workflow/p06-s04.test.mjs - S02; [R50-07] tests/home-repo-workflow/p06-s04.test.mjs - S02; [R48-11] tests/home-repo-workflow/p06-s05.test.mjs - S02; [R48-12] tests/home-repo-workflow/p06-s05.test.mjs - S02; [R48-13] tests/home-repo-workflow/p06-s05.test.mjs - S02; [R48-14] tests/home-repo-workflow/p06-s05.test.mjs - S02; [R48-15] tests/home-repo-workflow/p06-s05.test.mjs - S02; [R45-13] tests/home-repo-workflow/p10-s07.test.mjs - S02; [R132-01] tests/home-repo-workflow/p11-s01.test.mjs - S02; [R132-02] tests/home-repo-workflow/p11-s01.test.mjs - S02; [R132-03] tests/home-repo-workflow/p11-s01.test.mjs - S02; [R132-04] tests/home-repo-workflow/p11-s02.test.mjs - S02; [R132-05] tests/home-repo-workflow/p11-s02.test.mjs - S02; [R132-06] tests/home-repo-workflow/p11-s02.test.mjs - S02; [R132-07] tests/home-repo-workflow/p11-s03.test.mjs - S02; [R132-08] tests/home-repo-workflow/p11-s03.test.mjs - S02; [R132-09] tests/home-repo-workflow/p11-s03.test.mjs - S02; [R131-09] tests/home-repo-workflow/p12-s02.test.mjs - S02; [R180-01] tests/home-repo-workflow/p16-s02.test.mjs - S02; [R180-02] tests/home-repo-workflow/p16-s02.test.mjs - S02; [R180-03] tests/home-repo-workflow/p16-s02.test.mjs - S02; [R180-04] tests/home-repo-workflow/p16-s02.test.mjs - S02; [R36-21] tests/home-repo-workflow/p16-s02.test.mjs - S02; [R36-22] tests/home-repo-workflow/p16-s02.test.mjs - S02; [R180-06] tests/home-repo-workflow/p16-s03.test.mjs - S02; [R180-07] tests/home-repo-workflow/p16-s03.test.mjs - S02; [R180-08] tests/home-repo-workflow/p16-s03.test.mjs - S02; [R180-09] tests/home-repo-workflow/p16-s03.test.mjs - S02; [R180-10] tests/home-repo-workflow/p16-s03.test.mjs - S02; [R180-11] tests/home-repo-workflow/p16-s03.test.mjs - S02; [R180-12] tests/home-repo-workflow/p16-s03.test.mjs - S02; [R180-13] tests/home-repo-workflow/p16-s03.test.mjs - S02
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: not applicable - no Card compares paths reported by Git
- **Card Check:** 4 Cards checked (S02, S03, S04, S05); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace home-repo-workflow P17` R179-01 R36-23 R36-24 R36-25 R35-20 R35-21 R35-22 R45-14 R45-15 R45-16
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: stryker-node-esm (node-esm)

## S01 - Copy the source into core/

- **Kind:** setup
- **Goal:** `core/` holds a byte-identical copy of every Workflow Core source file except the suites and `locked-tests.json`, so this plan's suites can load the shared test support from `core/`.
- **Depends on:** none
- **Tier:** senior - setup Card; the work is a file copy with a fixed list
- **Files:** create `core/agents/`; create `core/skills/`; create `core/hooks/scripts/guard-locked-tests.mjs`; create `core/user-interaction.md`; create `core/tools/`
- **Patterns:** `.github/tools/workflow-core/support/harness.mjs:7 - repoRoot is found by folder depth, which is the same under core/`
- **Decisions:**
  - Copy with shell commands (`cp -r`). Do not open, retype, or reformat a file.
  - Whole folders: `.github/agents` to `core/agents`, `.github/skills` to `core/skills`, `.github/tools/skill-review` to `core/tools/skill-review`.
  - One file each: `.github/hooks/scripts/guard-locked-tests.mjs` to `core/hooks/scripts/`, `.github/user-interaction.md` to `core/`.
  - `.github/tools/workflow-check`: copy `README.md`, `bin`, `scripts`, and `src`. `.github/tools/workflow-core`: copy `scripts` and `support`.
  - Not copied: `.github/hooks/locked-tests.json`, `.github/tools/workflow-check/tests`, `.github/tools/workflow-core/tests`, `.claude/`, `.codex/`.
  - The copy has 169 files. `core/claude-settings.json` already exists and stays unchanged, so `core/` then holds 170 files.
  - Review: these files are unchanged code. A Review Lens does not read them as new code. For every path under `core/` it reads only `git diff --no-index .github core`, where the files that exist only under `.github/` are the ones this Card does not copy.
- **Do not:** edit `tests/home-repo-workflow/**`; edit, move, or delete a file under `.github/`, `.claude/`, or `.codex/`; edit `core/claude-settings.json`; change a copied file
- **Done when:** `git diff --no-index --exit-code .github/agents core/agents` and `git diff --no-index --exit-code .github/skills core/skills` and `git diff --no-index --exit-code .github/hooks/scripts core/hooks/scripts` and `git diff --no-index --exit-code .github/user-interaction.md core/user-interaction.md` and `git diff --no-index --exit-code .github/tools/skill-review core/tools/skill-review` and `git diff --no-index --exit-code .github/tools/workflow-check/README.md core/tools/workflow-check/README.md` and `git diff --no-index --exit-code .github/tools/workflow-check/bin core/tools/workflow-check/bin` and `git diff --no-index --exit-code .github/tools/workflow-check/scripts core/tools/workflow-check/scripts` and `git diff --no-index --exit-code .github/tools/workflow-check/src core/tools/workflow-check/src` and `git diff --no-index --exit-code .github/tools/workflow-core/scripts core/tools/workflow-core/scripts` and `git diff --no-index --exit-code .github/tools/workflow-core/support core/tools/workflow-core/support` and `node --test --test-reporter=tap tests/home-repo-workflow/p05-s03.test.mjs tests/home-repo-workflow/p10-s06.test.mjs tests/home-repo-workflow/p16-s02.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts

## S02 - This plan's suites name the source as core/

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** every locked suite of this plan reads Workflow Core source from `core/`, every synthetic source is complete under the new rules, and the check of the removed `locked-tests.json` is gone.
- **Depends on:** S01
- **Tier:** main - test-fix work is the diff approved at Phase Review
- **Restores:** R35-15, R35-17, R45-05, R45-01, R45-03, R45-04, R45-06, R45-08, R45-09, R130-22, R130-23, R45-11, R45-12, R36-01, R36-02, R36-03, R36-04, R36-05, R36-06, R36-07, R36-08, R36-09, R36-14, R36-15, R36-16, R36-17, R36-18, R36-19, R36-20, R37-01, R37-02, R37-03, R37-04, R37-05, R37-06, R42-04, R49-01, R48-01, R48-02, R48-03, R48-04, R48-05, R48-06, R51-01, R51-02, R51-03, R48-07, R48-08, R48-09, R48-10, R50-01, R50-02, R50-03, R50-04, R50-05, R50-06, R50-07, R48-11, R48-12, R48-13, R48-14, R48-15, R45-13, R132-01, R132-02, R132-03, R132-04, R132-05, R132-06, R132-07, R132-08, R132-09, R131-09, R180-01, R180-02, R180-03, R180-04, R36-21, R36-22, R180-06, R180-07, R180-08, R180-09, R180-10, R180-11, R180-12, R180-13. R36 reads Workflow Core only from `core/` and requires `core/user-interaction.md` and `core/claude-settings.json`; R35 and R45 change the registration and the source markers.
- **Acceptance tests:** `tests/home-repo-workflow/p01-s01.test.mjs`, `tests/home-repo-workflow/p01-s02.test.mjs`, `tests/home-repo-workflow/p01-s03.test.mjs`, `tests/home-repo-workflow/p02-s01.test.mjs`, `tests/home-repo-workflow/p02-s02.test.mjs`, `tests/home-repo-workflow/p02-s03.test.mjs`, `tests/home-repo-workflow/p02-s04.test.mjs`, `tests/home-repo-workflow/p03-s01.test.mjs`, `tests/home-repo-workflow/p03-s02.test.mjs`, `tests/home-repo-workflow/p03-s03.test.mjs`, `tests/home-repo-workflow/p03-s04.test.mjs`, `tests/home-repo-workflow/p03-s05.test.mjs`, `tests/home-repo-workflow/p04-s01.test.mjs`, `tests/home-repo-workflow/p04-s02.test.mjs`, `tests/home-repo-workflow/p04-s03.test.mjs`, `tests/home-repo-workflow/p04-s04.test.mjs`, `tests/home-repo-workflow/p05-s01.test.mjs`, `tests/home-repo-workflow/p05-s02.test.mjs`, `tests/home-repo-workflow/p05-s03.test.mjs`, `tests/home-repo-workflow/p05-s04.test.mjs`, `tests/home-repo-workflow/p05-s05.test.mjs`, `tests/home-repo-workflow/p06-s02.test.mjs`, `tests/home-repo-workflow/p06-s03.test.mjs`, `tests/home-repo-workflow/p06-s04.test.mjs`, `tests/home-repo-workflow/p06-s05.test.mjs`, `tests/home-repo-workflow/p06-s07.test.mjs`, `tests/home-repo-workflow/p10-s03.test.mjs`, `tests/home-repo-workflow/p10-s04.test.mjs`, `tests/home-repo-workflow/p10-s05.test.mjs`, `tests/home-repo-workflow/p10-s06.test.mjs`, `tests/home-repo-workflow/p10-s07.test.mjs`, `tests/home-repo-workflow/p11-s01.test.mjs`, `tests/home-repo-workflow/p11-s02.test.mjs`, `tests/home-repo-workflow/p11-s03.test.mjs`, `tests/home-repo-workflow/p12-s01.test.mjs`, `tests/home-repo-workflow/p12-s02.test.mjs`, `tests/home-repo-workflow/p12-s04.test.mjs`, `tests/home-repo-workflow/p12-s05.test.mjs`, `tests/home-repo-workflow/p12-s06.test.mjs`, `tests/home-repo-workflow/p12-s07.test.mjs`, `tests/home-repo-workflow/p12-s09.test.mjs`, `tests/home-repo-workflow/p12-s10.test.mjs`, `tests/home-repo-workflow/p12-s11.test.mjs`, `tests/home-repo-workflow/p12-s12.test.mjs`, `tests/home-repo-workflow/p13-s01.test.mjs`, `tests/home-repo-workflow/p13-s02.test.mjs`, `tests/home-repo-workflow/p14-s02.test.mjs`, `tests/home-repo-workflow/p14-s03.test.mjs`, `tests/home-repo-workflow/p14-s04.test.mjs`, `tests/home-repo-workflow/p16-s02.test.mjs`, `tests/home-repo-workflow/p16-s03.test.mjs`
- **Files:** none
- **Decisions:**
  - A source path that starts with `.github/` starts with `core/`, in paths, in titles, and in the expected `invalid-agent`, `incomplete-source`, and `third-party-import` lines. A source folder list that held `.github` and `core` holds `core` once.
  - A runtime path stays: the Home Repo's `.github/agents/`, a copy-layout repository's `.github/skills/`, the `Core paths:` mapping, and the command text inside skills.
  - The synthetic sources of `p02-s01` to `p02-s04`, `p06-s02` to `p06-s05`, `p11-s02`, and `p11-s03` also hold a valid `core/claude-settings.json`. The install lists of `p02-s01`, `p02-s02`, and `p02-s04` hold `.workflow-core/claude-settings.json`, and `Files: 8 installed` becomes `Files: 9 installed`.
  - `[R35-16]` is removed, because it reads only `locked-tests.json` (workflow-core R184 names it). `[R35-15]` reads `core/claude-settings.json`.
  - `[R35-17]` keeps its title and its expected deny. It runs the registered command with `CLAUDE_PROJECT_DIR` set to a temp folder that holds the guard at its copy-layout path.
  - No other title or expected value changes.
- **Do not:** change any other test, title, or assertion
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R35-15|R35-17|R45-05|R45-01|R45-03|R45-04|R45-06|R45-08|R45-09|R130-22|R130-23|R45-11|R45-12|R36-01|R36-02|R36-03|R36-04|R36-05|R36-06|R36-07|R36-08|R36-09|R36-14|R36-15|R36-16|R36-17|R36-18|R36-19|R36-20|R37-01|R37-02|R37-03|R37-04|R37-05|R37-06|R42-04|R49-01|R48-01|R48-02|R48-03|R48-04|R48-05|R48-06|R51-01|R51-02|R51-03|R48-07|R48-08|R48-09|R48-10|R50-01|R50-02|R50-03|R50-04|R50-05|R50-06|R50-07|R48-11|R48-12|R48-13|R48-14|R48-15|R45-13|R132-01|R132-02|R132-03|R132-04|R132-05|R132-06|R132-07|R132-08|R132-09|R131-09|R180-01|R180-02|R180-03|R180-04|R36-21|R36-22|R180-06|R180-07|R180-08|R180-09|R180-10|R180-11|R180-12|R180-13)\]" tests/home-repo-workflow/p01-s01.test.mjs tests/home-repo-workflow/p01-s02.test.mjs tests/home-repo-workflow/p01-s03.test.mjs tests/home-repo-workflow/p02-s01.test.mjs tests/home-repo-workflow/p02-s02.test.mjs tests/home-repo-workflow/p02-s03.test.mjs tests/home-repo-workflow/p02-s04.test.mjs tests/home-repo-workflow/p03-s01.test.mjs tests/home-repo-workflow/p03-s02.test.mjs tests/home-repo-workflow/p03-s03.test.mjs tests/home-repo-workflow/p03-s04.test.mjs tests/home-repo-workflow/p03-s05.test.mjs tests/home-repo-workflow/p04-s01.test.mjs tests/home-repo-workflow/p04-s02.test.mjs tests/home-repo-workflow/p04-s03.test.mjs tests/home-repo-workflow/p04-s04.test.mjs tests/home-repo-workflow/p05-s01.test.mjs tests/home-repo-workflow/p05-s02.test.mjs tests/home-repo-workflow/p05-s03.test.mjs tests/home-repo-workflow/p05-s04.test.mjs tests/home-repo-workflow/p05-s05.test.mjs tests/home-repo-workflow/p06-s02.test.mjs tests/home-repo-workflow/p06-s03.test.mjs tests/home-repo-workflow/p06-s04.test.mjs tests/home-repo-workflow/p06-s05.test.mjs tests/home-repo-workflow/p06-s07.test.mjs tests/home-repo-workflow/p10-s03.test.mjs tests/home-repo-workflow/p10-s04.test.mjs tests/home-repo-workflow/p10-s05.test.mjs tests/home-repo-workflow/p10-s06.test.mjs tests/home-repo-workflow/p10-s07.test.mjs tests/home-repo-workflow/p11-s01.test.mjs tests/home-repo-workflow/p11-s02.test.mjs tests/home-repo-workflow/p11-s03.test.mjs tests/home-repo-workflow/p12-s01.test.mjs tests/home-repo-workflow/p12-s02.test.mjs tests/home-repo-workflow/p12-s04.test.mjs tests/home-repo-workflow/p12-s05.test.mjs tests/home-repo-workflow/p12-s06.test.mjs tests/home-repo-workflow/p12-s07.test.mjs tests/home-repo-workflow/p12-s09.test.mjs tests/home-repo-workflow/p12-s10.test.mjs tests/home-repo-workflow/p12-s11.test.mjs tests/home-repo-workflow/p12-s12.test.mjs tests/home-repo-workflow/p13-s01.test.mjs tests/home-repo-workflow/p13-s02.test.mjs tests/home-repo-workflow/p14-s02.test.mjs tests/home-repo-workflow/p14-s03.test.mjs tests/home-repo-workflow/p14-s04.test.mjs tests/home-repo-workflow/p16-s02.test.mjs tests/home-repo-workflow/p16-s03.test.mjs` exits 0
- **Stop and report if:** another locked test must change

## S03 - Update Script installs Workflow Core only from core/

- **Kind:** build
- **Goal:** a run of the Update Script installs Workflow Core from `core/` at the same Home Repo paths as before, never reads the old folders, and names the first missing part of an incomplete source.
- **Depends on:** S01, S02
- **Tier:** junior - every path, the check order, and the output lines are pinned in one script
- **Scenarios:**
  - R179-01: Given the real `Personal.Workflow` source, when its tracked files are listed, then `core/` holds `agents/`, `hooks/`, `skills/`, `tools/`, `user-interaction.md`, and `claude-settings.json`, and `scripts/update-home.mjs` run from a copy that holds only `core/`, `language-addons/`, `home/`, and `scripts/` succeeds; at any depth `core/` holds no folder named `.github`, `.claude`, `.codex`, or `.agents` and no file named `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, `copilot-instructions.md`, or `.mcp.json`, and the same check names `core/skills/pull-work/CLAUDE.md` when that path is added to the list.
  - R36-23: Given a complete source, and the same source that also holds `.github/skills/old/SKILL.md`, `.github/hooks/locked-tests.json`, `.claude/skills/old/SKILL.md`, and `.codex/hooks.json`, when each is installed into its own Home Repo, then both print the same new version and the same `Files:` line, and no installed path contains `old` or `locked-tests.json`.
  - R36-24: Given a source that lacks in turn `core/skills`, `core/agents`, `core/hooks`, `core/tools`, `core/user-interaction.md`, `core/claude-settings.json`, and `language-addons`, when the Update Script runs, then each run prints only `update failed: incomplete-source: <that path>`, exits 1, and leaves the Home Repo unchanged; a source that lacks both `core/agents` and `core/tools` names `core/agents`; a source that holds Workflow Core only under `.github/` names `core/skills`. (failure)
  - R36-25: Given a Home Repo with a committed `AGENTS.md` whose last install recorded `.workflow-core/hooks/locked-tests.json` and no `.workflow-core/claude-settings.json`, when the Update Script runs from a source with `core/`, then `locked-tests.json` is deleted, `Files: 1 installed, 0 replaced, 1 removed` prints, `.claude/skills/demo/SKILL.md` is present, the version changes, `AGENTS.md` is byte-identical, and `git status --porcelain` is empty.
- **Acceptance tests:** `tests/home-repo-workflow/p17-s03.test.mjs`
- **Files:** edit `scripts/update-home.mjs`; edit `tests/unit/glossary-model.test.mjs`
- **Patterns:** `scripts/update-home.mjs:11 - REQUIRED_SOURCE`; `scripts/update-home.mjs:166 - the install map`; `scripts/update-home.mjs:468 - the incomplete-source loop`
- **Decisions:**
  - `REQUIRED_SOURCE` is, in this order: `core/skills`, `core/agents`, `core/hooks`, `core/tools`, `core/user-interaction.md`, `core/claude-settings.json`, `language-addons`.
  - Install map: `core/skills` to `.claude/skills`; each `core/agents/<name>.agent.md` to `.claude/agents/` and to `.github/agents/`; `core/hooks` to `.workflow-core/hooks`; `core/tools` to `.workflow-core/tools`; `core/user-interaction.md` to `.workflow-core/user-interaction.md`. The settings, `language-addons`, and `home` entries stay.
  - The two `existsSync` conditions on `user-interaction.md` and the settings file in `planInstall`, and the one before the `invalid-settings` check, are removed, because `REQUIRED_SOURCE` covers both files.
  - Every other `.github/agents` source reference in the script (the agent walk, `agentName`, `contentFor`) names `core/agents`. After the change, the script's only `.github/` text is the installed path `.github/agents/`.
  - The check order, the version algorithm, the manifest, and the exclude block stay.
  - `tests/unit/glossary-model.test.mjs` imports `../../core/tools/workflow-check/src/glossary-model.mjs`, and nothing else in that file changes. The other unit suites keep their `.github/` imports until `workflow-core` plans R184.
  - After this Card, `tests/home-repo-workflow/*.test.mjs` fails only in the tests of `p17-s04` and `p17-s05`, in `[R42-04]`, which S04 restores, and in `[R45-01]`, `[R45-03]`, `[R45-04]`, `[R45-06]`, `[R45-08]`, `[R45-09]`, `[R45-11]`, `[R45-12]`, and `[R45-13]`, which S05 restores.
- **Do not:** edit `tests/home-repo-workflow/**`; edit a file under `core/`, `.github/`, `.claude/`, or `.codex/`; add a fallback to `.github/`; edit `README.md`; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R179-01|R36-23|R36-24|R36-25)\]" tests/home-repo-workflow/p17-s03.test.mjs` and `node --test --test-reporter=tap tests/unit/glossary-model.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts

## S04 - One copy-layout guard registration that survives a cd

- **Kind:** build
- **Goal:** the shipped settings file holds the only guard registration, and its command finds the guard from any working folder in both shells.
- **Depends on:** S03
- **Tier:** junior - the command text and the three text edits are pinned
- **Scenarios:**
  - R35-20: Given the real source, when `core/claude-settings.json` is read and the Update Script runs, then `hooks.PreToolUse` holds exactly one command hook in an entry with no `matcher`, its command contains `process.env.CLAUDE_PROJECT_DIR` and not `${CLAUDE_PROJECT_DIR}`, and no file named `locked-tests.json` exists under `core/` or in the Home Repo.
  - R35-21: Given a copy-layout repository made from `core/` by the R35 file list, with plan `calc` that locks `tests/acceptance/add.test.mjs`, when the command registered in its `.claude/settings.json` runs in `sh` and in `pwsh` from `src/app` with `CLAUDE_PROJECT_DIR` set to the repository root, then an edit of the locked file is denied in both output formats and the file is byte-identical, and an edit of `src/add.mjs` prints `{}`; with `CLAUDE_PROJECT_DIR` unset and the repository root as working folder, the locked edit is denied too.
  - R35-22: Given the same repository, when its guard script is missing and the command runs from `src/app` in `sh` and in `pwsh`, then each run exits with a non-zero code and prints nothing on standard output; when the script is restored, the locked edit is denied again. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p17-s04.test.mjs`
- **Files:** edit `core/claude-settings.json`; edit `core/skills/work-planner/references/PLAN-FORMAT.md`; edit `core/skills/work-planner/README.md`; edit `core/skills/pull-work/README.md`
- **Patterns:** `core/claude-settings.json:1 - the settings file; only the hook command changes`; `.github/hooks/scripts/guard-locked-tests.mjs:12 - the guard prints {} to allow, and exits 0`
- **Decisions:**
  - The `command` value is this text, JSON-escaped in the file: `node -e "import(require('node:url').pathToFileURL(require('node:path').resolve(process.env.CLAUDE_PROJECT_DIR||'.','.github/hooks/scripts/guard-locked-tests.mjs')))"`
  - The entry keeps `"type": "command"` and `"timeout": 10` and has no `matcher`. No other key in the file changes.
  - The command has no fallback output. A missing script makes it exit with code 1.
  - `PLAN-FORMAT.md`, the `Oracle` line bullet: `.github/hooks/locked-tests.json` becomes `.github/hooks/scripts/guard-locked-tests.mjs`.
  - Both `README.md` files: the link to `../../hooks/locked-tests.json` becomes a link to `../../hooks/scripts/guard-locked-tests.mjs` with that file name as its text. The sentence in `core/skills/pull-work/README.md` about a missing `node` then says: without `node`, Copilot CLI denies every tool call, and Claude Code shows a hook error and lets the call through.
- **Do not:** edit `tests/home-repo-workflow/**`; edit `core/hooks/scripts/guard-locked-tests.mjs`, `scripts/update-home.mjs`, `home/launch.mjs`, or the root `README.md`; edit a file under `.github/`, `.claude/`, or `.codex/`; add a `matcher` or a second registration
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R35-20|R35-21|R35-22)\]" tests/home-repo-workflow/p17-s04.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts

## S05 - /addon-author recognizes the core/ layout

- **Kind:** build
- **Goal:** `/addon-author` runs only at a root that holds `core/skills/pull-work/SKILL.md` and `language-addons/README.md`, and its skill text says so.
- **Depends on:** S03
- **Tier:** junior - one constant and one paragraph change
- **Scenarios:**
  - R45-14: Given in turn a Project Repo with its own `core/index.ts` and no `language-addons/`, a Project Repo with `core/skills/pull-work/SKILL.md` and no `language-addons/`, and a checkout from before the move that holds `.github/skills/pull-work/SKILL.md` and `language-addons/README.md` but no `core/`, when the scaffold helper runs at its root with `--id sql-schema` and one role, then each run prints only the `addon-author failed: not-a-workflow-source: ...` line, exits 1, and changes no file. (failure)
  - R45-15: Given a source that holds `core/skills/pull-work/SKILL.md` and `language-addons/README.md` and no `.github/`, when the helper runs with `--id sql-schema` and one code-style role, then it exits 0, writes only under `language-addons/sql-schema/` and in `language-addons/README.md`, and adds a `sql-schema` row.
  - R45-16: Given `core/skills/addon-author/SKILL.md`, when its `## Where It Runs` section is read, then it names `core/skills/pull-work/SKILL.md` and `language-addons/README.md` in code spans and names no `.github/` path.
- **Acceptance tests:** `tests/home-repo-workflow/p17-s05.test.mjs`
- **Files:** edit `core/skills/addon-author/scripts/scaffold.mjs`; edit `core/skills/addon-author/SKILL.md`
- **Patterns:** `.github/skills/addon-author/scripts/scaffold.mjs:13 - SOURCE_MARKERS`; `.github/skills/addon-author/SKILL.md:22 - the Where It Runs section`
- **Decisions:**
  - `SOURCE_MARKERS` is `['core/skills/pull-work/SKILL.md', 'language-addons/README.md']`. The failure line and the exit code stay.
  - `## Where It Runs` reads: Run it in a Workflow source: the repository whose root holds both `core/skills/pull-work/SKILL.md` and `language-addons/README.md`. Run every command from that root. Do not run it in a Home Repo or a Project Repo, also not in one that has its own `core/` folder.
  - The `Core paths:` line, the helper command `node .github/skills/addon-author/scripts/scaffold.mjs`, and every other section stay. They name runtime paths.
- **Do not:** edit `tests/home-repo-workflow/**`; edit `language-addons/**`; edit a file under `.github/`, `.claude/`, or `.codex/`; accept a source by its `.github/` folder
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R45-14|R45-15|R45-16)\]" tests/home-repo-workflow/p17-s05.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts

## S06 - Kill P17 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `70a48976c5a0390b226c3def0a4a10b250cf5a7b`
- **Targets:**
  - `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration` - `core/tools/workflow-check/src/glossary-model.mjs:16` ArrayDeclaration -> `["Stryker was here"]`
  - `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration` - `core/tools/workflow-check/src/glossary-model.mjs:15` ArrayDeclaration -> `["Stryker was here"]`
  - `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator` - `core/tools/workflow-check/src/glossary-model.mjs:17` EqualityOperator -> `i <= doc.lines.length`
  - `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression` - `core/tools/workflow-check/src/glossary-model.mjs:39` ConditionalExpression -> `false`
  - `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator` - `core/tools/workflow-check/src/glossary-model.mjs:39` UnaryOperator -> `+1`
  - `core/tools/workflow-check/src/glossary-model.mjs:41:Regex` - `core/tools/workflow-check/src/glossary-model.mjs:41` Regex -> `/(?:\. )(?=(?:Avoid|States|Code): )/`
- **No coverage:**
  - `core/tools/workflow-check/src/glossary-model.mjs` - 1 no-coverage mutants on lines 39
- **Critique:** none
- **Confirmed equivalents:** none
- **Claims:**
  - `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration` - a string element has no .text, so the glossary filters always drop it
  - `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration` - a string element has no .text, so the glossary filters always drop it
  - `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator` - the extra element has text undefined, which fails the TERM and RETIRED filters
  - `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression` - a term line that passed TERM always contains the marker at index 2, so at === -1 never holds
  - `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator` - at is always 2 for a well-formed term, so at === 1 and at === -1 are both false
  - `core/tools/workflow-check/src/glossary-model.mjs:41:Regex` - JS split skips an empty match at index 0, so the ^ alternative never splits
- **Waiver drafts:**
  - `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"ArrayDeclaration","source":"  const lines = [];","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration`
  - `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"ArrayDeclaration","source":"  if (start === -1) return { heading: 1, lines: [] };","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration`
  - `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"EqualityOperator","source":"  for (let i = start + 1; i < doc.lines.length && !/^## /.test(doc.lines[i]); i++) {","diff":"i <= doc.lines.length","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator`
  - `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"ConditionalExpression","source":"  const rest = at === -1 ? '' : text.slice(at + marker.length);","diff":"false","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression`
  - `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"UnaryOperator","source":"  const rest = at === -1 ? '' : text.slice(at + marker.length);","diff":"+1","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator`
  - `core/tools/workflow-check/src/glossary-model.mjs:41:Regex` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"Regex","source":"    .split(/(?:^|\\. )(?=(?:Avoid|States|Code): )/)","diff":"/(?:\\. )(?=(?:Avoid|States|Code): )/","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:41:Regex`
- **Files:** edit `tests/unit/glossary-model.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `tests/home-repo-workflow`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/glossary-model.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration`, `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration`, `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator`, `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator`, `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression`, `core/tools/workflow-check/src/glossary-model.mjs:41:Regex`
- **Rerun no coverage:**
  - `core/tools/workflow-check/src/glossary-model.mjs` - 1 no-coverage mutants on lines 39
- **Rerun summary:** Mutation: stryker-node-esm - 1 files, 135 killed, 6 survived, 1 no coverage, score 95.1%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 1 failed - survivors remain: core/tools/workflow-check/src/glossary-model.mjs - 1 no-coverage mutants on lines 39

## S07 - Kill P17 mutation survivors, round 2

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 2 of 3
- **Round base:** `9ae5821f8dfbebe8e020590756b67d838216fd61`
- **Targets:**
  - `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration` - `core/tools/workflow-check/src/glossary-model.mjs:15` ArrayDeclaration -> `["Stryker was here"]`
  - `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration` - `core/tools/workflow-check/src/glossary-model.mjs:16` ArrayDeclaration -> `["Stryker was here"]`
  - `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator` - `core/tools/workflow-check/src/glossary-model.mjs:17` EqualityOperator -> `i <= doc.lines.length`
  - `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator` - `core/tools/workflow-check/src/glossary-model.mjs:39` UnaryOperator -> `+1`
  - `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression` - `core/tools/workflow-check/src/glossary-model.mjs:39` ConditionalExpression -> `false`
  - `core/tools/workflow-check/src/glossary-model.mjs:41:Regex` - `core/tools/workflow-check/src/glossary-model.mjs:41` Regex -> `/(?:\. )(?=(?:Avoid|States|Code): )/`
- **No coverage:**
  - `core/tools/workflow-check/src/glossary-model.mjs` - 1 no-coverage mutants on lines 39
- **Critique:** none
- **Confirmed equivalents:** none
- **Files:** edit `tests/unit/glossary-model.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `tests/home-repo-workflow`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/glossary-model.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Outcome:** round 2 failed - the no-coverage mutant on line 39 is in dead code: definition runs only on lines that match TERM, so the marker is always at index 2 and the '' branch is unreachable; removing it needs an edit of core/tools/workflow-check/src/glossary-model.mjs, outside Files

## S08 - Kill P17 mutation survivors, round 3

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 3 of 3
- **Round base:** `e45129fa365cb55663f13e082f065aa4b71eac99`
- **Targets:**
  - `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration` - `core/tools/workflow-check/src/glossary-model.mjs:15` ArrayDeclaration -> `["Stryker was here"]`
  - `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration` - `core/tools/workflow-check/src/glossary-model.mjs:16` ArrayDeclaration -> `["Stryker was here"]`
  - `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator` - `core/tools/workflow-check/src/glossary-model.mjs:17` EqualityOperator -> `i <= doc.lines.length`
  - `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator` - `core/tools/workflow-check/src/glossary-model.mjs:39` UnaryOperator -> `+1`
  - `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression` - `core/tools/workflow-check/src/glossary-model.mjs:39` ConditionalExpression -> `false`
  - `core/tools/workflow-check/src/glossary-model.mjs:41:Regex` - `core/tools/workflow-check/src/glossary-model.mjs:41` Regex -> `/(?:\. )(?=(?:Avoid|States|Code): )/`
- **No coverage:**
  - `core/tools/workflow-check/src/glossary-model.mjs` - 1 no-coverage mutants on lines 39
- **Critique:** none
- **Confirmed equivalents:** none
- **Claims:**
  - `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration` - the injected string has no text, so TERM and RETIRED tested against undefined reject it
  - `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration` - the injected string has no text, so TERM and RETIRED tested against undefined reject it
  - `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator` - the extra iteration yields text undefined, which the TERM and RETIRED filters reject
  - `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator` - the marker is always at index 2 for any line that passed TERM, so at is never 1 or -1
  - `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression` - at === -1 is never true for lines that passed TERM, so forcing false changes nothing
  - `core/tools/workflow-check/src/glossary-model.mjs:41:Regex` - a zero-width ^ match at index 0 never splits in String.split, so dropping it gives identical results
- **Waiver drafts:**
  - `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"ArrayDeclaration","source":"  if (start === -1) return { heading: 1, lines: [] };","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration`
  - `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"ArrayDeclaration","source":"  const lines = [];","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration`
  - `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"EqualityOperator","source":"  for (let i = start + 1; i < doc.lines.length && !/^## /.test(doc.lines[i]); i++) {","diff":"i <= doc.lines.length","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator`
  - `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"UnaryOperator","source":"  const rest = at === -1 ? '' : text.slice(at + marker.length);","diff":"+1","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator`
  - `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"ConditionalExpression","source":"  const rest = at === -1 ? '' : text.slice(at + marker.length);","diff":"false","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression`
  - `core/tools/workflow-check/src/glossary-model.mjs:41:Regex` - `{"file":"core/tools/workflow-check/src/glossary-model.mjs","mutator":"Regex","source":"    .split(/(?:^|\\. )(?=(?:Avoid|States|Code): )/)","diff":"/(?:\\. )(?=(?:Avoid|States|Code): )/","occurrences":[1]}` - 1 survivors: `core/tools/workflow-check/src/glossary-model.mjs:41:Regex`
- **Files:** edit `tests/unit/glossary-model.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `tests/home-repo-workflow`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/glossary-model.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration`, `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration`, `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator`, `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator`, `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression`, `core/tools/workflow-check/src/glossary-model.mjs:41:Regex`
- **Rerun no coverage:**
  - `core/tools/workflow-check/src/glossary-model.mjs` - 1 no-coverage mutants on lines 39
- **Rerun summary:** Mutation: stryker-node-esm - 1 files, 135 killed, 6 survived, 1 no coverage, score 95.1%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 3 failed - survivors remain: core/tools/workflow-check/src/glossary-model.mjs - 1 no-coverage mutants on lines 39
- **Diagnosis:** remaining survivors: `core/tools/workflow-check/src/glossary-model.mjs:15:ArrayDeclaration`, `core/tools/workflow-check/src/glossary-model.mjs:16:ArrayDeclaration`, `core/tools/workflow-check/src/glossary-model.mjs:17:EqualityOperator`, `core/tools/workflow-check/src/glossary-model.mjs:39:UnaryOperator`, `core/tools/workflow-check/src/glossary-model.mjs:39:ConditionalExpression`, `core/tools/workflow-check/src/glossary-model.mjs:41:Regex`; core/tools/workflow-check/src/glossary-model.mjs - 1 no-coverage mutants on lines 39; rounds: 3; last critique: none

## S09 - Remove the dead branch in `glossary-model.mjs` that no test can reach

- **Kind:** fix
- **Goal:** `core/tools/workflow-check/src/glossary-model.mjs` holds no unreachable branch and no code whose change nothing can observe, so the Gate's mutation step can pass without a new `Waiver`. Every output of `parseGlossary` and `retiredBy` stays the same.
- **Depends on:** none
- **Tier:** junior - every edit is pinned
- **Restores:** review - the mutation step of the P17 Gate stopped after S06, S07, and S08: the `''` branch on line 39 of `core/tools/workflow-check/src/glossary-model.mjs` is dead code, and the six other survivors were claimed as equivalent mutants, which is over the cap of 3
- **Files:** edit `core/tools/workflow-check/src/glossary-model.mjs`; edit `tests/unit/glossary-model.test.mjs`
- **Patterns:** `core/tools/workflow-check/src/glossary-model.mjs:13 - sectionLines, which the generator replaces`; `core/tools/workflow-check/src/glossary-model.mjs:36 - definition`; `core/tools/workflow-check/src/glossary-model.mjs:46 - parseGlossary`
- **Decisions:**
  - Line numbers below are those of `core/tools/workflow-check/src/glossary-model.mjs` before any edit. Make exactly these edits. The file uses LF line ends and 2-space indentation.
  - Lines 13 to 21 (the function `sectionLines`) become these 10 lines:

    ~~~js
    // The lines under the first `## <name>` heading, each with its one-based line number.
    function* sectionLines(doc, name) {
      let line = doc.lines.indexOf(`## ${name}`) + 1;
      if (line === 0) return;
      for (const text of doc.lines.slice(line)) {
        if (/^## /.test(text)) return;
        line += 1;
        yield { text, line };
      }
    }
    ~~~

  - Lines 38 to 41 (in `definition`) become these 3 lines. A line that passed `TERM` always holds the marker, and `split` never splits on an empty match at the start of the text.

    ~~~js
      return text
        .slice(text.indexOf(marker) + marker.length)
        .split(/\. (?=(?:Avoid|States|Code): )/)
    ~~~

  - Lines 48 and 49 (in `parseGlossary`) are deleted.
  - Line 51: `termsLine: Math.max(doc.lines.indexOf('## Terms') + 1, 1),`
  - Line 52: `terms: [...sectionLines(doc, 'Terms')]`
  - Line 58: `retired: [...sectionLines(doc, 'Retired')]`
  - Check: `git hash-object core/tools/workflow-check/src/glossary-model.mjs` prints `5af4e386df21af931fb2354e37138cb706f79d0a`. When it prints another value, compare your edits with this list again.
  - `tests/unit/glossary-model.test.mjs` needs no edit: its 14 tests pass before and after the change.
- **Do not:** edit `tests/home-repo-workflow/**`, a tool config, `mutation.workflow.json`, or `.workflow/mutation-waivers.json`; edit any file under `.github/`, where the older copy of this module stays unchanged; change any other production line; run the mutation gate or any mutation tool; add dependencies; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/glossary-model.test.mjs` exits 0; 14 tests pass
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
