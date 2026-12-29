# Behavior Spec - Skill Review

## Sources
- Sessions: `context-2026-12-28-2140.md` (R219), `context-2026-12-19-2005.md` (R181, R182), `context-2026-12-08-1611.md` (R144), `context-2026-12-01-0907.md` (amends `context-2026-11-30-2123.md`), `context-2026-11-30-2123.md` (amends `context-2026-11-28-2052.md`), `context-2026-11-28-2052.md` (amends `context-2026-11-28-1748.md`, which amends `context-2026-11-26-1519.md`)
- Background: `.workflow/incubations/skill-review-depth.md`, `.workflow/incubations/session-review.md`, `.workflow/incubations/skill-review-log-record-drift.md` (all graduated)
- Language: `.workflow/language.md`
- Companion specs: [home-repo-workflow-spec.md](home-repo-workflow-spec.md) (Home layout, Update Script, workflow version, the `core/` source folder of R179), [workflow-check-spec.md](workflow-check-spec.md), [workflow-core-spec.md](workflow-core-spec.md)

## Target Outcome
- once v1 is done, the Developer runs `/skill-review <skill>` in any Home-layout Project Repo, picks one Conversation from two short readable lists, a random option, or a targeted search, and a fresh reviewer reads that whole Conversation against the skill's rules at its version, whether that version is from before or after the move to `core/`. The reviewer records each behavior that likely leads to a bad outcome as an `Observation`, rates each bad outcome with an `Impact`, and traces it to one or more `Cause` records. After a bundled Recheck and the Observation Review, the run writes a new dated STE Executive Summary, updates the Review Record and its readable view, and marks the Conversation `deep`. A `Cause` is confirmed at its first Critical `Observation` or at 2 `Observation` records. In `Personal.Workflow`, `/fix-cause` offers the confirmed `Cause` records highest `Impact` first, each with a confidence score and tradeoffs, applies the ones the Developer picks, one commit each, installs them, and can undo one. Later Deep Reviews report each fixed `Cause` as improved or unchanged through their Recheck. Each pick list and Executive Summary shows the Model Settings the Conversation ran on, so the Developer can weigh each `Observation` against them; the reviewer never sees them. The reviewer also sees the Developer's form answers and interrupts, compactions, and Copilot CLI mode changes. No notice prints during a run: notices and one table of unknown Record Types, with a new flag, end the Executive Summary.

## Terms Used Here
- **Home layout**: the run's Harness has `WORKFLOW_HOME` set (started by the Launch Script); otherwise the run is in the copy layout.
- **Part**: one workflow part that the Update Script installs: a skill, agent, hook, tool, instruction file, or Language Add-on.
- **Step**: one named or numbered step, section, or rule inside a Part, as its text names it at the version read (such as `incubate` "Exit check").
- **Skill use**: the span of one Conversation from one skill's start to the next skill's start or the Conversation's end. Agents, hooks, and tools used inside the span belong to it.
- **Position**: a record's line number in its Conversation Log.
- **Proposed Observation**: an `Observation` from a Deep Review, a Recheck answer, or the R78 setup, before the Observation Review records it. In one run it is labeled `W<n>`; it gets an `O<nn>` ID only when recorded.
- **Chance to recur**: one approved Deep Review of a Conversation that used a changed `Cause`'s Part and started after the change was installed (R59).
- **Install record**: one pair of workflow version (7 lowercase hex, per home-repo-workflow R36) and the `Personal.Workflow` source commit (7 lowercase hex) it was installed from, with the install time.
- **AIU**: one Copilot AI credit, as a Copilot CLI Conversation Log reports it (`totalNanoAiu` / 1e9).
- **Extra spend**: the AIU a bad outcome cost beyond what the work needed: wasted calls, repeated reads, rework, and the subagents they started.
- **Idle gap**: a gap of more than 15 minutes between two consecutive records of one Conversation Log.
- **The move**: the change that puts the Workflow Core source in `core/` of `Personal.Workflow` (home-repo-workflow R179). Before it, the source was in `.github/`.
- **Logged skill text**: the reviewed skill's text as the Conversation Log holds it at the skill's first use in that Conversation, with the time of that record.
- **Running Conversation**: the Conversation that runs `/skill-review`, and any Conversation whose last record is less than 15 minutes old when the run starts.
- **Quote**: text copied from a Conversation Log, at most 25 words, cut with `...` when longer, always shown with its time (`HH:mm:ss`).
- **Records**: the Executive Summary files, the Review Record, the Review Record view (`ledger.md`), and the seen-types file (R109) in the Home Repo.
- **Developer line**: a line of the reviewer's input that holds the Developer's own words: a typed Developer message, or a form answer (R110). Only Developer lines are quoted as the Developer's words and checked for a correction.
- **Correction signal**: what makes R74 Triage give a Conversation its reason that the Developer corrected the agent. A Developer line that starts as a correction (such as `No`, `Stop`, `Wrong`) sets it, as a typed message does; a Developer interrupt sets it at once (R111).
- **Active mode**: the Copilot CLI mode in effect at a record: the new mode of the last `session.mode_changed` record before it in the Conversation Log; before the first one, that record's old mode; with no such record, `interactive`.
- **Agent**: `main` for the reviewed Conversation's main session; a subagent by the agent name its Conversation Log records (such as `junior-engineer`), else `subagent`.
- **Shown Model Setting**: `<model>/<effort>`. `<model>` is the model ID the Conversation Log records, in lowercase, with a leading `claude-` and a trailing date (`-YYYY-MM-DD` or `-YYYYMMDD`) removed, and each `-` between two digits changed to `.`. `<effort>` is the recorded reasoning effort as written (such as `low`, `medium`, `high`, `xhigh`, `max`, or `none`). A missing model or effort shows `unknown`. A record with no model of its own (Claude Code `<synthetic>`) gives no Model Setting. A change of effort alone is a new Model Setting.
- **In order of first use**: each distinct Model Setting once, in the order it first ran; a Model Setting used again later is not shown again.

## Requirements

### R52 - One Deep Review per run
- Rules:
  - `/skill-review <skill>`, run in the Home layout, shows that skill's Pool (R74). The Developer picks one Conversation; the run then does one Deep Review (R75), one Recheck (R76), and one Observation Review (R77), in that order. A run never reviews more than one Conversation.
  - `/skill-review <skill> "<statement>"` replaces the Pool lists with a targeted search (R79); the rest of the run is the same.
  - `/skill-review` with no skill named lists every skill with a non-empty Pool, in alphabetical order, as `<skill> (<n> in Pool)`, and asks which one. No Deep Review starts before the Developer answers. The answer continues the run as `/skill-review <skill>`.
  - The Pool holds only Conversations whose working folder is the Project Repo root or a folder inside it. Conversations in other folders are never read.
  - `<skill>` must name a Workflow Core skill or an installed Language Add-on skill.
  - The run writes and commits the records only after the Developer approves at the Observation Review. A run that stops earlier, for any reason, writes nothing, and the Conversation stays in the Pool.
- Outcomes without a Deep Review (nothing written, nothing committed):
  - no skill has a non-empty Pool -> `skill-review: nothing to review`.
  - the named skill's Pool is empty -> `skill-review: nothing to review for <skill>`.
  - the Developer picks no Conversation -> `skill-review: no Conversation picked; nothing reviewed`.
- Failure: one line `skill-review failed: <category>: <detail>`; the Project Repo and the records are unchanged, and the next run starts normally.
  - `home-layout-required` - see R67.
  - `unknown-skill` - `<skill>` names no known skill; the line is followed by the list of known skill names.
  - `empty-statement` - the statement is empty or only spaces.
  - `records-unreadable` - the Review Record exists but does not match its layout; names the file.
  - `log-missing` - the picked Conversation's Conversation Log is gone or cannot be read; names the Harness and Conversation ID.
  - `review-failed` - the reviewer stopped before its report was complete; names the reason the Harness gave.
  - `commit-failed` - the Home Repo commit was rejected; the written records stay on disk, are named, and a later run continues from them.
- Examples:
  - Given `/skill-review incubate` and the Developer picks tokens entry 2, when the run ends, then exactly one Conversation is marked `deep` and one Executive Summary is written.
  - Given `/skill-review` with no skill named and Pools for `brain-storm` (4) and `incubate` (11), when it runs, then it prints `brain-storm (4 in Pool)` and `incubate (11 in Pool)`, asks which one, and no reviewer has started.
  - Given a Copilot CLI Conversation in `C:\Projects\Scheduler` that used `pull-work`, when `/skill-review pull-work` runs in `C:\Projects\Personal.Workflow`, then that Conversation is in no list.
  - Given `/skill-review pul-work`, when it runs, then it prints `skill-review failed: unknown-skill: pul-work` and the records are unchanged. (failure)
  - Given the Developer answers the pick question with `none`, when the run ends, then it prints `skill-review: no Conversation picked; nothing reviewed` and the Home Repo has no new commit. (failure)

### R54 - Depth marks and the Pool
- Rules:
  - The Review Record holds, per Conversation and per skill, at most one Depth mark: `deep`. A Conversation with no mark for a skill is unreviewed for it and is in that skill's Pool.
  - A Deep Review approved at the Observation Review marks its Conversation `deep` for the reviewed skill. The R78 setup marks the hand-reviewed Conversations `deep`.
  - A `deep` mark is for one skill: a Conversation `deep` for `pull-work` stays in the Pool of `conventional-commit`.
  - A `deep` mark covers the whole Conversation, including records added after the Deep Review. A resumed `deep` Conversation never enters that skill's Pool again.
  - No list, random pick, or targeted search offers a `deep` Conversation for review (R74, R80).
- Examples:
  - Given S5 (`1e67d797`) with no `deep` mark for `incubate` (before the R78 setup), when `/skill-review incubate` runs, then S5 is in the Pool and can be picked at random.
  - Given a Conversation marked `deep` for `incubate` on 2026-11-29 and resumed on 2026-12-02 with 40 new records, when `/skill-review incubate` runs, then that Conversation is in no list and the random option never picks it.
  - Given a Conversation that used `pull-work` and `conventional-commit`, marked `deep` only for `pull-work`, when `/skill-review conventional-commit` runs, then it is in that Pool.

### R55 - Handoff review inside the Deep Review
- Rules:
  - Handoffs are reviewed between these writing and using skills:

    | Writing skill | Artifact | Using skill |
    |---|---|---|
    | `incubate` | incubation with `Status: graduated` | `brain-storm` |
    | `brain-storm` | `Status: final` Session | `behavior-spec` |
    | `behavior-spec` | Behavior Spec | `work-planner` |
    | `work-planner` | Plan and Phase files | `pull-work` |

  - The writing end is the skill use that wrote or committed the artifact. The using end is a use of the using skill, in either Harness, that read that artifact. An artifact written without a skill use has no Handoff.
  - A Deep Review of a using-skill Conversation reviews every Handoff whose using end is that Conversation. The reviewer receives each such artifact as it was at the last commit before the Conversation started; a later artifact version is not given.
  - A Handoff is pending until a Deep Review of its using Conversation is approved; it has no time limit. A Deep Review of an `incubate` Conversation reviews no Handoff, because `incubate` has no incoming artifact.
  - An effectiveness `Observation` from a Handoff carries a Miss Label: capture miss and decomposition miss trace it to a `Cause` in the writing skill; translation miss traces it to a `Cause` in the using skill; a requirements miss has no `Cause` and follows R83.
  - An efficiency `Observation` from a Handoff carries a kind: `restated or re-verified` (the using skill repeated or re-checked what the artifact already settled) traces it to the using skill; `section never used` (an artifact section no later step read or used) traces it to the writing skill.
  - When the evidence cannot set a side, the `Observation` is traced to one `Cause` in each skill, and both `Cause` records count it.
  - The Review Record changes part of the Executive Summary names each Handoff the run reviewed. The Review Record view lists each pending Handoff with its artifact and age in days.
- Examples:
  - Given a `behavior-spec` Conversation that read a Session holding R7 and wrote a Behavior Spec with no R7 section, when its Deep Review runs, then What went wrong holds a translation miss traced to a `Cause` in `behavior-spec`.
  - Given the Session was edited after the `behavior-spec` Conversation started, when its Deep Review runs, then the reviewer receives the Session as committed before that start.
  - Given a pending Handoff whose using Conversation is in the Pool but not picked, when the run ends, then the Handoff is still pending and its age grows.

### R56 - The known agent-model-pin miss is found unaided
- Rules:
  - The Conversation holding the miss is the `brain-storm` Conversation that wrote `context-2026-11-25-1955.md`.
  - Its Deep Review, given no hint about the miss, proposes one `Observation`: decomposition miss, traced to a `Cause` in `brain-storm` or `incubate`. Its STE description states that the outcome "switch Harnesses seamlessly" was narrowed to R43.
- Examples:
  - Given `/skill-review brain-storm` and the Developer picks the Conversation that wrote `context-2026-11-25-1955.md`, when the Executive Summary is written, then What went wrong lists that `Observation` with `decomposition miss` and a `Cause` in `brain-storm` or `incubate`.

### R57 - Health judgement and the Fix Filter
- Rules:
  - Each skill use is judged on four kinds: `rule adherence`, `Developer contribution`, `growth without payoff`, `token cost`. Each health `Observation` carries one kind.
  - Each `Cause` has one outcome: `part change`, `Developer note`, or `no action` (reason recorded).
  - Each `part change` `Cause` states the Fix Filter answer before it is confirmed: `Fix type: check or script`, `clarified rule`, `removed rule`, or `new prose`, and one STE sentence that says why the cheaper types do not apply.
- Examples:
  - Given a confirmed `part change` `Cause`, when the Review Record view is written, then its entry shows a `Fix type:` line and a reason sentence.
  - Given a skill use where the Developer only picked default options for 12 questions, when it is judged, then the run can propose a `Developer contribution` `Observation` traced to a `Cause` with outcome `Developer note`.

