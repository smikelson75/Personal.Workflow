# P61 - Tests and Git-heavy scripts start fewer processes, and the full suite runs 26 test files at a time

- **Outcome:** a test process builds its temporary repository once and copies it afterwards, `/queue` and the mutation step start fewer Git and Node processes with the same output, and the full suite of this repository runs 26 test files at a time, with its time before and after on record.
- **Covers:** R225, R226, R227, Q-no-repeated-setup-in-tests, Q-zero-locked-edits, Q-shorter-gate-observational-not-a-gate
- Gate wall time: before 21.5, 21.9, 25.7 min (P58, P59, P60); after 18.4 min
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; scripts run from the Project Repo root.
  - No file that an `Oracle` of any `Product` held before this Phase changes. New locked test files are allowed.
  - `phase-record.mjs`, `mutation-round.mjs`, `mutation-run.mjs`, and `queue.mjs` give the same stdout, stderr, exit code, written files, index, refs, and commits as before this Phase, for the same arguments and repository state.
  - `core/skills/pull-work/scripts/gate-suites.mjs`, `core/skills/pull-work/scripts/public-functions.mjs`, every `SKILL.md`, and every agent file stay byte-identical.
  - A Git start is one `git` process that the measured Node process starts itself. A process that Git starts on its own does not count.
  - No file under `core/` names a mutation or lint tool, or spells the name of the agent-instructions file (locked `[R22-03]`).
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R225-01]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - Q-zero-locked-edits: it compares the repository before and after this Phase. The `locked edits` command of the Gate checks it once.
  - Q-shorter-gate-observational-not-a-gate: read from the `Gate wall time` line, with no pass mark.
  - R227: that `gate-suites.mjs` is byte-identical before and after this Phase, and that the full suite runs once with the option, belong to this Phase alone. The `locked edits` command and the `wall time` command of the Gate cover them.
  - R227: the two `not measured` outcomes need a clone with no kept results. The three earlier results exist on this machine, and S03 checks that the line has a valid form.
  - R225: a process that is killed can leave its template behind. The spec allows it, so there is nothing to check.
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes; S02 restores the same paths as before
  - Path case: not applicable - no Card compares paths reported by Git in a new way
- **Old lint errors:** none
- **Modules:**
  - Made private: none
  - Split: none
  - Wide, not split: none
- **Card Check:** 1 Cards checked (S03); 0 faults fixed (none); 0 unresolved
- **Product Map:** none
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-concurrency=26 "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/unit/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace workflow-core P61` R225-01 R225-02 R225-03 R225-04 R225-05 R225-06 R225-07 R225-08 R225-09 R225-10 R225-11 R225-12 R225-13 Q-no-repeated-setup-in-tests R226-01 R226-02 R226-03 R226-04 R226-05 R226-06 R226-07 R226-08 R226-09 R226-10 R226-11 R226-12 R226-13 R226-14 R226-15 R226-16 R226-17 R226-18 R226-19 R226-20 R227-01 R227-02 R227-03 R227-04 R227-05 R226-21 R226-22 R226-23 R226-24 R127-36 R99-37 R226-25 R226-26 R226-27 R99-38 R99-39 R99-40 R99-41 R99-42 R99-43 R99-44 R99-45 R99-46 R99-47 R99-48 R99-49 R99-50 R99-51 R99-52 R99-53 R99-54 R99-55 R99-56 R99-57 R99-58 R99-59
  - lock: `git diff --exit-code <Tests locked> -- core/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)
  - locked edits: `git diff --exit-code --diff-filter=a main...HEAD -- core/tools/workflow-check/tests core/tools/workflow-core/tests tests/home-repo-workflow tests/skill-review core/skills/pull-work/scripts/gate-suites.mjs` exits 0
  - wall time: after the full suite passed, run `node -e "const fs=require('node:fs'),cp=require('node:child_process');const d=cp.execSync('git rev-parse --git-path workflow-core/gate/workflow-core-P61').toString().trim();const t=fs.readdirSync(d).filter(f=>f.endsWith('.tap')&&/^(alone|rerun)-/.test(f)===false).map(f=>fs.readFileSync(d+'/'+f,'utf8')).join('\n');console.log((Array.from(t.matchAll(/^# duration_ms ([0-9.]+)/gm)).reduce((a,m)=>a+Number(m[1]),0)/60000).toFixed(1))"`. In the commit that completes the Phase, the text after `; after ` on the `Gate wall time:` line of this header becomes the printed number and ` min`. Copy the whole line into the Brief. When the command fails or prints 0.0, the text becomes `not measured - <cause>`. No value holds the Phase.

## S01 - Test helpers copy a template instead of building each repository

- **Kind:** build
- **Goal:** the first `tempRepo()` and the first default `gateRepo()` of a test process build a template, every later one is a copy with 0 Git starts, and `commit()` and `results()` answer without the avoidable Git call.
- **Depends on:** none
- **Tier:** senior - about 500 test files run on these two helpers
- **Scenarios:**
  - R225-01 (acceptance): Given a process that called `tempRepo()` once, when it calls `tempRepo()` again, then the call makes 0 Git starts, and the new repository is on `main` with no commit, an empty working tree, and `core.autocrlf` `false`, `user.name` `t`, and `user.email` `t@t` in its own config.
  - R225-02 (acceptance): Given a new process, when it only imports both helpers, then 0 Git starts are made and no folder is created in the temporary folder.
  - R225-03 (acceptance): Given default gate repositories A and B in one process, when `gate-suites.mjs run calc P04` runs only in A, then `A.ran()` holds `tests/calc/sum.test.mjs` and `B.ran()` is empty.
  - R225-04 (acceptance): Given the same A and B, when A commits a change to `.workflow/plans/calc/plan.md` and calls `cleanup()`, then B has its 2 commits, `workflow/calc-p04` checked out, and a clean tree, and a third `gateRepo()` has the same `HEAD`, files, and refs as A had when it was made (failure).
  - R225-05 (acceptance): Given a temporary repository after `git pack-refs --all`, when `commit('feat: x')` returns, then its value equals `git rev-parse HEAD`.
  - R225-06 (acceptance): Given a temporary repository with a detached `HEAD`, when `commit('feat: x')` returns, then its value equals `git rev-parse HEAD`, and the call made 2 Git starts.
  - R225-07 (acceptance): Given a pre-commit hook that exits 1, when `commit('feat: x')` runs, then it throws an error that starts with `git -c user.name=t -c user.email=t@t commit`, and `HEAD` is unchanged (failure).
  - R225-08 (acceptance): Given three test files that called `tempRepo()` and `gateRepo()` and end by a failing test, an uncaught error, and `process.exit(3)`, when each process has exited, then no template folder of it exists (failure).
  - R225-09 (acceptance): Given a process that made a default `gateRepo()`, when it calls `gateRepo({ products: { stock: 'tests/stock' } })`, then the repository has the `stock` Plan and its own 2 commits, and `gateRepo({ products: undefined, suite: undefined, known: undefined, trace: undefined })` makes 0 Git starts.
  - R225-10 (acceptance): Given a default gate repository, when `results()` runs, then it makes 0 Git starts and gives the path that `git rev-parse --git-path workflow-core/gate/calc-P04` names.
  - R225-11 (acceptance): Given a gate repository whose `.git` became a file by `git init --separate-git-dir`, when `results()` and `commit('feat: x')` run, then `results()` gives the path that Git names, and the commit ID equals `git rev-parse HEAD` after 3 Git starts.
  - R225-12 (acceptance): Given Git fails during the first `tempRepo()` call because the environment holds `GIT_CONFIG_COUNT=x`, when the variable is removed and `tempRepo()` runs again, then the first call threw an error that starts with `git init -b main failed: `, and the second returns a repository on `main` (failure).
  - R225-13 (acceptance): Given a temporary repository in which `git config user.name other` ran, when `commit('feat: x')` returns, then author and committer are `t <t@t>`.
  - Q-no-repeated-setup-in-tests (acceptance): Given a process that made one `tempRepo()` and one default `gateRepo()`, when it makes 3 more of each, then these 6 calls make 0 Git starts, one `commit()` makes 2, and one `results()` makes 0.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p61-s01.test.mjs`
