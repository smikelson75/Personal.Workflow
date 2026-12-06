# Mutation Testing — Today vs. What Is Coming

**Status:** Companion guide to the incubating design in [esm-mutation-testing.md](../../.workflow/incubations/esm-mutation-testing.md) (`Status: incubating`, updated 2026-12-05). Nothing described as "coming" is implemented yet — see [What Is Still Open](#what-is-still-open-before-implementation) for decisions not yet settled into a Behavior Spec or plan.

**Baseline (what you have today):** [Gate Step 4 — Mutation Testing](../phase-gate/04-mutation-testing.md)

---

## Why the Process Is Changing

Today's mutation-testing integration was built around three bundled Stryker adapters (`stryker-dotnet`, `stryker-javascript`, `stryker-typescript`) and the copy layout. Trying to apply it to **Home layout** repos, to `Personal.Workflow`'s own zero-dependency ES Modules (`.mjs` + `node:test`), and to non-Stryker tools (such as **Gremlins** for Go or **`cargo-mutants`** for Rust) surfaced five structural clashes:

1. **Confirmed Home-layout bug:** [update-home.mjs](../../scripts/update-home.mjs) installs Language Add-ons under `$WORKFLOW_HOME/.workflow-core/language-addons/<id>/` and [launch.mjs](../../home/launch.mjs) loads them via a temporary `--plugin-dir`, but [mutation-addon.mjs](../../.github/skills/work-planner/scripts/mutation-addon.mjs) scans **only** `.github/skills/` inside the Project Repo and never reads `WORKFLOW_HOME`. Home-layout repos cannot auto-discover their own mutation add-ons in `/work-planner`.
2. **Stryker-specific logic hardcoded in Workflow Core:** [mutation-addon.mjs](../../.github/skills/work-planner/scripts/mutation-addon.mjs) checks four hardcoded `stryker*` filenames at the repo root (`stryker-config.json`, `stryker.config.json`, `stryker.config.mjs`, `stryker.config.js`). That misses non-Stryker tools and tools with no root config file.
3. **Unstable command ownership:** Bundled Stryker add-ons point the Phase Gate at `.github/skills/stryker-*/scripts/mutation-gate.mjs`. An unchanged Project Repo's mutation command is coupled to add-on skill paths instead of pinned with the repository, so Home Repo updates can shift how an existing repo runs.
4. **Bloated, unread shared protocol:** [protocol.md](../../language-addons/mutation-testing/protocol.md) (185 lines) requires a special-case copy rule in [launch.mjs](../../home/launch.mjs), is never read by [pull-work](../../.github/skills/pull-work/SKILL.md), and bundles ~5 genuinely universal Gate guardrails together with Stryker-shaped completeness checks and textbook definitions.
5. **Runner lock-in on JavaScript:** [stryker-javascript](../../language-addons/node-javascript/stryker-javascript/SKILL.md) requires Vitest (`vitest.unit.config.js`, `tests/unit/`), so it cannot mutate `Personal.Workflow`'s own `.mjs` files (which have no root `package.json`, no `Stack:` line in root `AGENTS.md`, and run under Node's built-in `node:test`).

**The core shift:** Move command ownership **into the Project Repo**, make Workflow Core **permanently tool-blind** with a small set of universal Gate guardrails, fix Home-layout add-on discovery, and narrow mutation Language Add-ons to **setup walkthroughs and survivor triage**.

---

## Side-by-Side: Today vs. Coming

