# P13 - Tracked Docs and machine-read Oracles

- **Outcome:** Human-facing docs carry one hidden `<!-- tracked-doc: <slug>, ... -->` tag line that one script finds, checks, and writes; `workflow-core`'s locked suites read no `Tracked Doc` prose; the stale-term scan covers only skills, agent files, and `PHASE-FORMAT.md`; and `/work-planner` and `test-author` keep human-facing prose out of every `Oracle`.
- **Covers:** R139, R100 (checked files, `Tracked Doc` tags, prose assertions retired)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`; `T` = `.github/skills/pull-work/scripts/tracked-docs.mjs`. ES modules (`.mjs`), no dependencies, Node built-ins only; scripts spawn `git` with `spawnSync` and no shell and run from the Project Repo root.
  - Tag line format: `<!-- tracked-doc: <slug>[, <slug>...] -->` alone on a line; at most 1 per file; slugs are existing `Product` slugs (`.workflow/specs/<slug>-spec.md` exists), each once, separated by `, `.
  - Human-facing doc path: ends in `.md` and either starts with `docs/` or has basename `README.md` and does not start with `.github/skills/` or `.workflow/`; a backticked folder path `docs` or `docs/...` (with or without a trailing `/`) is human-facing too.
  - Tests read skill and agent text only through stable markers (paths, commands, `- **Label:**` and `Label:` line starts, headings). Tests reach a `Tracked Doc` only through `T`'s stdout, never by reading the doc.
  - No file under `.github/skills/`, `.github/agents/`, or `.github/hooks/` contains the literal file name of the Project Repo's agent-instructions file (locked `[R22-03]`); no new file under `.github/` spells a mutation tool name.
  - Never edit `.workflow/specs/`, `.workflow/sessions/`, `.workflow/language.md`, another `Product`'s `plan.md`, or any path under `language-addons/`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R139-01]`, `[R100-08]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
  - git fixtures: temp repos from `C/support/harness.mjs` `tempRepo()` (`git init -b main`) with local `user.name` / `user.email`; scripts run with `repo.run(<script>, args)`.
- **Not expressible:**
  - R139 @ `/work-planner` "a drafted Card or test that reads human-facing prose is not presented at Phase Review; it is redrafted as a tag-line check": agent behavior; tested through the skill markers in `[R139-08]` and `[R139-09]`, with the mechanical part (`T check` naming `Oracle:` and `Acceptance tests` lines) in `[R139-06]`.
  - R139 @ "a file with no matching tag line is never read" and "no file under `.workflow/` lists `Tracked Doc` paths": discovery uses `git grep` on the tag prefix, so the black-box proxy is `[R139-03]` (a `.workflow/` list names an untagged doc and `find` does not report it).
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-13.md R100-01 R100-02 R100-03 R139-01 R139-02 R139-03 R139-04 R139-05 R139-06 R139-07 R100-08 R100-09 R100-10 R139-08 R139-09 R139-10`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: skipped - no Mutation Config at mutation.workflow.json

