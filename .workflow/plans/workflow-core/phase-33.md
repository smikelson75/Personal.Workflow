# P33 - Confirmed equivalents persist in the `Waiver File`, under a Developer-owned `waiverCap`

- **Outcome:** an equivalent mutant that `Mutation Reviewer` or the Developer approved once is never claimed, judged, or asked about again while its source line is unchanged; the Brief shows only counts; the Developer sets the cap per repo with `waiverCap`.
- **Covers:** R157, R158, R159, R160, R126 (`waiverCap`), R17 (`record none` keeps `waiverCap`), R127 (`Waiver` filtering, `Mutation waivers:` line), R128 (a claim covers its `Waiver` key; commits hold the `Waiver File`), R129 (cap from `waiverCap`, persistence), R153 (`Waiver` filtering), Q-zero-repeated-equivalent-approvals, Q-clean-mutation-pass (3-line limit)
- **Invariants:**
  - `C` = `.github/tools/workflow-core`. ES modules (`.mjs`), zero runtime dependencies, Node built-ins only; tests run from the Project Repo root and read the real repository through `C/support/harness.mjs` (`repoRoot`, `read`, `lines`, `files`, `tempRepo`).
  - Pure `Waiver` logic lives in `.github/skills/pull-work/scripts/mutation-result-core.mjs`, which reads no argv or environment, touches no file, network, or process, writes no stdout or stderr, and sets no exit status (R164). Its unit suite `tests/unit/mutation-result-core.test.mjs` starts no process and reads or writes no file. `Waiver File` reads and writes live in `mutation-contract.mjs`, which no unit suite imports.
  - `mutation-run.mjs` imports only `mutation-contract.mjs`, `mutation-result-core.mjs`, `gate-core.mjs`, and Node built-ins, and those three files import nothing else: a locked `home-repo-workflow` fixture copies exactly these four files.
  - Lines are split on LF and CRLF only, never on U+2028, U+2029, or a lone CR.
  - `Waiver` key: (`file`, `mutator`, `source`, `diff`). Occurrence number: the 1-based position of a line among the lines of its file with exactly the same text.
  - `.github/` files never spell a mutation tool name; synthetic add-ons use names such as `fake-mut`. Fake gate scripts read their per-run exit code and stdout from a JSON file outside the temp repo, as `p32-s04.test.mjs` `setupFixture` does. Every survivor in a fixture carries a non-empty `diff` and names a non-empty line that exists in its source file.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R157-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:** none
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs" ".github/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/workflow-core/phase-33.md R126-17 R160-01 R160-02 R160-03 R17-23 R17-24 R157-01 R157-02 R157-03 R158-01 R158-02 R159-01 R159-02 Q-clean-mutation-pass-waivers R158-03 R159-03 R159-04 R129-14 R157-04 R158-04 R158-05 R158-06 R158-07 R159-05 R159-06 R160-04 Q-zero-repeated-equivalent-approvals R157-05 R157-06 R128-20 R127-19 R157-07 R157-08`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - The Developer sets the waiver cap with `waiverCap`

- **Kind:** build
- **Goal:** `mutation.workflow.json` accepts `waiverCap`, the over-cap question uses it, and `record none` keeps it.
- **Depends on:** none
- **Tier:** junior - one validated key and its two readers, all pinned
- **Scenarios:**
  - R126-17: Given an enabled Gate line and a `Mutation Config` `{"addon": "fake-mut", "waiverCap": <v>}` with `<v>` in turn `-1`, `"5"`, `2.5`, `null`, and `true`, when `mutation-run.mjs demo P01` runs, then each exits 1, stdout line 1 is `Mutation stopped: Mutation Config is invalid - waiverCap must be an integer >= 0`, and the gate script did not run; and `{"addon": "none", "waiverCap": -1}` gives the same line 1 (failure).
  - R160-01: Given `"waiverCap": 0` and 1 claimed survivor, when `mutation-round.mjs verdict demo P01 approve` runs with that survivor `--confirmed`, then it exits 6 and line 1 is `Question: 1 confirmed equivalents exceed the cap of 0`; `cap demo P01 decline` then exits 5 (failure).
  - R160-02: Given `"waiverCap": 5` and 4 confirmed equivalents, when `verdict ... approve` runs, then it exits 0 with no `Question:` line.
  - R160-03: Given `"waiverCap": 5` and 6 confirmed equivalents, when `verdict ... approve` runs, then it exits 6 with line 1 `Question: 6 confirmed equivalents exceed the cap of 5`, and `cap demo P01 approve` exits 0.
  - R17-23: Given `{"addon": "fake-mut", "args": ["--x"], "waiverCap": 5}` while `fake-mut` is not installed, when `mutation-check.mjs --record-none` runs, then it exits 0 and the file is exactly `{"addon": "none", "waiverCap": 5}` and one line feed; the next plain `mutation-check.mjs` exits 0 and prints `mutation: none`.
  - R17-24: Given the invalid file `{"addon": "fake-mut", "waiverCap": -1}`, when `mutation-check.mjs` runs, then it exits 3 and line 1 is `warning: mutation: Mutation Config is invalid - waiverCap must be an integer >= 0`; `--record-none` then writes exactly `{"addon": "none"}` and one line feed (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p33-s01.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-contract.mjs`; edit `.github/skills/pull-work/scripts/mutation-round.mjs`; edit `.github/skills/work-planner/scripts/mutation-check.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-contract.mjs:79 - one check returning invalid(detail)`; `.github/skills/work-planner/scripts/mutation-check.mjs:27 - the record-none write`
