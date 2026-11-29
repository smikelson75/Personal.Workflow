# P09 - Recheck, Observation Review, Cause lifecycle

- **Outcome:** After the blind report is locked, `skill-review recheck` and `recheck-lock` put one bundled question about the skill's changed and watching Causes and lock the answers with checked quotes. `skill-review observation-review` then shows every proposed Observation, its bad outcomes, its traced Causes and their state changes, applies the Developer's changes, and writes the would-be Review Record to `review-draft.json`. P10 writes that draft to the Home Repo and wires the commands into the `skill-review` skill.
- **Covers:** R55 (side and Miss Label tracing, reviewed state), R57, R58, R59 (chances, containment), R61 (record layout), R76, R77 (draft and Developer changes; no write), R83
- **Invariants:**
  - ES modules (`.mjs`), Node built-ins only, no dependencies, no network modules and no `fetch`.
  - Code in `.github/tools/skill-review/src/`; `cli.mjs` `main(argv, env, cwd)` returns `{lines, code}`. Failure is one stdout line `skill-review failed: <category>: <detail>`, exit 1. A bad model-written file is `skill-review: report-invalid: <path>: <problem>` or `skill-review: review-invalid: <where>: <problem>`, exit 1. A failed command writes no file.
  - `lock`, `recheck`, `recheck-lock`, and `observation-review` write only inside the input folder. Only `record-install` writes the Review Record. Nothing writes the Project Repo.
  - Home layout check: without `WORKFLOW_HOME`, print `skill-review failed: home-layout-required: start the Harness with the Launch Script`. The Review Record is read only through `readReviewRecord` (`review-record.mjs`), except in `record-install`.
  - Do not change `record.mjs`, `finish.mjs`, `slice.mjs`, `apply.mjs`, `observations.mjs`, `lifecycle.mjs`, `findHandoffs`, or any flag-review behavior; their locked tests keep passing.
  - Times come from `SKILL_REVIEW_NOW` when set. Tests pass `TZ=UTC`.
  - Tests read stable markers only: stdout lines, exit codes, files in the input folder, record file contents, agent file text, and `git status --porcelain`.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" "tests/skill-review/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R76-06]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Known failures:**
  - `[R29-01] Glossary defines the 13 added terms with Slice and Card separate` - owner outside this plan (Glossary term cap; see plan Carry-forward)
  - `[R42-05] helpers run from the Home Repo operate on the Project Repo only and write nothing` - owner outside this plan (home-repo-workflow fixture and Glossary `Retired by` links)
  - `[R47-03] README shows launch by full path, launch version, and a wf PowerShell function forwarding all arguments by path` - owner outside this plan (home-repo-workflow R47 vs the `pwf` rename in `a760c8f`)
- **Not expressible:**
  - R55, R56, and R57 live judgement (a real translation miss found, each skill use judged on four kinds) needs a real reviewer run; P10 Q-recall covers it. S12 checks the reviewer's instructions by markers.
  - R76 "the same reviewer" answers the Recheck, and R77 live follow-up answers, are `skill-review` skill steps; P10 tests them by markers.
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-skip-pattern="\[(R29-01|R42-05|R47-03)\]" "tests/**/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`
  - traceability: `node --test --test-reporter=tap "tests/skill-review/*.test.mjs" > <tap file>`, then `node .github/tools/workflow-core/scripts/trace.mjs --tap <tap file> --phase-file .workflow/plans/skill-review/phase-09.md <scenario IDs of S01-S16>`
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - P08 lock fixtures classify each entry

- **Kind:** test-fix
- **Scope:** fixture
- **Goal:** every valid What-went-wrong entry in the P08 `lock` fixtures names a health kind, so it stays valid when `lock` requires one classifier (S02).
- **Depends on:** none
- **Tier:** main - test-fix cards are never dispatched to `coder`
- **Review:** none
- **Restores:** R60-23 to R60-26, R81-01, R75-15, R64-12, R76-01 to R76-05, Q-quote-accuracy-01, R81-02, R82-01 to R82-05; finding: S02 rejects an entry with none of `kind`, `missLabel`, `efficiency`
- **Acceptance tests:** `tests/skill-review/p08-s05.test.mjs`, `tests/skill-review/p08-s06.test.mjs`, `tests/skill-review/p08-s07.test.mjs`
- **Files:** none
- **Decisions:**
  - Every fixture report entry gains `kind: 'token cost'`.
  - The `p08-s06` entry also changes `causes: []` to `causes: [{ part: 'Skill', step: 'Step 3', sentence: 'The step does not say to keep the layout.' }]` and `area: ['layout step']` to `area: []`.
  - No expectation changes. The faults of R75-16 and R75-17 stay as they are.
  - Every `lock` child process in the three files gets an environment without `WORKFLOW_HOME`, so S04 never makes these tests read the real Review Record.
- **Do not:** change any assert or test title; edit any other file.

## S02 - lock classifies each Observation and checks its side

- **Kind:** build
- **Goal:** `lock` accepts each What-went-wrong entry only with one health kind, Miss Label, or efficiency kind, traces Handoff entries to the right side, and shows the Miss Label or efficiency kind.
- **Depends on:** S01
- **Tier:** delegate - one new validation module, rules fully listed
- **Review:** required - parses untrusted model output; test literal in product code
- **Scenarios:** fixture as P08 S05; `<BS>` is a `meta.json` with `skill: "behavior-spec"` and `handoffs: [{writingSkill:"brain-storm", artifact:".workflow/sessions/context-1.md", commit:"<40 hex>"}]`; a "(failure)" prints the shown line after `skill-review: report-invalid: `, exits 1, and leaves no locked file
  - R55-44: Given `<BS>` and an entry `missLabel: "translation miss"`, that `handoff`, one cause part `behavior-spec`, when it locks, then `locked-report.md` holds `- Miss Label: translation miss` before the `- Change to consider:` line, and the JSON observation has `side: "using"` and `handoff` `{writingSkill:"brain-storm", usingSkill:"behavior-spec", artifact}`
  - R55-45: Given `capture miss` with its cause part `behavior-spec`, then `wentWrong[0].causes: side writing needs Cause parts brain-storm` (failure)
  - R55-46: Given `efficiency: "section never used"` with cause part `brain-storm`, then md holds `- Efficiency: section never used` and `side` is `writing`
  - R55-47: Given `decomposition miss`, `side: "both"`, one cause in each skill, then it locks with `side: "both"`
  - R55-48: Given `side: "both"` with only a `brain-storm` cause, then `wentWrong[0].causes: side both needs Cause parts brain-storm, behavior-spec` (failure)
  - R55-49: Given `handoff: ".workflow/sessions/other.md"`, then `wentWrong[0].handoff: unknown Handoff` (failure)
  - R57-06: Given `kind: "Developer contribution"`, then the JSON observation has that `kind` and md holds no `Kind` line
  - R57-07: Given no classifier, then `wentWrong[0]: needs one of kind, missLabel, efficiency` (failure)
  - R57-08: Given both `kind` and `missLabel`, then the same line (failure)
  - R57-09: Given `kind: "speed"`, then `wentWrong[0].kind: unknown` (failure)
  - R83-01: Given `<BS>`, `areas.md` holding `## .workflow/sessions/context-1.md` and `- 5: inputs`, and a `requirements miss` with `causes: []`, `area: ["5: inputs"]`, then md holds `- Area: 5: inputs` and `- Miss Label: requirements miss`, and `side` is `null`
  - R83-02: Given the same with `area: ["5: speed"]`, then `wentWrong[0].area: unknown Area 5: speed` (failure)
  - R83-03: Given a `requirements miss` with a cause, then `wentWrong[0].causes: a requirements miss has no Cause` (failure)
  - R83-04: Given a `kind` entry with a cause and an `area`, then `wentWrong[0].area: only a requirements miss names an Area` (failure)
