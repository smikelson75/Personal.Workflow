# Incubation - Carry-Forward Routing & Cross-Plan Ordering

Status: graduated
Started: 2026-12-01
Updated: 2026-12-02

## Spark
- Triggered by a real `skill-review` P15 loop observed in local Claude Code Conversation Logs (`3b885464`, `4bf72f5f`, `62cfda69`, `d19b0ca7`): `/work-planner skill-review` saw remaining work waiting on `behavior-spec` in Carry-forward and moved to close the plan; `/behavior-spec skill-review` then exited with no changes because `behavior-spec/SKILL.md` (`:20-30`) forbids reading `.workflow/plans/`; the Developer had to copy-paste two Carry-forward items manually into `/behavior-spec` (and a third differently worded `behavior-spec` item in `skill-review/plan.md` was missed).
- A related pain surfaced in the same audit: when Carry-forward items point across Plans or to `brain-storm`, the Developer had to guess which product and skill to run first.
- Follow-up root-cause question raised before designing any router: **why do Carry-forward items exist in the first place?** Are agents failing to inspect the code or explore the repo properly upstream, can these be prevented before they ever become Carry-forward, or is Carry-forward irreducible and in need of routing?

## Current Mental Model
- **Full-history archaeology across all 6 `.workflow/plans/*/plan.md` files (verified via `git log` across the entire repo history; ~44 distinct Carry-forward bullets ever recorded: 0 in `calc-repl-walkthroughs`, 0 in `glossary-alignment`, 8 in `home-repo-workflow`, ~28 in `skill-review`, 2 in `workflow-check`, 6 in `workflow-core`):**
  - `PLAN-FORMAT.md:27-29` originally defined `## Carry-forward` narrowly for **intra-plan cross-phase reminders** (`P03: ...`) that survive fresh `/pull-work` sessions. Because no other bucket existed, three other very different things accumulated there.
  - Across the full history, Carry-forward splits into **two fundamentally different halves**:
    1. **Structural / irreducible Carry-forward (~60% of historical items):** exists *by design* of phased delivery, not because an agent missed something:
       - *Intentional multi-phase staging handoffs:* e.g., `skill-review` P07->P10 ("retire old `prepare`/`slice`/`finish` in P10"), `workflow-core` P06->P07 ("delete `coder.agent.md` only in P07 after other plans reconcile"), `home-repo-workflow` P04->P05 ("keep `.claude\skills` and `.claude\agents` in P05's README rewrite").
       - *Manual / live-Harness checks automated tests cannot run:* e.g., `skill-review` `Q-plain-pick` live Harness runs, known-answer Deep Reviews before `/skill-review setup`, `home-repo-workflow` live trusted-folder hook probes, `workflow-check` Home Repo sync, `workflow-core` observational `Q-context-zone`.
       - *Genuine emergent discoveries (small unavoidable tail):* e.g., `skill-review` P10 `[R52-11]` failing when a random temp folder contained `k3`; `workflow-core` P06 `code-review` spotting a low-confidence `git mv -f` edge case in `card-check.mjs --revert`; `fixture-leak.mjs` false-positiving on markdown-only Cards once P06 ran them.
    2. **Preventable upstream leaks (~40% of historical items—and nearly all of the painful "go back to `behavior-spec` / `brain-storm` / other plan" loops):** caused by **four verified instruction and exploration blind spots** before coding ever starts:
       - *Blind spot 1 — Shallow code grounding that never traces to a live Product Interface:* in `skill-review` P14 (`artifact-reread`, R112), `brain-storm` (`context-2026-12-01-0907.md:13`) cited `src/handoffs.mjs:219` without checking whether anything displayed the flag after P10 retired the old command. Worse, in `behavior-spec` (`df220897` L203–L218), the agent *actually grepped* callers of `handoffs.mjs`, got only `approve.mjs:10` and `review-input.mjs:7` with zero matches on `flags`, and moved on without opening `approve.mjs`—writing a spec example (`when the Handoff check runs`) naming no live Product Interface.
       - *Blind spot 2 — Under-inspecting real external formats and existing renderers:* `behavior-spec/SKILL.md:30` cautions agents to read code sparingly. In `824743f4` L144–L172 (R105), `behavior-spec` grepped Claude Code logs only for `"model":` and `"effort":`, never checking how `/model` and `/effort` commands appear as `user` records or how `transcript.mjs` renders them—so it assumed Developer-typed text stayed verbatim, creating a leak only caught at P13 `code-review` (`4229450a` L928–L980).
       - *Blind spot 3 — Single-product tunnel vision (no cross-spec or repo-baseline check):* `behavior-spec/SKILL.md:20-26` reads only `.workflow/language.md`, this product's session chain, and this product's spec—never sibling `.workflow/specs/*-spec.md` files or repo-wide failing tests. That let `home-repo-workflow` R44 directly contradict `workflow-core` R22 (`b5a3270`), and left `[R29-01]`, `[R42-05]`, and `[R47-03]` carrying across 9 phases of `skill-review` (P07–P15) and blocking `/fix-cause` R70.
       - *Blind spot 4 — Per-requirement / per-phase tunnel vision (missing cross-requirement and retry-exhaustion checks):* `behavior-spec` checks requirements mostly one by one, missing contradictions *within the same spec* (`skill-review` P12 G1: R72 undo vs. R78 shared commit; G2: R68 `Change to consider:` vs. R78/R76 records; P12 STE failure after 3 rewrites; `workflow-check` P06 duplicate `Retired by` lines). Likewise, `work-planner` plans one phase at a time without checking what later-phase requirements expect from data shapes pinned in earlier phases (P11 ended by dumping 4 P12 Carry-forward items at once in `5916734`).
