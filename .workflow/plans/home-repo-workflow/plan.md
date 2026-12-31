# home-repo-workflow plan

- Spec: [home-repo-workflow-spec.md](../../specs/home-repo-workflow-spec.md)
- Lane: standard
- Next: done
- Tests locked: `8c3fa79`
- Oracle: `tests/home-repo-workflow`
- Phase base: `007c02b`
- Reconciled: `45f6528`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies, ADR 0001); the product is Workflow Core under `core/`, `language-addons/`, `README.md`, and small Node scripts.
- harness: `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs"` - drives scripts through `core/tools/workflow-core/support/harness.mjs` (`tempRepo().run`) and reads files through its `read`/`lines`; runs
- suite baseline: 4701 of 4701 pass on the seven-glob Gate suite (P23 Gate, 2026-12-31): 4700 in the full run, and `[R227-01]` in the rerun after the Late Fix
- mutation: stryker-node-esm (node-esm)
- `README.md` and `language-addons/README.md` are Tracked Docs of `home-repo-workflow` (refreshed before Branch Landing); no locked test of this plan reads their prose
- in place: locked-tests guard `.github/hooks/scripts/guard-locked-tests.mjs` finds the repository from the edited file (on-disk spelling) and denies with top-level and `hookSpecificOutput` fields; registered for Copilot CLI (`.github/hooks/locked-tests.json`) and Claude Code (`.claude/settings.json`, command `node .github/hooks/scripts/guard-locked-tests.mjs`, no matcher); `README.md` copy steps install both and note the trusted-folder rule; live-probed in both Harnesses (copy layout); Update Script `scripts/update-home.mjs` (install map, `manifest.json` under `git rev-parse --git-path personal-workflow`, `.git/info/exclude` managed block, no network); Launch Script `home/launch.mjs` + `home/launch.cmd` (session plugin `workflow-stack` with add-on skills and the guard hook, passed via `--add-dir`/`--plugin-dir`); Home layout parity (P04): the Launch Script sets `WORKFLOW_HOME`; seven skills and `planner` carry a `Core paths:` line mapping `.github/...` to the Home install (ADR 0002); all seven agents (`coder`, `planner`, `repo-scout`, `test-author`, `test-reviewer`, `code-review`, and skill-review's `skill-reviewer`) list Copilot and Claude Code tool names and install to `.claude/agents/`; README copy block also fills `.claude\skills` and `.claude\agents` (Claude Code sees only `.claude/`); live-probed in Home layout: Claude Code dispatches `repo-scout` and `code-review` by name
- Claude Code agent pins (R48-R51): installed file contents are tested. Live probe `node scripts/probe-agent-pins.mjs [agent ...]` (Claude Code 2.1.332, Copilot CLI 1.0.116): Claude Code ran `repo-scout` on `claude-haiku-5-5` and `planner` on `claude-opus-5-5` (pinned models match); Copilot CLI switched to its first listed model (`Claude Haiku 5.5 (low)`, `Claude Opus 5.5 (high)`, effort shown). Not verifiable headless: Claude Code reports no effort in `-p` stream-json init, so `/tasks` effort display and per-agent effort being honored remain unprobed (accepted risk).
- not live-probed: /agents-md and /addon-author running in a Harness; the README's direct Claude Code command (--add-dir, --settings; both flags confirmed present in claude --help)
- mutation add-ons today: `stryker-dotnet`, `stryker-javascript`, `stryker-typescript`, and `stryker-node-esm` each ship a self-contained `scripts/mutation-gate.mjs` under the Mutation Contract; `Personal.Workflow` declares `Stack: node-esm` and holds a dev-only `package.json`, `stryker.config.json`, `mutation.workflow.json` (addon `stryker-node-esm`), and a pilot suite `tests/unit/glossary-model.test.mjs`
- `stryker-node-esm` add-on (P14): the gate result carries each survivor's `diff` and `unitSuites` names only the unit suites that import a mutated file; StrykerJS runs at most 8 workers (`concurrency`, log line 1 records it); `scripts/mutation-config.mjs` writes `mutation.workflow.json` setting only `addon` and `args`; `SKILL.md` ships a `## Fix-round guardrails` section; pure modules `mutation-gate-core.mjs` and `mutation-config-core.mjs` have unit suites under `tests/unit/`
- Update Script install set: skips folders `tests`, `node_modules`, `.git`, `reports`, `.stryker-tmp` and the dev-setup files `package.json`, `package-lock.json`, `mutation.workflow.json`, `stryker-config.json`, `stryker.config.*` at any depth; any installed `.mjs` importing a non-`node:`, non-relative specifier fails with `third-party-import` before any write
- copy-layout guard registration (P17): `core/claude-settings.json` holds the one registration; `.github/hooks/locked-tests.json` has no copy in `core/`, and the Update Script installs Workflow Core only from `core/`
- lint setup of this repository: `lint.workflow.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, `.editorconfig`, and `.gitattributes` are at the root since `fe6cd45`, added by hand, and equal the baseline of R192 with the two Prettier options of R131
- gap to spec: none
- probed (Copilot CLI 1.0.116, Claude Code 2.1.332, `--add-dir`): Claude Code loads agents only from `<home>/.claude/agents` and accepts a list-form `model`; Copilot CLI loads both `<home>/.github/agents` and `<home>/.claude/agents` and, for the same agent name, uses the `.github/agents` file
- live-probed for Q-one-guard-run (Claude Code 2.1.353, Copilot CLI 1.0.128, clone without the three folders): 1 guard process per tool call in a Launch Script session and in a copy-layout session; without the Launch Script no workflow skill, agent, or guard loads
- live-probed in both Harnesses (`-p` mode, Claude Code and Copilot CLI 1.0.116): `--add-dir <home>` lists the Home Repo's `.claude/skills` unprefixed; `--plugin-dir <dir>` (Claude plugin layout) lists plugin skills; Claude Code runs plugin `hooks/hooks.json` hooks; Copilot CLI runs plugin `hooks/hooks.json` hooks only in a trusted folder (`--trust-folder`; the guard denied a locked-test edit, and an untrusted folder skipped it); `WORKFLOW_HOME` is visible in the shell tool of both; Copilot CLI finds the Home Repo's `.claude/agents` under `--add-dir`; `/pull-work` completed a Card end to end in the Home layout (Launch Script, `delegate` Card, Gate, completion)

## Decisions pinned by the plan
- acceptance tests live in `tests/home-repo-workflow/` so the Oracle is disjoint from every other plan and nothing under it is installed into a Home Repo.
- P01 alone delivers R35, before any other requirement (Q-ordering).
- Update and Launch Script sources live outside `.github/` (planned in P02/P03), so Workflow Core stays free of `AGENTS.md` reads except where a spec amendment allows them.
- R48, R50, R51 tests (`p06-s0*.test.mjs`) build synthetic agents in temp repos; the spec's `coder` -> `junior-engineer` example rename changes no expectation, so they stay as locked.
- P10 (R130, R45) runs after workflow-core P09 (its gate scripts are run by `mutation-run.mjs`) and before workflow-core P18, which deletes `mutation-addon.mjs` and `tests/mutation-addon.test.mjs` only after this plan rewrites locked `[R45-03]`; P10 leaves two `tests/mutation-addon.test.mjs` titles failing (Known failures, owner workflow-core P18), so workflow-core P18 lands on the same Working Branch before Branch Landing.
- `coder.agent.md` is deleted by workflow-core P07, not this plan; `[R43-03]` derives its expected install listing from the source `.github/agents/`, so it passes before and after that deletion.
- P16 delivers R180 before the move: `core/claude-settings.json` is the first file in `core/`, and every other source path stays in `.github/` until P17. In P16 a source without `core/claude-settings.json` still installs; P17 adds that file and the other `core/` paths to `incomplete-source`, because P17 rewrites the same synthetic source fixtures.
- `.claude/settings.json` stays in this repository until P18 deletes it. Until then, changes to the shipped preferences go to `core/claude-settings.json`.
- The Update Script records the installed preferences file in `manifest.json` as `claudeSettings` (SHA-256 of the installed bytes), and the Launch Script compares the file with it.
- The `README.md` refresh before P16's Branch Landing makes the direct Claude Code command pass the guard and the shipped preferences in one `--settings` file, because `launch failed: settings-argument` sends the Developer there.
- The move has two steps, because this plan never edits a sibling's locked tests and about 300 of them read `.github/`. P17 copies the source to `core/` and switches this plan's scripts and suites to it. `workflow-core` (R183, R184) and `skill-review` then switch their own suites in their own Phases. P18 deletes `.github/`, `.claude/`, and `.codex/`.
- From P17 on, every Workflow Core change goes to `core/`. The `.github/` copy is frozen: nobody edits it, and the Update Script does not install it.
- P17 leaves the suites of `workflow-check` and `workflow-core` in `.github/tools/*/tests/`. `workflow-core` moves them together with both `Oracle` header lines (R184). Until then, `/fix-cause` stops with `missing-test-folder`.
- P17 changes one unit suite, `tests/unit/glossary-model.test.mjs`, because R131 names its module under `core/`. The other unit suites change with R184, so their modules are mutated once and not in every Phase.
- The `README.md` refresh before P17's Branch Landing takes the copy steps from `core/`, copies `core/claude-settings.json` to `.claude/settings.json`, deletes an older `.github/hooks/locked-tests.json`, and says how to merge the registration and the preferences by hand.
- P18 starts with the old folders unused: the suites of `workflow-core`, `workflow-check`, and `skill-review` read `core/`, and the copy steps of the three walkthroughs copy from `core\`.
- P18 probes Q-one-guard-run at planning, in a clone without the three folders, because that clone equals the tree after the deletion. No probe script is kept.
- The `README.md` refresh before P18's Branch Landing says that `Personal.Workflow` opened without the Launch Script loads no workflow skill, agent, or hook (R47), so work on it starts with the Launch Script.
- P18 keeps the `.claude/worktrees/` line in `.gitignore`, because Claude Code still writes worktrees there and R179 covers tracked files only.
- P19 adds the six lint packages to the root `package.json`, because the acceptance tests of the lint script run the real ESLint and Prettier through a link to the root `node_modules/`.
- The Developer added this repository's lint files by hand in `fe6cd45`, before P20. P21 adds only the acceptance tests of R131 for them, and changes a file only when a test shows a difference.
- P20 does setup and repair in one script, `lint-setup.mjs`. An answer of the Developer reaches it as an argument of a second run, so a run never waits for input and a stop never leaves a half-written setup.
- P20 compares an existing `eslint.config.mjs` with the baseline as parsed programs, because Prettier keeps some line breaks of objects and so two texts that differ only in format can stay different after formatting.
- The baseline text of R192 goes into `eslint-node-esm`'s `references/BASELINE.md` (P20), because its ignore list names `.github/skills/`, which `SKILL.md` may not.
- P22 gives StrykerJS its suites through a configuration file that the gate script writes to `reports/mutation/`, because the TAP runner reads its test files only from the configuration and has no way to leave one out.
- P22 lands before `workflow-core` P53, which writes the first locked unit suites. Until then only `tests/unit/` holds unit suites in this repository.

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Guard both Harnesses in the copy layout | completed | R35, Q-ordering | [phase-01](phase-01.md) |
| P02 | Update Script fills a Home Repo offline | completed | R36, R37, Q-version-identity, Q-offline (update) | [phase-02](phase-02.md) |
| P03 | Launch Script with stack add-ons and Home-layout guard | completed | R38, R39, R40, R41, Q-offline (launch), Q-seamless-relay | [phase-03](phase-03.md) |
| P04 | Workflow Core parity across layouts and Harnesses | completed | R42, R43 | [phase-04](phase-04.md) |
| P05 | Authoring skills, Coordination Playbook, README | completed | R44, R45, R46, R47, Q-offline | [phase-05](phase-05.md) |
| P06 | Claude Code agent pins from one edit | completed | R48, R49, R50, R51 | [phase-06](phase-06.md) |
| P07 | Count skill-reviewer among the installed agents | completed | R43 (restores R43-03) | [phase-07](phase-07.md) |
| P08 | R43 roster names junior-engineer and senior-engineer | completed | R43 (roster change; restores R43-03) | [phase-08](phase-08.md) |
| P09 | Restore [R42-05] fixture and [R47-03] wf short command | completed | R42, R47 (restores R42-05, R47-03) | [phase-09](phase-09.md) |
| P10 | Stryker add-ons and /addon-author implement the Mutation Contract; protocol.md retired | completed | R130, R45 (mutation role), R38 (self-contained add-ons) | [phase-10](phase-10.md) |
| P11 | Update Script installs only runtime files and rejects package imports | completed | R132, R36 (`third-party-import`) | [phase-11](phase-11.md) |
| P12 | node-esm stack gates Personal.Workflow's own .mjs files | completed | R131, R39 (`available:` list) | [phase-12](phase-12.md) |
| P13 | Tracked Doc tags for READMEs and remove locked prose assertions | completed | R47 (Tracked Doc tags, remove locked prose assertions) | [phase-13](phase-13.md) |
| P14 | stryker-node-esm diffs, importing suites, worker cap, kept config keys, guardrails | completed | R162, R163, R166, R167, R131 (`unitSuites`) | [phase-14](phase-14.md) |
| P15 | Restore the [R130-11] copy-layout fixture | completed | R130 (restores R130-11) | [phase-15](phase-15.md) |
| P16 | Shipped Claude Code preferences reach launched sessions | completed | R180, R36 (`invalid-settings`), R38 (`settings-argument`, `settings-invalid`) | [phase-16](phase-16.md) |
| P17 | Workflow Core source lives in `core/` | completed | R179 (source in `core/`), R35 (one registration), R36 (`core/` only, `incomplete-source`), R45, R47 (copy steps), R48, R131, R162 (new paths) | [phase-17](phase-17.md) |
| P18 | Old source folders are deleted; one guard run proved in both Harnesses | completed | R179, R47 (no workflow without the Launch Script), Q-one-guard-run | [phase-18](phase-18.md) |
| P19 | The focused lint script checks, fixes, and formats `node-esm` files | completed | R192 (lint script, `exceptions`), R132 (lint and format settings files), R131 (`devDependencies`, launch line), Q-offline-lint | [phase-19](phase-19.md) |
| P20 | `/eslint-node-esm` sets up and repairs a Project Repo | completed | R192 | [phase-20](phase-20.md) |
| P21 | `Personal.Workflow` adopts `eslint-node-esm` | completed | R131 (`Lint Config`, root settings files, import rule) | [phase-21](phase-21.md) |
| P22 | Locked unit suites count in the stryker-node-esm gate | completed | R131 (unit suite, import rule, left-out suite), R162 (`unitSuites`), R163 (check order), R166 (guardrail content) | [phase-22](phase-22.md) |
| P23 | The Update Script keeps files whose names change only in letter case | completed | R36 (mirror, names that change only in letter case) | [phase-23](phase-23.md) |
