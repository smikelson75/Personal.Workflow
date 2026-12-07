# home-repo-workflow plan

- Spec: [home-repo-workflow-spec.md](../../specs/home-repo-workflow-spec.md)
- Lane: standard
- Next: carry-forward P10
- Tests locked: `cb57f50`
- Oracle: `tests/home-repo-workflow`
- Phase base: `cb57f50`
- Reconciled: `88a7992ea8605ebc3882f808d2ea55915ba6ee7c`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies, ADR 0001); the product is Workflow Core under `.github/`, `language-addons/`, `README.md`, and small Node scripts.
- harness: `node --test --test-reporter=tap "tests/home-repo-workflow/*.test.mjs"` - drives scripts through `.github/tools/workflow-core/support/harness.mjs` (`tempRepo().run`) and reads files through its `read`/`lines`; runs
- suite baseline: `tests/home-repo-workflow` green (152/152); workflow-core's own suite fails only its P10 locked tests (in progress, failing by design), which this plan's Gate runs as a no-new-failure cross-plan check
- mutation add-ons today: the three Stryker add-ons ship `scripts/mutation-gate.mjs` that print human text and exit 2 on `thresholds.break`; their `Mutation stack` lines list aliases; `SKILL.md`s link `language-addons/mutation-testing/protocol.md`; `home/launch.mjs` copies `mutation-testing/` when a loaded skill links it; `scaffold.mjs` writes the protocol link and a `Mutation command` line
- mutation: unsupported for node - no mutation Language Add-on installed
- in place: locked-tests guard `.github/hooks/scripts/guard-locked-tests.mjs` finds the repository from the edited file (on-disk spelling) and denies with top-level and `hookSpecificOutput` fields; registered for Copilot CLI (`.github/hooks/locked-tests.json`) and Claude Code (`.claude/settings.json`, command `node .github/hooks/scripts/guard-locked-tests.mjs`, no matcher); `README.md` copy steps install both and note the trusted-folder rule; live-probed in both Harnesses (copy layout); Update Script `scripts/update-home.mjs` (install map, `manifest.json` under `git rev-parse --git-path personal-workflow`, `.git/info/exclude` managed block, no network); Launch Script `home/launch.mjs` + `home/launch.cmd` (session plugin `workflow-stack` with add-on skills and the guard hook, passed via `--add-dir`/`--plugin-dir`); Home layout parity (P04): the Launch Script sets `WORKFLOW_HOME`; seven skills and `planner` carry a `Core paths:` line mapping `.github/...` to the Home install (ADR 0002); all seven agents (`coder`, `planner`, `repo-scout`, `test-author`, `test-reviewer`, `code-review`, and skill-review's `skill-reviewer`) list Copilot and Claude Code tool names and install to `.claude/agents/`; README copy block also fills `.claude\skills` and `.claude\agents` (Claude Code sees only `.claude/`); live-probed in Home layout: Claude Code dispatches `repo-scout` and `code-review` by name
- Claude Code agent pins (R48-R51): installed file contents are tested. Live probe `node scripts/probe-agent-pins.mjs [agent ...]` (Claude Code 2.1.332, Copilot CLI 1.0.116): Claude Code ran `repo-scout` on `claude-haiku-5-5` and `planner` on `claude-opus-5-5` (pinned models match); Copilot CLI switched to its first listed model (`Claude Haiku 5.5 (low)`, `Claude Opus 5.5 (high)`, effort shown). Not verifiable headless: Claude Code reports no effort in `-p` stream-json init, so `/tasks` effort display and per-agent effort being honored remain unprobed (accepted risk).
- not live-probed: /agents-md and /addon-author running in a Harness; the README's direct Claude Code command (--add-dir, --settings; both flags confirmed present in claude --help)
- gap to spec: R130, R131, R132
- probed (Copilot CLI 1.0.116, Claude Code 2.1.332, `--add-dir`): Claude Code loads agents only from `<home>/.claude/agents` and accepts a list-form `model`; Copilot CLI loads both `<home>/.github/agents` and `<home>/.claude/agents` and, for the same agent name, uses the `.github/agents` file
- live-probed in both Harnesses (`-p` mode, Claude Code and Copilot CLI 1.0.116): `--add-dir <home>` lists the Home Repo's `.claude/skills` unprefixed; `--plugin-dir <dir>` (Claude plugin layout) lists plugin skills; Claude Code runs plugin `hooks/hooks.json` hooks; Copilot CLI runs plugin `hooks/hooks.json` hooks only in a trusted folder (`--trust-folder`; the guard denied a locked-test edit, and an untrusted folder skipped it); `WORKFLOW_HOME` is visible in the shell tool of both; Copilot CLI finds the Home Repo's `.claude/agents` under `--add-dir`; `/pull-work` completed a Card end to end in the Home layout (Launch Script, `delegate` Card, Gate, completion)

## Decisions pinned by the plan
- acceptance tests live in `tests/home-repo-workflow/` so the Oracle is disjoint from every other plan and nothing under it is installed into a Home Repo.
- P01 alone delivers R35, before any other requirement (Q-ordering).
- Update and Launch Script sources live outside `.github/` (planned in P02/P03), so Workflow Core stays free of `AGENTS.md` reads except where a spec amendment allows them.
- R48, R50, R51 tests (`p06-s0*.test.mjs`) build synthetic agents in temp repos; the spec's `coder` -> `junior-engineer` example rename changes no expectation, so they stay as locked.
- Every Stryker gate script maps its report the same way (P10 S05): `unitSuites` from the unit folder, survivor `id` `<file>#<tool mutant id>`, R130's cause order, log under `reports/mutation/`; P12's `stryker-node-esm` reuses that mapping with R131's import-graph scope.
- P10 lands its locked tests on `main` only after workflow-core P10 gates, because workflow-core's P10 Gate suite globs `tests/home-repo-workflow/*.test.mjs`.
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
| P10 | Stryker add-ons and /addon-author implement the Mutation Contract; protocol.md retired | in progress | R130, R45 (mutation role, failure categories), R38 (self-contained add-ons) | [phase-10](phase-10.md) |
| P11 | Update Script installs only runtime files and rejects package imports | planned | R132, R36 (`third-party-import`) | |
| P12 | node-esm stack gates Personal.Workflow's own .mjs files | planned | R131, R39 (`available:` list) | |

## P10 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | Retarget [R38-16] to self-contained add-ons | completed |
| S02 | Retarget [R45-03] to a contract-conforming mutation role | completed |
| S03 | Launch Script exposes only the named stacks' own skill folders | completed |
| S04 | /addon-author scaffolds a contract-conforming mutation add-on | completed |
| S05 | StrykerJS gate scripts print one Mutation Contract result | completed |
| S06 | Stryker.NET gate script prints one Mutation Contract result | completed |
| S07 | Retire mutation-testing/protocol.md from add-ons and READMEs | completed |

## Carry-forward

- Failing-suite hold (holds the P10 Gate; every P10 slice is completed and its tests are locked, so on clear set `Next: gate P10`, not `plan P10`): `node --test --test-reporter=tap "tests/glossary-alignment/*.test.mjs"` fails `[R31-01]`, `[R31-02]`, `[R31-03]`, `[Q-zero-vocabulary-drift]` on the phrase "Phase Review Checkpoint" in the Day-2 bug-report example of `docs/walkthrough-{node,typescript,csharp}.md`. `calc-repl-walkthroughs` R27 (spec `57ee9c9`) requires that phrase and `glossary-alignment` R31 forbids it. Resolves when `calc-repl-walkthroughs-spec.md` moves past `57ee9c9` with R27 naming `Phase Review`, that plan's fix lands, and the command exits 0.
- P10 Gate staging note (run after S07 completed): every other Gate step passed. 363 of 367 suite tests pass, all 24 P10 scenario IDs traced, the lock is unchanged since `cb57f50`, the cross-plan workflow-core suite has the same 32 failures at `Phase base` and HEAD, and mutation is unsupported. The only failures are the four hold tests above. Triage found no card this plan can own, because the conflict is between `calc-repl-walkthroughs` R27 and `glossary-alignment` R31 (both plans are `Next: done`). The four tests passed 27/27 at `Phase base` `cb57f50` and broke in `calc-repl-walkthroughs` P02 (`c4c5e9a`, `6a3f9ea`), so moving them to the cross-plan no-new-failure check would not clear them either. Target: `/behavior-spec calc-repl-walkthroughs` (amend R27 to name `Phase Review`), then `/work-planner calc-repl-walkthroughs`.
