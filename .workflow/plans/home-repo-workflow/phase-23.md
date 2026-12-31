# P23 - The Update Script keeps files whose names change only in letter case

- **Outcome:** after an update that reports success, a Home Repo on a file system that ignores letter case holds every file the source ships, also when the name of a file or a folder changed only in letter case, and files the source no longer ships are deleted.
- **Covers:** R36 (mirror, file and folder names that change only in letter case)
- **Invariants:**
  - `scripts/update-home.mjs` imports only `node:` built-in modules and needs no network access.
  - A file that the Update Script did not install is never created, modified, or deleted.
  - No unit suite imports `scripts/update-home.mjs`; acceptance tests cover it by running the script.
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R36-26]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: not applicable - no Card adds or changes a rule about `git status --porcelain`, a clean tree, or a reverted Card
  - Path case: not applicable - no Card compares paths reported by Git
- **Product Map:** none
- **Old lint errors:** 6 in 1 files; in Cards: none; cleanup Cards: S01 (scripts/update-home.mjs, 6)
- **Modules:**
  - Made private: none
  - Split: none
  - Wide, not split: none
- **Card Check:** 2 Cards checked (S01, S02); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap --test-concurrency=26 "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace home-repo-workflow P23` R36-26 R36-27 R36-28 R36-29 R36-30 R36-31 R36-32 R36-33
  - lock: `git diff --exit-code <Tests locked> -- tests/home-repo-workflow`
  - mutation: stryker-node-esm (node-esm)

## S01 - Clean up lint errors in scripts/update-home.mjs

- **Kind:** fix
- **Goal:** `scripts/update-home.mjs` passes the lint rules below with the same behavior.
- **Depends on:** none
- **Tier:** junior - every new function and its place is pinned, no behavior change
- **Restores:** cleanup - old lint errors in scripts/update-home.mjs
- **Files:** edit `scripts/update-home.mjs`
- **Suites:** `core/tools/workflow-core/tests/acceptance/p07-s03.test.mjs`, `core/tools/workflow-core/tests/acceptance/p25-s03.test.mjs`, `tests/home-repo-workflow/p02-s01.test.mjs`, `tests/home-repo-workflow/p02-s02.test.mjs`, `tests/home-repo-workflow/p02-s03.test.mjs`, `tests/home-repo-workflow/p02-s04.test.mjs`, `tests/home-repo-workflow/p02-s05.test.mjs`, `tests/home-repo-workflow/p04-s03.test.mjs`, `tests/home-repo-workflow/p04-s04.test.mjs`, `tests/home-repo-workflow/p05-s03.test.mjs`, `tests/home-repo-workflow/p05-s05.test.mjs`, `tests/home-repo-workflow/p06-s02.test.mjs`, `tests/home-repo-workflow/p06-s03.test.mjs`, `tests/home-repo-workflow/p06-s04.test.mjs`, `tests/home-repo-workflow/p06-s05.test.mjs`, `tests/home-repo-workflow/p06-s07.test.mjs`, `tests/home-repo-workflow/p10-s06.test.mjs`, `tests/home-repo-workflow/p10-s07.test.mjs`, `tests/home-repo-workflow/p11-s01.test.mjs`, `tests/home-repo-workflow/p11-s02.test.mjs`, `tests/home-repo-workflow/p11-s03.test.mjs`, `tests/home-repo-workflow/p12-s01.test.mjs`, `tests/home-repo-workflow/p12-s02.test.mjs`, `tests/home-repo-workflow/p16-s02.test.mjs`, `tests/home-repo-workflow/p16-s03.test.mjs`, `tests/home-repo-workflow/p17-s03.test.mjs`, `tests/home-repo-workflow/p17-s04.test.mjs`, `tests/home-repo-workflow/p18-s02.test.mjs`, `tests/home-repo-workflow/p19-s07.test.mjs`, `tests/home-repo-workflow/p20-s01.test.mjs`, `tests/home-repo-workflow/p21-s02.test.mjs`
- **Old lint fixes:**
  - scripts/update-home.mjs:197 sonarjs/no-nested-conditional - Extract this nested ternary operation into an independent statement.
  - scripts/update-home.mjs:339 sonarjs/cognitive-complexity - Refactor this function to reduce its Cognitive Complexity from 17 to the 15 allowed.
  - scripts/update-home.mjs:455 sonarjs/cognitive-complexity - Refactor this function to reduce its Cognitive Complexity from 21 to the 15 allowed.
  - scripts/update-home.mjs:464 no-useless-assignment - The value assigned to 'top' is not used in subsequent statements.
  - scripts/update-home.mjs:515 sonarjs/cognitive-complexity - Refactor this function to reduce its Cognitive Complexity from 19 to the 15 allowed.
  - scripts/update-home.mjs:537 sonarjs/no-nested-conditional - Extract this nested ternary operation into an independent statement.
