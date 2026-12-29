# Behavior Spec - Home Repo Workflow

## Sources
- Sessions: `context-2026-11-25-1955.md` (builds on `context-2026-11-21-1859.md`), `context-2026-11-26-1201.md` (R48-R51), `context-2026-11-29-1756.md` (agent roster, workflow-core R97 and R101), `context-2026-12-06-0922.md` (R45 amend, R130-R132; builds on `context-2026-11-26-1201.md`, `context-2026-12-02-2019.md`), `context-2026-12-08-1611.md` (R47 amend), `context-2026-12-12-2048.md` (R162, R163), `context-2026-12-13-0125.md` (R167), `context-2026-12-13-2115.md` (R166 as restated), `context-2026-12-19-2005.md` (R179, R180; R35, R36, R45, R47 amend), `context-2026-12-22-1957.md` (R192; R131, R132 amend), `context-2026-12-28-2140.md` (R131 amend)
- Background: `.workflow/incubations/mutation-timeouts-and-fix-rounds.md` (guardrail content, worker oversubscription)
- Background: `.workflow/incubations/home-repo-workflow.md` (probe results), `.workflow/incubations/esm-mutation-testing.md` (`node-esm` runner choice)
- Background: `.workflow/incubations/workflow-core-source.md` and `.workflow/incubations/guard-hook-registration.md` (source move, hook probes)
- Background: `.workflow/incubations/node-esm-focused-linting.md` (lint and format baseline, tool probes)
- Language: `.workflow/language.md`
- Companion specs: [workflow-core-spec.md](workflow-core-spec.md), [workflow-check-spec.md](workflow-check-spec.md), [skill-review-spec.md](skill-review-spec.md)

## Target Outcome
- once v1 is done, each machine has one Home Repo filled by one Update Script run from a `Personal.Workflow` clone or zip. The Launch Script starts Claude Code or Copilot CLI in any Project Repo with Workflow Core, the locked-tests guard, and only that repository's Language Add-on, and prints one visible workflow version. Both Harnesses deny edits to locked Oracle paths in both layouts. New `AGENTS.md` and add-on authoring skills, the Coordination Playbook, and `README.md` (maintained as a `Tracked Doc` off the locked `Oracle` alongside `language-addons/README.md`) cover setup, stacks, and cross-repo ordering. In the Home layout, each Workflow Core agent runs in Claude Code on the Claude family and effort pinned in its one agent file, while Copilot CLI keeps reading the same pins as written. Every mutation Language Add-on (`csharp`, `node-javascript`, `node-typescript`, `node-esm`, and any `/addon-author` scaffolds) implements workflow-core's `Mutation Contract` on its own, with no shared protocol file, and `Personal.Workflow` gates its own unit-covered `.mjs` files with `node-esm` while every file installed in a Home Repo stays free of third-party imports. `stryker-node-esm` gives each survivor its `diff` and names only the unit suites that import the mutated files, counts the kills of locked unit tests too, never runs more than 8 workers, ships a structurally complete `## Fix-round guardrails` section, and keeps every Developer-owned key of `mutation.workflow.json` when its setup or repair rewrites it. All Workflow Core source lives in `core/`, which no Harness loads automatically, so a session in `Personal.Workflow` has one copy of each skill and agent and one guard run per tool call. The shipped Claude Code preferences apply in every Claude Code session the Launch Script starts. `/eslint-node-esm` gives a `node-esm` Project Repo one lint and format baseline and turns on workflow-core's focused check of each Card's `Files`, and `Personal.Workflow` uses it on its own code as files are touched.

## Terms Used Here
- **Home layout**: Workflow Core attached from a Home Repo while the Harness runs in a Project Repo.
- **Copy layout**: Workflow Core copied into the Project Repo (the backup path).
- **Installed file**: a file a previous Update Script run wrote into the Home Repo. Only installed files are workflow-owned.
- **Workflow version**: a 7-character lowercase hex fingerprint of the content the Update Script installs (see R36).
- **Workflow source**: a repository root that holds both `core/skills/pull-work/SKILL.md` and `language-addons/README.md`. A root with only one of them, or with Workflow Core under `.github/`, is not a Workflow source.
- **Shipped settings file**: `core/claude-settings.json`, the one source file for Claude Code settings. It holds the copy-layout guard registration (`hooks`) and the shipped preferences.
- **Shipped preferences**: every top-level key of the shipped settings file except `hooks`.

## Requirements

