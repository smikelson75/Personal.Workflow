# Automated Feature Orchestration Across Harnesses

**Purpose:** Background research and high-level architecture for automating the `work-planner` ↔ `pull-work` loop (within one Product or across multiple Products) until a feature is complete, while keeping a single interactive orchestrating session in the Developer's harness of choice and bubbling up human-only decisions (`brain-storm`, `behavior-spec`, ADRs, stalls, approvals). Intended for review and as input to a future `brain-storm` session.

**Related workflow files:**
- [work-planner SKILL.md](../../.github/skills/work-planner/SKILL.md)
- [pull-work SKILL.md](../../.github/skills/pull-work/SKILL.md)
- [PLAN-FORMAT.md](../../.github/skills/work-planner/references/PLAN-FORMAT.md)
- [PHASE-FORMAT.md](../../.github/skills/work-planner/references/PHASE-FORMAT.md)

---

## 1. Spawning Sessions Across Harnesses (Antigravity, Claude Code, Copilot CLI)

An agent's built-in shell tool is non-interactive: it cannot hand a live TTY/TUI directly to the Developer. Spinning up sessions from an agent or automation script therefore falls into three distinct mechanisms:

| Mechanism | Antigravity (`agy`) | Claude Code (`claude`) | GitHub Copilot CLI (`copilot`) |
|---|---|---|---|
| **Headless one-shot (for automated workers)** | `agy -p "<prompt>"` (supports `--output-format json\|stream-json`) | `claude -p "<prompt>"` (supports JSON output) | `copilot -p "<prompt>"` (supports `--silent`, `--output-format json`) |
| **Interactive with initial prompt (for human handoff)** | `agy -i "<prompt>"` | `claude "<prompt>"` | `copilot -i "<prompt>"` |
| **Resume / attach to existing session** | `agy --conversation <id>` or `agy -c` | `claude --resume <id>` or `claude -c` | `copilot --resume <id>` |
| **Native local session API** | `ConversationService` (`CreateConversation`, `GetConversation`, `ListConversations` over HTTP+JSON via `$ANTIGRAVITY_LS_ADDRESS` & `$ANTIGRAVITY_CSRF_TOKEN`) | None built-in (launch via OS terminal/multiplexer) | None built-in (launch via OS terminal/multiplexer) |

### Launching an interactive window on Windows
When human handoff *is* desired, an agent or host script can spawn a new Windows Terminal tab or pane in a target worktree/directory and seed it with an initial prompt:

```powershell
wt -w 0 new-tab -d "C:\Projects\repo\.worktrees\my-card" -- agy -i "Pick up Card 3..."
```

*(The same pattern works for `claude "<prompt>"` and `copilot -i "<prompt>"`, or via `tmux` under WSL.)*