- **Strategic reframe (tentative):** **Prevention first, lightweight routing second.**
  - Tightening upstream verification (interface-reachability grounding, real-artifact inspection, sibling-spec/baseline check, cross-requirement + retry-exhaustion self-check, and forward-phase data-contract check in planning) should eliminate most expensive "re-open spec after building" loops.
  - Because phased staging notes, manual/live probes, and a small emergent tail are *genuinely irreducible*, Carry-forward will not drop to zero—so lightweight typed separation and deterministic routing still pay off, while likely removing the need for a heavy cross-plan dependency engine.

```text
  Where Carry-Forward Actually Comes From (observed across all 6 plans)

  A. PREVENTABLE UPSTREAM LEAKS (~40%, drives painful back-routing)
     [brain-storm / behavior-spec]
       |-- shallow code grounding (dead internal flag not traced to UI/CLI)
       |-- real log/renderer not checked (assumed rule contradicts format)
       |-- sibling specs / repo baseline unread (cross-product collision)
       |-- single-req & single-phase checks (cross-req / retry-limit gaps)
       v
     Caught late in work-planner or code-review -> costly rework loop
     --> FIX UPSTREAM so these rarely become Carry-forward at all

  B. IRREDUCIBLE BY-DESIGN ITEMS (~60%, normal phased delivery)
     [work-planner / pull-work]
       |-- intentional multi-phase staging (P0N -> P0N+k handoffs)
       |-- Developer manual / live-Harness probes (not unit-testable)
       |-- small emergent tail from real runs / code-review
       v
     --> KEEP SEPARATED & LIGHTLY ROUTED (deterministic extract + manual bucket)
```

### Session 2 (2026-12-02): Doubtful review findings and the "way forward" rule

