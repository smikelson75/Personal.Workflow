# P13 - Tracked Doc tags for READMEs and remove locked prose assertions

- **Outcome:** `README.md` and `language-addons/README.md` each carry one `<!-- tracked-doc: ... -->` tag line naming `home-repo-workflow`, so `/pull-work` refreshes them before Branch Landing, and `home-repo-workflow`'s locked suite no longer asserts on the prose of any human-facing doc.
- **Covers:** R47 (Tracked Doc tag lines, no locked prose assertions)
- **Invariants:**
  - Tag lines are written only by `node .github/skills/pull-work/scripts/tracked-docs.mjs tag <path> home-repo-workflow`; it appends the slug to an existing tag line and keeps sibling slugs (`README.md` already carries `workflow-core`).
  - Acceptance tests read only `tracked-docs.mjs find` / `check` output, never the prose of a README or a `docs/**` file.
  - `Oracle:` stays `tests/home-repo-workflow`; no human-facing doc enters it.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/home-repo-workflow/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R47-07]`..`[R47-10]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R47 rule "locked suites contain 0 assertions that read human-facing prose": a source scan of test files cannot tell a prose read from a fixture write or a `git status` path string (e.g. `[R45-09]` keeps `' M language-addons/README.md'`); S03's approved diff removes every prose read found by the P13 inventory, and `[R47-08]` covers the `Oracle:` half.
  - R47 example "stale README section passes the locked suite and is refreshed at Branch Landing": the refresh is workflow-core R140's `/pull-work` behavior, owned by that plan.
  - R47 rule "`README.md` keeps documenting each of: Home Repo setup, Update Script from clone and zip, Launch Script, direct Harness commands, copy-into-repository path": now kept by the pre-landing refresh, not by locked tests (S03 removes `[R47-01]`..`[R47-06]`).