- **Patterns:** `scripts/update-home.mjs:250 - removeEmptyParents(): a small top-level helper that main() calls`
- **Decisions:**
  - All new functions are top-level functions of `scripts/update-home.mjs`, and none is exported.
  - `compareText(a, b)` returns -1, 1, or 0 with `if` and one conditional expression. It stands above `planInstall()` and replaces both nested conditional expressions: the sort in `planInstall()` and the `compare` constant in `main()`, which is removed.
  - `trackBracket(token, { tokens, parens, braces })` stands above `tokenize()` and takes over its `(`, `)`, `{`, and `}` branches. It returns `true` only for the `}` that closes a `${`. In `tokenize()`, `true` leads to `readTemplate(true)` with no token pushed, and `false` pushes the token.
  - `gitTopLevel(dir)` stands above `checkHome()`, runs the same `git rev-parse --show-toplevel` call with the same options, and returns the trimmed path, or `null` when Git fails. `checkHome()` uses it as `const top`.
  - `checkSource(plan)` stands above `checkHome()` and holds the `invalid-agent`, `invalid-settings`, and `third-party-import` checks, in this order. It returns the first failure or `null`. `checkHome()` calls `planInstall()` and then `checkSource(plan)` directly after the `incomplete-source` loop, and returns the failure when there is one. The `tracked-workflow-files` check stays last in `checkHome()`.
  - `writePlannedFiles({ home, plan, previousFiles, progress })` stands above `main()` and holds the loop that writes the files. It returns `{ installed, replaced, noticesByAgent }`.
  - `removeDroppedFiles({ home, plan, previousFiles, progress })` stands above `main()` and holds the loop that deletes the files that the plan does not hold. It returns the number removed.
  - Both functions set `progress.path` to the Home path at work. `main()` builds one object `run` with these four fields, with `progress` as `{ path: null }`, and calls `writePlannedFiles(run)` and then `removeDroppedFiles(run)` in one `try` block. The `catch` prints `update failed: copy-failed: <progress.path>` as today.
  - The write loop still runs before the removal loop. Every message, exit code, count, and written byte stays identical.
