# Incubation - External Work Integrations

Status: graduated
Started: 2026-12-02
Updated: 2026-12-04

## Spark
- Work environments have non-transferable stacks (`Microsoft.Build.Sql`, PowerShell 7+), proprietary custom integrations (such as a declarative PowerShell ELT module for SQL Server), and locked-down local infrastructure (such as an on-prem Azure DevOps Server with MCP servers blocked) that cannot live in `Personal.Workflow` and should not have to be stored inside `workflow-home`.
- We want to understand the right integration boundary, how it interacts with the Home Repo launch model across Claude Code and Copilot CLI, how unlinted work rules (like company T-SQL conventions) are prevented and verified without building a custom linter, and what standalone documentation `Personal.Workflow` must maintain and link from the root `README.md`.

## Current Mental Model
- **Three-repo (`0..N`) topology via Live External Reference:** `Personal.Workflow` (public core + built-in Language Add-ons) updates a thin Home Repo (`workflow-home`), which registers `0..N` private external Work Add-on Repos via Live External Reference (Synced Overlay kept only as a fallback).
- **One unified, opt-in Stack Pack contract:** Built-in Language Add-ons and `0..N` registered Work Add-on Repos use the exact same folder contract (`<stack-id>/<skill>/SKILL.md` plus optional `references/` and `scripts/`, kept outside `.github/skills/` and `.claude/skills/`) and the same opt-in capabilities. Any capability a stack does not declare is a zero-cost no-op—so existing stacks like built-in `csharp` are unaffected today yet can opt in later without engine changes.
- **One override rule everywhere:** Ordered resolution (`Built-in < Work Repo #1 < Work Repo #2 ...`) with **whole-pack "last loaded wins"** on matching stack IDs—no skill-level merging. This includes an optional reserved `default` pack (always loaded on launch, following the same whole-pack override rule) for cross-cutting work tools like a local Azure DevOps Server CLI skill.
- **Prevention + Proof for unlinted stacks (Approach C):**
  - *Prevention:* Opt-in **Authoring Standards** (pure Markdown rules + optional reference docs) are explicitly consulted by `/work-planner` once per Phase, pinning concise applicable rules (filtered by repo flavor such as OLTP vs. OLAP in `AGENTS.md`) into Card `Decisions` and linking large guides (such as an ELT DSL manual) via Card `Patterns` + `--add-dir`. Coding subagents (`junior-engineer`, `senior-engineer`, `test-author`) remain closed-world without the `Skill` tool.
  - *Proof:* Keep `code-review` untouched for its narrow 4-class high-confidence defect mission on `Review: required` Cards. Add a separate, optional post-Gate **Standards Checklist** pass in `/pull-work` that runs only when a loaded stack declares one—checking all Phase-changed files for that stack and separating blocking **errors** (become `fix` Cards) from non-blocking **warnings** (printed in the Phase brief, e.g., T-SQL columns > 45 characters).
- **Zero-MCP CLI tools:** In `Personal.Workflow`, `.github/tools/` consists of plain CLI scripts invoked by agents via shell because a `SKILL.md` instructs them—not MCP servers. A local Azure DevOps Server REST wrapper (or DB/ELT helper script) bundled with a `SKILL.md` works natively inside a stack pack (such as `default`) with zero MCP bureaucracy and no new Tools engine.
- **Concrete work targets validated against this model:**
  - **PowerShell 7+:** Standard Language Add-on shape (code style, test harness, optional mutation).
  - **`Microsoft.Build.Sql`:** Pure-Markdown Authoring Standards + Standards Checklist covering company rules (PascalCase columns with >45-char warnings, `PK_<TableName>`, `UQ_<TableName>_<Cols>`, OLTP System-Time Temporal Tables excluding CLOB/BLOB, OLAP `LZ` + `LoadKey` + business-key UQ, OLAP `Stage` source-required nullability) plus optional local cloned-DB test harness; OLTP/OLAP flavor owned by each Project Repo's `AGENTS.md`.
  - **ELT PowerShell Module:** Declarative SQL-sequencing DSL authoring guide (referenced via `Patterns` + `--add-dir`), schema visibility, local SQL Server execution harness, and optional Standards Checklist.
  - **Azure DevOps Server CLI:** Plain CLI script + `SKILL.md` in a Work Add-on Repo (e.g., `default` pack), avoiding MCP restrictions.

