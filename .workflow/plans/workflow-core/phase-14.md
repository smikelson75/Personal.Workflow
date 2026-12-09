# P14 - `/behavior-spec` places work in existing Products

- **Outcome:** `/behavior-spec` resolves the target `Product` (argument, Session `Builds on:` ancestry, or Artifact Naming), routes routine work into existing `Product`s and first `Product`s with 0 `Product` questions and a leading `Placement:` brief line, and stops before drafting when proposing a second-or-later new `Product` so the Developer can choose `create`, `fold into`, or `stop`.
- **Covers:** R138, Q-no-routine-product-detours
- **Invariants:**
  - `C` = `.github/tools/workflow-core`; `P` = `.github/skills/behavior-spec/scripts/placement.mjs`. ES modules (`.mjs`), no dependencies, Node built-ins only; read-only script (never writes, creates, or modifies files) run from the Project Repo root.
  - Tests read skill text only through stable markers (paths, commands, `- **Label:**` and `Label:` line starts, headings). Never assert on whole sentences.
  - No file under `.github/skills/`, `.github/agents/`, or `.github/hooks/` contains the literal file name of the Project Repo's agent-instructions file (locked `[R22-03]`); no new file under `.github/` spells a mutation tool name or stale terms (`coder`, `delegate`).
  - Never edit `.workflow/specs/`, `.workflow/sessions/`, `.workflow/language.md`, another `Product`'s `plan.md`, or any path under `language-addons/`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R138-01]`, `[Q-no-routine-product-detours]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
  - git fixtures: temp repos from `C/support/harness.mjs` `tempRepo()` (`git init -b main`) with local `user.name` / `user.email`; scripts run with `repo.run(<script>, args)`.
