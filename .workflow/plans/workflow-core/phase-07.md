# P07 - Live docs and seamless transition

- **Outcome:** no live doc names `coder` or uses `delegate` as a Tier value outside the former-value statement; `coder.agent.md` is gone from the source and the Update Script removes it from an existing Home Repo; plans written before the split run unedited; locked tests that named the old command or agent are rewritten with their scenario IDs kept; every acceptance suite in the repository passes.
- **Covers:** R100, R101, Q-context-zone-observational-not-a-gate (not expressible)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Live docs are `.github/**` minus any path containing `/tests/`, `language-addons/**`, root `README.md`, `docs/walkthrough-*.md`, and `.workflow/language.md`.
  - A stale `coder` is the whole word, case-insensitive (`/\bcoder\b/i`). A stale `delegate` is `` `delegate` `` or `Tier: delegate` on a line that does not also contain `junior`. Plain English "delegates"/"Delegated" is not stale.
  - Tests read skill, agent, and doc text through markers only: paths, commands, label line starts, and the exact lines a card pins. Never a whole sentence.
  - Update Script tests copy `scripts/update-home.mjs` and `scripts/agent-pins.mjs` into a temp source and run it against a `tempRepo()` Home, as in `tests/home-repo-workflow/p06-s02.test.mjs:38-83`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/**/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R100-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible (presented at Phase Review):**
  - Q-context-zone-observational-not-a-gate: peak context tokens per Conversation are read from Conversation Logs after a real Phase - agent runtime telemetry, observational by the spec
  - R101 @ Copilot CLI and Claude Code dispatch by name (`/tasks` shows `senior-engineer` on Sonnet) - Harness runtime; S09 pins the installed Claude form (`model: sonnet`) and P06 `[R22-06]` pins the Copilot list
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/**/*.test.mjs"` (every acceptance suite in the repository)
  - traceability: rerun the suite with `--test-reporter=tap` into a file outside the repository, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <that file> --phase-file .workflow/plans/workflow-core/phase-07.md R100-01 R100-02 R100-03 R100-04 R100-05 R100-06 R101-01 R101-02 R101-03 R101-04 R101-05 R22-04 R27-01 R27-02 R27-03 R28-02 R28-03 Q-cross-stack-consistency R42-05 R47-03`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests tests/acceptance/p01-s01.test.mjs tests/acceptance/p01-s02.test.mjs tests/acceptance/p01-s03.test.mjs tests/home-repo-workflow/p04-s03.test.mjs`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - [R22-04] stops naming coder

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** `[R22-04]` checks only `test-author`, `test-reviewer`, and `repo-scout`, so deleting `coder.agent.md` leaves it passing; `[R22-05]` already covers both engineer agents.
- **Depends on:** none
- **Tier:** main - locked test rewrite reviewed at Phase Review
- **Review:** none
- **Restores:** R22-04 (reads `.github/agents/coder.agent.md`, which S04 deletes)
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p01-s03.test.mjs`
- **Files:** edit `.github/tools/workflow-core/tests/acceptance/p01-s03.test.mjs`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p01-s03.test.mjs:17 - neverAskingFiles list`
- **Decisions:** drop `'coder'` from `neverAskingFiles`; test title becomes `[R22-04] test-author, test-reviewer, and repo-scout state they never ask the Developer`. No other line changes.
- **Do not:** edit any other test or product file.
- **Done when:** the `git diff` of the file shows only the list entry and the title changed, approved at Phase Review.

## S02 - Walkthrough tests expect the /work-planner defect command

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the walkthrough tests expect the defect report as `/work-planner calc-repl bug: ...` and the Quick Reference row as `/work-planner [<slug>] bug: <description>` (R93), keeping every scenario ID.
- **Depends on:** none
- **Tier:** main - locked test rewrite reviewed at Phase Review
- **Review:** none
- **Restores:** R27-01, R27-02, R27-03, R28-02, R28-03, Q-cross-stack-consistency (each expects `/pull-work ... bug:`, which R93 redirects)
- **Acceptance tests:** `tests/acceptance/p01-s01.test.mjs`, `tests/acceptance/p01-s02.test.mjs`, `tests/acceptance/p01-s03.test.mjs`
- **Files:** edit the three files above
- **Patterns:** `tests/acceptance/p01-s01.test.mjs:123`, `tests/acceptance/p01-s02.test.mjs:108`, `tests/acceptance/p01-s02.test.mjs:266`, `tests/acceptance/p01-s03.test.mjs:243-244`, `tests/acceptance/p01-s03.test.mjs:337`, `tests/acceptance/p01-s03.test.mjs:375` - the six expectations
- **Decisions:** in those six places only, replace `/pull-work calc-repl bug:` with `/work-planner calc-repl bug:` (regexes: `\/work-planner calc-repl bug:`), and `/pull-work <slug> bug: <description>` with `/work-planner [<slug>] bug: <description>`. Titles and every other assertion stay.
- **Do not:** edit walkthrough docs or other tests.
- **Done when:** the `git diff` of the three files shows only those six expectations changed, approved at Phase Review.

