# Incubation - Workflow Context Simplification

Status: graduated
Started: 2026-12-29
Updated: 2026-12-30

## Spark
- Prompted by applying Anthropic's Claude 5 context-engineering guidance (*"unhobble newer models; delete old-model guardrails"*) and Vercel's passive-context evals (*"compressed always-loaded context beat active skill retrieval"*) to `Personal.Workflow`.
- Observed problem: `Personal.Workflow`'s feedback loop (`Skill Review`, `work-planner`, locked prose-marker tests) has been almost strictly additive across 56+ `Phase`s. Even where `Skill Review` already has a `Fix Filter` (R57), it runs only after failures, never across normal `Feature` delivery. Meanwhile `pull-work/SKILL.md` grew to `63.3 KB` (`54.6 KB` on Dec 29), `work-planner/SKILL.md` to `50.9 KB` (`40.8 KB` on Dec 29), `PHASE-FORMAT.md` to `22.1 KB`, and 92 `workflow-core` test files assert on real `core/` markdown files, creating a one-way ratchet against simplifying prose and driving 17% of all historical defects (prose monolith drift).
- Goal: execute a tight, **pure subtraction & compression pass** (confirmed **Queue Slot 1** after `lean-verification-and-module-cards`) that shrinks skills under Copilot CLI's 20 KB read cap, unblocks prose-marker churn for every downstream `Feature`, scopes the `PreToolUse` hook matcher, and adds zero new workflow scripts. *(Split on 2026-12-30: the 2 optional heavy-ritual wrappers, live structural `/health` scans, and large Bash output filtering moved to `.workflow/incubations/workflow-health-checks.md` [Slot 4]; `land.mjs` `Phase-Metrics:` trailers and 3-tier CLI reporting moved to `.workflow/incubations/git-native-phase-metrics.md` [Parked / Off-Queue].)*

## Current Mental Model
- **Pure Subtraction & Compression Pass (Slot 1 — Zero New Workflow Scripts):**
  1. **Unblock prose-marker tests:** Extend the `Tracked Doc` principle to `SKILL.md`, `.agent.md`, and skill `references/*.md`. Keep 100% of script/hook behavior tests plus one small structural integrity suite (valid frontmatter, referenced paths exist), and retire brittle line-shape tests on `pull-work` and `work-planner` (leaving other skills to opportunistic cleanup when touched).
  2. **Compress long skills in place (no link-routers):** Compress `pull-work/SKILL.md` (`63.3 KB -> ~10–15 KB`) and `work-planner/SKILL.md` (`50.9 KB -> ~10–12 KB`) in place into tight bullets — under Copilot CLI's 20 KB single-read cap, zero LLM `Read` decision points, zero `skill-review` snapshot churn, and lower Claude Code mid-phase compaction eviction.
  3. **Craft rubric + dead-info cleanup (with "Chesterton's Fence" protection):** Keep [ADR 0002](../adr/0002-home-layout-core-paths-via-workflow-home.md) (`Core paths:`) and keep `junior-engineer` and `senior-engineer` self-contained. Never weaken deterministic script/hook/locked-test guardrails; remove *prose* only when code/hooks already cover it (e.g., `sleep`/`git archive` denial text already carried by `guard-locked-tests.mjs`), the flow is retired (`onboard-project`, `PHASE-FORMAT.md` dead fields), or live evidence shows our models don't need it. Add a short 5–6 bullet `Code quality` rubric to both engineer agents, clean up drifted/duplicated prose (`Planning Sweeps` `git status` grep, `core/agents/README.md`, `planner.agent.md` `TodoWrite`, `core/user-interaction.md` typo), and delete `core/skills/onboard-project/`.
  4. **Hook/config hygiene:** Add a `PreToolUse` tool `matcher` in `core/claude-settings.json` and `home/launch.mjs` (`home-repo-workflow`) so `Read`/`Grep`/`Glob` stop spawning Node on Windows; park per-product `enableArtifact` (for future UI/web `Project Repo`s) in `deferred-workflow-quality.md`.

```text
  [Slot 1: workflow-context-simplification — Pure Subtraction & Compression]
   1. Retire 92 prose-marker tests (keep 100% behavior tests + 1 structural suite)
   2. Compress pull-work (63 KB) & work-planner (51 KB) in place -> ~10-15 KB
   3. Delete onboard-project (0 uses) & dead PHASE-FORMAT fields + 6-bullet craft rubric
   4. Add PreToolUse tool matcher (cut ~18,317 hook spawns / 3 days on Windows)
                    |
                    +--> Zero new scripts (avoids Git/path churn before Slot 2 helpers)
                    +--> Unlocks clean SKILL.md edits for Slot 2 (defect-reduction),
                         Slot 3 (archival), Slot 4 (health-checks), Slot 5 (antigravity)
```

