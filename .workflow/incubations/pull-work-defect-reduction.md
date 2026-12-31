# Incubation - Pull-Work Defect Reduction

Status: incubating
Started: 2026-12-30
Updated: 2026-12-30

## Spark
- Triggered by a longitudinal audit (2026-12-30) across all 103 completed `Phase`s (94 code `Phase`s, 524 `build` `Card`s, 997 total `Card`s, 139 actual code/skill/contract defect fixes), 192 Claude Code `Conversation Log`s (1,048 subagent transcripts), Antigravity brainstorming/forensics conversations, and the Home Repo `Skill Review` `Review Record`.
- Observed pattern: in-phase defects stepped up sharply twice — first on **2026-12-11** when 3-lens `Review` + `Phase Lead` landed (`0.08 -> 0.33` defects per `build` `Card`), and again on **2026-12-21** when Claude Code upgraded `v2.1.353 -> v2.1.354` and shifted non-Haiku agents from Claude `5.5` to Claude `5.6` (`0.33 -> 0.75–1.22` defects per `build` `Card`, with **16/16 consecutive code `Phase`s** since Dec 22 recording at least one defect).
- Goal: deliver **Wave 1** (confirmed **Queue Slot 2**) — purely deterministic, model- and `Harness`-invariant defect prevention that keeps 100% of existing `Phase Lead` and `Decisions` judgment guardrails intact. *(Spun out cleanly on 2026-12-30: Wave 2 cross-model judgment levers moved to `.workflow/incubations/cross-model-review-and-decisions.md` [Slot 6]; Git-native `Phase-Metrics:` capture and 3-tier CLI reporting moved to `.workflow/incubations/git-native-phase-metrics.md` [Parked / Off-Queue].)*

## Current Mental Model

### 1. Deterministic-Only Scope (Zero Earned Guardrails Removed)

Line-by-line review of all **66 Claude 5.6 era defects (Dec 22–30)** showed that **~70% of the "exotic adversarial" surge (`~16` of `23`)** was not arbitrary reviewer nitpicking — it was strict reviewers (`Sonnet 5.6` / `Opus 5.6`) repeatedly catching the exact same four un-centralized platform helpers (`git`, path case/normalization, line/BOM splitting, CLI argv/quoting) and sweeping them across 5–10 sibling scripts.

By pairing Slot 1 (`workflow-context-simplification` prose compression) with Slot 2 (this `Feature`), **35–39 of the 66 Claude 5.6 era defects (`53%–59%`)** are attacked deterministically — **without changing a single word of `Phase Lead`'s proof ladder or `work-planner`'s `Decisions` rules**:

1. **Shared `Workflow Core` platform helpers (`safe-git`, `paths`, `text`, `exec-chunk`):**
   - Eliminates **19–20** `core/`/`home` defects (`+4` if `language-addons/` shares or mirrors them) by construction, including **~16/23** of the exotic hardening surge (`P44 S14`, `P46 S06/S13/S17`, `P49 S28/S30/S32/S38/S40/S42`, `HRW P20 S16/S20/S23`, `P52 S11`, `P53 S13/S27`, `P55 S09`, `P56 S11/S16`, plus `HRW P20 S10/S11/S12/S15` in `eslint-node-esm`).
   - Covers: deterministic Git calls (config overrides, `core.quotepath=false`, literal pathspecs, explicit `maxBuffer`/missing-binary handling), `core.ignorecase`-aware repo-relative path normalization, BOM/separator-safe text & line reading, and argv-chunked/shell-free process execution.
   - Adopted immediately by new and touched scripts (starting with Slots 3–8) via `Patterns`, avoiding a risky 93-script rewrite.
2. **Scripted locked-test impact sweep before `Phase Review`:**
   - Replaces manual LLM grep for R172's locked-tests sweep (which degraded inside a `496.1 KB` spec + 865 test-file repo) with a zero-dep script mapping a `Phase`'s target `Files` -> every locked test that imports, spawns, or references them (`P46 S07`, `P47 S11`, `P53 S06 -> S19–S27`).
