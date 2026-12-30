# P55 - The `Slow Test List`: filled after every full suite run, printed on demand, kept through a retirement

- **Outcome:** after every full suite run `/pull-work` records each slow acceptance test file in the `Slow Test List` and commits it, `slow-tests.mjs list` prints only the entries asked for, and `/retire-product` rewrites the list with the suites it moves and drops.
- **Covers:** R217 (all but the changes to `moved` and `stays`), R141, R142 (`Slow Test List` Keep row), Q-records-cost-no-context (`Slow Test List`)
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; scripts run from the Project Repo root.
  - A `-core.mjs` file is pure: no argv, environment, file, network, process, stdout, stderr, exit status, or clock. Its unit suite starts no process and touches no file.
  - A locked unit suite lies in `core/tools/workflow-core/tests/unit/` and calls only functions that its Card lists under `Public functions`.
  - The list file is `.workflow/slow-tests.json`. No `SKILL.md`, no file under `core/skills/*/references/`, and no `core/agents/*.agent.md` holds the text `slow-tests.json`: they name the program `slow-tests.mjs`.
  - Two paths that differ only in letter case are the same path when Git's `core.ignorecase` is `true`.
  - A repository without the list, in which no test file is slow, behaves as before, byte for byte.
  - No test of this Phase waits for a slow case: a saved result file gets its `duration_ms` values as text.
  - P55 itself is planned and built under the installed skill, which is older than P54. Its own suite run fills no list. It follows R215 by hand, and it has no `Walking Skeleton`, because the installed skill cuts Cards by behavior.
  - No file under `core/` names a mutation or lint tool, or spells the name of the agent-instructions file (locked `[R22-03]`).
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R217-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R217: that `/pull-work` runs the fill after every full suite run and copies its lines into the Brief is session behavior. S02 checks the skill's markers.
  - Q-records-cost-no-context: that no agent opens the list is agent behavior. S02 checks that no skill, reference, or agent names the file.
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: S01; S02; S03
- **Modules:**
  - Made private: core/skills/retire-product/scripts/blast-radius.mjs: parseArgs, USAGE, resolveOverrides, formatPlan - S03; core/skills/retire-product/scripts/retire-apply.mjs: parseArgs, applyRetirement, resumeRetirement - S03
  - Split: none
  - Wide, not split: none
- **Product Map:** add workflow-core tests/unit/retire-slow-core.test.mjs; add workflow-core tests/unit/slow-fill-core.test.mjs; add workflow-core tests/unit/slow-tests-core.test.mjs
- **Old lint errors:** none
- **Card Check:** 3 Cards checked (S01, S02, S03); 6 faults fixed (S01, S02, S03); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/unit/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace workflow-core P55` R217-01 R217-02 R217-03 R217-04 R217-05 R217-06 R217-07 R217-08 R217-09 R217-10 R217-11 R217-12 R217-13 R217-14 R217-15 R217-16 R217-17 R217-18 Q-records-cost-no-context R141-46 R141-47 R142-31 R142-32 R142-33 R142-34 R142-35 R142-36 R142-37 R217-19 R217-20 R217-21 R217-22
  - lock: `git diff --exit-code <Tests locked> -- core/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - `slow-tests.mjs list` prints the entries asked for