```text
Ordered Stack Sources (whole-pack "last loaded wins" on same ID, including `default`):
  [0] Personal.Workflow Built-in Language Add-ons  (csharp, node-typescript, ...)
  [1] Registered Work Add-on Repo #1               (default/ado, pwsh, sql-dacpac, ...)
  [2] Registered Work Add-on Repo #2               (elt-dsl, team overrides, ...)
               │
               ▼ launch.mjs (matched Stack: + `default` -> ephemeral --plugin-dir;
                 live repos via --add-dir + cross-harness script-path exposure)
  ┌─────────────────────────────────────────────────────────────────────────┐
  │ Opt-in Capabilities per Stack Pack (absent = zero cost / no-op):        │
  │  • Build/Lint Setup     • Test Harness       • Mutation Testing         │
  │  • Authoring Standards  ──► /work-planner pins Decisions & Patterns     │
  │  • Standards Checklist  ──► optional post-Gate pass (errors + warnings; │
  │                             code-review untouched)                      │
  │  • Bundled CLI Scripts  ──► invoked via shell from SKILL.md (no MCP)    │
  └─────────────────────────────────────────────────────────────────────────┘
```

## What Fits vs. What Clashes

| Dimension | Need / Work Target | Observed Repo & Harness Context |
| --- | --- | --- |
| **External Add-on Discovery & Launch** | Resolve `0..N` registered Work Add-on Repos without storing work stacks inside `workflow-home`. | Verified in `home/launch.mjs` & `scripts/update-home.mjs`: `launch.mjs` already passes `--add-dir <home> --plugin-dir <tmpdir()/workflow-stack-*>`, splits comma-separated `Stack:` IDs, copies any `<id>/<skill>/SKILL.md` recursively (`cpSync`), and deletes the temp plugin on exit—currently scans only `<home>/.workflow-core/language-addons/`. |
| **Subagent `--plugin-dir` Skill Access** | Decide whether subagents invoke stack skills directly or stay closed-world. | Verified via live local probes on `copilot.exe 1.0.120.0` and `claude.exe 2.1.337.0` (and `.github/agents/*.agent.md`): custom subagents omit `skill`/`Skill` from `tools:` today and cannot see `--plugin-dir` skills; adding `skill`/`Skill` unlocks them, but Claude Code namespaces plugin skills (`workflow-probe:probe-skill`) while Copilot CLI uses bare names (`probe-skill`). Keeping subagents closed-world (Approach C) avoids token cost, weak-model drift, and cross-harness name differences. |
| **Bundled Script Paths** | SQL/ELT/ADO skills must invoke bundled CLI scripts reliably across both Harnesses. | Verified via live local probes: `${CLAUDE_SKILL_DIR}` / `${CLAUDE_PLUGIN_ROOT}` are substituted inline in Claude Code `2.1.337.0`, but **NOT substituted** in Copilot CLI `1.0.120.0` (remained literal text in main session and subagent). Cross-harness skills cannot rely on those placeholders and need an explicit path convention (matching `WORKFLOW_HOME`). |
| **Second `--add-dir` Behavior** | Let closed-world subagents read large work reference docs (like an ELT DSL spec) via Card `Patterns`. | Verified via live local probes on `copilot.exe 1.0.120.0` and `claude.exe 2.1.337.0`: subagent without `skill` read `docs/standard.md` inside a second `--add-dir` cleanly in both Harnesses. Neither Harness auto-loaded `AGENTS.md`, `CLAUDE.md`, or plain `<stack>/<skill>/` folders—**but** Copilot CLI auto-loaded `.github/skills/` and `.claude/skills/`, and Claude Code auto-loaded `.claude/skills/`. Work Add-on Repos must keep stack packs outside `.github/skills/` and `.claude/skills/`. |
| **Unlinted Rules & Code Review** | Enforce company T-SQL rules (including non-blocking warnings like >45-char columns) and ELT conventions without building a custom linter. | Verified in `.github/skills/pull-work/SKILL.md`, `.github/skills/work-planner/SKILL.md`, `.github/agents/code-review.agent.md`, and `language-addons/csharp/`: today `/work-planner` only wires `mutation-addon.mjs` (not authoring standards), and `code-review` only inspects `Review: required` Cards, explicitly skips style/naming, and drops notes without `- failing input:`. A separate optional post-Gate Standards Checklist pass solves this cleanly without weakening `code-review`. |
| **Mutation Discovery** | `work-planner` should discover mutation add-ons in Home layout and external repos. | Verified in `.github/skills/work-planner/scripts/mutation-addon.mjs`: currently scans **only** `.github/skills/` inside the Project Repo. |
| **CLI Tools vs. MCP** | Talk to local Azure DevOps Server where MCP servers are locked down. | Verified across `.github/tools/` and `.github/skills/*/SKILL.md`: existing workflow tools (`workflow-check.mjs`, `skill-review.mjs`) are plain CLI scripts run via shell when instructed by a `SKILL.md`, not MCP servers. A bundled ADO REST CLI script + `SKILL.md` fits natively. |
| **`/addon-author` Scaffolding** | Author new stacks in Work Add-on Repos as well as `Personal.Workflow`. | Verified in `.github/skills/addon-author/SKILL.md` and `scripts/scaffold.mjs`: currently refuses to run outside a `Personal.Workflow` clone and hardcodes 3 tool-backed roles (`code-style`, `test-harness`, `mutation`). Expanding it minimally to target external Add-on directories while keeping its 3 roles avoids over-designing before real usage. |
| **Standalone Documentation** | Bootstrap Work Add-on Repos from existing skills/tools or from scratch with `/addon-author`. | Verified in `README.md`: covers Home Repo setup, built-in stacks, and `/addon-author`, with no standalone integration guide yet. |

