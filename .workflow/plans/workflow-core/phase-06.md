# P06 - Three Tiers, engineer agents, escalation ladder

- **Outcome:** every Card has a `junior`, `senior`, or `main` Tier; `/pull-work` sends `junior` Cards to `junior-engineer`, `senior` Cards to `senior-engineer`, and implements `main` Cards inline; every engineer return is checked by commands, a stop is reverted by one script and climbs `junior` -> `senior` -> `blocked`; `/work-planner` builds setup Cards through `senior-engineer` with one retry; the `small` lane hands execution to `/pull-work`.
- **Covers:** R95 (`small`-lane hand-off), R96, R97, R98, R99, R17 (`senior` Cards), R22 (`junior-engineer`, `senior-engineer` never ask), Q-no-cold-start-on-small-work
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Tests read skill and agent text through markers only: paths, commands, label line starts a card names, and exact lines a card pins. Never a whole sentence.
  - Script tests build a git repository with `tempRepo()` from `C/support/harness.mjs`, write `.workflow/` and `src/` fixtures, commit, and run the script with `repo.run(<script>, args)`.
  - `K` = `.github/skills/pull-work/scripts/card-check.mjs`. It never stages, commits, or touches `.workflow/`.
  - `coder.agent.md` stays in place this phase (P07 deletes it); no card edits it.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R98-01]` or `[Q-no-cold-start-on-small-work]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible (presented at Phase Review):**
  - R96 @ `/work-planner`: counting stops per Card per run, tightening a Card, and spotting a cause outside the repository - agent runtime behavior; S04 pins the labeled rule lines and S02 tests the revert
  - R99 @ `/pull-work`: the read-only once-over and the at-most-two-dispatches limit - agent runtime behavior; S07 pins the labeled rule lines and S02 tests the revert
  - R98 @ `senior-engineer`: choosing structure only inside `Files` - model judgment; S01 pins the boundary lines and S02 tests the out-of-`Files` check
  - Q-no-cold-start-on-small-work: the dispatch count of a real run - agent runtime behavior; S06 pins that `main` Cards dispatch no engineer agent
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-06.md R22-05 R22-06 R98-01 R98-02 R98-03 R98-04 R98-05 R98-06 R99-01 R99-02 R99-03 R99-04 R97-01 R97-02 R97-03 R97-04 R97-05 R17-10 R96-01 R96-02 R96-03 R96-04 R96-05 R95-02 R95-03 R97-06 R97-07 R97-08 R98-07 R98-08 Q-no-cold-start-on-small-work R99-05 R99-06 R99-07 R99-08 R99-09 R98-09 R98-10 R99-10 R99-11`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - junior-engineer and senior-engineer agents

- **Kind:** build
- **Goal:** `.github/agents/` holds a `junior-engineer` and a `senior-engineer` agent that implement one Card, never ask the Developer, and read only the Card.
- **Depends on:** none
- **Tier:** main - writes new agent instruction text (Left To Planning) that later Cards dispatch to
- **Review:** required - no mutation gate
- **Scenarios:**
  - R22-05: Given `junior-engineer.agent.md` and `senior-engineer.agent.md`, then each has the line `Asks the Developer: never - stop and report to the caller.`
  - R22-06: Given both files, then the front matter `name:` is `junior-engineer` and `senior-engineer` and the first `model:` entry is `Claude Haiku 5.5 (copilot)` and `Claude Sonnet 5.5 (copilot)`
  - R98-01: Given `senior-engineer.agent.md`, then a line starting `- **May choose:**` contains `Files` and `Decisions`, and a line starting `- **Never edits:**` contains `Files`, `Oracle`, `public interface`, `persisted format`, and `Do not`
  - R98-02: Given both files, then neither contains `language.md` or `Glossary` (closed-world), and each has a line starting `- **Stops when:**` containing `Files`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p06-s01.test.mjs`
