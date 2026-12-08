# P12 - Branch Landing, ref-sync, and main..HEAD diff scoping

- **Outcome:** When every `Product` modified on a `Working Branch` is green, `/pull-work` syncs a moved `main`, offers `Branch Landing` as one `approve` / `hold` Checkpoint, and on `approve` squash-merges onto `main`, deletes the branch, and syncs `Tests locked` / `Reconciled` in one commit; while a sibling is mid-Phase it holds with no question. On a `Working Branch`, Gate mutation and Review diff against `main`, and `Phase base` becomes legacy.
- **Covers:** R135, R134 (pre-landing sync), R137, R23 (Branch Landing), R92 (Branch Landing), R93 (Branch Landing routing), R136 (`Reconciled: M` after landing), Q-checkpoint-cost (Branch Landing), Q-clean-plan-closing-overhead (Branch Landing), Q-zero-manual-branch-or-ref-cleanup
- **Invariants:**
  - `C` = `.github/tools/workflow-core`; `L` = `.github/skills/pull-work/scripts/land.mjs`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Scripts run from the Project Repo root, spawn `git` and `node` with `spawnSync` and no shell, and import only from `node:` modules and sibling Core scripts.
  - Branch trust boundary: no script runs `git stash`, `git push`, `git worktree`, `git merge --abort`, `git switch --force`, `--no-verify`, or a merge-conflict resolution. The only `git reset` is `git reset --hard HEAD` on `main` right after a rejected squash commit (S04), when the tree was clean before the squash.
  - `route.mjs` exit 0 stdout stays exactly one JSON line `{"command","slug","bug","mode","next"}`; notes go to stderr.
  - `guard-locked-tests.mjs` and `reconcile-check.mjs` are not edited. Refs written by `L` are `git rev-parse --short=7 <sha>` output (7-40 hex).
  - Tests read skill text only through stable markers (paths, commands, `- **Label:**` and `Label:` line starts, headings, spec-pinned lines). Locked lines kept verbatim: `` `Next` is `done`: give the brief with no Continue line `` and `` with `Next: done`, print no Continue line `` (pull-work, `[Q-clean-plan-closing-overhead]`), `setup-card approval` and the five `- **...:**` Checkpoint labels (user-interaction, `[R23-01]`, `[R23-02]`), the `- **Cost:**` markers `names no items` and `exactly one question`.
  - No file under `.github/skills/`, `.github/agents/`, or `.github/hooks/` contains the literal file name of the Project Repo's agent-instructions file (locked `[R22-03]`); no new file under `.github/` spells a mutation tool name; synthetic add-ons use names such as `fake-mut`.
  - Never edit `.workflow/specs/`, `.workflow/sessions/`, `.workflow/language.md`, another `Product`'s `plan.md`, or any path under `language-addons/`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R135-01]`, `[R134-06]`, `[R137-01]`, `[R93-13]`, `[R92-11]`, `[R23-08]`, `[R136-04]`, `[Q-zero-manual-branch-or-ref-cleanup]`, `[Q-checkpoint-cost-branch-landing]`, `[Q-clean-plan-closing-overhead-branch-landing]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
  - git fixtures: temp repos from `C/support/harness.mjs` `tempRepo()` (`git init -b main`) with local `user.name` / `user.email`; hooks through `git config core.hooksPath <dir>` holding a `#!/bin/sh` script.
