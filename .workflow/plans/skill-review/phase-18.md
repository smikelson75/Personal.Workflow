# P18 - A failed check puts every planned path back

- **Outcome:** when a check fails, `/fix-cause` prints `check-failed: C<nn>: <reason>` and every planned path is as it was at `HEAD`, also when the edit is a staged rename that changed only letter case, or when a folder stands at a planned new file.
- **Covers:** R70 (the edit is restored after a failed check)
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only.
  - `fix-commit` restores only the paths its plan names; any other changed path is kept.
  - The output lines and exit codes of `fix-commit` stay the same.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R70-24]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: not applicable - no Card adds or changes a rule about `git status --porcelain`, a clean tree, or a reverted Card; S02 makes the code follow the present R70
  - Path case: S02
- **Product Map:** none
- **Old lint errors:** 1 in 1 files; in Cards: none; cleanup Cards: S01 (core/tools/skill-review/src/fix-commit.mjs, 1)
- **Modules:**
  - Made private: none
  - Split: none
  - Wide, not split: none
- **Card Check:** 2 Cards checked (S01, S02); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-concurrency=26 "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/unit/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace skill-review P18` R70-24 R70-25
  - lock: `git diff --exit-code <Tests locked> -- tests/skill-review`
  - mutation: stryker-node-esm (node-esm)

## S01 - Clean up lint errors in core/tools/skill-review/src/fix-commit.mjs

- **Kind:** fix
- **Goal:** `core/tools/skill-review/src/fix-commit.mjs` passes the lint rule below with the same behavior.
- **Depends on:** none
- **Tier:** junior - one parameter list and its calls, all pinned, no behavior change
- **Restores:** cleanup - old lint errors in core/tools/skill-review/src/fix-commit.mjs
- **Files:** edit `core/tools/skill-review/src/fix-commit.mjs`
- **Suites:** `tests/skill-review/p12-s06.test.mjs`, `tests/skill-review/p12-s15.test.mjs`, `tests/skill-review/p12-s16.test.mjs`, `tests/skill-review/p12-s17.test.mjs`, `tests/skill-review/p16-s07.test.mjs`
- **Old lint fixes:**
  - core/tools/skill-review/src/fix-commit.mjs:89 max-params - Function 'refuse' has too many parameters (5). Maximum allowed is 4.
- **Patterns:** `core/tools/skill-review/src/fix-commit.mjs:89 - refuse(), the function to change`; `core/tools/skill-review/src/fix-commit.mjs:112 - isPlanned in fixCommitCommand(), the place of the new constant`
- **Decisions:**
  - The signature becomes `refuse({ root, env, id, isPlanned }, reason)`. Its two body lines stay.
  - In `fixCommitCommand`, the line `const run = { root, env, id, isPlanned };` stands directly after the `const isPlanned = ...` line. Every call `refuse(root, env, id, isPlanned, <reason>)` becomes `refuse(run, <reason>)` with its reason unchanged.
- **Public functions:**
  - `core/tools/skill-review/src/fix-commit.mjs`: `fixCommitCommand(args, env, cwd)` -> `{ lines, code }` - used by `core/tools/skill-review/src/cli.mjs`
- **Do not:** edit `tests/skill-review/**`; change `restore()`, an output text, or an exit code; add an export, a lint exception, or a dependency
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 tests/skill-review/p12-s06.test.mjs tests/skill-review/p12-s15.test.mjs tests/skill-review/p12-s16.test.mjs tests/skill-review/p12-s17.test.mjs tests/skill-review/p16-s07.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong or must change; same failure after 3 attempts
- **Lint checked:** 1 files

## S02 - A failed check restores a case-only rename and gets past a folder at a planned new file

