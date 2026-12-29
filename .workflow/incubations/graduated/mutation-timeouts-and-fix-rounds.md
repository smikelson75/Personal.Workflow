# Incubation - Mutation Timeouts and Fix Rounds

Status: graduated
Started: 2026-12-11
Updated: 2026-12-12

## Spark
- During Gate P23 on `workflow-core`, StrykerJS mutation testing stopped twice (`exit 1`)—first on 4 runtime errors in a CLI entry guard, then on 169 mutant timeouts (38% of 445 mutants) during fix round 2 and 146 timeouts (32.8%) in a fresh round 1 (`0cc522dd`)—causing `mutation-round.mjs` to wipe uncommitted test edits before bouncing out to `/stryker-node-esm repair`.
- We dug into the root cause, the boundary between unit-mutated logic and integration/CLI code, worker concurrency, in-session `exit 1` handling, and recurring equivalent-mutant re-approvals across `Workflow Core` and its mutation `Language Add-on`s.
- **2026-12-12 addendum:** `workflow-core` P26 (`c7ca1b53`) ran ~175 minutes, though its five planned build Cards and first Gate took only 18. A review of that run added fix-Card speed and reliability gaps to this note. They touch the same files, so they ship here and not as a separate track.

## Current Mental Model
- **Verified root cause of the P23 timeouts (`0cc522dd` L281–L931, `mutation-gate.mjs` L79–108 & L141, `review-scope.mjs` L1–147, `fixture-leak.mjs` L14–106):**
  - `mutation-gate.mjs` scopes mutation at the **whole-file** level: importing one pure helper from a `.mjs` file drags the entire file into Stryker `--mutate`, and `NoCoverage` counts as `exit 2`.
  - Both `review-scope.mjs` (L1–70 pure parsing vs. L71–147 unexported `git` spawns + CLI block) and `fixture-leak.mjs` (L37–78 helpers vs. L14–32 & L80–106 unexported CLI/fs loop) mixed pure unit logic with an unexported CLI entrypoint in one file, unlike `workflow-check/bin/` + `src/` and `skill-review/bin/` + `src/`.
  - Because fix rounds forbid production edits, `senior-engineer` was cornered into writing in-process CLI + real-`git` integration tests inside `tests/unit/` (via `?run=n` re-imports, global monkeypatching, and 88 `git` spawns per run).
  - StrykerJS computes per-mutant timeout from an **uncontended serial dry run** (`net * 1.5 + 5000 ms`, ~10.3 s) and then runs `availableParallelism - 1` workers (**31 workers** on a 32-CPU Windows host, verified in `@stryker-mutator/core` `concurrency-token-provider.js`). Under 31-way Windows contention, `git` spawns slowed ~5.4× (23 ms → 124 ms), pushing the unmutated passing file from 3.0 s (`N=1`) to 13.9 s p50 (`N=31`)—and even a 1-line noop test slowed ~4.4× (114 ms → 499 ms p50).
  - Controlled A/B test on `review-scope.mjs:71-147` (171 mutants, `0cc522dd` L706–709): **31 workers → 136 Timeouts (73 s)** vs. **8 workers → 0 Timeouts, 167 Killed, 3 Survived (94 s)**. Missing `finally` cleanup (`24bdd2ee`'s guess), `git` stdin hangs, infinite loops, and `?run=n` leaks were all ruled out for S08.
- **Verified concurrency nuance (`concurrency-token-provider.js`):** StrykerJS returns numeric `concurrency` verbatim without clamping to host cores (so a fixed `8` oversubscribes 2–4 core machines), while percentages (`"50%"`) scale down safely on small machines but still scale up unbounded on 32–64 core hosts. Combining `"concurrency": "50%"` in `stryker.config.json` (for direct `npx stryker`) with `mutation-gate.mjs` always enforcing a host-clamped ceiling (`<= 8`, clamping downward if config is lower) protects every machine size.
- **Verified `exit 1` blind-revert & bounce (`mutation-round.mjs` L55–65, L67–79, L318–326, L411–415):** On `exit 1`, `check()` calls `revertAll()`, restoring tracked files and `rmSync`-deleting untracked unit tests before bouncing to `/stryker-node-esm`—even though `mutation-round.mjs` already captures `Round base` before each round and supports `Critique:` retries. Path-scoped instruction files (`applyTo:` vs. `paths:`) are fragile across Copilot CLI and Claude Code and are not mounted by the `Launch Script` (`home-repo-workflow-spec.md` R38). Instead, injecting optional stack guardrails from the resolved `Language Add-on` directly into fix `Card`s and routing fix-round `exit 1`s through read-only `Phase Lead` (reading the live test diff, log, and add-on repair notes before reverting only that round to `Round base`) keeps test-caused repairs inside `/pull-work` while preserving clean stops for genuine initial-Gate setup/config `exit 1`s.
- **Verified equivalent-mutant relitigation (`mutation-round.mjs` L103–108, L462–471; `phase-19.md`, `phase-20.md`; `directive-bookkeeper.js` L13–18 & L45–68; `stryker-schema.json`):**
  - `thisRunIds()` intentionally ignores committed fix-round Cards, so confirmed equivalents vanish after each Gate commit. In `phase-19.md`, the same 6 equivalents in `suite-paths.mjs` were relitigated 3× (plus a 4th time in `phase-20.md`); in `phase-20.md`, the same 6 equivalents in `fold-rules.mjs` were relitigated 3× (shifting from L63/100/101 to L84/121/122).
  - StrykerJS has no built-in external waiver file, and its inline `// Stryker disable next-line <Mutator>` only matches `(line, mutatorName)`—so disabling 2 harmless regex equivalents on `suite-paths.mjs:16` would silently turn off all 23+ real killable `Regex` mutants on that line, can miss inside multi-line expressions, never expires when the line is edited later, and would put Stryker comments inside shipped `.github/skills/` and `.github/tools/` files.
  - Because `Workflow Core` owns the tool-blind `Mutation Contract` (`R126`–`R129`, 0 tool names in `.github/**`), a **tool-neutral committed waiver file** in `Workflow Core`—keyed on `(file, mutator, source line text, diff/replacement)` using `R126`'s already-defined optional `diff` field—works across StrykerJS, Stryker.NET, Gremlins, and `cargo-mutants`, waives only the exact mutant, survives line shifts, and auto-expires on code edits.
  - Allowing an optional Developer-owned `waiverCap` (default `3`) in `mutation.workflow.json` remains safe from agent gaming because `/pull-work` and fix rounds are already forbidden from editing `mutation.workflow.json` (`R127`, `mutation-round.mjs` L407).
- **P26 fix-Card time drivers (observed in Claude Code log `c7ca1b53` + 19 subagent logs, snapshot at 19:39:40; `pull-work/SKILL.md` L72, L123, L157; `mutation-round.mjs` L152, L201):**
  - *Timeline:* 175m total. Planned build `S01`–`S05` + Gate #1: 18m. About 54m were not compute: about 39m of an inferred machine pause during `S08`/`S11` (a 180 s Bash timeout took 41m of wall clock), plus about 15m of Developer away time. The rest was mutation rounds (`S06`, `S07`, `S12`) and review fix Cards (`S08`–`S11`).
  - *Full-suite multiplication:* fix Cards take the five-glob Gate suite (1,813 tests, 307 files over 4 `Product`s) as `Done when`, and `/pull-work` reruns it after every Card. That made 23 full-suite runs (about 55m of foreground wait), against 3 s–90 s for the scoped build Cards. Runs passed the 120 s/180 s Bash limit and went to the background.
  - *Broken waits and a false pass:* fix-Card `Done when` lacks `--test-reporter=tap`, so engineer polling loops for TAP summary lines never matched; agents also called a missing `Monitor` tool. `S09` (`junior-engineer`) reported `exit code 0` without reading any exit code.
  - *Duplicate Stryker and phase-file bloat:* `S06` ran Stryker locally 5 times across 2 dispatches (the redispatch had no exact mutant IDs). `mutation-round.mjs` wrote 229 target lines (about 37 KB) into `phase-26.md`, which later subagents had to read around.
  - *Dropped waivers again:* the 7 equivalents the Developer approved in Gate #1 were gone in Gate #2 after review fixes, so `S12` claimed them again and a second approval was due (same `thisRunIds()` cause as P19/P20).
  - *Main context drag:* Main reached 278.7k context with 0 compactions and took 77% of all cache reads (20.35M of 26.51M); 7 idle status/diff peeks during background waits cost about 1.86M of those.
  - *Baseline (observed):* P25 ran 33m with 9 agents; P23 ran 121m with 27 agents. Long runs follow mutation rounds and review fix Cards, not the phase number.

```text
  WORKFLOW CORE (tool-blind: Node, C#, Go, Rust all identical)
  ├── work-planner + engineers: separate pure logic from thin CLI/I/O shells
  │     (warn + schedule refactor slice when touching an existing mixed script)
  ├── fix-Card speed (from P26):
  │     • Done when scoped: mutated unit suites (mutation fix) or the touched
  │       Product's suites (review fix); full cross-Product suite only at Gate
  │     • --test-reporter=tap always; engineers read the real exit code
  │     • targets summarized by file; exact survivor IDs; no local Stryker runs
  │     • Main ends its turn after starting background work (no idle peeks)
  ├── mutation-round.mjs (lightweight recovery, no new Phase Lead mode):
  │     • inject optional stack guardrails from resolved Language Add-on into fix Cards
  │     • fix-round exit 1 -> revert ONLY that round to Round base, carry the
  │       error lines as Critique into the next round (MAX_ROUNDS = 3)
  │       (initial-Gate exit 1 still stops)
  └── persistent waivers + optional `waiverCap` in mutation.workflow.json (default 3):
        • filter exact-mutant matches via (file, mutator, source line, diff/replacement)
        • survives line shifts; auto-expires when the source line changes
                                  ════════════════════════════════════════
                                         THE MUTATION CONTRACT WALL
                                  ════════════════════════════════════════
  LANGUAGE ADD-ON (e.g. stryker-node-esm, tool-specific)
  ├── stryker.config.json defaults to "concurrency": "50%" (for direct `npx stryker`)
  ├── mutation-gate.mjs always overrides with host-clamped ceiling (<= 8, or lower if configured)
  ├── ships short fix-round stack guardrails (TAP per-file cost, no spawnSync, fast unit tests)
  └── emits optional `diff` / replacement on survivors for exact waiver matching
```

## What Fits vs. What Clashes

| Dimension | Current Setup (Observed) | Emerging Direction & Take |
| --- | --- | --- |
| **CLI / I/O mixed into unit-tested scripts** | Single-file skill scripts (`review-scope.mjs`, `fixture-leak.mjs`, `blast-radius.mjs`, `suite-paths.mjs`) put pure helpers and `process.argv` CLI blocks together; whole-file scope drags CLI/git into Stryker. | **Responsibility boundary (no prescribed folder layout):** `work-planner` plans pure logic separate from thin CLI/I/O shells on new work, warns and schedules a refactor slice when editing existing mixed scripts; engineers keep unit-tested modules free of CLI/subprocess plumbing. |
| **Worker concurrency** | `stryker.config.json` leaves `concurrency` unset (`nproc - 1 = 31` on Windows); serial dry-run timeout fails under 31-way contention. | **Two-layer safe default:** `"concurrency": "50%"` in `stryker.config.json` for direct `npx stryker`; `mutation-gate.mjs` always overrides with a host-clamped ceiling (`<= 8`, clamping downward if config is even lower). |
| **Fix-round `exit 1` & stack guardrails** | `mutation-round.mjs` runs `revertAll()` on `exit 1` (deleting uncommitted tests) and bounces to `/stryker-node-esm`; fix Cards carry no stack-specific TAP guardrails. | **Lightweight in-session recovery (revised 2026-12-12):** inject optional add-on guardrails into fix `Card`s; on a fix-round `exit 1` (after a clean `exit 2` baseline), revert only that round to `Round base`, keep earlier rounds' tests, and open the next round with the `Mutation stopped:` lines as `Critique:` under `MAX_ROUNDS = 3`. No new `Phase Lead` mode; initial-Gate setup/config `exit 1` stays a clean stop. |
| **Fix-Card `Done when` scope (P26)** | Mutation and review fix Cards run the five-glob, 4-`Product` Gate suite; `/pull-work` reruns it after each Card (23 runs in P26). | **Scope per Card, full suite at Gate:** mutation fix Cards run the mutated unit suites; review fix Cards run the touched `Product`'s acceptance and unit suites; the cross-`Product` suite runs once per Gate pass. |
| **Background test runs (P26)** | No `--test-reporter=tap` on fix Cards; polling regexes never match; `S09` reported a pass it never read. | **TAP always + real exit code:** pass `--test-reporter=tap` in every materialized `Done when`; engineers set a Bash timeout above suite length or wait for the completion notice, and report only an exit code they read. |
| **Round target size & local Stryker (P26)** | 229 target lines (about 37 KB) in `phase-26.md`; `S06` ran Stryker 5 times locally. | **Compact targets + one runner:** summarize `NoCoverage` targets by file/function on the Card; give exact survivor IDs; engineers never run the mutation tool, since `mutation-round.mjs check` does. |
| **Main session waits (P26)** | 7 idle status/diff peeks at about 250k context while subagents ran. | **End the turn** right after starting background subagents or checks. |
| **Recurring equivalent mutants & waiver cap** | Confirmed equivalents vanish on commit (`thisRunIds()`), relitigating the same 6 mutants 3× each in P19 and P20; `WAIVER_CAP = 3` is hardcoded with no per-repo override. | **Tool-neutral persistent waiver file + optional `waiverCap`:** match exact mutants on `(file, mutator, source line, diff/replacement)` so waivers survive line shifts and auto-expire on line edits; allow Developer-owned `waiverCap` (default `3`) in `mutation.workflow.json`. |
| **Pipeline fit & worktree isolation** | Track A (`workflow-core` P23–P26) is active on `workflow/workflow-core-p23`; `Phase Lead` lands in P24; `R133` forbids parallel worktrees per `Product`. | **Sequence cleanly after Track A, before Track B:** leave Track A untouched so `Phase Lead` lands first, then build this hardening cleanly off `main` before Track B (`workflow-core-source.md`). |

## Tensions & Tradeoffs
- **Custom waiver matching vs. raw tool reports:** Because StrykerJS does not read an external waiver file, Stryker still runs waived mutants (negligible time once unit tests are pure) and lists them as `Survived` in `reports/mutation/mutation.html`, while `/pull-work`'s Gate filters them out cleanly. Duplicate identical lines in one file also need a small disambiguator, and deleted/rewritten lines need stale-entry cleanup so waivers do not accumulate dead rows.
- **Amending `R126`/`R129` for `waiverCap`:** `context-2026-12-06-0922.md` intentionally disallowed per-repo cap overrides; adding optional `waiverCap` to `mutation.workflow.json` trades strict uniformity for per-repo flexibility while keeping agents blocked from editing `mutation.workflow.json`.
- **Two-Product surface (`workflow-core` + `home-repo-workflow`):** Pieces 1, 3, and 4 live in `workflow-core`, while Piece 2 (and the add-on side of Pieces 3 and 4) lives in `home-repo-workflow` (`stryker-node-esm` and sibling Stryker add-ons). Running right after Track A lets Track B dogfood the hardened mutation gate immediately, at the cost of touching `/work-planner` once before Track C (`cross-product-simplification.md` Increment 3) reshapes it.
- **Simplest 80/20 baseline (revised 2026-12-12):** Ship the payoff first: fix-Card `Done when` scoping + TAP/real-exit-code rule, compact round targets with no local Stryker runs, no idle Main peeks, pure-logic vs. thin CLI/I/O separation, the `stryker-node-esm` concurrency ceiling, and persistent waivers. Then the lightweight fix-round `exit 1` recovery (`Round base` + `Critique:`) and optional `waiverCap`. Only `stryker-node-esm` changes now; the other three Stryker add-ons wait, to avoid a 4× copy tax on add-ons no live repo uses yet.
- **Autonomy vs. build cost on fix-round `exit 1`:** A `Phase Lead` mode could tell "bad unit test" from "file needs a production split", but costs a new mode, markers, and tests across 3 files. Prevention (concurrency ceiling, logic/CLI split, guardrails) should leave mostly test-caused `exit 1`s, which a fresh `senior-engineer` with the error lines can fix. The Developer chose the lightweight path to try autonomy first.
- **Scoped `Done when` vs. cross-`Product` breakage:** A review fix in one `Product` can break a sibling `Product`'s test; that now surfaces at the Gate rerun instead of per Card. This trades earlier detection for removing about 20 extra full-suite runs per heavy phase.
- **Assumptions to verify:**
  - Whether capping `mutation-gate.mjs` at `<= 8` workers eliminates Windows contention on `stryker-node-esm` without hurting wall time on pure unit suites.
  - Whether a fresh `senior-engineer` with the `Mutation stopped:` lines as `Critique:` recovers from test-caused fix-round `exit 1`s within `MAX_ROUNDS = 3`, or whether live runs show it needs `Phase Lead` judgment.
  - Whether scoped fix-Card `Done when` plus one Gate full-suite pass cuts a P26-sized phase to roughly half its active time.
  - Whether the inferred 39-minute P26 pause was machine sleep (not checked against OS power logs).
  - Exact disambiguator and stale-entry cleanup behavior for persistent waivers when identical lines appear twice in one file or a waived line is deleted.

## Sources
- Local evidence (no external web sources used):
  - Claude Code Conversation Logs (`2026-12-11`) under `C:\Users\smmik\.claude\projects\C--Projects-Personal-Workflow\`: `d1066f99`, `7aa3714e`, `deaf56dd`, `a869adee` (+ `agent-ad236f7ac95544aa6.jsonl`), `24bdd2ee`, `0cc522dd` (L1–L941, including controlled 31-vs-8 worker benchmark and `git fast-import` test).
  - Repository files: `stryker.config.json`, `language-addons/node-esm/stryker-node-esm/SKILL.md`, `language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs`, `.github/skills/pull-work/scripts/mutation-run.mjs`, `.github/skills/pull-work/scripts/mutation-round.mjs`, `.github/skills/pull-work/SKILL.md`, `.github/skills/work-planner/SKILL.md`, `.github/agents/junior-engineer.agent.md`, `.github/agents/senior-engineer.agent.md`, `.github/tools/workflow-check/bin/workflow-check.mjs`, `.github/tools/skill-review/bin/skill-review.mjs`, `.workflow/plans/workflow-core/phase-19.md`, `.workflow/plans/workflow-core/phase-20.md`, `.workflow/specs/workflow-core-spec.md` (R126–R129, R133, R145), `.workflow/specs/home-repo-workflow-spec.md` (R38, R130–R132), and `workflow/workflow-core-p23:.github/skills/pull-work/scripts/{review-scope,fixture-leak}.mjs`.
  - Installed StrykerJS internals inspected in `C:\Projects\Personal.Workflow\node_modules\@stryker-mutator\`: `core/schema/stryker-schema.json`, `core/dist/src/concurrent/concurrency-token-provider.js`, `instrumenter/dist/src/transformers/directive-bookkeeper.js`.
  - P26 review (2026-12-12): Claude Code log `c7ca1b53-a1b4-4a15-b79c-a0055dbcd496.jsonl` and its 19 subagent logs (timeline, token, and command-duration analysis), a blind `skill-reviewer` Deep Review of the same log (not recorded in the Review Record), comparison logs `94c51be1` (P25) and `9aad6948` (P23), and `workflow/workflow-core-p26:.workflow/plans/workflow-core/{plan.md,phase-26.md}`, `.github/skills/pull-work/SKILL.md`, `.github/skills/pull-work/scripts/mutation-round.mjs`, `.github/agents/phase-lead.agent.md`.
  - Related pipeline incubations: [autonomous-execution-and-feature-slicing.md](autonomous-execution-and-feature-slicing.md) (Track A) and [cross-product-simplification.md](../cross-product-simplification.md) (Track C).

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Make mutation testing and fix rounds fast, isolated, in-session, and non-repetitive across both sides of the `Mutation Contract` (`R126`): separate pure unit-tested logic from thin CLI/I/O shells at planning time, enforce a safe host-clamped worker ceiling in `stryker-node-esm`, scope fix-Card verification to what the Card touched (full cross-`Product` suite only at Gate), keep round state compact with one mutation runner, recover from test-caused fix-round `exit 1`s by reverting only that round, and persist approved equivalents in a tool-neutral, edit-expiring waiver file with an optional Developer-owned `waiverCap`.
- **Keep:**
  - **Pure logic vs. thin CLI/I/O boundary (no prescribed folder layout):** `work-planner` separates pure logic modules (with unit tests) from thin CLI/I/O shells (covered by acceptance tests) when mutation is active, and warns + schedules a refactor slice when touching an existing mixed script; engineers keep unit-tested modules free of CLI guards and subprocess shells.
  - **Two-layer safe concurrency (`stryker-node-esm` only for now):** `stryker.config.json` defaults to `"concurrency": "50%"` for direct `npx stryker`; `mutation-gate.mjs` always overrides with a host-clamped ceiling (`<= 8` workers, clamping downward if config is even lower).
  - **Scoped fix-Card `Done when` (from P26):** mutation fix Cards run the mutated unit suites; review fix Cards run the touched `Product`'s acceptance and unit suites; the full cross-`Product` suite runs once per Gate pass, not after each Card.
  - **TAP and real exit codes (from P26):** every materialized `Done when` carries `--test-reporter=tap`; engineer agents set a Bash timeout above suite length or wait for the completion notice, and report only an exit code they read.
  - **Compact rounds, one runner (from P26):** `mutation-round.mjs` summarizes `NoCoverage` targets by file/function on the fix Card and gives exact survivor IDs; engineers never run the mutation tool themselves.
  - **No idle Main peeks (from P26):** `/pull-work` ends its turn right after starting background subagents or checks.
  - **Lightweight in-session fix-round `exit 1` recovery (replaces the `Phase Lead` mode):** `mutation-round.mjs` pulls optional stack guardrails from the resolved `Language Add-on` into fix `Card`s; a fix-round `exit 1` (after a clean `exit 2` baseline) reverts only that round to `Round base`, keeps earlier rounds' tests, and opens the next round with the `Mutation stopped:` lines as `Critique:` under `MAX_ROUNDS = 3`. Initial-Gate setup/config `exit 1`s remain clean stops so `/pull-work` cannot weaken its own gate.
  - **Tool-neutral persistent waivers + optional `waiverCap`:** `Workflow Core` stores confirmed/approved equivalents in a committed waiver file keyed on exact mutant identity `(file, mutator, source line text, diff/replacement)` using `R126`'s optional `diff` field—surviving line shifts and auto-expiring on code edits—so a Gate rerun after review fixes never asks again; `mutation.workflow.json` accepts an optional integer `waiverCap` (default `3`, still off-limits to agents).
  - **Delivery sequence (Track A.5):** Do not modify or resequence Track A (`workflow-core` P26–P27) and do not build this in a parallel worktree; run after Track A lands on `main` and before Track B (`workflow-core-source.md`) and Track C (`cross-product-simplification.md`). Slice the speed fixes first so later phases of this track already run faster.
- **Reject / Defer:**
  - A new `Phase Lead` mode for fix-round `exit 1` — deferred; add it only if live runs show `senior-engineer` cannot recover from the `Critique:` within `MAX_ROUNDS = 3`. Existing `Phase Lead` Review-round and `senior` stop roles are unchanged.
  - Rolling concurrency and guardrail changes to `stryker-dotnet`, `stryker-javascript`, and `stryker-typescript` — deferred until a live repo uses them.
  - `/work-planner` cross-file contract checks on Card `Decisions` (P26 `S03`/`S04` misses) — belongs to Track C, which reshapes `/work-planner` once.
  - Path-scoped Harness instruction files (`applyTo:` / `paths:`) for `Language Add-on` rules (inconsistent across Harnesses, not mounted by `Launch Script`, doesn't solve `exit 1`).
  - Tool-native inline `// Stryker disable next-line` comments (suppresses all mutants of that mutator on the whole line, brittle on multi-line expressions, never auto-expires on code edits, and pollutes shipped `.github/skills/` and `.github/tools/`).
  - Auto-editing `stryker.config.json`, `mutation.workflow.json`, or production files inside `/pull-work` during a Gate (preserves `R127`'s trust boundary).
  - Raising Stryker `timeoutMS` / `timeoutFactor` to mask Windows worker oversubscription.
- **Questions for `brain-storm`:**
  - How a fix Card's scoped `Done when` is derived (from the Card's `Files`, the touched `Product`'s Oracle, or the unit suites importing the mutated file), and what the materialized command looks like.
  - Exact location, schema, identical-line disambiguation, and stale-entry cleanup rules for the tool-neutral persistent waiver file (and whether `diff` or replacement text is required on `R126` survivors to opt into persistent waivers).
  - Exact shape of the compact `NoCoverage` summary on a fix Card, and where exact survivor IDs live so the engineer never needs a local mutation run.
  - Whether a fix-round `exit 1` retry counts against `MAX_ROUNDS = 3`, and which `Mutation stopped:` lines carry into `Critique:`.
  - Validation bounds for optional `waiverCap` in `mutation.workflow.json` (e.g., integer `>= 0`, default `3`) and whether `waiverCap` applies only to *newly* confirmed equivalents in the current Gate run (excluding already-persisted waivers).
  - How `work-planner` detects and warns about existing mixed CLI/logic files during planning without adding heavy scripts.
- Handoff: `/brain-storm from .workflow/incubations/mutation-timeouts-and-fix-rounds.md`