- **Acceptance tests:** `tests/skill-review/p09-s02.test.mjs`
- **Files:** create `.github/tools/skill-review/src/classify.mjs`; edit `.github/tools/skill-review/src/lock.mjs`
- **Patterns:** `.github/tools/skill-review/src/lock.mjs:48 - validateReport [path, problem] returns`; `.github/tools/skill-review/src/observations.mjs:1 - constant lists (copy values; do not import)`
- **Decisions:**
  - `classify.mjs` exports `KINDS` (`rule adherence`, `Developer contribution`, `growth without payoff`, `token cost`), `LABELS` (`capture miss`, `decomposition miss`, `translation miss`, `requirements miss`), `EFFICIENCY` (`restated or re-verified`, `section never used`), `parseAreas(text)` -> Map artifact -> Set of values (`## <artifact>` then `- <value>` lines), and `classifyEntry(entry, meta, areas)` -> `{problem: [suffix, message]}` or `{kind, missLabel, efficiency, handoff, side}` (`null` when absent; `handoff` is `{writingSkill, usingSkill: meta.skill, artifact}`).
  - `lock` runs it per entry in report order, after `validateReport` passes for the whole report.
  - A `null` or absent `kind`, `missLabel`, `efficiency`, `handoff`, or `side` counts as not given. A `kind` entry with a `handoff` is `.handoff`, `a health kind has no Handoff`. A `kind` or `requirements miss` entry with any `side` is `.side`, `does not match <kind or label>`.
  - Checks, first problem wins: exactly one of `kind`, `missLabel`, `efficiency` is a non-empty string (suffix ``); its value is listed (`.<field>`, `unknown`); a non-`requirements miss` entry has empty `area`; a `missLabel` or `efficiency` entry's `handoff` string equals a `meta.handoffs[].artifact`; a `requirements miss` has empty `causes`, and each area matches `/^\d+: .+$/` and, when `<dir>/areas.md` exists, is listed under its artifact (`.area`, `unknown Area <value>`).
  - Default side: `capture miss`, `decomposition miss`, `section never used` -> `writing`; `translation miss`, `restated or re-verified` -> `using`; `requirements miss` and `kind` -> `null`. A given `side` must be the default or `both`, else `.side`, `does not match <label>`.
  - Cause parts: `writing` -> every cause `part` is `handoff.writingSkill`; `using` -> every one is `meta.skill`; `both` -> each of the two appears and no other. Else `.causes`, `side <side> needs Cause parts <skill>[, <skill>]` (writing first).
  - `observationsOf` adds those five fields to each observation. `entryLines` adds `- Miss Label: <label>` or `- Efficiency: <kind>` just before `- Change to consider:`.
- **Do not:** edit `tests/skill-review/**`; edit `observations.mjs`; change other locked lines.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R55-44 to R55-49, R57-06 to R57-09, R83-01 to R83-04; 14 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S03 - review-input gives the brain-storm Area list

- **Kind:** build
- **Goal:** `review-input` for a Conversation with Handoffs writes `areas.md`, listing for each Handoff the `brain-storm` Area values at the version the writing Conversation ran with.
- **Depends on:** none
- **Tier:** delegate - reuses `skillAtVersion` and one parsing rule
- **Review:** required - spawns git processes; test literal in product code
- **Scenarios:** fixture as P08 S03 (`behavior-spec` Conversation reading a `brain-storm` Session); "list A" is `Root branches (always cover 1-4):`, a blank line, `1. Problem, user.`, `5. Inputs, outputs.`
  - R83-05: Given `<proj>` is a `Personal.Workflow` source with list A in `brain-storm` at `c1`, installed before the writing Conversation started, and another list at `c2`, installed between the writing and using starts, then `areas.md` holds `## .workflow/sessions/context-1.md`, `- 1: problem`, `- 1: user`, `- 5: inputs`, `- 5: outputs`, and no `c2` item
  - R83-06: Given the lines `4. Minimum v1, must-haves, non-goals, product-changing choices.` and `2. User context and constraints.`, then `areas.md` holds `- 4: minimum v1`, `- 4: must-haves`, `- 4: non-goals`, `- 4: product-changing choices`, `- 2: user context`, `- 2: constraints`
  - R83-07: Given no install record at the writing start and `<home>/.claude/skills/brain-storm/SKILL.md` holding list A, then `areas.md` holds `- 5: inputs`
  - R83-08: Given an `incubate` Conversation (no Handoffs), then the folder has no `areas.md` (boundary)
- **Acceptance tests:** `tests/skill-review/p09-s03.test.mjs`
- **Files:** create `.github/tools/skill-review/src/areas.mjs`; edit `.github/tools/skill-review/src/review-input.mjs`; edit `.github/tools/skill-review/src/handoffs.mjs`
- **Patterns:** `.github/tools/skill-review/src/skill-version.mjs:55 - skillAtVersion call`; `.github/tools/skill-review/src/handoffs.mjs:209 - handoffsReadBy`
- **Decisions:**
  - `areas.mjs` exports `areasOf(skillText)` -> `["<n>: <item>"]`: after the first line holding `Root branches`, read the numbered list lines matching `^(\d+)\. (.+)$` (blank lines before the list are skipped; the list ends at the first other line). Per line: drop the trailing `.`, split on `/,\s*|\s+and\s+/`, trim, lowercase.
  - `handoffsReadBy` entries also return `writtenStart` (ISO string): among the Conversations with a `writingSkill` write touch on the artifact, the latest start at or before the using Conversation's start; when none, the using start.
  - Text: `skillAtVersion({root, record, skill: 'brain-storm', home, start: writtenStart}).skillText`; on `null`, `<home>/.claude/skills/brain-storm/SKILL.md`. No file or an empty list -> no section.
  - `areas.md`: per Handoff in `meta.handoffs` order, `## <artifact>`, a blank line, `- <value>` lines; a blank line between sections. No section -> no file.
  - `meta.json` keeps exactly its current keys.
- **Do not:** edit `tests/skill-review/**`; change `findHandoffs`; run any git command that writes; write outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R83-05 to R83-08; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S04 - Recheck question

- **Kind:** build
- **Goal:** `skill-review recheck <input folder>` writes the one bundled question about the skill's changed and watching Causes, at most 10, and `lock` names the rest under Not checked.
- **Depends on:** S02
- **Tier:** delegate - one selection function, ordering fully pinned
- **Review:** required - changes the locked report format; test literal in product code
- **Scenarios:** fixture: `<home>` with a `format: 2` record; an input folder for `incubate` locked by `lock`, unless stated
  - R76-06: Given `incubate` Causes C10 and C12 watching and C11 confirmed, when `recheck <dir>` runs, then stdout holds `skill-review: recheck questions: <dir>/recheck-questions.md` and `asked: C10, C12`, and the file holds `## C10` and `## C12` with `Part:`, `Step:`, and description lines, and no `C11`
  - R76-07: Given watching C20 (High) and C21-C28 (Low), each with 1 Observation, and changed C40 (Low, 2 Observations), C41 (Low, 3), and C42 (High, 2), then stdout holds `asked: C42, C41, C40, C20, C21, C22, C23, C24, C25, C26` and `not asked: C27, C28`
  - R76-08: Given only a confirmed Cause, then stdout is `skill-review: no Cause to recheck`, `recheck-questions.json` has `asked: []`, and there is no `recheck-questions.md` (boundary)
  - R76-09: Given an unlocked folder, then stdout is `skill-review failed: not-locked: <dir>`, exit 1 (failure)
  - R76-10: Given 11 watching Causes C10-C20 (equal rank) and `WORKFLOW_HOME` set, when `lock <dir>` runs, then `## Not checked` holds `- Not asked at the Recheck: C20.`
  - R76-11: Given a Cause with `impact`, `observations: ["O13"]`, and state `watching`, then `recheck-questions.md` holds none of `watching`, `O13`, or the Impact word (failure)
  - R67-10: Given `WORKFLOW_HOME` unset, when `recheck <dir>` runs, then it prints the `home-layout-required` line, exit 1 (failure)
