# P07 - Live docs and seamless transition

- **Outcome:** `coder.agent.md` is deleted, all live docs name `junior-engineer`/`senior-engineer` and `junior`/`senior`/`main` Tiers, `[R22-04]` is updated for the new agents, `update-home.mjs` cleanly removes `coder.agent.md` and installs the new agents, and the acceptance suites pass.
- **Covers:** R100, R101, Q-context-zone
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Live docs are `.github/**`, `language-addons/**`, `README.md`, `docs/walkthrough-*.md`, and `.workflow/language.md`. Sessions, completed phase files, `docs/research/`, and acceptance suites are not live docs.
  - In live docs, whole-word `coder` occurs 0 times, and `delegate` as a Tier value (backticked or after `Tier:`) occurs only on a line that also names `junior`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R100-01]` or `[R101-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible (presented at Phase Review):**
  - Q-context-zone: observational quality threshold (read from Conversation Logs, not a Gate)
- **Gate:**
  - suite: `node --test --test-skip-pattern="\[R42-05\]|\[R47-03\]" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-07.md R100-01 R100-02 R100-03 R100-04 R101-01 R101-02 R101-03`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Live docs and delete coder.agent.md

- **Kind:** build
- **Goal:** Delete `.github/agents/coder.agent.md` and update all live docs so whole-word `coder` occurs 0 times and `delegate` occurs as a Tier value only on a line naming `junior`.
- **Depends on:** none
- **Tier:** junior - mechanical doc replacements and one file deletion with pinned targets
- **Review:** required - performs destructive work (deletes `.github/agents/coder.agent.md`)
- **Scenarios:**
  - R100-01: Given all live docs (`.github/**`, `language-addons/**`, `README.md`, `docs/walkthrough-*.md`, `.workflow/language.md`), when searched for whole-word `coder` (case-insensitive), then 0 matches exist.
  - R100-02: Given all live docs, when searched for `delegate` as a Tier value (backticked `` `delegate` `` or after `Tier:`), then every matching line also contains `junior`.
  - R100-03: Given `.github/agents/`, then `coder.agent.md` does not exist, `junior-engineer.agent.md` and `senior-engineer.agent.md` exist, and `.github/agents/README.md` lists both in its roster and pinned-models table.
  - R100-04: Given `PHASE-FORMAT.md`, `pull-work/SKILL.md`, and `work-planner/SKILL.md`, then `PHASE-FORMAT.md` lists `junior`, `senior`, `main` on its Tier line, `pull-work/SKILL.md` names `/work-planner` and never instructs loading `work-planner`, and `work-planner/SKILL.md` names `/pull-work` in its `Continue:` line.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p07-s01.test.mjs`
- **Files:** delete `.github/agents/coder.agent.md`; edit `README.md`, `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `.github/agents/README.md`, `.github/skills/work-planner/SKILL.md`, `.github/skills/work-planner/README.md`, `.github/skills/pull-work/README.md`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p06-s06.test.mjs:35 - word-absence check across lines`
- **Decisions:**
  - Delete `.github/agents/coder.agent.md`.
  - In `README.md` (`:22`, `:179`, `:234`), `docs/walkthrough-node.md` (`:247`, `:258`, `:259`), `docs/walkthrough-typescript.md` (`:249`, `:259`), `.github/agents/README.md` (`:10`, `:28`, `:40`, `:41`), `.github/skills/work-planner/README.md` (`:12`, `:21`, `:42`, `:54`, `:62`), and `.github/skills/pull-work/README.md` (`:14`, `:19`, `:38`): replace `coder` with `junior-engineer` / `senior-engineer` (or `engineer agents`) and `delegate` Tier references with `junior` / `senior` (noting `delegate` only on a line that also names `junior`).
  - In `.github/skills/work-planner/SKILL.md:141`: replace `the coder's choice` with `the implementer's choice`.
  - Do not edit `.workflow/sessions/`, completed `phase-01.md`..`phase-06.md`, `docs/research/`, or any test file.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `tests/**`, `.workflow/sessions/**`, or completed phase files.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R100-01, R100-02, R100-03, R100-04; 4 target tests run.
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.
- **Diagnosis:** Both `junior-engineer` and escalated `senior-engineer` stopped without editing any files because `docs/walkthrough-csharp.md` (lines 248 and 258) is a live doc under R100-02 using `` `delegate` `` without `junior`, and is missing from `Files`. Additionally, `docs/walkthrough-typescript.md:260` (and `:249`), `docs/walkthrough-node.md:247`, `.github/skills/work-planner/README.md:12,21`, and `.github/skills/pull-work/README.md:14` use `` `delegate` `` without `junior` and need Decisions coverage.

## S02 - Rewrite [R22-04] for junior-engineer and senior-engineer

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Update `[R22-04]` in `.github/tools/workflow-core/tests/acceptance/p01-s03.test.mjs` to check `junior-engineer` and `senior-engineer` instead of `coder`.
- **Depends on:** S01
- **Tier:** main - `test-fix` with `Scope: assertion` approved at Phase Review
- **Review:** none
- **Restores:** R22-04 (`coder.agent.md` deleted in S01; `junior-engineer` and `senior-engineer` replace `coder`)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p01-s03.test.mjs`
- **Files:** none
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p01-s03.test.mjs:17 - neverAskingFiles array`
- **Decisions:** Replace `'coder'` in `neverAskingFiles` with `'junior-engineer', 'senior-engineer'` and update `[R22-04]` test title to `[R22-04] junior-engineer, senior-engineer, test-author, test-reviewer, and repo-scout state they never ask the Developer`.
- **Do not:** change any other test in `p01-s03.test.mjs`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R22-04; 1 target test runs.
- **Stop and report if:** `p01-s03.test.mjs` fails for any reason other than `[R22-04]`.

## S03 - Verify seamless transition via Update Script and copy layout

- **Kind:** verify
- **Goal:** Verify that `scripts/update-home.mjs` removes `coder.agent.md` and installs `junior-engineer` (`haiku`) and `senior-engineer` (`sonnet`), and no Workflow Core skill dispatches `coder`.
- **Depends on:** S01
- **Tier:** junior - `verify` card (`Files: none`) whose tests pass once S01 deletes `coder.agent.md`
- **Review:** none
- **Scenarios:**
  - R101-01: Given a Home Repo previously installed with `coder.agent.md`, when `scripts/update-home.mjs` runs from this repo, then `coder.agent.md` is absent in `.claude/agents/` and `.github/agents/`, `Files:` reports at least 1 `removed`, and a rerun reports `0 installed`, `0 replaced`, `0 removed`.
  - R101-02: Given the installed Home Repo, then `.claude/agents/junior-engineer.agent.md` has `model: haiku` and `.claude/agents/senior-engineer.agent.md` has `model: sonnet`, and `.github/agents/` holds both Copilot forms.
  - R101-03: Given all `.github/skills/*/SKILL.md` files, when searched for `coder` or `coder.agent.md`, then 0 matches exist.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p07-s03.test.mjs`
- **Files:** none
- **Patterns:** `tests/home-repo-workflow/p06-s02.test.mjs:90 - update-home.mjs invocation and Claude form check`
- **Decisions:** Run `node scripts/update-home.mjs <homeDir>` against a temp Home Repo seeded with a prior `coder.agent.md` manifest entry.
- **Do not:** edit product code or `tests/`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R101-01, R101-02, R101-03; 3 target tests run.
- **Stop and report if:** `update-home.mjs` fails or leaves `coder.agent.md` behind.