## Tensions & Tradeoffs
- **Steelman (chosen) vs. Simplest 80/20 baseline:**
  - *Simplest 80/20 baseline:* External repo registration + `launch.mjs` loading (`default`, whole-pack override, cross-harness script paths, `mutation-addon.mjs` fix), `/addon-author` external directory support, and the standalone guide—deferring the `/work-planner` Authoring Standards hook and post-Gate Standards Checklist pass.
  - *Why Steelman won:* Database (`Microsoft.Build.Sql`) work is at least as important as PowerShell 7+, and without the opt-in Authoring Standards + post-Gate Standards Checklist pass, unlinted T-SQL rules (including non-blocking warnings) would still fall through the cracks unless the Developer built a custom T-SQL linter. Keeping both hooks strictly opt-in preserves zero cost for linted stacks while slicing cleanly into Phases during `/work-planner`.
- **Whole-pack override vs. partial layering:** Whole-pack "last loaded wins" (including `default`) eliminates skill-level merge complexity. Teams wanting to extend a built-in stack like `csharp` choose either full replacement (`csharp` in the Work Add-on Repo) or composition via a distinct stack ID (`Stack: csharp, company-csharp`).
- **Premature host abstraction avoided:** Personal repos will eventually integrate with GitHub (possibly via MCP) while work repos use a local Azure DevOps Server CLI skill. Keeping the ADO skill standalone today avoids premature host-abstraction coupling in Workflow Core while keeping future Workflow Core integrations CLI/skill-friendly.
- **Assumptions to verify:** All three local Harness probes passed on `copilot.exe 1.0.120.0` and `claude.exe 2.1.337.0`. Developer reports the work computer behaves the same as the personal computer with respect to `--add-dir` and local script execution (Synced Overlay remains a fallback only if a future environment restricts Live External Reference).