- **Public functions:** none
- **Do not:** edit `tests/**`; change the order of the checks or of the two loops; add a `Lint Exception`, an export, or a dependency
- **Done when:** `node --test --test-reporter=tap core/tools/workflow-core/tests/acceptance/p07-s03.test.mjs core/tools/workflow-core/tests/acceptance/p25-s03.test.mjs tests/home-repo-workflow/p02-s01.test.mjs tests/home-repo-workflow/p02-s02.test.mjs tests/home-repo-workflow/p02-s03.test.mjs tests/home-repo-workflow/p02-s04.test.mjs tests/home-repo-workflow/p02-s05.test.mjs tests/home-repo-workflow/p04-s03.test.mjs tests/home-repo-workflow/p04-s04.test.mjs tests/home-repo-workflow/p05-s03.test.mjs tests/home-repo-workflow/p05-s05.test.mjs tests/home-repo-workflow/p06-s02.test.mjs tests/home-repo-workflow/p06-s03.test.mjs tests/home-repo-workflow/p06-s04.test.mjs tests/home-repo-workflow/p06-s05.test.mjs tests/home-repo-workflow/p06-s07.test.mjs tests/home-repo-workflow/p10-s06.test.mjs tests/home-repo-workflow/p10-s07.test.mjs tests/home-repo-workflow/p11-s01.test.mjs tests/home-repo-workflow/p11-s02.test.mjs tests/home-repo-workflow/p11-s03.test.mjs tests/home-repo-workflow/p12-s01.test.mjs tests/home-repo-workflow/p12-s02.test.mjs tests/home-repo-workflow/p16-s02.test.mjs tests/home-repo-workflow/p16-s03.test.mjs tests/home-repo-workflow/p17-s03.test.mjs tests/home-repo-workflow/p17-s04.test.mjs tests/home-repo-workflow/p18-s02.test.mjs tests/home-repo-workflow/p19-s07.test.mjs tests/home-repo-workflow/p20-s01.test.mjs tests/home-repo-workflow/p21-s02.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong or must change; same failure after 3 attempts
- **Lint checked:** 1 files

## S02 - Old names are removed before new files are written

- **Kind:** build
- **Goal:** Defect: On a file system that ignores letter case (Windows), scripts/update-home.mjs deletes a shipped file when its name changed only in letter case since the last install. It writes the new file first, then removes every path of the previous manifest that the new plan does not hold, and the old name is the same file on disk. Reproduce: install to a Home Repo, rename core/skills/pull-work/scripts/doc-refresh.mjs to Doc-Refresh.mjs in the source and commit, then install again. Actual: exit 0, Files: 1 installed, 0 replaced, 1 removed, and the script is missing from the Home Repo. Expected per R36: every file the source ships is present after a run that reports success, and files the source no longer ships are still deleted. Code: scripts/update-home.mjs:565
- **Depends on:** S01
- **Tier:** junior - two calls in one function change their order, with the new order pinned
- **Scenarios:**
  - R36-26 (acceptance): Given a Home Repo installed from a source with `core/skills/demo/scripts/doc-refresh.mjs`, and that file is then renamed to `Doc-Refresh.mjs` in the source, when the Update Script runs again, then it exits 0, the installed folder `.claude/skills/demo/scripts` lists exactly `Doc-Refresh.mjs` with the source content, and one more run prints `Files: 0 installed, 0 replaced, 0 removed`.
  - R36-27 (acceptance): Given a Home Repo installed from a source with `core/skills/demo-two/SKILL.md` and `core/skills/demo-two/references/NOTES.md`, and the folder `demo-two` is then renamed to `Demo-Two` in the source, when the Update Script runs again, then it exits 0, `.claude/skills` lists `Demo-Two` and not `demo-two`, and both files are present there with the source content.
  - R36-28 (acceptance): Given a Home Repo installed from a source with `core/skills/demo/scripts/doc-refresh.mjs` and `core/skills/demo/scripts/old-tool.mjs`, and a file `.claude/skills/demo/scripts/mine.mjs` that the Update Script did not install, and the source then renames the first file to `Doc-Refresh.mjs` and drops the second, when the Update Script runs again, then it exits 0 and the folder lists exactly `Doc-Refresh.mjs` and `mine.mjs`, with `mine.mjs` unchanged.
  - R36-29 (acceptance): Given a Home Repo installed from a source with `core/skills/demo/scripts/doc-refresh.mjs`, the file is then renamed to `Doc-Refresh.mjs` in the source, and the next run ends with `update failed: copy-failed: .workflow-core/user-interaction.md` because a folder stands at that path, when that folder is removed and the Update Script runs again, then it exits 0 and `.claude/skills/demo/scripts` lists exactly `Doc-Refresh.mjs` with the source content. (failure)
- **Acceptance tests:** `tests/home-repo-workflow/p23-s02.test.mjs`
- **Files:** edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:515 - main(), whose try block calls writePlannedFiles(run) and then removeDroppedFiles(run)`
- **Decisions:**
  - In the `try` block of `main()`, `removed = removeDroppedFiles(run)` runs before `written = writePlannedFiles(run)`. Nothing else in the script changes, apart from the comment below.
  - A comment above the two calls says that old names go first, because a name that changed only in letter case is the same file on a file system that ignores letter case.
  - The script does not detect whether the file system ignores letter case. The order alone gives the right result on every file system, for files and for folders, and the new spelling stands on disk.
  - The counting stays as it is: a name that changed only in letter case counts once in `installed` and once in `removed`.
  - The incomplete marker is still written before the first change, and an error in either call still ends with `update failed: copy-failed: <path>`.
