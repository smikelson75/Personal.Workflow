# P16 - `/retire-product` blast-radius plan

- **Outcome:** `/retire-product <slug> [into <target>[, <target>...]]` validates every git, argument, reconcile, and target-activity precondition, builds a deterministic read-only blast-radius plan (Move, Keep, Drop, Unfinished work, Leftover references), supports row overrides, and loads strictly on demand with zero mentions in other Workflow Core skills, agents, or `.github/user-interaction.md`.
- **Covers:** R141, R143 (target-activity stop), Q-no-everyday-cost-for-retire-product, Q-read-only-blast-radius
- **Invariants:**
  - `C` = `.github/tools/workflow-core`; `B` = `.github/skills/retire-product/scripts/blast-radius.mjs`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; run from the Project Repo root.
  - Scripts import sibling helpers via relative paths (`../../pull-work/scripts/branch.mjs`, `../../pull-work/scripts/tracked-docs.mjs`, `../../pull-work/scripts/reconcile-check.mjs`) so they resolve identically in copy and Home layouts.
  - Tests read skill text only through stable markers (paths, commands, headings, exact labels). Never assert on whole sentences.
  - Never edit `.workflow/specs/`, `.workflow/sessions/`, `.workflow/language.md`, another `Product`'s `plan.md`, or any path under `language-addons/`.
  - No file under `.github/skills/`, `.github/agents/`, or `.github/hooks/` spells the literal Project Repo agent-instructions file name (locked `[R22-03]`), a mutation tool name, or stale terms (`coder`, `delegate`).
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R141-01]`, `[R143-01]`, `[Q-read-only-blast-radius]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
  - git fixtures: temp repos from `C/support/harness.mjs` `tempRepo()` (`git init -b main`) with local `user.name` / `user.email`; scripts run with `repo.run(<script>, args)`.
