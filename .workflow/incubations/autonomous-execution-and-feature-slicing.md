# Incubation - Autonomous Execution and Feature Slicing

Status: incubating
Started: 2026-12-09
Updated: 2026-12-09

## Spark
- Started from investigating why `home-repo-workflow` P12 `S02` bounced back and forth between `/work-planner` and `/pull-work` on `workflow/home-repo-workflow-p13`, and expanded into understanding how `Personal.Workflow` should balance **autonomous execution** (eliminating rubber-stamp handoffs) with **small, human-usable, dogfoodable increments** in the AI era.

## Current Mental Model
- **What actually drove the P11–P12 ping-pong (observed on `workflow/home-repo-workflow-p13`, commits `21cd646`–`670910d`):** Four planned build slices across P11 (`S01`–`S02`) and P12 (`S01`–`S02`) produced **12 separate Conversations (10 handoffs)**. The causes were mostly *not* Oracle assertion changes:
  - Tiny 2-slice Phases cut along technical prerequisites rather than dogfoodable milestones.
  - Review-added `build` cards (`P11 S03`, `P12 S04`) forcing full Phase Review round-trips.
  - `Fixture Repair Check` requiring the restored test to pass—impossible before `S02` was built—which forced a zero-assertion-change `NODE_TEST_CONTEXT` fix (`P12 S03`, `0f42f1c`, `4a41416`) into `Scope: assertion` and Phase Review.
  - `senior` cards getting zero retries in `/pull-work`, reverting all 9 files and bouncing to `/work-planner` just to copy `/pull-work`'s own diagnosis into `Decisions` (`fc64a72` -> `8b8dcb9`).
- **The Rubber-Stamp Paradox (tentative framing):** Frequent mid-flight Checkpoints—including upfront Phase Review—have turned into note-passing and rubber-stamping. That buys *worse* goalpost protection (alert fatigue) while draining attention away from actually getting hands on the built software.
- **Shifted human-leverage arc (tentative):** Keep high human presence upfront (`/incubate`, `/brain-storm`) and light touch in `/behavior-spec`; let an autonomous execution engine handle planning, test locking, coding, and contract-preserving snags (using a strong-model subagent, e.g. Opus, for mid-phase snags inside `/pull-work`); stop mid-flight *only* for spec gaps/contradictions, weakened goalposts/assertions, or hard-to-reverse ADR choices; and return to the Developer once an **executable, human-usable portion** is ready to dogfood, paired with a short **goalpost & decision audit**.
- **AI-era Feature Slicing (tentative):** Adopt the Tech Lead Handbook's 3-part vertical-slice test (*user-visible, user-valuable, cuts through all layers*) and walking-skeleton mindset—while separating **implementation completeness** (widen beyond toy "Hello World" slices because AI writes code fast) from **unproven-bet width** (keep tight: dogfood one real workflow before duplicating it across additional stacks or features).

```text
HIGH HUMAN LEVERAGE            LIGHT TOUCH              AUTONOMOUS ENGINE                    HANDS-ON RETURN
───────────────────            ───────────              ─────────────────                    ───────────────
/incubate ──► /brain-storm     /behavior-spec           Plan ─► Tests ─► Build ─► Gate       "Executable, human-usable
(intent, tradeoffs,            (only surfaces true      (strong-model subagent handles        portion is ready to try"
 1 dogfoodable bet)             open decisions)          snags; stops early ONLY on           + short audit of any
                                                         spec breaks, weakened goalposts,     decisions or test edits
                                                         or hard-to-reverse ADR choices)
```

## What Fits vs. What Clashes