- **Files:** create `.github/agents/junior-engineer.agent.md`; create `.github/agents/senior-engineer.agent.md`; edit `.github/agents/README.md`
- **Patterns:** `.github/agents/coder.agent.md:1 - front matter, never-asks line, numbered steps, Report list`; `.github/agents/test-author.agent.md:1 - Mid-tier model list`
- **Decisions:**
  - `junior-engineer`: copy `coder.agent.md`, then set `name: junior-engineer`, description `"Implement one junior-tier Card until its locked acceptance tests pass."`, same `model` list and `reasoning-effort: medium`. Body adds `- **Stops when:** a file outside \`Files\` must change, a locked test looks wrong, or the same failure repeats after 3 attempts.`
  - `senior-engineer`: same front matter shape; `name: senior-engineer`; description `"Implement one senior-tier, setup, or escalated Card within its Files, choosing only what the Card leaves unpinned."`; `model:` `Claude Sonnet 5.5 (copilot)`, `GPT-6.1 Terra (copilot)`, `Gemini 4 Neon (copilot)`; `reasoning-effort: medium`.
  - `senior-engineer` body: the never-asks line, then `coder`'s steps 1-6 and Report, plus these lines: `- **May choose:** internal structure inside the Card's \`Files\` that the \`Decisions\` leave unpinned; obey every Decision.` `- **Never edits:** a path outside \`Files\`, a locked acceptance test or other Oracle path, a public interface or persisted format, or anything a \`Do not\` line forbids.` `- **Stops when:** the Card cannot be done inside \`Files\` and these limits; report to the caller what was tried and why. A stop report from \`junior-engineer\`, when given, is the starting point.`
  - `README.md`: add a roster row and a Pinned Model Lists row for each (`junior-engineer` Cheap / `medium`, `senior-engineer` Mid / `medium`); leave the `coder` rows.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit or delete `coder.agent.md`; name the Glossary or `.workflow/language.md` in either agent.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 4 scenarios above; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S02 - card-check.mjs checks and reverts one Card's changes

- **Kind:** build
- **Goal:** one script reports a Card's changes outside its `Files` or on the Oracle, and on request reverts that Card's uncommitted changes to HEAD without touching other running Cards.
- **Depends on:** none
- **Tier:** main - shared script that S04, S06, and S07 call; destructive git work
- **Review:** required - runs git operations and deletes files
- **Scenarios:**
  - R98-03: Given calc's `phase-02.md` card S05 with `- **Files:** edit \`src/a.js\`` and both `src/a.js` and `src/registry.js` modified, when K runs `calc S05`, then exit 1, stdout is exactly `outside Files: src/registry.js`, and every file is unchanged (failure)
  - R98-04: Given plan `- Oracle: \`tests/acceptance\`` and `tests/acceptance/x.test.mjs` modified, when K runs `calc S05`, then exit 1 and stdout contains the line `Oracle changed: tests/acceptance/x.test.mjs` (failure)
  - R98-05: Given only `src/a.js` and `.workflow/plans/calc/plan.md` modified, when K runs `calc S05`, then exit 0 with empty stdout
  - R98-06: Given args `calc`, when K runs, then exit 2 and stderr `usage: node card-check.mjs <slug> <SNN> [--revert]`; given `calc S09` with no `## S09` heading, then exit 2 and stderr `No Card S09 in .workflow/plans/calc/.` (failure)
  - R99-01: Given S05 `Files` `src/a.js`, `src/a.js` modified and staged, untracked `src/new.js`, `src/registry.js` modified, `tests/acceptance/x.test.mjs` modified, and `plan.md` modified, when K runs `calc S05 --revert`, then exit 0, the three `src/` paths and the test equal HEAD (`src/new.js` absent), `plan.md` keeps its change, and stdout is one `reverted: <path>` line per path, sorted
  - R99-02: Given plan slice row `| S03 | b | in progress |`, S03 `Files` `src/b.js`, and both `src/b.js` and `src/a.js` modified, when K runs `calc S05 --revert`, then `src/a.js` equals HEAD and `src/b.js` keeps its change
  - R99-03: Given a stop reverted with `--revert`, when `git status --porcelain` runs, then it lists only paths under `.workflow/plans/calc/`
  - R99-04: Given plan `- Tests locked: none (small lane)` and an untracked `tests/acceptance/y.test.mjs`, when K runs `calc S05`, then exit 1 with line `Oracle changed: tests/acceptance/y.test.mjs` (failure)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p06-s02.test.mjs`
- **Files:** create `.github/skills/pull-work/scripts/card-check.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/route.mjs - git status parsing, phase-file card lookup, backticked path extraction`
- **Decisions:**
  - Usage `node card-check.mjs <slug> <SNN> [--revert]`; wrong arguments print the usage line on stderr, exit 2.
  - The Card is the `## SNN - ` section in the highest-numbered `.workflow/plans/<slug>/phase-NN.md` that has it; its paths are the backticked paths on its `- **Files:**` line (`none` = no paths). A path matches when it equals an entry or starts with an entry ending in `/`.
  - Changed paths: `git status --porcelain --untracked-files=all`, the path after ` -> ` for a rename, forward slashes. Ignored always: paths under `.workflow/plans/<slug>/`, and paths matching the `Files` of any other card whose `plan.md` slice row status is `in progress`.
  - Oracle paths: backticked paths on `plan.md`'s `- Oracle:` line. An Oracle change is a changed path under an Oracle path, plus `git diff --name-only <Tests locked> -- <oracle>` when `Tests locked` holds a backticked sha.
  - Check mode output: `Oracle changed: <path>` lines, then `outside Files: <path>` lines, each group sorted; any line -> exit 1, none -> exit 0. A path reported as Oracle is not also reported as outside Files.
  - `--revert`: every changed path not ignored (inside or outside `Files`, Oracle included) is restored to HEAD (`git restore --source=HEAD --staged --worktree -- <path>` for tracked; delete for untracked); print `reverted: <path>` per path, sorted; exit 0.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; stage, commit, stash, or edit `.workflow/`; add dependencies.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 8 scenarios above; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S03 - Three Tiers in the phase format and planning rules