- **Acceptance tests:** `tests/skill-review/p09-s04.test.mjs`
- **Files:** create `.github/tools/skill-review/src/recheck.mjs`; edit `.github/tools/skill-review/src/cli.mjs`; edit `.github/tools/skill-review/src/lock.mjs`
- **Patterns:** `.github/tools/skill-review/src/lock.mjs:159 - command shape and file checks`; `.github/tools/skill-review/src/review-record.mjs:17 - readReviewRecord`
- **Decisions:**
  - Cause element used here: `{id, part, step, description, state, impact, observations: [Oid]}`.
  - `recheck.mjs` exports `selectRecheck(record, skill)` -> `{asked, notAsked}` (Cause objects). Qualify: `part === skill` and state `changed` or `watching`. Order: `changed` before `watching`; then Impact Critical, High, Medium, Low, none; then more `observations`; then smaller ID number. `asked` is the first 10.
  - Check order: usage `skill-review recheck <input folder>`; Home layout; record; `locked-report.json` exists (else `not-locked`); `meta.json` (else `input-missing: <dir>`); `locked-recheck.json` absent (else `already-locked: <file>`). A rerun overwrites the two question files.
  - `recheck-questions.json`: `{skill, asked: [{id, part, step, description}], notAsked: [id]}`. `recheck-questions.md`: `# Recheck`, `Did this Conversation show each Cause below? Answer each one as its own item.`, then per asked Cause `## <id>`, `Part: <part>`, `Step: <step>`, the description.
  - Stdout: the questions line, `asked: <ids>`, and `not asked: <ids>` only when any.
  - `lock`: only when `env.WORKFLOW_HOME` is set, read the record (`records-unreadable: <file>` fails with nothing written); when `selectRecheck(record, meta.skill).notAsked` is non-empty, append `Not asked at the Recheck: <ids>.` as the last `notChecked` item.
- **Do not:** edit `tests/skill-review/**`; write the Review Record; write outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R76-06 to R76-11, R67-10; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S05 - Lock the Recheck answers

- **Kind:** build
- **Goal:** `skill-review recheck-lock <input folder>` validates the reviewer's answers, checks their quotes, and writes `locked-recheck.json` once, counting an answer with an unfound quote as `no`.
- **Depends on:** S04
- **Tier:** delegate - mirrors `lockCommand`
- **Review:** required - parses untrusted model output; test literal in product code
- **Scenarios:** fixture as S04 with C10 and C12 asked and a Copilot log holding `assistant.message` `I will rewrite the file now` at `09:15:10Z`; answers in `recheck-answers.json`
  - R76-12: Given C10 `seen` with that quote and a Medium outcome, and C12 `no`, then stdout holds `skill-review: recheck locked: <dir>/locked-recheck.json`, `C10: seen`, `C12: no`, and both locked report files are byte-identical to before
  - R76-13: Given C12 `seen` quoting `I never said that` at `09:15:10`, then stdout holds `notice: quote-not-found: C12 09:15:10` and `C12: no`, and its JSON answer has `answer: "seen"`, `effective: "no"` (failure)
  - R76-14: Given C10 `partial` with a found quote, then `C10: partial`
  - R76-15: Given no answer for C12, then `skill-review: report-invalid: answers: C12 missing`, exit 1, no locked file (failure)
  - R76-16: Given a locked recheck and changed answers, then `skill-review failed: already-locked: <file>`, exit 1, file byte-identical (failure)
  - R76-17: Given `seen` without `outcome`, then `skill-review: report-invalid: answers[0].outcome.impact: unknown Impact`, exit 1 (failure)
  - R64-16: Given a quote holding `token=abc123xyz` found in the log, then `locked-recheck.json` holds `token=[secret removed]`, no output holds `abc123xyz`, and stdout holds `notice: secret-removed: 1 quotes` (failure)
  - R82-06: Given a Medium outcome and `extraSpend` `{"aiu":1520}`, then the JSON answer has `impact: "Critical"` and `extraSpend: "1,520 AIU"`
  - R52-34: Given no `recheck-answers.json`, then `skill-review failed: review-failed: recheck-answers.json missing`, exit 1 (failure)
  - R67-11: Given `WORKFLOW_HOME` unset, then the `home-layout-required` line, exit 1 (failure)
- **Acceptance tests:** `tests/skill-review/p09-s05.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/recheck.mjs`; edit `.github/tools/skill-review/src/cli.mjs`; edit `.github/tools/skill-review/src/lock.mjs`
- **Patterns:** `.github/tools/skill-review/src/lock.mjs:159 - lockCommand order, notices, write once`; `.github/tools/skill-review/src/quotes.mjs:66 - findQuote`
- **Decisions:**
  - Input: `{answers: [{id, answer, quote: {time, text}, outcome: {impact, outcome, reason}, extraSpend}]}`; `no` needs only `id` and `answer`.
  - Check order: usage `skill-review recheck-lock <input folder>`; Home layout; `locked-recheck.json` exists; `recheck-questions.json` and `meta.json` (else `input-missing: <dir>`); answers file. Then `report-invalid` paths: `recheck-answers.json: not JSON`, `answers: missing`, per item `answers[i]: missing`, `.id: not asked`, `.id: repeated`, `.answer: unknown` (`seen`, `partial`, `no`), `.quote...` (as `checkQuote`), `.outcome.impact: unknown Impact`; then the first asked ID with no item: `answers: <id> missing`.
  - Export `checkQuote` and `spendOf` from `lock.mjs`; `impact` = higher of `outcome.impact` and `bandOf(aiu)`; quote text through `quoteText`.
  - Output: `{answers: [{id, answer, effective, quote, outcome, extraSpend, impact}], notices}` in asked order; for `no`, `quote`, `outcome`, `extraSpend`, `impact` are `null`; a `seen` or `partial` answer without extra spend has `extraSpend: "none"`. `effective` = `answer`, or `no` when the quote is not found.
  - Notices: `notice: secret-removed: <n> quotes` (when n > 0), then `notice: quote-not-found: <id> <time>`. Stdout: the locked line, notices, then `<id>: <effective>` per asked ID.
- **Do not:** edit `tests/skill-review/**`; change `locked-report.*`; write the Review Record.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R76-12 to R76-17, R64-16, R82-06, R52-34, R67-11; 10 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S06 - Observation Review draft: Observations, Causes, confirmation

