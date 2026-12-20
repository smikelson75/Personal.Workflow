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

`missing-test-folder` names each expected test folder that does not exist or holds no suite.

## Apply Mode (`/fix-cause`)

1. Run `fix-list` to list the offered Causes:
   ```sh
   node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" fix-list
   ```
   If it prints `fix-cause: nothing to fix`, show that output and stop.
2. Show the full output of `fix-list`. Ask the Developer which Causes to fix: name the Cause IDs (`C<nn>`), or say all. Only the picked Causes go into the plan file. End the turn.
3. For each picked Cause, write a plan file in a new temporary folder outside both repos. The plan file holds:
   ```json
   {"picks":[{"cause","files","change","confidence","other","canGoWrong":[{"behavior","impact","outcome"}],"canGoRight","type","subject"}]}
   ```
   - `cause` is the Cause ID (`C<nn>`), and `change` is one sentence.
   - `files` lists the source files to edit: under `core/` for a Workflow Core Part, under `language-addons/` for a Language Add-on.
   - Never plan or edit a path under `.github/`, `.claude/`, or `.codex/`, or a file in the Home Repo.
   - A `.github/` path in a Part's text is a runtime path; its source is the same path under `core/`.
   - `confidence` is the whole percent that the named Step causes the Observations.
   - `other` names at least one other source: model habit, Harness limit, the Developer's input, or another Part.
   - A question gap pick has no `confidence` or `other`.
4. Run `fix-plan` on the plan file. It prints the Checkpoint lines of each valid pick:
   ```sh
   node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" fix-plan <plan file>
   ```
   If `fix-plan` exits non-zero, correct the plan file and run `fix-plan` again.
5. Before any file changes, run one Checkpoint, as set out in the Checkpoint section below.

## Checkpoint

Show the fix-plan output of each pick word for word and unchanged. Each block has these lines: `Part:`, `Change:`, `Cause:`, `Confidence:`, `Correlation:`, `Track record:`, `Can go wrong:`, and `Can go right:`.

Follow the Checkpoint rules in `.github/user-interaction.md`. Ask one question: approve all, or name items.

Approve all: every pick is approved, and the run continues with no further question. Name items: unnamed picks are approved. Each named pick is discussed one at a time, in the order named, and ends approved, changed and approved, or rejected. A changed pick updates the plan file and runs `fix-plan` again.

No file changes before the Developer approves the picks at this Checkpoint.
Remove each rejected pick from the plan file. A rejected pick is not committed and stays confirmed.

## Commit Approved Picks

1. For each approved pick, in list order, edit only the `files` of that pick in the plan file.
2. Run `fix-commit` for that pick:
   ```sh
   node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" fix-commit <plan file> <C<nn>>
   ```
   If it prints `check-failed:`, the pick stays confirmed. Continue with the next pick, unless the rule after this list applies.
   When it prints `fix-cause: fixed`, record the Cause ID and commit SHA.
3. After the last pick, if at least one pick printed `fix-cause: fixed`, run `fix-finish` once with only those committed Cause IDs:
   ```sh
   node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" fix-finish <C<nn>> ...
   ```
   Show the full output of `fix-finish`. If no pick was committed, do not run `fix-finish`.

If `fix-commit` prints `check-failed:` with `unplanned change:`, show the paths listed after it. Ask the Developer to move or restore those paths. End the turn. Delete nothing. Run the next `fix-commit` or `fix-finish` only after the paths are gone.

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