## Sources
- [Claude Code Sub-agents Docs](https://code.claude.com/docs/en/sub-agents.md) — Subagents do not preload plugin skills unless listed in `skills:` and can invoke unlisted plugin skills via `Skill` only when `Skill` is in `tools:`.
- [Claude Code Skills Docs](https://code.claude.com/docs/en/skills.md) — Documents `${CLAUDE_SKILL_DIR}` and `${CLAUDE_PLUGIN_ROOT}` inline Markdown substitution in `SKILL.md` and `allowed-tools`.
- [Claude Code Plugin Loading Docs](https://code.claude.com/docs/en/plugins/loading.md) — `--plugin-dir` loads in place as `<name>@inline`.
- [Claude Code Plugin Manifest Reference](https://code.claude.com/docs/en/plugins/manifest-reference.md) — Clarifies `${CLAUDE_PLUGIN_ROOT}` / `${CLAUDE_SKILL_DIR}` are inline Markdown substitutions, not Bash environment variables.
- Copilot CLI `1.0.120` built-in documentation (`flag:--add-dir`, `flag:--plugin-dir`, `topic:skills#skills-and-agents-from-plugins`, `topic:config#claude-code-plugins-skills-hooks-and-settings`, `topic:agents#custom-agent-frontmatter-fields`, `topic:agents#where-copilot-discovers-custom-agents`).
- Live local CLI probes (2026-12-04, isolated temp sandbox deleted after verification) on `copilot.exe 1.0.120.0` and `claude.exe 2.1.337.0` verifying subagent `--plugin-dir` skill access, `${CLAUDE_SKILL_DIR}` / `${CLAUDE_PLUGIN_ROOT}` substitution behavior, and second `--add-dir` read access and auto-load boundaries.
- Repository observations: `home/launch.mjs`, `scripts/update-home.mjs`, `.github/skills/addon-author/SKILL.md`, `.github/skills/addon-author/scripts/scaffold.mjs`, `.github/skills/work-planner/SKILL.md`, `.github/skills/work-planner/scripts/mutation-addon.mjs`, `.github/skills/pull-work/SKILL.md`, `.github/agents/*.agent.md`, `language-addons/csharp/*`, `.github/tools/*`, `README.md`.

## Open Threads
- none

## Graduation Framing

### Distilled Idea
Extend `Personal.Workflow`'s Home Repo model to support `0..N` registered external Work Add-on Repos via Live External Reference under **one unified, opt-in Stack Pack contract** shared with built-in Language Add-ons—so work-private stacks (PowerShell 7+, `Microsoft.Build.Sql`, proprietary ELT DSL) and zero-MCP CLI tools (local Azure DevOps Server) run natively inside `/work-planner` and `/pull-work` without storing proprietary files in `Personal.Workflow` or `workflow-home` and without requiring custom linters.

### Settled Decisions (confirm in one quick check in `/brain-storm`, do not re-ask)
1. **Three-repo (`0..N`) topology + Live External Reference:** `Personal.Workflow` (public) updates thin `workflow-home`; `workflow-home` registers `0..N` private external Work Add-on Repos via Live External Reference (Synced Overlay kept only as fallback).
2. **One unified, opt-in Stack Pack contract:** Built-in Language Add-ons and external Work Add-on Repos share the exact same structure and optional capabilities; unused capabilities are a zero-cost no-op (existing stacks like built-in `csharp` remain untouched today and can opt in later).
3. **One override rule everywhere:** Ordered resolution (`Built-in < Work Repo #1 < Work Repo #2 ...`) with **whole-pack "last loaded wins"** on matching stack IDs—including an optional reserved `default` pack (always loaded on launch, same whole-pack override rule).
4. **Full Steelman scope (all 5 pillars):**
   - Registration and `launch.mjs` loading of `0..N` external Add-on Repos (whole-pack override, `default`, `--add-dir` read access keeping stack packs outside `.github/skills/` and `.claude/skills/`, cross-harness script-path convention without `${CLAUDE_SKILL_DIR}`, and `mutation-addon.mjs` discovery across Home + external repos).
   - Opt-in **Authoring Standards** explicitly consulted by `/work-planner` (short rules pinned into Card `Decisions` using repo flavor like OLTP/OLAP from `AGENTS.md`; larger guides linked via Card `Patterns` + `--add-dir`; coding subagents remain closed-world without `Skill`).
   - Separate optional post-Gate **Standards Checklist** pass in `/pull-work` (runs only when a loaded stack declares one; checks all Phase-changed files for that stack; turns blocking **errors** into `fix` Cards and reports non-blocking **warnings** in the Phase brief; leaves `code-review` untouched).
   - Expand `/addon-author` to work on external Work Add-on directories while keeping its 3 existing roles for now.
   - Standalone integration guide maintained in `Personal.Workflow` and linked from root `README.md`, enabling both: (a) bootstrapping a Work Add-on Repo from previously created skills and CLI tools, and (b) bootstrapping a new Work Add-on Repo from scratch using `/addon-author`.
5. **Zero-MCP CLI tools:** Bundled CLI scripts + `SKILL.md` (invoked via normal shell, e.g., local Azure DevOps Server REST CLI) live cleanly inside a stack pack (such as `default`) with no MCP server and no separate Tools engine.

### Rejected / Out of Scope
- Building a custom T-SQL linter/parser or working outside `Personal.Workflow`.
- Skill-level merging or partial overrides between built-in and external stacks.
- Giving coding subagents (`junior-engineer`, `senior-engineer`, `test-author`) or `code-review` direct `Skill` tool access.
- Weakening `code-review`'s strict 4-class bug/security scope or `- failing input:` rule.
- External custom subagents, external hooks, or a premature GitHub/ADO host-abstraction layer in Workflow Core.
- Adding new wizard roles to `/addon-author` before real usage.

### Open Questions for `brain-storm`
- How external Work Add-on Repos are registered, ordered, inspected, and removed on a Home Repo—and expected failure/warning behavior if a registered path is missing, unreadable, or contains invalid/conflicting layouts (e.g., skills inside `.github/skills/` or `.claude/skills/`).
- The cross-harness convention for how skills locate bundled helper scripts and reference files across Claude Code and Copilot CLI (since Copilot CLI `1.0.120` does not substitute `${CLAUDE_SKILL_DIR}` / `${CLAUDE_PLUGIN_ROOT}`).
- The observable contract for declaring opt-in **Authoring Standards** and **Standards Checklists** inside a stack pack, including how blocking errors vs. non-blocking warnings are distinguished, surfaced in the Phase brief, and routed through `fix` Cards and re-checks.
- Exact behavior of `/addon-author` when targeting an external Work Add-on Repo (repo detection, catalog README expectations, and failure categories).
- Location, structure, and maintenance expectations for the standalone integration guide linked from root `README.md`.

### Handoff
- `/brain-storm from .workflow/incubations/external-work-integrations.md`