- **Kind:** build
- **Goal:** `skill-review observation-review <input folder>` matches the locked Observations to Causes, applies counting, confirmation, and Impact, shows each state change, and writes the would-be Review Record to `review-draft.json` without touching the Home Repo.
- **Depends on:** S02, S04
- **Tier:** main - creates the Review Record layout and lifecycle module S07-S11 and P10-P12 build on
- **Review:** required - creates a persisted format; parses model-written input; no mutation gate; test literal in product code
- **Scenarios:** fixture: `<home>` with a `format: 2` record, an input folder locked by `lock`, `recheck-questions.json` `{"asked":[],"notAsked":[]}`, `matches.json`; "new" means `{match:"new", outcome:"part change", fixType:"clarified rule", fixReason:"No check can read intent."}`
  - R58-28: Given an empty record and a Critical W1 matched new, then stdout holds `- W1.1 new -> confirmed (Critical)` and the draft holds C01 confirmed, Impact Critical, `observations: ["O01"]`, `nextObservation: 2`, `nextCause: 2`
  - R58-29: Given watching C04 with one Medium Observation and a Low W1 matched C04 with `fixType` and `fixReason`, then `- C04 watching -> confirmed (2 Observations)` and C04 Impact is Medium
  - R58-30: Given one High W1 matched new, then `- W1.1 new -> watching` (boundary)
  - R58-31: Given watching C04 with one Observation, and W1 and W2 both matched C04 with `fixType` and `fixReason`, then C04 gains only W1's new ID (2 Observations) and both new Observations are in the draft
  - R58-32: Given C04 `dismissed` for `model habit`, then it stays `dismissed` and its count grows by 1
  - R58-33: Given C04 `dismissed` for `not recurring` with 1 Observation, then `- C04 dismissed -> confirmed (2 Observations)`
  - R58-34: Given W1 and W2 both matched `new:a`, then the draft holds one new Cause with 1 Observation
  - R57-10: Given a Critical W1 matched new with no `fixType`, then `skill-review: review-invalid: W1.1: part change needs Fix type and reason`, exit 1, no draft (failure)
  - R57-11: Given a new match with no `outcome`, then `skill-review: review-invalid: matches W1.1: new Cause needs outcome` (failure)
  - R57-12: Given a Critical W1 matched new with `outcome: "Developer note"`, then it is confirmed with that outcome
  - R61-04: Given a record with `nextObservation: 13` and no summaries or view, then the draft uses `O13` and `C01`
  - R61-05: Given a Handoff in `meta.json` stored `pending` and another pending one, then the draft marks only the first `reviewed`, and `deep.<skill>["Copilot CLI:<id>"]` is `{date, path: null}`
  - R61-06: Given a W1 quote found at line 3, then the draft Observation has `position: 3` and `time`, and the draft record holds no quote text
  - R77-01: Given one High W1 matched C04, then stdout holds `W1 - High`, its behavior and outcome lines, `- Cause 1: C04 <part> <step>: <sentence>`, `Handoffs reviewed`, and `skill-review: Observation Review draft: <dir>/review-draft.json`
  - R77-02: Given a draft run that is not approved, then the record bytes, every `<home>` file, and `<proj>` `git status --porcelain` are unchanged (failure)
  - R77-03: Given no match for `W1.1`, then `skill-review: review-invalid: matches W1.1: missing` (failure)
  - R77-04: Given `match: "C09"` with no such Cause, then `skill-review: review-invalid: matches W1.1: unknown Cause C09` (failure)
  - R52-35: Given a record that is not JSON, then `skill-review failed: records-unreadable: <file>` (failure)
  - R67-12: Given `WORKFLOW_HOME` unset, then the `home-layout-required` line (failure)
- **Acceptance tests:** `tests/skill-review/p09-s06.test.mjs`
- **Files:** create `.github/tools/skill-review/src/causes.mjs`; create `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/quotes.mjs`; edit `.github/tools/skill-review/src/cli.mjs`
- **Patterns:** `.github/tools/skill-review/src/observations.mjs:169 - tally confirmation shape`; `.github/tools/skill-review/src/lock.mjs:159 - command checks`
- **Decisions:**
  - Command `observation-review <input folder>`. Check order: usage; Home layout; record; `meta.json`, `locked-report.json`, `recheck-questions.json`, `matches.json` (else `input-missing: <file>`). It deletes an old `review-draft.json` before validating.
  - `matches.json`: `{causes: {"W<n>.<k>": {match: "C<nn>"|"new"|"new:<key>", outcome, outcomeReason, fixType, fixReason}}, gaps: {}}`; every cause of every W needs a key.
  - `causes.mjs` is pure: `reviewRecord({record, meta, observations, matches, now})` returns the new record plus display data, or `{problem}`; it never mutates its input.
  - Cause: `{id, part, step, description, state, impact, observations:[], outcome, outcomeReason:null, fixType:null, fixReason:null, dismissed: null|{reason, name}, answers:[], changeCommit:null, trackerCommitAt:null, confidence:null, chances:[], fixes:[], gapArea:null, follows:null}`. New: part and step from the proposal, `description` = its sentence.
  - Observation: `{id, skill, harness, conversation, time, position, agentLog, description, outcomes, impact, kind, missLabel, efficiency, side, handoff, askingSkill, area, causes:[Cid], recordedAt}`; `time` is the first quote's `HH:mm:ss`; `recordedAt` and `reviewedAt` are ISO; `description` = behavior; `askingSkill` = `handoff.writingSkill` or `null`. IDs `O<nn>`/`C<nn>` (2+ digits) from the next counters, in W order. No quote text is stored.
  - `quotes.mjs` exports `locateQuote(meta, time, text)` -> `{file, line}` (1-based) or `null`; `findQuote` uses it. `position`/`agentLog` come from the first found quote (`agentLog` = file name when not `logFiles[0]`).
  - One review counts at most one Observation per Cause: the first in W order enters `cause.observations`; others only list the Cause. Cause `impact` = highest over its Observations.
  - State after counting: dismissed `model habit`/`Harness limit` stays; dismissed `not recurring` -> `watching` with `dismissed: null`, then the rule; `watching` -> `confirmed` when a counted one is Critical or the count is 2 or more. `confirmed`, `changed`, `improved` stay (S08 extends).
  - New Causes need `outcome` in `part change`, `Developer note`, `no action` (`no action needs a reason` without `outcomeReason`). Given match fields replace an existing Cause's. For one `new:<key>`, the first in W order supplies part, step, sentence, and match fields. A Cause turning `confirmed` as `part change` needs `fixType` (`check or script`, `clarified rule`, `removed rule`, `new prose`) and `fixReason`; `<where>` is the C ID, or `W<n>.<k>` for a new one.
  - `meta.harness`/`meta.conversation` form the key `<harness>:<id>`; `date` is local `YYYY-MM-DD`; Handoff entry `{id: "<writing>:<artifact>", writingSkill, usingSkill, artifact, state:"reviewed", writtenAt (kept or null), reviewedAt, conversation}`, with `conversation` the key.
  - Draft: `{record, observations:[{label, id}], causes:[{ref, id, before, after, why, impact, count}], recheck:[], changes:[], handoffs:[id], deep:{skill, key}, notices}`.
  - Stdout: draft line; per W `W<n> - <Impact>`, behavior, `- <Impact>: <outcome> - <reason>`, `- Cause <k>: <C id|new> <part> <step>: <sentence>`, `- Kind: |Miss Label: |Efficiency: <value>`, `- Side: <side>` and `- Area: <a, b>` when set, then each traced state line; then `Causes` (one state line for every Cause traced or asked, changed or not), `Handoffs reviewed` (`- <id>`, or `- None.`), `Deep mark` (`- <key> deep for <skill>`). State line: `- <ref> <before> -> <after>`, plus, when it turns confirmed, ` (Critical)` if any of its Observations is Critical, else ` (<n> Observations)`; `<ref>` is the C ID, or `W<n>.<k>` with before `new`. A `- Cause <k>:` line takes part and step from a matched Cause and the sentence from the proposal.
  - `causes.mjs` supplies each state line's parts, including its suffix.
- **Do not:** edit `tests/skill-review/**`; write anything outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R58-28 to R58-34, R57-10 to R57-12, R61-04 to R61-06, R77-01 to R77-04, R52-35, R67-12; 19 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S07 - Recheck answers in the Observation Review

