---
name: skill-review
description: "Deep Review of one Conversation against a skill's rules in the Home layout: pick it from the skill's Pool, review it blind, settle the findings with the Developer, then write and commit the records."
argument-hint: "[<skill>]"
user-invocable: true
---

# Skill Review

Question rules: follow `.github/user-interaction.md`.
Core paths: when the environment variable WORKFLOW_HOME is set (Home layout), read each Workflow Core path written here as follows: .github/skills/ is $WORKFLOW_HOME/.claude/skills/, .github/agents/ is $WORKFLOW_HOME/.claude/agents/, .github/tools/ is $WORKFLOW_HOME/.workflow-core/tools/, .github/hooks/ is $WORKFLOW_HOME/.workflow-core/hooks/, .github/user-interaction.md is $WORKFLOW_HOME/.workflow-core/user-interaction.md; run every command from the Project Repo root and never from $WORKFLOW_HOME. Without WORKFLOW_HOME (copy layout) read the paths as written.

One run reviews at most one Conversation: one Deep Review, one Recheck, one Observation Review. The script does all counting, checking, and writing. You pick nothing, rate nothing, and judge nothing in the Deep Review; the `skill-reviewer` agent does that.

## Rules

- Home layout only. Without `WORKFLOW_HOME`, print `skill-review failed: home-layout-required: start the Harness with the Launch Script` and stop.
- Never change the Project Repo.
- Never open a Conversation Log. The commands read the logs; you read only their output and the input folder.
- Keep the pool file and the input folder in a temporary folder outside the Project Repo and the Home Repo.
- Show every `notice:` line and every failure line exactly as printed. After a `skill-review failed:` line, stop.
- The Review Record is written only after the Developer answers `approve all`. A run that ends earlier, for any reason, writes nothing, and the Conversation stays in the Pool.

Each command runs as `node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" <command> <arguments>`.

## 1. Pool

1. With no skill named, run `pool`. It lists each skill that has a Pool. Show the list and ask which skill. Do nothing else before the answer: ask which skill first, then continue with that skill.
2. Run `pool <skill> --out <pool file>` and show the lists as printed.
3. `skill-review: nothing to review` or `skill-review: nothing to review for <skill>` ends the run. A targeted statement (`/skill-review <skill> "<statement>"`) is not built yet: say so and stop.

## 2. Pick

1. Ask for one number, `R`, or `none`.
2. Run `pick <skill> <answer> --pool <pool file>`. It saves the pick in the pool file.
3. `skill-review: no Conversation picked; nothing reviewed` ends the run. After `R`, show the printed entry and start the review at once; do not offer another choice.

## 3. Deep Review

1. Run `review-input <skill> <copilot|claude> <Conversation ID> --out <input folder>`, with the Harness and ID that `pick` printed.
2. Dispatch the `skill-reviewer` agent. Its prompt is only the input folder path, absolute, as `review-input` printed it. Give it never the lists, the reason, or the Review Record, and no statement or hint about what to find. The run's `Spend:` line is found through that path.
3. If the reviewer stops before it writes `report.json`, print `skill-review failed: review-failed: <the reason the Harness gave>` and stop.

## 4. Lock and Recheck

1. Run `lock <input folder>`. On `report-invalid`, send that line to the same reviewer, let it fix `report.json`, and run `lock` again. The locked report never changes after this.
2. Run `recheck <input folder>`. On `skill-review: no Cause to recheck`, go to step 5.
3. Continue the same reviewer: ask it to answer `recheck-questions.md` and write `recheck-answers.json`.
4. Run `recheck-lock <input folder>`. Handle `report-invalid` as in point 1.

## 5. Match and draft

Only now read the Review Record, `$WORKFLOW_HOME/skill-review/review-record.json`, and `locked-report.json`.