## S01 - Retire Tracked Doc prose assertions and narrow the stale-term scan

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `workflow-core`'s locked suites hold 0 assertions that read `README.md`, `docs/walkthrough-*.md`, `.github/agents/README.md`, or `docs/phase-gate/*.md`, and the `coder` / `delegate` scan covers only `.github/skills/**` and `.github/agents/*.agent.md`.
- **Depends on:** none
- **Tier:** main - the work is the approved test diff
- **Review:** none
- **Restores:** R100-01, R100-02, R100-03 (rewritten under the same IDs); R100-06, R100-07, R129-09 (removed: they asserted only on `Tracked Doc`s)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p07-s01.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p10-s05.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p10-s07.test.mjs`
- **Files:** none
- **Patterns:** none
- **Decisions:**
  - `p07-s01.test.mjs`: `liveDocs()` becomes `checkedFiles()` returning sorted unique `files('.github/skills')` plus `files('.github/agents')` filtered to `*.agent.md`; `[R100-01]` and `[R100-02]` keep their assertions over `checkedFiles()` and say "checked files" in their titles and messages; `[R100-03]` keeps only the three `existsSync` assertions and is titled `[R100-03] .github/agents/ has junior-engineer and senior-engineer and no coder.agent.md`; the unused `section` helper is deleted; `[R100-04]` is unchanged.
  - `p10-s05.test.mjs`: the `[R129-09]` test and the `README` constant are deleted; `[R129-07]` and `[R129-08]` are unchanged.
  - `p10-s07.test.mjs`: the `[R100-06]` and `[R100-07]` tests are deleted; `[R100-05]` is unchanged; the `read` import is dropped if unused.
- **Do not:** edit any other oracle file
- **Done when:** the three files pass and no line in them names `docs/phase-gate/`, `docs/walkthrough-`, `.github/agents/README.md`, or `files('docs')`
- **Stop and report if:** another `workflow-core` locked test reads one of those docs

## S02 - tracked-docs.mjs finds, checks, and writes tag lines

- **Kind:** build
- **Goal:** `node .github/skills/pull-work/scripts/tracked-docs.mjs` lists the docs tagged for given `Product`s, reports malformed or duplicate tag lines and human-facing docs named by `Oracle:` or `Acceptance tests` lines, and adds a slug to a doc's single tag line.
- **Depends on:** none
- **Tier:** senior - creates the shared tag-line tool P15's refresh and P16-P17's Keep rows build on
- **Review:** required - creates a shared structure and writes files
- **Scenarios:**
  - R139-01: Given specs `workflow-core` and `skill-review` and a committed `README.md` whose last line is `<!-- tracked-doc: workflow-core -->`, when `node T tag README.md skill-review` runs, then it exits 0 with stdout exactly `tagged README.md: workflow-core, skill-review`, `README.md` has exactly one line starting `<!-- tracked-doc:`, that line is `<!-- tracked-doc: workflow-core, skill-review -->`, and every other line is unchanged.
  - R139-02: Given spec `calc` and a committed untagged `docs/guide.md` with content `# Guide\n\nText.\n`, when `node T tag docs/guide.md calc` runs, then it exits 0 with stdout `tagged docs/guide.md: calc` and the file is exactly `# Guide\n\nText.\n\n<!-- tracked-doc: calc -->\n`; when it runs again, it exits 0 with stdout `unchanged docs/guide.md` and the file is unchanged.
  - R139-03: Given specs `workflow-core`, `skill-review`, and `calc`, committed `README.md` tagged `workflow-core, skill-review`, `docs/a.md` tagged `calc`, untagged `docs/b.md`, and `.workflow/tracked-docs.md` holding the line `- docs/b.md`, when `node T find workflow-core calc` runs, then it exits 0 with stdout exactly `README.md: workflow-core, skill-review` then `docs/a.md: calc`; `find skill-review` prints only the `README.md` line; `find nope` prints nothing and exits 0.
  - R139-04: Given spec `calc` and committed `docs/a.md` with `<!-- tracked-doc: calc -->` on lines 3 and 7, when `node T check` runs, then it exits 1 with stdout exactly `docs/a.md:7: more than one tag line`; when `node T tag docs/a.md calc` runs, then it exits 1, stderr is `fix tag lines first: docs/a.md`, and the file is unchanged (failure).
  - R139-05: Given spec `calc` and committed `docs/a.md` tagged `calc, ghost`, `docs/b.md` tagged `calc, calc`, and `docs/c.md` with the line `<!-- tracked-doc: calc,ghost -->`, when `node T check` runs, then it exits 1 with stdout exactly `docs/a.md:<n>: unknown Product ghost`, `docs/b.md:<n>: duplicate slug calc`, `docs/c.md:<n>: malformed tag line` (each `<n>` the tag line's 1-based number) (failure).
  - R139-06: Given spec `calc`, `.workflow/plans/calc/plan.md` with ``- Oracle: `tests/acceptance`, `docs/walkthrough-node.md` `` and `.workflow/plans/calc/phase-01.md` with ``- **Acceptance tests:** `tests/acceptance/p01.test.mjs`, `README.md` ``, when `node T check` runs, then it exits 1 with stdout exactly `.workflow/plans/calc/phase-01.md:<n>: Acceptance tests name human-facing doc README.md` then `.workflow/plans/calc/plan.md:<n>: Oracle names human-facing doc docs/walkthrough-node.md`; given instead those lines name only `tests/acceptance`, `tests/acceptance/p01.test.mjs`, and `.github/skills/x/references/README.md`, it exits 0 with empty stdout (failure).
  - R139-07: Given any repo, when `node T` runs with no arguments, or `find` with no slug, or `tag` with one argument, then it exits 2 with stderr exactly `usage: node tracked-docs.mjs <find <slug>...|check|tag <path> <slug>>` and changes no file (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p13-s02.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/tracked-docs.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/land.mjs:288 - CLI dispatch, usage on stderr, exit codes`; `.github/skills/pull-work/scripts/branch.mjs:16 - spawnSync git helper with no shell`
- **Decisions:**
  - Exports: `TAG_RE = /^<!-- tracked-doc: ([a-z0-9]+(?:-[a-z0-9]+)*(?:, [a-z0-9]+(?:-[a-z0-9]+)*)*) -->$/`; `tagLines()` -> `[{ path, line, text }]` from `git grep -n -I -e "^<!-- tracked-doc:" -- "*.md"` (exit 1 = no match = `[]`), CRLF stripped; `findTagged(slugs)` -> `[{ path, slugs }]` sorted by path; `checkRepo()` -> finding strings sorted by path then line; `tagDoc(path, slug)` -> `'tagged'|'unchanged'`.
  - `find`: a file counts only when it has exactly one tag line and it matches `TAG_RE`; prints `<path>: <slugs as written>`.
  - `check` problems, in this order per file: second and later tag lines -> `more than one tag line`; a line not matching `TAG_RE` -> `malformed tag line`; a repeated slug -> `duplicate slug <slug>` (once per slug); a slug with no spec -> `unknown Product <slug>`. Then every `- Oracle:` line of `.workflow/plans/*/plan.md` and every `- **Acceptance tests:**` line of `.workflow/plans/*/phase-*.md`: each backticked human-facing path -> `<file>:<n>: Oracle names human-facing doc <path>` or `<file>:<n>: Acceptance tests name human-facing doc <path>`. All findings sorted by file path, then line. Exit 1 with findings on stdout; exit 0 with no output.
  - `tag`: the path must be in `git ls-files -- <path>` and end `.md` (else stderr `not a tracked Markdown file: <path>`, exit 1); the slug must have a spec (else stderr `unknown Product <slug>`, exit 1); 2+ tag lines or one malformed line -> stderr `fix tag lines first: <path>`, exit 1. One valid line: append `, <slug>` unless present. None: make the file end with one newline, then append one empty line and the tag line plus newline. Keep the file's line ending (`\r\n` when its first line ends so). Write only that file.
- **Do not:** edit `C/tests/**`, `land.mjs`, `branch.mjs`, or `route.mjs`; tag any repository doc (S03 does that)
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R139-01 to R139-07; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S03 - Tag workflow-core's Tracked Docs

- **Kind:** build
- **Goal:** `README.md`, the three `docs/walkthrough-*.md` files, `.github/agents/README.md`, and every `docs/phase-gate/*.md` file carry a tag line naming `workflow-core`, and no `workflow-core` locked suite reads them.
- **Depends on:** S01, S02, S05, S06
- **Tier:** junior - runs S02's `tag` command on a pinned file list
- **Review:** none
- **Scenarios:**
  - R100-08: Given the repository, when `node .github/skills/pull-work/scripts/tracked-docs.mjs find workflow-core` runs, then stdout has one line per path in `README.md`, `docs/walkthrough-node.md`, `docs/walkthrough-typescript.md`, `docs/walkthrough-csharp.md`, `.github/agents/README.md`, and every file listed in `docs/phase-gate/` ending `.md`, and each of those lines' slug list includes `workflow-core`.
  - R100-09: Given the repository, when `node .github/skills/pull-work/scripts/tracked-docs.mjs check` runs, then it exits 0 with empty stdout.
  - R100-10: Given every `*.test.mjs` under `.github/tools/workflow-core/tests/` other than `p13-s03.test.mjs`, when each line is scanned, then no line contains `docs/phase-gate/`, `docs/walkthrough-`, `.github/agents/README.md`, or `files('docs')`, and no line matches `/\b(read|lines)\(\s*['"]README\.md['"]/` (failure: a locked suite still reads a `Tracked Doc`).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p13-s03.test.mjs`
- **Files:** edit `README.md`; edit `docs/walkthrough-node.md`; edit `docs/walkthrough-typescript.md`; edit `docs/walkthrough-csharp.md`; edit `.github/agents/README.md`; edit `docs/phase-gate/README.md`; edit `docs/phase-gate/01-full-suite.md`; edit `docs/phase-gate/02-traceability.md`; edit `docs/phase-gate/03-locked-tests.md`; edit `docs/phase-gate/04-mutation-testing.md`; edit `docs/phase-gate/05-review.md`; edit `docs/phase-gate/06-triage.md`
- **Patterns:** `.github/skills/pull-work/scripts/tracked-docs.mjs - tag <path> <slug>`
- **Decisions:** for each of the 12 files, run `node .github/skills/pull-work/scripts/tracked-docs.mjs tag <path> workflow-core` from the repository root; make no other edit to those files.
- **Do not:** hand-edit the docs; tag any other file; edit `C/tests/**`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs"` exits 0; targets R100-08, R100-09, R100-10; 3 target tests run
- **Stop and report if:** a file outside Files must change; a sibling `Product`'s suite fails after tagging; a locked test needs a change; the same failure after 3 attempts

## S04 - Planning and test authoring keep human-facing prose out of Oracles

- **Kind:** build
- **Goal:** `/work-planner` tells planners to tag a human-facing doc instead of testing its prose and runs `tracked-docs.mjs check` before the Phase Review Checkpoint, and `test-author` reads a `Tracked Doc` only through `tracked-docs.mjs find`.
- **Depends on:** none
- **Tier:** junior - adds three pinned lines to existing skill and agent text
- **Review:** required - test literal in product code
- **Scenarios:**
  - R139-08: Given `.github/skills/work-planner/SKILL.md`, when its `## Slicing` section is read, then it has a line starting `- Tracked Docs:` that contains `Oracle:`, `<!-- tracked-doc: <slug> -->`, `tracked-docs.mjs tag`, and `tracked-docs.mjs find`.
  - R139-09: Given `.github/skills/work-planner/SKILL.md`, when its `### Phase Review` section is read, then it has a line starting `1a.` that contains `node .github/skills/pull-work/scripts/tracked-docs.mjs check`, and that line comes before the line starting `2.` in the same section.
  - R139-10: Given `.github/agents/test-author.agent.md`, when it is read, then it has a line starting `- Human-facing docs:` that contains `tracked-docs.mjs find` and `<!-- tracked-doc:`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p13-s04.test.mjs`
- **Files:** edit `.github/skills/work-planner/SKILL.md`; edit `.github/agents/test-author.agent.md`
- **Patterns:** `.github/skills/work-planner/SKILL.md:157 - Slicing bullets`; `.github/agents/test-author.agent.md:22 - Rules bullets`
- **Decisions:**
  - `work-planner` `## Slicing`, after the bullet starting `- Acceptance tests drive the product boundary`: `- Tracked Docs: no Card's Acceptance tests read the prose of a human-facing doc (a README, \`docs/**/*.md\`, \`.github/agents/README.md\`), and no \`Oracle:\` line names one. When a requirement's Accept names such a doc, the Card runs \`node .github/skills/pull-work/scripts/tracked-docs.mjs tag <path> <slug>\` so the doc carries \`<!-- tracked-doc: <slug> -->\`, and its test checks only \`tracked-docs.mjs find <slug>\` output.`
  - `work-planner` `### Phase Review`, between steps 1 and 2: `1a. Run \`node .github/skills/pull-work/scripts/tracked-docs.mjs check\`. Before the Checkpoint, redraft any card or test it names, and any test that reads human-facing prose, as a tag-line check; never present them.`
  - `test-author.agent.md`, after the bullet starting `- Drive the product boundary`: `- Human-facing docs: never assert on the prose of a README or \`docs/**/*.md\` file. A card that names one gets a test of its tag line \`<!-- tracked-doc: <slug> -->\` through \`node .github/skills/pull-work/scripts/tracked-docs.mjs find <slug>\` output only.`
- **Do not:** edit any other line of either file; edit `C/tests/**`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R139-08, R139-09, R139-10; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S05 - Replace docs/walkthrough-node.md in p13-s02.test.mjs fixture

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R139-06]` in `p13-s02.test.mjs` uses `docs/guide.md` instead of `docs/walkthrough-node.md` in its synthetic `calc` repo fixture and assertion, so `[R100-10]` no longer flags `p13-s02.test.mjs`.
- **Depends on:** none
- **Tier:** main - the work is the approved test diff
- **Review:** none
- **Restores:** R139-06 (replaces synthetic `docs/walkthrough-node.md` path with `docs/guide.md` so `R100-10` passes)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p13-s02.test.mjs`
- **Files:** none
- **Patterns:** none
- **Decisions:** in `.github/tools/workflow-core/tests/acceptance/p13-s02.test.mjs`, replace `docs/walkthrough-node.md` with `docs/guide.md` on lines 169 and 188 (inside `[R139-06]`); make no other edit.
- **Do not:** edit any other oracle file or change any other scenario
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R139-06|R100-10" ".github/tools/workflow-core/tests/acceptance/p13-s02.test.mjs" ".github/tools/workflow-core/tests/acceptance/p13-s03.test.mjs"` exits 0; 2 target tests run
- **Stop and report if:** another `workflow-core` test file triggers `[R100-10]`

## S06 - Remove .github/agents/README.md literal from work-planner Tracked Docs rule

- **Kind:** fix
- **Goal:** `.github/skills/work-planner/SKILL.md`'s `- Tracked Docs:` line says `(a README or \`docs/**/*.md\`)` without naming `.github/agents/README.md`, restoring `[R42-04]` while keeping `[R139-08]` green.
- **Depends on:** S04
- **Tier:** main - one-line edit in one product file
- **Review:** required - no mutation gate
- **Restores:** R42-04 (every Workflow Core path a skill or agent names exists in the Home Repo where the Core path rule maps it)
- **Files:** edit `.github/skills/work-planner/SKILL.md`
- **Patterns:** `.github/agents/test-author.agent.md:23 - Human-facing docs wording`
- **Decisions:** on the `- Tracked Docs:` line of `.github/skills/work-planner/SKILL.md` (`## Slicing`), replace ``(a README, `docs/**/*.md`, `.github/agents/README.md`)`` with ``(a README or `docs/**/*.md`)``; make no other edit.
- **Do not:** edit `C/tests/**`, `tests/**`, or any other line of `.github/skills/work-planner/SKILL.md`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/acceptance/p13-s04.test.mjs" "tests/home-repo-workflow/p04-s03.test.mjs"` exits 0; targets R42-04; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts
