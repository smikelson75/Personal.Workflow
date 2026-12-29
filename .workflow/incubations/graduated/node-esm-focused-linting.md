# Incubation - Node ESM Focused Linting

Status: graduated
Started: 2026-12-21
Updated: 2026-12-21

## Spark
- Add linting to the `node-esm` `Language Add-on` mirroring `node-javascript` (`eslint-javascript`) plus the offline maintainability and structure guardrails added in the prior Conversation (`eslint-plugin-sonarjs@^4` curated rules, `max-depth`, `max-params`, and test relaxations).
- Goal: give coding agents (`junior-engineer` and `senior-engineer`) fast, zero-review-token feedback **inside the inner development loop** so code stays readable for human reviewers and easier for future agents to work inside—without turning linting into a whole-repo gate that blocks adoption on existing codebases.

## Current Mental Model
- **Core framing:** Linting belongs in the engineer's inner loop focused strictly on the files a Card changes (`Card.Files`), not as a whole-repo gate on every Card. Whole-repo linting turns linting into another gate, forces huge upfront refactors on existing repositories, and stalls `junior-engineer` whenever a locked acceptance test or untouched legacy file has a violation.
- **Three coordinated pieces (first pass scoped strictly to `node-esm` + dogfooding in `Personal.Workflow`):**
  1. **`node-esm` code-style `Language Add-on`:** Mirrors `eslint-javascript` + the curated `eslint-plugin-sonarjs@^4` guardrails + core ESLint `no-shadow`, adapted for `.mjs` / `node:test` repos (including repos whose `package.json` omits `"type": "module"`).
  2. **Small, stack-agnostic `Workflow Core` `Card.Files` lint seam:** Scopes lint and format checks strictly to `Card.Files` inside `Done when` and post-Card verification (never during Pre-Dispatch `before`), checks newly authored acceptance tests before locking the `Oracle` at `Phase Review`, allows engineers to auto-format only their `Files`, and instructs engineers to stop-and-escalate rather than silently rewriting unrelated legacy code or exported signatures outside `Decisions`.
  3. **Pay-as-you-touch dogfooding in `Personal.Workflow`:** Enable the new `node-esm` linting on `Personal.Workflow` itself ahead of larger upcoming workstreams (such as `cross-product-simplification` Bridge Follow-up / Track C) so live feature work stress-tests the loop before porting the seam to `node-javascript`, `node-typescript`, and `csharp`.

```text
  One root eslint.config.mjs (path-based overrides, no "type": "module" needed)
  ├─ Production files          -> Full rules + curated sonarjs + no-shadow + Prettier
  ├─ Test files (**/tests/**,  -> Same bug/syntax/no-shadow/Prettier rules;
  │               **/*.test.*)    4 structural caps turned off
  └─ Ignored paths             -> dist/, coverage/, reports/, .stryker-tmp/,
                                  .github/skills/, .agents/, .worktrees/, .claude/

  Focused inner loop (Workflow Core Card.Files seam)
  ├─ Pre-Dispatch `before`     -> Runs tests only (lint skipped so existing
  │                               hotspots never mask failing acceptance tests)
  ├─ Phase Review / test-author-> Runs focused lint + format on newly authored
  │                               acceptance tests before locking the Oracle
  └─ Dispatch `Done when` &    -> Runs focused lint + format on Card `Files` only
     post-Card verify             (~17ms/file; locked tests & untouched files stay out;
                                   safe to auto-fix only `Files`; stop & escalate on
                                   unrelated legacy blockers outside `Decisions`)
```

### Explicit `node-esm` Linting Baseline Settings (Target Configuration)
These settings were verified together on Node `v25.9.0` without `"type": "module"` in `package.json`:

- **Dev dependencies:**
  - `eslint` (verified `10.17.0`)
  - `@eslint/js` (verified `10.0.1`)
  - `eslint-plugin-sonarjs@^4` (verified `4.2.3`; pin `^4` for ESLint 10 peer support—v3 targets ESLint 8/9 only)
  - `globals`
  - `prettier` (verified `3.10.3`)
  - `eslint-config-prettier` (verified `10.2.0`; flat config import `eslint-config-prettier/flat`)
- **Config filename:** `eslint.config.mjs` at the repository root (ESLint 10 CLI auto-discovers `eslint.config.mjs` as ESM even when `package.json` omits `"type": "module"`). Never place nested `eslint.config.*` files.
- **Global ignores (`globalIgnores` & `.prettierignore`):**
  - `dist/`, `coverage/`, `reports/`, `.stryker-tmp/`, `.github/skills/`, `.agents/`, `.worktrees/`, `.claude/` (plus `package-lock.json` in `.prettierignore`).
