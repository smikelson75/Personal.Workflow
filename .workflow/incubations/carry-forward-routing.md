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

## What Fits vs. What Clashes

| Dimension | Initial Framing (Routing-Only) | Reframed View (Prevention First + Light Routing) |
| --- | --- | --- |
| **Root problem** | Treated all 14 active Carry-forward items as a routing/ordering problem. | Splits ~60% structural phased/manual items from ~40% preventable upstream leaks; routing alone would just make rework loops faster instead of preventing expensive rework tokens. |
| **Code inspection upstream** | Assumed `behavior-spec` was staying out of code properly and just needed Carry-forward fed back to it. | Observed `df220897` and `824743f4` show `behavior-spec` *already reads code/logs* (`SKILL.md:30`), just too narrowly—stopping before tracing an internal flag to a live Product Interface or inspecting actual command records/renderers. |
| **Cross-product collisions** | Focused on building a cross-plan dependency router after collisions land in `plan.md`. | Many collisions (`R44` vs `R22`, `[R29-01]`, `[R47-03]`) happen because neither `brain-storm` nor `behavior-spec` checks sibling `.workflow/specs/*-spec.md` or existing suite health. Catching them upstream shrinks cross-plan tangles. |
| **Stage isolation & "Special Master"** | Debated an LLM sanitizer to pass `plan.md` items back to `behavior-spec`. | Still leans against a non-deterministic Special Master: prevent most leaks upstream, and for the remaining rare spec gap use clean black-box phrasing + deterministic extraction. |
| **Developer manual actions** | Mixed into `## Carry-forward` alongside planner notes and spec gaps. | Separating manual/live-Harness checks from automated Carry-forward remains valuable even after upstream prevention improves. |
| **Doubtful review findings** | Reviewer drops anything it is unsure of; any notes that leak out get parked as prose in Carry-forward. | Reviewer must give a concrete failing input or omit the finding. The test (or, when too costly, measured reachability or a cheap fix) decides, and every outcome has an exit. |
| **`brain-storm` vs. `incubate` vs. `behavior-spec`** | Clarified `brain-storm` as settling product truth/Glossary/requirements and `behavior-spec` as observable contracts. | Still holds—and sharpens `behavior-spec`'s contract: every Given/When/Then example should name a verified Product Interface, not an internal helper. |

## Tensions & Tradeoffs
- **Upstream thoroughness vs. token cost & stage creep:** Asking `brain-storm` / `behavior-spec` to trace interfaces, check sibling specs, and verify real input shapes prevents expensive rework tokens—but if pushed too far, `behavior-spec` could drift into doing `work-planner`'s architecture survey or burning tokens reading whole repos. The discipline is *targeted black-box verification* (verify interface reachability, real external formats, and sibling spec rules—never internal design).
- **Single-phase planning vs. whole-spec foresight:** `work-planner` plans one phase at a time to stay lean and avoid premature design, yet pinning data shapes in P09/P11 without checking P12's requirements (`R68`, `R72`) created four Carry-forward items at once. A lightweight "scan later-phase requirements that touch the same persisted record" check could reduce this without turning into waterfall design.
- **Boundary strictness vs. determinism (when a leak still happens):** Clean-at-write + deterministic extraction is cheap and predictable, but relies on the writer phrasing upstream items as black-box questions rather than internal prescriptions.
- **Lifecycle and single-writer ownership (unexplored):** Once `behavior-spec` or `brain-storm` handles a routed item, how is it retired without breaking `work-planner`'s ownership of `plan.md`—and how do items in already-`done` plans (like `workflow-check/plan.md`) avoid silently vanishing?
- **Proof cost vs. certainty (session 2):** proving every doubt by test is clean but can cost more than the defect (the 1 MB case would need ~40k commits in a fixture). The proposed ladder trades a test for measured reachability or a cheap fix. The risk is that "measure" becomes a back door to wave doubts away, so a "checked, holds" record needs its number and a revisit trigger.
- **Simplest 80/20 baseline:**
  1. **Prevention (high leverage):** add four targeted upstream checks (verify existing targeted features reach a live Product Interface; require every `behavior-spec` example to name a Product Interface and verify real external input shapes; check sibling `.workflow/specs/*-spec.md` for collisions; add cross-requirement invariant and retry-exhaustion checks to `behavior-spec` Self-Check).
  2. **Light routing (for the irreducible remainder):** separate Developer manual actions from planner Carry-forward, and use typed target tags + a deterministic extract so rare `behavior-spec`/`brain-storm` items reach the right skill without manual copy-paste—holding off on a full cross-plan dependency graph unless multi-plan tangles still recur after prevention.
