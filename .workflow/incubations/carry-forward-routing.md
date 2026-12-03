# Incubation - Carry-Forward Routing & Cross-Plan Ordering

Status: incubating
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

- **Carry-forward closing-gate triage on `done` Plans (Developer's working sequence):**
  1. **Manual Developer probes — solve FIRST:** should **not** block `Next: done`. Verified in `work-planner/SKILL.md:116-123` that Defect mode (`/work-planner <slug> bug: <description>`) already reopens a `done` Plan on failure and routes to fix, `behavior-spec`, or `brain-storm`. What is still missing is (a) visibility of open manual checks across closed Plans, and (b) a low-friction **pass** check-off that does not leave a dirty tree for `/pull-work`.
  2. **Cross-plan failing tests & late spec gaps — solve SECOND:** both should **stop a Plan from reaching `Next: done`**; still need to design the exit path that lets the Plan resolve them and close.
  3. **Doubtful `code-review` notes — solve LAST:** Developer is still undecided on whether these should block closing a Plan; the Session 2 proof ladder stays parked until items 2, 3, and 4 are settled.

```text
  Manual Developer probe loop (does not block Next: done)

  [Phase / Plan closes] --> surfaces item: what to try + pass signal
                                  |
                                  v
                        Developer runs it live
                           /              \
                     Pass /                \ Fail
                         v                  v
              mark checked off      /work-planner <slug> bug: <what failed>
              (TBD: where & git)    (already reopens a done Plan)
```

## What Fits vs. What Clashes

| Dimension | Initial Framing (Routing-Only) | Reframed View (Prevention First + Light Routing) |
| --- | --- | --- |
| **Root problem** | Treated all 14 active Carry-forward items as a routing/ordering problem. | Splits ~60% structural phased/manual items from ~40% preventable upstream leaks; routing alone would just make rework loops faster instead of preventing expensive rework tokens. |
| **Code inspection upstream** | Assumed `behavior-spec` was staying out of code properly and just needed Carry-forward fed back to it. | Observed `df220897` and `824743f4` show `behavior-spec` *already reads code/logs* (`SKILL.md:30`), just too narrowly—stopping before tracing an internal flag to a live Product Interface or inspecting actual command records/renderers. |
| **Cross-product collisions** | Focused on building a cross-plan dependency router after collisions land in `plan.md`. | Many collisions (`R44` vs `R22`, `[R29-01]`, `[R47-03]`) happen because neither `brain-storm` nor `behavior-spec` checks sibling `.workflow/specs/*-spec.md` or existing suite health. Catching them upstream shrinks cross-plan tangles. |
| **Stage isolation & "Special Master"** | Debated an LLM sanitizer to pass `plan.md` items back to `behavior-spec`. | Still leans against a non-deterministic Special Master: prevent most leaks upstream, and for the remaining rare spec gap use clean black-box phrasing + deterministic extraction. |
| **Developer manual actions** | Mixed into `## Carry-forward` alongside planner notes and spec gaps. | Should not block `Next: done`. Failure path already exists via `/work-planner <slug> bug: ...`; still need visibility across closed Plans and a clean-tree-friendly pass check-off. |
| **Sibling-spec collisions** | Discovered late in `work-planner` or `code-review`, leaving Developer to guess order across Plans. | Touchpoint-scoped grep across `.workflow/specs/*.md` (never full-read all ~255 KB). Call collisions out loud with explicit run order (or "any order works") and drafted prompts; `brain-storm` may write a multi-product `amend` Session naming target product per `R#`, while `behavior-spec` stays read-only on Sessions. |
| **Doubtful review findings** | Reviewer drops anything it is unsure of; any notes that leak out get parked as prose in Carry-forward. | Reviewer must give a concrete failing input or omit the finding. The test (or, when too costly, measured reachability or a cheap fix) decides, and every outcome has an exit. |
| **`brain-storm` vs. `incubate` vs. `behavior-spec`** | Clarified `brain-storm` as settling product truth/Glossary/requirements and `behavior-spec` as observable contracts. | Still holds—and sharpens `behavior-spec`'s contract: every Given/When/Then example should name a verified Product Interface, not an internal helper. |

## Tensions & Tradeoffs
- **Upstream thoroughness vs. token cost & stage creep:** Asking `brain-storm` / `behavior-spec` to trace interfaces, check sibling specs, and verify real input shapes prevents expensive rework tokens—but if pushed too far, `behavior-spec` could drift into doing `work-planner`'s architecture survey or burning tokens reading whole repos. The discipline is *targeted black-box verification* (verify interface reachability, real external formats, and sibling spec rules—never internal design).
- **Single-phase planning vs. whole-spec foresight:** `work-planner` plans one phase at a time to stay lean and avoid premature design, yet pinning data shapes in P09/P11 without checking P12's requirements (`R68`, `R72`) created four Carry-forward items at once. A lightweight "scan later-phase requirements that touch the same persisted record" check could reduce this without turning into waterfall design.
- **Boundary strictness vs. determinism (when a leak still happens):** Clean-at-write + deterministic extraction is cheap and predictable, but relies on the writer phrasing upstream items as black-box questions rather than internal prescriptions.
- **Lifecycle and single-writer ownership (unexplored):** Once `behavior-spec` or `brain-storm` handles a routed item, how is it retired without breaking `work-planner`'s ownership of `plan.md`—and how do items in already-`done` plans (like `workflow-check/plan.md`) avoid silently vanishing?
- **Proof cost vs. certainty (session 2):** proving every doubt by test is clean but can cost more than the defect (the 1 MB case would need ~40k commits in a fixture). The proposed ladder trades a test for measured reachability or a cheap fix. The risk is that "measure" becomes a back door to wave doubts away, so a "checked, holds" record needs its number and a revisit trigger.
- **Clean-tree friction on manual check-offs (session 3):** `/pull-work` and `/work-planner` require a clean `git status --porcelain`. If open manual Developer checks live in a git-tracked `.workflow/` file, hand-ticking a passed check leaves a dirty tree until committed; if they live outside repo git (e.g., Home Repo or untracked), check-offs are frictionless but verification history is not committed with the repo.
- **Keyword grep vs. conceptual collisions (session 3):** Grepping sibling `.workflow/specs/*.md` avoids reading ~255 KB of specs on every run, but relies on canonical Glossary terms matching across specs; differently worded conceptual overlaps can still slip through.
- **Simplest 80/20 baseline:**
  1. **Prevention (high leverage):** touchpoint-scoped `explore` trace to live Product Interface in `brain-storm`; live Product Interface in every `behavior-spec` example, real-artifact format/renderer inspection, touchpoint-scoped sibling-spec grep with loud collision callout + explicit 2+ product ordering, and cross-req/retry-exhaustion `Self-Check`; light forward-phase contract peek + early baseline-failure surfacing in `work-planner` (observe before hardening further).
  2. **Way forward for the irreducible remainder:** non-blocking manual Developer probes (reusing `/work-planner <slug> bug: ...` on failure, plus visible queue & low-friction pass check-off), blocking exits for cross-plan failing tests and rare late spec gaps before `Next: done`, and a decision on doubtful `code-review` notes last.
- **Assumptions to verify:**
  - Whether touchpoint-scoped sibling-spec grep and Product-Interface verification stay lightweight in token cost and do not pull `behavior-spec` into implementation design.
  - Whether the light `work-planner` forward-phase peek is sufficient in practice, or whether later `/skill-review` runs reveal recurring planner leaks that need stronger rules.
  - Whether multi-product `amend` Sessions in `brain-storm` stay unambiguous for `behavior-spec` once each `R#` names its target product/spec.
  - Whether dropping the Special Master feels safe enough to the Developer once upstream leaks are rarer and `behavior-spec`/`brain-storm` already read code when needed.
  - Note on observation scope: the git Carry-forward audit scanned every commit of all 6 `.workflow/plans/*/plan.md` files (complete, untruncated); `.workflow/specs/*.md` sizes (~255 KB across 6 files) were measured on 2026-12-02; Conversation Log inspection targeted the specific upstream/review runs `df220897`, `824743f4`, `71a9cb84`, `4229450a`, `3b885464`, `4bf72f5f`, `62cfda69`, and `d19b0ca7` rather than every historical log in `~/.claude`.

## Sources
- Local Conversation Logs (Claude Code, `~/.claude/projects/C--Projects-Personal-Workflow/`): `a29656f3-3d9e-45f5-b067-4ba04f34b09d.jsonl` (P15 `/pull-work`), its subagent `agent-ac3eff6c99b12dc05.jsonl` (P15 `code-review` handback), `c0e71b80-6226-4772-a0b9-1c63426bf617.jsonl` (closing `/work-planner`).
- Workflow Core: `code-review.agent.md:14-21`, `pull-work/SKILL.md:110-120`, `brain-storm/SKILL.md:19-28,102`, `brain-storm/references/CONTEXT-FORMAT.md`, `behavior-spec/SKILL.md:20-30,62-84`, `behavior-spec/references/SPEC-FORMAT.md`, `work-planner/SKILL.md:72-86,116-135`, `work-planner/references/PLAN-FORMAT.md:21-25`.
- Project artifacts inspected (2026-12-02): `.workflow/specs/*.md` (6 files, ~255 KB / ~2,000 lines; `skill-review-spec.md` 108 KB / 792 lines), `.workflow/specs/workflow-check-spec.md` (Session Chain & `chain/duplicate-id` rules), `.workflow/plans/skill-review/plan.md:54-59`, `.workflow/plans/workflow-check/plan.md`, `.workflow/plans/workflow-core/plan.md`.
- Node `child_process.spawnSync` default `maxBuffer` of 1 MB (from Node documentation, not re-fetched this session).

## Open Threads
- **Next (Item 2 — Manual Developer probes):** How the Developer wants to see open manual checks across closed Plans and mark a passed check off cleanly without tripping `/pull-work`'s clean-tree rule (given `/work-planner <slug> bug: ...` already handles failures on a `done` Plan).
- **After Item 2 (Items 3 & 4 — Blocking `Next: done`):** Both cross-plan failing tests (`[R29-01]`/`[R42-05]`/`[R47-03]`) and late spec gaps (STE after 3 rewrites) should stop a Plan from reaching `Next: done`; define the concrete exit path that resolves them so the Plan can close (including how rare spec gaps reach `behavior-spec` cleanly and deterministically).
- **Last (Item 1 — Doubtful `code-review` notes):** Whether doubtful findings should block closing a Phase/Plan, reaction to the Session 2 proof ladder (cheap test -> measure reachability -> cheap fix Card), and how a proof test interacts with `Tests locked`.
- **Track framing:** Whether this incubation stays one topic or splits into two tracks (upstream prevention in `brain-storm`/`behavior-spec`/`work-planner` vs. Carry-forward way-forward / closing-gate rules).
- **Ownership and retirement lifecycle:** Which skill clears resolved Carry-forward items and manual probes once addressed.

## Pick Up Here
- Session 3 shaped the Prevention-first pass (touchpoint-scoped checks, grep-first sibling-spec collision handling with explicit 2+ product ordering, light `work-planner` peek) and set the working order for the 4 leftover Carry-forward kinds in `done` Plans: **Item 2 (manual probes) first, Items 3 & 4 (cross-plan failures + late spec gaps) second, Item 1 (doubtful review notes) last.**
- Resume directly on **Item 2**: `/work-planner <slug> bug: <description>` already covers the failure path for a manual probe on a `done` Plan; ask how the Developer wants to view open manual checks across closed Plans and mark one passed without creating dirty-tree friction for `/pull-work`. Then move to the closing exit paths for Items 3 & 4, and finally revisit Item 1 and the Session 2 proof ladder.