### Practical constraints
- **Sandbox boundary:** Inside a sandboxed shell, child CLIs generally cannot reach external model APIs or spawn visible desktop terminal windows. Launching child CLIs (or calling Antigravity's local `ConversationService`) requires running outside the inner sandbox (explicit approval or an outer host driver/hook).
- **Nested-session guards:** Some CLIs (notably Claude Code via `CLAUDECODE` environment variables) detect nested invocations and block unless launched with a cleaned environment.
- **Interactive tabs vs. headless workers:** For an automated `work-planner` ↔ `pull-work` loop where the Developer is intentionally *not* in the loop, spawning interactive TUI windows per hop creates tab clutter and fragile exit handling. Ephemeral **headless** workers (`-p`) are cleaner, deterministic, and portable across all three harnesses—while the recorded session ID still allows optional interactive attachment (`--conversation` / `--resume`) for debugging.

---

## 2. Built-In Advantage of the Current Workflow

The existing workflow already has the hard structural properties needed for reliable automation:
- **Durable file-backed state machine:** `plan.md` (`Next:`, `Lane:`, `Reconciled:`, `Tests locked:`, `## Carry-forward`) and `phase-NN.md` in Git hold all current truth. No chat memory is required across hops.
- **Deterministic routing:** `route.mjs` inspects arguments, Glossary, spec reconcile hash (`reconcile-check.mjs`), working tree, and `Next:` to choose the exact mode without LLM guesswork.
- **Fresh-conversation handoffs by design:** `work-planner` and `pull-work` already terminate cleanly at mode boundaries and hand off via Git commits + `Continue:` lines to avoid carrying stale context.
- **Automated quality and safety nets:** `card-reviewer`, `Planning Sweeps`, `tracked-docs`, `suite-line`, locked acceptance tests, `mutation-run`, and three-lens `code-review` already catch most planning and execution defects deterministically.

---

## 3. High-Level Architecture

Split orchestration into three layers so the Developer stays in **one interactive session** (in whichever harness they prefer) while the inner planning/execution loop runs headless and harness-agnostically:

```text
+-------------------------------------------------------------------+
|  INTERACTIVE ORCHESTRATOR SESSION (agy / claude / copilot)        |
|  Control Plane (e.g., /run-feature <feature-or-slugs>)            |
|  - Holds the human conversation and Feature goal                  |
|  - Runs /brain-storm and /behavior-spec directly with Developer   |
|  - Handles ADRs, approvals, stalls, then resumes the Driver       |
+---------------------------------+---------------------------------+
                                  | invokes / resumes (receives JSON stop envelope)
                                  v
+-------------------------------------------------------------------+
|  DETERMINISTIC FEATURE DRIVER (Node ESM script, 0 LLM tokens)     |
|  - Reads Feature Manifest (target Products + Work Stack + policy) |
|  - Calls route.mjs to pick exact (Product, skill, mode)           |
|  - Enforces loop, retry, budget, and cross-product cycle guards   |
|  - Spawns one fresh worker per hop via the Harness Adapter        |
+---------------------------------+---------------------------------+
                                  |
          +-----------------------+-----------------------+
          v                       v                       v
  [Harness Adapter]       [Harness Adapter]       [Harness Adapter]
   agy -p ...              claude -p ...           copilot -p ...
  (fresh /work-planner or /pull-work worker; commits to git & exits)
```

### Layer responsibilities
1. **Interactive Orchestrator (Control Plane):**
   - Runs in the Developer's chosen harness (`agy`, `claude`, or `copilot`).
   - Never runs planning or coding cards inline; its context stays minimal and token-efficient.
   - Launches the Feature Driver, relays concise progress summaries (not raw worker transcripts), conducts human-in-the-loop escalations directly with the Developer, and re-invokes the Driver once resolved.
2. **Deterministic Feature Driver (`feature-driver.mjs`):**
   - Plain Node ESM script spending **0 LLM tokens** on routing and state transitions.
   - Wraps `route.mjs` at the multi-product/feature level.
   - Spawns fresh headless workers one hop at a time, parses their structured stop envelope, and loops automatically on mechanical handoffs.
   - Exits back to the Orchestrator with a structured JSON escalation payload the moment human action is required or the feature finishes.
3. **Ephemeral Headless Workers + Harness Adapter:**
   - Each `work-planner` or `pull-work` run executes in a clean headless session (`agy -p`, `claude -p`, or `copilot -p`) through a small Harness Adapter interface: `spawnWorker({ harness, cwd, prompt, env, model, timeout })`.
   - Allows the Orchestrator and workers to use the same harness—or mix harnesses/models per role—without changing workflow logic.

---

## 4. Cross-Product Coordination (Same Repo & Multi-Repo)

A feature often spans multiple Phases of one Product or requires hopping into a sibling Product (e.g., `Cross-plan baseline halt`, a `Carry-forward` hold naming an owning sibling plan, or a `land.mjs status` sibling hold).

### Feature Manifest
Track feature-level state in a lightweight manifest (e.g., `.workflow/features/<feature-slug>.json` or CLI-seeded runtime state):
- **`targets`**: ordered list of `{ slug, repoPath }` entries belonging to the feature.
- **`stack`**: active execution stack for temporary detours into blocking sibling Products.
- **`allowDetourTo`**: policy controlling whether the Driver may auto-pivot into a sibling Product outside `targets` (e.g., `targets-only`, `same-repo`, or explicit allow-list).
- **`policy`**: autonomy level and safety budgets.

### Work Stack behavior
1. Driver works the top Product `A` on the stack (`cwd = A.repoPath`).
2. If `A` stops with a cross-product hold naming Product `B` (failing-suite baseline hold, `Carry-forward` hold, or `land.mjs` sibling hold):
   - Check `allowDetourTo` and check whether `B` is already on the stack.
   - **Cycle detected (`A -> B -> A`):** Immediately halt and return `ESCALATE_HUMAN` (deadlock) to the Orchestrator.
   - **Otherwise:** Push `B` onto the stack and run `work-planner ↔ pull-work` on `B` until `B` clears the hold or reaches `Next: done`.
3. Pop `B` and return to `A`; `route.mjs` routes `A` to `work-planner` (`Carry-forward` verification), which clears the hold and resumes `A`.

### Same-repo vs. different-repo nuances
- **Same repository:** Products share one working tree and Working Branch, so the Driver executes strictly serially using the Work Stack (or isolates independent products via Git worktrees if parallel execution is ever added later, subject to `land.mjs` coordination).
- **Different repositories:** Each target carries its own `repoPath`. The Driver simply switches `cwd` when pivoting across the stack. Cross-repo contract breaks surface naturally as `ESCALATE_UPSTREAM` (`behavior-spec`) back to the Orchestrator.

---

## 5. Machine-Readable Stop Envelope & Upstream Escalation Loop

Today, stops are communicated through prose brief lines (`Continue: ...`, `/behavior-spec <slug> — ...`, `Stall: ...`) plus `plan.md` edits. For reliable automation, pair Git/`plan.md` inspection with a structured **Stop Envelope** emitted at the end of every worker turn (and validated by a deterministic post-turn inspector script):

| Outcome Class | Typical Triggers | Driver Action |
|---|---|---|
| `HANDOFF_LOCAL` | `Next:` moves between `work-planner` and `pull-work` on the same Product (e.g., tests locked → dispatch; phase done → `plan PNN+1`; `blocked SNN` → `Revise`) | Auto-continue in next fresh worker |
| `HANDOFF_SIBLING` | Cross-plan baseline halt, `Carry-forward` hold naming `<sibling-slug>`, or `land.mjs status` sibling hold | Push sibling onto Work Stack (subject to scope/cycle guards) and continue |
| `ESCALATE_UPSTREAM` | Spec missing, blocking `Open Decision`, `phase-lead` `spec-gap`, Card Check contradiction, defect where spec is silent/wrong (`behavior-spec`); or new requirement (`brain-storm`) | **Stop driver**; return `{ skill, slug, repoPath, reason, refs }` to Orchestrator |
| `ESCALATE_HUMAN` | `ADR candidate`, `Scope: assertion` test-fix, disputed Card Check, unexpressible scenario, waiver cap exceeded, `Stall:`, dirty tree, nested Git repo, outside cause, cycle deadlock, or Branch Landing approval | **Stop driver**; return `{ kind, slug, summary, options, sessionId }` to Orchestrator |
| `FEATURE_DONE` | Every target Product is `Next: done` (and landed per policy) | **Stop driver**; return completion summary to Orchestrator |

### Closed-loop example: `spec-gap` during execution
1. A headless `pull-work` worker hits a `phase-lead` `spec-gap` on Product `B`, commits `docs(B): block S04`, and exits with `ESCALATE_UPSTREAM { skill: "behavior-spec", slug: "B", gap: "..." }`.
2. The Feature Driver exits cleanly and returns that JSON envelope to the Developer's interactive Orchestrator session.
3. The Orchestrator explains the gap and invokes `/behavior-spec B` directly with the Developer in the same interactive session.
4. Once `/behavior-spec B` commits the updated spec, the Orchestrator re-invokes the Feature Driver.
5. The Driver runs `route.mjs` → `reconcile-check.mjs` reports `changed` → spawns a fresh headless `work-planner` in `reconcile` mode → updates the plan/cards → hands off back to `pull-work` and continues until the feature completes.

---

## 6. The Autonomy Policy Dial (Checkpoints)

Currently, `Escalate Only` pauses at **every** Setup-Card Approval, **every** Phase Review, and **every** Branch Landing. Without an explicit policy knob, an automated loop would pause at every phase boundary.

Formalize a non-interactive contract (`WORKFLOW_NONINTERACTIVE=1` + `WORKFLOW_AUTONOMY=<mode>`) with clear invariants:

### Always escalate to the Developer (hard invariants)
- Upstream redirects: `/brain-storm` and `/behavior-spec`
- `ADR candidates` (hard-to-reverse architecture decisions)
- `Scope: assertion` test-fix cards (changing what a locked test expects)
- `Card Check` disputed findings or contradictions
- Scenarios or quality thresholds that cannot be expressed as black-box tests
- Mutation equivalents over the waiver cap (`mutation-round.mjs` exit 6)
- `Stall:` caps, dirty working trees, nested Git repositories, outside causes (missing tool, network, credential, permission)

### Configurable checkpoints
- **Supervised (`supervised`):** Pause at every Setup-Card Approval, Phase Review, and Branch Landing (current human-in-the-loop behavior, automating only mechanical `work-planner ↔ pull-work` handoffs and cross-product hops).
- **Conditional-Auto (`conditional` — recommended default for feature runs):**
  - **Setup-Card Approval & Phase Review:** Auto-approve and lock tests *if and only if* `Card Check` reports 0 disputes, 0 contradictions, 0 `ADR candidates`, 0 `Scope: assertion` changes, and 0 unexpressible scenarios. Otherwise escalate to the Orchestrator.
  - **Branch Landing:** Configurable sub-policy:
    - `land-at-feature-end` (safest): Hold branch landing during intermediate phases and present one consolidated `Landing Audit` approval when the entire feature reaches `Next: done`.
    - `auto-land-clean`: Auto-land clean phases when `landing-audit.mjs` passes with no conflict/refresh failure; escalate on any anomaly.

Unifying existing ad-hoc headless clauses (`With no Developer to answer, ...`) under `WORKFLOW_NONINTERACTIVE=1` ensures a headless worker **never** hangs waiting for terminal input.

---

## 7. Essential Guardrails

- **Git as sole durable source of truth:** Never rely on Orchestrator chat memory for Product state. If a worker or Driver crashes mid-run, re-running `/run-feature` reads `plan.md`'s `Next:` and `git status` to resume cleanly.
- **Loop, retry, and hop budgets:**
  - Cap total hops per Driver invocation (e.g., max 25).
  - Cap repeated `blocked SNN → Revise → ready → blocked SNN` cycles on the same Card across fresh sessions (e.g., max 2 cross-session cycles before escalating as `ESCALATE_HUMAN`).
  - Detect cross-product dependency cycles (`A -> B -> A`) immediately.
- **Harness Adapter hygiene:**
  - Strip nested-session environment variables (such as `CLAUDECODE`) before spawning child CLIs.
  - Enforce per-worker wall-clock timeouts and capture stdout/stderr + session IDs to a run log (outside tracked Git files) for post-mortem debugging.
  - Pass explicit, scoped permission/sandbox flags appropriate for each CLI's headless mode.

---

## 8. Suggested Incremental Build Path

1. **Contract first:** Add `WORKFLOW_NONINTERACTIVE` / `WORKFLOW_AUTONOMY` semantics and a deterministic Stop Envelope inspector (reading Git + `plan.md` + worker stop block) to `work-planner` and `pull-work`.
2. **Single-product Driver + Harness Adapter:** Build `feature-driver.mjs` with adapters for `agy`, `claude`, and `copilot`, supporting `supervised` and `conditional` autonomy on a single Product slug.
3. **Cross-product Work Stack:** Add the Feature Manifest (`targets`, `stack`, `allowDetourTo`, `repoPath`), sibling hold detection, and cycle/budget guards.
4. **Orchestrator skill (`/run-feature`):** Add a thin interactive Orchestrator skill that invokes the Driver, renders progress, runs `/behavior-spec` or `/brain-storm` inline on `ESCALATE_UPSTREAM`, handles `ESCALATE_HUMAN` decisions, and resumes the Driver until `FEATURE_DONE`.

---

## 9. Open Questions for a Future `brain-storm`

1. **Feature scope definition:** Should a "feature" be an explicit checked-in file (e.g. `.workflow/features/<slug>.md`), or a lightweight runtime/ephemeral list of Product slugs passed to `/run-feature`?
2. **Branch Landing timing:** When a feature spans multiple Phases or Products in one repo, should intermediate phases land automatically or wait for one final Developer-approved Feature Landing?
3. **Cross-product detour permissions:** When Product `A` hits a baseline failure owned by sibling `B`, should the Driver auto-fix `B` by default, or only when `B` is explicitly listed in the feature's targets?
4. **Mixed-harness execution:** Should the Harness Adapter allow pinning different harnesses or models per skill (e.g., Claude Code or Gemini Neon for `work-planner`, cheaper/faster workers for `pull-work`), or inherit the Orchestrator's harness by default?
5. **Skill Review integration:** In the Home layout, `pull-work` appends `Next: run /skill-review to review this Phase's Conversations.`—should automated feature runs queue completed worker session IDs for batch `/skill-review` at feature end?
