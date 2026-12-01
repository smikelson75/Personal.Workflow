# Incubation - Skill Review Conversation Log Record Drift

Status: graduated
Started: 2026-11-26
Updated: 2026-11-30

## Spark
- The first real `/skill-review` run ended its Executive Summary with 10 `unknown-record` notices and "5282 more notices not shown." (`workflow-home/skill-review/summaries/2026-11-26-2051-Personal.Workflow.md`).
- The 2026-11-30 work-planner review (`workflow-home/skill-review/summaries/2026-11-30-2127-Personal.Workflow-work-planner.md`) listed 362 `unknown-record` lines with no cap: 362 of its 526 lines. The Developer could not tell what happened or whether it mattered.

## Current Mental Model
- The notices come from the pool step. It scans every Conversation of the Project Repo, not only the reviewed one, and writes one notice per line whose type is outside `COPILOT_TYPES` / `CLAUDE_TYPES` (`.github/tools/skill-review/src/pool.mjs:101-105`, `logs.mjs:82-143`). The spec requires each one to be listed (`.workflow/specs/skill-review-spec.md:213`). Of the 362, only 1 came from the reviewed Conversation.
- The 362 lines are 16 distinct types. Most first appear in Oct 2026 logs, so they are long-standing gaps in the known-type lists, not new drift.
- Recognizing a type only silences its notice. It does not make the review read the record. So each type needs a deliberate decision: **ignore**, **use**, or leave **unknown**.
- The last summary line, `STE check failed: 3 sentences`, is a separate, legitimate notice (`skill-review-spec.md:171`).

```text
 all Project Repo Conversations
        │  each line checked against the known-type lists
        ▼
 type ──► Ignore  : recognized, not shown, not read
      ├─► Use     : recognized, read by the review (meaning decided in brain-storm)
      └─► Unknown : counted in the summary table, flagged "new" the first time seen
                         ▼
 Executive Summary, bottom: ## Unrecognized Records
 | Harness | Type | Count | Logs | New since last run |
```

### Classification of the current types (local scan of `~/.copilot/session-state/` and `~/.claude/projects/`, plus SDK schema)

| Bucket | Type (local count) | What it holds | Why this bucket |
| --- | --- | --- | --- |
| Ignore | `system.notification` (201) | Runtime notice, e.g. a shell or agent finished | System-injected; not a user turn |
| Ignore | `session.binary_asset` (43) | Content-addressed image bytes | Payload only |
| Ignore | `session.warning` (1) | e.g. `image_limit` | No skill or turn effect |
| Ignore | `session.mode_notice_delivered` (36) | Mode notice shown to the model | Bookkeeping |
| Ignore | `session.task_complete` (88) | Autopilot `task_complete` summary | End of an autonomous run; not a user turn |
| Use | `abort` (60) | `reason: user_initiated`, … | Ends the in-flight turn |
| Use | `human_response.recorded` (178) | The Developer's typed answer to a runtime question (`ask_user`) | Not a `user.message` per schema, but it is the Developer's own words and a quote source |
| Use | `session.compaction_start` / `_complete` (90 / 90) | Earlier messages replaced by `summaryContent` | Re-reading after compaction is not waste; a skill's text may have left context |
| Use | `session.mode_changed` (36) | `interactive` → `autopilot` | Changes what "asking the Developer" looks like |
| Unknown | `instruction.update_delivery` (14) | `deliveryId`, `updateCount`, `outcome` | Not in the SDK schema (only `instruction.update`) |
| Unknown | `session.permission_grants_recorded` (2) | `urls` | Not in the SDK schema |
| Unknown | Claude Code `derived-from` (5), `bridge-session` (4), `continued-in` (3), `data-flow-incomplete` (1) | Session links and a data-flow code list | No public docs found; `continued-in` hints one Conversation spans several logs |

## What Fits vs. What Clashes