- **Assumptions to verify:**
  - Whether adding targeted sibling-spec and Product-Interface verification to `behavior-spec` (and `brain-storm` grounding) stays lightweight in token cost and does not cause `behavior-spec` to drift into implementation design.
  - Whether dropping the Special Master feels safe enough to the Developer once upstream leaks are rarer and `behavior-spec`/`brain-storm` already read code when needed.
  - Whether cross-plan ordering conflicts become rare enough after sibling-spec checks to skip a full cross-plan graph, or still warrant a lightweight repo-wide view.
  - Note on observation scope: the git Carry-forward audit scanned every commit of all 6 `.workflow/plans/*/plan.md` files (complete, untruncated); Conversation Log inspection targeted the specific upstream/review runs `df220897`, `824743f4`, `71a9cb84`, `4229450a`, `3b885464`, `4bf72f5f`, `62cfda69`, and `d19b0ca7` rather than every historical log in `~/.claude`.

## Sources
- Local Conversation Logs (Claude Code, `~/.claude/projects/C--Projects-Personal-Workflow/`): `a29656f3-3d9e-45f5-b067-4ba04f34b09d.jsonl` (P15 `/pull-work`), its subagent `agent-ac3eff6c99b12dc05.jsonl` (P15 `code-review` handback), `c0e71b80-6226-4772-a0b9-1c63426bf617.jsonl` (closing `/work-planner`).
- Workflow Core: `code-review.agent.md:14-21`, `pull-work/SKILL.md:110-120`, `work-planner/SKILL.md:82`, `work-planner/references/PLAN-FORMAT.md:21-25`.
- Node `child_process.spawnSync` default `maxBuffer` of 1 MB (from Node documentation, not re-fetched this session).

## Open Threads
- Developer reaction to the proposed proof ladder (test, then measure reachability, then fix if cheaper than proof): does it match what they want for doubts too costly to test?
- Way forward for the other kinds of Carry-forward under the "every item has a way forward" rule: Developer actions (Q-plain-pick live runs, P12 known-answer Deep Reviews), cross-plan blockers (`[R29-01]`/`[R42-05]`/`[R47-03]`), and spec gaps (STE after 3 rewrites).
- Should a plan be allowed to reach `Next: done` while Carry-forward still holds items with no exit? The live `skill-review` plan did.
- Whether proving a doubtful finding holds the phase open (like a high-confidence finding) or runs after the phase closes, and how a proof test fits the test-lock rules.
- Developer reaction to the prevention-first vs. routing split: which of the four upstream blind spots feels most worth fixing first, and do any risk making `brain-storm`/`behavior-spec` too heavy?
- Should this incubation stay one topic or split into two tracks (upstream prevention in `brain-storm`/`behavior-spec`/`work-planner` vs. lightweight Carry-forward separation/routing)?
- Reaction to the Special Master challenge: what (if anything) still feels risky about passing rare targeted Carry-forward items deterministically to `behavior-spec` and `brain-storm`?
- Ownership and retirement lifecycle: where should routed items and Developer manual actions live, and which skill clears them once addressed (including in `Next: done` plans)?
- How much cross-plan ordering support is still worth building if sibling-spec checks catch most collisions upstream?

## Pick Up Here
- Session 2 left one question open: does the proposed proof ladder (cheap test, else measure reachability on real data, else a fix card when fixing is cheaper than proving) match what the Developer wants for doubtful findings too costly to test? Start by confirming or reshaping it. Then apply the "every Carry-forward item has a way forward" rule to the other kinds of item still sitting in the `done` `skill-review` plan (Developer actions, cross-plan blockers, the STE spec gap). The prevention-first work (four upstream blind spots) is still open and was not revisited in session 2.
