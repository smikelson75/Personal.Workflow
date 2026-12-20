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
- Exit 3 on a row change means a `-> move <target>` override was refused because that file breaks the target's rules. Keep the earlier overrides, print its output, and ask again.

On `approve`, run `node .github/skills/retire-product/scripts/blast-radius.mjs plan <arguments> --approve` with the approved overrides as `--override "<expr>"` for each row change.

- Exit 0: continue to `## Apply`.
- Exit 3: print its output and ask again. An `Approval refused:` line means Move rows break target rules; the other lines name each refused `-> move` override. Keep the earlier overrides.

Rules:

- Never modify files or branches before `approve`. Plan reruns are read-only.
- `cancel` ends the run as `retire-cancelled` with zero changes.
- A non-interactive run ends as `retire-cancelled` with zero changes.
- Only after `approve`, apply the approved plan. Report the result.

## Resume

Run this first, before the Blast-Radius Plan: `node .github/skills/retire-product/scripts/retire-apply.mjs resume <slug>` from the Project Repo root.

- When it prints `resumed: true`, a retirement is already in progress on `workflow/retire-<slug>`. Skip `## Blast-Radius Plan`, `## Approval`, and `## Apply`, and jump to `## Verification`.
- Otherwise continue with `## Blast-Radius Plan`.

## Apply

After `approve`, run `node .github/skills/retire-product/scripts/retire-apply.mjs apply <arguments>` with the approved overrides as `--override "<expr>"` for each row change, from the Project Repo root. The script commits the whole retirement on `workflow/retire-<slug>` in one commit.

Act on its exit code:

- Exit 0: continue to `## Verification`.
- Exit 5 (`hook-rejected`): read the hook output, fix the commit message, and rerun `apply` with `--subject "<msg>"`. Retry at most 1 retry; a second `hook-rejected` stops the run with the rewrites left on disk.
- Exit 3 (`retire-step-failed`): print the failing step and path it reports, and stop. Do not run `## Verification`.

Every stop before a successful commit leaves zero tombstones: no retired-Product marker is written, and `main` is unchanged.

Report references: repeat the `Report references:` lines from the script in the summary.

## Verification

Run `node .github/skills/retire-product/scripts/retire-land.mjs verify <arguments>` from the Project Repo root. It runs the checks and prints a summary.

- Exit 0: continue to the Tracked Doc refresh below.
- Exit 3: print its stdout and stop. Its stop reasons are `workflow-check-failed`, `target-not-green`, and `new-sibling-failure`. Relay the reason verbatim.
- `Pre-existing holds:` lines are carried notes from before this run. Print them as-is in the summary; they do not block the run.

Tracked Doc refresh, once per run, before `## Branch Landing`:

1. Run `node .github/skills/pull-work/scripts/doc-refresh.mjs list <targets...>` with the Product slugs being retired and their `into` targets. If it prints `Tracked Docs: none tagged for ...`, open 0 Markdown files and make 0 commits.
2. Otherwise open only the listed files, check each section (heading to next same-or-higher heading) against the diff, rewrite only stale sections keeping every other section and the tag line exact, then run `node .github/skills/pull-work/scripts/doc-refresh.mjs commit <targets...>`.
   - Exit 0: include its `Tracked Docs:` line in the summary.
   - Exit 3 (`refresh-gate-failed`): stop and report it; `main` is unchanged.
   - Exit 5 (`hook-rejected`): fix the commit message and rerun `commit <targets...> --subject "<msg>"` at most 1 retry; otherwise stop as `hook-rejected`.

`## Verification` makes no mutation and runs no `code-review`: it only checks, reports, and refreshes Tracked Docs.

## Branch Landing

Runs after `## Verification` passes. Ask one bundled Checkpoint per `.github/user-interaction.md` `## Checkpoint` rules, with exactly two choices, `approve` or `hold`. Present the landing summary at once: the retirement commit, the verify result, the `Tracked Docs:` line, and any `Pre-existing holds:` lines.

- `hold`, or a non-interactive run with no Developer to answer: print `landing-held: main is unchanged and workflow/retire-<slug> stays open; rerun /retire-product <slug> to re-offer it.` and stop.
- `approve`: run `node .github/skills/retire-product/scripts/retire-land.mjs land <arguments>` from the Project Repo root.
  - Exit 4 (`main-moved`): allow at most 1 post-approval pass: run `retire-land.mjs verify <arguments>`, then `retire-land.mjs land <arguments> --resynced`. If `main` moves again, stop with `main-moved-during-landing`.
  - Exit 5 (`hook-rejected`): fix the message and rerun `land` with `--subject "<msg>"`, at most 1 retry.
  - Exit 3: print its stdout and stop.

Clean handoff: every stop leaves `git status --porcelain` empty, except an unresolved `main` merge conflict in progress (R134).
