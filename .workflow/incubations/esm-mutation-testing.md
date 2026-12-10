# Incubation - ESM Mutation Testing & Extensibility

Status: dropped
Started: 2026-12-05
Updated: 2026-12-09

## Spark
- Explore adding mutation testing for `Personal.Workflow`'s own ES Modules (zero-dependency `.mjs` files tested with Node's built-in `node:test`), while addressing the concern that the workflow's current mutation integration is not appropriately extendable to other stacks and non-Stryker tools (such as Gremlins for Go or `cargo-mutants` for Rust).

## Current Mental Model
- **Observed bug in Home layout:** `scripts/update-home.mjs` installs Language Add-ons under `$WORKFLOW_HOME/.workflow-core/language-addons/<id>/` and `home/launch.mjs` loads them via a temporary `--plugin-dir`, but `.github/skills/work-planner/scripts/mutation-addon.mjs` only scans `.github/skills/` inside the Project Repo and never reads `WORKFLOW_HOME`. In addition, the existing Stryker add-ons hardcode `.github/skills/stryker-*/scripts/mutation-gate.mjs` as their mutation command.
- **Desired behavior when mutation is missing or mismatched (current leanings):**
  - Repo already has mutation configured, no matching add-on exists yet -> warn and require explicit Developer confirmation before continuing without mutation.
  - `AGENTS.md` names a stack that has no matching add-on -> warn and require explicit Developer confirmation (same as above).
  - Home layout fails to find an add-on installed in the Home Repo -> bug to fix.
  - Repo intentionally has no mutation testing yet -> warn and continue with no confirmation required.
- **Extensibility direction (current leanings):**
  - Remove hardcoded Stryker config filenames from Workflow Core (`mutation-addon.mjs`). Core should stay permanently tool-blind.
  - An already-onboarded Project Repo should own its own pinned mutation command(s) in a repo-level workflow config (conceptually something like a JSON config keyed by stack and capability) so Home Repo updates never silently alter an unchanged Project Repo, and Core can cross-check that config against `AGENTS.md` to catch stack drift or missing add-ons.
  - Mutation Language Add-ons are primarily tool-specific setup and survivor-triage skills rather than runtime command providers.
  - `language-addons/mutation-testing/protocol.md` (185 lines, special-cased by `home/launch.mjs` and never read by `pull-work`) mixes a handful of high-value workflow Gate guardrails with Stryker-tinted completeness rules and low-value textbook prose; folding the real guardrails into Core and trimming or removing the standalone file is on the table.

```text
  Onboarding (once)        Project Repo                     Workflow Core (tool-blind)
  -----------------        ------------                     --------------------------
  Discovers existing  -->  AGENTS.md (Stack: ...)   <--+--> Cross-checks stack vs config
  setup or none            Repo workflow config        |      - mismatch/missing -> warn + consent
                           (pinned stack commands)  <--+      - intentional none -> warn + continue
                                                              - runs Gate with ~5 universal guardrails

  Mutation Language Add-on (per tool, e.g. Stryker / Gremlins / cargo-mutants)
    -> setup walkthrough + survivor triage (does not silently change pinned repo commands)
```

## What Fits vs. What Clashes

| Dimension | Existing Setup (Observed) | Our Context & Take |
| --- | --- | --- |
| **Missing-add-on guard** | `mutation-addon.mjs` checks 4 hardcoded `stryker*` filenames at repo root. | Clashes with non-Stryker tools (Gremlins, `cargo-mutants`) and tools with no root config file; Core should not list tool filenames. |
| **Home layout lookup** | `mutation-addon.mjs` only reads local `.github/skills/`; `launch.mjs` loads add-ons from `$WORKFLOW_HOME` via temp `--plugin-dir`. | Confirmed bug: Home-layout repos cannot discover their own mutation add-ons in `work-planner`. |
| **Command ownership** | Stryker add-ons point the Gate at `.github/skills/stryker-*/scripts/mutation-gate.mjs`. | Clashes with repo stability: an unchanged Project Repo's mutation command should stay pinned with the repo, not shift when Home Repo updates. |
| **Shared protocol** | `language-addons/mutation-testing/protocol.md` (185 lines) copied by `launch.mjs` special case; `pull-work` never reads it. | Real Gate guardrails fit Workflow Core; textbook definitions burn tokens; Stryker-shaped completeness checks don't generalize cleanly. |
| **Personal.Workflow ES Modules** | No root `package.json`, no `Stack:` in root `AGENTS.md`, tests use `node:test`; `stryker-javascript` requires Vitest (`vitest.unit.config.js`, `tests/unit/`). | Current JavaScript add-on cannot mutate this repo as-is; testing this target will validate runner and layout flexibility. |

