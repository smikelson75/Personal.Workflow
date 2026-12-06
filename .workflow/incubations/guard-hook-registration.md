# Incubation - Locked-Tests Guard Hook Registration Across Harnesses

Status: graduated
Started: 2026-12-06
Updated: 2026-12-06

## Spark
- Claude Code shows a `hook_non_blocking_error` popup on many tool calls. The locked-tests guard is registered in `.claude/settings.json` with a relative path (`node .github/hooks/scripts/guard-locked-tests.mjs`). After any `cd`, Node cannot find the script. Evidence: `docs/research/claude-guard-locked-tests-hook-failures.md`.
- Goal: understand what happens, what it costs, and how to fix it so it holds as more Harnesses are added.

## Current Mental Model
- **Rule from the Developer:** in a Home-layout session, every workflow part runs only from the Home Repo. Personal.Workflow's `.github/` and `.claude/` are source that gets shipped. They are not live config. The Harness must not get confused about which copy to run.
- The bug happens because Harnesses auto-load the source repo's shipped hook files as live config. The Launch Script's own plugin hook uses an absolute path and never failed.
- No Harness switch can turn off repo hooks cleanly (probes 1 and 2 below). So the fix for Personal.Workflow is **where the shipped hook files live**.
- Copy layout stays in scope. It needs a path anchor that survives a `cd` in every Harness.

```text
 Personal.Workflow (source)                       Home Repo (runtime)
 ┌─────────────────────────────┐                  ┌──────────────────────────┐
 │ shipped copy-layout files   │  install/sync    │ .workflow-core/hooks/    │
 │ moved OUT of auto-load path │ ───────────────▶ │   guard-locked-tests.mjs │
 │  (A1: no Harness loads them)│                  └────────────┬─────────────┘
 └─────────────────────────────┘                               │ absolute path
                                                  Launch Script builds a session plugin
                         ┌─────────────────────────────────────┼──────────────────┐
                         ▼                                     ▼                  ▼
                   Claude Code                          Copilot CLI        future Harness
                   (--plugin-dir) ok                    (--plugin-dir) ok  (own package,
                                                                            probe deny format)

 Copy-layout Project Repo (A2)
   one .claude/settings.json, read by BOTH Harnesses (observed)
   command = node -e one-liner (CLAUDE_PROJECT_DIR || '.')
   drop .github/hooks/locked-tests.json  -> no double run in Copilot
   drop "|| '{}'" fallback               -> keeps Copilot fail-closed
```

### Evidence ledger (all observed on Windows, Claude Code 2.1.337, Copilot CLI 1.0.121, in throwaway probe repos)

| # | Observation | Probe |
| --- | --- | --- |
| 1 | Claude: the relative hook path fails after `cd`. The `${CLAUDE_PROJECT_DIR}` placeholder and the plugin's absolute path both survive. Hooks run under Git Bash. | C1 + Conversation Log |
| 2 | Claude: `--setting-sources user` skips repo hooks and keeps plugin hooks and plugin skills. It **also drops CLAUDE.md, project skills, project agents and `--add-dir` (Home Repo) skills**. | C2, probe 2 |
| 3 | Claude: after `EnterWorktree`, hooks run in the worktree root, but `CLAUDE_PROJECT_DIR` stays on the main checkout. | C3 |
| 4 | Claude: does not read AGENTS.md (side finding). | probe 2 |
| 5 | Copilot: repo hooks run in the repo root. A shell `cd` does not carry over. Plugin hooks run in the plugin folder. Sets `CLAUDE_PROJECT_DIR` and `COPILOT_PROJECT_DIR`. | P1-P3 |
| 6 | Copilot: reads `.claude/settings.json` hooks as well as `.github/hooks/*.json`. A trusted copy-layout repo plus the Launch plugin runs the guard **three times** per call. | P2, P3 |
| 7 | Copilot: the `${CLAUDE_PROJECT_DIR}` placeholder errors, and a failing preToolUse hook **denies every tool call**. | P2 vs P3 |
| 8 | The `node -e` one-liner (reads the env var, falls back to `.`) survives `cd` in both Harnesses. Both Harnesses honour the guard's two-format deny output through it. | C4, P4, C5, P5 |
| 9 | One-liner with the env var unset, from a subfolder: fails. | local spawn probe |
| 10 | The Copilot `\|\| '{}'` and `if ($LASTEXITCODE...) { '{}' }` fallbacks turn a missing script into **allow** (fail-open). | local pwsh/bash probe |
| 11 | Copilot `disabledHooks` is written only to the user `settings.json`. `disableAllHooks` also disables plugin hooks. | CLI help + `cli-main.js` |
| 12 | Personal.Workflow `.claude/settings.json` holds only the guard hook. The two guard copies are byte-identical today, but nothing keeps them in sync. | file read, hash |

