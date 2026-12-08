# P10 - Mutation fix rounds and Mutation Reviewer

- **Outcome:** A Gate whose gate script exits `2` no longer routes to Triage: `/pull-work` runs at most 3 capped, unit-suite-only `fix` rounds through `mutation-round.mjs`. The `mutation-reviewer` agent judges every passing round and every equivalence claim. Approved fixes commit as `test(<slug>): kill PNN mutation survivors`. Exhaustion, an over-cap `decline`, or a rerun `exit 1` leaves no unit-suite change behind.
- **Covers:** R127 (fix-round summary, exit 1 revert of round changes), R128, R129, R100 (live docs for fix rounds), Q-clean-mutation-pass, Q-bounded-mutation-repair
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Tests read skill and agent text only through stable markers (paths, commands, `- **Label:**` and `Label:` line starts, headings, spec-pinned output lines).
  - No new file under `.github/` spells a mutation tool name; synthetic add-ons are `fake-mut` for stack `fake-stack`.
  - No file under `.github/skills/`, `.github/agents/`, or `.github/hooks/` contains the literal file name of the Project Repo's agent-instructions file (locked `[R22-03]`).
  - Scripts run from the Project Repo root, spawn children with no shell, and import only from `node:` modules and sibling Core scripts.
  - Never edit `.workflow/specs/`, `.workflow/sessions/`, `.workflow/language.md`, another `Product`'s `plan.md`, or any path under `language-addons/`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R128-01]`, `[R129-01]`, `[R127-12]`, `[R100-05]`, `[Q-clean-mutation-pass]`, `[Q-bounded-mutation-repair]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R129 @ `mutation-reviewer`: whether a new assertion is brittle or tautological, and the search for a distinguishing input, are agent judgment; tests cover the agent's read-only tools and output lines (S05) and how `mutation-round.mjs` acts on each verdict (S04).
  - R129 @ `/pull-work`: "runs once per passing round and never otherwise" is observable only as `mutation-round.mjs` exit `4` (S02) and the skill naming `mutation-reviewer` only on that exit's line (S06); the dispatch itself is not observable.
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-10.md R127-12 R127-13 R128-01 R128-02 R128-03 R128-04 R128-05 R128-06 R128-07 R128-08 R128-09 R128-10 R128-11 R128-12 R128-13 R128-14 R129-01 R129-02 R129-03 R129-04 R129-05 R129-06 R129-07 R129-08 R129-09 R129-10 R129-11 R100-05 R100-06 R100-07 Q-clean-mutation-pass Q-bounded-mutation-repair`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: skipped - no Mutation Config at mutation.workflow.json

## S01 - mutation-round opens round 1

- **Kind:** build
- **Goal:** `mutation-round.mjs open <slug> <PNN>` reruns the Gate's mutation step. On survivors it writes the round-1 `fix` Card into the phase file and the slice table and prints `Dispatch: SNN`; on `exit 0` or `exit 1` it passes `mutation-run.mjs`'s lines through.
- **Depends on:** none
- **Tier:** senior - creates the round state format S02-S04 build on
- **Review:** required - test literal in product code
- **Scenarios:**
  - R128-01: Given Gate line `mutation: fake-mut (fake-stack)`, a `fake-mut` gate that exits 2 with survivors `src/a.mjs:3:7:Cond` and `src/a.mjs:9:2:Arith` and `unitSuites` `["test/unit/**/*.test.mjs"]`, and a phase file whose last Card is `S02`, when `mutation-round.mjs open demo P01` runs, then stdout is exactly `Dispatch: S03` and it exits 3. The phase file ends with `## S03 - Kill P01 mutation survivors, round 1`, whose `- **Tier:**` line starts `- **Tier:** senior`, whose `- **Files:**` line is exactly ``- **Files:** edit `test/unit/**/*.test.mjs` ``, whose `- **Targets:**` sub-bullets name both ids, and whose `- **Round base:**` line holds a 40-hex sha. `plan.md` holds `| S03 | Kill P01 mutation survivors, round 1 | in progress |` and still `- Next: gate P01`.
  - R128-02: Given the same fixture, when `open` runs, then the S03 `- **Done when:**` line holds the phase Gate `- suite:` command, and the `- **Do not:**` line holds `mutation.workflow.json` and the plan's Oracle path.
  - R127-12: Given a gate that exits 1 with cause `tool is not installed`, when `open` runs, then stdout is exactly `Mutation stopped: tool is not installed` and `Continue: run /fake-mut in a fresh Conversation.`, it exits 1, no Card was added, and `git status --porcelain` is empty (failure).
  - R128-03: Given an open round (S03 `in progress` and absent from `HEAD`'s phase file), when `open` runs again, then stderr is `mutation fix round already open: S03`, it exits 2, and the phase file is unchanged. Given the verb `run`, or a missing `<PNN>`, then stderr is `usage: node mutation-round.mjs <open|check|fail|verdict|cap> <slug> <PNN> [options]` and it exits 2 (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s01.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-run.mjs:12 - Stop class, parseArgs, and the try/catch exit handling`; `.github/skills/pull-work/scripts/card-check.mjs:58 - finding a `## SNN - ` Card section`; `.github/skills/pull-work/scripts/card-check.mjs:93 - reading the slice table`
- **Decisions:**
  - Exit codes: 0 pass (lines for the Brief); 1 stopped; 2 usage or a precondition miss, on stderr; 3 `Dispatch: SNN`; 4 `Review: SNN`; 5 exhausted; 6 over-cap question. Caps: `MAX_ROUNDS = 3`, `WAIVER_CAP = 3`, constants in this file only.
  - Phase file: `.workflow/plans/<slug>/phase-NN.md`. A "this-run Card" is a `## SNN - Kill PNN mutation survivors, round <r>` section present in the working-tree phase file and absent from `git show HEAD:<phase file>`. The "open round" is the this-run Card whose slice row is `in progress`.
  - The gate runs only through `spawnSync(process.execPath, [<dir of this file>/mutation-run.mjs, slug, PNN], { encoding: 'utf8' })`, with the env inherited and no shell. Its exit 0: print its stdout, exit 0. Its exit 1: revert every changed path (`git status --porcelain -z --untracked-files=all`; tracked paths restored to `HEAD`, untracked paths deleted), print its stdout verbatim, exit 1. Its exit 2 with a stdout line `Mutation result: <json>`: parse the JSON. Its exit 2 with stderr: copy the stderr, exit 2.
  - Round base: a tree sha of the whole working tree, taken with a temporary index file in `os.tmpdir()` (`GIT_INDEX_FILE`): `git read-tree HEAD`, `git add -A`, `git write-tree`, then delete the index file.
  - New Card id: the highest `## S<n>` in the phase file plus 1, zero-padded to 2. Append the slice row after the last row of the `## PNN slices` table.
  - Card text, in this order, with `<r>` the round and `<suite>` the backticked Gate `- suite:` value:
    - `## SNN - Kill PNN mutation survivors, round <r>`, then a blank line
    - `- **Kind:** fix`
    - `- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.`
    - `- **Depends on:** none`
    - `- **Tier:** senior - mutation fix round`
    - `- **Review:** none`
    - `- **Restores:** mutation - round <r> of 3`
    - ``- **Round base:** `<sha>` ``
    - `- **Targets:**`, then one sub-bullet per survivor ``  - `<id>` - `<file>:<line>` <mutator> (<status>)``, or `- **Targets:** none`
    - `- **Critique:**`, then one sub-bullet per critique line, or `- **Critique:** none`
    - `- **Confirmed equivalents:**`, then one sub-bullet ``  - `<id>` - <reason>`` per equivalent confirmed earlier this run, or `- **Confirmed equivalents:** none`
    - `- **Files:** ` plus ``edit `<entry>` `` for each `unitSuites` entry, joined with `; `
    - `- **Patterns:** none`
    - `- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>`
    - ``- **Do not:** edit production code, `<Oracle path>`, a tool config, or `mutation.workflow.json`; commit``
    - `- **Done when:** <suite> exits 0`
    - `- **Stop and report if:** a file outside Files must change; same failure after 3 attempts`
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `mutation-run.mjs`, or `mutation-contract.mjs`; commit; set `Next`
- **Done when:** `node --test --test-name-pattern="R128-01|R128-02|R127-12|R128-03" ".github/tools/workflow-core/tests/acceptance/p10-s01.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - mutation-round checks a returned fix Card

- **Kind:** build
- **Goal:** `mutation-round.mjs check <slug> <PNN> [--claim <id>=<reason>]...` checks the open round's changed paths against its `Files`, reruns the gate, and either sends the round to review, fails it into the next round, or stops on `exit 1` with every round change reverted.
- **Depends on:** S01
- **Tier:** senior - reverts working-tree changes against a snapshot
- **Review:** required - test literal in product code
- **Scenarios:**
  - R128-04: Given open round-1 S03, an edit to `test/unit/a.test.mjs`, and a rerun that exits 0, when `check demo P01` runs, then stdout is exactly `Review: S03`, it exits 4, the edit is still in the tree, and S03 holds `- **Rerun survivors:** none`.
  - R128-05: Given a rerun that exits 2 with only `src/a.mjs:9:2:Arith`, when `check demo P01 --claim "src/a.mjs:9:2:Arith=both branches return 0 when n is 0"` runs, then stdout is `Review: S03`, it exits 4, and S03's `- **Claims:**` sub-bullet is ``  - `src/a.mjs:9:2:Arith` - both branches return 0 when n is 0``.
  - R128-06: Given the same rerun and no claim, when `check` runs, then stdout is `Dispatch: S04` and it exits 3. S03's row is `completed` and S03 holds `- **Outcome:** round 1 failed - survivors remain: src/a.mjs:9:2:Arith`. S04 is round 2 with that one target, and the `test/unit/a.test.mjs` edit is still in the tree (failure).
  - R128-07: Given S03 edited both `src/a.mjs` and `test/unit/a.test.mjs`, when `check` runs, then stdout is `Dispatch: S04` and it exits 3. Both files equal `HEAD`, S03 holds `- **Outcome:** round 1 failed - changed src/a.mjs outside unitSuites`, and the gate script did not run (failure).
  - R127-13: Given round 2 open with round 1's unit-suite edit kept, and a rerun that exits 1 with cause `tool crashed`, when `check` runs, then stdout starts `Mutation stopped: tool crashed`, it exits 1, `git status --porcelain` is empty, and `plan.md` holds `- Next: gate P01` (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s02.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:131 - revertPath for tracked and untracked paths`
- **Decisions:**
  - Precondition: an open round exists, else stderr `no open mutation fix round`, exit 2.
  - Claims: split each `--claim` value on its first `=`; write `- **Claims:**` with one sub-bullet ``  - `<id>` - <reason>`` each, after `- **Confirmed equivalents:**`.
  - Scope check, before any rerun: changed paths = `git diff --name-only <Round base> <current snapshot tree>` (same snapshot method as S01), minus paths under `.workflow/plans/<slug>/`. In sorted order, the first path that equals `mutation.workflow.json`, lies under a backticked `Oracle` path, or matches no `Files` entry fails the round with reason `changed <path> outside unitSuites`.
  - `Files` matching: an entry without `*` or `?` matches itself, or a prefix when it ends in `/`. Otherwise `**/` matches zero or more whole segments, `**` matches any characters, `*` matches any characters except `/`, and `?` matches one character except `/`.
  - Rerun: through `mutation-run.mjs` as in S01. On exit 0, write `- **Rerun survivors:** none` and `- **Rerun summary:** <its Mutation: line>` (plus ``- **Rerun log:** `<path>` `` when it prints `Mutation log:`), then go to review. On exit 2, write ``- **Rerun survivors:** `<id>`, `<id>` `` and a `- **Rerun summary:**` line built like `mutation-run.mjs`'s exit-0 line from the JSON, using the add-on name from `readConfig` in `mutation-contract.mjs` (plus `- **Rerun log:**` when `log` is a string). Unresolved = rerun survivor ids minus ids claimed on any this-run Card minus ids confirmed on any this-run Card. Empty goes to review, otherwise fail with reason `survivors remain: <ids joined ", ">`.
  - Review: print `Review: SNN`, exit 4.
  - Failed round (shared by S03 and S04): set the open Card's row `completed` and add `- **Outcome:** round <r> failed - <reason>` as its last line. A scope-check failure or `fail` first restores the changed paths (not `.workflow/plans/<slug>/`) to the Card's Round base: paths in the base tree via `git restore --source=<base> --worktree -- <path>`, other paths deleted. With fewer than 3 this-run Cards, write the next round's Card (S01's text). Its Targets are the last `Rerun survivors` among this-run Cards minus confirmed ids; without any rerun they are the open Card's Targets. Its Critique comes from the reject (S04). Print `Dispatch: SNN` and exit 3. With 3, run exhaustion (S03).
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `mutation-run.mjs`, or `mutation-contract.mjs`; commit; set `Next` outside exhaustion
- **Done when:** `node --test --test-name-pattern="R128-04|R128-05|R128-06|R128-07|R127-13" ".github/tools/workflow-core/tests/acceptance/p10-s02.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - mutation-round fails a round and exhausts after 3

- **Kind:** build
- **Goal:** `mutation-round.mjs fail <slug> <PNN> --reason <text>` reverts only the open Card's own changes and starts the next round. A failed third round reverts every round change, blocks the last Card, and hands off to `/work-planner`.
- **Depends on:** S02
- **Tier:** senior - destructive revert and blocked-state writes
- **Review:** required - test literal in product code
- **Scenarios:**
  - R128-08: Given round 1 failed with its edit to `test/unit/a.test.mjs` kept, and round-2 S04 changed `test/unit/a.test.mjs` again and created `test/unit/b.test.mjs`, when `fail demo P01 --reason "Done when failed"` runs, then stdout is `Dispatch: S05` and it exits 3. `a.test.mjs` holds its round-1 content, `b.test.mjs` is absent, and S04 holds `- **Outcome:** round 2 failed - Done when failed` (failure).
  - R128-09: Given round-3 S05 open, when `fail demo P01 --reason "agent stopped"` runs, then it exits 5 and stdout is exactly `Mutation fixes exhausted: 3 rounds`, ``Survivors: `src/a.mjs:9:2:Arith` ``, `Critique: none`, `Continue: run /work-planner demo in a fresh Conversation.` No S06 exists. S05's row is `blocked`, `plan.md` holds `- Next: blocked S05`, S05's `- **Diagnosis:**` line holds `src/a.mjs:9:2:Arith` and `rounds: 3`, and `git status --porcelain` lists only `plan.md` and `phase-01.md` (failure).
  - Q-bounded-mutation-repair: Given a gate that always exits 2 with the same unclaimed survivor, when `open` runs and then `check` runs until it exits other than 3, then exactly 3 fix Cards exist, the third `check` exits 5, and one more `check` exits 2 with stderr `no open mutation fix round`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round.mjs - the failed-round path from S02`
