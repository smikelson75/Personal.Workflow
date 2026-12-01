# P08 - R43 roster names junior-engineer and senior-engineer

- **Outcome:** the R43 tests check `junior-engineer` and `senior-engineer` in place of `coder`, and the install test expects one installed file per source agent, so it passes both before and after workflow-core P07 deletes `coder.agent.md`.
- **Covers:** R43 (roster change; restores `[R43-03]`)
- **Invariants:**
  - R43 names the agents that must work in both Harnesses; it sets no agent count.
  - Every per-agent check in `[R43-01]` and `[R43-03]` stays as written; only which agents they iterate and how the expected install listing is computed change.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R43-03]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (fixture copies the live Glossary; see skill-review plan Carry-forward)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (README `pwf` rename in `a760c8f`)
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R42-05|R47-03)\]" "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/mutation-addon.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `[R43-01]` and `[R43-03]` ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - R43 roster names junior-engineer and senior-engineer

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R43-01]` and `[R43-03]` check `junior-engineer` and `senior-engineer` instead of `coder`, and `[R43-03]` expects the installed `.claude/agents` listing to equal the source `.github/agents/*.agent.md` listing.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to an engineer agent
- **Review:** none
- **Restores:** `[R43-03] the Update Script installs seven agent files per form: Copilot equals source, Claude keeps the body with a Claude model alias`, which fails since workflow-core P06 added `junior-engineer.agent.md` and `senior-engineer.agent.md` (9 installed, 7 expected); `[R43-01]`, which names the retired `coder` (spec R43 now names `junior-engineer` and `senior-engineer`, commit `b343bf7`)
- **Acceptance tests:** `tests/home-repo-workflow/p04-s04.test.mjs`
- **Files:** none
- **Decisions:**
  - `AGENTS` becomes `['junior-engineer', 'senior-engineer', 'planner', 'repo-scout', 'test-author', 'test-reviewer', 'code-review', 'skill-reviewer']`.
  - `COPILOT_NAMES` drops `coder` and gains `'junior-engineer': ['read', 'search', 'edit', 'execute']` and `'senior-engineer': ['read', 'search', 'edit', 'execute']`.
  - In `[R43-03]`, `expected` becomes the sorted names of `.github/agents/*.agent.md` in `repoRoot`, and the test also asserts every `AGENTS` name is in that listing; the per-agent Copilot/Claude form loop iterates that same source listing. The title becomes `[R43-03] the Update Script installs one agent file per source agent per form: Copilot equals source, Claude keeps the body with a Claude model alias`.
- **Do not:** edit any other test; change `[R43-02]`, `[R43-04]`, or `[R43-05]`; edit any file under `.github/`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R43-0[13]" "tests/home-repo-workflow/*.test.mjs"` exits 0; 2 target tests run
- **Stop and report if:** an installed Claude form lacks a Claude model alias; another home-repo-workflow test fails because of the roster change.
