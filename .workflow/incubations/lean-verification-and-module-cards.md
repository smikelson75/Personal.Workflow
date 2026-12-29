# Incubation - Lean Verification and Module Cards

Status: graduated
Started: 2026-12-28
Updated: 2026-12-28

## Spark
- Synthesized from `.workflow/incubations/card-quality-and-rework.md` (started 2026-12-23) and `.workflow/incubations/acceptance-to-unit-test-tiering.md` (started 2026-12-27) after measuring the live impact of Relief #1 (`workflow-core` P49, `4f89ca3`) and Relief #2 (`workflow-core` P50, `1834147`) on `home-repo-workflow` P20 (`dd9f7ae`) and P21 (`b87a2b3`).
- Both reliefs worked on their targets (engineer test-scope discipline, diff-baseline lint on Review fix `Card`s, one full suite per `Phase`, one mutation round, zero compactions), leaving two clear remaining drags: a **21.0-minute full `Gate` suite** and **multi-round `phase-lead` `Review` churn** (including cross-`Product` sibling sweeps and flaky regression bounces).
- Goal: shape a single, bounded multi-`Phase` `Feature` on an empty `Feature Queue` that cuts `Gate` runtime, bounds `Review` churn and unnecessary Developer interruptions, and pairs cheapest-boundary test tiering with module-scoped `Card`s.

## Current Mental Model
- **Three reinforcing pillars, sequenced as small `Phase`s so each step makes the next cheaper to build:**
  1. **Bounded `Review` & Fewer Interrupts:** Keep `phase-lead` sibling sweeps inside the active `Product`, turning cross-`Product` sightings into advisory `Follow-up:` notes in the `Landing Audit` (preserving real bug discovery without blind cross-`Product` edits). Scope Round 2+ re-reviews strictly to the fix diff, stop `## Rejected claims` from spawning a post-mutation Round 4 for exotic mutants, and give `test-author` a bounded retry on mechanical fixture/flake rejects before waking the Developer.
  2. **Test Tiering + Module-Scoped `Card`s (designed together):** Move vertical slicing up to the `Phase` level (verified by thin locked `@acceptance` CLI/IO/wiring tests). `Card` 1 builds a walking skeleton that proves wiring and sets coarse, behavior-shaped module boundaries; Wave 2 `Card`s build cohesive pure modules in parallel. Keep independent upfront locking by `test-author` for *both* thin `@acceptance` tests and coarse `@unit` module-contract tests (kept separate from unlocked engineer/mutation unit files) so anti-gaming holds for `junior-engineer` and `mutation: none` repos without locking internal helper design.
  3. **Targeted Legacy Test Migration:** Tiering new `Phase`s stops growth, but reclaiming today's 21m `Gate` requires profile-driven demotion of only the slowest existing subprocess files (`workflow-core` and `skill-review`) whose pure logic already lives in `*-core.mjs`, plus opportunistic demotion on future amendments.

```text
  [1. Bounded Review & Fewer Interrupts]   (first, small Phase -> protects building the rest)
     - Sibling sweeps stay inside the active Product; cross-Product copies become
       advisory Follow-up lines in the Landing Audit (keep discovery, no blind edits)
     - Re-review rounds (Round 2+) inspect only the fix diff
     - Rejected mutant claims settle as needs-test / dropped / open (no post-mutation Round 4)
     - Bounded retry on mechanical test-author / flake rejects before waking Developer
                     |
                     v
  [2. Test Tiering + Module-Scoped Cards]  (core contract, designed together)
     - Phase = 1 vertical slice: thin locked @acceptance tests (CLI / IO / wiring only)
     - Card 1 = walking skeleton (proves wiring + sets coarse module boundaries)
     - Wave 2 Cards = cohesive pure modules, running in parallel
     - Locked @unit contract tests written upfront by test-author against ONLY the
       coarse behavior-shaped module entry point (separate from unlocked engineer/mutation
       unit files); Traceability reads both @acceptance and @unit TAP output
                     |
                     v
  [3. Targeted Legacy Test Migration]      (Pareto cleanup of the 21m Gate)
     - Profile-driven demotion of only the slowest existing subprocess files
       (workflow-core: 13.3m / 63%; skill-review: 4.4m / 21%) whose logic already
       lives in *-core.mjs -> bring 21m Gate toward ~3-5m
     - Opportunistic demotion on future amendments; leave 327 fast markdown-marker tests alone
```