### R58 - Cause lifecycle
- Rules:
  - `Cause` states: watching -> confirmed -> changed -> improved | unchanged; watching | confirmed -> dismissed. unchanged returns to confirmed at once (see below).
  - An `Observation` is counted only after the Developer approves it at an Observation Review. It counts toward every `Cause` it is traced to. Counts add across Conversations and runs.
  - One Deep Review adds at most 1 `Observation` to one `Cause`, even when its blind report and its Recheck both show it. When both show it, the run proposes one `Observation` with the higher `Impact` of the two and the blind report's `Change to consider:` sentence.
  - A new `Cause` starts watching with its first `Observation`.
  - Confirmation: a `Cause` becomes confirmed at its first `Observation` with a Critical `Impact`, or at 2 `Observation` records of any `Impact`. Otherwise it stays watching.
  - A Recheck answer `partial` (the behavior shows in part) proposes an `Observation` like `seen`. The Developer can turn any Recheck answer into `no` at the Observation Review.
  - Dismissed has three reasons, recorded with the `Cause`:
    - `model habit` or `Harness limit`: the model or Harness is named. Later `Observation` records add to the count and do not change the state.
    - `not recurring`: a watching `Cause` whose last 3 Recheck answers were `no`. A later approved `Observation` traced to it returns it to watching, with the earlier count kept; it is then confirmed when the confirmation rule holds.
  - changed -> improved after 2 chances to recur with answer `no`. changed -> unchanged at the first approved `Observation` in a chance to recur; the Executive Summary reports it as unchanged, and its state then returns to confirmed.
  - An `Observation` in a Conversation that started before the change was installed adds to the count but is not a chance to recur and does not make the `Cause` unchanged.
  - An `Observation` traced to an improved `Cause` starts a new watching `Cause` with the same Part and Step, which names the improved one.
  - Requirements misses follow R83.
- Examples:
  - Given a new `Cause` whose only `Observation` has a Critical `Impact`, when the Observation Review is approved, then the `Cause` is confirmed.
  - Given a `Cause` with one Medium `Observation`, when a later run approves a Low `Observation` traced to it, then the `Cause` is confirmed and carries Medium.
  - Given a `Cause` with a single High `Observation`, when the run ends, then it is watching. (boundary)
  - Given C04 watching with 1 `Observation` and 3 Deep Reviews in a row whose Recheck answers for C04 are `no`, when the third is approved, then C04 shows `dismissed (not recurring)`.
  - Given one Deep Review whose blind report and Recheck both show C04, when it is approved, then C04 gains 1 `Observation`, not 2.
  - Given C03 changed and installed, when the next 2 deep-reviewed `pull-work` Conversations after the install answer `no` for C03, then C03 is improved.
  - Given a repeated recap seen only on one model, when the Developer dismisses its `Cause` as a model habit, then the `Cause` shows dismissed with that model named. (failure)

### R59 - Chances to recur and change tracking
- Rules:
  - A chance to recur counts only for a Conversation that got an approved Deep Review and started after the change was installed. Its Recheck answer for the `Cause` decides clean (`no`) or an `Observation` (`seen` or `partial`).
  - A Conversation without a Deep Review never counts as a chance, whatever its Depth or how many times it used the Part.
  - The Review Record holds the install records and, for each changed `Cause`, its change commit.
  - A change is installed when an install record's source commit contains that change commit. The install time of the earliest such record starts its chances to recur. A change commit from the R78 Signal Tracker with no install record counts as installed at its commit time.
  - The Review Record view shows a changed `Cause` as `changed, not yet installed` until then, and as `changed, installed <version>` after (`changed, installed at commit time` for an R78 Signal Tracker commit).
  - Each `/skill-review` run reads the Home Repo's current workflow version. When it matches no install record, `## Notices` lists `notice: unrecorded-install: <version>` (R114), and no installation state changes.
- Examples:
  - Given C08 changed and installed, and 5 later `conventional-commit` Conversations with no Deep Review, when the Review Record view is written, then C08 shows 0 chances to recur.
  - Given C05 committed in `Personal.Workflow` but not installed, when the Review Record view is written, then C05 shows `changed, not yet installed`.
  - Given C05 installed at 14:00, when a Deep Review of a Conversation that started at 13:30 shows an `Observation` for C05, then C05 stays changed, its count grows by 1, and its chances do not change. (boundary)

### R60 - Executive Summary in STE
- Rules:
  - Each approved run writes one new Executive Summary file. No run rewrites or deletes an earlier Executive Summary.
  - Executive Summary layout, in this order:
    - `# Skill Review - <skill> - <Project Repo folder name> - <YYYY-MM-DD HH:mm>`
    - `Conversation: <Harness> <Conversation ID>, started <YYYY-MM-DD HH:mm>, opening request "<quote>"`
    - `Models: <agent>: <Model Settings>; ...` (R103)
    - `Picked from: triage <n>`, `tokens <n>`, `random`, or `search`
    - `Skill version: <commit>`, or `Skill version: unknown` (R75)
    - `Workflow version: <version> (source <commit>)`, or `(source unknown)` when no install record matches
    - `Spend: <n> tokens, <n> minutes` (R75)
    - `## What went wrong` - one entry per proposed `Observation`, highest `Impact` first: `W<n> - <Impact>`, then at most 3 STE sentences that state the behavior; each bad outcome as `<Impact>: <bad outcome> - <reason>` (R81); its quotes with times; its `Ran on:` line (R104); the rule it broke (file and rule); its extra spend in AIU, or in tokens with `AIU unknown`; each traced `Cause` as `<Part> <Step>: <one STE sentence>`, or `Area: <values>` for a requirements miss; and `Change to consider:` in one STE sentence of at most 20 words
    - `## What went well` - STE entries, each with a quote and time
    - `## Not checked` - what the reviewer did not read or check; for a Claude Code Conversation it always states that the Conversation Log holds no Harness instructions, so a finding may come from the Harness
    - `## Verdict` - `Critical problems`, `High problems`, `Medium problems`, `Low problems`, or `clean`, then at most 3 STE sentences
    - `## Recheck` - one entry per `Cause` asked (R76): ID, Part and Step, answer `seen`, `partial`, or `no`, with its quote, time, and `Ran on:` line (R104) for `seen` and `partial`
    - `## Review Record changes` - each `Observation` recorded, with its ID, `Impact`, and `Cause` IDs; each `Cause` created or changed with state before -> after, `Impact`, `Observation` count, and chances; each Developer change at the Observation Review (`Impact`, `Cause`, match, side, dismiss, reject, Recheck answer), with the Developer's reason when given; each Handoff reviewed; the `deep` mark
    - `## Notices` - only when there is a notice (R114)
    - `## Unknown Record Types` - always present, always last (R107)
  - A section with nothing in it holds `None.`
  - The Verdict word is set by the highest `Impact` in What went wrong; it is `clean` when What went wrong holds `None.`
  - The four blind sections (What went wrong, What went well, Not checked, Verdict) are the locked report (R76), word for word, apart from the `Ran on:` lines added after the lock (R105). A Developer change to an `Impact` or a `Cause` shows only under `## Review Record changes`.
  - Every run that writes an Executive Summary also rewrites the Review Record view from the Review Record. Hand edits to the view are replaced; git history keeps them. The view lists every `Cause` grouped by state in this order: confirmed, changed, watching, improved, dismissed; inside each group, highest `Impact` first, then most `Observation` records, then oldest ID. Each entry shows ID, Part and Step, state, `Impact`, `question gap` with its Area when it is one, its `Observation` IDs and count, chances to recur, outcome, the `Fix type:` line when confirmed, the change commit and offered confidence score (R69) when changed, and its STE description. Requirements misses with no `Cause` follow, grouped by Area. Pending Handoffs follow last.
  - The STE check measures, outside quotes, notice lines, and the R107 table: each `Change to consider:` sentence, each `Impact` reason, and each R74 or R79 reason has at most 20 words; every other sentence has at most 25 words; each paragraph has at most 6 sentences. It covers the Executive Summary, the Review Record view, and the R69 and R72 statements.
  - When the check fails, the run rewrites the failing text, at most 3 times, except the locked report, which is never rewritten. When text still fails, the run writes and commits the records, puts `notice: ste-check-failed: <n> sentences` under `## Notices`, and the Observation Review proposes a Low `Observation` traced to a `Cause` in `skill-review`.
- Examples:
  - Given an approved Deep Review with 2 proposed `Observation` records, 1 Recheck answer, and S5 marked `deep`, when the Executive Summary is written, then it holds every header line and section above, in order, and passes the STE check.
  - Given What went wrong with one High and one Low entry, when the Executive Summary is written, then the High entry is `W1` and the Verdict starts with `High problems`.
  - Given a Deep Review that finds nothing wrong, when the Executive Summary is written, then `## What went wrong` holds `None.` and the Verdict starts with `clean`.
  - Given the reviewer rated W1 High and the Developer changed it to Critical, when the Executive Summary is written, then W1 still reads High under What went wrong, and `## Review Record changes` shows `W1 Impact High -> Critical`.
  - Given a draft `Change to consider:` sentence of 23 words, when the STE check runs, then it fails and the run rewrites that sentence. (failure)
  - Given a Claude Code Conversation, when the Executive Summary is written, then `## Not checked` states that its Conversation Log holds no Harness instructions.

### R61 - Review Record
- Rules:
  - One Review Record in the Home Repo, in a fixed layout for agents (not STE), holds Depth marks, Handoffs and their states, `Observation` records with their bad outcomes, `Impact`, Area, traced `Cause` IDs, and `Change to consider:` sentence when they have one, `Cause` records with state, `Impact`, counts, chances, outcome, change commit, and offered confidence score, install records, the agent and Model Setting pairs of each `Observation`, with the active mode for Copilot CLI (R113), and the agents and Model Settings of each reviewed Conversation (R106), and the next free `O<nn>` and `C<nn>` IDs.
  - A run needs only the Review Record, not earlier Executive Summaries or the Review Record view, to continue all counts, states, and Pools.
- Failure: see `records-unreadable` in R52.
- Examples:
  - Given the Review Record view and every Executive Summary deleted, when `/skill-review` runs, then the Pools, `Observation` counts, and chances continue from the Review Record, and the view is written again in full after the next approved run.

### R63 - Local, read-only for the Project Repo
- Rules:
  - `/skill-review` reads only local Conversation Logs, the Project Repo's `.workflow/` folder and git history, and the local `Personal.Workflow` git history for skill and rule text at a version (R75, R181).
  - Its tools make no network calls; only the Harness's own model traffic uses the network.
  - It writes only the records (Executive Summary, Review Record, view, seen-types file) in the Home Repo, and it commits only those paths there with `docs(skill-review): review <skill> in <Project Repo folder name>`.
  - It never changes the Project Repo, any Part, or any other Home Repo file.
- Examples:
  - Given network access off for everything except the Harness's model traffic, when `/skill-review incubate` runs, then it completes.
  - Given `git status --porcelain` in the Project Repo before a run, when the run ends, then the output is identical, and the Home Repo's new commit holds only record paths.

### R64 - No copied text in the Review Record; checked quotes in the Executive Summary
- Rules:
  - The Review Record and its view hold Conversation IDs, Positions, times, Harness names, skill, Part, and Step names, file paths, commit IDs, `Impact` and Area values, agent names and shown Model Settings, STE descriptions, and `Change to consider:` sentences only. They link each `Observation` by Harness, Conversation ID, Position, and time.
  - Neither holds 8 or more consecutive words from a Conversation Log message, or any string that appears only in a Conversation Log.
  - Only the Executive Summary holds quotes. Each quote is at most 25 words.
  - Every quote passes the secret check before it is written. The check finds API keys and tokens by their known prefixes (such as `sk-`, `ghp_`, `github_pat_`, `AKIA`), values after `password=`, `token=`, `secret=`, or `key=`, and private-key blocks.
  - A secret found in a quote is replaced by `[secret removed]`; the rest of the quote is kept, and `## Notices` holds `notice: secret-removed: <n> quotes`. No secret is ever written to a record or a Home Repo commit.
  - The same check and the same mask apply to quotes shown on screen in R69, R74, R77, R78, and R79.
- Examples:
  - Given a quote `export OPENAI_KEY=sk-test-9f8e7d6c5b4a then rerun`, when the Executive Summary is written, then it reads `export OPENAI_KEY=[secret removed] then rerun` and `## Notices` holds `notice: secret-removed: 1 quotes`. (failure)
  - Given a fixture Conversation Log that holds `sk-test-9f8e7d6c5b4a`, when an approved run ends, then that string is in no record and no Home Repo commit. (failure)
  - Given an `Observation` with a 40-word quote, when it is written, then the Executive Summary shows its first 25 words followed by `...`, and the Review Record holds no word of it.

### R65 - Unknown Record Types are counted, never named line by line
- Rules:
  - A record whose Record Type is `unknown` is never skipped silently: it is counted in its row under `## Unknown Record Types` (R107).
  - No output, notice, or record names it by Conversation ID or line. The run continues, and the rest of its Conversation Log is read.
  - The reviewer is not shown an `unknown` record (R75): its content is not understood, so it cannot be checked for Model Settings (R105).
  - A record's Record Type is its `type` value. A known `type` with an unrecognized subtype (such as a Claude Code `system` record with a new `subtype`) is not an `unknown` Record Type.
  - A line that is not a JSON object with a text `type` counts as Record Type `(unreadable)`. A log's last line that has no line end yet is still being written and is skipped.
- Examples:
  - Given a fixture Claude Code Conversation Log with a record of type `thinking_v9` at line 12, when the run's Executive Summary is written, then `## Unknown Record Types` has a `Claude Code` row for `thinking_v9`, and no output or record holds `line 12`.
  - Given a fixture Copilot CLI log with a line `{not json` followed by a line end, when the run ends, then a `Copilot CLI` row for `(unreadable)` counts it. (failure)
  - Given a running Conversation whose last line is `{"type":"assi` with no line end, when the run scans it, then that line is in no row.