## S03 - [R42-05] fixture carries the Sessions its Glossary names

- **Kind:** test-fix
- **Scope:** fixture
- **Goal:** `[R42-05]`'s Project Repo fixture holds every Session the copied Glossary names, so `workflow-check` reports no `chain/broken-link` caused by the fixture.
- **Depends on:** none
- **Tier:** main - fixture-only repair applied by Fixture Repair
- **Review:** none
- **Restores:** R42-05; gate finding: `.workflow/language.md:60-61` name `context-2026-11-28-2052.md` and `context-2026-11-28-1748.md`, which `projectRepo()` does not copy, so `workflow-check` exits 1 with `chain/broken-link`
- **Acceptance tests:** `tests/home-repo-workflow/p04-s03.test.mjs`
- **Files:** edit `tests/home-repo-workflow/p04-s03.test.mjs`
- **Patterns:** `tests/home-repo-workflow/p04-s03.test.mjs:42-53 - projectRepo()`
- **Decisions:** in `projectRepo()`, replace the single-Session copy with a copy of every `context-*.md` file under the real `.workflow/sessions/` (read with `readdirSync`) into the fixture's `.workflow/sessions/`. No assertion changes.
- **Do not:** change any assertion; edit `.workflow/language.md` or any other file.
- **Done when:** the Fixture Repair Check passes and `[R42-05]` passes.

## S04 - Retire the coder agent

- **Kind:** build
- **Goal:** the source ships `junior-engineer` and `senior-engineer` and no `coder`, and the Update Script removes an installed `coder` from an existing Home Repo.
- **Depends on:** S01
- **Tier:** junior - one file deletion and pinned README row edits
- **Review:** required - changes a public interface (removes the dispatchable `coder` agent)
- **Scenarios:**
  - R100-01: Given the repository, then `.github/agents/` has `junior-engineer.agent.md` and `senior-engineer.agent.md` and no `coder.agent.md`, `.github/agents/README.md` has a line starting `` | `junior-engineer` | `` containing `` `junior` `` and one starting `` | `senior-engineer` | `` containing `` `senior` ``, and no line of it matches `/\bcoder\b/i`
  - R101-01: Given a Home installed from a source whose `.github/agents/` is the repository's `.github/agents/*.agent.md` plus a `coder.agent.md`, when the Update Script runs from a source holding exactly the repository's `.github/agents/*.agent.md`, then the Home has no `.github/agents/coder.agent.md` and no `.claude/agents/coder.agent.md`, both engineer files exist in both folders, and the `Files:` line's removed count is at least 1
  - R101-02: Given the same Home after that run, when the Update Script runs again from the same source, then exit 0 and the output has a line matching `^Files: 0 installed, \d+ replaced, 0 removed$`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p07-s04.test.mjs`
- **Files:** delete `.github/agents/coder.agent.md`; edit `.github/agents/README.md`
- **Patterns:** `.github/agents/README.md:11-12 - engineer roster rows`
- **Decisions:**
  - `README.md`: delete the `coder` roster row (line 10) and the `coder` Pinned Model Lists row (line 28).
  - Line 40 becomes: ``- To run `junior` Cards on a local model, place your local model ID first in [junior-engineer.agent.md](./junior-engineer.agent.md).``
  - Line 41 becomes: ``- If `junior-engineer` repeatedly stops on the same type of Card, tighten the Card's `Decisions` and `Patterns` rather than upgrading its model; `/pull-work` already escalates a stopped `junior` Card to `senior-engineer`.``
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `tests/**`, `scripts/**`, or either engineer agent file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/**/*.test.mjs"` exits 0; targets R100-01, R101-01, R101-02; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S05 - Workflow Core skill docs name the engineers