- **Kind:** build
- **Goal:** Defect: restore() in core/tools/skill-review/src/fix-commit.mjs does not put the planned edit back in two cases, which breaks R70 (on a failed check the edit is restored and check-failed is printed). Case 1, line 47: on a file system that ignores letter case (Windows), a staged rename of Low.mjs to low.mjs with rewritten content is listed as two paths. restore() checks out Low.mjs, then deletes low.mjs, which is the same file on disk. Actual: the file is missing and git status shows it as deleted. Expected: Low.mjs is back with its HEAD content. Case 2, line 52: a planned new file is staged, and a folder now stands at its path. Actual: rmSync throws ERR_FS_EISDIR, restore() ends early, and later planned paths keep their edits. Expected: no crash, every other planned path is restored, and the check-failed line is printed. card-check.mjs --revert had the same two faults and was fixed in workflow-core P61 (Cards S05, S10, S12), so use it as the pattern
- **Depends on:** S01
- **Tier:** junior - one function, with its order and its folder check pinned from an existing pattern
- **Scenarios:**
  - R70-24 (acceptance): Given `core.ignorecase` true, a planned staged rename of `core/skills/incubate/Low.mjs` to `core/skills/incubate/low.mjs` with rewritten content that Git lists as `D` plus `A`, and an edit of the planned `SKILL.md` that makes a suite fail, when `fix-commit` runs for C05, then it prints `check-failed: C05: test suite failed` and exits 1, the folder holds `Low.mjs` with its content of `HEAD`, `SKILL.md` is restored, `git status` is empty, there is no commit, and C05 stays confirmed (failure)
  - R70-25 (acceptance): Given a planned staged new file `core/skills/incubate/A-new.mjs` at whose path a folder with the unplanned file `kept.txt` now stands, a second planned staged new file `z-new.mjs`, and an edit of the planned `SKILL.md` that makes a suite fail, when `fix-commit` runs for C05, then it prints `check-failed: C05: test suite failed` and exits 1, `SKILL.md` is restored, `z-new.mjs` is gone, `kept.txt` is unchanged, `git status` lists only `?? core/skills/incubate/A-new.mjs/kept.txt`, there is no commit, and C05 stays confirmed (failure)
- **Acceptance tests:** `tests/skill-review/p18-s02.test.mjs`
- **Files:** edit `core/tools/skill-review/src/fix-commit.mjs`
- **Patterns:** `core/tools/skill-review/src/fix-commit.mjs:46 - restore(), the function to change`; `core/skills/pull-work/scripts/card-check.mjs:156 - statAt() and isFileAt() below it, the check for something that is not a folder`; `core/skills/pull-work/scripts/card-check.mjs:309 - revertAll(), which removes every path that HEAD does not hold before it restores the paths that HEAD holds`
- **Decisions:**
  - `restore(root, env, paths)` keeps its signature and works in two steps. It first finds, for every path, whether `HEAD` holds it, with the present `git cat-file -e HEAD:<path>` call and before anything changes.
  - Step 1 takes every path that `HEAD` does not hold, in the given order: the present `git reset -q HEAD -- :(literal)<path>`, then `rmSync(file, { force: true })`, only when something that is not a folder stands at the path.
  - Step 2 takes every path that `HEAD` holds, in the given order: the present `git reset`, then the present `git checkout HEAD -- :(literal)<path>`.
  - With Git's `core.ignorecase` `true`, two paths that differ only in letter case are the same file on disk. For this reason all of step 1 runs before step 2. A comment on `restore()` says this.
  - A new private function `isFileAt(file)` in `fix-commit.mjs` uses `lstatSync`. It returns `false` for a folder and for the errors `ENOENT` and `ENOTDIR`, and it throws every other error. `card-check.mjs` belongs to another Product, so nothing is imported from it.
  - A folder at a planned new file is only unstaged and is never deleted, because its files are not planned paths.
- **Public functions:**
  - `core/tools/skill-review/src/fix-commit.mjs`: `fixCommitCommand(args, env, cwd)` -> `{ lines, code }` - used by `core/tools/skill-review/src/cli.mjs`
- **Do not:** edit `tests/skill-review/**` or `core/skills/pull-work/**`; make `rmSync` recursive; change `changedPaths()`, `plannedMatcher()`, an output text, or an exit code; add an export or a dependency
- **Done when:** `node --test --test-reporter=tap --test-concurrency=26 --test-name-pattern="\[(R70-24|R70-25)\]" tests/skill-review/p18-s02.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong or must change; same failure after 3 attempts
- **Lint checked:** 1 files