- **Not expressible:**
  - R141 @ `/retire-product` interactive approval loop (asking one question, reprinting after each row change, ending on `approve`, `cancel`, or `retire-cancelled` in a non-interactive run): agent behavior; deterministic plan generation, `--override` reprinting, read-only guarantee, and skill markers are tested in `[R141-01]`–`[R141-08]` and `[Q-read-only-blast-radius]`.
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-16.md R141-01 R141-02 R141-03 R141-04 R141-05 R141-06 R141-07 R141-08 R143-01 Q-read-only-blast-radius Q-no-everyday-cost-for-retire-product`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: skipped - no Mutation Config at mutation.workflow.json

## S01 - `blast-radius.mjs` validates preconditions and builds the read-only blast-radius plan

- **Kind:** build
- **Goal:** `node .github/skills/retire-product/scripts/blast-radius.mjs` checks all R141 and R143 target-activity preconditions, computes the default Move/Keep/Drop/Unfinished-work/Leftover-references plan, applies `--override` row changes, and leaves the repo untouched.
- **Depends on:** none
- **Tier:** senior - creates a new CLI/library script with git precondition checks, spec/Oracle parsing, touchpoint sorting, leftover-reference scanning, and P17-reusable exports
- **Review:** required - no mutation gate; creates a shared structure P17 builds on
- **Scenarios:**
  - R141-01: Given clean `main` with outgoing `glossary-alignment` (machine-read `R32` touching `.github/skills/work-planner/SKILL.md`, prose-only `R33` touching only `docs/guide.md`, mixed suite `tests/ga/s01.test.mjs` holding `[R32-01]` and `[R33-01]`), two targets `workflow-core` and `other-prod` (where `workflow-core` shares more touchpoints with `R32`), a `Tracked Doc` tagged `glossary-alignment, other-prod`, and references in `.workflow/specs/workflow-core-spec.md` (sweep), `.workflow/adr/0001.md` (report), `.workflow/incubations/idea.md` (report), `docs/research/note.md` (report), a sibling-locked test (report), and `.workflow/sessions/s1.md` (excluded), when `node B plan glossary-alignment into workflow-core, other-prod` runs, then it exits 0 printing the exact R141 sections with `R32` and `tests/ga/s01.test.mjs` moved to `workflow-core`, `R33` + spec + plan folder dropped, Keep tag rewritten without duplicates, and `sweep`/`report` rows classified accurately.
  - R141-02: Given clean `main` with outgoing `calc` (0 targets), `docs/walkthrough.md` tagged `calc, workflow-core`, `docs/only-calc.md` tagged `calc`, an outgoing `Oracle` path `tests/shared/a.test.mjs` also inside `workflow-core`'s `Oracle`, and an unshared `Oracle` `tests/calc`, when `node B plan calc` runs, then it exits 0 printing `Retire calc (no resting target)`, `Move:` with `- none`, `Keep:` with `- docs/walkthrough.md: tag calc, workflow-core -> workflow-core`, `- docs/only-calc.md: tag removed`, and `- tests/shared/a.test.mjs: locked by workflow-core`, and `Drop:` with spec, plan folder, all `R#`s, and `tests/calc`.
  - R141-03: Given outgoing `calc` with `Next: plan P06`, a Phase `P05` `in progress`, 2 `## Carry-forward` bullets, and a local branch `workflow/calc-p05`, when `node B plan calc` runs, then `Unfinished work:` lists `Next: plan P06`, `P05`, `2`, and `workflow/calc-p05`; given `Next: done`, no active Phase, no Carry-forward, and no unlanded branch, `Unfinished work:` prints `- none`.
  - R141-04: Given a valid fold plan, when `node B plan glossary-alignment into workflow-core, other-prod --override "R32 -> drop" --override "tests/ga/s01.test.mjs -> move other-prod"` runs, then `R32` moves to `Drop:` and `tests/ga/s01.test.mjs` moves to `other-prod`; given an invalid override (`--override "bad"` or moving to a non-target), it exits 2 with usage on stderr.
  - R141-05: Given missing/malformed args, `calc into calc`, or an unknown outgoing/target slug, when `node B plan ...` runs, then missing/malformed exits 2 printing `Usage: /retire-product <slug> [into <target>[, <target>...]]` on stderr, `self-target` exits 3 with `self-target`, and `unknown-product` exits 3 with `unknown-product`, the unknown slug, and the list of existing `Product`s (failure).
  - R141-06: Given a dirty tree (`notes.txt`), `HEAD` on `workflow/other-p01`, a detached `HEAD`, a missing `main` branch, or a merge in progress, when `node B plan calc` runs, then each exits 3 before printing any plan with `dirty-tree` (grouped by folder), `not-on-main`, `detached-head`, `missing-main`, or `merge-in-progress` respectively (failure).
  - R141-07: Given target `workflow-core` whose `reconcile-check status workflow-core` is `changed`, when `node B plan calc into workflow-core` runs, then it exits 3 with `target-unreconciled` and `/work-planner workflow-core` (failure).
  - R143-01: Given target `workflow-core` whose `## Phases` table has `P13` `in progress` (or `gating`), when `node B plan calc into workflow-core` runs, then it exits 3 with `target-mid-phase`, `workflow-core`, `P13`, and its `Next` line before printing any plan (failure).
  - Q-read-only-blast-radius: Given any `node B plan` invocation (valid fold, `--override`, or precondition failure), `git status --porcelain`, `HEAD`, and `git branch` are identical before and after the run.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p16-s01.test.mjs`
- **Files:** create `.github/skills/retire-product/scripts/blast-radius.mjs`
- **Patterns:**
  - `.github/skills/behavior-spec/scripts/placement.mjs:6 - SLUG_RE, listExistingSpecs, and CLI guard`
  - `.github/skills/pull-work/scripts/branch.mjs:7 - BranchStop, checkHead, changedPaths, folderLines, git`
  - `.github/skills/pull-work/scripts/tracked-docs.mjs:43 - findTagged(slugs) and TAG_RE`
- **Decisions:**
  - CLI: `node .github/skills/retire-product/scripts/blast-radius.mjs plan <slug> [into <t1>[, <t2>...]] [--override "<expr>" ...] [--json]`; exit 0 ok, 2 usage (`Usage: /retire-product <slug> [into <target>[, <target>...]]` on stderr), 3 stop (prints `<stop-code>: ...` on stdout). Exports: `parseArgs`, `checkPreconditions`, `buildPlan`, `applyOverrides`, `formatPlan`.
  - Precondition order: args (`usage`) -> `checkHead` (`detached-head` / `missing-main` / `merge-in-progress`) -> branch `main` or `workflow/retire-<slug>` (`not-on-main`) -> `changedPaths()` (`dirty-tree` + `folderLines`) -> `self-target` -> `unknown-product` -> target `## Phases` `in progress|gating` (`target-mid-phase` naming target, Phase, `Next` line) -> `reconcile-check.mjs status <target>` != `unchanged` (`target-unreconciled` printing `/work-planner <target>`).
  - Default sort: parse `### R<n> - <title>` from outgoing spec. An `R#` citing at least one human-facing prose path (`README.md` or `docs/*.md`, excluding `.github/skills/` and `.workflow/`) and 0 machine-/agent-read paths or commands (`.github/`, `.workflow/`, `language-addons/`, `*.mjs|js|ts|json|ps1|sh`, `/<cmd>`) -> Drop; otherwise with 0 targets -> Drop, with 1+ targets -> Move to target spec sharing most distinct backticked touchpoint tokens (ties to first target).
  - Suites & shared Oracle: read `- Oracle:` backticked paths from every `plan.md`. Any outgoing Oracle path (or tracked file inside it) covered by another `Product`'s Oracle -> `Keep: - <path>: locked by <other-slug>`. Remaining tracked files under outgoing Oracle: match `R(\d+)-\d+`; if any belongs to a Move `R#`, Move to the target with most matching Move `R#`s (ties to first target) at `<targetTestDir>/<slug>-<basename>` (`<targetOracle>/acceptance` if tracked files exist there, else `<targetOracle>`); else Drop (collapse to `- <oraclePath>` when every tracked file under that Oracle path is dropped).
  - Leftover references: `git grep -n -I -F` for `[slug, `${slug}-spec.md`, `.workflow/plans/${slug}`, ...outgoingOraclePaths]`, excluding `.workflow/sessions/**`, Drop paths, moved suite paths, and the `TAG_RE` line of Keep docs. Files under `.workflow/adr/`, `.workflow/incubations/`, `docs/research/`, or another `Product`'s Oracle -> `- report`; all others -> `- sweep`. Format: `- <path> (<n>): lines <a>, <b>, ... - <sweep|report>`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; write any file or mutate git state; add dependencies; spell the literal Project Repo agent-instructions file name or any mutation tool name.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R141-01, R141-02, R141-03, R141-04, R141-05, R141-06, R141-07, R143-01, Q-read-only-blast-radius; 9 target tests run.
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.