- **Base block (`files: ["**/*.{js,mjs,cjs}"]`, `extends: [js.configs.recommended]`, `plugins: { sonarjs }`, `languageOptions: { globals: globals.node }`, `linterOptions: { reportUnusedDisableDirectives: "error" }`):**
  - **Syntax & bug hygiene:**
    - `eqeqeq: ["error", "smart"]`
    - `"no-var": "error"`
    - `"prefer-const": "error"`
    - `"object-shorthand": "error"`
    - `"no-unused-vars": ["error", { argsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }]`
    - `"no-shadow": "error"` *(built-in ESLint core, 0 extra deps; prevents small models from confusing shadowed outer functions/imports/vars)*
  - **Curated maintainability & structure guardrails** *(explicitly cherry-picked instead of `sonarjs.configs.recommended` and with no `max-lines*` caps to avoid retry churn)*:
    - `"max-depth": ["error", 4]`
    - `"max-params": ["error", 4]`
    - `"sonarjs/cognitive-complexity": ["error", 15]`
    - `"sonarjs/no-identical-functions": "error"`
    - `"sonarjs/no-duplicated-branches": "error"`
    - `"sonarjs/no-all-duplicated-branches": "error"`
    - `"sonarjs/no-collapsible-if": "error"`
    - `"sonarjs/no-nested-conditional": "error"`
    - `"sonarjs/no-redundant-boolean": "error"`
- **Test relaxation block (`files: ["**/tests/**/*.{js,mjs,cjs}", "**/*.test.{js,mjs,cjs}"]`):**
  - Must match nested test directories (`**/tests/**`, not only root `tests/**`, because repos like `Personal.Workflow` hold nested test suites under `core/tools/*/tests/`).
  - Turns off only the four structural caps: `"max-depth": "off"`, `"max-params": "off"`, `"sonarjs/cognitive-complexity": "off"`, `"sonarjs/no-identical-functions": "off"`.
  - Keeps bug/syntax hygiene, `no-shadow`, simple clarity rules, and Prettier active on tests.
- **Formatting block (last in flat config):** `prettier` (`eslint-config-prettier/flat`) so ESLint never overlaps Prettier; paired with `.prettierrc.json`, `.prettierignore`, `.editorconfig` (UTF-8, LF, 2 spaces, final newline, `[*.md]` keeps trailing whitespace), and `.gitattributes` (`* text=auto eol=lf` for Windows compatibility).
- **Required ESLint CLI flags for focused `Card.Files` invocation (verified live on ESLint `10.17.0`):**
  - Always pass `--no-warn-ignored --no-error-on-unmatched-pattern --max-warnings 0` when invoking ESLint on `Card.Files`. Without `--no-warn-ignored`, passing a mixed list (for example `.mjs` + `.json` or `.md`) emits an "ignored file" warning that `--max-warnings 0` promotes to exit `1`. With both flags, mixed lists, non-JS-only lists, and missing/deleted paths all exit `0` cleanly.
- **Prettier file-scoping guardrail (verified live on Prettier `3.10.3`):**
  - Prettier also formats `.json` and `.md` files and errors on missing/deleted paths. Focused `Card.Files` formatting must filter to existing target files and explicitly decide in `brain-storm` whether Prettier scopes only to JS/ESM extensions or also `.json`/`.md`.
- **Suppression & escalation policy:**
  - `eslint-disable` comments must name the rule and give a reason; bare suppressions are review findings.
  - Classic `warn`-only legacy ramps do **not** coach `junior-engineer` (warnings without `--max-warnings 0` exit `0`, so the engineer ignores them). Existing repos adopt via pay-as-you-touch (matching Prettier to existing style or isolating formatting, keeping strict `error` on touched files, and using planned prep refactors or dated suppressions only for extreme legacy god-files).

## What Fits vs. What Clashes