- **Decisions:**
  - `KNOWN_KEYS` gains `waiverCap`. The check runs after the `args` checks and before the `addon` `none` return, so it applies to `none` too: a present `waiverCap` must pass `Number.isInteger` and be `>= 0`, else `invalid('waiverCap must be an integer >= 0')`.
  - `readConfig` returns a `waiverCap` property on kinds `none` and `addon` only when the file has the key. No other returned property changes.
  - `mutation-contract.mjs` exports `DEFAULT_WAIVER_CAP = 3`. `mutation-round.mjs` drops its `WAIVER_CAP` constant; `verdict` and `cap` use the cap `readConfig(process.cwd()).waiverCap ?? DEFAULT_WAIVER_CAP`.
  - `--record-none` calls `readConfig` before it writes. With a `waiverCap` property the content is `{"addon": "none", "waiverCap": <n>}` plus LF; in every other case it is `{"addon": "none"}` plus LF, as today.
- **Do not:** edit `.github/tools/workflow-core/tests/**` or `mutation.workflow.json`; change `MAX_ROUNDS`; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R126-17|R160-0[123]|R17-2[34]" ".github/tools/workflow-core/tests/acceptance/p33-s01.test.mjs"` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 6 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - The Gate checks the `Waiver File` and filters waived survivors