### Verified Local Evidence (Observed 2026-12-29 to 2026-12-30 at `main` `0ef1975`)
- **Claude Code `/doctor` + `/usage` check (observed 2026-12-30 across 50 sessions, Dec 27–30):**
  - `workflow-stack` plugin (`PreToolUse` hook): **18,317 invocations** across 50 sessions (~366/session; at ~0.4–0.7s per Windows Node spawn, ~2–3.5 hours of overhead in 3 days).
  - `onboard-project`: **0 uses** total since install.
  - `AGENTS.md`: `~360` est. tokens — *"Keep, already lean"*; zero setup errors.
  - `test-author`: confirmed on Sonnet medium (do not downgrade to Haiku).
  - `/usage` flagged **208 Bash outputs >= 12k tokens** (`11%`, *"Filtering test and log output would help most"*) — handed off to Slot 4 ([workflow-health-checks.md](./workflow-health-checks.md)) rather than adding scripts to Slot 1.
- **Skill & reference footprint** (measured across `core/skills/` and `core/agents/`):
  - `core/skills/pull-work/SKILL.md`: **63.3 KB** at `0ef1975` (`54.6 KB` / 8,533 words on Dec 29; 0 `references/` files).
  - `core/skills/work-planner/SKILL.md`: **50.9 KB** at `0ef1975` (`40.8 KB` / 6,511 words on Dec 29) + `PHASE-FORMAT.md` (**22.1 KB** at `0ef1975`; `18.7 KB` on Dec 29, including 6 legacy mutation fields explicitly marked unused, a legacy `{regression-exclude}` paragraph, and lines duplicating `pull-work` dispatch/fixture checks).
  - `core/skills/skill-review/SKILL.md`: **15.4 KB** (2,337 words, 0 `references/` files).
  - `core/skills/onboard-project/SKILL.md` + 3 references: still reference retired `CONTEXT.md`, `UBIQUITOUS-LANGUAGE.md`, `PRD.md`, `prd-writer`, and `qa-design`; only 2 tests (`p01-s03`, `p18-s01`) mention the path.
  - Longitudinal defect audit (2026-12-30, see `pull-work-defect-reduction.md`): scattered prose monolith drift accounted for **24/139 (17%)** of all defects across 103 `Phase`s (`10/66` in Dec 22–30).
- **Actual markdown-assertion test footprint** (scanned across all 865 `.test.mjs` files on Dec 29–30):
  - `workflow-core` (294 files): **73** real-markdown-only files + **19** mixed (script + real-markdown) = **92 files** asserting on real `core/` markdown files (the "327" figure in `deferred-workflow-quality.md` included `skill-review` fixtures creating temp `SKILL.md`s inside `tempRepo`).
  - `skill-review` (110 files): 8 real-markdown-only + 9 mixed = **17 files**.
  - `home-repo-workflow` (77 files): 2 real-markdown-only + 2 mixed = **4 files**.
  - Inspected examples (`p06-s06.test.mjs`, `p49-s12.test.mjs`) confirmed `hasLine(sec, [a, b, c])` tests force multiple rules onto single 300-word lines and lock paragraph order/wording.
- **Hook & config drift checks** (observed in `core/claude-settings.json`, `home/launch.mjs`, `core/hooks/scripts/guard-locked-tests.mjs`, `core/agents/planner.agent.md`, `core/agents/README.md`, `core/tools/skill-review/src/skill-version.mjs`, `.workflow/specs/skill-review-spec.md`):
  - Both `core/claude-settings.json` (line 92) and `home/launch.mjs` (line 202) register `PreToolUse` with no `matcher`, spawning Node on every `Read`/`Grep`/`Glob` (~380–700ms/call on Windows per `docs/research/claude-guard-locked-tests-hook-failures.md`), even though `guard-locked-tests.mjs` only inspects edit and shell tools.
  - `Fix Filter` (`.workflow/language.md` line 55, `skill-review-spec.md` R57, `skill-review/SKILL.md` lines 65–68) applies only inside `Skill Review` `part change` `Cause`s, not during ordinary `Feature` `Phase`s.
  - `planner.agent.md` (line 5) still lists `'todo', 'TodoWrite'` while `core/claude-settings.json` denies `TodoWrite`; `core/agents/README.md` drifted from `.agent.md` frontmatter; `skill-version.mjs` snapshots only `SKILL.md` + `user-interaction.md`.