- **Decisions:**
  - `fail` needs an open round and a non-empty `--reason`, else the usage line, exit 2. It runs S02's failed-round path with that reason and the Round-base restore.
  - Exhaustion: restore every changed path outside `.workflow/plans/<slug>/` to `HEAD` (untracked paths deleted). Set the last Card's row `blocked` and the `plan.md` line to `- Next: blocked SNN`. Write as that Card's last line: ``- **Diagnosis:** remaining survivors: `<id>`, ...; rounds: <r>; last critique: <text or none>`` (remaining is the next round's Targets rule from S02, or `none`). Print `Mutation fixes exhausted: <r> rounds`, `` Survivors: `<id>`, ... `` (or `Survivors: none`), `Critique: <last critique lines joined "; " or none>`, `Continue: run /work-planner <slug> in a fresh Conversation.`; exit 5.
  - The script never commits; `/pull-work` commits `docs(<slug>): block SNN mutation fixes`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; commit
- **Done when:** `node --test --test-name-pattern="R128-08|R128-09|Q-bounded-mutation-repair" ".github/tools/workflow-core/tests/acceptance/p10-s03.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - mutation-round records verdicts and the waiver cap

- **Kind:** build
- **Goal:** `verdict <slug> <PNN> approve|reject [--confirmed <id>=<reason>]... [--critique <text>]...` passes the round with R127's summary or fails it with the critique. Over 3 confirmed equivalents, `cap <slug> <PNN> approve|decline` settles the one Developer question.
- **Depends on:** S03
- **Tier:** senior - final pass and over-cap paths share the round state
- **Review:** required - test literal in product code
- **Scenarios:**
  - R129-01: Given round-1 S03 awaiting review with 2 Targets, after a rerun that exited 0 with 1 file, 3 killed, 0 survived, and log `reports/m.log`, when `verdict demo P01 approve` runs, then it exits 0 and stdout is exactly `Mutation: fake-mut - 1 files, 3 killed, 0 survived, 0 no coverage, score 100.0%`, `Mutation log: reports/m.log`, `Mutation fixes: 1 rounds, 2 survivors killed, 0 equivalents`. S03's row is `completed` and the unit-suite edit is still uncommitted.
  - R129-02: Given S03 awaiting review, when `verdict demo P01 reject --critique "test/unit/a.test.mjs:14 asserts the timestamp in the error text"` runs, then stdout is `Dispatch: S04` and it exits 3. S03 holds `- **Outcome:** round 1 failed - reviewer rejected: test/unit/a.test.mjs:14 asserts the timestamp in the error text`, S04's `- **Critique:**` sub-bullet holds that text, and the edit is kept (failure).
  - R129-03: Given S03 awaiting review with 2 Targets, both claimed, when `verdict demo P01 approve --confirmed "<id1>=<r1>" --confirmed "<id2>=<r2>"` runs, then it exits 0, stdout holds `Equivalent: <id1> - <r1>` and `Equivalent: <id2> - <r2>` and `Mutation fixes: 1 rounds, 0 survivors killed, 2 equivalents`, and no line starts `Question:`.
  - R129-04: Given 4 claimed Targets, when `verdict ... approve` confirms all 4, then it exits 6 with line 1 `Question: 4 confirmed equivalents exceed the cap of 3` and 4 `Equivalent:` lines. When `cap demo P01 approve` then runs, it exits 0 and every `Equivalent:` line ends ` (Developer-approved)`.
  - R129-05: Given the same exit 6, when `cap demo P01 decline` runs, then it exits 5. The unit suites equal `HEAD`, S03's row is `blocked`, its `- **Diagnosis:**` line holds `over-cap equivalents:`, and `git status --porcelain` lists only `plan.md` and `phase-01.md` (failure).
  - R129-06: Given a round-1 `reject` that passed `--confirmed "src/a.mjs:9:2:Arith=n is never negative"`, and a round-2 rerun that exits 2 with only that survivor and no claim, when `check` runs, then stdout is `Review: S04` and it exits 4.
  - R128-10: Given an open Card with no `- **Rerun survivors:**` line, when `verdict demo P01 approve` runs, then stderr is `round S03 is not awaiting review` and it exits 2. Given no `- **Verdict:** approve` line over the cap, `cap` prints `round S03 is not awaiting the cap question` and exits 2 (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s04.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round.mjs - the failed-round and exhaustion paths from S02 and S03`
- **Decisions:**
  - `verdict` writes `- **Verdict:** approve` or `- **Verdict:** reject` on the open Card and `- **Confirmed equivalents:**` sub-bullets for each `--confirmed` (split on the first `=`), replacing a `none` value. Confirmed ids count for the rest of the run (S02's unresolved rule).
  - `reject`: a failed round with reason `reviewer rejected: <critique values joined "; ">`, with no Round-base restore. Each `--critique` value becomes a Critique sub-bullet on the next Card.
  - `approve`: e = confirmed equivalents across this-run Cards. With e > 3, print `Question: <e> confirmed equivalents exceed the cap of 3` and one `Equivalent: <id> - <reason>` per equivalent, then exit 6. Otherwise pass.
  - Pass: set every this-run Card row `completed`; leave `Next` unchanged. Print the last `- **Rerun summary:**` value, then `Mutation log: <path>` when a `- **Rerun log:**` exists, then `Mutation fixes: <r> rounds, <k> survivors killed, <e> equivalents`, where r = this-run Cards and k = round-1 Target count minus e. Then print one `Equivalent: <id> - <reason>` per equivalent, with ` (Developer-approved)` appended after a `cap approve`. Exit 0. `/pull-work` commits.
  - `cap decline`: exhaustion (S03), with `; over-cap equivalents: `<id>` - <reason>, ...` appended to the Diagnosis line.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; commit
- **Done when:** `node --test --test-name-pattern="R129-01|R129-02|R129-03|R129-04|R129-05|R129-06|R128-10" ".github/tools/workflow-core/tests/acceptance/p10-s04.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - mutation-reviewer agent

- **Kind:** build
- **Goal:** A read-only `mutation-reviewer` agent judges one passing round's cumulative unit-suite diff and equivalence claims and answers in fixed output lines; the agents README lists it.
- **Depends on:** none
- **Tier:** junior - agent file modeled on `code-review.agent.md` with pinned text
- **Review:** required - test literal in product code
- **Scenarios:**
  - R129-07: Given `.github/agents/mutation-reviewer.agent.md`, when its frontmatter is read, then it holds `name: mutation-reviewer`, `user-invocable: false`, and `reasoning-effort: medium`, its `tools:` line names none of `edit`, `Edit`, `Write`, and a body line starts `Asks the Developer: never`.
  - R129-08: Given the same file, when its `## Output` section is read, then it holds lines starting `Verdict: `, `Confirmed: `, `Rejected: `, and `Critique: `.
  - R129-09: Given `.github/agents/README.md`, when read, then the `## Agent Roster` section has a table row naming `` `mutation-reviewer` `` and the `## Pinned Model Lists` section has a row naming `` `mutation-reviewer` ``.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s05.test.mjs`
- **Files:** create `.github/agents/mutation-reviewer.agent.md`; edit `.github/agents/README.md`
- **Patterns:** `.github/agents/code-review.agent.md:1 - frontmatter shape and the Asks-the-Developer line`; `.github/agents/README.md:7 - roster and model-list rows`
- **Decisions:**
  - Frontmatter: `description: "Judge one mutation fix round: reject brittle or tautological assertions and test every equivalence claim."`, `tools: ['read', 'search', 'execute', 'Read', 'Grep', 'Glob', 'Bash']`, `user-invocable: false`, `model:` `Claude Sonnet 5.5 (copilot)`, `GPT-6.1 Terra (copilot)`, `Gemini 4 Neon (copilot)`, `reasoning-effort: medium`.
  - Body sections: `## Input` (the round's target survivors, the cumulative uncommitted unit-suite diff, each claim with its reason, the spec path); `## Rules` (change no file in the repository; run probes only in the OS temp directory and delete them; reject an assertion that pins formatting, ordering, or timing the spec does not require, or that cannot fail for any production change, naming `<path>:<line>`; for each claim search for an input on which the original and mutated code differ; no verdict counts as reject); `## Output`, a `text` block with `Verdict: approve|reject`, `Confirmed: <id> - <one-line reason>`, `Rejected: <id> - input <input>`, `Critique: <path>:<line> - <why>`. Any `Rejected:` line makes the verdict `reject`.
  - README: roster row Mid / `medium` / `No`, role "Read-only judge of one mutation fix round's unit-suite diff and equivalence claims."; model-list row `Claude Sonnet 5.5`, `GPT-6.1 Terra`, `Gemini 4 Neon`, `medium`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; name a mutation tool; write the agent-instructions file name
- **Done when:** `node --test --test-name-pattern="R129-07|R129-08|R129-09" ".github/tools/workflow-core/tests/acceptance/p10-s05.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - pull-work runs Mutation Fix Rounds

- **Kind:** build
- **Goal:** `/pull-work`'s Gate step 4 sends `exit 2` to a new `## Mutation Fix Rounds` section that drives `mutation-round.mjs`, dispatches each fix Card once to `senior-engineer` and each passing round once to `mutation-reviewer`, and commits only approved fixes.
- **Depends on:** S04, S05
- **Tier:** junior - pinned text edits in one skill file
- **Review:** required - test literal in product code
- **Scenarios:**
  - R128-11: Given `.github/skills/pull-work/SKILL.md`, when read, then a `## Mutation Fix Rounds` section holds each of `node .github/skills/pull-work/scripts/mutation-round.mjs open <slug> <PNN>`, `... check <slug> <PNN>`, `... fail <slug> <PNN>`, `... verdict <slug> <PNN>`, and `... cap <slug> <PNN>` (with the full script path).
  - R128-12: Given the same file, when read, then the line starting `4. mutation` holds `Mutation Fix Rounds` and does not hold `triage`, and no line of `## Triage` holds `mutant`.
  - R128-13: Given the same file, when read, then the `## Commits` table has rows holding `test(<slug>): kill PNN mutation survivors` and `docs(<slug>): block SNN mutation fixes`.
  - R128-14: Given the same file, when read, then the `## Mutation Fix Rounds` section has a line starting `- Ladder:` and one starting `- Exit 3:` that names `senior-engineer`.
  - R129-10: Given the same file, when read, then every line naming `mutation-reviewer` starts `- Exit 4:`, and there is exactly one such line.
  - R129-11: Given the same file, when read, then the `- Exit 6:` line holds `decline`, and the `## Escalate Only` section has a line holding `exit 6`.
  - Q-clean-mutation-pass: Given a `fake-mut` gate that exits 0 with 2 files, when `mutation-run.mjs` runs, then stdout has at most 2 lines starting `Mutation`, and in `SKILL.md` the `4. mutation` line holds `0 continues` while `mutation-reviewer` occurs only on the `- Exit 4:` line.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:99 - Gate step 4, the line to rewrite`; `.github/skills/pull-work/SKILL.md:71 - Escalation bullets, the shape for the new section`
- **Decisions:**
  - Step 4 keeps `node .github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>`, `0 continues`, every exit-1 clause, and the `unsupported for <stack>` clause; its exit-2 clause becomes "2 runs Mutation Fix Rounds". The Gate's closing line becomes "Any failure sets `Next: triage PNN`."
  - New `## Mutation Fix Rounds` section after `## Gate`. Its intro runs `mutation-round.mjs open <slug> <PNN>`, then acts on each command's exit code with these bullets:
    - `- Exit 0:` copy the lines into the Brief, commit the changed unit suites, `plan.md`, and the phase file as `test(<slug>): kill PNN mutation survivors`, then continue the Gate.
    - `- Exit 1:` stop as Gate step 4's exit 1 (the script already reverted every round change).
    - `- Exit 3:` dispatch Card `SNN` once to `senior-engineer`. When it returns, run its `Done when` and the Oracle diff, skipping `card-check.mjs`. On a stop or failed check, run `fail <slug> <PNN> --reason "<what failed>"`. Otherwise run `check <slug> <PNN>` with one `--claim "<id>=<reason>"` per `Equivalent:` report line.
    - `- Exit 4:` dispatch `mutation-reviewer` once with the Card, `git diff HEAD` plus new files under the Card's `Files`, and the spec path. Then run `verdict <slug> <PNN> approve|reject`, passing each `Confirmed:` line as `--confirmed` and each `Critique:` or `Rejected:` line as `--critique`.
    - `- Exit 5:` commit `plan.md` and the phase file as `docs(<slug>): block SNN mutation fixes`, and end the Brief with the printed lines.
    - `- Exit 6:` ask the Developer one question listing the printed `Equivalent:` lines, with `approve` and `decline` (with no Developer to answer, `decline`), then run `cap <slug> <PNN> approve|decline`.
    - `- Ladder:` the Escalation ladder does not apply to mutation fix Cards; each is dispatched once.
  - `mutation-reviewer` is named on the `- Exit 4:` line and nowhere else in the file.
  - Commits table: add both rows above. Escalate Only: add "mutation equivalents over the waiver cap (`mutation-round.mjs` exit 6)". Triage: delete both surviving-mutant rows. Brief: add that fix rounds add the `Mutation fixes:` and `Equivalent:` lines.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; name a mutation tool; change any line locked tests read (`[R127-10]`, `[R127-11]` read step 4, `Mutation stopped:` with `Next: gate PNN`, and the Brief's `Mutation:` and `Mutation log:`)
- **Done when:** `node --test --test-name-pattern="R128-11|R128-12|R128-13|R128-14|R129-10|R129-11|Q-clean-mutation-pass" ".github/tools/workflow-core/tests/acceptance/p10-s06.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - Mutation Fix Card format and live docs

- **Kind:** build
- **Goal:** PHASE-FORMAT documents the Mutation Fix Card that `mutation-round.mjs` writes, and the Phase Gate docs describe fix rounds instead of Triage for survivors.
- **Depends on:** S06
- **Tier:** junior - pinned documentation edits
- **Review:** required - test literal in product code
- **Scenarios:**
  - R100-05: Given `.github/skills/work-planner/references/PHASE-FORMAT.md`, when read, then a `## Mutation Fix Card` section names each of `` `Round base` ``, `` `Targets` ``, `` `Critique` ``, `` `Claims` ``, `` `Confirmed equivalents` ``, `` `Rerun survivors` ``, `` `Rerun summary` ``, `` `Verdict` ``, and `mutation-round.mjs`.
  - R100-06: Given `docs/phase-gate/04-mutation-testing.md`, when read, then it holds `mutation-round.mjs` and `mutation-reviewer`, and no line holds `triage` (any case).
  - R100-07: Given `docs/phase-gate/06-triage.md` and `docs/phase-gate/README.md`, when read, then no line of `06-triage.md` holds `mutant` or `survivor` (any case), and no line of `README.md` holds both `survivor` and `Triage`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p10-s07.test.mjs`
- **Files:** edit `.github/skills/work-planner/references/PHASE-FORMAT.md`; edit `docs/phase-gate/04-mutation-testing.md`; edit `docs/phase-gate/06-triage.md`; edit `docs/phase-gate/README.md`
- **Patterns:** `.github/skills/work-planner/references/PHASE-FORMAT.md:42 - Card Schema field bullets`; `docs/phase-gate/04-mutation-testing.md:130 - Stage 3, the section to rewrite`
- **Decisions:**
  - PHASE-FORMAT: add `## Mutation Fix Card` after `## Card Schema`. It says `/pull-work`'s `mutation-round.mjs` writes these `fix` Cards during a Gate and nobody else edits them. It lists one bullet per extra label: `Round base` (snapshot tree sha), `Targets`, `Critique`, `Claims`, `Confirmed equivalents`, `Rerun survivors`, `Rerun summary`, `Rerun log`, and `Verdict`. It also states the caps: at most 3 rounds and 3 waived equivalents per Gate run.
  - `04-mutation-testing.md`: the exit-2 edges (lines 33, 97) and the exit table row (line 111) route to "Mutation Fix Rounds"; every other line holding `triage` in any case is reworded too, including `Untriaged` (line 98) and `Gate triage` (line 140). Stage 3's survivor flowchart and text become: up to 3 `senior-engineer` fix rounds on unit suites only, each passing round judged by `mutation-reviewer`, approved fixes committed as `test(<slug>): kill PNN mutation survivors`, and exhaustion blocking the last fix Card for `/work-planner`. Leave every other section unchanged.
  - `06-triage.md`: line 5 drops "or mutation survivor"; delete the two surviving-mutant rows. `README.md`: the `S4 -->|survivor / incomplete run| Triage` edge becomes `S4 -->|survivors| Fix["Mutation Fix Rounds"]` and `S4 -->|incomplete run| MStop["Mutation stopped; Next stays gate PNN"]`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `docs/walkthrough-*.md`, or `language-addons/**`; name a mutation tool in the PHASE-FORMAT edit
- **Done when:** `node --test --test-name-pattern="R100-05|R100-06|R100-07" ".github/tools/workflow-core/tests/acceptance/p10-s07.test.mjs"` exits 0 (and the full suite excluding `{regression-exclude}` exits 0); 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