## S02 - `/retire-product` skill wires blast-radius plan, approval loop, and on-demand isolation

- **Kind:** build
- **Goal:** `.github/skills/retire-product/SKILL.md` exposes `/retire-product` on demand in both Harnesses and layouts, runs `blast-radius.mjs`, runs the approval/override loop without modifying anything before `approve`, and leaves every other Workflow Core skill, agent, and `.github/user-interaction.md` untouched.
- **Depends on:** S01
- **Tier:** junior - mirrors existing skill frontmatter, `Question rules`, `Core paths`, and script-invocation markers
- **Review:** required - test literal in product code
- **Scenarios:**
  - R141-08: Given `.github/skills/retire-product/SKILL.md`, when inspected for stable markers, then it has YAML frontmatter (`name: retire-product`, `user-invocable: true`), `Question rules: follow \`.github/user-interaction.md\`.`, the `Core paths:` line with `WORKFLOW_HOME`, invokes `node .github/skills/retire-product/scripts/blast-radius.mjs plan`, documents the approval choices (`approve`, `cancel`, `-> move`, `-> keep`, `-> drop`, `--override`, `retire-cancelled`), and forbids modifying files or branches before `approve`.
  - Q-no-everyday-cost-for-retire-product: Given all files under `.github/skills/**` (excluding `.github/skills/retire-product/**`), `.github/agents/*.agent.md`, and `.github/user-interaction.md`, when scanned, then 0 files mention `retire-product` or `Retire Product`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p16-s02.test.mjs`
- **Files:** create `.github/skills/retire-product/SKILL.md`
- **Patterns:**
  - `.github/skills/behavior-spec/SKILL.md:1 - frontmatter, Question rules, and Core paths line`
- **Decisions:**
  - Frontmatter: `name: retire-product`, concise `description`, `argument-hint: "<slug> [into <target>[, <target>...]]"`, `user-invocable: true`.
  - Include the exact `Question rules:` and `Core paths:` lines from `.github/skills/behavior-spec/SKILL.md:10-11`.
  - Sections: `## Blast-Radius Plan` (runs `node .github/skills/retire-product/scripts/blast-radius.mjs plan <arguments>`, relays exit 2/3 verbatim and stops with zero changes), `## Approval` (one question: `approve`, `cancel`, or row changes `<row> -> move <target>`, `-> keep`, `-> drop`; reruns `blast-radius.mjs plan ... --override "<expr>"` and reprints after each change; `cancel` or non-interactive stops as `retire-cancelled` with zero changes; no file or branch changes before `approve`).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other file under `.github/skills/`, `.github/agents/`, or `.github/user-interaction.md`; spell the literal Project Repo agent-instructions file name or any mutation tool name.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R141-08, Q-no-everyday-cost-for-retire-product; 2 target tests run.
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.

## S03 - Support `-> keep` overrides in `blast-radius.mjs`

- **Kind:** fix
- **Goal:** `blast-radius.mjs` accepts `<row> -> keep` overrides in `parseOverrideExpr`, `applyOverrides`, and `formatPlan` so `SKILL.md` approval row-change overrides work end to end.
- **Depends on:** S01, S02
- **Tier:** senior - updates `blast-radius.mjs` override parsing, plan mutation, and formatting while preserving P17 exports and all existing tests
- **Review:** required - review-driven fix card
- **Restores:** `review - parseOverrideExpr rejects -> keep overrides offered by SKILL.md`
- **Files:** edit `.github/skills/retire-product/scripts/blast-radius.mjs`
- **Patterns:**
  - `.github/skills/retire-product/scripts/blast-radius.mjs:36 - parseOverrideExpr, applyOverrides, and formatPlan`
- **Decisions:**
  - `parseOverrideExpr` accepts `keep` (`<row> -> keep`) alongside `drop` and `move <target>`.
  - `applyOverrides` supports `action === 'keep'` for `suite`, `r`, and `keep` (Tracked Doc) rows, moving them out of `Move:`/`Drop:` into `Keep:` (or preserving Tracked Doc keep entries).
  - `formatPlan` renders kept `r` and `suite` items under `Keep:` and excludes kept suites from `Drop:` (updating collapsed Oracle drop entries accordingly).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; break any existing `R141-*`, `R143-01`, or `Q-read-only-blast-radius` test.
- **Done when:** `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs"` exits 0
- **Stop and report if:** a file outside `Files` must change; same failure after 3 attempts.
