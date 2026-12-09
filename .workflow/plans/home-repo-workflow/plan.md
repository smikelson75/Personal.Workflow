# home-repo-workflow plan

- Spec: [home-repo-workflow-spec.md](../../specs/home-repo-workflow-spec.md)
- Lane: standard
- Next: review P10
- Review pending: S08, S09
- Tests locked: `860e996`
- Oracle: `tests/home-repo-workflow`
- Phase base: `007c02b`
- Reconciled: `ea322d2f1cc746968d014c9d3f8dcc228e13f070`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies, ADR 0001); the product is Workflow Core under `.github/`, `language-addons/`, `README.md`, and small Node scripts.
- harness: `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs"` - drives scripts through `.github/tools/workflow-core/support/harness.mjs` (`tempRepo().run`) and reads files through its `read`/`lines`; runs
- suite baseline: green: 755 of 755 on the P09 gate suite
- mutation: skipped - no Mutation Config at mutation.workflow.json
- in place: locked-tests guard `.github/hooks/scripts/guard-locked-tests.mjs` finds the repository from the edited file (on-disk spelling) and denies with top-level and `hookSpecificOutput` fields; registered for Copilot CLI (`.github/hooks/locked-tests.json`) and Claude Code (`.claude/settings.json`, command `node .github/hooks/scripts/guard-locked-tests.mjs`, no matcher); `README.md` copy steps install both and note the trusted-folder rule; live-probed in both Harnesses (copy layout); Update Script `scripts/update-home.mjs` (install map, `manifest.json` under `git rev-parse --git-path personal-workflow`, `.git/info/exclude` managed block, no network); Launch Script `home/launch.mjs` + `home/launch.cmd` (session plugin `workflow-stack` with add-on skills and the guard hook, passed via `--add-dir`/`--plugin-dir`); Home layout parity (P04): the Launch Script sets `WORKFLOW_HOME`; seven skills and `planner` carry a `Core paths:` line mapping `.github/...` to the Home install (ADR 0002); all seven agents (`coder`, `planner`, `repo-scout`, `test-author`, `test-reviewer`, `code-review`, and skill-review's `skill-reviewer`) list Copilot and Claude Code tool names and install to `.claude/agents/`; README copy block also fills `.claude\skills` and `.claude\agents` (Claude Code sees only `.claude/`); live-probed in Home layout: Claude Code dispatches `repo-scout` and `code-review` by name
- Claude Code agent pins (R48-R51): installed file contents are tested. Live probe `node scripts/probe-agent-pins.mjs [agent ...]` (Claude Code 2.1.332, Copilot CLI 1.0.116): Claude Code ran `repo-scout` on `claude-haiku-5-5` and `planner` on `claude-opus-5-5` (pinned models match); Copilot CLI switched to its first listed model (`Claude Haiku 5.5 (low)`, `Claude Opus 5.5 (high)`, effort shown). Not verifiable headless: Claude Code reports no effort in `-p` stream-json init, so `/tasks` effort display and per-agent effort being honored remain unprobed (accepted risk).
- not live-probed: /agents-md and /addon-author running in a Harness; the README's direct Claude Code command (--add-dir, --settings; both flags confirmed present in claude --help)
- mutation add-ons today: `stryker-dotnet`, `stryker-javascript`, `stryker-typescript` link the shared `language-addons/mutation-testing/protocol.md`, list alias `Mutation stack` lines and `.github/skills/` `Mutation command` lines, and their `scripts/mutation-gate.mjs` print text with `break`-based exits (not the Mutation Contract); `home/launch.mjs` copies `mutation-testing/` into the session plugin; no `node-esm` add-on and no `mutation-reviewer` agent exist; `/addon-author` scaffolds mutation roles with a `protocol.md` link
- Update Script install set: `walk` skips folders `tests`, `node_modules`, `.git` at any depth and no file names; no import check
- gap to spec: R130, R131, R132, R36 partial, R38 partial, R39 partial, R45 partial, R47 (Tracked Doc tags and removal of locked prose assertions)
- probed (Copilot CLI 1.0.116, Claude Code 2.1.332, `--add-dir`): Claude Code loads agents only from `<home>/.claude/agents` and accepts a list-form `model`; Copilot CLI loads both `<home>/.github/agents` and `<home>/.claude/agents` and, for the same agent name, uses the `.github/agents` file
- live-probed in both Harnesses (`-p` mode, Claude Code and Copilot CLI 1.0.116): `--add-dir <home>` lists the Home Repo's `.claude/skills` unprefixed; `--plugin-dir <dir>` (Claude plugin layout) lists plugin skills; Claude Code runs plugin `hooks/hooks.json` hooks; Copilot CLI runs plugin `hooks/hooks.json` hooks only in a trusted folder (`--trust-folder`; the guard denied a locked-test edit, and an untrusted folder skipped it); `WORKFLOW_HOME` is visible in the shell tool of both; Copilot CLI finds the Home Repo's `.claude/agents` under `--add-dir`; `/pull-work` completed a Card end to end in the Home layout (Launch Script, `delegate` Card, Gate, completion)

## Decisions pinned by the plan
- acceptance tests live in `tests/home-repo-workflow/` so the Oracle is disjoint from every other plan and nothing under it is installed into a Home Repo.
- P01 alone delivers R35, before any other requirement (Q-ordering).
- Update and Launch Script sources live outside `.github/` (planned in P02/P03), so Workflow Core stays free of `AGENTS.md` reads except where a spec amendment allows them.
- R48, R50, R51 tests (`p06-s0*.test.mjs`) build synthetic agents in temp repos; the spec's `coder` -> `junior-engineer` example rename changes no expectation, so they stay as locked.
- P10 (R130, R45) runs after workflow-core P09 (its gate scripts are run by `mutation-run.mjs`) and before workflow-core P18, which deletes `mutation-addon.mjs` and `tests/mutation-addon.test.mjs` only after this plan rewrites locked `[R45-03]`; P10 leaves two `tests/mutation-addon.test.mjs` titles failing (Known failures, owner workflow-core P18), so workflow-core P18 lands on the same Working Branch before Branch Landing.
- `coder.agent.md` is deleted by workflow-core P07, not this plan; `[R43-03]` derives its expected install listing from the source `.github/agents/`, so it passes before and after that deletion.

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
| P10 | Stryker add-ons and /addon-author implement the Mutation Contract; protocol.md retired | gating | R130, R45 (mutation role), R38 (self-contained add-ons) | [phase-10](phase-10.md) |
| P11 | Update Script installs only runtime files and rejects package imports | planned | R132, R36 (`third-party-import`) | |
| P12 | node-esm stack gates Personal.Workflow's own .mjs files | planned | R131, R39 (`available:` list) | |
| P13 | Tracked Doc tags for READMEs and remove locked prose assertions | planned | R47 (Tracked Doc tags, remove locked prose assertions) | |

## P10 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | Rewrite [R45-03] for a contract-conforming mutation role | completed |
| S02 | Rewrite [R38-16] so no shared mutation-testing folder ships | completed |
| S03 | stryker-javascript gate script implements the Mutation Contract | completed |
| S04 | stryker-typescript gate script implements the Mutation Contract | completed |
| S05 | stryker-dotnet gate script implements the Mutation Contract | completed |
| S06 | Retire language-addons/mutation-testing | completed |
| S07 | /addon-author scaffolds a contract-conforming mutation add-on | completed |
| S08 | Normalize --unit path in stryker-javascript and stryker-typescript gate scripts | completed |
| S09 | Handle root-level .csproj in stryker-dotnet --since scope | completed |
