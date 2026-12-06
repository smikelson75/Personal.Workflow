# Research: Claude Code `guard-locked-tests.mjs` Hook Failures (`MODULE_NOT_FOUND`)

**Date:** 2026-12-06
**Status:** Investigation complete; ready for defect planning/fix in a follow-up session.
**Related plan / requirement:** `home-repo-workflow` — `R35` ([home-repo-workflow-spec.md](../../.workflow/specs/home-repo-workflow-spec.md)), implemented in [phase-01.md](../../.workflow/plans/home-repo-workflow/phase-01.md) (S02).

---

## Summary & Root Cause

[.claude/settings.json](../../.claude/settings.json) registers the locked-tests `PreToolUse` hook using a **relative path**:

```json
{
  "hooks": {
    "PreToolUse": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node .github/hooks/scripts/guard-locked-tests.mjs",
            "timeout": 10
          }
        ]
      }
    ]
  }
}
```

Claude Code executes hook commands in the **session's current working directory (`cwd`)**, not the repository root. Because `cd` commands inside Claude Code's Bash tool persist across subsequent tool calls, any time Claude `cd`s into a subdirectory (or into another directory such as `$WORKFLOW_HOME/...`), every subsequent tool call launches `node .github/hooks/scripts/guard-locked-tests.mjs` from that shifted `cwd`.

Node fails to resolve the script before `guard-locked-tests.mjs` even starts (`MODULE_NOT_FOUND`, exit code `1`), so:
1. The script's internal `try { ... } catch { allow(); }` fallback never executes.
2. Claude Code logs a `hook_non_blocking_error` on every single tool call until a later `cd` returns `cwd` to a repo root containing `.github/hooks/scripts/guard-locked-tests.mjs`.
3. In a **copy-layout** repo (without the Home plugin), the locked-test guard silently **fails open** for the entire duration that `cwd` is outside the repo root.

---

## Evidence from the Active Session

### Session Metadata

- **Session ID:** `952a0e14-eb0e-4c86-bdb0-c3eb25c6b781`
- **Session name:** `q-speed-gate-timing` (`status: "busy"` during inspection, PID `33880`)
- **Claude Code version:** `2.1.337` (Windows 11 Pro, `win32`, Node.js `v25.9.0`)
- **Initial `cwd`:** `C:\Projects\Personal.Workflow` (later entered worktree `C:\Projects\Personal.Workflow\.claude\worktrees\workflow-check-q-speed`)
- **Additional working directory (Home Repo):** `C:\Projects\workflow-home`
- **Local session metadata file:** `C:\Users\smmik\.claude\sessions\33880.json`
- **Local conversation transcript:** `C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow--claude-worktrees-workflow-check-q-speed\952a0e14-eb0e-4c86-bdb0-c3eb25c6b781.jsonl`

### Failure Timeline (8 failures across 2 bursts in lines 1–390)

| Burst | Trigger (`cd` command) | Shifted `cwd` | Failing `PreToolUse` transcript lines | Tool calls affected | Recovery (`cd` back to root) |
| --- | --- | --- | --- | --- | --- |
| **1** | Line 101: `cd $WORKFLOW_HOME/.claude/skills/work-planner/references && ...` | `C:\Projects\workflow-home\.claude\skills\work-planner\references` | Lines **121**, **138** | `Bash` (×2) | Line 137: `cd /c/Projects/Personal.Workflow && ...` |
| **2** | Line 246: `cd .workflow/plans/workflow-check && python - ...` | `C:\Projects\Personal.Workflow\.claude\worktrees\workflow-check-q-speed\.workflow\plans\workflow-check` | Lines **273**, **280**, **294**, **297**, **300**, **324** | `Read` (×1), `Edit` (×4), `Bash` (×1) | Line 322: `cd /c/Projects/Personal.Workflow/.claude/worktrees/workflow-check-q-speed && git add ...` |

### Verbatim Error Excerpt (Transcript Line 273)

```json
{
  "type": "hook_non_blocking_error",
  "hookName": "PreToolUse:Read",
  "toolUseID": "toolu_01Qh4J93RgeuUbTz5hZdeYVN",
  "hookEvent": "PreToolUse",
  "stderr": "Failed with non-blocking status code: node:internal/modules/cjs/loader:1478\r\n  throw err;\r\n  ^\r\n\r\nError: Cannot find module 'C:\\Projects\\Personal.Workflow\\.claude\\worktrees\\workflow-check-q-speed\\.workflow\\plans\\workflow-check\\.github\\hooks\\scripts\\guard-locked-tests.mjs'\r\n    at Module._resolveFilename (node:internal/modules/cjs/loader:1475:15)\r\n...\r\n  code: 'MODULE_NOT_FOUND',\r\n  requireStack: []\r\n}\r\n\r\nNode.js v25.9.0",
  "stdout": "",
  "exitCode": 1,
  "command": "node .github/hooks/scripts/guard-locked-tests.mjs",
  "durationMs": 401
}
```

