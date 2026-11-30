# P05 - Command split: `/work-planner` plans, `/pull-work` executes

- **Outcome:** the Developer runs `/work-planner` for every planning mode and `/pull-work` only for execution; each command decides its mode with one script, prints the pinned `Planning is due`, `Nothing to plan`, and `Continue:` lines, and never does the other command's work.
- **Covers:** R92 (routing, Continue lines), R93, R94, R95 (commit row only), R13 (Continue line, no setup builds), R20 (both commands), R21 (`/work-planner` entry), R23 (Checkpoints run in `/work-planner`), Q-redirect-cost, Q-clean-handoff (`/work-planner` only)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Tests read skill and agent text through markers only: paths, commands, line starts a card names, and the exact output lines the spec pins. Never a whole sentence.
  - Script tests build a git repository with `tempRepo()` from `C/support/harness.mjs`, write `.workflow/` fixtures, commit, and run the script with `repo.run(<script>, args)`.
  - `R` = `.github/skills/pull-work/scripts/route.mjs`. It never writes a file, stages, commits, or dispatches anything.
  - Fixture plan files hold only the header lines a scenario needs (`- Next: ...`, `- Reconciled: \`<sha>\``) and, when a scenario needs phase content, `phase-NN.md` cards with `## SNN - <name>` headings, `- **Kind:**`, `- **Files:**`, and `- **Acceptance tests:**` lines whose paths are in backticks.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R94-01]` or `[Q-redirect-cost]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible (presented at Phase Review):**
  - R92 @ `/work-planner`: runs modes back to back until `Next` is executable - agent runtime behavior; R92-01 pins the stop output and S03 pins the Continue line
  - R13 @ `/work-planner`: continues from the planner's committed `Next` without asking - agent runtime behavior; S03 pins the marker line
  - R21 @ `/work-planner`: classifying a defect as fix, spec gap, or new behavior - model judgment; the existing Defect section markers stay
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-05.md R92 R93 R94 R95 R13 R20 R21 R23 Q-redirect-cost Q-clean-handoff-work-planner`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Retarget locked R13, R20, R21 scenarios to the split

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** locked scenarios that expect `/pull-work` to handle defects, reconcile, or the planner hand-back expect `/work-planner` instead, with scenario IDs unchanged.
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to `coder`
- **Review:** none
- **Restores:** R21-03, R21-04, R21-08, R21-09, R21-10, R20-07, R20-08, R13-03 (R100: locked expectations naming `/pull-work [<slug>] bug: <description>` or `pull-work` loading `work-planner`)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p03-s03.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p03-s04.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p03-s02.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p01-s05.test.mjs`
- **Files:** none
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p03-s04.test.mjs:8 - lineContainingAll marker helper`
- **Decisions:**
  - `[R21-03]`, `[R21-04]`: expected stderr becomes `/work-planner [<slug>] bug: <description>` (parse-args with no `--command` is `pull-work`, whose empty-description usage names `/work-planner`). Script call unchanged.
  - `[R21-08]`: `work-planner` SKILL.md has one line containing `route.mjs work-planner`, `/work-planner [<slug>] bug: <description>`, and `Defect`.
  - `[R21-09]`: `work-planner` SKILL.md has one line containing `bug` and `no plan`.
  - `[R21-10]`: the line starting `| Defect` is read from `work-planner` SKILL.md and contains `docs(<slug>): plan fix PNN`.
  - `[R20-07]`: `work-planner` SKILL.md has one line containing `route.mjs` and `Reconcile`.
  - `[R20-08]`: the line starting `| Reconcile` is read from `work-planner` SKILL.md and contains `docs(<slug>): reconcile spec`.
  - `[R13-03]`: planner `- Run ends:` line contains `Next` and `Continue: run /work-planner <slug> in the main session.`
  - Titles keep their `[ID]` prefix and say the new target file. Every other test in these files is unchanged.
- **Do not:** edit product files; edit any other test file.
- **Done when:** the rewritten tests fail now and the rest of the suite passes; they pass after S02 (R21-03, R21-04) and S03 (the rest).
- **Stop and report if:** an unchanged test in these files must change.

## S02 - parse-args knows its command

- **Kind:** build
- **Goal:** `parse-args.mjs` prints the usage line of the command that invoked it.
- **Depends on:** S01
- **Tier:** delegate - small edit to one existing script with every string pinned
- **Review:** required - test literal in product code
- **Scenarios:**
  - R94-01: Given args `--command work-planner calc bug:   `, when parse-args runs, then it exits 2, stdout is empty, and stderr is exactly the line `/work-planner [<slug>] bug: <description>` (failure)
  - R94-02: Given args `--command work-planner plan v1`, when parse-args runs, then it exits 2 with stderr `/work-planner [<slug>] bug: <description>` (failure)
  - R94-03: Given args `--command pull-work Bad_Slug`, when parse-args runs, then it exits 2 with stderr `/pull-work [<slug>]` (failure)
  - R94-04: Given args `--command pull-work bug:`, when parse-args runs, then it exits 2 with stderr `/work-planner [<slug>] bug: <description>` (failure)
  - R94-05: Given args `--command work-planner calc bug: total ignores negatives`, when parse-args runs, then it exits 0 and stdout is `{"slug":"calc","bug":"total ignores negatives"}`
  - R94-06: Given args `--command nope calc`, when parse-args runs, then it exits 2 with stderr `usage: node parse-args.mjs [--command <work-planner|pull-work>] [<argument text>...]` (failure)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p05-s02.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/parse-args.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/parse-args.mjs:6 - USAGE constant and the three exit-2 branches`
