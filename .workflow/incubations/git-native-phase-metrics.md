# Incubation - Git-Native Phase Metrics and CLI Reporting

Status: incubating
Started: 2026-12-30
Updated: 2026-12-30

## Spark
- Spun out of `.workflow/incubations/pull-work-defect-reduction.md` and `.workflow/incubations/workflow-context-simplification.md` on 2026-12-30, and explicitly taken **off the active `/queue` schedule (parked)** until the Developer is ready to challenge the storage and reporting model.
- Observed problem: `Personal.Workflow` already computes rich per-`Phase` execution telemetry (`Audit-*` Review trailers, `Gate` wall time, mutation scores, Card rework counts), yet [land.mjs](../../../core/skills/pull-work/scripts/land.mjs) discards `Audit-*` trailers on `git merge --squash` + `git branch -D` while `.git/workflow-core/gate/<slug>-<PNN>/state.json` stays untracked and machine-local. Meanwhile, terminal reports stay stuck at plain ASCII even though modern Windows terminals support far richer CLI-native visuals without leaving the terminal.
- Goal: explore a **zero-dependency, Git-native capture and storage model** (zero append-only `.workflow/` files, zero everyday LLM tokens) paired with a **3-tier progressive CLI renderer** (rich in Windows Terminal / VS Code, clean Unicode in AI Harness chats, plain ASCII in legacy `cmd.exe` / CI) that can upgrade Slot 4's `/health` screen, `/queue`, and `Landing Audit`. *(Marked tentative — not yet challenged by the Developer.)*

## Current Mental Model

### 1. Two-Level Git-Native Storage & Capture *(Tentative — Not Yet Challenged)*

Consistent with `.workflow/incubations/git-backed-archival-and-retrieval.md` (Slot 3, which rejects a committed append-only index file in `.workflow/` to avoid diff bloat and merge conflicts), keep both fast graph rollups and full drill-down detail inside Git itself:

```text
  [Working Branch — right before Branch Landing]
   phase-NN.md + main..HEAD Audit-* trailers + .git/workflow-core/gate/.../state.json
                                      |
                                      v   (captured deterministically by land.mjs, 0 LLM tokens)
  +-------------------------------------------------------------------------------+
  | COMMIT 1 (M) ON main:  feat(<slug>): land PNN                                 |
  |                                                                               |
  |  A. FAST ROLLUP FOR GRAPHS (compact Git trailer on Commit M):                 |
  |     Phase-Metrics: product=workflow-core phase=P56 bld=5 rev=4 late=0 clm=1   |
  |       mut=1 rds=1 drop=0 follow=0 cc_faults=12 gate_s=228                     |
  |     --> Graph script runs ONE `git log` over main (~30ms for 100+ Phases).    |
  |     --> Zero files in .workflow/, zero merge conflicts, travels with git.     |
  |                                                                               |
  |  B. FULL DETAIL FOR DRILL-DOWNS (already in Commit M's tree):                 |
  |     `git show M:.workflow/plans/<slug>/phase-NN.md`                           |
  |     --> Holds every Card's title, Restores, Files, Tier, Decisions, Verdict,  |
  |         even after Commit 2 deletes phase-NN.md from the working tree.        |
  +-------------------------------------------------------------------------------+
                                      |
                                      +--> Pre-trailer history (P01-P56): backfill by
                                      |    parsing phase-NN.md at historical commits M.
                                      |
                                      +--> Optional external enrichment only:
                                           local Harness logs for model/token/compaction
                                           attribution (never required for core graphs).
```