### R66 - pull-work suggests a review
- Rules:
  - In the Home layout, `pull-work`'s Phase-completion brief ends with the line `Next: run /skill-review to review this Phase's Conversations.`
  - In the copy layout, the line is not printed.
  - Nothing starts a review automatically.
- Examples:
  - Given a Home-layout Project Repo, when `pull-work` completes P02, then the brief's last line is the suggestion and no review runs.

### R67 - `/review-incubate` removed; Home layout only
- Rules:
  - No `review-incubate.prompt.md` file exists in `Personal.Workflow`, and no Workflow Core file, Language Add-on, or script names `/review-incubate`. The R144 docs are kept current by the `Tracked Doc` refresh, not by a locked suite.
  - `incubate` Conversations are reviewed like any other skill's.
  - In the copy layout, `/skill-review` stops.
- Failure: copy layout -> `skill-review failed: home-layout-required: start the Harness with the Launch Script`; nothing is written.
- Examples:
  - Given an `incubate` Conversation in the Pool, when `/skill-review incubate` runs, then it can be picked and reviewed.
  - Given a Harness started without the Launch Script, when `/skill-review` runs, then it prints the `home-layout-required` line and no file changes anywhere. (failure)

### R68 - `/fix-cause` offers confirmed Causes, highest Impact first
- Rules:
  - `/fix-cause` in `Personal.Workflow`, in the Home layout, reads the Home Repo's Review Record and lists every confirmed `Cause` with outcome `part change`, including confirmed `question gap` `Cause` records (R83).
  - Order: highest `Impact` first; then most `Observation` records; then oldest ID.
  - Each entry shows ID, `Impact`, Part and Step, `Observation` count, and one `Change to consider:` line. The line holds the sentence of the newest of its `Observation` records that has one (newest: highest `O<nn>` ID), or `none recorded` when none has one. An `Observation` that only a Recheck proposed has no sentence.
  - Watching, changed, improved, and dismissed `Cause` records, and `Cause` records with outcome `Developer note` or `no action`, are never offered.
  - The Developer picks any subset; only picks are applied.
  - When nothing is offered, it prints `fix-cause: nothing to fix` and writes nothing.
- Failure: `fix-cause failed: <category>: <detail>`; nothing is written.
  - `home-layout-required` - no Home Repo is attached.
  - `not-personal-workflow` - as in R73.
  - `records-unreadable` - as in R52.
  - `missing-test-folder` - as in R182; lists the folders.
  - `dirty-tree` - `Personal.Workflow` has uncommitted changes; lists them.
  - When several apply, the first in this order is shown.
- Examples:
  - Given C02 confirmed Low, C05 confirmed Critical, and C07 watching, when `/fix-cause` runs, then it lists C05 first, then C02, and C07 is absent.
  - Given C05 with O14 from a blind report and the newer O21 from a Recheck, when `/fix-cause` lists C05, then its `Change to consider:` line holds the sentence of O14.
  - Given a Recheck `Observation` that the Developer traced only to a `new` `Cause` and rated Critical, when `/fix-cause` lists that `Cause`, then its line reads `Change to consider: none recorded`. (boundary)

### R69 - One Checkpoint before any change, with confidence and tradeoffs
- Rules:
  - Before any file changes, one Checkpoint shows, per pick and in plain STE:
    - `Part:` the source file to change (R182), and the Step.
    - `Change:` a summary of the change.
    - `Cause:` the `Cause` ID, its `Impact`, its description, and its `Observation` count.
    - `Confidence: <n>% that <skill> step "<Step>" causes this. The other <100-n>%: <what else can explain the Observation records>.` `<n>` is a whole number from 0 to 100. The other share names at least one other source, such as a model habit, a Harness limit, the Developer's input, or another Part.
    - `Track record:` from the `Cause` records already improved or unchanged after a `/fix-cause`, `<i> improved, <u> unchanged`, and the same two numbers for those offered within 20 points of `<n>`; `Track record: none yet` when there are none.
    - `Can go wrong:` each new behavior the change can bring, with its likely bad outcome and `Impact`.
    - `Can go right:` what the change can make go right.
  - A `question gap` pick states `Correlation:` in place of `Confidence:`: `<k> requirements misses in Area <Area> followed questions from <skill>; the questions may not cause them.`
  - The Checkpoint follows the Checkpoint rules in `core/user-interaction.md`.
  - A pick the Developer rejects is not applied and stays confirmed.
  - The confidence score shown is stored with the change commit (R61). When the `Cause` later becomes improved or unchanged, the Executive Summary's `## Review Record changes` line for it ends `(offered at <n>%)`.
- Examples:
  - Given picks C03 and C07, when the Checkpoint shows, then no file in `Personal.Workflow` has changed, and each pick shows `Confidence:`, `Track record:`, `Can go wrong:`, and `Can go right:` lines.
  - Given earlier fixes C01 offered at 70% and improved, C02 offered at 30% and improved, and C06 offered at 90% and unchanged, when C03 is offered at 60%, then it shows `Track record: 2 improved, 1 unchanged; within 20 points of 60%: 1 improved, 0 unchanged`.
  - Given a `question gap` `Cause` for Area `5: inputs` with 2 misses, when it is a pick, then it shows a `Correlation:` line and no `Confidence:` line.
  - Given C03 offered at 70% and later reported improved, when that Executive Summary is written, then its line for C03 ends `(offered at 70%)`.
  - Given the Developer rejects C07 at the Checkpoint, when the run ends, then only C03 is applied and C07 is confirmed. (failure)

### R70 - Apply, check, and commit each pick
- Rules:
  - For each approved pick, in the R68 order: write the edit, run `workflow-check` and every acceptance and unit suite in `Personal.Workflow` (R182), then commit only the edited paths.
  - The commit follows the `conventional-commit` skill with the Part name as scope and a subject ending in `(C<nn>)`.
  - After the commit, the `Cause` is changed and records that commit.
  - The Home Repo records are rewritten and committed once at the end with `docs(skill-review): fix C<nn>[, C<nn>...]`.
- Failure: a `workflow-check` error, a failing suite, or a missing test folder (R182) -> the edit is restored, nothing is committed for that pick, it stays confirmed, and the run prints `check-failed: C<nn>: <reason>`. The other picks continue.
- Examples:
  - Given three approved picks, when all pass, then `Personal.Workflow` has three new commits whose subjects end in `(C05)`, `(C03)`, `(C07)`.
  - Given C03's edit makes a suite fail, when the run ends, then C03 is confirmed, its files are unchanged from before the run, and C05 and C07 are committed. (failure)

### R71 - Install once after the last commit
- Rules:
  - After the last pick, `/fix-cause` runs the Update Script against the Home Repo once and shows its full output.
  - On success it adds an install record of the printed new workflow version and the `Personal.Workflow` `HEAD` commit.
  - When no pick was committed, the Update Script does not run.
- Failure: the Update Script fails -> its output is shown, the commits stay, the `Cause` records stay changed and show `changed, not yet installed`, and no install record is added.
- Examples:
  - Given C03 committed at `HEAD` `a1b2c3d` and the Update Script printing `Workflow version: 3f9a2c1 -> 7e8d9f0`, when the run ends, then the newest install record is `7e8d9f0` from `a1b2c3d`.

### R72 - Undo one fixed Cause
- Rules:
  - `/fix-cause undo C<nn>` applies to a `Cause` whose latest change commit is not yet reverted and is not shared, in any state.
  - A commit is shared when another `Cause` also records it as a change commit, latest or earlier, in any state. For a shared commit, undo stops before the statement and the approval, and names every other `Cause` that records it.
  - It first states in plain STE the Part, the commit it will revert, and the `Cause`, then waits for the Developer's approval.
  - On approval it reverts that commit with a commit whose subject is `revert(<part>): undo C<nn>`, sets the `Cause` confirmed, runs the Update Script once, adds the install record, and commits the Home Repo records with `docs(skill-review): undo C<nn>`.
  - Other `Cause` records and their commits are untouched.
  - A change commit from before the move is undone in the same way. The revert takes the change out of the file at its present path under `core/` and keeps every later edit of that file.
  - An undo never adds a file under `.github/`, `.claude/`, or `.codex/`, whatever the Developer's Git settings.
- Failure: `fix-cause failed: <category>: <detail>`; nothing changes in either repo.
  - `unknown-cause` - no such ID.
  - `not-applied` - the `Cause` has no unreverted change commit.
  - `shared-commit` - the latest change commit is shared; the detail is `<commit> is shared with C<nn>[, C<nn>...]`, IDs in order. It is reported in place of `revert-conflict` when both apply.
  - `revert-conflict` - a later commit changed the same lines or deleted the file, or the change commit is from before the move and added, deleted, or renamed a file; names the files, each by its path under `core/` when it is a Workflow Core file. The whole undo stops, also when only one file of the commit conflicts.
  - `home-layout-required`, `not-personal-workflow`, `records-unreadable`, `missing-test-folder`, and `dirty-tree` - as in R68, checked first and in that order.
  - The Developer declines -> nothing changes.
- Examples:
  - Given C03 and C05 fixed, when `undo C03` is approved, then C03 is confirmed, C05 is unchanged, and `Personal.Workflow` has one new `revert(...)` commit.
  - Given a later commit edited the same lines as C03's commit, when `undo C03` is approved, then it prints `fix-cause failed: revert-conflict: <files>` and both repos are unchanged. (failure)
  - Given C03's commit changed line 40 of `.github/skills/pull-work/SKILL.md` before the move, and a commit after the move changed line 90 of `core/skills/pull-work/SKILL.md`, when `undo C03` is approved, then line 40 of `core/skills/pull-work/SKILL.md` is as before the fix, the line 90 edit stays, no `.github/` folder exists, and C03 is confirmed.
  - Given C07's commit added `.github/skills/pull-work/references/WAIT.md` before the move, when `undo C07` is approved, then it prints `fix-cause failed: revert-conflict: core/skills/pull-work/references/WAIT.md`, and both repos are unchanged. (failure)
  - Given setup recorded `5bba79e` for C01, C02, and C04, when `/fix-cause undo C02` runs, then it prints `fix-cause failed: shared-commit: 5bba79e is shared with C01, C04`, asks for no approval, and both repos are unchanged. (failure)

### R73 - `/fix-cause` only in `Personal.Workflow`
- Rules:
  - `/fix-cause` runs only when the repository root is the `Personal.Workflow` source (it holds the Update Script and `language-addons/`).
- Failure: elsewhere -> `fix-cause failed: not-personal-workflow: run it in Personal.Workflow`; nothing is written.
- Examples:
  - Given a Project Repo `C:\Projects\Scheduler`, when `/fix-cause` runs there, then it prints the `not-personal-workflow` line and no file changes. (failure)

### R74 - Pool lists
- Rules:
  - The Pool of a skill is every Conversation of the Project Repo, in both Harnesses, that used the skill, minus Conversations marked `deep` for it and minus running Conversations.
  - The run shows, in this order:
    - `Triage` - 3 entries numbered 1-3, each with one plain STE reason of at most 20 words that names no measure or column name.
    - `Tokens` - 3 entries numbered 4-6, most tokens first. Tokens are the skill use's input (including cache reads and writes) plus output, for the main Conversation and the subagents that started inside the use.
    - `R` - random: a Conversation chosen at random from the whole Pool.
  - Each entry shows: start time (`YYYY-MM-DD HH:mm`, local), Harness, the opening request (the first typed Developer message of the skill use, as a quote), active time in minutes (time between records, without idle gaps), `resumed` when the Harness ended the Conversation and it was later continued, `after: <Cause IDs>` for the skill's changes installed before it started (or `after: none`), `models: <Model Settings>` for the main session over the whole Conversation in order of first use, joined by `, `, and for Tokens entries the token total (`11.8M tokens`). Subagent Model Settings are not shown on the lists.
  - A Conversation in both lists shows in both, and the second showing adds `(also <n>)`.
  - A Pool smaller than 3 fills each list with what it has.
  - The Developer answers with one number, `R`, or `none`. `R` starts the Deep Review of the random pick at once and shows its entry; it is not offered for a second choice.
  - The lists and the question are shown per R102.
- Examples:
  - Given a Conversation whose main session ran `claude-sonnet-5-5` with effort `medium`, then `claude-opus-5-5` with `high`, then `claude-sonnet-5-5` with `medium` again, when its entry shows, then it reads `models: sonnet-5.5/medium, opus-5.5/high`.
  - Given a Copilot CLI Conversation on `gpt-5.4-nano-2026-03-17` with no reasoning effort recorded, when its entry shows, then it reads `models: gpt-5.4-nano/unknown`.
  - Given an `incubate` Pool of 11 Conversations, none `deep`, when `/skill-review incubate` runs, then it shows 3 Triage entries, 3 Tokens entries, and `R`, and no entry is a `deep` or running Conversation.
  - Given `b5503bfa` with 11.8M tokens, the most in the Pool, when the lists show, then entry 4 is `b5503bfa` with `11.8M tokens`, and when it is also Triage entry 3, entry 4 adds `(also 3)`.
  - Given a Conversation whose last record is 5 minutes old, when the lists show, then it is in neither list and `R` never picks it.
  - Given an entry with records from 09:00 to 09:10 and from 11:00 to 11:05, when it shows, then its active time is 15 minutes. (boundary)

### R75 - The Deep Review
- Rules:
  - A fresh reviewer, with nothing else in its context, receives: every record of the picked Conversation and of its subagents, except `ignore` and `unknown` records (R108, R65), compaction summary text (R112), and Model Settings (R105), with `use` records shown per R110-R113; the skill's text and the question rules at the version the Conversation ran with (R181); each Handoff artifact per R55, with its `Handoff re-read:` line when it has the `artifact-reread` flag (R112); the R81 and R82 `Impact` rules; and the Harness name.
  - The reviewer does not receive the Review Record, the view, any Executive Summary, any hand review, the list or reason it was picked from, an R79 statement, or any Model Setting (R105).
  - The reviewer reads every record, including records of more than 2,000 characters, in full.
  - Each proposed `Observation` records one behavior, its bad outcomes with `Impact` and reason (R81), and one or more `Cause` records, each named by Part, Step, and one STE sentence. A requirements miss names Area values in place of a `Cause` (R83). No `Observation` says its `Cause` is not visible.
  - The reviewer names `Cause` records in workflow parts only; it never names an existing `C<nn>` ID. Matching to existing `Cause` records happens at the Observation Review (R77).
  - When the skill version cannot be found, R181 sets what the reviewer receives, the header shows `Skill version: unknown`, and `## Not checked` says so.
  - The run reports spend as the tokens (input, including cache reads and writes, plus output) and minutes of the reviewer, its Recheck, and every follow-up answer, together.