- **Kind:** build
- **Goal:** `observation-review` turns each `seen` or `partial` Recheck answer into a proposed Observation, merges it with a blind one for the same Cause, keeps answer history, and dismisses a Cause that did not recur.
- **Depends on:** S05, S06
- **Tier:** delegate - extends `causes.mjs` with listed rules
- **Review:** required - test literal in product code
- **Scenarios:** fixture as S06 plus `recheck-questions.json` and `locked-recheck.json` made by `recheck` and `recheck-lock`
  - R58-35: Given High W1 matched C04 and C04 answered `seen` Critical, then C04 gains 1 Observation, that Observation is Critical, and no `W2` block prints
  - R76-18: Given one blind W matched new and C10 `seen` Medium, then stdout holds `W2 - Medium` traced to C10 and `- C10: seen -> W2`
  - R58-36: Given C10 `partial`, then its Observation counts toward C10 like `seen`
  - R76-19: Given C12 with effective `no` from an unfound quote, then stdout holds `- C12: no` and its `quote-not-found` notice, and C12 gains nothing (failure)
  - R58-37: Given watching C04 with 1 Observation and answers `no`, `no`, and now `no`, then `- C04 watching -> dismissed (not recurring)`
  - R58-38: Given answers `no`, `seen`, and now `no`, then C04 stays watching (boundary)
  - R58-39: Given a blind W counted for C04 and C04 answered `no` with 2 earlier `no`, then its new answer entry is `seen` and it is not dismissed
  - R76-20: Given asked Causes and no `locked-recheck.json`, then `skill-review failed: input-missing: <file>` (failure)
- **Acceptance tests:** `tests/skill-review/p09-s07.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/causes.mjs`; edit `.github/tools/skill-review/src/review.mjs`
- **Patterns:** `.github/tools/skill-review/src/causes.mjs - counting and state rules from S06`
- **Decisions:**
  - `locked-recheck.json` is required only when `asked` is non-empty. Its shape: `{answers: [{id, answer, effective, quote, outcome, extraSpend, impact}], notices}`.
  - Each asked ID, in asked order, reserves label `W<blind count + position>`, whatever its answer; draft `recheck[].label` is always that label, and `mergedInto` is `null` unless merged. `answers[].at` is ISO. A Recheck-only `- Cause 1:` sentence is the Cause description.
  - Effective `seen`/`partial`: when a blind W counts for that Cause, merge into it; when the Recheck `impact` is higher, append its `outcome` and `quote` to that W and raise the W's Impact. Otherwise propose the reserved W: behavior = the Cause description, `outcomes: [outcome]`, the answer's `impact`, `quotes: [quote]`, one trace to that Cause, `kind`/`missLabel`/`efficiency`/`side`/`handoff` `null`, `area: []`. It needs no match key; a `matches.causes["C<nn>"]` entry may give `outcome`, `fixType`, `fixReason`.
  - History: every Cause that counted an Observation appends `{conversation: <key>, answer: <its effective seen|partial, else "seen">, at}` to `answers`; an asked Cause with effective `no` and nothing counted appends `answer: "no"`.
  - After counting, an existing `watching` Cause whose last 3 `answers` are all `no` becomes `dismissed`, `dismissed: {reason:"not recurring", name:null}`; the state line ends ` (not recurring)`.
  - Stdout section `Recheck` before `Causes`: `- <id>: <effective> -> W<n>`, `- <id>: <effective> -> counted with W<n>`, or `- <id>: no`; then the locked notices; `- None.` when nothing was asked. Draft `recheck`: `[{id, answer, effective, label, mergedInto, quote, outcome}]`.
- **Do not:** edit `tests/skill-review/**`; edit locked files; write anything outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R58-35 to R58-39, R76-18 to R76-20; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S08 - Changed Causes: chances, improved, unchanged

- **Kind:** build
- **Goal:** `observation-review` counts a chance to recur for an installed change, settles a changed Cause as improved or unchanged, and starts a new Cause when an improved one recurs.
- **Depends on:** S07
- **Tier:** delegate - lifecycle rules fully listed
- **Review:** required - test literal in product code
- **Scenarios:** fixture as S07; C03 is `changed`, `changeCommit: "aaaaaaa"`, in an install `contains` dated 1 h before `meta.start`, unless stated
  - R59-12: Given C03 asked, answer `no`, `chances: []`, then it stays `changed` with 1 chance
  - R58-40: Given 1 earlier chance and answer `no`, then `- C03 changed -> improved (2 clean chances)` and `fixes` holds `result: "improved"`
  - R58-41: Given an Observation for C03, then `- C03 changed -> unchanged -> confirmed`, `fixes` holds `{commit:"aaaaaaa", result:"unchanged"}`, `changeCommit` is `null`, `chances` is `[]`
  - R59-13: Given C05 installed at 14:00 and a Conversation started 13:30 with an Observation for it, then C05 stays `changed`, its count grows by 1, its chances do not change (boundary)
  - R59-14: Given `changeCommit` in no install record and answer `no`, then `- C03 changed -> changed` with no chance
  - R59-15: Given no install record and `trackerCommitAt` before the start, answer `no`, then 1 chance
  - R59-16: Given C03 not asked and a blind Observation matched to it, then it is `unchanged -> confirmed`
  - R58-42: Given a blind W matched to `improved` C03, then a new watching Cause with C03's part and step has `follows: "C03"`, C03 is unchanged, and stdout holds `- W1.1 new -> watching`
- **Acceptance tests:** `tests/skill-review/p09-s08.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/causes.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/entries.mjs`
- **Patterns:** `.github/tools/skill-review/src/entries.mjs:141 - afterCauses install time rule`; `.github/tools/skill-review/src/lifecycle.mjs:30 - settle`
- **Decisions:**
  - `causes.mjs` exports `installedAt(record, cause)` -> ms or `null`: the earliest `at` of installs whose `contains` holds `changeCommit`; else `Date.parse(trackerCommitAt)`; `null` without `changeCommit`. `afterCauses` uses it.
  - A review is a chance for a `changed` Cause when `installedAt` is not `null` and is before `Date.parse(meta.start)`.
  - Chance and a counted Observation: push `{commit: changeCommit, confidence, result:"unchanged", settledAt: now}` to `fixes`; state `confirmed`; `changeCommit`, `trackerCommitAt`, `confidence` `null`; `chances: []`; no Fix type check. State line `- <id> changed -> unchanged -> confirmed`, with no suffix.
  - Chance, effective answer `no`, nothing counted: push `{conversation, answer:"no", at}` to `chances`; at 2 -> state `improved`, push a `fixes` item `result:"improved"`, keep `changeCommit`; line ends ` (2 clean chances)`.
  - Chance with no answer and no Observation: nothing. No chance: state stays.
  - A trace to an `improved` Cause creates one new Cause per review: same `part` and `step`, `description` = the proposed sentence, `follows` = that ID, `outcome` from the match or copied, Fix type only from the match; S06 rules then apply; its ref is `W<n>.<k>`. The improved Cause gets no count and no answer entry.
- **Do not:** edit `tests/skill-review/**`; change `lifecycle.mjs`; write the Review Record.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R59-12 to R59-16, R58-40 to R58-42; 8 target tests run
- **Stop and report if:** a file outside Files must change; a P07 `after:` test fails; a locked test looks wrong; the same failure after 3 attempts.

## S09 - record-install on a format 2 record

