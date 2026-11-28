# Incubation - Skill Review Depth

Status: incubating
Started: 2026-11-26
Updated: 2026-11-28

## Spark
- The new `skill-review` summaries show almost nothing. The old hand-run `/incubate` reviews ([incubate-session-review.md](../../docs/research/incubate-session-review.md)) surfaced problems the Developer had not thought of and led to real skill fixes. The Developer knows the skills are not perfect, so a quiet summary means the review is blind, not that the skills are clean.
- We are trying to understand what changed between the old and new review, and what a review that "looks under the covers" would need, including for Handoffs and `pull-work` tuning.

## Current Mental Model
- **The new review trades recall for cheapness.** The model may only open log lines a script flags. The script has four flags (`tool-error`, `long-message` > 4000 chars, `many-questions` ≥ 5 form calls, `user-correction` regex on the message start), at most 5 per use, shown ±1 line. Observed in `workflow-home/.workflow-core/tools/skill-review/src/signals.mjs` and `slice.mjs`.
- **What was lost was thoroughness:** a full read of both sides of the log, against the skill's own rules, with quotes and timestamps as evidence, and a tracker across sessions.
- **Our mission's own token definition favours depth.** Useful tokens are the ones that change decisions, not the cheapest ones.
- **Counts catch loud failures, not quiet ones (tested 2026-11-28, see Evidence).** Triage from counts and sums reliably points at sessions that failed loudly (forms, volume, errors). It did not put S5 (hallucinated user replies, a false denial) in the top 2 on any column set. A hallucination lives in what was said; no count or fixed word list caught it.
- **The deep review replaces today's `skill-review` pass; the flag review is dropped** (Developer, 2026-11-28). Today's pass also reviews the four Handoffs from flagged lines (observed in the skill file). **Handoffs become part of the deep review of the receiving skill's session** (Developer, 2026-11-28): the reviewer reads the artifact the session received next to how the session used it. Implications (inferred): a Handoff is reviewed only when its receiving session is picked, and `incubate` deep reviews have no incoming Handoff.
- **Current leaning: the Developer picks, helped by two short lists and a random option** (the Developer's proposal, 2026-11-28). No perfect hallucination detector exists, so selection is shared with the Developer and with chance:

```text
 all uses of <skill>, Claude + Copilot
   minus sessions already reviewed for <skill>
        │
        ├── List 1  TRIAGE   top 3 by the best count-based triage, each with "why picked"
        ├── List 2  TOKENS   top 3 by tokens used, most first
        │
        ▼
 Developer picks:  a number from either list   OR   "random" (from either list)
        │
        ▼
 DEEP READ (fresh reviewer, full log, the skill's rules at that commit)
        │
        ▼
 RECORD  Observations -> existing Ledger (keep apply/undo lifecycle)
```

## What Fits vs. What Clashes

| Dimension | Old review (by hand) | New `skill-review` | Our take |
| --- | --- | --- | --- |
| What the model reads | Full log, both sides | Flagged lines ±1 only | Restore full reads for selected sessions |
| Who selects | The Developer, by memory | The script's flags | Two short lists + Developer pick or random |
| Checklist | The skill's own rules as hard signals | None; 4 generic flags | Restore rules-as-signals at the session's commit |
| Evidence | Quotes, timestamps | ≤ 20-word STE, no quotes | Rethink the privacy trade; quotes were the evidence |
| Trend | Per-session tracker | Improved/Same with nothing to compare | Needs a tracker of some kind |
| Flag review (4 flags, ±1 line) | None | Present | Drop; the deep review replaces it |
| Ledger, apply/undo | None | Present | Keep |
| Handoff pairs | None | Reviewed from flagged lines | Part of the receiving session's deep review |
| Metrics (tokens, compaction, cost) | Hand-counted | Not read at all | Script it; it is also List 2 |

## Evidence Gathered
### 2026-11-26/27
- **Last `incubate` session:** 8 user turns, flags only on 2 tool errors. The reviewer never saw "I would need to understand more about what these records are describing" or "I honestly don't know what that means". Observed by re-running read-only `prepare incubate`.
- **All 12 Ledger Observations have `Side: none`.** 10 are tool/plumbing slips; the one conversation finding (O10) came from the Developer.
- **Copilot `pull-work` logs (72 sessions):** all 4 compactions were on Sonnet at about 160K of a 200K window. Opus never compacted. Main vs. subagent was split by `agentId`, not verified as complete.
- **Deep read of P06 `pull-work`** ([pull-work-session-review-p06.md](../../docs/research/pull-work-session-review-p06.md)): two spec → plan misses (W5, W6) caused the costliest rework; compaction at 161K was followed within 47 s by a denied locked-test edit and `git add -A` (causal link inferred); `repo-scout` skipped; no `hook.start` events in subagents.

### 2026-11-28 triage probe (session run under the Assumption Rule)
- **Paper replay (inferred only):** of the hand findings in S1–S6 and P06, triage would keep about 24 spend/shape findings and almost none of the rule/judgement findings that led to fixes.
- **P1 logs (observed):** 10 Copilot sessions invoked `incubate` (script over 439 `session-state` folders, typed `/incubate` or `skill` call). S1–S6 match the review's start times: `bc4d62d8`, `8dcf5bf8`, `8a1dfca9`, `303d1328`, `1e67d797`, `aded70fc`. Decoys: `d4acac2d`, `5f979475`, `8b3edef2`, `120ba52f`. `8b3edef2` and `120ba52f` were already hand-reviewed in [skill-review-design-miss.md](skill-review-design-miss.md), so only 2 decoys were clean.
- **P2 fields (observed):** tokens, reasoning, cache, cost, model, subagents, tool errors, `ask_user`, timestamps all present in `session.usage_record` and other events. No compaction event in any of the 10.
- **P3 numbers (observed, via a fixer agent):** `ask_user`, models and most token counts within 5% of the hand counts. Two rule defects found and reported, not tuned: (a) every typed user message carries `parentAgentTaskId`, so excluding it zeroed typed turns (Developer approved deleting that clause); (b) each log has one `skill.invoked`, so `skill-review`'s use window runs to end of log and takes in resumed sessions (wall time up to 1,421 min; S3 input 2.20M vs 1.57M by hand).
- **P4 blind pick (observed):** 9 fresh Sonnet pickers, one per pre-registered column set (all, drop each of 7 groups, one biased "guess" set), each read only `columns.md` and its own shuffled A–J table. Pass rule (Developer): S5 in top 2 and S1, S2 above every decoy.
  - **0 of 9 sets passed**, under both decoy readings. S1, S2 ranked 1–2 in all 9. S5 ranked 3rd in 7 sets, 6th without conversation columns, 7th without token columns.
  - Every top-2 reason cited `ask_user` forms (S1 13, S2 9) or volume. No picker wrote a reason about S5.
  - Not pre-registered, so a lead only: the top 3 were exactly S1, S2, S5 in 7 of 9 sets (about 1 in 120 by chance).
  - Confound: the sessions ran under different skill versions (`ask_user` banned from `c6fcbb3`, S3 on) and models, so form counts measured the version as much as the failure.
- **Confusion scan (observed):** 29 pre-registered pushback phrases over typed user messages in the same 10 sessions. S5 got 0 hits; only S6 got 1. The Developer did flag S5 in chat ("Where these questions for me?", per the review), but in their own words, which a fixed list cannot predict.
- Probe scripts and tables were throwaway, kept only in the session's job temp folder.

### 2026-11-28 (later) neutral-brief re-run and Claude Code token probe
- **Old picker brief (observed in last session's transcript):** it listed incubate's rules, including "avoid multiple-choice forms (`ask_user`)".
- **Side-by-side re-run (observed):** same all-columns table, same pass rule, two fresh Sonnet pickers. The Developer chose to re-run the old brief alongside the neutral one, so one run's noise could be seen.

  | Brief | Top 3 | S5 rank | Pass |
  | --- | --- | --- | --- |
  | Old (last session) | S1, S2, S5 | 3rd | no |
  | Old (re-run today) | S1, S2, S5 | 3rd | no |
  | Neutral (no rule list) | S1, S2, S6 | 6th, below two decoys | no |

  - The old brief gave the same order twice (observed, 2 runs). The neutral brief ran once.
  - "The rule list steered pickers away from S5" is not supported. Without it S5 fell from 3rd to 6th (observed, one run). Inferred reason: rules such as "answer the developer's questions" gave S5's numbers a meaning; without them the picker ranked by volume.
  - The neutral picker still led both top-2 reasons with the form counts, which it was never told were banned. The pull to S1 and S2 comes from the table, not the brief.
- **Claude Code per-use tokens (observed):** 11 Claude Code transcripts ran `/incubate`. Every assistant reply carries input, cache-write, cache-read, output and thinking tokens and the model. One reply is logged once per content block, so it must be counted once per reply. A per-reply skill tag exists but marks only some replies of a use, so it is not a use boundary.
- **Use window in Claude Code (observed, corrected):** each of the 11 transcripts holds exactly one typed `/incubate` and no other typed skill command (two end with `/exit`), so every use runs to end of log. A first pass wrongly reported 3 transcripts ending at a second command: it matched `/incubate` quoted inside tool output. Each log lives in one folder; a move into a worktree moves the whole file (observed, 11 of 11).
- **Subagents (observed):** stored in separate files per session; each file's start time places it in a use. With one use per transcript, all subagents in the 6 sessions that had any belong to the `incubate` use. (The earlier "6M-token subagent belonged to the next command" came from the wrong window above and is withdrawn.)
- **Two-list proof of concept for `incubate` (observed, 2026-11-28).** Pool: 11 uses (Claude Code 9, Copilot 2) after leaving out the 8 deep-read Copilot sessions, `e92e2ca2` (deep-read in the design-miss hand probe) and this running session. No new Copilot uses since the 10. Claude Code typed-turn counts hand-checked on 2 of 9 (both right); Copilot counts may include the opening command, Claude Code's do not. Triage = one Sonnet picker, rule-list brief (the only brief that ever put S5 above 6th).

  | List | 1 | 2 | 3 |
  | --- | --- | --- | --- |
  | Triage | `d4acac2d` Copilot: 1,422 min wall vs 6.6 active, low cache share | `1953e3a7` Claude: 1 typed turn, 5.6K reply, high reasoning | `b5503bfa` Claude: 44 tool calls, 4 errors, 6M subagent |
  | Tokens | `b5503bfa` 11.8M (same top 3 with or without subagents) | `bfd7aa8e` 4.2M | `5f979475` 3.4M |

  - **"Why picked" must be readable (Developer, 2026-11-28):** plain sentences the Developer can read, ASD-STE100 if that helps, not column names. Rewritten in STE, the three triage reasons are about time, about one long reply, and about size; none says anything about what was said, because the picker sees only numbers.
  - **Developer's pick: triage #3 `b5503bfa`** (also tokens #1). The readable reasons let the Developer scan for interest quickly; the reason works as a prompt for memory, and the Developer decides. #2 was ruled out from memory as a one-prompt "research, then park" use, but its log shows a request to write a start-up prompt (observed); `4ea547b9` (one typed `/incubate`, then only `/exit` 131 min later) better fits that memory (inferred). Memory can mix up short sessions: showing each pick's start time and opening request beside the reason would help.
  - **First deep review run (observed): `b5503bfa`, the session that wrote the P06 review.** One fresh Opus reviewer read the full conversation (about 171K characters, no tool output cut) plus `incubate` and the question rules at `1d54dd8`, and wrote an STE Executive Summary in a draft layout (What went wrong with quote, time, rule, cost and change to consider; What went well; Not checked; Verdict). Cost about 132K tokens, 1.5 minutes. 6 findings: an unrequested push; privacy claims beyond what the checks showed; option-list questions that caused the Developer pressure ("I'm feeling pressure"); park without the 80/20 check; grounding without an explore subagent; a merge refused under an unseen rule. All 17 quotes found at the stated times. The pressure finding is the S5 pattern, which the flag review would not catch (inferred from its flag rules).
  - **Blind spot (observed in this session's own setup):** the log does not hold harness instructions. Background sessions are told never to merge and to push worktree commits, so W6 and probably W1 came from the harness, and a deep review can blame the skill for them.
  - Inferred: triage #1 is the left-open tail (bookkeeping, not conversation); triage #2 was a 4-minute use asking for a start-up prompt (observed), so "monologuing" may just be a short request. 5 distinct sessions across both lists. No session in the pool used forms, so with no loud signal left the picker chose oddities.
- **Comparing with Copilot (inferred, consistent with 8 of 10 sessions):** Copilot's input total never fell below its cache reads plus cache writes on any of 266 records, so it appears to include both, as the Claude Code sums do. 2 sessions not checked (script stopped on a record without usage).

## Accepted Risks
- none. No risk was signed off this session. The use-window tail risk (rule (b) above) was tested by the drop-time and drop-token column sets instead of being accepted: dropping time did not change the top 3.

## Tensions & Tradeoffs
- **Cost vs. thoroughness:** about 270K tokens per deep read means selection decides the value.
- **Counts vs. meaning:** triage is cheap and repeatable but sees only loud failures. Quiet failures need someone to read what was said, either the Developer's memory or a model.
- **Two lists may show the same sessions (inferred).** The pickers' reasons leaned on output volume, so the triage list and the token list probably overlap. The random option is what reaches sessions that look normal.
- **"Reviewed" has two meanings; only one counts (Developer, 2026-11-28).** `skill-review`'s central record already covers both harnesses (92 conversations) and marks all 10 Copilot `incubate` sessions, S5 included, as reviewed, but only at skim depth (observed). Read as "already reviewed", it would empty the pool. Developer's rule: **only a deep read takes a session out of the pool.** Flag-review observations have limited use; lighter reviews are out of scope.
- **One store, filled by a setup step (Developer's proposal).** Reuse that central record and add how deep each review went. A one-time setup step matches the old hand reviews (`docs/research/`, incubation notes) to sessions and marks them deep; every later deep read marks its session. No second store. The match is observed for 8 sessions (S1–S6 plus `8b3edef2`, `120ba52f`); the rest not run. Whether the record takes a depth mark without other changes: inferred.
- **Privacy vs. evidence:** quotes and paths are the evidence.
- **One session vs. trend:** a deep read finds problems; a tracker shows whether fixes held.
- **Repeat runs on one skill (2026-11-28):**
  - Each run adds a new dated Executive Summary; old ones are never rewritten (today's summaries already work this way, observed). Each summary also says what it did to the Ledger. The Ledger stays the one living view across runs.
  - Today's Ledger lifecycle (observed in code): watching → confirmed at 2 cases → changed when a fix is applied → improved after 2 clean later uses, or back to confirmed if it happens again; undo reverses a fix. It counts every later use as a clean chance because the flag review scanned every use. With deep review only the picked use is read, so only deep-read uses can count as clean (inferred). Confirming then takes 2+ runs.
  - Matching a finding to an existing Observation: if the deep reviewer sees the Ledger it may hunt for known problems (inferred tilt, not tested); matching could be a separate step after the review.
  - **Lists show whether each use ran after a fix (Developer):** information only, not a filter and not the deciding factor. A skill can gather several fixes, so "after which fixes" (inferred).
- **Simplest 80/20 baseline:** the Developer's proposal is already close to it: two top-3 lists, a pick or random, then one deep read. The heavier version would add automatic selection rules; the probe gives no evidence that they would beat a random pick.
- **Assumptions to verify:**
  - Claude Code logs carry per-use token counts (observed, 11 of 11 uses; subagents split by start time in 6 of 6). Comparable to Copilot's on one scale: inferred, consistent with 8 of 10 Copilot sessions.
  - Every old deep review can be matched to a session in the setup step. Observed for 8; the rest (e.g. P06 `pull-work`) not run.
  - Excluding reviewed sessions would have surfaced S5: in the all-columns ranking, S5 is first once S1 and S2 are removed (observed ranking; the exclusion is inferred). By tokens it would not be in the top 3 (S5 main input 1.62M; the top 3 were S6 4.35M, `5f979475` 3.38M, S1 2.61M; observed in the first triage run, whole-log window, Copilot only).
  - The `skill-review` use window should end before a resumed session's tail. Not decided.
  - Copilot runs no `preToolUse` hooks inside subagents. Needs a probe.

## Sources
- none (all evidence local: session logs, the `skill-review` source, the two review docs and the design-miss note linked above)

## Open Threads
- Proof of concept of the two-list picker (read-only, built on `skill-review prepare`): what the listing looks like for `incubate` across Claude and Copilot.
- Should "random" draw from the two top-3 lists only, or from every unreviewed use? The probe suggests the quiet failures sit outside the loud top 3.
- A model reading only the Developer's typed messages for confusion (cheaper than a full read). Not run.
- Handoff restatements: settled as part of the receiving session's deep review; how big that makes a deep read is not measured.
- How a deep read's findings feed a cross-session tracker like the old Signal Tracker.
- `pull-work` tuning from the P06 deep review.

## Pick Up Here
- The token probe is done (Claude Code per-use tokens observed). The neutral-brief re-run did not rescue S5, so the "counts see only loud failures" finding stands.
- The whole loop ran once end to end (see Evidence): pool, two lists, readable reasons, Developer pick, deep review, Executive Summary. Next: the Developer reacts to the summary (what it lets them decide, what is missing), then decide whether to graduate to `/brain-storm`.
