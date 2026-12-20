---
name: skill-review
description: "Deep Review of one Conversation against a skill's rules in the Home layout: pick it from the skill's Pool or by a statement, review it blind, settle the findings with the Developer, then write and commit the records. Also runs the one-time setup from the hand reviews."
argument-hint: "[<skill> [\"<statement>\"] | setup]"
user-invocable: true
---

# Skill Review

Question rules: follow `.github/user-interaction.md`.
Core paths: when the environment variable WORKFLOW_HOME is set (Home layout), read each Workflow Core path written here as follows: .github/skills/ is $WORKFLOW_HOME/.claude/skills/, .github/agents/ is $WORKFLOW_HOME/.claude/agents/, .github/tools/ is $WORKFLOW_HOME/.workflow-core/tools/, .github/hooks/ is $WORKFLOW_HOME/.workflow-core/hooks/, .github/user-interaction.md is $WORKFLOW_HOME/.workflow-core/user-interaction.md; run every command from the Project Repo root and never from $WORKFLOW_HOME. Without WORKFLOW_HOME (copy layout) read the paths as written.

One run reviews at most one Conversation: one Deep Review, one Recheck, one Observation Review. A setup run reviews none (section 9). The script does all counting, checking, and writing. You pick nothing, rate nothing, and judge nothing in the Deep Review; the `skill-reviewer` agent does that.

## Rules

- Home layout only. Without `WORKFLOW_HOME`, print `skill-review failed: home-layout-required: start the Harness with the Launch Script` and stop.
- Never change the Project Repo.
- Never open a Conversation Log. The commands read the logs; you read only their output and the input folder.
- Keep the pool file, the input folder, the search folder, and the setup folder in a temporary folder outside the Project Repo and the Home Repo.
- No `notice:` line prints during a run. Show every failure line exactly as printed. After a `skill-review failed:` line, stop.
- The Review Record is written only after the Developer answers `approve all`. A run that ends earlier, for any reason, writes nothing, and the Conversation stays in the Pool.

Each command runs as `node "$WORKFLOW_HOME/.workflow-core/tools/skill-review/bin/skill-review.mjs" <command> <arguments>`.

## 1. Pool

1. First check the arguments: `setup` goes to section 9, and a targeted statement (`/skill-review <skill> "<statement>"`) goes to section 8. Neither runs `pool`.
2. With no skill named, run `pool`. It lists each skill that has a Pool. Show the list and ask which skill. Do nothing else before the answer: ask which skill first, then continue with that skill.
3. Run `pool <skill> --out <pool file>` and show the lists as printed.
4. `skill-review: nothing to review` or `skill-review: nothing to review for <skill>` ends the run.

## 2. Pick

1. Ask for one number, `R`, or `none`: show every line `pool` printed in your own message as plain text, unchanged and in order (the `No <Harness> Conversation Log for this Project Repo.` line, then the lists), then end that message with this exact question: `Which Conversation? Answer with a number, R, or none.` Do not call AskUserQuestion or ask_user for the pick. Do not name a default, recommended, or suggested entry.
2. Run `pick <skill> <answer> --pool <pool file>`. It saves the pick in the pool file. On an `Answer with ...` line, show it and wait for a new answer.
3. `skill-review: no Conversation picked; nothing reviewed` ends the run. After `R`, show the printed entry and start the review at once; do not offer another choice.

## 3. Deep Review

1. Run `review-input <skill> <copilot|claude> <Conversation ID> --out <input folder>`, with the Harness and ID that `pick` printed.
2. Dispatch the `skill-reviewer` agent. Its prompt is only the input folder path, absolute, as `review-input` printed it. Give it never the lists, the reason, or the Review Record, and no statement or hint about what to find. The run's `Spend:` line is found through that path.
3. If the reviewer stops before it writes `report.json`, print `skill-review failed: review-failed: <the reason the Harness gave>` and stop.

## 4. Lock and Recheck

1. Run `lock <input folder>`. On `report-invalid`, send that line to the same reviewer, let it fix `report.json`, and run `lock` again. The locked report never changes after this.
2. Run `recheck <input folder>`. On `skill-review: no Cause to recheck`, go to step 5.
3. Continue the same reviewer: ask it to answer `recheck-questions.md` and write `recheck-answers.json`. Never name a model or a reasoning effort to the reviewer.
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
   - Raise `<n>` by 1 after each STE rewrite. Make at most 3 STE rewrites; at `--rewrites 3` the run continues, adds the `notice: ste-check-failed` notice, and proposes a Low Observation. A privacy line always needs a rewrite.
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
4. A follow-up question goes to the same reviewer. It answers on screen, with a quote and its time for each claim about the Conversation. Follow-up answers never change the locked report. Never name a model or a reasoning effort to the reviewer.

## 7. Approve

- Only the answer `approve all` runs `approve <input folder>`. It writes the Executive Summary, the Review Record, and `ledger.md`, marks the Conversation `deep`, and commits only those three files in the Home Repo.
- If the Developer stops the run, do not run it: stopping writes nothing.
- On `review-invalid: review-draft.json: ... rerun observation-review`, run step 5 again and show the Checkpoint again.
- On `commit-failed`, show the lines. The written records stay on disk.
- End with the printed Executive Summary path and commit line.

## 8. Targeted search

A statement says what the Developer remembers about one Conversation. The search finds up to 3 Conversations by meaning.

