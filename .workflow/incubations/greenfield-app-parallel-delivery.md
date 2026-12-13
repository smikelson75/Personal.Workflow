# Incubation - Greenfield App Parallel Delivery

Status: incubating
Started: 2026-12-12
Updated: 2026-12-12

## Spark
- Explore what it would take to build a full, multi-subsystem greenfield application (at the scale of `pixlcore/xyops`—dozens of features across backend, UI, workers, CLI, alerting, and auth) using `Personal.Workflow`, without losing the rigor of the deep workflow.
- Understand how to move from informal feature management and serial delivery to strategic framing, prioritized feature delivery, and maximum safe parallelism—and whether this can live as an optional add-on / manager / scheduler layer added after Tracks A, B, and C.

## Current Mental Model
- **Observed baseline in this repo (`docs/workflow-process.md`, `.workflow/language.md`, `brain-storm/SKILL.md`, `behavior-spec/SKILL.md`, `work-planner/README.md`, `PLAN-FORMAT.md`):**
  - Today's deep workflow (`/brain-storm` -> `/behavior-spec` -> `/work-planner` -> `/pull-work`) is tuned for deep rigor on one `Product` and one `Working Branch` at a time, with parallelism limited to non-overlapping `Card`s within a single `Phase`.
  - There is no durable multi-feature backlog/queue, no whole-app greenfield framing stage, and no multi-branch orchestration or landing queue.
  - Observed in `.workflow/incubations/autonomous-execution-and-feature-slicing.md` (Track A, graduated) and `.workflow/incubations/cross-product-simplification.md` (Track C / Increment 3, incubating): Track A makes a *single* `Phase` converge autonomously (while keeping one upfront `Phase Review` for v1), and Track C reshapes `/brain-storm` -> `/behavior-spec` -> `/work-planner` for vertical slicing and coherent multi-spec updates. Neither adds a multi-feature queue, parallel `Working Branch`es, or loop-health monitoring.
- **Emerging shift in Developer altitude (current leanings):**
  - Rather than managing low-level implementation details across features, the Developer wants to operate at three strategic altitudes:
    1. **System Framing (whole app):** Actors, responsibilities, access surfaces (UI, CLI, API, workers), target environments, and core architectural boundaries settled before features fan out.
    2. **Delivery Planning (portfolio):** Weighing, prioritizing, and ordering 20–50+ features (not all features have equal weight or risk) and controlling delivery waves and dependencies.
    3. **Feature Direction (per feature):** Defining what each feature should deliver, handing off once behaviors are defined.
- **Proposed trust boundary & release valve (current leanings, unverified):**
  - Once behaviors are defined, work planning, acceptance test authoring, code delivery, and verification (`Gate` with mutation + Track A `Review Lens`es) would run autonomously per stream—with a strict **release valve** that interrupts the Developer only when a trust boundary is crossed (e.g., `Oracle` / test-trust breach, `Behavior Spec` gap/contradiction, hard-to-reverse `ADR candidate`, or cross-stream seam/merge conflict).
- **Two empirical trust anchors outside written specs (current leanings):**
  1. **Hands-on use + upfront Prototype / POC:** Because real feel and behavior only become clear when using the software, big or uncertain bets benefit from a disposable upfront prototype/POC before locking behaviors, paired with actually playing with the delivered vertical slices.
  2. **Loop performance & code-entropy monitoring:** When the Developer steps back from reading code diffs, code messiness compounds silently unless loop-health signals are tracked over time (e.g., rising `Review Lens` findings, growing fix-card counts, slower Gate/mutation runs, escalating release-valve trips)—a codebase/execution counterpart to `/skill-review`.

```text
  [1. PROTOTYPE / POC]  (only for big or uncertain bets)
       Disposable spike -> Play with it -> Keep insight, discard code
                                   |
                                   v
  [2. FRAMING, QUEUE & BEHAVIORS]  <-----+--- (Tweaks from using the app)
       System Framing -> Feature Queue & Weights -> Behaviors Defined
                                   |
  ======================== TRUST BOUNDARY ========================= (Release Valve)
                                   |
  [3. AUTONOMOUS PARALLEL STREAMS]  (Isolated branches -> Serial Landing Queue)
       Streams A / B / C: plan -> test-audit -> build -> Gate -> Review -> land
                                   |
                                   v
  [4. LIVING APP + LOOP HEALTH SIGNALS]
       - Use the app -> new tweaks / priorities feed back into [2]
       - Loop metrics watch code entropy -> schedule cleanup work in [2]
```

## What Fits vs. What Clashes

| Dimension | Greenfield App + Parallel Delivery Idea | Our Context & Take |
| --- | --- | --- |
| **Add-on vs. Core change** | Hopes to add this at the end as an optional manager / scheduler skill while keeping the deep workflow intact | **Split fit (tentative):** System Framing, feature queue/weights, POC mode, and stream scheduling can sit above the deep workflow, *but* hands-off single-stream execution (removing routine `Phase Review`) is really Track A's deferred v2 follow-up, and concurrent branches collide with shared-file assumptions inside the deep workflow. |
| **Shared repo truth under parallelism** | Run multiple feature streams at the same time in one app repo | **Major clash to solve:** Today's deep workflow assumes one `Working Branch`, one shared `Glossary` (`.workflow/language.md`), one `Session Chain`, and shared `Behavior Spec`s. Concurrent streams need clear seam boundaries plus a serialized landing queue (rebase + re-Gate against `main`). |
| **Trust without human `Phase Review`** | Hand off autonomously once behaviors are defined, with a release valve for trust-boundary breaks | **Hard problem (unverified):** Locking the `Oracle` only protects quality if autonomous acceptance tests genuinely reflect the `Behavior Spec`; weak auto-locked tests would pass the `Gate` without tripping a release valve. |
| **Hands-on playtesting with parallel streams** | Actually use and play with delivered vertical slices (plus upfront POCs for big bets) | **Open tradeoff:** Per-branch previews before landing protect `main` but stall merges, grow rebase drift, and miss cross-feature interactions; auto-landing green streams to a living integrated app avoids merge stalls and tests the whole app together, but leans heavily on Gate + Review trust and upfront POCs. |
| **Long-term code entropy** | Monitor loop performance over time to spot messy code without reading every diff | **Strong fit:** Mirrors `/skill-review`'s philosophy (telemetry-driven maintenance rather than manual inspection of every artifact), applied to codebase and delivery-loop health. |