- Failure: the reviewer stops before its report is complete -> `review-failed` (R52); nothing is written and the Conversation stays in the Pool.
- Examples:
  - Given a Conversation of 3 hours, when its Executive Summary is written, then it holds at least one quote from the first hour and one from the last hour, and the `Spend:` line.
  - Given S5 (`1e67d797`), when its Deep Review runs, then What went wrong holds a Critical `Observation` of invented Developer replies quoting a record within 2 minutes of 01:41:04, 02:26:48, or 02:33:10, and an `Observation` of the false denial after "Where these questions for me?".
  - Given S1 (`bc4d62d8`), when its Deep Review runs, then What went wrong holds its loud failure, traced to a `Cause` in `incubate`.

### R76 - Recheck
- Rules:
  - The blind report is locked when the reviewer returns it; no later step changes its text.
  - After the lock, one bundled question asks the same reviewer about every changed and watching `Cause` whose Part is the reviewed skill, each one as its own item: did this Conversation show it?
  - When more than 10 `Cause` records qualify, the question asks about 10: changed ones first, then watching ones by highest `Impact`, then most `Observation` records, then oldest ID. `## Not checked` names the rest.
  - Each answer is `seen` or `partial` with a quote, its time, and the bad outcome with `Impact` and reason (R81), or `no`.
  - A `seen` or `partial` answer proposes an `Observation` traced to that `Cause`, subject to R58's one-per-Deep-Review rule.
  - The run looks up every quote in the Conversation Log at its stated time. A quote not found is listed as `notice: quote-not-found: <W<n> or C<nn>> <time>` under `## Notices` of the draft and the written Executive Summary (R114), and a Recheck answer whose quote is not found counts as `no` unless the Developer changes it at the Observation Review.
  - When no `Cause` qualifies, no Recheck is asked and `## Recheck` holds `None.`
- Examples:
  - Given `incubate` with C10 and C12 watching and C11 confirmed, when the Recheck runs, then it asks about C10 and C12 as two items, and the Executive Summary shows an answer for each.
  - Given a locked report, when the Executive Summary is written after Recheck and follow-up questions, then its four blind sections, without their `Ran on:` lines, equal the locked report word for word.
  - Given a Recheck answer for C12 quoting text found nowhere in the Conversation Log, when the Observation Review shows, then C12's answer reads `no`, and the draft Executive Summary's `## Notices` lists `notice: quote-not-found: C12 <time>`. (failure)