- **Kind:** build
- **Goal:** every live doc under `.github/` names `junior-engineer`/`senior-engineer` and the `junior`/`senior`/`main` Tiers instead of `coder` and `delegate`.
- **Depends on:** S04
- **Tier:** junior - line replacements pinned below
- **Review:** none
- **Scenarios:**
  - R100-02: Given every file under `.github/` except paths containing `/tests/`, then no line matches `/\bcoder\b/i`, and every line containing `` `delegate` `` or `Tier: delegate` also contains `junior`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p07-s05.test.mjs`
- **Files:** edit `.github/skills/pull-work/README.md`; edit `.github/skills/work-planner/README.md`; edit `.github/skills/work-planner/SKILL.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:62-64 - Tier dispatch wording to mirror`
- **Decisions:**
  - `pull-work/README.md:14`: `` a `delegate` card `` -> `` a `junior` or `senior` card ``. `:19`: `` dispatches `delegate` Cards to `coder` `` -> `` dispatches `junior` Cards to `junior-engineer` and `senior` Cards to `senior-engineer` ``. `:38`: `` `coder` `` -> `` `junior-engineer`, `senior-engineer` ``.
  - `work-planner/README.md:12`: `` `delegate` cards go to the cheap `coder` agent `` -> `` `junior` cards go to the cheap `junior-engineer` agent and `senior` cards to `senior-engineer` ``. `:21-22`: replace the two Tier bullets with three: `` - `junior` (the default): the cheap `junior-engineer` agent builds the card. It fits cards that follow an existing pattern with every decision pinned. The former value `delegate` runs as `junior`. ``; `` - `senior`: the mid-tier `senior-engineer` agent builds the card: structure later cards build on, judgment a card can't pin, every `setup` card, and escalated `junior` cards. ``; `` - `main`: the `/pull-work` session builds the card inline: every card of a `small`-lane plan, and in the `standard` lane only a one-line `fix`. ``
  - `work-planner/README.md:42`: `` causing `coder` to stop `` -> `` causing `junior-engineer` to stop ``. `:54`: replace the `coder` row with two rows `` | `junior-engineer` | cheap (local once configured) | `medium` | `junior` cards. A closed-world card plus locked tests act as the oracle; no design work. | `` and `` | `senior-engineer` | mid | `medium` | `senior`, `setup`, and escalated cards; chooses only what the card leaves unpinned. | ``. `:62`: `If junior-engineer often stops on the same kind of card, the cards are under-pinned. Fix the cards; don't upgrade its model.`
  - `work-planner/SKILL.md:141`: `the coder's choice` -> `the implementer's choice`.
- **Do not:** edit `.github/tools/**/tests/**`, `.github/agents/**`, or any line not listed.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/**/*.test.mjs"` exits 0; targets R100-02; 1 target test runs
- **Stop and report if:** a file outside Files must change; another `.github/` line still matches; a locked test looks wrong; same failure after 3 attempts.

## S06 - Root README and walkthroughs name the engineers

- **Kind:** build
- **Goal:** root `README.md`, the three walkthroughs, `.workflow/language.md`, and `language-addons/**` name no `coder` and no stale `delegate`.
- **Depends on:** none
- **Tier:** junior - line replacements pinned below
- **Review:** none
- **Scenarios:**
  - R100-03: Given root `README.md`, `docs/walkthrough-*.md`, `.workflow/language.md`, and every file under `language-addons/`, then no line matches `/\bcoder\b/i`, and every line containing `` `delegate` `` or `Tier: delegate` also contains `junior`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p07-s06.test.mjs`
- **Files:** edit `README.md`; edit `docs/walkthrough-node.md`; edit `docs/walkthrough-typescript.md`; edit `docs/walkthrough-csharp.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:62-64 - Tier dispatch wording to mirror`
- **Decisions:**
  - `README.md:22`: `` Routine `delegate` Cards run on the cheap `coder` agent against locked tests; only structural or judgment-heavy `main` Cards run in the main session. `` -> `` Routine `junior` Cards run on the cheap `junior-engineer` agent against locked tests; structural or judgment-heavy `senior` Cards run on `senior-engineer`. ``. `:179`: `(coder for delegate / main for main)` -> `(junior-engineer / senior-engineer / inline main)`, keeping the diagram column alignment. `:234`: `` `coder` `` -> `` `junior-engineer`, `senior-engineer` ``.
  - Each walkthrough's Phase Review bullet (`node:247`, `typescript:249`, `csharp:248`): `` `delegate`/`main` tiers `` -> `` `junior`/`senior`/`main` tiers ``.
  - `node:258` -> `` - `junior` cards (independent slices following an established pattern) are dispatched to the `junior-engineer` subagent, and `senior` cards to `senior-engineer`—in parallel when their `Files` don't overlap. ``; `typescript:259` -> `` - `senior` cards build core structure/types on `senior-engineer`; `junior` cards run in parallel on the `junior-engineer` subagent. ``; `csharp:258`: `` `main` cards establish `` -> `` `senior` cards establish `` and `` `delegate` cards implement `` -> `` `junior` cards implement ``.
  - `node:259` and `typescript:260`: `` on `delegate` cards `` -> `` on `junior` and `senior` cards ``.
- **Do not:** change the `/pull-work ... bug:` lines (S07 owns them), the `wf`/`pwf` block, or any other line.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/**/*.test.mjs"` exits 0; targets R100-03; 1 target test runs
- **Stop and report if:** a file outside Files must change; another matching line remains; a locked test looks wrong; same failure after 3 attempts.