## Tensions & Tradeoffs
- **Not-yet-onboarded vs. already-onboarded repos:** A repo-level workflow config cleanly catches `AGENTS.md` drift on already-onboarded repos, but won't exist on a repo before onboarding; initial detection of pre-existing tools like Gremlins or `cargo-mutants` still depends on onboarding (or `repo-scout`).
- **Core Gate guardrails vs. repo command responsibility:** Deciding which rules from `protocol.md` Workflow Core enforces universally (e.g., cadence, unit-only scope, no lowering thresholds, empty/crashed run cannot pass) versus leaving tool-specific completeness checks inside each repo's command.
- **Zero-dependency portability for Personal.Workflow:** Running mutation testing on `.mjs` files without polluting Workflow Core's zero-dependency portability if npm devDependencies (like StrykerJS) are introduced.
- **Simplest 80/20 baseline:** Fix the Home-layout lookup bug in `mutation-addon.mjs`, replace the hardcoded Stryker filename check with a tool-neutral repo signal, and fold the ~5 core Gate guardrails into `pull-work`/`work-planner` while trimming or dropping `protocol.md`. Introducing a generalized multi-role repo workflow config adds a new repo-level config surface alongside `AGENTS.md`, buying multi-stack support, pinned custom commands (including pure Node ESM), and drift cross-checking against `AGENTS.md`.
- **Assumptions to verify:**
  - Whether StrykerJS natively supports Node's `node:test` runner today or falls back to its generic `command` runner (and what that means for speed and per-test coverage analysis).
  - How `Personal.Workflow`'s `.mjs` tests split between pure unit tests and subprocess CLI acceptance tests (the `.mjs` explore listing was truncated at 310 paths; per-tool test boundaries were not audited).
  - Exact configuration and diff-scoping behavior of Gremlins (Go) and `cargo-mutants` (Rust).

## Sources
- none

## Open Threads
- none

## Why Dropped
- **Superseded by delivered and in-flight work (observed in `.workflow/language.md`, `.workflow/plans/workflow-core/plan.md`, and `workflow/home-repo-workflow-p13:.workflow/plans/home-repo-workflow/plan.md`):**
  - Tool-blind `Mutation Contract`, declarative `Mutation Config` (`mutation.workflow.json`), Home-layout add-on discovery, `mutation-run.mjs`, `mutation-round.mjs`, and `Mutation Reviewer` landed in `workflow-core` P09–P10 (with final deletion of legacy `mutation-addon.mjs` and tool names under `.github/` queued in `workflow-core` P18).
  - Self-contained Stryker add-ons (`stryker-javascript`, `stryker-typescript`, `stryker-dotnet`), retirement of `language-addons/mutation-testing/protocol.md`, and the `node-esm` / `stryker-node-esm` adoption for `Personal.Workflow`'s own `.mjs` files were built in `home-repo-workflow` P10–P12 on `workflow/home-repo-workflow-p13`.
- **What would need to change to revisit:** Start a fresh, focused incubation only when adopting a non-Stryker mutation tool (such as Gremlins for Go or `cargo-mutants` for Rust) exposes a gap in the `Mutation Contract`, or when a concrete multi-role need justifies broadening `Mutation Config` into a general repo workflow config.