3. **Deterministic `Late Fix` structural circuit-breaker:**
   - Keeps autonomous `Late Fix` scoped to localized repairs inside existing `Phase` `Files` (capped at e.g. 2 rounds); if a `Late Fix` requires creating a new unplanned production module (like `P53 S21` creating `gate-reporter.mjs` mid-`Late Fix` and triggering `S23/S25/S27`) or fails to converge, stop and escalate to the Developer / `/work-planner`.
   - Guards *both* ends of the model spectrum: stops frontier heroics (`Opus 5.6`, `GPT-6.3 Astra`, `Gemini 4 Neon`) and mid-tier whack-a-mole retry loops (`Sonnet`, `GPT-6.1 Terra`, `Gemini 4 Hydrogen`).

```text
  [Slot 2: pull-work-defect-reduction — 100% Model- & Harness-Invariant]
   - Phase Lead proof ladder: UNCHANGED
   - Decisions rigor: UNCHANGED
   - Three deterministic controls:
     1. 4 shared core/ platform helpers (safe-git, paths, text, exec-chunk)
     2. Scripted target-Files -> locked-test impact sweep before Phase Review
     3. Late Fix structural circuit-breaker (no new modules, <=2 rounds)
                    |
                    +--> Cuts ~53-59% of 5.6-era defects (with Slot 1 prose cleanup)
                    +--> Protects Slots 3-8 scripts from P49/P20 Git & path churn
                    +--> Real Slots 3-5 data feeds Slot 6 confirm-or-drop check
                         (cross-model-review-and-decisions.md)
```

### 2. Confirmed Queue Schedule Context (Agreed 2026-12-30)

```text
  [Active]  0. lean-verification-and-module-cards     (workflow-core P57 + skill-review P18)
  [Slot 1]  1. workflow-context-simplification        (Part A cleanup only — unlocks SKILL.md edits)
  [Slot 2]  2. pull-work-defect-reduction             (THIS NOTE — Wave 1 deterministic controls)
  [Slot 3]  3. git-backed-archival-and-retrieval      (already graduated; uses Slot 2 safe-git/paths)
  [Slot 4]  4. workflow-health-checks                 (Part B live scans + Part A's 2 ritual wrappers)
  [Slot 5]  5. antigravity-harness                    (clean port after Slots 1-4; enables Neon probes)
  [Slot 6]  6. cross-model-review-and-decisions       (Wave 2 — probe & confirm or drop w/ Slots 3-5 data)
  [Slot 7]  7. multi-spec-alignment-and-slicing       (Track C: selective living-spec access)
  [Slot 8]  8. parallel-feature-delivery              (heaviest orchestration runs last on stable base)

  [Parked / Off-Queue]  git-native-phase-metrics      (Phase-Metrics trailers + 3-tier CLI renderer)
```

### Verified Local Evidence (Observed 2026-12-30 at `main` `0ef1975`)

#### 1. Defect Trend Across All 103 Phases (94 Code Phases, 524 `build` `Card`s, 139 Code/Skill/Contract Defect Fixes)
*(Excludes 115 mutation-survivor rounds, 83 companion `Scope: regression` test `Card`s, 6 planned `lint-cleanup` `Card`s, 74 `Scope: assertion` spec updates, 1 planned `fix` `Card` HRW P19 S02, and 1 standalone defect-phase fix HRW P09 S02. Breakdown of the 139 defects: `123` Review fixes [including 5 pre-P49 mutation-cap dead-code removals: P36 S11, P38 S17, P39 S11, HRW P17 S09, P48 S10] + `10` Gate/triage fixes + `5` `Late Fix`es [all in P53] + `1` Claim fix [P56 S16]. Observed separately: 15 `Scope: fixture` repairs and 5 `Review stopped` `Card`s.)*

