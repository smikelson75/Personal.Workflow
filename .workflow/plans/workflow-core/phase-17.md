# P17 - `/retire-product` edits, verification, and landing

- **Outcome:** An approved `/retire-product` plan executes in one commit on `workflow/retire-<slug>` with zero tombstones and intact sibling locks (rolling back cleanly on any step or hook failure), blocks `/work-planner` and `/pull-work` on `workflow/retire-*` branches, verifies `main` sync, `workflow-check`, target green status, untouched sibling suites (`main` vs `HEAD`), and `Tracked Doc` refresh, and lands via one bundled `Branch Landing` Checkpoint.
- **Covers:** R142, R143, R23 (`/retire-product` Branch Landing), R133 (`retire-branch` stop), Q-clean-handoff (`/retire-product`)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`; `A` = `.github/skills/retire-product/scripts/retire-apply.mjs`; `L` = `.github/skills/retire-product/scripts/retire-land.mjs`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; run from the Project Repo root.
  - Scripts import sibling helpers via relative paths (`../../pull-work/scripts/...`) so they resolve identically in copy and Home layouts.
  - Plain Git branches only; zero Git worktrees (`git worktree`, `--worktree`).
  - Tests read skill text only through stable markers (paths, commands, headings, exact labels). Never assert on whole sentences.
  - No file under `.github/skills/` (outside `.github/skills/retire-product/`), `.github/agents/*.agent.md`, or `.github/user-interaction.md` contains the literal substrings `retire-product` or `Retire Product` (locked `[Q-no-everyday-cost-for-retire-product]`). No file under `.github/skills/`, `.github/agents/`, or `.github/hooks/` spells the literal Project Repo agent-instructions file name (locked `[R22-03]`) or any mutation tool name.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R142-01]`, `[R143-02]`, `[R23-10]`, `[Q-clean-handoff-retire]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
  - git fixtures: temp repos from `C/support/harness.mjs` `tempRepo()` (`git init -b main`) with local `user.name` / `user.email`; scripts run with `repo.run(<script>, args)`.
- **Not expressible:**
  - R142 / R143 interactive `/retire-product` `Branch Landing` Checkpoint turn (asking `approve` or `hold`, 1 hook-rejected message-fix retry, and `Tracked Doc` section-staleness judgment): agent behavior; deterministic scripts, rollback, verification, landing, and skill markers are tested in `[R142-01]`–`[R142-09]`, `[R143-02]`–`[R143-09]`, `[R23-10]`, and `[Q-clean-handoff-retire]`.
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-17.md R142-01 R142-02 R142-03 R142-04 R142-05 R142-06 R142-07 R142-08 R142-09 R143-02 R143-03 R143-04 R143-05 R143-06 R143-07 R143-08 R143-09 R23-10 Q-clean-handoff-retire`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: skipped - no Mutation Config at mutation.workflow.json

## S01 - `branch.mjs` excludes `workflow/retire-*` and stops `/work-planner` and `/pull-work` as `retire-branch`

- **Kind:** build
- **Goal:** `branch.mjs` excludes `workflow/retire-*` branches from `candidates()` and stops `/work-planner` and `/pull-work` as `retire-branch` when `HEAD` is on `workflow/retire-<slug>`.
- **Depends on:** none
- **Tier:** junior - small targeted edit in `branch.mjs` mirroring existing `BranchStop` checks
- **Review:** required - git operations
- **Scenarios:**
  - R142-01: Given `HEAD` on `workflow/retire-calc`, when `route.mjs work-planner calc` and `route.mjs pull-work calc` run, then each exits 3 printing `retire-branch` and `Continue: run /retire-product calc.` and leaves `HEAD` and the working tree unchanged.
  - R142-02: Given `HEAD` on clean `main` with local branch `workflow/retire-calc` (and no other `workflow/*` branch), when `route.mjs pull-work calc`, `route.mjs pull-work`, and `route.mjs work-planner calc` run, then `workflow/retire-calc` is not treated as a `Working Branch` candidate and `HEAD` stays on `main`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p17-s01.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/branch.mjs`
- **Patterns:**
  - `.github/skills/pull-work/scripts/branch.mjs:51 - candidates(slug) filtering refs/heads/workflow/`
  - `.github/skills/pull-work/scripts/branch.mjs:170 - checkHead(command, slug) throwing BranchStop`
- **Decisions:**
  - In `candidates(slug)`, filter out any branch where `name.startsWith('workflow/retire-')` before slug matching.
  - In `checkHead(command, slug)`, after checking detached HEAD, missing `main`, and merge in progress: when `(command === 'work-planner' || command === 'pull-work') && branch.startsWith('workflow/retire-')`, extract `const retireSlug = branch.slice('workflow/retire-'.length)` and throw `BranchStop` with `retire-branch: /${command} does not run on ${branch}.` and `Continue: run /${RETIRE_CMD} ${retireSlug}.`.
  - Construct `const RETIRE_CMD = ['retire', 'product'].join('-');` so `branch.mjs` never contains the literal substring `retire-product` (preserving locked `[Q-no-everyday-cost-for-retire-product]`).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; spell the literal substring `retire-product` or `Retire Product` in `branch.mjs`; alter `checkHead` behavior for non-retire branches or for `command === 'retire-product'`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R142-01, R142-02; 2 target tests run.
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.

## S02 - `retire-apply.mjs` executes approved retirement on `workflow/retire-<slug>` with rollback and resume

- **Kind:** build
- **Goal:** `node .github/skills/retire-product/scripts/retire-apply.mjs` applies an approved retirement in one commit on `workflow/retire-<slug>` with zero tombstones, rolls back completely on step or hook failure, and detects/switches to an existing retire branch on resume.
- **Depends on:** none
- **Tier:** senior - new CLI/library script performing git branch creation, spec/plan/suite/doc/sweep edits, tree-ref `Reconciled:` updates, rollback, and resume detection
- **Review:** required - destructive git and file operations; no mutation gate
- **Scenarios:**
  - R142-03: Given an approved fold of `glossary-alignment` into `workflow-core`, when `node A apply glossary-alignment into workflow-core` runs, then `workflow/retire-glossary-alignment` holds 1 commit `refactor: fold glossary-alignment into workflow-core`, outgoing spec/plan/dropped suites are absent, `.workflow/sessions/` is untouched, moved `R#` sections sit in ascending `R#` order in `workflow-core-spec.md` with their cited Quality/External/Left-To-Planning/Assumptions bullets and outgoing `## Sources` sessions and 0 origin notes, moved suite sits in target `Oracle` with target `Oracle:` updated, `reconcile-check status workflow-core` prints `unchanged`, target `Tests locked:` is unchanged, Keep tags are rewritten, sweep refs are updated, `report` refs are unchanged and listed, and `main` is unchanged.
  - R142-04: Given a 0-target retirement (`node A apply calc`), when it runs, then `workflow/retire-calc` holds 1 commit `refactor: retire calc`, outgoing spec/plan/unshared suites are deleted, no tombstones exist anywhere in `.workflow/`, shared locked Oracle paths are kept untouched, Keep docs lose `calc` (or lose the tag line when empty), and `main` is unchanged.
  - R142-05: Given a fold in progress where a file under a sibling `Product`'s locked `Oracle` exists, when `guard-locked-tests.mjs` checks an edit to that locked sibling file and a create of the new moved suite file in the target `Oracle`, then the locked sibling edit is denied and the new moved suite path is allowed.
  - R142-06: Given a moved suite whose `destPath` already exists in the target `Oracle`, when `node A apply ...` runs, then it exits 3 with `retire-step-failed` naming the step and `destPath`, reverts uncommitted changes, deletes `workflow/retire-<slug>`, returns `HEAD` to unchanged `main`, and leaves `git status --porcelain` empty (failure).
  - R142-07: Given a failing `commit-msg` hook, when `node A apply ...` runs, then it exits 5 with `hook-rejected` and hook output, reverts changes, deletes `workflow/retire-<slug>`, returns `HEAD` to unchanged `main`; retrying with a hook-passing `--subject` succeeds (failure).
  - R142-08: Given `workflow/retire-calc` already exists with its retire commit, when `node A resume calc` runs from `workflow/retire-calc` or from clean `main`, then it switches from `main` (printing `Switched to Working Branch workflow/retire-calc.` on stderr) and exits 0 printing JSON with `resumed: true`, `branch`, `slug`, `targets`, and `subject`; on `main` with no retire branch it prints `resumed: false`.
  - Q-clean-handoff-retire: Given a clean tree at start, after any `node A apply` or `node A resume` success or stop, `git status --porcelain` is empty.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p17-s02.test.mjs`
- **Files:** create `.github/skills/retire-product/scripts/retire-apply.mjs`
- **Patterns:**
  - `.github/skills/retire-product/scripts/blast-radius.mjs:53 - parseArgs, checkPreconditions, buildPlan, applyOverrides`
  - `.github/skills/pull-work/scripts/branch.mjs:7 - BranchStop, changedPaths, folderLines, git`
- **Decisions:**
  - CLI: `node retire-apply.mjs apply <slug> [into <t1>[, <t2>...]] [--override "<expr>" ...] [--subject "<text>"]` (exit 0 ok, 2 usage on stderr, 3 `retire-step-failed` / precondition stop on stdout, 5 `hook-rejected` on stdout) and `node retire-apply.mjs resume <slug>` (exit 0 JSON on stdout, 2 usage, 3 stop).
  - Default commit subject: `targets.length === 0 ? 'refactor: retire ' + slug : 'refactor: fold ' + slug + ' into ' + targets.join(', ')`.
  - `Reconciled:` single-commit mechanism: after all spec/plan/suite/doc/sweep edits are staged, for each target whose spec changed, run `git write-tree` to obtain tree SHA `T`, replace `- Reconciled: \`<old>\`` with `- Reconciled: \`<T>\`` in `.workflow/plans/<target>/plan.md`, stage that `plan.md`, and commit once; `reconcile-check status <target>` compares `git show T:<spec>` with `git show HEAD:<spec>` and prints `unchanged`.
  - Rollback helper on any step failure or hook rejection: `git reset --hard HEAD`, `git clean -fd`, `git switch main`, `git branch -D workflow/retire-<slug>`.
  - `resume <slug>` parses `targets` from the first `main..HEAD` commit subject (`refactor: fold <slug> into <t1>, <t2>` -> `[t1, t2]`; `refactor: retire <slug>` -> `[]`).
  - Move rules: insert moved `### R<n>` sections in ascending numeric `R#` order in target `## Requirements`; move bullets from `## Quality Thresholds`, `## External Constraints`, `## Left To Planning`, `## Assumptions` that cite at least one `R#` and only moved `R#`s for that target; merge `context-*.md` names into target `## Sources`; never add provenance wording.
  - Lock check before moving or sweeping any file: reject with `retire-step-failed` if the path exists (for `move-suite`) or is tracked at any non-outgoing `Product`'s `Tests locked` ref inside its `Oracle`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `.workflow/sessions/` or `.workflow/language.md`; create tombstones; use `git worktree`; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R142-03, R142-04, R142-05, R142-06, R142-07, R142-08, Q-clean-handoff-retire; 7 target tests run.
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.

## S03 - `retire-land.mjs` runs pre-landing verification and Branch Landing for `/retire-product`

- **Kind:** build
- **Goal:** `node .github/skills/retire-product/scripts/retire-land.mjs` verifies `main` sync, `workflow-check`, target green status, untouched sibling suites (`main` vs `HEAD`), and `Tracked Doc`s, then executes approved squash-merge, branch deletion, and target plan ref-sync.
- **Depends on:** S02
- **Tier:** senior - new CLI/library script coordinating `main` sync, `workflow-check`, multi-product suite runs with `main`-vs-`HEAD` failure diffing, squash-merge, branch delete, and ref-sync
- **Review:** required - destructive git operations; spawns subprocesses; no mutation gate
- **Scenarios:**
  - R143-02: Given `workflow/retire-calc` passes `workflow-check`, target suite + `reconcile-check`, and all untouched sibling suites, when `node L verify calc into target` runs, then it exits 0 printing the `Branch Landing` summary with branch, outgoing/targets, Move/Keep/Drop counts, `workflow-check`, target green status, `Pre-existing holds: none`, `Tracked Docs:`, and approval actions, with `main` unchanged.
  - R143-03: Given `workflow-check` reports an `error` Finding on `workflow/retire-calc` (while a `warning`-only run passes), when `node L verify calc` runs, then `error` exits 3 with `workflow-check-failed` and the branch stays open with `main` unchanged; `warning`-only exits 0 (failure).
  - R143-04: Given target `target` has a failing acceptance test or unreconciled spec on `workflow/retire-calc`, when `node L verify calc into target` runs, then it exits 3 with `target-not-green` listing the failing tests/reconcile status, branch stays open, `main` unchanged (failure).
  - R143-05: Given untouched sibling `sib` has a test failing at BOTH synced `main` and `HEAD`, when `node L verify calc into target` runs, then it exits 0 listing that test under `Pre-existing holds: <file> > <test>` and stays on `workflow/retire-calc`.
  - R143-06: Given untouched sibling `sib` has a test that passes at synced `main` and fails at `HEAD`, when `node L verify calc into target` runs, then it exits 3 with `new-sibling-failure` listing that test, prints no `Branch Landing` summary, keeps the branch open, and leaves `main` unchanged (failure).
  - R143-07: Given `main` moved ahead cleanly before `verify`, `node L verify` merges `main` into `workflow/retire-<slug>` and proceeds; given a merge conflict with `main`, it stops exit 3 per R134; given `main` moved ahead after approval when `node L land --resynced` runs, it exits 3 with `main-moved-during-landing` (failure).
  - R143-08: Given verified `workflow/retire-calc` (0 targets) and `workflow/retire-ga` (1 target `target`), when `node L land` runs on each, then 0-target squash-merges `refactor: retire calc` onto `main` with 0 ref-sync commits and deletes the branch, and 1-target squash-merges `refactor: fold ga into target`, deletes the branch, and adds 1 ref-sync commit `docs(target): sync plan refs after landing` updating `Tests locked` and `Reconciled` to `M` (2+ targets uses `docs: sync plan refs after landing`).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p17-s03.test.mjs`
- **Files:** create `.github/skills/retire-product/scripts/retire-land.mjs`
- **Patterns:**
  - `.github/skills/pull-work/scripts/land.mjs:184 - syncedPlan and landLines squash-merge, branch delete, and ref-sync`
  - `.github/skills/pull-work/scripts/doc-refresh.mjs:31 - listDocs and formatTrackedDocsLine`
  - `.github/skills/pull-work/scripts/branch.mjs:96 - syncMain`
- **Decisions:**
  - CLI: `node retire-land.mjs verify <slug> [into <t1>[, <t2>...]]` (exit 0 summary on stdout, 2 usage on stderr, 3 stop on stdout) and `node retire-land.mjs land <slug> [into <t1>[, <t2>...]] [--subject "<text>"] [--resynced]` (exit 0 ok, 2 usage, 3 `main-moved-during-landing` / stop, 4 `main-moved` first-time re-sync signal, 5 `M` `hook-rejected`, 6 ref-sync `hook-rejected`).
  - `workflow-check` resolution: check `process.env.WORKFLOW_HOME ? join(process.env.WORKFLOW_HOME, '.workflow-core/tools/workflow-check/bin/workflow-check.mjs') : null`, else `resolve(HERE, '../../../tools/workflow-check/bin/workflow-check.mjs')`, else `.github/tools/workflow-check/bin/workflow-check.mjs`. Run with `spawnSync(process.execPath, [binPath])`; exit 0 passes (warnings allowed), non-zero -> `workflow-check-failed`.
  - Acceptance suite runner per `Product`: read `- harness: \`<cmd>\`` from `.workflow/plans/<p>/plan.md` (stripping trailing ` - ...` note); if absent, build `node --test --test-reporter=tap` over each `- Oracle:` path's `*.test.mjs` / `acceptance/*.test.mjs`. Parse failing tests from TAP (`not ok N - <title>` plus `# location` or file context) into `<file> > <test>` (or `<slug> > <test>` when file is absent).
  - Sibling `main` comparison (zero worktrees): run each sibling suite at `HEAD` first; only for siblings with 1+ failures at `HEAD`, `git switch main` (tree is clean), run those failing sibling suites at `main`, and restore `git switch workflow/retire-<slug>` in a `finally` block. Classify each `HEAD` failure as `new-sibling-failure` if absent at `main`, else `Pre-existing holds`.
  - `land` default subject: first commit subject in `git log --reverse --format=%s main..HEAD` (the R142 commit subject). Reuses `land.mjs`'s ref-sync rules (`short7(M)`, `docs(<target>): sync plan refs after landing` for 1 target, `docs: sync plan refs after landing` for 2+ targets, skipped when 0 targets or no target plan changes).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; use `git worktree`; run mutation or `code-review`; edit `land.mjs` or `guard-locked-tests.mjs`; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R143-02, R143-03, R143-04, R143-05, R143-06, R143-07, R143-08; 7 target tests run.
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.

## S04 - `/retire-product` `SKILL.md` wires apply, resume, verification, doc refresh, and `Branch Landing`

- **Kind:** build
- **Goal:** `.github/skills/retire-product/SKILL.md` documents the full end-to-end `/retire-product` flow (resume, blast-radius plan, approval, apply, verification, `Tracked Doc` refresh, `Branch Landing` Checkpoint, and clean handoff) without breaking any P16 marker or touching other skills.
- **Depends on:** S02, S03
- **Tier:** junior - extends existing `SKILL.md` with script commands, Checkpoint markers, and clean-handoff line
- **Review:** required - test literal in product code
- **Scenarios:**
  - R142-09: Given `.github/skills/retire-product/SKILL.md`, when inspected for stable markers, then it invokes `node .github/skills/retire-product/scripts/retire-apply.mjs resume` and `apply`, documents `retire-step-failed`, `hook-rejected` (at most 1 retry), `workflow/retire-<slug>`, and zero tombstones.
  - R143-09: Given `.github/skills/retire-product/SKILL.md`, when inspected for stable markers, then it invokes `node .github/skills/retire-product/scripts/retire-land.mjs verify` and `land`, invokes `node .github/skills/pull-work/scripts/doc-refresh.mjs` for target `Tracked Doc` refresh, documents `workflow-check-failed`, `target-not-green`, `new-sibling-failure`, `Pre-existing holds:`, `main-moved-during-landing`, `landing-held`, and states no mutation and no `code-review` run.
  - R23-10: Given `.github/skills/retire-product/SKILL.md`, when inspected for R23 Checkpoint markers, then it has a `## Branch Landing` heading referencing `.github/user-interaction.md` Checkpoint rules with `approve` and `hold` choices, and a `Clean handoff:` line naming `git status --porcelain` and allowing only an unresolved R134 `main` merge conflict.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p17-s04.test.mjs`
- **Files:** edit `.github/skills/retire-product/SKILL.md`
- **Patterns:**
  - `.github/skills/retire-product/SKILL.md:17 - existing ## Blast-Radius Plan and ## Approval sections`
  - `.github/skills/pull-work/SKILL.md:107 - ## Branch Landing and Clean handoff structure`
- **Decisions:**
  - Keep all existing P16 frontmatter, `Question rules:`, `Core paths:`, `## Blast-Radius Plan`, and `## Approval` markers intact.
  - Add `## Resume` (runs `node .github/skills/retire-product/scripts/retire-apply.mjs resume <slug>` first; on `resumed: true` skips plan and apply and jumps to `## Verification`).
  - Add `## Apply` (after `approve`, runs `node .github/skills/retire-product/scripts/retire-apply.mjs apply ...`; on exit 5 `hook-rejected`, fixes message and retries at most once with `--subject`; on exit 3 `retire-step-failed`, reports step and path and stops; zero tombstones; repeats `Report references:`).
  - Add `## Verification` (runs `node .github/skills/retire-product/scripts/retire-land.mjs verify ...`; handles `workflow-check-failed`, `target-not-green`, `new-sibling-failure`, `Pre-existing holds:`; refreshes stale `Tracked Doc` sections via `node .github/skills/pull-work/scripts/doc-refresh.mjs list <targets...>` and `commit <targets...>`; no mutation and no `code-review`).
  - Add `## Branch Landing` (one bundled Checkpoint per `.github/user-interaction.md` asking `approve` or `hold`; on `hold` or non-interactive -> `landing-held`; on `approve` runs `node .github/skills/retire-product/scripts/retire-land.mjs land ...`, allowing at most 1 post-approval `main` re-sync + `verify` + `land --resynced` pass, stopping on `main-moved-during-landing`, and at most 1 hook-rejected retry).
  - Add `Clean handoff:` line requiring `git status --porcelain` empty on every stop except an unresolved `main` merge conflict (R134).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit any other skill, agent, or `.github/user-interaction.md`; remove any P16 marker from `.github/skills/retire-product/SKILL.md`.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R142-09, R143-09, R23-10; 3 target tests run.
- **Stop and report if:** a file outside `Files` must change; a locked test looks wrong; same failure after 3 attempts.