| Dimension | Existing `node-javascript` Pattern | `node-esm` Focused-Loop Reality & Take |
| --- | --- | --- |
| **Loop vs. Gate** | Prepends whole-repo `npm run lint && npm run format:check` to `Gate: suite:` (runs whole repo on every Card via `done-when.mjs`) | Whole-repo checks fail on existing repos and stall engineers on locked tests; scoping lint/format strictly to `Card.Files` keeps feedback at ~17ms/file and enables pay-as-you-touch. |
| **Module & config format** | Writes `eslint.config.js` assuming `"type": "module"` | `node-esm` repos like `Personal.Workflow` omit `"type": "module"` and use `.mjs`; `eslint.config.mjs` works cleanly without modifying `package.json` `"type"`. |
| **Test path matching** | Relaxes only root `tests/**/*.{js,mjs,cjs}` | `Personal.Workflow` has 248 of 442 test files in nested `core/tools/*/tests/`; globs must use `**/tests/**` + `**/*.test.*`. |
| **Ruleset** | ESLint 10 + curated `sonarjs@^4` + `max-depth`/`max-params` + Prettier | Keep the exact curated rule set plus core ESLint `no-shadow` (only 15 hits across 575 files, catches real shadowed imports/functions). |
| **Repo spec impact** | Independent of `Personal.Workflow`'s own `Stack:` | `Personal.Workflow` declares `Stack: node-esm`; `home-repo-workflow` (`R131`, `p12-s02.test.mjs`, `language-addons/README.md`) currently pins `node-esm` to `stryker-node-esm` only and pins `package.json` `devDependencies` to Stryker only. |

## Tensions & Tradeoffs
- **Simplest 80/20 baseline vs. Steelman (decided by empirical probe):**
  - The lightest version (adding only the `node-esm` add-on with whole-repo lint and doing a one-time baseline cleanup on `Personal.Workflow`) was tested via a read-only scratch probe and **disproved as cheap**: `Personal.Workflow` itself already has **278 ESLint errors across 115 files** (179 in 65 prod files, 99 in 50 test files—many in locked `Oracle`s) plus **426–574 Prettier-dirty files**.
  - Therefore the **Steelman** (`node-esm` add-on + small `Workflow Core` `Card.Files`-scoped lint seam + pay-as-you-touch dogfooding in `Personal.Workflow`) pays off immediately on `Personal.Workflow` itself and proves the pay-as-you-touch model for large legacy repositories before porting it to `node-javascript`, `node-typescript`, and `csharp`.
- **Prettier diff noise on touched existing files:** On existing repos with 400+ Prettier-dirty files, running Prettier on a touched file can mix a large formatting diff into a small behavior commit. `brain-storm` needs to settle the Prettier config / formatting-diff policy for existing repos (e.g., matching repo style closer, separating formatting commits, or limiting Prettier scope).
- **Escalation token cost on legacy hotspots:** When a `junior` Card edits one of `Personal.Workflow`'s 65 existing production hotspots (for example `causes.mjs` with 17 errors or `update-home.mjs` with 6), stopping and escalating to `senior-engineer` protects against blind legacy rewrites, but costs escalation tokens if it fires too often—worth watching during dogfooding.
- **Verified probe facts (2026-12-21, read-only scratch probe outside repo):**
  - Versions verified with 0 peer warnings / 0 vulnerabilities on Node `v25.9.0`: `eslint@10.17.0`, `@eslint/js@10.0.1`, `eslint-plugin-sonarjs@4.2.3`, `prettier@3.10.3`, `eslint-config-prettier@10.2.0`.
  - `Personal.Workflow` inventory: 935 total JS/MJS/CJS files = 360 in gitignored `.agents/` + **575** repo files (**133** prod + **442** tests: 194 under `tests/`, 211 under `core/tools/workflow-core/tests/`, 37 under `core/tools/workflow-check/tests/`).
  - ESLint timing: full repo = **2,745 ms**; 1 file = **17 ms**.
  - Production errors (179 across 65/133 files): `sonarjs/cognitive-complexity` (87), `sonarjs/no-nested-conditional` (42), `max-depth` (16), `max-params` (14), `no-useless-assignment` (7), `no-unused-vars` (6), `sonarjs/no-collapsible-if` (3), `no-control-regex` (2), `sonarjs/no-duplicated-branches` (1), `no-irregular-whitespace` (1). `no-shadow`: 8 hits in prod.
  - Test errors (99 across 50/442 files, with 4 structural rules off): `no-unused-vars` (82), `sonarjs/no-nested-conditional` (11), `no-useless-escape` (3), `no-useless-assignment` (2), `no-irregular-whitespace` (1). `no-shadow`: 7 hits in tests.
  - Prettier dirty counts: default `{}` = **574/575** (132/133 prod, 442/442 tests, 2,687 ms); `{ singleQuote: true, printWidth: 120 }` = **426/575** (86/133 prod, 340/442 tests, 2,355 ms); `{ singleQuote: true, printWidth: 100 }` = **515/575** (112/133 prod, 403/442 tests, 2,321 ms).
  - CLI edge cases verified: `card-check.mjs` already extracts `Card.Files` deterministically; ESLint requires `--no-warn-ignored --no-error-on-unmatched-pattern` to exit `0` on mixed/non-JS/missing files; Prettier formats `.json`/`.md` and needs existing-file filtering.