- **Decisions:**
  - When `argv[2]` is `--command`, `argv[3]` is the command and the argument text is `argv.slice(4).join(' ')`; otherwise the command is `pull-work` and the text is `argv.slice(2).join(' ')`.
  - A command other than `work-planner` or `pull-work` (including a missing value) prints the `usage: node parse-args.mjs ...` line from R94-06 and exits 2.
  - `work-planner`: every invalid input prints `/work-planner [<slug>] bug: <description>`.
  - `pull-work`: an empty `bug:` description prints `/work-planner [<slug>] bug: <description>`; an invalid slug (before `bug:` or alone) or other text prints `/pull-work [<slug>]`.
  - Parsing rules, slug regex, and success JSON are unchanged. Update the header comment's Usage line.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; add dependencies; change other scripts.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R94-01..R94-06 plus R21-03, R21-04; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S03 - work-planner and planner hand off through Continue lines

- **Kind:** build
- **Goal:** `work-planner` owns planning Preflight, planning commits, and the `/pull-work` hand-off; the planner hands back to `/work-planner`.
- **Depends on:** S02
- **Tier:** main - rewrites the skill structure P06 and P07 build on
- **Review:** required - no mutation gate
- **Scenarios:**
  - R92-09: Given `work-planner` SKILL.md, then it has a line exactly `Continue: run /pull-work <slug> in a fresh Conversation.`
  - R92-10: Given `work-planner` SKILL.md, then a line starting `- Never runs:` contains `Dispatch`, `Fixture Repair`, `Gate`, `Review`, and `Triage`
  - R94-16: Given `work-planner` SKILL.md, then one line contains `route.mjs work-planner`, `exit 3`, and `exit 4`
  - R95-01: Given `work-planner` SKILL.md, then a line starting `| Phase Review approved (small lane)` contains `test(<slug>): add PNN acceptance tests`
  - R21-12: Given the `### Defect` section of `work-planner` SKILL.md, then its `- Next:` line contains `phase review PNN` and `same run`
  - R13-07: Given `planner.agent.md`, then its `- Never:` line contains `setup Cards`
  - R13-08: Given `work-planner` SKILL.md, then one line contains `planner` and `committed \`Next\``
  - Q-clean-handoff-work-planner: Given `work-planner` SKILL.md, then a line starting `Clean handoff:` contains `git status --porcelain` and `Phase Review`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p05-s03.test.mjs`
- **Files:** edit `.github/skills/work-planner/SKILL.md`; edit `.github/agents/planner.agent.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:52 - Commits section and table to copy the planning rows from`; `.github/skills/pull-work/SKILL.md:19 - Preflight prose being replaced by route.mjs`
- **Decisions:**
  - `work-planner` Preflight is one paragraph: run `node .github/skills/pull-work/scripts/route.mjs work-planner <arguments>`; exit 2 prints stderr and stops; exit 3 prints stdout verbatim and stops; exit 4 asks one question listing each candidate line, then reruns with the chosen slug; exit 0 JSON `mode` picks the mode (`reconcile`, `defect`, `plan`, `setup-build`, `phase-review`, `revise`). After Reconcile, rerun the script. That paragraph also names `/work-planner [<slug>] bug: <description>`, `Defect`, and a `bug` with no plan.
  - Modes run back to back until `Next` is executable, `done`, or an Escalate Only stop; then commit, brief, and end with `Continue: run /pull-work <slug> in a fresh Conversation.`
  - Add `## Commits` with rows `| Plan, Revise, ...`, `| Phase Review approved` (lock + start), `| Phase Review approved (small lane)` -> `test(<slug>): add PNN acceptance tests`, `| setup Card built` -> `build(<slug>): <slice name>`, `| Reconcile` -> `docs(<slug>): reconcile spec`, `| Defect` -> `docs(<slug>): plan fix PNN`, and a `Clean handoff:` line.
  - Contract gets `- Never runs: Dispatch, Fixture Repair, Gate, Review, or Triage, and never dispatches a build, fix, verify, or test-fix Card.`
  - Replace every "hand back to pull-work" and "pull-work's Commits" reference; the Defect heading becomes `### Defect (\`/work-planner [<slug>] bug: <description>\`)`; the Reconcile Trigger names `route.mjs`.
  - Planner: `- Run ends:` states `Next` and ends with `Continue: run /work-planner <slug> in the main session.`; `- Never:` adds `setup Cards`.
  - Keep every marker existing locked tests read in these two files (R13-01..06, R16-04, R17-06..08, R20-09, R21-11, R22-02, R23-05).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `pull-work` files (S07 owns them).
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 8 scenarios above plus R21-08, R21-09, R21-10, R20-07, R20-08, R13-03; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S04 - route.mjs selects the plan and the mode

