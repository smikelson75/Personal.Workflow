# Agent Tiering, Telemetry Audit, and Lead Engineer Review Consolidation

**Date:** 2026-12-18
**Scope:** Evaluate `.github/agents/` against modern tiered/structural agent design, audit real `junior-engineer` vs. `senior-engineer` (and all subagent) performance across Claude Code logs, and map the workflow impact of consolidating `code-review` + `phase-lead` into a single high-tier **Lead Engineer** role.

## Sources Reviewed

- **Agent definitions & docs:**
  - `.github/agents/README.md` and all 10 `.github/agents/*.agent.md` definitions
  - `.github/skills/pull-work/SKILL.md`
  - `docs/phase-gate/05-review.md`
- **Prior research & incubations:**
  - `.workflow/incubations/orchestrator-coder-split.md`
  - `docs/research/pull-work-session-review-p34-p35.md`
- **Raw Claude Code telemetry:**
  - 47 top-level session logs and linked subagent transcripts under `C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow\` (74 engineer dispatches + 140 other subagent dispatches)

---

## Executive Summary

1. **The current 10-agent roster is already structural, not persona-based.** Every agent exists for a concrete permission boundary, context-isolation boundary, or model tier—not job-title roleplay. Rewriting them into generic `high / medium / low` agents would lose useful tool and contract boundaries.
2. **Telemetry validates keeping the `junior-engineer` / `senior-engineer` split.** Across 35 `junior-engineer` (`claude-haiku-5-5`) dispatches, **33 completed `done` (94.3%)** and **both stops (`P32 S02`, `P37 S03`) were legitimate structural catches**, not capability failures. Total escalation overhead was only **\$1.19** across 35 Cards, delivering **~60%+ savings** on pinned Cards (\$0.38/card vs. \$1.99/card for `senior-engineer` build/fix).
3. **The #1 subagent cost center is `code-review`, not coding.** The review funnel (`45` Sonnet `code-review` runs at **\$48.87** + `9` Opus `phase-lead` runs at **\$25.88** = **\$74.75**) cost **more than all `junior-engineer` + `senior-engineer` runs combined (\$60.32)**.
4. **Two focused workflow changes capture most of the remaining simplification value:**
   - Route **structural** `junior-engineer` stops directly to **Lead Engineer** triage (reserving `senior-engineer` escalation for 3-attempt capability stops).
   - Collapse **`3x code-review` + `phase-lead`** into a single high-tier **Lead Engineer** review pass with mandatory per-lens output lines to prevent attention dilution.

---

## 1. Structural Audit of the Current Agent Roster

Rather than job-title personas, the 10 agents in `.github/agents/` already map cleanly to **5 structural shapes** defined by tool permissions and context boundaries:

| Structural Shape | Tool Boundary | Model Tier / Effort | Current Agents |
| --- | --- | --- | --- |
| **Scout** | Read + Exec (no edit) | Cheap / `low` | `repo-scout` |
| **Builder** | Read + Edit + Exec | Cheap–Mid / `medium` | `junior-engineer`, `senior-engineer`, `test-author` |
| **Judge** | Read + Exec (no edit) | Mid–Strongest / `medium`–`high` | `code-review`, `test-reviewer`, `mutation-reviewer`, `phase-lead` |
| **Architect** | Full + `agent` + `todo` | Strongest / `high` | `planner` |
| **Blind Auditor** | Read + Edit (**no exec**) | Strongest / `high` | `skill-reviewer` |

### Why keep structural roles instead of generic `high / medium / low` agents
- **Context isolation matters more than persona:** `test-author` vs. builders (enforced by `guard-locked-tests.mjs`) prevents test gaming; `repo-scout` keeps raw file reads out of the main context; `skill-reviewer` enforces a strict blind-audit boundary with no shell access.
- **Small, crisp rubrics beat mega-prompts:** `test-reviewer` (30 lines) and `mutation-reviewer` (36 lines) have tight `approve/reject` contracts. Merging them into a generalist reviewer would load irrelevant rubrics into every check.
- **Minor housekeeping drift noticed:** `.github/agents/README.md` lists `Gemini 4 Neon` for `senior-engineer`, `test-author`, and `test-reviewer`, whereas those `.agent.md` files currently pin `Gemini 4 Hydrogen (copilot)` first.

---

## 2. Empirical Telemetry from 47 Claude Code Sessions

*Note: Dollar figures are estimated from exact logged token counts (`input`, `cache_creation_input_tokens`, `cache_read_input_tokens`, `output`) using standard Anthropic pricing ratios (Haiku \$1/\$5, Sonnet \$3/\$15, Opus \$5/\$25 per M tokens; `cacheCreate = 1.25×`, `cacheRead = 0.1×`). Relative cost ratios are exact.*

### `junior-engineer` vs. `senior-engineer`

| Agent / Slice | Runs | Model | Outcome | Avg Turns | Avg Tool Calls | Avg Peak Ctx | Avg Wall Time | Avg Est. Cost | Total Est. Cost |
| --- | ---: | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **`junior-engineer`** | 35 | Haiku 5.5 | **33 done / 2 stopped (94.3%)** | 22.0 | 27.3 | 39K (max 80K) | 4m 15s | **\$0.38** | **\$13.24** |
| **`senior-engineer` (build/fix)** | 14 | Sonnet 5.5 | **14 done (100%)** | 26.6 | 40.4 | 56K (max 85K) | 4m 07s | **\$1.99** | **\$27.83** |
| **`senior-engineer` (mutation)** | 22 | Sonnet 5.5 | **22 done (100%)** | 12.7 | 17.8 | 39K (max 77K) | 1m 28s | **\$0.82** | **\$18.05** |
| **`senior-engineer` (escalations)** | 3 | Sonnet 5.5 | **3 handled** | 13.3 | 19.0 | 22K (max 27K) | 6m 22s | **\$0.40** | **\$1.19** |

### Exact Breakdown of `junior-engineer` Stops and Escalations

| Card | Session | What Happened | Escalation Result |
| --- | --- | --- | --- |
| **`P32 S02`** | `102f7a36` | Junior passed all 3 `Done when` commands, detected a regression in a suite outside its allowed `Files`, and stopped cleanly. | Senior ran 26 turns (**15m**) and reported the exact same out-of-scope regression. |
| **`P37 S03`** | `798a27de` | Junior identified a broken locked acceptance test (`[R170-07]` failing in its first pass) and stopped cleanly. | Senior ran 4 turns (10s) solely to reply: *"I confirm `junior-engineer`'s finding."* |
| **`P14 S05`** | `25cb4d90` | Junior finished the edit and tests passed, but hit a background wait-timer / stray temp-file quirk. | Senior completed cleanly in 10 turns (4m). |

**Takeaway:** `junior-engineer` had **zero coding capability failures** across 35 Cards. Both real stops were structural boundary catches where auto-escalating to `senior-engineer` added wasted time/tokens just to confirm Junior was right.

### Full Subagent Spend Comparison (All 47 Sessions)

| Subagent | Runs | Model | Avg Turns | Avg Wall Time | Avg Est. Cost | Total Est. Cost |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| **`code-review`** | 45 | Sonnet 5.5 | 13.0 | 42s | \$1.09 *(~\$3.26/3-lens round)* | **\$48.87** |
| **`senior-engineer`** | 39 | Sonnet 5.5 | 17.7 | 2m 48s | \$1.21 | **\$47.08** |
| **`test-author`** | 54 | Sonnet 5.5 | 13.9 | 30m 38s* | \$0.68 | **\$36.46** |
| **`phase-lead`** | 9 | Opus 5.5 | 33.8 | 7m 59s | \$2.88 | **\$25.88** |
| **`junior-engineer`** | 35 | Haiku 5.5 | 22.0 | 4m 15s | \$0.38 | **\$13.24** |
| **`Explore`** | 3 | Opus 5.5 | 21.0 | 1m 03s | \$3.23 | **\$9.69** |
| **`general-purpose`** | 2 | Sonnet 5.5 | 27.5 | 1m 00s | \$3.85 | **\$7.70** |
| **`test-reviewer`** | 14 | Sonnet 5.5 | 9.7 | 28s | \$0.49 | **\$6.89** |
| **`mutation-reviewer`** | 13 | Sonnet 5.5 | 8.5 | 40s | \$0.36 | **\$4.70** |
| **`repo-scout`** | 3 | Haiku 5.5 | 60.7 | 3m 42s | \$0.89 | **\$2.68** |

*\*`test-author` wall time includes idle intervals waiting across interactive session turns.*

---

## 3. Proposed Process Changes: Consolidating into a Single High-Tier Lead Engineer

### Change 1: Smarter Escalation Triage (`junior-engineer` stops)
- **Current flow (`pull-work/SKILL.md` § Escalation):** Every `junior-engineer` stop reverts and unconditionally dispatches `senior-engineer` once; `phase-lead` only runs if `senior-engineer` also stops.
- **Proposed flow:** Route on stop reason:
  - **Structural stops** (*locked test looks wrong*, *file outside `Files` must change*, *Oracle edit denied*) → route directly to **Lead Engineer** (skipping `senior-engineer`). Lead Engineer returns `fixture repair`, `retry` (with `Files add:` / `Decisions add:`), or `stop` (`spec-gap`, `weakened-assertion`, `adr-candidate`).
  - **Capability stops** (*same failure repeats after 3 attempts*) → route to **`senior-engineer`** first (cheaper than Opus triage for a pure implementation miss), and only to Lead Engineer if Senior also stops.

### Change 2: Single High-Tier Lead Engineer Review Pass
- **Current flow (`pull-work/SKILL.md` § Review):** Dispatch 3 parallel Sonnet `code-review` calls (one per lens) → filter out notes lacking `failing input:` / `proof:` → if anything survives, dispatch 1 Opus `phase-lead` to re-read the diff/spec/Cards, merge `M<n>`, run the 3-step proof ladder, sweep siblings, and emit `Fix card:` / `Regression:` / `Stop:` lines.
- **Proposed flow:**
  - Keep `review-scope.mjs` and `fixture-leak.mjs` unchanged.
  - Replace the 3 parallel `code-review` calls + step 4 filter + `phase-lead` merge with **one Lead Engineer pass** given the diff, spec, `language.md`, Card `Decisions`, `fixture-leak` clues, and all 3 lenses as a single checklist.
  - Lead Engineer finds defects, runs the **3-step proof ladder** inline, sweeps sibling copies, and directly outputs `Confirmed:`, `Dropped:`, `Fix card:`, `Regression:`, and `Stop:` lines (eliminating the `Merged: M<n>` deduplication layer).

### Downstream Workflow Ripple Effects

1. **Cost math wins on *both* dirty and clean rounds:**
   - **Rounds with findings:** Drops from ~\$6.14 (3× Sonnet + 1× Opus) to ~\$2.88 (1× Opus) — **~50%+ cheaper**, paying input-context cost once instead of four times.
   - **Clean rounds (`sweep`, `refix`, `merge`):** Previously paid ~\$3.26 for 3× Sonnet `code-review` before skipping `phase-lead`. A single Opus pass is break-even on full sweeps (~\$2.50–\$2.88) and cheaper on small `refix` diffs.
2. **Attention-dilution guardrail:**
   - To prevent a single reviewer from skimming lenses #2 and #3 after finding bugs in lens #1, require explicit per-lens output lines (e.g., `Lens Contract:`, `Lens Trust/OS:`, `Lens Sibling:`), even when `none`.
3. **Branch Landing `merge` review simplifies automatically:**
   - `pull-work/SKILL.md` § Branch Landing step 1 (`review-scope.mjs merge`) collapses from 3 lenses + `phase-lead` to 1 Lead Engineer pass.
4. **`Audit-Review:` git trailers & `landing-audit.mjs` compatibility:**
   - Keeping a lens tag (`Contract`, `Trust`, `Sibling`) on each finding preserves the existing `Audit-Review: <PNN> <sweep|refix|merge> contract=<c> trust=<t> sibling=<s> fix=<m> dropped=<d>` trailer format with zero breaking changes to `landing-audit.mjs` or its tests.
5. **Copilot CLI vs. Claude Code parity:**
   - Removing `code-review.agent.md` removes the Copilot CLI override (where Copilot substituted its built-in `code-review` while Claude Code ran `.github/agents/code-review.agent.md`), so both harnesses execute the exact same review prompt and proof ladder.

### What *Not* to Change
- **Keep `test-reviewer` and `mutation-reviewer` separate:** Both are fast (~30–40s) and cheap (\$0.49 and \$0.36/run) with strict `approve/reject` contracts. Folding them into Opus Lead Engineer would increase cost ~5× for no gain.
- **Keep `repo-scout`, `test-author`, `planner`, and `skill-reviewer` as-is:** Each serves a clean structural boundary.

---

## 4. Open Questions for Incubation

- **Naming:** Keep `phase-lead` (zero churn across specs, tests, and scripts) or rename to `lead-engineer`?
- **Large-diff fallback:** Should single-pass Lead Engineer be unconditional, or keep a size threshold (e.g., >N changed lines/files) where parallel lens fan-out is still used?
- **Stop-class detection:** Should `junior-engineer`'s report include a machine-readable stop category (`Stop class: structural | capability`) so `/pull-work` routes `structural → Lead Engineer` and `capability → senior-engineer` deterministically without guessing from prose?
- **Sequencing with other in-flight work:** Fits naturally as a lightweight follow-on after file formalization / cross-product scheduling settles, since it touches only `.github/agents/` and `.github/skills/pull-work/`.