- **New Developer principle (agreed):** *every Carry-forward item must have a way forward.* Carry-forward today only promises that something is remembered, not that anyone acts on it. It should become a queue where each entry has an owner and an exit.
- **Live case, the closed `skill-review` plan:** `8f74e1a` set `Next: done` while `plan.md` `## Carry-forward` (`:54-59`) still held 5 items with no reader: the P15 `spawnSync` edge cases, the Q-plain-pick and P12 Developer actions, `[R29-01]`/`[R42-05]`/`[R47-03]` (blocking every real `/fix-cause` pick through R70), and the STE-after-3-rewrites gap ("Needs `behavior-spec`"). This is the "items in `done` plans silently vanish" tension, observed for real.
- **"Emergent tail" splits in two:** confident late findings (already have card paths) vs. *doubtful* findings ("maybe real"), which no rule covers, so they fall into Carry-forward as prose.
- **Traced in the logs, how the P15 doubt reached Carry-forward (not a downgrade):**
  - `code-review` subagent (`a29656f3…/subagents/agent-ac3eff6c99b12dc05.jsonl`, `claude-sonnet-5-5`) returned `findings: none`, which obeys `code-review.agent.md:21` ("When you are not sure a defect is real, leave it out"). It then added a notes section, "Edge cases I left out (not high-confidence)", with the 1 MB cap and the uncommitted-Handoff undercount.
  - `pull-work` (`a29656f3….jsonl`, 04:24:52Z) copied them verbatim as "the reviewer's two minor notes" into Carry-forward. That is a fifth action, not in the classification table (`pull-work/SKILL.md:112-117`), and the bullet names no target phase, which breaks `PLAN-FORMAT.md`'s `P03: ...` format.
  - The closing `work-planner` run (`c0e71b80`) read `plan.md` but no visible assistant text addressed the bullet before `Next: done`.
  - Takeaway: "leave it out" is the rule that throws away exactly the findings that should be proven. A stricter reviewer would have left no trace at all.
- **High-confidence path (for contrast):** a spec-violating finding becomes a build card owning a new scenario with `Next: phase review PNN`; an untestable one becomes a `fix` card with the full suite as `Done when`. Either way the phase cannot close until it is fixed. Confidence alone separated "fix before closing" from "parked forever".
- **Agreed direction for doubtful findings:** tighten the reviewer rule so a finding must come with a **concrete failing input** (no input, no finding). Then **test-author writes the test and it is run**: if it fails, the defect is confirmed and becomes a fix card with that test; if it passes, it is recorded as "checked, holds". The test replaces the confidence filter. `pull-work`'s P15 review prompt already asked for "a concrete failing input" per finding.
- **Proposed, not yet agreed: a proof ladder for when a test costs too much.**

```text
  doubt with a failing input
     1. cheap to test?            -> test-author writes it, run it        (agreed)
     2. test too costly?          -> measure reachability on real data
          |- far out of reach     -> "checked, holds" + number + revisit trigger
          '- within reach         -> go to 3
     3. fix cheaper than proof?   -> fix card, full suite as Done-when
```

- **Worked example of the ladder on P15 (observed in `handoffs.mjs` and the repo, 2026-12-02):**
  - Revision count (`handoffs.mjs:153`, `git log --format=%cI`, ~26 bytes per commit): overflowing Node's default 1 MB `spawnSync` cap needs about 40k commits to one Handoff file; `skill-review-spec.md` shows 6 (no `--follow`). Inference: out of reach, so step 2 gives "checked, holds".
  - A related doubt the reviewer missed: `gitOut` (`handoffs.mjs:239`) also runs `git show <commit>:<rel>` (~`:384`) under the same cap. An overflow returns `null`, so the Handoff text silently goes missing. The largest spec is `skill-review-spec.md` at 108 KB, about 10x headroom. Proposed step 3: a fix card (explicit output cap plus fail-loud).
- **Open friction:** `skill-review` has `Tests locked: f2540de`, so adding a proof test after the lock goes through the test-fix and lock rules, and on a `done` plan nothing reopens work.

### Session 3 (2026-12-02): Prevention pass shaped & Carry-forward closing-gate order

- **Prevention first (tentative working shape across `brain-storm`, `behavior-spec`, `work-planner`):**
  - **`brain-storm` (`SKILL.md:19-28,102`):** `extend`/`amend` is not a useful cost guardrail because almost every post-v1 change is `extend` or `amend`. Instead, scope the existing `explore` subagent (`<=300` words) to trace only the *referenced existing behavior/artifact* to its live Product Interface, and add a touchpoint-scoped check against sibling specs.
  - **`behavior-spec` (`SKILL.md:20-30,62-84`):**
    - Require every Given/When/Then example to invoke a verified entry point in `Product Interfaces`.
    - Inspect real external format samples and existing renderers when a rule makes claims about them.
    - **Sibling-spec lookup is grep-first, never full read:** observed in `.workflow/specs/*.md` (2026-12-02), the 6 Behavior Specs total **~255 KB (~2,000 lines)** (`skill-review-spec.md` alone is **108 KB / 792 lines**). Search sibling specs by shared touchpoints (paths, commands, Product Interfaces, Glossary terms) and open only matching `R#` / `Product Interfaces` / `External Constraints` sections.
    - Sharpen `Self-Check` with cross-requirement conflict checks on shared artifacts and terminal failure outcomes for bounded retries/loops.
  - **`work-planner` (`SKILL.md:72-86,129`):** Start light—forward-phase contract peek on shared persisted shapes pinned in the current Phase + surface cross-plan baseline failures early—then evaluate in real runs before adding heavier mechanics.