| Era | Dates | Code `Phase`s | `build` `Card`s | Defects | Def / `Phase` | Def / `build` | `Phase`s w/ >=1 Def | Trigger Event |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| **1. Pre-3-Lens** | Nov 21 – Dec 10 | 51 | 293 | 24 | `0.47` | `0.08` | 33% | Early manual review; mutation added Dec 8–10 |
| **2. 3-Lens + `Phase Lead` (Claude 5.5)** | Dec 11 – Dec 21 | 27 | 147 | 49 | `1.81` | `0.33` | 70% | **Event #1:** P23 (`54c2a90`) 3 lenses + P25–P26 (`e30b1e5`, `dbb781f`) `Phase Lead` |
| **3. Claude 5.6 + Focused Lint** | Dec 22 – Dec 25 | 6 | 34 | 20 | `3.33` | `0.59` | 100% | **Event #2:** Claude Code `v2.1.353 -> v2.1.354` (Dec 21 PM), Claude `5.5 -> 5.6` |
| **4. 5.6 + Relief #1 & #2 + ESLint** | Dec 26 – Dec 28 | 3 | 18 | 22 | `7.33` | `1.22` | 100% | P49 (`4f89ca3`), P50 (`1834147`), HRW P20 (`dd9f7ae`) |
| **5. 5.6 + Lean Verification** | Dec 29 – Dec 30 | 7 | 32 | 24 | `3.43` | `0.75` | 100% | P51–P56 (`74016e8`..`08f8c79`), HRW P22 (`45f6528`) |

#### 2. Exact `Claude 5.5 -> 5.6` Behavioral Shift (1,048 Subagent Logs in Claude Code, Dec 15 – Dec 30)

| Subagent | Claude 5.5 (`<= v2.1.353`) | Claude 5.6 (`>= v2.1.354`) | Observed Shift |
| --- | --- | --- | --- |
| **`code-review`** (`Sonnet`) | `n=89`: sweep `0.53`/lens (`31/59`), refix `0.20`/lens (`6/30`), non-zero `27%` (`contract 0.38`, `trust 0.39`, `sibling 0.48`) | `n=126`: sweep `1.25`/lens (`60/48`), refix `0.49`/lens (`38/78`), non-zero `46%` (`contract 0.83`, `trust 0.79`, `sibling 0.71`) | **2.4× sweep findings, 2.5× refix findings** |
| **`phase-lead`** (`Opus`, review rds) | `12` rds: `25` confirmed / `30` dropped (`45%` confirm), `20` fix `Card`s (`1.67`/rd) | `29` rds: `70` confirmed / `81` dropped (`46%` confirm), `57` fix `Card`s (`1.97`/rd) | Confirmation rate **unchanged** (`45%` vs `46%`) |
| **`card-reviewer`** (`Sonnet`) | `n=14` (`52` `Card`s): `5` faults (`0.36`/run, `0.10`/card), non-zero `29%` | `n=24` (`118` `Card`s): `107` faults (`4.46`/run, `0.91`/card), non-zero `67%` | **9× faults per `Card`** |
| **`mutation-reviewer`** (`Sonnet`) | `n=25`: `6/25` runs w/ rejected claim (`24%`) | `n=26`: `9/26` runs w/ rejected claim (`35%`) | `+11 pts` stricter equivalence challenge |
| **`junior-engineer`** (`Haiku 5.5`) | `n=152` across both eras: `3/152` stops (`2.0%`, all structural/locked-test) | *(unchanged on `Haiku 5.5`)* | **Not a defect driver** (junior-heavy `0.43/bld` vs. senior-heavy `0.62/bld`) |
| **`senior-engineer`** (`Sonnet`) | `n=93`: `4/93` stops (`4.3%`) | `n=107`: `0/107` stops (`0.0%`) | Improved execution reliability |
| **`test-reviewer`** (`Sonnet`) | `18` approve / `1` reject | `50` approve / `1` reject | Stable |

