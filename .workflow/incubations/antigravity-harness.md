# Incubation - Antigravity CLI as a Supported Harness

Status: incubating
Started: 2026-12-23
Updated: 2026-12-23

## Spark
- While working in `Personal.Workflow`, we manually ported `Workflow Core` from `core/` into a local `.agents/` folder adapted for Google Antigravity CLI (`agy`), rather than running through the `Home Repo` and `Launch Script`.
- We want to capture what had to change in that manual port, what was observed vs. still unverified, and where to find the Conversation for later research when evaluating Antigravity CLI as a first-class supported `Harness` alongside Claude Code and Copilot CLI.

## Current Mental Model
- Today `Personal.Workflow` supports two `Harness`es (`Claude Code` and `Copilot CLI`) through the `Update Script` (`scripts/update-home.mjs`), the `Launch Script` (`home/launch.mjs`), and `Skill Review`'s `Conversation Log` readers.
- Getting `Workflow Core` working inside Antigravity CLI required five categories of translation from `core/`:
  1. **Discovery root & agent file naming:** Antigravity discovers workspace customizations under `.agents/` (also accepts `.agent/`, `_agents/`, `_agent/`), with custom agents at `.agents/agents/<name>.md` rather than `.agent.md`, and skills at `.agents/skills/<name>/SKILL.md`.
  2. **Agent frontmatter (models, efforts, tools, invocation mode):**
     - `core/agents/*.agent.md` lists prioritized Copilot/Claude/Gemini display names plus `reasoning-effort:`.
     - Antigravity agents take a single `model:` (either a tier alias such as `flash_lite` / `flash` / `pro` / `inherit` with optional `effort:`, or a named model with effort baked in such as `"Gemini Helium (Medium)"` / `"Gemini Neon (High)"`), boolean `subagent:` / `mainAgent:` flags instead of `user-invocable:`, and Antigravity's native tool names (`read_file`, `edit_file`, `write_file`, `run_command`, `manage_task`, `invoke_subagent`, `manage_subagents`, `send_message`, `update_steps`, `ask_question`).
     - In this port, `Gemini 4 Hydrogen` entries in `core/agents/` were mapped to **Gemini Helium** (`"Gemini Helium (Medium)"`) per Developer preference.
  3. **Runtime paths in skill & agent prose:** `core/skills/**/*.md` and `core/agents/*.agent.md` assume either `$WORKFLOW_HOME` (Home layout) or `.github/` (copy layout). Without `WORKFLOW_HOME` or `.github/`, runtime commands (`node .github/skills/...`, `node .github/tools/...`, `.github/user-interaction.md`, `.github/agents/*.agent.md`) had to point at `.agents/...` (while keeping literal `.github/copilot-instructions.md` checks and `fix-cause` source-editing rules intact), and `skill-review/SKILL.md`'s pick-prompt rule added `ask_question`.
  4. **Locked-tests hook contract:** Antigravity registers lifecycle hooks in `.agents/hooks.json` (not `claude-settings.json` or `.github/hooks/locked-tests.json`). Its `PreToolUse` stdin payload uses `toolCall.name` and `toolCall.args` (with capitalized `Path` for `edit_file` / `write_file`), and its stdout is parsed strictly with protojson expecting `{"decision":"deny","reason":"..."}` rather than Claude/Copilot's `permissionDecision` / `hookSpecificOutput` wrapper.
  5. **Keeping the tree clean:** Adding `.agents/` to `.git/info/exclude` (via `git rev-parse --git-path info/exclude`) kept `git status --porcelain` clean across worktrees without dirtying `.gitignore`.