### Contrast with the Home-Layout Plugin Hook (Transcript Line 274 — immediately following line 273)

```json
{
  "type": "hook_success",
  "hookName": "PreToolUse:Read",
  "toolUseID": "toolu_01Qh4J93RgeuUbTz5hZdeYVN",
  "hookEvent": "PreToolUse",
  "content": "",
  "stdout": "{}",
  "stderr": "",
  "exitCode": 0,
  "command": "node \"C:/Projects/workflow-home/.workflow-core/hooks/scripts/guard-locked-tests.mjs\"",
  "durationMs": 460
}
```

Every single time the relative-path hook from `.claude/settings.json` failed (lines 121, 138, 273, 280, 294, 297, 300, 324), the paired absolute-path hook from `home/launch.mjs`'s session plugin (lines 122, 139, 274, 281, 295, 298, 301, 325) succeeded.

---

## Secondary Findings from the Same Transcript

1. **Duplicate guard execution when running `launch claude` inside `Personal.Workflow`:**
   - Because `Personal.Workflow` ships `.claude/settings.json` for copy-layout repos **and** `home/launch.mjs` generates a `--plugin-dir` hook pointing to `$WORKFLOW_HOME/.workflow-core/hooks/scripts/guard-locked-tests.mjs`, **two** copies of `guard-locked-tests.mjs` execute on every tool call when working inside `Personal.Workflow` via `launch claude`.
   - In normal Project Repos (Home layout only, no repo `.claude/settings.json`), only the absolute-path plugin hook runs, so those repos do **not** hit this `MODULE_NOT_FOUND` bug. Copy-layout repos **do** hit it (and fail open when it happens).