## What Fits vs. What Clashes

| Dimension | External / Initial Idea | Our Context & Take |
| --- | --- | --- |
| **Rules -> Judgment** (Anthropic) | Delete >80% of worst-case rules; rely on Claude 5 judgment | **Apply with Chesterton's Fence:** keep deterministic script/hook guardrails (we run mid/cheap models and multiple Harnesses too); remove redundant prose and dead legacy text, and add a short craft rubric. |
| **Progressive Disclosure vs. Passive Context** (Anthropic vs. Vercel) | Anthropic: split skills into linked trees. Vercel: compressed always-loaded context (40 KB -> 8 KB) hit 100% vs 53–79% for active skill retrieval | **Compress in place:** keep `pull-work` and `work-planner` single-file (~10–15 KB, under Copilot's 20 KB cap), avoiding active-retrieval fragility, compaction eviction, and `skill-version.mjs` churn. |
| **Auto-Memory & Built-in Tools** (Anthropic) | Use Claude Code auto-memory & artifacts | **Keep auto-memory off:** breaks cross-`Harness` relay and Git auditability. Park `enableArtifact` in `deferred-workflow-quality.md` until a UI/web `Project Repo` exists. |
| **Bundling scripts & dashboards here** | Build ritual wrappers + `/health` dashboard + `land.mjs` trailers + Bash output filtering in this same `Feature` | **Clashes (bloats cleanup & hits Git/path churn):** spun wrappers, live `/health` scans, & Bash output filtering out to Slot 4 (`workflow-health-checks.md`) and metrics trailers out to `git-native-phase-metrics.md` so Slot 1 creates zero new `.mjs` scripts. |
| **ADR 0002 (`Core paths:`)** | Eliminate all cross-file duplication | **Keep ADR 0002:** standalone skills need `Core paths:` for byte-equal Home installs without touching `Project Repo`s. |

## Tensions & Tradeoffs
- **Confirmed queue slot (Slot 1):** Runs directly after `lean-verification-and-module-cards` (`workflow-core` P57 + `skill-review` P18) and ahead of Slot 2 (`pull-work-defect-reduction`), Slot 3 (`git-backed-archival-and-retrieval`), and Slot 4 (`workflow-health-checks`) so every downstream `Feature` edits lean ~10–15 KB skills with zero prose-marker churn.
- **`PreToolUse` hook `matcher` placement:** Touches `home-repo-workflow` (`home/launch.mjs`) alongside `workflow-core` (`core/claude-settings.json`); keep as a clean multi-`Product` `amend` in `/brain-storm`.
- **Simplest 80/20 baseline:** Already trimmed to the 80/20 core — retire `pull-work`/`work-planner` prose-marker tests + 1 structural suite, compress `pull-work/SKILL.md` and `work-planner/SKILL.md` in place, strip dead `PHASE-FORMAT.md` fields, delete `onboard-project`, add the 6-bullet engineer craft rubric, and add the `PreToolUse` matcher.
- **Assumptions to verify in `/brain-storm` / planning:**
  - Whether compressing `pull-work/SKILL.md` (`63.3 KB`) and `work-planner/SKILL.md` (`50.9 KB`) in place hits ~10–15 KB without dropping any load-bearing rule.
  - Whether Claude Code and Copilot CLI accept the same `PreToolUse` tool `matcher` regex without silently failing open (requires live probe before locking/shipping).

## Sources
- [The new rules of context engineering for Claude 5 generation models](https://claude.dev/blog/the-new-rules-of-context-engineering-for-claude-5-generation-models/) (Thariq Shihipar, Anthropic, Jul 24, 2026) — deleting >80% of system prompt for Claude 5; 6 Then -> Now shifts; `/doctor`.
- [AGENTS.md outperforms skills in our agent evals](https://vercel.com/blog/agents-md-outperforms-skills-in-our-agent-evals) (Vercel) — active skill retrieval scored 53% (unprompted, 56% never invoked) and 79% (explicitly instructed) vs. 100% for a compressed always-loaded 8 KB passive context index (down from 40 KB).
- Live Claude Code `/doctor` + `/usage` run (2026-12-30, 50 sessions Dec 27–30): `workflow-stack` hook 18,317 uses; `onboard-project` 0 uses; `AGENTS.md` ~360 tokens; `test-author` Sonnet medium confirmed; 208 Bash outputs >= 12k tokens handed off to Slot 4.
- Local repo evidence & companion incubations:
  - `core/skills/{pull-work,work-planner,onboard-project,skill-review}/SKILL.md`, `core/skills/work-planner/references/PHASE-FORMAT.md`
  - `core/agents/{junior-engineer,senior-engineer,planner}.agent.md`, `core/agents/README.md`, `core/user-interaction.md`
  - `core/claude-settings.json`, `home/launch.mjs`, `core/hooks/scripts/guard-locked-tests.mjs`, `core/tools/skill-review/src/skill-version.mjs`
  - `core/tools/workflow-core/tests/acceptance/{p06-s06,p49-s12,p50-s04}.test.mjs`
  - `.workflow/language.md`, `.workflow/specs/skill-review-spec.md` (R57), `.workflow/adr/0002-home-layout-core-paths-via-workflow-home.md`
  - `.workflow/incubations/workflow-health-checks.md` (Slot 4 — spun-out live structural `/health` scans, 2 ritual wrappers, & large Bash output filtering)
  - `.workflow/incubations/git-native-phase-metrics.md` (Parked — spun-out `Phase-Metrics:` landing trailer & 3-tier CLI renderer)
  - `.workflow/incubations/pull-work-defect-reduction.md` (Slot 2 — defect audit showing 17% prose-drift defect share)
  - `.workflow/incubations/deferred-workflow-quality.md` (parks `enableArtifact`)
  - `docs/research/{pull-work-session-review-p06,pull-work-session-review-p34-p35,claude-phase-time-and-slicing-review,phase-slicing-and-rework-antigravity,agent-tiering-and-lead-engineer-review,claude-guard-locked-tests-hook-failures}.md`

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** One tight, zero-new-script subtraction and compression `Feature` (**Queue Slot 1**, spanning `workflow-core` and `home-repo-workflow`) that unblocks prose-marker test churn, shrinks `pull-work` and `work-planner` under Copilot CLI's 20 KB read cap, removes dead legacy files/fields, adds a short engineer craft rubric, and scopes the `PreToolUse` hook matcher to stop firing `workflow-stack` on read-only tools (~18,317 spawns / 3 days).
- **Keeping (in scope):**
  - Retire brittle line-shape markdown-marker tests on `pull-work` and `work-planner`, retaining 100% of script/hook behavior tests plus 1 compact structural integrity suite.
  - Compress `pull-work/SKILL.md` (`63.3 KB -> ~10–15 KB`) and `work-planner/SKILL.md` (`50.9 KB -> ~10–12 KB`) in place (no link-routers).
  - Delete `core/skills/onboard-project/` (`0` uses), strip dead `PHASE-FORMAT.md` fields, fix drifted prose (`core/agents/README.md`, `planner.agent.md` `TodoWrite`, `core/user-interaction.md` typo), and add a 5–6 bullet `Code quality` rubric to `junior-engineer` and `senior-engineer`.
  - Add a `PreToolUse` tool `matcher` in `core/claude-settings.json` and `home/launch.mjs` (`home-repo-workflow`).
  - Keep `ADR 0002` (`Core paths:`), self-contained engineers, auto-memory off, `test-author` on Sonnet medium, and all deterministic script/hook guardrails intact.
- **Rejected / spun out (out of scope):**
  - Progressive-disclosure link-router splits for skills, Claude auto-memory, weakening deterministic hooks/locked tests, downgrading `test-author`, and building any new workflow `.mjs` scripts in Slot 1.
  - Spun out to dedicated incubations: Slot 2 (`pull-work-defect-reduction.md`), Slot 4 (`workflow-health-checks.md` — live `/health` scans, 2 ritual wrappers, & filtering 208 >=12k-token Bash outputs), Parked (`git-native-phase-metrics.md`), and `enableArtifact` (`deferred-workflow-quality.md`).
- **Main questions for `brain-storm`:**
  1. Exact scope and pass criteria for the 1 structural integrity suite replacing the 92 prose-marker tests (and confirming other skills' markdown tests stay untouched until edited).
  2. Verification criteria ensuring in-place compression of `pull-work/SKILL.md` and `work-planner/SKILL.md` preserves every load-bearing workflow rule under 15–20 KB.
  3. Exact `PreToolUse` tool `matcher` coverage across both Claude Code and Copilot CLI (backed by a live fail-safe probe).
- **Handoff:** `/brain-storm from .workflow/incubations/workflow-context-simplification.md`
