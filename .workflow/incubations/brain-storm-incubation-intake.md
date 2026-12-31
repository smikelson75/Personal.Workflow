# Incubation - Brain-Storm Incubation Intake

Status: graduated
Started: 2026-12-29
Updated: 2026-12-29

## Spark
- In practice, most work now enters `/brain-storm` through an `Incubation` note rather than a raw idea, yet `/brain-storm` still treats the note as light background context and runs raw-idea interrogation rules against it.
- We audited all 7 local `/brain-storm`-from-incubation Conversations across Claude Code (6: `ce3d8ca3`, `e0b83113`, `59d5ff29`, `079e6b13`, `06334522`, `823e70e3`) and Antigravity CLI (1: `8c73e542`) to understand how the Developer repeatedly had to redirect the model, how to smooth the conversation while keeping it interactive, and why active inquiry was mislabeled as `Decided by default`.

## Current Mental Model
- Keep `/brain-storm` as the single `Session`- and `Glossary`-owning skill, split internally into **two quarantined intake modes**—**Raw-Idea** (current discovery rules) and **Incubation-Intake**—sharing Output, `Glossary`, `workflow-check`, multi-`Product` tagging, and commit rules. Keeping both modes avoids forcing quick, clear ideas through `/incubate` while preventing raw-idea Anchor rules from bleeding into incubation-driven runs.
- In **Incubation-Intake mode** (triggered whenever an incubation file is passed, whether `graduated` or a named slice/track of a still-`incubating` note), the note's Spark and Keep/Reject scope carry over as settled anchors. Turn 1 opens with a **Delta Table** (*Incubation claims & `Assumptions to verify` vs. current reality*) and immediately asks **Q1** on the first real gap or proven contradiction. Settled incubation decisions are reopened **only** with concrete proof of wrong/incomplete facts or a critical quality, security, or coupling miss.
- Across **both modes**, smooth out friction without turning sessions into rubber-stamping:
  - **Just-in-time verification before framing options:** check existing mechanisms, code/log counts, or concrete walkthroughs *before* proposing Options A/B/C so turns are judgment calls instead of homework requests.
  - **Inline surfaced defaults vs. live questions:** reserve live questions for principle boundaries, operator habits/tolerance, gate or approval shifts, and unresolved tradeoffs; allow inline surfaced defaults only for reversible plumbing already dictated by an existing repo convention or the incubation itself (so greenfield repos never get app conventions invented silently).
  - **Accurate audit (`Decided by default`):** never flag Spark-settled decisions, probed/inquired decisions, or user-challenged recommendations. Split the Readiness Check audit into **Model-filled defaults (never asked)** and **Unchallenged picks** (bare approvals with zero prior questions, challenge, or reasoning on that node).
  - **Better nudges & challenge clarity:** replace repetitive *"a sentence on why"* prompts on low-stakes turns with cross-question premise check-ins when multiple bare picks share a hidden assumption, and require verdict-first replies whenever the Developer asks the model to *"challenge this"*.

```text
                        ┌── Raw idea ──────────► Raw-Idea Mode
                        │                        (Q1/v1 Anchor discovery + 8-branch tree)
  /brain-storm ─────────┤                                      │
  (shared Output,       │                                      ▼
   Glossary, Check,     └── From Incubation ───► Incubation-Intake Mode (quarantined rules)
   Commit, Audit,                                 • Inherit Spark + Keep/Reject (or named slice)
   Just-in-Time Verify)                           • Turn 1: Delta Table + Q1 on first gap/proof
                                                  • Reopen settled points ONLY with evidence
                                                  • Live Qs for principles/gates/habits;
                                                    inline defaults only for convention plumbing
                                                               │
                                                               ▼
                                                 Readiness Check Audit:
                                                  1. Model-filled defaults (never asked)
                                                  2. Unchallenged picks (zero prior inquiry)
                                                  (Exclude Spark, probed, & challenged decisions)
```

## What Fits vs. What Clashes