| Dimension | Today ([04-mutation-testing.md](../phase-gate/04-mutation-testing.md)) | Coming ([esm-mutation-testing.md](../../.workflow/incubations/esm-mutation-testing.md)) |
| --- | --- | --- |
| **Who owns the Gate command?** | The Language Add-on's `SKILL.md` (`- **Mutation command:** node .github/skills/stryker-<stack>/scripts/mutation-gate.mjs ...`), copied into `phase-NN.md` at Plan time. | **The Project Repo** pins its own mutation command(s) in a repo-level workflow config (conceptually JSON keyed by stack and capability). Updating the Home Repo never silently changes an unchanged Project Repo. |
| **Role of a mutation Language Add-on** | Setup guide, triage guide, **and** runtime command provider (bundling `scripts/mutation-gate.mjs`). | **Setup walkthrough + survivor triage skill** per tool (Stryker, Gremlins, `cargo-mutants`, etc.). Does not act as the runtime command provider or silently shift pinned repo commands. |
| **Discovery & Home layout** | `mutation-addon.mjs` scans only `.github/skills/*/SKILL.md` inside the Project Repo. **Broken in Home layout** (ignores `$WORKFLOW_HOME`). | **Home-layout lookup bug fixed.** Workflow Core cross-checks `AGENTS.md` (`Stack:`) against the repo workflow config to detect stack drift or missing add-ons. |
| **Missing-add-on guard** | `mutation-addon.mjs` checks 4 hardcoded `stryker*` filenames at repo root → exit `1` stop if present without a local add-on; otherwise silent `unsupported for <stack>` (exit `0`). | **Permanently tool-blind Core.** No `stryker*` filenames in Core. Uses a 4-case policy distinguishing unexpected mismatch (warn + explicit Developer confirmation) from intentional opt-out (warn + continue). |
| **Shared `protocol.md` (185 lines)** | Standalone file under `language-addons/mutation-testing/protocol.md`; special-cased in `launch.mjs`; never read by `pull-work`. | Fold the **~5 universal Gate guardrails** into Workflow Core (`pull-work` / `work-planner`), leave tool-specific completeness checks inside each repo's command, and **trim or remove** standalone `protocol.md` (dropping the `launch.mjs` special case). |
| **Supported tools & JS runners** | Bundled Stryker adapters only (.NET, Vitest JS, Vitest TS). Cannot mutate pure Node ESM (`node:test`) or non-Stryker stacks out of the box. | Supports pinned custom commands for any tool or runner — validated against `Personal.Workflow`'s own ES Modules (`.mjs` + `node:test`) and designed to extend cleanly to Gremlins (Go), `cargo-mutants` (Rust), and others. |

---

## Visual Comparison: Architecture & Flow

### Today — Add-on-owned commands, copy-layout scan, Stryker-specific guard

```mermaid
flowchart TD
    subgraph RepoNow["Project Repo (copy layout required for auto-wiring)"]
        Skills[".github/skills/stryker-&lt;stack&gt;/<br/>SKILL.md + scripts/mutation-gate.mjs"]
        RootCfg["Root config<br/>stryker-config.json / stryker.config.*"]
        PhaseNow["phase-NN.md<br/>Gate: mutation: node .github/skills/.../mutation-gate.mjs"]
    end

    subgraph CoreNow["Workflow Core"]
        Discover["mutation-addon.mjs &lt;stack&gt;<br/>• Scans ONLY local .github/skills/<br/>• Ignores $WORKFLOW_HOME (bug)<br/>• Checks 4 hardcoded stryker* filenames"]
        GateNow["/pull-work Gate Step 4<br/>Runs Gate: mutation: verbatim<br/>(never reads protocol.md)"]
    end

    subgraph HomeNow["Home Repo ($WORKFLOW_HOME)"]
        HomeAddons[".workflow-core/language-addons/<br/>(loaded via temp --plugin-dir;<br/>launch.mjs special-cases protocol.md)"]
    end

    Skills --> Discover
    RootCfg -.->|"hardcoded filename check<br/>(exit 1 if no local skill)"| Discover
    HomeAddons -.->|"NOT read by mutation-addon.mjs"| Discover
    Discover -->|"copies skill script path"| PhaseNow
    PhaseNow --> GateNow
    GateNow --> Skills
```

### Coming — Repo-pinned commands, tool-blind Core, Home-layout fixed

