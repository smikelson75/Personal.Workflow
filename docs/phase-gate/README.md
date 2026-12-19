# The Phase Gate

The Phase Gate is the deterministic checkpoint that closes a Phase. When every Slice of a Phase is `completed`, `/pull-work` sets the phase `gating`, sets `Next: gate PNN`, and runs every step of the phase header's `Gate` commands — as commands, not reasoning. The Gate decides exactly one thing: does `Next` move to `review PNN` (all steps pass) or `triage PNN` (any failure or survivor)?

This is the hub document. Each step and post-gate stage has its own page:

| # | Step | Page | One-line check |
| --- | --- | --- | --- |
| 1 | Full Suite | [01-full-suite.md](./01-full-suite.md) | Every test passes, excluding only `Known failures` owned by a later Phase; later passes defer the sibling suites when the suite line can be split |
| 2 | Traceability | [02-traceability.md](./02-traceability.md) | Every scenario ID owned by this Phase's Cards has a tagged test that ran and passed |
| 3 | Locked Tests | [03-locked-tests.md](./03-locked-tests.md) | Oracle files are byte-identical to the `Tests locked` commit |
| 4 | Mutation Testing | [04-mutation-testing.md](./04-mutation-testing.md) | Unit tests kill mutants in the files this Phase changed |
| — | Review (after pass) | [05-review.md](./05-review.md) | three `code-review` agents run the Review Lenses on every code Phase |
| — | Triage (after fail) | [06-triage.md](./06-triage.md) | Every finding becomes a `fix` / `test-fix` Card, a Revise, or a spec redirect |

## Where the Gate Sits in a Phase

```mermaid
flowchart TD
    Build["Build Slices<br/>(junior-engineer / senior-engineer / main session)"] -->|every slice completed| Gating["Phase set gating<br/>Next: gate PNN"]
    Gating --> S1["1. Full suite"]
    S1 --> S2["2. Traceability"]
    S2 --> S3["3. Locked-tests check"]
    S3 --> S4["4. Mutation testing"]

    S1 -->|failure| Triage
    S2 -->|failure| Triage
    S3 -->|oracle changed| Triage
    S4 -->|survivors| Fix["Mutation Fix Rounds"]
    S4 -->|incomplete run| MStop["Mutation stopped; Next stays gate PNN"]

    S4 -->|all pass| Review["Next: review PNN<br/>three Review Lenses on every code Phase"]
    Review -->|clean| Def["Deferred suite run<br/>(sibling suites, when due)"]
    Def -->|fails| Triage
    Def -->|passes| Done(["Phase completed<br/>Next: plan PNN+1 / carry-forward / done"])
    Review -->|"confirmed findings"| Rounds["phase-lead fix rounds (max 5)<br/>fix Cards, then the Gate reruns"]
    Review -->|"Stop: line or stall"| Blocked(["Next: blocked SNN"])
    Rounds --> Build
    Triage["Next: triage PNN<br/>classify → fix / test-fix / Revise"]
    Triage -->|"fix and test-fix Cards added,<br/>phase back to in progress"| Build
```

Two rules govern every pass:

- **Every step, every time.** The Gate reruns all of its steps on every pass, including after a review-driven `fix` Card. Only the suite step gets smaller, and only when the suite line can be split: after one full pass it leaves the sibling `Product` suites to one deferred run before the Phase completes. Traceability and the lock check are never skipped. (Source: [pull-work SKILL.md](../../.github/skills/pull-work/SKILL.md), Gate section.)
- **A passing Gate is the permission to commit.** `/pull-work` commits at the transition without asking; messages follow [conventional-commit](../../.github/skills/conventional-commit/SKILL.md) rules with the plan's slug as scope.

## Lanes

| Lane | Gate steps that run | Lock | Who writes tests |
| --- | --- | --- | --- |
| `standard` | All four | Tests committed and locked at Phase Review; guard hook active | `test-author` (main session for small phases) |
| `small` (≤ 2 slices, no new product interface, no ADR candidate) | Full suite, and the deferred suite run after Review | `Tests locked: none (small lane)` — nothing locked | Main session |

## Where Each Gate Command Comes From

The Gate is data, not code: `work-planner` writes the four commands into the phase header when the Phase is planned, and `/pull-work` runs them. The suite and traceability steps go through `gate-suites.mjs`, which reads the suite command, the scenario IDs, and the `Known failures` from the header. Before `/work-planner` commits the phase file, [suite-line.mjs](../../.github/skills/pull-work/scripts/suite-line.mjs) `check` tests the suite line and the Harness `run` command. A suite line that cannot be split gets the marker `- deferral: off - <reason>`.

