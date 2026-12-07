# Incubation - Workflow Core Source and Deployment

Status: graduated
Started: 2026-12-06
Updated: 2026-12-06

## Spark

- Move all deployable `Workflow Core` assets (`agents/`, `hooks/`, `skills/`, `tools/`, `user-interaction.md`) and `.claude/settings.json` out of Harness auto-load directories (`.github/` and `.claude/`) in `Personal.Workflow` into a single Harness-neutral core directory.
- The Developer dogfoods changes from the `Home Repo` when working in `Personal.Workflow` and does not want the source checkout to load a second copy of skills, agents, or hooks into Harness context.
- Absorb `.workflow/incubations/guard-hook-registration.md` (fixing copy-layout locked-tests hook registration across Harnesses) so the source move and copy-layout hook fix happen once without rework, while keeping the source ready for future Harnesses without guessing their formats upfront.

## Current Mental Model

`Personal.Workflow` owns the Harness-neutral `Workflow Core` source (`skills/`, `agents/`, `hooks/`, `tools/` with its `tests/` and `support/` kept intact, `user-interaction.md`, and the copy-layout `.claude/settings.json` template) alongside sibling `language-addons/` and `home/` folders. The source checkout contains no `.github/` or `.claude/` auto-load directories, so dogfooding inside `Personal.Workflow` runs strictly through the `Home Repo`.

The Developer chooses the runtime layout:
- **Home Repo:** `scripts/update-home.mjs` (`Update Script`) installs from the neutral core directory into the `Home Repo`, and `home/launch.mjs` (`Launch Script`) starts Claude Code or Copilot CLI with a temporary session plugin running `guard-locked-tests.mjs` via an absolute path.
- **Copy layout:** Developers copy from the neutral core directory using updated manual `Copy-Item` steps in `README.md` (no copy CLI). Inside a copy-layout `Project Repo`, runtime paths stay `.github/` and `.claude/` (so runtime paths inside `SKILL.md` files do not change), and the locked-tests guard is registered once in `.claude/settings.json` using the proven `node -e` one-liner (`CLAUDE_PROJECT_DIR || '.'`) while `.github/hooks/locked-tests.json` is dropped.

```text
Personal.Workflow (source — no .github/ or .claude/)
  neutral core dir (skills, agents, guard script, copy-layout settings.json, tools, user-interaction.md)
  + language-addons/ + home/
    |-- scripts/update-home.mjs --> Home Repo (Launch Script plugin runs guard with absolute path)
    +-- README.md copy steps -----> Project Repo (.github/ core + single .claude/settings.json one-liner;
                                                  no locked-tests.json)
```

### Observed Evidence