```mermaid
flowchart TD
    Onboard["Onboarding (once)<br/>Discovers existing mutation setup<br/>(or intentional none)"]

    subgraph RepoNext["Project Repo (owns its pinned setup)"]
        Agents["AGENTS.md<br/>(Stack: ...)"]
        WfCfg["Repo workflow config<br/>(pinned command(s) per stack/capability)"]
    end

    subgraph CoreNext["Workflow Core (permanently tool-blind)"]
        XCheck["Cross-checks AGENTS.md vs. repo config<br/>&amp; installed add-ons (Home + copy fixed)"]
        GateNext["/pull-work Gate Step 4<br/>Runs repo's pinned command under<br/>~5 universal Gate guardrails<br/>(no hardcoded tool filenames)"]
    end

    subgraph AddonNext["Mutation Language Add-on (Stryker / Gremlins / cargo-mutants / ...)"]
        SkillNext["Tool-specific setup walkthrough<br/>&amp; survivor triage<br/>(does NOT silently alter pinned repo commands)"]
    end

    Onboard --> Agents
    Onboard --> WfCfg
    Agents <--> XCheck
    WfCfg <--> XCheck
    XCheck -->|"mismatch / missing add-on"| Confirm["Warn + require explicit<br/>Developer confirmation"]
    XCheck -->|"intentional none"| WarnOnly["Warn + continue<br/>(no confirmation required)"]
    XCheck -->|"configured"| GateNext
    WfCfg -->|"pinned command<br/>(stable across Home updates)"| GateNext
    SkillNext -.->|"invoked for setup or triage"| Onboard
    SkillNext -.->|"invoked for survivor triage"| GateNext
```

---

## How Each Stage Changes

### 1. Onboarding & One-Time Setup

- **Today:** You manually copy the stack's Stryker add-on and `mutation-testing/protocol.md` into `.github/skills/` inside the Project Repo, then run `/stryker-<stack> baseline` once unit tests exist. In Home layout, `launch.mjs` loads the add-on into the session, but `work-planner` still cannot auto-discover it unless it is copied locally into `.github/skills/`.
- **Coming:** Onboarding discovers whatever mutation setup already exists in the repo (Stryker, Gremlins, `cargo-mutants`, custom ESM command, or intentional none) and records the pinned command(s) in the repo workflow config alongside `AGENTS.md`. If you are setting up a new tool from scratch, you invoke that tool's Language Add-on for a setup walkthrough.
- **Known transition gap noted in the incubation:** A repo that has *not* been onboarded yet will not have a repo workflow config file yet, so initial detection of pre-existing non-Stryker tools (like Gremlins or `cargo-mutants`) still relies on onboarding (or `repo-scout`).

### 2. Plan Time — The New 4-Case Decision Rule

Today, [mutation-addon.mjs](../../.github/skills/work-planner/scripts/mutation-addon.mjs) has only two ways to react when no local skill matches: a hard exit-`1` stop if one of four hardcoded `stryker*` files sits at the repo root, or a quiet exit-`0` `unsupported for <stack>`.

The incubation replaces that with a tool-neutral **4-case behavior**:

| Situation | Today | Coming |
| --- | --- | --- |
| **Repo already has mutation configured, no matching add-on exists yet** | Stops with exit `1` **only** for the 4 hardcoded `stryker*` root files; silently missed for any other tool. | **Warn and require explicit Developer confirmation** before continuing without mutation (works regardless of tool). |
| **`AGENTS.md` names a stack with no matching add-on** | Silently writes `unsupported for <stack>` (exit `0`, no confirmation; widens `Review: required` to `senior` & `main` Cards). | **Warn and require explicit Developer confirmation** before continuing without mutation. |
| **Home layout fails to find an add-on installed in `$WORKFLOW_HOME`** | Happens today — `mutation-addon.mjs` never checks `WORKFLOW_HOME`. | **Fixed bug** — Core resolves Home-installed add-ons cleanly. |
| **Repo intentionally has no mutation testing yet** | Writes `unsupported for <stack>` (exit `0`; widens `Review: required`). | **Warn and continue** with no confirmation required. |

### 3. Gate Step 4 — Core Guardrails vs. Repo Command

- **Today:** `phase-NN.md` runs `.github/skills/stryker-<stack>/scripts/mutation-gate.mjs --since <phase-base>`, which implements Stryker-specific log parsing (solution mode, Safe Mode, Vitest `testFiles`, TS `TypeRejected`) alongside universal completeness rules. Meanwhile, [protocol.md](../../language-addons/mutation-testing/protocol.md) sits on disk (185 lines) without `pull-work` ever reading it.
- **Coming:** Workflow Core owns only **~5 universal Gate guardrails** (examples identified in the incubation: per-phase cadence, unit-only scope, never lowering thresholds, and an empty/crashed run cannot pass) folded directly into `pull-work` / `work-planner`. Tool-specific mechanics and completeness checks stay inside each repo's pinned command. Standalone `protocol.md` is trimmed or dropped, removing the special-case copy logic in [launch.mjs](../../home/launch.mjs).