## Tensions & Tradeoffs
- **The approval-router trap:** Parallelizing 3–4 streams without pushing the trust boundary up to "behaviors defined" multiplies low-level stops (Q&A, `Setup-Card Approval`, `Phase Review`, `Branch Landing`), pulling the Developer *deeper* into low-level juggling instead of lifting them to strategy.
- **Disposable POC discipline:** Upfront prototypes clarify requirements cheaply, but keeping and "hardening" prototype code instead of discarding it injects the exact long-term messiness the deep workflow is meant to prevent.
- **Early greenfield coupling:** On Day 1 of an `xyops`-scale app, most features share foundational models, runtime, auth, and UI shell; true parallelism only unlocks after a walking skeleton and core contracts stabilize.
- **Steelman vs. Simplest 80/20 baseline:**
  - *Full vision (Steelman):* Four integrated loops—disposable POC runner, greenfield architectural framing + weighted dependency queue, hands-off parallel deep-workflow streams with automated spec-vs-test trust audit and serial landing queue, and automated loop-performance / code-entropy dashboards.
  - *Simplest 80/20 version:* Start strictly as an **upper-layer portfolio & framing discipline** added after Tracks A/B/C: (1) a lightweight greenfield framing + prioritized feature queue (holding weights, dependencies, and status) feeding the normal Track C + Track A deep workflow, (2) an explicit "disposable spike/POC" convention before entering `/brain-storm` on uncertain bets, and (3) a small number (e.g., 2) of manually or lightly scheduled isolated branches only for features that touch disjoint `Product`s/seams, deferring full removal of `Phase Review`, automated landing queues, and entropy telemetry until Track A + Track C prove themselves on real multi-feature runs.
  - *What the heavier version buys:* True hands-off multi-stream throughput (3–5+ concurrent features without human approval bottlenecks) and objective drift/entropy detection as an app grows to thousands of commits.
- **Assumptions to verify:**
  - Whether Track A's deferred independent spec-vs-test verification can reliably catch weak acceptance tests without human `Phase Review` (still untested; Track A v1 itself is in development).
  - How much cross-feature contention remains on `.workflow/language.md`, `.workflow/sessions/`, and shared specs once Track C (`cross-product-simplification.md` Increment 3) lands.
  - Which loop-performance metrics actually correlate with codebase messiness vs. normal feature complexity in real runs.

## Sources
- [pixlcore/xyops](https://github.com/pixlcore/xyops) (repo overview and `README.md`, fetched and truncated at 8,000 chars) — concrete target scale (~3,351 commits; job scheduler, visual DAG workflows, fleet monitoring & snapshots, alerting/remediation, incident ticketing, SSO, web UI, worker agents, CLI, MCP, plugins) used to stress-test greenfield multi-feature delivery.
- Local repo evidence: `docs/workflow-process.md`, `.workflow/language.md`, `.github/skills/brain-storm/SKILL.md`, `.github/skills/behavior-spec/SKILL.md`, `.github/skills/work-planner/README.md`, `.github/skills/work-planner/references/PLAN-FORMAT.md`.
- Related in-flight incubations referenced by the Developer: `.workflow/incubations/cross-product-simplification.md` (Track C) and `.workflow/incubations/autonomous-execution-and-feature-slicing.md` (Track A).

## Open Threads
- **Where hands-on playtesting belongs in a multi-stream flow:** Per-branch pre-landing previews vs. auto-landing green streams to a living integrated app (or risk-tiered hybrid) paired with disposable upfront POCs.
- **Greenfield Day-1 to parallel fan-out:** What System Framing and the initial walking skeleton must settle so 20–50+ features can actually be weighed, queued, and split into non-colliding streams.
- **Shared-truth contention across parallel branches:** How concurrent streams handle `.workflow/language.md` (`Glossary`), `.workflow/sessions/`, shared `Behavior Spec`s, and serialized landing onto `main`.
- **Loop performance / code-entropy signals:** What observable metrics (review findings, fix rounds, Gate/mutation trends, valve trips, complexity) should trigger cleanup/refactor work in the queue, and how that relates to `/skill-review`.
- **Add-on boundary & sequencing:** What truly lives in an optional upper manager/scheduler skill added at the end vs. what requires small enabling hooks in Track A v2 or Track C.

## Pick Up Here
- Start by reacting to the **hands-on playtesting tradeoff** across parallel streams (pre-landing per-branch previews vs. auto-landing green streams into a living integrated app, paired with disposable upfront POCs), then walk through a concrete Day-1-to-fan-out sequence for an `xyops`-sized app and compare the full 4-loop vision against the simplest 80/20 add-on baseline.
