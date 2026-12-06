# P07 - Speed measured as CPU time

- **Outcome:** the Speed threshold is checked against the `workflow-check` process's own CPU time (user plus system), so the gate passes or fails the same way whatever else runs on the machine.
- **Covers:** Q-speed
- **Invariants:**
  - `R` = `.github/tools/workflow-check`. ES modules (`.mjs`), no dependencies, Node built-ins only.
  - Acceptance tests spawn the CLI with `process.execPath` and `input: ''`, from a temp Workflow Folder.
  - Wall time is not measured anywhere in the Speed check.
- **Harness:**
  - run: `node --test --test-reporter=tap --test-name-pattern="<regex of IDs>" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[Q-speed]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Gate:**
  - suite: `node --test ".github/tools/workflow-check/tests/acceptance/*.test.mjs"`
  - traceability: `node .github/tools/workflow-check/scripts/trace.mjs <IDs owned by P01 to P06, without the retired R5-05, R5-06, R11-02, R11-03, R12-02, R12-03>`
  - lock: `git diff --exit-code <Tests locked> -- .github/tools/workflow-check/tests`
  - mutation: unsupported for node - no mutation Language Add-on installed

## S01 - Speed test reads the process's CPU time

- **Kind:** test-fix
- **Scope:** assertion
- **Goal:** the `[Q-speed]` test passes when the `workflow-check` process uses at most 2,000 ms of CPU time (user plus system, from start to exit) and no longer times the run from spawn to exit.
- **Depends on:** none
- **Tier:** main - a test-fix card's work is the approved test diff; it is never dispatched
- **Review:** none
- **Restores:** Q-speed - the spec (commit `9d8cf2a`) now measures CPU time, not wall time
- **Acceptance tests:** `.github/tools/workflow-check/tests/acceptance/p04-s02.test.mjs`, `.github/tools/workflow-check/tests/support/cpu-time.mjs`
- **Files:** edit `R/tests/acceptance/p04-s02.test.mjs`; create `R/tests/support/cpu-time.mjs`
- **Patterns:** `R/tests/acceptance/p04-s02.test.mjs:22 - run() spawning the CLI`; `R/tests/support/harness.mjs:20 - spawnSync options`
- **Decisions:**
  - `R/tests/support/cpu-time.mjs` is a preload module: on `process.on('exit')` it writes `String((u.user + u.system) / 1000)` from `process.cpuUsage()` to the path in env `WFCHECK_CPU_FILE`, with `writeFileSync`.
  - The Q-speed test spawns `process.execPath` with `['--import', pathToFileURL(<cpu-time.mjs path>).href, CLI]`, `cwd` the fixture folder, `input: ''`, `encoding: 'utf8'`, and env `{ ...process.env, WFCHECK_CPU_FILE: <file in a fresh mkdtemp folder> }`.
  - `cpuMs` is `Number(readFileSync(<that file>, 'utf8'))`; asserts: `cpuMs` is finite, stdout is `workflow-check: 0 errors, 0 warnings\n`, exit code 0, `cpuMs <= 2000` with message `` `run used ${cpuMs} ms of CPU time` ``.
  - Test title: `[Q-speed] 10 valid final Sessions of about 1,000 words and a 40-Term Glossary use at most 2,000 ms of CPU time`.
  - The fixture (10 Sessions, 50 filler lines each, 40-Term Glossary) and the `[Q-determinism]` test are unchanged; `process.hrtime` is no longer used.
- **Do not:** edit `R/src/**` or `R/bin/**`; add dependencies; change the `[Q-determinism]` test or the fixture.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="Q-speed" ".github/tools/workflow-check/tests/acceptance/*.test.mjs"` exits 0; targets Q-speed; 1 target test reports `ok`
- **Stop and report if:** the preload changes the CLI's stdout or exit code; `WFCHECK_CPU_FILE` is not written on Windows or Linux.