- **Kind:** build
- **Goal:** `skill-review record-install` records an install and the changed Causes' commits it contains in a `format: 2` Review Record, keeping every other value.
- **Depends on:** none
- **Tier:** delegate - one branch in `recordInstall`
- **Review:** required - writes the persisted Review Record; spawns git; test literal in product code
- **Scenarios:** fixture: `<proj>` git repo with commits `c1` then `c2`; `<home>` `format: 2` record holding `deep`, `legacy`, and C05 `changed` with `changeCommit: c1`
  - R59-18: Given also C06 `improved` with `changeCommit: c2`, when `record-install <version> <c2>` runs, then stdout is `skill-review: install recorded <version> (1 changes contained)`, the file stays `format: 2`, the new install's `contains` is `[c1]`, and `deep`, `causes`, `legacy` are unchanged
  - R59-19: Given C05 `changeCommit: c2` and source `c1`, then `contains` is `[]` (boundary)
  - R59-20: Given the same version and source twice, then the second prints `skill-review: install already recorded <version>` and the file bytes are unchanged
  - R59-21: Given a record that is not JSON, then `skill-review failed: records-unreadable: <file>`, bytes unchanged (failure)
  - R59-22: Given a `changeCommit` of `HEAD`, then it is not in `contains` and the install is recorded (failure)
- **Acceptance tests:** `tests/skill-review/p09-s09.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/installs.mjs`
- **Patterns:** `.github/tools/skill-review/src/installs.mjs:50 - recordInstall checks and containment`
- **Decisions:**
  - Read the record file's JSON first: `format === 2` -> load with `readReviewRecord(home)`; `contains` from `record.causes` with state `changed`, a `changeCommit` matching `/^[0-9a-f]{7,40}$/`, and `git merge-base --is-ancestor` success; sorted; write with `writeRecord`.
  - Any other file (including none or unreadable) keeps today's path and failure lines. A `format: 1` file stays `format: 1`.
  - `markChanged` is unchanged.
- **Do not:** edit `tests/skill-review/**`; edit `record.mjs` or `review-record.mjs`; upgrade a `format: 1` file.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R59-18 to R59-22; 5 target tests run
- **Stop and report if:** a file outside Files must change; an older record-install test fails; a locked test looks wrong; the same failure after 3 attempts.

## S10 - Developer changes at the Observation Review

- **Kind:** build
- **Goal:** `observation-review` applies the Developer's `changes.json` (Impact, Cause, side, label, Area, dismiss, reject, Recheck answer), re-applies every rule, and lists each change with its reason.
- **Depends on:** S08
- **Tier:** delegate - change kinds and output lines fully listed
- **Review:** required - parses model-written input that decides record content; test literal in product code
- **Scenarios:** fixture as S07; each re-run adds `changes.json`
  - R77-05: Given W1 matched C04 and its cause changed to `new` (with part, step, sentence, outcome), then a new watching Cause with the next ID holds W1's Observation, C04 is unchanged, and stdout holds `- W1 Cause 1 C04 -> new`
  - R77-06: Given High W2 shown `new -> watching` and its outcome 1 changed to Critical (cause with Fix type), then stdout holds `new -> confirmed (Critical)` and `- W2 Impact High -> Critical`
  - R77-07: Given W2 rejected with reason `Not real`, then no Cause counts it, the draft lacks it, and stdout holds `- W2 rejected by the Developer - Not real`
  - R81-03: Given High W1 matched new and its only outcome changed to Medium, then the new Cause's Impact is Medium
  - R58-43: Given a cause with `dismiss: {reason:"model habit", name:"gemini-3"}`, then stdout holds `new -> dismissed (model habit: gemini-3)`
  - R58-44: Given a dismiss on a `changed` Cause, then `skill-review: review-invalid: changes W1: cannot dismiss a changed Cause`, exit 1, no draft (failure)
  - R58-45: Given C12 `seen` changed to `no`, then C12 counts nothing, its history gains `no`, and stdout holds `- C12 answer seen -> no`
  - R76-21: Given C12 effective `no` from an unfound quote and changed to `seen`, then its Observation is proposed and counted
  - R77-08: Given a second cause added to W1, then both Causes count it and stdout holds `- W1 Cause 2 added new`
  - R77-09: Given a change for `W9`, then `skill-review: review-invalid: changes W9: unknown` (failure)
  - R55-50: Given a `capture miss` W1 and the change `side: "using"` with unchanged causes, then `skill-review: review-invalid: changes W1: side using does not match capture miss`, exit 1 (failure)
  - R77-10: Given `changes.json` removed and the command rerun, then the draft equals the first draft
- **Acceptance tests:** `tests/skill-review/p09-s10.test.mjs`
- **Files:** create `.github/tools/skill-review/src/changes.mjs`; edit `.github/tools/skill-review/src/review.mjs`; edit `.github/tools/skill-review/src/causes.mjs`
- **Patterns:** `.github/tools/skill-review/src/classify.mjs - classifyEntry side rules (S02)`
- **Decisions:**
  - `changes.json` (optional): `{observations: {"W<n>": {reject, outcomes: {"<k>": Impact}, causes: [{match, part, step, sentence, outcome, outcomeReason, fixType, fixReason, dismiss: {reason, name}}], side, kind, missLabel, efficiency, area, reason}}, recheck: {"C<nn>": {answer: "seen"|"no", outcome: {impact, outcome, reason}, reason}}}`.
  - Order: Recheck changes set `effective`; S07 builds the proposals; Observation changes apply to them; the lifecycle runs. An unknown or not-proposed label or ID -> `changes <key>: unknown`. Each W block shows the changed values.
  - A change to `seen` uses the locked `outcome`/`quote`; with no locked outcome the change must give one, else `changes C<nn>: seen needs an outcome`.
  - `causes` replaces the whole traced list; a `C<nn>` item needs only `match`; a new one needs part, step, sentence, outcome. Empty only for a requirements miss, else `changes W<n>: needs a Cause`.
  - Any outcome change sets the Observation Impact to its highest outcome. Changed labels, side, area, and causes pass `classifyEntry`, else `changes W<n>: <message>`; for a side problem the message is `side <given> does not match <label>`.
  - `dismiss.reason` is `model habit` or `Harness limit` with a non-empty `name`; only a new, `watching`, or `confirmed` Cause; it becomes `dismissed`, still counts, and needs no Fix type. State line ends ` (<reason>: <name>)`.
  - A rejected W prints no block, takes no `O<nn>` ID, is not recorded, and counts nowhere.
  - Change lines, in a `Developer changes` stdout section (`- None.`) and as strings without `- ` in draft `changes`, each with ` - <reason>` when given: `W<n> rejected by the Developer`; `W<n> outcome <k> Impact <a> -> <b>`; `W<n> Impact <a> -> <b>`; `W<n> Cause <k> <old> -> <new>`; `W<n> Cause <k> added <ref>`; `W<n> Cause <k> removed <ref>`; `W<n> Cause <k> description changed`; `W<n> Cause <k> dismissed (<reason>: <name>)`; `W<n> side|Kind|Miss Label|Efficiency|Area <a> -> <b>`; `C<nn> answer <effective> -> <answer>`. A ref is a C ID or `new`.
- **Do not:** edit `tests/skill-review/**`; change locked files; write outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R77-05 to R77-10, R81-03, R58-43 to R58-45, R76-21, R55-50; 12 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S11 - Requirements misses and question gaps

