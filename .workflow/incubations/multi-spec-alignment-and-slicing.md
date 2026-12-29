# Incubation - Multi-Spec Alignment and Vertical Slicing (Track C)

Status: incubating
Started: 2026-12-29
Updated: 2026-12-29

## Spark
- Split out of `.workflow/incubations/cross-product-simplification.md` (Increment 3 / Track C) so that it can be planned and queued as its own `Feature`.
- Goal: let one `Feature` that touches several `Product`s be specified together and delivered in thin vertical slices, without reading whole living `Behavior Spec`s each time.

## Current Mental Model
- Carried-over leaning: reshape `/brain-storm` -> `/behavior-spec` -> `/work-planner` once, with three parts that depend on each other:
  1. **Selective living-spec access:** load only the touched sections.
  2. **Coherent multi-spec alignment:** update all touched domain specs together, up front. Without part 1, this multiplies the token cost.
  3. **Vertical feature slicing:** user-visible, user-valuable, full-stack slices. Build each slice completely, but keep unproven bets narrow and dogfood one real workflow before widening.

```text
  Feature idea
       |
       v
  /brain-storm    -> proposes slices: steel thread -> hardening -> migration
       |
       v
  /behavior-spec  -> reads only touched sections of specs A, B, C
       |             and aligns them in one pass
       v
  /work-planner   -> one slice across Products, not all of A, then all of B
       |
       v
  dogfood the slice, then decide on the next one
```

### Observed on 2026-12-29 (`main` at `e8dca63`)
- `workflow-core-spec.md` is 508 KB. The source note recorded ~135 KB, then 318.5 KB on 2026-12-19. The other three specs are 34-128 KB.
- **Overlap with the active `Feature` (Lean Verification & Module `Card`s):** `workflow-core` R216 already specifies that a `Phase` delivers end to end, with a `Walking Skeleton` `Card` and module `Card`s, and R212 adds a `Product Map` of source paths. Neither is built yet. What is left for this note is slicing *above* the `Phase`: across `Product`s, and in `/brain-storm` and `/behavior-spec`.

## What Fits vs. What Clashes

| Dimension | Initial Idea | Our Context & Take |
| --- | --- | --- |
| **One `Plan` per `Product`** | Slice vertically across domains | **Main tension:** the `Feature Queue` runs the earliest stage first across all `Product`s (R187), so today every spec is finished before any `Product` is built |
| **Large living specs** | Load only touched slices | **Strong fit:** the source note measured 3.1M-14.8M cache-read tokens per `/behavior-spec` or `/work-planner` run |
| **Coarse `R#`s** | One requirement per slice | **Clash seen in `R132`:** it bundled pieces of two slices. Either keep requirements thin, or let an `R#` land thin and be amended |
| **Slicing inside a `Phase`** | Walking skeleton first | **Already specified in R216:** build on it, do not design it again |

## Tensions & Tradeoffs
- **Where the first dogfoodable cut is decided:** `/brain-storm`, `/behavior-spec`, or `/work-planner`. Too late, and the full breadth is already specified.
- **Selective access vs. missed contradictions:** reading less saves tokens but can miss a conflicting rule in a section that nobody opened.
- **Simplest 80/20 baseline:** ship selective spec access alone, then measure one real multi-`Product` `Feature`. The full version adds joint alignment and cross-`Product` slices, which changes three skills and possibly the queue's stage order.
- **Assumptions to verify:**
  - Whether spec reading still dominates token use after the changes since 2026-12-19.
  - How much cross-`Product` friction remains once Lean Verification lands.

## Sources
- `.workflow/incubations/cross-product-simplification.md` (Increment 3, Open Threads).
- `.workflow/specs/workflow-core-spec.md` R187, R212, R216.
- [Feature slicing - Tech Lead Handbook](https://techleadhandbook.org/ways-of-working/feature-slicing/) - vertical-slice test and walking skeletons; carried over from the source note, not fetched again.

## Open Threads
- How are touched spec sections found: by `## Product Interfaces`, an index, or a script?
- Should specs also shrink or split, or is selective reading enough? (`deferred-workflow-quality.md` parks spec size as well.)
- How is an `R#` handled when it spans two slices?
- May a `/brain-storm` `Session` be absorbed one slice at a time?
- Does this make Increment 4 in the source note unnecessary?

## Pick Up Here
- Decide whether selective spec access goes first as its own slice, before joint alignment and cross-`Product` slicing.