- **Public functions:** none
- **Do not:** edit `tests/home-repo-workflow/**`; change `checkHome`, `planInstall`, `readManifest`, `removeEmptyParents`, or the output lines; add an export; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R36-26|R36-27|R36-28|R36-29)\]" tests/home-repo-workflow/p23-s02.test.mjs` exits 0; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong or must change; same failure after 3 attempts
- **Lint checked:** 1 files

## S03 - Regression cases for S04

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R36-30, R36-31, R36-32, R36-33
- **Restores:** R36-30, R36-31, R36-32, R36-33
- **Acceptance tests:** `tests/home-repo-workflow/p23-s04.test.mjs`
- **Goal:** a rerun of the Update Script succeeds when a folder stands at the Home path of a dropped file (R36). The finding: `removeDroppedFiles` treats every dropped path that exists as a file, so the non-recursive `rmSync` throws on a folder, and every run ends with `copy-failed` until the folder is removed by hand. Each case below is one new test with the ID in its title, in a new file. No case is skipped on a file system that keeps letter case apart, where the expected result is the same. Failing inputs:
  - R36-30: install with `core/skills/demo/refs` as a file; replace it in the source with `core/skills/demo/refs/a.md`; put a folder with a file in it at Home `.workflow-core/user-interaction.md` and run, which ends with `update failed: copy-failed: .workflow-core/user-interaction.md`; remove that folder and run again. The rerun exits 0, `.claude/skills/demo/refs/a.md` has the source content, and one more run prints `Files: 0 installed, 0 replaced, 0 removed`. Now the rerun prints `update failed: copy-failed: .claude/skills/demo/refs`.
  - R36-31: as R36-30, but the installed file is `core/skills/demo/Refs` and the new source holds `core/skills/demo/refs/a.md`. The rerun exits 0, and `.claude/skills/demo` lists `refs` and not `Refs`, with `a.md` in it. Now the rerun fails only where the file system ignores letter case, such as Windows.
  - R36-32: as R36-30, but `core/skills/demo/refs` is deleted from the source before the rerun. The rerun exits 0 and nothing is left at `.claude/skills/demo/refs`. Now it prints `copy-failed`, and `refs/a.md` stays.
  - R36-33: install with `core/skills/demo/refs` as a file; drop it from the source; in the Home Repo delete the installed `refs` and create `.claude/skills/demo/refs/mine.md`; run. The run exits 0 and `mine.md` is unchanged. Now it prints `update failed: copy-failed: .claude/skills/demo/refs`.
- **Patterns:** `tests/home-repo-workflow/p23-s02.test.mjs:48 - withInstalled(), a source that is already installed in a Home Repo`; `tests/home-repo-workflow/p23-s02.test.mjs:131 - a run that fails at a blocked path, then a rerun`
- **Public functions:** none
- **Verdict:** approve
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R36-30|R36-31|R36-32|R36-33)\]" tests/home-repo-workflow/p23-s04.test.mjs` exits 0
- **Stop and report if:** a file outside `Acceptance tests` must change; a case passes on the current code; same failure after 3 attempts
- **Lint checked:** 1 files

## S04 - Review round 1 fix: a dropped path that is now a folder is deleted as if it were a file

