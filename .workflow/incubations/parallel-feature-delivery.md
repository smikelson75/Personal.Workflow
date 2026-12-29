# Incubation - Parallel Feature Delivery

Status: incubating
Started: 2026-12-29
Updated: 2026-12-29

## Spark
- Split out of `.workflow/incubations/greenfield-app-parallel-delivery.md` so that it can be planned and queued as its own `Feature`. It joins that note's parallel streams and landing queue with Track A v2, which `graduated/autonomous-execution-and-feature-slicing.md` deferred.
- Goal: deliver several `Feature`s at the same time, land them on `main` one by one, and stop routine `Phase Review` from making the Developer the bottleneck.

## Current Mental Model
- Carried-over leaning: the trust boundary moves up to "behaviors defined". After that, each stream plans, builds, and reviews by itself, and a **release valve** calls the Developer only for a test-trust breach, a spec gap or contradiction, a hard-to-reverse `ADR candidate`, or a conflict between streams.
- The three parts depend on each other: parallel streams without hands-off `Phase Review` only multiply the stops, and without a landing queue they collide on `main`.

```text
  Feature Queue -> behaviors defined
                        |
  =============== TRUST BOUNDARY =============== (release valve -> Developer)
                        |
        +---------------+---------------+
        v               v               v
    Stream A        Stream B        Stream C     isolated Working Branches
    plan -> independent spec-vs-test review -> build -> Review -> Gate
        |               |               |
        +---------------+---------------+
                        v
        Serialized landing queue (one at a time:
        update from main -> Gate again -> land)
                        |
                        v
                   green main
```

### Observed on 2026-12-29 (`main` at `e8dca63`)
- `workflow-core` R187 allows one active `Feature` and one `Next:` command. Two open `Working Branch`es produce a `Warning:` line. Parallel streams would change this rule.
- On `main`, `queue.mjs` refuses queue changes while a `Working Branch` is open, so changing the queue during parallel work needs a new answer.
- The last full suite took 21.1 minutes (`lean-verification-and-module-cards.md`, P21). Every serialized landing would pay for one more run, so the ~3-5 minute target of that `Feature` matters here.
- The `Product Map` (`workflow-core` R212, specified but not built) could help to show which streams touch separate source paths.

## What Fits vs. What Clashes

| Dimension | Initial Idea | Our Context & Take |
| --- | --- | --- |
| **Parallel streams** | 3-5 `Feature`s at once | **Major clash:** one `Glossary`, one `Session Chain`, shared `Behavior Spec`s, and one active `Feature` are all assumed today |
| **Serialized landing** | Update and re-`Gate` each branch before it lands | **Fits `Branch Landing`:** keeps `main` green, but costs a full suite per landing |
| **Hands-off `Phase Review` (Track A v2)** | An independent agent compares the tests with the spec | **Hard and unverified:** weak locked tests would pass the `Gate` without opening the release valve |
| **`Branch Landing` approval** | Land green streams automatically | **Open:** removing `Phase Review` and landing approval together leaves no routine human look at a `Feature` |

## Tensions & Tradeoffs
- **Approval-router trap:** 3-4 streams that keep today's Checkpoints pull the Developer deeper into detail instead of out of it.
- **Order of trust and speed:** hands-off review can be proven on one stream first; parallel streams cannot pay off without it.
- **Simplest 80/20 baseline:** (1) run the independent spec-vs-test reviewer *next to* the human `Phase Review` and count what each one misses, then (2) two streams on separate `Product`s, landed by hand one after the other. The full version adds a scheduler, an automatic landing queue, and more streams.
- **Assumptions to verify:**
  - Whether an independent reviewer reliably catches weak acceptance tests against a fixed `Behavior Spec`.
  - How often two real `Feature`s change the same spec, `Glossary`, or source files.
  - Whether both `Harness`es handle several isolated branches the same way.

## Sources
- `.workflow/incubations/greenfield-app-parallel-delivery.md` (trust boundary, streams, shared-truth contention).
- `.workflow/incubations/graduated/autonomous-execution-and-feature-slicing.md` (Track A v2, deferred `Phase Review` removal).
- `.workflow/specs/workflow-core-spec.md` R187, R212; `core/skills/queue/scripts/queue.mjs`.

## Open Threads
- Is this one `Feature`, or should Track A v2 go first by itself?
- How do parallel streams share `.workflow/language.md`, Sessions, and specs that more than one of them changes?
- Who fixes a stream that breaks when it is updated from `main`: the stream itself, or the Developer through the release valve?
- Where does hands-on testing happen: before landing on each branch, or in the integrated app after it?

## Pick Up Here
- Decide whether to prove the independent spec-vs-test reviewer on a single stream before designing anything parallel.
