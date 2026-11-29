# P07 - Count skill-reviewer among the installed agents

- **Outcome:** the R43 install test expects every Workflow Core agent, `skill-reviewer` (added by skill-review P08 S04) included, and checks its Copilot and Claude forms like the other six.
- **Covers:** R43 (restores `[R43-03]`)
- **Invariants:**
  - R43 names the agents that must work in both Harnesses; it sets no agent count.
  - Only the test's agent list and title change; every per-agent check stays as written.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R43-03]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (fixture copies the live Glossary; see skill-review plan Carry-forward)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (README `pwf` rename in `a760c8f`)
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/mutation-addon.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `[R43-03]` ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Count skill-reviewer among the installed agents

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R43-03]` expects the Update Script to install seven agent files per form, `skill-reviewer` included, and checks its Copilot and Claude forms like the other six.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to `coder`
- **Review:** none
- **Restores:** `[R43-03] the Update Script installs six agent files per form: Copilot equals source, Claude keeps the body with a Claude model alias`, which fails since skill-review P08 S04 added `.github/agents/skill-reviewer.agent.md`; extends `[R43-01]` to that agent
- **Acceptance tests:** `tests/home-repo-workflow/p04-s04.test.mjs`
- **Files:** none
- **Decisions:**
  - `AGENTS` becomes `['coder', 'planner', 'repo-scout', 'test-author', 'test-reviewer', 'code-review', 'skill-reviewer']`; the R43-03 title's `six` becomes `seven`; the ID `[R43-03]` stays.
  - `COPILOT_NAMES` gains `'skill-reviewer': ['read', 'search', 'edit']`, so `[R43-01]` also checks the new agent's mapped Claude names (`edit` needs `Edit` and `Write`). `[R43-01]` passes once skill-review P08 S10 adds `Edit` to the agent. No other line changes.
- **Do not:** edit any other test; change the other R43 tests.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R43-03" "tests/home-repo-workflow/*.test.mjs"` exits 0; 1 target test runs
- **Stop and report if:** the Claude form of `skill-reviewer` gets no Claude model alias; another home-repo-workflow test fails because of the new agent.