| Dimension | External / Initial Idea | Our Context & Take |
| --- | --- | --- |
| **Locked-test bounce hypothesis** | Assumed P12 `S02` bounced because `/work-planner` reviews Oracle issues and `/pull-work` fixes tests | Observed in `$WORKFLOW_HOME/.claude/skills/{work-planner,pull-work}/SKILL.md`: `Scope: fixture` lets `/pull-work` repair & re-lock, while `Scope: assertion` is edited & re-locked by `/work-planner` itself. Only Bounce 1 touched the Oracle; Bounce 2 was a zero-retry `senior` stop inside `S02`'s own `Files`. |
| **`architect` / strong-model Revise subagent** | Narrow `/work-planner` to upfront planning; `/pull-work` escalates snags to an Opus subagent that updates Cards/tests and resumes | **Fits:** gives fresh Opus context without making the Developer a human courier. **Clashes if unbounded:** if the subagent can silently weaken test assertions or `Done when`, agents grade their own homework. Also observed in `$WORKFLOW_HOME/.workflow-core/hooks/scripts/guard-locked-tests.mjs`: the hook checks `plan.md`'s `Next:` line, not caller identity. |
| **Vertical feature slicing & walking skeleton** | Tech Lead Handbook: slices must be user-visible, user-valuable, full-stack; build one narrow route first to maximize learning value | **Fits:** defines the "executable, human-usable" return point; would have shipped `node-esm` end-to-end to dogfood before building `js`/`ts`/`dotnet` in P10. **Clashes:** current `/brain-storm` -> `/behavior-spec` specifies full breadth upfront, and `work-planner` cuts Phases by technical prerequisites (producing invisible plumbing like P11). |
| **AI-era slice width** | Article targets 1–2 day human slices ("blank form", "echo inputs") and suggests deferring some validation | **Widen code completeness:** skip toy slices so ceremony doesn't exceed build cost, and keep functional tests/destructive guards (since `main` holds live tools). **Keep unproven bets narrow:** AI speeds up coding, not human discovery of how a workflow feels in real use. |

## Tensions & Tradeoffs
- **Guarding initial test quality without human Phase Review:** Removing upfront human Phase Review removes the one moment a human checks whether locked acceptance tests truly enforce the `Behavior Spec` rather than passing trivially. Leaning on an independent reviewer agent against the frozen spec is promising but untested.
- **Sunk-cost drift:** Longer autonomous runs risk spending tokens on a wrong interpretation unless the `Behavior Spec` stays frozen and genuinely hard-to-reverse `ADR candidates` still pause early.
- **Involvement vs. letting go:** Moving human energy from rubber-stamping internal plumbing to dogfooding smaller, real usable increments resolves the false choice between micromanaging and blind trust—provided increments actually end in something immediately runnable.
- **Simplest 80/20 baseline:** Keep `/work-planner` Plan + Phase Review once per larger, *dogfoodable* Phase (stopping 2-slice plumbing splits), add a strong-model subagent inside `/pull-work` strictly for contract-preserving mid-phase snags (tightening `Decisions`, pre-build harness fixes, review-added scenarios), and show a short goalpost audit at `Branch Landing`. Full autonomy (dropping routine Phase Review too) removes the last upfront handoff, at the cost of trusting an independent agent check for initial test quality.
- **Assumptions to verify:**
  - Actual end-to-end handoff and mutation-gate friction once P12 (`S04` + live mutation Gate) and P13 finish on `workflow/home-repo-workflow-p13` (not yet completed as of this note).
  - Whether an independent agent review reliably catches weak acceptance tests against a frozen `Behavior Spec`.
  - Whether Sonnet on high vs. a pinned Opus subagent differs meaningfully on mid-phase Card revision quality.

## Sources
- [Feature slicing — Tech Lead Handbook](https://techleadhandbook.org/ways-of-working/feature-slicing/) — defines vertical slices (user-visible, user-valuable, full-stack), walking skeletons, concrete narrowing questions, and learning-value curves; gave us the crisp criteria for a "human-usable" return point and the distinction between implementation completeness vs. unproven-bet width in the AI era.

## Open Threads
- Where the biggest remaining tension sits between "wider usable chunks, one unproven bet at a time + autonomous internals" and how `Personal.Workflow` works today.
- Reviewing the completed P12 (including `S04` and mutation Gate/fix rounds) and P13 commit trail, plus how dogfooding `/retire-product` (already landed in `workflow-core` P16–P17) feels in practice.
- Where the "Increment 1 (dogfoodable bet)" boundary should be drawn (`/brain-storm` vs. `/behavior-spec` vs. planning) so Phases stop fragmenting into invisible plumbing.
- Choosing between the **80/20 baseline** (keep upfront Phase Review per cohesive dogfoodable Phase) and **Full Autonomy** (drop routine Phase Review; stop mid-flight only on spec breaks, weakened goalposts, or ADR candidates).

## Pick Up Here
- Check how P12 (`S04` + mutation Gate) and P13 finished on `workflow/home-repo-workflow-p13` (and any fresh dogfooding signal from running `/retire-product` or the live mutation Gate), then answer the open question we parked on: where the biggest tension still sits between this model ("wider usable chunks, one unproven bet at a time + autonomous internals") and how `Personal.Workflow` runs today.
