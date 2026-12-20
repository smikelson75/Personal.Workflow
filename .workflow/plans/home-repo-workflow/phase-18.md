# P18 - Old source folders are deleted; one guard run proved in both Harnesses

- **Outcome:** `core/` is the only copy of Workflow Core in `Personal.Workflow`. A Harness opened there without the Launch Script loads nothing of the workflow, and a Launch Script session loads each skill and agent once and runs the guard once per tool call.
- **Covers:** R179 (no tracked `.github/`, `.claude/`, `.codex/`; one copy of each skill and agent), R47 (no workflow without the Launch Script, through the Tracked Doc refresh), Q-one-guard-run
- **Invariants:**
  - No runtime path changes. `.github/...` in a skill, an agent, a README, or a walkthrough names a place in a Home Repo mapping or in a copy-layout repository, and it stays.
  - `core/`, `scripts/`, `home/`, and `language-addons/` do not change in this Phase.
  - Run this Phase's Dispatch in Claude Code. A Copilot CLI session that started before the deletion keeps the old hook command `node .github/hooks/scripts/guard-locked-tests.mjs`, and Copilot CLI denies every tool call when a hook command fails. Claude Code shows a hook error and lets the call through. A session started after the deletion has no such hook.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R179-02]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - Q-one-guard-run in a live session (1 guard process starts per tool call): only a signed-in Harness shows it. Probed at planning on 2026-12-20 with Claude Code 2.1.353 and Copilot CLI 1.0.128, in a clone without the three folders and with a process counter on the guard. Launch Script session: 1 tool call, 1 guard process, in each Harness. Copy-layout session: `cd src/app`, read, edit of a locked file gave 3 tool calls, 3 guard processes, a denied edit, and an unchanged file, in each Harness. `[Q-one-guard-run]` proves that 1 registration reaches each Harness.
  - R179 in a live session (each Harness lists every Workflow Core skill and agent once, from the Home Repo, and none without the Launch Script): the same probe showed it in both Harnesses. Without the Launch Script there were 0 workflow skills, 0 workflow agents, and 0 guard processes. `[R179-03]` proves that `Personal.Workflow` tracks one source for each.
  - R179, a Codex session loads nothing: no Codex CLI is a target Harness. `[R179-02]` proves that no tracked `.codex/` file is left to load.
- **Planning sweeps:**
  - Locked tests: [R42-07] tests/home-repo-workflow/p05-s02.test.mjs - S01
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: not applicable - no product code compares paths; `[R179-02]` compares the root folder names without regard to letter case
- **Card Check:** 2 Cards checked (S01, S02); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace home-repo-workflow P18` R179-02 R179-03 Q-one-guard-run
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: stryker-node-esm (node-esm)

## S01 - The agents-md path check reads core/

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R42-07]` finds each `.github/...` path that the `agents-md` skill names at the same path under `core/`, so it passes after `.github/` is deleted.
- **Depends on:** none
- **Tier:** main - test-fix work is the diff approved at Phase Review
- **Restores:** R42-07. R179 deletes `.github/` from this repository, and the test looks for the named paths there.
- **Acceptance tests:** `tests/home-repo-workflow/p05-s02.test.mjs`
- **Files:** none
- **Decisions:**
  - The skill names runtime paths of the copy layout. The copy steps (R35) fill `.github/agents/`, `.github/hooks/`, `.github/skills/`, `.github/tools/`, and `.github/user-interaction.md` from the same names under `core/`, so the source of `.github/<rest>` is `core/<rest>`.
  - The title's last part becomes `and its .github paths exist in core/`.
  - The failure message names the `.github/` path and the missing `core/` path.
- **Do not:** change `[R44-07]`, `[R44-08]`, `[R44-09]`, or any other line of the file; edit `core/skills/agents-md/SKILL.md`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R42-07)\]" tests/home-repo-workflow/p05-s02.test.mjs` exits 0
- **Stop and report if:** another locked test must change

## S02 - Delete .github/, .claude/, and .codex/

- **Kind:** build
- **Goal:** Git tracks no file under `.github/`, `.claude/`, or `.codex/` at the root of `Personal.Workflow`, so each Workflow Core skill and agent has one source and one guard registration reaches each Harness.
- **Depends on:** S01
- **Tier:** junior - deletes three named folders and changes no other file
- **Scenarios:**
  - R179-02: Given the files that Git tracks in `Personal.Workflow`, when their root folders are compared without regard to letter case, then no path is under `.github/`, `.claude/`, or `.codex/`; and the same check on that list plus `.claude/settings.json` names exactly that path. (failure)
  - R179-03: Given the files that Git tracks in `Personal.Workflow`, when each folder that holds a `SKILL.md` and each `*.agent.md` file is listed by name, then every name has exactly one tracked source, and the sources of `pull-work` and `planner` are `core/skills/pull-work/SKILL.md` and `core/agents/planner.agent.md`.
  - Q-one-guard-run: Given a Home Repo filled by the Update Script from `Personal.Workflow`, when `launch claude` and `launch copilot` start in the root of `Personal.Workflow`, then the guard registrations that each Harness gets from the session plugin, from its `--settings` file, and from hook files tracked in the repository add up to 1.
- **Acceptance tests:** `tests/home-repo-workflow/p18-s02.test.mjs`
- **Files:** delete `.github/`; delete `.claude/`; delete `.codex/`
- **Decisions:**
  - The whole change is `git rm -r -q .github .claude .codex`, run from the repository root.
  - `core/` already holds the current source. The deleted files are the frozen copies from before P17, and the files that differ from `core/` are older.
  - `.gitignore` keeps its `.claude/worktrees/` line, because Claude Code still writes worktrees there and R179 covers tracked files only.
  - An untracked file that a Harness wrote under `.claude/`, such as `.claude/settings.local.json`, stays on disk.
  - After the deletion, a Claude Code session that started before it can show a hook error on each tool call. The error blocks nothing.
  - Review: a Review Lens does not read the deleted files as code. It checks only that no remaining file needs one of them.
- **Do not:** edit `tests/home-repo-workflow/**`; edit or delete a file outside the three folders; delete an untracked file; change `.gitignore`; replace a `.github/` runtime path in a skill, an agent, or a doc
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R179-02|R179-03|Q-one-guard-run)\]" tests/home-repo-workflow/p18-s02.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; `git rm` refuses a file; the same failure after 3 attempts