- **Files:** edit `core/tools/workflow-core/support/harness.mjs`; edit `core/tools/workflow-core/support/gate-repo.mjs`
- **Patterns:** `core/tools/workflow-core/support/harness.mjs:32 - tempRepo(), whose returned object stays`; `core/tools/workflow-core/support/gate-repo.mjs:50 - gateRepo(), whose returned object stays`
- **Decisions:**
  - `harness.mjs` gets the export `fromTemplate(build)`. It returns a function. The first call of that function runs `build()`, which returns the folder of the template. Every call makes a folder with `mkdtempSync(join(tmpdir(), 'wfcore-'))`, copies the template into it with `cpSync(template, dir, { recursive: true })`, and returns the repository object of today over the copy.
  - `tempRepo()` is `fromTemplate` over a build that makes a folder in `tmpdir()`, runs `git init -b main`, and writes the three config values with `git config`. When a Git call fails, the build removes its folder and throws the error of today, and `fromTemplate` keeps nothing, so the next call builds again.
  - `gateRepo()` with all four options `undefined` is `fromTemplate` over a build that fills a `tempRepo()` with the content and the 2 commits of today. A call with another option value fills a `tempRepo()` itself with the same code.
  - One `process.on('exit')` handler per process removes the folder of every template with `rmSync(dir, { recursive: true, force: true })`. It catches every error, so the exit code of the process stays.
  - The run log of a gate repository is the file `<repository folder>.runs.log` beside the repository. A test file that `tests()` writes finds it when it runs: it walks up from `import.meta.dirname` to the first folder that holds `.git` and appends its path line to `<that folder>.runs.log`. So its text is the same in every copy. `ran()` reads and removes that file, and `cleanup()` removes the repository and that file.
  - `commit()` runs `git add -A` and the `git commit` of today. Then it reads `.git/HEAD`. A full commit ID there, 40 or 64 hex digits, is the answer. For `ref: <name>` the answer is the ID in the file `.git/<name>`, and only when that file does not exist, the ID on the line of `<name>` in `.git/packed-refs`. In every other case, also when `.git` is no folder, the answer is `git rev-parse HEAD`.
  - `results()` returns `join(repo.dir, '.git', 'workflow-core', 'gate', '<slug>-<phase>')` when `.git` is a folder, else `resolve(repo.dir, <output of git rev-parse --git-path>)`.
  - The names, arguments, return values, and error texts of all other members stay.
  - Both files are test support outside every `Oracle` and no production modules, so the Card lists no public function.
- **Public functions:** none
- **Do not:** edit any file under `core/tools/workflow-core/tests/**`, `core/tools/workflow-check/tests/**`, `tests/home-repo-workflow/**`, or `tests/skill-review/**`; build a template at import; share a template between processes; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R225-01|R225-02|R225-03|R225-04|R225-05|R225-06|R225-07|R225-08|R225-09|R225-10|R225-11|R225-12|R225-13|Q-no-repeated-setup-in-tests)\]" core/tools/workflow-core/tests/acceptance/p61-s01.test.mjs` exit 0
- **Stop and report if:** an existing locked test fails on a copied repository; a file outside Files must change; same failure after 3 attempts
- **Lint checked:** 2 files

## S02 - The Git-heavy scripts do the same work with fewer processes

