# Incubation - Orchestrator & Mid-Tier Coder Split

Status: graduated
Started: 2026-11-29
Updated: 2026-11-29

## Spark
- Explore adding a new coder agent to take heavy coding work off the main orchestrator during `/pull-work`, so both the orchestrator and the coder stay within a sharper **~100K–130K** effective context zone (well below the 150K–200K Maximum Effective Context Window / MECW degradation range).
- Understand why `work-planner` and `pull-work` currently route Cards to `main` instead of `coder`, and verify against real Conversations where context actually grows fastest.

## Current Mental Model
- **Why `main` is chosen today (verified in `.github/skills/work-planner/SKILL.md`, `.github/skills/pull-work/SKILL.md`, `.github/agents/coder.agent.md`, and `.github/agents/README.md`):**
  1. `coder` is intentionally pinned to cheap/local-tier models (`Claude Haiku 5.5`, `GPT-6 Luna`, `Gemini 3.8 Flash`), so only pinned, pattern-following Cards go to `delegate`.
  2. `work-planner` models delegation strictly through a **total-token / cold-start** lens rather than an **MECW (effective-context)** lens, keeping `main` Cards inline in the orchestrator.
- **What real sessions showed (verified in local `assistant_usage_events` for `skill-review` P01–P06 and live Claude Code log `413900ba-b0dd-4429-8cbb-0426650fdb82.jsonl` for `skill-review` P09):**
  - Main sessions start at ~41K–51K tokens before doing any work; subagents start at ~8K–9K.
  - When `/work-planner` and `/pull-work` ran separately (`skill-review` P01–P06), `/work-planner` peaked at **108K–157K** and `/pull-work` peaked at **81K–183K** (0 runs over 200K, though P05–P06 and five earlier `/pull-work` runs reached **161K–183K**).
  - When `/work-planner` flowed straight into `/pull-work` in one session (`skill-review` P09, 16 Slices), Plan + Phase Review alone reached **283K** (`+142K` Plan + `+90K` across 11 `test-author` returns), forcing all execution, Gate, and two Review cycles to run between **283K and 471K** (129 of 143 calls > 200K).
  - Across 14 `coder` dispatches in P09, there were **0** coder dead-ends (only 1 retry on `S07`), while inline `main` coding (`causes.mjs`, `review.mjs`) added a `+20.5K+` burst and one Haiku `coder` subagent thrashed for 17 calls up to **174K**.
- **Current leaning (two focused moves):**
  1. **Hard split between `/work-planner` and `/pull-work`:** `/work-planner` owns all planning and Checkpoints (`Plan`, `Setup-Card Approval`, `Phase Review`, `Revise`, `Reconcile`, `Defect`) and stops once tests are locked and `Next` is executable. `/pull-work` owns execution only and stops in 1 turn pointing to `/work-planner` if invoked when planning is due (including mid-phase `Phase Review` rounds).
  2. **Planner-run `setup` Cards:** To keep every Phase to a 2-session rhythm without 4-session ping-pong, `/work-planner` dispatches approved `setup` Cards to the new Mid-tier coder in an isolated context before Phase Review.
  3. **New Mid-tier coder agent** (Mid tier like `test-author`/`test-reviewer`/`code-review`, not Strongest): takes heavy structural/foundational Cards, judgment-heavy coding Cards, approved `setup` Cards, and first-rung escalation when cheap `coder` stops.
  4. **Orchestrator & cheap `coder` boundaries:** cheap `coder` keeps pinned, pattern-following Slices (and pinned tiny `fix` Cards). The main orchestrator stays thin: routing, checks, Gate, Review, Commits, `test-fix` delegation, rare tiny 1-line inline fixes (avoiding cold-start overhead for negligible context savings), and a quick once-over before alerting the Developer or routing to Revise if the Mid-tier coder stops.

```text
Session 1: /work-planner (interactive, strong model — planning & Checkpoints)
------------------------------------------------------------------------------
  Plan PNN -> [optional: Setup-Card Approval -> Mid-tier coder (isolated)]
           -> test-author (subagents) -> Phase Review -> lock tests & STOP
           (also owns Revise, Reconcile, Defect)

Session 2: /pull-work (thin orchestrator — mostly unattended execution)
------------------------------------------------------------------------------
  Preflight: if `Next` is a planning state -> STOP in 1 turn -> /work-planner
  Dispatch:
    |-- pinned Card / pinned tiny fix --> cheap `coder` (fresh context)
    |-- structural / judgment Card    --> NEW Mid-tier coder (fresh context)
    |-- cheap `coder` stops           --> NEW Mid-tier coder -> orchestrator once-over -> alert / Revise
    |-- rare tiny 1-line inline fix   --> orchestrator (avoids cold-start tax)
  Fixture Repair -> test-author + test-reviewer
  Gate           -> deterministic shell commands
  Review         -> code-review (if new Scenario needed -> STOP -> /work-planner)
```

## What Fits vs. What Clashes

