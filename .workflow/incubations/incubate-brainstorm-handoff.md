# Incubation - Incubate to Brain-Storm Handoff

Status: incubating
Started: 2026-11-30
Updated: 2026-11-30

## Spark
- Reviewing the `orchestrator-coder-split` incubation and the Session it graduated into (`context-2026-11-29-1756.md`) showed that `/incubate` already settles many decisions, but `/brain-storm` re-opens them unless the Developer tells it to pick them up. Goal: understand why, and what would let a graduated incubation carry its decisions forward without the Developer steering it.

## Current Mental Model
- **What was observed (local session store, `turns` table):**
  - Incubate Conversation `a7f1f1ba` (17 turns): the Developer explicitly chose Mid-tier over Strongest (turn 6), orchestrator once-over instead of an escalation agent (turn 9), planner-run `setup` (turn 12: "No, I like the planner-run setup"), and endorsed the ~100K–130K target in their own words (turns 5–6).
  - Brain-storm Conversation `fe7f5e95` (23 turns): re-asked Q1 purpose as an Anchor. The Developer had to steer it back to the incubation at five points:
    - turn 2: restated the incubation quote that "ended up driving the conversation"
    - turn 3: "Make sure you understand the current design created in the incubate session"
    - turn 4: "changing how the design works will likely be a no go"
    - turn 14: "In what ways does the incubate not answer this question?"
    - turns 17 and 20: "I'm not sure why I'm being asked this" and "we already made that choice"
  - About 7 of 23 turns re-established ground the incubation already held (turns 0–4, 14, part of 19–21). Brain-storm's real additions: naming (`junior`/`senior`-`engineer`), small-lane data, read-only once-over vs. inline takeover (turn 12 pushback), and the v1 scope edges (docs, tests, Update Script, parity, telemetry).
- **Root causes (verified in the skill text; the weighting between them is an inference):**
  1. `brain-storm/SKILL.md` Ground First step 1 reads an incubation only "as background context". No rule imports its decisions as settled. Prior Sessions, by contrast, count as "settled truth".
  2. Brain-storm's Anchor rules (Q1 "in the user's own words", v1 scope "ask first") and the **Decided by default** audit have no notion of words the Developer already said in an incubation. So they re-ask even when those words exist.
  3. The incubation note does not record **provenance**. `Current Mental Model` and `Keeping` mix Developer-made choices with model-proposed framing. The format also requires tentative wording ("current leanings") for everything, so brain-storm cannot tell a Developer decision apart from a hunch.
  4. Lineage is lost: the Session says `Builds on: context-2026-11-21-1442.md` and never names the incubation. `CONTEXT-FORMAT.md` has no field for it.

```text
 /incubate                                /brain-storm
 ---------                                ------------
 Developer decides X (own words)
        |
        v
 note: "Current leaning: X"   --(as background)-->  tree node X = open
 (no provenance, tentative)                          |
                                                     v
                                     Anchor / option menu re-asks X
                                                     |
                                     Developer: "we already made that choice"
```

## What Fits vs. What Clashes

| Dimension | Today | Our Take |
| --- | --- | --- |
| Incubate's "never say settled" rule | Covers the whole note, so Developer choices read as leanings | The rule was meant for unverified *external/environment* assumptions, not for choices the Developer made. Conflating the two seems to be the core miss |
| Brain-storm Anchor protection | Guards against the model designing the product | Still valid. An import should only count when the Developer's own words exist (quote or turn), so the anchor's purpose survives |
| Decided by default audit | Audited `Q6` (planner-run setup) even though the core was Developer-made in incubation; only the retry-once detail was new | Imported Developer decisions should be excluded. New details layered on them still get audited |
| Graduation Framing "Main questions for brain-storm" | Present, but brain-storm built its own tree from the root | Natural seed for the tree: open only those nodes plus whatever the root branches still lack |
| Session lineage | `Builds on` only links Sessions | A graduated incubation is part of the idea's history. A link keeps the audit trail |

## Tensions & Tradeoffs
- **Provenance burden on incubate:** Marking each decision as Developer-made (with a quote or turn) adds writing at graduation. Without it, brain-storm would have to trust model-written summaries, which is exactly what the Anchor rules exist to prevent.
- **Freshness:** An incubation can be days old, and code or Sessions may have moved since. Imported decisions still need conflict checks against grounded facts (brain-storm's existing **Conflicts** rule seems to cover this).
- **Confirmation cost:** A single batched "here is what I'm importing as settled—correct anything" in the grounding brief costs one turn. Re-asking cost about 7 turns here.
- **Simplest 80/20 baseline:** Change only brain-storm. Treat a `graduated` note's `Keeping` and `Rejecting / deferring` lines as settled, confirm them once in the grounding brief, and start the tree from `Main questions for brain-storm`. The heavier version adds a Developer-decision provenance section to incubate. What it buys: brain-storm can satisfy Anchors without re-asking and can exclude those items from Decided by default.
- **Assumptions to verify:**
  - That this pattern repeats across other graduated incubations (only one pair was reviewed).
  - That model-proposed items in `Keeping` (for example "rare tiny 1-line inline fixes", which originated in model wording the Developer then quoted back) would be safe to import with the Developer's endorsement as the provenance.

## Sources
- Local session store, Conversation `a7f1f1ba-3fcc-40b9-a24b-e955ff102773` (`/incubate` orchestrator-coder-split, 2026-11-29): where the Developer's decisions were made.
- Local session store, Conversation `fe7f5e95-1fbd-422d-b673-99eb71982b65` (`/brain-storm from .workflow/incubations/orchestrator-coder-split.md`, 2026-11-29): where they were re-asked.
- `.github/skills/brain-storm/SKILL.md` (Ground First step 1, Anchor Questions, Requirements Gate) and `references/CONTEXT-FORMAT.md` (`Builds on` / `Supersedes` fields).
- `.github/skills/incubate/SKILL.md` and `references/INCUBATION-FORMAT.md` (tentative-language rule, Graduation Framing).
- No external web sources used.

## Open Threads
- Should Developer words captured in an incubation satisfy brain-storm's Q1 Anchor, or should Q1 always be confirmed (not re-asked) once?
- Does the same re-asking happen when brain-storm resumes from a `draft` Session, or only from incubations?
- Is a "Developer Decisions" section in the incubation format worth its writing cost, compared with brain-storm checking the transcript itself?
- Should the Session record lineage to the incubation (`From incubation:`), and should `workflow-check` care?

## Pick Up Here
- Decide between the 80/20 brain-storm-only change and the provenance-plus-import version. Before deciding, check whether another graduated incubation (the Developer names it, for example `home-repo-workflow.md` or `onboard-project.md`) shows the same re-asking in its brain-storm Conversation.