- **Kind:** build
- **Goal:** `mutation-run.mjs` stops on a malformed `Waiver File` before the gate script runs, and removes every survivor that matches a `Waiver` before it prints a result.
- **Depends on:** S01
- **Tier:** senior - creates the pure `Waiver` functions that S03 and S04 build on
- **Scenarios:**
  - R157-01: Given a committed `Waiver File` whose second `Waiver` has `"occurrences": [2, 1]`, when `mutation-round.mjs open demo P01` runs, then it exits 1, stdout is exactly `Mutation stopped: Waiver File is malformed - waivers[1].occurrences is not ascending` and `Continue: repair .workflow/mutation-waivers.json by hand or restore it from git, then rerun /pull-work demo.`, the gate script did not run, the file is byte-identical, and `git status --porcelain` is empty (failure).
  - R157-02: Given, one at a time, a `Waiver File` that is not JSON; is `[]`; has an extra top-level key `note`; has no `waivers`; has a `Waiver` with an extra key `id`; with no `reason`; with `file` `src\a.mjs`, `/src/a.mjs`, `C:/a.mjs`, `./src/a.mjs`, and `src/../a.mjs`; with an empty `diff`; with `source` holding a line feed; with `reason` holding a line feed; with `occurrences` `[]`, `[0]`, `[1.5]`, and `[1, 1]`; with `approvedBy` `someone`; and two `Waiver`s with the same key, when `mutation-run.mjs demo P01` runs, then each exits 1 with line 1 starting `Mutation stopped: Waiver File is malformed - `, 2 stdout lines, and no gate script run (failure).
  - R157-03: Given no `Waiver File`, and then `{"waivers": []}`, when `mutation-run.mjs demo P01` runs on a gate result with 1 survivor, then each exits 2 with stdout exactly `Mutation result: <the gate script's line>` and empty stderr.
  - R158-01: Given 2 survivors that both match a `Waiver`, counts 8 killed and 2 survived, and log `reports/m.log`, when `mutation-round.mjs open demo P01` runs, then it exits 0, stdout is exactly `Mutation: fake-mut - 1 files, 8 killed, 2 survived, 0 no coverage, score 80.0%`, `Mutation log: reports/m.log`, and `Mutation waivers: 2 persisted, 2 matched this run, 0 new`, no fix Card exists, and `git status --porcelain` is empty.
  - R158-02: Given 3 survivors of which 1 matches a `Waiver`, when `mutation-run.mjs demo P01` runs, then it exits 2, the `Mutation result:` JSON holds exactly the other 2 survivors and the gate's other fields unchanged, line 2 is `Waived: 1`, and the waived survivor's `id` is nowhere on stdout.
  - R159-01: Given `src/paths.mjs` with the same text on lines 2 and 5, one `Waiver` for it with `"occurrences": [1, 2]`, and a third copy added on line 8, when the gate reports the same mutator and `diff` on lines 2, 5, and 8, then only the line 8 survivor is in the result and line 2 of stdout is `Waived: 2` (failure).
  - R159-02: Given a `Waiver` for line 2 of `src/paths.mjs`, when, one at a time, the line gains one trailing space, its mutant has another `mutator`, its mutant has another `diff`, or the same mutant is in another file holding the same line, then the survivor is in the result and no `Waived:` line prints; and given lines 2 and 5 waived as `[1, 2]` and line 2 then edited, the line 5 survivor is still filtered.
  - Q-clean-mutation-pass-waivers: Given a `Waiver File` with 1 `Waiver` and a first gate run that exits 0 with a log, when `open` runs, then it exits 0 and prints exactly 3 lines, each starting `Mutation`, the last `Mutation waivers: 1 persisted, 0 matched this run, 0 new`; with `files: []` and no log it prints exactly `Mutation: fake-mut - nothing to mutate` and that last line.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p33-s02.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-result-core.mjs`; edit `tests/unit/mutation-result-core.test.mjs`; edit `.github/skills/pull-work/scripts/mutation-contract.mjs`; edit `.github/skills/pull-work/scripts/mutation-run.mjs`; edit `.github/skills/pull-work/scripts/mutation-round-core.mjs`; edit `tests/unit/mutation-round-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-result-core.mjs:5 - a pure check returning a detail or null`; `.github/skills/pull-work/scripts/mutation-contract.mjs:57 - a file reader returning a kind`; `.github/skills/pull-work/scripts/mutation-round-core.mjs:6 - an exported stop-line prefix`
- **Decisions:**
  - `mutation-result-core.mjs` exports `waiverBreach(waiver)`: the first broken rule of one `Waiver` without its `waivers[<i>]` prefix, or `null`. Checks run in this order: ` is not an object`; ` has unknown key "<k>"`; `.<key> is missing` in the order `file`, `mutator`, `source`, `diff`, `occurrences`, `reason`, `approvedBy`; then per key in that order `.file is not a repo-relative path`, `.<key> is not a non-empty string`, `.source holds a line break`, `.reason holds a line break`, `.occurrences is not a non-empty array of integers >= 1`, `.occurrences is not ascending`, `.approvedBy is not mutation-reviewer or developer`.
  - A repo-relative path is a non-empty string with no `\`, no leading `/`, no leading `<letter>:`, and no segment that is empty, `.`, or `..`. `source` holds a line break when it contains LF; `reason` when it contains LF or CR. Repeated occurrence numbers are not ascending.
  - It exports `waiverFileBreach(data)` on the parsed file: `not one JSON object`, `unknown key "<k>"`, `waivers is missing`, `waivers is not an array`, then `waivers[<i>]<waiverBreach>` for the first broken `Waiver`, then `waivers[<j>] has the same key as waivers[<i>]`, else `null`. The order of the `waivers` array is never a breach.
  - It exports `waiverKey(waiver)`, `JSON.stringify([file, mutator, source, diff])`, and `survivorWaiver(survivor, lines)`: `{ file, mutator, source, diff, occurrences: [<n>] }`, where `lines` is the survivor's file split into lines and `source` is line `survivor.line`; it returns `null` when `lines` is `null`, the line does not exist, or `waiverBreach` of the object with `reason` `x` and `approvedBy` `developer` is not `null`.
  - It exports `splitWaived(survivors, waivers, linesOf)`, returning `{ open, waived }` in the input order. `linesOf(file)` returns the file's lines or `null`. A survivor is waived when its `survivorWaiver` key equals a `Waiver`'s key and its occurrence number is in that `Waiver`'s `occurrences`.
  - It exports `waiversLine(persisted, matched, added)`: `Mutation waivers: <persisted> persisted, <matched> matched this run, <added> new`.
  - `mutation-contract.mjs` exports `WAIVER_FILE = '.workflow/mutation-waivers.json'`, `readWaivers(root)` returning `{ waivers }` (`[]` when the file is missing) or `{ breach: <detail> }` (a file that cannot be read or parsed is `not one JSON object`), and `sourceLines(root)`, which returns a caching `linesOf`: the file read as UTF-8 and split on `/\r?\n/`, or `null` when it cannot be read.
  - `runGate` reads the `Waiver File` after the add-on resolves and before it starts the gate script. A breach is a `Stop` 1 with the two lines of R157-01. Skipped and `none` Gate lines never read it.
  - After every contract check, exit 2 splits the survivors. With none waived, stdout is the gate's line as today. With some waived and some open, line 1 is `Mutation result: ` and the result with `survivors` replaced by the open ones, and line 2 is `Waived: <w>`; the exit code stays 2. With all waived, the run prints the exit 0 lines from the gate's own counts and exits 0.
  - Every exit 0 that ran the gate script ends with `waiversLine(<t>, <w>, 0)` when the `Waiver File` holds `<t>` >= 1 `Waiver`s.
  - `mutation-round-core.mjs` exports `MALFORMED_PREFIX = 'Mutation stopped: Waiver File is malformed - '`, and `isBreach` is also true for a line with that prefix, so a fix round never retries it.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `mutation-round.mjs`, or `gate-core.mjs`; import any other file from the four scripts named in this card's Files or Do not; write the `Waiver File`; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R157-0[123]|R158-0[12]|R159-0[12]|Q-clean-mutation-pass-waivers" ".github/tools/workflow-core/tests/acceptance/p33-s02.test.mjs"` exits 0 and `node --test --test-reporter=tap tests/unit/mutation-result-core.test.mjs tests/unit/mutation-round-core.test.mjs` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 8 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - One claim covers every survivor with its key, and counts once

