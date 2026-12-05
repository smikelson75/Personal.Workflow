# Incubation - C# Testing Protocol & Harness Add-on

Status: incubating
Started: 2026-12-04
Updated: 2026-12-05

## Spark
- Triggered by wanting to understand how `work-planner` -> `pull-work` actually drives testing, linting, and mutation testing in C#, and questioning whether leaving C# test framework choice (xUnit / MSTest / NUnit), mocking stance (Moq / NSubstitute / fakes), and greenfield test setup unguided is an intentional omission or a missing protocol.

## Current Mental Model
- `Workflow Core` stays stack-agnostic and delegates stack-specific tooling to optional `Language Add-on` skills in `language-addons/` (verified in `.workflow/language.md`, `language-addons/README.md:13-35`, full Available Stacks table, not truncated).
- Across the three listed stacks (`language-addons/README.md:13-35`), both Node.js stacks (`node-javascript`, `node-typescript`) have all three roles (`lint`, `harness`, `mutation`). C# is the only listed stack missing a `harness` add-on; it ships `dotnet-editorconfig` (`lint`) and `stryker-dotnet` (`mutation`).
- Existing `harness` add-ons (`vitest-javascript`, `vitest-typescript`) cover unit and locked acceptance test configs, folder layout, `Scenario` tagging/selection for `Traceability`, and `work-planner` `Harness`/`Gate` commands (`language-addons/node-javascript/vitest-javascript/SKILL.md:11,17,32-34,103`; `language-addons/node-typescript/vitest-typescript/SKILL.md:11,19,35-37,110`).
- `dotnet-editorconfig` creates root `.editorconfig` and `Directory.Build.props` (`language-addons/csharp/dotnet-editorconfig/SKILL.md:11-16,60-74`). On fresh repos it sets `TreatWarningsAsErrors=true`, `AnalysisMode=All`, and `EnforceCodeStyleInBuild=true` (`language-addons/csharp/dotnet-editorconfig/references/ENFORCEMENT.md:18-42`), making `dotnet build` / `dotnet test` a compile-time gate; existing repos initially allow warnings. It has no explicit wiring to `work-planner`, `pull-work`, or `agents-md`.
- `stryker-dotnet` is explicitly unit-only: it runs from a unit-test project folder rather than the solution folder so integration/E2E projects stay excluded (`language-addons/csharp/stryker-dotnet/SKILL.md:30-38`). Its `mutation-gate.mjs` auto-selects a single `tests/*UnitTests` directory, fails if multiple exist unless `--unit` is passed, and flags solution mode (`language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs:9-12,132,235-251`).
- `work-planner` discovers build/test commands and harness status via `repo-scout` and discovers installed mutation add-ons via `mutation-addon.mjs` (halting if a root mutation config exists without a matching add-on, `.github/skills/work-planner/SKILL.md:78-82`). `pull-work` runs Card `Done when` commands during build (`.github/agents/junior-engineer.agent.md:20-21`) and runs the full suite, `Traceability`, `Oracle` lock verification, and mutation testing once per `Phase` at the `Gate` (`.github/skills/pull-work/SKILL.md:94-103`).
- `Workflow Core` requires black-box acceptance tests at `Product Interfaces` and requires unit tests alongside mutated production code only when a mutation add-on exists (`.github/skills/work-planner/SKILL.md:151-153`). Framework and mocking choices are unspecified; engineers follow existing patterns (`.github/agents/senior-engineer.agent.md:28`) and `AGENTS.md` stack instructions (`.github/skills/agents-md/SKILL.md:32-40`).
- *Inference (not yet validated on a greenfield C# run):* `stryker-dotnet` already expects a `tests/*UnitTests` split from acceptance/integration projects, even though no C# add-on sets up that layout, pins test framework/mocking choices, or defines `Scenario` tagging for `Traceability`.

```text
C# Project Repo today
  dotnet-editorconfig -----> compile-time style & analyzer gate (build fails on fresh repos)
  [no C# harness add-on] --> layout, framework, mocking, Scenario tags, Gate commands unpinned
  stryker-dotnet ----------> expects tests/*UnitTests (unit only, never solution mode)

work-planner -> Plan + Phase (Harness / Gate commands, Setup Cards, Scenarios -> Oracle locked)
  -> pull-work (Card "Done when" + unit tests when mutation add-on exists)
  -> Phase Gate (full suite + Traceability + Oracle lock check + mutation-gate.mjs)
```

## What Fits vs. What Clashes

| Dimension | Initial Assumption | Observed in Repo Today |
| --- | --- | --- |
| Mutation testing | Unclear how the system knows to run it | Wired via `stryker-dotnet` (`mutation-addon.mjs` in `work-planner`, once per `Phase` at `Gate`, unit-only). `mutation-gate.mjs` expects a single `tests/*UnitTests` folder or `--unit`. Verified: `.github/skills/work-planner/SKILL.md:81-82`, `.github/skills/pull-work/SKILL.md:94-103`, `language-addons/csharp/stryker-dotnet/SKILL.md:30-38`, `scripts/mutation-gate.mjs:9-12,132,235-251`. |
| C# linting | Handled by compile; nothing in workflow | `dotnet-editorconfig` sets `.editorconfig` + `Directory.Build.props` with `TreatWarningsAsErrors=true`, `AnalysisMode=All`, and `EnforceCodeStyleInBuild=true` on fresh repos (warnings allowed initially on existing repos). No separate `pull-work` lint step; build enforces it. Verified: `dotnet-editorconfig/SKILL.md:11-16,22-23,60-74`, `references/ENFORCEMENT.md:18-42`. |
| Harness add-on parity | Unclear whether other stacks have `harness` add-ons | Node.js JS/TS both ship `harness` add-ons (`vitest-javascript`, `vitest-typescript`) covering unit/acceptance layout, `Scenario` tagging/selection, and `Harness`/`Gate` commands. C# is the only listed stack without one. Verified: `language-addons/README.md:13-35`, `vitest-javascript/SKILL.md:11,17,32-34,103`, `vitest-typescript/SKILL.md:11,19,35-37,110`. |
| Test framework & mocking (xUnit/MSTest/NUnit, Moq, etc.) | No C# testing protocol; model decides on its own if no tests exist | Confirmed: nothing in `Workflow Core` or `language-addons/csharp/` specifies test framework or mocking conventions. Brownfield repos anchor on existing test projects (`repo-scout` + `AGENTS.md`); greenfield repos rely on ad-hoc choices unless pinned. |

## Tensions & Tradeoffs
- **Workflow mechanics vs. opinionated library choices:** Existing Node `harness` add-ons focus on workflow mechanics (unit vs. locked acceptance split, `Scenario` tagging for `Traceability`, `Harness`/`Gate` commands) alongside one chosen runner (`vitest`). For C#, separating those mechanics (especially aligning with `stryker-dotnet`'s `tests/*UnitTests` convention) from test framework (xUnit/MSTest/NUnit) and mocking stance (Moq/NSubstitute/fakes) is a key design line.
- **Hidden coupling in `stryker-dotnet`:** `stryker-dotnet` assumes unit tests live under `tests/*UnitTests` separate from integration/acceptance tests, yet no C# add-on establishes or documents that split.
- **Brownfield vs. greenfield split:** Existing test projects anchor brownfield repos naturally; greenfield C# repos rely on ad-hoc agent choices unless pinned by `AGENTS.md`, a `Setup Card`, or a C# `harness` `Language Add-on`.
- **Assumptions to verify:**
  - Whether a real greenfield or brownfield C# run with `work-planner` -> `pull-work` actually drifts on test layout, `Scenario` tagging, framework choice, or `stryker-dotnet` discovery in practice.

## Sources
- none

## Open Threads
- What concrete problem or risk is driving this exploration (greenfield inconsistency, `stryker-dotnet` project split, `Scenario` tagging for `Traceability`, mocking anti-patterns, or developer preference)?
- If C# testing guidance is needed, does it belong in a C# `harness` `Language Add-on`, in `AGENTS.md` guidance, or in `Setup Card` conventions?
- How opinionated should a C# `harness` add-on be on test framework (xUnit vs. framework-neutral) and mocking stance compared to `vitest-javascript` / `vitest-typescript`?

## Pick Up Here
- Resume directly with the core framing question (the `language-addons/` inspection probe is done and recorded above): looking at the verified gap—C# has `dotnet-editorconfig` and `stryker-dotnet` (which expects `tests/*UnitTests`), while Node JS/TS also have `vitest-*` harness add-ons—what concrete C# testing problem or risk do we want to solve?