1. Run `search-input <skill> "<statement>" --out <search folder>`. `skill-review: no Conversation matches the statement` ends the run.
2. Dispatch one `general-purpose` subagent, on a mid-tier model where the Harness lets you choose. Its prompt is only the search folder path, absolute, as `search-input` printed it, and `follow instructions.md`. Give it no other statement or hint. The search spend is found through that path.
3. Run `search-show <search folder> --out <pool file>` and show every line `search-show` printed in your own message as plain text, unchanged and in order. A candidate marked `deep` has no number: it shows `reviewed deep <date> in <path>; it cannot be reviewed again`.
4. On `review-invalid: search-result.json` or `review-invalid: ste candidates`, send that line to the same subagent, let it fix `search-result.json`, and run `search-show` again.
5. When no `skill-review: pool file:` line is printed because every candidate is `deep`, show the candidates and ask no question; the run ends.
6. Show every line `search-show` printed in your own message as plain text, unchanged and in order, then end that message with this exact question: `Which Conversation? Answer with a number or none.` A search list has no `R`. Do not call AskUserQuestion or ask_user for the pick. Do not name a default, recommended, or suggested entry. Run `pick <skill> <answer> --pool <pool file>`. On an `Answer with ...` line, show it and wait for a new answer.
7. `skill-review: no Conversation picked; nothing reviewed` ends the run. Else continue at section 3 with the same pool file, so that `Picked from: search` and the search spend are counted.

## 9. Setup

Setup runs once, in `Personal.Workflow`. It turns the hand reviews into `deep` marks, Observations, and Causes, and removes the flag-review records.

1. Run `setup-input --out <setup folder>`. `skill-review: setup already done` ends the run.
2. Read only docs/research/incubate-session-review.md. Do not read a Conversation Log, the Review Record, the Ledger, or a summary.
3. Write `findings.json` in the setup folder, in this shape:

   ```json
   {
     "reviews": [
       { "label": "S5", "heading": "<heading without # marks>", "conversation": null, "start": "2026-11-24T01:31:00Z", "date": "2026-11-24" }
     ],
     "causes": [
       { "key": "<short key>", "part": "<Part>", "step": "<Step>", "sentence": "<why it happens>", "outcome": "part change", "outcomeReason": null, "fixType": "clarified rule", "fixReason": "<why no cheaper fix type>", "change": null, "dismiss": null, "match": null }
     ],
     "observations": [
       { "review": "S5", "time": null, "behavior": "<what the run did>", "kind": "rule adherence", "outcomes": [{ "impact": "Medium", "outcome": "<bad outcome>", "reason": "<why this Impact>" }], "causes": ["<short key>"], "change": "<one sentence>" }
     ],
     "notProposed": [{ "heading": "<heading>", "summary": "<one sentence>" }]
   }
   ```

   - `reviews`: one entry for each hand review. `label` is unique. `conversation` is a Conversation ID of 8 or more characters, else `null`. `start` is the stated start time, else `null`. `date` is the review date, else `null`.
   - `causes`: `outcome` is `part change`, `Developer note`, or `no action` (with `outcomeReason`). A `part change` Cause that becomes confirmed needs `fixType` (`check or script`, `clarified rule`, `removed rule`, `new prose`) and `fixReason`.
   - Set one `change` (the commit hash) on each Cause whose fix the Signal Tracker lists. Set `dismiss` (`{"reason": "model habit", "name": "<model>"}`, or the reason `Harness limit`) for a confirmed model habit. Never set both.
   - Leave `match` `null`. Set it to a `C<nn>` ID only when the Developer names an existing Cause.
   - `observations`: `review` is a `label`. `kind` is `rule adherence`, `Developer contribution`, `growth without payoff`, or `token cost`. `impact` is `Critical`, `High`, `Medium`, or `Low`. `time` is a full date and time, else `null`. One review names a Cause key at most once.
   - Each observation has `change`: one sentence, at most 20 words, that says what the Developer could consider changing. Never copy Conversation text.
   - A finding about the Developer is an Observation only when a workflow Cause exists; that Cause has outcome `Developer note`. Else put it in `notProposed`.
   - Write in Simplified Technical English: at most 25 words a sentence, and at most 20 words in an outcome `reason`. Never copy Conversation text.
4. Run `setup-draft <setup folder>`. On a `review-invalid` line, fix what it names in `findings.json` and run it again.
5. This is one Checkpoint under `.github/user-interaction.md`: show every printed item at once (notices, `deep` marks, unmatched reviews, not proposed entries, Observations, Causes, removals, and pending Handoffs) and ask one question.
6. Apply each Developer change by editing `findings.json`, run `setup-draft` again, and show the new result.
7. Only the answer `approve all` runs `setup-approve <setup folder>`. It writes the Review Record and `ledger.md` and commits only those two files in the Home Repo. A run that stops before it writes nothing.
8. On `review-invalid: setup-draft.json`, run `setup-draft` again and show the Checkpoint again. On `commit-failed`, show the lines; the written records stay on disk.

## Failures

| Line | Meaning |
|---|---|
| `skill-review failed: home-layout-required: start the Harness with the Launch Script` | No Home Repo is attached. |
| `skill-review failed: unknown-skill: <skill>` | Show the known skill names printed after it. |
| `skill-review failed: records-unreadable: <file>` | The Review Record does not match its layout. |
| `skill-review failed: log-missing: <Harness> <ID>` | The Conversation Log is gone or unreadable. |
| `skill-review failed: review-failed: <reason>` | The reviewer stopped before its report was complete. |
| `skill-review failed: commit-failed: <detail>` | The Home Repo commit was rejected. |
| `skill-review failed: empty-statement` | The search statement holds no text. |
| `skill-review failed: search-missing: <detail>` | The search folder or a candidate in it is gone. |
| `skill-review failed: not-personal-workflow: run setup in Personal.Workflow` | Setup ran in another repository. |
| `skill-review failed: hand-reviews-missing: <file>` | The hand-review document is not there. |
| `skill-review failed: input-missing: <file>` | A file that a command needs is not there. |
| `skill-review failed: out-not-empty: <folder>` | The folder holds files the command did not make. |