- **Kind:** build
- **Goal:** `slow-tests.mjs list` reads and checks the `Slow Test List` and prints either its counts or only the entries that its options select.
- **Depends on:** none
- **Tier:** senior - pins the file format and the checks that every later Card reads
- **Scenarios:**
  - Base: Plan `calc` with `Oracle` `tests/calc`, Plan `ledger` with `Oracle` `tests/ledger`, and a list with, in path order, `tests/calc/a.test.mjs` (`waiting`, 4.5), `tests/calc/b.test.mjs` (`waiting`, 12), `tests/calc/c.test.mjs` (`stays`, 3.2, reason `connection between two commands`), `tests/calc/d.test.mjs` (`moved`, 7.1, to `tests/calc/unit/d.test.mjs`), and `tests/ledger/a.test.mjs` (`waiting`, 5). `tests/calc/a.test.mjs` and `tests/calc/c.test.mjs` hold the text `src/total.mjs`.
  - R217-01 (acceptance): Given the base, when `list` runs with no option, then stdout is `Slow tests: 3 waiting, 1 moved, 1 stays` and it exits 0.
  - R217-02 (acceptance): Given the base, when `list --product calc --state waiting --top 1` runs, then stdout is exactly `tests/calc/b.test.mjs - waiting - 12.0s`; when `list --for src/total.mjs` runs, then stdout is `tests/calc/a.test.mjs - waiting - 4.5s` and then `tests/calc/c.test.mjs - stays - 3.2s - connection between two commands`; when `list --for src/none.mjs` runs, then stdout is empty and it exits 0.
  - R217-03 (acceptance): Given no list file, when `list` or `list --state waiting` runs, then stdout is `No Slow Test List` and it exits 3 (failure).
  - R217-04 (acceptance): Given a list whose first entry has the state `later`, when `list` runs, then stdout is `Slow Test List not valid - "tests/calc/a.test.mjs" has the state "later"`, it exits 2, and the file is byte-identical (failure).
  - R217-05 (acceptance): Given the base, when `list --top 0`, `list --state later`, `list --state` without a value, `list --product calc --product ledger`, or an unknown verb runs, then stdout is empty, stderr starts with `usage: node slow-tests.mjs`, and it exits 2; when `list --product tax` runs and no Plan `tax` exists, then stderr is `slow-tests: no Plan tax` and it exits 2 (failure).
  - R217-06 (unit): Given one fault per text, when `parseList` reads it, then it returns `{ detail }` with the matching text of `Decisions` for each: no JSON, an array, an unknown top-level key, no `tests` array, and every entry fault (failure).
  - R217-07 (unit): Given two entries with `seconds` 5 whose paths are `tests/calc/a.test.mjs` and `tests/calc/b.test.mjs`, and one with 9, when `selectEntries` runs with `top` 2, then it returns the one with 9 and then `a.test.mjs`; with `product` `ledger`, then `[]`.
  - R217-08 (unit): Given the source `core/x/scripts/total.mjs`, when `namesSource` reads a text that holds `'core/x/scripts/total.mjs'`, `'../../../core/x/scripts/total.mjs'`, `join(ROOT, 'core', 'x', 'scripts', 'total.mjs')`, or `'total.mjs'`, then it returns true for each; when the text holds only `'core/y/scripts/total.mjs'`, `'subtotal.mjs'`, or `'total.mjs.bak'`, then it returns false for each (failure guard).
  - R217-09 (unit): Given entries in any order, when `parseList` reads what `formatList` returns for them, then it returns the same entries sorted by `path`, and the text ends with one line feed; given an `Oracle` `Tests/Calc` and the entry `tests/calc/a.test.mjs`, when `parseList` runs with `ignoreCase` true, then it returns the entries, and with false, then a `detail`; given the entry `tests/calc/support/helper.mjs`, then the `detail` is `"tests/calc/support/helper.mjs" is no acceptance test file inside an Oracle`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p55-s01.test.mjs`, `core/tools/workflow-core/tests/unit/p55-s01.test.mjs`
- **Files:** create `core/skills/work-planner/scripts/slow-tests.mjs`; create `core/skills/work-planner/scripts/slow-tests-core.mjs`; create `tests/unit/slow-tests-core.test.mjs`
- **Patterns:** `core/skills/work-planner/scripts/product-map-core.mjs:62 - parseMap(), one detail for the first fault`; `core/skills/work-planner/scripts/product-map-core.mjs:94 - formatMap(), the sorted file text`; `core/skills/work-planner/scripts/product-map.mjs:57 - readMap(), the map with what it is checked against`; `core/skills/pull-work/scripts/lint-core.mjs:178 - matchesEntry(), a path inside an Oracle entry`; `tests/unit/product-map-core.test.mjs:1 - a unit suite of a pure module`
- **Decisions:**
  - The file is `{ "tests": [...] }`, written with a 2-space indent and one line feed at the end. An entry's keys stand in the order `path`, `state`, `seconds`, `reason`, `to`; the last two only when the entry has them.
  - `parseList(text, { oracles, ignoreCase })` returns `{ entries }` or `{ detail }` for the first fault. `oracles` is `[{ slug, paths }]`, one per Plan. The file faults are `not valid JSON`, `not a JSON object`, `unknown key "<key>"`, and `"tests" is missing or not an array`.
  - An entry fault is `<name> <fault>`, where `<name>` is the path as JSON text, or `entry <n>` counted from 1 when it has no path. The faults, checked in this order per entry: `has no path`; `is not a repo-relative path` (a backslash, an absolute path, a glob, or an empty, `.`, or `..` segment); `is no acceptance test file inside an Oracle`; `is listed twice`; `is not in path order`; `has an unknown key "<key>"`; `has the state "<state>"`; `has no seconds with one decimal` (a number of 0 or more with at most one decimal); `needs a reason`; `has a reason without the state stays`; `needs to`; `has to without the state moved`; `names "<path>", which is no locked unit suite`.
  - `needs a reason` means a `stays` entry whose `reason` is no text or only spaces. `needs to` means a `moved` entry whose `to` is no array or an empty one.
  - `isAcceptanceFile(path, { oracles, ignoreCase })` is true for a path that `isTestFile` takes, that lies inside an `Oracle` entry of any Plan, and that is not inside the folder `unit/` directly inside that entry. A support file of an `Oracle` is therefore no valid entry. A locked unit suite is a path inside such a `unit/` folder. The files need not exist.
  - The order is by code units, not by locale. `selectEntries(entries, { product, state, top, names, oracles, ignoreCase })` filters, then sorts by `seconds` from high to low and then by `path`, then cuts at `top`. `product` keeps the entries inside that Plan's `Oracle`. `names` is a function of a path, or undefined for no filter.
  - `namesSource(text, path)`: join quoted texts that only a comma and white space separate with `/`, and read `\\` as `/`. Take each run of path characters that ends with the file name of `path` as a whole name, without its leading `./`, `../`, and `/`. It names the source when `path` equals it or ends with `/` and it. A file that a test imports is not followed.
  - `entryLine(entry)` returns `<path> - <state> - <seconds with one decimal>s`, with ` - <reason>` for `stays`. `countsLine(entries)` returns `Slow tests: <w> waiting, <m> moved, <s> stays`.
  - `readSlowTests()` returns `{ missing: true }`, `{ detail }`, or `{ entries }`, each with `text` (or null), `oracles`, and `ignoreCase`. The `Oracle` paths come from `oracleEntries` of every `.workflow/plans/<slug>/plan.md`, `ignoreCase` from `ignoresCase`.
  - `--for` can stand several times and selects an entry when its test file names one of the paths; `./` and `\` in a value are read as in a repo-relative path. An entry whose test file cannot be read never matches. Every other option stands at most once. `--top` takes a whole number of 1 or more. No match prints nothing and exits 0.
  - The missing list and the list that is not valid are answered after the check of the options, on stdout.
  - The CLI part runs only when the file is started directly, so that other scripts can import it.
- **Public functions:**
  - core/skills/work-planner/scripts/slow-tests.mjs: readSlowTests() -> { missing } | { detail } | { entries }, each with { text, oracles, ignoreCase } - used by core/skills/retire-product/scripts/blast-radius.mjs
  - core/skills/work-planner/scripts/slow-tests-core.mjs: parseList(text, { oracles, ignoreCase }) -> { entries } | { detail } - used by core/skills/work-planner/scripts/slow-tests.mjs
  - core/skills/work-planner/scripts/slow-tests-core.mjs: formatList(entries) -> string - used by core/skills/work-planner/scripts/slow-tests.mjs
  - core/skills/work-planner/scripts/slow-tests-core.mjs: selectEntries(entries, { product, state, top, names, oracles, ignoreCase }) -> entries - used by core/skills/work-planner/scripts/slow-tests.mjs
  - core/skills/work-planner/scripts/slow-tests-core.mjs: namesSource(text, path) -> boolean - used by core/skills/work-planner/scripts/slow-tests.mjs
  - core/skills/work-planner/scripts/slow-tests-core.mjs: entryLine(entry) -> string - used by core/skills/work-planner/scripts/slow-tests.mjs
  - core/skills/work-planner/scripts/slow-tests-core.mjs: countsLine(entries) -> string - used by core/skills/work-planner/scripts/slow-tests.mjs
  - core/skills/work-planner/scripts/slow-tests-core.mjs: isAcceptanceFile(path, { oracles, ignoreCase }) -> boolean - used by core/skills/work-planner/scripts/slow-fill-core.mjs
- **Do not:** edit `core/tools/workflow-core/tests/**`; write the list; add the verbs `fill` or `commit`; edit a `SKILL.md`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R217-01|R217-02|R217-03|R217-04|R217-05|R217-06|R217-07|R217-08|R217-09)\]" core/tools/workflow-core/tests/acceptance/p55-s01.test.mjs core/tools/workflow-core/tests/unit/p55-s01.test.mjs` and `node --test --test-reporter=tap tests/unit/slow-tests-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 3 files

## S02 - Every full suite run fills the `Slow Test List`

- **Kind:** build
- **Goal:** `slow-tests.mjs fill` puts each slow acceptance test file of the saved full suite run into the list, `slow-tests.mjs commit` commits the list alone, and `/pull-work` runs them.
- **Depends on:** S01
- **Tier:** senior - reads the saved results of the Gate and changes the end steps of every Phase
- **Scenarios:**
  - Base: Plan `calc` with `Oracle` `tests/calc` and P04, and in the Git folder's `workflow-core/gate/calc-P04/` a `state.json` whose `suite` has `ended: true` and a file `own-1.tap`. Each result names its test file on its `started:` line.
  - R217-10 (acceptance): Given no list, `tests/calc/p01-s01.test.mjs` with cases of 3000 and 1500 ms, and `tests/calc/p01-s02.test.mjs` with 9 cases of 2900 ms, when `fill calc P04` runs, then the list holds only `p01-s01.test.mjs` as `waiting` with `4.5`, stdout is `Slow tests: 1 added, 1 waiting`, and it exits 0; when it runs again, then stdout is empty and the list is byte-identical.
  - R217-11 (acceptance): Given `gate-suites.mjs run calc P04` ran on a Node suite of `tests/calc/a.test.mjs` and `tests/calc/unit/b.test.mjs`, and the `duration_ms` values in its saved file are then written as 3400, when `fill calc P04` runs, then the list holds `tests/calc/a.test.mjs` and not `tests/calc/unit/b.test.mjs`.
  - R217-12 (acceptance): Given results without any `duration_ms`, when `fill` runs, then stdout is `Slow tests: not measured - the results hold no times`; given a record without an ended run, then `Slow tests: not measured - no full suite run that ended`; in both cases it exits 0 and no list is written (failure).
  - R217-13 (acceptance): Given a list that is no JSON, when `fill` runs, then stdout is `Slow Test List not valid - not valid JSON`, it exits 2, and the file is byte-identical (failure).
  - R217-14 (acceptance): Given a changed list and another changed file that is staged, when `commit calc` runs, then `HEAD` is a commit `docs(calc): update slow test list` that holds only the list, the other file is still staged, and stdout is `Slow Test List committed`; when it runs again, then stdout is empty, no commit is made, and it exits 0.
  - R217-15 (unit): Given a `waiting` entry with 4.5, a `stays` entry, a `moved` entry, and cases that make each of the three files slow, when `fillList` runs, then only the `moved` entry changes: it is `waiting` with the new time and has no `to`, and `added` is 1; given cases of at most 2999.9 ms, then the entries are equal to those before and `added` is 0.
  - R217-16 (unit): Given a `waiting`, a `stays`, and a `moved` entry whose files do not exist, when `fillList` runs, then only the `moved` one is left; given a slow case with `file` null, then `lost` is its title and no entry is added; given a slow case in `tests/calc/unit/b.test.mjs`, in a file outside every `Oracle`, or whose title is the path of its own file, then no entry is added and `lost` is empty; given an entry `tests/calc/a.test.mjs` and a slow case in `Tests/Calc/A.test.mjs`, when `ignoreCase` is true, then no second entry is added.
  - R217-18 (unit): Given a TAP text with two top-level results, one of them failing with an error text that holds a line `duration_ms: 9000`, one top-level result without a block, and a nested result, when `topTimes` reads it, then it returns the two times and null in the order of the top-level results, and nothing for the nested one.
  - R217-17 (acceptance): Given pull-work's `SKILL.md`, when it is read, then `## Gate` holds one line that starts with `- Slow tests:` and names `slow-tests.mjs fill <slug> <PNN>`, `slow-tests.mjs commit <slug>`, `gate-suites.mjs run`, `gate-suites.mjs rerun`, `Branch Landing`, `completion commit`, `Late Fix`, `small`, and `Brief`; the table of `## Commits` holds a row with `docs(<slug>): update slow test list`; and step 1 of `## Branch Landing` names `- Slow tests:`.
  - Q-records-cost-no-context (acceptance): Given every `SKILL.md`, every file under `core/skills/*/references/`, and every `core/agents/*.agent.md`, when they are read, then none holds `slow-tests.json`, and pull-work's `SKILL.md` names `slow-tests.mjs`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p55-s02.test.mjs`, `core/tools/workflow-core/tests/unit/p55-s02.test.mjs`
- **Files:** create `core/skills/work-planner/scripts/slow-fill-core.mjs`; create `tests/unit/slow-fill-core.test.mjs`; edit `core/skills/work-planner/scripts/slow-tests.mjs`; edit `core/skills/pull-work/scripts/gate-suites.mjs`; edit `core/skills/pull-work/SKILL.md`
- **Patterns:** `core/skills/pull-work/scripts/gate-suites.mjs:564 - fullRunFiles, the saved files of the full run`; `core/skills/pull-work/scripts/gate-suites.mjs:251 - insideRepository(), the repository path of a named file`; `core/skills/pull-work/scripts/gate-suites-core.mjs:411 - readTap(), the results whose order topTimes follows`; `core/skills/pull-work/scripts/phase-record.mjs:30 - recordFolder() and readRecord()`; `core/skills/pull-work/scripts/doc-refresh.mjs:46 - add and commit with git`; `core/skills/pull-work/SKILL.md:144 - the - Full suite once: line of ## Gate`
- **Decisions:**
  - `topTimes(text)` returns one value per result line at column 0, in the order in which `readTap` returns its `top` results: the number when the two lines after the result line are `  ---` and `  duration_ms: <number>`, else null. A carriage return at a line end is ignored. The shell pairs the two lists by position. `readTap` does not change.
  - `gate-suites.mjs` exports `fullRunFiles` and `insideRepository` as they are. `alone-<n>.tap` and `rerun-<n>.tap` are no part of the full run.
  - The cases are the top-level results of the full run, in every part, also those of sibling `Product`s. A case's file is `insideRepository(started)`; without a `started:` line it is `insideRepository(location)` when `isTestFile` takes that path; else null.
  - `fillList(entries, { cases, exists, oracles, ignoreCase })` returns `{ entries, added, lost }`. A case is `{ title, ms, file }`; `exists` is a function of a path. Slow is one case with `ms` of 3000 or more, before any rounding. A file's time is the sum of the `ms` of its cases divided by 1000 and rounded to one decimal. `added` counts the entries that the run set to `waiting`. `lost` holds the titles of slow cases with `file` null.
  - A case whose title, with `/` for `\`, is its file's path or ends with `/` and that path stands for the whole file and is left out.
  - The file is written only when its entries change. The line `Slow tests: <a> added, <w> waiting` is printed only then, with `<w>` the `waiting` entries afterwards. Each `lost` title is printed as `Slow test without a file: <title>`, also when nothing changes.
  - `fill` changes nothing in Git and writes no record. An unreadable Git folder prints `Slow Test List stopped: <reason>` and exits 3.
  - `commit <slug>` compares the list with `HEAD`, adds and commits only the list file, and leaves everything else staged as it is. A failed `git` command prints `Slow Test List stopped: <first line of its error>` and exits 3.
  - The `- Slow tests:` line of `## Gate` says: after every `gate-suites.mjs run` and `gate-suites.mjs rerun` that exits 0 or 1, in both lanes, also at `Branch Landing`, run `slow-tests.mjs fill <slug> <PNN>` and copy its lines into the Brief. The completion commit carries the changed list. When no completion commit follows directly, that is before a `Late Fix` round, before `Triage`, before any stop, and at `Branch Landing`, run `slow-tests.mjs commit <slug>` first. Exit 2 and exit 3 are copied into the Brief and stop nothing.
  - The commit row stands directly above the row `Tracked Doc refresh` and says that `slow-tests.mjs commit` makes it. In step 1 of `## Branch Landing` one sentence after the `gate-suites.mjs run` command says that `- Slow tests:` of `## Gate` follows each run. The script paths are written as `.github/skills/work-planner/scripts/slow-tests.mjs`.
- **Public functions:**
  - core/skills/pull-work/scripts/gate-suites.mjs: fullRunFiles(folder) -> { name, text, pass }[] - used by core/skills/work-planner/scripts/slow-tests.mjs
  - core/skills/pull-work/scripts/gate-suites.mjs: insideRepository(location) -> string | null - used by core/skills/work-planner/scripts/slow-tests.mjs
  - core/skills/work-planner/scripts/slow-fill-core.mjs: topTimes(text) -> (number | null)[] - used by core/skills/work-planner/scripts/slow-tests.mjs
  - core/skills/work-planner/scripts/slow-fill-core.mjs: fillList(entries, { cases, exists, oracles, ignoreCase }) -> { entries, added, lost } - used by core/skills/work-planner/scripts/slow-tests.mjs
- **Do not:** edit `core/tools/workflow-core/tests/**`; let `gate-suites.mjs` write into the working tree; change `gate-suites-core.mjs`, `gate-reporter.mjs`, or the format of `state.json`; add a test that waits 3 seconds; change another line of `## Gate`
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R217-10|R217-11|R217-12|R217-13|R217-14|R217-15|R217-16|R217-18|R217-17|Q-records-cost-no-context)\]" core/tools/workflow-core/tests/acceptance/p55-s02.test.mjs core/tools/workflow-core/tests/unit/p55-s02.test.mjs` and `node --test --test-reporter=tap tests/unit/slow-fill-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 4 files

## S03 - `/retire-product` rewrites the `Slow Test List`

- **Kind:** build
- **Goal:** the blast-radius plan shows one Keep row for a `Slow Test List` that names an outgoing file, and an approved retirement rewrites the paths of moved suites and removes the entries of the others.
- **Depends on:** S01
- **Tier:** senior - changes where a retirement moves a locked unit suite, in a script that rewrites the repository
- **Scenarios:**
  - Base: Products `calc` (`Oracle` `tests/calc`) and `ledger` (`Oracle` `tests/ledger`), and a list with the `waiting` entries `tests/calc/a.test.mjs`, `tests/ledger/a.test.mjs`, and `tests/ledger/b.test.mjs`. `ledger` is the outgoing `Product`.
  - R141-46 (acceptance): Given the base, when the plan of `ledger into calc` is printed, then `Keep:` holds exactly one row that names the list, `- .workflow/slow-tests.json: 2 entries`, directly after the `Product Map` row when there is one, and `Leftover references:` holds no row for the list; given a list with only the `calc` entry, then no row names it; given `core.ignorecase` is `true` and the list spells `Tests/Ledger/b.test.mjs`, then the row still says `2 entries`.
  - R141-47 (acceptance): Given a list that is no JSON, when the plan of `ledger` is printed, then stdout is `Slow Test List not valid - not valid JSON`, it exits 3, and no branch exists (failure).
  - R142-31 (acceptance): Given the base and an approved fold in which `tests/ledger/a.test.mjs` moves to `calc` and `tests/ledger/b.test.mjs` is changed to `-> drop`, when the retirement is applied, then the retire commit holds a list with `tests/calc/a.test.mjs` and the new path of `a.test.mjs` with its state and `seconds` unchanged, sorted by path, and no entry of `b.test.mjs`; and `slow-tests.mjs list` then prints `Slow tests: 2 waiting, 0 moved, 0 stays`.
  - R142-32 (unit): Given a `moved` entry `tests/ledger/c.test.mjs` with `to` `tests/ledger/unit/c.test.mjs`, when `retiredEntries` runs with a new path for both, then both are rewritten; when `newPathOf` returns null for one of the two paths, then the entry is removed; entries of other `Product`s are returned unchanged.
  - R142-34 (acceptance): Given `ledger` also has the tracked suites `tests/ledger/c.test.mjs` and `tests/ledger/unit/c.test.mjs` with one case each, and a `moved` entry of the first with `to` the second, when an approved fold into `calc` moves both, then the second is at `tests/calc/unit/ledger-c.test.mjs`, the entry names both new paths, and `slow-tests.mjs list` exits 0.
  - R142-33 (unit): Given entries of which two name an outgoing path and one other names an outgoing path only in `to`, when `slowRow` runs, then it returns `{ count: 3 }`; given none, then null.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p55-s03.test.mjs`, `core/tools/workflow-core/tests/unit/p55-s03.test.mjs`
- **Files:** create `core/skills/retire-product/scripts/retire-slow-core.mjs`; create `tests/unit/retire-slow-core.test.mjs`; edit `core/skills/retire-product/scripts/blast-radius.mjs`; edit `core/skills/retire-product/scripts/retire-apply.mjs`
- **Patterns:** `core/skills/retire-product/scripts/retire-map-core.mjs:7 - mapRow(), the pure row of a record`; `core/skills/retire-product/scripts/blast-radius.mjs:450 - productMapOf(), the row and the stop of a file that is not valid`; `core/skills/retire-product/scripts/blast-radius.mjs:659 - productMapRow(), the printed row`; `core/skills/retire-product/scripts/retire-apply.mjs:552 - rewriteProductMap(), the rewrite from what was read before the retirement`; `tests/unit/retire-map-core.test.mjs:1 - the unit suite of the same kind of module`
- **Decisions:**
  - The plan object gets `slowTests`: null, or `{ path, count }`. No list, or a list without an outgoing file, gives null and no row.
  - A path is outgoing when it lies inside an outgoing `Oracle` path and inside no `Oracle` of another `Product`.
  - `slowRow({ entries, isOutgoing })` returns `{ count }`, the number of entries whose `path` or a `to` path is outgoing, or null for 0.
  - `retiredEntries(entries, { isOutgoing, newPathOf })` returns the entries after the retirement. An outgoing path becomes `newPathOf(path)`. An entry is removed when that is null. An outgoing `to` path becomes its new path too, or leaves `to` when that is null. An entry whose `to` is then empty is removed.
  - `newPathOf` gives the `destPath` of a suite in a Move row, and null for a dropped file, a kept file that no other `Product` locks, and a file that is gone.
  - A moved suite that lies in the folder `unit/` directly inside an outgoing `Oracle` entry goes to `<entry>/unit/<slug>-<file name>`, where `<entry>` is the first `Oracle` entry of its target. It stays a locked unit suite, so the `to` that names it stays valid. Every other suite and support file keeps the path that `computeSuiteDest` gives today.
  - `retire-apply.mjs` reads the list before the retirement begins, as it does the `Product Map`, and writes it after `rewriteProductMap` with `formatList`, in the one retire commit. A failure is the step `slow-tests`. An empty list stays a file with `"tests": []`.
  - The row is `- .workflow/slow-tests.json: <n> entries`, also for 1. The answer `.workflow/slow-tests.json -> keep` changes nothing, as for the `Product Map`; `-> drop` and `-> move` stay refused as usage errors.
  - Made private, because no other file uses them: `parseArgs`, `USAGE`, `resolveOverrides`, and `formatPlan` of `blast-radius.mjs`, where the first two leave its `export { ... } from` line, and `parseArgs`, `applyRetirement`, and `resumeRetirement` of `retire-apply.mjs`. Only the word `export` or the name in that line goes.
  - Path comparisons fold letter case when Git's `core.ignorecase` is `true`.
- **Public functions:**
  - core/skills/retire-product/scripts/retire-slow-core.mjs: slowRow({ entries, isOutgoing }) -> { count } | null - used by core/skills/retire-product/scripts/blast-radius.mjs
  - core/skills/retire-product/scripts/retire-slow-core.mjs: retiredEntries(entries, { isOutgoing, newPathOf }) -> entries - used by core/skills/retire-product/scripts/retire-apply.mjs
- **Do not:** edit `core/tools/workflow-core/tests/**`; edit `slow-tests.mjs` or `slow-tests-core.mjs`; edit `retire-product`'s `SKILL.md`; change the new path of a suite outside a `unit/` folder
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R141-46|R141-47|R142-31|R142-32|R142-34|R142-33)\]" core/tools/workflow-core/tests/acceptance/p55-s03.test.mjs core/tools/workflow-core/tests/unit/p55-s03.test.mjs` and `node --test --test-reporter=tap tests/unit/retire-slow-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 4 files

## S04 - Regression cases for S05

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R142-35, R142-36, R142-37
- **Restores:** R142-35, R142-36, R142-37
- **Repair retry:** core/tools/workflow-core/tests/acceptance/p55-s04.test.mjs:139 new case tag Q-ledger-fast is not in Adds
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p55-s04.test.mjs`
- **Goal:** a fold keeps every locked unit suite in the `unit/` folder of the target, so that the list stays valid (R142, R217). The finding: a locked unit suite whose text holds no `R<n>-<nn>` ID (for example only a `[Q-...]` ID) is moved out of `unit/` by a fold, so the `to` that names it breaks R217 and the committed list is not valid. The base of each case is the fixture of `[R142-34]` in `core/tools/workflow-core/tests/acceptance/p55-s03.test.mjs`: Products `calc` and `ledger`, the tracked suites `tests/ledger/c.test.mjs` and `tests/ledger/unit/c.test.mjs`, and a `moved` entry of the first with `to` the second. Each expects that the file is at `tests/calc/unit/ledger-c.test.mjs`, that the `to` of the entry names it, and that `slow-tests.mjs list` exits 0. Failing inputs:
  - R142-35: `tests/ledger/unit/c.test.mjs` holds only `test('[Q-ledger-fast] ok', ...)`; the fold `ledger into calc` is approved with the override `tests/ledger -> move calc`. Now the file is at `tests/calc/ledger-2-c.test.mjs` and `list` exits 2.
  - R142-36: the same Q-only unit file, imported by the moved suite `tests/ledger/c.test.mjs`, with no override, and `calc` has a tracked suite in `tests/calc/acceptance/`. Now the file lands outside `tests/calc/unit/`.
  - R142-37: `tests/ledger/unit/c.test.mjs` holds only `test('adds', ...)`, with the file override `tests/ledger/unit/c.test.mjs -> move calc`. Now the file lands outside `tests/calc/unit/`.
- **Verdict:** approve
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R142-35|R142-36|R142-37)\]" core/tools/workflow-core/tests/acceptance/p55-s04.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S05 - Review round 1 fix: locked unit suite recognized by its scenario IDs instead of its place

- **Kind:** fix
- **Goal:** a fold moves every test file of an outgoing `unit/` folder into the `unit/` folder of its target; reaches: no Card Kind and no lane, only `/retire-product <slug> into <targets>`; inputs: a folder override `<Oracle> -> move <t>`; a file override `<file> -> move <t>`; no override at all, when a moved suite imports the unit file; a target with or without an `acceptance/` folder; a unit file with only Q- IDs, or with no ID; afterwards every `list`, `fill`, and blast-radius plan stops on the list
- **Depends on:** S04
- **Tier:** junior - one condition in one function, pinned
- **Restores:** review - a locked unit suite whose text holds no `R<n>-<nn>` ID is moved out of `unit/` by a fold, so the `to` that names it breaks R217 and the committed list is not valid; reaches: no Card Kind and no lane, only `/retire-product <slug> into <targets>`; inputs: a folder override `<Oracle> -> move <t>`; a file override `<file> -> move <t>`; no override at all, when a moved suite imports the unit file; a target with or without an `acceptance/` folder; a unit file with only Q- IDs, or with no ID; afterwards every `list`, `fill`, and blast-radius plan stops on the list
- **Pre-fix:** fef1f070b91f6defcf512ee13d251587a7eeb36e
- **Files:** edit `core/skills/retire-product/scripts/blast-radius.mjs`
- **Patterns:** `core/skills/retire-product/scripts/blast-radius.mjs:291 - computeSuiteDest(), the condition isUnitSuite`; `core/skills/work-planner/scripts/slow-tests-core.mjs:4 - the import of isTestFile from own-tests-core.mjs`
- **Decisions:**
  - In `computeSuiteDest`, a file inside `unit/` directly inside an outgoing `Oracle` entry is a locked unit suite when its `kind` is `suite` or `isTestFile(path)` is true. `isTestFile` is the one of `core/skills/pull-work/scripts/own-tests-core.mjs`. It goes to the `unit/` folder of the target.
  - `fileKind` and the sorting into Move and Drop stay as they are.
  - A support file that is no test file keeps the path that it gets today.
- **Public functions:** none
- **Do not:** edit `core/tools/workflow-core/tests/**`; change `fileKind`; change the new path of a file outside a `unit/` folder; change a printed line or an exit code
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R142-35|R142-36|R142-37)\]" core/tools/workflow-core/tests/acceptance/p55-s04.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 1 files
- **Old lint errors left:** 0

## S06 - Regression cases for S07

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R217-19, R217-20
- **Restores:** R217-19, R217-20
- **Acceptance tests:** `core/tools/workflow-core/tests/unit/p55-s06.test.mjs`
- **Goal:** `namesSource` finds a source that a test file names in full beside another quoted text (R217). The finding: `namesSource` joins every two quoted texts that a comma separates, so a test file that names the source in full beside another quoted text is not selected. The source is `core/x/scripts/total.mjs`. Failing inputs:
  - R217-19: each of these texts must return true, and now returns false: `['core/x/scripts/other.mjs', 'core/x/scripts/total.mjs']`; `['core/x/scripts/total.mjs', 'core/x/scripts/other.mjs']`; `['../../core/x/scripts/other.mjs', '../../core/x/scripts/total.mjs']`; `['scripts/other.mjs', 'scripts/total.mjs']`.
  - R217-20: each of these texts must return true, and now returns false: `run('node', 'core/x/scripts/total.mjs')`; `run('core/x/scripts/total.mjs', 'list')`; `run('total.mjs', 'list')`. In the same case, `join(ROOT, 'core', 'y', 'scripts', 'total.mjs')` stays false.
- **Public functions:**
  - core/skills/work-planner/scripts/slow-tests-core.mjs: namesSource(text, path) -> boolean - used by core/skills/work-planner/scripts/slow-tests.mjs
- **Verdict:** approve
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R217-19|R217-20)\]" core/tools/workflow-core/tests/unit/p55-s06.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S07 - Review round 1 fix: quoted texts joined past a complete path or file name

- **Kind:** fix
- **Goal:** `list --for` selects a test file that names the source in full beside another quoted text; reaches: no Card Kind; `slow-tests.mjs list --for`, in both lanes, wherever a skill asks for the entries of a module; inputs: the source second in a list of full paths; the source first in a list of full paths; a command and then the path, `run('node', '<path>')`; the path and then an argument, `run('<path>', 'list')`; lists of `../` paths and of partial paths; a bare file name and then an argument
- **Depends on:** S06
- **Tier:** junior - one pattern and one more check in one pure function, pinned
- **Restores:** review - `namesSource` joins every two quoted texts that a comma separates, so a test file that names the source in full beside another quoted text is not selected; reaches: no Card Kind; `slow-tests.mjs list --for`, in both lanes, wherever a skill asks for the entries of a module; inputs: the source second in a list of full paths; the source first in a list of full paths; a command and then the path, `run('node', '<path>')`; the path and then an argument, `run('<path>', 'list')`; lists of `../` paths and of partial paths; a bare file name and then an argument
- **Pre-fix:** fef1f070b91f6defcf512ee13d251587a7eeb36e
- **Files:** edit `core/skills/work-planner/scripts/slow-tests-core.mjs`; edit `tests/unit/slow-tests-core.test.mjs`
- **Patterns:** `core/skills/work-planner/scripts/slow-tests-core.mjs:136 - namesSource(), and the pattern BETWEEN_QUOTED at the top of the file`; `tests/unit/slow-tests-core.test.mjs:1 - the unit suite of this module`
- **Decisions:**
  - This replaces the join rule of `namesSource` in the `Decisions` of S01.
  - The source is also named when a run of path characters of the text without any join equals `path` in full, after its leading `./`, `../`, and `/` are removed.
  - A quoted text whose last segment is a file name with an extension is not joined to the text after it. A dot folder such as `.github` is still joined.
  - A prototype with this join pattern and the full-path check of the text without a join passed every case of this Card and of `[R217-08]`:

    ```js
    /(?<![^/'"`.]\.\w+)['"`]\s*,\s*['"`]/g
    ```

  - Left as it is: a command and then a bare or partial name, `run('node', 'total.mjs')`, returns false. It cannot be told from `join('y', 'total.mjs')`, which must stay false.
- **Public functions:**
  - core/skills/work-planner/scripts/slow-tests-core.mjs: namesSource(text, path) -> boolean - used by core/skills/work-planner/scripts/slow-tests.mjs
- **Do not:** edit `core/tools/workflow-core/tests/**`; change the parameters of `namesSource`; follow a file that a test imports
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R217-19|R217-20)\]" core/tools/workflow-core/tests/unit/p55-s06.test.mjs` and `node --test --test-reporter=tap tests/unit/slow-tests-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 2 files
- **Old lint errors left:** 0

## S08 - Regression cases for S09

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R217-21, R217-22
- **Restores:** R217-21, R217-22
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p55-s08.test.mjs`, `core/tools/workflow-core/tests/unit/p55-s08.test.mjs`
- **Goal:** two paths that differ only in letter case are the same path when Git's `core.ignorecase` is `true` (R217). The findings: `list --for` compares letter case although `core.ignorecase` is `true`; and `parseList` accepts two spellings of one path although `core.ignorecase` is `true`. Failing inputs:
  - R217-21 (in the `acceptance/` file): `core.ignorecase` is `true` and the listed test file `tests/calc/a.test.mjs` holds the text `'src/total.mjs'`; `list --for Src/Total.mjs` must print its entry, and now prints nothing. The same for the text `'Src/Total.mjs'` with `--for src/total.mjs`. With `core.ignorecase` `false`, both print nothing.
  - R217-22 (in the `unit/` file): `parseList` with `ignoreCase` true reads `tests/calc/A.test.mjs` (`stays`, with a reason) and then `tests/calc/a.test.mjs` (`waiting`), and in a second list also `tests/calc/B.test.mjs` between them; it must return `{ detail: '"tests/calc/a.test.mjs" is listed twice' }` for both, and now returns the entries. With `ignoreCase` false it returns the entries.
- **Public functions:**
  - core/skills/work-planner/scripts/slow-tests-core.mjs: parseList(text, { oracles, ignoreCase }) -> { entries } | { detail } - used by core/skills/work-planner/scripts/slow-tests.mjs
- **Verdict:** approve
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R217-21|R217-22)\]" core/tools/workflow-core/tests/acceptance/p55-s08.test.mjs core/tools/workflow-core/tests/unit/p55-s08.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 2 files

## S09 - Review round 1 fix: paths compared by letter case although `core.ignorecase` is `true`

- **Kind:** fix
- **Goal:** `list --for` finds a source in any letter case, and a list with two spellings of one path is not valid, when `core.ignorecase` is `true`; reaches for `--for`: no Card Kind; `list --for` alone or with other options, both lanes; inputs: another case in the `--for` value or in the test text; full, partial, joined, and bare names; reaches for two spellings: no Card Kind; `list`, `fill` after a full suite run in both lanes and at `Branch Landing`, and the `/retire-product` plan and apply; inputs: two spellings that stand next to each other or apart, in any two states, from a hand edit or a merge
- **Depends on:** S07, S08
- **Tier:** junior - two comparisons get the existing foldPath, pinned
- **Restores:** review - `list --for` compares letter case although `core.ignorecase` is `true`, and `parseList` accepts two spellings of one path although `core.ignorecase` is `true`; reaches for `--for`: no Card Kind; `list --for` alone or with other options, both lanes; inputs: another case in the `--for` value or in the test text; full, partial, joined, and bare names; reaches for two spellings: no Card Kind; `list`, `fill` after a full suite run in both lanes and at `Branch Landing`, and the `/retire-product` plan and apply; inputs: two spellings that stand next to each other or apart, in any two states, from a hand edit or a merge
- **Pre-fix:** fef1f070b91f6defcf512ee13d251587a7eeb36e
- **Files:** edit `core/skills/work-planner/scripts/slow-tests.mjs`; edit `core/skills/work-planner/scripts/slow-tests-core.mjs`; edit `tests/unit/slow-tests-core.test.mjs`
- **Patterns:** `core/skills/work-planner/scripts/slow-tests.mjs:74 - namesAny()`; `core/skills/work-planner/scripts/slow-tests-core.mjs:55 - pathFault()`; `core/skills/pull-work/scripts/gate-core.mjs:212 - foldPath(path, ignoreCase)`; `tests/unit/slow-tests-core.test.mjs:1 - the unit suite of this module`
- **Decisions:**
  - `namesAny` gets `ignoreCase` and passes `foldPath(text, ignoreCase)` and `foldPath(source, ignoreCase)` to `namesSource`. `namesSource` keeps its parameters.
  - `pathFault` compares paths folded with `foldPath` for `is listed twice`. The detail names the later spelling.
  - The path order stays by code units on the exact text.
- **Public functions:**
  - core/skills/work-planner/scripts/slow-tests-core.mjs: parseList(text, { oracles, ignoreCase }) -> { entries } | { detail } - used by core/skills/work-planner/scripts/slow-tests.mjs
- **Do not:** edit `core/tools/workflow-core/tests/**`; change the parameters of `namesSource`; change the path order
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R217-21|R217-22)\]" core/tools/workflow-core/tests/acceptance/p55-s08.test.mjs core/tools/workflow-core/tests/unit/p55-s08.test.mjs` and `node --test --test-reporter=tap tests/unit/slow-tests-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 3 files
- **Old lint errors left:** 0

## S10 - Kill P55 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved. A unit-suite assertion covers each line range under No coverage.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 1
- **Round base:** `d6b7ab7f793aaf17407d0eb6a957dbfb82add936`
- **Targets:**
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:6:Regex#2` - `core/skills/work-planner/scripts/slow-tests-core.mjs:6` Regex -> `/^(?:\/|[^A-Za-z]:)/`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:16:ConditionalExpression#5` - `core/skills/work-planner/scripts/slow-tests-core.mjs:16` ConditionalExpression -> `true`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:20:EqualityOperator` - `core/skills/work-planner/scripts/slow-tests-core.mjs:20` EqualityOperator -> `a <= b`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:19:ConditionalExpression` - `core/skills/work-planner/scripts/slow-tests-core.mjs:19` ConditionalExpression -> `false`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:28:Regex` - `core/skills/work-planner/scripts/slow-tests-core.mjs:28` Regex -> `/\.\//`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:28:Regex#2` - `core/skills/work-planner/scripts/slow-tests-core.mjs:28` Regex -> `/\/$/`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:61:EqualityOperator#4` - `core/skills/work-planner/scripts/slow-tests-core.mjs:61` EqualityOperator -> `byText(before.at(-1), path) >= 0`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:89:ArrayDeclaration` - `core/skills/work-planner/scripts/slow-tests-core.mjs:89` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:121:MethodExpression` - `core/skills/work-planner/scripts/slow-tests-core.mjs:121` MethodExpression -> `KEYS`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:128:ArrowFunction` - `core/skills/work-planner/scripts/slow-tests-core.mjs:128` ArrowFunction -> `() => undefined`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:128:ConditionalExpression` - `core/skills/work-planner/scripts/slow-tests-core.mjs:128` ConditionalExpression -> `false`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:130:ArrowFunction#2` - `core/skills/work-planner/scripts/slow-tests-core.mjs:130` ArrowFunction -> `() => undefined`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:140:StringLiteral` - `core/skills/work-planner/scripts/slow-tests-core.mjs:140` StringLiteral -> `""`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:142:MethodExpression` - `core/skills/work-planner/scripts/slow-tests-core.mjs:142` MethodExpression -> `joined.match(PATH_RUN) ?? []`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:141:StringLiteral#3` - `core/skills/work-planner/scripts/slow-tests-core.mjs:141` StringLiteral -> `""`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:144:StringLiteral` - `core/skills/work-planner/scripts/slow-tests-core.mjs:144` StringLiteral -> `"Stryker was here!"`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:153:ConditionalExpression` - `core/skills/work-planner/scripts/slow-tests-core.mjs:153` ConditionalExpression -> `false`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:147:StringLiteral#2` - `core/skills/work-planner/scripts/slow-tests-core.mjs:147` StringLiteral -> `""`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:153:StringLiteral` - `core/skills/work-planner/scripts/slow-tests-core.mjs:153` StringLiteral -> `""`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:157:ArrowFunction#2` - `core/skills/work-planner/scripts/slow-tests-core.mjs:157` ArrowFunction -> `() => undefined`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:157:MethodExpression` - `core/skills/work-planner/scripts/slow-tests-core.mjs:157` MethodExpression -> `entries`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:148:StringLiteral` - `core/skills/work-planner/scripts/slow-tests-core.mjs:148` StringLiteral -> `"Stryker was here!"`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:158:StringLiteral#2` - `core/skills/work-planner/scripts/slow-tests-core.mjs:158` StringLiteral -> `""`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:158:StringLiteral#4` - `core/skills/work-planner/scripts/slow-tests-core.mjs:158` StringLiteral -> `""`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:158:StringLiteral#3` - `core/skills/work-planner/scripts/slow-tests-core.mjs:158` StringLiteral -> `""`
  - `core/skills/retire-product/scripts/retire-slow-core.mjs:6:ArrayDeclaration#2` - `core/skills/retire-product/scripts/retire-slow-core.mjs:6` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:8:Regex` - `core/skills/work-planner/scripts/slow-fill-core.mjs:8` Regex -> `/ {2}duration_ms: (\d+(?:\.\d+)?)$/`
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:8:Regex#8` - `core/skills/work-planner/scripts/slow-fill-core.mjs:8` Regex -> `/^ {2}duration_ms: (\d+(?:\.\d+)?)/`
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:8:Regex#6` - `core/skills/work-planner/scripts/slow-fill-core.mjs:8` Regex -> `/^ {2}duration_ms: (\d+(?:\.\d)?)$/`
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:12:Regex` - `core/skills/work-planner/scripts/slow-fill-core.mjs:12` Regex -> `/\r/`
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:15:StringLiteral#2` - `core/skills/work-planner/scripts/slow-fill-core.mjs:15` StringLiteral -> `"Stryker was here!"`
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:15:ConditionalExpression#2` - `core/skills/work-planner/scripts/slow-fill-core.mjs:15` ConditionalExpression -> `true`
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:22:ConditionalExpression` - `core/skills/work-planner/scripts/slow-fill-core.mjs:22` ConditionalExpression -> `false`
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:64:ConditionalExpression#4` - `core/skills/work-planner/scripts/slow-fill-core.mjs:64` ConditionalExpression -> `true`
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:64:EqualityOperator#3` - `core/skills/work-planner/scripts/slow-fill-core.mjs:64` EqualityOperator -> `ms > SLOW_MS`
- **No coverage:**
  - `core/skills/work-planner/scripts/slow-tests-core.mjs` - 6 no-coverage mutants on lines 142, 148, 153, 157
- **Critique:** none
- **Confirmed equivalents:**
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:20:EqualityOperator` - line 19 returns for every equal pair of path strings, so `<` and `<=` agree on all values that reach line 20.
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:19:ConditionalExpression` - `byText` is private, line 60 returns before line 61 sees equal paths, and both sorts act the same on 0 and 1 (a probe of 3000 arrays with duplicate keys gave identical order).
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:61:EqualityOperator#4` - `byText` is 0 only for identical strings, and line 60 has already returned "is listed twice" for those.
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:121:MethodExpression` - for parsed JSON entries, which is what every caller passes, an absent key becomes `undefined` and `JSON.stringify` omits it; only a hand-built object with inherited list keys would differ.
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:142:MethodExpression` - a run that passes line 145 has a name that is a suffix of the run and ends in the path's last segment, so it passes `endsWith(file)` too; for an empty or slash-ended path `file` is '' and the filter removes nothing.
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:15:StringLiteral#2` - the fallback only reaches `DURATION.exec`, which has no `g` flag and returns null for both texts.
- **Claims:**
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:20:EqualityOperator` - line 19 has already returned for `a === b`, so `a < b` and `a <= b` agree on every value that reaches line 20.
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:19:ConditionalExpression` - this only returns 1 instead of 0 for equal paths; a valid list holds no path twice, and the sort only tests whether the result is negative.
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:61:EqualityOperator#4` - a path equal to the one above it has already returned "is listed twice" on line 60, so `byText` cannot be 0 here.
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:121:MethodExpression` - an absent key then gets the value `undefined`, which `JSON.stringify` omits, so the output text is the same.
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:140:StringLiteral` - `file` only pre-filters runs; the `some` check on line 145 already requires a name that ends in the path's last segment, and a looser `file` removes none of those.
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:142:MethodExpression` - dropping the `endsWith(file)` pre-filter changes nothing, because every run that passes line 145 also passes that filter.
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:15:StringLiteral#2` - the fallback text is only passed to `DURATION.exec`, which returns null for both the empty string and "Stryker was here!".
- **Waiver drafts:**
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:20:EqualityOperator` - `{"file":"core/skills/work-planner/scripts/slow-tests-core.mjs","mutator":"EqualityOperator","source":"  return a < b ? -1 : 1;","diff":"a <= b","occurrences":[1]}` - 1 survivors: `core/skills/work-planner/scripts/slow-tests-core.mjs:20:EqualityOperator`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:19:ConditionalExpression` - `{"file":"core/skills/work-planner/scripts/slow-tests-core.mjs","mutator":"ConditionalExpression","source":"  if (a === b) return 0;","diff":"false","occurrences":[1]}` - 1 survivors: `core/skills/work-planner/scripts/slow-tests-core.mjs:19:ConditionalExpression`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:61:EqualityOperator#4` - `{"file":"core/skills/work-planner/scripts/slow-tests-core.mjs","mutator":"EqualityOperator","source":"  return before.length > 0 && byText(before.at(-1), path) > 0 ? 'is not in path order' : null;","diff":"byText(before.at(-1), path) >= 0","occurrences":[1]}` - 1 survivors: `core/skills/work-planner/scripts/slow-tests-core.mjs:61:EqualityOperator#4`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:121:MethodExpression` - `{"file":"core/skills/work-planner/scripts/slow-tests-core.mjs","mutator":"MethodExpression","source":"      Object.fromEntries(KEYS.filter((key) => Object.hasOwn(entry, key)).map((key) => [key, entry[key]])),","diff":"KEYS","occurrences":[1]}` - 1 survivors: `core/skills/work-planner/scripts/slow-tests-core.mjs:121:MethodExpression`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:140:StringLiteral` - `{"file":"core/skills/work-planner/scripts/slow-tests-core.mjs","mutator":"StringLiteral","source":"  const file = path.split('/').at(-1);","diff":"\"\"","occurrences":[1]}` - 1 survivors: `core/skills/work-planner/scripts/slow-tests-core.mjs:140:StringLiteral`
  - `core/skills/work-planner/scripts/slow-tests-core.mjs:142:MethodExpression` - `{"file":"core/skills/work-planner/scripts/slow-tests-core.mjs","mutator":"MethodExpression","source":"  const named = (joined.match(PATH_RUN) ?? [])","diff":"joined.match(PATH_RUN) ?? []","occurrences":[1]}` - 1 survivors: `core/skills/work-planner/scripts/slow-tests-core.mjs:142:MethodExpression`
  - `core/skills/work-planner/scripts/slow-fill-core.mjs:15:StringLiteral#2` - `{"file":"core/skills/work-planner/scripts/slow-fill-core.mjs","mutator":"StringLiteral","source":"    const found = lines[at + 1] === '  ---' ? DURATION.exec(lines[at + 2] ?? '') : null;","diff":"\"Stryker was here!\"","occurrences":[1]}` - 1 survivors: `core/skills/work-planner/scripts/slow-fill-core.mjs:15:StringLiteral#2`
- **Files:** edit `tests/unit/retire-slow-core.test.mjs`; edit `tests/unit/slow-fill-core.test.mjs`; edit `tests/unit/slow-tests-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap core/tools/workflow-core/tests/unit/p55-s01.test.mjs core/tools/workflow-core/tests/unit/p55-s02.test.mjs core/tools/workflow-core/tests/unit/p55-s03.test.mjs core/tools/workflow-core/tests/unit/p55-s06.test.mjs core/tools/workflow-core/tests/unit/p55-s08.test.mjs tests/unit/retire-slow-core.test.mjs tests/unit/slow-fill-core.test.mjs tests/unit/slow-tests-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Lint checked:** 3 files
