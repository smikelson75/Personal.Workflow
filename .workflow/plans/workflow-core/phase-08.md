# P08 - Carry-forward prevention, code-review proof ladder, and closing gate

- **Outcome:** `brain-storm` traces to live `Product Interfaces`, checks sibling specs, and supports multi-product `amend`; `behavior-spec` verifies `Product Interfaces`, inspects external formats, runs touchpoint-scoped sibling-spec checks, and catches shared-artifact conflicts and unbounded retries; `work-planner` peeks at later-phase persisted shapes, halts on cross-plan baseline failures (`carry-forward PNN`), and owns `## Carry-forward` clearing (`carry-forward` -> `done`); `/pull-work` prints casual smoke probes once without tracking them and resolves `code-review` findings with concrete failing inputs via the 3-step proof ladder.
- **Covers:** R15 (Carry-forward gate), R92-R94 (carry-forward routing), R115, R116, R117, R118, R119, R120, R121, R122, Q-context-zone-observational-not-a-gate, Q-touchpoint-scoped-sibling-spec-read, Q-clean-plan-closing-overhead
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Tests read skill and agent text only through stable markers (paths, commands, commit templates, `- **Label:**` / `Label:` line starts, headings, and spec-pinned output lines).
  - Never edit `.workflow/specs/`, `.workflow/sessions/`, `.workflow/language.md`, or another `Product`'s `plan.md`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R15-01]`, `[R92-01]`, `[R93-01]`, `[R94-01]`, `[R115-01]`, ..., `[Q-...]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible (presented at Phase Review):**
  - Q-context-zone-observational-not-a-gate: observational quality threshold (read from Conversation Logs, not a Gate)
- **Gate:**
  - suite: `node --test --test-skip-pattern="\[R42-05\]|\[R47-03\]" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-08.md R15-01 R92-01 R93-01 R94-01 R115-01 R115-02 R115-03 R116-01 R116-02 R117-01 R117-02 R118-01 R118-02 R119-01 R119-02 R119-03 R120-01 R120-02 R120-03 R121-01 R122-01 R122-02 R122-03 R122-04 Q-touchpoint-scoped-sibling-spec-read Q-clean-plan-closing-overhead`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - brain-storm Product Interfaces trace, sibling-spec check, and multi-product amend

- **Kind:** build
- **Goal:** Update `brain-storm` and `CONTEXT-FORMAT.md` to trace ideas to live `Product Interfaces`, check sibling specs by touchpoint, and support multi-product `amend` Sessions with `Run order:`.
- **Depends on:** none
- **Tier:** junior - adds pinned Ground First steps, `CONTEXT-FORMAT.md` syntax, and exit brief markers
- **Review:** required - test literal in product code
- **Scenarios:**
  - R115-01: Given `.github/skills/brain-storm/SKILL.md`, when checked for Ground First and `explore` instructions, then it traces referenced flags/behaviors to `## Product Interfaces` (reporting unexposed/dead ones before Q1) and checks sibling `.workflow/specs/*.md` by touchpoint without full-reading every spec (reporting none if `.workflow/specs/` is absent).
  - R115-02: Given `.github/skills/brain-storm/references/CONTEXT-FORMAT.md` and `SKILL.md`, then multi-product `amend` syntax is documented with comma-separated backticked `Builds on:` files, per-requirement `` - R<n> - `<slug>`: <behavior>. Accept: <signal>. `` lines, unprefixed single-product and retired lines, and an exit brief printing `Run order: 1. /behavior-spec ...` or `Run order: any order`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p08-s01.test.mjs`
- **Files:** edit `.github/skills/brain-storm/SKILL.md`, `.github/skills/brain-storm/references/CONTEXT-FORMAT.md`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p07-s01.test.mjs:74 - skill-text marker assertions`
- **Decisions:**
  - In `.github/skills/brain-storm/SKILL.md` (`## 1. Ground First`, `explore` prompt): require tracing every referenced flag/script/command to `## Product Interfaces` in `.workflow/specs/*-spec.md` (reporting unexposed/dead items before Q1) and grepping sibling `.workflow/specs/*.md` by touchpoints (reporting none when `.workflow/specs/` is absent).
  - In `SKILL.md` (`## 5. Output` / amend rules) and `CONTEXT-FORMAT.md`: document multi-product `amend` `Builds on:` (comma-separated backticked files) and `` - R<n> - `<slug>`: <behavior>. Accept: <signal>. ``, keeping single-product and `retired` lines unprefixed; state `brain-storm` never edits prior `Session` or `plan.md` files.
  - In `SKILL.md` exit brief: print `Run order: 1. /behavior-spec <slug-a>, 2. /behavior-spec <slug-b>` (with dependency reason) or `Run order: any order` when 2+ Products are affected.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `behavior-spec/SKILL.md`