- **Sibling-spec collision handling & 2+ product ordering (tentative working shape):**
  - Verified in `CONTEXT-FORMAT.md` and `workflow-check-spec.md`: `.workflow/sessions/` has no `Product:` header and already shares one global `R#` namespace; `Builds on:` accepts multiple Session files (`structure/link-format`), and `amend` may restate any ancestor `R#`. Only `brain-storm` writes Sessions; `behavior-spec` stays read-only on Sessions.
  - **Explicit ordering rule (Developer requirement):** Whenever 2 or more products are affected, the skill must state the run order and why (needs-first when one depends on the other), or explicitly state that any order works—never leave the Developer guessing.

```text
  Collision with sibling spec (Product B) while working on Product A

  Caught in brain-storm:
    Call it out loud + state order ("B before A because..." or "any order works")
      |-- Fix B first -> draft prompt for /brain-storm (Product B)
      '-- Settle both -> one amend context-*.md (Builds on both, target product named per R#)
                         -> draft /behavior-spec prompts in stated order

  Caught in behavior-spec (read-only on Sessions):
    Call it out loud + state order
      |-- Changes an R#    -> redirect to /brain-storm with drafted prompt (A & B)
      '-- Spec detail only -> escalate Contradiction + draft prompt for /behavior-spec B
```

### Session 4 (2026-12-02): Complete Carry-forward map & closing-gate model

- **Item 2 — Developer manual notes split into two non-Carry-forward buckets:**
  - *Casual smoke checks* (e.g., `skill-review/plan.md:56`, P13 `Q-plain-pick`): **not** Carry-forward and **not** tracked. Surface once in the Phase/Plan completion brief ("go run this"); pass requires no edit or commit, and failure already reopens a `done` Plan via `/work-planner <slug> bug: <description>` (`work-planner/SKILL.md:116-123`). This eliminates the clean-tree check-off problem (`route.mjs:208-222`).
  - *Known-answer live Harness checks* (e.g., `skill-review/plan.md:57`, P12 `R56`/`R75`/`Q-recall`/`Q-false-alarms`, currently marked `Not expressible` in `phase-05.md:21` and `phase-10.md:22`): these are **not** manual prose notes—they point to a separate **opt-in live workflow E2E test capability** (isolated temp `WORKFLOW_HOME`, outside the fast per-Card Gate, same or lower token cost than running by hand, eliminating the `setup`/`O13`/`C01` ordering footgun in `skill-review-spec.md:392-425,756`). Parked as its own separate future effort outside this graduation.
- **Items 3 & 4 — Cross-plan failing tests & rare late spec gaps block `Next: done` with copy-paste cleanup steps:**
  - Upstream Prevention should eliminate most of these, not 100%. Rather than building cross-plan automation before seeing post-tightening frequency, keep the Plan **open** (never `Next: done`) whenever unresolved cross-plan failures or late spec gaps remain, and have `/work-planner <product>` print ordered, needs-first, ready-to-copy-and-paste chat prompts (with black-box phrasing for `/behavior-spec <product>` so `behavior-spec/SKILL.md:30` keeps its strict no-`plans/` isolation, and naming the owning skill/product for cross-plan failures).
  - When the Developer finishes those steps and re-runs `/work-planner <product>`, Reconcile + suite checks verify what cleared, print any remaining steps, or clear the blockers and close to `Next: done`.
- **Item 1 — Doubtful `code-review` notes use the Session 2 proof ladder (blocks closing):**
  - Do not rely on `code-review` guessing confidence or parking "minor notes" in `## Carry-forward`. Require a concrete failing input and run the 3-step proof ladder before closing:
    1. Cheap to test -> write and run a **probe test first**; if it passes, discard the probe and record `"checked, holds"` without touching `Tests locked`; if it fails, route through the existing confirmed-defect Card path.
    2. Test too costly -> measure reachability on real data (`far out of reach` -> `"checked, holds"` + number + revisit trigger; `within reach` -> step 3).
    3. Fix cheaper than proof -> `fix` Card with full suite as `Done when`.