- **What exists today vs. what currently vanishes (verified 2026-12-30):**
  - `phase-NN.md`: holds `build`, `Review fix`, `Late Fix`, `Claim fix`, `mutation`, `fixture`, `regression`, and `Card Check` counts -> preserved in Commit 1 `M` even after Slot 3 (`git-backed-archival`) deletes it in Commit 2.
  - `Audit-Review:`, `Audit-Dropped:`, `Audit-Sibling:`, `Audit-Follow-Up:` trailers (`core/skills/pull-work/scripts/landing-audit.mjs` lines 38–62) -> **currently lost** when `land.mjs` (`lines 302–307`) squash-merges with a 1-line subject and runs `git branch -D`.
  - `.git/workflow-core/gate/<slug>-<PNN>/state.json` (`core/skills/pull-work/scripts/phase-record.mjs` lines 22–39) -> **currently local & ephemeral** (`Gate` wall time, suite split, mutation results).
  - Live structural checks (dead code, contract drift, context weight) -> already owned separately by **Slot 4** (`.workflow/incubations/workflow-health-checks.md`).
  - Per-model / token / compaction attribution -> lives outside Git in Harness `Conversation Log`s (`~/.claude/projects`, Copilot `events.jsonl`, Antigravity); Harnesses do not expose subagent model IDs to child scripts.

### 2. Three-Tier Progressive CLI Report Renderer (Zero-Dep Node 22+) *(Tentative)*

Reports run in **three** distinct terminal contexts in `Personal.Workflow` — direct shell, captured inside an AI Harness, and legacy `cmd.exe` / pipes:

| Tier | Visual Capabilities | Auto-Detection Rule *(Zero-Dep Node)* | Primary Context |
| --- | --- | --- | --- |
| **Tier 3: Rich TTY** | Unicode frames/blocks/sparklines + Node 22 `util.styleText()` ANSI colors/dim/bold + OSC 8 clickable `file://` links + width clamping (`stdout.columns`) | `stdout.isTTY` AND modern terminal (`WT_SESSION` / `TERM_PROGRAM=vscode` / `ConEmuANSI` / POSIX UTF-8) AND `stdout.getColorDepth() >= 4` AND `!NO_COLOR` | Direct CLI commands (`pwf health`, `queue`) in Windows Terminal / VS Code |
| **Tier 2: Clean Unicode** | Rounded/crisp frames (`╭─╮`), smooth block bars (`█▓░`), 8-level sparklines (`▁▂▃▄▅▆▇█`), glyphs (`● ✓ ▲ ✗`) — **zero ANSI/OSC escapes** | `!stdout.isTTY` (captured by Claude Code / Copilot CLI / Antigravity) OR `NO_COLOR` set, while modern UTF-8 env (`WT_SESSION` / `vscode` / POSIX UTF-8) is present | Verbatim reports inside `/health`, `/queue`, `Landing Audit`, and agent chat replies |
| **Tier 1: Plain ASCII** | 7-bit ASCII only (`+-|`, `=#-.`, `OK`/`WARN`/`OVER`) — **zero Unicode, zero ANSI** | Legacy `conhost.exe` / `cmd.exe` (no modern marker), `TERM=dumb`, `LANG=C`, CI, or explicit `--ascii` / `NO_UNICODE` flag | Classic `cmd.exe`, log files, CI, golden-string unit tests |

```text
  TIER 2 PREVIEW (Clean Unicode — Agent Chat / NO_COLOR; Tier 3 adds ANSI color + OSC 8 links)
  ╭─ Workflow Health ─────────────────────────────── main @ 0ef1975 ─╮
  │ Rework Ratio   ███████████░░░░░  42%  (cap 30%)   ▲ WARN        │
  │ Defect Trend   ▁▁▁▁▃▃▃▄▇▆▆▆      0.75 / build     ▲ OVER        │
  │ Review Rounds  ●●○○  1.4 avg     fix:24  drop:29  ● OK          │
  │ Gate Wall Time ██████░░░░░░░░░░  3m 48s (cap 5m)  ● OK          │
  │ Dead / Drift   ✓ 0 dead exports  ✓ 0 contract drift             │
  ╰──────────────────────────────────────────────────────────────────╯
```