```text
core/ (Workflow Core source)
  |-- agents/*.agent.md  --[rename .md, Gemini model/effort, native tools, subagent/mainAgent]--> .agents/agents/*.md
  |-- skills/**          --[rewrite runtime .github/ paths -> .agents/; ask_question note]------> .agents/skills/**
  |-- tools/**           --[copy]---------------------------------------------------------------> .agents/tools/**
  |-- user-interaction   --[copy]---------------------------------------------------------------> .agents/user-interaction.md
  |-- hooks/scripts/     --[support toolCall.name/args.Path + protojson {decision,reason}]------> .agents/hooks/scripts/
  +-- (claude-settings)  --[replace with Antigravity PreToolUse matcher edit_file|write_file]---> .agents/hooks.json
```

### What Was Done in the Manual Port (2026-12-23)
- **Workspace:** `C:\Projects\Personal.Workflow\.worktrees\coding-and-planning-issues` (branch `workflow/workflow-issues`, at commit `c7e3ddc`).
- **Synced items:** all 14 skills (including `queue` and the P44-P47 `pull-work` focused-lint / old-lint scripts), all 3 tools (`skill-review`, `workflow-check`, `workflow-core`), `user-interaction.md`, `hooks/scripts/guard-locked-tests.mjs`, new `.agents/hooks.json`, and all 11 agents + updated `.agents/agents/README.md`.
- **Agent model/effort/tool mapping used:**
  - `repo-scout`: `flash_lite` (`effort: low`), `mainAgent: false`, `[read_file, run_command, manage_task]`
  - `junior-engineer`: `flash` (`effort: medium`), `mainAgent: true`, `[read_file, edit_file, write_file, run_command, manage_task]`
  - `senior-engineer`, `test-author`, `test-reviewer`, `code-review`: `"Gemini Helium (Medium)"`, `mainAgent`: `true` only on `senior-engineer`, tools matched to read-only vs. edit needs
  - `card-reviewer`, `mutation-reviewer`: `"Gemini Neon (Medium)"`, `mainAgent: false`, read-only (`card-reviewer` has `[read_file]` only)
  - `planner`, `skill-reviewer`, `phase-lead`: `"Gemini Neon (High)"`, `mainAgent`: `true` only on `planner`, `planner` adds `[invoke_subagent, manage_subagents, send_message, update_steps, ask_question]`, `skill-reviewer` has `[read_file, edit_file, write_file]`
- **Observed verifications:**
  - `agy models` (run 2026-12-23) returned both model IDs and display names (e.g., `gemini-helium-medium` / `Gemini Helium (Medium)`, `gemini-4-neon-high` / `Gemini Neon (High)`, plus `gemini-4-hydrogen-*`, `gemini-4-carbon-*`, and Claude models).
  - Running `.agents/hooks/scripts/guard-locked-tests.mjs` directly against simulated Antigravity `PreToolUse` JSON on stdin returned `{}` for `README.md` and `{"decision":"deny","reason":"..."}` for `.workflow/mutation-waivers.json` (both exit 0).
  - Smoke-tested `.agents/skills/queue/scripts/queue.mjs status`, `.agents/skills/pull-work/scripts/focused-lint.mjs remind`, and `.agents/tools/workflow-check/bin/workflow-check.mjs` (all exit 0).
  - Earlier sibling worktrees (`feature-implementation` and `formalize-workfiles`) had older Dec 19-20 `.agents/` copies (with `.agents/` in `.gitignore` and an unadapted `hooks/locked-tests.json`), left untouched.

### Research Pointers (Where to Find the Conversation)
- **Conversation ID:** `2e36d0d3-873a-4a63-aaa2-b8a43ef7e8ed`
- **Local Antigravity CLI transcripts (verified on disk 2026-12-23):**
  - Compact log: `C:\Users\smmik\.gemini\antigravity-cli\brain\2e36d0d3-873a-4a63-aaa2-b8a43ef7e8ed\.system_generated\logs\transcript.jsonl`
  - Full log: `C:\Users\smmik\.gemini\antigravity-cli\brain\2e36d0d3-873a-4a63-aaa2-b8a43ef7e8ed\.system_generated\logs\transcript_full.jsonl`
  - Chunked logs directory: `C:\Users\smmik\.gemini\antigravity-cli\brain\2e36d0d3-873a-4a63-aaa2-b8a43ef7e8ed\.system_generated\logs\chunks`
