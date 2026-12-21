---
name: queue
description: "Show the Feature Queue status, or add and change work in it with one approval."
argument-hint: "[<idea or change>]"
user-invocable: true
---

# Queue

Question rules: follow `.github/user-interaction.md`.
Core paths: when the environment variable WORKFLOW_HOME is set (Home layout), read each Workflow Core path written here as follows: .github/skills/ is $WORKFLOW_HOME/.claude/skills/, .github/agents/ is $WORKFLOW_HOME/.claude/agents/, .github/tools/ is $WORKFLOW_HOME/.workflow-core/tools/, .github/hooks/ is $WORKFLOW_HOME/.workflow-core/hooks/, .github/user-interaction.md is $WORKFLOW_HOME/.workflow-core/user-interaction.md; run every command from the Project Repo root and never from $WORKFLOW_HOME. Without WORKFLOW_HOME (copy layout) read the paths as written.

## Status

This section applies when `/queue` has no text after it.

Run this command from the Project Repo root:

```text
node .github/skills/queue/scripts/queue.mjs status
```

Show the stdout of the command word for word in one code block. Add nothing and ask nothing. End the turn.

On exit code 1, 2, or 3, show the stderr word for word and end the turn.

Never run the command that the `Next:` line names.

## Triage

With text after `/queue`, run these steps in order.

1. Status: run `node .github/skills/queue/scripts/queue.mjs status` from the Project Repo root and read its stdout to learn which Features are queued and which work is in flight.
2. Changes: work out the changes that the text asks for, from a graduated `Incubation`, a Session in flight, or the text itself. Write them as one JSON array of `add-feature`, `amend-feature`, `move-feature`, and `drop` objects to a new file in the OS temp folder. Each object takes these fields: `add-feature` takes `name`, `products`, `source` or `focus`, and an optional `position`; `amend-feature` takes `name` and one or more of `products`, `source`, and `focus`; `move-feature` takes `name` and `position`; `drop` takes `name`. Use the `Product` names that step 3 confirms.
3. Products: match the request's touchpoints (files, commands, skills, formats, and terms) against `## Product Interfaces` in `.workflow/specs/*.md`, and search `.workflow/specs/*.md` for the same touchpoints. Open only the matching sections. Name the matched touchpoint for each `Product`. With no match, say so, and ask in step 5 which `Product` the change touches, or whether it is new.
4. Preview: run `cat <file> | node .github/skills/queue/scripts/queue.mjs preview` from the Project Repo root, where `<file>` is the file from step 2. Show its stdout word for word in one code block. Then list each change in plain words. Mark each `Product` with no spec as `new Product`. Show each `Mismatch:` line that preview prints.
5. Question: ask one question, with the choices `approve`, `change`, `cancel`. `change` returns to step 2 with the correction from the Developer. `approve` runs `cat <file> | node .github/skills/queue/scripts/queue.mjs apply` from the Project Repo root on the same file, and shows its stdout. `cancel`, or no Developer to answer, writes nothing.

- Writes: only `apply` writes `.workflow/feature-queue.json`, and only after `approve` of the same changes.
- Never writes: a Session, a spec, or a Plan. Never run a delivery skill or the `Next:` command.
- Spec reads: 0 whole Behavior Specs. Read only the sections that step 3 matches.
- Drop: a drop removes only the Entry and keeps its Sessions, specs, Plans, and branches, which step 4 says when status shows its work.
- Temp file: delete the file from step 2 when the run ends.
- Errors: on exit code 1, 2, or 3, show the stderr word for word and stop. After `queue: commit-failed`, do not retry.