| Dimension | Current `/brain-storm` Behavior | Observed Evidence & Target Shape |
| --- | --- | --- |
| **Incubation authority** | Treats note as *"background context"*; enforces raw-idea Q1/v1 Anchors and treats deferrals as unsettled. | Forced relitigation redirects in 6 of 7 Conversations (`ce3d8ca3`, `e0b83113`, `8c73e542`, `079e6b13`, `06334522`, `823e70e3`) and 1 abandoned run (`59d5ff29`). Inherit Spark/Scope as settled; prove-to-reopen only. |
| **Pre-question verification** | Runs one upfront `explore` subagent; often presents options before checking logs, counts, or existing mechanisms. | Caused ~9 extra homework turns (`079e6b13` Q2, `06334522` Q2/Q5, `823e70e3` Q2/Q5/Q7/Q8). Contrast `079e6b13` Q6 & `06334522` Q3, which settled in 1 turn when logs/counts came upfront. |
| **Live Qs vs. inline defaults** | Formal Q for almost every detail; occasionally bundles unasked assumptions silently. | High-value live overrides clustered in principles, operator tolerance, roadmap context, and proven contradictions (`e0b83113` Q1/Q3, `8c73e542` Q2/Q5/Q8, `079e6b13` T15/Q5/Q7, `823e70e3` Q2/Q4/Q5/Q9). Inline plumbing default (`823e70e3` T20) worked cleanly; must stay narrow on greenfield repos. |
| **`Decided by default` audit** | Flags any recommendation accepted without a trailing reason on that turn. | Produced noisy false positives on probed and user-challenged nodes (`8c73e542` Q4/Q5; `823e70e3` Q1/Q3/Q4/Q6/Q7), diluting genuine unasked-default catches (`e0b83113` T9, `06334522` T17, `823e70e3` T42). Split into Model-filled defaults vs. Unchallenged picks. |
| **Nudging engagement** | Repeats *"a sentence on why"* on product-shaping turns; counts 3 bare picks in a row. | Cross-question premise check-in (`079e6b13` T14–15) produced the highest-value reframing of all 7 runs by exposing a shared hidden habit (rarely choosing `hold` at `Branch Landing`). |
| **Skill boundary** | Single skill; `/incubate`, `/queue`, and `workflow-core-spec.md` already route to `/brain-storm from .workflow/incubations/<slug>.md`. | A separate skill would duplicate `Session`/`Glossary`/commit contracts and ripple across routing; quarantining two intake modes inside `/brain-storm` avoids both ripple and rule bleed (tentative—must verify in live runs). |

## Tensions & Tradeoffs
- **Rule bleed vs. skill duplication:** Keeping Incubation-Intake inside `/brain-storm` avoids duplicating `Session`/`Glossary` output rules and avoids touching `/incubate`, `/queue`, and `/behavior-spec`. The risk is that raw-idea Anchor rules still bleed into incubation runs unless the two intake rule sets are cleanly quarantined rather than mixed in one flat prompt.
- **Smoothness vs. productive friction:** Aggressively turning questions into inline defaults could hide moments that actually triggered real insights (`079e6b13` Q3/Q4 leading to T14–15; `823e70e3` Q7 surfacing `Fixture Repair`). Inline defaults must therefore stay strictly limited to reversible, convention-matching plumbing.
- **Dogfooding bias vs. portability:** All 7 observed Conversations dogfooded `Personal.Workflow`, which has rich `Phase` logs and established conventions. Greenfield or non-dogfooding repos lack those conventions and logs, so inline defaults must not invent app conventions silently, and just-in-time verification must adapt to concrete user-flow walkthroughs when no history exists.
- **`/incubate` handoff kept untouched:** Leaving `/incubate` and `INCUBATION-FORMAT.md` unchanged avoids speculative edits based solely on dogfooding runs; any handoff-format gaps can be revisited after using this on non-dogfooding projects.
- **Simplest 80/20 baseline:** Purely modify `/brain-storm` (two quarantined intake modes + shared verification/audit/nudge upgrades), with zero new skills, zero new scripts, and zero changes to `/incubate`, `/queue`, or `/behavior-spec`.
- **Assumptions to verify:**
  - Whether quarantining Raw-Idea vs. Incubation-Intake rules inside `/brain-storm` (rather than creating a separate skill) reliably eliminates Anchor relitigation across both Claude Code and Copilot/Antigravity Harnesses in live runs.
  - Whether just-in-time pre-question verification adds noticeable latency or token burn on large repos without an explicit boundary on when to ask before expensive probes (such as live Harness probes).
  - Whether `/incubate`'s current `Graduation Framing` (without a priority tie-breaker line) holds up cleanly once used on non-dogfooding projects.