- **Kind:** build
- **Goal:** `observation-review` pairs requirements misses that share an Area for one asking skill into one confirmed `question gap` Cause, and traces later misses to it.
- **Depends on:** S08
- **Tier:** delegate - pairing rule fully listed
- **Review:** required - test literal in product code
- **Scenarios:** fixture as S06 with a `brain-storm` Handoff; stored misses are Observations with `missLabel: "requirements miss"`, `askingSkill`, `area`, `causes: []`; `matches.gaps` holds `fixType` and `fixReason` per Area unless stated
  - R83-09: Given stored O13 {`5: inputs`, `4: non-goals`} and O14 {`4: must-haves`, `2: user context`, `2: constraints`} and a current miss {`5: inputs`, `5: outputs`}, then exactly one new Cause has `gapArea: "5: inputs"`, part `brain-storm`, state `confirmed`, Observations O13 and the new one, O13 lists it, and stdout holds `- gap 5: inputs new -> confirmed (question gap)`
  - R83-10: Given one Critical miss and no partner, then no Cause is created (boundary)
  - R83-11: Given one miss with `5: inputs` and `5: outputs` and no stored miss, then no Cause is created
  - R83-12: Given a stored `5: inputs` miss asked by `behavior-spec`, then no Cause is created
  - R83-13: Given a confirmed gap for `brain-storm` `5: inputs` and a new miss, then it counts there and no second gap exists
  - R83-14: Given a new pair and no `matches.gaps` entry, then `skill-review: review-invalid: gaps 5: inputs: part change needs Fix type and reason`, exit 1 (failure)
  - R83-15: Given a stored High miss and a new Low miss, then the gap's Impact is High
  - R83-16: Given an `improved` gap and a new miss in its Area, then a new `watching` Cause with the same part, step, and `gapArea` has `follows` set
  - R83-18: Given two current misses sharing `5: inputs` and no stored miss, then the new gap holds 1 Observation and both misses list it
- **Acceptance tests:** `tests/skill-review/p09-s11.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/causes.mjs`; edit `.github/tools/skill-review/src/review.mjs`
- **Patterns:** `.github/tools/skill-review/src/observations.mjs:110 - applyRequirementsMiss pairing`
- **Decisions:**
  - Runs for each recorded requirements miss in W order, after cause traces, for each of its Area values.
  - Existing gap: the highest-ID Cause with `part === askingSkill` and `gapArea === area`; trace the miss to it (S06 counting and S08 rules apply; an `improved` one gets the S08 follow-up, keeping `gapArea`).
  - Else partner: any other stored or current requirements miss with the same `askingSkill` listing that Area. With one, create `{part: askingSkill, step: "question gap <area>", description: "Requirements misses in <area> go with a question gap in <askingSkill>. This is a correlation.", state: "confirmed", outcome: "part change", fixType, fixReason (from matches.gaps[area]), gapArea: area}` and the other S06 fields; ID after the other new Causes.
  - Every miss sharing the Area lists the gap in its `causes`. `observations` holds the stored partners plus at most one of this review; `impact` is the highest of them.
  - State line `- gap <area> new -> confirmed (question gap)`. A miss with no partner keeps `causes: []` whatever its Impact. Unused `matches.gaps` entries are ignored.
  - A gap counts and keeps `answers` history as any Cause does (S06, S07). The follow-up to an `improved` gap copies its description, is `watching` and `part change`, takes Fix type only from `matches.gaps[<area>]`, follows the S06 confirmation rule, and its state line uses the ref `gap <area>`.
- **Do not:** edit `tests/skill-review/**`; change `observations.mjs`; write outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R83-09 to R83-16, R83-18; 9 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S12 - skill-reviewer judges kinds, answers the Recheck and follow-ups

- **Kind:** build
- **Goal:** the `skill-reviewer` agent classifies each Observation as `lock` requires, answers the Recheck in the `recheck-lock` schema, and answers follow-up questions without changing the report.
- **Depends on:** S02, S03, S05
- **Tier:** main - the reviewer's instructions need judgment no card can pin
- **Review:** required - no mutation gate; test literal in product code
- **Scenarios:** read `.github/agents/skill-reviewer.agent.md`
  - R55-51: Given the agent body, then it names `areas.md`, `handoff`, `missLabel`, `efficiency`, `side`, the 4 Miss Labels, and the 2 efficiency kinds
  - R57-13: Given the body, then it names the 4 health kinds, and the first fenced `json` block's `wentWrong[0]` has keys `kind`, `missLabel`, `efficiency`, `handoff`, `side` with exactly one non-null classifier
  - R76-22: Given the `## Recheck` section, then it names `recheck-questions.md`, `recheck-answers.json`, `impact-rules.md`, `seen`, `partial`, `no`, and its fenced `json` block has `answers[0]` with keys `id`, `answer`, `quote`, `outcome`, `extraSpend`
  - R76-23: Given that section, then it holds the line `Copy each Cause ID from recheck-questions.md into its answer.`
  - R77-11: Given the `## Follow-up questions` section, then it holds the lines `Quote each claim about the Conversation with its time.` and `Never change report.json or locked-report.md.`
  - R83-17: Given the body, then it holds the line `Give a requirements miss no Cause; copy its Area values from areas.md.`
- **Acceptance tests:** `tests/skill-review/p09-s12.test.mjs`
- **Files:** edit `.github/agents/skill-reviewer.agent.md`
- **Patterns:** `.github/agents/skill-reviewer.agent.md:46 - Report section and json block`
- **Decisions:**
  - Inputs gains `areas.md` (when present). The Report section states the S02 rules: one of `kind`, `missLabel`, `efficiency` per entry; `handoff` = the artifact path from `meta.json`; default sides and `both`; Cause parts are skill names on that side.
  - The lines `Read no file outside the input folder.`, `Read every line of transcript.md in full.`, and `Never name a C<nn> ID.` stay; the last one is scoped to `report.json`.
  - The Recheck runs only when the caller asks, after the lock: answer every item in `recheck-questions.md`; `seen`/`partial` need a quote, time, outcome with Impact and reason, and `extraSpend` as in the report; write only `<input folder>/recheck-answers.json`.
  - Follow-up answers go on screen only, in STE.
  - The first `json` block stays the report schema; the Recheck block comes after it.
- **Do not:** edit `tests/skill-review/**`; change the frontmatter; edit other files.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets R55-51, R57-13, R76-22, R76-23, R77-11, R83-17; 6 target tests run
- **Stop and report if:** a file outside Files must change; `workflow-check` rejects the agent file; a locked test looks wrong; the same failure after 3 attempts.

## S13 - matches.json is checked as untrusted input

- **Kind:** build
- **Goal:** `observation-review` rejects a `matches.json` entry that dismisses a Cause, breaks a Cause's outcome rules, or traces a Handoff Observation to the wrong side.
- **Depends on:** S11
- **Tier:** delegate - listed checks in one module
- **Review:** required - parses model-written input that decides record content; test literal in product code
- **Scenarios:** fixture as S07; C04 is `confirmed`, `part change`, with a valid Fix type; a "(failure)" prints the shown line after `skill-review: review-invalid: `, exits 1, and leaves no draft
  - R57-14: Given W1 matched C04 with `fixType: null` and `fixReason: ""`, then `matches W1.1: part change needs Fix type and reason` (failure)
  - R57-15: Given the match gives `fixType: "bogus"`, then `matches W1.1: unknown Fix type` (failure)
  - R57-16: Given the match gives `outcome: "no action"` and C04 has no `outcomeReason`, then `matches W1.1: no action needs a reason` (failure)
  - R58-46: Given the match holds `dismiss: true`, then `matches W1.1: dismiss belongs in changes.json` (failure)
  - R55-52: Given a `translation miss` W1 of `behavior-spec` matched to a `brain-storm` Cause C05, then `matches W1.1: Cause C05 is not on side using` (failure)
  - R55-53: Given a `side: "both"` W1 whose two traces match one Cause in each skill, then the draft counts both Causes (boundary)
  - R76-24: Given a Recheck-only C10 proposal and `matches.causes.C10` with `outcome: "bogus"`, then `matches C10: unknown outcome` (failure)