- **Single-writer ownership preserved:** `work-planner` remains the sole writer of `plan.md`, and no `done` Plan ever closes with orphaned Carry-forward items.

```text
  Unified Way-Forward Map (every former Carry-forward kind has an owner and exit)

  1. Intra-plan staging (P0N -> P0N+k)       -> ## Carry-forward -> cleared by work-planner in P0N+k
  2. Casual smoke checks (e.g., P13)         -> wrap-up brief only (never in Carry-forward; bug: on fail)
  3. Live Harness known-answer (e.g., P12)   -> parked separately (opt-in live workflow E2E tests)
  4. Cross-plan failures & late spec gaps    -> Plan stays open (not done) -> ordered copy-paste chat steps
                                                -> Developer returns with /work-planner <product> to close
  5. Doubtful code-review edge cases         -> concrete failing input + Session 2 proof ladder
                                                (probe-first on Step 1; resolved before closing, never parked)
```

## What Fits vs. What Clashes

| Dimension | Initial Framing (Routing-Only) | Graduated Framing (Prevention First + Way-Forward Closing Gate) |
| --- | --- | --- |
| **Root problem** | Treated all 14 active Carry-forward items as a routing/ordering problem. | Splits ~60% structural phased/manual items from ~40% preventable upstream leaks; tighten upstream first so rework loops rarely happen. |
| **Code inspection upstream** | Assumed `behavior-spec` stayed out of code properly and just needed Carry-forward fed back to it. | Observed `df220897` and `824743f4` show `behavior-spec` *already reads code/logs* (`SKILL.md:30`), just too narrowly—stopping before tracing an internal flag to a live Product Interface or inspecting actual command records/renderers. |
| **Cross-product collisions** | Focused on building a cross-plan dependency router after collisions land in `plan.md`. | Touchpoint-scoped grep across `.workflow/specs/*.md` (never full-read all ~255 KB). Call collisions out loud with explicit run order (or "any order works") and drafted prompts; `brain-storm` may write a multi-product `amend` Session naming target product per `R#`, while `behavior-spec` stays read-only on Sessions. |
| **Stage isolation & "Special Master"** | Debated an LLM sanitizer to pass `plan.md` items back to `behavior-spec`. | Rejected Special Master and kept `behavior-spec/SKILL.md:30` blind to `.workflow/plans/`. Rare remaining spec gaps hold the Plan open and print a black-box copy-paste prompt for `/behavior-spec <product>` in chat. |
| **Developer manual actions** | Mixed into `## Carry-forward` alongside planner notes and spec gaps; debated building a pass-check tracker. | Dropped tracking completely: casual smoke checks print once in the wrap-up brief (untracked; failures use `/work-planner <slug> bug: ...`), while live Harness known-answer checks point to a separate opt-in live workflow E2E capability. |
| **Cross-plan failing tests** | Skipped as `Known failures` while Plan closed to `Next: done`. | Block `Next: done`; Plan stays open and prints ordered copy-paste cleanup steps so the Developer clears them and returns with `/work-planner <product>` to close. |
| **Doubtful review findings** | Reviewer drops anything unsure; leaked notes get parked as prose in Carry-forward. | Concrete failing input + Session 2 proof ladder (probe-first so passing checks avoid `Tests locked` churn); blocks closing and never parks prose in Carry-forward. |
| **`plan.md` ownership** | Unclear who clears routed Carry-forward items. | `work-planner` stays the sole writer of `plan.md`; `done` Plans never retain orphaned Carry-forward items. |

