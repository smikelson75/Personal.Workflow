# Incubation - C# Testing Protocol & Harness Add-on

Status: incubating
Started: 2026-12-04
Updated: 2026-12-04

## Spark
- Triggered by wanting to understand how `work-planner` -> `pull-work` actually drives testing, linting, and mutation testing in C#, and questioning whether leaving C# test framework choice (xUnit / MSTest / NUnit), mocking stance (Moq / NSubstitute / fakes), and greenfield test setup unguided is an intentional omission or a missing protocol.

## Current Mental Model
- `Workflow Core` stays stack-agnostic and delegates stack-specific tooling to optional `Language Add-on` skills in `language-addons/` (verified in `.workflow/language.md`, `language-addons/README.md:13-18`).
- For C#, two of the three `Language Add-on` roles already exist: `dotnet-editorconfig` (style/analyzers) and `stryker-dotnet` (mutation testing, declaring stacks `dotnet, csharp` and `node .github/skills/stryker-dotnet/scripts/mutation-gate.mjs --since <phase-base>`). No C# test-harness add-on is listed (`language-addons/README.md:13-18`, `language-addons/csharp/stryker-dotnet/SKILL.md:16-20`).
- `work-planner` discovers build/test commands and harness status via `repo-scout` and discovers installed mutation add-ons via `mutation-addon.mjs` (halting if a root mutation config exists without a matching add-on, `.github/skills/work-planner/SKILL.md:78-82`).
- `pull-work` runs Card `Done when` commands during execution (`.github/agents/junior-engineer.agent.md:20-21`) and runs the full suite, `Traceability`, `Oracle` lock verification, and mutation testing once per `Phase` at the `Gate` (scoped to changed files, unit tests only; skipped if `unsupported for <stack>`, `.github/skills/pull-work/SKILL.md:94-103`, `language-addons/README.md:38-44`).
- `Workflow Core` requires black-box acceptance tests at `Product Interfaces` and requires unit tests alongside mutated production code only when a mutation add-on exists (`.github/skills/work-planner/SKILL.md:151-153`). Framework and mocking choices are unspecified; engineers follow existing patterns (`.github/agents/senior-engineer.agent.md:28`) and `AGENTS.md` stack instructions (`.github/skills/agents-md/SKILL.md:32-40`).
- *Inference (not yet validated on a greenfield C# run):* in a greenfield C# `Project Repo` with no existing test project, the agent chooses the test framework, mocking library, and test layout on its own unless `AGENTS.md` or a `Setup Card` pins them.

```text
work-planner (Plan mode)
  |-- repo-scout ---------> reads existing repo: stack, build/test commands, harness status
  |-- mutation-addon.mjs -> looks for installed mutation Language Add-on
  |                         (halts if repo has root mutation config but no matching add-on)
  v
Plan + Phase file (Harness / Gate commands, Setup Cards, build Cards + black-box Scenarios)
  |  [Setup-Card Approval -> test-author writes acceptance tests -> Phase Review -> Oracle locked]
  v
pull-work (execution loop)
  |-- Card agents --------> implement Card, follow existing repo patterns, run Card "Done when"
  |                         (unit tests required for mutated code ONLY when mutation add-on exists)
  v
Phase-end Gate (automated, no Developer)
  |-- full test suite + Traceability + Oracle lock check
  |-- mutation command ---> runs once per phase, scoped to changed files, unit tests only
                            (skipped if Plan says "unsupported for <stack>")
```

## What Fits vs. What Clashes

| Dimension | Initial Assumption | Observed in Repo Today |
| --- | --- | --- |
| Mutation testing | Unclear how the system knows to run it | Wired via `stryker-dotnet` add-on (`mutation-addon.mjs` in `work-planner`, once per `Phase` at `Gate` on unit tests only). Verified: `.github/skills/work-planner/SKILL.md:81-82`, `.github/skills/pull-work/SKILL.md:94-103`, `language-addons/csharp/stryker-dotnet/SKILL.md:16-20`. |
| C# linting | Handled by compile; nothing in workflow | `pull-work` has no universal lint step, and `.github/tools/` / `.github/hooks/` have no general lint gate, but `dotnet-editorconfig` exists for style/analyzers (`language-addons/README.md:13-18`). *Inference:* rules enforce via build/compile once configured. |
| Running C# tests | Model infers from existing test projects | Confirmed for brownfield: `repo-scout` reads existing projects for `Harness`/`Gate` commands, and `AGENTS.md` can carry stack rules (`.github/skills/work-planner/SKILL.md:78-80`, `.github/skills/agents-md/SKILL.md:32-40`). |
| Test framework & mocking (xUnit/MSTest/NUnit, Moq, etc.) | No C# testing protocol; model decides on its own if no tests exist | Confirmed: `.workflow/language.md` defines `Language Add-on` as `(harness, lint, mutation)`, yet `language-addons/README.md:13-18` has no C# test-harness add-on and nothing specifies test or mocking frameworks. |

## Tensions & Tradeoffs
- **Incomplete C# `Language Add-on` triad:** C# has `lint` (`dotnet-editorconfig`) and `mutation` (`stryker-dotnet`), but no `harness` add-on—leaving acceptance vs. unit test layout, test framework, and mocking conventions unpinned.
- **Brownfield vs. greenfield split:** Existing test projects anchor brownfield repos naturally; greenfield C# repos rely on ad-hoc agent choices unless pinned by `AGENTS.md`, a `Setup Card`, or a `Language Add-on`.
- **Opinionated default vs. repo autonomy:** Pinning a C# harness protocol (e.g., xUnit + preferred mocking/fakes stance) reduces drift on greenfield repos, but could clash with brownfield C# repos using MSTest/NUnit or different mocking tools.
- **Assumptions to verify:**
  - Whether other stacks in `language-addons/` already implement a `harness` add-on and what scope it covers.
  - How `dotnet-editorconfig` integrates with `work-planner` / `pull-work` and whether compile-time analyzer failures act as a gate in practice.
  - How `stryker-dotnet` distinguishes unit test projects from black-box acceptance test projects when both exist.

## Sources
- none

## Open Threads
- What concrete problem or risk is driving this exploration (greenfield inconsistency, mocking anti-patterns, acceptance vs. unit test separation, Stryker wiring, or developer preference)?
- If C# testing guidance is needed, does it belong in a C# `harness` `Language Add-on`, in `AGENTS.md` guidance, or in `Setup Card` conventions?
- How do existing `harness` add-ons (if any exist for other stacks in `language-addons/`) draw the line between harness mechanics and opinionated library choices?

## Pick Up Here
- Resume by answering the core framing question: with C# already covered for analyzers (`dotnet-editorconfig`) and mutation testing (`stryker-dotnet`), but unguided on test harness, framework, and mocking, what problem or risk do we want to solve?
- Before designing any add-on or protocol, inspect `language-addons/` to see what `harness` add-ons exist for other stacks and how `dotnet-editorconfig` and `stryker-dotnet` actually work in detail.