- **Built-in Antigravity CLI docs read during the Conversation:**
  - `C:\Users\smmik\.gemini\antigravity-cli\builtin\skills\agy-customizations\SKILL.md`
  - `C:\Users\smmik\.gemini\antigravity-cli\builtin\skills\agy-customizations\docs\skills.md`
  - `C:\Users\smmik\.gemini\antigravity-cli\builtin\skills\agy-customizations\docs\hooks.md`
  - `C:\Users\smmik\.gemini\antigravity-cli\builtin\skills\antigravity_guide\references\cli.md`
  - `C:\Users\smmik\.gemini\antigravity-cli\builtin\skills\migrate-agent-settings\SKILL.md`
  - `C:\Users\smmik\.gemini\antigravity-cli\builtin\skills\conversations\SKILL.md`

## What Fits vs. What Clashes

| Dimension | Antigravity CLI (`agy`) | Current `Personal.Workflow` Context & Take |
| --- | --- | --- |
| Workspace attachment | `agy --add-dir` exists (observed in `agy --help`), plus `--settings`, `--model`, `--effort`, `--agent`, `--sandbox`. | Fits the `Home Repo` + `Launch Script` pattern in principle, though whether `--add-dir` loads skills, agents, and `hooks.json` from a `Home Repo` is not yet verified. |
| Agent definitions | Single `model:` string, `subagent`/`mainAgent` booleans, Antigravity native tool allowlist, `.md` filenames under `.agents/agents/`. | Clashes with `core/agents/*.agent.md` (Copilot `model` list, `reasoning-effort`, Claude/Copilot tool names), similar to how `Update Script` already emits a Claude Code form alongside the Copilot form (ADR 0003). |
| Locked-tests hook | `.agents/hooks.json` with `PreToolUse` matcher, `toolCall.name`/`toolCall.args.Path` stdin, strict protojson `{decision, reason}` stdout. | Partial clash: `guard-locked-tests.mjs` can support both payload shapes in one script, or Antigravity needs its own hook registration file alongside Claude/Copilot. |
| Runtime paths in skills | Reads `.agents/skills/` directly when copied per repo, or (unverified) via `--add-dir` + `WORKFLOW_HOME`. | In the `Home Repo` layout, `Core paths:` already redirects `.github/...` via `$WORKFLOW_HOME`; copy layout without `.github/` required rewriting `.github/` to `.agents/`. |
| `Conversation Log` & `Skill Review` | Stores per-conversation logs at `~/.gemini/antigravity-cli/brain/<id>/.system_generated/logs/transcript.jsonl` (and `transcript_full.jsonl`). | Clashes with `Skill Review`'s current log readers, which only know Copilot CLI `events.jsonl` and Claude Code project `.jsonl` schemas. |
| `Language Add-on` loading | Unknown whether `agy` has a `--plugin-dir` equivalent or relies on `--add-dir` per add-on folder. | Needs checking before designing `Launch Script` support for stack-scoped add-ons. |