- **Kind:** build
- **Goal:** `route.mjs` parses arguments, checks the Glossary, selects a plan, and prints the mode or stop lines for both commands.
- **Depends on:** S02
- **Tier:** main - creates the routing script S05 and S06 extend
- **Review:** required - spawns processes; shared structure later cards build on; no mutation gate
- **Scenarios:**
  - R94-07: Given args `work-planner plan v1`, when R runs, then exit 2, stderr `/work-planner [<slug>] bug: <description>`, HEAD unchanged (failure)
  - R94-08: Given no `.workflow/language.md`, when R runs with `work-planner calc`, then exit 3 and stdout is exactly `Missing required Glossary at .workflow/language.md. Run /brain-storm to establish it before continuing with /work-planner.` (failure)
  - R94-09: Given calc's plan `Next: blocked S04` reconciled at the spec's commit, when R runs `work-planner calc`, then exit 0 and stdout `{"command":"work-planner","slug":"calc","bug":null,"mode":"revise","next":"blocked S04"}`
  - R94-13: Given calc's spec committed again after its `Reconciled` sha and `Next: phase review P03`, when R runs `work-planner calc`, then `mode` is `reconcile`
  - R94-14: Given `calc-spec.md` and no calc plan, when R runs `work-planner calc`, then `mode` is `plan` and `next` is null
  - R94-15: Given no spec and no plan, when R runs `work-planner`, then exit 3 and stdout `No Behavior Spec or Plan found. Run /brain-storm to start.` (failure)
  - R92-01: Given `Next: P02 S03` where S03 is `Kind: build`, when R runs `work-planner calc`, then exit 3 and stdout is exactly `Nothing to plan for calc: Next: P02 S03.` then `Continue: run /pull-work calc in a fresh Conversation.`
  - R92-02: Given `Next: done` reconciled at the spec's commit, when R runs `work-planner calc`, then exit 3 and stdout is exactly `The calc Plan is complete (Next: done).`
  - R92-03: Given `Next: P02 S03` (build), when R runs `pull-work calc`, then `mode` is `dispatch`
  - R20-11: Given `Next: done` and no `Reconciled` line, when R runs `work-planner calc`, then `mode` is `reconcile`
  - R20-12: Given calc open (`Next: P02 S03`), `report-spec.md` with no plan, and `old` done and reconciled, when R runs `work-planner`, then exit 4 and stdout lines are `calc\tP02 S03` and `report\tno plan`
  - R20-13: Given a calc plan with no `calc-spec.md`, when R runs `work-planner calc`, then exit 3 and stdout `The spec for calc is missing: run /behavior-spec calc.` (failure)
  - R21-13: Given only calc's plan at `Next: done`, reconciled, when R runs `work-planner bug: total ignores negatives`, then `mode` is `defect`, `slug` is `calc`, and `bug` is `total ignores negatives`
  - R21-14: Given `calc-spec.md` and no calc plan, when R runs `work-planner calc bug: x`, then exit 3 and stdout `No Plan for calc: a defect report needs a Plan.` (failure)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p05-s04.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/route.mjs`; edit `.github/skills/pull-work/scripts/parse-args.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/reconcile-check.mjs:63 - candidate scan and Next line parsing`; `.github/skills/pull-work/scripts/glossary-check.mjs:14 - Glossary message`
- **Decisions:**
  - Revised after a stop: S02's `parse-args.mjs --command work-planner` accepts only `[<slug>] bug: <description>` and rejects a slug alone or no text, so `route.mjs work-planner calc` exits 2. Restore S02's "parsing rules unchanged": both commands parse the same grammar (nothing, a slug alone, or `[<slug>] bug: <description>`); only the usage line printed on an invalid input differs, as S02's Decisions state. R94-01..R94-06 and R21-03, R21-04 must keep passing.
  - Usage `node route.mjs <work-planner|pull-work> [<argument text>...]`; another first argument prints `usage: node route.mjs <work-planner|pull-work> [<argument text>...]` on stderr, exit 2.
  - Step order: (1) spawn sibling `parse-args.mjs --command <cmd> <text>` with `process.execPath`, passing its exit 2 stderr through; (2) Glossary; (3) plan selection; (4) mode. S05 and S06 insert steps; keep each step a named function.
  - Selection: with a slug, use it; `bug` set without slug: candidates are every `.workflow/plans/*/plan.md`; otherwise candidates come from sibling `reconcile-check.mjs candidates`. One candidate is selected; several: exit 4, one line per candidate `<slug>\t<Next value or "no plan">`, sorted by slug; none: R94-15 line when `.workflow/specs/` has no `*-spec.md`, else `No open Plan: every Plan is complete.` exit 3.
  - Slug with neither spec nor plan: `No Behavior Spec or Plan for <slug>.` exit 3. Missing spec with a plan: R20-13 line. Spec status comes from sibling `reconcile-check.mjs status <slug>`.
  - `next` = text after `- Next:` trimmed; parts split on `;` and trimmed.
  - work-planner mode, first match: spec `changed` -> `reconcile`; `bug` -> `defect` (`bug` and no plan -> R21-14 line); no plan -> `plan`; a part `blocked SNN...` -> `revise`; `phase review PNN` -> `phase-review`; `plan PNN` -> `plan`; a part `PNN S..` naming a card whose `## SNN` section in `phase-NN.md` has `- **Kind:** setup` -> `setup-build`; `done` -> R92-02 line; else the R92-01 two lines.
  - pull-work mode (before S05): `done` and unchanged -> R92-02 line; a part `PNN S..` or `running ...` -> `dispatch`; `fixture repair SNN` -> `fixture-repair`; `gate PNN` -> `gate`; `review PNN` -> `review`; `triage PNN` -> `triage`; else `Unrecognized Next for <slug>: <next>.` exit 3.
  - Exit 0 JSON keys in this order: `command`, `slug`, `bug`, `mode`, `next` (null without a plan).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; have `route.mjs` write, stage, or commit files; change scripts other than these two; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 14 scenarios above; 14 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S05 - route.mjs redirects due planning in /pull-work

- **Kind:** build
- **Goal:** `route.mjs pull-work` prints the two pinned redirect lines whenever planning is due, changing nothing.
- **Depends on:** S04
- **Tier:** delegate - adds one step to the S04 structure with every string pinned
- **Review:** none
- **Scenarios:**
  - R93-01: Given `Next: phase review P03` and an untracked P03 test file, when R runs `pull-work calc`, then exit 3, stdout is exactly `Planning is due for calc: Next: phase review P03.` then `Continue: run /work-planner calc in a fresh Conversation.`, and HEAD and `git status --porcelain` are unchanged
  - R93-02: Given args `pull-work calc bug: total ignores negatives`, when R runs, then stdout is `Planning is due: defect report.` then `Continue: run /work-planner calc bug: total ignores negatives in a fresh Conversation.`
  - R93-03: Given args `pull-work bug: fix totals` and no plans, when R runs, then the second line is `Continue: run /work-planner bug: fix totals in a fresh Conversation.`
  - R93-04: Given args `pull-work bug:`, when R runs, then exit 2 and stderr `/work-planner [<slug>] bug: <description>` (failure)
  - R93-05: Given only `report-spec.md` and no plan, when R runs `pull-work`, then stdout is `Planning is due for report: the spec has no Plan.` then the `/work-planner report` Continue line
  - R93-06: Given calc at `Next: done` with its spec committed after `Reconciled`, when R runs `pull-work calc`, then the first line is `Planning is due for calc: the spec changed since the Plan last reconciled.`
  - R93-07: Given `Next: P01 S01` where S01 is `Kind: setup`, when R runs `pull-work calc`, then the first line is `Planning is due for calc: setup Card S01 is not built.`
  - R93-08: Given `Next: plan P04`, then the first line is `Planning is due for calc: Next: plan P04.`
  - R93-09: Given `Next: P02 S05; blocked S04 - pointer missing`, then the first line is `Planning is due for calc: Next: blocked S04.`
  - R93-10: Given no `.workflow/language.md`, when R runs `pull-work calc`, then exit 3 and stdout is the Glossary message ending `before continuing with /pull-work.` (failure)
  - Q-redirect-cost: Given one candidate at `Next: plan P04`, an untracked `notes.txt`, and no slug, when R runs `pull-work`, then exit 3 with exactly the 2 redirect lines, and HEAD, `git status --porcelain`, and every file are unchanged
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p05-s05.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/route.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/route.mjs - the work-planner mode function from S04`
- **Decisions:**
  - pull-work order: parse, Glossary, `bug` redirect, selection, planning-due check, then the S04 execution modes.
  - `bug` redirect runs before selection: line 1 `Planning is due: defect report.`; line 2 `Continue: run /work-planner ` + (`<slug> ` when given) + `bug: <description> in a fresh Conversation.`
  - Planning-due reasons, first match: no plan -> `the spec has no Plan`; spec `changed` -> `the spec changed since the Plan last reconciled`; a part `plan PNN` / `phase review PNN` -> `Next: <part>`; a part `blocked SNN...` -> `Next: blocked SNN`; a `PNN S..` part naming a `setup` card -> `setup Card SNN is not built` (first such ID).
  - Output: `Planning is due for <slug>: <reason>.` then `Continue: run /work-planner <slug> in a fresh Conversation.`, exit 3.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; write, stage, or commit files; change the work-planner path.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 11 scenarios above; 11 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S06 - route.mjs clean-tree check

- **Kind:** build
- **Goal:** `route.mjs` stops on working-tree changes the selected plan does not expect, listing them by folder.
- **Depends on:** S05
- **Tier:** delegate - adds one step to the S04 structure with every rule pinned
- **Review:** required - spawns `git`
- **Scenarios:**
  - R94-10: Given `Next: phase review P03` and an untracked file named on a P03 card's `- **Acceptance tests:**` line, when R runs `work-planner calc`, then `mode` is `phase-review`
  - R94-11: Given `Next: P01 S01`, S01 `Kind: setup` with `- **Files:** create \`scripts/setup.sh\``, and that file untracked, when R runs `work-planner calc`, then `mode` is `setup-build`
  - R94-12: Given `Next: P02 S03`, an untracked `notes.txt`, and a modified committed `src/a.js`, when R runs `work-planner calc`, then exit 3 and stdout is exactly `Uncommitted changes stop /work-planner:`, `- ./: notes.txt`, `- src/: a.js`, `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /work-planner.`, and nothing changes (failure)
  - R94-17: Given `Next: running S03` and S03's `Files` path `src/b.js` modified plus `plan.md` modified, when R runs `pull-work calc`, then `mode` is `dispatch`
  - R94-18: Given `Next: P02 S03` and an untracked `notes.txt`, when R runs `pull-work calc`, then exit 3 and the first line is `Uncommitted changes stop /pull-work:` (failure)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p05-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/route.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/route.mjs - step functions from S04`
- **Decisions:**
  - Changed paths come from `git status --porcelain --untracked-files=all`; a rename keeps the path after ` -> `.
  - work-planner runs the check after selection and before the spec status; pull-work runs it after the planning-due check.
  - Allowed paths: work-planner with a part `phase review PNN`: backticked paths on every `- **Acceptance tests:**` line of `phase-NN.md`; work-planner with a `setup` card named in `Next`: backticked paths on that card's `- **Files:**` line; pull-work with a part `running S..`: `.workflow/plans/<slug>/plan.md` plus backticked paths on those cards' `- **Files:**` lines in the highest-numbered `phase-NN.md`. A changed path is allowed when it equals an allowed path or starts with an allowed path ending in `/`.
  - Output on a disallowed path: `Uncommitted changes stop /<command>:`, then one `- <folder>/: <file>, <file>` line per folder (folder = parent directory, `./` for the root; folders and files sorted), then the recommendation line from R94-12 naming the command; exit 3. List every changed path, allowed or not.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; write, stage, stash, or discard files.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 5 scenarios above; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S07 - pull-work executes only

- **Kind:** build
- **Goal:** `pull-work` routes through `route.mjs`, never loads `work-planner`, and hands planning to `/work-planner` with the pinned Continue line.
- **Depends on:** S06, S03
- **Tier:** main - rewrites the execution skill's structure
- **Review:** required - no mutation gate
- **Scenarios:**
  - R92-04: Given `pull-work` SKILL.md, then no line contains both a whole word `load`, `loads`, or `loading` (any case) and `work-planner`
  - R92-05: Given `pull-work` SKILL.md, then one line contains `route.mjs pull-work`, `exit 3`, and `exit 4`
  - R92-06: Given `pull-work` SKILL.md, then it has a line exactly `Continue: run /work-planner <slug> in a fresh Conversation.`
  - R92-07: Given the `## Brief` section of `pull-work` SKILL.md, then the line `Continue: run /work-planner <slug> in a fresh Conversation.` comes before `Next: run /skill-review to review this Phase's Conversations.`
  - R92-08: Given the `## Route` table of `pull-work` SKILL.md, then no row contains `phase review`, `plan PNN`, or `blocked`
  - R23-07: Given `pull-work` SKILL.md, then one line contains `.github/user-interaction.md`, `## Checkpoint`, `Phase Review`, and `/work-planner`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p05-s07.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:19 - Preflight being replaced`; `.github/skills/pull-work/SKILL.md:164 - Brief section`
- **Decisions:**
  - Preflight is one paragraph: run `node .github/skills/pull-work/scripts/route.mjs pull-work <arguments>`; exit 2 prints stderr and stops; exit 3 prints stdout verbatim and stops with no question, change, commit, or dispatch; exit 4 asks one question listing the candidates, then reruns with the slug; exit 0 JSON `mode` picks the step.
  - Route rows: `dispatch`, `fixture-repair`, `gate`, `review`, `triage`. When a step sets `Next` to `phase review PNN` or `blocked SNN`, or a phase completes with `plan PNN+1`, commit and end with `Continue: run /work-planner <slug> in a fresh Conversation.`; in the Home layout the skill-review line follows it. `Next: done` prints no Continue line.
  - Remove the planning rows from Commits (they live in `work-planner`); keep the execution rows and the `Clean handoff:` line with `git status --porcelain` and `Phase Review`.
  - Escalate Only keeps its list; its Checkpoint line says Setup-Card Approval, Phase Review, and Revise ADR candidates are Checkpoints run by `/work-planner` under `.github/user-interaction.md`'s `## Checkpoint` rules.
  - Keep every marker existing locked tests read in this file (R14-10, R14-11, R15-10, R17-09, R22-02, R23-06, Q-clean-handoff).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `work-planner` files; touch Dispatch Tier routing (P06).
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 6 scenarios above; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S08 - route.mjs reads quoted paths from git status

- **Kind:** build
- **Goal:** the clean-tree check compares and lists the real path of a changed file whose name `git status` quotes (a space, a quote, or a non-ASCII character).
- **Depends on:** S06
- **Tier:** delegate - one function changes and the fix is pinned
- **Review:** required - spawns `git`
- **Scenarios:**
  - R94-19: Given `Next: running S03`, S03's `- **Files:**` path `src/my file.js` committed and then modified, when R runs `pull-work calc`, then exit 0 and `mode` is `dispatch`
  - R94-20: Given `Next: P02 S03` and an untracked `my notes.txt`, when R runs `work-planner calc`, then exit 3 and stdout is exactly `Uncommitted changes stop /work-planner:`, `- ./: my notes.txt`, and the R94-12 recommendation line naming `/work-planner` (failure)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p05-s08.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/route.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/route.mjs - changedPaths() from S06`
- **Decisions:**
  - Source: P05 code review finding on S06 - `git status --porcelain` without `-z` C-quotes such paths, so `isAllowed` and the folder listing see `"src/my file.js"`.
  - `changedPaths()` runs `git status --porcelain -z --untracked-files=all` and splits stdout on `\0`, dropping the empty last field. Each entry is `XY <path>` (path from character 3). When `X` or `Y` is `R` or `C`, the next field is the original path: skip it and keep the entry's path.
  - Everything else in the clean-tree check (allowed paths, folder grouping, sorting, output lines, exit 3) is unchanged.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; write, stage, stash, or discard files; change other scripts.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets R94-19, R94-20; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.
