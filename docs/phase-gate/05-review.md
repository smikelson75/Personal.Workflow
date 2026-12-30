# Before the Gate Steps — Review

[← Phase Gate hub](./README.md)

When every Slice of a Phase is `completed`, `/pull-work` sets `Next: review PNN`. Review runs on every code Phase, before the mutation step and the full suite, through three `Review Lens`es, dispatched as three `code-review` agents in one parallel batch. It is deliberately narrow: only high-confidence defects, and every finding must carry a `failing input:` or `proof:` or it is dropped. When findings survive, one read-only `phase-lead` dispatch per round settles them, and `/pull-work` fixes what is confirmed in up to 5 bounded fix rounds without asking. A Card's `Review` line changes nothing, and there is no `Review: required` flag.

## The Pieces

| Piece | Where | What it contributes |
| --- | --- | --- |
| Review Lenses | [pull-work SKILL.md](../../core/skills/pull-work/SKILL.md), Review section | `Contract & Edge Cases`, `Trust, OS & Resource Safety`, `Cross-File & Sibling Consistency`: one `code-review` agent each, run on every code Phase |
| [review-round.mjs](../../core/skills/pull-work/scripts/review-round.mjs) | pull-work script | Read-only round counter over the phase file's Card titles. `status <slug> <PNN>` prints `Review: sweep` or `Review: refix <sha>` plus `Review round: <r> of 5`; `open <slug> <PNN> <findings>` prints the next round, or `Stall: review did not converge after 5 fix rounds` with exit 5. A `Review stopped` or `Review stalled` Card restarts the count |
| [review-scope.mjs](../../core/skills/pull-work/scripts/review-scope.mjs) | pull-work script | `sweep <slug> <PNN>` computes the Phase scope as `main...HEAD` over the Phase's files, `refix <slug> <pre-fix>` the re-review scope, `merge <slug> <merge>` the post-merge scope. The printed range leaves out the changes that formatting commits (`style(<slug>): format files for SNN`) made; an earlier change of a file that was formatted later gets one `Review part: <range> -- <path>` line, which the lenses and `phase-lead` read too. Exit 0 prints `file:` lines, any `Review part:` lines, and a `Review scope:` line; exit 3 stops; exit 4 means the Phase has no code, so no lens runs |
| [review-exceptions.mjs](../../core/skills/pull-work/scripts/review-exceptions.mjs) | pull-work script | Only with a `lint.workflow.json`: takes the arguments of the `review-scope.mjs` run and prints one `Lint Exception:` line per unplanned `Lint Exception` in the scope's files, without those that an earlier round of the Phase judged and that did not change. `/pull-work` gives these lines only to the `Contract & Edge Cases` lens; exit 3 stops with `Next` unchanged |
| [fixture-leak.mjs](../../core/skills/pull-work/scripts/fixture-leak.mjs) | pull-work script | Runs after every passing `junior`/`senior` Card: flags test string literals (≥ 8 chars, absent from the spec) that reappear verbatim in product code — the signature of code special-cased to pass a test. It skips contract strings (names the spec or tooling defines) and test files, and writes no `Review` line: a hit is printed in the Brief and is only a clue for the `Cross-File & Sibling Consistency` lens; the slice still completes |
| `phase-lead` agent | [agents README](../../core/agents/README.md) | Read-only, never asks the Developer. Merges findings with one cause, verifies each with the proof ladder, sweeps sibling copies, and returns `Merged:`, `Confirmed:`, `Dropped:`, `Fix card:`, `Regression:`, `Follow-up:`, and `Stop:` lines |
| [product-map.mjs](../../core/skills/work-planner/scripts/product-map.mjs) | work-planner script | `owner <path>...` prints which `Product` owns each file, from the `Product Map` and the `Oracle` lines of the Plans. `phase-lead` runs it for the files that hold a sibling copy; `No Product Map` (exit 3) means that every copy joins the fix Card |
| `code-review` agent | [agents README](../../core/agents/README.md) | Read-only reviewer, invoked once per Review Lens, returning only high-confidence defects; Copilot CLI substitutes its built-in code review, Claude Code runs the agent file |
| [plan-check.mjs](../../core/skills/pull-work/scripts/plan-check.mjs) | pull-work script | Pre-completion check: Phase marked completed, no leftover slice table, gap line correct |

## How a Round Works

