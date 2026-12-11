# P20 - `/retire-product` support files and target-rule check

- **Outcome:** `/retire-product`'s blast-radius plan moves each support file with the Move suites that reference it (one row per target), flags every moved file that breaks its target's script-checkable rules, lists moved `R#`s left with no scenarios under `Untested after fold:`, refuses `approve` and `-> move` onto broken rules, writes a multi-target support file once per target, and shows `Untested after fold:` in the `Branch Landing` summary.
- **Covers:** R141 (support files, target-rule check, `Untested after fold:`, approval and move refusals), R142 (support files per target), R143 (`Untested after fold:` brief line)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`; `B` = `.github/skills/retire-product/scripts/blast-radius.mjs`; `A` = `.github/skills/retire-product/scripts/retire-apply.mjs`; `L` = `.github/skills/retire-product/scripts/retire-land.mjs`; `P` = `.github/skills/retire-product/scripts/suite-paths.mjs`; `F` = `.github/skills/retire-product/scripts/fold-rules.mjs`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; run from the Project Repo root.
  - Scripts import sibling helpers via relative paths so they resolve identically in copy and Home layouts.
  - `F` is pure: no `node:fs`, `node:child_process`, or git; callers pass file text through a `readText(path)` callback. All new decision logic lives in `F` so `tests/unit/fold-rules.test.mjs` covers it.
  - No file under `.github/skills/` (outside `.github/skills/retire-product/`), `.github/agents/*.agent.md`, or `.github/user-interaction.md` contains the literal substrings `retire-product` or `Retire Product`. No file under `.github/` spells a mutation tool name or the literal Project Repo agent-instructions file name: `F`'s R126 word list and every test build those words from parts (for example `'stry' + 'ker'`).
  - Every plan run stays read-only: before `apply`, 0 files change, no branch is created, and `HEAD` does not move.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R141-09]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
  - git fixtures: temp repos from `C/support/harness.mjs` `tempRepo()` (`git init -b main`) with local `user.name` / `user.email`; scripts run with `repo.run(<script>, args)`; fold fixtures copy the `setupFoldRepo` shape of `C/tests/acceptance/p19-s07.test.mjs:20` (`glossary-alignment`, `Oracle` `tests/ga`, into `workflow-core`, `Oracle` `.github/tools/workflow-core/tests` with an `acceptance/` folder; a second target `workflow-check` has `Oracle` `tests/wc` when a scenario needs two targets).
- **Not expressible:**
  - R141 "With 0 `breaks:` findings, approval still costs exactly 1 question": a count of questions the skill asks; covered only by `R141-25`'s marker that `## Approval` runs `--approve` once per answer.
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-20.md R141-09 R141-10 R141-11 R141-12 R141-13 R141-14 R141-15 R141-16 R141-17 R141-18 R141-19 R141-20 R141-21 R141-22 R141-23 R141-24 R141-25 R142-22 R142-23 R143-10 R143-11`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Support files follow the Move suites that reference them

- **Kind:** build
- **Goal:** The plan splits outgoing `Oracle` files into suites (1 or more scenario IDs) and support files (0), and moves each support file to every target its referencing Move suites go to, one Move row per target, or drops it when no Move suite reaches it.
- **Depends on:** none
- **Tier:** senior - new pure module and a plan data shape that S02-S05 build on
- **Review:** required - test literal in product code
- **Scenarios:**
  - R141-09: Given `tests/ga/support/helper.mjs` (no scenario ID) imported by `tests/ga/p01-s01.test.mjs` (holds `R31-01`, Move to `workflow-core`) and by `tests/ga/p02-s01.test.mjs` (holds `R35-01`; run with `--override "R35 -> drop"`), when `blast-radius.mjs plan glossary-alignment into workflow-core` runs, then `Move:` has `- tests/ga/support/helper.mjs -> workflow-core .github/tools/workflow-core/tests/acceptance/glossary-alignment-helper.mjs` and `Drop:` lists `tests/ga/p02-s01.test.mjs`.
  - R141-10: Given that fixture plus `tests/ga/p03-s01.test.mjs` (holds `R31-02`, imports nothing), when the plan runs with `--override "R35 -> drop" --override "tests/ga/p01-s01.test.mjs -> drop"`, then `Move:` has no `helper.mjs` row and `Drop:` lists `tests/ga/support/helper.mjs`.
  - R141-11: Given `tests/ga/a.test.mjs` (holds `R31-01`) and `tests/ga/b.test.mjs` (holds `R32-01`) both import `./helper.mjs`, when `plan glossary-alignment into workflow-core, workflow-check --override "R32 -> move workflow-check"` runs, then `Move:` has exactly 2 `tests/ga/helper.mjs` rows, `-> workflow-core .github/tools/workflow-core/tests/acceptance/glossary-alignment-helper.mjs` and `-> workflow-check tests/wc/glossary-alignment-helper.mjs`.
  - R141-12: Given a Move suite imports `./a.mjs`, which imports `./b.mjs`, and neither holds a scenario ID, when the plan runs, then both `tests/ga/a.mjs` and `tests/ga/b.mjs` have Move rows to `workflow-core`.
  - R141-13: Given `tests/ga/unused.mjs` (no scenario ID) referenced by no suite, beside a Move suite, when the plan runs, then `Drop:` lists `tests/ga/unused.mjs` and `Move:` has no row for it.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p20-s01.test.mjs`
- **Files:** create `.github/skills/retire-product/scripts/fold-rules.mjs`; edit `.github/skills/retire-product/scripts/blast-radius.mjs`; edit `.github/skills/retire-product/scripts/suite-paths.mjs`; create `tests/unit/fold-rules.test.mjs`
- **Patterns:**
  - `.github/skills/retire-product/scripts/blast-radius.mjs:326 - classifyOraclesAndSuites, where files are sorted today`
  - `.github/skills/retire-product/scripts/blast-radius.mjs:543 - applyOverrides`
  - `.github/skills/retire-product/scripts/suite-paths.mjs:87 - findReferences and the resolve logic in rewriteSuitePaths`
  - `tests/unit/suite-paths.test.mjs:1 - unit-test layout under node:test`
- **Decisions:**
  - `P` adds `export function listReferences(text, { fromPath, tracked })` returning `[{ target, line }]`: every reference `findReferences(tokenize(text))` finds whose resolved file (same resolution as `rewriteSuitePaths`, including `resolveCjsFile`) is in `tracked`; `line` is 1-based. `rewriteSuitePaths` is unchanged in behavior.
  - Every `plan.suites` entry gains `kind: 'suite' | 'support'`. A file is a suite when its text matches `/\bR\d+-\d+\b/`; otherwise support. Suite sorting is unchanged.
  - A support file has one entry per target it moves to: `{ path, oraclePath, kind: 'support', action: 'move', target, destPath }` with `destPath` from the existing `computeSuiteDest`; or one entry `{ ..., action: 'drop', target: null, destPath: null }`. Entries keep `plan.suites` order: suites first in their current order, then support files by path, then by target in `plan.targets` order.
  - `F` exports `sortSupportFiles({ suites, supportPaths, targets, refsOf, pinned })`: `refsOf(path)` returns referenced repo paths (only `.mjs`, `.js`, `.cjs` files have references; others return `[]`); `pinned` is a `Map` path -> `'drop'` or a `Set` of extra targets. A support file's targets are the targets of every Move suite that reaches it directly or through other support files (breadth-first, each file once), plus its pinned extra targets, in `targets` order; `pinned` `'drop'` or no targets -> one drop entry. Returns the support entries without `destPath` (`B` adds it).
  - `B`'s `buildPlan` and `applyOverrides` both end by calling one internal `finalizePlan(plan, readText)` that recomputes support entries; `applyOverrides` applies `R#` and suite overrides first.
  - Suites follow their `R#`s after overrides: `finalizePlan` re-sorts every suite with no path override by the existing rule (Move to the target with the most Move `R#`s among its scenarios, ties to the first listed target; otherwise drop) using the requirements' current actions, so `R35 -> drop` drops an R35-only suite and `R32 -> move workflow-check` moves an R32-only suite to `workflow-check`. A path override on a suite always wins. An override on a support path sets `pinned`: `-> drop` pins drop, `-> move <t>` adds `t`, `-> keep` throws `UsageError`.
  - `B` keeps the private `_targetTestDirs` and adds no other field to `--json` output besides `kind`.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or any test file outside `Files`; edit `A` or `L`; add target-rule findings or `Untested after fold:` (S02); add dependencies.
- **Done when:** `node --test --test-reporter=tap {regression-exclude} ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0; targets R141-09, R141-10, R141-11, R141-12, R141-13; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; an existing `[R141-*]`, `[R142-*]`, or `[R143-*]` test fails; the same failure after 3 attempts

## S02 - Target-rule findings and `Untested after fold:`

- **Kind:** build
- **Goal:** Every printed or reprinted plan checks each Move suite and support file against its target's `R139`, `R126`, and `scenario` rules, appends ` - breaks: <finding>; ...` to broken rows (with `via <support path>` on suites that reference a broken support file), and prints `Untested after fold:`.
- **Depends on:** S01, S07
- **Tier:** senior - rule evaluation across files with exact output formats
- **Review:** required - test literal in product code
- **Scenarios:**
  - R141-14: Given Move suite `tests/ga/p01-s01.test.mjs` holds the only `R29` and `R30` scenarios and `'docs/walkthrough-node.md'` on line 153, when `plan glossary-alignment into workflow-core` runs, then its Move row ends ` - breaks: R139 docs/walkthrough-node.md line 153` and `Untested after fold:` is followed by `- none`.
  - R141-15: Given a Move suite holding `"docs"` on line 3, `'packages/x/README.md'` on line 5, and `'docs'` again on line 9, when the plan runs, then its row ends ` - breaks: R139 docs line 3, 9; R139 packages/x/README.md line 5`.
  - R141-16: Given a Move suite whose new path is under `.github/tools/workflow-core/tests/acceptance/` and whose line 40 contains the R126 word for StrykerJS written capitalized, when the plan runs, then its row ends ` - breaks: R126 <that word as written> line 40`; given the same suite moving to `workflow-check` (`Oracle` `tests/wc`), then its row has no `breaks:`.
  - R141-17: Given a Move suite holding `R31-01` (Move to `workflow-core`) and `R35-02` on line 60, run with `--override "R35 -> drop"`, when the plan runs, then the suite stays a Move row ending ` - breaks: scenario R35-02 (drop) line 60`.
  - R141-18: Given a suite moving to `workflow-core` holding `R31-01`, `R32-01` on line 7 (`R32 -> move workflow-check`), `R99-01` on line 8 (no `R99` in the outgoing or target spec), and `R13-01` (`R13` already in `workflow-core-spec.md`), when `plan ... into workflow-core, workflow-check --override "R32 -> move workflow-check"` runs, then the row ends ` - breaks: scenario R32-01 (moves to workflow-check) line 7; scenario R99-01 (unknown) line 8` and names no `R13-01`.
  - R141-19: Given Move support file `tests/ga/support/helper.mjs` holds `'README.md'` on line 2 and Move suite `tests/ga/p01-s01.test.mjs` imports it, when the plan runs, then the helper row ends ` - breaks: R139 README.md line 2` and the suite row ends ` - breaks: via tests/ga/support/helper.mjs`.
  - R141-20: Given the R141-14 fixture, when the plan runs with `--override "tests/ga/p01-s01.test.mjs -> drop"`, then the suite is under `Drop:`, no row has `breaks:`, and `Untested after fold:` lists `- R29 - <R29 title> -> workflow-core` and `- R30 - <R30 title> -> workflow-core`, after `Drop:` and before `Unfinished work:`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p20-s02.test.mjs`
- **Files:** edit `.github/skills/retire-product/scripts/fold-rules.mjs`; edit `.github/skills/retire-product/scripts/blast-radius.mjs`; edit `tests/unit/fold-rules.test.mjs`
- **Patterns:**
  - `.github/skills/retire-product/scripts/blast-radius.mjs:589 - formatPlan group order and row format`
  - `.github/skills/retire-product/scripts/suite-paths.mjs:15 - TOKEN_RE string alternative, reused for quoted strings`
  - `.github/skills/retire-product/scripts/blast-radius.mjs:578 - droppedOracleEntries, the folder collapse`
- **Decisions:**
  - `F` exports `checkTargetRules({ entry, text, targetRids, outgoingRids, moveTargetOf })` returning findings `[{ rule, evidence, lines }]`: `targetRids` is the `Set` of `R<n>` headings (`/^### (R\d+)\b/gm`) in the target spec plus every Move `R#` to that entry's target; `outgoingRids` the outgoing spec's `R#`s; `moveTargetOf(rid)` the Move target or `null`.
  - Quoted strings: every `'...'` or `"..."` match of `/'(?:\\.|[^'\\\r\n])*'|"(?:\\.|[^"\\\r\n])*"/g` per line, in every file kind. `R139` when the unquoted value is `docs`, starts with `docs/`, is `README.md`, or ends with `/README.md`; evidence is the value.
  - `R126`: only when `entry.destPath` starts with `.github/`; matches `/stryker|gremlins|cargo-mutants/gi` (built from parts in source), evidence is the word as written.
  - `scenario` (suites only): each `R<n>-<nn>` whose `R<n>` is not in `targetRids`: `(drop)` when `R<n>` is an outgoing `R#` that drops, `(moves to <t>)` when it moves to another target, else `(unknown)`.
  - One finding per `(rule, evidence)`, lines ascending and unique, joined `, `; findings ordered by first line, then rule (`R139`, `R126`, `scenario`); text `<rule> <evidence> line <a>[, <b>...]`. Then one `via <support path>` per broken Move support file the suite reaches (direct or transitive, same target), by path, after line findings.
  - `F` exports `untestedAfterFold({ requirements, suites, readText })`: each Move `R#` with 0 matches of `\bR<n>-\d+\b` in Move entries to its target; requirement order.
  - `finalizePlan` stores `entry.findings` on every Move entry and `plan.untested`; `formatPlan` appends ` - breaks: ` + findings joined `; ` and prints `Untested after fold:` (`- R<n> - <title> -> <target>` rows or `- none`) after `Drop:`, then a blank line.
  - `Drop:` rows for outgoing `Oracle` files: with 1 or more targets, `droppedOracleEntries` lists every dropped suite and support file path (in `plan.suites` order, each path once) and never the `Oracle` folder; with 0 targets it keeps today's behavior (a fully dropped `Oracle` with no locked child prints as its folder, as locked `[R141-02]` reads `- tests/calc`).
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `A`, `L`, or `P`; check at apply time; add dependencies.
- **Done when:** `node --test --test-reporter=tap {regression-exclude} ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0; targets R141-14, R141-15, R141-16, R141-17, R141-18, R141-19, R141-20; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; an existing `[R141-*]`, `[R142-*]`, or `[R143-*]` test fails; the same failure after 3 attempts

## S03 - Refuse `approve` and `-> move` onto broken target rules

- **Kind:** build
- **Goal:** `blast-radius.mjs plan ... --approve` and `retire-apply.mjs apply` refuse while any Move row has a `breaks:` finding, a `-> move <target>` override onto a target whose rules that file breaks is refused and left out of the plan, and `/retire-product`'s `## Approval` runs both checks.
- **Depends on:** S02, S07, S08
- **Tier:** junior - fixed messages and exit codes over S02's findings, following the existing CLI shape
- **Review:** required - changes a public interface (new `--approve` flag and exit codes)
- **Scenarios:**
  - R141-21: Given the R141-14 fixture, when `plan glossary-alignment into workflow-core --approve` runs, then it exits 3, stdout's first line is `Approval refused: 1 Move rows break target rules; change each to -> drop, or cancel.`, the plan follows, and `git status --porcelain`, `HEAD`, and `git branch --list` are unchanged (failure).
  - R141-22: Given that fixture, when the plan runs with `--override "tests/ga/p01-s01.test.mjs -> drop" --approve`, then it exits 0 and prints the plan with no `Approval refused` line.
  - R141-23: Given that fixture, when the plan runs with `--override "tests/ga/p01-s01.test.mjs -> drop" --override "tests/ga/p01-s01.test.mjs -> move workflow-core"`, then it exits 3, prints `tests/ga/p01-s01.test.mjs breaks workflow-core rules: R139 docs/walkthrough-node.md line 153`, and the plan that follows lists the suite under `Drop:` (failure).
  - R141-24: Given that fixture, when `retire-apply.mjs apply glossary-alignment into workflow-core` runs, then it exits 3 printing `Approval refused: 1 Move rows break target rules; change each to -> drop, or cancel.`, no `workflow/retire-glossary-alignment` branch exists, and `HEAD` is on unchanged clean `main` (failure).
  - R141-25: Given `.github/skills/retire-product/SKILL.md`, when its `## Approval` section is read, then it holds the command `node .github/skills/retire-product/scripts/blast-radius.mjs plan <arguments> --approve` and the line `Approval refused:`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p20-s03.test.mjs`
- **Files:** edit `.github/skills/retire-product/scripts/fold-rules.mjs`; edit `.github/skills/retire-product/scripts/blast-radius.mjs`; edit `.github/skills/retire-product/scripts/retire-apply.mjs`; edit `.github/skills/retire-product/SKILL.md`; edit `tests/unit/fold-rules.test.mjs`
- **Patterns:**
  - `.github/skills/retire-product/scripts/blast-radius.mjs:650 - CLI main block and exit codes`
  - `.github/skills/retire-product/scripts/retire-apply.mjs:437 - apply builds the plan before cutting the branch`
- **Decisions:**
  - `F` exports `approvalRefusal(plan)`: `null`, or `Approval refused: <n> Move rows break target rules; change each to -> drop, or cancel.` where `<n>` counts Move entries with 1 or more findings.
  - `B`'s `parseArgs` accepts `--approve` (boolean, `parsed.approve`). Refused moves: for each `-> move <t>` override on a file path in order, `B` applies the overrides up to it; when that file's Move entry to `t` then has findings, the override is removed and the line `<path> breaks <t> rules: <findings joined "; ">` is printed (findings without `via`). The plan prints from the remaining overrides. Any refused move, or `--approve` with a refusal, exits 3; the refusal and refused-move lines print before the plan; otherwise exit 0.
  - `A`'s `apply` calls `approvalRefusal` on the plan before `git switch -c` and on a refusal prints it and exits 3 with no change.
  - `SKILL.md` `## Approval`: on `approve`, run `node .github/skills/retire-product/scripts/blast-radius.mjs plan <arguments> --approve` with the approved overrides; exit 3 prints its output and asks again; exit 0 continues to `## Apply`. On a row change exit 3, keep the earlier overrides, print its output, and ask again.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `L`; add a stop code other than exit 3; add dependencies.
- **Done when:** `node --test --test-reporter=tap {regression-exclude} ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0; targets R141-21, R141-22, R141-23, R141-24, R141-25; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; an existing `[R141-*]`, `[R142-*]`, or `[R143-*]` test fails; the same failure after 3 attempts

## S04 - Write each support file once per target

- **Kind:** build
- **Goal:** `apply` writes a support file with 2 or more Move rows into every target, and each moved file's references reach the copy in its own target.
- **Depends on:** S03
- **Tier:** senior - destructive file moves inside the retirement rollback
- **Review:** required - performs destructive work (moves and deletes files)
- **Scenarios:**
  - R142-22: Given an approved fold of `glossary-alignment` into `workflow-core, workflow-check` (`--override "R32 -> move workflow-check"`) where `tests/ga/a.test.mjs` (`R31-01`) and `tests/ga/b.test.mjs` (`R32-01`) import `./helper.mjs`, when `apply` runs, then it exits 0; `.github/tools/workflow-core/tests/acceptance/glossary-alignment-helper.mjs` and `tests/wc/glossary-alignment-helper.mjs` both exist; `tests/ga/helper.mjs` is gone; the moved `a` imports `'./glossary-alignment-helper.mjs'` and `node --test` passes on each moved suite.
  - R142-23: Given an approved fold where Move suite `tests/ga/s01.test.mjs` imports `./a.mjs` and `tests/ga/a.mjs` imports `./b.mjs` (neither holds a scenario ID), when `apply` runs, then the moved `glossary-alignment-a.mjs` imports `'./glossary-alignment-b.mjs'` and `node --test` on the moved suite passes.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p20-s04.test.mjs`
- **Files:** edit `.github/skills/retire-product/scripts/retire-apply.mjs`; edit `.github/skills/retire-product/scripts/fold-rules.mjs`; edit `tests/unit/fold-rules.test.mjs`
- **Patterns:**
  - `.github/skills/retire-product/scripts/retire-apply.mjs:466 - step 2 suite loop and suitePaths`
  - `.github/skills/retire-product/scripts/retire-apply.mjs:400 - writeMovedSuite`
- **Decisions:**
  - `F` exports `movesForTarget(suites, target)`: a `Map` path -> `destPath` of Move entries to `target`, plus, for a path with no Move entry to `target`, its first Move entry's `destPath` in `suites` order.
  - `A` passes `moves: movesForTarget(plan.suites, suite.target)` to `writeMovedSuite` per entry, keeps the existing destination-exists and lock checks per entry, and deletes each moved source path once, after every Move entry is written.
  - `dropped` holds only paths with a drop entry; a path with any Move entry is never in `dropped`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `B`, `L`, or `P`; change commit subjects or rollback; add dependencies.
- **Done when:** `node --test --test-reporter=tap {regression-exclude} ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0; targets R142-22, R142-23; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; an existing `[R142-*]` or `[R143-*]` test fails; the same failure after 3 attempts

## S05 - `Untested after fold:` in the `Branch Landing` summary

- **Kind:** build
- **Goal:** `retire-land.mjs verify` prints `- Untested after fold: R<n>, ...` or `- Untested after fold: none` in the landing summary.
- **Depends on:** S04
- **Tier:** junior - one summary line from a pinned pure helper
- **Review:** none
- **Scenarios:**
  - R143-10: Given a committed fold of `glossary-alignment` into `workflow-core` applied with `--override "tests/ga/p01-s01.test.mjs -> drop"`, where that suite held the only `R29` and `R30` scenarios, when `retire-land.mjs verify glossary-alignment into workflow-core` passes, then stdout holds `- Untested after fold: R29, R30`.
  - R143-11: Given a committed `/retire-product calc-repl-walkthroughs` with no target, when `verify calc-repl-walkthroughs` passes, then stdout holds `- Untested after fold: none`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p20-s05.test.mjs`
- **Files:** edit `.github/skills/retire-product/scripts/retire-land.mjs`; edit `.github/skills/retire-product/scripts/fold-rules.mjs`; edit `tests/unit/fold-rules.test.mjs`
- **Patterns:**
  - `.github/skills/retire-product/scripts/retire-land.mjs:362 - verify summary lines`
- **Decisions:**
  - `F` exports `untestedFromFold({ baseSpec, headSpec, addedTexts })`: `R#`s with a `### R<n>` heading in `headSpec` and not in `baseSpec`, with 0 matches of `\bR<n>-\d+\b` across `addedTexts`; ascending numeric order.
  - `L` computes, per target in argument order: `baseSpec` = `git show <base>:.workflow/specs/<t>-spec.md` with `base` = `git merge-base main HEAD`; `headSpec` from `HEAD`; `addedTexts` = texts at `HEAD` of `git diff --name-only --diff-filter=A <base> HEAD` paths under the target `Plan`'s `Oracle:` paths at `HEAD`. Results concatenate across targets; 0 targets -> `none`.
  - The line `- Untested after fold: <R#s joined ", " | none>` goes directly after the `- Counts:` line.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `A`, `B`, or `P`; block landing on untested `R#`s; add dependencies.
- **Done when:** `node --test --test-reporter=tap {regression-exclude} ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs"` exits 0; targets R143-10, R143-11; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; an existing `[R143-*]` test fails; the same failure after 3 attempts

## S06 - Build the walkthrough path from parts in the P20 suites

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `p20-s02.test.mjs` and `p20-s03.test.mjs` no longer spell the literal `docs/walkthrough-` on any line, so locked `[R100-10]` passes, while every fixture text and expected output stays the same at runtime.
- **Depends on:** none
- **Tier:** main - test diff only, approved at Phase Review
- **Review:** none
- **Restores:** R100-10 (P13 S03) - gate finding: the locked P20 suites spell `docs/walkthrough-` on `p20-s02.test.mjs` lines 107, 119 and `p20-s03.test.mjs` lines 21, 30, 143, 176
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p20-s02.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p20-s03.test.mjs`
- **Files:** edit `.github/tools/workflow-core/tests/acceptance/p20-s02.test.mjs`; edit `.github/tools/workflow-core/tests/acceptance/p20-s03.test.mjs`
- **Decisions:**
  - Each file declares `const WALK_DOC = 'docs/' + 'walkthrough-node.md';` once, and every line that spelled `docs/walkthrough-node.md` uses `${WALK_DOC}` in a template literal instead; the comment at `p20-s03.test.mjs:21` names `WALK_DOC`.
  - The fixture line 153 text, every expected string, exit code, and scenario stay the same at runtime.
- **Do not:** change any other line, fixture, exit code, or assertion.
- **Done when:** the diff is approved at Phase Review.

## S07 - Fix the R141-16 fixture and the R141-23 Drop reader

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Locked `[R141-16]` and `[R141-23]` assert what spec R141 says: a suite moved to `workflow-check` with its `R29` also moved there has no `breaks:`, and the Drop reader returns every `Drop:` row.
- **Depends on:** none
- **Tier:** main - test diff only, approved at Phase Review
- **Review:** none
- **Restores:** R141-16 (P20 S02) - its second half moved only the suite to `workflow-check` while `R29` sorts to `workflow-core`, so the spec's `scenario` rule rightly flags `R29-01 (moves to workflow-core)`; R141-23 (P20 S03) - `dropSection` used `$` under the `m` flag, so it returned only the first `Drop:` row
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p20-s02.test.mjs`, `.github/tools/workflow-core/tests/acceptance/p20-s03.test.mjs`
- **Files:** edit `.github/tools/workflow-core/tests/acceptance/p20-s02.test.mjs`; edit `.github/tools/workflow-core/tests/acceptance/p20-s03.test.mjs`
- **Decisions:**
  - `[R141-16]`'s `workflow-check` run adds `'--override', 'R29 -> move workflow-check'` before the existing suite override; the expected row and the no-`breaks:` check are unchanged.
  - `dropSection` in `p20-s03.test.mjs` matches `/^Drop:\n([\s\S]*?)(?:\n\n|(?![\s\S]))/m`, so it ends at the first blank line or the end of stdout.
- **Do not:** change any other line, fixture, exit code, or assertion.
- **Done when:** the diff is approved at Phase Review.

## S08 - Give the R141-04 suite a scenario its move target owns

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** Locked `[R141-04]` moves a suite that breaks no target rule, so S03's refused-move check leaves its `-> move other-prod` override in place and the test's exit 0, `Move:`, and `Drop:` assertions hold as spec R141 says.
- **Depends on:** none
- **Tier:** main - test diff only, approved at Phase Review
- **Review:** none
- **Restores:** R141-04 (P16 S01) - its suite `tests/ga/s01.test.mjs` holds only `R32-01` and `R33-01`, both Drop after `R32 -> drop`, so R141's `scenario` rule makes `-> move other-prod` a refused move (exit 3, suite under `Drop:`), as `[R141-23]` requires; it passed only because nothing refused a move before S03
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p16-s01.test.mjs`
- **Files:** edit `.github/tools/workflow-core/tests/acceptance/p16-s01.test.mjs`
- **Decisions:**
  - Inside `[R141-04]` only, right after `setupFoldRepo()`, the test rewrites `tests/ga/s01.test.mjs` to `test('[R50-01] a', () => {});` and commits it, so the suite holds only a scenario of `other-prod`'s spec.
  - `setupFoldRepo`, every other test, and every `[R141-04]` argument, exit code, and assertion stay the same.
- **Do not:** change any other line, fixture, exit code, or assertion.
- **Done when:** the diff is approved at Phase Review.