## What Fits vs. What Clashes

| Dimension | Initial idea (research doc) | Our take after probing |
| --- | --- | --- |
| Root cause | Relative path + shifting cwd | True, but the deeper cause is Harnesses auto-loading the source repo's shipped files in a Home session |
| Claude fix | `$CLAUDE_PROJECT_DIR` or `node -e` one-liner | Placeholder **rejected**: it breaks Copilot (#7). One-liner works in both (#8). |
| Turning off repo hooks | Not considered | No Harness switch works (#2, #11). Move the files instead. |
| Tool matcher | Optional speed-up | **Rejected for now.** Accept one Node start per call. Avoids an edit-tool list that drifts in every Harness. |
| Duplicate run | Two guards in Personal.Workflow | Up to three in Copilot (#6). Fixed by A1 + A2b. |

## Tensions & Tradeoffs
- **Simplest 80/20 baseline:** A1 + A2 fix everything seen today. Moving all Workflow Core source out of auto-load paths (~1,900 references in 249 files, mostly locked tests and historical plans) was rejected as too heavy for this defect.
- A1 and A2 change the shipped file layout, so locked tests R35-15..R35-18 (`tests/home-repo-workflow/p01-s02.test.mjs`) and README copy steps will change. That is a spec change, not a Fixture Repair.
- With the placeholder or one-liner, worktrees load the guard from the main checkout (#3). That is fine unless a worktree branch changes the guard itself.
- **Harness expansion (docs only, not probed):** Codex, Gemini and Kiro have blocking pre-tool hooks, but each has its own config path, deny shape (Gemini needs top-level `decision`; Kiro documents only exit 2) and project-dir variable (only Gemini documents a `CLAUDE_PROJECT_DIR` alias). The Launch Script's absolute path carries over to new Harnesses. Copy layout needs a probe per Harness.
- **Assumptions to verify:** that moving Personal.Workflow's shipped hook files off auto-load paths fully removes the repo registrations in both Harnesses. This is inferred from #2/#6/#11, not probed. macOS/Linux are out of scope by Developer decision.

## Sources
- [Claude Code hooks reference](https://code.claude.com/docs/en/hooks) — hooks run in the agent's cwd, `CLAUDE_PROJECT_DIR` placeholder, worktree behaviour. Confirmed by probes C1-C3.
- [Copilot CLI hooks reference](https://docs.github.com/en/copilot/reference/hooks-reference) — `cwd` is relative to the repo root. The installed CLI's `copilot help hooks|config|environment` added `COPILOT_PROJECT_DIR`, `.claude/settings.json` reading, and fail-deny on errored hooks.
- [Codex hooks](https://developers.openai.com/codex/hooks), [Gemini CLI hooks](https://raw.githubusercontent.com/google-gemini/gemini-cli/main/docs/hooks/reference.md), [Kiro hooks](https://kiro.dev/docs/hooks/types.md) — future Harness hook models (docs only).
- `docs/research/claude-guard-locked-tests-hook-failures.md` — original failure timeline from the Claude Conversation Log.

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** the locked-tests guard must run exactly once, from the right copy, in every Harness. In Home-layout sessions that is the Home Repo copy through the Launch Script plugin. In copy layout it is the repo copy, anchored so it survives a `cd`.
- **Keep:**
  - A1: Personal.Workflow keeps its shipped copy-layout hook files where no Harness auto-loads them.
  - A2: copy layout registers the guard once, in `.claude/settings.json` (read by both Harnesses), with a command that reads `CLAUDE_PROJECT_DIR` as an env var and falls back to the cwd. The `node -e` one-liner is proven.
  - A2b: remove `.github/hooks/locked-tests.json` and its fail-open fallback.
  - The shared guard script and its two-format output stay as they are.
- **Reject:** the `${CLAUDE_PROJECT_DIR}` placeholder; `--setting-sources`; Copilot `disabledHooks`/`disableAllHooks`; a tool matcher (for now); moving all Workflow Core source.
- **Questions for brain-storm:**
  - Where the shipped copy-layout files live in Personal.Workflow, and how install/sync and README copy steps change.
  - How R35 is rewritten (R35-15..18 pin the current path and file).
  - Whether to add a Harness-onboarding checklist (session package, anchor, deny-format probe), or defer it until a third Harness is chosen.
- **Separate thread, not this item:** skills and agents load from Personal.Workflow `.github/` instead of the Home Repo during dogfooding.
- Handoff: `/brain-storm from .workflow/incubations/guard-hook-registration.md`