#### 3. Materiality Split (`Claude 5.5` Dec 11–21 [147 `build`] vs. `Claude 5.6` Dec 22–30 [84 `build`])
- **Functional / integration / platform bugs:** `30` (`0.20/bld`) -> `31` (`0.37/bld`) — **`+85%`**
- **Prose / skill / contract drift:** `10` (`0.07/bld`) -> `11` (`0.13/bld`) — **`+86%`** *(addressed by Slot 1)*
- **Exotic / adversarial hardening:** `5` (`0.03/bld`) -> `23` (`0.27/bld`) — **`+800%` (9×)** *(~16 of these 23 are eliminated by Slot 2's shared platform helpers alone)*
- **Mutation-cap / dead-code removals:** `4` (`0.03/bld`) -> `1` (`0.01/bld`) — **`-67%`** *(addressed by P49 Relief #1)*

#### 4. Repo Context & Script Footprint Growth (Nov 30 P06 -> Dec 30 `main` `0ef1975`)
- `.workflow/specs/workflow-core-spec.md`: `46.6 KB -> 496.1 KB` (`10.6×`)
- `core/skills/pull-work/SKILL.md`: `14.7 KB -> 63.3 KB` (`4.3×`)
- `core/skills/work-planner/SKILL.md`: `20.0 KB -> 50.9 KB` (`2.5×`)
- `core/skills/work-planner/references/PHASE-FORMAT.md`: `22.1 KB` at HEAD
- `.workflow/plans/workflow-core/plan.md`: `7.2 KB -> 57.0 KB` (`7.9×`)
- `.mjs` scripts under `core/skills/`: `10 -> 93` (`9.3×`)

## What Fits vs. What Clashes

| Dimension | Alternative Approach (Clashes) | Our Context & Take (Fits) |
| --- | --- | --- |
| **Platform bugs (28% of all defects)** | Add more prose sweeps/reminders (R172 path-case sweep still missed `P46 S13/S17`, `P55 S09`) or rewrite all 93 scripts at once | **4 shared zero-dep `core/` primitives** (`safe-git`, `paths`, `text`, `exec-chunk`), adopted incrementally by new and touched scripts via `Patterns`. Model-invariant. |
| **Missed locked tests & `Late Fix` spirals** | Rely on LLM memory inside a 496 KB spec + heroic mid-`Late Fix` module invention (`P53`) | **Scripted locked-test impact sweep** before `Phase Review` + **deterministic `Late Fix` circuit-breaker** (no unplanned new production modules; bounded rounds). |
| **Judgment guardrails (`Phase Lead` & `Decisions`)** | Soften judgment rules here before Antigravity probing exists | **Spun out to Slot 6 (`cross-model-review-and-decisions.md`)** so Slot 2 removes zero earned guardrails. |
| **Prose monolith drift & health scans / metrics** | Bundle into this `Feature` | **Clean 1-to-1 split:** prose cleanup in Slot 1 (`workflow-context-simplification.md`), live scans + wrappers in Slot 4 (`workflow-health-checks.md`), metrics trailers + 3-tier CLI renderer parked in `git-native-phase-metrics.md`. |

## Tensions & Tradeoffs
- **`core/` vs. standalone `language-addons/` boundary:** 4 of the 23–24 platform defects (`HRW P20 S10, S11, S12, S15`) lived inside `language-addons/node-esm/eslint-node-esm/`, which must remain standalone when copied into `Project Repo`s (`ADR 0002`). Shared helpers under `core/` cleanly cover the 93 `core/skills/` scripts (19–20 defects), leaving add-ons either standalone or needing a tiny vendored/sync convention later.
- **Incremental adoption vs. full migration of 93 scripts:** Migrating all 93 existing scripts in Slot 2 would create a massive diff and mutation/test churn; adopting the 4 helpers for all *new* scripts (Slots 3–8) plus only the highest-churn `pull-work` / `work-planner` scripts keeps Slot 2 lean and high-ROI.
- **Simplest 80/20 baseline:** Already trimmed to the 80/20 core — just the 4 shared `core/` primitives (new + high-churn scripts), the scripted locked-test impact sweep, and the `Late Fix` circuit-breaker.
- **Assumptions to verify:**
  - **Copy-layout & Home-layout import boundary for shared `core/` helpers:** Verify how `scripts/update-home.mjs`, `core/skills/*/scripts/`, and copy-layout tests handle a shared internal helper folder inside `core/` (e.g., sibling relative import vs. `core/tools/` or `core/skills/pull-work/scripts/`).
  - **False-positive noise of the locked-test impact sweep:** Verify against recent `Phase`s (`P46`, `P47`, `P53`, `P56`) that static import/command-name scanning surfaces `p37-s03`/`p49-s07`/`p39-s01` cleanly without dumping 80 unrelated acceptance files.
  - **`P44–P47` raw transcripts:** `P44–P47` `Phase` files exist in Git (`3aa87ed`..`48e01d5`) and were analyzed in `docs/research/phase-slicing-and-rework-antigravity.md`, but their raw logs were not in `C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow\`.

## Sources

Complete evidence inventory so future sessions do not need to re-search:

### 1. Repository Plans, Specs, Agents, Scripts & Incubations (Primary Ground Truth)
- **All 103 `Phase` files (source of the 139-defect longitudinal dataset):**
  - `.workflow/plans/workflow-core/phase-01.md` .. `phase-56.md` (`56` phases; key phases: `phase-23`, `phase-26`, `phase-28`, `phase-31`, `phase-34`, `phase-35`, `phase-36`, `phase-38`, `phase-44`..`phase-50`, `phase-52`, `phase-53`, `phase-55`, `phase-56`)
  - `.workflow/plans/home-repo-workflow/phase-01.md` .. `phase-22.md` (`22` phases; key phases: `phase-10`, `phase-12`, `phase-19`, `phase-20`, `phase-22`)
  - `.workflow/plans/skill-review/phase-01.md` .. `phase-17.md` (`17` phases; key phases: `phase-02`, `phase-04`, `phase-08`, `phase-10`, `phase-13`, `phase-14`)
  - `.workflow/plans/workflow-check/phase-01.md` .. `phase-08.md` (`8` phases)
- **Agent definitions & multi-model rosters:**
  - `core/agents/phase-lead.agent.md`, `code-review.agent.md`, `README.md` (line 23 Copilot CLI built-in `code-review` override), and `{junior-engineer,senior-engineer,planner,card-reviewer,mutation-reviewer,test-author,test-reviewer,repo-scout,skill-reviewer}.agent.md`
- **Core skills, plans, queue & specs:**
  - `core/skills/pull-work/SKILL.md` (`63.3 KB` at `0ef1975`), `core/skills/work-planner/SKILL.md` (`50.9 KB`), `core/skills/work-planner/references/PHASE-FORMAT.md` (`22.1 KB`)
  - `.workflow/specs/workflow-core-spec.md` (`496.1 KB` at `0ef1975`; R172 planning sweeps at lines ~1384–1404), `.workflow/plans/workflow-core/plan.md` (`57.0 KB`; active P57), `.workflow/plans/skill-review/plan.md` (`Next: carry-forward P18`), `.workflow/plans/home-repo-workflow/plan.md` (`Next: done`), `.workflow/feature-queue.json`, `.workflow/language.md`, `home/launch.mjs`
- **Companion incubations & prior research in Git:**
  - `.workflow/incubations/workflow-context-simplification.md` (Slot 1 — Part A prose cleanup)
  - `.workflow/incubations/git-backed-archival-and-retrieval.md` (Slot 3 — graduated)
  - `.workflow/incubations/workflow-health-checks.md` (Slot 4 — live scans + 2 ritual wrappers)
  - `.workflow/incubations/antigravity-harness.md` (Slot 5 — prerequisite for Slot 6 probing)
  - `.workflow/incubations/cross-model-review-and-decisions.md` (Slot 6 — spun-out Wave 2 judgment levers)
  - `.workflow/incubations/git-native-phase-metrics.md` (Parked — spun-out `Phase-Metrics:` trailers & 3-tier CLI renderer)
  - `.workflow/incubations/deferred-workflow-quality.md` (parked upstream planning polish & Language Add-ons)
  - `git show 3087071:.workflow/incubations/card-quality-and-rework.md` (historical P14–P49 rework forensics before consolidation)
  - `docs/research/{pull-work-session-review-p06,pull-work-session-review-p34-p35,claude-phase-time-and-slicing-review,phase-slicing-and-rework-antigravity,agent-tiering-and-lead-engineer-review}.md`

### 2. Key `main` Git Commits (Inflection Timeline)
- **Event #1 (3-Lens `Review` + `Phase Lead`):** `54c2a90` (2026-12-11, P23), `e30b1e5` (2026-12-11, P25), `dbb781f` (2026-12-12, P26)
- **Scoped suites & `Card Check`:** `fdf9d33` (2026-12-17, P36), `d5ae95e` (2026-12-19, P39)
- **Post-Event #2 (`Claude 5.6`) `Phase`s:**
  - Focused linting: `3aa87ed` (Dec 22, P44), `a8f4443` (Dec 23, P45), `464b777` (Dec 23, P46), `48e01d5` (Dec 23, P47), `68d25c2` (Dec 23, P48), `03ca9b8` (Dec 25, HRW P19), `fe6cd45` (Dec 25, ESLint enabled)
  - Relief #1 & #2 + ESLint setup: `4f89ca3` (Dec 27, P49), `1834147` (Dec 27, P50), `dd9f7ae` (Dec 27, HRW P20), `b87a2b3` (Dec 28, HRW P21)
  - Lean Verification: `74016e8` (Dec 29, P51), `45f6528` (Dec 29, HRW P22), `90f907c` (Dec 29, P52), `2e7410c` (Dec 29, P53 — 5 `Late Fix`es), `e5712a3` (Dec 29, P54), `5fb12db` (Dec 30, P55), `08f8c79` (Dec 30, P56, refs synced `0ef1975`)

### 3. Claude Code `Conversation Log`s (`C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow\`)
- **Last `Claude 5.5` sessions (`v2.1.348–v2.1.353`):**
  - `325ee100-a180-4569-b90e-e9ac3a6b51c7` (Dec 16, `v2.1.348`, 23 subagents — P33)
  - `3fb9b0ad-a125-4166-b0ca-cb5731945769` (Dec 16, `v2.1.349`, 29 subagents — P34)
  - `e256f4b5-548f-42e2-86f3-bce73a422de2` (Dec 16, `v2.1.350`, 20 subagents — P35)
  - `a37e2f75-bfc5-4e0d-ba5c-d8683692eb62` (Dec 17, `v2.1.351`, 26 subagents — P36)
  - `62451be3-3e45-43eb-86c0-e289240f2106` (Dec 19, `v2.1.353`, 22 subagents — P38)
  - `c852c0e6-6ffa-4bf7-a52d-9b72db43d74f` (Dec 19, `v2.1.353`, 14 subagents — P39)
  - `36e976b8-96d4-43d1-a342-f3387d8a138f` (Dec 21, `v2.1.353`, `claude-opus-5-5`, 21 subagents — **last full 5.5 `/pull-work`**, P42)
- **Exact `5.5 -> 5.6` switch (`v2.1.354`, Dec 21) & key `5.6` sessions (`v2.1.354–v2.1.358`):**
  - `3986fffe-d497-402f-9e93-e332daa1446d` (Dec 21, `v2.1.354`, `claude-opus-5-6`, 11 subagents — first `5.6` planning, P43)
  - `2031b5b1-0e0a-41fa-a857-02f97e3f14c1` (Dec 21, `v2.1.354`, `claude-opus-5-6`, 27 subagents — first `5.6` `/pull-work`, P43)
  - `27011fa8-10da-4c51-b60d-bc314ae44ccb` & `e2e9b51f-034b-4d89-931a-fc9d255a9dce` (Dec 24, `v2.1.357`, 35 subagents each — HRW P19)
  - `6183e243-db9c-45e4-b94c-6dffe1bdfaf0` (Dec 27, `v2.1.358`, 64 subagents — P49 Relief #1, 12 defects, 3 Review rounds)
  - `8c8873a4-a658-441e-bf52-93d0b4c532da` (Dec 27, `v2.1.358`, 15 subagents — P50 Relief #2)
  - `db2ced01-fdbf-4b89-94d0-e83c5f8ae964` & `5751e8b5-0029-4d55-a67e-1afe5d1d097a` (Dec 27, `v2.1.358`, 26 & 22 subagents — HRW P20, 9 defects, 4 Review rounds)
  - `67ae36d8-dc9a-4049-b295-f8c4950f804f` (Dec 29, `v2.1.358`, 17 subagents — P51), `7c9d3c31-0eb6-45ac-8a5e-40a9f6b07e41` (Dec 29, 16 subagents — HRW P22)
  - `44283b74-653d-416b-8b05-0f065c577914` (Dec 29, `v2.1.358`, 25 subagents — P52, `S08 -> S11` smart-quote cascade)
  - `29ce3cad-9055-46f5-ac35-f31d7ccf03e5` (Dec 30, `v2.1.358`, 56 subagents — P53, 4 Review + 5 `Late Fix`es)
  - `2d6bbaca-987e-425a-8947-672eeb1eb667` (Dec 30, 18 subagents — P54), `d2fa3051-5fef-4a99-b382-86513b1ca331` (Dec 30, 23 subagents — P55), `826e9b74-f128-4257-b63d-1205c17cb566` (Dec 30, 31 subagents — P56)

### 4. Antigravity Conversations (`C:\Users\smmik\.gemini\antigravity-cli\brain\`) & Home Repo `Skill Review`
- `f5c9a4de-471e-4b84-8ae7-eb902813da70` (2026-12-17): P32–P35 rework frequency & R172 planning sweeps
- `398bd4dc-8173-4a7b-950d-9c970f4dc083` (2026-12-17): P34–P37 spec/Card analysis -> P39 `Card Check` & trigger coverage
- `c048741a-4908-4658-97ad-07122bddc415` (2026-12-24): P41–P48 phase slicing & rework analysis (`docs/research/phase-slicing-and-rework-antigravity.md`)
- `e1f6757f-c290-40f0-8b77-6102697e00d6` (2026-12-27): P49 live forensics -> Relief #2 (`P50`)
- `8d0f5132-6043-4ca4-a96d-7287f5778517` (2026-12-27): CLI release notes review confirming Claude Code `v2.1.354` Sonnet 5.6 rollout alongside Copilot CLI `v1.0.129` and Antigravity CLI `v1.6.4`
- `08beafa6-90b0-4672-acf4-3bc83aae8f2f` (2026-12-29): `lean-verification-and-module-cards` incubation
- `cbb7ab69-44a6-4e9d-9113-f83d1a0941ae` (2026-12-30): `workflow-context-simplification` incubation
- `9236b675-1daa-47fd-9833-6603100aaf73` (2026-12-30): This defect-audit & incubation conversation (raw extracts persisted in its `scratch/` folder)
- Home Repo `Skill Review` records: `C:\Projects\workflow-home\skill-review\ledger.md` (`C01`–`C27`, notably confirmed `C01` & watching `C18`) and `C:\Projects\workflow-home\skill-review\review-record.json`

## Open Threads
- **Shared helper packaging under `core/`:** Verify copy-layout and Home-layout import boundaries for the 4 shared primitives and decide which highest-churn existing scripts migrate first alongside new scripts.
- **Locked-test impact sweep scope:** Test static target-`Files` -> locked-test matching against `P46`, `P47`, `P53`, and `P56` to confirm high recall with compact candidate lists.
- **`Late Fix` circuit-breaker rules:** Confirm exact stop trigger (`no unplanned new production files`, max 2 `Late Fix` rounds) and handoff wording back to `/work-planner`.

## Pick Up Here
- Verify the `core/` copy-layout/Home-layout import boundary for the 4 shared platform helpers (`safe-git`, `paths`, `text`, `exec-chunk`) and backtest the locked-test impact sweep heuristic on `P46`/`P47`/`P53`/`P56` before graduating for Slot 2.
