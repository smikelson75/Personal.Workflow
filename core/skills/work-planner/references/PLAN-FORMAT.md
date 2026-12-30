# Plan Format

Purpose: `.workflow/plans/<artifact-slug>/plan.md` is the routing table and the only status record. A new session resumes from its `Next` line without reading anything else.

Phase files sit beside it as `phase-NN.md` ([format](PHASE-FORMAT.md)).

## Include Always

- link to the spec
- `Lane` line: `small` or `standard` (SKILL.md Lanes)
- `Next` line
- `Tests locked` ref
- `Oracle` line: the repo-relative paths, in backticks, whose union holds every card's `Acceptance tests` (locked unit suites included), fixtures, and test configuration. The gate's lock command and the locked-test guard hook (`.github/hooks/scripts/guard-locked-tests.mjs`) read it.
- `Phase base` ref (legacy, optional): older plans carry it; `/pull-work` reads it only on `main`; on a Working Branch Gate mutation and Review diff against `main`, and Branch Landing drops a branch-only one
- `Reconciled` line: the commit that last changed the spec when the plan was last reconciled with it; `/pull-work` compares the spec at `HEAD` with that commit
- `Review pending` line, only while the active phase is in Review: the IDs of review-driven `fix` Cards still pending
- current state and gap
- phase table
- slice table for the active phase
- `ADR candidates`, only while any await approval
- `Carry-forward`, only while cross-phase reminders or deferred edge-case tests await a later phase

## Carry-forward

Items that must survive fresh `/pull-work` sessions instead of living only in a disposable phase brief. One bullet per item, of two kinds:

- Intra-plan staging note: `P0N -> P0N+k: <note>` (for example, an edge-case test to include in a later phase); the legacy `PNN: <note>` form is still accepted.
- Closing hold: a failing-suite hold (the failing suite command and the cross-plan failure) or a spec-gap hold (the gap, with the spec commit hash that must resolve it).

Only `work-planner` clears entries (the sole clearing owner): staging notes once planned into a card or covered by completed work, closing holds once verified. Omit the section when empty.

## ADR Candidates

Decisions that passed the ADR Gate and await the user's approval at the next checkpoint. One bullet each: the decision, the alternatives with why they lost, and `supersedes NNNN` when it reverses an ADR. Remove an entry once its ADR is written or the user rejects it; omit the section when empty.

## Next Line

One line stating what happens next. During execution it can join the parts below with `;`, for example `Next: P02 S05; running S03; blocked S04 - pointer missing`.

- `PNN S03, S04` lists `ready` slices whose dependencies are `completed` and whose `Files` don't overlap each other or any `in progress` slice. They can run in parallel. A `ready` `Scope: move` Card is the exception: it is never listed here and runs as `fixture repair SNN`.
- `running S03` lists slices that are `in progress`.
- `blocked S04 - <reason>` lists slices awaiting Revise.
- `phase review PNN` means `planned` cards need tests and user approval.
- `fixture repair S06` means a `Scope: fixture`, `Scope: regression`, or `Scope: call` card runs Fixture Repair without the user. It also names a `ready` `Scope: move` card, whose removal of the old cases the user approved at phase review.
- `gate PNN` means that `Review` completed, and the mutation step, the full suite, and the checks of the `Phase` run.
- `review PNN` means every slice is `completed` and the `Review Lenses` run.
- `triage PNN` means the gate or review failed.
- `plan PNN` means the previous phase completed.
- `carry-forward PNN` means phase `PNN` is held on a cross-plan failure; `work-planner` re-verifies the hold.
- `carry-forward` means plan work is finished but `## Carry-forward` entries remain to verify before closing.
- `done` means every requirement and quality threshold has a passing scenario, and every rule-by-capability pair has a passing scenario or an approved not-expressible entry.

Whoever changes a status recomputes `Next` in the same write.

## Statuses

- phase: `planned`, `in progress`, `gating`, `completed`
- slice: `planned` (card written, not approved), `ready` (approved; tests locked and failing, or a setup card), `in progress`, `completed`, `blocked`

The main session sets every status. Phase and card files carry no status.

## Test Lock

`standard` lane only; a `small` plan writes `Tests locked: none (small lane)`.

`Tests locked` is one plan-wide git ref. The oracle is the union of every card's `Acceptance tests` paths across all phases, including fixtures and test configuration.

At each approved Phase Review, and after each passed Fixture Repair, the main session:

1. confirms `git diff <current lock> -- <oracle>` touches only the paths of the cards just reviewed or repaired
2. commits those paths, without asking (the approval or the passed repair is the permission)
3. sets `Tests locked` to that commit and commits `plan.md` separately, because a commit cannot record its own hash

The gate fails if `git diff --exit-code <lock> -- <oracle>` shows any change. Between locks, the guard hook denies edit-tool writes to oracle files that exist at the lock. During `phase review` it allows any oracle file, because the lock step above checks the diff; during `fixture repair SNN` it allows only that card's `Acceptance tests` in the newest phase file. Shell writes bypass the hook, so Dispatch also runs the lock diff after every slice.

## Rules

- current truth only; no history
- one line of intent per phase; detail lives in the phase file
- never restate card content; the slice table holds only ID, name, and status
- the slice table covers the active phase only; when a phase completes, drop its slice table and keep its phase row
- future phases need enough intent to plan from later, nothing more
- the gap line lists IDs separated by `, `, adds ` partial` to a partly covered ID, adds `<ID> @ <capability>` for each pair with neither a passing scenario nor an approved not-expressible entry, and reads `none` when `Next: done`.

## Skeleton

```md
# <Product> plan

- Spec: [<slug>-spec.md](../../specs/<slug>-spec.md)
- Lane: standard
- Next: P02 S03, S04
- Tests locked: `e4f5a6b`
- Oracle: `tests/acceptance`
- Reconciled: `e4f5a6b`

## Current state
- stack: ...
- harness: <command> - drives <interface>; runs | broken | absent
- suite baseline: green | failing: <tests>
- mutation: <A> (<stack>) | none | skipped - <cause>
- in place: ...
- gap to spec: R4, R6, R2 partial

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | <name> | completed | R1, R2 | [phase-01](phase-01.md) |
| P02 | <name> | in progress | R3, R4, Q-latency | [phase-02](phase-02.md) |
| P03 | <name> | planned | R5 | |

## P02 slices

| # | Slice | Status |
|---|-------|--------|
| S01 | <name> | completed |
| S02 | <name> | completed |
| S03 | <name> | ready |
| S04 | <name> | ready |

## ADR candidates
- <decision> - over <alternative> (<why rejected>), <alternative> (<why rejected>)
```