| Dimension | External / Initial Idea | Our Context & Take |
| --- | --- | --- |
| Notice granularity | R65: one notice per unrecognized record | Buries the signal (362 lines). Replace with one aggregate table: a spec change to R65 |
| New-type handling | Research and classify each new type during the run | Rejected for now. Flag it "new" in the table; the Developer researches it later through normal development |
| Known-type lists | One flat allowlist means "seen" | Clashes: being on the list silences a type but nothing reads it. Split into ignore vs. use |
| Published format | GitHub SDK `session-events.ts` as the source of truth | Lags the file: `instruction.update_delivery`, `session.permission_grants_recorded`, `skill.invoked_ref` are absent. Claude Code types are undocumented |

## Tensions & Tradeoffs
- R65 currently promises every unrecognized record is named. The table drops line numbers and Conversation IDs; the review still continues.
- "Use" needs a meaning per type (e.g. `abort` as a turn end, `human_response.recorded` as a quotable Developer answer, compaction as a context boundary for waste judgments). That is requirements work.
- "New since last run" needs the previous run's type set to compare against.
- **Simplest 80/20 baseline:** this framing. The heavier per-invoke witness alarm from the 2026-11-26 session is deferred.
- **Assumptions to verify:**
  - None of the 12 Copilot CLI types marks a skill invoke (SDK schema: `skill.invoked` is the marker). So skill detection was likely unaffected on 2026-11-30. Not checked against the invokes themselves.
  - SDK line references are from `github/copilot-sdk` main on 2026-11-30, not pinned to a commit.
  - Earlier finding (2026-11-26), still open: `skill.invoked_ref` reloads are not treated as use starts (`uses.mjs:26`). 26 of 109 refs fall inside another skill's use, mislabelling about 7,000 lines.

## Sources
- [github/copilot-sdk `session-events.ts` (main)](https://github.com/github/copilot-sdk/blob/main/nodejs/src/generated/session-events.ts): generated union of CLI events. Documents `abort` (#L10670), `human_response.recorded` (#L17890, "not a user turn"), `system.notification` (#L12944), `session.task_complete` (#L6622), `session.binary_asset` (#L12690), `session.mode_changed` (#L4009), `session.mode_notice_delivered` (#L4063), `session.compaction_start` / `_complete` (#L5774 / #L5958), `session.warning` (#L3585), and `instruction.update` (#L12868). Every event may carry `ephemeral`.
- [github/copilot-sdk `session-events.ts` @ b2eddd5](https://github.com/github/copilot-sdk/blob/b2eddd51447daf6a9887b1d5b96787d415069aa2/nodejs/src/generated/session-events.ts): `skill.invoked` and its `trigger` values; no `_ref` types.
- [github/copilot-cli changelog](https://raw.githubusercontent.com/github/copilot-cli/main/changelog.md): only the autopilot `task_complete` tool is mentioned (lines 3137, 3165, 3689); no introduction dates for the event types.
- [anthropics/claude-code CHANGELOG.md](https://github.com/anthropics/claude-code/blob/main/CHANGELOG.md): no mention of `derived-from`, `bridge-session`, `continued-in`, `data-flow-incomplete`.

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** stop printing one notice per unrecognized log line. Classify every record type as ignore, use, or unknown. Show only the unknown types, as a count table at the bottom of the Executive Summary.
- **Keep:**
  1. Unknown records appear as one table at the bottom of the Executive Summary: Harness, Type, Count, Logs, and New since last run. Per-line `unknown-record` notices go away (R65 change).
  2. A type first seen in this run is flagged "new" in that table only. No research during the run.
  3. The current types are classified as in the table above. Ignore types leave the table. Use types are read by the review. Unknown types stay in the table.
- **Reject or defer:** automatic research of new types during the run (model cost). The per-invoke witness alarm (deferred). The `skill.invoked_ref` mislabelling fix (separate work, see Assumptions).
- **Questions for brain-storm:**
  - What "use" means for each Use type in the Deep Review: turn end, quotable answer, context boundary, mode.
  - How "new since last run" is remembered across runs.
  - Whether the Pool step should still scan every Conversation of the Project Repo for the table, or only those it pools.
- Handoff: `/brain-storm from .workflow/incubations/skill-review-log-record-drift.md`