- **Not expressible:**
  - R138 @ `/behavior-spec` "asks 0 Product questions on an existing Product, never overrules the Developer's final call, and discusses per `.github/user-interaction.md`": agent behavior; deterministic target resolution, placement classification, and answer validation are tested in `[R138-01]`–`[R138-08]`, and the skill markers in `[R138-09]`, `[R138-10]`, and `[Q-no-routine-product-detours]`.
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-14.md R138-01 R138-02 R138-03 R138-04 R138-05 R138-06 R138-07 R138-08 R138-09 R138-10 Q-no-routine-product-detours`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: skipped - no Mutation Config at mutation.workflow.json

## S01 - placement.mjs resolves target Product, classifies placement, and validates New Product answers

- **Kind:** build
- **Goal:** `node .github/skills/behavior-spec/scripts/placement.mjs` resolves the target `Product` slug, classifies `existing` / `first` / `new` / `unresolved` placement, and validates `create`, `fold into`, and `stop` answers without modifying any file.
- **Depends on:** S03
- **Tier:** senior - creates a new CLI/library script with Session ancestry parsing and answer validation
- **Review:** required - test literal in product code
- **Scenarios:**
  - R138-01: Given 6 existing specs (including `workflow-core-spec.md`) and a final Session whose R100 and R138-R143 are tagged `workflow-core`, when `node P check workflow-core` runs, then it exits 0 with one JSON line `{ slug: "workflow-core", kind: "existing", existing: [<6 sorted slugs>], placement: "Placement: workflow-core (existing Product)" }` and `git status --porcelain` is unchanged.
  - R138-02: Given existing specs `alpha-spec.md` (`## Sources` lists `context-2026-11-01-1000.md`) and `beta-spec.md` (`## Sources` lists `context-2026-11-02-1000.md`), and final sessions `context-2026-11-01-1000.md`, `context-2026-11-02-1000.md`, and `context-2026-11-03-1000.md` (`- Builds on: \`context-2026-11-01-1000.md\``), when `node P check` runs with no slug, then it exits 0 with `slug: "alpha"`, `kind: "existing"`, and `placement: "Placement: alpha (existing Product)"`; given a newest final Session whose ancestry matches no spec, `check` exits 0 with `slug: null`, `kind: "unresolved"`, and `placement: null`.
  - R138-03: Given a repo with no `.workflow/specs/` directory, and a repo with an empty `.workflow/specs/` directory, when `node P check calc` runs on each, then it exits 0 with `slug: "calc"`, `kind: "first"`, `existing: []`, and `placement: "Placement: calc (first Product)"`.
  - R138-04: Given `workflow-core-spec.md` exists and `doc-refresh-spec.md` does not, when `node P check doc-refresh` runs, then it exits 0 with `slug: "doc-refresh"`, `kind: "new"`, `existing: ["workflow-core"]`, and `placement: null`.
  - R138-05: Given `workflow-core-spec.md` exists and `doc-refresh-spec.md` does not, when `node P resolve doc-refresh "create doc-refresh"` runs, then it exits 0 with JSON `{ action: "create", slug: "doc-refresh", placement: "Placement: doc-refresh (new Product)" }`; when `node P resolve doc-refresh "fold into workflow-core"` runs, then it exits 0 with JSON `{ action: "fold", slug: "workflow-core", placement: "Placement: workflow-core (existing Product)" }`.
  - R138-06: Given `workflow-core-spec.md` exists and `doc-refresh-spec.md` does not, when `node P resolve doc-refresh stop` or `node P resolve doc-refresh ""` runs, then it exits 3 with stdout `new-product-declined` and `git status --porcelain` is unchanged (failure).
  - R138-07: Given `workflow-core-spec.md` exists and `ghost-spec.md` does not, when `node P resolve doc-refresh "fold into ghost"` runs, then it exits 1 with stdout `Unknown Product ghost: choose create doc-refresh, fold into <existing-slug>, or stop.` and `git status --porcelain` is unchanged (failure).
  - R138-08: Given any repo, when `node P` runs with no arguments, an unknown subcommand, or `resolve` with no slug, then it exits 2 with stderr `usage: node placement.mjs <check [<slug>]|resolve <slug> <answer>>` (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p14-s01.test.mjs`
- **Files:** create `.github/skills/behavior-spec/scripts/placement.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/tracked-docs.mjs:1 - ESM CLI dispatch, usage on stderr, exit codes`
- **Decisions:**
  - Read-only Node ESM script (zero dependencies, `node:fs`, `node:path`, `node:url` only).
  - `SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/`; `USAGE = 'usage: node placement.mjs <check [<slug>]|resolve <slug> <answer>>'`.
  - Existing specs: sorted basenames of `.workflow/specs/*-spec.md` with `-spec.md` stripped (`[]` when `.workflow/specs/` is absent).
  - Ancestry resolution when `check` gets no `<slug>`: read `.workflow/sessions/*.md`, keep files with a line matching `/^- Status:\s*final\s*$/m`, sort descending by filename, take the newest; BFS its `- Builds on:` lines (extract all `[A-Za-z0-9._-]+\.md` tokens) to get an ordered ancestry list starting with the newest session; for each session in that order, check existing specs' `## Sources` section (lines from `## Sources` to next `## `) for that filename and return the first matching sorted slug, else `null`.
  - `check [<slug>]`: if `<slug>` is given and does not match `SLUG_RE`, exit 2 with `USAGE` on stderr. Output one JSON line `{ slug, kind, existing, placement }`: `existing` when `slug` is in `existing` (`placement: "Placement: <slug> (existing Product)"`), `first` when `existing.length === 0` (`placement: "Placement: <slug> (first Product)"`), `new` when `slug` is absent from non-empty `existing` (`placement: null`), `unresolved` when `slug === null` (`placement: null`). Exit 0.
  - `resolve <slug> [<answer>...]`: `<slug>` must match `SLUG_RE` (else exit 2 with `USAGE` on stderr). Join remaining args with `' '` and trim. Empty or `stop` (case-insensitive): print `new-product-declined` on stdout, exit 3. `create` or `create <slug>` (case-insensitive): print JSON `{ action: "create", slug, placement: "Placement: <slug> (new Product)" }`, exit 0. `fold into <x>` (case-insensitive, `/^fold\s+into\s+(\S+)$/i`): if `<x>` is in `existing`, print JSON `{ action: "fold", slug: x, placement: "Placement: <x> (existing Product)" }`, exit 0; else print `Unknown Product <x>: choose create <slug>, fold into <existing-slug>, or stop.` on stdout, exit 1. Any other answer: print `Invalid choice: choose create <slug>, fold into <existing-slug>, or stop.` on stdout, exit 1.
- **Do not:** write, create, or delete any file; edit `C/tests/**`; edit any other script
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R138-01 to R138-08; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S02 - behavior-spec runs placement routing, stops on New Product, and prints Placement first

- **Kind:** build
- **Goal:** `.github/skills/behavior-spec/SKILL.md` runs `placement.mjs` to route routine work into existing and first `Product`s with 0 `Product` questions, stops before drafting on a second-or-later new `Product` with the required summary and choices, and starts its exit brief with `Placement:`.
- **Depends on:** S01
- **Tier:** junior - adds a pinned `## Product Placement` section and updates `## Workflow` and `## Exit` in one skill file
- **Review:** required - test literal in product code
- **Scenarios:**
  - R138-09: Given `.github/skills/behavior-spec/SKILL.md`, when its `## Product Placement` section is read, then it names `node .github/skills/behavior-spec/scripts/placement.mjs check` and `placement.mjs resolve`, states `Existing Product`, `First Product`, and `New Product` (after input validation and sibling touchpoint grep, before drafting or writing), and contains all required stop-block markers (`New Product proposed:`, `- Interface:`, `- Coupling:`, `- Fold-into alternative:`, `- Recommendation:`, `none found`, `create <slug>`, `fold into <existing-slug>`, `stop`, `new-product-declined`, `Unknown Product <x>: choose create <slug>, fold into <existing-slug>, or stop.`).
  - R138-10: Given `.github/skills/behavior-spec/SKILL.md`, when its `## Exit` section is read, then the first bullet requires the exit brief's first line to be `Placement: <slug> (existing Product|first Product|new Product) - <R# list>`.
  - Q-no-routine-product-detours: Given `.github/skills/behavior-spec/SKILL.md`, when its `## Product Placement` and `## Exit` sections are read, then an existing `Product` asks 0 `Product` questions and prints `Placement:` as the first line of the exit brief.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p14-s02.test.mjs`
- **Files:** edit `.github/skills/behavior-spec/SKILL.md`
- **Patterns:** `.github/skills/behavior-spec/SKILL.md:38 - ## Sibling-Spec Collisions section structure`; `.github/skills/behavior-spec/SKILL.md:134 - ## Exit bullet list`
- **Decisions:**
  - Add `## Product Placement` directly after `## Sibling-Spec Collisions` in `.github/skills/behavior-spec/SKILL.md`:
    - Run `node .github/skills/behavior-spec/scripts/placement.mjs check [<slug>]` after validating inputs and running the sibling touchpoint grep (if `kind` is `unresolved`, derive `<slug>` per `## Artifact Naming` and rerun `check <slug>`).
    - **Existing Product** (`kind: "existing"`): ask 0 `Product` questions; draft into `.workflow/specs/<slug>-spec.md` and start the exit brief with `Placement: <slug> (existing Product) - <R# list>`.
    - **First Product** (`kind: "first"`): no stop and 0 `Product` questions; write `.workflow/specs/<slug>-spec.md` and start the exit brief with `Placement: <slug> (first Product) - <R# list>`.
    - **New Product** (`kind: "new"`): applies whether the slug was derived, named on the command line, or tagged in a multi-product `amend`. Before drafting or writing, stop and ask one question (discussing per `.github/user-interaction.md` if needed) showing:
      - `New Product proposed: <slug> (<R# list>)`
      - `- Interface: <the independent live Product Interface the R#s introduce, or none found>`
      - `- Coupling: <existing-slug>: <n> shared touchpoints (<touchpoint>, ...)` (one line per existing `Product` with at least 1 hit, or `- Coupling: none`)
      - `- Fold-into alternative: <existing-slug> - <one-line reason>` (the existing `Product` with the most shared touchpoints)
      - `- Recommendation: create <slug>` or `fold into <existing-slug>`, with a one-line reason (`fold into` whenever `Interface` is `none found`)
      - Choices: `create <slug>`, `fold into <existing-slug>` (any existing `Product`), or `stop`.
    - Validate the Developer's final call with `node .github/skills/behavior-spec/scripts/placement.mjs resolve <slug> "<answer>"` and never overrule it: exit 0 `create` writes `.workflow/specs/<slug>-spec.md` with `Placement: <slug> (new Product) - <R# list>`; exit 0 `fold` specifies into `<x>-spec.md` with `Placement: <x> (existing Product) - <R# list>`; exit 1 prints `Unknown Product <x>: choose create <slug>, fold into <existing-slug>, or stop.` and asks again with nothing written; exit 3 (`stop` or non-interactive) ends as `new-product-declined` with nothing written or committed.
  - In `## Workflow` step 1, mention running `## Product Placement` after input validation and the sibling touchpoint grep and before drafting.
  - In `## Exit`, add as the first bullet: `- First line: \`Placement: <slug> (existing Product|first Product|new Product) - <R# list>\`` (keeping all existing bullets including `Run order:` intact).
- **Do not:** alter `Question rules:`, `Core paths:`, `## Inputs`, `## Sibling-Spec Collisions`, `## Self-Check`, or `## Commit`; add `git switch`, `git checkout`, `git merge`, or `branch.mjs cut`; edit `C/tests/**`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/p04-s03.test.mjs"` exits 0; targets R138-09, R138-10, Q-no-routine-product-detours; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S03 - Update [R22-06] first model assertion for senior-engineer

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Locked test `[R22-06]` expects `Gemini 4 Hydrogen (copilot)` as `.github/agents/senior-engineer.agent.md`'s first model entry, matching commit `54e385cc`.
- **Depends on:** none
- **Tier:** main - the work is the approved test-assertion diff
- **Review:** none
- **Restores:** R22-06 (Pre-Dispatch Check failed after commit `54e385cc` repointed `senior-engineer.agent.md`'s first model to `Gemini 4 Hydrogen (copilot)`)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p06-s01.test.mjs`
- **Files:** none
- **Patterns:** none
- **Decisions:** in `.github/tools/workflow-core/tests/acceptance/p06-s01.test.mjs`, change the expected first model for `SENIOR` in `[R22-06]` from `'Claude Sonnet 5.5 (copilot)'` to `'Gemini 4 Hydrogen (copilot)'`; leave `JUNIOR` (`'Claude Haiku 5.5 (copilot)'`) and all other tests unchanged.
- **Do not:** edit any other oracle file or any agent file
- **Done when:** `node --test ".github/tools/workflow-core/tests/acceptance/p06-s01.test.mjs"` exits 0; targets R22-06; 1 target test runs
- **Stop and report if:** another locked test fails on `senior-engineer.agent.md`'s model list
