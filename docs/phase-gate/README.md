# The Phase Gate

The Phase Gate is the deterministic checkpoint that closes a Phase. When every Slice of a Phase is `completed`, `/pull-work` sets the phase `gating` and `Next: review PNN`. `Review` runs first, then the Gate steps: one mutation step, one full suite, traceability, and the locked-test check. [phase-step.mjs](../../core/skills/pull-work/scripts/phase-step.mjs) names each next step from Git, the plan, and the local record, as a command, not reasoning. A test that breaks in the full suite is repaired in the same run as a `Late Fix`; only a missing test or a changed oracle file moves `Next` to `triage PNN`.

This is the hub document. Each stage has its own page. The table gives the run order; the file numbers do not:

| Order | Step | Page | One-line check |
| --- | --- | --- | --- |
| before the steps | Review | [05-review.md](./05-review.md) | three `code-review` agents run the Review Lenses on every code Phase |
| 1 | Mutation Testing | [04-mutation-testing.md](./04-mutation-testing.md) | Unit tests kill mutants on the lines this Phase changed, with at most one fix round |
| 2 | Full Suite | [01-full-suite.md](./01-full-suite.md) | Every test passes, also those of the sibling `Product`s, excluding only `Known failures` owned by a later Phase; runs once per Phase |
| 3 | Traceability | [02-traceability.md](./02-traceability.md) | Every scenario ID owned by this Phase's Cards has a tagged test that ran and passed |
| 4 | Locked Tests | [03-locked-tests.md](./03-locked-tests.md) | Oracle files are byte-identical to the `Tests locked` commit |
| on a break | Late Fix | [06-triage.md](./06-triage.md) | A test that fails in the full suite and again by itself is repaired in the same run, in at most 3 rounds |
| on a missing test or a changed oracle file | Triage | [06-triage.md](./06-triage.md) | The finding becomes a Revise, a spec redirect, or a report to the user |

## Where the Gate Sits in a Phase

```mermaid
flowchart TD
    Build["Build Slices<br/>(junior-engineer / senior-engineer / main session)"] -->|every slice completed| Gating["Phase set gating<br/>Next: review PNN"]
    Gating --> Review["Review<br/>three Review Lenses on every code Phase"]
    Review -->|"confirmed findings"| Rounds["phase-lead fix rounds (max 5)<br/>fix Cards, then the re-review"]
    Rounds --> Review
    Review -->|"Stop: line or stall"| Blocked(["Next: blocked SNN"])
    Review -->|"clean: Next: gate PNN"| S1["1. Mutation testing<br/>(at most one fix round)"]
    S1 -->|incomplete run| MStop["Mutation stopped; Next stays gate PNN"]
    S1 --> S2["2. Full suite, once<br/>(each failing test runs once by itself)"]
    S2 -->|"a test fails again"| Late["Late Fix round (max 3):<br/>Cards, Review of the fix, one mutation run,<br/>rerun of the broken tests"]
    Late -->|"rerun passes"| S3
    Late -->|"stop reason or stall"| Blocked
    S2 -->|pass| S3["3. Traceability"]
    S3 --> S4["4. Locked-tests check"]
    S3 -->|"missing test"| Triage["Next: triage PNN"]
    S4 -->|oracle changed| Triage
    S4 -->|pass| Done(["Phase completed<br/>Next: plan PNN+1 / carry-forward / done"])
```

Two rules govern the end of every Phase:

- **One full suite per Phase.** The whole suite line runs once, with the sibling `Product` suites. It runs again only when `phase-step.mjs` prints `Step: suite`, or when a `Late Fix` changed a file that `suite.workflow.json` lists as shared. Review fix rounds and mutation work run before it, so they start no suite. Traceability and the lock check are never skipped. (Source: [pull-work SKILL.md](../../core/skills/pull-work/SKILL.md), Gate section.)
- **A passing step is the permission to commit.** `/pull-work` commits at the transition without asking; messages follow [conventional-commit](../../core/skills/conventional-commit/SKILL.md) rules with the plan's slug as scope.

## Lanes

| Lane | What runs at the end of a Phase | Lock | Who writes tests |
| --- | --- | --- | --- |
| `standard` | Review, then all four steps | Tests committed and locked at Phase Review; guard hook active | `test-author` (main session for small phases) |
| `small` (≤ 2 slices, no new product interface, no ADR candidate) | Review, then the full suite | `Tests locked: none (small lane)` — nothing locked | Main session |

## Where Each Gate Command Comes From

The Gate is data, not code: `work-planner` writes the four commands into the phase header when the Phase is planned, and `/pull-work` runs them. The suite and traceability steps go through `gate-suites.mjs`, which reads the suite command, the scenario IDs, and the `Known failures` from the header. Before `/work-planner` commits the phase file, [suite-line.mjs](../../core/skills/pull-work/scripts/suite-line.mjs) `check` tests the suite line and the Harness `run` command. A suite line that cannot be split gets the marker `- deferral: off - <reason>`.

```mermaid
flowchart LR
    WP["work-planner<br/>(planning, at phase start)"] -->|writes| PH["phase-NN.md header<br/>Gate: suite / traceability / lock / mutation<br/>Harness: run / tag / count / assert<br/>Known failures"]
    WP -->|writes| PM["plan.md<br/>Tests locked ref, Oracle paths,<br/>Phase base ref, Next line"]
    PH -->|read by the Gate scripts| PW["/pull-work Gate step"]
    PM -->|lock ref + oracle| PW
    PW -->|every step passes| Rev["Phase completed"]
    PW -->|a break| Tri["Late Fix, or Triage"]
```