- **Assumptions to verify in live dogfooding:**
  - Whether `junior-engineer` (`flash`) reliably auto-formats only its own `Files` and resolves complexity/nesting hits without excessive retry churn.
  - How often pay-as-you-touch triggers `senior-engineer` escalations across real feature Cards in `Personal.Workflow`.
  - Whether Prettier diffs on touched existing files feel clean enough during human review.

## Sources
- Prior Conversation (`590ab24d-987c-429b-bc81-e66d98fea7ff`, "SonarQube CLI Integration Setup") — established curated `eslint-plugin-sonarjs@^4` + `max-depth` + `max-params` + test relaxations as the zero-server maintainability baseline.
- Local repo files observed:
  - `language-addons/node-javascript/eslint-javascript/SKILL.md` and `references/BASELINE.md`
  - `language-addons/node-esm/stryker-node-esm/SKILL.md` and `language-addons/README.md`
  - `.workflow/specs/home-repo-workflow-spec.md` (`R131`, `R132`) and `tests/home-repo-workflow/p12-s02.test.mjs`
  - `core/skills/pull-work/SKILL.md`, `core/skills/pull-work/scripts/done-when.mjs`, `core/skills/pull-work/scripts/suite-line-core.mjs`, `core/skills/pull-work/scripts/card-check.mjs`
  - `core/skills/work-planner/SKILL.md`, `core/agents/test-author.agent.md`, `.agents/agents/junior-engineer.md`, `.agents/agents/senior-engineer.md`
  - `package.json`, `AGENTS.md`, `.gitignore`, `scripts/update-home.mjs`
- [ESLint Flat Configuration Files](https://eslint.org/docs/latest/use/configure/configuration-files) — confirms `eslint.config.mjs` is auto-discovered as ESM when `package.json` omits `"type": "module"`.

## Open Threads
- none

## Graduation Framing
- **Distilled idea:** Add a `node-esm` code-style `Language Add-on` (using the explicit verified ESLint 10 + Prettier 3 + curated `sonarjs@^4` + `no-shadow` + `**/tests/**` relaxation settings above), wire a small stack-agnostic `Workflow Core` seam so engineers run focused lint and format checks strictly on `Card.Files` inside `Done when` (and newly authored acceptance tests are checked before `Oracle` lock at `Phase Review`), and dogfood it pay-as-you-touch on `Personal.Workflow` ahead of larger upcoming workstreams (`cross-product-simplification` Bridge Follow-up / Track C).
- **Keeping:** `Card.Files`-scoped inner-loop linting (~17ms/file); `eslint.config.mjs` with the explicit baseline settings listed above; path-based test relaxation (`**/tests/**`, `**/*.test.*`); pre-lock lint/format check on authored acceptance tests; engineer auto-format scoped to `Files` + stop-and-escalate guardrail on unrelated legacy blockers outside `Decisions`; pay-as-you-touch dogfooding in `Personal.Workflow`.
- **Rejecting / deferring:** Whole-repo linting as a per-Card gate; classic `warn`-only legacy ramps; `sonarjs.configs.recommended` and `max-lines*` rules; upfront 115-file refactor / 574-file reformat of `Personal.Workflow`; updating `node-javascript`, `node-typescript`, and `csharp` to the focused seam until live dogfooding proves the pattern.
- **Main questions for `brain-storm`:**
  1. Exact `Workflow Core` contract for declaring and invoking a repo's file-scoped lint/format check in `Done when` and post-Card verify (keeping Pre-Dispatch `before` free of lint, handling non-code `Card.Files`, and clarifying whether `Gate` needs any extra lint step).
  2. Prettier scope and formatting policy on existing touched files (code-only extensions vs. `.json`/`.md`, and default `{}` vs. matched style / diff hygiene in `Personal.Workflow`).
  3. Exact `test-author` / `Phase Review` pre-lock lint check rule and `junior-engineer` / `senior-engineer` prompt updates (auto-format `Files` only; stop-and-escalate on unrelated legacy violations outside `Decisions`).
  4. `home-repo-workflow` (`R131`, `R132`, `language-addons/README.md`) updates so `Personal.Workflow` dogfoods the `node-esm` code-style add-on and devDependencies cleanly while `scripts/update-home.mjs` keeps dev-setup files out of the `Home Repo`.
- Handoff: `/brain-storm from .workflow/incubations/node-esm-focused-linting.md`