- **Kind:** build
- **Goal:** `/queue` and the mutation step give the same output and the same repository state with fewer Git and Node starts.
- **Depends on:** none
- **Tier:** senior - fallbacks must keep today's behavior for every failure
- **Scenarios:**
  - R226-01 (acceptance): Given a clean `main` with a valid `Feature Queue`, when `queue.mjs apply` adds a `Feature`, then it prints `Committed <sha> on main.` and the status with the new `Feature`, exactly 1 Git start checks the repository and `main`, and `git symbolic-ref` starts once.
  - R226-02 (acceptance): Given a `Feature` on `calc`, `workflow/calc-p02` open with 12 Sessions, and `main` checked out, when `queue.mjs status` runs, then no `git show` starts for a Session file, the Sessions folder at that branch is read with at most 2 Git starts, and the status names the stage that the Sessions give.
  - R226-03 (acceptance): Given a committed `Feature Queue` with LF and the same text with CRLF in the working tree, when `queue.mjs preview` runs, then it exits 0 and does not print `queue-uncommitted`.
  - R226-04 (acceptance): Given a committed `Feature Queue` and one changed letter in the working tree, when `queue.mjs apply` runs, then it exits 3 with `queue: queue-uncommitted: commit or restore .workflow/feature-queue.json first.`, and `HEAD`, the index, and the file are unchanged (failure).
  - R226-05 (acceptance): Given a repository with `.workflow/` and only the branch `trunk`, when `queue.mjs status` runs, then it exits 3 with `queue: missing-main: /queue requires a local 'main' branch.` (failure).
  - R226-06 (acceptance): Given a folder with `.workflow/` that is no repository, when `queue.mjs status` runs, then it exits 3 with `queue: not-a-git-repository` (failure).
  - R226-07 (acceptance): Given `refs/heads/main` names a commit that does not exist, when `queue.mjs status` runs, then it exits 1 with a line that starts with `queue: git-failed: ` (failure).
  - R226-08 (acceptance): Given a clean `Feature Queue` with LF, when `queue.mjs preview` runs, then the check for uncommitted changes makes 2 Git starts, `git ls-files -s` and `git ls-tree`, and no `git cat-file blob`.
  - R226-09 (acceptance): Given an open branch whose tree holds two Incubations with `Status: incubating`, one with a line feed in its file name, when `queue.mjs status` runs on `main`, then its `Parked Incubations:` text names both.
  - R226-10 (acceptance): Given a SHA-256 repository with a committed `Feature Queue`, when `queue.mjs preview` runs with the same bytes and then with one changed letter in the working tree, then the first run does not print `queue-uncommitted` and the second exits 3 with it (failure).
  - R226-11 (acceptance): Given an enabled mutation line, when `mutation-round.mjs open calc P04` runs, then the parent process of the add-on's gate script is the `mutation-round.mjs` process, and the gate script is its only Node start.
  - R226-12 (acceptance): Given a fix round that changed 5 suites that `HEAD` holds and added 2 new ones, when the round is reverted to `HEAD`, then the 5 equal `HEAD`, the 2 are gone, and at most 3 Git starts looked up, restored, or unstaged these 7 paths.
  - R226-13 (acceptance): Given the same revert with one suite whose required smudge filter fails, when it runs, then the other 6 paths are restored or removed (failure).
  - R226-14 (acceptance): Given a round that changed 3 suites and added 1, when the round ends without a result and goes back to its `Round base`, then all 4 paths equal the `Round base`, and at most 2 Git starts looked up or restored them.
  - R226-15 (acceptance): Given `.github/skills/pull-work` is a Windows junction or a symbolic link and the gate script exits 1, when `node .github/skills/pull-work/scripts/mutation-run.mjs calc P04` runs, then it prints `Mutation stopped: <cause>` and exits 1 (failure).
  - R226-16 (acceptance): Given a script that imports `mutation-run.mjs`, when it runs, then it prints nothing, makes 0 Git and Node starts, and exits 0.
  - R226-17 (acceptance): Given an enabled mutation line, when `mutation-round.mjs open calc P04` runs, then `git rev-parse --git-path workflow-core/gate/calc-P04` starts once.
  - R226-18 (acceptance): Given one process, when it calls `recordFolder` for `calc` `P04` in repository A, for `calc` `P05` in A, for `calc` `P04` in repository B, and in a folder before and after `git init`, then each answer is the folder of its own repository and Phase, and the call before `git init` throws `cannot find the Git folder of the repository` (failure).
  - R226-19 (acceptance): Given the add-on's `SKILL.md` is a folder, so that reading it is an unexpected error, when `mutation-round.mjs open calc P04` and `mutation-run.mjs calc P04` run, then the first exits 1 with empty stdout and empty stderr, as before this Phase, and the second exits 1 with empty stdout and `EISDIR` on stderr (failure).
  - R226-20 (acceptance): Given a gate script that exits 1 with a reason, when `mutation-round.mjs open calc P04` runs, then its output holds the `Mutation stopped:` line once and it exits 1 (failure).
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p61-s02.test.mjs`, `core/tools/workflow-core/tests/acceptance/p61-s02-mutation.test.mjs`
- **Files:** edit `core/skills/pull-work/scripts/phase-record.mjs`; edit `core/skills/pull-work/scripts/mutation-run.mjs`; edit `core/skills/pull-work/scripts/mutation-round.mjs`; edit `core/skills/pull-work/scripts/mutation-step-core.mjs`; edit `core/skills/queue/scripts/queue.mjs`; edit `tests/unit/mutation-step-core.test.mjs`
- **Patterns:** `core/skills/queue/scripts/queue.mjs:52 - readObjects(), one batch read`; `core/skills/pull-work/scripts/mutation-round.mjs:97 - diff(), batches from splitPaths()`; `core/skills/pull-work/scripts/mutation-step-core.mjs:92 - revertRounds()`; `core/skills/pull-work/scripts/mutation-step-core.mjs:550 - restoreTo()`; `tests/unit/mutation-step-core.test.mjs:120 - the logged port of the unit suite`
- **Decisions:**
  - `phase-record.mjs`: `recordFolder` keeps each successful answer in a `Map` whose key holds `process.cwd()`, slug, and Phase.
  - `mutation-run.mjs` exports `mutationRun(args)`. It returns `{ status, stdout, stderr }` for a normal end and for every `Stop`, and throws every other error. The command part writes both texts and sets `process.exitCode`. It runs only when `process.argv[1]` is set and `realpathSync(process.argv[1])` equals `realpathSync(fileURLToPath(import.meta.url))`; a path that cannot be resolved is not the main script. The file imports only Node built-ins, `mutation-contract.mjs`, and `mutation-result-core.mjs`.
  - `mutation-round.mjs`: `gateRun` calls `mutationRun` with the arguments of today. An error that it throws becomes `{ status: 1, stdout: '', stderr: '<stack or message of the error>\n' }`.
  - `mutation-step-core.mjs`: `port` gets two optional members, `resetPaths(paths)` and `restorePaths(tree, paths)`. Each returns the paths that it did not restore. `revertRounds` first unstages the nested paths in path order, then hands all other paths to `resetPaths`; `restoreTo` hands its paths to `restorePaths`. Each returned path, and every path when the member is missing, goes to `resetPath` or `restorePath` as today. The header comment names both members.
  - `mutation-round.mjs` builds both members. With no path they start nothing. A path that holds CR or LF is returned at once. The other paths go in groups from `splitPaths`, measured with the longest command of the group. For each group, `git cat-file --batch-check` reads `<tree>:<path>` lines; a path is in the tree when its line is `<hex id> <blob|tree|commit|tag> <size>`. One `git restore` with the options of today restores the paths in the tree. Then `resetPaths` runs one `git rm -q -f --cached --ignore-unmatch` for the others, and both members remove the others with `removeFile`. A failed lookup returns the whole group. A failed `git restore` or `git rm` returns the paths that it was given.
  - `queue.mjs`: the repository check first runs `git show-ref --verify --quiet refs/heads/main`. Exit 0 passes. Any other result runs the two checks of today, which decide the message. `git rev-parse --verify` is not used, because it accepts a `main` that names a missing commit.
  - `queue.mjs`: `status`, `preview`, `apply`, and `reliefFacts` run the repository check once and work on one run object made from `repo`, which keeps the first answer of `head()`, of each `filesAt(rev)`, and of each `listAt(rev, dir, pattern)`. When the run object holds the answer of `filesAt('refs/heads/<rev>')` and no path in it holds CR or LF, `listAt(rev, '.workflow/sessions', pattern)` takes its files from that answer and starts nothing. After its commit, `apply` makes a new run object that takes over only the answer of `head()`, and prints the branch from that answer.
  - `queue.mjs`: `listAt` lists with `git ls-tree` and reads the matching files with one `readObjects` call. A name that holds CR or LF is read with `readAt`. When `readObjects` throws, every file is read with `readAt`. A file with no text is left out. `filesAt` and `texts` keep their body of today.
  - `queue.mjs`: when the index and `HEAD` hold the same ID of 40 hex digits, the uncommitted check computes the SHA-1 of `blob <length>\0` and the bytes of the working file. An equal ID means no change. In every other case the comparison of today runs.
- **Public functions:**
  - core/skills/pull-work/scripts/phase-record.mjs: recordFolder(slug, phase) -> absolute folder path - used by core/skills/pull-work/scripts/mutation-round.mjs
  - core/skills/pull-work/scripts/phase-record.mjs: readRecord(slug, phase) -> record - used by core/skills/pull-work/scripts/mutation-round.mjs
  - core/skills/pull-work/scripts/phase-record.mjs: writeRecord(slug, phase, record) -> nothing - used by core/skills/pull-work/scripts/mutation-round.mjs
  - core/skills/pull-work/scripts/phase-record.mjs: standingFor(slug, phase) -> null or { sha, reason } - used by core/skills/pull-work/scripts/phase-step.mjs
  - core/skills/pull-work/scripts/mutation-run.mjs: mutationRun(args) -> { status, stdout, stderr } - used by core/skills/pull-work/scripts/mutation-round.mjs
  - core/skills/pull-work/scripts/mutation-step-core.mjs: mutationStep(args, port) -> { code, stdout, stderr } - used by core/skills/pull-work/scripts/mutation-round.mjs
  - core/skills/queue/scripts/queue.mjs: reliefFacts() -> relief facts, null, or { code, lines } - used by core/skills/queue/scripts/relief.mjs
- **Do not:** edit `core/tools/workflow-core/tests/**`, `core/tools/workflow-check/tests/**`, `tests/home-repo-workflow/**`, or `tests/skill-review/**`; edit `gate-suites.mjs` or `queue-live-core.mjs`; change an output text or an exit code; use `git status` or `git diff` for the uncommitted check; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R226-01|R226-02|R226-03|R226-04|R226-05|R226-06|R226-07|R226-08|R226-09|R226-10|R226-11|R226-12|R226-13|R226-14|R226-15|R226-16|R226-17|R226-18|R226-19|R226-20)\]" core/tools/workflow-core/tests/acceptance/p61-s02.test.mjs core/tools/workflow-core/tests/acceptance/p61-s02-mutation.test.mjs` and `node --test --test-reporter=tap --test-concurrency=26 tests/unit/mutation-step-core.test.mjs` exit 0
- **Stop and report if:** an existing locked test needs another output; a file outside Files must change; same failure after 3 attempts
- **Lint checked:** 6 files

## S03 - This repository's full suite runs 26 test files at a time

- **Kind:** verify
- **Goal:** the `Gate` `suite` line of P61 and of every later phase file of every `Product` here runs 26 test files at a time, a `Done when` built from such a line keeps the option, and no mutation setting, skill, agent, or script holds it.
- **Depends on:** none
- **Tier:** junior - verify Card; no product file changes
- **Scenarios:**
  - R227-01 (acceptance): Given the phase files of this repository after `workflow-core` P60, `home-repo-workflow` P22, `skill-review` P17, and `workflow-check` P08, and every phase file of a `Product` that is not one of these four, when each `Gate` `suite` line is read, then it has `--test-concurrency=26` before its first test path.
  - R227-02 (acceptance): Given the same lines, when `suite-line.mjs check <slug> <PNN>` runs for each, then it exits 0, and each command of the split run holds `--test-concurrency=26`.
  - R227-03 (acceptance): Given the files under `core/`, `home/`, `language-addons/`, and `scripts/`, and the JSON files at the repository root, when their text is searched, then none outside an `Oracle` holds the option with the value 26.
  - R227-04 (acceptance): Given `phase-61.md` of `workflow-core`, when its lines that start with `- Gate wall time: ` are read, then there is exactly one, and it has the form `before <m>[, <m>...] min (<PNN>[, <PNN>...]); after <m> min`, where each part can be `not measured - <cause>`.
  - R227-05 (acceptance): Given a Phase whose `Gate` `suite` line starts with `node --test --test-concurrency=26`, when `done-when.mjs mutation calc P04 tests/unit/total.test.mjs` runs, then it prints `node --test --test-reporter=tap --test-concurrency=26 tests/unit/total.test.mjs`, and `done-when.mjs own` for a `build` Card of that Phase prints commands that each hold `--test-concurrency=26` before the first test path.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p61-s03.test.mjs`
- **Files:** none
- **Patterns:** `core/tools/workflow-core/tests/acceptance/p40-s07.test.mjs:166 - a check over the live Plans of this repository`
- **Decisions:** the option stands on the `suite` line of this phase file already. A `Done when` gets the option only from the runner prefix of that line, which `done-when.mjs` already copies. A Plan or phase file that no longer exists is no miss.
- **Public functions:** none
- **Do not:** add the option to a `Done when` by hand or remove it from one; add the option to a mutation setting, a skill, an agent, or a script; edit `gate-suites.mjs` or `done-when.mjs`
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R227-01|R227-02|R227-03|R227-04|R227-05)\]" core/tools/workflow-core/tests/acceptance/p61-s03.test.mjs` exit 0
- **Stop and report if:** a later phase file cannot carry the option; same failure after 3 attempts

## S04 - Regression cases for S05

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R226-21, R226-22, R226-23, R226-24, R127-36, R99-37
- **Restores:** R226-21, R226-22, R226-23, R226-24, R127-36, R99-37
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p61-s02-mutation.test.mjs`, `core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs`
- **Goal:** a revert keeps the file that it restores when a rename changed only the case of a name (R226, R127, R99). The finding: a revert restores the paths that the tree holds first and removes the others afterwards, so on a case-insensitive file system the removal of the new name deletes the file that was just restored. Each case below is one new test with the ID in its title. The five cases of `p61-s02-mutation.test.mjs` are added to that file and change no line of it; `p61-card-revert.test.mjs` is a new file. No case is skipped on a case-sensitive file system, where the expected result is the same. Failing inputs:
  - R226-21 (in `p61-s02-mutation.test.mjs`): `core.ignorecase=true`; `HEAD` holds `tests/unit/lower.test.mjs`; the round runs `git mv` to `tests/unit/Lower.test.mjs`, appends one line, and stages it; then `check`, then `verdict` with a gate script that breaks the Mutation Contract (exit 0 with survivors). The suite equals `HEAD` on disk, and `git status` is empty for `tests/unit`. Now the file is missing on disk.
  - R226-22 (in `p61-s02-mutation.test.mjs`): the same rename, then `verdict` with a malformed `.workflow/mutation-waivers.json` that holds `{`. Same result for the suite.
  - R226-23 (in `p61-s02-mutation.test.mjs`): the same rename, a `verdict` that ends the round with exit 0, then `open --again` with a gate script that exits 1. Same result for the suite.
  - R226-24 (in `p61-s02-mutation.test.mjs`): the folder of a suite is renamed by case only, `tests/unit/sub/a.test.mjs` to `tests/unit/Sub/a.test.mjs`, with one line appended and staged, then the breach `verdict` of R226-21. The file is on disk with its text at `HEAD`, and `git status` is empty for `tests/unit`.
  - R127-36 (in `p61-s02-mutation.test.mjs`): `HEAD` holds `tests/unit/Lower.test.mjs`; `git mv` to `tests/unit/lower.test.mjs` with fully rewritten content, staged, so that Git lists `D` plus `A`; then the breach `verdict` of R226-21. The suite equals `HEAD` on disk, and `git status` is empty for `tests/unit`.
  - R99-37 (in `p61-card-revert.test.mjs`): `core.ignorecase=true`; `HEAD` holds `src/Low.mjs`; `git mv` to `src/low.mjs` with fully rewritten content, staged, so that Git lists `D` plus `A`; then `card-check.mjs calc S01 --revert`. The file equals `HEAD` on disk, and `git status --porcelain` is empty.
- **Patterns:** `core/tools/workflow-core/tests/acceptance/p61-s02-mutation.test.mjs:270 - roundToRevert(), a round that a breach reverts`; `core/tools/workflow-core/tests/acceptance/p46-s16.test.mjs:1 - a suite that runs card-check.mjs`
- **Public functions:** none
- **Verdict:** approve
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R226-21|R226-22|R226-23|R226-24|R127-36|R99-37)\]" core/tools/workflow-core/tests/acceptance/p61-s02-mutation.test.mjs core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 2 files

## S05 - Review round 1 fix: a revert removes a path after it restored the same file on disk

- **Kind:** fix
- **Goal:** a revert removes every path that the tree does not hold before it restores the others, so a case-only rename ends with the file of `HEAD` on disk; reaches: Card Kinds: the mutation fix round Card (`Kind: fix`) through `mutation-round.mjs`, and every Kind through `card-check.mjs --revert`; lanes: every lane that runs these scripts; run modes: `verdict` with a Mutation Contract breach, `verdict` with a malformed Waiver File, `open --again` with a gate script that exits 1, and the lint stops of `open`; edge-case inputs: `core.ignorecase=true` with a staged case-only rename of a suite in both directions, a case-only rename of its folder, and a rename with rewritten content that Git lists as `D` plus `A`
- **Depends on:** S04
- **Tier:** senior - the order of a revert decides whether work is lost
- **Restores:** review - a revert restores the paths that the tree holds first and removes the others afterwards, so on a case-insensitive file system the removal of a case-only rename's new name deletes the file that was just restored; reaches: Card Kinds: the mutation fix round Card (`Kind: fix`) through `mutation-round.mjs`, and every Kind through `card-check.mjs --revert`; lanes: every lane that runs these scripts; run modes: `verdict` with a Mutation Contract breach, `verdict` with a malformed Waiver File, `open --again` with a gate script that exits 1, and the lint stops of `open`; edge-case inputs: `core.ignorecase=true` with a staged case-only rename of a suite in both directions, a case-only rename of its folder, and a rename with rewritten content that Git lists as `D` plus `A`
- **Pre-fix:** 375574f2cbe60643cc85ab2ae3ec59bd4b2c8b10
- **Files:** edit `core/skills/pull-work/scripts/mutation-round.mjs`; edit `core/skills/pull-work/scripts/card-check.mjs`
- **Patterns:** `core/skills/pull-work/scripts/mutation-round.mjs:185 - restoreGroup(), which restores before it removes`; `core/skills/pull-work/scripts/mutation-round.mjs:199 - restoreGroups(), the groups of one call`; `core/skills/pull-work/scripts/card-check.mjs:175 - revertOne() and revertEntry() below it, one status entry`
- **Decisions:**
  - `mutation-round.mjs`: for each group, the lookup runs first, then the paths that the tree does not hold are unstaged with the one `git rm` (only in `resetPaths`) and removed with `removeFile`, and only then one `git restore` restores the paths that the tree holds. This replaces the order that the S02 Decisions give.
  - When the paths take more than one group, the lookups and the removals of all groups run before the first `git restore`, because a rename can have its two names in two groups.
  - A failed `git rm` returns the whole group, before anything of that group is removed or restored. A failed lookup returns the whole group, as today. A failed `git restore` returns the paths that it was given, as today.
  - The limits of R226 stay: at most 3 Git starts for the 7 paths of a revert to `HEAD`, and at most 2 for the 4 paths of a return to the `Round base`. A path with CR or LF is still returned at once, and with no path nothing starts.
  - `card-check.mjs --revert` first handles the status entries whose path `HEAD` does not hold, then the others, each group in the order of today. Its output lines, exit code, and handling of nested repositories, renames, and ignored paths stay.
- **Public functions:** none
- **Do not:** edit `core/tools/workflow-core/tests/**`; edit `mutation-step-core.mjs`, `gate-suites.mjs`, or `core/tools/skill-review/**`; change an output text or an exit code; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R226-21|R226-22|R226-23|R226-24|R127-36|R99-37)\]" core/tools/workflow-core/tests/acceptance/p61-s02-mutation.test.mjs core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 2 files
- **Old lint errors left:** 1

## S06 - Regression cases for S07

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R226-25, R226-26, R226-27
- **Restores:** R226-25, R226-26, R226-27
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p61-s02.test.mjs`
- **Goal:** `/queue` still finds every Session of an open branch when another file name there holds a line feed (R226). The finding: the check for a line feed looks at the keys of the `filesAt` answer, but `filesAt` has already dropped that name and shifted the later texts, so the Sessions come from a damaged answer. Each case below is one new test with the ID in its title, added to the file without changing a line of it. Failing inputs:
  - R226-25: `main` is checked out with the `Feature` `export` on `calc`. The open branch `workflow/calc-p02` holds a `calc` spec that names no Session, a final Session `context-2026-12-21-0900.md`, a draft Session `context-2026-12-21-0901.md`, both tagged `calc`, and `.workflow/sessions/context-1<LF>b.md`, where `<LF>` is a line feed. `queue.mjs status` prints `- calc: draft session`. Now it prints `- calc: needs spec`.
  - R226-26: the same branch, with `.workflow/plans/a<LF>b/plan.md` in place of the Session name with a line feed. `queue.mjs status` prints `- calc: draft session`.
  - R226-27: the branch of R226-25, but `main` holds the active Relief `fix` on `calc` (route `change`, phases 1) and no `Feature`. `queue.mjs status` prints `- calc: draft session`, and `relief.mjs calc` does not list the draft Session `context-2026-12-21-0901.md`.
- **Patterns:** `core/tools/workflow-core/tests/acceptance/p61-s02.test.mjs:287 - writeTree(), which commits a file name with a line feed`; `core/tools/workflow-core/tests/acceptance/p61-s02.test.mjs:134 - a status that reads the Sessions of an open branch`
- **Public functions:** none
- **Verdict:** approve
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R226-25|R226-26|R226-27)\]" core/tools/workflow-core/tests/acceptance/p61-s02.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S07 - Review round 1 fix: a fallback check reads the damaged answer instead of the listed names

- **Kind:** fix
- **Goal:** `/queue` takes the Sessions of a branch from the `filesAt` answer only when no path that Git listed for that answer holds CR or LF; reaches: Card Kinds: none, `queue.mjs` runs outside a Card; lanes: all; run modes: `queue.mjs status` on `main` with an open leading Working Branch, for a Feature and for a Relief, and `relief.mjs <slug>`; edge-case inputs: a Session name or a Plan folder name with a line feed that sorts before a normal Session
- **Depends on:** S06, S08
- **Tier:** senior - the fallback must keep the output of every other repository state
- **Restores:** review - `sessionsOf` looks for a line feed in the keys of the `filesAt` answer, but `filesAt` has already dropped that name and shifted the later texts, so the Sessions come from a damaged answer instead of `listAt`; reaches: Card Kinds: none, `queue.mjs` runs outside a Card; lanes: all; run modes: `queue.mjs status` on `main` with an open leading Working Branch, for a Feature and for a Relief, and `relief.mjs <slug>`; edge-case inputs: a Session name or a Plan folder name with a line feed that sorts before a normal Session
- **Pre-fix:** 375574f2cbe60643cc85ab2ae3ec59bd4b2c8b10
- **Files:** edit `core/skills/queue/scripts/queue.mjs`
- **Patterns:** `core/skills/queue/scripts/queue.mjs:206 - sessionsOf() in runRepo(), the check that never sees a line feed`; `core/skills/queue/scripts/queue.mjs:142 - filesAt(), which lists the paths and then reads them`
- **Decisions:**
  - `listAt(rev, '.workflow/sessions', pattern)` of the run object uses the kept answer of `filesAt('refs/heads/<rev>')` only when none of the paths that `git ls-tree` listed for that answer holds CR or LF. The check is on the listed paths, not on the keys of the answer. In every other case `listAt` lists and reads the folder itself.
  - `filesAt` makes its listed paths known to the run object. The `{ path: text }` that its callers get stays the same, also for a name with a line feed.
  - The number of Git starts of a repository with no such name stays: the Sessions of an open branch start nothing more.
- **Public functions:**
  - core/skills/queue/scripts/queue.mjs: reliefFacts() -> relief facts, null, or { code, lines } - used by core/skills/queue/scripts/relief.mjs
- **Do not:** edit `core/tools/workflow-core/tests/**`; edit `queue-live-core.mjs` or `relief.mjs`; change an output text or an exit code; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R226-25|R226-26|R226-27)\]" core/tools/workflow-core/tests/acceptance/p61-s02.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 1 files
- **Old lint errors left:** 0

## S08 - Repair fixtures for S07

- **Kind:** test-fix
- **Scope:** fixture
- **Depends on:** none
- **Restores:** R226-25, R226-26, R226-27
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p61-s02.test.mjs`
- **Goal:** in `[R226-27]` only, the fixture commits one more plain final Session of `calc`, `context-2026-12-21-0858.md`, next to the Session with a line feed in its name. No assert line, test title, or expected value changes. The reason: a name with a line feed takes two lines of the one batch read, so the file that Git lists directly after it gets no text in the history replay and is no Session of the Relief, as before this Phase. In the present fixture that file is the final Session `context-2026-12-21-0900.md`, so the assertion on it fails on correct code (R226 "Same behavior"). The new Session sorts after `context-1<LF>b.md` and before `context-2026-12-21-0900.md`, so it takes that place.
- **Decisions:**
  - In `[R226-27]`, the line `lineFeedBranch(repo, lineFeedSession(repo));` gives way to a call of `lineFeedBranch` with the fields of `lineFeedSession(repo)`, whose `file` also runs `repo.session('context-2026-12-21-0858.md', { tags: ['calc'] })`.
  - `lineFeedBranch`, `lineFeedSession`, `assertDraftSession`, `[R226-25]`, and `[R226-26]` stay unchanged.
  - The test asserts nothing about `context-2026-12-21-0858.md`. A short comment can give the reason for it.
- **Public functions:** none
- **Verdict:** approve
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R226-25|R226-26|R226-27)\]" core/tools/workflow-core/tests/acceptance/p61-s02.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; an assert line must change; same failure after 3 attempts
- **Lint checked:** 1 files

## S09 - Regression cases for S10

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R99-38, R99-39, R99-40, R99-41, R99-42, R99-43
- **Restores:** R99-38, R99-39, R99-40, R99-41, R99-42, R99-43
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs`
- **Goal:** `card-check.mjs --revert` keeps every file that it restores, also when another change holds a case variant of its name (R99). The finding: the revert orders whole status entries, so a rename restores its source before a later entry removes or moves a case variant of that source, and the restored file is gone while the script prints `reverted:` and exits 0. Each case below is one new test with the ID in its title, added without changing a line of the file. Every case sets `core.ignorecase=true`, runs `card-check.mjs calc S01 --revert`, and expects exit 0. No case is skipped on a case-sensitive file system, where the expected result is the same. Each fixture file holds about 12 lines of text that differ per file, so that Git lists the renames as stated. Failing inputs, each with the `git status --porcelain --untracked-files=all` of the fixture, the paths of the `reverted:` lines in their order, and the state after the revert:
  - R99-38: `git mv src/Low.mjs src/other.mjs`, then a new untracked `src/low.mjs` with unrelated content. Status `R  src/Low.mjs -> src/other.mjs`, `?? src/low.mjs`. Reverted: `src/Low.mjs`, `src/low.mjs`, `src/other.mjs`. After: `src/Low.mjs` equals `HEAD` on disk, and `git status` is empty.
  - R99-39: `git mv src/Low.mjs src/a.mjs`, then a new `src/low.mjs` with unrelated content, staged with `git add`. Status `R  src/Low.mjs -> src/a.mjs`, `A  src/low.mjs`. Reverted: `src/Low.mjs`, `src/a.mjs`, `src/low.mjs`. After: as in R99-38.
  - R99-40: `git mv src/Low.mjs .workflow/plans/calc/note.md`, then a new untracked `src/low.mjs` with unrelated content. Status `R  src/Low.mjs -> .workflow/plans/calc/note.md`, `?? src/low.mjs`. Reverted: `src/Low.mjs`, `src/low.mjs`. After: `src/Low.mjs` equals `HEAD` on disk, and `git status` is exactly `A  .workflow/plans/calc/note.md`.
  - R99-41: `git mv src/Low.mjs src/a.mjs`, then `git mv src/b.mjs src/low.mjs`. Status `R  src/Low.mjs -> src/a.mjs`, `R  src/b.mjs -> src/low.mjs`. Reverted: `src/Low.mjs`, `src/a.mjs`, `src/b.mjs`, `src/low.mjs`. After: `src/Low.mjs` and `src/b.mjs` equal `HEAD` on disk, and `git status` is empty.
  - R99-42: `HEAD` holds `src/Sub/a.mjs`; `git mv src/Sub src/other`, then a new untracked `src/sub/a.mjs` with unrelated content. Status `R  src/Sub/a.mjs -> src/other/a.mjs`, `?? src/sub/a.mjs`. Reverted: `src/Sub/a.mjs`, `src/other/a.mjs`, `src/sub/a.mjs`. After: `src/Sub/a.mjs` equals `HEAD` on disk, and `git status` is empty.
  - R99-43: S02 is also `in progress` with `Files: edit src/z.mjs`; `git mv src/Low.mjs src/a.mjs`, `git mv src/z.mjs src/low.mjs`, then one line is appended to `src/low.mjs` and not staged. Status `R  src/Low.mjs -> src/a.mjs`, `RM src/z.mjs -> src/low.mjs`. Reverted: `src/Low.mjs`, `src/a.mjs`, `src/low.mjs`. After: `src/Low.mjs` equals `HEAD` on disk, `src/z.mjs` holds its `HEAD` text plus the appended line, and `git status` is exactly ` M src/z.mjs`.
- **Decisions:**
  - Today every case gives the same `reverted:` lines and exit 0 with the file of `HEAD` missing on disk, so each case must fail on the disk content or on `git status`.
  - No case asserts the letter case of a folder name on disk or that `src/other` is gone, because an empty folder can stay.
  - R99-43 has its own plan and phase text with S02; the shared fixture text of the file stays unchanged.
- **Patterns:** `core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs:1 - the fixture and the run of R99-37`
- **Public functions:** none
- **Verdict:** approve
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R99-38|R99-39|R99-40|R99-41|R99-42|R99-43)\]" core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S10 - Review round 2 fix: a revert restores a path before it has done every removal and move-back

- **Kind:** fix
- **Goal:** `card-check.mjs --revert` does every move-back and every removal before it restores the first path; reaches: Card Kinds: every Kind, because the script reads no `Kind`; lanes: `standard` and `small`; run modes: `card-check.mjs --revert` only; edge-case inputs on a file system that ignores case: (a) a file of `HEAD` renamed elsewhere plus a new untracked case variant of its old name; (b) the same with the variant staged; (c) the file renamed into the ignored plan folder plus a new case variant, staged or untracked; (d) two renames, where the new name of the second is a case variant of the source of the first; (e) a folder renamed elsewhere plus a new file in a case variant of the old folder; (f) the case variant is the new name of a file of another running Card
- **Depends on:** S09
- **Tier:** senior - the order of a revert decides whether work is lost, also that of another running Card
- **Restores:** review - `card-check.mjs --revert` orders whole status entries, not paths, so a rename restores its source before a later removal or move-back takes the file that was just restored; reaches: Card Kinds: every Kind, because the script reads no `Kind`; lanes: `standard` and `small`; run modes: `card-check.mjs --revert` only; edge-case inputs on a file system that ignores case: (a) a file of `HEAD` renamed elsewhere plus a new untracked case variant of its old name; (b) the same with the variant staged; (c) the file renamed into the ignored plan folder plus a new case variant, staged or untracked; (d) two renames, where the new name of the second is a case variant of the source of the first; (e) a folder renamed elsewhere plus a new file in a case variant of the old folder; (f) the case variant is the new name of a file of another running Card
- **Pre-fix:** 6c592417ac1149b457f3da81346c18c90d76a154
- **Files:** edit `core/skills/pull-work/scripts/card-check.mjs`
- **Patterns:** `core/skills/pull-work/scripts/card-check.mjs:175 - removalsFirst(), which orders whole entries`; `core/skills/pull-work/scripts/card-check.mjs:197 - revertEntry(), the rules for the two paths of a rename`; `core/skills/pull-work/scripts/mutation-round.mjs:204 - restoreGroups(), which removes everything before the first restore`
- **Decisions:**
  - These Decisions replace the `card-check.mjs` order that the S05 Decisions give.
  - `--revert` works on single paths, not on whole status entries. A rename gives its new path and its source, and each one is judged on its own.
  - The order is: first every move-back of a file whose source only is ignored (`git mv -f`), then every path that `HEAD` does not hold, last every path that `HEAD` holds.
  - When only the new path of a rename is ignored, only its source is reverted, in the last step. When both are ignored, nothing happens.
  - A path that touches a nested repository is still only unstaged. This includes a rename whose ignored source would otherwise give a move-back.
  - The output lines, their sorting, and the exit codes stay the same.
- **Public functions:** none
- **Do not:** edit `core/tools/workflow-core/tests/**`; edit `mutation-round.mjs` or `mutation-step-core.mjs`; change an output text or an exit code; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R99-38|R99-39|R99-40|R99-41|R99-42|R99-43)\]" core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 1 files
- **Old lint errors left:** 1

## S11 - Regression cases for S12

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R99-44, R99-45, R99-46, R99-47, R99-48, R99-49, R99-50, R99-51, R99-52, R99-53, R99-54, R99-55, R99-56, R99-57, R99-58, R99-59
- **Restores:** R99-44, R99-45, R99-46, R99-47, R99-48, R99-49, R99-50, R99-51, R99-52, R99-53, R99-54, R99-55, R99-56, R99-57, R99-58, R99-59
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs`
- **Goal:** `card-check.mjs --revert` keeps the files of another running Card and finishes, also when another change holds the place on disk that a step needs, or when that place is missing (R99). The findings: a move-back runs `git mv -f <new path> <source>` without a look at what stands at the source, so it overwrites a file of another Card or lands inside a folder; a step that cannot act on its place throws, so the revert ends early with exit 1 and no output; and a move-back of a rename that is not staged leaves the source as a staged deletion. Each case below is one new test with the ID in its title, added without changing a line of the file. Failing inputs:
  - R99-44: S02 `src/Low.mjs`, `src/b.mjs`. `git mv src/Low.mjs src/a.mjs`; `git mv src/b.mjs src/low.mjs`; one unstaged line appended to `src/low.mjs`. Status `R  src/Low.mjs -> src/a.mjs`, `RM src/b.mjs -> src/low.mjs`. Reverted: `src/a.mjs`. After: `src/low.mjs` holds the text of b plus the line, and `src/a.mjs` is gone; assert nothing about `src/Low.mjs` or the status after. Now `src/low.mjs` holds the text of Low.
  - R99-45: S02 `src/z.mjs`. `git mv src/z.mjs src/a.mjs`; a new `src/z.mjs` with other text. Status `R  src/z.mjs -> src/a.mjs`, `?? src/z.mjs`. Reverted: `src/a.mjs`. After: `src/z.mjs` holds the new text, and the status is exactly ` M src/z.mjs`. Now the new text is lost.
  - R99-46: S02 `lib/z.mjs`. `git mv lib src/lib`; `src/own.mjs` changed; a new `src/new.mjs`. Status `R  lib/z.mjs -> src/lib/z.mjs`, ` M src/own.mjs`, `?? src/new.mjs`. Reverted: `src/lib/z.mjs`, `src/new.mjs`, `src/own.mjs`. After: `lib/z.mjs` and `src/own.mjs` equal `HEAD`, and the status is empty. Now it crashes and reverts nothing.
  - R99-47: no S02; `HEAD` holds `.workflow/plans/calc/notes/t.md`. `git mv .workflow/plans/calc/notes src/notes`; `src/own.mjs` changed. Reverted: `src/notes/t.md`, `src/own.mjs`. After: both files equal `HEAD`, and the status is empty. Now it crashes and reverts nothing.
  - R99-48: S02 `lib/z.mjs`. `git mv lib/z.mjs src/z.mjs`; the folder `lib` deleted; a new file `lib`. Status `R  lib/z.mjs -> src/z.mjs`, `?? lib`. Reverted: `lib`, `src/z.mjs`. After: `lib/z.mjs` equals `HEAD`, and the status is empty. Now it crashes and reverts nothing.
  - R99-49: S02 `src/z`, a file. `git mv src/z src/a`; a new `src/z/new.mjs`. Status `R  src/z -> src/a`, `?? src/z/new.mjs`. Reverted: `src/a`, `src/z/new.mjs`. After: `src/z` equals `HEAD`, and the status is empty. Now the status is `R  src/z -> src/z/a`.
  - R99-50: S02 `src/z`. `git mv src/z src/t`; `mkdir src/z`; `git mv src/t src/z/index`. Status `R  src/z -> src/z/index`. Reverted: `src/z/index`. After: `src/z` equals `HEAD`, and the status is empty. Now it crashes and reverts nothing.
  - R99-51: S02 `src/z`, `src/b`. `git mv src/z src/a`; `mkdir src/z`; `git mv src/b src/z/b`. Status `R  src/z -> src/a`, `R  src/b -> src/z/b`. Reverted: `src/a`, `src/z/b`. After: `src/z` and `src/b` equal `HEAD`, and the status is empty. Now the status is `R  src/z -> src/z/a`.
  - R99-52: S02 `src/z`, `src/d/y`. `git mv src/z src/t`; `mkdir src/z`; `git mv src/d/y src/z/y`; the empty `src/d` deleted; `git mv src/t src/d`. Status `R  src/z -> src/d`, `R  src/d/y -> src/z/y`. Reverted: `src/d`, `src/z/y`. After: `src/z` and `src/d/y` equal `HEAD`, and the status is empty. Now it crashes and leaves the first file at `src/z/d`.
  - R99-53: S02 `src/z`, `src/z/`. `git mv src/z src/a`; a new `src/z/s2.mjs`. Status `R  src/z -> src/a`, `?? src/z/s2.mjs`. Reverted: `src/a`. After: `src/z/s2.mjs` is unchanged, and `src/z/a` and `src/a` do not exist; assert nothing about the status after. Now a stray `src/z/a` exists.
  - R99-54: S02 `src/z.mjs`. `git mv src/z.mjs src/a.mjs`; `src/a.mjs` deleted; `src/own.mjs` changed. Status `RD src/z.mjs -> src/a.mjs`, ` M src/own.mjs`. Reverted: `src/a.mjs`, `src/own.mjs`. After: `src/z.mjs` and `src/own.mjs` equal `HEAD`, and the status is empty. Now it crashes and reverts nothing.
  - R99-55: S02 `src/z.mjs`. `src/z.mjs` renamed to `src/a.mjs` on disk only; `git add -N src/a.mjs`. Status ` R src/z.mjs -> src/a.mjs`. Reverted: `src/a.mjs`. After: `src/z.mjs` equals `HEAD`, and the status is empty. Now the status is `DA src/z.mjs`.
  - R99-56: S02 `src/z`. `git mv src/z src/a`; `git init src/z`; a new `src/z/f.txt`. Status `R  src/z -> src/a`, `?? src/z/`. Expected: exit 1, `reverted: src/a`, `Left in place: src/z/`. After: `src/z` holds only `.git` and `f.txt`, and `src/a` is gone. Now a stray `src/z/a` stands in the nested repository.
  - R99-57: S02 `lib/z.mjs`. `git mv lib/z.mjs src/a.mjs`; `git init lib`; a new `lib/f.txt`. Status `R  lib/z.mjs -> src/a.mjs`, `?? lib/`. Expected: exit 1, `reverted: src/a.mjs`, `Left in place: lib/`. After: `lib` holds only `.git` and `f.txt`. Now a stray `lib/z.mjs` stands in the nested repository.
  - R99-58: no S02. A new `src/x`, `git add src/x`; `src/x` deleted; a new `src/x/y.mjs`; `src/own.mjs` changed. Status ` M src/own.mjs`, `AD src/x`, `?? src/x/y.mjs`. Reverted: `src/own.mjs`, `src/x`, `src/x/y.mjs`. After: `src/own.mjs` equals `HEAD`, and the status is empty. Now it crashes.
  - R99-59: S02 `src/z.mjs`. `git mv src/z.mjs src/a`; `src/a` deleted; a new `src/a/x.mjs`. Status `RD src/z.mjs -> src/a`, `?? src/a/x.mjs`. Reverted: `src/a`, `src/a/x.mjs`. After: `src/z.mjs` equals `HEAD`, and the status is empty. Now it crashes and reverts nothing.
- **Decisions:**
  - Every case sets `core.ignorecase=true` and runs `card-check.mjs calc S01 --revert`. S01 has `Files: edit src/own.mjs`. S02 is `in progress` with `edit` entries for the paths given, except in the cases with no S02.
  - Every case expects exit 0, empty stderr, and exactly the stated `reverted:` lines in their order, except R99-56 and R99-57, which expect exit 1 and the lines stated there.
  - Each fixture file holds about 12 lines of text that differ per file, so that Git lists the renames as stated. Each case with a stated status asserts it on the fixture before the revert, read with `git status --porcelain --untracked-files=all`.
  - "Crashes" means exit 1, empty stdout, and an uncaught error. "The status" after the revert is read with the same command.
  - The target folder of a `git mv` exists before it runs, for example `src` in R99-48 and R99-57.
  - `revertCase` stays unchanged. Because several cases need a delete, a `mkdir`, a rename on disk, or exit 1, a second helper stands next to it.
- **Patterns:** `core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs:1 - the fixture and the runs of R99-38 to R99-43`
- **Public functions:** none
- **Verdict:** approve
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R99-44|R99-45|R99-46|R99-47|R99-48|R99-49|R99-50|R99-51|R99-52|R99-53|R99-54|R99-55|R99-56|R99-57|R99-58|R99-59)\]" core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S12 - Review round 3 fix: a revert step acts on a place on disk that another change holds, or that is missing

- **Kind:** fix
- **Goal:** `card-check.mjs --revert` never overwrites or displaces a file of another running Card or of a nested repository, and it finishes every step whatever stands on disk; reaches: Card Kinds: every Kind, because the script reads no `Kind`; lanes: `standard` and `small`, in `small` through a file moved out of the plan folder; run modes: `card-check.mjs --revert` only; edge-case inputs: (a) a case variant of the source, which belongs to another Card, stands at the source; (b) the other Card wrote its file again after the rename; (c) a folder with a new file of this Card stands at the source; (d) a folder with a file of the other Card stands there; (e) a second move-back starts inside a folder at the source of the first; (f) a nested repository stands at the source or at a folder above it; (g) the folder of the source is gone; (h) the same for a folder inside the plan folder; (i) a new file stands where the folder of the source was; (j) the file was moved into a folder that has its own old name; (k) two move-backs each need the place of the other; (l) the moved file was deleted, or a folder replaced it; (m) with no move-back, a staged new file was replaced on disk by a folder with a new file; (n) a rename on disk followed by `git add -N <new path>`
- **Depends on:** S11
- **Tier:** senior - the revert touches files of another running Card and the index
- **Restores:** review - a move-back runs `git mv -f <new path> <source>` without a look at what stands at the source, so it overwrites a file of another running Card, or puts the moved file inside a folder or a nested repository that stands there; one step that cannot act on its place on disk throws, so the revert ends early, prints no `reverted:` line, and exits 1; a move-back of a rename that is not staged also moves the intent-to-add index entry onto the source, so the file is left as a staged deletion; reaches: Card Kinds: every Kind, because the script reads no `Kind`; lanes: `standard` and `small`, in `small` through a file moved out of the plan folder; run modes: `card-check.mjs --revert` only; edge-case inputs: (a) a case variant of the source, which belongs to another Card, stands at the source; (b) the other Card wrote its file again after the rename; (c) a folder with a new file of this Card stands at the source; (d) a folder with a file of the other Card stands there; (e) a second move-back starts inside a folder at the source of the first; (f) a nested repository stands at the source or at a folder above it; (g) the folder of the source is gone; (h) the same for a folder inside the plan folder; (i) a new file stands where the folder of the source was; (j) the file was moved into a folder that has its own old name; (k) two move-backs each need the place of the other; (l) the moved file was deleted, or a folder replaced it; (m) with no move-back, a staged new file was replaced on disk by a folder with a new file; (n) a rename on disk followed by `git add -N <new path>`
- **Pre-fix:** ff79aeb9bcf8c1e33ed0dbfb4f5f9b5a57c9ba59
- **Files:** edit `core/skills/pull-work/scripts/card-check.mjs`
- **Patterns:** `core/skills/pull-work/scripts/card-check.mjs:190 - revertWork(), which finds the move-backs`; `core/skills/pull-work/scripts/card-check.mjs:204 - revertAll(), the present order`; `core/skills/pull-work/scripts/mutation-round.mjs:154 - removeFile(), which skips a folder`
- **Decisions:**
  - These Decisions replace the order that the S10 Decisions give. Everything else of the S10 Decisions stays.
  - The order has four steps. First, every move-back's file is taken away from its new path into a temp folder inside the Git folder, and the new path is dropped from the index. Second, every removal runs. Third, every move-back's file is put at its source. Last, every path that `HEAD` holds is restored.
  - The file itself is moved, not its text, so its mode, a symlink, and unstaged edits stay. The temp folder is removed at the end of a revert that ran to its end. After an error, every file that was taken away and not yet put back or dropped stays in it, so that no work is lost.
  - A source is free when all of these hold: it touches no nested repository; no file stands at it as the file system finds it, so a case variant counts; no file stands at a folder above it; and a folder at it holds no file at any depth.
  - When the source is free, missing folders are created and an empty folder at the source is removed. The source gets the index entry of the new path, unless the index already holds exactly that source path; paths below it do not count. When no file stood at the new path any more, the source gets the staged content.
  - When the source is not free, what stands there stays untouched, and the file that was taken away is dropped (R99 Isolation and Nested repository). The index entry of the source goes back to `HEAD`, unless the index holds a path that takes its place: a case variant, or a path above or below it.
  - A removal deletes only when something that is not a folder stands at the path. Otherwise it only unstages.
  - The new path of a move-back prints `reverted:` in both cases. The output texts, their sorting, and the exit codes stay the same.
- **Public functions:** none
- **Do not:** edit `core/tools/workflow-core/tests/**`; edit `mutation-round.mjs`, `mutation-step-core.mjs`, or `core/tools/skill-review/**`; change an output text or an exit code; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R99-44|R99-45|R99-46|R99-47|R99-48|R99-49|R99-50|R99-51|R99-52|R99-53|R99-54|R99-55|R99-56|R99-57|R99-58|R99-59)\]" core/tools/workflow-core/tests/acceptance/p61-card-revert.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 1 files
- **Old lint errors left:** 1

## S13 - Review round 4 fix: a header comment contradicts the behavior of the script

- **Kind:** fix
- **Goal:** the header comment of `card-check.mjs` states which moved files a revert puts back, as the code does it; reaches: Card Kinds: every Kind, because the script reads no `Kind`; lanes: `standard` and `small`; run modes: `card-check.mjs --revert` only; edge-case inputs described wrongly: (a) a file moved out of another running Card's `Files` or the plan folder, old place free; (b) the same, old place taken; (c) a file moved into another running Card's `Files` or the plan folder, old place free or taken
- **Depends on:** none
- **Tier:** junior - one comment, no code
- **Restores:** review - the header comment of `card-check.mjs` says that a file moved into an ignored path goes back, but the script moves back only a file that was moved out of one; reaches: Card Kinds: every Kind, because the script reads no `Kind`; lanes: `standard` and `small`; run modes: `card-check.mjs --revert` only; edge-case inputs described wrongly: (a) a file moved out of another running Card's `Files` or the plan folder, old place free; (b) the same, old place taken; (c) a file moved into another running Card's `Files` or the plan folder, old place free or taken
- **Pre-fix:** 2ed4486d6ba5b7b5281699180eb32c621213fe54
- **Files:** edit `core/skills/pull-work/scripts/card-check.mjs`
- **Patterns:** `core/skills/pull-work/scripts/card-check.mjs:5 - the --revert paragraph of the header comment`
- **Decisions:**
  - Only the last sentence of the `--revert` paragraph of the header comment changes. It starts with "A file moved into" at the end of line 8. No code line and no other comment changes.
  - Its new text is: "A file moved out of an ignored path goes back to where it was; when that place is taken, the moved file is deleted. A file moved into an ignored path stays there, and only its old path is restored."
  - The comment keeps its indent and its line width of at most 120 characters.
- **Public functions:** none
- **Do not:** edit `core/tools/workflow-core/tests/**`; change a line of code; add a dependency
- **Done when:** `git diff --check HEAD -- core/skills/pull-work/scripts/card-check.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Lint checked:** 1 files
- **Old lint errors left:** 1

## S14 - Late Fix round 1: the test files of a gate repository with options do not name their run log

- **Kind:** fix
- **Late Fix:** round 1
- **Pre-fix:** 6bf02445368f9fd1d2119b3a8436f25608e16442
- **Goal:** the four broken cases of `p38-s03.test.mjs` pass unchanged. They read the path of the run log from the text of a test file that `tests()` wrote. Since S01 that text finds the log when it runs and holds no path, so the cases stop at `the test file names its log`.
- **Depends on:** none
- **Tier:** junior - one branch in one helper
- **Restores:** R170-38, R170-40, R170-41, R170-43 in `core/tools/workflow-core/tests/acceptance/p38-s03.test.mjs`
- **Files:** edit `core/tools/workflow-core/support/gate-repo.mjs`
- **Patterns:** `core/tools/workflow-core/support/gate-repo.mjs:67 - tests(), which writes the test files`; `core/tools/workflow-core/tests/acceptance/p38-s03.test.mjs:25 - logPath(), the reader of the path`
- **Decisions:**
  - `gateRepo()` with any option value makes its own repository and no copy. The test files that `tests()` writes there name their log in their text again, as before this Phase: the line `import { appendFileSync } from 'node:fs';`, the line `import { test } from 'node:test';`, then `appendFileSync(<log>, <path line>);`, where `<log>` is `JSON.stringify` of the absolute path `<repository folder>.runs.log` and `<path line>` is `JSON.stringify` of the path and a line feed.
  - The default repository, that is the template and each copy of it, keeps the text of S01, which walks up to the folder that holds `.git`. So its text is the same in every copy.
  - For a repository with options this replaces the S01 Decision that a test file finds its log when it runs. Every other S01 Decision stays.
  - `gateOver` learns from its caller which of the two texts it writes. The exports, their arguments, and the returned object stay.
  - The file is test support outside every `Oracle` and no production module, so the Card lists no public function.
- **Public functions:** none
- **Do not:** edit any file under `core/tools/workflow-core/tests/**`, `core/tools/workflow-check/tests/**`, `tests/home-repo-workflow/**`, or `tests/skill-review/**`; edit `harness.mjs`; add a Git start; add a dependency
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R170-37|R170-38|R170-39|R170-40|R170-41|R170-42|R170-43)\]" core/tools/workflow-core/tests/acceptance/p38-s03.test.mjs` and `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R225-01|R225-02|R225-03|R225-04|R225-05|R225-06|R225-07|R225-08|R225-09|R225-10|R225-11|R225-12|R225-13|Q-no-repeated-setup-in-tests)\]" core/tools/workflow-core/tests/acceptance/p61-s01.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
- **Lint checked:** 1 files
- **Old lint errors left:** 0

## S15 - Repair fixtures for S03

- **Kind:** test-fix
- **Scope:** fixture
- **Late Fix:** round 1
- **Pre-fix:** 6bf02445368f9fd1d2119b3a8436f25608e16442
- **Goal:** `p61-s03.test.mjs` no longer spells the name of a mutation tool. `[R126-12]` in `core/tools/workflow-core/tests/acceptance/p18-s01.test.mjs` allows no such name in any file under `core/`, and line 103 of `p61-s03.test.mjs` holds one in the list of files that the search of `[R227-03]` must have read.
- **Depends on:** none
- **Tier:** senior - applied by `test-author` in Fixture Repair
- **Restores:** R227-03; the broken case is `[R126-12]` in `core/tools/workflow-core/tests/acceptance/p18-s01.test.mjs`
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p61-s03.test.mjs`
- **Files:** none
- **Patterns:** `core/tools/workflow-core/tests/acceptance/p18-s01.test.mjs:8 - tool names that are built from parts`
- **Decisions:**
  - In `[R227-03]`, the third name of the list `known` is built from parts, so that no line of the file spells the tool name. Its value at run time stays the same file name, and the case still checks that the search read that file.
  - A short comment can give the reason (R126). It does not spell the name either.
  - Every assert line, every test title, and every other line stay byte-identical.
- **Public functions:** none
- **Verdict:** approve
- **Do not:** drop the name from the list; edit `p18-s01.test.mjs` or another file; change what a case expects
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R227-03)\]" core/tools/workflow-core/tests/acceptance/p61-s03.test.mjs` and `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R126-12)\]" core/tools/workflow-core/tests/acceptance/p18-s01.test.mjs` exit 0
- **Stop and report if:** a file outside `Acceptance tests` must change; an assert line must change; same failure after 3 attempts
- **Lint checked:** 1 files