- **Kind:** build
- **Goal:** In a fix round, a claim on one survivor covers all survivors with the same `Waiver` key, an equivalent counts once however many rounds confirm it, and a Card shows waived survivors only as a count.
- **Depends on:** S02
- **Tier:** senior - changes how rounds account for survivors across four exits of one 730-line script
- **Scenarios:**
  - R158-03: Given 3 survivors of which 1 matches a `Waiver`, when `open` writes Card S03, then the Card holds `- **Waived:** 1`, its `Targets` has 2 lines, and the waived survivor's `id`, `<file>:<line>`, and `reason` are nowhere in the phase file; and given no match, the Card has no line starting `- **Waived:**`.
  - R159-03: Given `src/paths.mjs` with `  return s.replace(/\\/g, '/');` on lines 2 and 5, both surviving the same `Regex` mutant with the same `diff`, when `check` runs with one `--claim` on the line 2 survivor and the rerun returns both, then it exits 4 with `Review: S03`; after `verdict ... approve --confirmed` on that one `id`, the Brief holds exactly 1 `Equivalent:` line and `Mutation fixes: 1 rounds, 0 survivors killed, 1 equivalents`.
  - R159-04: Given the two survivors of R159-03 and a third with the same line text but another `diff`, when `check` runs with the claim on line 2 only, then it exits 3 and S03's `Outcome` is `round 1 failed - survivors remain: <the third id>` (failure).
  - R129-14: Given 2 claimed equivalents confirmed in round 1 whose verdict is `reject`, and the same 2 returned by round 2's rerun, claimed, and confirmed again with new reasons, when round 2's `verdict ... approve` runs, then it exits 0, asks no question (4 confirmations, 2 equivalents, cap 3), and prints exactly 2 `Equivalent:` lines, each with its round 2 reason.
  - R157-04: Given a gate result whose `unitSuites` are `test/unit/**/*.test.mjs` and `.workflow/*.json`, when the fix Card's diff creates `.workflow/mutation-waivers.json` and `check` runs, then the round fails with S03's `Outcome` `round 1 failed - changed .workflow/mutation-waivers.json outside unitSuites`, and the file is gone (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p33-s03.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`; edit `.github/skills/pull-work/scripts/mutation-result-core.mjs`; edit `tests/unit/mutation-result-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round.mjs:562 - check writes Claims after Confirmed equivalents`; `.github/skills/pull-work/scripts/mutation-round.mjs:215 - buildCard's optional labels`
- **Decisions:**
  - `open` and `check` read `<w>` from `mutation-run.mjs` stdout: the `Waived: <w>` line on exit 2, the `matched` number of the `Mutation waivers:` line on exit 0, else 0.
  - `buildCard` takes `waived` (default 0) and, right after `Targets` and `No coverage`, writes `- **Waived:** <w>` when `<w>` >= 1. `check` writes `- **Rerun waived:** <w>` right after `Rerun survivors` and `Rerun no coverage` when `<w>` >= 1. The last gate run's count is the `Rerun waived` of the last Card of this run with `Rerun survivors` (0 without the label), else the first Card's `Waived` (0 without it); `failRound` gives it to the next Card.
  - `check` writes `- **Waiver drafts:**` right after `Claims`, one sub-bullet per distinct key of its accepted claims, when the claimed `id` is in the rerun and `survivorWaiver` is not `null`: `  - <claimed id span> - <draft span> - <n> survivors: <id spans joined with ", ">`. The draft is the `survivorWaiver` object as one-line JSON in `codeSpan`, with U+2028 and U+2029 escaped as `\u2028` and `\u2029`. `occurrences` is the ascending union over every survivor of that rerun with the key, no-coverage ones included, and `<n>` counts them all; the `id` list holds only those whose `status` is not `no-coverage`.
  - In `check`, a survivor is accounted for when its `id` is under `Claims` or `Confirmed equivalents` of a Card of this run, as today, or `splitWaived` with every draft of this run's Cards waives it. `Rerun survivors` still lists every target survivor's `id`; `Rerun no coverage`, the `Outcome` text, and the pass decision use only unaccounted survivors.
  - `failRound` drops from the next Card's targets each confirmed `id` and every `id` in the list of a draft that contains a confirmed `id`.
  - `mutation-result-core.mjs` exports `groupEquivalents(confirmed, drafts)`. `confirmed` is `[id, reason]` pairs in Card order; `drafts` is `{ ids, waiver, survivors }` in Card order. It returns one `{ id, reason, waiver, survivors }` per equivalent: confirmations whose `id` is in drafts with the same key are one equivalent, with the first `id`, the last `reason`, the union of `occurrences`, and the largest `survivors`; a confirmed `id` in no draft is its own equivalent by `id`, with `waiver: null` and `survivors: 1`.
  - `verdict`, `cap`, and `passRound` count and print these groups. `survivors killed` is the first Card's targets plus its no-coverage count, minus the sum of the groups' `survivors`.
  - `check` treats `.workflow/mutation-waivers.json` (`WAIVER_FILE`) as a changed path outside `unitSuites`, whatever the Card's `Files` say, as it does `mutation.workflow.json`. The Card's `Do not` line is unchanged.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `mutation-run.mjs`, `mutation-contract.mjs`, or `gate-core.mjs`; write the `Waiver File`; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R158-03|R159-0[34]|R129-14|R157-04" ".github/tools/workflow-core/tests/acceptance/p33-s03.test.mjs"` exits 0 and `node --test --test-reporter=tap tests/unit/mutation-result-core.test.mjs` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 5 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - Confirmed equivalents are written to the `Waiver File`

- **Kind:** build
- **Goal:** The end of the mutation step merges this run's confirmed equivalents into `.workflow/mutation-waivers.json`, pruned and sorted, and prints the counts.
- **Depends on:** S03
- **Tier:** senior - persisted format with merge, prune, and three write or no-write outcomes
- **Scenarios:**
  - R158-04: Given 2 claimed survivors confirmed within the cap and no `Waiver File`, when `verdict ... approve` exits 0, then the file holds exactly those 2 `Waiver`s with the 7 keys in the order `file`, `mutator`, `source`, `diff`, `occurrences`, `reason`, `approvedBy`, `approvedBy` `mutation-reviewer`, each `source` equal to its source line with its leading spaces, as 2-space-indented JSON ending in one line feed and sorted by `file`, `mutator`, `source`, `diff`; stdout holds `Mutation waivers: 2 persisted, 0 matched this run, 2 new` right after the `Mutation log:` line.
  - R158-05: Given 4 confirmed equivalents and the default cap, when `verdict ... approve` exits 6, then no `Waiver File` exists; when `cap ... approve` then exits 0, then the file holds 4 `Waiver`s with `approvedBy` `developer`.
  - R158-06: Given a committed `Waiver File` and 4 confirmed equivalents, when `cap ... decline` exits 5, then the file is byte-identical and stdout holds `Mutation waivers: 1 persisted, 0 matched this run, 0 new` before its last line `Continue: run /work-planner demo in a fresh Conversation.` (failure).
  - R158-07: Given 1 equivalent confirmed in round 1 with verdict `reject`, when rounds 2 and 3 fail and the step exits 5, then the `Waiver File` holds that 1 `Waiver`, the unit suites equal HEAD, and `git status --porcelain` lists only the `Waiver File`, the phase file, and `plan.md`; and given a rerun in round 2 that breaks the Mutation Contract instead, the step exits 1 and no `Waiver File` exists (failure).
  - R159-05: Given a `Waiver` with `"occurrences": [1, 2]`, `approvedBy` `mutation-reviewer`, and reason `old`, and a third copy of its line whose survivor is claimed and confirmed with reason `new`, when `verdict ... approve` exits 0, then the file holds 1 `Waiver` with `"occurrences": [1, 2, 3]` and reason `new`, and stdout holds `Mutation waivers: 1 persisted, 2 matched this run, 1 new`.
  - R159-06: Given `Waiver`s for a deleted file `src/old.mjs`, for a line of `src/paths.mjs` that no longer exists, and with `"occurrences": [1, 2]` for a line now present once, when another equivalent is confirmed and the step exits 0, then the first two are gone, the third has `"occurrences": [1]`, and the new one is there; a first gate run that exits 0 leaves the same file byte-identical.
  - R160-04: Given `"waiverCap": 5`, 6 `Waiver`s matching 6 survivors, and 4 newly confirmed equivalents, when `verdict ... approve` runs, then it exits 0, asks no question, and stdout holds `Mutation waivers: 10 persisted, 6 matched this run, 4 new` and exactly 4 `Equivalent:` lines.
  - Q-zero-repeated-equivalent-approvals: Given 2 equivalents confirmed by the Developer at cap 0 and the step's changes committed, when `open` runs again and the gate returns the same 2 survivors, then it exits 0 with no `Dispatch:`, `Review:`, `Question:`, or `Equivalent:` line, its last line is `Mutation waivers: 2 persisted, 2 matched this run, 0 new`, and `git status --porcelain` is empty.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p33-s04.test.mjs`
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`; edit `.github/skills/pull-work/scripts/mutation-contract.mjs`; edit `.github/skills/pull-work/scripts/mutation-result-core.mjs`; edit `tests/unit/mutation-result-core.test.mjs`
- **Patterns:** `.github/skills/pull-work/scripts/mutation-round.mjs:616 - passRound builds the Brief lines`; `.github/skills/pull-work/scripts/mutation-round.mjs:439 - the exhaustion branch of failRound`
- **Decisions:**
  - `mutation-result-core.mjs` exports `mergeWaivers(existing, added, linesOf)`: a same-key `Waiver` takes the union of `occurrences`, ascending, and the added `reason` and `approvedBy`; then each `Waiver` loses the occurrence numbers greater than the count of lines equal to its `source` in `linesOf(file)`, and one with no occurrence left or a `null` file is dropped; the result is sorted by `file`, `mutator`, `source`, `diff` in code-unit order.
  - It exports `waiverFileText(waivers)`: `JSON.stringify({ waivers }, null, 2)` plus LF, with the 7 keys of each `Waiver` in the order of R158-04.
  - `mutation-contract.mjs` exports `writeWaivers(root, waivers)`, which creates `.workflow/` when missing and writes `waiverFileText`.
  - `mutation-round.mjs` writes the file in exactly three places: `passRound` after `verdict` (`mutation-reviewer`), `passRound` after `cap approve` (`developer`), and the exhaustion branch of `failRound` (`mutation-reviewer`) when the equivalent count is at most the cap, after `revertAll`. It writes only when at least one equivalent has a non-`null` `waiver`; `<n>` new is the number of those.
  - `passRound` prints `waiversLine(<t>, <w>, <n>)` right after the `Mutation log:` line, or after the summary when there is no log, and exhaustion prints it right before its `Continue:` line; both only when `<t>` >= 1, where `<t>` is read after the write and `<w>` is the last gate run's count.
  - `verdict` collapses each run of whitespace that holds LF or CR in a `--confirmed` reason to one space and trims the reason; an empty reason exits 2 with `no reason for <id>` on stderr and changes nothing.
  - An equivalent with `waiver: null` (its source line is blank or cannot be read) is confirmed for this run only; `verdict` and `cap` print `not persisted: <id> has no source line` on stderr for it.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `mutation-run.mjs`, or `gate-core.mjs`; write the `Waiver File` on an exit 1, 3, 4, or 6; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R158-0[4567]|R159-0[56]|R160-04|Q-zero-repeated-equivalent-approvals" ".github/tools/workflow-core/tests/acceptance/p33-s04.test.mjs"` exits 0 and `node --test --test-reporter=tap tests/unit/mutation-result-core.test.mjs` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 8 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - The guard hook denies every edit of the `Waiver File`

- **Kind:** build
- **Goal:** No agent edit tool can create, change, or replace `.workflow/mutation-waivers.json`, whatever the plan's `Next` line says.
- **Depends on:** none
- **Tier:** junior - one check in an existing hook, fully pinned
- **Scenarios:**
  - R157-05: Given a repo with no plan, then one with `Next: phase review P01`, `fixture repair S02`, `P01 S01`, and `gate P01` in turn, when the hook receives an `edit` with `toolArgs.path` `.workflow/mutation-waivers.json` (Copilot shape), and a `Write` with `tool_input.file_path` the absolute path (Claude Code shape), then each answer has `permissionDecision` and `hookSpecificOutput.permissionDecision` `deny` and a reason containing `.workflow/mutation-waivers.json`, both when the file exists and when it does not (failure).
  - R157-06: Given the same repo, when the hook receives an `apply_patch` whose `input` holds `*** Update File: src/a.mjs` and then `*** Move to: .workflow/mutation-waivers.json`, then it denies; an `edit` of `.workflow/mutation-waivers.json.bak`, of `docs/mutation-waivers.json`, and a `Read` of the `Waiver File` are each allowed (`{}`).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p33-s05.test.mjs`
- **Files:** edit `.github/hooks/scripts/guard-locked-tests.mjs`
- **Patterns:** `.github/hooks/scripts/guard-locked-tests.mjs:147 - the deny output shape`; `.github/tools/workflow-core/tests/acceptance/p31-s20.test.mjs:20 - how a test spawns the hook`
- **Decisions:**
  - In the main loop, right after `rel` is checked to be inside the repository and before `locksFor(root)`, the hook denies when `rel.toLowerCase()` equals `.workflow/mutation-waivers.json`.
  - The reason is `.workflow/mutation-waivers.json is the Waiver File; only the Gate's mutation step (mutation-round.mjs) writes it. Stop and report instead of editing it.`
  - The stdout JSON and exit 0 of the existing `deny` move to a helper that takes the reason; both denials use it and the existing reason text stays the same.
  - The `input` scan also reads `*** Move to: <path>` lines as target paths.
  - The hook keeps importing only Node built-ins, so the path is written in the hook.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, `.github/hooks/locked-tests.json`, or `.claude/settings.json`; change which shell commands the hook allows; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R157-0[56]" ".github/tools/workflow-core/tests/acceptance/p33-s05.test.mjs"` exits 0 and `node --test --test-reporter=tap "tests/home-repo-workflow/p03-*.test.mjs" "tests/home-repo-workflow/p04-s01.test.mjs"` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 2 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - Skills and formats name the `Waiver File`

- **Kind:** build
- **Goal:** `/pull-work` stages the `Waiver File` in the commits that end the mutation step and prints its counts, and the Card format documents the new labels.
- **Depends on:** S04
- **Tier:** junior - pinned text edits in three files
- **Scenarios:**
  - R128-20: Given the real `pull-work` `SKILL.md`, when its `## Commits` table and `## Mutation Fix Rounds` section are read, then the rows holding `test(<slug>): kill PNN mutation survivors` and `docs(<slug>): block SNN mutation fixes`, and the bullets starting `- Exit 0:` and `- Exit 5:`, each hold `.workflow/mutation-waivers.json`.
  - R127-19: Given the real skill files, when they are read, then the `At every Gate stop` line of `pull-work` `SKILL.md` holds `Mutation waivers:`; `PHASE-FORMAT.md` `## Mutation Fix Card` has bullets starting ``- `Waived`:``, ``- `Waiver drafts`:``, and ``- `Rerun waived`:`` and holds `waiverCap`; and `work-planner` `SKILL.md` `## Slicing` holds `.workflow/mutation-waivers.json`, and its step 2a line holds `waiverCap`.
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p33-s06.test.mjs`
- **Files:** edit `.github/skills/pull-work/SKILL.md`; edit `.github/skills/work-planner/SKILL.md`; edit `.github/skills/work-planner/references/PHASE-FORMAT.md`
- **Patterns:** `.github/skills/pull-work/SKILL.md:48 - the mutation commit rows`; `.github/skills/work-planner/references/PHASE-FORMAT.md:54 - an optional label's bullet`
- **Decisions:**
  - `pull-work` `SKILL.md`: the two commit rows add `.workflow/mutation-waivers.json` `when the script wrote it` to their paths; `- Exit 0:` and `- Exit 5:` add the same file with the same condition to what they commit; the `At every Gate stop` line adds that `Mutation waivers:` holds the `Waiver File` counts; Gate step 4 adds that the `Mutation stopped: Waiver File is malformed` stop ends with the printed `Continue:` line and that `/pull-work` never edits the file.
  - `PHASE-FORMAT.md`: after `No coverage`, ``- `Waived`: optional; the count of survivors a persisted `Waiver` removed, never their details``; after `Claims`, ``- `Waiver drafts`: optional; one line per claimed `Waiver` key with the JSON that `mutation-round.mjs` persists if the claim is confirmed, and the survivors it covers``; after `Rerun no coverage`, ``- `Rerun waived`: optional; the rerun's `Waived` count``. The caps line becomes `Caps per Gate run: at most 3 fix rounds, and at most `waiverCap` (Mutation Config, default 3) newly confirmed equivalents without a Developer question.`
  - `work-planner` `SKILL.md`: `## Slicing` gains the bullet `- Waiver File: no Card lists `.workflow/mutation-waivers.json` in `Files`; only the Gate's mutation step writes it.`; step 2a says that `--record-none` keeps a valid `waiverCap`.
  - Every existing sentence, command, and label in these files stays.
- **Do not:** edit `.github/tools/workflow-core/tests/**`, an agent file, or a script; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R128-20|R127-19" ".github/tools/workflow-core/tests/acceptance/p33-s06.test.mjs"` exits 0 and `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0; 2 target tests
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - `card-check.mjs` reverts a Card's change to the `Waiver File`

- **Kind:** verify
- **Goal:** A `junior` or `senior` Card whose diff changes the `Waiver File` through a shell command fails its check and loses the change.
- **Depends on:** none
- **Tier:** junior - existing behavior, checked only
- **Scenarios:**
  - R157-07: Given a committed `Waiver File` and an in-progress Card S01 with `Files` `edit src/a.mjs`, when both files are changed on disk and `card-check.mjs demo S01` runs, then it exits 1 and names `.workflow/mutation-waivers.json` as outside `Files`; with `--revert` the `Waiver File` is byte-identical to HEAD (failure).
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p33-s07.test.mjs`
- **Files:** none
- **Patterns:** `.github/skills/pull-work/scripts/card-check.mjs:194 - only the plan's folder is ignored`
- **Decisions:** `card-check.mjs` ignores only `.workflow/plans/<slug>/` and other running Cards' `Files`, so the `Waiver File` needs no new code there.
- **Do not:** edit any product file
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="R157-07" ".github/tools/workflow-core/tests/acceptance/p33-s07.test.mjs"` exits 0; 1 target test
- **Stop and report if:** the test fails on the current code

## S08 - Kill P33 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `91fbb24d12bd0d63a45a2005bcaf57adee297212`
- **Targets:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:21:Regex` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:21` Regex -> `/[A-Za-z]:/`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:29:MethodExpression` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:29` MethodExpression -> `value.some(n => Number.isInteger(n) && n >= 1)`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:36:ConditionalExpression` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:36` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:EqualityOperator#5` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81` EqualityOperator -> `line >= lines.length`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:101:ConditionalExpression#2` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:101` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:101:EqualityOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:101` EqualityOperator -> `a <= b`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:101:EqualityOperator#2` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:101` EqualityOperator -> `a >= b`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:101:ConditionalExpression#3` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:101` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:OptionalChaining` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108` OptionalChaining -> `byKey.get(key).occurrences`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187` EqualityOperator -> `j + 1 <= sorted.length`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187` ArithmeticOperator -> `j - 1`
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3` - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30` Regex -> `/^[-*] (.*)/s`
- **No coverage:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs` - 1 no-coverage mutants on lines 108
- **Critique:** none
- **Confirmed equivalents:** none
- **Claims:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - with `line < 1` removed, an integer line below 1 reads `lines[line - 1]` as undefined, so `waiverBreach` rejects the `source` and the result is still null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - with `line > lines.length` removed, a line past the end reads `source` as undefined, so `waiverBreach` rejects it and the result is still null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator` - the one extra iteration reads `sorted[sorted.length]`, which is undefined and never equals `sorted[j] + 1`.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression` - with the bound always true, the adjacency check still fails on the undefined element past the end, so the loop stops at the same `j`.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator` - `j - 1 < sorted.length` is always true here, and the adjacency check stops the loop at the same `j`.
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3` - with the `s` flag the greedy `(.*)` always runs to the end of the string, so removing `$` changes neither the match nor the capture.
- **Files:** edit `tests/unit/mutation-result-core.test.mjs`; edit `tests/unit/mutation-round-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/mutation-result-core.test.mjs tests/unit/mutation-round-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator`, `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3`
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 484 killed, 7 survived, 0 no coverage, score 98.6%
- **Rerun log:** `reports/mutation/stryker.log`
- **Outcome:** round 1 failed - survivors remain: .github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2

## S09 - Kill P33 mutation survivors, round 2

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 2 of 3
- **Round base:** `fac52c109b8ccbfcd1c858bc3bad62776910be9d`
- **Targets:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108` ArrayDeclaration -> `["Stryker was here"]`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187` EqualityOperator -> `j + 1 <= sorted.length`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187` ArithmeticOperator -> `j - 1`
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3` - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30` Regex -> `/^[-*] (.*)/s`
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - the mutant replaces only `line < 1`; an integer line below 1 gives an undefined `source`, which `waiverBreach` rejects, so both return null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - the mutant replaces only `line > lines.length`; a line past the end gives an undefined `source`, so both return null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2` - the injected string is always dropped by `n <= copies` and the numbers stay correctly sorted; `groupEquivalents` passes sorted occurrences, and probes with unsorted arrays found no difference.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator` - the extra iteration compares the undefined `sorted[sorted.length]` with a number (or NaN), which is never equal.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression` - the mutant replaces only the bound test; the adjacency test still fails past the end, so the loop stops at the same `j`.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator` - `j - 1 < sorted.length` is always true inside the outer loop, leaving the same adjacency stop as above.
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3` - with the `s` flag and no `m` flag, the greedy `(.*)` always reaches the end of the string, so removing `$` changes neither match nor capture.
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - with `line < 1` removed, an integer line below 1 reads `lines[line - 1]` as undefined, so `waiverBreach` rejects the `source` and the result is still null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - with `line > lines.length` removed, a line past the end reads `source` as undefined, so `waiverBreach` rejects it and the result is still null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2` - the injected string is always removed by the later `n <= copies` filter in `mergeWaivers` (a string compares false with a number), and it does not change the order of the remaining numbers.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator` - the one extra iteration reads `sorted[sorted.length]`, which is undefined and never equals `sorted[j] + 1`.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression` - with the bound always true, the adjacency check still fails on the undefined element past the end, so the loop stops at the same `j`.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator` - `j - 1 < sorted.length` is always true here, and the adjacency check stops the loop at the same `j`.
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3` - with the `s` flag the greedy `(.*)` always runs to the end of the string, so removing `$` changes neither the match nor the capture.
- **Files:** edit `tests/unit/mutation-result-core.test.mjs`; edit `tests/unit/mutation-round-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/mutation-result-core.test.mjs tests/unit/mutation-round-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator`, `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3`
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 484 killed, 7 survived, 0 no coverage, score 98.6%
- **Rerun log:** `reports/mutation/stryker.log`

## S10 - Review round 1 fix: malformed Waiver File stop at persist time

- **Kind:** fix
- **Goal:** A `Waiver File` found malformed when the mutation step is about to write it stops like the Gate's own check, with the round's changes reverted.
- **Depends on:** S11
- **Tier:** junior - one stop path in one script
- **Restores:** review - The malformed `Waiver File` stop in `persistWaivers` prints `Mutation stopped: Waiver File <detail>`. It lacks the `MALFORMED_PREFIX` text and the R157 repair `Continue:` line, and it exits 1 without reverting the round's changes.
- **Pre-fix:** 0827297
- **Files:** edit `.github/skills/pull-work/scripts/mutation-round.mjs`
- **Patterns:** none
- **Decisions:** on `read.breach`, run `revertAll()` first, as `check`'s breach path does. Then throw `Stop(1)` with `${MALFORMED_PREFIX}${read.breach}` (import it from `mutation-round-core.mjs`) followed by `Continue: repair ${WAIVER_FILE} by hand or restore it from git, then rerun /pull-work ${slug}.`, passing `ctx.slug` into `persistWaivers`.
- **Do not:** edit `.github/tools/workflow-core/tests/**`; commit
- **Done when:** `node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" ".github/tools/workflow-core/tests/**/*.test.mjs"` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S11 - Regression cases for S10

- **Kind:** test-fix
- **Scope:** regression
- **Adds:** R157-08
- **Verdict:** approve
- **Acceptance tests:** `.github/tools/workflow-core/tests/acceptance/p33-s03.test.mjs`
- **Goal:** The malformed `Waiver File` stop in `persistWaivers` lacks the R157 text and repair line and leaves round changes behind. R157-08 failing input: an open round awaiting review (`Rerun survivors` recorded) with an uncommitted unit-suite edit and `.workflow/mutation-waivers.json` overwritten with `[`, then `node .github/skills/pull-work/scripts/mutation-round.mjs verdict demo P01 approve`. Expected: exit 1, last two lines `Mutation stopped: Waiver File is malformed - not one JSON object` and `Continue: repair .workflow/mutation-waivers.json by hand or restore it from git, then rerun /pull-work demo.`, and `git status --porcelain` empty.

## S12 - Kill P33 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `83279e2f02debf974e1891df7f71038550d14452`
- **Targets:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81` ConditionalExpression -> `false`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108` ArrayDeclaration -> `["Stryker was here"]`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187` ConditionalExpression -> `true`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187` EqualityOperator -> `j + 1 <= sorted.length`
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator` - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187` ArithmeticOperator -> `j - 1`
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3` - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30` Regex -> `/^[-*] (.*)/s`
- **Critique:** none
- **Confirmed equivalents:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - only line < 1 is replaced; an integer line below 1 leaves source undefined, which waiverBreach rejects.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - only line > lines.length is replaced; a line past the end leaves source undefined.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2` - the injected string is dropped by n <= copies and the numbers come out sorted.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression` - only the bound test is replaced; past the end the adjacency test is false.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator` - the one extra iteration reads an undefined element, which never equals sorted[j] + 1.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator` - j - 1 < sorted.length is always true inside the outer loop.
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3` - with s and no m, the greedy (.*) always reaches the end of the string.
- **Verdict:** approve
- **Claims:**
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6` - with line < 1 replaced by false, an integer line below 1 reads an undefined source, which waiverBreach rejects, so the result is still null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7` - with line > lines.length replaced by false, a line past the end reads an undefined source, which waiverBreach rejects, so the result is still null.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2` - the injected string is always dropped by the n <= copies filter, and it leaves the numbers correctly sorted.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression` - with the bound always true, the adjacency test still fails on the undefined element past the end, so the loop stops at the same j.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator` - the one extra iteration reads sorted[sorted.length], which is undefined and never equals sorted[j] + 1.
  - `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator` - j - 1 < sorted.length is always true inside the outer loop, so the adjacency test stops the loop at the same j.
  - `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3` - with the s flag and no m flag, the greedy (.*) always reaches the end of the string, so removing $ changes neither the match nor the capture.
- **Files:** edit `tests/unit/mutation-result-core.test.mjs`; edit `tests/unit/mutation-round-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `.github/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/mutation-result-core.test.mjs tests/unit/mutation-round-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#6`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:81:ConditionalExpression#7`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:108:ArrayDeclaration#2`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ConditionalExpression`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:EqualityOperator`, `.github/skills/pull-work/scripts/mutation-result-core.mjs:187:ArithmeticOperator`, `.github/skills/pull-work/scripts/mutation-round-core.mjs:30:Regex#3`
- **Rerun summary:** Mutation: stryker-node-esm - 2 files, 484 killed, 7 survived, 0 no coverage, score 98.6%
- **Rerun log:** `reports/mutation/stryker.log`
