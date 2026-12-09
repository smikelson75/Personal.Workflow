---
name: retire-product
description: "Retire a Product on demand: show its blast-radius plan, take the Developer's approval or row overrides, and only then apply the retirement."
argument-hint: "<slug> [into <target>[, <target>...]]"
user-invocable: true
---

# Retire Product

Question rules: follow `.github/user-interaction.md`.
Core paths: when the environment variable WORKFLOW_HOME is set (Home layout), read each Workflow Core path written here as follows: .github/skills/ is $WORKFLOW_HOME/.claude/skills/, .github/agents/ is $WORKFLOW_HOME/.claude/agents/, .github/tools/ is $WORKFLOW_HOME/.workflow-core/tools/, .github/hooks/ is $WORKFLOW_HOME/.workflow-core/hooks/, .github/user-interaction.md is $WORKFLOW_HOME/.workflow-core/user-interaction.md; run every command from the Project Repo root and never from $WORKFLOW_HOME. Without WORKFLOW_HOME (copy layout) read the paths as written.

This skill runs only when the Developer invokes `/retire-product`. Nothing else in the Workflow calls it, and no everyday skill or agent depends on it.

Arguments: `<slug>` names the Product to retire. Optional `into <target>[, <target>...]` names the Products that receive its requirements.

## Blast-Radius Plan

Run `node .github/skills/retire-product/scripts/blast-radius.mjs plan <arguments>` from the Project Repo root.

- Show the plan it prints, row by row.
- When it exits 2 or 3, relay its output verbatim and stop with zero changes.
- Make no file, branch, or commit change at this step.

## Approval

Ask one question. Offer these choices:

- `approve`: apply the plan as shown.
- `cancel`: stop.
- A row change, written as `<row> -> move <target>`, `<row> -> keep`, or `<row> -> drop`.

For each row change, rerun `node .github/skills/retire-product/scripts/blast-radius.mjs plan <arguments> --override "<expr>"` with that change as `<expr>`, then reprint the full plan. Ask again after each reprint.

Rules:

- Never modify files or branches before `approve`. Plan reruns are read-only.
- `cancel` ends the run as `retire-cancelled` with zero changes.
- A non-interactive run ends as `retire-cancelled` with zero changes.
- Only after `approve`, apply the approved plan. Report the result.
