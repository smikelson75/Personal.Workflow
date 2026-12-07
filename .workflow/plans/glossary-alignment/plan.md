# glossary-alignment plan

- Spec: [glossary-alignment-spec.md](../../specs/glossary-alignment-spec.md)
- Lane: standard
- Next: done
- Tests locked: `c4c447a`
- Oracle: `tests/glossary-alignment`
- Phase base: `c4c447a`
- Reconciled: `bc044ff4a39ac1d4b36a1b9112f6fbf6601a87b9`

## Current state
- stack: Node ES modules (`.mjs`, built-in `node:test`, zero dependencies); the product is `.workflow/language.md`, `language-addons/`, `docs/walkthrough-*.md`, and Workflow Core files under `.github/`.
- harness: `node --test --test-reporter=tap "tests/glossary-alignment/*.test.mjs"` - drives `.workflow/language.md`, `language-addons/`, `docs/walkthrough-*.md`, `.github/**`, and `workflow-check`; runs
- suite baseline: green except 32 workflow-core P10 tests the workflow-core plan has locked but not built (427 pass, 0 fail with them excluded, across `tests/glossary-alignment`, `tests/acceptance`, `workflow-check`, and `workflow-core`); `workflow-check` exits 0 with 0 errors, 7 warnings in `.workflow/sessions/`)
- mutation: unsupported for node - no mutation Language Add-on installed
- in place: `.workflow/language.md` has the 13 added terms (54 terms, no error Findings); `language-addons/` replaces `language-skills/` and holds the `csharp`, `node-javascript`, and `node-typescript` add-ons (`[R30-01]` checks every stack add-on folder, with or without `language-addons/mutation-testing/`); walkthroughs and `.github/` prose use canonical vocabulary; `pull-work`, `test-author`, and `test-reviewer` require `.workflow/language.md` (`route.mjs` Preflight redirect, before the `bug:` redirect); `adr-writer` and `repo-scout` read it optionally; `junior-engineer` and `senior-engineer` stay closed-world
- gap to spec: none

## Decisions pinned by the plan
- acceptance tests for this plan live in `tests/glossary-alignment/` so the `Oracle` is disjoint from `calc-repl-walkthroughs` (`tests/acceptance`) and `.github/` stays portable.
- `tests/acceptance/p01-s03.test.mjs:433` is locked by the completed `calc-repl-walkthroughs` plan; S01 runs as `Tier: main` and updates that single regex token (`language-skills` -> `language-addons`) alongside `git mv language-skills language-addons`.
- P02 will add a zero-dependency preflight helper script `.github/skills/pull-work/scripts/glossary-check.mjs` following `parse-args.mjs` so R33's missing-Glossary redirect is black-box testable.
- a Gate suite step excludes, by exact title in `--test-skip-pattern`, only tests another plan has locked but not yet built: they are not regressions under the suite-preservation threshold, and `Known failures` cannot hold them because its owner must be a later phase of this plan. Every other workflow-core test stays in the suite.

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P01 | Glossary, language-addons rename, and walkthrough alignment | completed | R29, R30, R31, Q-zero-workflow-check-errors, Q-zero-stale-language-skills-references | [phase-01](phase-01.md) |
| P02 | Workflow Core prose and Glossary contracts | completed | R32, R33, R34, Q-zero-vocabulary-drift, Q-suite-preservation | [phase-02](phase-02.md) |
| P03 | Reconcile Glossary count and Session immutability tests | completed | R29 (term count only), R30 (Session immutability only) | [phase-03](phase-03.md) |
| P04 | Reconcile Glossary size warning, engineer agents, and route.mjs Preflight | completed | R29, R32, R33, R34, Q-zero-workflow-check-errors (locked assertions only) | [phase-04](phase-04.md) |
| P05 | Reconcile R30 with the retired mutation-testing protocol | completed | R30 (stack add-on folders only) | [phase-05](phase-05.md) |
