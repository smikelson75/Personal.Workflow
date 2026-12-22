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
2. Changes: work out the changes that the text asks for, from a graduated `Incubation`, a Session in flight, or the text itself. Write them as one JSON array of `add-feature`, `amend-feature`, `move-feature`, `drop`, `add-relief`, and `amend-relief` objects to a new file in the OS temp folder. Each object takes these fields: `add-feature` takes `name`, `products`, `source` or `focus`, and an optional `position`; `amend-feature` takes `name` and one or more of `products`, `source`, and `focus`; `move-feature` takes `name` and `position`; `drop` takes `name`; `add-relief` takes `name`, `product`, `route` (`defect` for built behavior that breaks the spec, else `change`), and `focus`; `amend-relief` takes `name` and one or more of `route`, `focus`, and `phases`. Use the `Product` names that step 3 confirms. For each `add-feature` and each `add-relief`, run `node .github/skills/queue/scripts/ending.mjs` once from the Project Repo root, and set `name` to `<words>-<ending>`, where `<words>` is lowercase kebab-case and `<ending>` is the printed line, for example `fix-total-k3f9a`.
3. Products: match the request's touchpoints (files, commands, skills, formats, and terms) against `## Product Interfaces` in `.workflow/specs/*.md`, and search `.workflow/specs/*.md` for the same touchpoints. Open only the matching sections. Name the matched touchpoint for each `Product`. With no match, say so, and ask in step 5 which `Product` the change touches, or whether it is new.
4. Preview: run `cat <file> | node .github/skills/queue/scripts/queue.mjs preview` from the Project Repo root, where `<file>` is the file from step 2. Show its stdout word for word in one code block. Then list each change in plain words. Mark each `Product` with no spec as `new Product`. Show each `Mismatch:` line that preview prints.
5. Question: ask one question, with the choices `approve`, `change`, `cancel`. `change` returns to step 2 with the correction from the Developer. `approve` runs `cat <file> | node .github/skills/queue/scripts/queue.mjs apply` from the Project Repo root on the same file, and shows its stdout. `cancel`, or no Developer to answer, writes nothing.

- Writes: only `apply` writes `.workflow/feature-queue.json`, and only after `approve` of the same changes.
- Never writes: a Session, a spec, or a Plan. Never run a delivery skill or the `Next:` command.
- Spec reads: 0 whole Behavior Specs. Read only the sections that step 3 matches.
- Drop: a drop removes only the Entry and keeps its Sessions, specs, Plans, and branches, which step 4 says when status shows its work.
- Temp file: delete the file from step 2 when the run ends.
- Ending: only `ending.mjs` makes an ending, never make one up. Every new Entry gets its own, also when the Developer or an `Incubation` gives the words. After `change`, an Entry that stays in the proposal keeps its ending, also when its words change; only an Entry that is new in the proposal gets another run.
- Ending failure: when `ending.mjs` exits with a code other than 0, show its output word for word and stop before step 4; ask nothing, do not retry, and propose no name without an ending.
- Existing Entry: `amend-feature`, `move-feature`, `drop`, and `amend-relief` take the full name that status shows, never a new ending; the Developer can leave the ending out of the text. Text that equals a full name always means that Entry. Otherwise an Entry fits when its name is the text's words, one hyphen, and a 5-character ending. When one Entry fits, use its full name. When more than one fits, ask which one is meant before step 4, and write nothing until the Developer answers. This question is extra to the one question of step 5, and the text of step 5 stays as it is.
- Errors: on exit code 1, 2, or 3, show the stderr word for word and stop. After `queue: commit-failed`, do not retry.
- Urgent need: when the text describes harm that happens now, propose a `Relief` when one minimal `Phase` on one `Product` stops it, and put the broader work that remains in a queued `Feature` in the same proposal; otherwise propose a `Feature`. Give the reason in one line. The Developer decides.
- Relief changes: when the work does not fit in one `Phase`, raise `phases` by 1 per approval with `amend-relief`, or queue the rest as a `Feature`; when `/work-planner` sent a `defect` to `/brain-storm`, change its `route` to `change`.
- Pending Relief: a `Relief` added on an open `Working Branch` waits for that branch's `Branch Landing`; say so with the preview.