- **Kind:** build
- **Goal:** the phase format and `work-planner`'s Slicing rules define `junior`, `senior`, and `main`, limit `main`, and flag `senior` Cards for review when mutation is unsupported.
- **Depends on:** none
- **Tier:** delegate - text edits with every line pinned
- **Review:** required - test literal in product code
- **Scenarios:**
  - R97-01: Given `PHASE-FORMAT.md`, then a line starting `- **Tier:**` contains `` `junior` ``, `` `senior` ``, `` `main` ``, `junior-engineer`, and `senior-engineer`
  - R97-02: Given `PHASE-FORMAT.md`, then a line starting `- **Diagnosis**` contains `blocked`
  - R97-03: Given `work-planner` SKILL.md, then one line contains `` `main` ``, `` `small` ``, `` `fix` ``, and `one line in one product file`
  - R97-04: Given `work-planner` SKILL.md, then one line contains `Setup cards are \`senior\``, and no line contains `Setup cards are \`main\``
  - R97-05: Given the `### Phase Review` section of `work-planner` SKILL.md, then a line containing `Define` contains `` `junior` ``, `` `senior` ``, and `` `main` ``
  - R17-10: Given `work-planner` SKILL.md, then one line contains `` `senior` ``, `` `main` ``, and `Review: required - no mutation gate`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p06-s03.test.mjs`
- **Files:** edit `.github/skills/work-planner/references/PHASE-FORMAT.md`; edit `.github/skills/work-planner/SKILL.md`
- **Patterns:** `.github/skills/work-planner/references/PHASE-FORMAT.md:34 - Tier line`; `.github/skills/work-planner/SKILL.md:141 - Tier bullet`
- **Decisions:**
  - PHASE-FORMAT Tier line: `` - **Tier:** `junior` (`junior-engineer` agent; the default) | `senior` (`senior-engineer` agent) | `main` (the `/pull-work` session, inline) - one-line reason; the former value `delegate` runs as `junior` ``. Skeleton: `- **Tier:** junior - mirrors an existing command handler`.
  - PHASE-FORMAT: after `Outcome`, add `` - **Diagnosis** (optional): written when the Card is set `blocked`: what stopped, what was tried, and the cause ``. Replace "sends a `delegate` card's section verbatim to `coder`" with "sends a `junior` or `senior` card's section verbatim to `junior-engineer` or `senior-engineer`"; replace "never dispatched to `coder`" and "for coder kinds" and "(coder kinds)" with "never dispatched to an engineer agent", "for engineer kinds", "(engineer kinds)".
  - SKILL.md Slicing: the Tier bullet becomes: `` - Propose a Tier per card with a one-line reason. `junior` (the default) goes to `junior-engineer`: the card follows an existing pattern and its Decisions pin everything. `senior` goes to `senior-engineer`: cards that create structure later cards build on or need judgment the card can't pin. Setup cards are `senior`. The user confirms Tiers at phase review. `` then the bullet: `` - `main` is implemented inline by `/pull-work`: propose it only for every non-setup card of a `small`-lane plan and, in the `standard` lane, a `fix` card whose planned change is one line in one product file. ``
  - SKILL.md Review rule sentence: `When the plan's mutation testing is unsupported, every \`senior\` and \`main\` card is also \`Review: required - no mutation gate\`, ...` (rest unchanged).
  - SKILL.md Phase Review step 2: `Define \`junior\`, \`senior\`, \`main\`, and \`Review: required\` in plain words ...`. Roles table: replace the `coder` row with `junior-engineer` (agent, cheap; makes one `junior` card's tests pass) and `senior-engineer` (agent, mid; one `senior`, setup, or escalated card) rows, both writing product code.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change any other section of either file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 6 scenarios above; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S04 - /work-planner builds setup Cards through senior-engineer

- **Kind:** build
- **Goal:** `work-planner`'s Setup Build dispatches each setup Card to `senior-engineer`, checks it with commands, retries once, and blocks with a clean tree.
- **Depends on:** S01, S02, S03
- **Tier:** delegate - replaces one section with pinned lines
- **Review:** required - test literal in product code
- **Scenarios:**
  - R96-01: Given the `### Setup Build` section of `work-planner` SKILL.md, then a line starting `- Dispatch:` contains `senior-engineer` and `Done when`, and no line of the section contains `coder.agent.md` or `in this session`
  - R96-02: Given the section, then a line starting `- Pass:` contains `card-check.mjs <slug> <SNN>` and `build(<slug>): <slice name>`
  - R96-03: Given the section, then a line starting `- Stop:` contains `card-check.mjs <slug> <SNN> --revert`
  - R96-04: Given the section, then a line starting `- Retry:` contains `once more` and `network`, and a line starting `- Blocked:` contains `Diagnosis`, `Next: blocked SNN`, and `Continue: run /work-planner <slug> in a fresh Conversation.`
  - R96-05: Given the section, then a line starting `- Then:` contains `Phase Review`; and the `## Commits` table has a row containing `setup Card blocked` and `docs(<slug>): block SNN`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p06-s04.test.mjs`
- **Files:** edit `.github/skills/work-planner/SKILL.md`
- **Patterns:** `.github/skills/work-planner/SKILL.md:96 - the Setup Build section being replaced`
- **Decisions:**
  - The section body becomes exactly these lines under `### Setup Build (\`Next\` names a setup Card)`:
  - `` - Dispatch: send each setup Card named in `Next`, in Card order, one at a time, verbatim with its materialized `Done when` command, to `senior-engineer`; never edit a setup Card's `Files` yourself. ``
  - `` - Pass: the `Done when` command exits 0 and `node .github/skills/pull-work/scripts/card-check.mjs <slug> <SNN>` exits 0; set the Card `completed`, recompute `Next`, and commit `build(<slug>): <slice name>` (Commits). ``
  - `` - Stop: `senior-engineer` reports it cannot finish, `Done when` fails, or `card-check.mjs` exits 1; run `node .github/skills/pull-work/scripts/card-check.mjs <slug> <SNN> --revert`. ``
  - `` - Retry: on the first stop of a Card in this run, tighten the Card (pin the `Decisions` or `Do not` lines the stop showed missing) and dispatch it once more; a cause outside the repository (a missing tool, network, credential, or permission) gets no retry. ``
  - `` - Blocked: on a second stop in this run, or a cause outside the repository, write `- **Diagnosis:**` on the Card, set it `blocked` and `Next: blocked SNN`, commit, and stop with a brief naming the cause and what the Developer must do, ending with `Continue: run /work-planner <slug> in a fresh Conversation.` Ask no question. ``
  - `` - Then: when every setup Card is `completed`, continue into Phase Review in the same run. A later run at `Next: blocked SNN` runs Revise, and the Card again gets at most one retry. ``
  - Commits table: add the row `| setup Card blocked | none | \`docs(<slug>): block SNN\` |` after the `setup Card built` row.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change other sections.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 5 scenarios above; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S05 - The small lane hands execution to /pull-work

- **Kind:** build
- **Goal:** a `small`-lane Phase Review commits its approved tests in one commit and hands execution to `/pull-work` like the `standard` lane.
- **Depends on:** S04
- **Tier:** delegate - two pinned sentence edits
- **Review:** required - test literal in product code
- **Scenarios:**
  - R95-02: Given the `### Phase Review` section of `work-planner` SKILL.md, then one line contains `` `small` ``, `test(<slug>): add PNN acceptance tests`, and `Continue line`
  - R95-03: Given the `## Lanes` section, then the line starting `` - `small`: `` contains `/pull-work`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p06-s05.test.mjs`
- **Files:** edit `.github/skills/work-planner/SKILL.md`
- **Patterns:** `.github/skills/work-planner/SKILL.md:94 - Phase Review step 3`
- **Decisions:**
  - Phase Review step 3: after the `standard`-lane lock sentence, insert `In the \`small\` lane, commit the tests with \`plan.md\` and the phase file in one commit \`test(<slug>): add PNN acceptance tests\`; there is no lock.` The step keeps its ending `` `Next` is now executable, so end the run with the Continue line. ``
  - Lanes `small` bullet: append `` Like every lane, it plans in `/work-planner` and executes in `/pull-work`. ``
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change other sections.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 2 scenarios above; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S06 - /pull-work dispatches by three Tiers and checks every return

- **Kind:** build
- **Goal:** `/pull-work` routes `junior`, `senior`, and `main` Cards to their implementer and checks every return with commands.
- **Depends on:** S01, S02
- **Tier:** delegate - replaces Dispatch steps 4-6 with pinned lines
- **Review:** required - test literal in product code
- **Scenarios:**
  - R97-06: Given the `## Dispatch` section of `pull-work` SKILL.md, then one line contains `` `junior` `` and `junior-engineer`, and one line contains `` `senior` `` and `senior-engineer`
  - R97-07: Given the section, then one line contains `` `delegate` `` and `` `junior` ``
  - R97-08: Given the section, then no line contains `coder`
  - R98-07: Given the section, then one line contains `Done when`, `git diff --exit-code <Tests locked> -- <Oracle>`, and `card-check.mjs <slug> <SNN>`
  - R98-08: Given the section, then the line containing `fixture-leak.mjs` contains `` `junior` `` and `` `senior` ``
  - Q-no-cold-start-on-small-work: Given the section, then one line contains `` `main` ``, `inline`, and `no engineer agent`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p06-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:61 - Dispatch steps 4-6 being replaced`
- **Decisions:**
  - Step 4 becomes `4. Route by \`Tier\`:` with sub-bullets: `` - `junior`: send the card verbatim to `junior-engineer`, adding only the materialized command. A card with the former value `delegate` is a `junior` card; edit no phase file. `` / `` - `senior`: send the card verbatim to `senior-engineer`, adding only the materialized command. `junior` and `senior` cards whose `Files` don't overlap run in parallel. `` / `` - `main`: implement it inline in this session, with no engineer agent, under the rules in `.github/agents/junior-engineer.agent.md`. Never implement a `junior` or `senior` card inline. ``
  - Step 5 becomes: `` 5. Verify with commands after every card: rerun the materialized `Done when` command (exit 0 with the expected test count), run `git diff --exit-code <Tests locked> -- <Oracle>` (`HEAD` in the `small` lane), and run `node .github/skills/pull-work/scripts/card-check.mjs <slug> <SNN>`. Any failure is a stop (Escalation). ``
  - Step 6: `For a passing \`junior\` or \`senior\` card, run ...fixture-leak.mjs...` (rest unchanged).
  - Leave the paragraph after step 7 (`A \`coder\` stop climbs ...`) to S07, except replace its two words `coder` with `junior-engineer` so the section names no `coder`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change other sections.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 6 scenarios above; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S07 - Escalation ladder in /pull-work

- **Kind:** build
- **Goal:** a stop reverts the Card's changes, climbs once from `junior-engineer` to `senior-engineer`, and otherwise ends `blocked` with a diagnosis, a clean tree, and the `/work-planner` Continue line.
- **Depends on:** S06, S02
- **Tier:** delegate - replaces one paragraph with pinned lines
- **Review:** required - test literal in product code
- **Scenarios:**
  - R99-05: Given `pull-work` SKILL.md, then a `## Escalation` section exists, and its line starting `- Junior stop:` contains `card-check.mjs <slug> <SNN> --revert`, `senior-engineer`, and `stop report`
  - R99-06: Given the section, then a line starting `- Senior stop` contains `read-only`, `Diagnosis`, `Next: blocked SNN`, and `Continue: run /work-planner <slug> in a fresh Conversation.`
  - R99-07: Given the section, then a line starting `- Main stop:` contains `--revert` and `no agent`
  - R99-08: Given the section, then a line starting `- Outside cause:` contains `network`, `credential`, and `Escalate Only`
  - R99-09: Given the section, then a line starting `- Limit:` contains `twice`; and the `## Dispatch` section has no line containing `climbs`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p06-s07.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:68 - the stop paragraph being replaced`
- **Decisions:**
  - Delete the Dispatch paragraph starting `A \`junior-engineer\` stop climbs` (S06 renamed it). Add `## Escalation` after `## Dispatch` with the intro `A stop is an agent stop, a failed check in Dispatch step 5, or an out-of-\`Files\` edit. An Oracle change counts as a stop.` then exactly:
  - `` - Junior stop: run `node .github/skills/pull-work/scripts/card-check.mjs <slug> <SNN> --revert`, then dispatch the card once to `senior-engineer` with `junior-engineer`'s stop report. The `Tier` line stays; the brief names the escalation. A pass completes the slice normally. ``
  - `` - Senior stop (a `senior` card, or an escalated card's `senior-engineer` dispatch): do a read-only once-over of the card, the stop reports, and `git diff`, editing no product file; run `card-check.mjs <slug> <SNN> --revert`; write `- **Diagnosis:**` on the card; set it `blocked` and `Next: blocked SNN`; commit; end with `Continue: run /work-planner <slug> in a fresh Conversation.` ``
  - `` - Main stop: run `card-check.mjs <slug> <SNN> --revert` and follow the Senior stop path with no agent dispatch. ``
  - `` - Outside cause: when the cause is a missing tool, network, credential, or permission, or an Escalate Only item, the brief names the cause and what the Developer must do; an Escalate Only item asks its one question. The card still ends `blocked` with the tree clean. ``
  - `` - Limit: no card is dispatched more than twice in one run, a stop never reverts another card's `Files`, and this session never implements a `junior` or `senior` card's code. ``
  - Route's step table and Brief stay unchanged.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change other sections.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 5 scenarios above; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S08 - card-check.mjs treats a rename as a change to both paths

- **Kind:** build
- **Goal:** `card-check.mjs` checks and reverts a staged rename's original path as well as its new path, and a revert never deletes or rewrites another running Card's file.
- **Depends on:** S02
- **Tier:** main - destructive git logic in a shared script; the fix follows a P06 Review finding
- **Review:** required - runs git operations and deletes files
- **Scenarios:**
  - R98-09: Given S05 `- **Files:** create \`src/c.js\`` and a staged `git mv src/registry.js src/c.js`, when K runs `calc S05`, then exit 1 and stdout is exactly `outside Files: src/registry.js` (failure)
  - R98-10: Given S05 `Files` `create src/c.js` and a staged `git mv tests/acceptance/x.test.mjs src/c.js`, when K runs `calc S05`, then exit 1, stdout has the line `Oracle changed: tests/acceptance/x.test.mjs`, and no line `outside Files: tests/acceptance/x.test.mjs` (failure)
  - R99-10: Given a staged `git mv src/registry.js .workflow/plans/calc/registry.md`, when K runs `calc S05 --revert`, then exit 0, `src/registry.js` equals HEAD, `.workflow/plans/calc/registry.md` still exists, stdout is `reverted: src/registry.js`, and `git status --porcelain` lists only paths under `.workflow/plans/calc/`
  - R99-11: Given S03 `in progress` owning `src/b.js`, `src/b.js` changed to `b2`, then a staged `git mv src/b.js src/c.js`, when K runs `calc S05 --revert`, then exit 0, `src/c.js` is absent, `src/b.js` holds `b2`, stdout is `reverted: src/c.js`, and `git status --porcelain` lists only `src/b.js`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p06-s08.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/card-check.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:112 - changedEntries() already records a rename's source`
- **Decisions:**
  - A rename entry (`R` in the status code) yields two changed paths: its new path and its original path. Each is matched against `Files`, the Oracle, and the ignore rules on its own, in check mode and in `--revert`. A copy (`C`) yields only its new path.
  - `--revert` on a rename, by which paths are ignored (plan folder, or another `in progress` Card's `Files`):
    - neither ignored: revert both as today (new path removed, original restored to HEAD); print both.
    - new path ignored, original not: `git restore --source=HEAD --staged --worktree -- <original>`; print only the original.
    - original ignored, new path not: move the file back with `git mv -f -- <new> <original>`, keeping its content; print only the new path.
    - both ignored: touch neither, print nothing.
  - Every other path keeps S02's revert behavior; output stays sorted `reverted: <path>` lines.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; stage, commit, stash, or edit `.workflow/`; add dependencies; change S02's usage, exit codes, or output lines.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"` exits 0; targets the 4 scenarios above; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.