### Verified Post-Relief Baseline (Observed 2026-12-27 to 2026-12-28)
- **Live post-Relief #2 sessions** (observed in Claude Code Conversation Logs `8c8873a4`, `db2ced01`, `6c7a97a9`, `808050f1`, `64ac8890`, `5751e8b5`, `c0a3d4b7` and `main` phase files `phase-50.md`, `phase-20.md`, `phase-21.md`):

| Phase | Planned -> Total `Card`s | Build Time | Review + Fixes + Mutation | Full Suite (1 run) | `/pull-work` Gross | Relief #2 Signals Observed |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| **P50** (`workflow-core`, Relief #2 itself, *pre-install*) | 4 -> 7 | ~24m *(incl. `S03` 16.5m pre-install wide run)* | ~15m (1 Review + 1 mutation round) | 18.7m | 64.0m | Built Relief #2; 0 compactions |
| **P20** (`home-repo-workflow`, post-Relief #2) | **6 -> 23** | **22m** (`S01`–`S06`, 0 retries) | **~78m** (4 Review rounds + 1 mutation round) *(+26.4m mid-phase bounces)* | **20.9m** (3,890 tests) | **127.5m** *(~154m incl. bounces)* | **0** `sleep`, **0** `git archive`/`clone`, **0** wide engineer runs, **0** forced legacy lint refactors (`S16` left 18 old errors untouched), **0** compactions |
| **P21** (`home-repo-workflow`, verify-only) | 2 -> 2 | **1.3m** (`S01`–`S02`) | **0.1m** (no code changed) | **21.1m** (3,895 tests) | **28.2m** *(75% in full suite)* | **0** `sleep`/`archive`/wide runs, **0** compactions |

- **P20 cross-`Product` sweep check** (observed via `git show dd9f7ae -- core/`): `S16` and `S20` modified 11 files across `workflow-core` (7) and `skill-review` (4), adding defensive Git flags (`--no-show-signature`, `--no-follow`, `--untracked-files=normal`, `--diff-merges=first-parent --root`). These were real latent bugs and did not break intent, **but** they landed with zero new tests in those owning `Product`s, reformatted hundreds of untouched lines, fed Round 3's `<pre-fix>..HEAD` diff (`S20`), and squashed cross-`Product` edits into a `home-repo-workflow` landing commit.
- **P20 double bounce to `/work-planner`:** `test-reviewer` rejected `S14` (`R192-99` flaked when two test commits landed in the same second) -> `/work-planner` (`6c7a97a9`) caught a real `R192` spec contradiction on uncommitted/untracked files -> `/behavior-spec` (`808050f1`, 1.5m) -> second `/work-planner` (`64ac8890`, 16.2m) added `S17` and unlocked `/pull-work` #2.
- **P21 `Gate` TAP runtime breakdown** (observed in `C:\Projects\Personal.Workflow\.git\workflow-core\gate\home-repo-workflow-P21\*.tap`):

| P21 Gate Suite File | Wall Time | Tests | Tests >= 3s | Slowest Individual Tests Observed |
| --- | ---: | ---: | ---: | --- |
| `workflow-core-1.tap` | **13.3m** (797.8s) | 1,441 | **902** | `[R190-20]` 119.8s, `[R191-25]` 81.9s, `[R186-06]` 74.2s (`Next` table lookup) |
| `skill-review-1.tap` | **4.4m** (261.0s) | 804 | **494** | `[R69-16]` 98.4s (line-break validation), `[R68-07]` 68.6s, `[R184-09]` 43.5s |
| `own-1.tap` (`home-repo-workflow` + `tests/unit` + `cli`/`integration`) | **3.3m** (196.2s) | 1,557 | **304** | `[R192-116]` 57.3s (P20 Round 4 `U+2028/U+2029` Stack regex), `[R163-04]` 38.3s, `[R163-02]` 36.6s (`min(8, host, config)`) |
| `workflow-check-1.tap` | **0.1m** (5.1s) | 124 | **1** | `[R2-20]` 4.2s |
| **Total** | **21.0m** | **3,926** | **1,701** | **63% of wall time is `workflow-core`; 1,701 tests take >= 3s each** |

- **Current test-runner & locking touchpoints** (observed in `done-when.mjs` / `own-tests-core.mjs`, `gate-suites.mjs`, `guard-locked-tests.mjs`, `card-check.mjs`, `test-author.agent.md`): `done-when.mjs before` runs only `Acceptance tests` (stopping if empty); `own` appends whole-file runs for test files in `Files` outside `Oracle`; `guard-locked-tests.mjs` and `card-check.mjs` block edits to `Oracle` paths tracked at `Tests locked`; `test-author.agent.md` currently forbids importing internals; `gate-suites.mjs trace` already traces `Scenario` IDs across `own-*.tap` (including `tests/unit/`).

## What Fits vs. What Clashes

| Dimension | Older / Alternative Pattern | Our Context & Take |
| --- | --- | --- |
| **Cross-`Product` sibling sweeps (`R145`)** | Search entire repo and pull every copy into the current `Phase`'s fix `Card` | **Clashes in multi-`Product` monorepos:** finds real latent bugs, but edits foreign `Product`s without their spec or tests and triggers Round 3 cascades. Fix in-`Product` siblings; log cross-`Product` copies as advisory `Follow-up:` notes in `Landing Audit`. |
| **Cheapest-boundary test tiering (`qa-design`)** | Assign `@unit` / `@integration` / `@e2e` to the cheapest boundary that proves each contract | **Fits strongly:** directly targets the 1,701 slow subprocess tests (36–120s each for pure logic) alongside our existing `*-core.mjs` split. |
| **Who authors `@unit` `Scenario`s** | Engineer writes unlocked `@unit` tests (Option B / `qa-design`), relying on Stryker + `Review` | **Clashes with autonomy & anti-gaming goals:** Stryker verifies assertions match *code*, not *spec*, and doesn't exist on `mutation: none` repos. Keep independent upfront locking by `test-author` at coarse, behavior-shaped module contracts, with separate unlocked engineer/mutation unit files. |
| **Vertical slice at `Phase` level + Module `Card`s** | Keep 1 `Card` = 1 mini vertical slice through CLI | **Fits when paired with test tiering:** avoids 5 serial `Card`s editing one file (P20 `S01`–`S05`) and naturally produces coarse module boundaries for locked `@unit` contracts; `Card` 1 must be a walking skeleton, not paper-only interfaces. |
| **Big-bang legacy rewrite & markdown-marker tests** | Rewrite all ~400 acceptance files and 327 `.md`-marker tests together | **Clashes:** 327 markdown-marker files are a prose-churn issue, not a runtime bottleneck; restrict legacy migration to the top slowest subprocess files in `workflow-core` and `skill-review`. |

## Tensions & Tradeoffs
- **Planner over-specification risk on locked `@unit` contracts:** If `/work-planner` pins fussy internal micro-APIs instead of one coarse, behavior-shaped entry point per pure module, locked `@unit` tests would trade CLI brittleness for signature brittleness.
- **Locked vs. unlocked unit files under `Oracle`:** Separating locked `@unit` contract files (owned by `test-author` / `Oracle`) from unlocked engineer and mutation-round unit files (edited in `Files` and by mutation rounds) needs a clean boundary in `guard-locked-tests.mjs`, `card-check.mjs`, and `done-when.mjs`.
- **Knowing a `Product`'s source boundary:** `plan.md` currently declares only `Oracle` (test paths), not owned source folders, so bounding `phase-lead`'s sibling sweeps to the active `Product` requires a crisp way to know which source paths belong to which `Product`.
- **Simplest 80/20 baseline (reviewed and weighed against Steelman):**
  - *80/20 cut:* Ship Pillar 1 (Bounded `Review`) + Pillar 2a (Test Tiering with locked coarse `@unit` contracts on today's `Card` structure) + Pillar 3 (demoting the top ~15–20 slowest `workflow-core` files), deferring Walking-Skeleton + Wave 2 Module-Scoped `Card`s until measured.
  - *Chosen Steelman (all 3 pillars together):* Keeps Module-Scoped `Card`s together with Test Tiering so `/work-planner` is redesigned once, Wave 2 module boundaries naturally keep locked `@unit` contracts coarse and parallel, and every deferred item outside the 3 pillars stays out of scope.
- **Assumptions to verify:**
  - Whether coarse, behavior-shaped module contracts avoid signature-lock churn during build and mutation rounds.
  - Whether bounded `test-author` retries on mechanical fixture/flake rejects eliminate P20-style `R192-99` bounces without weakening `Oracle` integrity.
  - How much wall time drops from demoting the top slowest `workflow-core` and `skill-review` subprocess files (targeting 21m -> ~3–5m).
  - Whether walking-skeleton `Card` 1 prevents late integration surprises when Wave 2 pure-module `Card`s run in parallel.

## Sources
- Local logs, diffs, and specs observed (no new external URLs fetched in this session):
  - `main` commits `1834147` (`workflow-core` P50 / Relief #2), `dd9f7ae` (`home-repo-workflow` P20, incl. `git show dd9f7ae -- core/`), and `b87a2b3` (`home-repo-workflow` P21).
  - Claude Code Conversation Logs (`C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow\`): `8c8873a4` (P50), `db2ced01` / `6c7a97a9` / `808050f1` / `64ac8890` / `5751e8b5` (P20), and `c0a3d4b7` / `71c7f5d4` (P21).
  - P21 `Gate` TAP files: `C:\Projects\Personal.Workflow\.git\workflow-core\gate\home-repo-workflow-P21\*.tap`.
  - Workflow specs & agents: `core/agents/phase-lead.agent.md`, `core/agents/code-review.agent.md`, `core/agents/test-author.agent.md`, `core/skills/pull-work/SKILL.md`, `core/skills/pull-work/scripts/{done-when.mjs,own-tests-core.mjs,gate-suites.mjs}`, `core/hooks/guard-locked-tests.mjs`, `.workflow/specs/workflow-core-spec.md` (`R145`), and `.workflow/sessions/context-2026-12-11-0735.md`.
  - Prior incubation inputs: `.workflow/incubations/card-quality-and-rework.md` and `.workflow/incubations/acceptance-to-unit-test-tiering.md` (which referenced `AI.Workflows` `qa-design` SKILL.md and `GHERKIN-FORMAT.md`).

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Deliver a single multi-`Phase` `Feature` (*Lean Verification & Module `Card`s*) in small 3–5 `Card` `Phase`s across three ordered pillars: (1) bound `phase-lead` `Review` sweeps to the active `Product` (reporting cross-`Product` copies as `Landing Audit` follow-ups), keep Round 2+ re-reviews diff-local, stop post-mutation Round 4 escalations from rejected mutant claims, and add a bounded `test-author` retry on mechanical fixture/flake rejects; (2) pair cheapest-boundary test tiering (`@acceptance` vs. `@unit`) with `Phase`-level vertical slicing (walking-skeleton `Card` 1 + parallel Wave 2 module-scoped `Card`s), using independent upfront locking by `test-author` for both thin `@acceptance` tests and coarse, behavior-shaped `@unit` module contracts kept separate from unlocked engineer/mutation unit files; (3) run a Pareto profile-driven demotion of only the slowest existing subprocess acceptance files (`workflow-core` and `skill-review`) whose pure logic already lives in `*-core.mjs`, plus opportunistic demotion on future amendments.
- **Kept vs. Rejected / Deferred:**
  - *Kept:* Bounded `phase-lead` `Review` & cross-`Product` advisory follow-ups; Round 2+ diff-local re-reviews; no post-mutation Round 4 on rejected mutant claims; bounded `test-author` flake retry; cheapest-boundary `@acceptance`/`@unit` tiering with independent upfront locking at coarse module boundaries; `Phase`-level vertical slicing (walking skeleton + parallel module `Card`s); Pareto demotion of top slowest existing `workflow-core` and `skill-review` subprocess tests.
  - *Rejected / Deferred:* Other `Language Add-on`s (out of scope for now); 327 markdown-marker tests; 4 extra `Card Check` searches; `408 KB` spec-shrinking; Layer B test-runner hook; `SessionStart(compact)` re-injection; parallel `Fixture Repair`; blocking complexity `Review Lens`; CI; big-bang rewrite of all ~400 test files.
- **Main questions for `/brain-storm` to resolve:**
  1. How `phase-lead` knows each `Product`'s owned source boundary (since `plan.md` currently declares only `Oracle`), and the exact shape of cross-`Product` advisory `Follow-up:` lines in the `Landing Audit`.
  2. How `Oracle`, `guard-locked-tests.mjs`, `card-check.mjs`, and `done-when.mjs` distinguish locked `@unit` contract files from unlocked engineer/mutation unit files, and how unit-only module `Card`s satisfy pre-dispatch checks (`done-when.mjs before`).
  3. Concrete guardrails ensuring `/work-planner` and `test-author` lock only coarse, behavior-shaped module boundaries rather than brittle internal helper signatures.
  4. The exact bounded retry rule for mechanical `test-author` fixture/flake rejects vs. immediate stops on `spec-gap` or `weakened-assertion`.
  5. Preserving exact historical `[R#-NN]` `Scenario` IDs when demoting slow CLI tests into locked `@unit` contract files, and the exit target for the legacy migration `Phase`.
- Handoff: `/brain-storm from .workflow/incubations/lean-verification-and-module-cards.md`