### R35 - Both Harnesses guard locked paths in the copy layout
- Rules:
  - With Workflow Core copied into a Project Repo per `README.md`, Claude Code and Copilot CLI (in a trusted folder) both deny a file edit, create, or write to a path under a plan's `Oracle` that is tracked at its `Tests locked` reference.
  - The copy layout takes these files from `core/`:
    - `core/agents/`, `core/hooks/`, `core/skills/`, `core/tools/workflow-check/`, and `core/user-interaction.md` go to the same names under `.github/`.
    - `core/skills/` also goes to `.claude/skills/`, and `core/agents/*.agent.md` also goes to `.claude/agents/`.
    - `core/claude-settings.json` becomes `.claude/settings.json`.
  - `hooks.PreToolUse` in `.claude/settings.json` holds the only guard registration, and both Harnesses read it. `locked-tests.json` does not exist in `core/`, in a Home Repo after an Update Script run, or in a Project Repo after the `README.md` copy steps, including a repository that held an older copy.
  - In a session started in the Project Repo root, the guard runs exactly once per tool call in each Harness, whatever folder the session has moved to with `cd`.
  - Existing guard semantics are preserved: Phase Review (`Next: phase review ...`) allows all Oracle edits; Fixture Repair `S##` allows only that Card's `Acceptance tests` paths; plans without `Tests locked` or `Oracle` lock nothing; paths outside the Oracle, untracked at the lock reference, or outside the repository are allowed.
  - The repository whose plans are consulted is the one containing the edited file, regardless of the working folder the Harness reports.
  - A denied edit leaves the file byte-identical, and the Harness shows a reason naming the path, the plan slug, the `Tests locked` reference, and which mode may change it.
  - An internal guard error allows the edit (the Gate's lock verification is the backstop).
  - Shell commands that write files are not guarded.
- Failure: Copilot CLI in an untrusted folder skips repository hooks and the edit succeeds. This is the accepted risk; the Gate's lock verification catches it.
- Failure: `.github/hooks/scripts/guard-locked-tests.mjs` is missing. Copilot CLI denies every tool call. Claude Code reports a hook error on each tool call and lets the call through. Restoring the script ends both effects.
- Failure: in a Claude Code worktree of a copy-layout repository, the guard script of the main checkout runs, even when the worktree's branch changes that script.
- Examples:
  - Given plan `calc` with `Tests locked: abc1234` and Oracle `tests/acceptance/`, and `tests/acceptance/add.test.mjs` tracked at `abc1234`, when Claude Code's `Edit` tool targets that file, then the edit is denied and the file is unchanged. (failure)
  - Given the same plan, when Copilot CLI in a trusted folder edits that file, then it is denied with the same reason. (failure)
  - Given the same plan, when either Harness edits `src/add.mjs`, then the edit is allowed.
  - Given `Next: fixture repair S03` and S03's `Acceptance tests` list only `tests/acceptance/s03.test.mjs`, when either Harness edits `tests/acceptance/s04.test.mjs`, then it is denied with "Fixture Repair S03 may change only its own Acceptance tests." (failure)
  - Given the same copy-layout repository and a session that ran `cd src/app`, when either Harness edits `tests/acceptance/add.test.mjs`, then the edit is denied, the guard ran once for that call, and no hook error shows. (failure)
  - Given a repository with an older copy that holds `.github/hooks/locked-tests.json`, when the Developer follows the copy steps, then that file is gone and the guard runs once per tool call in Copilot CLI.

### R36 - Update Script fills a Home Repo offline
- Rules:
  - Run from a `Personal.Workflow` clone or an extracted zip with the Home Repo path as its one required argument. It installs Workflow Core in the discovery locations both Harnesses read, all Language Add-ons, the Launch Script, and the version record.
  - Workflow Core comes only from `core/`. A `.github/`, `.claude/`, or `.codex/` folder in the source is never read.
  - The move to `core/` changes no installed location. The first run over a Home Repo installed before the move deletes `.workflow-core/hooks/locked-tests.json`, adds `.workflow-core/claude-settings.json` (R180), and leaves one complete copy of everything else at its earlier path.
  - Mirror: every installed file is overwritten with the source content. Installed files the new version no longer ships are deleted. A file the Update Script did not install is never created, modified, or deleted, even inside the same folders.
  - Needs no network access, and never creates, modifies, or deletes `AGENTS.md`, `CLAUDE.md`, `.gitignore`, or any committed Home Repo file.
  - Workflow version: the first 7 lowercase hex characters of a fingerprint over the relative paths and line-ending-normalized content of every file it installs. The same source content gives the same version from a clone or a zip, and any change to shipped content gives a different version.
  - Re-running with the same source succeeds, prints the same old and new version, and reports 0 installed and 0 removed.
- Output on success (exit 0), in this order:
  - `Home Repo: <absolute path>`
  - `Workflow version: <old> -> <new>`, where `<old>` is `none` on first install
  - `Files: <n> installed, <n> replaced, <n> removed`
  - then any agent pin notices from R48 and R50, sorted by agent name
- Failure: one line `update failed: <category>: <detail>` and a non-zero exit. In every case except `copy-failed`, no file is changed.
  - `missing-home-path` - no argument; also prints the usage line.
  - `home-not-found` - the path does not exist or is not a folder.
  - `home-not-git` - the path is not the root of a git repository.
  - `home-is-source` - the path is the `Personal.Workflow` source, or is inside it.
  - `home-is-project` - the path's `AGENTS.md` has a `Stack:` line (it is a Project Repo).
  - `incomplete-source` - the source lacks `core/skills`, `core/agents`, `core/hooks`, `core/tools`, `core/user-interaction.md`, `core/claude-settings.json`, or `language-addons`; names the first one missing, in this order.
  - `invalid-agent` - a Workflow Core agent file has no frontmatter or frontmatter that does not parse; names the file.
  - `invalid-settings` - `core/claude-settings.json` is not a JSON object, or its `permissions.deny` is not a non-empty list of strings; names the file.
  - `tracked-workflow-files` - files at installed-file paths are committed in the Home Repo; lists them.
  - `third-party-import` - a `.mjs` file to be installed imports a package (R132); names the file and the specifier.
  - `copy-failed` - a write failed; names the path. The version record is marked incomplete, so the Launch Script refuses (R38) until a rerun succeeds.
- Examples:
  - Given an empty git repo `C:\work-home` with a committed `AGENTS.md`, when the Update Script runs against it, then output shows `Workflow version: none -> 3f9a2c1`, `AGENTS.md` is byte-identical, and exit is 0.
  - Given `C:\work-home` at `3f9a2c1`, where skill `old-skill` shipped then but not now, when the Update Script runs from a newer source, then `old-skill` is deleted, `Files:` reports it among removed, and `C:\work-home\.claude\skills\my-own\SKILL.md` (not installed) is untouched.
  - Given a clone and a zip of the same commit, when each is run against a separate Home Repo, then both print the same new version.
  - Given `C:\nope` does not exist, when the Update Script runs against it, then it prints `update failed: home-not-found: C:\nope` and nothing is written. (failure)
  - Given the path is `C:\Projects\Personal.Workflow`, when the Update Script runs, then it fails with `home-is-source` and nothing is written. (failure)
  - Given a Home Repo installed before the move, when the Update Script runs from a source with `core/`, then `.workflow-core/hooks/locked-tests.json` is deleted and counted among `removed`, `.claude/skills/pull-work/SKILL.md` is present once, the version changes, and `AGENTS.md` is byte-identical.
  - Given a source that still holds Workflow Core under `.github/` and has no `core/`, when the Update Script runs, then it prints `update failed: incomplete-source: core/skills` and the Home Repo is unchanged. (failure)
  - Given `core/claude-settings.json` with `"deny": "PowerShell"` in place of a list, when the Update Script runs, then it prints `update failed: invalid-settings: core/claude-settings.json` and the Home Repo is unchanged. (failure)

### R37 - Installed files stay out of Home Repo history
- Rules:
  - After any Update Script run, `git status --porcelain` in the Home Repo is identical to its output before the run.
  - Installed files are hidden from git without creating or modifying any committed or new tracked file; `.gitignore` is never created or changed.
  - Only Project Pointers in `AGENTS.md`, `CLAUDE.md`, and environment notes are meant to be committed; the Update Script does not commit.
- Failure: see `tracked-workflow-files` in R36.
- Examples:
  - Given a Home Repo with no `.gitignore` and a clean tree, when the Update Script runs, then `git status --porcelain` is empty and no `.gitignore` exists.

### R38 - Launch Script starts a Harness with the stack's add-on
- Rules:
  - Invoked as `<Launch Script> <harness> [harness arguments...]`, with `<harness>` being `claude` or `copilot` (case-insensitive), from the Project Repo folder. The Launch Script lives in the Home Repo and finds the Home Repo from its own location.
  - Starts the Harness in the current folder with Workflow Core from the Home Repo, the locked-tests guard active, and only the Language Add-ons named by the stack statement (R44). Other add-ons' skills are not listed in either Harness.
  - Any arguments after `<harness>` are passed to the Harness unchanged (for example `--continue`), and the Harness's exit code is returned. The one exception is `--settings` for `claude`, which R180 rejects.
  - Stack statement: in the current folder's `AGENTS.md`, the first line matching `Stack: <ids>` (an optional leading `- ` is allowed, key case-insensitive). `<ids>` is a comma-separated list of kebab-case stack IDs. A stack has an add-on when `language-addons/<id>/` was installed (today `csharp`, `node-esm`, `node-javascript`, `node-typescript`).
  - Several stack IDs: every ID with an add-on loads; each ID without one gets the R39 warning for that ID.
  - Each loaded add-on is self-contained: only skill folders under `language-addons/<id>/` for a named `<id>` are exposed, and no shared folder outside them (such as a former `mutation-testing/`) is loaded or listed (R130).
  - Guard in the Home layout: locked-path edits in the Project Repo are denied in both Harnesses with R35 semantics, even though Copilot CLI reports the Home Repo as its working folder.
  - Writes no file in the Project Repo or Home Repo. `git status --porcelain` in both is unchanged by a launch.
  - Current folder is the Home Repo: starts Workflow Core only with no add-on and no R39 warning; prints `Stack: none (Home Repo)`.
- Output before the Harness starts, in this order:
  - `Home Repo: <absolute path>`
  - `Workflow version: <version>`
  - `Stack: <ids as written>` or `Stack: none`
  - `Language Add-on: <id> (<skill>, <skill>)` per loaded add-on, or `Language Add-on: none`
  - `copilot` only: `note: Copilot CLI skips the locked-tests guard in untrusted folders; trust this folder when asked. The Gate still verifies locked tests.`
- Failure: one line `launch failed: <category>: <detail>`, non-zero exit, no Harness starts, nothing written.
  - `missing-harness` - no argument; also prints usage `<Launch Script> claude|copilot [args...] | version`.
  - `unknown-harness` - any other word; prints usage.
  - `harness-not-installed` - the Harness command is not on `PATH`; names it.
  - `workflow-not-installed` - no version record in the Home Repo; says to run the Update Script.
  - `update-incomplete` - the last Update Script run failed; says to rerun it.
  - `settings-argument` and `settings-invalid` - `claude` only, see R180.
- Examples:
  - Given a Project Repo whose `AGENTS.md` contains `- Stack: csharp`, when `launch claude` runs, then output shows `Stack: csharp` and `Language Add-on: csharp (dotnet-editorconfig, stryker-dotnet)`, Claude Code lists `dotnet-editorconfig` but not `eslint-javascript`, and a locked-path edit is denied.
  - Given the same repo, when `launch copilot` runs, then the same stack and add-on lines print, the trust note prints, and Copilot CLI lists only the C# add-on skills.
  - Given `Stack: node-typescript, powershell`, when `launch claude` runs, then the `node-typescript` add-on loads and a warning names `powershell`.
  - Given `launch gemini`, then it prints `launch failed: unknown-harness: gemini` plus usage, and no Harness starts. (failure)
  - Given a Home Repo where the Update Script never ran, when `launch claude` runs, then it fails with `workflow-not-installed`. (failure)

### R39 - Workflow Core only, with a warning, when no add-on applies
- Rules:
  - The session still starts with Workflow Core only. The warning prints after the R38 output lines and before the Harness starts.
  - Warnings (wording fixed):
    - no `AGENTS.md`: `warning: no AGENTS.md in this folder; starting Workflow Core only. Run /agents-md to create one with a Stack line.`
    - `AGENTS.md` with no `Stack:` line or an empty one: `warning: AGENTS.md names no stack; starting Workflow Core only. Run /agents-md to add a Stack line.`
    - stack with no add-on: `warning: no Language Add-on for stack '<id>'; available: <installed ids, comma-separated>.` When no named stack has an add-on, `Workflow Core only.` is appended.
- Examples:
  - Given a folder with no `AGENTS.md`, when `launch copilot` runs, then the first warning prints, `Stack: none` and `Language Add-on: none` print, and Copilot CLI starts.
  - Given `Stack: powershell`, when `launch claude` runs, then `warning: no Language Add-on for stack 'powershell'; available: csharp, node-esm, node-javascript, node-typescript. Workflow Core only.` prints and Claude Code starts.

### R40 - Version option
- Rules: `<Launch Script> version` prints `Workflow version: <version>` and `Home Repo: <absolute path>`, exits 0, and starts no Harness. It needs no `AGENTS.md` and can run from any folder.
- Failure: no version record -> `launch failed: workflow-not-installed: ...`, non-zero exit; `update-incomplete` as in R38.
- Examples:
  - Given a Home Repo at `3f9a2c1`, when `launch version` runs from `C:\`, then it prints `Workflow version: 3f9a2c1` and no Harness process starts.

### R41 - By path with no setup; optional short command
- Rules:
  - Calling the Launch Script by its full path works on a machine with only Git, Node.js, and the Harnesses installed. It needs no profile change, execution-policy change, administrator rights, or `PATH` change.
  - `README.md` gives an optional per-machine short command `wf` that forwards all arguments to the Launch Script by path. `wf <args>` and `<path> <args>` print the same output and start the same session.
- Examples:
  - Given a fresh PowerShell with no profile, when `C:\work-home\launch claude` runs in a Project Repo, then the session starts exactly as under R38.
  - Given `wf` defined per `README.md`, when `wf version` runs, then its output equals that of `<path> version`.

### R42 - Same behavior in both layouts
- Rules:
  - Every Workflow Core file a skill or agent reads or runs (helper scripts, agent definitions, references, `user-interaction.md`) resolves in both the copy layout and the Home layout.
  - Every helper reads and writes the Project Repo's `.workflow/`, git history, and files, never the Home Repo's.
  - A skill run in a Project Repo leaves the Home Repo's files and `git status` unchanged.
- Examples:
  - Given the Home layout and a Project Repo with a planned Card, when `/pull-work` runs, then it completes the Card, committing in the Project Repo only. In the copy layout, the same Card completes the same way.
  - Given the Home layout, when `brain-storm` runs `workflow-check`, then Findings refer to files under the Project Repo's `.workflow/`.

### R43 - Same agent names in both Harnesses
- Rules:
  - `junior-engineer`, `senior-engineer`, `planner`, `repo-scout`, `test-author`, and `test-reviewer` can be dispatched by those names in Copilot CLI and Claude Code, in both layouts, and follow the same agent instructions.
  - `pull-work`'s Review dispatches `code-review` in both Harnesses. In Copilot CLI this is Copilot's built-in `code-review`. In Claude Code it is Workflow Core's `code-review` agent. How many times it runs and which findings survive are specified in [workflow-core-spec.md](workflow-core-spec.md).
- Examples:
  - Given Claude Code in the Home layout, when `pull-work` reaches the review step, then a `code-review` agent runs and returns findings or none.

### R44 - `agents-md` skill writes the stack statement
- Rules:
  - Skill name `agents-md`. Bootstrap mode when the Project Repo has no root `AGENTS.md`, amendment mode otherwise. Amendment preserves all content it does not change and replaces stale guidance.
  - Reads `.workflow/language.md`, the Session Chain, and Behavior Specs where they exist, in place of `agent-instructions`' `CONTEXT.md`/PRD sources. Unsettled product matters redirect to `brain-storm`, and unsettled behavior redirects to `behavior-spec`.
  - Always writes exactly one `Stack:` line in R38's format. Stack IDs are proposed from repository manifests (`*.csproj`/`*.sln` -> `csharp`; `package.json` with `tsconfig.json` -> `node-typescript`; `package.json` alone -> `node-javascript`). When nothing matches, the skill asks the Developer. Any kebab-case ID is accepted, even one without an add-on.
  - Changes to an existing `Stack:` line happen only with the Developer's agreement.
  - Writes no other file, and commits only `AGENTS.md` with a Conventional Commit of type `docs`.
- Failure:
  - Run in the Home Repo -> stops with "the Home Repo's AGENTS.md holds only Project Pointers"; nothing changes.
  - Both `AGENTS.md` and `.github/copilot-instructions.md` present -> asks which is canonical before writing.
- Examples:
  - Given a repo with `src/App.csproj` and no `AGENTS.md`, when `/agents-md` runs, then `AGENTS.md` is created containing `Stack: csharp`, and `launch claude` then prints `Language Add-on: csharp (...)`.
  - Given the current folder is the Home Repo, when `/agents-md` runs, then nothing is written. (failure)

### R45 - `addon-author` skill builds a Language Add-on
- Rules:
  - Skill name `addon-author`, run as `/addon-author`. Runs only from the root of a Workflow source, and writes only under `language-addons/<id>/` and the `Available Stacks` section of `language-addons/README.md`.
  - The Developer answers only what cannot be derived: the stack ID (kebab-case), which roles apply (code style, test harness, mutation testing), and the tool and native command per role. Everything else follows the shape of the existing add-ons: one skill folder per role named `<tool>-<id>`, each with `SKILL.md`; code-style and test-harness roles carry a Gate suite line.
  - A mutation role produces a mutation add-on that conforms to the `Mutation Contract` (workflow-core R126) as written:
    - its `SKILL.md` has exactly one `- **Mutation stack:** <id>` line, and its folder holds `scripts/mutation-gate.mjs`;
    - its `SKILL.md` describes the setup that writes `mutation.workflow.json` as `{"addon": "<tool>-<id>"}` and the repair to run after an `exit 1` stop (R130), and it names no `.github/skills/` path, no Gate mutation command, and no `protocol.md`;
    - the scaffolded gate script imports only `node:` modules and relative paths. Until the Developer implements the tool run, it prints one contract-valid result line with `files: []` and exits `1` with cause `<tool>-<id> gate script is a scaffold - implement the <tool> run`; it never exits `0` or `2` before then.
  - Non-code stacks such as database schemas or PowerShell may skip roles. At least one role is required. Each skipped role appears in the README row as `not applicable: <reason>`.
  - The produced add-on needs no hand edit to be installed by the Update Script (R36), loaded by the Launch Script for `Stack: <id>` (R38), and, for a mutation role, resolved and run at the `/pull-work` Gate in both layouts (workflow-core R126).
- Failure: every failure writes nothing.
  - Not at the root of a Workflow source -> `not-a-workflow-source`; stops and says where it must run. This covers a Project Repo with its own `core/` folder, a copy-layout Project Repo, a Home Repo, and a `Personal.Workflow` checkout from before the move.
  - `language-addons/<id>/` already exists -> `addon-exists`; stops and names it.
  - ID not kebab-case -> `invalid-id`; asks again. No role kept -> `no-roles`; asks for one. Each repeats until the Developer gives a valid answer or stops; stopping ends the run with nothing written.
- Examples:
  - Given a new `sql-schema` add-on with only a code-style role, when the Update Script runs and then `launch claude` runs in a repo with `Stack: sql-schema`, then `Language Add-on: sql-schema (<its skill>)` prints, and the README row lists test harness and mutation testing as `not applicable`.
  - Given `/addon-author` with stack `go` and only a mutation role (tool `gremlins`, command `gremlins unleash`), when it finishes, then `language-addons/go/gremlins-go/SKILL.md` contains `- **Mutation stack:** go`, `language-addons/go/gremlins-go/scripts/mutation-gate.mjs` exists, and neither file contains `protocol.md` or `.github/skills/`.
  - Given that add-on installed by the Update Script and a Project Repo with `Stack: go` and `mutation.workflow.json` `{"addon": "gremlins-go"}`, when the `/pull-work` Gate runs in the Home layout, then the installed gate script runs, and `/pull-work` prints `Mutation stopped: gremlins-go gate script is a scaffold - implement the gremlins run` and `Continue: run /gremlins-go in a fresh Conversation.` (failure)
  - Given stack ID `Go_Lang`, when `/addon-author` runs, then it asks again for a kebab-case ID; if the Developer stops, `language-addons/` is unchanged. (failure)
  - Given a Project Repo with its own `core/index.ts` and no `language-addons/`, when `/addon-author` runs there, then it stops with `not-a-workflow-source` and no file changes. (failure)

### R46 - Coordination Playbook
- Rules: one Workflow Core document, installed with Workflow Core. It describes, in this order:
  1. In the API Project Repo, `brain-storm` then `behavior-spec` for the API need (limits, required fields, relationships).
  2. In the database Project Repo, `brain-storm` from the API Behavior Spec path, plus a read-only check of `peer-impact` Project Repos for shared or cross-schema tables. The check makes no edits and no commits in peer repos.
  3. `work-planner` and `pull-work` run separately in each Project Repo, each launched there with the Launch Script. The database Phase delivering the needed schema completes before the API Phase that consumes it starts.
  - It names the Project Pointer roles (`co-changed`, `read-only reference`, `peer-impact`) and what each means for steps 2 and 3. It uses only existing skills.

### R47 - `README.md` documents both layouts as a `Tracked Doc`
- Rules:
  - `README.md` keeps documenting each of:
    - Home Repo setup: create a git repo, commit `AGENTS.md` with Project Pointers and a one-line `CLAUDE.md` (`@AGENTS.md`), then run the Update Script.
    - The Update Script from a clone and from a downloaded zip.
    - The Launch Script by path, `version`, and the `wf` short command.
    - Equivalent direct Harness commands for both Harnesses. The Claude Code command passes the guard and the shipped preferences in one `--settings` value, because a second `--settings` replaces the first. A session started with it denies locked-path edits and offers no denied tool.
    - A warning that Claude Code started directly without that option has neither the guard nor the shipped preferences, and that Copilot CLI needs a trusted folder.
    - The copy-into-repository path from `core/`, with steps that make R35 hold in both Harnesses. The steps delete an older `.github/hooks/locked-tests.json`.
    - For a repository that already has `.claude/settings.json`: merge the guard registration and the shipped preferences into it by hand, and do not overwrite the file.
    - That `Personal.Workflow` opened without the Launch Script loads no workflow skill, agent, or hook (R179).
  - `README.md` and `language-addons/README.md` are `Tracked Doc`s off `home-repo-workflow`'s locked `Oracle`: each carries at most 1 hidden tag line (`<!-- tracked-doc: <slug>[, <slug>...] -->`, per workflow-core R139) naming `home-repo-workflow` while preserving any sibling slugs on that line, and neither path appears in `home-repo-workflow`'s `Oracle:`.
  - `home-repo-workflow`'s locked acceptance suites contain 0 assertions that read the prose of `README.md`, `language-addons/README.md`, or any other human-facing prose doc; an acceptance test may read only the `Tracked Doc` tag line. A locked scenario that only asserted on human-facing prose is removed, and a mixed scenario keeps its non-prose assertions under the same scenario ID; both go through `test-fix` Cards with `Scope: assertion`, approved at Phase Review.
  - Stale sections of `README.md` and `language-addons/README.md` are refreshed once before `Branch Landing` by `/pull-work` (workflow-core R140), not enforced by locked prose assertions.
- Failure:
  - `README.md` or `language-addons/README.md` has no `<!-- tracked-doc: ... -->` tag line naming `home-repo-workflow`, or has 2 or more tag lines -> R47 fails; the locked suite reports the file.
  - a `home-repo-workflow` locked acceptance suite asserts on the prose of `README.md`, `language-addons/README.md`, or any other human-facing prose doc, or `Oracle:` lists a human-facing prose doc -> R47 fails.
- Examples:
  - Given `README.md` carries `<!-- tracked-doc: workflow-core, home-repo-workflow -->` and `language-addons/README.md` carries `<!-- tracked-doc: home-repo-workflow -->`, when the `home-repo-workflow` locked suite checks the `Tracked Doc` tag lines, then it passes without reading prose from either file.
  - Given `README.md` still names a stale option while carrying `<!-- tracked-doc: workflow-core, home-repo-workflow -->`, when the `home-repo-workflow` locked suite runs, then it passes, and the next `Branch Landing` modifying `home-repo-workflow` refreshes the stale section (workflow-core R140).
  - Given `README.md` has no tag line naming `home-repo-workflow`, when the `home-repo-workflow` locked suite checks the `Tracked Doc` tag line, then R47 fails reporting `README.md`. (failure)
  - Given `language-addons/README.md` carries 2 `<!-- tracked-doc: ... -->` lines, when the `home-repo-workflow` locked suite checks the `Tracked Doc` tag line, then R47 fails reporting `language-addons/README.md`. (failure)

### R48 - Claude Code runs each agent at its pinned family and effort
- Rules:
  - Applies in the Home layout only. In the copy layout, Claude Code agent pins are out of scope.
  - A **Claude entry** is a `model` list entry whose text begins with the word `Claude` (case-insensitive). A `model` written as a single string counts as a one-entry list. Non-Claude entries do not affect Claude Code.
  - The first Claude entry whose next word is a known family (`Opus`, `Sonnet`, `Haiku`, `Fable`) decides the model: Claude Code runs that family's alias (`opus`, `sonnet`, `haiku`, `fable`). Version numbers and suffixes in the entry are ignored, so `Claude Opus 4.8 Fast (copilot)` runs `opus`.
  - A Claude entry with an unknown family word is skipped, and the search continues with the next Claude entry. Each skip prints `Agent pin: <agent>: skipped "<entry>" (not a Claude Code model family)`.
  - `reasoning-effort` sets Claude Code's effort for that agent: `low`, `medium`, `high`, `xhigh`, and `max` are used as written; `none` and `minimal` become `low`. Any other value counts as missing (R50).
  - The pin applies whatever model and effort the main session uses. Workflow Core skills never ask for a per-dispatch model or effort when they dispatch a Workflow Core agent.
  - Claude Code's `/tasks` row for a running agent shows the pinned model, and the pinned effort when that model supports effort. When a model does not support effort, `README.md` states this as a known limitation of R48.
- Failure: an unparsable agent file rejects the whole Update Script run as `invalid-agent` (R36); no file changes and the previous agents stay installed.
- Examples:
  - Given the main session on Opus and `repo-scout` listing `Claude Haiku 5.5 (copilot)` with `reasoning-effort: low`, when Claude Code dispatches `repo-scout`, then `/tasks` shows Haiku at `low`.
  - Given the same session, when Claude Code dispatches `planner` (`Claude Opus 5.5 (copilot)`, `high`), then it runs on Opus at `high`.
  - Given `junior-engineer` lists `GPT-6 Luna (copilot)`, `Claude Nova 1 (copilot)`, `Claude Sonnet 5 (copilot)`, when the Update Script runs, then it prints `Agent pin: junior-engineer: skipped "Claude Nova 1 (copilot)" (not a Claude Code model family)`, and Claude Code runs `junior-engineer` on `sonnet`.
  - Given `test-author.agent.md` has a frontmatter line that is not valid YAML, when the Update Script runs, then it prints `update failed: invalid-agent: core/agents/test-author.agent.md`, exits non-zero, and the Home Repo is unchanged. (failure)

### R49 - Copilot CLI pins stay as written
- Rules:
  - Each source agent file carries exactly two pins: the Copilot `model` list and `reasoning-effort`. The Developer maintains no other pin field and runs no sync step.
  - In the copy layout and in the Home layout, Copilot CLI sees each agent's `model` list (same entries, same order) and `reasoning-effort` exactly as in the source file, and runs the agent on the first available listed model at that effort.
  - Copilot CLI never sees a Claude Code alias or `effort` value in place of its own pins.
- Examples:
  - Given `code-review` lists `Claude Sonnet 5.5 (copilot)`, `GPT-6.1 Terra (copilot)`, `Gemini 4 Neon (copilot)` at `medium`, when Copilot CLI runs it in the Home layout with Sonnet 5.5 unavailable, then it runs on GPT-6.1 Terra at `medium`, as in the copy layout.

### R50 - Shipped default, named in Update Script output
- Rules:
  - The shipped default is model `sonnet` and effort `medium`. Each half applies on its own: a missing model pin does not change a valid effort, and the reverse.
  - Claude Code uses the default model when the `model` list is missing, has no Claude entry, or has only skipped Claude entries (R48). It uses the default effort when `reasoning-effort` is missing or not a recognized value.
  - Each defaulted half prints one line after `Files:`, sorted by agent name, then model before effort:
    - `Agent default: <agent>: model sonnet (no Claude model in list)`
    - `Agent default: <agent>: effort medium (no reasoning-effort)` or `(unrecognized reasoning-effort "<value>")`
  - Notices from R48 and R50 do not change the exit code (0). They print again on every run while the cause remains, including a rerun of the same source.
- Examples:
  - Given `junior-engineer` with its Claude entries removed and `reasoning-effort: medium`, when the Update Script runs, then output includes `Agent default: junior-engineer: model sonnet (no Claude model in list)`, no effort line for `junior-engineer`, and Claude Code runs `junior-engineer` on `sonnet` at `medium`.
  - Given `repo-scout` with `reasoning-effort: fast`, when the Update Script runs, then output includes `Agent default: repo-scout: effort medium (unrecognized reasoning-effort "fast")`, and Claude Code still runs it on `haiku`.
  - Given every agent has a known Claude entry and a recognized effort, when the Update Script runs, then no `Agent default:` or `Agent pin:` line prints.

### R51 - One edit, one Update Script run, both Harnesses
- Rules:
  - Editing an agent's `model` list or `reasoning-effort` in `Personal.Workflow`, then one Update Script run, changes that agent in every Harness session started afterwards. No other file is edited by hand.
  - Sessions already running keep the pins they started with until the Harness restarts.
  - Claude Code changes only when the first known Claude entry's family, or the effort, changes. Copilot CLI changes whenever its list or effort changes.
- Examples:
  - Given `junior-engineer`'s Claude entry changes from `Claude Haiku 5.5 (copilot)` to `Claude Sonnet 5.5 (copilot)` and the Update Script runs, when a new Claude Code session dispatches `junior-engineer`, then it runs on `sonnet`.
  - Given `Gemini 4 Neon (copilot)` is moved to the top of `junior-engineer`'s list and the Update Script runs, when new sessions dispatch `junior-engineer`, then Copilot CLI runs it on Gemini 4 Neon and Claude Code still runs it on `haiku`.
  - Given `junior-engineer`'s entry changes from `Claude Haiku 5.5 (copilot)` to `Claude Haiku 6 (copilot)`, when the Update Script runs, then Claude Code still runs `junior-engineer` on `haiku`.

### R130 - Stryker add-ons implement the `Mutation Contract`; `protocol.md` is retired
- Rules:
  - The source holds no `language-addons/mutation-testing/` folder. No file under `language-addons/` and no `README.md` mentions `mutation-testing/` or `protocol.md`, and `language-addons/README.md`'s copy-layout instructions copy only the stack's own skill folders into `.github/skills/`.
  - `stryker-dotnet` (stack `csharp`), `stryker-javascript` (stack `node-javascript`), and `stryker-typescript` (stack `node-typescript`) each conform to workflow-core R126: the `SKILL.md` has exactly one `- **Mutation stack:** <stack-id>` line naming its own stack folder, the folder holds `scripts/mutation-gate.mjs`, and the `SKILL.md` names no `.github/skills/` path and no Gate mutation command.
  - Gate script (each mutation add-on, including R131's):
    - Accepts the arguments its own setup writes into the `Mutation Config`, plus `--since <ref>`. It mutates only production files changed since `<ref>` that fall inside its tool configuration's mutate scope, and kills mutants with unit suites only, which it reports as `unitSuites` (for `stryker-node-esm`, the suites importing the mutated files, R162).
    - `exit 0`: the run is complete with no `survived` or `no-coverage` mutant, or no changed file is in scope (`files: []`). `exit 2`: the run is complete with at least one `survived` or `no-coverage` mutant, whatever score threshold (such as Stryker's `break`) the tool configuration holds. Timeouts count as killed.
    - `exit 1` with a `cause` naming the first blocking signal found, in this order: the tool is not installed, did not start, crashed, or the build failed; tests other than unit suites ran against mutants; every mutant of a file was dropped; compile-error mutants exceed 10% of attempted mutants (total minus ignored, minus type-checker rejections the add-on names); timeouts exceed 10% of attempted mutants; any runtime-error or untested mutant remains; zero tests were discovered or zero testable mutants exist while `files` is non-empty.
    - Report-only signals never change the exit code: compile errors or timeouts at or under 10%, mutants ignored by configuration, and type-checker-rejected mutants.
    - The full native log is written under the git-ignored `reports/` folder and named in `log`.
  - Setup (`/<A>`, for example `/stryker-javascript`): installs and configures the tool, writes `mutation.workflow.json` as `{"addon": "<A>", "args": [...]}` naming itself (`stryker-node-esm` keeps every other key, R167), makes its log and temporary folders git-ignored, and finishes with its changes in one Conventional Commit, so `git status --porcelain` matches its start.
  - Repair (`/<A>` run after `/pull-work`'s `exit 1` stop, workflow-core R127): fixes the named cause in the tool setup or the `Mutation Config` under the same commit rule, or stops naming the action only the Developer can take (for example installing the .NET SDK). It never edits production code, unit suites, or Oracle paths.
- Failure:
  - a repair that cannot fix the cause -> it stops naming the Developer action; the `Mutation Config` is byte-identical and `git status --porcelain` is unchanged.
- Examples:
  - Given the source after this change, when `language-addons/` is listed and searched, then `mutation-testing/` is absent and 0 files contain `protocol.md`.
  - Given a Home Repo installed from a source that shipped `mutation-testing/protocol.md`, when the Update Script runs from this source, then `.workflow-core/language-addons/mutation-testing/protocol.md` is deleted and counted among `removed`.
  - Given `Stack: node-javascript`, when `launch claude` runs, then `Language Add-on: node-javascript (eslint-javascript, stryker-javascript, vitest-javascript)` prints and no `mutation-testing` skill is listed.
  - Given the copy layout with only `.github/skills/stryker-typescript/` copied per `language-addons/README.md` and `mutation.workflow.json` `{"addon": "stryker-typescript"}`, when the `/pull-work` Gate runs, then `.github/skills/stryker-typescript/scripts/mutation-gate.mjs` runs and returns a contract-valid result.
  - Given `stryker.config.json` with `thresholds.break: 60` and a run on `src/total.js` with 40 killed and 1 survived (score 97.6%), when the gate script finishes, then it exits `2` with that survivor in `survivors`.
  - Given 100 attempted mutants of which 12 timed out, when the gate script finishes, then it exits `1` with a `cause` naming 12% timeouts over the 10% limit. (failure)
  - Given 100 attempted mutants of which 8 failed to compile and none survived, when the gate script finishes, then it exits `0`.
  - Given a C# repo where Stryker.NET also ran `tests/CalcRepl.AcceptanceTests`, when the gate script finishes, then it exits `1` with a `cause` naming that non-unit test project. (failure)

### R131 - `node-esm` stack gates and lints `Personal.Workflow`'s own `.mjs` files
- Rules:
  - Stack ID `node-esm`: ES Modules in `.mjs` files tested with Node's built-in `node:test`. `language-addons/node-esm/` holds two add-ons: the mutation add-on `stryker-node-esm` (StrykerJS with its TAP runner), conforming to R130's rules with `- **Mutation stack:** node-esm`, and the lint add-on `eslint-node-esm` (R192).
  - `language-addons/README.md` lists a `node-esm` section: the `eslint-node-esm` and `stryker-node-esm` rows, plus a test harness row marked `not applicable: <reason>`.
  - `node-javascript` keeps Vitest; its add-ons are unchanged by this requirement.
  - **Unit suite** (R131, R162): a `*.test.mjs` file with a folder named `unit` in its path somewhere below a folder named `tests`. So the root `tests/unit/` counts, and so does a locked unit suite (workflow-core R213) such as `core/tools/workflow-core/tests/unit/x.test.mjs` or `tests/skill-review/unit/x.test.mjs`. A file that Git ignores, such as one in `.worktrees/`, is never a unit suite and never runs against mutants. The gate script reads no `Plan`, and treats locked and unlocked unit suites alike.
  - **Import rule** (R131, R162): a unit suite imports a file directly when it names the file by a relative specifier in a static `import`, in `export ... from`, or in a dynamic `import(...)` whose specifier is one plain quoted string. An import in a comment, a transitive import, a computed specifier, and a specifier passed to a helper function do not count.
  - Mutation scope: a changed `.mjs` file is mutated only when it is outside every `tests/` folder, is not named `*.test.mjs`, and is imported directly by at least one unit suite that is not left out (below). Other changed `.mjs` files are not mutated.
  - Suites that run against mutants: every unit suite that is not left out, whatever `tap.testFiles` in `stryker.config.json` lists. A configuration that lists only `tests/unit/**/*.test.mjs` needs no edit. A test file that is no unit suite is never added by the gate script; when `tap.testFiles` brings one in, the run ends `exit 1` (R130).
  - A mutant that only a locked unit test kills is `killed` and is no survivor. `unitSuites` names only the suites importing the mutated files (R162).
  - **Left-out suite**: when at least one changed file is in scope, and after the install and `concurrency` checks (R163), the gate script runs each unit suite once with no mutant active. A suite that fails, or does not end within 60 seconds, is left out of this run: it runs against no mutant and is not in `unitSuites`. There is no second try. The run continues with the other suites, and its exit code follows R130.
    - A changed file that only left-out suites import is not mutated and is not in `files`. When no file is left, the run ends `exit 0` with `files: []`, StrykerJS does not start, and `log` names the native log.
    - The native log holds `stryker-node-esm: left out <suite path> - fails without a mutant` (or `- no result after 60 seconds`) for each left-out suite, then `stryker-node-esm: not mutated <file path> - only left-out suites import it` for each such file, each group in ascending path order. These lines come directly after the concurrency line, which is always the log's first line (R163), also when StrykerJS does not start.
  - No mutation fix edits a locked unit test: workflow-core R128 keeps fix Cards away from it, and the add-on's repair edits no unit suite (R130). `stryker-node-esm`'s `SKILL.md` states the unit suite rule and the import rule above. Where it says how to kill a survivor, it names only unit suites outside every `Oracle`, or a new one under `tests/unit/`.
  - `Personal.Workflow` adopts both add-ons as a normal Project Repo:
    - root `AGENTS.md` holds `Stack: node-esm`;
    - root `package.json` has `"private": true` and only `devDependencies`: StrykerJS core, its TAP runner, and R192's six packages. It has no `dependencies`, `peerDependencies`, or `optionalDependencies`;
    - root `mutation.workflow.json` is `{"addon": "stryker-node-esm", ...}`, written by the add-on's setup;
    - root `lint.workflow.json` is `{"addon": "eslint-node-esm"}`; root `eslint.config.mjs` holds R192's baseline; root `.prettierrc.json` sets exactly `singleQuote: true` and `printWidth: 120`;
    - adopting `eslint-node-esm` changes no `.mjs` file that existed before; old code is formatted and cleaned up only when a Card edits it (workflow-core R194, R195);
    - `tests/unit/` holds a unit suite for the pilot module `core/tools/workflow-check/src/glossary-model.mjs`, and `tests/unit/` is inside no plan's `Oracle`;
    - `node_modules/`, `reports/`, and `.stryker-tmp/` are git-ignored;
    - the root `eslint.config.mjs` may import packages. No other `.mjs` file outside `tests/` imports a specifier that is neither `node:`-prefixed nor relative;
    - every `node --test` acceptance case has the same pass or fail result as before adoption, except the cases that pin the old dependency list or the old launch line, which change with this requirement.
- Failure:
  - devDependencies not installed -> the gate script exits `1` with cause `@stryker-mutator/core is not installed - run npm install`; nothing changes.
  - a unit suite that passed alone but fails in StrykerJS's own first run -> `exit 1` with a cause that starts with `stryker did not finish: `; no file outside `reports/` changes.
- Examples:
  - Given `Personal.Workflow` with `Stack: node-esm`, when `launch claude` runs there, then `Stack: node-esm` and `Language Add-on: node-esm (eslint-node-esm, stryker-node-esm)` print.
  - Given `Stack: node-esm` and `mutation.workflow.json` `{"addon": "stryker-node-esm"}` in the Home layout, when `/work-planner` Plan mode runs, then no mutation warning prints and the phase Gate's mutation line is enabled (workflow-core R17).
  - Given a Phase that changed `core/tools/workflow-check/src/glossary-model.mjs` (imported by a `tests/unit/` suite) and `scripts/update-home.mjs` (imported by none), when the Gate runs, then the result's `files` is `["core/tools/workflow-check/src/glossary-model.mjs"]` and `unitSuites` is `["tests/unit/glossary-model.test.mjs"]`.
  - Given a Phase that changed only `scripts/update-home.mjs`, when the Gate runs, then the gate script exits `0` with `files: []` and the Brief prints `Mutation: stryker-node-esm - nothing to mutate`.
  - Given changed `src/a.mjs` holding `n > 10`, an unlocked `tests/unit/a.test.mjs` that calls it with no assertion, a locked `tests/calc/unit/a.test.mjs` that asserts the results for 10 and 11, and `tap.testFiles` `["tests/unit/**/*.test.mjs"]`, when the gate script finishes, then it exits `0` with no survivor, and `unitSuites` is `["tests/calc/unit/a.test.mjs", "tests/unit/a.test.mjs"]`.
  - Given the same files without the locked suite, when the gate script finishes, then it exits `2` with `src/a.mjs` survivors (failure).
  - Given changed `src/b.mjs`, named only by `await import('../../../src/b.mjs')` inside a case of the locked `tests/calc/unit/b.test.mjs`, when the gate script finishes, then `files` is `["src/b.mjs"]` and `unitSuites` is `["tests/calc/unit/b.test.mjs"]`.
  - Given changed `src/c.mjs`, named only by `load('../../../src/c.mjs')` or by `import(base + 'c.mjs')` in a unit suite, when the gate script finishes, then it exits `0` with `files: []`.
  - Given the locked `tests/ledger/unit/p02-s03.test.mjs` fails because its Card is not built yet, and `src/a.mjs` changed and is imported only by the green `tests/unit/a.test.mjs`, when the gate script runs, then `src/a.mjs` is mutated, `unitSuites` is `["tests/unit/a.test.mjs"]`, and the log's second line is `stryker-node-esm: left out tests/ledger/unit/p02-s03.test.mjs - fails without a mutant` (failure).
  - Given a 32-CPU host, `"concurrency": "50%"`, and changed `src/a.mjs`, imported only by `tests/unit/a.test.mjs`, which fails with no mutant active, when the gate script runs, then it exits `0` with `files: []`, StrykerJS does not start, and the log's first three lines are `stryker-node-esm: concurrency 8 (host 32, config 50%)`, `stryker-node-esm: left out tests/unit/a.test.mjs - fails without a mutant`, and `stryker-node-esm: not mutated src/a.mjs - only left-out suites import it` (failure).
  - Given `tap.testFiles` also lists `tests/calc/*.test.mjs`, and the acceptance suite `tests/calc/p04-s02.test.mjs` runs, when the gate script finishes, then it exits `1` with cause `non-unit tests ran against mutants: tests/calc/p04-s02.test.mjs` (failure).
  - Given `.worktrees/fix/tests/unit/a.test.mjs` in a Git-ignored folder, when the gate script runs, then that file does not run and is not in `unitSuites`.
  - Given a fresh clone with no `node_modules/`, when the Gate runs, then `/pull-work` prints `Mutation stopped: @stryker-mutator/core is not installed - run npm install` and `Continue: run /stryker-node-esm in a fresh Conversation.` (failure)
  - Given `Personal.Workflow` after adoption with its packages installed, when `eslint-node-esm`'s lint script runs `check` on a new `scripts/x.mjs` holding `var x = 1`, then it exits `2` with a `no-var` entry; on a new file holding only `export const a = 'b';` and a final newline, it exits `0`.
  - Given `scripts/update-home.mjs` also imports `prettier`, when R131 is checked, then it fails naming that file and specifier. (failure)

### R132 - Update Script installs `mutation-reviewer` and `node-esm`, never the dev setup
- Rules:
  - Installs `mutation-reviewer` like every Workflow Core agent: into both agent discovery locations, with pins handled by R48-R50, and dispatchable as `mutation-reviewer` in both Harnesses in the Home layout.
  - Installs `language-addons/node-esm/`, holding `eslint-node-esm` and `stryker-node-esm`, with the other add-ons, so `node-esm` appears in R39's `available:` list.
  - Never installs, at any depth: `package.json`, `package-lock.json`, `mutation.workflow.json`, a mutation tool configuration (`stryker.config.*`, `stryker-config.json`), `lint.workflow.json`, a lint or format settings file (`eslint.config.*`, `.eslintrc*`, `.prettierrc*`, `prettier.config.*`, `.prettierignore`, `.editorconfig`), or anything inside a `node_modules/`, `reports/`, or `.stryker-tmp/` folder; and nothing from the source's root `tests/`. Such source files are skipped silently, are not counted in `Files:`, and do not affect the workflow version. A Home Repo file at such a path left by an older install is removed by the mirror (R36).
  - Before any write, every `.mjs` file to be installed is checked: a static or dynamic import of a specifier that is neither `node:`-prefixed nor relative rejects the run as `third-party-import` (R36).
- Failure:
  - `third-party-import` -> `update failed: third-party-import: <source path>: <specifier>`, non-zero exit, no file changed.
- Examples:
  - Given a source holding root `lint.workflow.json`, `eslint.config.mjs`, `.prettierrc.json`, `.prettierignore`, and `.editorconfig`, and a stray `language-addons/node-esm/eslint-node-esm/eslint.config.mjs`, when the Update Script runs, then none of them is in the Home Repo, no `third-party-import` is reported for either `eslint.config.mjs`, and `.workflow-core/language-addons/node-esm/eslint-node-esm/SKILL.md` and its `scripts/lint-check.mjs` are installed.
  - Given `language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs` contains `await import('eslint')`, when the Update Script runs, then it prints `update failed: third-party-import: language-addons/node-esm/eslint-node-esm/scripts/lint-check.mjs: eslint` and the Home Repo is unchanged. (failure)
  - Given a source holding `package.json`, `package-lock.json`, `node_modules/@stryker-mutator/core/`, `mutation.workflow.json`, `reports/mutation/stryker.log`, and `tests/unit/`, when the Update Script runs, then none of those paths exist in the Home Repo, while `.claude/agents/mutation-reviewer.agent.md` and `.workflow-core/language-addons/node-esm/stryker-node-esm/SKILL.md` do.
  - Given the same source run once with `node_modules/` populated and once without, when each runs against a separate Home Repo, then both print the same new workflow version.
  - Given `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs` contains `import { Stryker } from '@stryker-mutator/core'`, when the Update Script runs, then it prints `update failed: third-party-import: language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs: @stryker-mutator/core` and the Home Repo is unchanged. (failure)
  - Given `mutation-reviewer` lists `Claude Sonnet 5.5 (copilot)` at `reasoning-effort: medium`, when Claude Code dispatches it in the Home layout, then it runs on `sonnet` at `medium`, and the Update Script printed no `Agent default:` line for it.

### R162 - `stryker-node-esm` emits `diff` and the unit-suite list
- Rules:
  - Every survivor in a `stryker-node-esm` gate result (`survived` and `no-coverage`) carries `diff`: the mutant's replacement code exactly as StrykerJS's JSON report gives it (`replacement`), line breaks and whitespace included, never trimmed or rewritten.
  - `unitSuites` is the sorted, de-duplicated list of repo-relative, `/`-separated paths of every unit suite, locked or unlocked, that imports at least one path in `files` directly, by R131's unit suite and import rules, without the left-out suites. A result that ends before the left-out check (R131) lists every importing suite. It holds paths only, never a glob, and appears on every result: exit `0`, `1`, and `2`. With `files: []` it is `[]`.
  - Since every file in `files` is imported by at least one unit suite that is not left out (R131), `unitSuites` is non-empty whenever `files` is non-empty, so a survivor result never breaks workflow-core R161.
  - `unitSuites` reports the importing suites only. Which suites run against mutants is R131's rule, and can be more.
- Failure:
  - a survivor whose report entry has no `replacement` or an empty one -> exit `1` with cause `survivor <id> has no replacement in the mutation report`, naming the first such survivor in `survivors` order; the result lists no `survivors`, and no file outside `reports/` changes.
- Examples:
  - Given a Phase that changed `core/tools/workflow-check/src/glossary-model.mjs`, imported only by `tests/unit/glossary-model.test.mjs`, and one `ConditionalExpression` mutant on line 12 replacing `a > b` with `true` survives, when the gate script finishes, then it exits `2` and the survivor carries `"diff": "true"` and the result `"unitSuites": ["tests/unit/glossary-model.test.mjs"]`.
  - Given changed `src/a.mjs`, imported by `tests/unit/z.test.mjs` and `tests/unit/a.test.mjs`, and changed `src/b.mjs`, imported by `tests/unit/a.test.mjs`, when the gate script finishes with any exit code after starting StrykerJS, then `unitSuites` is `["tests/unit/a.test.mjs", "tests/unit/z.test.mjs"]`.
  - Given a `BlockStatement` survivor whose replacement is `{}` spanning a 3-line body, when the gate script finishes, then that survivor's `diff` is `{}`.
  - Given a survivor whose report entry has no `replacement`, when the gate script finishes, then it exits `1` with cause `survivor src/a.mjs:4:StringLiteral has no replacement in the mutation report`, and `/pull-work` stops with `Continue: run /stryker-node-esm in a fresh Conversation.` (failure)

### R163 - `stryker-node-esm` caps mutation workers at 8
- Rules:
  - The `stryker.config.json` that `/stryker-node-esm` setup writes contains `"concurrency": "50%"`.
  - Whenever the gate script starts StrykerJS, it passes a worker count `n` that overrides the configuration's `concurrency`:
    - `host` is the number of logical CPUs available to the process.
    - `config` is `stryker.config.json`'s `concurrency`: a positive integer is used as written; a string `"<p>%"` with integer `p` from 1 to 100 becomes `floor(p x host / 100)`, at least 1; an absent key counts as `"50%"`.
    - `n = min(8, host, config)`, and never less than 1.
  - Every run that passes the `concurrency` check writes the native log (`reports/mutation/stryker.log`), and its first line is always the concurrency line: `stryker-node-esm: concurrency <n> (host <host>, config <value as written, or none>)`. This also holds when StrykerJS does not start because only left-out suites import the changed files (R131); `<n>` is then the worker count StrykerJS would have got. R131's left-out lines come directly after it.
  - With no changed file in scope, the result is `files: []`, StrykerJS is not started, and `concurrency` is not read or checked. When `files` is `[]` only because of left-out suites (R131), `concurrency` was already checked.
- Failure:
  - `concurrency` present but not a positive integer or a valid `"<p>%"` string -> exit `1` with cause `invalid concurrency in stryker.config.json: <value as JSON>`, checked after the install check (blocking signal 1) and before StrykerJS starts; StrykerJS does not start, and no file outside `reports/` changes.
- Examples:
  - Given a 32-CPU host and `"concurrency": "50%"`, when the gate script runs StrykerJS, then it runs 8 workers and the log's first line is `stryker-node-esm: concurrency 8 (host 32, config 50%)`.
  - Given an 8-CPU host and `"concurrency": "50%"`, when the gate script runs, then it runs 4 workers.
  - Given a 32-CPU host and `"concurrency": 3`, when the gate script runs, then it runs 3 workers.
  - Given a 6-CPU host and `"concurrency": 12`, when the gate script runs, then it runs 6 workers.
  - Given a 1-CPU host and `"concurrency": "50%"`, when the gate script runs, then it runs 1 worker.
  - Given a 32-CPU host and no `concurrency` key, when the gate script runs, then it runs 8 workers and the log's first line ends `(host 32, config none)`.
  - Given `"concurrency": "0%"`, when the gate script runs with `files` non-empty, then it exits `1` with cause `invalid concurrency in stryker.config.json: "0%"` and StrykerJS does not start. (failure)

### R166 - `stryker-node-esm` ships a complete `## Fix-round guardrails` section
- Rules:
  - `language-addons/node-esm/stryker-node-esm/SKILL.md` holds exactly one `## Fix-round guardrails` heading. Its section runs to the next line starting with `# ` or `## `, or to the end of the file.
  - The section holds at least one bullet, and every non-blank line in it is a single-line bullet starting at column 0 with `- ` followed by non-blank text: no continuation line, no indented or nested bullet, no sub-heading, no paragraph text. So workflow-core R156 carries each guardrail whole.
  - The bullet wording is not part of this contract: any bullet text meets R166, and no `home-repo-workflow` acceptance suite reads or asserts it. The approved content to place there is `context-2026-12-13-2115.md` Q4's three guardrails, where the module's existing unit test file means an unlocked one (R131).
  - The Update Script installs it with the rest of the add-on folder (R36, R132).
- Failure:
  - the heading is missing or appears twice, the section has no bullet, or any non-blank line in it is not a column-0 single-line `- ` bullet -> R166 fails, naming the line.
- Examples:
  - Given the section holds three `- ` lines separated by a blank line and is followed by `## 1. Setup`, when R166 is checked, then it passes whatever the bullets say.
  - Given a guardrail bullet wrapped onto a second line indented by two spaces, when R166 is checked, then it fails naming that second line. (failure)
  - Given a nested `  - spawnSync` bullet under a guardrail, when R166 is checked, then it fails. (failure)
  - Given an installed Home Repo and a Project Repo with `{"addon": "stryker-node-esm"}`, when a fix round after a reverted round is written (workflow-core R156), then its `Guardrails` hold the section's bullets verbatim.

### R167 - `stryker-node-esm` setup and repair keep Developer-owned `Mutation Config` keys
- Rules:
  - When `/stryker-node-esm` setup or repair writes `mutation.workflow.json`, it sets only `addon` (`"stryker-node-esm"`) and `args`. Every other key keeps its value (JSON-equal) and its relative order, whether or not workflow-core R126 knows the key and whether or not the value is valid. `waiverCap` is never added, removed, or changed. No file present -> it writes `{"addon": "stryker-node-esm", "args": [...]}`.
  - It does not judge the other keys. When the cause it was run for is a kept key (for example an invalid `waiverCap`, which only the Developer edits, workflow-core R160), repair stops naming the key and the hand edit, and the file stays byte-identical (R130).
  - Existing file not valid JSON, or valid JSON that is not an object: it prints the file's current content and one line naming the parse problem, then asks the Developer one question: `replace mutation.workflow.json with {"addon": "stryker-node-esm", "args": [...]}` or `keep it and stop`.
    - `replace` -> writes the fresh object and continues; the replacement is part of the run's one commit (R130).
    - `keep it and stop`, or no Developer to answer -> stops with `mutation.workflow.json is not a JSON object - fix or delete it by hand, then rerun /stryker-node-esm`. The file is byte-identical and `git status --porcelain` matches the start.
  - Out of scope: `stryker-dotnet`, `stryker-javascript`, `stryker-typescript`, and `/addon-author` scaffolds keep R130's and R45's writes.
- Failure: see the `keep it and stop` branch and the kept-key stop above; both leave the file byte-identical and commit nothing.
- Examples:
  - Given `{"addon": "none", "waiverCap": 5}`, when setup runs, then the file parses to `{"addon": "stryker-node-esm", "args": ["--config", "stryker.config.json"], "waiverCap": 5}`.
  - Given `{"addon": "stryker-node-esm", "args": ["--config", "old.json"], "waiverCap": 0, "futureKey": {"a": 1}}`, when repair rewrites `args`, then `waiverCap` is still `0` and `futureKey` is still `{"a": 1}`.
  - Given `{"addon": "stryker-node-esm", "args": [], "waiverCap": "5"}` and the Gate stopped with `Mutation stopped: Mutation Config is invalid - waiverCap ...`, when repair runs, then it stops naming `waiverCap` and the hand edit, and the file is byte-identical. (failure)
  - Given `{"addon": "stryker-node-esm", "waiverCap": 5,}` (trailing comma), when setup runs and the Developer answers `replace`, then the file parses to `{"addon": "stryker-node-esm", "args": ["--config", "stryker.config.json"]}` and is in the setup commit.
  - Given the same broken file, when the Developer answers `keep it and stop`, then the file is byte-identical, nothing is committed, and the stop line names the hand fix. (failure)
  - Given `[1, 2]` as the file and no Developer to answer, when repair runs, then it stops with the file byte-identical. (failure)

### R179 - Workflow Core source lives in `core/`, outside every Harness's discovery
- Rules:
  - `core/` at the root of `Personal.Workflow` holds all Workflow Core source: `agents/`, `hooks/`, `skills/`, `tools/`, `user-interaction.md`, and `claude-settings.json`. `language-addons/`, `home/`, `scripts/`, and the root `tests/` stay where they are.
  - Git tracks no file under `.github/`, `.claude/`, or `.codex/` at the root of `Personal.Workflow`. An untracked file that a Harness writes there itself, such as `.claude/settings.local.json`, does not break this rule.
  - Nothing in `core/` is loaded automatically by a Harness. At any depth, `core/` holds no folder named `.github`, `.claude`, `.codex`, or `.agents`, and no file named `AGENTS.md`, `CLAUDE.md`, `CLAUDE.local.md`, `copilot-instructions.md`, or `.mcp.json`.
  - In a Launch Script session in `Personal.Workflow`, each Harness lists every Workflow Core skill and agent once, loaded from the Home Repo, and the guard runs once per tool call. A Harness's own built-in with the same name, such as Copilot CLI's `code-review`, is not counted.
  - A Harness opened in `Personal.Workflow` without the Launch Script loads no Workflow Core skill, agent, or hook. An edit to a locked path then succeeds, and the Gate's lock verification catches it. The same holds for a Codex session.
- Failure:
  - a tracked file under `.github/`, `.claude/`, or `.codex/`, or a forbidden name inside `core/` -> R179 fails, naming the path.
- Examples:
  - Given `Personal.Workflow` in a trusted folder and an up-to-date Home Repo, when `launch claude` and then `launch copilot` run there, then each lists `pull-work` once with its path in the Home Repo, and one `Read` or view call runs the guard once.
  - Given plan `workflow-core` with a locked suite, when a Launch Script session in `Personal.Workflow` edits a file of that suite, then the edit is denied and the file is unchanged. (failure)
  - Given `claude` started in `Personal.Workflow` without the Launch Script, when the skills are listed, then `pull-work` is absent.
  - Given a commit that adds `core/skills/pull-work/CLAUDE.md`, when R179 is checked, then it fails naming that path. (failure)

### R180 - Shipped Claude Code preferences reach every Claude Code session
- Rules:
  - At the move, the shipped preferences equal those in `.claude/settings.json` at commit `d92e55e`: memory, artifacts, connectors, and scheduling off, 31 denied tools, 40 skill overrides, and the worktree setting. Later, the Developer changes them by editing `core/claude-settings.json` and running the Update Script. The list itself is data and is not part of this contract.
  - The Update Script installs the shipped preferences, without `hooks`, as `.workflow-core/claude-settings.json` in the Home Repo. The file counts in `Files:` and in the workflow version. The Update Script never creates or changes `.claude/settings.json` or `.claude/settings.local.json` in the Home Repo.
  - `launch claude` applies the installed preferences to the whole session, subagents included, in every folder, the Home Repo included. It prints no extra line for them. R38's no-write rule holds, so `git status --porcelain` in both repositories is unchanged.
  - `launch copilot` and `launch version` do not read or check the installed preferences.
  - In the copy layout, Claude Code reads the preferences from the copied `.claude/settings.json` (R35). The Launch Script has no part in it.
- Combination with the Project Repo's and the Developer's own Claude Code settings files:
  - A tool denied by either side is denied. No `allow` rule and no Harness argument such as `--allowedTools` makes a denied tool available again. Every MCP server's tools are denied.
  - For `skillOverrides` and `env`, entries from both sides apply. When both sides set the same entry, the shipped value wins.
  - For a key with a single value, such as `autoMemoryEnabled`, the shipped value wins.
  - A key that only the other side sets keeps its value, `hooks` included.
  - There is no project exception. Settings managed by an organization rank above the shipped preferences.
- Failure: one `launch failed: <category>: <detail>` line with a non-zero exit. No Harness starts and nothing is written. These checks run after R38's checks and before any other output, in this order:
  - `settings-argument` - an argument before any `--` is `--settings` or starts with `--settings=`. The line is `launch failed: settings-argument: --settings would replace the shipped preferences; use the direct command in README.md`.
  - `settings-invalid` - the installed file is missing, or its content differs from what the last Update Script run installed. The line is `launch failed: settings-invalid: <absolute path>; rerun the Update Script`. A rerun repairs it.
- Examples:
  - Given a Project Repo with no `.claude/` folder, when `launch claude` runs, then the session does not offer `PowerShell`, `NotebookEdit`, or any `mcp__` tool, `.claude/` still does not exist, and `git status --porcelain` is unchanged.
  - Given a Project Repo whose `.claude/settings.json` allows `NotebookEdit` and denies `WebSearch`, when `launch claude` runs, then neither tool is offered. (failure)
  - Given a Project Repo whose `.claude/settings.json` sets `skillOverrides` `{"dataviz": "on", "my-skill": "off"}`, when `launch claude` runs, then `dataviz` stays off and `my-skill` is off.
  - Given `launch claude --allowedTools PowerShell`, when the session starts, then `PowerShell` is not offered. (failure)
  - Given `launch claude --settings my.json`, then it prints the `settings-argument` line and Claude Code does not start. (failure)
  - Given `.workflow-core/claude-settings.json` was edited by hand so that `dataviz` is `"nope"`, when `launch claude` runs, then it prints the `settings-invalid` line and Claude Code does not start, while `launch copilot` starts. After an Update Script run, `launch claude` starts. (failure)

### R192 - `eslint-node-esm` sets up the lint baseline and runs the focused check
- Data:
  - The add-on is the skill folder `language-addons/node-esm/eslint-node-esm/`. Its `SKILL.md` has exactly one `- **Lint stack:** node-esm` line, and the folder holds the lint script `scripts/lint-check.mjs`. It conforms to workflow-core R193 (call, operations, lint result, exit codes) and names no `.github/skills/` path. It carries the ESLint settings as text, not as an installed `.mjs` file.
  - Packages, all in `devDependencies`: `eslint` (major 10), `@eslint/js` (10), `eslint-plugin-sonarjs` (4), `globals`, `prettier` (3), `eslint-config-prettier` (10).
  - Lint baseline, the content of root `eslint.config.mjs`. Every rule is `error` or off, never a warning:

    | Part | Settings |
    |---|---|
    | Files | `**/*.{js,mjs,cjs}`, with Node.js globals |
    | Ignored | `dist/`, `coverage/`, `reports/`, `.stryker-tmp/`, `.github/skills/`, `.agents/`, `.worktrees/`, `.claude/` |
    | Rule set | ESLint's `recommended`; an unused disable comment is an error |
    | Hygiene rules | `eqeqeq` (`smart`), `no-var`, `prefer-const`, `object-shorthand`, `no-shadow`, `no-unused-vars` (arguments and caught errors that start with `_` are allowed) |
    | Structure rules | `max-depth` 4, `max-params` 4, `sonarjs/cognitive-complexity` 15, `sonarjs/no-identical-functions` |
    | Clarity rules | `sonarjs/no-duplicated-branches`, `sonarjs/no-all-duplicated-branches`, `sonarjs/no-collapsible-if`, `sonarjs/no-nested-conditional`, `sonarjs/no-redundant-boolean` |
    | Test files | in `**/tests/**` and `**/*.test.{js,mjs,cjs}`, the four structure rules are off and every other rule stays on |
    | Last | `eslint-config-prettier`, so no ESLint rule judges format |

  - Format baseline: `.prettierrc.json` `{}` (plain Prettier); `.prettierignore` with the ignored folders above and `package-lock.json`; `.editorconfig` with UTF-8, LF, 2 spaces, a final newline, and no trailing whitespace except in `*.md`; `.gitattributes` with `* text=auto eol=lf`.
- Rules for setup (`/eslint-node-esm` when `lint.workflow.json` is missing or does not name `eslint-node-esm`):
  - It installs the packages with npm and writes the baseline files and `lint.workflow.json` as exactly `{"addon": "eslint-node-esm"}`. Older content of `lint.workflow.json` is replaced without a question, and the brief shows it.
  - `package.json`: only `devDependencies` changes. `"type"`, `scripts`, and every other key keep their values, and a missing `"type"` stays missing. With no `package.json`, it creates one with `"private": true`. It adds `/node_modules/` to `.gitignore` when git does not ignore that folder yet.
  - Existing files:

    | Existing file at the root | What setup does |
    |---|---|
    | `eslint.config.mjs` that differs from the baseline in more than format | shows the differences and asks one question: `replace it with the baseline`, `keep it`, or `stop` |
    | `.prettierrc.json`, `.editorconfig` | keeps it byte-identical |
    | `.prettierignore` | adds only the missing baseline lines at the end |
    | `.gitattributes` | adds `* text=auto eol=lf` as the first line when that line is missing |
    | another ESLint or Prettier settings file (`eslint.config.*` or `.prettierrc*` under another name, `.eslintrc*`, `prettier.config.*`, or an `eslintConfig` or `prettier` key in `package.json`) | stops, see Failure |

  - When it creates `.prettierrc.json`, it writes the Prettier options that the Developer named in the command, else `{}`.
  - The `eslint.config.mjs` that it writes passes the lint script's own `check`, format included.
  - It changes, formats, and lints no other file. Old code is cleaned up as Cards touch it (workflow-core R194, R195).
  - Before it commits, a `check` with 0 paths ends with exit `0`. Its changes then go into one Conventional Commit, with `package-lock.json` when git does not ignore it, so `git status --porcelain` matches its start, except for a replaced `lint.workflow.json` and a file whose deletion was not committed.
  - **Uncommitted work**: setup and repair never change or commit a file at the root that exists with uncommitted changes, staged or not, or that is untracked. When the run must change such a file, it stops, see Failure. This holds also when the Developer's Git settings hide untracked files.
    - Such a file that needs no change does not stop the run. It stays byte-identical, is not in the commit, and `git status --porcelain` still lists it.
    - `lint.workflow.json` is the one exception: it is replaced and committed in any state, because the brief shows its older content.
    - A file that git ignores is not untracked here: it is changed as the rules say and left out of the commit.
    - A missing file is created or restored as the rules say, also when its deletion is not committed.
    - The question about `eslint.config.mjs` comes first: `keep it` continues, and `replace it with the baseline` stops when that file has uncommitted changes or is untracked.
  - `/eslint-node-esm` and `/stryker-node-esm` can run in either order. Each keeps the other's `devDependencies`, `.gitignore` lines, and settings files.
- Rules for repair (`/eslint-node-esm` when `lint.workflow.json` names `eslint-node-esm`, for example after `Lint stopped: <cause>`, workflow-core R193):
  - It fixes the cause under setup's commit rule: it installs missing packages, restores a missing settings file with its last committed content (from the baseline when it was never committed), and rewrites a `lint.workflow.json` with a wrong key or argument to `{"addon": "eslint-node-esm"}`.
  - An `eslint.config.mjs` or `.prettierrc.json` that cannot be loaded: it shows the problem and asks one question: `replace it with the baseline` or `stop`.
  - It never changes a settings file that loads, and never edits production code, tests, or Oracle paths. With nothing to fix it says that the lint setup is usable and changes nothing. When a repair needs no tracked change, it makes no commit.
- Rules for the lint script:
  - **Tools**: it runs the tools installed in the Project Repo, and never installs or downloads one.
  - **Covered files**: `files` holds the given paths, in the given order, that exist, end in `.js`, `.mjs`, or `.cjs`, and are not ignored by `eslint.config.mjs`. A covered path that only `.prettierignore` ignores is linted and is never in `unformatted`.
  - **Root settings only**: `eslint.config.mjs`, `.prettierrc.json`, and `.prettierignore` count only at the root. A nested ESLint or Prettier settings file has no effect. `.editorconfig` files apply as Prettier applies them.
  - `settings` lists, of these, the files that exist: the three root files, the root `.editorconfig`, and every `.editorconfig` in a parent folder of a given path.
  - **Errors**: every ESLint message is one entry in `errors`, whatever its severity, in the order of `files` and then by line. `rule` is ESLint's rule name. A message without one gets `parse-error` when the file cannot be linted, else `unused-directive`.
  - **A file that cannot be parsed** has 1 `parse-error` entry and no entry in `unformatted` or `exceptions`. `fix` and `format` leave it byte-identical and still handle the other paths.
  - **`fix`** applies ESLint's automatic fixes and then the format. **`format`** changes format only.
  - **`--at <ref>`** is valid only with `check`. A path that does not exist at `<ref>` is not in `files`.
  - **0 paths**: every setup check below still runs, loading `eslint.config.mjs` included.
  - **Writes**: `check` writes no file in the Project Repo. `fix` and `format` change only covered paths, and when they end with exit `1`, every file has its content from before the call.
- Rules for `exceptions` (only real comments count, not text in a string):

  | Comment | `rules` | `scope` |
  |---|---|---|
  | `eslint-disable-line`, `eslint-disable-next-line` | the rules it names, or empty | `line` |
  | `eslint-disable`, closed for all its rules by `eslint-enable` inside the same function, or directly around one function | the rules it names, or empty | `function` |
  | every other `eslint-disable` | the rules it names, or empty | `file` |
  | `/* eslint <rule>: <setting> */`, whatever the setting | the rules it sets | `file` |
  | `/* global ... */`, `/* globals ... */` | `no-undef` | `file` |
  | `/* exported ... */` | `no-unused-vars` | `file` |
  | `prettier-ignore` | `format` | `line` when the code that it covers is on one line, `function` when that code is one function or inside one, else `file` |

  - `reason` is the text after `--` in the comment, trimmed. For `prettier-ignore`, which cannot hold more text, it is the text of a `// format: <reason>` comment on the line directly above. Missing or empty text is `null`.
  - `until` is the date when that text starts with `until <YYYY-MM-DD>` and the date exists in the calendar; `reason` is then the rest, without a leading colon. Otherwise `until` is `null`.
- Failure:
  - Setup or repair stops with one line and commits nothing. It restores every file it changed and removes every file it created; only `node_modules/` may differ:
    - `Stack:` in `AGENTS.md` does not list `node-esm` -> `Stack: does not list node-esm - add it to AGENTS.md, then rerun /eslint-node-esm`
    - another settings file from the table -> `<file> is another ESLint or Prettier settings file - move its settings to eslint.config.mjs or .prettierrc.json, or delete it, then rerun /eslint-node-esm`
    - the package install fails -> npm's first error line
    - a file that the run must change has uncommitted changes or is untracked -> `<file> has uncommitted changes - commit or undo them, then rerun /eslint-node-esm`. With more than one, it names the first in this order: `package.json`, `package-lock.json`, `npm-shrinkwrap.json`, `.gitignore`, `.gitattributes`, `.prettierignore`, `.prettierrc.json`, `eslint.config.mjs`
    - the Developer answers `stop`, or there is no Developer to answer -> the file that needs a decision
    - the closing `check` with 0 paths does not end with exit `0` -> its `cause`
  - The lint script exits `1` with the first of these as `cause`, and with `files`, `errors`, `unformatted`, and `exceptions` empty:
    - `usage: lint-check.mjs check|fix|format [--at <ref>] -- [<path>...]` - an unknown operation or argument, `--at` without `check`, or no `--`
    - `path is outside the repository: <path>`
    - `<package> is not installed - run npm install` - the first missing one, in the order of Packages
    - `<file> not found - run /eslint-node-esm` - `eslint.config.mjs`, then `.prettierrc.json`
    - `<file> cannot be loaded - <first line of the error>` - the same two files
    - `unknown ref: <ref>`
    - `eslint did not finish: <first line of the error>`, or the same line with `prettier`
- Examples:
  - Given a `node-esm` Project Repo whose `package.json` has no `"type"`, when `/eslint-node-esm` finishes, then `lint.workflow.json` is `{"addon": "eslint-node-esm"}`, `"type"` is still missing, no existing `.mjs` file changed, and there is exactly 1 new commit.
  - Given that setup and `src/bad.mjs` holding `var x = 1`, when `check -- src/bad.mjs` runs, then it exits `2`, `errors` holds `no-var` and `no-unused-vars` on line 1, `unformatted` is `["src/bad.mjs"]`, and the file is byte-identical. (failure)
  - Given `src/ok.mjs` holding `export const a = 1;` and a final newline, when `check -- src/ok.mjs README.md src/gone.mjs` runs, then it exits `0` with `files` `["src/ok.mjs"]`.
  - Given the same function with 5 parameters in `src/f.mjs` and `core/x/tests/f.mjs`, when `check` runs on both, then `max-params` is reported only for `src/f.mjs`.
  - Given `src/nested/eslint.config.mjs` that turns every rule off, when `check -- src/nested/v.mjs` runs on a file with `export var y = 1;`, then `no-var` is still reported. (failure)
  - Given `src/broken.mjs` holding `export const = ;` and an unformatted `src/a.mjs`, when `format -- src/broken.mjs src/a.mjs` runs, then `src/a.mjs` is formatted, `src/broken.mjs` is byte-identical, and the exit is `2` with 1 `parse-error`. (failure)
  - Given `/* eslint-disable max-depth -- until 2027-03-31: parser rewrite */` at the top of `src/legacy.mjs` with no `eslint-enable`, when `check` runs, then its entry has `scope` `file`, `rules` `["max-depth"]`, `reason` `parser rewrite`, and `until` `2027-03-31`.
  - Given `// eslint-disable-next-line` with no rule above a `var` line, when `check` runs, then its entry has empty `rules` and `reason` `null`. (failure guard for workflow-core R197)
  - Given `// format: matrix layout` directly above `// prettier-ignore` and a one-line array, when `check` runs, then its entry has `rules` `["format"]`, `scope` `line`, and `reason` `matrix layout`.
  - Given a fresh clone with no `node_modules/`, when `check --` runs, then it exits `1` with `cause` `eslint is not installed - run npm install`, and nothing is installed. (failure)
  - Given `fix -- ../other/a.mjs`, when it runs, then it exits `1` with `cause` `path is outside the repository: ../other/a.mjs`, and that file is unchanged. (failure)
  - Given an `eslint.config.mjs` with an extra rule, when setup runs and the Developer answers `keep it`, then the file is byte-identical and `lint.workflow.json` is written; when the answer is `stop`, then no file changed and nothing is committed. (failure)
  - Given `.eslintrc.json` at the root, when setup runs, then it stops naming that file, and `git status --porcelain` is unchanged. (failure)
  - Given a committed `.prettierignore` that lacks `coverage/` and has the uncommitted new line `docs/`, when setup runs, then it stops with `.prettierignore has uncommitted changes - commit or undo them, then rerun /eslint-node-esm`, the file still holds `docs/` and no `coverage/`, `lint.workflow.json` does not exist, and `HEAD` is unchanged. (failure)
  - Given an untracked `.prettierignore` that holds only `docs/`, when setup runs, then it stops with the same line, and the file is byte-identical and still untracked; with the Git setting `status.showUntrackedFiles` `no`, the result is the same. (failure)
  - Given an untracked `.prettierignore` that holds every baseline line and an uncommitted edit in `.editorconfig`, when setup runs, then it finishes with 1 new commit that holds neither file, and both are byte-identical.
  - Given an `eslint.config.mjs` with an uncommitted extra rule, when setup runs and the Developer answers `replace it with the baseline`, then it stops naming that file, and the extra rule is still there. (failure)
  - Given `{"addon": "eslint-node-esm", "warn": true}` and `Lint stopped: Lint Config is invalid - ...`, when `/eslint-node-esm` runs, then `lint.workflow.json` is `{"addon": "eslint-node-esm"}`, every settings file is byte-identical, and there is 1 new commit.

## Quality Thresholds
- Ordering -> R35 holds before any other requirement in this spec is delivered, so Claude Code is guarded while v1 is built. This orders R35's first delivery only, not the move to `core/` (R179) or the single registration.
- One guard run -> in a Launch Script session in `Personal.Workflow` and in a copy-layout session, 1 guard process starts per tool call in each Harness.
- Seamless relay -> switching Harness mid-Card takes exactly one Launch Script call with the other Harness name. No handoff file is written, and `git status --porcelain` in the Project Repo is unchanged by the switch.
- Version identity -> the same `Personal.Workflow` content yields the same workflow version on both machines (clone vs zip), 100% of runs.
- Offline -> the Update Script and the Launch Script succeed with network access disabled (Harness sign-in excluded).
- Offline lint -> the lint script makes 0 network calls and 0 model calls, and gives the same result with network access disabled. Its speed limit is owned by workflow-core's Quality Thresholds (R192).

## External Constraints
- Harness hook payloads, deny formats, and skill and agent discovery locations - Anthropic and GitHub. Probed on Claude Code 2.1.330 and Copilot CLI 1.0.116:
  - Claude Code denies only via `hookSpecificOutput`.
  - Both Harnesses send Claude-shaped payloads.
  - Claude Code loads Home Repo hooks only with its settings option.
  - Copilot CLI reports the Home Repo as `cwd` under `--add-dir`.
  - Copilot CLI prefers `.github/agents` over `.claude/agents` and its built-in `code-review` over ours.
  - Copilot CLI skips repository hooks in untrusted folders.
- Harness hook and settings behavior that R35 and R180 rely on - Anthropic and GitHub. Hooks probed on Claude Code 2.1.337 and Copilot CLI 1.0.121, settings probed on Claude Code 2.1.353:
  - Copilot CLI also runs the hooks in a repository's `.claude/settings.json`, and it denies the tool call when a hook command errors. Claude Code lets the call through.
  - Both Harnesses set `CLAUDE_PROJECT_DIR` for hook commands. Copilot CLI errors on a `${CLAUDE_PROJECT_DIR}` placeholder in the command text. In a Claude Code worktree the variable names the main checkout.
  - Claude Code accepts every shipped preference through `--settings`. These settings rank above user, project, and local files, and below managed settings.
  - When `--settings` is given twice, only the last one applies.
  - When one known key in the `--settings` file has an invalid value, or the file is not valid JSON, a headless session drops the whole file and reports nothing. An unknown key does no harm.
- Platform: Windows only for the move, the copy-layout registration, and the shipped preferences - the Developer.
- Work machine: the only update path is a downloaded zip plus the Update Script against a Home Repo the Developer names, with no network, touching only workflow-owned files - the Developer's employer.
- Prerequisites stay Git, Node.js LTS (`22.12+` or `24`), and the two Harnesses - existing `README.md`.
- A Project Repo that uses `eslint-node-esm` needs Node.js `22.13+` or `24+` - ESLint 10.
- `agents-md` adapts `agent-instructions` from the Developer's `AI.Workflows` repository (`.github/skills/agent-instructions/SKILL.md`) - the Developer.
- Targets are Claude Code and Copilot CLI only; VS Code is an optional viewer - the Developer.
- Claude Code agent fields - Anthropic, per the subagent documentation for Claude Code 2.1.332:
  - `model` accepts an alias (`opus`, `sonnet`, `haiku`, `fable`), a full model ID, or `inherit`. `effort` accepts `low`, `medium`, `high`, `xhigh`, `max`, and the levels available depend on the model.
  - Unknown frontmatter fields are silently ignored, which is why `reasoning-effort` and a list-form `model` have no effect today.
  - A model passed at dispatch overrides the file's `model`. `CLAUDE_CODE_SUBAGENT_MODEL_FORCE` and `CLAUDE_CODE_EFFORT_LEVEL`, when the Developer sets them, override the pins.
  - Agents under `--add-dir` load at session start only.
  - `/tasks` shows each running agent's model and effort.
- Copilot CLI agent fields: a `model` list of display names tried in order, and `reasoning-effort` - GitHub.
- `Mutation Contract` and `Mutation Config` (`mutation.workflow.json`): folder shape, resolution, invocation, exit codes, and result fields - owner: workflow-core R126; this spec specifies only the add-ons that implement it.
- `Lint Config` (`lint.workflow.json`), the lint script call, the lint result, exit codes, and who may add a `Lint Exception` - owner: workflow-core R193-R199; this spec specifies only the add-on that implements them (R192).
- The lint and format baseline - `context-2026-12-22-1957.md`, which takes it from `.workflow/incubations/node-esm-focused-linting.md` (R192).
- ESLint and Prettier behavior that R192 relies on - their maintainers. Probed on ESLint 10.17.0, `eslint-plugin-sonarjs` 4.2.3, and Prettier 3.10.3:
  - ESLint reports a parse error and an unused disable comment without a rule name.
  - Both tools use a nested settings file in place of the root one unless they are told which file to use.
  - The ignored folder `dist/` matches only at the root in `eslint.config.mjs`, and at any depth in `.prettierignore`.
  - Prettier ignores a `prettier-ignore` comment that holds any other text, such as a reason.
- Focused lint covers only `node-esm`; `node-javascript`, `node-typescript`, and `csharp` stay as they are until the trial on `Personal.Workflow` is judged - `context-2026-12-22-1957.md`.
- Native mutation reports and logs - owner: each mutation tool. StrykerJS's JSON report gives each mutant's `replacement` and `location` (R162).
- Worker ceiling 8 and the shipped `"concurrency": "50%"` - `context-2026-12-12-2048.md` (R163).
- `node-esm` uses StrykerJS with its TAP runner until StrykerJS ships a native `node:test` runner (StrykerJS PR `#6020`, parked) - `context-2026-12-06-0922.md`.
- Locked unit suites, their folder `unit/` directly inside an `Oracle` folder, and the rule that a missing module never stops the other cases of a file - owner: workflow-core R213. Keeping mutation fix Cards away from them - owner: workflow-core R128.
- Zero runtime dependencies in `Personal.Workflow` `.mjs` modules and in every file copied to a Home Repo; `Personal.Workflow` stays usable as a normal Project Repo - `context-2026-12-06-0922.md`. Only the root `eslint.config.mjs`, a dev-only settings file, may import packages - `context-2026-12-22-1957.md`.
- `Stack:` line format - owner: `agents-md` (R44) and R38.
- `Tracked Doc` tag line (`<!-- tracked-doc: <slug>[, <slug>...] -->`), no-prose-assertion rule, and pre-landing refresh - owner: workflow-core R139-R140; CommonMark HTML comment syntax.

## Product Interfaces
- Update Script CLI: argument, output lines, and failure categories in R36, and agent pin notices in R48 and R50.
- Shipped settings file `core/claude-settings.json` and its installed form `.workflow-core/claude-settings.json`: the Claude Code settings format, owned by Anthropic (R35, R180).
- `core/` folder layout: read by the Update Script, `/addon-author`, and the `README.md` copy steps (R179).
- Launch Script CLI: `claude|copilot [args...]`, `version`, output lines, warnings, and failure categories in R38-R40 and R180.
- `AGENTS.md` stack statement: `Stack: <id>[, <id>...]` in R38, written by R44.
- `/addon-author`: the questions, files written, and failure categories in R45.
- Mutation add-on skills `/stryker-dotnet`, `/stryker-javascript`, `/stryker-typescript`, and `/stryker-node-esm`: setup and repair in R130 and R131.
- `stryker-node-esm`'s `## Fix-round guardrails` section in `SKILL.md`: read by workflow-core R156 (R166).
- `mutation.workflow.json` as written by `/stryker-node-esm` setup and repair, including the replace-or-stop question (R167).
- Mutation add-on gate scripts: run by the `/pull-work` Gate through workflow-core's `Mutation Contract` (R126-R127); their scope, exit mapping, and causes are in R130 and R131.
- `/eslint-node-esm`: setup and repair, their questions, and their stop lines in R192.
- `eslint-node-esm`'s lint script `scripts/lint-check.mjs`: run by Workflow Core and by engineers through workflow-core R193's call; covered files, rule names, exceptions, and causes in R192.
- `lint.workflow.json` as written by `/eslint-node-esm` (R192).
- `Tracked Doc` tag line in `README.md` and `language-addons/README.md` (`<!-- tracked-doc: <slug>[, <slug>...] -->`): conforms to workflow-core R139 and is read by `/pull-work`'s R140 refresh.

## Left To Planning
- Script runtime and file names for the Update Script and Launch Script, within R41's no-setup constraint.
- How only the stack's add-ons are exposed to each Harness, and the folder layout of installed files in the Home Repo.
- How installed files are recorded for mirroring and hidden from git without a committed change.
- Fingerprint algorithm behind the workflow version.
- Where the guard is registered in the Home layout, the exact copy-layout hook command, and how the guard finds the edited file's repository.
- How the Launch Script hands the installed preferences to Claude Code, and how it knows what the last Update Script run installed (R180).
- The order of commits for the move, and what happens to the `.claude/worktrees/` line in `.gitignore` (R179).
- How skills and agents resolve Workflow Core paths in both layouts.
- How installed agent files carry Copilot's list and effort alongside Claude Code's alias and effort, so each Harness reads only its own pins in the Home layout (R48, R49).
- Path of the Coordination Playbook.
- How each gate script maps its tool's report to the gate result, the survivor `id` format, and the exact `args` each setup writes (R130, R131).
- How `stryker-node-esm` runs StrykerJS from the Project Repo's `node_modules/` without importing it, and the TAP-runner configuration for `node:test` (R131).
- How the gate script gives StrykerJS the suites to run without editing `stryker.config.json`, how it runs the left-out check (in parallel or not), and what `tap.testFiles` a fresh setup writes (R131).
- Path and cases of the pilot unit suite, devDependency versions, and whether `package-lock.json` is committed (R131).
- How `/addon-author` passes the mutation role to its scaffold helper, and the scaffolded gate script's body (R45).
- How the Update Script detects package imports and matches excluded names (R132).
- Commit subjects of add-on setup and repair runs, within the Message Rules (R130).
- How the gate script finds the suites importing each mutated file (shared with R131's scope rule) and reads `replacement` (R162).
- How acceptance tests set the host CPU count seen by the gate script, and how the worker count is passed to StrykerJS (R163).
- Formatting of the rewritten `mutation.workflow.json` (one line or indented); only parsed values and key order are pinned (R167).
- How the lint script runs ESLint and Prettier from the Project Repo's `node_modules/` without importing them, how it finds comments and function borders, and how it reads content at `--at <ref>` (R192).
- How `fix` and `format` restore files after an unusable run, and how setup compares an existing `eslint.config.mjs` with the baseline (R192).
- Exact package versions within the named majors, the comments in the baseline files, and the layout of the add-on's reference text (R192).

## Assumptions
- R180: `launch claude --settings ...` is refused. Reason: Claude Code applies only the last `--settings`, so passing it on would remove every denied tool, and the session requires them in every Claude Code session. The direct command in `README.md` stays available for a session with other settings.
- R180: a missing or changed installed preferences file stops `launch claude` and is not a warning. Reason: a probe showed that one invalid value makes a headless session drop the whole file without a message.
- R180: the Project Repo's own settings add to the shipped preferences, and the shipped value wins for the same entry. Reason: this is how Claude Code 2.1.353 combined them in a probe, and it fits the session's "one list, no project exceptions".
- R180: the shipped preferences are every key except `hooks`, which includes the worktree setting. Reason: the copy-layout registration names a path that does not exist in a Home layout Project Repo, and the Launch Script already registers the guard.
- R180: the installed file is not the Home Repo's `.claude/settings.json`. Reason: that file belongs to the Developer and may be committed.
- R179/R35/R180: the source file is `core/claude-settings.json`. Reason: a `.claude/` folder inside `core/` could be loaded automatically, and the name says which Harness reads it.
- R179: the rule covers tracked files. Reason: Claude Code writes `.claude/settings.local.json` itself when the Developer saves a permission.
- R179: the list of names forbidden inside `core/`. Reason: these are the folders and files the Harnesses look for, and no source file uses one today.
- R35: a missing guard script makes Copilot CLI deny every tool call. Reason: the session removes `locked-tests.json`, whose fallback allowed the call, and the remaining behavior is Copilot CLI's own.
- R35: a copy-layout repository opened through the Launch Script may run the guard twice with the same answer. Reason: the session asks for one run per layout, and mixing both layouts is not a described workflow.
- R35/R47: the copy steps delete an older `locked-tests.json`. Reason: leaving it would run the guard twice in Copilot CLI.
- R36: a source without `core/` fails as `incomplete-source`, with no fallback to `.github/`. Reason: each source ships its own Update Script, so an older source is installed by its own script.
- R36: a malformed shipped settings file fails as `invalid-settings` before any write. Reason: it follows `invalid-agent`, and Claude Code would drop the file without a message.
- R45: a Workflow source is recognized by two files, not by a `core/` folder alone. Reason: these are the two files `/addon-author` checks today, at their new path, and many Project Repos have their own `core/`.
- R36: Workflow version is a 7-character content fingerprint, not a hand-bumped number. Reason: the Users line asks for no manual upkeep, and a zip has no git history to derive one from.
- R36: `home-is-source`, `home-is-project`, and `tracked-workflow-files` reject without changing anything. Reason: the Session rejects `Personal.Workflow` as Home Repo and copies in Project Repos, and committed files must stay unchanged.
- R36: `copy-failed` leaves an incomplete marker that blocks launches until a rerun. Reason: a half-copied Home Repo would mix versions silently.
- R38: several stack IDs load every matching add-on. Reason: polyglot repos stay usable; the R39 pattern already prefers starting over refusing.
- R38: launching in the Home Repo itself starts Workflow Core with no warning. Reason: the Home Repo's `AGENTS.md` holds only Project Pointers by design, so the warning would be noise.
- R38: Harness arguments pass through, and the Harness exit code is returned. Reason: relay often needs Harness resume options.
- R38: the Copilot trust note prints on every `copilot` launch. Reason: the Session rules out trust detection, so a fixed note is the only way to surface it.
- R38/R39/R40: output and warning wording as written above. Reason: deferred to spec; the wording names the folder, stack, or skill to act on.
- R35: shell-command writes stay unguarded. Reason: this preserves the existing guard's scope; the Gate is the backstop.
- R41: the short command is named `wf`. Reason: short and unused by either Harness.
- R44: the skill is named `agents-md`, stacks are proposed from manifests, and it commits only `AGENTS.md`. Reason: workflow stages start from a clean tree.
- R44: it refuses to run in the Home Repo. Reason: the Home Repo's `AGENTS.md` holds only Project Pointers.
- R45: the skill is named `addon-author`; an existing stack folder stops it; non-code stacks may skip roles if at least one remains. Reason: deferred depth for non-code stacks; extending an existing add-on is not in scope.
- R45: a scaffolded mutation gate script exits `1` with a named scaffold cause until implemented. Reason: a tool-specific report cannot be parsed generically, and an `exit 0` placeholder would be the silent skip the Developer rules out; `exit 1` is contract-valid and hands off to the add-on skill.
- R45: invalid-ID and no-role questions repeat until a valid answer or the Developer stops. Reason: the Developer controls the loop, and stopping writes nothing.
- R130: Run Completeness signals and their 10% limits carry over from the retired `protocol.md` as `exit 1` causes, except "zero files in scope", which becomes `exit 0` with `files: []` (workflow-core R126), and "scope much smaller than the changed files", which is dropped. Reason: calibrated from the existing protocol; the scope signal had no number and conflicts with R131's unit-covered scope.
- R130: `exit 2` is any `survived` or `no-coverage` mutant, ignoring the tool's score threshold. Reason: workflow-core R126 defines `exit 2` by survivors; measure-only and `break` policies retire with `protocol.md`.
- R130: each `Mutation stack` line names exactly its own stack folder ID (today's lines list aliases such as `javascript, node`). Reason: workflow-core R17 compares it with the `Stack:` line, and R126 resolves under `language-addons/<stack-id>/`.
- R130: add-on setup and repair end with their changes committed. Reason: `/pull-work` needs a clean tree to rerun the Gate after the hand-off.
- R131: the add-on is named `stryker-node-esm`. Reason: `/addon-author` names folders `<tool>-<id>`; the stack ID is fixed by the session.
- R131: a unit suite that fails with no mutant active is left out, and the run goes on. Reason: StrykerJS stops on one failing suite, and this step runs before the full suite, so a locked unit test that is a `Known Failure`, waits for a later Card of a sibling `Product`, or was broken by the Phase would stop `/pull-work` with a hand-off that cannot repair it. The full suite still reports the failure (workflow-core R170, R201).
- R131: a file that only left-out suites import is not mutated, and the log names it. Reason: with no working suite, each of its mutants would count as a survivor and fill the one fix round.
- R131: a dynamic `import()` with one plain quoted specifier counts as a direct import in every unit suite. Reason: workflow-core R213 lets no missing module stop the other cases of a locked file, which a static import cannot do; without this rule, modules tested only there would never be mutated.
- R131: unit suites are found by the folder `unit` below a folder `tests`, not by reading a `Plan` or `tap.testFiles`. Reason: it matches workflow-core R213's folders, the add-on stays independent of `Plan`s, and existing configurations would otherwise report false survivors.
- R131: the left-out check waits 60 seconds per suite. Reason: all 38 suites in `tests/unit/` together take 1 second, so only a hanging suite reaches it.
- R131: locked unit tests count only for `stryker-node-esm`; the other three Stryker add-ons and `/addon-author` scaffolds are unchanged. Reason: the session names only the `node-esm` stack.
- R131: only `.mjs` files imported directly by a unit suite are mutated. Reason: the session gates "unit-covered" files and parks legacy unit backfill; mutating uncovered files would force that backfill.
- R131: pilot module `core/tools/workflow-check/src/glossary-model.mjs`. Reason: 62 lines, 5 exports, no file or process I/O, used by three `workflow-check` rules that every stage runs.
- R131: only the test harness is `not applicable` for `node-esm`. Reason: `node:test` needs no setup.
- R131/R44: `agents-md` still proposes `node-javascript` for a lone `package.json`, so `Personal.Workflow`'s `Stack: node-esm` is written directly and kept by R44's agreement rule. Reason: R44 is not amended by this session.
- R132: excluded names apply at any depth of the install set, and so does `tests/`: `core/tools/*/tests/` is not installed. Reason: the Update Script already skips every `tests/` folder, and the locked suites check it.
- R132: a package import rejects the whole run instead of skipping the file. Reason: matches `invalid-agent`'s validate-before-write rule; a skipped file would break the add-on silently.
- R132: excluded files are skipped without a notice. Reason: they are dev-only by design, and a notice would print on every run.
- R46: the database Phase completes before the consuming API Phase starts. Reason: needs-first ordering was the Session's root-cause fix.
- R50: the shipped default is `sonnet` at `medium`. Reason: it is the median of the six shipped agents' pins (three use Sonnet, four use `medium`).
- R48: unknown-family Claude entries are skipped with a notice rather than failing the run. Reason: the Session rejects refusing an install over a pin and prefers a named notice.
- R36/R48: an unparsable agent file fails the whole run as `invalid-agent`. Reason: such a file loads in neither Harness, and R36 already validates the source before any write.
- R48: `xhigh` and `max` pass through, and `none`/`minimal` map to `low`. Reason: these are the nearest supported Claude Code levels; Workflow Core itself uses only `low`, `medium`, `high`.
- R48/R50: notice wording as written above. Reason: deferred to spec; each line names the agent, the value used, and the cause to fix.
- R48: Workflow Core skills never request a per-dispatch model or effort, and Developer-set Claude Code environment overrides win without a warning. Reason: a dispatch-time model silently defeats the pin; environment overrides are a deliberate Developer choice.
- R48: `README.md` states the effort limitation for models without effort support. Reason: the Session's accepted risk says it is reported as a limitation, and `README.md` already documents Harness caveats (R47).
- R47: `language-addons/README.md` also carries the `home-repo-workflow` `Tracked Doc` tag line alongside `README.md`, and locked prose assertions leave via `test-fix` Cards (`Scope: assertion`). Reason: `context-2026-12-08-1611.md` lists `language-addons/README.md` among the locked prose docs, tagging it keeps it refreshed by R140, and `test-fix` Cards match `workflow-core` R100.
- R162: `diff` is StrykerJS's `replacement` verbatim - workflow-core R126 defines `diff` as the code that replaces the original, and any trimming would break `Waiver` matching (workflow-core R159).
- R162: `unitSuites` lists direct importers only, by R131's import rule, on every result - the same rule already decides scope, and fix Cards' `Files` and `Done when` come from it (workflow-core R128, R150); this amends R131's former whole-glob `unitSuites`.
- R162: `unitSuites` does not list left-out suites - a mutation fix Card runs every listed suite in its `Done when` (workflow-core R128), and a suite that already fails would fail each such Card.
- R162: a missing or empty `replacement` is an add-on `exit 1` with a named cause, not a contract breach - the repair skill then gets a cause it can act on.
- R163: `host` is the logical CPU count; percentages round down with a floor of 1; an absent key counts as `"50%"` - matches the shipped default, and on this 32-CPU machine gives the session's 8.
- R163: the effective worker count is the log's first line - the gate result's fields belong to workflow-core R126, and the log is already named in `log`.
- R163/R131: the concurrency line stays first when left-out suites keep StrykerJS from starting - `concurrency` is checked before the left-out check, so the count is known, and a reader finds each line in the same place in every log.
- R163: an invalid `concurrency` stops with `exit 1` before StrykerJS starts - StrykerJS would reject it anyway, and a named cause routes to repair.
- R166: the section ends at the next `#` or `##` heading, and any sub-heading inside it fails - every non-blank line must be a bullet, per the session.
- R167: other keys are kept unjudged, including unknown keys - the session rejects keeping only `waiverCap` because later Developer-owned keys would need another amend; validity stays with workflow-core R126.
- R167: a kept-key cause makes repair stop with the file byte-identical - only the Developer edits `waiverCap` (workflow-core R160), and R130 already ends an unfixable repair this way.
- R167: a non-object file is shown and replaced only on the Developer's answer; no answer counts as `keep it and stop` (Developer answer, Q1).
- R167: applies only to `stryker-node-esm` - the session parks the other three Stryker add-ons, and `/addon-author` scaffolds are not named.
- R51: changes reach sessions started after the run, not running ones. Reason: Claude Code loads `--add-dir` agents only at session start.
- R192: a comment that sets a rule, `global`, and `exported` count as whole-file `Lint Exception`s. Reason: each loosens a rule for the whole file, and an unlisted way to do that would let an engineer pass by silencing a rule.
- R192: a `/* eslint <rule>: ... */` comment counts even when it is stricter. Reason: the script then needs no judgment, and project-wide rules belong in `eslint.config.mjs`.
- R192: the reason for `prettier-ignore` stands in a `// format:` comment directly above it. Reason: a probe showed that Prettier ignores the comment when it holds more text.
- R192: a whole-file date is written as `until <YYYY-MM-DD>:` at the start of the reason. Reason: workflow-core R197 needs a date in the comment, and this is close to the Card's `file until <YYYY-MM-DD>`.
- R192: root settings only. Reason: a probe showed that a nested settings file silently replaces the root rules, and the incubation forbids nested ones.
- R192: a missing `.prettierrc.json` is an unusable setup, not plain Prettier. Reason: in a repository with its own style, a silent default would reformat whole files.
- R192: repair restores a missing settings file from its last commit. Reason: plain Prettier in place of a repository's own style would reformat whole files.
- R192: a run that ends with exit `1` restores every file. Reason: workflow-core R194 expects the files to equal HEAD after such a run.
- R192: setup keeps an existing `.prettierrc.json` and `.editorconfig` but asks about `eslint.config.mjs`. Reason: format style is taste, while different rules change what the check catches.
- R192: setup stops at another ESLint or Prettier settings file and does not delete it. Reason: editors may prefer that file over the baseline, and only the Developer can decide to drop it.
- R192: setup overwrites an older `lint.workflow.json` without a question. Reason: the format has no Developer-owned keys, unlike `waiverCap` (R167).
- R192: setup adds no `lint` or `format` script to `package.json`. Reason: such scripts check the whole repository, which the session rejects, and the incubation's baseline lists none.
- R192: setup stops when `Stack:` does not list `node-esm`. Reason: workflow-core R193 would reject the finished setup for that cause.
- R192: setup and repair stop when a file that they must change has uncommitted changes. Reason: a commit would take in the Developer's unfinished work, and no commit would break the one-commit rule; the setup script already prints this line.
- R192: an untracked file counts as uncommitted, with the same stop line. Reason: git holds no copy of it, so a change could not be undone, and a commit would add a file that the Developer has not chosen to track.
- R192: only a file that must change stops the run, not every dirty tree. Reason: unrelated work is never touched, so a clean-tree rule would stop runs for no gain.
- R131/R192: `Personal.Workflow`'s style is in `.prettierrc.json`, and adoption reformats no existing `.mjs` file. Reason: the session puts a one-time reformat out of scope.
- R132: the excluded settings names include `.eslintrc*`, `prettier.config.*`, and `.editorconfig`. Reason: they are the other names of the same settings, and an `.editorconfig` in the Home Repo would steer the Developer's own files.
- R45: `/addon-author` keeps scaffolding code-style add-ons with a Gate suite line and no lint script. Reason: the session limits focused lint to `node-esm` and does not amend R45.