### 4. Home Repo Updates & Multi-Repo Stability

- **Today:** Because Gate commands point into add-on skill paths (`.github/skills/stryker-*/scripts/mutation-gate.mjs`), changing an add-on changes how existing repositories run their Gate.
- **Coming:** Because each Project Repo pins its own command(s) in its repo workflow config, running [update-home.mjs](../../scripts/update-home.mjs) updates Workflow Core and setup/triage skills without silently mutating how already-onboarded Project Repos execute Gate Step 4.

### 5. Pure Node.js ES Modules (`Personal.Workflow` Itself)

- **Today:** `Personal.Workflow` has no root `package.json`, no `Stack:` line in root [AGENTS.md](../../AGENTS.md), and tests its `.mjs` scripts using Node's built-in `node:test`. It cannot use `stryker-javascript` because that adapter requires Vitest (`vitest.unit.config.js` and `tests/unit/`).
- **Coming:** Mutating `Personal.Workflow`'s own ES Modules is the proving ground for runner and layout flexibility — validating that a repository with zero runtime dependencies and `node:test` can pin its own mutation command without polluting Workflow Core's zero-dependency portability.

---

## Two Candidate Scope Paths Under Consideration

The incubation explicitly lays out two scope levels before deciding how far to go in `/brain-storm` and `/behavior-spec`:

| Scope Path | What It Changes | What You Gain | Tradeoff |
| --- | --- | --- | --- |
| **Path A — Simplest 80/20 Baseline** | Fix Home-layout lookup in `mutation-addon.mjs`; replace hardcoded `stryker*` filenames with a tool-neutral repo signal; fold ~5 universal Gate guardrails into `pull-work`/`work-planner`; trim or drop `protocol.md`. | Fixes the Home-layout bug, removes Stryker lock-in from Core, cuts token/maintenance drag from `protocol.md`, adds no new config file. | Does not by itself add multi-stack pinned commands or `AGENTS.md` drift cross-checking. |
| **Path B — Repo-Level Workflow Config** | Everything in Path A **plus** a repo-level workflow config alongside `AGENTS.md` pinning stack commands per capability. | Multi-stack support, pinned custom commands (pure Node ESM, Gremlins, `cargo-mutants`), immunity to silent Home-update drift, and automatic `AGENTS.md` cross-checking. | Introduces a new repo-level config surface alongside `AGENTS.md` that every onboarded repo carries. |

---

## What Is Still Open (Before Implementation)

Because [esm-mutation-testing.md](../../.workflow/incubations/esm-mutation-testing.md) is still `Status: incubating`, these items are **not decided yet** and are the next things to settle before turning the incubation into requirements and a spec:

1. **Exact Core vs. repo-command guardrail split:** Which specific rules from [protocol.md](../../language-addons/mutation-testing/protocol.md) Workflow Core enforces universally at the Gate, versus leaving inside each repo's own mutation command.
2. **Pure Node ESM design for `Personal.Workflow`:** Tool/runner choice, dependency isolation (`package.json` vs. out-of-tree so Core stays zero-dependency portable), and unit-vs-CLI test boundaries.
3. **Scope of the repo-level workflow config:** Whether it covers mutation only or also other stack roles (code style, test harness), and how its stack entries stay clean alongside `AGENTS.md`'s `Stack:` line.
4. **Home layout vs. copy layout resolution:** How add-on discovery and helper scripts resolve cleanly across both layouts once the `mutation-addon.mjs` bug is fixed.
5. **Technical assumptions still to verify:**
   - Whether StrykerJS natively supports `node:test` today or falls back to its generic `command` runner (impacting speed and per-test coverage analysis).
   - How `Personal.Workflow`'s `.mjs` tests actually split between pure unit tests and subprocess CLI acceptance tests.
   - Exact configuration and diff-scoping behavior of Gremlins (Go) and `cargo-mutants` (Rust).