## Sources
- Observed local transcripts (no external web sources):
  - Claude Code (`C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow\`): `ce3d8ca3`, `e0b83113`, `59d5ff29`, `079e6b13`, `06334522`, `823e70e3` (scanned 193 `.jsonl` files).
  - Antigravity CLI (`C:\Users\smmik\.gemini\antigravity-cli\brain\`): `8c73e542` (scanned 38 `transcript.jsonl` files; also scanned 3 files in `C:\Users\smmik\.gemini\antigravity\brain\`, 0 matches).
- Workspace skill files observed: `.agents/skills/brain-storm/SKILL.md`, `.agents/skills/behavior-spec/SKILL.md` (lines 1–60), `.agents/skills/incubate/references/INCUBATION-FORMAT.md`, `.agents/user-interaction.md`, `.workflow/language.md`.

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Upgrade `/brain-storm` into two cleanly quarantined intake modes (**Raw-Idea** vs. **Incubation-Intake**) sharing one `Session`/`Glossary`/commit pipeline, plus shared upgrades for just-in-time verification before options, accurate two-bucket `Decided by default` auditing, premise-based nudges, and verdict-first challenge replies.
- **Keeping:**
  - Single `/brain-storm` skill (no new slash command, no forced `/incubate`).
  - Quarantined Incubation-Intake mode triggered by any referenced incubation file (fully `graduated` or a named slice of a still-`incubating` note), inheriting Spark and Keep/Reject as settled anchors, opening Turn 1 with a Delta Table + Q1, and reopening settled incubation points only with concrete proof of wrong/incomplete facts or a critical quality, security, or coupling gap.
  - Just-in-time verification before framing options (existing mechanisms, code/log counts, concrete walkthroughs; ask before spending external credits/live probes).
  - Narrow inline surfaced defaults for reversible plumbing already dictated by an existing repo convention or the incubation itself, keeping live questions for principle boundaries, operator tolerance, gate/approval shifts, and unresolved tradeoffs.
  - Two-bucket Readiness Check audit (**Model-filled defaults** vs. **Unchallenged picks**), excluding Spark-settled, probed/inquired, and user-challenged decisions.
  - Cross-question premise check-ins instead of repetitive low-stakes *"a sentence on why"* prompts, plus verdict-first replies to *"challenge this"*.
- **Rejecting / Deferring:**
  - Creating a separate incubation-to-spec skill (rejected unless live dogfooding later proves quarantined modes still suffer rule bleed).
  - Forcing all work through `/incubate` before `/brain-storm`.
  - Modifying `/incubate` or `INCUBATION-FORMAT.md` now (deferred until tested on non-dogfooding projects).
  - Collapsing gate-relaxing, approval-boundary, or architecture questions into silent defaults.
- **Main questions for `brain-storm`:**
  - Exact boundaries of what qualifies as an inline surfaced default vs. a mandatory live question (especially for greenfield vs. existing repos).
  - Exact criteria and trigger threshold for cross-question premise check-ins and for distinguishing an `Unchallenged pick` from an active/inquired decision.
  - Whether any existing locked tests or `workflow-core` spec requirements pin `/brain-storm`'s current Turn 1 flow, Anchor rules, or `Decided by default` wording and need amending.
- Handoff: `/brain-storm from .workflow/incubations/brain-storm-incubation-intake.md`