## Tensions & Tradeoffs
- **Upstream thoroughness vs. token cost & stage creep:** Asking `brain-storm` / `behavior-spec` to trace interfaces, grep sibling specs, and inspect real external formats prevents expensive rework tokens, but must stay *targeted black-box verification* (never implementation design or full-repo surveys).
- **Single-phase planning vs. whole-spec foresight:** `work-planner` plans one phase at a time to stay lean; a light forward-phase peek on shared persisted shapes avoids multi-item phase-end dumps without turning into waterfall design (observe real runs before hardening further).
- **Manual copy-paste cleanup steps vs. cross-plan automation:** Printing ordered copy-paste chat prompts on an open Plan intentionally avoids heavy cross-plan automation until post-tightening data shows how often Items 3 & 4 still happen.
- **Proof cost vs. certainty (Session 2 proof ladder):** Running the 3-step proof ladder costs more tokens than dropping doubts, but addresses returned edge cases systematically without leaving unverified prose behind. Probe-first on Step 1 avoids touching `Tests locked` for false alarms; Step 2 requires a measured number plus a revisit trigger so "measure" does not become a back door to wave real bugs away.
- **Keyword grep vs. conceptual collisions:** Grepping sibling `.workflow/specs/*.md` avoids reading ~255 KB of specs every run, but relies on canonical Glossary terms matching across specs; differently worded conceptual overlaps can still slip through.
- **Simplest 80/20 baseline (adopted):**
  1. **Prevention pass:** touchpoint-scoped `explore` trace to live Product Interface in `brain-storm`; verified `Product Interfaces` in every `behavior-spec` example, real-artifact format/renderer inspection, touchpoint-scoped sibling-spec grep with loud collision callout + explicit 2+ product ordering, and sharper `Self-Check` (cross-req conflicts + bounded-retry terminal outcomes); light forward-phase contract peek + early baseline-failure surfacing in `work-planner`.
  2. **Way-forward & closing gate:** keep `## Carry-forward` strictly for intra-plan staging and blocking external/spec items; never close to `Next: done` while blockers remain—print ordered copy-paste cleanup steps instead; keep casual smoke checks out of Carry-forward (wrap-up brief only); enforce concrete failing input + Session 2 proof ladder for `code-review` doubts.
- **Assumptions to verify (post-implementation):**
  - Whether touchpoint-scoped sibling-spec grep and Product-Interface verification stay lightweight in token cost and keep `behavior-spec` out of implementation design.
  - How often Items 3 & 4 still occur after upstream tightening (data to decide later whether deeper cross-plan automation is ever warranted).
  - Whether the light `work-planner` forward-phase peek is sufficient in practice, or whether later `/skill-review` runs show recurring planner leaks.
  - Whether multi-product `amend` Sessions in `brain-storm` stay unambiguous for `behavior-spec` once each `R#` names its target product/spec.
  - Whether probe-first Step 1 + Step 2 reachability measurements stay disciplined in practice without churning `Tests locked` or waving away genuine bugs.
  - Note on observation scope: the git Carry-forward audit scanned every commit of all 6 `.workflow/plans/*/plan.md` files (complete, untruncated); `.workflow/specs/*.md` sizes (~255 KB across 6 files) were measured on 2026-12-02; Conversation Log inspection targeted the specific runs `df220897`, `824743f4`, `71a9cb84`, `4229450a`, `3b885464`, `4bf72f5f`, `62cfda69`, `d19b0ca7`, `a29656f3`, and `c0e71b80` rather than every historical log in `~/.claude`.