```mermaid
flowchart TD
    Gate(["Every slice completed → Next: review PNN"]) --> Round["review-round.mjs status &lt;slug&gt; &lt;PNN&gt;"]
    Round -->|"Review: sweep"| Scope["review-scope.mjs sweep &lt;slug&gt; &lt;PNN&gt;"]
    Round -->|"Review: refix &lt;sha&gt;"| Refix["review-scope.mjs refix &lt;slug&gt; &lt;pre-fix&gt;"]
    Scope --> S{"exit"}
    Refix --> S
    S -->|"4: no code"| Done["Review completed;<br/>Next: gate PNN"]
    S -->|"3"| Stop["Stop; Next unchanged"]
    S -->|"0: file: lines + Review scope:"| Dispatch["Three code-review agents, one parallel batch:<br/>Contract &amp; Edge Cases, Trust, OS &amp; Resource Safety,<br/>Cross-File &amp; Sibling Consistency<br/>git diff &lt;range&gt; -- &lt;files&gt; + each Review part: diff<br/>+ spec + each card's Decisions<br/>(re-review also gets HEAD contents;<br/>only Contract &amp; Edge Cases gets the unplanned<br/>Lint Exceptions, with a lint.workflow.json)"]
    Dispatch --> Findings["Findings — each must carry<br/>'failing input: &lt;concrete input&gt;' or 'proof: &lt;concrete mismatch&gt;'"]
    Findings -->|neither| Drop["Dropped as no failing input or proof:<br/>not a finding; written to no file,<br/>listed in the Landing Audit"]
    Findings -->|"all none or dropped"| Done
    Findings -->|survivors| Lead["phase-lead, once per round"]
    Lead -->|"Stop: line"| Blocked["Review stopped Card, blocked;<br/>Next: blocked SNN"]
    Lead -->|"no Fix card: line"| Done
    Lead -->|"Fix card: lines"| Open["review-round.mjs open &lt;slug&gt; &lt;PNN&gt; &lt;n&gt;"]
    Open -->|"exit 0"| Fix["Write fix Cards (Pre-fix: sha),<br/>lock every regression case first,<br/>dispatch with no question;<br/>then Review re-enters, with no suite<br/>and no mutation run between"]
    Open -->|"exit 5"| Stall["Review stalled after 5 fix rounds,<br/>blocked; Next: blocked SNN"]
    Fix --> Round
```

With a `lint.workflow.json`, the `Contract & Edge Cases` lens also judges each unplanned `Lint Exception` it gets. It reports one as `avoidable Lint Exception <rule>` only with a `proof:` that names the change that satisfies the rule and keeps the behavior; without that proof the note is dropped, also when it holds a `failing input:`. A confirmed one becomes a fix Card that removes the comment, makes the code pass the rule, and changes no locked test.

### The 3-step proof ladder (run by `phase-lead`)

`phase-lead` verifies each merged finding, stopping at the first step that settles it:

```mermaid
flowchart TD
    F["Merged finding + failing input or proof"] --> P1["Step 1 — Probe:<br/>temporary repro in the OS temp dir,<br/>outside Oracle and all tracked paths,<br/>deleted before it returns"]
    P1 -->|probe passes| H1["Dropped: 'checked, holds (probe: ...)'"]
    P1 -->|reproduces the defect| C["Confirmed"]
    P1 -->|probe cannot settle it| P2["Step 2 — Headroom:<br/>measure real data vs the failure limit"]
    P2 -->|"headroom &gt; 100x"| H2["Dropped: 'checked, holds<br/>(measured ... revisit if ...)'"]
    P2 -->|"headroom ≤ 100x or unmeasurable"| P3["Step 3 — Confirmed:<br/>a fix is cheaper than more proof"]
```

`phase-lead` never reports `checked, holds` when a probe cannot run. `/pull-work` prints every `Dropped:` line in the Brief and never parks a `code-review` finding in `## Carry-forward` — a finding is proven harmless in the Brief, or it becomes a fix Card.

### What `phase-lead` returns