2. **No `matcher` on `PreToolUse` amplifies latency and error noise:**
   - Neither [.claude/settings.json](../../.claude/settings.json) nor [home/launch.mjs](../../home/launch.mjs) sets a tool `matcher` on `PreToolUse` (a deliberate choice recorded in [phase-01.md](../../.workflow/plans/home-repo-workflow/phase-01.md) S02 so every tool reaches the guard's internal `EDIT_TOOL` regex `/edit|create|write|patch|replace|insert/i`).
   - As a result, **both** Node processes spawn on *every* tool call (`Bash`, `Read`, `EnterWorktree`, `Write`, `Edit`, etc.), costing ~380–700 ms per invocation on Windows and producing repeated `MODULE_NOT_FOUND` errors even on `Read` and `Bash` calls while `cwd` is in a subdirectory.

3. **Unrelated worktree note seen in the same transcript (for context only):**
   - Lines 182, 360, and 366 also show Claude Code's built-in worktree guard refusing compound `Bash` commands that mention `git` or `.github`. That is a Claude Code worktree policy message, separate from `guard-locked-tests.mjs`.

---

## Supporting Documents & Code References

### Repository Files

| File | Why it matters |
| --- | --- |
| [.claude/settings.json](../../.claude/settings.json) | Defines `"command": "node .github/hooks/scripts/guard-locked-tests.mjs"` (line 8) with no `matcher`. Source of the failing relative path. |
| [.github/hooks/scripts/guard-locked-tests.mjs](../../.github/hooks/scripts/guard-locked-tests.mjs) | The guard script itself. Already resolves repo root per target file via `repoRootOf(abs)` (`git rev-parse --show-toplevel`), independent of `cwd` — the failure happens before Node ever loads it. |
| [.github/hooks/locked-tests.json](../../.github/hooks/locked-tests.json) | Copilot CLI hook config (`"cwd": "."`, `bash`/`powershell` fallbacks). Check whether Copilot CLI resolves `"cwd": "."` relative to repo root or shifting shell `cwd`. |
| [home/launch.mjs](../../home/launch.mjs) | Lines 166–172 build the Home-layout session plugin's `hooks/hooks.json` with an **absolute** path (`node "${guard}"`), which is why the plugin copy never failed. |
| [.workflow/specs/home-repo-workflow-spec.md](../../.workflow/specs/home-repo-workflow-spec.md) | Owning spec: `R35` (copy-layout guard in both Harnesses) and `R38` (Home-layout guard via Launch Script). |
| [.workflow/plans/home-repo-workflow/phase-01.md](../../.workflow/plans/home-repo-workflow/phase-01.md) | S02 (lines 64–86) pins the exact `.claude/settings.json` content and explains why no `matcher` and no shell-specific syntax were chosen. |
| [tests/home-repo-workflow/p01-s02.test.mjs](../../tests/home-repo-workflow/p01-s02.test.mjs) | Locked acceptance tests `R35-15` to `R35-18`. **Important constraint:** `R35-15` asserts `hook.command.includes('.github/hooks/scripts/guard-locked-tests.mjs')`, and `R35-17` executes `spawnSync(hook.command, { cwd: root, shell: true, ... })` **without** setting `CLAUDE_PROJECT_DIR` in `env`. |
| [docs/phase-gate/03-locked-tests.md](../phase-gate/03-locked-tests.md) | Human-readable overview of the locked-tests guard and fail-open design. |

### Local Machine Session Logs (outside repo)

- **Active session metadata (PID 33880):** `C:\Users\smmik\.claude\sessions\33880.json`
- **Active session transcript (contains all 8 failures):** `C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow--claude-worktrees-workflow-check-q-speed\952a0e14-eb0e-4c86-bdb0-c3eb25c6b781.jsonl`
- **Global Claude settings (confirmed no global hook override):** `C:\Users\smmik\.claude\settings.json`

---

## Fix Considerations for the Next Session

1. **Anchoring the hook command to the project root across shells:**
   - Claude Code sets `CLAUDE_PROJECT_DIR` to the project root when running hooks.
   - **Windows / cross-shell caveat:** Bare `"$CLAUDE_PROJECT_DIR/..."` works in Git Bash / POSIX shells, but fails in PowerShell (`$CLAUDE_PROJECT_DIR` is empty unless `$env:CLAUDE_PROJECT_DIR` is used) and in `cmd.exe` (which Node's `spawnSync(..., { shell: true })` uses on Windows in [p01-s02.test.mjs](../../tests/home-repo-workflow/p01-s02.test.mjs#L65-L70), where `CLAUDE_PROJECT_DIR` is also unset).
   - A shell-agnostic Node one-liner avoids shell-variable syntax differences altogether and stays compatible with `R35-15` (contains `.github/hooks/scripts/guard-locked-tests.mjs`) and `R35-17` (falls back to `process.cwd()` when `CLAUDE_PROJECT_DIR` is unset), for example:
     ```text
     node -e "import(require('node:url').pathToFileURL(require('node:path').join(process.env.CLAUDE_PROJECT_DIR||'.','.github/hooks/scripts/guard-locked-tests.mjs')))"
     ```
     *(Verify `stdin` / `readFileSync(0)` behavior under dynamic `import()` and exit-code propagation in both `cmd.exe`, PowerShell, and Git Bash on Windows, plus a real `claude -p` probe after `cd` into a subdirectory, and a worktree probe to check what `CLAUDE_PROJECT_DIR` points to after `EnterWorktree`.)*

2. **Test coverage to add (`home-repo-workflow` defect / new scenario):**
   - Run the `.claude/settings.json` hook command with `cwd` set to a **nested subdirectory** (e.g., `.workflow/plans/workflow-check`) and `CLAUDE_PROJECT_DIR` set to the repo root, confirming it still denies edits to a locked file instead of exiting `1` with `MODULE_NOT_FOUND`.
   - Also check `EnterWorktree`: verify whether Claude Code updates `CLAUDE_PROJECT_DIR` to the worktree root or keeps the original repo root, and confirm the guard still loads and consults the worktree's own `.workflow/plans/` via `repoRootOf(abs)`.

3. **Optional follow-up improvements (separate decisions):**
   - **Tool `matcher`:** Decide whether to scope `PreToolUse` in `.claude/settings.json` and `home/launch.mjs` to edit tools (e.g. `Edit|Write|NotebookEdit|MultiEdit` or regex matching `EDIT_TOOL`) to eliminate ~400–700 ms Node startup overhead on every `Read`/`Bash`/`Grep`/`Glob` call.
   - **Duplicate hook in `Personal.Workflow`:** When running `launch claude` in `Personal.Workflow`, both `.claude/settings.json` and the `workflow-stack` plugin register the guard; harmless once both succeed, but doubles hook latency on every tool call in this repo.