## Tensions & Tradeoffs
- **Third agent form in `Home Repo` vs. copy-only:** Adding a third rendered agent/hook form in `Update Script` keeps `Project Repo`s clean (zero copied `.agents/` folders to drift across worktrees), but adds another translation surface to maintain whenever `core/agents/` or tool names evolve.
- **Model pinning in Antigravity CLI (unverified runtime behavior):** When running standalone `agy agents` in our trusted workspace, only agents with static tier aliases (`flash`, `flash_lite`, `pro`) appeared in the output; agents pinned to `"Gemini Helium (Medium)"` or `gemini-helium-medium` were omitted. `cli.log` logged `Auth mode is unspecified, skipping fetchAvailableModels and returning empty response` during that standalone command—an inference is that offline `agy agents` skips catalog-backed model names while an authenticated interactive session resolves them, **but this has not been verified live** by invoking one of those subagents in an authenticated session.
- **User-facing hooks fail open:** Per Antigravity's `hooks.md`, workspace `PreToolUse` hooks fail open on malformed output or non-zero exit (unlike Claude/Copilot's fail-closed behavior), so strict protojson compliance matters and the `Gate` lock check remains the hard backstop.
- **Simplest 80/20 baseline:** Support `agy` via `Home Repo` + `Launch Script` (using `--add-dir` if it loads `.agents/` from the `Home Repo`) plus dual-format `guard-locked-tests.mjs`, deferring `Skill Review` `Conversation Log` ingestion for Antigravity to a later step.
- **Assumptions to verify:**
  - Whether an authenticated `agy` session actually invokes subagents pinned to display names (`"Gemini Helium (Medium)"`) vs. model IDs (`gemini-helium-medium`) vs. tier aliases (`flash`, `pro`) + `effort:`.
  - Whether `agy --add-dir <home>` discovers `.agents/skills/`, `.agents/agents/`, and `.agents/hooks.json` from the added directory (and whether a second `--add-dir` loads one stack's `Language Add-on` cleanly without needing `--plugin-dir`).
  - Whether Antigravity's `PreToolUse` hook fires live on `edit_file` / `write_file` from both the main session and spawned subagents, and blocks edits to locked `Oracle` files.
  - Whether `planner`'s tool list (`invoke_subagent`, `manage_subagents`, `send_message`, `update_steps`, `ask_question`) matches Antigravity's exact custom-agent tool allowlist names at runtime (web docs warn unrecognized tool names can hang a subagent).
  - Whether `Gemini` models follow turn-discipline rules in `/brain-storm` and `/incubate` under Antigravity CLI (previous notes in `core/skills/brain-storm/README.md` and `incubate/README.md` flagged turn-discipline issues on `gemini-4-neon`).

## Sources
- Built-in Antigravity CLI docs (`agy-customizations/SKILL.md`, `docs/skills.md`, `docs/hooks.md`, `antigravity_guide/references/cli.md`, `migrate-agent-settings/SKILL.md`, `conversations/SKILL.md`) — local authoritative reference for `.agents/` discovery, `hooks.json` protojson contract, and CLI flags.
- [Antigravity CLI & Features docs](https://antigravity.google/docs/cli/reference.md) — referenced via search for custom agent frontmatter (`mainAgent`, `subagent`, `model`, `effort`, `tools`) and `/agents`, `/model`, `/effort` CLI behavior.

## Open Threads
- How does `agy --add-dir` behave with a `Home Repo` and stack-scoped `Language Add-on`s, and does `Launch Script` need `agy`-specific settings handling (e.g., sandbox or permissions)?
- Should `core/agents/*.agent.md` keep `Gemini 4 Hydrogen` or switch to `Gemini Helium`, or should an Antigravity renderer map families/aliases the way `Update Script` maps Claude families today?
- What is the exact schema of `transcript.jsonl` / `transcript_full.jsonl` (including subagent logs and token usage fields) if `Skill Review` adds Antigravity as a third `Conversation Log` source?
- Does `guard-locked-tests.mjs` in `core/` itself become multi-harness (handling both Antigravity `toolCall` and Claude/Copilot `toolName`/`tool_name` payloads) so one script serves all three `Harness`es?

## Pick Up Here
- Run two live probes inside an authenticated Antigravity CLI session before designing anything:
  1. Invoke one `Gemini Helium (Medium)` subagent (e.g., `code-review` or `test-reviewer`) and one `Gemini Neon` subagent to verify whether `model:` expects display names (`"Gemini Helium (Medium)"`), model IDs (`gemini-helium-medium`), or tier aliases + `effort:`, and confirm `hooks.json` blocks a test edit to a locked file.
  2. Test `agy --add-dir <home>` from a `Project Repo` without a local `.agents/` folder to see whether skills, agents, and `hooks.json` load from the `Home Repo` and from a second `--add-dir` `Language Add-on` folder.