```mermaid
flowchart LR
    WP["work-planner<br/>(planning, at phase start)"] -->|writes| PH["phase-NN.md header<br/>Gate: suite / traceability / lock / mutation<br/>Harness: run / tag / count / assert<br/>Known failures"]
    WP -->|writes| PM["plan.md<br/>Tests locked ref, Oracle paths,<br/>Phase base ref, Next line"]
    PH -->|read by the Gate scripts| PW["/pull-work Gate step"]
    PM -->|lock ref + oracle| PW
    PW -->|pass| Rev["Review"]
    PW -->|fail| Tri["Triage"]
```

The formats are defined in [PHASE-FORMAT.md](../../.github/skills/work-planner/references/PHASE-FORMAT.md) (Gate, Harness, Known failures, Card schema) and [PLAN-FORMAT.md](../../.github/skills/work-planner/references/PLAN-FORMAT.md) (`Tests locked`, `Oracle`, `Phase base`, `Review pending`, `Next`).

## Component Inventory

| Component | Kind | Role in the Gate |
| --- | --- | --- |
| [pull-work SKILL.md](../../.github/skills/pull-work/SKILL.md) | Skill (orchestrator) | Routes `gate` → `review` → `triage`, runs the commands, commits transitions |
| [phase-NN.md header](../../.github/skills/work-planner/references/PHASE-FORMAT.md) | Artifact | Holds the four Gate commands, Harness lines, and `Known failures` |
| [plan.md](../../.github/skills/work-planner/references/PLAN-FORMAT.md) | Artifact | Holds `Tests locked`, `Oracle`, `Phase base`, `Next` |
| [gate-suites.mjs](../../.github/skills/pull-work/scripts/gate-suites.mjs) | Deterministic script | Runs the suite step (`run`), the Traceability verdict over its saved results (`trace`), the sibling suites before completion (`deferred`), and the re-verify check after a `main` merge (`landing`) |
| [guard-locked-tests.mjs](../../.github/hooks/scripts/guard-locked-tests.mjs) + [locked-tests.json](../../.github/hooks/locked-tests.json) | Pre-tool hook | Real-time denial of locked-test edits, with the Gate's lock step as backstop; also denies agent edits of the Waiver File `.workflow/mutation-waivers.json` |
| [fixture-leak.mjs](../../.github/skills/pull-work/scripts/fixture-leak.mjs) | Deterministic script | Flags test literals copied into product code; a hit is a clue for the `Cross-File & Sibling Consistency` lens only |
| [mutation-run.mjs](../../.github/skills/pull-work/scripts/mutation-run.mjs) + mutation Language Add-on (e.g. [stryker-dotnet](../../language-addons/csharp/stryker-dotnet/SKILL.md)) | Deterministic script + add-on skill | Mutation step: the script runs the add-on named in `mutation.workflow.json` and acts on its exit code; the add-on holds the tool-specific gate script and setup |
| `code-review` agent ([agents README](../../.github/agents/README.md)) | Subagent | Post-gate review of every code Phase, run three times in one parallel batch (one per Review Lens); returns only high-confidence defects with a failing input or proof |
| `phase-lead` agent ([agents README](../../.github/agents/README.md)) | Subagent | Settles one Review round's findings: merges, runs the proof ladder, sweeps sibling copies, and returns fix Cards or one stop trigger; paired with [review-round.mjs](../../.github/skills/pull-work/scripts/review-round.mjs), which counts rounds from the phase file |
| `test-author` / `test-reviewer` agents | Subagents | Fixture Repair pipeline for `Scope: fixture` and `Scope: regression` Cards (from Triage, a `senior-engineer` stop, or a Review round), checked by [oracle-edit.mjs](../../.github/skills/pull-work/scripts/oracle-edit.mjs) |
| [plan-check.mjs](../../.github/skills/pull-work/scripts/plan-check.mjs) | Deterministic script | Pre-completion check that `plan.md` reflects the finished Phase correctly |

## Reading Order

1. [Full Suite](./01-full-suite.md) — the harness contract and `Known failures`
2. [Traceability](./02-traceability.md) — scenario IDs, tags, and `gate-suites.mjs trace`
3. [Locked Tests](./03-locked-tests.md) — the lock ref, the guard hook, and Fixture Repair
4. [Mutation Testing](./04-mutation-testing.md) — the shared protocol and the stack adapters
5. [Review](./05-review.md) — what happens after a passing Gate
6. [Triage](./06-triage.md) — what happens after a failing Gate

For the Gate in the context of the whole workflow, see [workflow-process.md](../workflow-process.md), section 8.

<!-- tracked-doc: workflow-core -->
