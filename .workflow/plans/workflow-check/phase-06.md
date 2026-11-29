# P06 - Retirement-aware vocabulary

- **Outcome:** each Session is held to the Glossary as it stood when the Session was written: every Retired line names its retiring Session, older Sessions are not flagged for a later retirement, newer ones are, every declared Language term is checked, Glossary definitions never use a retired term, and the Glossary size warning starts above 150 Terms.
- **Covers:** R85, R86, R87, R88, R89, R90, R91, R2 (Retired format), R3 (Retired by link), R4 (exemptions, declared terms, retired-in-definition), R5 (150-Term limit), Q-repo-baseline-r85-r91
- **Invariants:**
  - `R` = `.github/tools/workflow-check`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - A Rule module exports an array of `{ id, severity, check(folder) }`; `folder` is `{ root, glossary, sessions, chain }`; `check` returns plain `{ path, line, message }` objects; `R/src/run.mjs` adds the Rule ID and Severity; messages stay under 160 characters.
  - Sessions are compared by file name with the ordinal JavaScript string operators (`<`, `<=`), the same order `R/src/workspace.mjs` sorts them in.
  - Terms are matched with `matchWord` from `R/src/scan.mjs` (whole-word, case-insensitive).
  - The Glossary path is `.workflow/language.md`; Session paths are `.workflow/sessions/<name>`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R87-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R87 @ brain-storm (writes the Retired line naming its own Session): skill conduct; the stable marker is the `LANGUAGE-FORMAT.md` skeleton and rule line checked by S09.
  - R85 @ behavior-spec (does not stop on an exempt term): skill conduct; the marker is exit code 0 asserted in R85-01, which is what behavior-spec reads (R12).
  - R11 and R12 conduct, and the retired scenarios R11-02, R11-03, R12-02, R12-03, as approved in P05.
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs"`
  - traceability: `node .github/tools/workflow-check/scripts/trace.mjs <IDs owned by P01 to P06, without the retired R5-05, R5-06, R11-02, R11-03, R12-02, R12-03>`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-check/tests`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Retired lines name their retiring Session

- **Kind:** build
- **Goal:** `structure/glossary-term-format` requires the `Retired by` part on every Retired line, and the Glossary model exposes each Retired line's retiring Session and each Term's definition.
- **Depends on:** none
- **Tier:** main - changes the shared Glossary model that S02, S04, and S05 build on
- **Review:** required - changes a persisted format and a shared structure; no mutation gate
- **Scenarios:**
  - R87-01: Given `` - `Ledger` -> `Review Record` - state now held in the Review Record. Retired by `context-2026-11-20-1124.md`. `` and that Session exists, when run, then no Finding at that line
  - R87-02: Given `` - `Ledger` -> `Review Record` - state now held in the Review Record. `` (no `Retired by`), when run, then `structure/glossary-term-format` error at that line and exit code 1 (failure)
  - R87-03: Given a Retired line ending `` Retired by `context-2026-11-20-1124.md`. Retired by `context-2026-11-20-1124.md`. ``, when run, then `structure/glossary-term-format` error at that line (failure)
  - R87-04: Given a Retired line ending `` Retired by `notes.md`. ``, when run, then `structure/glossary-term-format` error at that line (failure)
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p06-s01.test.mjs`
- **Files:** edit `R/src/glossary-model.mjs`; edit `R/src/rules/glossary.mjs`
- **Patterns:** `R/src/glossary-model.mjs:28 - parseGlossary return shape to extend`; `R/src/rules/glossary.mjs:75 - the bad() helper and its shape message`
- **Decisions:**
  - `glossary-model.mjs` exports `RETIRED_FULL = /^- `[^`]+` -> `[^`]+` - (\S.*\.) Retired by `(context-\d{4}-\d{2}-\d{2}-\d{4}\.md)`\.$/` (written with escaped backticks in source) and keeps the loose `RETIRED` regex.
  - A Retired line is valid when it matches `RETIRED_FULL` and its reason group does not contain `Retired by`.
  - `parseGlossary` Retired entries become `{ old, line, retiredBy }`: every line matching the loose `RETIRED` stays in the list; `retiredBy` is the file name when the line is valid, otherwise `null`.
  - Term entries become `{ name, line, avoid, definition }`. `definition` is the text after the first `` ` - `` following the name, split at each `Avoid: `, `States: `, or `Code: ` that starts the text or follows `. `; parts starting `Avoid: ` or `Code: ` are dropped; the rest are joined with `. `.
  - `glossary.mjs` imports the shared regexes; the Retired shape message is `"- `Old` -> `New` - reason. Retired by `context-YYYY-MM-DD-HHmm.md`."`.
- **Do not:** edit `R/tests/**`; add dependencies; change any other Rule.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R87-01, R87-02, R87-03, R87-04; each target test reports `ok`
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S02 - A Retired by naming a missing Session is a broken link

- **Kind:** build
- **Goal:** `chain/broken-link` reports a Retired line whose `Retired by` Session file does not exist.
- **Depends on:** S01
- **Tier:** delegate - one loop added to an existing Rule
- **Review:** none
- **Scenarios:**
  - R87-05: Given a Retired line ending `` Retired by `context-2026-11-27-0000.md`. `` and no such file, when run, then `chain/broken-link` error at that Retired line and exit code 1 (failure)
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p06-s02.test.mjs`
- **Files:** edit `R/src/rules/chain-links.mjs`
- **Patterns:** `R/src/rules/chain-links.mjs:28 - the check, its names Set, and the finding shape`
- **Decisions:**
  - The check destructures `{ sessions, chain, glossary }`. When `glossary` is present and not `unreadable`, for each `parseGlossary(glossary).retired` entry with a non-null `retiredBy` not in `names`, add `{ path: glossary.path, line, message: `Retired by names ${retiredBy}: file is missing` }`.
  - Import `parseGlossary` from `../glossary-model.mjs`. Session findings stay unchanged.
- **Do not:** edit `R/tests/**`; add dependencies; change any other Rule.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R87-05; each target test reports `ok`
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S03 - Every term a Language bullet declares is checked

- **Kind:** build
- **Goal:** `vocabulary/missing-term` checks each declared term of a Language bullet on its own.
- **Depends on:** none
- **Tier:** delegate - pinned parsing in one new helper and one Rule
- **Review:** none
- **Scenarios:**
  - R91-01: Given bullet `` - `Executive Summary`, `Widget` - Skill Review outputs. `` and a Glossary Term `Executive Summary` only, when run, then one `vocabulary/missing-term` error for `Widget` at that bullet and none for `Executive Summary` (failure)
  - R91-02: Given bullet `` - `Fix Cause` - replaces `Apply Observation`. `` and a Glossary Term `Fix Cause`, when run, then no Finding
  - R91-03: Given bullet `` - new: `Home Repo`, `Widget`. `` and a Glossary Term `Home Repo`, when run, then one `vocabulary/missing-term` error for `Widget` (failure)
  - R91-04: Given bullet `` - Restored terms this session; full definitions in `language.md`. ``, when run, then no Finding
  - R91-05: Given bullet `` - `Alpha`, `Widget` `` with no ` - ` and no Glossary Term for either, when run, then two `vocabulary/missing-term` errors at that bullet (failure)
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p06-s03.test.mjs`
- **Files:** create `R/src/language-terms.mjs`; edit `R/src/rules/vocabulary-missing.mjs`
- **Patterns:** `R/src/rules/vocabulary-missing.mjs:4 - LANGUAGE_BULLET to replace`
- **Decisions:**
  - `language-terms.mjs` exports `declaredTerms(text)` returning a string array in order of appearance.
  - A bullet is a line starting `- `. When the text after `- ` starts with a backtick: take the part before the first ` - ` (the whole rest when none) and return every backticked span in it. When it starts with `new:`: return every backticked span in the line. Otherwise return `[]`.
  - The Rule pushes one Finding per declared term without a Glossary Term (case-insensitive), message `Language term ${term} has no Glossary Term`, at the bullet line.
- **Do not:** edit `R/tests/**`; add dependencies; change any other Rule.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R91-01 to R91-05; each target test reports `ok`
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S04 - Retirements apply only to Sessions after the retiring one

- **Kind:** build
- **Goal:** `vocabulary/retired-term` and `vocabulary/missing-term` skip a retired term in Sessions up to and including its retiring Session, and apply it to every later Session.
- **Depends on:** S01, S02, S03
- **Tier:** main - creates the retirement lookup both vocabulary Rules share
- **Review:** required - shared structure; no mutation gate
- **Scenarios:**
  - R85-01: Given `Apply Observation` retired by `context-2026-11-28-2052.md` and `context-2026-11-26-1519.md` declaring `` `Apply Observation` - the applying skill. `` in its Language section, when run, then no Finding for `Apply Observation` and exit code 0
  - R85-02: Given `context-2026-11-28-2052.md`, the retiring Session, using "Apply Observation" in its Decisions text, when run, then no `vocabulary/retired-term` Finding there
  - R85-03: Given `context-2026-11-26-1519.md` declaring `` `Widget` - ... `` with no Glossary Term or Retired line for `Widget`, when run, then `vocabulary/missing-term` error (failure)
  - R85-04: Given `Ledger` retired by `context-2026-11-28-1748.md`, `Old` retired by `context-2026-11-25-1000.md`, and `context-2026-11-26-1519.md` using "Ledger" and "Old" on one line, when run, then one `vocabulary/retired-term` warning there naming only `Old`
  - R86-01: Given `Apply Observation` retired by `context-2026-11-28-2052.md` and `context-2026-11-30-1000.md` with Language bullet `` `Apply Observation` - the applying skill. ``, when run, then `vocabulary/missing-term` error at that bullet and exit code 1 (failure)
  - R86-02: Given `Ledger` retired by `context-2026-11-28-1748.md` and `context-2026-11-29-0926.md` writing "restoring the Ledger" in its Decisions, when run, then `vocabulary/retired-term` warning at that line
  - R87-06: Given a `Ledger` Retired line with no `Retired by` and `context-2026-11-26-1519.md` declaring `Ledger` in its Language section, when run, then `structure/glossary-term-format` error at the Retired line and `vocabulary/missing-term` error at the bullet (failure)
  - R87-07: Given `Ledger` retired by a missing `context-2026-11-30-0000.md` and `context-2026-11-26-1519.md` using "Ledger" in its Workflow text, when run, then `chain/broken-link` error at the Retired line and `vocabulary/retired-term` warning at that Session line (failure)
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p06-s04.test.mjs`
- **Files:** create `R/src/retirement.mjs`; edit `R/src/rules/vocabulary-retired.mjs`; edit `R/src/rules/vocabulary-missing.mjs`
- **Patterns:** `R/src/rules/vocabulary-retired.mjs:10 - entries list and per-line hits to filter`
- **Decisions:**
  - `retirement.mjs` exports `retirements(glossaryDoc, sessionNames)` returning `Map<lowercased old term, retiringSessionName | null>`; the value is `null` when `retiredBy` is `null` or not in `sessionNames`.
  - It exports `isExempt(map, term, sessionName)`: true only when `map.get(term.toLowerCase())` is a string and `sessionName <= ` that string.
  - `vocabulary-retired.mjs` drops each hit for which `isExempt` is true before building the message; no hits left means no Finding.
  - `vocabulary-missing.mjs` skips a declared term when `isExempt` is true.
- **Do not:** edit `R/tests/**`; add dependencies; change any other Rule.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R85-01 to R85-04, R86-01, R86-02, R87-06, R87-07; each target test reports `ok`
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S05 - Glossary definitions never use a retired term

- **Kind:** build
- **Goal:** a new `vocabulary/retired-in-definition` error flags each Term whose definition uses a Retired old term.
- **Depends on:** S01
- **Tier:** delegate - a new Rule module copying an existing vocabulary Rule
- **Review:** none
- **Scenarios:**
  - R89-01: Given `Session Chain` moved to Retired and the `Requirement` definition "ID unique across the Session Chain", when run, then one line `.workflow/language.md:<that line>: error: vocabulary/retired-in-definition: ...`, exit code 1, and the folder unchanged (failure)
  - R89-02: Given retired `Ledger` and a Term `Review Record` meaning "replaces the ledger file", when run, then `vocabulary/retired-in-definition` error at that line (failure)
  - R89-03: Given retired `Ledger` and a Term ending `` Code: `ledger.md` ``, when run, then no Finding for that Code part
  - R89-04: Given retired `Ledger` and a Term `Review Record` meaning "the record. States: draft -> Ledger", when run, then `vocabulary/retired-in-definition` error at that line (failure)
  - R89-05: Given retired `Ledger` and a Term meaning "replaces `Ledger`", when run, then `vocabulary/retired-in-definition` error at that line (failure)
  - R89-06: Given retired `Ledger` and `Widget`, and one Term meaning "the Ledger and the Widget", when run, then two `vocabulary/retired-in-definition` errors at that line (failure)
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p06-s05.test.mjs`
- **Files:** create `R/src/rules/vocabulary-definition.mjs`; edit `R/src/rules/index.mjs`
- **Patterns:** `R/src/rules/vocabulary-retired.mjs:4 - Rule module shape and glossary guard`; `R/src/rules/index.mjs:15 - RULES registration`
- **Decisions:**
  - Export `vocabularyDefinitionRules` with one Rule `{ id: 'vocabulary/retired-in-definition', severity: 'error' }`, registered in `RULES` directly after `vocabularyRetiredRules`.
  - For each Term and each unique Retired `old` where `matchWord(term.definition, old)` is true: `{ path: glossary.path, line: term.line, message: `Term ${term.name} definition uses retired term ${old}` }`.
  - `definition` comes from `parseGlossary` (S01): it already excludes `Avoid:` and `Code:` parts and keeps `States:` parts and backticked spans.
- **Do not:** edit `R/tests/**`; add dependencies; change any other Rule.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R89-01 to R89-06; each target test reports `ok`
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S06 - Glossary size warns above 150 Terms

- **Kind:** build
- **Goal:** `excess/glossary-size` warns only when `## Terms` holds more than 150 Terms.
- **Depends on:** none
- **Tier:** delegate - one constant
- **Review:** none
- **Scenarios:**
  - R90-01: Given a Glossary of 151 Terms and no other Finding, when run, then exactly one `excess/glossary-size` warning, summary `workflow-check: 0 errors, 1 warnings`, and exit code 0
  - R90-02: Given a Glossary of 150 Terms, when run, then no `excess/glossary-size` Finding
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p06-s06.test.mjs`
- **Files:** edit `R/src/rules/excess-size.mjs`
- **Patterns:** `R/src/rules/excess-size.mjs:6 - GLOSSARY_LIMIT`
- **Decisions:** `GLOSSARY_LIMIT = 150`; the message stays `Glossary has ${n} Terms; the limit is ${GLOSSARY_LIMIT}`.
- **Do not:** edit `R/tests/**`; add dependencies; change any other Rule.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R90-01, R90-02; each target test reports `ok`
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S07 - Retire the 40-Term scenarios

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the locked tests `[R5-05]` and `[R5-06]` are removed because R90 replaced the 40-Term limit; R90-01 and R90-02 own the limit.
- **Depends on:** none
- **Tier:** main - test-fix cards are never delegated
- **Review:** none
- **Restores:** R5-05 (fails once S06 lands: 41 Terms no longer warn)
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p03-s05.test.mjs`
- **Files:** none
- **Decisions:** delete only the two `test(...)` blocks titled `[R5-05]` and `[R5-06]`; delete `glossaryWithTerms` only if no other test in the file uses it. The scenarios R5-05 and R5-06 are retired from traceability.

## S08 - Locked Retired-line fixtures name their retiring Session

- **Kind:** test-fix
- **Scope:** fixture
- **Goal:** every locked fixture Retired line carries a valid `Retired by` naming an existing Session, so S01 adds no Finding to it.
- **Depends on:** none
- **Tier:** main - test-fix cards are never delegated
- **Review:** none
- **Restores:** R2-14, R4-03, R4-04, R4-09, R4-10, R4-11 (each gains a `structure/glossary-term-format` error once S01 lands)
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p02-s01.test.mjs`, `.github/tools/workflow-check/tests/acceptance/p03-s01.test.mjs`, `.github/tools/workflow-check/tests/acceptance/p03-s03.test.mjs`
- **Files:** none
- **Decisions:**
  - Each Retired fixture line `` - `X` -> `Y` - renamed `` becomes `` - `X` -> `Y` - renamed. Retired by `<file>`. ``.
  - In `p02-s01` (R2-14) and `p03-s01` (R4-09, R4-10), `<file>` is `SESSION_NAME`.
  - In `p03-s03`, `<file>` is `context-2026-11-19-0900.md`, which sorts before `SESSION_NAME` so R4-03 still warns; each fixture in that file adds that Session as a spec-valid file, so R4-04 and R4-11 stay clean and R4-03 still reports exactly one Finding.
  - R2-13 is unchanged. No expectation line changes.

## S09 - LANGUAGE-FORMAT shows Retired by

- **Kind:** build
- **Goal:** brain-storm's Glossary format shows the `Retired by` part in its Retired skeleton line and rule.
- **Depends on:** S01
- **Tier:** delegate - pinned text replacement in one file
- **Review:** required - test literal in product code; changes a persisted format
- **Scenarios:**
  - R87-08: Given the `## Retired` skeleton line of `.github/skills/brain-storm/references/LANGUAGE-FORMAT.md` with `YYYY-MM-DD-HHmm` replaced by `2026-11-20-1124`, when run as the only Retired line of a Glossary beside a Session `context-2026-11-20-1124.md`, then no `structure/glossary-term-format` Finding
  - R87-09: Given that skeleton line with its `Retired by` part removed, when the suite's skeleton check reads it, then the check rejects it (failure)
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p06-s09.test.mjs`, `.github/tools/workflow-check/tests/support/retired-skeleton.mjs`
- **Files:** edit `.github/skills/brain-storm/references/LANGUAGE-FORMAT.md`
- **Patterns:** `.github/skills/brain-storm/references/LANGUAGE-FORMAT.md:29 - the Retired skeleton line`
- **Decisions:**
  - Line 29 becomes `` - `OldTerm` -> `Term` - reason. Retired by `context-YYYY-MM-DD-HHmm.md`. ``
  - Line 17 becomes `- retired terms move to `Retired` with their replacement and a `Retired by` naming the Session that retires them; delete them once no session or code uses them`
  - Every other line stays unchanged; the Home Repo copy under `$WORKFLOW_HOME` is not edited.
- **Do not:** edit `R/tests/**`; edit any other file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R87-08, R87-09; each target test reports `ok`
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts.

## S10 - This repo's Glossary and Sessions meet the baseline

- **Kind:** verify
- **Goal:** this repo's Workflow Folder holds the R88 Glossary and checks clean under P06's Rules.
- **Depends on:** S01, S02, S03, S04, S05, S06
- **Tier:** delegate - no code expected
- **Review:** none
- **Scenarios:**
  - R88-01: Given the repo's `.workflow/language.md`, when inspected, then `## Terms` holds the `Session Chain`, `Workflow Folder`, `Project Pointer`, `Launch Script`, `Update Script`, and `Coordination Playbook` lines exactly as at commit `1ac7d21~1`, `## Retired` holds exactly the `Apply Observation` -> `Fix Cause` line naming `context-2026-11-28-2052.md` and the `Ledger` -> `Review Record` line naming `context-2026-11-28-1748.md`, and a run reports no error Finding at `.workflow/language.md`
  - Q-repo-baseline-r85-r91: Given the repo's Workflow Folder, when run from the repo root, then 0 error Findings, 0 `excess/glossary-size` warnings, and 0 `vocabulary/retired-term` warnings in a Session whose name sorts at or before its term's retiring Session
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p06-s10.test.mjs`
- **Files:** none
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R88-01, Q-repo-baseline-r85-r91; each target test reports `ok`
- **Stop and report if:** a target test fails (set the slice `blocked` for Revise).