- **Not expressible:**
  - R135, R137 @ Harness and layout parity: every landing and diff-scoping action is a Core script or one skill line with no Harness-specific code; no test can run both Harnesses.
  - R135 @ "edits to locked `Oracle` paths are denied against `M`": the guard hook is unchanged and reads `Tests locked`; the black-box proxy is that `Tests locked` names a commit reachable from `main` after landing (`[Q-zero-manual-branch-or-ref-cleanup]`).
  - R135 @ re-verify `Gate` + `Review` after a pre-landing merge, and R135 @ one question with `approve` / `hold`: agent behavior; tested through skill markers only (`[R23-09]`, `[R135-16]`, `[Q-checkpoint-cost-branch-landing]`).
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-12.md R135-01 R135-02 R135-03 R135-04 R135-05 R134-06 R134-07 R93-13 R93-14 R93-15 R93-16 R135-06 R135-07 R135-08 R135-09 R135-10 R136-04 Q-zero-manual-branch-or-ref-cleanup R135-11 R135-12 R135-13 R135-14 R135-15 R137-01 R137-02 R137-03 R137-04 R23-08 R23-09 R92-11 R92-12 R135-16 Q-checkpoint-cost-branch-landing Q-clean-plan-closing-overhead-branch-landing R93-17 R93-18`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: skipped - no Mutation Config at mutation.workflow.json

## S01 - Landing status and pre-landing main sync

- **Kind:** build
- **Goal:** `land.mjs status` reports whether the `Working Branch` is ready for `Branch Landing` (all modified `Product`s green) or held by a mid-Phase sibling, and `land.mjs sync <slug>` merges a moved `main` before the Checkpoint.
- **Depends on:** none
- **Tier:** senior - creates `land.mjs`, the shared landing library S02-S04 build on
- **Review:** required - test literal in product code
- **Scenarios:**
  - R135-01: Given `main` with `calc` (spec, plan `Next: plan P02`, P01 `completed`, `Reconciled` = spec commit) and clean `workflow/calc-p02` with one commit that adds a P02 row `completed` and sets `Next: done`, when `node L status` runs, then it exits 0 with stdout exactly `Branch Landing ready on workflow/calc-p02:`, `- calc: completed P02; green; Next: done`, `main moved ahead: no`, `On approve: squash-merge onto main as "feat(calc): land P02", delete workflow/calc-p02, then commit plan ref updates when a Plan needs them.`
  - R135-02: Given the same branch also changes `.workflow/plans/tax/plan.md` to `Next: P11 S02` (P11 `in progress`), when `node L status` runs, then it exits 3 with stdout exactly `Landing held (sibling-mid-phase): workflow/calc-p02 stays open.` and `- tax: Next: P11 S02`, and `HEAD`, `main`, and `git status --porcelain` are unchanged (failure).
  - R135-03: Given the branch's `calc` plan has `Next: carry-forward` and a `## Carry-forward` entry, when `node L status` runs, then it exits 0 and lists `- calc: completed P02; green; Next: carry-forward`; given instead `Next: carry-forward P03`, it exits 3 listing `- calc: Next: carry-forward P03`.
  - R135-04: Given the branch edits `calc-spec.md` after the plan's `Reconciled` commit, when `node L status` runs, then it exits 3 listing `- calc: Next: done` (unreconciled spec is mid-Phase); given a branch that only adds `.workflow/specs/tax-spec.md` (no tax Plan) beside a green `calc`, it exits 0 and lists `- tax: spec only; no Plan`.
  - R135-05: Given `HEAD` on `main`, or on `workflow/calc-p02` with no commit ahead of `main`, when `node L status` runs, then it exits 4 with stdout exactly `Nothing to land: HEAD is on main.` (respectively `Nothing to land: workflow/calc-p02 has no commits ahead of main.`) (failure).
  - R134-06: Given clean green `workflow/calc-p02` and a later `main` commit changing only `README.md`, when `node L sync calc` runs, then it exits 0 with stdout starting `Merged main into workflow/calc-p02 (`, `HEAD`'s subject is `chore: merge main into workflow/calc-p02`, and a following `node L status` prints `main moved ahead: no`; when `main` has not moved, stdout is exactly `main not moved: no merge needed.` and `HEAD` is unchanged.
  - R134-07: Given clean `workflow/calc-p02` and a `main` commit editing the same line of `src/parser.mjs`, when `node L sync calc` runs, then it exits 3 with stdout exactly `Merge conflict stops /pull-work: main did not merge cleanly into workflow/calc-p02.`, `- src/parser.mjs`, `Resolve the conflicts, commit the merge, then rerun /pull-work calc.`; `MERGE_HEAD` exists and `main` is unchanged (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p12-s01.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/land.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/branch.mjs:92 - syncMain`; `.github/skills/pull-work/scripts/branch.mjs:144 - CLI entry and BranchStop to exit 3`; `.github/skills/pull-work/scripts/route.mjs:100 - runSibling reconcile-check status`
- **Decisions:**
  - CLI: `node land.mjs <status|sync <slug>|land <slug> [--subject <text>]>`; bad usage prints `usage: node land.mjs <status|sync <slug>|land <slug> [--subject <text>]>` on stderr, exit 2; stop lines on stdout, exit 3; nothing to land exit 4; other errors on stderr, exit 1. `land` is S03's; S01 leaves it printing the usage line.
  - Exports: `modifiedProducts()` -> sorted unique slugs from `git diff --name-only main...HEAD` paths `.workflow/plans/<slug>/...` and `.workflow/specs/<slug>-spec.md`; `productState(slug)` -> `{ slug, hasPlan, next, green, completed }`; `landingState()` -> `{ branch, ahead, products, ready, held }`; `landingReady()` -> boolean (not `main`, `git rev-list --count main..HEAD` > 0, at least one modified Product, all green); `landSubject(products, branch)`.
  - Green: no plan file -> green (`spec only; no Plan`). Otherwise green when no `## Phases` table row has third cell `in progress` or `gating`, `Next` matches `^(done|plan P\d+|carry-forward)$`, and `node reconcile-check.mjs status <slug>` (sibling) prints `unchanged`.
  - `completed`: Phase IDs whose row is `completed` at `HEAD` and not `completed` in `git show main:.workflow/plans/<slug>/plan.md` (missing file -> none), ascending; printed `P02` or `P02, P03`; none -> `completed none`.
  - `landSubject`: Products with completed Phases; one -> `feat(<slug>): land PNN` or `feat(<slug>): land PNN-PMM` (lowest-highest); 2+ -> `feat: land <slug> <range>, <slug> <range>` sorted by slug; 0, or over 100 characters -> `feat: land <branch>`.
  - `main moved ahead`: `yes` when `git merge-base --is-ancestor main HEAD` exits non-zero.
  - `sync`: exit 4 lines as `status`; a dirty tree exits 3 with `Uncommitted changes stop Branch Landing on <branch>:`, `folderLines`, `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /pull-work <slug>.`; otherwise call `syncMain('pull-work', slug, branch)` from `branch.mjs`.
- **Do not:** edit `branch.mjs`, `route.mjs`, or `C/tests/**`; write any file other than through `git merge`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R135-01 to R135-05, R134-06, R134-07; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S02 - Route /pull-work to Branch Landing on an all-green Working Branch

- **Kind:** build
- **Goal:** `route.mjs pull-work` returns mode `landing` on a `Working Branch` with unlanded commits whose modified `Product`s are all green, instead of the planning-due redirect or the plan-complete stop.
- **Depends on:** S01
- **Tier:** junior - one call into S01's `landingReady()` at a pinned spot
- **Review:** required - changes the `route.mjs` public interface (new `mode`)
- **Scenarios:**
  - R93-13: Given clean green `workflow/calc-p02` one commit ahead of `main` with `Next: done`, when `route.mjs pull-work calc` runs, then it exits 0 with stdout exactly `{"command":"pull-work","slug":"calc","bug":null,"mode":"landing","next":"done"}`.
  - R93-14: Given the same branch with `Next: plan P03`, when `route.mjs pull-work calc` runs, then JSON `mode` is `landing` and stdout has no `Planning is due` line.
  - R93-15: Given `workflow/calc-p02` at the same commit as `main` with `Next: plan P03`, when `route.mjs pull-work calc` runs, then it exits 3 with `Planning is due for calc: Next: plan P03.` (failure boundary: no unlanded commits).
  - R93-16: Given the branch also sets `tax` to `Next: P11 S02` (`in progress`) and `calc` to `Next: plan P03`, when `route.mjs pull-work calc` runs, then it exits 3 with `Planning is due for calc: Next: plan P03.`; given `calc` `Next: done` instead, stdout is `The calc Plan is complete (Next: done).` (failure: sibling mid-Phase).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p12-s02.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/route.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/route.mjs:317 - the pull-work block after describePlan`
- **Decisions:**
  - Import `landingReady` from `./land.mjs`. In `route()`, for `pull-work` right after `describePlan`: when `branch !== 'main'` and `landingReady()` is true, skip `planningDueReason` and the active-work-on-main stop, run `checkCleanTree(command, slug, plan.next)`, and return mode `landing`. Otherwise the existing flow is unchanged.
  - `/work-planner` routing is unchanged.
- **Do not:** edit `land.mjs`, `branch.mjs`, or `C/tests/**`; change any existing output line
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R93-13 to R93-16; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S03 - Squash-merge, delete the Working Branch, and sync plan refs

- **Kind:** build
- **Goal:** `land.mjs land <slug>` squash-merges an all-green `Working Branch` onto `main` as `M`, deletes the branch only after `M` succeeds, and commits `Tests locked` / `Reconciled` updates in one ref-sync commit only when a Plan needs them.
- **Depends on:** S01
- **Tier:** senior - destructive git sequence with ordering rules
- **Review:** required - test literal in product code
- **Scenarios:**
  - R135-06: Given standard-lane green `workflow/calc-p02` (`Tests locked: \`<lock7>\``, `Next: done`, P02 completed on the branch, no spec edit), when `node L land calc` runs, then it exits 0; `main~1` subject is `feat(calc): land P02` (`M`), `main` subject is `docs(calc): sync plan refs after landing`, `main`'s plan has `- Tests locked: \`<M7>\``, `git branch --list workflow/calc-p02` is empty, `HEAD` is `main`, and stdout is `Landed: <M7> feat(calc): land P02`, `Ref sync: <R7> docs(calc): sync plan refs after landing`, `Deleted branch: workflow/calc-p02`.
  - R135-07: Given small-lane `workflow/calc-p01` with `- Tests locked: none (small lane)`, no `Phase base`, and no spec edit, when `node L land calc` runs, then `main`'s subject is `feat(calc): land P01`, its plan still has `none (small lane)`, stdout has `Ref sync: none`, and the branch is deleted.
  - R135-08: Given `workflow/shared-p11` completing `calc` P02 and `tax` P11, both green with hex `Tests locked`, when `node L land calc` runs, then `main~1` is `feat: land calc P02, tax P11` and `main` is `docs: sync plan refs after landing` updating both plans to `<M7>`.
  - R135-09: Given green `workflow/calc-p02` with `Next: carry-forward` and one `## Carry-forward` bullet, when `node L land calc` runs, then `main`'s plan keeps `- Next: carry-forward` and the bullet verbatim.
  - R135-10: Given `workflow/calc-p02` completing P02 and P03 whose plan has `- Phase base: \`<sha of a branch-only commit>\``, when `node L land calc` runs, then `M` is `feat(calc): land P02-P03` and `main`'s plan has no `- Phase base:` line.
  - R136-04: Given the branch commits a `calc-spec.md` edit and sets `Reconciled` to that branch commit, when `node L land calc` runs, then `main`'s plan has `- Reconciled: \`<M7>\`` and `reconcile-check.mjs status calc` on `main` prints `unchanged`.
  - Q-zero-manual-branch-or-ref-cleanup: After R135-06, `git worktree list --porcelain` lists 1 worktree, `git for-each-ref refs/heads/workflow/` prints nothing, `git merge-base --is-ancestor <Tests locked> main` exits 0, and `git status --porcelain` is empty.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p12-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/land.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/land.mjs - landingState and landSubject (S01)`
- **Decisions:**
  - `land <slug> [--subject <text>]`: preconditions (S04 owns their stop lines) then: record `pre` = `git rev-parse main`; `git switch main`; `git merge --squash <branch>`; `git commit -m <subject>` (`--subject` text, else `landSubject`); `git branch -D <branch>`.
  - Ref-sync, for each modified Product with a plan file, on `main`: replace `` - Tests locked: `<hex>` `` with `<M7>` (never a non-hex value); replace the `Reconciled` hex with `<M7>` when `.workflow/specs/<slug>-spec.md` is in `git diff --name-only <pre> M` or `git merge-base --is-ancestor <Reconciled> <pre>` exits non-zero; delete a `- Phase base:` line whose sha is not an ancestor of `<pre>`. Write only changed files, keeping line endings.
  - One or more changed plans: `git add` them, `git commit -m` `docs(<slug>): sync plan refs after landing` (one plan) or `docs: sync plan refs after landing` (2+). None: no commit, `Ref sync: none`.
  - `<X7>` is `git rev-parse --short=7 <X>`.
- **Do not:** edit `route.mjs`, `branch.mjs`, or `C/tests/**`; push, force, or pass `--no-verify`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R135-06 to R135-10, R136-04, Q-zero-manual-branch-or-ref-cleanup; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S04 - Landing stops: hook rejections, moved main, unready branch

- **Kind:** build
- **Goal:** `land.mjs land` refuses to touch `main` when the branch is dirty, unready, or behind a moved `main`, restores `main` and keeps the branch when a hook rejects `M`, and leaves updated plans on disk when a hook rejects the ref-sync commit.
- **Depends on:** S03
- **Tier:** senior - restore path after a rejected squash commit needs care
- **Review:** required - test literal in product code
- **Scenarios:**
  - R135-11: Given green `workflow/calc-p02` and a `pre-commit` hook that prints `blocked by policy` and exits 1 when the current branch is `main`, when `node L land calc` runs, then it exits 5; stdout starts `Landing stopped (hook-rejected): main stays at <pre7>; workflow/calc-p02 is kept.` and holds `blocked by policy`; `main` is `<pre>`, `HEAD` is `workflow/calc-p02`, `git status --porcelain` is empty, and `git rev-parse --git-path SQUASH_MSG` names no file (failure).
  - R135-12: Given a `commit-msg` hook rejecting subjects that start `feat(calc): land`, when `node L land calc --subject "feat(calc): ship P02"` runs, then it exits 0 and `main~1`'s subject is `feat(calc): ship P02`.
  - R135-13: Given a `commit-msg` hook rejecting subjects containing `sync plan refs`, when `node L land calc` runs, then it exits 6; `main~1` is `<pre>`, `main` is `feat(calc): land P02`, the branch is deleted, stdout starts `Ref sync stopped (hook-rejected): <M7> is on main; these plan files are updated but not committed:` then `- .workflow/plans/calc/plan.md`, and `git status --porcelain` lists only that file, unstaged (failure).
  - R135-14: Given green `workflow/calc-p02` and a later `main` commit not merged into it, when `node L land calc` runs, then it exits 3 with stdout exactly `Landing stopped (main-moved-during-landing): main moved ahead of workflow/calc-p02.` and `Rerun /pull-work calc to re-sync main and re-offer Branch Landing.`; `main`, `HEAD`, and the branch are unchanged (failure).
  - R135-15: Given `workflow/calc-p02` with uncommitted `notes.txt`, when `node L land calc` runs, then it exits 3 with the S01 `Uncommitted changes stop Branch Landing on workflow/calc-p02:` lines; given instead a sibling `tax` at `Next: P11 S02`, it exits 3 with the `Landing held (sibling-mid-phase)` lines; given `HEAD` on `main`, it exits 4; in each case `main` and every branch are unchanged (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p12-s04.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/land.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/land.mjs - land and its precondition order (S03)`
- **Decisions:**
  - Precondition order before any write: `Nothing to land` (exit 4), dirty tree, main moved, sibling hold (exit 3).
  - `git commit` for `M` fails: `git reset --hard HEAD` (HEAD is `<pre>`), delete the `SQUASH_MSG` file if present, `git switch <branch>`, print the stop line then the commit's stdout and stderr lines (non-blank), exit 5. Never delete the branch.
  - Ref-sync `git commit` fails: `git restore --staged -- <plans>`, print the stop line, one `- <path>` line per plan, then the commit's output lines, exit 6; the branch stays deleted and `M` stays.
  - Retrying is the skill's job (`--subject` for `M`; `git add` + `git commit -m` for ref-sync); the script makes one attempt.
- **Do not:** edit `route.mjs`, `branch.mjs`, or `C/tests/**`; run `git reset` in any other place or form
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R135-11 to R135-15; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; hooks cannot run in the temp repo; the same failure after 3 attempts

## S05 - Diff Gate mutation and Review against main; Phase base becomes legacy

- **Kind:** build
- **Goal:** On a `Working Branch`, `mutation-run.mjs` passes `merge-base(main, HEAD)` as `--since` and Review diffs `main...HEAD` over the pending Cards' `Files`; `Phase base` is legacy and no longer written by `/work-planner`.
- **Depends on:** none
- **Tier:** junior - pinned one-function change plus pinned text edits
- **Review:** required - test literal in product code
- **Scenarios:**
  - R137-01: Given copy-layout add-on `fake-mut` whose gate script writes its argv to a git-ignored file and prints a valid exit-0 result, `workflow/calc-p02` changing `src/total.mjs`, and a `main` commit touching `src/format.mjs` merged cleanly into the branch, when `mutation-run.mjs calc P02` runs, then the script's last two args are `--since` and the full `git merge-base main HEAD` sha, and `git diff --name-only <that sha> HEAD` lists `src/total.mjs` and not `src/format.mjs`.
  - R137-02: Given the same branch whose plan holds `- Phase base: \`abc1234\``, when `mutation-run.mjs calc P02` runs, then `--since` is the merge-base sha, not `abc1234`; given a branch plan with no `Phase base` line, it runs with no stop.
  - R137-03: `.github/skills/pull-work/SKILL.md` `## Review` has a line containing `git diff main...HEAD -- <those files>` and no line in the file contains `<Phase base>`.
  - R137-04: `.github/skills/work-planner/references/PLAN-FORMAT.md` has a line starting ``- `Phase base` `` containing `legacy`; `.github/skills/work-planner/SKILL.md` has no line containing `` `Phase base` to ``.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p12-s05.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-run.mjs`; edit `.github/skills/pull-work/SKILL.md`; edit `.github/skills/work-planner/SKILL.md`; edit `.github/skills/work-planner/references/PLAN-FORMAT.md`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:61 - phaseBase`; `.github/tools/workflow-core/tests/acceptance/p09-s07.test.mjs:62 - [R126-06] argv fixture`
- **Decisions:**
  - Replace `phaseBase(slug)` in `runGate` with `sinceRef(slug)`: when `git symbolic-ref -q --short HEAD` is not `main` and `git merge-base main HEAD` exits 0, return its trimmed stdout; otherwise return `phaseBase(slug)` unchanged (locked `[R126-06]` runs on `main` and expects `abc1234`).
  - pull-work `## Review` step 2: `git diff <Phase base>..HEAD -- <those files>` becomes `git diff main...HEAD -- <those files>`; nothing else in that line changes.
  - PLAN-FORMAT: the `Phase base` bullet becomes ``- `Phase base` ref (legacy, optional): older plans carry it; `/pull-work` reads it only on `main`; on a Working Branch Gate mutation and Review diff against `main`, and Branch Landing drops a branch-only one``; remove the `- Phase base:` line from the example.
  - work-planner SKILL: Plan step 5 drops `` `Phase base` to `HEAD`, ``; Phase Review step 3 drops `` and set `Phase base` to that commit when the phase is just starting ``.
- **Do not:** edit any `language-addons/` file, `land.mjs`, `route.mjs`, or `C/tests/**`; change any other pull-work line
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R137-01 to R137-04; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S06 - Branch Landing Checkpoint in pull-work and the Checkpoint rules

- **Kind:** build
- **Goal:** `/pull-work` runs `Branch Landing` (sync, status, one `approve` / `hold` question, land) after a Phase completes on an all-green `Working Branch` or on mode `landing`, holds with no question for a mid-Phase sibling, and the Checkpoint rules and `/work-planner` name it.
- **Depends on:** S04, S05
- **Tier:** senior - composes a multi-step procedure in skill text
- **Review:** required - test literal in product code
- **Scenarios:**
  - R23-08: `.github/user-interaction.md` `## Checkpoint` paragraph contains `setup-card approval`, `Phase Review`, `ADR candidate`, `Branch Landing`, and `sibling-mid-phase`, and no line contains `Phase completion is a planned stop with a brief and no question`.
  - R23-09: `.github/skills/pull-work/SKILL.md` has heading `## Branch Landing`; that section contains `land.mjs sync <slug>`, `land.mjs status`, `land.mjs land <slug>`, `--subject`, `` `approve` ``, `` `hold` ``, `Gate`, and `Review`.
  - R92-11: work-planner's `- Never runs:` line contains `Branch Landing`; pull-work's Route table has a row starting `` | `landing` | Branch Landing ``.
  - R92-12: pull-work `## Review` completion paragraph contains `land.mjs status` and `Branch Landing`; the `## Commits` table has rows containing `feat(<slug>): land PNN` and `docs(<slug>): sync plan refs after landing`; `## Escalate Only` has a line containing `Branch Landing`.
  - R135-16: the `## Branch Landing` section has a line containing `hold` and `no Developer`, and a line starting `Branch Landing held:`.
  - Q-checkpoint-cost-branch-landing: user-interaction `- **Cost:**` line contains `names no items`, `exactly one question`, and `` `approve` / `hold` ``.
  - Q-clean-plan-closing-overhead-branch-landing: pull-work keeps `` `Next` is `done`: give the brief with no Continue line `` and the `## Branch Landing` section has a line containing `completion commit` and `M`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p12-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`; edit `.github/user-interaction.md`; edit `.github/skills/work-planner/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:108 - Mutation Fix Rounds: exit-code driven steps`
- **Decisions:**
  - user-interaction: the paragraph lists `Branch Landing` in `/pull-work` as the fourth Checkpoint and replaces the question-free sentence with: Phase completion stops with a brief and no question only while a sibling Product on the Working Branch is mid-Phase (`sibling-mid-phase`). Add `- **Branch Landing:** present the landing summary at once and ask one question: `approve` or `hold`.` Append `, or chooses `approve` / `hold` at Branch Landing,` to the Cost line before `costs`.
  - pull-work Route: add row `` | `landing` | Branch Landing ``; change the phase-completes stop bullet to stop after Branch Landing or a sibling hold. Review completion paragraph: after the completion commit, on a Working Branch, run Branch Landing (`land.mjs status`).
  - `## Branch Landing` (after `## Triage`): 1 `node .github/skills/pull-work/scripts/land.mjs sync <slug>`: exit 3 or 4 prints stdout and stops; a `Merged` line triggers one re-verify: the Gate commands of each modified Plan's latest completed Phase, then `code-review` with `git diff main...HEAD -- <Files of its Review: required Cards>`; a failure sets that Phase `gating`, `Next: triage PNN`, and commits. 2 `land.mjs status`: exit 3 prints the lines, asks no question, brief ends per R92; exit 0 prints the lines and asks one question, `approve` or `hold`; with no Developer to answer, `hold`. 3 `hold`: brief line `Branch Landing held: main is unchanged and <branch> stays open; rerun /pull-work <slug> to re-offer it.` 4 `approve`: `land.mjs sync <slug>` once more (a `Merged` line re-verifies once), then `land.mjs land <slug>`; exit 5 whose hook output faults the message reruns once with `--subject`; exit 6 retries once with `git add` and `git commit -m`; exit 3 prints and stops. State that landing adds only `M` and the ref-sync commit after the completion commit.
  - Commits table: two rows made by `land.mjs`; Escalate Only: `Branch Landing: approve or hold`; work-planner `- Never runs:` adds `Branch Landing`.
- **Do not:** edit any line named in Invariants as locked; edit scripts or `C/tests/**`
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R23-08, R23-09, R92-11, R92-12, R135-16, Q-checkpoint-cost-branch-landing, Q-clean-plan-closing-overhead-branch-landing; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts

## S07 - Take the no-argument landing slug from the modified Products

- **Kind:** build
- **Goal:** `route.mjs pull-work` with no slug on a landing-ready `Working Branch` returns mode `landing` for a `Product` the branch modified, instead of an unmodified candidate or the `No open Plan` stop.
- **Depends on:** S02
- **Tier:** junior - one pinned helper and one pinned call site in `route.mjs`
- **Review:** required - changes `route.mjs` plan selection, a public interface
- **Scenarios:**
  - R93-17: Given `main` with `calc` (spec, plan `Next: plan P02`, P01 `completed`) and clean `workflow/calc-p02` with one commit that adds a P02 row `completed` and sets `Next: done`, when `route.mjs pull-work` runs with no slug, then it exits 0 with stdout exactly `{"command":"pull-work","slug":"calc","bug":null,"mode":"landing","next":"done"}` (today: exit 3 `No open Plan: every Plan is complete.`).
  - R93-18: Given the same branch plus an unmodified `tax` on `main` (spec only, and separately spec plus plan `Next: plan P01`), when `route.mjs pull-work` runs with no slug, then stdout is exactly the R93-17 line with slug `calc` (failure: today it names `tax`).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p12-s07.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/route.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/route.mjs:316 - selectPlan call in route()`; `.github/skills/pull-work/scripts/land.mjs:28 - modifiedProducts`
- **Decisions:**
  - Import `modifiedProducts` beside `landingReady` from `./land.mjs`.
  - Add `function landingSlug()` above `selectPlan`: `const slugs = modifiedProducts(); return slugs.find((s) => existsSync(planPathOf(s))) ?? slugs[0];` (lowest-sorted modified Product with a Plan, else the lowest spec-only one).
  - In `route()`, replace `const slug = selectPlan(parsed);` with: when `command === 'pull-work'`, `parsed.slug === null`, `branch !== 'main'`, and `landingReady()`, `slug = landingSlug()`; otherwise `selectPlan(parsed)`. The S02 block after `describePlan` stays as is.
  - An explicit slug and `/work-planner` routing are unchanged.
- **Do not:** edit `land.mjs`, `branch.mjs`, or `C/tests/**`; change any existing output line
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R93-17, R93-18; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test needs a change; the same failure after 3 attempts
