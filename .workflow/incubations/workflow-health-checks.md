# Incubation - Workflow Health Checks and Ritual Wrappers

Status: incubating
Started: 2026-12-30
Updated: 2026-12-30

## Spark
- Spun out of `.workflow/incubations/workflow-context-simplification.md` on 2026-12-30 so Slot 1 (`workflow-context-simplification`) stays a pure prose/test/hook subtraction pass with zero new workflow scripts, while all non-metrics health tooling, additive ritual wrappers, and noisy Bash output filtering land cleanly together in **Queue Slot 4** (after Slot 2's shared `core/` helpers and Slot 3's `git-backed-archival-and-retrieval`).
- Reinforced on 2026-12-30 by Claude Code `/doctor` (`/usage`, 50 sessions Dec 27–30): **208 Bash tool outputs reached >= 12k tokens** (`11%` flagged usage — *"Filtering test and log output would help most"*), directly matching Slot 4's focus on compact script output and wrapping the verbose Card Dispatch/Verify chain.
- Goal: keep what Slot 1 cleans up from silently decaying again — using non-blocking, zero-everyday-token live structural checks and an on-demand cross-CLI `/health` screen, plus thin additive wrappers and output filtering for the heaviest `/pull-work` commands (built on Slot 2's `safe-git`/`paths`/`text` helpers).

## Current Mental Model
- **Part 1 — Continuous Non-Blocking Structural Health Checks (`/health`, zero everyday token cost):**
  - Runs on demand via one zero-dep Node script (same pattern as `/queue`), printing a compact ~80-column plain-ASCII view across Claude Code, Copilot CLI, and Antigravity (upgradable later if parked `.workflow/incubations/git-native-phase-metrics.md` adds `Phase-Metrics:` trailers and a 3-tier CLI renderer).
  - **Three deterministic live decay layers (zero storage needed):**
    1. **Dead Code & Test-Only Zombies:** Deterministic ESM entry-point reachability *excluding tests as callers* — flags dead scripts/exports and functions reachable only from tests (target `0`; expands file/export list only when `>0`).
    2. **Contract & Legacy Drift:** Schema/config cross-checks (e.g., agent tools vs. `claude-settings.json`, `PHASE-FORMAT` vs. parsers) plus `.workflow/language.md` `## Retired` and legacy term scans (target `0`; expands `file:line` hits only when `>0`).
    3. **Context Weight & Git-Derived Structural Gauges:** Live KB gauges on `SKILL.md`s (`<=15–20 KB` soft cap) and living specs, plus basic `main`-history replay signals that need no extra trailers (rework ratio from archived `phase-NN.md` via Slot 3's shared Git-lookup path).
  - **Fourth layer (manual/periodic, not a script):** Occasional human/LLM semantic audit for old-model rules.
- **Part 2 — Heavy-Ritual Wrappers & Large Bash Output Filtering (No Rewrite of Existing Scripts):**
  - Add thin additive wrappers — built directly on Slot 2's `safe-git`/`paths`/`text` helpers so they do not re-trigger `P49`/`HRW P20` Git-config or quoting Review findings — for:
    1. The 8-step Card Dispatch/Verify chain.
    2. The 450-word `Audit-*` review-round trailer commit.
  - **Filter noisy passing test/log output (`208` Bash hits >= 12k tokens in 50 sessions):** Collapse passing TAP/test/log floods into compact counts + full failure diagnostics (using self-describing `Action:` / `Commit:` / `Stop:` lines) once a quick transcript scan confirms which exact commands (`Done when` TAP runs, `gate-suites`, `mutation-run`, or `git diff`) account for the bulk of the 208 spikes.

```text
  [Slot 4: workflow-health-checks — Built on Slot 2 Helpers + Slot 3 Git Lookup]

   Live 0-token structural scans             2 thin wrappers + Bash output filtering
    - ESM dead-code & test-only zombies       - 8-step Card Dispatch/Verify chain
    - Contract & ## Retired legacy drift      - Audit-* review-round trailer commit
    - SKILL.md / spec KB gauges               - Quiet summary+failures filter for
    - Basic main-history replay (Slot 3)        >=12k-token Bash test/log dumps (208 hits)
                   |
                   v
     [On-Demand Cross-CLI /health Screen]
      Compact ~80-col plain ASCII, non-blocking OK/WARN/OVER
      (silent/compact when clean; file:line hits only when >0)
      (Cleanly extensible later by parked git-native-phase-metrics.md)
```

### Confirmed Queue Placement (Agreed 2026-12-30)
- **Slot 1:** `workflow-context-simplification` (Part A cleanup only — graduated)
- **Slot 2:** `pull-work-defect-reduction` (Wave 1: 4 shared `core/` helpers, locked-test sweep, `Late Fix` cap)
- **Slot 3:** `git-backed-archival-and-retrieval` (graduated; shared Git-lookup path)
- **Slot 4:** **`workflow-health-checks` (this note)**
- **Slot 5–8:** `antigravity-harness` -> `cross-model-review-and-decisions` -> `multi-spec-alignment-and-slicing` -> `parallel-feature-delivery`
- **Parked / Off-Queue:** `git-native-phase-metrics` (`land.mjs` `Phase-Metrics:` trailers + 3-tier CLI renderer)

## What Fits vs. What Clashes

| Dimension | Heavy / Coupled Approach (Clashes) | Our Context & Take (Fits) |
| --- | --- | --- |
| **Enforcement style** | Blocking dead-code or KB-budget `Gate`s on every `Card` or `Phase` (adds ceremony & alert fatigue) | **Non-blocking, on-demand `/health` command** — zero everyday tokens, compact when clean, actionable `file:line` list when tripped. |
| **Script modernization** | Rewrite all 93 existing `core/skills/` scripts into new wrappers | **Wrap only the two heaviest rituals** (Dispatch/Verify chain and `Audit-*` commit); leave working scripts alone. |
| **Large Bash outputs (`208` hits >= 12k tokens)** | Stream thousands of passing `ok N - ...` TAP lines straight into agent context (accelerating compaction) | **Filter passing noise deterministically** (print compact counts + full failure details) in the top offending command/wrapper once verified from logs, while preserving full TAP where parsers (`trace.mjs`/`gate-suites.mjs`) require it. |
| **Execution metrics (`Gate` time, Review drops)** | Block Slot 4 on unchallenged `land.mjs` trailers and 3-tier ANSI/Unicode UI | **Decoupled:** live structural scans + basic Git replay ship cleanly in Slot 4; `Phase-Metrics:` trailers & 3-tier CLI rendering remain parked in `git-native-phase-metrics.md` until challenged. |
| **`Project Repo` generality** | Hardcode `Personal.Workflow`-only checks as required everywhere | **Layered:** living-spec weight, basic rework replay, and quiet test-output filtering work on any `Project Repo`; `SKILL.md` weight & contract checks apply when `core/` exists; dead-code reachability starts with `node-esm` (`Language Add-on`s later). |

## Tensions & Tradeoffs
- **Alert fatigue vs. early visibility:** Non-blocking signals only stay useful if they stay compact when clean and surface *newly introduced* drift or threshold crossings rather than dumping legacy debt on every run.
- **Dead-code reachability false positives:** Dynamic `import()`, CLI entry points invoked via skill markdown (`node .github/skills/...`), and test-only helpers require a clean entry-point discovery rule so the scanner doesn't cry wolf.
- **Main-session wrapper vs. subagent `Done when` output:** Filtering inside the main-session Card Dispatch/Verify wrapper cuts main-session bloat, *but* if the bulk of the 208 >=12k-token Bash hits happen inside `junior-engineer` / `senior-engineer` / `test-author` running `Done when` directly, filtering needs to sit at a quiet runner layer (without breaking locked `done-when.mjs` `--test-reporter=tap` contracts or `trace.mjs` TAP parsing).
- **Are the 2 ritual wrappers still needed after Slot 1?** Once Slot 1 compresses `pull-work/SKILL.md` from `63.3 KB -> ~10–15 KB`, verify during Slots 2–3 whether step-skipping or `Audit-*` quoting misses (`P52 S08`) still happen before building both wrappers.
- **Simplest 80/20 baseline:** Ship the zero-dep read-only `/health` script covering the 3 live structural checks (context-weight gauges, contract/`## Retired` drift, and ESM dead-code reachability) plus targeted output filtering for whichever 1–2 commands actually drive the 208 >=12k-token Bash spikes — and include the 2 ritual wrappers only if Slots 2–3 still show Dispatch/Audit step errors after Slot 1's compression.
- **Assumptions to verify:**
  - **Top culprits behind the 208 >=12k-token Bash outputs:** Inspect the Dec 27–30 Claude `Conversation Log`s to list the exact commands producing >=12k-token returns (`Done when` TAP, `gate-suites`, `mutation-run`, `git diff`, etc.) before choosing wrapper vs. test-runner filtering.
  - **ESM reachability false-positive rate:** Verify a zero-dep ESM import/CLI reachability walker on `Personal.Workflow` (discovering CLI entry points from `core/skills/`, `core/tools/`, `core/hooks/`, `scripts/`, and `home/` while excluding `tests/` as callers).
  - **Need for the 2 ritual wrappers post-Slot 1:** Confirm after Slot 1 compresses `pull-work/SKILL.md`.
  - **Threshold caps:** Confirm soft caps (`<=15–20 KB` skills, rework ratio target) after Slots 1–3 land.

## Sources
- Spun out from `.workflow/incubations/workflow-context-simplification.md` (Part B & Part A's 2 optional ritual wrappers).
- Live `/doctor` + `/usage` run in Claude Code (2026-12-30, 50-session window Dec 27–30): flagged `11%` large Bash output — `208` Bash results reached `12k` tokens (*"Filtering test and log output would help most"*).
- Companion incubations:
  - `.workflow/incubations/pull-work-defect-reduction.md` (Slot 2 — supplies `safe-git`/`paths`/`text`/`exec-chunk` helpers)
  - `.workflow/incubations/git-backed-archival-and-retrieval.md` (Slot 3 — supplies shared Git-lookup path for archived `phase-NN.md`)
  - `.workflow/incubations/git-native-phase-metrics.md` (Parked — future `Phase-Metrics:` trailers & 3-tier CLI renderer upgrade path)
- Local reference pattern: `core/skills/queue/scripts/queue.mjs` & `queue-history-core.mjs`, `core/skills/pull-work/scripts/{done-when,gate-suites}.mjs`, `.workflow/language.md` (`## Retired`), `core/claude-settings.json`, `core/agents/*.agent.md`.

## Open Threads
- **Which exact Bash commands drove the 208 >=12k-token outputs?** Measure from Dec 27–30 logs before deciding whether filtering lives in the Dispatch wrapper, a quiet test-runner helper, or both.
- **ESM entry-point discovery rules:** Confirm how the dead-code reachability walker discovers CLI entry points cleanly without hardcoding a fragile manifest.
- **Confirm need for the 2 ritual wrappers:** Re-check after Slot 1 compresses `pull-work/SKILL.md` whether both wrappers still earn their keep.
- **Default screen scope across `Project Repo`s:** Confirm which `/health` lines show on every `Project Repo` vs. `Personal.Workflow` only.

## Pick Up Here
- After Slots 1–3 land, run two quick probes before graduating: **(1)** scan the Dec 27–30 Claude logs to identify the exact commands behind the 208 >=12k-token Bash outputs, and **(2)** prototype the zero-dep ESM reachability check against `Personal.Workflow` while checking whether the 2 `/pull-work` ritual wrappers are still needed after Slot 1's compression.