- **Done when:** `node --test --test-name-pattern="R115-01|R115-02" ".github/tools/workflow-core/tests/acceptance/p08-s01.test.mjs"` exits 0 (and full suite excluding `{regression-exclude}` exits 0); targets R115-01, R115-02; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - behavior-spec multi-product amend, Product Interfaces, and external format inspection

- **Kind:** build
- **Goal:** Update `behavior-spec` to filter multi-product `amend` Sessions by target slug, verify `Product Interfaces` in `Self-Check`, and inspect real samples or renderers for external formats.
- **Depends on:** none
- **Tier:** junior - adds pinned input-filtering, format-inspection, and `Self-Check` rules to `behavior-spec/SKILL.md`
- **Review:** required - test literal in product code
- **Scenarios:**
  - R115-03: Given `.github/skills/behavior-spec/SKILL.md`, when checked for multi-product `amend` input handling, then it specifies only `R#` entries tagged `` `<slug>`: `` (plus untagged `R#` entries and retirements in `<slug>`'s ancestry) and leaves other Products' `R#` entries to their own `/behavior-spec` runs.
  - R116-01: Given `.github/skills/behavior-spec/SKILL.md`, when checked for `Product Interfaces` verification, then `Self-Check` rejects any example whose `when` clause drives an internal helper or unverified entry point instead of a `## Product Interfaces` entry (or redirects to `/brain-storm` if missing).
  - R116-02: Given `.github/skills/behavior-spec/SKILL.md`, when checked for external formats and read-only boundaries, then it requires inspecting at least one real sample or existing renderer/parser before writing rules about an external format, stays read-only on `.workflow/sessions/`, and never reads or edits `.workflow/plans/`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p08-s02.test.mjs`
- **Files:** edit `.github/skills/behavior-spec/SKILL.md`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p07-s01.test.mjs:74 - skill-text marker assertions`
- **Decisions:**
  - In `.github/skills/behavior-spec/SKILL.md` Inputs/Amend section: when reading a multi-product `amend` `Session`, specify only `` `<slug>`: ``-tagged `R#` entries (plus untagged `R#` and retirements in `<slug>`'s ancestry).
  - In `SKILL.md` Drafting section: before writing rules or examples about an externally imposed format or existing renderer/parser, inspect at least one real sample or the existing source (escalating or setting a blocking `Open Decision` if unavailable).
  - In `SKILL.md` `Self-Check`: add verified `Product Interfaces` check rejecting any example driving an internal helper/unexposed flag; state read-only on `.workflow/sessions/` and never reading or editing `.workflow/plans/`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `brain-storm/`
- **Done when:** `node --test --test-name-pattern="R115-03|R116-01|R116-02" ".github/tools/workflow-core/tests/acceptance/p08-s02.test.mjs"` exits 0 (and full suite excluding `{regression-exclude}` exits 0); targets R115-03, R116-01, R116-02; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - behavior-spec sibling-spec touchpoint grep and Self-Check guards

- **Kind:** build
- **Goal:** Add touchpoint-scoped sibling-spec collision handling and shared-artifact / bounded-retry `Self-Check` guards to `behavior-spec`.
- **Depends on:** S02
- **Tier:** junior - adds pinned grep-scoping, collision-routing, and `Self-Check` rules to `behavior-spec/SKILL.md`
- **Review:** required - test literal in product code
- **Scenarios:**
  - R117-01: Given `.github/skills/behavior-spec/SKILL.md`, when checked for sibling-spec collision handling, then it never silently edits sibling specs or any `plan.md`, prints `Run order:` (or `Run order: any order`), redirects to `/brain-storm` with a drafted prompt when an `R#` change is needed, and escalates with a drafted `/behavior-spec <sibling-slug>` prompt when within settled `R#` boundaries.
  - R117-02: Given `.github/skills/behavior-spec/SKILL.md`, then touchpoints are derived and grepped across sibling `.workflow/specs/*.md`, opening only matching sections.
  - Q-touchpoint-scoped-sibling-spec-read: Given `.github/skills/behavior-spec/SKILL.md`, when 0 touchpoints match or no sibling spec exists, then 0 sibling spec files are opened; when hits occur, only matching sections are opened rather than full-reading all sibling specs.
  - R118-01: Given `.github/skills/behavior-spec/SKILL.md` `Self-Check`, then it checks **Shared-artifact conflict** across all requirements (including unchanged ones on an amendment) and blocks writing until resolved or escalated.
  - R118-02: Given `.github/skills/behavior-spec/SKILL.md` `Self-Check`, then it checks **Bounded retry/loop termination** requiring both a bound/stop condition and a terminal failure outcome before writing.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p08-s03.test.mjs`
- **Files:** edit `.github/skills/behavior-spec/SKILL.md`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p07-s01.test.mjs:74 - skill-text marker assertions`
- **Decisions:**
  - In `.github/skills/behavior-spec/SKILL.md` Input validation / Drafting: derive touchpoints, grep sibling `.workflow/specs/*.md` (excluding target), open 0 files on 0 hits, open only matching sections on hits; on collision, never edit sibling spec or `plan.md`, state `Run order:` (`1. ..., 2. ...` or `Run order: any order`), redirect to `/brain-storm` (no write/commit) if `R#` changes, or escalate with drafted `/behavior-spec <sibling-slug>` prompt if within `R#` boundaries and repeat in exit brief.
  - In `SKILL.md` `Self-Check`: add `Shared-artifact conflict` and `Bounded retry/loop termination` mandatory checks.
- **Do not:** edit `.github/tools/workflow-core/tests/**`
- **Done when:** `node --test --test-name-pattern="R117-01|R117-02|Q-touchpoint-scoped-sibling-spec-read|R118-01|R118-02" ".github/tools/workflow-core/tests/acceptance/p08-s03.test.mjs"` exits 0 (and full suite excluding `{regression-exclude}` exits 0); targets R117-01, R117-02, Q-touchpoint-scoped-sibling-spec-read, R118-01, R118-02; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - Carry-forward routing in route.mjs and Next: done gate in plan-check.mjs

- **Kind:** build
- **Goal:** Route `carry-forward` and `carry-forward PNN` as planning-due in `route.mjs` and reject `Next: done` when `## Carry-forward` is present in `plan-check.mjs`.
- **Depends on:** none
- **Tier:** junior - mirrors existing `route.mjs` mode/reason patterns and `plan-check.mjs` `Next: done` checks
- **Review:** none
- **Scenarios:**
  - R92-01: Given `Next: carry-forward` or `Next: carry-forward P08`, when `route.mjs work-planner <slug>` runs on a clean tree, then it exits 0 with `mode: "carry-forward"`.
  - R93-01: Given `Next: carry-forward` or `Next: carry-forward P07`, when `route.mjs pull-work <slug>` runs, then it exits 3 printing `Planning is due for <slug>: Next: carry-forward.` (or `Next: carry-forward P07.`) and `Continue: run /work-planner <slug> in a fresh Conversation.` with no changes.
  - R94-01: Given `Next: carry-forward P08` and a clean tree, when `route.mjs work-planner <slug>` runs, then it exits 0 with `mode: "carry-forward"` and does not fail clean-tree check.
  - R15-01: Given a `plan.md` with `gap to spec: none`, `Next: done`, and a `## Carry-forward` section holding an entry, when `plan-check.mjs <slug>` runs, then it exits 1 reporting the non-empty `## Carry-forward` section; when `Next: carry-forward` is used instead, it exits 0.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p08-s04.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/route.mjs`, `.github/skills/pull-work/scripts/plan-check.mjs`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p05-s06.test.mjs:6 - route.mjs invocation in tempRepo`
- **Decisions:**
  - In `route.mjs` `workPlannerMode(plan, parsed)`: add `if (anyPart(plan, /^carry-forward(?:\s+P\d+)?$/)) return 'carry-forward';`.
  - In `route.mjs` `planningDueReason(plan)`: add `/^carry-forward(?:\s+P\d+)?$/` to the `Next: ${part}` loop so `/pull-work` prints `Planning is due for <slug>: Next: carry-forward.` or `Next: carry-forward PNN.`.
  - In `plan-check.mjs`: detect `/^## Carry-forward\b/m` in `planLines`; if `nextValue === 'done'` and `## Carry-forward` is present, push problem `Next is done with non-empty Carry-forward section`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; change `parse-args.mjs`
- **Done when:** `node --test --test-name-pattern="R92-01|R93-01|R94-01|R15-01" ".github/tools/workflow-core/tests/acceptance/p08-s04.test.mjs"` exits 0 (and full suite excluding `{regression-exclude}` exits 0); targets R92-01, R93-01, R94-01, R15-01; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - work-planner forward peek, cross-plan baseline halt, and Carry-forward mode

- **Kind:** build
- **Goal:** Add later-phase persisted-shape peek and cross-plan baseline halt (`carry-forward PNN`) to `Plan` mode, add `Carry-forward` mode (`carry-forward` / `carry-forward PNN`), and update `PLAN-FORMAT.md`.
- **Depends on:** S04
- **Tier:** senior - designs `Plan`-mode forward peek, `carry-forward PNN` / `carry-forward` verification loop, and `PLAN-FORMAT.md` hold syntax
- **Review:** required - no mutation gate (and changes `plan.md` format)
- **Scenarios:**
  - R119-01: Given `.github/skills/work-planner/SKILL.md` `Plan` mode, when checked for later-phase persisted-shape peek, then it inspects later-phase spec requirements before finalizing shared-shape `Decisions` and redirects to `/behavior-spec <slug>` on an unresolved gap/conflict.
  - R119-02: Given `.github/skills/work-planner/SKILL.md` `Plan` mode, when baseline finds a failing test outside `Known Failures`, then it halts `PNN` (minimal `plan.md` if `P01`), records the hold in `## Carry-forward`, sets `Next: carry-forward PNN`, commits `docs(<slug>): hold PNN on cross-plan failure`, and prints a target prompt + `Continue: run /work-planner <slug> in a fresh Conversation.`.
  - R119-03: Given `.github/skills/work-planner/SKILL.md` `Carry-forward` mode at `Next: carry-forward PNN`, then it re-runs each failing-suite command once: if all pass, clears them, sets `Next: plan PNN`, commits `docs(<slug>): clear carry-forward`, and resumes `Plan` mode; if any still fail, keeps `Next: carry-forward PNN` and reprints prompts.
  - R120-01: Given `.github/skills/work-planner/SKILL.md` and `PLAN-FORMAT.md`, then `## Carry-forward` documents intra-plan staging notes (`P0N -> P0N+k: <note>`, legacy `PNN:` accepted) and closing holds (failing-suite or spec-gap with commit hash), and names `work-planner` as the sole clearing owner.
  - R120-02: Given `.github/skills/work-planner/SKILL.md` `Carry-forward` mode at `Next: carry-forward`, then it verifies each entry once (re-running suite commands, checking spec commit hashes via `Reconcile` or sibling diff, citing covering work or planning `PNN+1` for staging notes), commits partial clears (`docs(<slug>): clear carry-forward`) with `Next actions (in order):`, or omits `## Carry-forward`, sets `Next: done`, and commits `docs(<slug>): close plan`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p08-s05.test.mjs`
- **Files:** edit `.github/skills/work-planner/SKILL.md`, `.github/skills/work-planner/references/PLAN-FORMAT.md`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p07-s01.test.mjs:74 - skill-text marker assertions`
- **Decisions:**
  - In `work-planner/SKILL.md` `Plan` mode: add forward peek on shared persisted shapes; add cross-plan baseline halt writing `Next: carry-forward PNN` (minimal `plan.md` on `P01`), committing `docs(<slug>): hold PNN on cross-plan failure`, and printing pasteable prompt + `Continue:`.
  - In `work-planner/SKILL.md`: add `### Carry-forward` mode handling both `carry-forward PNN` and `carry-forward` per R119/R120 (`docs(<slug>): clear carry-forward`, `Next actions (in order):`, `docs(<slug>): close plan`).
  - In `PLAN-FORMAT.md`: document `carry-forward` and `carry-forward PNN` in `Next Line`, plus `P0N -> P0N+k:` (legacy `PNN:` accepted) and closing-hold bullets in `## Carry-forward`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `pull-work/SKILL.md`
- **Done when:** `node --test --test-name-pattern="R119-01|R119-02|R119-03|R120-01|R120-02" ".github/tools/workflow-core/tests/acceptance/p08-s05.test.mjs"` exits 0 (and full suite excluding `{regression-exclude}` exits 0); targets R119-01, R119-02, R119-03, R120-01, R120-02; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - pull-work Carry-forward closing gate and casual manual smoke probes

- **Kind:** build
- **Goal:** Update `pull-work/SKILL.md` so final Phase completion sets `Next: carry-forward` when `## Carry-forward` is non-empty (or `Next: done` directly when empty), never deletes `## Carry-forward` entries, and prints casual manual smoke probes once without tracking them.
- **Depends on:** S04
- **Tier:** junior - adds pinned `## Carry-forward` and `Manual smoke probes (optional):` rules to `pull-work/SKILL.md`
- **Review:** required - test literal in product code
- **Scenarios:**
  - R120-03: Given `.github/skills/pull-work/SKILL.md`, when checked for `## Carry-forward` ownership and final Phase completion, then `/pull-work` never deletes entries from `## Carry-forward`, sets `Next: carry-forward` with the `/work-planner` Continue line when `## Carry-forward` is non-empty at final Phase completion, and sets `Next: done` with no Continue line when empty.
  - Q-clean-plan-closing-overhead: Given `.github/skills/pull-work/SKILL.md`, when a final Phase completes with `## Carry-forward` empty, then `Next: done` is set in that Phase's completion commit with 0 extra `/work-planner` runs, 0 extra commits, and 0 Developer questions.
  - R121-01: Given `.github/skills/pull-work/SKILL.md`, when checked for casual manual smoke probes, then optional probes print once in the completion brief under `Manual smoke probes (optional):` noting `/work-planner <slug> bug: <description>`, never enter `## Carry-forward` or tracked files, and never block `Next: done`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p08-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p07-s01.test.mjs:74 - skill-text marker assertions`
- **Decisions:**
  - In `pull-work/SKILL.md` Gate / Phase completion: state `/pull-work` may append staging notes or closing holds to `## Carry-forward` and never deletes entries; on final Phase completion, set `Next: carry-forward` (with `/work-planner` Continue line, followed by skill-review line in Home layout) if `## Carry-forward` is non-empty, or `Next: done` (no Continue line) if omitted/empty.
  - In `pull-work/SKILL.md` Brief: add `Manual smoke probes (optional):` rule stating probes print once in the brief with `/work-planner <slug> bug: <description>`, never enter `## Carry-forward` or tracked files, and never block `Next: done`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `work-planner/SKILL.md`
- **Done when:** `node --test --test-name-pattern="R120-03|Q-clean-plan-closing-overhead|R121-01" ".github/tools/workflow-core/tests/acceptance/p08-s06.test.mjs"` exits 0 (and full suite excluding `{regression-exclude}` exits 0); targets R120-03, Q-clean-plan-closing-overhead, R121-01; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - code-review concrete failing input and pull-work 3-step proof ladder

- **Kind:** build
- **Goal:** Require a concrete failing input on every `code-review` finding and implement the 3-step proof ladder in `pull-work/SKILL.md` with no parking in `## Carry-forward`.
- **Depends on:** S06
- **Tier:** senior - defines the 3-step proof ladder, Step 1 temporary probe placement/cleanup outside `Oracle`, Step 2 `>100x` headroom check, and Step 3 escalation
- **Review:** required - no mutation gate (and changes `code-review.agent.md` contract)
- **Scenarios:**
  - R122-01: Given `.github/agents/code-review.agent.md` and `.github/skills/pull-work/SKILL.md`, then both require `- failing input: <concrete input>` on every finding line, omit speculative concerns without one, and `/pull-work` drops any input-less note without writing to `## Carry-forward`, `plan.md`, or `phase-NN.md`.
  - R122-02: Given `.github/skills/pull-work/SKILL.md` `## Review`, then Step 1 runs temporary probes strictly outside `Oracle` (in OS temp dir) and deletes them before any commit or stop, printing `- <path>:<line> — checked, holds (probe: ...)` in the brief only on pass, routing to `build`/`fix`/`/behavior-spec` on reproduce, and never printing `"checked, holds"` on probe execution error.
  - R122-03: Given `.github/skills/pull-work/SKILL.md` `## Review`, then Step 2 measures real repository/product data against the failure limit: if strictly `>100x` headroom, prints `- <path>:<line> — checked, holds (measured: <real value> vs limit <failure limit>; revisit if <concrete trigger>)` in the brief only; if `<=100x` or unmeasurable, proceeds to Step 3.
  - R122-04: Given `.github/skills/pull-work/SKILL.md` `## Review`, then Step 3 creates a `fix` Card with `Restores: review - <finding>` and the full suite as `Done when`, and `/pull-work` never parks any `code-review` finding in `## Carry-forward`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p08-s07.test.mjs`
- **Files:** edit `.github/agents/code-review.agent.md`, `.github/skills/pull-work/SKILL.md`
- **Patterns:** `.github/tools/workflow-core/tests/acceptance/p06-s01.test.mjs:1 - agent-file marker checks`
- **Decisions:**
  - In `.github/agents/code-review.agent.md`: update `findings` line format to `path:line - class - what is wrong and why - failing input: <concrete input>` and instruct omitting speculative concerns lacking a concrete failing input.
  - In `.github/skills/pull-work/SKILL.md` `## Review`: require `- failing input: <concrete input>` in the Review dispatch prompt (full Copilot CLI / Claude Code parity); drop input-less notes; never park findings in `## Carry-forward`; implement Step 1 (temporary probes in OS temp dir via `try/finally` outside `Oracle`, deleted before commit/stop; `"checked, holds (probe: ...)"` brief-only on pass; route defect on fail; escalate/stop on probe error), Step 2 (`>100x` headroom -> `"checked, holds (measured: ... vs limit ...; revisit if ...)"` brief-only; `<=100x` -> Step 3), and Step 3 (`fix` Card with `Restores: review - <finding>` and full suite `Done when`).
- **Do not:** edit `.github/tools/workflow-core/tests/**`
- **Done when:** `node --test --test-name-pattern="R122-01|R122-02|R122-03|R122-04" ".github/tools/workflow-core/tests/acceptance/p08-s07.test.mjs"` exits 0 (and full suite excluding `{regression-exclude}` exits 0); targets R122-01, R122-02, R122-03, R122-04; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - Include Spec and Reconciled in P01 cross-plan baseline halt minimal plan.md

- **Kind:** fix
- **Goal:** Ensure `2b. Cross-plan baseline halt` in `work-planner/SKILL.md` includes `Spec` and `Reconciled` (set to HEAD's spec commit) in a minimal `P01` `plan.md` so the next `/work-planner` run routes to `carry-forward` rather than `reconcile`.
- **Depends on:** S07
- **Tier:** main - 1-line inline fix to `work-planner/SKILL.md`
- **Review:** required - review-driven fix card
- **Restores:** review - P01 cross-plan baseline halt minimal plan.md omits Spec and Reconciled, causing route.mjs to route to reconcile instead of carry-forward
- **Files:** edit `.github/skills/work-planner/SKILL.md`
- **Patterns:** `.github/skills/work-planner/SKILL.md:84 - 2b. Cross-plan baseline halt`
- **Decisions:** In `.github/skills/work-planner/SKILL.md` line 84 (`2b. Cross-plan baseline halt`), change `(slug, lane, current state)` to `(slug, Spec, Lane, Reconciled set to HEAD's spec commit, Current state)`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; edit `route.mjs` or `reconcile-check.mjs`
- **Done when:** `node --test --test-skip-pattern="\[R42-05\]|\[R47-03\]" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/acceptance/*.test.mjs" "tests/glossary-alignment/*.test.mjs" "tests/home-repo-workflow/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