The formats are defined in [PHASE-FORMAT.md](../../core/skills/work-planner/references/PHASE-FORMAT.md) (Gate, Harness, Known failures, Card schema) and [PLAN-FORMAT.md](../../core/skills/work-planner/references/PLAN-FORMAT.md) (`Tests locked`, `Oracle`, `Phase base`, `Review pending`, `Next`).

## Component Inventory

| Component | Kind | Role in the Gate |
| --- | --- | --- |
| [pull-work SKILL.md](../../core/skills/pull-work/SKILL.md) | Skill (orchestrator) | Runs `review`, then the `gate` steps, repairs breaks as `Late Fix`es, routes the rest to `triage`, and commits transitions |
| [phase-step.mjs](../../core/skills/pull-work/scripts/phase-step.mjs) | Deterministic script | Read-only; prints the one next `Step:` line at the end of a Phase |
| [phase-NN.md header](../../core/skills/work-planner/references/PHASE-FORMAT.md) | Artifact | Holds the four Gate commands, Harness lines, and `Known failures` |
| [plan.md](../../core/skills/work-planner/references/PLAN-FORMAT.md) | Artifact | Holds `Tests locked`, `Oracle`, `Phase base`, `Next` |
| [gate-suites.mjs](../../core/skills/pull-work/scripts/gate-suites.mjs) | Deterministic script | Runs the suite step and each failing test once by itself (`run`), the Traceability verdict over its saved results (`trace`), the tests of a `Late Fix` round (`rerun`), and the re-verify check after a `main` merge (`landing`) |
| [slow-tests.mjs](../../core/skills/work-planner/scripts/slow-tests.mjs) | Deterministic script | After each suite run or rerun, `fill` records the slow acceptance test files in the `Slow Test List` and sets a `waiting` file back to `moved` when every case of it in the run is approved to stay, and `commit` commits that list when no completion commit follows directly. `moved` and `stays` record the result of a move Card. It never stops the Gate |
| [public-functions.mjs](../../core/skills/pull-work/scripts/public-functions.mjs) | Deterministic script | Read-only; `phase` runs once before Review and prints, for the Brief, the functions of the Phase's changed modules that are public only for tests or unused. It stops nothing and adds no Card |
| [late-fix.mjs](../../core/skills/pull-work/scripts/late-fix.mjs) | Deterministic script | Opens the next `Late Fix` round for the open breaks, at most 3 per Phase |
| [guard-locked-tests.mjs](../../core/hooks/scripts/guard-locked-tests.mjs) + [claude-settings.json](../../core/claude-settings.json) | Pre-tool hook | Real-time denial of locked-test edits, with the Gate's lock step as backstop; also denies agent edits of the Waiver File `.workflow/mutation-waivers.json`, and denies `sleep`, `Start-Sleep`, `git archive`, and `git clone` to both engineer agents |
| [fixture-leak.mjs](../../core/skills/pull-work/scripts/fixture-leak.mjs) | Deterministic script | Flags test literals copied into product code; a hit is a clue for the `Cross-File & Sibling Consistency` lens only |
| [mutation-round.mjs](../../core/skills/pull-work/scripts/mutation-round.mjs) over [mutation-run.mjs](../../core/skills/pull-work/scripts/mutation-run.mjs) + mutation Language Add-on (e.g. [stryker-dotnet](../../language-addons/csharp/stryker-dotnet/SKILL.md)) | Deterministic scripts + add-on skill | Mutation step: the scripts run the add-on named in `mutation.workflow.json`, act on its exit code, and hold the one fix round; the add-on holds the tool-specific gate script and setup |
| `code-review` agent ([agents README](../../core/agents/README.md)) | Subagent | Review of every code Phase before the Gate steps, run three times in one parallel batch (one per Review Lens); returns only high-confidence defects with a failing input or proof |
| `phase-lead` agent ([agents README](../../core/agents/README.md)) | Subagent | Settles one Review round's findings: merges, runs the proof ladder, sweeps sibling copies, and returns fix Cards, follow-ups for copies that the active `Product` does not own, or one stop trigger; paired with [review-round.mjs](../../core/skills/pull-work/scripts/review-round.mjs), which counts rounds from the phase file. It also settles rejected equivalence claims of the mutation step |
| `test-author` / `test-reviewer` agents | Subagents | Fixture Repair pipeline for `Scope: fixture`, `Scope: regression`, and `Scope: call` Cards (from a `Late Fix`, a `senior-engineer` stop, or a Review round), and for `Scope: move` Cards (approved at Phase Review), checked by [oracle-edit.mjs](../../core/skills/pull-work/scripts/oracle-edit.mjs) |
| [plan-check.mjs](../../core/skills/pull-work/scripts/plan-check.mjs) | Deterministic script | Pre-completion check that `plan.md` reflects the finished Phase correctly |

## Reading Order

1. [Review](./05-review.md) — the three lenses and the fix rounds, before any Gate step
2. [Mutation Testing](./04-mutation-testing.md) — the shared protocol, the one fix round, and the stack adapters
3. [Full Suite](./01-full-suite.md) — the harness contract and `Known failures`
4. [Traceability](./02-traceability.md) — scenario IDs, tags, and `gate-suites.mjs trace`
5. [Locked Tests](./03-locked-tests.md) — the lock ref, the guard hook, and Fixture Repair
6. [Late Fix and Triage](./06-triage.md) — what happens after a break

For the Gate in the context of the whole workflow, see [workflow-process.md](../workflow-process.md), section 8.

<!-- tracked-doc: workflow-core -->