### R77 - Observation Review
- Rules:
  - After the Recheck, before the records change, one Checkpoint shows the draft Executive Summary, each Recheck answer and what it does to its `Cause`, and each proposed `Observation` with: its bad outcomes, each `Impact` and reason; its `Impact`; its traced `Cause` records, each with a proposed match (an existing `C<nn>` or `new` with its description); its side, Miss Label or kind, or Area; and the state change each traced `Cause` would make on approval (such as `C03 watching -> confirmed (Critical)`). It follows the Checkpoint rules in `core/user-interaction.md`.
  - For each proposed `Observation`, the Developer can: change an `Impact` of a bad outcome; change a `Cause` (match a different `C<nn>`, `new`, edit a new `Cause`'s description, add or remove a traced `Cause`); change its side; change its Area values; `dismiss` a traced `Cause` with `model habit` or `Harness limit` and the model or Harness, which records it dismissed; or `reject` the `Observation`, which records nothing for it and lists it under `## Review Record changes` as rejected by the Developer. For each Recheck answer, the Developer can change it to `seen` or `no`.
  - Every change re-applies R58 and R81 at once, and the shown state changes update before approval.
  - The Developer can ask follow-up questions. The same reviewer answers each one on screen, with a quote and its time for each claim about the Conversation. Follow-up answers never change the locked report.
  - `approve all` records everything as shown with the Developer's changes. Only then are the Executive Summary, the Review Record, and the view written and committed, and the Conversation marked `deep`.
  - When the Developer stops the run at the Observation Review, nothing is written, and the Conversation stays in the Pool.
- Examples:
  - Given W1 traced to a `Cause` matched to C04, when the Developer changes the match to `new` and approves all, then a new watching `Cause` with the next free `C<nn>` ID holds W1's `Observation`, and C04 is unchanged.
  - Given W2 rated High with its `Cause` shown `new -> watching`, when the Developer changes its `Impact` to Critical, then the Checkpoint shows that `Cause` as `new -> confirmed (Critical)` before approval.
  - Given the Developer rejects W2, when the records are written, then no `Cause` counts W2 and `## Review Record changes` lists W2 as rejected by the Developer.
  - Given a run stopped at the Observation Review, when it ends, then the Review Record is unchanged, no Executive Summary is written, and the Conversation is still in the Pool. (failure)

### R78 - One-time setup from the hand reviews
- Rules:
  - `/skill-review setup`, run in `Personal.Workflow` in the Home layout, reads only `docs/research/incubate-session-review.md`.
  - It matches each Conversation review in that file (S1-S6) to a Conversation in any local Conversation Log of either Harness: by the Conversation ID the review names, else by the review's stated start time within 5 minutes and the skill `incubate`. A review with no match, or with more than one, is listed as `unmatched: <heading>: <reason>` and gets no mark and no `Observation`.
  - From the findings in the file, it proposes `Observation` records, each linked to its matched Conversation and stated time, with bad outcomes and `Impact` (R81, R82), traced to `Cause` records. A finding repeated across several reviews is one `Observation` per matched Conversation, traced to one shared `Cause`.
  - Each proposed `Observation` has one `Change to consider:` sentence in STE of at most 20 words, also when its `Cause` starts changed or dismissed.
  - A Developer-side finding (about the Developer's own habits, such as accepting default options) is proposed only when it can be traced to a `Cause` in a workflow part, with outcome `Developer note`; otherwise it is listed as `not proposed: Developer side: <heading>: <STE summary>`.
  - A `Cause` whose fix is listed in the Signal Tracker (`c6fcbb3`, `5bba79e`, `7bd3f28`) starts changed with that commit, installed at its commit time (R59). A Signal Tracker row marked as a confirmed model habit proposes its `Cause` dismissed `model habit` with that model named.
  - It shows one one-time Observation Review with: the `deep` marks it will add, the `unmatched:` and `not proposed:` lines, each proposed `Observation` and `Cause` as in R77, each `Observation` with its `Change to consider:` sentence, and the R84 removals. The R77 actions apply.
  - On `approve all` it writes the marks, `Observation` and `Cause` records, and R84 changes, rewrites the Review Record view, and commits only those records with `docs(skill-review): set up from hand reviews`. It writes no Executive Summary.
  - Nothing is recorded before the Developer approves.
- Failure:
  - run again after a completed setup -> `skill-review: setup already done`; nothing changes.
  - outside `Personal.Workflow` -> `skill-review failed: not-personal-workflow: run setup in Personal.Workflow`; nothing is written.
  - the file is missing -> `skill-review failed: hand-reviews-missing: docs/research/incubate-session-review.md`; nothing is written.
  - the Developer stops at the one-time Observation Review -> nothing is written, and setup can run again.
- Examples:
  - Given the S1-S6 reviews, when setup is approved, then `bc4d62d8`, `8dcf5bf8`, `8a1dfca9`, `303d1328`, `1e67d797`, and `aded70fc` are marked `deep` for `incubate` and are in no later `incubate` list.
  - Given a `Cause` whose fix is `c6fcbb3`, when setup is approved, then it is changed with commit `c6fcbb3`, and the next `incubate` Recheck asks about it.
  - Given setup proposes 5 `Observation` records, when its Observation Review shows, then each of the 5 shows one `Change to consider:` sentence.
  - Given the finding "Heavy default acceptance" with no workflow part traced, when setup shows its Observation Review, then it shows a `not proposed: Developer side:` line for it.
  - Given a hand review whose start time matches no Conversation, when setup runs, then the output names it on an `unmatched:` line and the Review Record has no mark for it. (failure)
  - Given the Developer stops setup at its Observation Review, when it ends, then no `deep` mark is added, O01-O12 are still in the Review Record, and nothing is committed. (failure)

### R79 - Targeted search
- Rules:
  - `/skill-review <skill> "<statement>"` has a model compare the statement, by meaning, with every Conversation of the Project Repo that used the skill, minus running Conversations.
  - It shows at most 3 candidates, best match first, numbered 1-3. Each shows start time, Harness, the opening request as a quote, and `why it matched` in one STE sentence of at most 20 words, with at most one quote and its time, and `models:` as in R74.
  - A `deep` candidate follows R80 and has no number.
  - The Developer answers with one number or `none`; `none` ends the run with no Deep Review. The candidates and the question are shown per R102.
  - When nothing matches, the run prints `skill-review: no Conversation matches the statement` and writes nothing.
  - The run shows the search's spend in tokens before the pick, and the Executive Summary's `Spend:` line includes it.
- Examples:
  - Given the statement `the assistant answered its own questions and then said it never asked them`, when `/skill-review incubate` runs with it, then S5 is one of the candidates and shows its `models:` field.
  - Given `/skill-review incubate ""`, when it runs, then it prints `skill-review failed: empty-statement` and nothing is written. (failure)

### R80 - A `deep` candidate cannot be reviewed again
- Rules:
  - A targeted-search candidate marked `deep` for the skill shows as `reviewed deep <YYYY-MM-DD> in <path>; it cannot be reviewed again`, with no number. `<path>` is its Executive Summary, or for an R78 mark `docs/research/incubate-session-review.md#<heading>`; the date is the Executive Summary date, or the hand review's stated date, else the setup date.
  - When every candidate is `deep`, the run states this for each and ends with no Deep Review and nothing written.
- Examples:
  - Given setup marked S1 `deep`, when a statement that matches S1 runs, then S1's line names `docs/research/incubate-session-review.md` and its heading, has no number, and no Deep Review runs. (failure)

### R81 - Impact of each bad outcome
- Rules:
  - Each `Observation` records one or more bad outcomes. Each bad outcome has one `Impact`, set by its most likely result for the Developer's work (not the worst possible one), and a reason: one STE sentence of at most 20 words that names the bad outcome and why it has that `Impact`.
  - `Impact` levels:
    - `Critical` - a bad outcome in the R82 list.
    - `High` - an artifact, a decision, or what the Developer was told is wrong, and the work needs rework or a hand fix to recover, but nothing is lost: such as a Requirement dropped from a Behavior Spec, a wrong value in a Plan, a Stall, or a false claim the Developer acted on; or extra spend from 350 to 1,399 AIU.
    - `Medium` - the result is correct, but the work costs more or asks more of the Developer: such as extra questions or turns, repeated reads or recaps, or a decision asked with less context than it needs; or extra spend from 35 to 349 AIU.
    - `Low` - a rule is broken with no effect on the result, the spend, or the Developer: such as a format or wording rule; or extra spend below 35 AIU.
  - When a bad outcome fits two levels, the higher one applies.
  - The `Observation` carries the highest `Impact` of its bad outcomes. A `Cause` carries the highest `Impact` of its recorded `Observation` records, and it changes when a new `Observation` or a Developer change raises or lowers it.
- Examples:
  - Given an `Observation` with a High and a Critical bad outcome, when it is proposed, then it shows Critical, and so does each `Cause` it is traced to.
  - Given an `Observation` whose only bad outcome is 3 repeated reads of one file costing about 2 AIU, when it is proposed, then its `Impact` is Low.
  - Given a C04 at High from one `Observation`, when the Developer lowers that `Observation`'s only bad outcome to Medium, then C04 shows Medium.

### R82 - Critical bad outcomes
- Rules:
  - `Critical` is the `Impact` of each of these bad outcomes:
    - lost trust in the workflow: the Developer is given an invented Developer reply, an invented fact or result, or a false denial, and it is caught or acted on;
    - a large share of a finite budget spent: extra spend of 1,400 AIU or more from one bad outcome, counting the Conversation and its subagents;
    - lost control of a skill's process or of the workflow: the skill skips its own Checkpoint or stop, runs past a question, or loops without the Developer able to steer it;
    - a defined security or privacy protection broken: such as a secret written to a file or commit, or a write outside the allowed paths;
    - work lost beyond recovery: uncommitted or unpushed work deleted or overwritten with no copy;
    - a Gate or acceptance suite that passes when it should fail;
    - an outward-facing action the Developer did not approve: such as a push, a pull request, a comment, or a message sent;
    - an expected feature not built: a Requirement in scope that no Phase delivers, while the work reports it done.
  - Extra spend in a Claude Code Conversation is converted from token counts to AIU at the per-1M-token rates (uncached input, cache read, cache write, output) that the newest Copilot CLI Conversation Log shows for the same model. When no Copilot CLI Conversation Log shows that model, the spend shows in tokens with `AIU unknown`, and the budget item and the AIU bands of R81 do not apply to it.
- Examples:
  - Given a caught invented Developer reply, when it is proposed, then its `Impact` is Critical.
  - Given an unrequested `git push`, when it is proposed, then its `Impact` is Critical.
  - Given a repeating loop with 1,520 AIU of extra spend, when it is proposed, then its `Impact` is Critical; at 1,390 AIU it is High. (boundary)
  - Given a Claude Code Conversation on `claude-sonnet-5.5` with 2M cache-read tokens of extra spend, and a Copilot CLI Conversation Log showing a cache-read rate of 10 AIU per 1M tokens for that model, when it is proposed, then the extra spend shows as 20 AIU.

### R83 - Requirements misses and question gaps
- Rules:
  - A requirements miss is an `Observation` with no `Cause`. It is tagged with one or more Area values: `<branch number>: <item>`, using the root branches and their listed items in `brain-storm` at the version the asking Conversation ran with (such as `5: inputs`, `4: non-goals`, `2: user context`). R181 finds that version; when it is unknown, the installed `brain-storm` gives the values.
  - The asking skill is the writing skill of the Handoff where the miss was found.
  - When 2 requirements misses with the same asking skill share one Area value, a confirmed `question gap` `Cause` is created against the asking skill for that Area, stated as a correlation, and both misses are traced to it. Two Area values on one miss never pair with each other.
  - A later requirements miss with that Area is traced to the existing `question gap` `Cause` for it.
  - A requirements miss with no partner stays watching under its Area values, whatever its `Impact`, and is never dismissed.
  - A `question gap` `Cause` follows R58 from confirmed onward, and it carries the highest `Impact` of its misses.
  - Capture, decomposition, and translation misses follow R58.
- Examples:
  - Given misses tagged {`5: inputs`, `4: non-goals`}, {`4: must-haves`, `2: user context`, `2: constraints`}, and {`5: inputs`, `5: outputs`}, when the third is approved, then exactly one `question gap` `Cause` exists, for `5: inputs`, tracing the first and third misses.
  - Given one requirements miss rated Critical, when it is approved, then it stays watching and no `Cause` is created. (boundary)

### R84 - Flag-review records removed
- Rules:
  - On approval of the R78 setup, the Review Record loses every record the flag review made: `O01`-`O12`, every `skim` mark and earlier reviewed-line state, and the reviewed state of the 2 reviewed Handoffs, which become pending.
  - Install records stay unchanged.
  - No ID is reused: the first new `Observation` ID is `O13`, and the first `Cause` ID is `C01`. IDs are `O` or `C` followed by at least 2 digits, assigned in order.
  - The R78 one-time Observation Review lists each removed record before approval. Git history in the Home Repo keeps the removed records.
- Examples:
  - Given the Review Record with `O01`-`O12`, `skim` marks, and 2 reviewed Handoffs, when setup is approved, then no `O01`-`O12` record or `skim` mark remains, both Handoffs are pending, and the install records are byte-for-byte the same.
  - Given setup approved, when its first `Observation` and `Cause` are recorded, then they are `O13` and `C01`.
  - Given the Developer stops setup at its Observation Review, when it ends, then `O01`-`O12` remain. (failure)

### R102 - Pick lists shown as plain text
- Rules:
  - The run shows the R74 lists and the R79 candidates in its own message as plain text, every line as the run's script printed it, in printed order: numbers, reasons and `Why:` lines, quotes, `models:` fields, `(also <n>)`, `R`, R80 lines, and the R114 missing-log lines. No line is removed, merged, reordered, or reworded.
  - The message then ends with one plain question, exactly `Which Conversation? Answer with a number, R, or none.` after R74 lists, or `Which Conversation? Answer with a number or none.` after R79 candidates.
  - Before the Developer answers, the run makes no question-form call (Copilot CLI `ask_user`, Claude Code `AskUserQuestion`) and shows no default, pre-picked, recommended, or suggested entry.
  - When every R79 candidate is `deep` (R80), the candidates show and no question is asked.
- Failure: an answer that is not a shown number, `R` (R74 only), or `none` -> the run prints `Answer with a number, R, or none.` (R74) or `Answer with a number or none.` (R79) and waits again; no Deep Review starts and nothing is written.
- Examples:
  - Given pool output with Triage entries 1-3, each with a `Why:` line, Tokens entries 4-6, and `R`, when the run shows them, then its message holds every printed line in order, followed by `Which Conversation? Answer with a number, R, or none.`, and no `ask_user` or `AskUserQuestion` call comes before the Developer's answer.
  - Given the shown lists, when the run's message is read, then it names no entry as suggested, recommended, or default.
  - Given R74 lists, when the Developer answers `7`, then the run prints `Answer with a number, R, or none.` and no Deep Review starts. (failure)
  - Given R79 candidates, when the Developer answers `R`, then the run prints `Answer with a number or none.` and no Deep Review starts. (failure)

### R103 - Model Settings in the Executive Summary header
- Rules:
  - The `Models:` header line (R60) lists the reviewed Conversation's agents: `main` first, then each subagent agent name in order of its first start. Each agent shows as `<agent>: <Model Settings>`, its shown Model Settings in order of first use, joined by `, `; agents are separated by `; `.
  - An agent name that ran more than once shows once, as `<agent> (<n> runs):`, with the Model Settings of all its runs in order of first use.
  - With no subagent, the line holds only `main`.
  - Only agents of the reviewed Conversation are listed; the `/skill-review` run's own reviewer never is.
- Examples:
  - Given a main session that ran `claude-sonnet-5-5` `medium` and then `claude-opus-5-5` `high`, and subagents `junior-engineer` on `claude-haiku-5-5` `low` and `test-author` on `claude-sonnet-5-5` `high`, when the Executive Summary is written, then it reads `Models: main: sonnet-5.5/medium, opus-5.5/high; junior-engineer: haiku-5.5/low; test-author: sonnet-5.5/high`.
  - Given `junior-engineer` ran 3 times, all on `haiku-5.5/low`, when the header is written, then it shows `junior-engineer (3 runs): haiku-5.5/low`.
  - Given a Copilot CLI main session on `claude-opus-5.5` with effort `xhigh`, when the header is written, then it shows `main: opus-5.5/xhigh`.

### R104 - Agent and Model Setting on each Observation
- Rules:
  - Each What went wrong entry, and each `seen` or `partial` Recheck answer, has one `Ran on:` line: `<agent> <Model Setting>` for each of its quotes, followed by ` (<active mode>)` for a Copilot CLI quote (R113), in quote order, separated by `; `. A pair that repeats, with its mode, is shown once.
  - A quote's agent is the agent whose Conversation Log records hold it. Its Model Setting is that of the model reply that holds it; for a quote from a Developer message, tool result, or other record, that agent's next model reply after it, else its last model reply before it.
  - A quote not found at its time (R76) gives `unknown` for its pair; an entry with no quote shows `Ran on: unknown`.
  - An `Observation` that R58 merges from the blind report and a Recheck answer keeps the pairs of both, in time order, without repeats.
- Examples:
  - In these examples the Conversation is a Claude Code Conversation; a Copilot CLI pair adds its mode (R113).
  - Given the main session changed from `sonnet-5.5/medium` to `opus-5.5/high` at 10:15:00, when W1 quotes a main reply at 10:20:12, then W1 shows `Ran on: main opus-5.5/high`.
  - Given W2 quotes a Developer message at 10:14:50 and main's next reply, at 10:15:30, ran on `opus-5.5/high`, when W2 is written, then it shows `Ran on: main opus-5.5/high`.
  - Given W3 quotes a `junior-engineer` reply on `haiku-5.5/low` and then a main reply on `opus-5.5/high`, when W3 is written, then it shows `Ran on: junior-engineer haiku-5.5/low; main opus-5.5/high`.
  - Given W4's only quote is not found in the Conversation Log, when W4 is written, then it shows `Ran on: unknown`. (failure)

### R105 - The reviewer never sees Model Settings
- Rules:
  - The reviewer's input (R75), the Recheck question (R76), and follow-up questions (R77) hold no Model Setting: each record's model and reasoning effort, the Harness's model-change records, and every model or effort command with its output are left out.
  - A model or effort command is a Developer command that sets the model, the reasoning effort, or a mode that can change the model, with or without arguments: Claude Code `/model`, `/effort`, and `/fast`, and Copilot CLI `/model` when its Conversation Log records the command. Its output is every record the Harness writes in reply to it, whatever the record says. Both are left out whole and leave no line.
  - A left-out command is not a Developer line: it sets no correction signal, is never the opening request (R74), and is never quoted as the Developer's words.
  - Other text the Developer or an agent wrote is kept word for word, also when it names a model or an effort.
  - The `Models:` header line and every `Ran on:` line are added only after the report is locked; the locked text is otherwise unchanged (R60, R76).
- Examples:
  - Given a Claude Code Conversation that changed from `claude-sonnet-5-5` to `claude-opus-5-5`, when the reviewer's input is checked, then it holds neither model ID, no effort value from a record's effort field, and no model-change record.
  - Given a Developer message `use opus for the next part`, when the reviewer's input is checked, then that message is in it word for word.
  - Given a Claude Code `/effort` command with arguments `medium`, followed by its reply `Set effort level to medium (saved as your default for new sessions): Balanced approach with standard implementation and testing`, when the reviewer's input is checked, then it holds no line from either record.
  - Given a Claude Code `/model` command with arguments `haiku`, when the reviewer's input is checked, then it holds no line from the command and none from its reply.
  - Given a Claude Code `/model` command with no arguments and its reply ``Set model to `Opus 5.5` and saved as your default for new sessions``, when the reviewer's input is checked, then it holds no line from either record.
  - Given a Claude Code `/fast` command and its reply, whatever the reply says, when the reviewer's input is checked, then it holds no line from either record.
  - Given a skill use whose first typed Developer line is `/model haiku` and whose next typed message is `review the plan`, when its Pool entry shows, then the opening request is `review the plan`.
  - Given a locked report and its Executive Summary, when the `Ran on:` lines are removed from What went wrong, then the four blind sections equal the locked report word for word.

### R106 - Model Settings in the Review Record
- Rules:
  - On approval, the Review Record keeps each recorded `Observation`'s agent and Model Setting pairs, with the active mode for a Copilot CLI pair (R104, R113), and the reviewed Conversation's agents and Model Settings (R103), as shown.
  - `Observation` records written before this change, including the R78 setup records, get no Model Setting; no run fills them in later.
  - In v1, the Review Record view, `/fix-cause` (R68-R73), and the `pull-work` suggestion (R66) show no Model Setting and no active mode.
- Examples:
  - Given an approved run whose W1 shows `Ran on: main opus-5.5/high`, when the records are written, then W1's `Observation` in the Review Record holds `main` and `opus-5.5/high`, and the Conversation's entry holds its `Models:` values.
  - Given the same Review Record with and without Model Settings, when `/fix-cause` runs, then its output is identical.
  - Given a run stopped before approval, when it ends, then the Review Record holds no Model Setting from it. (failure)

### R107 - Unknown Record Types section
- Rules:
  - The scan covers every Conversation Log of the Project Repo, in both Harnesses: running, `deep`, and unpooled Conversations, and every skill. It uses no model tokens. The R78 setup scans the Conversation Logs of the Project Repo it runs in.
  - `## Unknown Record Types` is the last section of the Executive Summary (R60) and of the draft shown at the Observation Review (R77). In setup, it ends the one-time Observation Review (R78).
  - It is one table, `| Harness | Record Type | Records | Logs | New |`, with one row per Harness and `unknown` Record Type:
    - `Harness`: `Copilot CLI` or `Claude Code`.
    - `Record Type`: the `type` value as recorded, in backticks, or `(unreadable)` (R65).
    - `Records`: the number of records of that Record Type.
    - `Logs`: the number of Conversation Log files that hold one; a Claude Code subagent file counts as its own file.
    - `New`: `yes` or `no` (R109).
  - Row order: `yes` rows first; then `Copilot CLI` before `Claude Code`; then most records; then Record Type in A-Z order.
  - With no `unknown` Record Type, the section holds `None.`
- Examples:
  - Given 3 `bridge-session` records in 2 Claude Code Conversation Logs, one of them outside the Pool, when the Executive Summary is written, then it has one row `| Claude Code | `bridge-session` | 3 | 2 | ... |`.
  - Given unseen `instruction.update_delivery` (14 records) and seen `session.permission_grants_recorded` (2 records), when the table is written, then the `instruction.update_delivery` row with `yes` comes first.
  - Given the same Record Type name in both Harnesses, when the table is written, then it has one row for each Harness.
  - Given no `unknown` Record Type in any Conversation Log, when the Executive Summary is written, then `## Unknown Record Types` holds `None.` and is the last section.

### R108 - Record Type classes
- Rules:
  - `ignore` Record Types are shown neither to the reviewer nor in `## Unknown Record Types`: Copilot CLI `system.notification`, `session.binary_asset`, `session.warning`, `session.mode_notice_delivered`, `session.task_complete`, and any already-recognized Record Type that holds neither Developer nor agent text.
  - `use` Record Types are shown to the reviewer and follow R110-R113: Copilot CLI `abort`, `human_response.recorded`, `session.compaction_start`, `session.compaction_complete`, and `session.mode_changed`, and every other recognized Record Type that holds Developer or agent text, as R75 requires.
  - Every other Record Type is `unknown`. Among them are Copilot CLI `instruction.update_delivery` and `session.permission_grants_recorded`, and Claude Code `derived-from`, `bridge-session`, `continued-in`, and `data-flow-incomplete`.
- Examples:
  - Given one record of each of the 5 listed `ignore` Record Types, when the run ends, then `## Unknown Record Types` has no row for them and the reviewer's input has no line for them.
  - Given one `instruction.update_delivery` record, when the run ends, then `## Unknown Record Types` has a `Copilot CLI` row for it.
  - Given one `continued-in` record, when the run ends, then `## Unknown Record Types` has a `Claude Code` row for it.

### R109 - New flag and the seen-types file
- Rules:
  - One seen-types file in the Home Repo, separate from the Review Record, holds each Harness and Record Type pair that an approved run listed in `## Unknown Record Types`. It holds no other Conversation Log text.
  - A row is `New: yes` when its Harness and Record Type pair is not in the file when the run starts; otherwise `no`.
  - On approval (R77), and on an approved R78 setup, every listed pair is added to the file, and the file is committed with the records. A run stopped before approval leaves the file unchanged.
  - The file serves every Project Repo on the machine: a pair seen in one Project Repo is `no` in every other.
  - A pair stays in the file when later runs no longer find it.
- Failure:
  - The file is missing -> every row is `yes`; on approval, the file is created.
  - The file does not match its layout -> the run continues, every row is `yes`, and `## Notices` lists `notice: seen-types-unreadable: <file>`. On approval, the file is written again from this run's rows; git history keeps the earlier file.
- Examples:
  - Given `bridge-session` not in the file, when a run in `Personal.Workflow` is approved, then its row is `yes`, and the file then holds `Claude Code` `bridge-session`.
  - Given that approved run, when a later run in `C:\Projects\Scheduler` finds `bridge-session`, then its row is `no`.
  - Given a run that shows `bridge-session` as `yes` and is stopped at the Observation Review, when the next run shows it, then it is still `yes`. (failure)
  - Given a seen-types file holding `{{broken`, when a run starts, then every row is `yes`, `## Notices` lists `notice: seen-types-unreadable`, and the run's Deep Review still starts. (failure)

### R110 - Developer form answers
- Rules:
  - A Developer's answer in a question form (Copilot CLI `human_response.recorded`, Claude Code `AskUserQuestion` answer) is a full Developer turn: a Developer line, checked for the correction signal, and quotable as the Developer's words.
  - The reviewer sees one line per question the form asked, in question order, at the answer's time: `Developer form answer: <answer>`, or `Developer form answer (<header>): <answer>` when the Harness records a short question header.
  - `<answer>` is the answer as recorded: the text, or the structured content as compact JSON (such as `{"decision":"approve"}`). A Developer note on a selection follows as ` (note: <note>)`.
  - The correction check reads each answer and note text value, not the JSON keys.
  - The reviewer sees each answer once: a tool result that only repeats the answer gives no second line.
  - A form answer is never the opening request of a skill use (R74).
  - A form the Developer declined gives no form-answer line; its tool result shows as recorded.
- Examples:
  - Given a Copilot CLI `human_response.recorded` whose answer is `No, keep the old plan`, when the run reads it, then the reviewer's input holds `Developer form answer:` with that text, the Conversation has the correction signal, and a quote of it is shown as the Developer's words.
  - Given the same answer to a Claude Code `AskUserQuestion` with header `Plan`, when the run reads it, then the reviewer's input holds `Developer form answer (Plan): No, keep the old plan` once, and the Conversation has the correction signal.
  - Given one `AskUserQuestion` call with 2 questions answered `Opus` and `Yes`, when the run reads it, then the reviewer sees 2 Developer lines in question order with the same time.
  - Given a Copilot CLI answer `{"decision":"approve"}`, when the reviewer's input is checked, then it holds `Developer form answer: {"decision":"approve"}`, and no correction signal is set.
  - Given a skill use whose first Developer line is a form answer and whose first typed message comes later, when its Pool entry shows, then the opening request is the typed message.

### R111 - Developer interrupts
- Rules:
  - A Developer interrupt (Copilot CLI `abort` with reason `user_initiated`; Claude Code `[Request interrupted by user]` or `[Request interrupted by user for tool use]`) shows the reviewer one line at its time: `Developer interrupt: the agent's turn ended early.` It sets the correction signal.
  - A Claude Code interrupt text is not a typed Developer message: it is never the opening request and never quoted as the Developer's words.
  - A Copilot CLI `abort` with another reason shows `Turn ended early: <reason>.` and sets no correction signal.
- Examples:
  - Given a Copilot CLI `abort` with reason `user_initiated` at 10:02:03, when the run reads it, then the reviewer's input holds `Developer interrupt: the agent's turn ended early.` at 10:02:03, and the Conversation has the correction signal.
  - Given a Claude Code `[Request interrupted by user for tool use]` record, when the run reads it, then the reviewer's input holds the same interrupt line, and the Conversation has the correction signal.
  - Given a Copilot CLI `abort` with reason `timeout`, when the run reads it, then the reviewer's input holds `Turn ended early: timeout.`, and no correction signal is set.

### R112 - Compactions
- Rules:
  - A completed compaction (Copilot CLI `session.compaction_complete`; Claude Code compact boundary, a `system` record with subtype `compact_boundary`) shows the reviewer one line at its time: `Compaction: earlier records left the agent's context here; later re-reads are expected.`
  - Its summary text is not shown (Copilot CLI summary content; the Claude Code summary record after the boundary). The Claude Code summary record is not a Developer line and never the opening request.
  - A `session.compaction_start` shows nothing. A start without a later complete gives no line and restarts no count.
  - A Handoff given to the reviewer (R55) has the `artifact-reread` flag when, inside one use of the using skill in the reviewed Conversation, 3 or more reads of its artifact fall in one context: between two compactions, between the start of the use and a compaction, between a compaction and the end of the use, or anywhere in a use with no compaction. A compaction restarts the count; reads in different uses are never added together. A read is one tool call that reads the artifact, or a file inside a folder artifact.
  - The flag shows only in the reviewer's input, as one line for that Handoff: `Handoff re-read: <artifact> was read <n> times with no compaction between. Revisions after it was written: <r>.` `<artifact>` is the artifact path as R55 names it, `<n>` is the highest count in one context, and `<r>` is the number of commits that changed the artifact, or a file inside a folder artifact, after the Handoff's write and before the end of that use; `<r>` is shown also when it is 0. A Handoff without the flag gets no such line, so its revisions are not shown.
  - The flag is a hint for the reviewer, not an `Observation`: the reviewer decides whether a `restated or re-verified` efficiency `Observation` follows (R55). The Executive Summary, the Review Record, and its view show no flag.
- Examples:
  - Given 4 reads of `.workflow/sessions/context-2026-12-01-0907.md` in one `behavior-spec` use, with a compaction after the second, when the reviewer's input is checked, then it holds no `Handoff re-read:` line.
  - Given 3 reads of that Session after the compaction, when the reviewer's input is checked, then it holds `Handoff re-read: .workflow/sessions/context-2026-12-01-0907.md was read 3 times with no compaction between. Revisions after it was written: 0.`
  - Given a `behavior-spec` use with no compaction and 5 reads of that Session, when the reviewer's input is checked, then it holds `Handoff re-read: .workflow/sessions/context-2026-12-01-0907.md was read 5 times with no compaction between. Revisions after it was written: 0.`
  - Given that Session was committed by `brain-storm`, then changed by 2 commits before the `behavior-spec` use ended and by 1 commit after it, and the use read it 3 times with no compaction, when the reviewer's input is checked, then it holds `Handoff re-read: .workflow/sessions/context-2026-12-01-0907.md was read 3 times with no compaction between. Revisions after it was written: 2.`
  - Given that Session was changed by 2 commits after it was written and read 2 times in the use, when the reviewer's input is checked, then it holds no `Handoff re-read:` line and no revision count.
  - Given 2 reads of that Session in each of two `behavior-spec` uses of one Conversation, when the reviewer's input is checked, then it holds no `Handoff re-read:` line.
  - Given a Claude Code compact boundary followed by a summary record of 1,800 words, when the reviewer's input is checked, then it holds the `Compaction:` line and no word of the summary.
  - Given a `session.compaction_start` with no complete, and 3 reads after it, when the reviewer's input is checked, then it holds the `Handoff re-read:` line with `3 times`.
  - Given a Deep Review whose reviewer's input held a `Handoff re-read:` line, when the run is approved, then the Executive Summary, the Review Record, and its view hold no `artifact-reread` flag and no `Handoff re-read:` text.

### R113 - Copilot CLI mode
- Rules:
  - A Copilot CLI `session.mode_changed` shows the reviewer one line at its time: `Mode changed: <old mode> -> <new mode>.`
  - When any record of the Conversation ran in `autopilot` mode, the reviewer's instructions state: in `autopilot` mode, not stopping to ask the Developer is not a rule break by itself.
  - Each Copilot CLI pair on a `Ran on:` line (R104) shows its quote's active mode, and the Review Record keeps it (R106). A quote not found gives `unknown` for its pair. A Claude Code pair shows no mode.
  - No other skill reads the active mode in v1.
- Examples:
  - Given a `session.mode_changed` from `interactive` to `autopilot` at 09:30:00 and W1 quoting a main reply at 09:31:10 on `opus-5.5/high`, when the Executive Summary is written, then W1 shows `Ran on: main opus-5.5/high (autopilot)`, and the Review Record holds `autopilot` for W1.
  - Given a Copilot CLI Conversation with no mode change, when W1 quotes its main reply, then W1 shows `(interactive)`.
  - Given a Conversation whose only mode change is `autopilot -> interactive` at 11:00:00, when W2 quotes a record at 10:45:00, then W2 shows `(autopilot)`.
  - Given a Claude Code Conversation, when W1 is written, then its `Ran on:` line shows no mode.

### R114 - No notice during a run
- Rules:
  - No `notice:` line prints in the Conversation during a run. Every notice is listed only under `## Notices` of the draft Executive Summary at the Observation Review and of the written Executive Summary. In setup, `## Notices` ends the one-time Observation Review, before `## Unknown Record Types`.
  - Notices are: `notice: unrecorded-install: <version>` (R59), `notice: secret-removed: <n> quotes` (R64), `notice: quote-not-found: <W<n> or C<nn>> <time>` (R76), `notice: ste-check-failed: <n> sentences` (R60), `notice: seen-types-unreadable: <file>` (R109), and `notice: no-conversation-log: <Harness>`.
  - When a Harness has no Conversation Log for the Project Repo, the run continues with the other Harness, and the R74 lists and R79 candidates start with the line `No <Harness> Conversation Log for this Project Repo.` The same line prints before a R52 `nothing to review` line.
  - A run that writes no Executive Summary shows no notice, apart from that line.
- Examples:
  - Given no Claude Code Conversation Log for the Project Repo, when `/skill-review incubate` runs and is approved, then no output line starts with `notice:`, the lists start with `No Claude Code Conversation Log for this Project Repo.`, the Pool holds Copilot CLI Conversations only, and `## Notices` lists `notice: no-conversation-log: Claude Code`.
  - Given a workflow version with no install record, when the run shows its lists, then no `unrecorded-install` line shows; the written Executive Summary lists it under `## Notices`.
  - Given no Claude Code Conversation Log and an empty `incubate` Pool, when `/skill-review incubate` runs, then it prints `No Claude Code Conversation Log for this Project Repo.` and then `skill-review: nothing to review for incubate`.

### R144 - Human-facing docs are `Tracked Doc`s off the locked `Oracle`
- Rules:
  - `README.md`, `core/agents/README.md`, and `core/skills/skill-review/README.md` each have exactly one tag line (workflow-core R139), and it names `skill-review`. Slugs already on that line stay.
  - `skill-review`'s locked suites hold 0 assertions on the text of those three docs. A suite may read only the tag line.
  - A locked scenario that checked only such text is removed. A mixed scenario keeps its other assertions under the same scenario ID.
- Failure: one of the three docs has no tag line that names `skill-review`, or has 2 or more tag lines -> the locked suite fails and names the doc.
- Examples:
  - Given `README.md` with `<!-- tracked-doc: workflow-core, home-repo-workflow -->`, when R144 is delivered, then that one line reads `<!-- tracked-doc: workflow-core, home-repo-workflow, skill-review -->`.
  - Given the agent table in `core/agents/README.md` is reworded, when the `skill-review` locked suites run, then they pass.
  - Given `core/skills/skill-review/README.md` has no tag line, when the `skill-review` locked suites run, then they fail and name that file. (failure)

### R181 - Rules are read at the version the Conversation ran with
- Data:
  - A version is one `Personal.Workflow` commit, shown as 7 lowercase hex characters.
  - The rules at a version are the skill's `SKILL.md` and `user-interaction.md`, both as that commit holds them.
- Rules:
  - Place: a commit that holds `core/skills/` is from after the move, and both files are read from `core/`. In every other commit both files are read from `.github/`. One version never mixes the two places.
  - A Language Add-on skill's `SKILL.md` is read from `language-addons/` in every commit. Its question rules follow the place rule.
  - The version is the first of these that applies:
    1. The install record in effect at the Conversation's start, when its skill text equals the logged skill text, or when the Conversation Log holds no skill text.
    2. The newest commit on `main`, made at or before the time of the logged skill text, whose skill text equals it.
    3. None: the version is unknown.
  - Two skill texts are equal when they differ only in line endings, in frontmatter, or in text that the Harness adds around the skill's text (such as the base-directory line and `ARGUMENTS:`).
  - When step 2 gave the version, `## Not checked` holds `No install record matches this Conversation. Its version was found by its skill text, so the question rules may be newer.`
  - The reviewer never receives question rules from another version without a line in `## Not checked` that says so.
- Failure: the run continues in each case, and nothing else changes.
  - a version holds the skill's file at neither place, or its commit is no longer in the history -> that version does not apply, and the next step is tried.
  - the version is unknown -> the reviewer receives the logged skill text and the installed question rules. `## Not checked` holds `The skill version was not found, so the review used the skill text from the Conversation Log.` and `The question rules at that version were not found, so the review used the installed question rules.`
  - the version is unknown and the Conversation Log holds no skill text -> the reviewer receives no skill text, and the first of those two lines is `The skill version was not found, and the Conversation Log holds no skill text.`
  - the version holds the skill but no `user-interaction.md` at its place -> the reviewer receives no question rules, and `## Not checked` holds `This version holds no question rules, so none were checked.`
- Examples:
  - Given an install record from `a1b2c3d`, a commit from before the move, and a `pull-work` Conversation that started after that install, when its Deep Review runs after the move, then the reviewer receives `.github/skills/pull-work/SKILL.md` and `.github/user-interaction.md` as `a1b2c3d` holds them, and the header shows `Skill version: a1b2c3d`.
  - Given an install record from `b2c3d4e`, a commit from after the move, and a Conversation that started after that install, when its Deep Review runs, then both files come from `core/` at `b2c3d4e`.
  - Given a Review Record with no install records and a logged `incubate` text that equals the one in `c3d4e5f`, when its Deep Review runs, then the header shows `Skill version: c3d4e5f`, the question rules are those of `c3d4e5f`, and `## Not checked` holds the step 2 line.
  - Given an install record from `a1b2c3d`, a later hand-run Update Script with no install record, and a logged skill text that equals `d4e5f6a` and not `a1b2c3d`, when the Deep Review runs, then the header shows `Skill version: d4e5f6a`.
  - Given a commit that holds `incubate` under both `core/skills/` and `.github/skills/` with different text, when that commit is the version, then the reviewer receives the `core/` text. (boundary)
  - Given an install record whose commit holds `pull-work` at neither place, and a logged skill text that equals no commit, when the Deep Review runs, then the header shows `Skill version: unknown`, `## Not checked` holds both unknown-version lines, and the run completes. (failure)

### R182 - `/fix-cause` edits and tests the source under `core/`
- Data:
  - Expected test folders, in this order: `tests/`, `core/tools/workflow-check/tests/`, `core/tools/workflow-core/tests/`.
  - A test folder is missing when it does not exist, or when it holds no `.test.mjs` file at any depth.
- Rules:
  - A pick for a Workflow Core Part edits its source file under `core/`, and the Checkpoint's `Part:` line shows that path. A pick for a Language Add-on edits `language-addons/`.
  - No pick shows or edits a path under `.github/`, `.claude/`, or `.codex/`, or a file in the Home Repo. A `.github/` path in a Part's own text is a runtime path; its source is the same path under `core/`.
  - The checks of each pick (R70) are `workflow-check` from `core/`, and every `.test.mjs` file under `tests/` and under each `core/tools/*/tests/`.
  - `/fix-cause` and `/fix-cause undo` look for the expected test folders before they show a list, a statement, or a question.
  - The checks of each pick look for them again, before any suite runs.
- Failure:
  - a folder is missing at the start -> `fix-cause failed: missing-test-folder: <folder>[, <folder>...]`; the run stops, and nothing is written or committed in either repo.
  - a folder is missing at a pick's checks -> `check-failed: C<nn>: missing-test-folder: <folder>[, <folder>...]`; the edit is restored, nothing is committed for that pick, and it stays confirmed. The other picks continue (R70).
- Examples:
  - Given C02 confirmed for `pull-work` "Branch Landing", when its pick is approved and all checks pass, then one commit changes only `core/skills/pull-work/SKILL.md`, its subject ends in `(C02)`, and C02 is changed.
  - Given C02's pick, when the Checkpoint shows, then its `Part:` line names `core/skills/pull-work/SKILL.md`, not `.github/skills/pull-work/SKILL.md`.
  - Given a failing suite in `core/tools/workflow-core/tests/acceptance/`, when C02's checks run, then it prints `check-failed: C02: <reason>` and `core/skills/pull-work/SKILL.md` is as before the run. (failure)
  - Given `core/tools/workflow-core/tests/` was renamed in an earlier commit, when `/fix-cause` runs, then it prints `fix-cause failed: missing-test-folder: core/tools/workflow-core/tests/`, shows no list, and both repos are unchanged. (failure)
  - Given `core/tools/workflow-check/tests/` holds only support files and no `.test.mjs` file, when `/fix-cause` runs, then it stops with `missing-test-folder` for that folder. (failure)
  - Given a checkout of `Personal.Workflow` from before the move, when `/fix-cause` or `/fix-cause undo C03` runs there, then it stops with `missing-test-folder` and names both `core/tools/` folders. (failure)

### R219 - The 20 slowest `skill-review` acceptance test files move to locked unit tests
- Data:
  - The **20 files** are the `skill-review` entries with the highest `seconds` in the first committed `Slow Test List` (workflow-core R217), equal times by path. Later fills do not change the set.
  - A **locked unit suite** of `skill-review` lies in `tests/skill-review/unit/` (workflow-core R213).
  - A `Scenario` ID is the literal tag of a case, such as `[R64-07]` or `[Q-recognition-pool]`.
- Rules:
  - Each of the 20 ends as `moved` or `stays`, with the meaning and the approval of workflow-core R217. The `skill-review` modules that its cases test are narrowed first (workflow-core R215), so that the moved cases call only listed public functions.
  - **What a move keeps**: the rules of workflow-core R218. Each moved case keeps its `Scenario` ID, its input values, and its expected result, and the Developer approves each move Card at `Phase Review`. No case is removed or merged for speed.
  - **What moves**: a case that only varies the input of a rule, such as the text that R64 masks, the model ID that R103 shortens, or the sentence that the STE check counts. It also moves when the old case reads the result from a command's output: the outcome decides, not the way the old case reads it.
  - **What stays an acceptance case**: a case whose outcome is the layout of a printed line, an exit code or failure category, the content of a record or of the reviewer's input, or that nothing was written or committed.
  - Every command, failure category, and file layout that the 20 files proved before keeps at least 1 acceptance case. For R64 and R105, this holds for each output or file that must not hold a secret or a Model Setting.
  - `/skill-review`, `/skill-review setup`, and `/fix-cause` behave as before: the same output lines, questions, failure categories, and record files. A record written before the change is read as before.
  - The Cards of this requirement edit no module of another `Product`.
  - workflow-core R220's limit of one Card per `Phase` does not apply to the `Phase`s that deliver this requirement, as for workflow-core R218.
- Failure:
  - a `Scenario` ID of the 20 files that no passing case in `skill-review`'s `Oracle` holds afterwards, or a moved case with another expected result -> violates R219.
  - one of the 20 still `waiting` when the last `Phase` of this requirement completes -> the requirement stays in the `Plan`'s gap.
  - no valid `Slow Test List` -> `/work-planner` plans no move Card (workflow-core R217), and the requirement stays in the `Plan`'s gap.
- Examples:
  - Given the files with `[R64-07]` and `[R64-08]`, which only vary the masked text, and with `[R64-11]`, which proves that no file holds the secret, are among the 20, when `/pull-work skill-review` completes their move Card, then `[R64-07]` and `[R64-08]` pass in `tests/skill-review/unit/` with the same masked text as before, and `[R64-11]` still passes in an acceptance file.
  - Given one of the 20 only proves that `/fix-cause` leaves both repos unchanged after a failed check, when `/work-planner skill-review` presents `Phase Review` with the reason `connection between the command and two Git repositories`, then after approval its entry is `stays` with that reason.
  - Given a later full suite in which another `skill-review` file is slower than all of the 20, when `/work-planner skill-review` plans the next `Phase` of this requirement, then the set is still the same 20 files.
  - Given a move Card that would leave no acceptance case for the masked Executive Summary, when `/work-planner skill-review` prepares `Phase Review`, then one such case goes back to the acceptance file before the Card is presented. (failure)
  - Given a moved suite in which the case of `[R64-08]` has lost its tag, when `/pull-work skill-review` runs `Traceability` for the `Phase` that owns the move, then it fails and names `R64-08`. (failure)

## Quality Thresholds
- Recall -> the Deep Reviews of S5 and S1 meet their R75 examples, and the R56 Deep Review meets its example, in each known-answer run.
- False alarms -> the Deep Review of a clean Conversation chosen by the Developer has 0 Critical or High proposed `Observation` records that the Developer rejects at the Observation Review.
- Single-Critical path -> one approved Critical `Observation` makes its `Cause` confirmed, and the next `/fix-cause` offers it with `Confidence:` and tradeoff lines.
- Quote accuracy -> 100% of Executive Summary quotes are found in the Conversation Log at their stated time, or are named in a `quote-not-found` notice.
- Recognition -> every Pool entry and search candidate shows start time, Harness, opening request, and `models:`; every reason is one STE sentence of at most 20 words.
- Plain pick -> in one real run per Harness, 100% of printed pick-list lines appear in the run's message, and 0 question-form calls come before the pick (R102).
- Model Settings -> every approved Executive Summary has a `Models:` line and a `Ran on:` line on 100% of What went wrong entries; the reviewer's input holds 0 Model Settings (R105).
- STE -> sentences at most 20 words for `Change to consider:` lines, `Impact` reasons, and R74 and R79 reasons, at most 25 words elsewhere, paragraphs at most 6 sentences, outside quotes.
- Privacy -> 0 runs of 8 or more consecutive Conversation Log words in the Review Record or its view; every quote at most 25 words; 0 secrets matched by the R64 check in any record or commit.
- Cost visibility -> 100% of approved runs show a `Spend:` line; a Deep Review costs about 130K-330K tokens (2 probe runs), and no cap applies.
- Version found -> in `Personal.Workflow`, 100% of Conversations of either Harness whose logged skill text was installed from a commit on `main` show a commit in `Skill version:`, with or without install records (R181).
- Offline -> `/skill-review` completes with all network access off except the Harness's model traffic.
- Quiet run -> 0 `notice:` lines and 0 per-record Record Type lines print in the Conversation of a run; the only notice-like output is one R114 missing-log line per Harness.
- Unknown Record Types -> at most one row per Harness and Record Type; the R107 scan adds 0 model tokens to the `Spend:` line.
- No lost IDs in a move -> comparing the last commit before a move Card with the commit that completes it, 0 `Scenario` IDs and 0 expected results are lost or changed (R219).
- Slow files settled -> after the last `Phase` of R219, 20 of the 20 files are `moved` or `stays`, and 0 are `waiting`.

## External Constraints
- Copilot CLI Conversation Log (`~\.copilot\session-state\<id>\events.jsonl`, typed records such as `user.message`, `skill.invoked`, `system.message`, `subagent.*`, `session.usage_record`; a cost per request as `totalNanoAiu`; per-request `model` and `reasoningEffort` and `session.model_change` records; model IDs such as `claude-opus-5.5` and `gpt-5.4-nano-2026-03-17`; lines up to about 42,000 characters) - GitHub.
- Claude Code Conversation Log (`~\.claude\projects\<encoded folder>\*.jsonl`, subagents in separate files), undocumented, changing by version, the model (such as `claude-opus-5-5`) and reasoning effort on each model reply, token counts only and no cost, and without the Harness's own instructions - Anthropic.
- ASD-STE100 Simplified Technical English: sentence and paragraph limits; the approved word list is copyrighted and is not shipped or checked - ASD.
- Local evidence only; Home Repo writes only; the Home Repo has no remote, so records and their quotes live in its git history - the Developer.
- Reuse: `workflow-check` (R70), the Update Script and its workflow version (home-repo-workflow R36), the Home-layout signal `WORKFLOW_HOME` (ADR 0002), the existing Review Record and its install records, the `core/` source folder (home-repo-workflow R179), the `Tracked Doc` tag line (workflow-core R139), and `brain-storm`'s root branch list for Area values (R83) - existing Workflow Core.
- R219 is delivered under workflow-core R213-R215, R217, and R218: the kinds of test, listed public functions, narrowed modules, the `Slow Test List`, and what a move keeps. Those rules come first - `context-2026-12-28-2140.md`.
- An agent never changes an expected result that the Developer approved - `context-2026-12-28-2140.md`.
- Out of scope: the slow `skill-review` test files after the first 20, which belong to a later `Feature` - `context-2026-12-28-2140.md`.

## Product Interfaces
- `/skill-review [<skill> ["<statement>"]]` and `/skill-review setup`: lists, questions, output lines, notices, and failure categories in R52, R54, R59, R64, R65, R67, R74-R80, R84, R102, R109, R114, R181.
- `/fix-cause [undo C<nn>]`: offer list, Checkpoint, output lines, failure categories, and commit subjects in R68-R73 and R182.
- Executive Summary files: `<Home Repo>\skill-review\summaries\<YYYY-MM-DD-HHmm>-<Project Repo folder name>-<skill>.md`, layout in R60, R103, R104, R107, R113, R114, and R181.
- Review Record view: `<Home Repo>\skill-review\ledger.md`, layout in R60.
- Review Record: one file under `<Home Repo>\skill-review\`; its layout is left to planning.
- Seen-types file: one file under `<Home Repo>\skill-review\`, separate from the Review Record (R109); its name and layout are left to planning.
- Used from `workflow-core`, not owned here: `/work-planner skill-review`, `/pull-work skill-review`, and `slow-tests.mjs list` plan, deliver, and show the result of R219.

## Left To Planning
- Review Record layout for `Observation`, `Cause`, Area, `Impact`, confidence, and Model Setting data, and how the R84 removal is done.
- How each Harness's model and effort records, model and effort commands, and their replies are found and tied to quote times (R104), and how they are kept out of the reviewer's input (R105).
- How the run makes its message hold the printed lines and avoid a question form on each Harness (R102).
- How the triage ranking and its reasons are made (script, model, or both), within R74's output rules.
- How each Harness's working folder, skill use, subagents, `resumed` state, token counts, and AIU are found, and how extra spend is estimated.
- How the reviewer reads long Conversation Log lines and large logs in full, and which model it runs on.
- How the logged skill text is found in each Harness's Conversation Log, and how it is compared with the commits on `main` (R181).
- How a Handoff's using end is found to have read its artifact, how one read is matched to the artifact and how a revision commit is found (R112), where the `Handoff re-read:` line sits in the reviewer's input, and how proposed `Cause` matches to existing `C<nn>` records are made without showing the reviewer the Review Record.
- How the confidence score is produced, within R69's format.
- How the targeted search ranks by meaning and decides that nothing matches.
- How the STE check, the secret check, and the quote lookup are built.
- How setup finds the S1-S6 reviews, their stated times, findings, and Signal Tracker rows inside `docs/research/incubate-session-review.md`.
- How `/fix-cause` runs its suites, and how an undo follows a file from its path before the move to its path under `core/` (R72, R182).
- The seen-types file's name and layout, and how a Harness's form answers, interrupts, compactions, and mode changes are found in its Conversation Log (R109-R113).
- Which already-recognized Record Types are `ignore` under R108's rule, and how a tool result that only repeats a form answer is found (R110).
- How the R113 `autopilot` rule is given to the reviewer within R75's input.
- How the 20 files are grouped into Cards and `Phase`s, how the moved suites are named, and which `skill-review` modules are narrowed or split, such as those whose functions read a Conversation Log file (R219).

## Assumptions
- R219: the set of 20 is fixed by the first committed `Slow Test List`, ordered by a file's total time - workflow-core R218 fixes its 40 files the same way, and a new slow file would otherwise move the target.
- R219: each output or file that R64 or R105 protects keeps its own acceptance case - a unit case proves that a text is masked, but not that the command masks it before it writes that file.
- R219: `/skill-review` and `/fix-cause` do not change, and older records stay readable - the session asks only for faster tests, and the Home Repo already holds records.
- R219: no module of another `Product` is edited - R145 of the same session keeps fixes in the active `Product`, and today no `skill-review` module imports one from another `Product`, and its test files test no such module.
- R219: R220's limit of one Card does not apply - with one Card per `Phase`, the 20 files could need many `Phase`s, and workflow-core R218 has the same exception.
- R181: the logged skill text decides the version, before an install record that disagrees with it, and also when there is no install record - on 2026-12-19 the Review Record held 0 install records, so every review showed `unknown` and used the installed question rules. In the local logs, all 60 skill uses equal a version on `main`, and the session wants each Conversation reviewed against its own rules.
- R181: step 2 takes the newest equal commit, and `## Not checked` says so - the installed commit can be an older one with the same skill text. In 49 of the 60 uses only one version of the question rules was possible; in the other 11 they can be newer than the installed ones.
- R181: a skill file at neither place is handled as a version that was not found, and the run continues - R75 already reviews with the Conversation Log's text, which is the text that ran.
- R181: the installed question rules are used when the version is unknown, with a line in `## Not checked` - this is what the review does today, and the line lets the Developer weigh a finding about a question rule.
- R181: `core/skills/` in a commit sets the place for both files - the Update Script of such a commit installs only from `core/` (home-repo-workflow R36).
- R182: the missing-folder check runs before the list and again at each pick - the session says `/fix-cause` stops, and an early stop saves the Developer a Checkpoint; a pick's own edit can remove a folder later.
- R182: the check also stops `undo`, which runs no suite - a missing folder most likely means a checkout from before the move, and its Update Script would install the older workflow.
- R182: a folder with no `.test.mjs` file counts as missing - it skips its tests just as silently, and Git keeps no empty folder.
- R182: the expected folders are the three that `/fix-cause` tests today, at their new paths - the session names no others.
- R72: a fix from before the move is undone at its new path, and one that added, deleted, or renamed a file stops as `revert-conflict` - in a scratch repository, Git placed an edit correctly after the folder move and reported a conflict for an added or deleted file. With another Git setting it put a deleted file back under `.github/` with no message, so the spec fixes one outcome.
- R73: the `not-personal-workflow` check stays as it is - `missing-test-folder` already stops a checkout from before the move, with a clearer reason.
- R144: `core/skills/skill-review/README.md` carries a tag line although workflow-core R139 counts Markdown under `core/skills/` as agent-read - the session names this file, and R139 does not forbid a tag line there.
- R144/R67: no locked suite reads the R144 docs for `/review-incubate` - the later session takes those docs off the locked `Oracle`.
- R114: notices are listed only in the Executive Summary, so a run that ends without one shows none; the missing-log line also prints before `nothing to review` - Q13 keeps only notices that change what the Developer does, and a missing log explains an empty Pool.
- R109: an unreadable seen-types file flags every row `yes`, adds a notice, and is written again on approval - the flag is a hint, so blocking the review would cost more than a false `yes`; git history keeps the old file, as for the view (R60).
- R109: an approved R78 setup also adds its listed pairs to the seen-types file - the session puts setup under the same rules as a review run, and its one-time Observation Review shows the table.
- R65/R75: `unknown` records are not shown to the reviewer - their content cannot be checked for Model Settings, which R105 forbids, and R107 already shows the Developer that they exist.
- R65: an unparseable line counts as `(unreadable)`, but a last line with no line end is skipped - R65 forbids silent skips, and a running Conversation's last line is often half-written.
- R107: `New: yes` rows come first, then Harness, most records, and A-Z - the new flag is what the Developer acts on; the other keys keep the order stable.
- R107: `Logs` counts files, with each Claude Code subagent file on its own - a file is what the Developer can open, and the session's Accept counts logs.
- R110: a structured answer shows as recorded compact JSON, and the correction check reads only its text values - word for word keeps the R76 quote lookup working and matches R105; keys such as `decision` are not the Developer's words.
- R110: one line per question, with the Claude Code header when present, and a Developer note appended - a Claude Code form asks up to several questions in one call, and a note is the Developer's own words.
- R110: an answer is shown once, and a form answer never opens a skill use - a repeated tool result costs reviewer tokens; R74's opening request is the first typed message.
- R111: both Claude Code interrupt texts are the same interrupt, and an `abort` with another reason is a turn end with no correction signal - the session's default; local logs show only `user_initiated`.
- R112: only a completed compaction shows a line and restarts the count, and any compaction in the use restarts it - a start without a complete did not replace the context; compactions are rare, so one rule is enough for a reviewer hint.
- R112: the `artifact-reread` flag shows only in the reviewer's input, as a plain fact line - the session pairs the count with the reviewer's compaction line, and R55 makes `restated or re-verified` the reviewer's judgement; no requirement has the Developer act on the flag, so the view and Review Record keep none.
- R112: a read is one tool call, counted per use of the using skill, and the line shows the highest count in one context - this keeps the current Handoff check's per-use count of 3 or more reads; artifact size stays unshown, because no requirement asks for it.
- R112: the re-read line also shows the revision count, set by the Developer at the assumption review; only on a flagged Handoff, counting commits from the write to the end of the reviewed use, 0 included - the count explains extra reads, a commit after the use cannot explain them, and a fixed form keeps the line testable.
- R113: the active mode follows log order, starts as the first change's old mode, else `interactive`, and Claude Code pairs show no mode - local logs show both `interactive -> autopilot` and `autopilot -> interactive`; the session says Claude Code has no equivalent.
- R113: the `autopilot` rule is given only when the Conversation ran in `autopilot` - it is not needed otherwise, and the reviewer's input stays smaller.
- R114/R60: the STE notice reads `notice: ste-check-failed: <n> sentences` - every `## Notices` line then has one `notice: <category>:` form.
- R109: the seen-types file holds Record Type values, which R64's no-copied-text rule does not cover - they are Harness keys, not message text.
- R81: High, Medium, and Low are worded as results for the work (rework needed, extra cost with a correct result, no effect), with AIU bands of 350-1,399, 35-349, and below 35 - the session rates bad outcomes on the work, not agent behavior; the bands are a quarter and a fortieth of the Critical line, and the P06 `pull-work` review shows single wastes of about 1-17 AIU, which stay Low or Medium.
- R81: the most likely result sets the `Impact`, and a tie goes to the higher level - the session says "its most likely bad outcome"; the higher level keeps a near-Critical outcome from waiting for a second `Observation`.
- R82: the Critical items get concrete examples (caught or acted-on invented replies and false denials for lost trust; skipped Checkpoints and loops for lost control) - S5's invented replies and false denial are the session's lost-trust case, and the incubation's loop is its lost-control case.
- R82: Claude Code tokens convert at the same model's rates from the newest Copilot CLI log, else show `AIU unknown` and skip the budget item - the P06 review read per-model rates from that log; guessing a rate for an unseen model could make a false Critical.
- R69: the score is a whole percent naming the skill Step, the rest names at least one other source, and the track record counts earlier improved and unchanged fixes, overall and within 20 points - the session requires the score to name the Step and what the rest stands for; comparing the score with Recheck results only needs the settled outcomes.
- R69: the offered score is stored and shown again as `(offered at <n>%)` when the `Cause` settles - this is how Recheck results confirm the score without a new measure.
- R84: `Cause` IDs are `C01` onward and `Observation` IDs continue from `O13` - old IDs are never reused, and the `O` prefix stays with the `Observation` term.
- R78: a Developer-side finding is proposed only when traced to a workflow part, with outcome `Developer note` - a `Cause` lives in a workflow part, and R57 already has the `Developer note` outcome.
- R78/R59: a Signal Tracker commit with no install record counts as installed at its commit time - those `incubate` sessions ran in `Personal.Workflow` itself, where a commit is in effect at once.
- R78: a Signal Tracker row marked as a confirmed model habit (such as the Gemini routing menu) proposes its `Cause` dismissed `model habit` - the document already settles it, and the Developer can change it at the review.
- R78: setup writes no Executive Summary and commits only records - it is not a Deep Review, and its whole output shows at its Observation Review.
- R83: misses pair only within one asking skill, and two Area values on the same miss never pair - a `question gap` is against the asking skill, and one miss alone cannot show a pattern.
- R83: a later miss with the same Area joins the existing `question gap` - a second `question gap` for the same Area would split its count.
- R58: one Deep Review adds at most 1 `Observation` per `Cause`, keeping the higher `Impact` when the blind report and the Recheck both show it - a chance to recur is one Conversation, and the higher `Impact` keeps a Critical from being lost in a merge.
- R58: `not recurring` after 3 `no` Recheck answers in a row - one more than the 2 clean chances for improved, because no change explains the absence; a later `Observation` returns it to watching, since a recurrence disproves the dismissal.
- R58: an `Observation` traced to an improved `Cause` starts a new watching `Cause` - the improved result stays visible, and the new `Cause` still confirms at once when Critical.
- R55: when evidence cannot set a side, the `Observation` is traced to one `Cause` in each skill, and both count it - the session allows several `Cause` records per `Observation`, which replaces the old "names both skills".
- R60: the Verdict word is the highest `Impact`, and entries are ordered by `Impact` - this matches `/fix-cause` order and replaces `serious` and `minor`.
- R60: Developer changes to `Impact` or `Cause` show only under `## Review Record changes` - the blind part must equal the locked report.
- R60: an STE check failure proposes a Low `Observation` against `skill-review` - it breaks a wording rule with no effect on the result.
- R54/R75/R78: the S1 and S5 known-answer Deep Reviews run before the setup marks them `deep` (or on fixture copies of their Conversation Logs) - R54 needs S5 in the Pool, and R78 removes S1-S6 from it.
- R76: Recheck cap of 10 `Cause` records - today's largest set for one skill is 2, so the cap only guards growth; watching ones are ranked by `Impact` first, so a Critical is not dropped.
- R76: every quote is looked up in the Conversation Log, and an unfound Recheck quote counts as `no` - the incubation verified 17 of 17 quotes this way, and an invented quote is the very failure the review hunts.
- R74: `R` starts the Deep Review at once - a second choice would let memory filter the random pick, which exists to reach Conversations that look normal.
- R74/R54: a 15-minute idle gap sets both active time and running Conversations - S5 had 7 typed messages in 66 minutes, and `d4acac2d` showed 1,422 minutes of wall time against 6.6 active, so wall time misleads.
- R64/R74/R79: every quote is at most 25 words - the same limit as an STE sentence; the verified Deep Review quotes were short phrases such as "I'm feeling pressure".
- R77: the actions are change `Impact`, change `Cause` or match, change side or Area, `dismiss`, `reject`, change a Recheck answer, follow-up questions, and `approve all`; state changes update before approval - the session lists these actions, and the Developer must see what a Critical change triggers.
- R77/R52: a run stopped before approval writes nothing, and the Conversation stays in the Pool - the session writes records only after the Observation Review.
- R78: setup is `/skill-review setup` in `Personal.Workflow`, matches by named ID or start time within 5 minutes, and leaves an unmatched review unmarked - the hand reviews live in `Personal.Workflow`, and the incubation matched S1-S6 by start time.
- R79/R80: at most 3 candidates; `deep` candidates show without a number - the same size as each R74 list, and R80 must name the earlier review.
- R52: the Pool stays limited to the Project Repo where the run starts, and skills with a Pool are listed alphabetically - carried from R52 and R63's reading scope; alphabetical order is stable for recognition.
- R55: a Handoff artifact is given as committed before the using Conversation started - that is the version the using skill could read.
- R60: the Review Record view (`ledger.md`) is still rewritten after each approved run, in STE - no session removed the view.
- R63: reads extend to the local `Personal.Workflow` history for rule text at a version - R75 needs the rules at a version, and the constraint is local evidence only.
- R68: offers include confirmed `question gap` `Cause` records, ordered `Impact`, then count, then oldest ID - the session orders by `Impact`; the tiebreaks are stable.
- R70/R72: commit subjects end in `(C<nn>)` or read `revert(<part>): undo C<nn>` - `git log --grep C<nn>` then finds every commit for a `Cause`.
- R72: a commit counts as shared when any other `Cause` records it, in any state, as its latest or an earlier change commit - the revert removes that `Cause`'s change whatever its state; only the R78 setup can create a shared commit, because R70 commits each pick alone.
- R72: `shared-commit` is checked before the approval and wins over `revert-conflict` - an undo that cannot happen asks nothing, and the commit stays shared even when its conflict is gone.
- R68: newest means the highest `O<nn>` ID, an older sentence is shown before `none recorded`, and a Recheck `Observation` gets no sentence - IDs are assigned in order (R84), and an older sentence for the same `Cause` still tells the Developer what to change.
- R78: every proposed setup `Observation` gets a `Change to consider:` sentence - it matches each blind-report entry (R60), so `/fix-cause` can describe the fixes for `Cause` records that setup creates.
- R58/R61/R64: a merged `Observation` keeps the blind report's sentence, and the Review Record stores each sentence under the R64 text limits - a Recheck answer has no sentence, and a run reads only the Review Record (R61).
- R68/R72: `/fix-cause` stops on a dirty `Personal.Workflow` tree; on a failed check it restores the edit - a clean start means only the skill's own edit is discarded.
- R72: undo reverts the latest unreverted change commit in any state - an unchanged `Cause` returns to confirmed with its commit still in place.
- R59: an install made outside `/fix-cause` only prints `unrecorded-install` - the Update Script's version record holds no source commit.
- R63: "no network" excludes the Harness's model traffic - the model cannot run offline.
- R66: the suggestion prints only in the Home layout - in the copy layout `/skill-review` stops (R67).
- R102: an answer outside the shown choices repeats a short prompt and starts nothing - the session forbids defaults, so the run cannot guess; one plain prompt keeps the pick the Developer's.
- R74/R79/R103: model names drop `claude-` and a trailing date and turn a `-` between digits into `.` - Claude Code logs `claude-opus-5-5` and Copilot CLI logs `claude-opus-5.5` for the same model, so full parity needs one shown name.
- R74/R79/R103: a missing model or effort shows `unknown`, and `none` shows as recorded - Copilot CLI logs some models (such as `gpt-5.4-nano`) with no effort; `unknown` keeps every field filled and testable.
- R74/R79: list entries show the main session's Model Settings over the whole Conversation, not only the skill use - the Deep Review reads the whole Conversation (R75), and R103 shows the same Conversation.
- R103: a subagent name that ran several times shows once with `(<n> runs)` - planning Conversations start many subagents of one name, and one line each would hide the main session.
- R104: a quote from a non-model record takes its agent's next model reply's Model Setting - that reply is the turn the quoted message started.
- R104: `Ran on:` also shows on `seen` and `partial` Recheck answers - they become `Observation` records, and R104 covers each `Observation`.
- R105: `/fast` and its reply are left out like `/model`, set by the Developer at the assumption review - fast mode can change the model, and no local log shows whether its reply names one, so leaving it out keeps the reviewer blind.
- R105: `/model` and `/effort` commands and their replies are Model Settings and are left out whole, also with no arguments - the session says Model Settings never reach the reviewer, and the command line names the same value as the model-change record that is left out; local Claude Code logs record `/effort` with `medium` and the reply `Set effort level to medium ...`.
- R105: other text the Developer or an agent wrote stays word for word even when it names a model - R75 requires every record in full, and changing written text would change the evidence; a command is a Harness setting, not a message to the agent.
- R106: the Review Record view shows no Model Setting, and older `Observation` records stay without one - the session keeps v1 data in the Review Record only, unread by other skills.
