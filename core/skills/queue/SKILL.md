---
name: queue
description: "Show the active Feature, its live stages, and the next command from the feature queue."
user-invocable: true
---

# Queue

Question rules: follow `.github/user-interaction.md`.
Core paths: when the environment variable WORKFLOW_HOME is set (Home layout), read each Workflow Core path written here as follows: .github/skills/ is $WORKFLOW_HOME/.claude/skills/, .github/agents/ is $WORKFLOW_HOME/.claude/agents/, .github/tools/ is $WORKFLOW_HOME/.workflow-core/tools/, .github/hooks/ is $WORKFLOW_HOME/.workflow-core/hooks/, .github/user-interaction.md is $WORKFLOW_HOME/.workflow-core/user-interaction.md; run every command from the Project Repo root and never from $WORKFLOW_HOME. Without WORKFLOW_HOME (copy layout) read the paths as written.

## Status

Run this command from the Project Repo root:

```text
node .github/skills/queue/scripts/queue.mjs status
```

Show the stdout of the command word for word in one code block. Add nothing and ask nothing. End the turn.

On exit code 1, 2, or 3, show the stderr word for word and end the turn.

Never run the command that the `Next:` line names.

With text after `/queue`, run status the same way, then add one line: `Adding work with /queue <text> is not available yet.`