| Output | Action by `/pull-work` |
| --- | --- |
| `Fix card:` — one per defect class, after a sweep of sibling copies outside the `Oracle` and `.workflow/`. A copy joins the Card only when the active `Product` owns its file, or when the repository has no `Product Map` | `fix` Card `## SNN - Review round <r> fix: <defect class>` with `Restores: review - <merged finding>; reaches <...>` (every Card `Kind`, lane or run mode, and edge-case input that reaches the defect, from the `Confirmed:` line), `Pre-fix`, and as `Done when` the output of [done-when.mjs](../../core/skills/pull-work/scripts/done-when.mjs) `own`: the Card's regression cases and the test files in its `Files` outside the `Oracle`, or `git diff --check` on its `Files` when it has neither, and never the full suite; `Tier` is `junior` or `senior` in the `standard` lane and `main` in the `small` lane; dispatched with no question, in one parallel batch where Cards that share a path run in Card order; a lint settings path is left out of the Card's `Files` and named in the brief; with a `lint.workflow.json`, the Card gets no `Old lint fixes`: its lint check fails only on misses that the Card added, and `focused-lint.mjs record` writes the count of old errors it left as `Old lint errors left` |
| `Regression:` — one per new case, when the spec or the Card's `Decisions` pin the correct behavior and a black-box test can show the defect | A `test-fix` Card with `Scope: regression` and `Adds` is written first; [Fixture Repair](./03-locked-tests.md#fixture-repair--the-sanctioned-exception) adds the cases to the locked tests. A case whose outcome is only what a listed public function returns goes to a locked unit suite, and every other case is an acceptance case. Every regression Card of the round is locked, one at a time in Card order, before any fix Card of the round starts. If one is rejected, no fix Card of the round is dispatched and `Next` becomes `phase review PNN` |
| `Changed call:`, one per function, when the fix needs another shape of a public function that a Card lists | A `test-fix` Card `## SNN - Changed calls for <SMM>` with `Scope: call` updates the locked unit tests that call the function, through [Fixture Repair](./03-locked-tests.md#fixture-repair--the-sanctioned-exception). It is locked together with the regression Cards. The production files that call the function join the fix Card's `Files` |
| `Follow-up:` — one per file and defect class, for a sibling copy in a file that only another `Product` owns, or that has no owner. With a `Product Map` that is not valid, every copy is a follow-up with `owner: unknown` | Recorded as an `Audit-Follow-up:` trailer and shown in the `Landing Audit`; it gets no Card, no regression case, and no question |
| `Stop: spec-gap` — the spec does not say what correct behavior is, so a fix would invent a requirement | `Review stopped` Card, `Next: blocked SNN`, redirect to `/behavior-spec <slug>` |
| `Stop: weakened-assertion` — a fix would pass only by loosening or removing a locked assertion in the `Oracle` | `Review stopped` Card, `Next: blocked SNN` |
| `Stop: adr-candidate` — the fix needs an architecture decision no existing ADR or spec covers | `Review stopped` Card, `Next: blocked SNN` |
| `Dropped:` — `checked, holds`, or no failing input or proof | Printed in the Brief and recorded as an `Audit-Dropped:` trailer; written to no file |

Any `Stop:` line means no fix Card is dispatched from that round, and the Brief ends with the `/work-planner` Continue line. `phase-lead` never plans a `build` Card.

### What a round records for the Landing Audit

Each round ends with a commit whose body carries git trailers: one `Audit-Review:` line with the finding counts, one `Audit-Dropped:` line per drop, one `Audit-Sibling:` line per fix Card that reaches outside the round's files, and one `Audit-Follow-up:` line per follow-up. Each trailer line is at most 100 characters and is never wrapped. The carrying commit is the review-round plan commit when there are fix Cards, the block commit on a stop or stall, and otherwise the Review completion commit `docs(<slug>): complete PNN review`. A post-merge round with drops or follow-ups and no fix Card or stop makes one empty commit for its trailers; a post-merge round with no findings, drops, or follow-ups adds no commit. At Branch Landing, [landing-audit.mjs](../../core/skills/pull-work/scripts/landing-audit.mjs) reads these trailers and the phase files, writes nothing, and its `Landing Audit:` block is shown before the landing summary. The line of a `Claim fix` Card, which fixes a rejected claim of the [mutation step](./04-mutation-testing.md), ends with `, no Review`. When a locked test follows a changed public function, the block lists `Changed calls: <n>` and one line per function after its `Oracle:` part. The block ends with `Follow-ups: <n>` and one line per follow-up when there are any. With a `lint.workflow.json`, [landing-lint.mjs](../../core/skills/pull-work/scripts/landing-lint.mjs) then adds, after the `Tracked Docs:` line, one `Lint:` count line and one line per unplanned `Lint Exception` that remains, or `Lint: not available - <cause>`, which does not stop the landing. Last, [landing-checks.mjs](../../core/skills/pull-work/scripts/landing-checks.mjs) prints short count lines of the final checks: the mutation score on changed lines, the tests that passed only by themselves, the `Late Fix`es, and the open spec questions. Each count line appears only when it has something to show, and none of them stops the landing.

## Completing the Phase

With no actionable finding: record non-review cross-phase reminders under `## Carry-forward` in `plan.md`, set `Next: gate PNN`, and commit `docs(<slug>): complete PNN review`. That completes Review, not the Phase. The [Gate steps](./README.md) follow: mutation testing, one full suite, traceability, and the locked-test check.

After a fix round, the next Review round follows directly. It checks only the fixes against the state at `HEAD`, and no suite and no mutation run happens between the rounds. A [Late Fix](./06-triage.md#late-fix) after the full suite gets its own Review of only its changes; those rounds count as `Late Fix` rounds.

When the last Gate step passes (the full suite in the `small` lane), `/pull-work` sets the Phase `completed`, runs [plan-check.mjs](../../core/skills/pull-work/scripts/plan-check.mjs), fixes every line it prints, and commits. `Next` becomes `plan PNN+1` mid-plan, `carry-forward` on the final Phase with open reminders, or `done` once every requirement and quality threshold has a passing scenario.

<!-- tracked-doc: workflow-core -->