| Dimension | Initial Idea / Current Pattern | Our Context & Take |
| --- | --- | --- |
| **Delegation cost model** | `work-planner` optimizes for total token count (inline coding avoids cold-start tax). | Under MECW, orchestrator context pollution matters more than a one-time cold start on heavy Cards; tiny 1-line fixes still stay inline or go to cheap `coder`. |
| **Strongest vs. Mid-tier coder** | Initial instinct was a Strongest-tier stand-in for `main`. | Mid-tier fits better: product/architecture decisions and black-box tests are already locked before Dispatch, and Mid-tier keeps cold-start cost reasonable while giving heavy Cards a fresh ~35K–65K context. |
| **Planning inside `/pull-work`** | `/pull-work` loads `work-planner` inline so the Developer only remembers one command. | Chaining Plan + Phase Review + Execution is the #1 context driver (up to 471K in P09). Making `/pull-work` a 1-turn guardrail when planning is due preserves habit safety without bleeding planning context into execution. |
| **`setup` Cards under hard split** | Strict zero-exception split would bounce across 4 sessions (`work-planner` -> `pull-work` -> `work-planner` -> `pull-work`). | Planner-run `setup` via the Mid-tier coder keeps every Phase to 2 sessions while still keeping inline coding out of `/work-planner`. |
| **Dedicated Strong escalation agent** | Separate read-only Strong diagnostician feeding fixes back to the coder. | Deferred: P09 had 0 coder dead-ends across 14 dispatches, and a 3-hop loop overlaps with Revise/Fixture Repair. Orchestrator once-over -> stop/alert is leaner. |

## Tensions & Tradeoffs
- **Planner-run `setup` blurs the pure split slightly:** `/work-planner` needs a lightweight way to dispatch, verify, and commit an approved `setup` Card via the Mid-tier coder without duplicating all of `pull-work`'s Dispatch machinery.
- **Large-Phase `/work-planner` growth:** On P09 (12 initial Slices), `/work-planner` alone reached **283K** (`51K -> 193K` in Plan, `+90K` across 11 `test-author` returns). P01–P06 stayed at **108K–157K**, so splitting Plan from Phase Review is held out of scope for now and left as a separate watch item.
- **`small`-lane handling:** Needs a clear choice in `brain-storm`—either follow the same 2-session split for uniformity or keep `small` (<=2 Slices) as a single-session fast path.
- **Simplest 80/20 baseline:** Enforcing the `/work-planner` vs. `/pull-work` split alone already kept every Phase in P01–P06 under 200K (max 183K) without adding any agent. Adding the Mid-tier coder is the targeted second step to pull heavy Phases (6–10+ Slices or 2–3 structural Cards) from the 160K–185K zone down into an estimated **~100K–130K** zone while giving heavy Cards a fresh ~35K–65K window.
- **Assumptions to verify:**
  - Estimated ~100K–130K `/pull-work` peak with a Mid-tier coder is an inference from P05–P06 and P09 token logs and needs real-run confirmation once built.
  - Whether Mid-tier (Sonnet 5.5 / GPT-6.1 Terra / Gemini 4 Neon) reliably clears foundational Cards without frequent escalation to the orchestrator needs validation across real Phases.

## Sources
- [Context Is What You Need: The Maximum Effective Context Window for Real World Limits of LLMs (Paulsen, arXiv:2509.21361)](https://arxiv.org/abs/2509.21361) — Verified from abstract: defines MECW vs. advertised MCW and shows accuracy degrades far below MCW depending on task type.
- [Correctness-Aware Repository Filtering Under Maximum Effective Context Window Constraints (Mishra, arXiv:2605.14362)](https://arxiv.org/abs/2605.14362) — Follow-up work applying MECW constraints to repository context selection.

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Keep both the orchestrator and the coder inside a sharper **~100K–130K** effective context zone (MECW) by (1) cleanly separating `/work-planner` from `/pull-work` (with `/pull-work` acting as a 1-turn guardrail when planning is due, and `/work-planner` dispatching approved `setup` Cards to the Mid-tier coder so every Phase stays 2 sessions), and (2) introducing a **Mid-tier coder agent** for heavy structural/judgment Cards and cheap `coder` escalations.
- **Keeping:** Hard `/work-planner` vs. `/pull-work` split (including mid-phase `Phase Review` rounds); planner-run `setup` via Mid-tier coder; new Mid-tier coder agent; cheap `coder` for pinned Slices and pinned tiny `fix` Cards; thin main orchestrator handling routing, Gate, Review, Commits, rare tiny 1-line inline fixes, and a last-resort once-over before alerting the Developer or routing to Revise.
- **Rejecting / deferring:** Dedicated Strong escalation/diagnostician agent (0 coder dead-ends in P09; revisit only if Mid-tier stops become frequent); splitting Plan from Phase Review inside `/work-planner` (watch item for very large 12+ Slice Phases).
- **Main questions for `brain-storm`:**
  - Exact Tier taxonomy and routing criteria between cheap `coder`, Mid-tier coder, and inline orchestrator (and what `Tier: main` means—or whether it is renamed/replaced).
  - Exact permissions and stop boundaries for the Mid-tier coder (what internal structure/judgment it may decide vs. what must still be pinned in the Card).
  - Exact handoff and guardrail behavior between `/work-planner` and `/pull-work`, including mid-phase `Revise` / `Phase Review` / `Reconcile` / `Defect` and `small`-lane handling.
  - How `/work-planner` verifies and commits a planner-run `setup` Card without duplicating `pull-work`'s Dispatch contract.
- Handoff: `/brain-storm from .workflow/incubations/orchestrator-coder-split.md`