## Sources
- Local Conversation Logs (Claude Code, `~/.claude/projects/C--Projects-Personal-Workflow/`): `a29656f3-3d9e-45f5-b067-4ba04f34b09d.jsonl` (P15 `/pull-work`), its subagent `agent-ac3eff6c99b12dc05.jsonl` (P15 `code-review` handback), `c0e71b80-6226-4772-a0b9-1c63426bf617.jsonl` (closing `/work-planner`), plus upstream logs `df220897`, `824743f4`, `71a9cb84`, `4229450a`, `3b885464`, `4bf72f5f`, `62cfda69`, `d19b0ca7`.
- Workflow Core: `code-review.agent.md:14-21`, `pull-work/SKILL.md:50-52,110-120`, `pull-work/scripts/route.mjs:208-222`, `brain-storm/SKILL.md:19-28,102`, `brain-storm/references/CONTEXT-FORMAT.md`, `behavior-spec/SKILL.md:20-30,62-84`, `behavior-spec/references/SPEC-FORMAT.md`, `work-planner/SKILL.md:72-86,116-135`, `work-planner/references/PLAN-FORMAT.md:21-25`, `.gitignore:1`.
- Project artifacts inspected (2026-12-02): `.workflow/specs/*.md` (6 files, ~255 KB / ~2,000 lines; `skill-review-spec.md` 108 KB / 792 lines including `:98-115,195,349-425,665-675,687,756`), `.workflow/specs/workflow-check-spec.md` (Session Chain & `chain/duplicate-id` rules), `.workflow/plans/skill-review/plan.md:54-60`, `.workflow/plans/skill-review/phase-05.md:21`, `.workflow/plans/skill-review/phase-10.md:22`, `.workflow/plans/skill-review/phase-12.md:16-19`, `.workflow/plans/workflow-check/plan.md:27-29`, `.workflow/plans/workflow-core/plan.md:44-49`.
- Node `child_process.spawnSync` default `maxBuffer` of 1 MB (from Node documentation, not re-fetched this session).

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Replace passive prose Carry-forward accumulation with two complementary Workflow Core upgrades: (1) an **Upstream Prevention pass** across `brain-storm`, `behavior-spec`, and `work-planner` so ~40% of historical Carry-forward leaks never happen, and (2) a **Way-Forward & Closing Gate** across `work-planner`, `pull-work`, and `code-review` so every remaining item has a single owner and concrete exit, and no `done` Plan closes with orphaned prose.
- **What we are keeping:**
  - *Prevention:* touchpoint-scoped `explore` trace to live `Product Interfaces` in `brain-storm`; live `Product Interfaces` in every `behavior-spec` example, real-artifact format/renderer inspection, grep-first sibling-spec collision checks (never full-read all specs) with loud callout + explicit 2+ product run order (or "any order works") and multi-product `amend` Sessions in `brain-storm` (read-only Sessions in `behavior-spec`); sharper `behavior-spec` `Self-Check` (cross-req conflicts on shared artifacts + bounded-retry terminal outcomes); light forward-phase contract peek + early baseline-failure surfacing in `work-planner`.
  - *Closing gate & way-forward:* `## Carry-forward` holds only intra-plan staging (`P0N -> P0N+k`) and unresolved blockers (cross-plan failing tests, rare late spec gaps); `work-planner` remains sole writer of `plan.md`; unresolved blockers prevent `Next: done` and cause `/work-planner <product>` to print ordered, copy-and-pasteable chat cleanup prompts (keeping `behavior-spec` blind to `.workflow/plans/`); casual Developer smoke checks print once in the completion brief and stay untracked (failures use `/work-planner <slug> bug: ...`); doubtful `code-review` findings require a concrete failing input and follow the Session 2 proof ladder (probe-first Step 1 -> measure reachability Step 2 -> cheap fix Card Step 3) before closing.
- **What we are rejecting / parking:**
  - *Rejected:* automated cross-plan dependency router (wait for post-tightening data first); LLM "Special Master" sanitizer or allowing `behavior-spec` to read `.workflow/plans/`; persistent queue or pass check-off tracking for casual Developer smoke checks; parking low-confidence `code-review` "minor notes" in `## Carry-forward`.
  - *Parked separately:* **opt-in live workflow E2E tests** (running real Harnesses in an isolated temp `WORKFLOW_HOME` outside the per-Card Gate for known-answer eval checks like P12 `R56`/`R75`/`Q-recall`/`Q-false-alarms`).
- **Main questions for `brain-storm`:**
  - Whether to land Prevention and Way-Forward/Closing-Gate in one `amend` Session on `workflow-core` or split into two sequential Sessions.
  - Exact v1 boundaries and observable accept signals for each amended skill (`brain-storm`, `behavior-spec`, `work-planner`, `pull-work`, `code-review`), including any `workflow-core` Glossary terms or retired behaviors (e.g., `code-review` "leave it out" vs. concrete-failing-input + proof ladder).
  - Exact blocking/waiting behavior and copy-paste prompt rules for open Plans when cross-plan failures or late spec gaps remain, and exact boundaries for Step 2 reachability ("checked, holds" record & revisit trigger) vs. Step 3 cheap fix Card.
- Handoff: `/brain-storm from .workflow/incubations/carry-forward-routing.md`