## S07 - Walkthroughs report defects through /work-planner

- **Kind:** fix
- **Goal:** each walkthrough's Part 4 defect report and Quick Reference row use `/work-planner`.
- **Depends on:** S02, S06
- **Tier:** junior - six pinned line replacements across three files (not one line, so not `main`)
- **Review:** none
- **Restores:** R27-01, R27-02, R27-03, R28-02, R28-03, Q-cross-stack-consistency (rewritten by S02)
- **Files:** edit `docs/walkthrough-node.md`; edit `docs/walkthrough-typescript.md`; edit `docs/walkthrough-csharp.md`
- **Patterns:** `docs/walkthrough-node.md:311 - Part 4 defect command`; `docs/walkthrough-node.md:341 - Quick Reference row`
- **Decisions:** in each walkthrough, `/pull-work calc-repl bug:` -> `/work-planner calc-repl bug:` (node:311, typescript:315, csharp:309), and the Quick Reference cell `` `/pull-work <slug> bug: <description>` `` -> `` `/work-planner [<slug>] bug: <description>` `` (node:341, typescript:338, csharp:336). No other line changes.
- **Do not:** edit tests or any other line.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/**/*.test.mjs"` exits 0; targets R27-01, R27-02, R27-03, R28-02, R28-03, Q-cross-stack-consistency; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S08 - README short command matches the spec

- **Kind:** fix
- **Goal:** root `README.md` defines the optional short command as `wf` (home-repo-workflow R41), so `[R47-03]` passes.
- **Depends on:** S06
- **Tier:** junior - three pinned line replacements in one file
- **Review:** none
- **Restores:** R47-03; gate finding: README defines `function pwf` (commit `a760c8f`), the spec and the locked test name `wf`
- **Files:** edit `README.md`
- **Patterns:** `README.md:81-90 - short command block`
- **Decisions:** in the short command paragraph, block, and following line: `` `pwf` `` -> `` `wf` ``, `function pwf` -> `function wf`, `` `pwf version` `` -> `` `wf version` ``. Keep the remote-control lines `a760c8f` added.
- **Do not:** edit tests or any other line.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/**/*.test.mjs"` exits 0; targets R47-03; 1 target test runs
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S09 - Seamless transition holds

- **Kind:** verify
- **Goal:** plans written before the split, the phase format, both commands' hand-offs, and the installed engineer pins already meet R100 and R101.
- **Depends on:** S04
- **Tier:** junior - no code; the command is expected to pass
- **Review:** none
- **Scenarios:**
  - R100-04: Given `.github/skills/work-planner/references/PHASE-FORMAT.md`, then its line starting `- **Tier:**` contains `` `junior` ``, `` `senior` ``, and `` `main` ``
  - R100-05: Given `.github/skills/pull-work/SKILL.md`, then it has the line `Continue: run /work-planner <slug> in a fresh Conversation.` and no line containing both `load` and `work-planner`
  - R100-06: Given `.github/skills/work-planner/SKILL.md`, then it has the line `Continue: run /pull-work <slug> in a fresh Conversation.`
  - R101-03: Given a Home installed by the Update Script from a source holding the repository's `.github/agents/*.agent.md`, then `.claude/agents/junior-engineer.agent.md` has the front matter line `model: haiku` and `.claude/agents/senior-engineer.agent.md` has `model: sonnet`
  - R101-04: Given a fixture plan `calc` with `Next: plan P10`, `Tests locked` set, and a completed `phase-09.md` whose card has `- **Tier:** delegate - x`, when `.github/skills/pull-work/scripts/route.mjs pull-work calc` runs, then stdout has a line starting `Planning is due for calc` and the line `Continue: run /work-planner calc in a fresh Conversation.`; when `route.mjs work-planner calc` runs, then exit 0; and `phase-09.md` is byte-identical afterwards
  - R101-05: Given `.github/skills/pull-work/SKILL.md`, then its line starting `` - `main`: `` contains `inline` and does not contain `small`
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p07-s09.test.mjs`
- **Files:** none
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p06-s06.test.mjs:1 - reading SKILL lines`; `tests/home-repo-workflow/p06-s02.test.mjs:38-83 - Update Script scenario`
- **Decisions:** none beyond the scenarios
- **Do not:** edit any file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/**/*.test.mjs"` exits 0; targets R100-04, R100-05, R100-06, R101-03, R101-04, R101-05; 6 target tests run
- **Stop and report if:** any target fails (Revise adds a `fix` card).
