# Incubation - External Work Integrations

Status: incubating
Started: 2026-12-02
Updated: 2026-12-02

## Spark
- Work environments have non-transferable stacks (`Microsoft.Build.Sql`, PowerShell 7+) and proprietary custom integrations (such as a declarative PowerShell ELT module for SQL Server) that cannot live in `Personal.Workflow` and should not have to be stored inside `workflow-home`.
- We want to understand the right integration boundary, how it interacts with the Home Repo launch model across Claude Code and Copilot CLI, and what standalone documentation `Personal.Workflow` must maintain and link from the root `README.md`.

## Current Mental Model
- Current leaning: a **three-repo topology** where work-private stacks and integrations are centralized in a dedicated private work add-on repo, while `workflow-home` stays thin and continues receiving clean upstream updates from `Personal.Workflow`.
- Current leaning for connecting the work repo to `workflow-home`: prove out **Live External Reference** first (keep **Synced Overlay** as the fallback).
- Live External Reference aligns with how `home/launch.mjs` already operates (verified in `home/launch.mjs`): it creates an ephemeral `--plugin-dir` on launch and deletes it on exit, splits `AGENTS.md` `Stack:` values on commas, loads any `<skill>/SKILL.md` under a matched stack folder (not only `/addon-author`'s three fixed roles), and copies each matched skill folder recursively (`cpSync`) so skills can carry bundled `references/` and `scripts/`.
- All three concrete work targets look like variations of stack/domain packs rather than separate engine mechanisms:
  - **PowerShell 7+:** standard Language Add-on shape (code style, test harness, optional mutation testing).
  - **`Microsoft.Build.Sql`:** schema design standards (PascalCase tables/columns, UPPERCASE schemas, surrogate PKs, natural-key unique constraints, System-Time Temporal Tables + history tables; OLAP vs. OLTP flavor owned by each Project Repo's `AGENTS.md`) plus a stateful local cloned-DB build/apply test harness.
  - **ELT PowerShell Module:** proprietary declarative SQL-sequencing DSL layered over PowerShell and SQL Server; needs DSL authoring rules, target DB schema visibility (via Home Repo `Project Pointers` or local-DB helper scripts), and local SQL Server execution testing.

```text
Personal.Workflow (public)                Work Add-on Repo (private, centralized)
  ├── Workflow Core                         ├── Work Stack Packs (SQL, PS7+, ELT)
  └── Built-in Language Add-ons             └── Bundled References & Helper Scripts
          │                                         │
          │ update-home.mjs (git-excluded)          │ Live External Reference (leaning)
          ▼                                         ▼
   Home Repo (workflow-home) ◀──────────────────────┘
     └── Committed: AGENTS.md (Project Pointers)
          │
          ▼ launch.mjs (ephemeral --plugin-dir for matched Stack: + --add-dir + env)
   Work Project Repo (AGENTS.md -> Stack: ..., per-repo flavor e.g. OLAP/OLTP)
```

## What Fits vs. What Clashes

| Dimension | Initial Need / Work Target | Observed Repo & Harness Context |
| --- | --- | --- |
| **External Add-on Discovery** | Resolve work stacks and internal frameworks without storing them inside `workflow-home`. | Verified in `home/launch.mjs`: currently scans only `<home>/.workflow-core/language-addons/`. Already supports comma-separated `Stack:` IDs and arbitrary skill folders per stack. |
| **Non-Standard Skill Roles** | SQL schema standards, local cloned-DB harnesses, and proprietary ELT DSL skills go beyond lint/test/mutation. | Verified in `home/launch.mjs` vs. `.github/skills/addon-author/SKILL.md`: `launch.mjs` does not enforce the 3 roles, but `/addon-author` hardcodes `code-style`, `test-harness`, `mutation` and refuses to run outside a `Personal.Workflow` clone. |
| **Planning & Gate Discovery** | `work-planner` should pick up Harness/Gate commands and mutation add-ons consistently in the Home layout. | Verified in `.github/skills/work-planner/scripts/mutation-addon.mjs`: currently scans **only** `.github/skills/` inside the Project Repo—misses Home layout and external add-on repos. |
| **Subagent Skill Visibility** | Coding, test-authoring, and review subagents need work standards (SQL naming/temporal rules, ELT syntax) during `/pull-work`. | Verified in `.github/agents/*.agent.md`: every custom agent defines an explicit `tools:` list and **none include `Skill`**. Verified in Claude Code docs: subagents cannot invoke plugin skills unless `Skill` is allowed. Copilot CLI subagent skill access is undocumented in build 1.0.118. Also verified in `code-review.agent.md`: `code-review` intentionally skips style/naming. |
| **Bundled Script Paths** | SQL/ELT skills need to invoke helper scripts (e.g., local DB clone/inspect/run) from a Project Repo cwd. | Verified in Claude Code docs: `${CLAUDE_SKILL_DIR}` / `${CLAUDE_PLUGIN_ROOT}` are substituted inline in `SKILL.md` (not Bash env vars). Undocumented for `SKILL.md` in Copilot CLI 1.0.118 docs (only hook env vars are documented). Exposing the live external repo path via an env var (matching `WORKFLOW_HOME`) avoids temp-dir substitution differences. |
| **Standalone Documentation** | Clear, maintained integration contract linked from root `README.md`. | Verified in `README.md`: covers Home Repo setup, built-in stacks, and `/addon-author`, with no standalone integration/extensibility document yet. |

## Tensions & Tradeoffs
- **Closed-World Cards vs. Direct Subagent Lookup (and Middle Ground):**
  - *Approach A (Closed-World Cards):* Main session (`work-planner`) reads loaded stack skills and pins concrete commands in `Harness:`/`Gate:` and concrete rules in Card `Decisions`. Best token efficiency and works across both Harnesses today; risk is `work-planner` omitting a subtle standard when summarizing.
  - *Approach B (Direct Subagent Lookup):* Subagents read full work standards or invoke stack skills directly. Single source of truth; risk is higher subagent token cost, weaker `junior` model drift on broad standards, and unverified Copilot CLI subagent `Skill` support.
  - *Middle ground:* Keep subagents closed-world without enabling `Skill`, expose the live work repo via `--add-dir`, pin key choices in `Decisions`, and let Card `Patterns` point straight at work-repo reference docs when full detail (like an ELT DSL spec) is needed.
- **Layering & Collisions:** If a work repo wants company-specific rules on top of a built-in stack (such as `csharp`), should external stacks only add new IDs composed in `Stack:`, or override/extend built-in stack IDs?
- **Simplest 80/20 baseline:** Support one Live External Reference from `workflow-home` to a private work add-on repo, keep the external contract to stack-scoped skill folders (`<id>/<skill>/SKILL.md` + bundled `references/` and `scripts/`), stage matched skills in `launch.mjs`'s ephemeral `--plugin-dir` alongside `--add-dir` and a path env var, fix `mutation-addon.mjs` discovery, and document the contract in one standalone doc linked from `README.md`. A heavier model (external custom subagents, external hooks, dual-harness agent frontmatter translation, or multi-source merge/override engines) adds work-wide custom agents/hooks at significantly higher maintenance and dual-harness risk.
- **Assumptions to verify:**
  - Whether Copilot CLI custom subagents can see or invoke `--plugin-dir` skills (undocumented in Copilot CLI 1.0.118 docs).
  - Whether Copilot CLI supports `${CLAUDE_SKILL_DIR}` / `${CLAUDE_PLUGIN_ROOT}` inline substitution inside `SKILL.md` bodies (undocumented in Copilot CLI 1.0.118 docs).
  - Whether passing a second `--add-dir` for the external work repo grants subagent `Read` access cleanly in both Claude Code and Copilot CLI (and under work enterprise policies) without auto-loading unintended files.

## Sources
- [Claude Code Sub-agents Docs](https://code.claude.com/docs/en/sub-agents.md) — Subagents do not preload plugin skills unless listed in `skills:` and can invoke unlisted plugin skills via `Skill` only when `Skill` is in `tools:`.
- [Claude Code Skills Docs](https://code.claude.com/docs/en/skills.md) — Documents `${CLAUDE_SKILL_DIR}` and `${CLAUDE_PLUGIN_ROOT}` inline Markdown substitution in `SKILL.md` and `allowed-tools`.
- [Claude Code Plugin Loading Docs](https://code.claude.com/docs/en/plugins/loading.md) — `--plugin-dir` loads in place as `<name>@inline`.
- [Claude Code Plugin Manifest Reference](https://code.claude.com/docs/en/plugins/manifest-reference.md) — Clarifies `${CLAUDE_PLUGIN_ROOT}` / `${CLAUDE_SKILL_DIR}` are inline Markdown substitutions, not Bash environment variables.
- Copilot CLI 1.0.118 built-in documentation (`topic:skills#skills-and-agents-from-plugins`, `topic:config#claude-code-plugins-skills-hooks-and-settings`, `flag:--add-dir`, `flag:--plugin-dir`) — Documents plugin skills, `--add-dir` file access + `.github/` loading, and hook env vars; does not document subagent `--plugin-dir` skill access or `SKILL.md` `${CLAUDE_SKILL_DIR}` substitution.
- Repository observations: `home/launch.mjs`, `scripts/update-home.mjs`, `.github/skills/addon-author/SKILL.md`, `.github/skills/work-planner/scripts/mutation-addon.mjs`, `.github/agents/*.agent.md`, `README.md`.

## Open Threads
- How `Microsoft.Build.Sql` and ELT Cards should flow through subagents (Closed-World Cards vs. Direct Subagent Lookup vs. `--add-dir` + `Patterns` middle ground).
- Where a stack-scoped skill-folder contract feels too narrow (always-on work rules, layering work standards onto built-in stacks like `csharp`, or custom work agents/hooks).
- Stack ID collision/precedence rules and whether one or multiple external add-on repos should be supported.
- How `/addon-author` should relate to an external work add-on repo (and non-3-role stack/domain packs).
- Scope, structure, and maintenance expectations for the standalone integration guide linked from root `README.md`.

## Pick Up Here
- React to the expanded subagent walkthrough (Closed-World Cards vs. Direct Subagent Lookup vs. the `--add-dir` + `Patterns` middle ground) using `Microsoft.Build.Sql` and the ELT module as concrete tests, then check where a stack-scoped skill-folder contract might feel too narrow (such as layering work rules onto built-in stacks like C#).