1. Write `matches.json` in the input folder. Every Cause of every `W<n>` needs a key:

   ```json
   {
     "causes": {
       "W1.1": { "match": "C04" },
       "W2.1": { "match": "new", "outcome": "part change", "fixType": "clarified rule", "fixReason": "No check can read intent." }
     },
     "gaps": {}
   }
   ```

   - `match` is an existing `C<nn>` with the same Part and Step and the same reason, or `new`. Use `new:<key>` when several traces share one new Cause.
   - A new Cause needs `outcome`: `part change`, `Developer note`, or `no action` (with `outcomeReason`).
   - A `part change` Cause that becomes confirmed needs `fixType` (`check or script`, `clarified rule`, `removed rule`, `new prose`) and a `fixReason` that says why the cheaper types do not apply.
   - A question gap needs `gaps["<Area>"]` with `fixType` and `fixReason`. A Cause that only the Recheck reports may have an entry under its `C<nn>` ID.
   - Write in Simplified Technical English: at most 25 words a sentence. Never copy Conversation text.
2. Run `observation-review <input folder> --pool <pool file> --rewrites <n>`, with `<n>` 0 at first.
3. On a `review-invalid` line, fix what it names and run the command again:
   - `privacy <ID> <field>` or `ste <where>`: put the new text in `rewrites.json` as `{"rewrites": [{"from": "<exact old text>", "to": "<new text>"}]}`. For `ste changes <label> reason`, you can also shorten the reason in `changes.json`.
   - Raise `<n>` by 1 after each STE rewrite. Make at most 3 STE rewrites; at `--rewrites 3` the run continues, adds the STE notice, and proposes a Low Observation. A privacy line always needs a rewrite.
   - Any other line names the entry in `matches.json` or `changes.json` to correct.
   - Never rewrite the locked report.

## 6. Observation Review

This is a Checkpoint under `.github/user-interaction.md`: show every item at once and ask one question.

1. Show `summary-draft.md`, each Recheck answer and what it does to its Cause, and each proposed Observation as `observation-review` printed it: its outcomes with Impact and reason, its traced Causes and matches, its side, Miss Label, kind, or Area, and each state change.
2. The Developer can name items, and for each: change an Impact, change or add or remove a Cause or its match, change the side or Area, dismiss a Cause as `model habit` or `Harness limit` with its name, reject the Observation, or set a Recheck answer to `seen` or `no`.
3. Record each change in `changes.json`, then run step 5 again and show the new state changes:

   ```json
   {
     "observations": {
       "W1": { "outcomes": { "1": "Critical" }, "reason": "<the Developer's reason>" },
       "W2": { "reject": true },
       "W3": { "causes": [{ "match": "new", "part": "<Part>", "step": "<Step>", "sentence": "<sentence>", "outcome": "Developer note", "dismiss": { "reason": "model habit", "name": "<model>" } }] }
     },
     "recheck": { "C10": { "answer": "no", "reason": "<reason>" } }
   }
   ```

   `kind`, `missLabel`, `efficiency`, `side`, and `area` go on an Observation entry in the same way.
4. A follow-up question goes to the same reviewer. It answers on screen, with a quote and its time for each claim about the Conversation. Follow-up answers never change the locked report.

## 7. Approve

- Only the answer `approve all` runs `approve <input folder>`. It writes the Executive Summary, the Review Record, and `ledger.md`, marks the Conversation `deep`, and commits only those three files in the Home Repo.
- If the Developer stops the run, do not run it: stopping writes nothing.
- On `review-invalid: review-draft.json: ... rerun observation-review`, run step 5 again and show the Checkpoint again.
- On `commit-failed`, show the lines. The written records stay on disk.
- End with the printed Executive Summary path and commit line.

## Failures

| Line | Meaning |
|---|---|
| `skill-review failed: home-layout-required: start the Harness with the Launch Script` | No Home Repo is attached. |
| `skill-review failed: unknown-skill: <skill>` | Show the known skill names printed after it. |
| `skill-review failed: records-unreadable: <file>` | The Review Record does not match its layout. |
| `skill-review failed: log-missing: <Harness> <ID>` | The Conversation Log is gone or unreadable. |
| `skill-review failed: review-failed: <reason>` | The reviewer stopped before its report was complete. |
| `skill-review failed: commit-failed: <detail>` | The Home Repo commit was rejected. |