- **Kind:** fix
- **Goal:** `removeDroppedFiles` never deletes a folder, so a run succeeds when a folder stands at the Home path of a dropped file; reaches: Card Kinds: not applicable (the script reads no Card); run modes: a rerun after a failed or interrupted run, whose incomplete marker lists old and new paths, and a normal run over a complete install; edge-case inputs: (a) a shipped file became a folder, a later write failed, then a rerun; (b) as (a), with the folder name also differing in letter case (`Refs` to `refs/a.md`) on a file system that ignores letter case; (c) as (a), but the source ships neither the file nor the folder by the time of the rerun; (d) the source drops a file, and a folder that the Developer made stands at its Home path
- **Depends on:** S03
- **Tier:** junior - one condition in one function, with the condition pinned
- **Restores:** review - `removeDroppedFiles` treats every dropped path that exists as a file, so the non-recursive `rmSync` throws when a folder stands at that path, and every run ends with `copy-failed` until the folder is removed by hand; reaches: Card Kinds: not applicable (the script reads no Card); run modes: a rerun after a failed or interrupted run, whose incomplete marker lists old and new paths, and a normal run over a complete install; edge-case inputs: (a) a shipped file became a folder, a later write failed, then a rerun; (b) as (a), with the folder name also differing in letter case (`Refs` to `refs/a.md`) on a file system that ignores letter case; (c) as (a), but the source ships neither the file nor the folder by the time of the rerun; (d) the source drops a file, and a folder that the Developer made stands at its Home path
- **Pre-fix:** 88b1ddf53d7b644d268cad86ddc42cef329db1be
- **Files:** edit `scripts/update-home.mjs`
- **Patterns:** `scripts/update-home.mjs:615 - removeDroppedFiles(), the loop to change`; `scripts/update-home.mjs:555 - checkHome() uses statSync(...).isDirectory()`
- **Decisions:**
  - In `removeDroppedFiles`, `rmSync(target)` and `removeEmptyParents(home, target)` run only when the target exists and is not a folder: `if (existsSync(target) && !statSync(target).isDirectory())`. `statSync` is already imported.
  - A short comment says why a folder is left: it can hold files that were just installed, or files that the Update Script did not install.
  - `removed += 1` still counts the skipped path, as for a dropped file that is already missing.
  - The removal still runs before the writing, and the incomplete marker and the output lines stay.
- **Public functions:** none
- **Do not:** edit `tests/home-repo-workflow/**`; make `rmSync` recursive; change another function; add an export or a dependency
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R36-30|R36-31|R36-32|R36-33)\]" tests/home-repo-workflow/p23-s04.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong or must change; same failure after 3 attempts
- **Lint checked:** 1 files
- **Old lint errors left:** 0

## S05 - Late Fix round 1: the Gate suite line of P23 has no concurrency option

- **Kind:** fix
- **Late Fix:** round 1
- **Pre-fix:** 962a0d88010b7e6b085174ba06ed5aca7fb2b741
- **Goal:** the Gate `suite` line of this phase file follows R227 of `workflow-core`, so its locked test `[R227-01]` passes unchanged. R227 landed with P61 of `workflow-core` and governs every phase file written later for any Product of this repository.
- **Depends on:** none
- **Tier:** main - one option on one line of the plan's own phase file
- **Restores:** R227-01 in `core/tools/workflow-core/tests/acceptance/p61-s03.test.mjs`
- **Files:** edit `.workflow/plans/home-repo-workflow/phase-23.md`
- **Patterns:** `.workflow/plans/workflow-core/phase-61.md:36 - a suite line with the option before the first test path`
- **Decisions:**
  - The `suite` line of the phase header gets `--test-concurrency=26` directly after `--test-reporter=tap`. Its globs stay.
  - The `Done when` lines of the Cards of this phase stay as they are (R227: the option is never added to one by a separate step).
- **Public functions:** none
- **Do not:** edit any test, script, or skill; change a glob of the `suite` line
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R227-01)\]" core/tools/workflow-core/tests/acceptance/p61-s03.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts
