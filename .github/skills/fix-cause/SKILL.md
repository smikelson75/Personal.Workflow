---
name: fix-cause
description: "Fix confirmed part-change Causes in Personal.Workflow, or undo the fix of one Cause."
argument-hint: "[undo C<nn>]"
user-invocable: true
---

# Fix Cause

Question rules: follow `.github/user-interaction.md`.
Core paths: when the environment variable WORKFLOW_HOME is set (Home layout), read each Workflow Core path written here as follows: .github/skills/ is $WORKFLOW_HOME/.claude/skills/, .github/agents/ is $WORKFLOW_HOME/.claude/agents/, .github/tools/ is $WORKFLOW_HOME/.workflow-core/tools/, .github/hooks/ is $WORKFLOW_HOME/.workflow-core/hooks/, .github/user-interaction.md is $WORKFLOW_HOME/.workflow-core/user-interaction.md; run every command from the Project Repo root and never from $WORKFLOW_HOME. Without WORKFLOW_HOME (copy layout) read the paths as written.

Fix the confirmed `part change` Causes in `Personal.Workflow` under the Home layout, or undo the fix of one Cause with `undo C<nn>`.

Run every command as:
```sh
node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" <command>
```

## STE Limits

Write every statement shown to the Developer in STE: at most 25 words per sentence, and at most 6 sentences per paragraph.
Rewrite a failing statement at most 3 times, then show the `STE check failed` line.

## Failures

On any `fix-cause failed:` line, show the output and stop. Do not ask the Developer anything.

## Apply Mode (`/fix-cause`)

1. Run `fix-list` to list the offered Causes:
   ```sh
   node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" fix-list
   ```
   If it prints `fix-cause: nothing to fix`, show that output and stop.
2. For each Cause the Developer chooses, write a plan file in a new temporary folder outside both repos. The plan file holds:
   ```json
   {"picks":[{"cause","files","change","confidence","other","canGoWrong":[{"behavior","impact","outcome"}],"canGoRight","type","subject"}]}
   ```
   - `cause` is the Cause ID (`C<nn>`), `files` lists the paths to edit in the Part, and `change` is one sentence.
   - `confidence` is the whole percent that the named Step causes the Observations.
   - `other` names at least one other source: model habit, Harness limit, the Developer's input, or another Part.
   - A question gap pick has no `confidence` or `other`.
3. Run `fix-plan` on the plan file. It prints the Checkpoint lines of each valid pick:
   ```sh
   node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" fix-plan <plan file>
   ```
   If `fix-plan` exits non-zero, correct the plan file and run `fix-plan` again.
4. Before any file changes, run one Checkpoint (following `.github/user-interaction.md`):

## Checkpoint

Show, per pick and in STE:
- the part
- a summary of the change
- the Cause (`C<nn>`) it should fix

Ask one question: approve all picks, or name the picks to reject.

No file changes before the Developer approves the picks at this Checkpoint.
Remove each rejected pick from the plan file. A rejected pick is not committed and stays confirmed.

## Commit Approved Picks

1. For each approved pick, in list order, edit only the `files` of that pick in the plan file.
2. Run `fix-commit` for that pick:
   ```sh
   node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" fix-commit <plan file> <C<nn>>
   ```
   If it prints `check-failed:`, the pick stays confirmed. Continue with the next pick.
   When it prints `fix-cause: fixed`, record the Cause ID and commit SHA.
3. After the last pick, if at least one pick printed `fix-cause: fixed`, run `fix-finish` once with only those committed Cause IDs:
   ```sh
   node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" fix-finish <C<nn>> ...
   ```
   Show the full output of `fix-finish`. If no pick was committed, do not run `fix-finish`.

## Undo Mode (`/fix-cause undo C<nn>`)

1. Run `fix-undo-check` to validate pre-flight and find the commit to revert:
   ```sh
   node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" fix-undo-check <C<nn>>
   ```
   If it prints a `fix-cause failed:` line, including `shared-commit`, show that output and stop. Ask for no approval.
2. Otherwise, state in STE: the Part, the commit it will revert, and the Cause (`C<nn>`).
   Wait for the Developer's approval. If the Developer declines, change nothing and stop.
3. On approval, run `fix-undo`:
   ```sh
   node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" fix-undo <C<nn>>
   ```
   If `fix-undo` prints a `fix-cause failed:` line, show that output and stop.