- **Gate:**
  - suite: `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/acceptance/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: every `[R47-07]`..`[R47-10]` title ran and passed in the suite's tap output
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: stryker-node-esm (node-esm)

## S01 - Tag both READMEs for home-repo-workflow

- **Kind:** build
- **Goal:** `tracked-docs.mjs find home-repo-workflow` run at the repository root lists `README.md` and `language-addons/README.md`.
- **Depends on:** none
- **Tier:** junior - two runs of an existing command; nothing to design
- **Review:** required - adds the Tracked Doc tag line, a spec Product Interface
- **Scenarios:**
  - R47-07: Given the source repository, when `node .github/skills/pull-work/scripts/tracked-docs.mjs find home-repo-workflow` runs at its root, then it exits 0, prints a line `README.md: <slugs>` whose comma-separated slugs include both `workflow-core` and `home-repo-workflow`, and a line `language-addons/README.md: <slugs>` whose slugs include `home-repo-workflow`; the suite's missing-doc check over that output reports no path.
- **Acceptance tests:** `tests/home-repo-workflow/p13-s01.test.mjs`
- **Files:** edit `README.md`; edit `language-addons/README.md`
- **Patterns:** `README.md:244 - the existing `<!-- tracked-doc: workflow-core -->` line the tag command extends`
- **Decisions:**
  - Run exactly, from the repository root: `node .github/skills/pull-work/scripts/tracked-docs.mjs tag README.md home-repo-workflow` then `node .github/skills/pull-work/scripts/tracked-docs.mjs tag language-addons/README.md home-repo-workflow`; each prints `tagged`.
  - Result: `README.md` line 244 reads `<!-- tracked-doc: workflow-core, home-repo-workflow -->`; `language-addons/README.md` ends with a blank line then `<!-- tracked-doc: home-repo-workflow -->`.
  - Change no other line of either file.
- **Do not:** edit `tests/home-repo-workflow/**`; hand-write or reorder a tag line; edit any other README or `docs/**` file; edit `tracked-docs.mjs`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0 and `node .github/skills/pull-work/scripts/tracked-docs.mjs check` prints nothing; targets R47-07; 1 target test runs
- **Stop and report if:** a file outside Files must change; the tag command prints anything but `tagged`; a locked test looks wrong; same failure after 3 attempts

## S02 - Tag tool reports a missing or doubled README tag

- **Kind:** verify
- **Goal:** the R47 failure outcomes are caught: a README with no `home-repo-workflow` tag or with 2 tag lines is reported by path, and the plan's `Oracle:` names no human-facing doc.
- **Depends on:** none
- **Tier:** junior - verify card; no code changes
- **Review:** none
- **Scenarios:**
  - R47-08: Given the source repository, when `node .github/skills/pull-work/scripts/tracked-docs.mjs check` runs at its root, then it prints no line starting with `README.md:`, `language-addons/README.md:`, or `.workflow/plans/home-repo-workflow/`.
  - R47-09: Given a temp git repository with committed `README.md` (no tag line) and `language-addons/README.md` carrying `<!-- tracked-doc: home-repo-workflow -->`, when `tracked-docs.mjs find home-repo-workflow` runs there, then the missing-doc check over its output reports exactly `README.md`. (failure)
  - R47-10: Given a temp git repository with committed `README.md` carrying `<!-- tracked-doc: workflow-core, home-repo-workflow -->` and `language-addons/README.md` carrying 2 `<!-- tracked-doc: home-repo-workflow -->` lines, when `tracked-docs.mjs find home-repo-workflow` runs there, then the missing-doc check reports exactly `language-addons/README.md`, and `tracked-docs.mjs check` prints a line starting `language-addons/README.md:` and ending `more than one tag line`. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p13-s02.test.mjs`
- **Files:** none
- **Patterns:** `tests/home-repo-workflow/p01-s01.test.mjs:11 - tempRepo() and repo.run(script, args)`
- **Decisions:** the missing-doc check is a function in the test file: given `find` stdout, return the paths of `README.md`, `language-addons/README.md` that have no `<path>: <slugs>` line whose slugs include `home-repo-workflow`.
- **Do not:** edit any file
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/home-repo-workflow/*.test.mjs"` exits 0; targets R47-08, R47-09, R47-10; 3 target tests run
- **Stop and report if:** any target test fails; a file would need to change

## S03 - Remove locked README prose assertions

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** no `home-repo-workflow` locked test reads the prose of `README.md`, `language-addons/README.md`, or `.github/agents/README.md`; mixed `[R45-09]` keeps its non-prose assertion.
- **Depends on:** none
- **Tier:** main - test-fix; never dispatched to an engineer agent
- **Review:** none
- **Restores:** R47 rule "0 locked prose assertions"; removes prose-only `[R35-18]`, `[R43-04]`, `[R42-06]`, `[R43-05]`, `[R45-02]`, `[R47-01]`..`[R47-06]`, `[R48-16]`, `[R51-04]`; rewrites mixed `[R45-09]`
- **Acceptance tests:** `tests/home-repo-workflow/p01-s02.test.mjs`, `tests/home-repo-workflow/p04-s04.test.mjs`, `tests/home-repo-workflow/p04-s05.test.mjs`, `tests/home-repo-workflow/p05-s03.test.mjs`, `tests/home-repo-workflow/p05-s06.test.mjs`, `tests/home-repo-workflow/p06-s06.test.mjs`
- **Files:** none
- **Decisions:**
  - `p01-s02.test.mjs`: delete `[R35-18]` and any import or helper only it used.
  - `p04-s04.test.mjs`: delete `[R43-04]` and any helper only it used.
  - `p05-s03.test.mjs`: delete `[R45-02]`; in `[R45-09]` keep the scaffold exit and the `git status --porcelain` equality (`[' M language-addons/README.md', '?? language-addons/sql-schema/']`), and drop every read of `language-addons/README.md`; drop helpers left unused.
  - `p04-s05.test.mjs`, `p05-s06.test.mjs`, `p06-s06.test.mjs`: every test reads README prose, so delete each file.
  - The Coordination Playbook (`.github/skills/onboard-project/references/COORDINATION-PLAYBOOK.md`) is a Workflow Core reference, not a human-facing doc (`tracked-docs.mjs` excludes `.github/skills/`); `[R46-01]`..`[R46-04]` stay.
- **Do not:** change any other assertion or test title