- **Acceptance tests:** `tests/skill-review/p09-s13.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/causes.mjs`
- **Patterns:** `.github/tools/skill-review/src/causes.mjs - resolveTraces match checks and ReviewProblem`
- **Decisions:**
  - These checks apply to every `matches.causes` entry read, blind (`W<n>.<k>`) and Recheck (`C<nn>`); the message names the key actually read.
  - An entry with a `dismiss` property is rejected. A `dismiss` in `changes.json` keeps working (S10).
  - A given `fixType` that is not `null` and not listed is `unknown Fix type`.
  - An existing Cause whose `outcome`, `fixType`, or `fixReason` a match changes must stay valid: `no action` needs `outcomeReason`; a `confirmed` or `changed` `part change` Cause needs a listed `fixType` and a `fixReason`, else `part change needs Fix type and reason`.
  - When the Observation has a `side`, an existing Cause it matches must have the same `part` as the proposed trace, else `Cause <id> is not on side <side>`. Health and Recheck Observations (no side) match any part.
- **Do not:** edit `tests/skill-review/**`; edit another file; write outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R57-14 to R57-16, R58-46, R55-52, R55-53, R76-24; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S14 - Developer changes work on every proposed Observation

- **Kind:** build
- **Goal:** the Developer can change or dismiss the Cause of a Recheck Observation, give a changed Miss Label its Handoff, share one new Cause between any two Observations, and never leave a requirements miss without an Area.
- **Depends on:** S13
- **Tier:** delegate - listed change rules
- **Review:** required - parses input that decides record content; test literal in product code
- **Scenarios:** fixture as S10; C10 is `watching` and answered `seen` as `W2`
  - R77-12: Given `W2` `causes: [{match: "C10", dismiss: {reason: "model habit", name: "m1"}}]`, then stdout holds `- C10 watching -> dismissed (model habit: m1)`
  - R77-13: Given `W2` `causes` replaced by one `new` item with part, step, sentence, and outcome, then a new Cause holds `W2`'s Observation
  - R77-14: Given blind `W1` and Recheck `W2` both changed to `match: "new:a"`, then the draft holds exactly one new Cause
  - R55-54: Given a `kind` `W1` changed to `missLabel: "translation miss"` with `handoff: <artifact in meta.json>` and a using-skill cause, then the draft Observation has `side: "using"` and that Handoff
  - R83-19: Given a requirements miss changed to `area: []`, then `skill-review: review-invalid: changes W1: a requirements miss needs an Area`, exit 1 (failure)
  - R83-20: Given it changed to `area: "5: inputs"` (not a list), then the same line (failure)
- **Acceptance tests:** `tests/skill-review/p09-s14.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/changes.mjs`; edit `.github/tools/skill-review/src/causes.mjs`
- **Patterns:** `.github/tools/skill-review/src/changes.mjs - observationChanges validation`
- **Decisions:**
  - A proposal with no `kind`, `missLabel`, or `efficiency` (a Recheck Observation) accepts a `causes` change without `classifyEntry`: at least one item, each a `C<nn>` or a full `new` item, else `changes W<n>: needs a Cause`. A change that sets a classifier, `side`, or `area` still passes `classifyEntry`.
  - `observations."W<n>"` may give `handoff` (an artifact path in `meta.handoffs`); it applies when that change sets `missLabel` or `efficiency`.
  - After changes, a requirements miss needs `area` as a non-empty list, else `changes W<n>: a requirements miss needs an Area`.
  - One `new:<key>` map serves the whole review, blind and Recheck proposals alike.
- **Do not:** edit `tests/skill-review/**`; change `classify.mjs`; write outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R77-12 to R77-14, R55-54, R83-19, R83-20; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S15 - Counting and answer history follow the final review

- **Kind:** build
- **Goal:** each Cause counts the review's highest-Impact Observation after the Developer's changes, and a `seen` answer is never stored as `no`.
- **Depends on:** S14
- **Tier:** delegate - two rules in one module
- **Review:** required - changes persisted counts and history; test literal in product code
- **Scenarios:** fixture as S10
  - R58-47: Given High `W1` and Medium `W2` both matched `new:a` (with Fix type) and `W2`'s outcome changed to Critical, then the new Cause counts `W2`'s Observation only and is `confirmed`
  - R58-48: Given two traces to one Cause with equal Impact, then `W1`'s Observation is counted (boundary)
  - R58-49: Given C10 `watching` with 2 earlier `no` answers, answered `seen` as `W2`, and `W2`'s cause changed to C11, then C10 gains no answer entry and stays `watching`
  - R83-21: Given two current misses pairing a new question gap and the second changed to Critical, then the gap counts that Observation and its Impact is Critical
- **Acceptance tests:** `tests/skill-review/p09-s15.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/causes.mjs`
- **Patterns:** `.github/tools/skill-review/src/causes.mjs - recordObservations and recordAnswers`
- **Decisions:**
  - The counted Observation of a Cause (question gaps included) is the traced one with the highest Impact after Developer changes; equal Impact goes to the lowest `W<n>`. This replaces the S06 "first in W order" rule. `O<nn>` IDs still follow W order.
  - A Recheck history entry `no` is appended only when the effective answer is `no`. An effective `seen` or `partial` with nothing counted appends nothing.
- **Do not:** edit `tests/skill-review/**`; edit another file; write outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R58-47 to R58-49, R83-21; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.

## S16 - A shared new Cause keeps each Observation on its side

- **Kind:** build
- **Goal:** `observation-review` rejects a shared `new:<key>` Cause whose Part does not fit the side of every Observation that uses it.
- **Depends on:** S15
- **Tier:** delegate - one check in one module
- **Review:** required - parses model-written input that decides record content; test literal in product code
- **Scenarios:** fixture as S13 (`behavior-spec` review with a `brain-storm` Handoff); a "(failure)" prints the shown line after `skill-review: review-invalid: `, exits 1, and leaves no draft
  - R55-56: Given a High `translation miss` W1 and a Medium `capture miss` W2, both matched `new:a`, then `matches W2.1: new:a is not on side writing` (failure)
  - R55-57: Given a `side: "both"` W1 whose two traces both match `new:a`, then `matches W1.2: new:a is not on side both` (failure)
  - R55-58: Given W1 and W2 of R55-56 matched `new`, and `changes.json` giving both a `new:a` cause with their own parts, then `changes W2: new:a is not on side writing` (failure)
  - R55-59: Given two `translation miss` Observations of one Part matched `new:a`, then the draft holds one new Cause that both list (boundary)
- **Acceptance tests:** `tests/skill-review/p09-s16.test.mjs`
- **Files:** edit `.github/tools/skill-review/src/causes.mjs`
- **Patterns:** `.github/tools/skill-review/src/causes.mjs:152 - checkSides`
- **Decisions:**
  - When an Observation has a `side`, the Cause a trace resolves to (existing, or new and shared by `new:<key>`) must have the trace's `part`. Existing Causes keep the S13 line.
  - For a `new:<key>` Cause the line names the key: `matches <key read>: new:<key> is not on side <side>`; a trace from `changes.json` gives `changes W<n>: new:<key> is not on side <side>`.
  - Observations without a side (health kinds, Recheck) may share a Cause of any Part.
- **Do not:** edit `tests/skill-review/**`; edit another file; write outside the input folder.
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/skill-review/*.test.mjs"` exits 0; targets R55-56 to R55-59; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; the same failure after 3 attempts.
