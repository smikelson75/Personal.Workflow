# Workflow Process Diagrams

This document walks through each section of the unified workflow and shows, with a Mermaid diagram per section, how the pieces — skills, agents, hooks, deterministic tools, and `.workflow/` artifacts — fit together.

- [1. End-to-End Overview](#1-end-to-end-overview)
- [2. Where the Pieces Live (Home Repo and Launch)](#2-where-the-pieces-live-home-repo-and-launch)
- [3. Incubate (Optional Exploration)](#3-incubate-optional-exploration)
- [4. Brain Storm (Requirements and Glossary)](#4-brain-storm-requirements-and-glossary)
- [5. Behavior Spec (Black-Box Contract)](#5-behavior-spec-black-box-contract)
- [6. Work Planner (Phases, Lanes, Tiers, Cards)](#6-work-planner-phases-lanes-tiers-cards)
- [7. Pull Work (Execution Loop)](#7-pull-work-execution-loop)
- [8. Phase Gate and Safety Nets](#8-phase-gate-and-safety-nets)
- [9. Skill Review and Fix Cause (Improvement Loop)](#9-skill-review-and-fix-cause-improvement-loop)
- [10. Supporting Skills and Agent Roster](#10-supporting-skills-and-agent-roster)

---

## 1. End-to-End Overview

The workflow takes an idea from hunch to verified code through four main stages, each producing a kept artifact in `.workflow/` that the next stage consumes. Frontier-model reasoning is spent up front (requirements, spec, architecture); well-pinned implementation Slices run on cheaper models.

```mermaid
flowchart LR
    Hunch([Hunch / Idea])
    Incubate["/incubate (optional)"]
    BrainStorm["/brain-storm"]
    BehaviorSpec["/behavior-spec"]
    PullWork["/pull-work<br/>(loads work-planner)"]
    Code([Verified, committed code])

    Hunch --> Incubate --> BrainStorm
    Hunch --> BrainStorm
    BrainStorm --> BehaviorSpec --> PullWork --> Code
    PullWork -->|next Phase, fresh session| PullWork

    Incubate -.-> A1[".workflow/incubations/&lt;slug&gt;.md"]
    BrainStorm -.-> A2[".workflow/sessions/ (Session Chain)<br/>.workflow/language.md (Glossary)"]
    BehaviorSpec -.-> A3[".workflow/specs/&lt;slug&gt;-spec.md"]
    PullWork -.-> A4[".workflow/plans/&lt;slug&gt;/plan.md + phase-NN.md<br/>.workflow/adr/"]

    WC["workflow-check<br/>(deterministic CLI)"] -.->|"checks structure, chains,<br/>vocabulary, boundaries"| A2
```

Key principle: every stage boundary is a kept artifact, so a wrong decision is caught before it becomes expensive rework in specs, tests, and code.

---

## 2. Where the Pieces Live (Home Repo and Launch)

One Home Repo per machine holds the Workflow Core, every Language Add-on, and the Project Pointers. The Launch Script starts a Harness (Claude Code or Copilot CLI) in any Project Repo with the right pieces loaded — nothing is copied into Project Repos.

```mermaid
flowchart TB
    subgraph Source["Personal.Workflow (source repo)"]
        Core["core/ Workflow Core<br/>skills, agents, hooks, tools"]
        Addons["language-addons/<br/>csharp, node-javascript, node-typescript"]
        Update["scripts/update-home.mjs"]
    end

    subgraph Home["Home Repo (per machine)"]
        HCore[".workflow-core/ + .claude/skills + .claude/agents<br/>(hidden from git)"]
        HAddons["Language Add-ons (all stacks)"]
        Pointers["AGENTS.md: Project Pointers"]
        Launch["launch.cmd / launch.mjs"]
    end

    subgraph Project["Project Repo"]
        PAgents["AGENTS.md with Stack: line<br/>(written by /agents-md)"]
        Workflow[".workflow/ artifacts"]
        Src["Product code and tests"]
    end

    Core -->|copied by| Update
    Addons -->|copied by| Update
    Update --> HCore
    Update --> HAddons

    Launch -->|reads Stack: line| PAgents
    Launch -->|"starts Harness with WORKFLOW_HOME,<br/>guard hook, and the stack's Add-on"| Harness["Harness session<br/>(Claude Code / Copilot CLI)"]
    Harness --> Workflow
    Harness --> Src
```

Alternative (copy layout): copy `core/` into the `.github/` and `.claude/` folders of one repository, with the steps in the top-level `README.md`; the skills then read their paths as written instead of through `WORKFLOW_HOME`.

---

## 3. Incubate (Optional Exploration)

`/incubate` explores an early idea, external pattern, or hunch before anything is forced into requirements. It is conversational: back-and-forth discussion, web research, comparison tables, and plain-text ASCII visuals collected in a living note. Only a graduated idea, by explicit handoff, moves on to `/brain-storm`.

```mermaid
flowchart TD
    Idea([Early idea / pattern / hunch]) --> Explore["Conversation + web research<br/>ASCII visuals, comparison tables"]
    Explore --> Note[".workflow/incubations/&lt;slug&gt;.md<br/>(living note)"]
    Note --> Explore
    Note --> Decide{Worth building?}
    Decide -->|"Yes — explicit handoff (graduate)"| BS["/brain-storm"]
    Decide -->|Not yet| Park([Note stays parked, revisit later])
    Decide -->|No| Drop([Dropped — cheap, no spec was written])
```

---

## 4. Brain Storm (Requirements and Glossary)

`/brain-storm` refines an idea one question at a time into numbered `R#` Requirements recorded in an append-only Session Chain, and maintains the shared Glossary. This stage prevents requirement drift across sessions.

```mermaid
flowchart TD
    Input([Idea or graduated incubation]) --> Q["Guided discovery:<br/>one question at a time"]
    Q --> Reqs["Numbered R# Requirements"]
    Reqs --> Chain[".workflow/sessions/<br/>append-only Session Chain"]
    Q --> Terms["New / refined terms"]
    Terms --> Glossary[".workflow/language.md<br/>(canonical Glossary)"]

    Chain --> Check["workflow-check"]
    Glossary --> Check
    Check -->|structure, chain, vocabulary OK| Final([Finalized Session])
    Check -->|violations| Q

    Final --> Next["/behavior-spec"]
```

---

## 5. Behavior Spec (Black-Box Contract)

`/behavior-spec` turns the finalized Session Chain into a black-box behavioral contract: rules, failure outcomes, examples, and thresholds — with explicit boundary checks and no implementation details. Architecture is deliberately left to planning. The skill decides the details itself and escalates only what genuinely needs the user.

```mermaid
flowchart TD
    Chain[".workflow/sessions/ Session Chain"] --> Spec["/behavior-spec"]
    Glossary[".workflow/language.md"] --> Spec
    Spec --> Draft["Black-box Behavior Spec:<br/>rules, failure outcomes,<br/>examples, thresholds"]
    Draft --> Boundary{"Boundary check:<br/>implementation leaking in?"}
    Boundary -->|leak found| Draft
    Boundary -->|clean| Review["Assumption review<br/>(escalate only true user decisions)"]
    Review --> Out[".workflow/specs/&lt;slug&gt;-spec.md"]
    Out --> PW["/pull-work (planning)"]
```

---

## 6. Work Planner (Phases, Lanes, Tiers, Cards)

`work-planner` (loaded by `/pull-work`) turns the Behavior Spec into a plan of Phases that each work end to end, cut into Cards by module. When two or more changed modules meet in one path, the Phase starts with a walking skeleton Card, and the module Cards after it can run in parallel. Each Card closes when acceptance tests — written beforehand — pass. It writes `plan.md` (routing and status) plus one `phase-NN.md` per Phase (invariants, gate, Cards). In a repository with two or more `Product`s, each Phase Review also shows the changes to the `Product Map`, which records which `Product` owns which files, and writes them on approval.

```mermaid
flowchart TD
    Spec[".workflow/specs/&lt;slug&gt;-spec.md"] --> Plan["Plan the Phase<br/>(main session, or planner agent<br/>for large / architecture-heavy first plans)"]
    Scout["repo-scout agent<br/>cited fact sheet, &lt; 60 lines"] --> Plan
    ADRs[".workflow/adr/ existing decisions"] --> Plan

    Plan --> Lane{Lane?}
    Lane -->|"≤ 2 slices, no new interface,<br/>no ADR candidate"| Small["small lane:<br/>main session writes tests,<br/>nothing locked,<br/>gate = full suite"]
    Lane -->|everything else| Standard["standard lane:<br/>locked tests + full gate"]

    Plan --> Cards["Cards (closed-world work units)"]
    Cards --> TJ["junior tier → junior-engineer<br/>(cheap / local model)"]
    Cards --> TS["senior tier → senior-engineer"]
    Cards --> TM["main tier → main session<br/>(structure or judgment)"]

    Plan --> Candidates["ADR candidates in plan.md<br/>(hard-to-reverse decisions)"]
    Plan --> Files[".workflow/plans/&lt;slug&gt;/plan.md<br/>+ phase-NN.md"]
```

Rule of thumb: if implementers keep stopping on the same kind of Card, the Card is under-pinned — fix the Card's `Decisions` and `Patterns`, don't upgrade the model.

---

## 7. Pull Work (Execution Loop)

`/pull-work` is the one command that moves the plan forward. It replaces "go ahead / run next": it reads the plan's `Next` state and executes planning, test authoring, coding, commits, Gates, and review continuously until a planned Checkpoint, a genuine Stall, or Phase completion.

```mermaid
flowchart TD
    Start(["/pull-work"]) --> Clean{Working tree clean?}
    Clean -->|no| StopDirty["Stop: list files<br/>(commit via /conventional-commit or stash)"]
    Clean -->|yes| Next["Read Next in plan.md"]

    Next --> Route{Route}
    Route -->|no phase yet| PlanStep["Plan Phase + Setup Cards<br/>(work-planner, repo-scout)"]
    PlanStep --> Author["Write failing acceptance tests<br/>and locked unit tests<br/>(test-author per Card;<br/>main session for small phases)"]
    Author --> CP["Phase Review Checkpoint:<br/>user approves Cards, tests,<br/>tiers, ADR candidates"]
    CP --> Lock["Commit + lock tests (standard lane)<br/>write approved ADRs (adr-writer)"]

    Lock --> Build["Build Slices"]
    Route -->|slices remain| Build
    Build --> DJ["junior Cards → junior-engineer"]
    Build --> DS["senior Cards → senior-engineer"]
    Build --> DM["main Cards → main session"]
    DJ --> Commit["Conventional Commit per Slice<br/>(no asking)"]
    DS --> Commit
    DM --> Commit

    Commit -->|every slice completed| CR["Review:<br/>three Review Lenses on every code Phase"]
    Route -->|review due| CR
    Route -->|gate due| Gate
    CR -->|"confirmed findings: fix Cards"| CR
    CR -->|clean| Gate["Phase Gate:<br/>one mutation round, one full suite,<br/>traceability, locked tests"]
    Gate -->|"a test breaks"| Late["Late Fix<br/>(max 3 rounds, same run)"] --> Gate
    Gate -->|"missing test or<br/>changed oracle file"| Triage["Triage"]
    Gate -->|pass| Done(["Phase complete —<br/>fresh session, /pull-work again"])

    Route -->|Escalate Only item| Ask["Stop and ask the user"]
```

Each approval, completed Slice, and passed Gate becomes its own Conventional Commit. After a Phase, starting a fresh session costs fewer tokens than carrying the finished Phase's context.

---

## 8. Phase Gate and Safety Nets

> Deep dive: [docs/phase-gate/README.md](./phase-gate/README.md) breaks down each Gate step and its components on its own page.

At the end of a Phase, `Review` runs first. The standard-lane Gate then runs one mutation step, one full suite, Traceability, and the locked-test check (the `small` lane runs the full suite only). A test that breaks in the full suite is repaired in the same run as a `Late Fix`. Three safety nets keep agents from weakening tests to make code pass.

```mermaid
flowchart TD
    subgraph Gate["Phase Gate (standard lane)"]
        Mut["Mutation testing<br/>(unit-only, via Language Add-on)"] --> Suite["Full test suite, once"]
        Suite --> Trace["Traceability check"]
        Trace --> LockChk["Locked-test verification"]
    end

    subgraph Nets["Safety nets during implementation"]
        Hook["Pre-tool hook: locked-tests.json +<br/>guard-locked-tests.mjs<br/>denies edits to locked tests"]
        Leak["fixture-leak.mjs<br/>flags test literals copied into product code<br/>→ a clue for the Cross-File lens"]
    end

    Hook -.backstopped by.-> LockChk
    CR["Review on<br/>every code Phase"] -->|clean| Mut
```

When new, spec-correct code makes an older locked test fail only because of a second unchecked fault in its fixture, a fixture repair runs without the user:

```mermaid
sequenceDiagram
    participant PW as pull-work (main session)
    participant TA as test-author
    participant CMD as deterministic check
    participant TR as test-reviewer

    PW->>TA: repair the fixture only (test-fix Card)
    TA->>CMD: confirm no assertion / expectation changed
    CMD-->>PW: assertions unchanged
    PW->>TR: review the repair (read-only)
    TR-->>PW: approve or reject
    PW->>PW: re-lock tests, continue the Phase
    Note over PW: Any change to what a test EXPECTS<br/>goes to the user at Phase Review instead
```

The author never approves its own edit — `test-reviewer` is a separate agent precisely for that reason.

---

## 9. Skill Review and Fix Cause (Improvement Loop)

After phases ship, the workflow improves itself. `/skill-review` deep-reviews one past Conversation against a skill's rules in the Home layout; `/fix-cause` applies confirmed part-change Causes back to the `Personal.Workflow` source.

```mermaid
flowchart TD
    Pool["pool / pick:<br/>list unreviewed Conversations<br/>(zero model tokens)"] --> Pick["Developer picks one"]
    Pick --> Deep["Deep Review:<br/>skill-reviewer agent reads the<br/>whole Conversation blind → report.json (locked)"]
    Deep --> Recheck["Recheck changed and<br/>watching Causes"]
    Recheck --> ObsRev["Observation Review:<br/>Executive Summary + record changes;<br/>privacy / secrets / sentence checks;<br/>Developer settles each finding"]
    ObsRev --> Approve{approve all?}
    Approve -->|yes| Records["Write + commit review-record.json,<br/>ledger.md, Executive Summary<br/>(Home Repo only)"]
    Approve -->|stopped early| Nothing([Nothing is written])

    Records --> FixList["/fix-cause → fix-list<br/>offers confirmed Causes"]
    FixList --> PlanFile["Plan file per pick:<br/>cause, files, change, confidence,<br/>can-go-wrong / can-go-right"]
    PlanFile --> FP["fix-plan validates picks"]
    FP --> CP2["Checkpoint: Developer approves<br/>(approve all or name items)"]
    CP2 --> Apply["Edit the Part in Personal.Workflow<br/>(undo C&lt;nn&gt; reverses one fix)"]
    Apply -->|update-home.mjs| Home["Home Repo picks up the fix"]
```

---

## 10. Supporting Skills and Agent Roster

The remaining pieces attach to the main flow at specific points rather than forming their own stage.

```mermaid
flowchart LR
    subgraph Setup["Setup and onboarding"]
        OB["/onboard-project<br/>assess repo state,<br/>sequence missing artifacts"]
        AM["/agents-md<br/>write AGENTS.md + Stack: line"]
        AA["/addon-author<br/>scaffold a new Language Add-on"]
    end

    subgraph Flow["Main flow"]
        BS2["/brain-storm"] --> SP2["/behavior-spec"] --> PW2["/pull-work"]
    end

    subgraph Status["Status at any time"]
        QU["/queue<br/>status: active Feature or Relief,<br/>live stages, next command;<br/>with text: approved Feature<br/>and Relief changes"]
    end

    subgraph InFlow["Called from within the flow"]
        CC["/conventional-commit<br/>every commit, commitlint-compatible"]
        AW["adr-writer<br/>approved hard-to-reverse decisions<br/>→ .workflow/adr/"]
        LA["Language Add-ons<br/>style, test harness, Stryker gate"]
    end

    OB --> Flow
    QU -.->|names the next command| Flow
    AM -->|Stack: line selects Add-on| LA
    PW2 --> CC
    PW2 --> AW
    PW2 -->|Gate mutation step| LA
```

### Agents and who dispatches them

| Agent | Dispatched by | Role | Model tier |
| --- | --- | --- | --- |
| `repo-scout` | `work-planner` | Read-only survey → cited fact sheet; keeps raw reading out of the main context | Cheap, `low` |
| `planner` | User (optional) | Plan mode on the strongest model for large / architecture-heavy first plans | Strongest, `high` |
| `test-author` | `pull-work` | Failing black-box acceptance tests per Card, and locked unit tests for its `(unit)` scenarios; edits on `test-fix` Cards that keep every locked expectation | Mid, `medium` |
| `test-reviewer` | `pull-work` | Approves/rejects fixture repairs and the cases of a move Card so the author never approves its own edit | Mid, `medium` |
| `junior-engineer` | `pull-work` | One `junior` Card until its locked tests pass; no design decisions, never asks | Cheap or local, `medium` |
| `senior-engineer` | `pull-work` / `work-planner` | One `senior`, setup, or escalated Card within its `Files`; never asks | Mid, `medium` |
| `code-review` | `pull-work` (before the mutation step and the full suite) | High-confidence defects in every code `Phase`, through three Review Lenses | Mid, `medium` |
| `skill-reviewer` | `/skill-review` | Blind Deep Review of one Conversation → `report.json` | Strongest, `high` |
| `card-reviewer` | `work-planner` | Read-only check that every Card agrees with the Behavior Spec and the files it edits, run before acceptance cases are written. | Mid, `medium` |

For details, see [the agents README](../core/agents/README.md), the per-skill READMEs under [core/skills/](../core/skills), and the top-level [README](../README.md).

<!-- tracked-doc: workflow-core -->