### 3. Schedule Status (Parked / Off-Queue)
- Explicitly kept **off the active `/queue` schedule** (Slots 1–8 run without blocking on this note).
- When eventually pulled in, plugs cleanly into Slot 3's settled `land.mjs` Commit 1 (`M`) / Commit 2 archival contract and upgrades Slot 4's plain-ASCII `/health` screen (plus `/queue` and `Landing Audit`).

## What Fits vs. What Clashes

| Dimension | Alternative Approach (Clashes) | Our Context & Current Leaning (Fits) |
| --- | --- | --- |
| **Where metrics live** | Append-only `.workflow/metrics.json` or CSV committed on every `Phase` (diff bloat, merge conflicts, clashes with `git-backed-archival`) | **Compact `Phase-Metrics:` Git trailer on Commit 1 `M`** + existing `phase-NN.md` tree snapshot at Commit `M` for drill-down. Zero extra files, zero everyday token cost. |
| **Report UI surface** | HTML/CSS/JS web dashboard, full-screen interactive TUI framework, or Windows Terminal Sixel bitmaps (breaks copy-paste, fails in agent chat & `conhost.exe`, adds deps) | **Zero-dep 3-tier progressive terminal renderer** staying 100% inside the CLI (Rich TTY -> Clean Unicode -> Plain ASCII) with explicit `--format=rich|unicode|ascii` override. |
| **ANSI inside AI Harnesses** | Emit raw ANSI escape codes unconditionally (leaks `[32m` garbage inside fenced Markdown blocks and wastes LLM tokens) | **Auto-strip ANSI/OSC whenever `!stdout.isTTY`**, while keeping clean Unicode frames/sparklines when UTF-8 markers (`WT_SESSION` / `vscode` / POSIX UTF-8) are present. |
| **Model & token telemetry** | Force model IDs / token counts into Git commits (unavailable to child scripts; pollutes repo history with Harness-local data) | **Keep repo-factual metrics in Git trailers;** read local Harness `Conversation Log`s optionally on demand for model/token breakdowns. |

## Tensions & Tradeoffs
- **Unchallenged assumptions (explicitly parked before challenge):** The Developer noted *"I don't consider this final. I just am not willing to challenge it yet."* Stress-test the trailer schema, multi-`Product` landing behavior, and whether the 3-tier CLI renderer belongs here or as a tiny shared helper before scheduling.
- **Multi-`Product` landings:** One `Working Branch` can land multiple `Product`s or multiple `Phase`s in a single squash commit `M` (e.g., `feat: land home-repo-workflow P14-P15, workflow-core P32`), so `Phase-Metrics:` needs one trailer line per landed `(product, phase)` pair rather than assuming 1:1 with a commit.
- **Incomplete `state.json` on resumed/cross-machine sessions:** `.git/workflow-core/gate/<slug>-<PNN>/state.json` is machine-local; if missing or stale at `Branch Landing`, `land.mjs` must omit `gate_s` / record `na` rather than blocking landing or inventing numbers.
- **Simplest 80/20 baseline:**
  - Ship just **(1)** deterministic `Phase-Metrics:` trailer stamping in `land.mjs` (one line per landed `Phase`, zero blocking errors if `state.json` is absent) + **(2)** one shared zero-dep 3-tier terminal renderer helper upgrading Slot 4's `/health` screen (plus `/queue` & `Landing Audit`) with pre-trailer `phase-NN.md` backfill. Defer local Harness log joins (tokens/compactions/models) until proven needed.
- **Assumptions to verify:**
  - **Live `WT_SESSION` / `TERM_PROGRAM` inheritance probe:** Verify whether Claude Code, Copilot CLI, and Antigravity preserve `WT_SESSION` / `TERM_PROGRAM=vscode` inside spawned Node subprocesses on Windows (otherwise Tier 2 needs a secondary signal or opt-in flag).
  - **Windows Terminal OSC 8 & `util.styleText()` behavior on Node 22+:** Verify live rendering in Windows Terminal, VS Code integrated terminal, and classic `conhost.exe` (`cmd.exe` under CP437) so Tier 1 ASCII fallback triggers cleanly with zero mojibake.
  - **`land.mjs` timing with `git-backed-archival-and-retrieval`:** Confirm Commit 1 `M` trailers work seamlessly with Commit 2 `phase-NN.md` deletion and `git log --format=... main` performance across 100+ commits.
  - **Trailer size & commit-hook safety:** Verify `Phase-Metrics:` trailer formatting passes `conventional-commit` / commitlint hooks cleanly across `Project Repo`s.