- **Live duplicate-load confirmation (2026-12-06):** In a Copilot CLI session running in `C:\Projects\Personal.Workflow` with `C:\Projects\workflow-home` attached, `/incubate` loaded from `C:\Projects\Personal.Workflow\.github\skills\incubate` instead of the `Home Repo`.
- **Top-level repo audit (2026-12-06):** `.github/` contains only `agents/`, `hooks/`, `skills/`, `tools/`, and `user-interaction.md` (untruncated listing); `.claude/` contains only `settings.json` (used for the copy-layout Claude hook). `scripts/` contains only `update-home.mjs` and `probe-agent-pins.mjs` (no copy CLI exists).
- **Throwaway checkout probe (2026-12-06, `$env:TEMP` git repo with no `.github/` or `.claude/` and decoy `workflow-core/` files, launched via `C:\Projects\workflow-home\launch.mjs`):**
  - **Claude Code (`--debug-file`, `stream-json`):** Ignored repo and decoy files (`project=[]`; `has_decoy=False` for skills and agents; 0 decoy hook matches); loaded all 12 Workflow Core skills and Home agents; fired `guard-locked-tests.mjs` **once** on `Read` from `plugin workflow-stack@inline` with exit `0` and 0 errors.
  - **Copilot CLI `1.0.121` (`--log-level debug`):** Ignored decoy files (0 matches); loaded all 12 Workflow Core skills and Home agents from `C:\Projects\workflow-home` and loaded `workflow-stack` plugin with 0 errors. *(Hook did not fire in the untrusted temp folder, consistent with Copilot CLI's documented untrusted-folder skip; trusted-folder plugin firing was verified in `guard-hook-registration.md` probes P1–P5.)*
- **Reference counts observed across `Personal.Workflow`:**
  - Live scripts/source tools: `scripts/update-home.mjs` (13), `.github/tools/skill-review/src/fix-commit.mjs` (2), `skill-version.mjs` (3), plus 2 skill scripts.
  - Active docs & Glossary: `README.md` (26), `.workflow/language.md` (2).
  - Live tests: 424 matches across 183 files (`tests/`: 313 in 132 files, including 100 `tests/skill-review/` files averaging ~1.4 matches each; `.github/tools/*/tests/`: 111 in 51 files). `.claude/settings.json` has 1 live test file (`tests/home-repo-workflow/p01-s02.test.mjs`, 3 matches).
  - Historical `.workflow/` files: 1,281 matches across 87 files (plans, sessions, ADRs, incubations — untouched).
- **`skill-review` history & Pool check (2026-12-06):** `skill-review pool` reported 31 open Pool entries in `Personal.Workflow` (`behavior-spec`: 5, `brain-storm`: 2, `conventional-commit`: 3, `incubate`: 8, `pull-work`: 5, `work-planner`: 8). Because `/skill-review` requires manual Developer approval at `Observation Review` for every single run, draining the Pool cannot be delegated to `senior-engineer`. Keeping one isolated legacy `.github/` fallback inside `skill-version.mjs` preserves full historical fidelity for all pre-move commits with zero manual draining.
- **Carried-over hook probes (from `guard-hook-registration.md`, Windows, Claude Code 2.1.337, Copilot CLI 1.0.121):**
  - Claude Code relative hook path fails after `cd`; `${CLAUDE_PROJECT_DIR}` placeholder breaks Copilot CLI (which fails closed on errored `preToolUse` hooks).
  - Copilot CLI reads `.claude/settings.json` hooks as well as `.github/hooks/*.json`, causing duplicate/triple runs when both exist alongside the Launch plugin.
  - The `node -e` one-liner reading `CLAUDE_PROJECT_DIR || '.'` survives `cd` and honors the guard's two-format deny output in both Harnesses; dropping `.github/hooks/locked-tests.json` removes both duplicate runs and the fail-open `|| '{}'` fallback.

## What Fits vs. What Clashes

| Dimension | Initial Idea | Settled Framing |
| --- | --- | --- |
| Scope of files moving | Move `.github/` Workflow Core out of Harness discovery. | Move **both** `.github/` and `.claude/` (`settings.json`) into one neutral core directory; keep `language-addons/` and `home/` at repo root; keep `tools/` tests/support intact inside `tools/`. |
| Copy-layout deployment | Update an existing copy CLI. | No copy CLI exists; update the manual `Copy-Item` block in `README.md` instead of building a CLI. |
| Harness neutrality depth | Neutral for future Harnesses including Antigravity. | **Path neutrality now, format neutrality later:** move out of `.github/` and `.claude/` now; defer agent frontmatter redesign, new Harness adapters (Antigravity/Codex), and a Harness-onboarding checklist until a third Harness is chosen and verified. |
| `guard-hook-registration.md` | Separate graduated incubation (A1 hook-only move + A2/A2b copy-layout fix). | Absorbed here: A1 is solved by the full move, and folding A2/A2b in avoids migrating `locked-tests.json` only to delete it and avoids updating `README.md` and R35 tests twice. |
| Pre-move `skill-review` history | Unclear whether to start fresh or drain the Pool. | Keep one isolated legacy `.github/` fallback inside `skill-version.mjs` (Approach 2) so all 31 existing Pool entries keep exact historical accuracy without manual draining. |

## Tensions & Tradeoffs

- **Mechanical test breadth vs. small logic change:** Live logic changes touch only a handful of scripts, `README.md`, and `.workflow/language.md`, while ~183 live test files (~424 matches) need mechanical path updates. Historical `.workflow/` plans, sessions, ADRs, and research docs stay untouched.
- **No accidental fallback in `Personal.Workflow`:** Removing `.github/` and `.claude/` means opening `Personal.Workflow` directly (outside the `Home Repo` Launch Script) loads zero workflow skills, agents, or hooks—intended under the Developer's dogfooding rule.
- **Isolated historical `.github/` fallback:** `skill-version.mjs` retains one legacy `.github/` fallback strictly for pre-move git commits (`git show <sha>:<path>`); all live source-aware tools stop scattering hardcoded `.github/` references.
- **Worktree caveat (from `guard-hook-registration.md`):** With the `node -e` one-liner in copy layout, Claude worktrees resolve `CLAUDE_PROJECT_DIR` to the main checkout (acceptable unless a worktree branch modifies the guard script itself).
- **Simplest 80/20 baseline:** Relocate `.github/` and `.claude/` into one neutral core folder, apply the proven A2/A2b copy-layout hook fix in the same pass, keep `README.md` manual copy steps (no copy CLI), keep `tools/` tests/support in place inside `tools/`, keep one historical fallback in `skill-version.mjs`, and defer future Harness format/adapter changes until a third Harness is chosen.
- **Assumptions to verify:** macOS/Linux are out of scope by Developer decision. Copilot CLI plugin hook firing in a trusted folder without `.github/`/`.claude/` relies on combining today's untrusted-folder discovery probe with `guard-hook-registration.md` probes P1–P5; confirm once in `Personal.Workflow` (a trusted folder) after the move.

## Sources

- [Claude Code hooks reference](https://code.claude.com/docs/en/hooks) — hooks run in agent cwd; `CLAUDE_PROJECT_DIR` and worktree behavior (carried over from `guard-hook-registration.md`).
- [Copilot CLI hooks reference](https://docs.github.com/en/copilot/reference/hooks-reference) — repo hook cwd, `.claude/settings.json` reading, `COPILOT_PROJECT_DIR`, and fail-closed hook errors (carried over from `guard-hook-registration.md`).
- `docs/research/claude-guard-locked-tests-hook-failures.md` — original Claude Code hook failure timeline.
- `.workflow/incubations/guard-hook-registration.md` — absorbed into this incubation (status updated to `dropped`).

## Open Threads

- none

## Graduation Framing

- **Distilled idea:** Move all deployable `Workflow Core` files out of `.github/` and `.claude/` in `Personal.Workflow` into a single Harness-neutral core directory so dogfooding runs strictly from the `Home Repo` with zero duplicate context, and apply the already-probed copy-layout locked-tests hook fix (from `guard-hook-registration.md`) in the same pass.
- **Keep:**
  - Move all of `.github/` (`agents/`, `hooks/`, `skills/`, `tools/` with its `tests/` and `support/` kept intact, `user-interaction.md`) and `.claude/settings.json` into the neutral core directory; leave no `.github/` or `.claude/` auto-load folders in `Personal.Workflow`; keep `language-addons/` and `home/` at repo root.
  - Keep runtime copy-layout paths inside skills unchanged (`.github/` in a copy-layout `Project Repo`, mapped to `$WORKFLOW_HOME` in Home layout).
  - Update `scripts/update-home.mjs` (`Update Script`) and the manual `Copy-Item` instructions in `README.md`.
  - Remove scattered hardcoded `.github/` source references in source-aware tools (`update-home.mjs`, `fix-commit.mjs`, etc.), while keeping one isolated historical `.github/` fallback in `skill-version.mjs` for pre-move commits.
  - From `guard-hook-registration.md`: drop `.github/hooks/locked-tests.json` (and its fail-open fallback); register the copy-layout guard once in `.claude/settings.json` with the proven `node -e` one-liner (`CLAUDE_PROJECT_DIR || '.'`); keep `guard-locked-tests.mjs` and its two-format deny output unchanged.
  - Update live repo tests (~183 files) and `.workflow/language.md` (`Glossary`); leave historical `.workflow/` plans, sessions, ADRs, and research docs untouched.
- **Reject / Defer:**
  - Building a copy CLI; manual upfront draining of the `skill-review` Pool; restructuring `tools/` test folders into top-level `tests/`.
  - Redesigning agent frontmatter or hook schemas for future Harnesses, adding Antigravity/Codex, or adding a Harness-onboarding checklist before a third Harness is chosen and verified.
  - From `guard-hook-registration.md`: `${CLAUDE_PROJECT_DIR}` placeholder, `--setting-sources`, Copilot `disabledHooks`/`disableAllHooks`, and a tool matcher (for now).
- **Questions for `brain-storm`:**
  - Exact name of the new Harness-neutral core directory in `Personal.Workflow`.
  - How source-aware tools share or resolve the source core path without scattered hardcoded literals.
  - How existing requirements/specs (including R35-15..18 for hook registration and the `Workflow Core` Glossary entry) are updated.
- Handoff: `/brain-storm from .workflow/incubations/workflow-core-source.md`
