# P24 - Mutation Reviewer confirmed equivalents reach `verdict`

- **Outcome:** `/pull-work` passes each `Confirmed:` line from `mutation-reviewer` to `mutation-round.mjs verdict` as `--confirmed "<id>=<reason>"`, so the reviewer's confirmed equivalents are recorded instead of stopping with a usage exit 2.
- **Covers:** R129 (confirmed equivalents recorded through `verdict`)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. Tests read the real repository through `C/support/harness.mjs` (`lines`).
  - Tests read skill text only through stable markers (paths, commands, line starts), never whole sentences.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R129-12]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-24.md R129-12`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Exit 4 passes confirmed equivalents as `<id>=<reason>`

- **Kind:** build
- **Goal:** Defect: pull-work/SKILL.md omits the "<id>=<reason>" format for --confirmed on mutation-round.mjs verdict (line 119 says "passing each Confirmed: line as --confirmed", unlike --claim "<id>=<reason>" on line 118), so callers passing bare mutant IDs hit a usage exit 2 from mutation-round.mjs:592-595 instead of recording the reviewer's confirmed equivalents.
- **Depends on:** none
- **Tier:** main - one-line change in one product file
- **Scenarios:**
  - R129-12: Given `mutation-reviewer` returns `Confirmed: src/a.mjs:3:7:Cond - both branches return 0`, when `/pull-work` follows `pull-work` `## Mutation Fix Rounds` `- Exit 4:`, then the `verdict` command it runs carries `--confirmed "src/a.mjs:3:7:Cond=both branches return 0"`, so `mutation-round.mjs` records the equivalent instead of exiting 2 (failure before the fix: the line says only `--confirmed`).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p24-s01.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:118` - the `- Exit 3:` line's one `--claim "<id>=<reason>"` per `Equivalent:` report line
- **Decisions:**
  - Edit only the `- Exit 4:` line of `## Mutation Fix Rounds` (line 119). Replace the clause ``passing each `Confirmed:` line as `--confirmed` `` with ``passing one `--confirmed "<id>=<reason>"` per `Confirmed:` line (`Confirmed: <id> - <reason>`)``. Keep `` `Confirmed:` `` as its own code span: locked `[R129-12]` checks for it. Leave the rest of the line, including the `--critique` clause, unchanged.
  - `mutation-round.mjs` is correct and stays unchanged: `--confirmed` requires `<id>=<reason>` with a non-empty `<id>` (exit 2 otherwise), matching `--claim`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `mutation-round.mjs` or `mutation-reviewer.agent.md`; change any other line of `pull-work/SKILL.md`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[R129-12\]" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; 1 target test runs and passes
- **Stop and report if:** the change needs a file outside `Files`; a locked test needs a changed assertion; the same failure after 3 attempts