## Sources
- **Local repo code & sibling incubations (verified 2026-12-30):**
  - `core/skills/pull-work/scripts/land.mjs` (lines 302–307: `git merge --squash`, 1-line subject, `git branch -D`)
  - `core/skills/pull-work/scripts/landing-audit.mjs` (lines 38–62: `Audit-Review:`, `Audit-Dropped:`, `Audit-Sibling:`, `Audit-Follow-Up:` trailer parser)
  - `core/skills/pull-work/scripts/phase-record.mjs` (lines 22–39: `.git/workflow-core/gate/<slug>-<PNN>/state.json`)
  - `.workflow/incubations/workflow-health-checks.md` (Slot 4 — plain-ASCII `/health` screen & structural scans that this note later enriches)
  - `.workflow/incubations/git-backed-archival-and-retrieval.md` (Slot 3 — graduated; Commit 1 `M` archival & Commit 2 deletion contract; rejection of append-only index files)
  - `.workflow/incubations/pull-work-defect-reduction.md` (Slot 2) & `.workflow/incubations/workflow-context-simplification.md` (Slot 1)
- **External terminal & Node.js references (researched 2026-12-30):**
  - [Node.js `tty.WriteStream.getColorDepth()`](https://nodejs.org/api/tty.html) — built-in zero-dep color bit-depth detection (`1`/`4`/`8`/`24`), honoring `WT_SESSION`, `NO_COLOR`, and `FORCE_COLOR`.
  - [Node.js `util.styleText()`](https://nodejs.org/api/util.html) — Node 22 built-in zero-dep ANSI text styling honoring `isTTY`, `NO_COLOR`, `NODE_DISABLE_COLORS`, and `FORCE_COLOR`.
  - [NO_COLOR standard](https://no-color.org/) — universal opt-out convention for ANSI color output.
  - Microsoft Learn (*Console Virtual Terminal Sequences*) & Windows Terminal release notes — 24-bit TrueColor, OSC 8 clickable hyperlinks (since v1.4), Sixel inline graphics (since v1.22), and legacy `conhost.exe` `ENABLE_VIRTUAL_TERMINAL_PROCESSING` / OEM CP437 vs. `chcp 65001` UTF-8 behavior.
  - `sindresorhus/is-unicode-supported` heuristic — checking `WT_SESSION`, `TERM_PROGRAM === 'vscode'`, and `ConEmuANSI` on `win32` to decide Unicode vs. plain ASCII fallback safely.

## Open Threads
- **Challenge the Git-native storage model:** Stress-test whether Commit-`M` trailers + `phase-NN.md` tree snapshots are sufficient, or if any multi-`Product` / cross-machine / hook edge case breaks the model.
- **Shared renderer adoption:** Decide whether the 3-tier CLI renderer upgrades `/health` only, or also `/queue` and `Landing Audit`.
- **Exact `Phase-Metrics:` fields:** Confirm the minimal stable field list needed to graph defect rate, rework ratio, review rounds/drops, and `Gate` wall time without bloating commit bodies.

## Pick Up Here
- When ready to pull this off the shelf, challenge the tentative Git-native `Phase-Metrics:` trailer model against multi-`Product` landings and commit hooks, and run a live probe on `WT_SESSION` inheritance inside Claude Code / Copilot CLI / Antigravity subprocesses plus Tier 1–3 rendering in Windows Terminal vs. `cmd.exe`.
