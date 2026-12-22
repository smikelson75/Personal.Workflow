# P43 - One `Relief` at the `Phase` boundary

- **Outcome:** the Developer adds one urgent `Relief` with `/queue`, also during an open `Phase`. It waits until that `Phase` lands, then pauses the active `Feature`, gives its own `Next:` command, and gives the `Feature` back when its own `Phase` lands on `main`, with no write to the `Feature Queue` in between.
- **Covers:** R189, R190, R21 (a defect gets its own `Phase`), R185 (`Relief` lines and line order), R187 (`Relief` lines and routes), R186 (Sessions and `Mismatch:` lines of a `Relief`), R188 (`Relief` proposals, random endings of new names), R191 (`add-relief`, `amend-relief`), Q-zero-bookkeeping
- **Invariants:**
  - ES modules (`.mjs`), zero dependencies, Node built-ins only; scripts run from the Project Repo root.
  - A `-core.mjs` file is pure: no argv, environment, file, network, process, stdout, stderr, or exit status. Its unit suite starts no process and touches no file. The shell passes facts in.
  - `status`, `preview`, and `relief.mjs` are read-only: they never run `git status`, `git diff` against the working tree, or another Git command that can refresh the index, and they make no file, commit, or network call. Output holds no date, duration, or absolute path.
  - No state of a `Relief` is stored: `pending`, `active`, and done come from the replay of `main`'s first-parent history and from the open `Working Branch`es.
  - Exit codes of `queue.mjs` and `relief.mjs`: 0 success; 1 malformed `Feature Queue` or a failed Git command; 2 usage; 3 a rejected change or a missing precondition. For 1, 2, and 3 every line goes to stderr and stdout stays empty.
  - No file under `core/skills/queue/` spells the name of the retire command as one word (locked `[Q-no-everyday-cost-for-retire-product]`) or the name of the agent-instructions file (locked `[R22-03]`). No other `SKILL.md` and no agent file holds `feature-queue.json` or `queue.mjs apply` (locked `[R191-20]`).
- **Harness:**
  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`; exclude with `--test-skip-pattern="<regex>"`
  - tag: test title starts with `[R189-03]`
  - count: the `# pass N` line of the tap output
  - assert: `^\s*assert|\btest\(`
- **Not expressible:**
  - R188: whether a text describes harm that happens now, and what is a `Relief` and what a queued `Feature`, is agent judgment. S06 checks the skill lines that order it.
  - R190: that the `Phase` of a `change` `Relief` covers only the requirements of its Sessions, and that the rest stays in the gap to spec, is planning judgment. S07 checks the command that gives the Sessions and the skill lines that use them.
  - R21: that a planned fix sits in a `Phase` of its own is planning judgment. S08 checks the skill lines.
  - R188: that the agent keeps an ending after `change`, stops when `ending.mjs` fails, and asks which Entry is meant is agent behavior. S19 and S20 check the skill lines that order it.
- **Planning sweeps:**
  - Locked tests: none
  - Sibling rules: not applicable - no Card adds or changes a rule about a clean tree or reverting changes
  - Path case: not applicable - no Card compares paths reported by Git with paths from another source
- **Card Check:** 4 Cards checked (S17, S18, S19, S20); 0 faults fixed (none); 0 unresolved
- **Gate:**
  - suite: `node --test --test-reporter=tap "core/tools/workflow-check/tests/acceptance/*.test.mjs" "core/tools/workflow-core/tests/acceptance/*.test.mjs" "tests/home-repo-workflow/*.test.mjs" "tests/skill-review/*.test.mjs" "tests/unit/*.test.mjs" "tests/integration/*.test.mjs" "tests/cli/*.test.mjs"`
  - traceability: `node .github/skills/pull-work/scripts/gate-suites.mjs trace workflow-core P43` R189-01 R189-02 R189-03 R189-04 R185-11 R190-01 R190-02 R190-03 R190-04 R190-05 R190-06 R189-05 R189-06 R189-07 R187-15 R191-24 R190-07 R190-08 R190-09 R190-10 R190-11 R190-12 R186-26 R189-08 R189-09 R189-10 R191-25 R190-13 R190-14 R191-26 R188-11 R188-12 R190-15 R190-16 R190-17 R190-18 R190-19 R21-15 R21-16 Q-zero-bookkeeping R191-27 R191-28 R191-29 R190-20 R190-21 R190-22 R188-13 R186-27 R189-11 R189-12 R189-13 R189-14 R190-23 R186-28 R186-29 R189-15 R189-16 R189-17 R189-18 R189-19 R189-20 R189-21 R189-22 R189-23 R189-24 R189-25 R188-14 R188-15 R188-16 R188-17 R188-20 R188-21 R188-22 R188-23 R188-24 R188-25 R188-26 R188-27
  - lock: `git diff --exit-code <Tests locked> -- core/tools/workflow-core/tests`
  - mutation: stryker-node-esm (node-esm)

## S01 - Status shows a `Relief` and pauses the `Feature`

- **Kind:** build
- **Goal:** `queue.mjs status` prints the `Relief:` line, pauses the `Feature` while the `Relief` is active, gives the `defect` command as `Next:`, and prints its parts in R185's order.
- **Depends on:** none
- **Tier:** senior - adds the `Relief` to the history replay and the output that S02 to S07 build on
- **Scenarios:**
  - Base: on `main`, `Feature` `export` on `calc` with `focus` `faster export`; its final Session named in `calc-spec.md`; the `calc` `Plan` reconciled at `Next: plan P03` with P01 and P02 `completed` and P03 `planned`; `fix-total` is a `defect` `Relief` on `calc` with `focus` `total ignores negative rows` and `phases` 1.
  - R189-01: Given the base and `fix-total` committed on `main`, when `status` runs, then stdout is exactly `Feature Queue: main`, `Relief: fix-total on calc (defect) - active`, `- calc: needs session (Next: plan P03)`, `Paused: export`, `- calc: planning (Next: plan P03)`, `Next: /work-planner calc bug: total ignores negative rows`.
  - R189-02: Given `fix-total` committed on `main` with no `Feature` in the file, when `status` runs, then it prints `Feature Queue: main` and the `Relief: ... - active` line, no line starts `Paused:` or `Active:`, and the last line is `Next: /work-planner calc bug: total ignores negative rows`.
  - R189-03: Given open `workflow/calc-p03` with `calc` at `Next: P03 S03`, P03 `in progress`, and `fix-total` committed only on that branch, when `status` runs on the branch and then on `main`, then both print `Relief: fix-total on calc (defect) - pending until workflow/calc-p03 lands on main` followed directly by `Active: export`, and the last line is `Next: /pull-work calc`.
  - R189-04: Given a checked-out branch `notes` that changes no spec and no `Plan`, and `fix-total` committed only there with no `Feature`, when `status` runs, then the last line is `Next: none - Relief fix-total waits until notes lands on main.`
  - R185-11: Given `fix-total` active, `Feature`s `export` and `dark-mode` (on `calc`, `source` `.workflow/incubations/gone.md`, which does not exist), and `.workflow/incubations/idea.md` with `Status: incubating`, when `status` runs, then the lines after the first come in this order: `Relief:`, its Product line, `Paused: export`, its Product line, `Queued:`, `2. dark-mode - calc`, `Parked Incubations: idea`, `Mismatch: dark-mode source .workflow/incubations/gone.md is missing.`, `Next:`; and with `relief` `null`, `Parked Incubations: idea` still comes after `2. dark-mode - calc`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s01.test.mjs`
- **Files:** edit `core/skills/queue/scripts/queue.mjs`, `core/skills/queue/scripts/queue-core.mjs`, `core/skills/queue/scripts/queue-history-core.mjs`, `tests/unit/queue-core.test.mjs`, `tests/unit/queue-history-core.test.mjs`
- **Patterns:** `core/skills/queue/scripts/queue-history-core.mjs:105 - updateEntries keeps an Entry by name`; `core/skills/queue/scripts/queue-core.mjs:127 - featureStatus rows and Next text`; `core/skills/queue/scripts/queue-core.mjs:181 - renderStatus line order`
- **Decisions:**
  - `replay()` also returns `relief`: `null` when the last file version has none, else `{ relief, heldAt }`. `heldAt` is the hash of the first `onMain` step whose file version holds this `Relief`, `'tip'` when only the last step holds it and that step has `tip: true`, else `null`. It is the same `Relief` while consecutive file versions hold the same `name` and `product`; otherwise a new one starts. `entries` keeps its shape and holds `Feature`s only.
  - `history()` sets `tip: true` on its last step when `main` is checked out and `lead` is `null`. So a `Relief` in the working-tree file on `main`, or in a `preview` there, counts as held by `main`.
  - `history()` also runs when the file holds only a `relief`; every `features.length > 0` guard in `status()` becomes "has a `Feature` or a `Relief`".
  - `queue-core.mjs` exports `reliefState({ heldAt, branch })` -> `{ state: 'active' }` or `{ state: 'pending', until: branch }`, where `branch` is the branch that the first output line names. `heldAt` `null` is `pending`; otherwise `active`.
  - `queue-core.mjs` exports `reliefStatus({ relief, spec, plan })` -> `{ line, next }`: `line` is the Product line at stage `needs session`, with the suffixes of `featureStatus`; `next` is `/work-planner <product> bug: <focus>`. The stage follows R186's table literally: no Session belongs to the `Relief`.
  - `renderStatus` gets `relief`: `null`, or `{ name, product, route, state, until, line, next }`. Order: first line; `Relief: <name> on <product> (<route>) - active` plus `line`, or `- pending until <until> lands on main` with no Product line; `Active: <name>`, or `Paused: <name>` when the `Relief` is active, with the Product lines; `Queued:`; `Parked Incubations:`; `Mismatch:`; `Warning:`; `Next:`.
  - ` - empty` is printed only with no open `Feature` and no `Relief` to show.
  - `Next:` text, first that applies: `blocked`; the open-branch command; the active `Relief`'s `next`; the active `Feature`'s `next`; `none - Relief <name> waits until <until> lands on main.` for a pending `Relief`; the two `none` texts of today.
  - Update the unit case `renderStatus prints the active Feature, its Products, the queue, and Next` to the new line order.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `queue-change-core.mjs`, `queue-file-core.mjs`, or a file in `core/skills/pull-work/scripts/`; store a state in `.workflow/feature-queue.json`; add dependencies; run the mutation gate
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R189-01|R189-02|R189-03|R189-04|R185-11)\]" core/tools/workflow-core/tests/acceptance/p43-s01.test.mjs` and `node --test --test-reporter=tap tests/unit/queue-core.test.mjs tests/unit/queue-history-core.test.mjs` exit 0; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S02 - A `Relief` is done when its own `Phase`s land, and the `Feature` resumes

- **Kind:** build
- **Goal:** a `Relief` leaves the status, and the `Feature` is `Active:` again, as soon as `main` holds `phases` new `completed` `Phase`s of the `Relief`'s `Product`, with no write to the `Feature Queue`.
- **Depends on:** S01
- **Tier:** senior - completion counts against a historic `Plan`, not the current one
- **Scenarios:**
  - Base: `main` with `Feature` `export` on `calc`, its Session in the reconciled spec, `calc` at `Next: plan P03` with P01 and P02 `completed` and P03 `planned`, and active `defect` `Relief` `fix-total` on `calc` with `phases` 1.
  - R190-01: Given one new commit on `main` that sets P03 `completed`, adds P04 `planned`, and sets `Next: plan P04`, when `status` runs, then no line starts `Relief:`, it prints `Active: export` and `- calc: planning (Next: plan P04)`, the last line is `Next: /work-planner calc`, and the bytes of `.workflow/feature-queue.json` are as before.
  - R190-02: Given that same `Plan` change committed only on open `workflow/calc-p03`, when `status` runs on the branch and on `main`, then both print `Relief: fix-total on calc (defect) - active` and `Paused: export`, and the last line is `Next: /pull-work calc` (failure).
  - R190-03: Given `phases` 2 in the first commit of `fix-total` and one new `completed` `Phase` on `main`, when `status` runs, then the `Relief` is still `active` and the last line is its `bug:` command; after a second new `completed` `Phase` on `main`, no line starts `Relief:`.
  - R190-04: Given `main` with P03 `in progress` and no `Relief`, and then one commit that adds `fix-total` and sets P03 `completed`, when `status` runs, then the `Relief` is `active`.
  - R190-05: Given a done `fix-total` still in the file, when a commit on `main` sets its `phases` to 2, then the next `status` prints the `Relief` as `active` and `Paused: export`.
  - R190-06: Given a file with no `Feature` and `fix-total` done, when `status` runs, then stdout is exactly `Feature Queue: main - empty` and `Next: none - the Feature Queue is empty. Add work with /queue <idea>.`
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s02.test.mjs`
- **Files:** edit `core/skills/queue/scripts/queue.mjs`, `core/skills/queue/scripts/queue-core.mjs`, `core/skills/queue/scripts/queue-history-core.mjs`, `tests/unit/queue-core.test.mjs`, `tests/unit/queue-history-core.test.mjs`
- **Patterns:** `core/skills/queue/scripts/queue-core.mjs:26 - isGreen reads the ## Phases rows`; `core/skills/queue/scripts/queue-history-core.mjs:135 - recordGood reads a Plan after each main step`
- **Decisions:**
  - `queue-core.mjs` exports `completedPhases(planText)` -> the array of `P<n>` IDs whose `## Phases` row has the status `completed`; `null` text gives `[]`.
  - The replay keeps, per `Product`, the `completed` IDs of the `Plan` as of the last `onMain` step. When a `Relief` is first held by `main` (`heldAt`), its baseline is the `completed` IDs of its `Product` after that same step, or after the last `onMain` step for `'tip'`. So a `Phase` that lands with the `Relief` never counts.
  - `done` is `heldAt !== null` and the number of `completed` IDs on `main` that are not in the baseline is at least the `phases` value in the last file version. It is computed again for every file version, so a raised `phases` makes a done `Relief` active again. A `Plan` on a branch or in the working tree never counts.
  - `replay()`'s `relief` gains `done`. `status()` treats a done `Relief` as absent: no `Relief:` line, no pause, and it is not an Entry to show.
  - With no `Feature` in the file, the `none` text is the `is empty` one, also when a done `Relief` is there.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `queue-change-core.mjs`, `queue-file-core.mjs`, or a file in `core/skills/pull-work/scripts/`; require `Next: done` for completion; add dependencies; run the mutation gate
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R190-01|R190-02|R190-03|R190-04|R190-05|R190-06)\]" core/tools/workflow-core/tests/acceptance/p43-s02.test.mjs` and `node --test --test-reporter=tap tests/unit/queue-core.test.mjs tests/unit/queue-history-core.test.mjs` exit 0; 6 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S03 - A `Relief` waits for every `Working Branch` that was cut before it

- **Kind:** build
- **Goal:** a `Relief` that `main` holds stays `pending` while an open `Working Branch` was cut from an older `main` commit, and an active `Relief`'s `Product` picks the leading branch.
- **Depends on:** S02
- **Tier:** senior - finds the cut commit of a branch that has merged `main` since
- **Scenarios:**
  - R189-05: Given `fix-total` committed on open `workflow/calc-p03` during P03, when P03 lands on `main` as one squash commit with P03 `completed`, P04 `planned`, and `Next: plan P04`, and the branch is deleted, then `status` prints `Relief: fix-total on calc (defect) - active` and `Paused: export`, and the last line is `Next: /work-planner calc bug: total ignores negative rows`.
  - R189-06: Given open `workflow/report-p01` cut from `main` before `main` held `fix-total`, with `report` at `Next: P01 S01`, when `main` gets `fix-total` and is then merged into that branch with a merge commit, then `status` on that branch and on `main` prints `Relief: fix-total on calc (defect) - pending until workflow/report-p01 lands on main` and `Active: export`, and the last line is `Next: /pull-work report`.
  - R189-07: Given `workflow/calc-p03` cut from a `main` commit that holds `fix-total`, with `calc` at `Next: P03 S01`, when `status` runs on the branch and on `main`, then both print the `Relief` as `active`, `Paused: export`, and last `Next: /pull-work calc`.
  - R187-15: Given active `fix-total` on `calc`, paused `Feature` `export` on `report`, and open `workflow/aaa-p01` (changes `aaa`), `workflow/calc-p03` (changes `calc`), and `workflow/report-p01` (changes `report`), all cut after `main` held `fix-total`, when `status` runs on `main`, then the first line is `Feature Queue: workflow/calc-p03` and the last line names `calc`.
  - R191-24: Given the same repository with `main` checked out, when `preview` gets `[]`, then it exits 3 with `queue: open-working-branch: switch to workflow/calc-p03, then rerun.` (failure).
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s03.test.mjs`
- **Files:** edit `core/skills/queue/scripts/queue.mjs`, `core/skills/queue/scripts/queue-core.mjs`, `tests/unit/queue-core.test.mjs`
- **Patterns:** `core/skills/queue/scripts/queue.mjs:227 - openBranches`; `core/skills/queue/scripts/queue.mjs:274 - choice of the leading branch in status()`; `core/skills/queue/scripts/queue.mjs:343 - the same choice in gitStop()`
- **Decisions:**
  - Cut commit of a branch: the first commit of `git rev-list --first-parent refs/heads/<branch>` that is in `git rev-list --first-parent refs/heads/main`. Never `git merge-base`: `main` is merged into open branches, and that moves the merge base. These two commands run before the replay, and only when the file holds a `Relief` and at least 1 branch is open.
  - `reliefState({ heldAt, branch, mainLine = [], cuts = [] })`: `mainLine` is `main`'s first-parent hashes, newest first; `cuts` is `[{ name, cut }]` for the open branches, sorted by name, with `cut` `null` when no commit is found. The first entry whose `cut` is `null` or older than `heldAt` on `mainLine` gives `{ state: 'pending', until: name }`. The rules of `heldAt` `null` and `'tip'` stay.
  - Leading branch on `main`: the first by name that changes a `Product` of the current Entry, else the first by name. The current Entry is the active `Relief`, else the first `Feature` that is not done. `status()` and `gitStop()` share one function for it.
  - Order of the modified `Product`s for the open-branch command: the declared order of the active `Feature`, then by name. A paused `Feature` is not active, so with an active `Relief` the order is by name.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `queue-change-core.mjs`, `queue-file-core.mjs`, or a file in `core/skills/pull-work/scripts/`; add dependencies; run the mutation gate
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R189-05|R189-06|R189-07|R187-15|R191-24)\]" core/tools/workflow-core/tests/acceptance/p43-s03.test.mjs` and `node --test --test-reporter=tap tests/unit/queue-core.test.mjs` exit 0; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S04 - A `change` `Relief` goes through the stages with its own Sessions

- **Kind:** build
- **Goal:** Sessions first committed while a `Relief` is active belong to it, and a `Relief` with the `change` route, or any `Relief` with a Session, gets the Product line and the `Next:` command of its stage.
- **Depends on:** S03
- **Tier:** senior - changes which Entry owns a Session in the replay
- **Scenarios:**
  - Base: `main` with `Feature` `export` on `calc`, its Session in the reconciled spec, `calc` at `Next: plan P03` with P01 and P02 `completed` and P03 `planned`, and active `Relief` `cap-rows` on `calc`, `focus` `cap rows at 1000`, `phases` 1, route `change` unless stated; S2 is `context-2026-12-21-0900.md`.
  - R190-07: Given no Session of `cap-rows`, when `status` runs, then it prints `- calc: needs session (Next: plan P03)` below the `Relief:` line, and the last line is `Next: /brain-storm cap rows at 1000 - Relief cap-rows, Product: calc, one Phase only`.
  - R190-08: Given final S2 committed on `main` after `cap-rows`, when `status` runs, then the `Relief`'s Product line is `- calc: needs spec (Next: plan P03)`, the line below `Paused: export` is still `- calc: planning (Next: plan P03)`, and the last line is `Next: /behavior-spec calc`; the same holds while S2 is not committed.
  - R190-09: Given S2 is a `draft`, when `status` runs, then the last line is `Next: /brain-storm finish the draft .workflow/sessions/context-2026-12-21-0900.md - Relief cap-rows, Product: calc, one Phase only`.
  - R190-10: Given a committed `calc` spec that names S2 and a `Plan` not reconciled with it, when `status` runs, then the `Relief`'s Product line is `- calc: needs plan (Next: plan P03)` and the last line is `Next: /work-planner calc`.
  - R190-11: Given the route `defect` and final S2 committed after the `Relief`, when `status` runs, then the last line is `Next: /behavior-spec calc` and no line holds `bug:`.
  - R190-12: Given S2 first committed on `main` in the same commit that first holds `cap-rows`, or first committed after `cap-rows` is done, when `status` runs, then S2 belongs to `export`: in the first case the line below `Paused: export` is `- calc: needs spec (Next: plan P03)` and the `Relief` is at `needs session`; in the second the line below `Active: export` starts `- calc: needs spec`.
  - R186-26: Given final S2 of `cap-rows` with the tags `calc` and `report`, when `status` runs, then it prints `Mismatch: context-2026-12-21-0900.md names report, which cap-rows does not list.`
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s04.test.mjs`
- **Files:** edit `core/skills/queue/scripts/queue.mjs`, `core/skills/queue/scripts/queue-core.mjs`, `core/skills/queue/scripts/queue-history-core.mjs`, `tests/unit/queue-core.test.mjs`, `tests/unit/queue-history-core.test.mjs`
- **Patterns:** `core/skills/queue/scripts/queue-history-core.mjs:124 - ownerOf rule order`; `core/skills/queue/scripts/queue-history-core.mjs:178 - rule3 owner at the first commit`; `core/skills/queue/scripts/queue-core.mjs:127 - featureStatus stages`
- **Decisions:**
  - Rule 3 of R186 in the replay: a Session's owner is the `Relief` when the `Relief` was current at the step that first holds the Session, else the first `Feature` that is not done. The `Relief` is current at a step when `heldAt` is a step before it (at the last step, `heldAt` may also be `'tip'`), it was not done after the step before, and the shared cut allows it (next line). Rules 1 and 2 stay first; a `Relief` has no `source`.
  - Each `onMain` step gets `shared`: `true` when every open `Working Branch` was cut at or after that commit (S03's cuts; always `true` with no open branch), and a missing value reads as `true`. A `Relief` whose `heldAt` step has `shared` `false` is `pending`, so it owns no Session. `queue.mjs` gets the open branches before it calls `history()`.
  - A done, replaced, or removed `Relief` keeps its Sessions. A `Relief` dropped before it is done loses them, as a dropped `Feature` does.
  - `replay()`'s `relief` gains `owned` and `landed`, computed by `evaluate` as for a `Feature` with `products` `[<product>]`.
  - `reliefStatus({ relief, sessions, owned, landed, spec, plan })` uses the stage code of `featureStatus`. With the route `defect` and no active Session, `next` stays the `bug:` command. Otherwise `next` is the stage's command: `draft session` -> `/brain-storm finish the draft <path> - Relief <name>, Product: <slug>, one Phase only`; `needs session`, and `landed` while the `Relief` is not done -> `/brain-storm <focus> - Relief <name>, Product: <slug>, one Phase only`; every other stage -> its command and the slug.
  - `Mismatch:` lines of an active `Relief` come after those of the `Feature`s, in the order of the file.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `queue-change-core.mjs`, `queue-file-core.mjs`, or a file in `core/skills/pull-work/scripts/`; change which Entry owns a Session when the file holds no `Relief`; add dependencies; run the mutation gate
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R190-07|R190-08|R190-09|R190-10|R190-11|R190-12|R186-26)\]" core/tools/workflow-core/tests/acceptance/p43-s04.test.mjs` and `node --test --test-reporter=tap tests/unit/queue-core.test.mjs tests/unit/queue-history-core.test.mjs` exit 0; 7 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S05 - `add-relief` and `amend-relief` in `preview` and `apply`

- **Kind:** build
- **Goal:** `preview` and `apply` accept `add-relief` and `amend-relief`, refuse a second `Relief` that is not done, and remove a done `Relief` like a done `Feature`.
- **Depends on:** S04
- **Tier:** senior - joins the computed `Relief` state to the change rules
- **Scenarios:**
  - Base: `main` with `Feature` `export` on `calc`, its Session in the reconciled spec, `calc` at `Next: plan P03` with P01 and P02 `completed` and P03 `planned`, and no `Relief`; ADD is `{"op":"add-relief","name":"fix-total","product":"calc","route":"defect","focus":"total ignores negative rows"}`.
  - R189-08: Given clean `main` with no open branch, when `apply` gets `[ADD]`, then HEAD is `docs(workflow): update feature queue`, the file's `relief` has the keys `name`, `product`, `route`, `focus`, `phases` in that order with `phases` 1, and stdout holds `Relief: fix-total on calc (defect) - active`; `preview` of the same changes before it prints the same status lines.
  - R189-09: Given `workflow/calc-p03` checked out and open with `calc` at `Next: P03 S03`, when `apply` gets `[ADD]`, then the new commit is on that branch, stdout holds `Relief: fix-total on calc (defect) - pending until workflow/calc-p03 lands on main`, and the last line is `Next: /pull-work calc`.
  - R189-10: Given `fix-total` `pending` on that branch, or `active` on `main`, when `apply` gets an `add-relief` named `other`, then it exits 3 with `queue: relief-exists: fix-total is pending; finish or drop it first.` or `queue: relief-exists: fix-total is active; finish or drop it first.`, and HEAD and the file are unchanged (failure).
  - R191-25: Given a done `fix-total` in the file, when `apply` gets `[]`, then the committed file has `relief` `null`; given instead an `add-relief` named `other`, then `relief` is `other` and status shows it as `active`; given instead `add-relief` named `fix-total`, then it exits 3 with `queue: duplicate-name: fix-total`.
  - R190-13: Given active `defect` `fix-total` with no Session, when `apply` gets `amend-relief` with `route` `change`, then the last line is `Next: /brain-storm total ignores negative rows - Relief fix-total, Product: calc, one Phase only`.
  - R190-14: Given a done `fix-total` with `phases` 1 in the file, when `apply` gets `amend-relief` with `phases` 2, then status shows it as `active`; given `phases` 1 or 3 instead, then it exits 3 with `queue: invalid-change: changes[0].phases is not 2, one more than now` (failure).
  - R191-26: Given each change ADD without `route`, ADD with `phases` 2, ADD with `route` `urgent`, ADD with `product` `Calc`, ADD with an empty `focus`, `{"op":"amend-relief","name":"fix-total"}`, and `amend-relief` with `phases` 0, when `preview` runs, then each exits 3 with `queue: invalid-change: ` and `changes[0].route is missing`, `changes[0] has extra field phases`, `changes[0].route is not defect or change`, `changes[0].product is not a Product slug`, `changes[0].focus is not one non-empty line`, `changes[0] changes nothing`, and `changes[0].phases is not an integer of 1 or more` (failure).
  - R188-11: Given active `fix-total` and `Feature` `export`, when `preview` gets `amend-relief` of `export` or of `ghost`, then it exits 3 with `queue: unknown-entry: export` or `queue: unknown-entry: ghost`; with no `Relief`, ADD named `export` gives `queue: duplicate-name: export` (failure); and `drop` `fix-total` exits 0 and prints `Active: export` and no `Relief:` line.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s05.test.mjs`
- **Files:** edit `core/skills/queue/scripts/queue.mjs`, `core/skills/queue/scripts/queue-change-core.mjs`, `tests/unit/queue-change-core.test.mjs`
- **Patterns:** `core/skills/queue/scripts/queue-change-core.mjs:7 - SHAPES`; `core/skills/queue/scripts/queue-change-core.mjs:126 - applyChanges and its facts`; `core/skills/queue/scripts/queue.mjs:374 - checkChanges`
- **Decisions:**
  - `add-relief` requires `name`, `product`, `route`, `focus` and takes nothing else; `amend-relief` requires `name` and takes 1 or more of `route`, `focus`, `phases`. `NOT_YET` goes away, and the unit cases that expect `is not available yet` change to the new rules. Value faults come in the order `name`, `product`, `route`, `focus`, `phases`, worded as in the scenarios; `changes nothing` comes after `name`.
  - `applyChanges` facts gain `reliefState` (`'pending'`, `'active'`, `'done'`, or `null`, for the `Relief` in the file) and `newReliefState` (`'active'` on `main`, else `'pending'`, for one added by an earlier change).
  - `add-relief`: a `Relief` that is not done -> `relief-exists` with its state, also when the names are equal; then a name equal to any `Feature`'s in the file or to the done `Relief`'s -> `duplicate-name`; then the new `Relief` replaces a done one.
  - `amend-relief`: a name that is not the `Relief`'s -> `unknown-entry`. `phases` must be the value in the file before the changes plus 1 (1 plus 1 for a `Relief` added by an earlier change), because R190 allows 1 more per approval; otherwise `invalid-change` with `changes[<i>].phases is not <n>, one more than now`.
  - `removeDone(queue, doneNames)` also sets `relief` to `null` when its name is in `doneNames`; `checkChanges()` puts the name of a `Relief` that is done after the changes there. An `amend-relief` of a done `Relief` that leaves it done is not an error: the `Relief` is removed.
  - The `features.length > 0` guards in `checkChanges()` also count a `relief`, and `empty` means no `Feature` and no `relief`.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `queue-core.mjs`, `queue-file-core.mjs`, `queue-history-core.mjs`, or a file in `core/skills/pull-work/scripts/`; change a `Feature` rule; add dependencies; run the mutation gate
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R189-08|R189-09|R189-10|R191-25|R190-13|R190-14|R191-26|R188-11)\]" core/tools/workflow-core/tests/acceptance/p43-s05.test.mjs` and `node --test --test-reporter=tap tests/unit/queue-change-core.test.mjs` exit 0; 8 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S06 - `/queue` proposes a `Relief` for harm that happens now

- **Kind:** build
- **Goal:** the `/queue` skill proposes a `Relief` for urgent harm that one minimal `Phase` on one `Product` stops, queues the broader work as a `Feature` in the same proposal, and extends or reroutes a `Relief` on request.
- **Depends on:** S05
- **Tier:** junior - one step edited and three label lines added to an existing section
- **Scenarios:**
  - R188-12: Given the `## Triage` section of `core/skills/queue/SKILL.md`, when it is read, then step 2 holds `add-relief`, `amend-relief`, `route`, and `phases`, and its `- Urgent need:` line holds `Relief`, `Feature`, `now`, and `one line`.
  - R190-15: Given that section, when it is read, then its `- Relief changes:` line holds `amend-relief`, `phases`, `1`, and `route`, and its `- Pending Relief:` line holds `Branch Landing`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s06.test.mjs`
- **Files:** edit `core/skills/queue/SKILL.md`
- **Patterns:** `core/skills/queue/SKILL.md:33 - step 2 and its field list`; `core/skills/queue/SKILL.md:38 - label lines after the steps`
- **Decisions:**
  - Step 2 adds to its list of objects: `add-relief` takes `name`, `product`, `route` (`defect` for built behavior that breaks the spec, else `change`), and `focus`; `amend-relief` takes `name` and one or more of `route`, `focus`, and `phases`.
  - `- Urgent need:` propose a `Relief` when the text describes harm that happens now and one minimal `Phase` on one `Product` stops it; put the broader work that remains in a queued `Feature` in the same proposal; otherwise propose a `Feature`; give the reason in one line, and the Developer decides.
  - `- Relief changes:` when the work does not fit in one `Phase`, raise `phases` by 1 per approval with `amend-relief`, or queue the rest as a `Feature`; when `/work-planner` sent a `defect` to `/brain-storm`, change its `route` to `change`.
  - `- Pending Relief:` a `Relief` added on an open `Working Branch` waits for that branch's `Branch Landing`; say so with the preview.
  - Every existing step label, label line, and command stays as it is (locked `[R188-09]`, `[R188-10]`, `[R191-20]`, `[Q-cheap-triage]`).
- **Do not:** edit `core/tools/workflow-core/tests/**` or a script; name the retire command or the agent-instructions file; edit `README.md` or `docs/`; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R188-12|R190-15)\]" core/tools/workflow-core/tests/acceptance/p43-s06.test.mjs` exits 0; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S07 - `/work-planner` gives an active `change` `Relief` its own `Phase`

- **Kind:** build
- **Goal:** `relief.mjs <slug>` tells `/work-planner` which Sessions belong to the active `Relief` on a `Product`, and Plan and Reconcile put their requirements into one `Phase` of their own that runs first.
- **Depends on:** S05
- **Tier:** senior - a new script over the shared status code, and a planning rule in two modes
- **Scenarios:**
  - Base: `main` with `Feature` `export` on `calc`, its Session in the reconciled spec, `calc` at `Next: plan P03` with P01 and P02 `completed` and P03 `planned`, and active `change` `Relief` `cap-rows` on `calc` with `phases` 1; S2 is `context-2026-12-21-0900.md`.
  - R190-16: Given final S2 of `cap-rows` committed, when `node core/skills/queue/scripts/relief.mjs calc` runs, then it exits 0 and stdout is exactly `{"name":"cap-rows","route":"change","sessions":[".workflow/sessions/context-2026-12-21-0900.md"]}`; with no Session it prints the same object with `"sessions":[]`.
  - R190-17: Given no `.workflow/feature-queue.json`, or `cap-rows` `pending`, or `cap-rows` done, or the argument `report`, when it runs, then it exits 0 and stdout is exactly `none`, and no file, index entry, or ref has changed.
  - R190-18: Given no argument, two arguments, or `Calc`, when it runs, then it exits 2 with one stderr line that starts `usage: node relief.mjs ` and stdout empty; given a malformed `Feature Queue`, then it exits 1 with the two stderr lines of `queue.mjs status` (failure).
  - R190-19: Given `core/skills/work-planner/SKILL.md`, when it is read, then it holds a `## Relief Phase` section with `node .github/skills/queue/scripts/relief.mjs <slug>` and the exact text `Relief <name> does not fit in one Phase: extend it or queue the rest with /queue.`, and the Plan section and the Reconcile section each hold `Relief Phase`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s07.test.mjs`
- **Files:** create `core/skills/queue/scripts/relief.mjs`; edit `core/skills/queue/scripts/queue.mjs`, `core/skills/work-planner/SKILL.md`
- **Patterns:** `core/skills/queue/scripts/queue.mjs:464 - guarded command line entry and exit status`; `core/skills/queue/scripts/queue.mjs:253 - status() facts`; `core/skills/work-planner/SKILL.md:174 - a section that two modes refer to`
- **Decisions:**
  - `queue.mjs` exports one function that returns the `Relief` facts that `status()` computes (state, name, product, route, owned Sessions, or a `{ code, lines }` stop). `relief.mjs` imports it and holds only the argument check, the output, and the exit status. The slug rule is that of `queue-file-core.mjs`.
  - `sessions` lists the paths of the final Sessions that belong to the `Relief` and are not superseded, sorted by name. Usage line: `usage: node relief.mjs <slug>`.
  - `## Relief Phase` in `work-planner` holds label lines. `- Check:` Plan and Reconcile run the command first; `none` or `"sessions":[]` changes nothing, and an exit code other than 0 stops the run with its stderr. `- Own Phase:` put the requirements that the listed Sessions add or change into one `Phase` that holds nothing else, and plan it before every `Phase` that is not started. Leave out only what an earlier `Phase` of the same `Relief` already delivers. A requirement that a `completed` `Phase` or a `Phase` that is not started also covers still goes in. `- Too large:` plan the first `Phase` only, leave the rest in the gap to spec, and add the pinned sentence to the brief.
  - `- Order:` in the same section: a `Phase` that goes before `Phase`s that are not started takes the lowest number among them, and each of those moves up by 1 with its name and `Covers` unchanged; correct `Next`, `## Carry-forward`, and the plan's own text where they name a moved number. Reason to state there: the newest phase file must be the active one.
  - Plan step 3 and a new `- Relief:` line in Reconcile refer to `Relief Phase` by name.
- **Do not:** edit `core/tools/workflow-core/tests/**`, a `-core.mjs` file, or a file in `core/skills/pull-work/scripts/`; write `feature-queue.json` or `queue.mjs apply` in `core/skills/work-planner/SKILL.md`; change the output of `queue.mjs`; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R190-16|R190-17|R190-18|R190-19)\]" core/tools/workflow-core/tests/acceptance/p43-s07.test.mjs` exits 0; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S08 - A defect with no active `Phase` gets a `Phase` of its own

- **Kind:** build
- **Goal:** the Defect mode of `/work-planner` puts a fix into the active `Phase` only when there is one, and otherwise into a new `Phase` that holds only the fix and runs before the waiting ones.
- **Depends on:** S07
- **Tier:** junior - one label line and one new one in an existing section
- **Scenarios:**
  - R21-15: Given the Defect section of `core/skills/work-planner/SKILL.md`, when it is read, then its `- Place:` line holds `in progress`, `gating`, `phase review PNN`, `PNN+1`, and `only the fix`, and does not hold `otherwise the fix goes into the active phase`.
  - R21-16: Given that section, when it is read, then its `- Order:` line holds `Relief Phase` and `not started`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s08.test.mjs`
- **Files:** edit `core/skills/work-planner/SKILL.md`
- **Patterns:** `core/skills/work-planner/SKILL.md:149 - Defect section and its label lines`
- **Decisions:**
  - `- Place:` the fix goes into the active phase: one that is `in progress` or `gating`, or that `Next: phase review PNN` names. With no active phase it goes into a new phase that holds only the fix: `PNN+1` for a `done` plan, else a phase that runs before the phases that are not started.
  - `- Order:` a new phase before phases that are not started follows the `- Order:` line of `Relief Phase`, and the waiting phases keep their intent.
  - The other Defect label lines stay as they are (locked `[R21-08]` to `[R21-12]`).
- **Do not:** edit `core/tools/workflow-core/tests/**` or a script; edit another section of the file; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R21-15|R21-16)\]" core/tools/workflow-core/tests/acceptance/p43-s08.test.mjs` exits 0; 2 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S09 - A `Relief` starts, ends, and hands over with no bookkeeping

- **Kind:** verify
- **Goal:** one run from an open `Phase` through a `Relief` to the next `Feature` needs no write to the `Feature Queue` after the approved one.
- **Depends on:** S05
- **Tier:** junior - no product code
- **Scenarios:**
  - Q-zero-bookkeeping: Given `Feature`s `export` on `calc` and `dark-mode` on `report`, open `workflow/calc-p02` with `calc` at `Next: P02 S01`, and `fix-total` added there with one `apply`, when P02 lands on `main` as one squash commit, then the `Relief`'s P03 lands as `completed`, then `export`'s P04 lands with `Next: done`, then `status` after each step shows in turn `Relief: ... - pending until workflow/calc-p02 lands on main`, `Relief: ... - active` with `Paused: export`, `Active: export` with no `Relief:` line, and `Active: dark-mode`; and the bytes of `.workflow/feature-queue.json` on `main` are those that `apply` wrote.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s09.test.mjs`
- **Files:** none
- **Patterns:** none
- **Decisions:** none
- **Do not:** edit `core/tools/workflow-core/tests/**`; add dependencies
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(Q-zero-bookkeeping)\]" core/tools/workflow-core/tests/acceptance/p43-s09.test.mjs` exits 0; 1 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S10 - Kill P43 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `faeea88648955a0696f19a2335658b94c14765aa`
- **Targets:**
  - `core/skills/queue/scripts/queue-change-core.mjs:12:ArrayDeclaration` - `core/skills/queue/scripts/queue-change-core.mjs:12` ArrayDeclaration -> `[]`
  - `core/skills/queue/scripts/queue-change-core.mjs:42:ConditionalExpression#4` - `core/skills/queue/scripts/queue-change-core.mjs:42` ConditionalExpression -> `true`
  - `core/skills/queue/scripts/queue-change-core.mjs:42:StringLiteral#2` - `core/skills/queue/scripts/queue-change-core.mjs:42` StringLiteral -> `""`
  - `core/skills/queue/scripts/queue-change-core.mjs:57:EqualityOperator#2` - `core/skills/queue/scripts/queue-change-core.mjs:57` EqualityOperator -> `change.phases > 1`
  - `core/skills/queue/scripts/queue-change-core.mjs:153:BooleanLiteral` - `core/skills/queue/scripts/queue-change-core.mjs:153` BooleanLiteral -> `true`
  - `core/skills/queue/scripts/queue-change-core.mjs:162:ConditionalExpression#2` - `core/skills/queue/scripts/queue-change-core.mjs:162` ConditionalExpression -> `true`
  - `core/skills/queue/scripts/queue-change-core.mjs:168:ConditionalExpression#2` - `core/skills/queue/scripts/queue-change-core.mjs:168` ConditionalExpression -> `true`
  - `core/skills/queue/scripts/queue-change-core.mjs:165:BooleanLiteral` - `core/skills/queue/scripts/queue-change-core.mjs:165` BooleanLiteral -> `true`
  - `core/skills/queue/scripts/queue-core.mjs:27:ArrayDeclaration` - `core/skills/queue/scripts/queue-core.mjs:27` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/queue/scripts/queue-core.mjs:33:ConditionalExpression` - `core/skills/queue/scripts/queue-core.mjs:33` ConditionalExpression -> `true`
  - `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration` - `core/skills/queue/scripts/queue-core.mjs:146` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration#2` - `core/skills/queue/scripts/queue-core.mjs:146` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/queue/scripts/queue-core.mjs:159:ArrayDeclaration#2` - `core/skills/queue/scripts/queue-core.mjs:159` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration` - `core/skills/queue/scripts/queue-core.mjs:165` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/queue/scripts/queue-core.mjs:160:MethodExpression` - `core/skills/queue/scripts/queue-core.mjs:160` MethodExpression -> `b.products.every(slug => wanted.includes(slug))`
  - `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration#2` - `core/skills/queue/scripts/queue-core.mjs:165` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/queue/scripts/queue-core.mjs:239:ArrayDeclaration` - `core/skills/queue/scripts/queue-core.mjs:239` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/queue/scripts/queue-history-core.mjs:94:ArrayDeclaration` - `core/skills/queue/scripts/queue-history-core.mjs:94` ArrayDeclaration -> `["Stryker was here"]`
  - `core/skills/queue/scripts/queue-history-core.mjs:144:BooleanLiteral` - `core/skills/queue/scripts/queue-history-core.mjs:144` BooleanLiteral -> `false`
  - `core/skills/queue/scripts/queue-history-core.mjs:146:ArrayDeclaration` - `core/skills/queue/scripts/queue-history-core.mjs:146` ArrayDeclaration -> `[]`
  - `core/skills/queue/scripts/queue-history-core.mjs:171:ConditionalExpression#2` - `core/skills/queue/scripts/queue-history-core.mjs:171` ConditionalExpression -> `true`
  - `core/skills/queue/scripts/queue-history-core.mjs:238:ConditionalExpression#3` - `core/skills/queue/scripts/queue-history-core.mjs:238` ConditionalExpression -> `true`
- **Waived:** 34
- **Critique:** none
- **Confirmed equivalents:**
  - `core/skills/queue/scripts/queue-core.mjs:27:ArrayDeclaration` - the extra string row has "r" at index 2; completedPhases and isGreen test index 2 only for completed, in progress or gating, so no plan text changes a result
  - `core/skills/queue/scripts/queue-core.mjs:33:ConditionalExpression` - the mutant is cells.length >= 3 -> true; a row with fewer than 3 cells has no cells[2], so no caller matches it
  - `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration` - a difference needs heldAt or a cut equal to the mutant string; both are commit hashes, null or 'tip'
  - `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration#2` - the string element has cut undefined, whose index -1 is never greater than held
  - `core/skills/queue/scripts/queue-core.mjs:159:ArrayDeclaration#2` - wanted is only compared with branch Product slugs, and the mutant string is not a slug
  - `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration` - a difference needs a sessions key equal to the mutant string; the keys are context-*.md file names
  - `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration#2` - landed is only tested with includes(product), and product is a validated slug
  - `core/skills/queue/scripts/queue-core.mjs:239:ArrayDeclaration` - warning is read only by the length > 1 test and the join inside it, so a default of length 1 prints nothing
  - `core/skills/queue/scripts/queue-history-core.mjs:94:ArrayDeclaration` - completed entries are never deleted, so if the default applies at the done check it also applied in hold and the baseline filters it out
  - `core/skills/queue/scripts/queue-history-core.mjs:144:BooleanLiteral` - shared is read only when heldAt is not null, and hold sets both at the same time
  - `core/skills/queue/scripts/queue-history-core.mjs:171:ConditionalExpression#2` - the mutant only adds an undefined key to completed; lookups use a validated slug
- **Verdict:** approve
- **Claims:**
  - `core/skills/queue/scripts/queue-core.mjs:27:ArrayDeclaration` - the extra string row has index 2 equal to "r", which never matches "completed", "in progress" or "gating", the only values any caller tests for.
  - `core/skills/queue/scripts/queue-core.mjs:33:ConditionalExpression` - the mutant is cells.length >= 3 -> true; a shorter row has no cells[2], so it never matches any status a caller tests for.
  - `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration` - the default mainLine only matters if heldAt or a cut is the literal mutant string, which is never a commit hash.
  - `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration#2` - a string element in cuts has an undefined cut, whose index of -1 is never greater than the held index, so it is never found.
  - `core/skills/queue/scripts/queue-core.mjs:159:ArrayDeclaration#2` - the mutant string has spaces and capitals, so it is not a Product slug and matches no branch Product.
  - `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration` - the extra owned name has no text in sessions, so belongingSessions filters it out.
  - `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration#2` - landed is only asked whether it includes a Product slug, which the mutant string can never be.
  - `core/skills/queue/scripts/queue-core.mjs:239:ArrayDeclaration` - a one-element default warning list is not longer than 1, so no Warning line prints.
  - `core/skills/queue/scripts/queue-history-core.mjs:94:ArrayDeclaration` - when the default applies at the done check it also applied at the baseline, so the extra string is always filtered out.
  - `core/skills/queue/scripts/queue-history-core.mjs:144:BooleanLiteral` - shared is read only after heldAt is set, and hold() overwrites shared at that point.
  - `core/skills/queue/scripts/queue-history-core.mjs:171:ConditionalExpression#2` - the mutant only adds entries under the undefined key of the completed map, which is never read.
- **Waiver drafts:**
  - `core/skills/queue/scripts/queue-core.mjs:27:ArrayDeclaration` - `{"file":"core/skills/queue/scripts/queue-core.mjs","mutator":"ArrayDeclaration","source":"  const rows = [];","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `core/skills/queue/scripts/queue-core.mjs:27:ArrayDeclaration`
  - `core/skills/queue/scripts/queue-core.mjs:33:ConditionalExpression` - `{"file":"core/skills/queue/scripts/queue-core.mjs","mutator":"ConditionalExpression","source":"      if (cells.length >= 3 && /^P\\d+$/.test(cells[0])) rows.push(cells);","diff":"true","occurrences":[1]}` - 1 survivors: `core/skills/queue/scripts/queue-core.mjs:33:ConditionalExpression`
  - `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration` - `{"file":"core/skills/queue/scripts/queue-core.mjs","mutator":"ArrayDeclaration","source":"export function reliefState({ heldAt, branch, mainLine = [], cuts = [] }) {","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 2 survivors: `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration`, `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration#2`
  - `core/skills/queue/scripts/queue-core.mjs:159:ArrayDeclaration#2` - `{"file":"core/skills/queue/scripts/queue-core.mjs","mutator":"ArrayDeclaration","source":"  const wanted = active ? [held.relief.product] : feature?.products ?? [];","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `core/skills/queue/scripts/queue-core.mjs:159:ArrayDeclaration#2`
  - `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration` - `{"file":"core/skills/queue/scripts/queue-core.mjs","mutator":"ArrayDeclaration","source":"export function reliefStatus({ relief, sessions = {}, owned = [], landed = [], spec = null, plan }) {","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 2 survivors: `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration`, `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration#2`
  - `core/skills/queue/scripts/queue-core.mjs:239:ArrayDeclaration` - `{"file":"core/skills/queue/scripts/queue-core.mjs","mutator":"ArrayDeclaration","source":"export function renderStatus({ branch, open, parked, live = null, relief = null, allDone = false, warning = [], next = null, blocked = null, mismatch = [] }) {","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `core/skills/queue/scripts/queue-core.mjs:239:ArrayDeclaration`
  - `core/skills/queue/scripts/queue-history-core.mjs:94:ArrayDeclaration` - `{"file":"core/skills/queue/scripts/queue-history-core.mjs","mutator":"ArrayDeclaration","source":"  const completedOf = (slug) => completed.get(slug) ?? [];","diff":"[\"Stryker was here\"]","occurrences":[1]}` - 1 survivors: `core/skills/queue/scripts/queue-history-core.mjs:94:ArrayDeclaration`
  - `core/skills/queue/scripts/queue-history-core.mjs:144:BooleanLiteral` - `{"file":"core/skills/queue/scripts/queue-history-core.mjs","mutator":"BooleanLiteral","source":"      shared: true,","diff":"false","occurrences":[1]}` - 1 survivors: `core/skills/queue/scripts/queue-history-core.mjs:144:BooleanLiteral`
  - `core/skills/queue/scripts/queue-history-core.mjs:171:ConditionalExpression#2` - `{"file":"core/skills/queue/scripts/queue-history-core.mjs","mutator":"ConditionalExpression","source":"      if (slug !== undefined) completed.set(slug, completedPhases(state.get(path) ?? null));","diff":"true","occurrences":[1]}` - 1 survivors: `core/skills/queue/scripts/queue-history-core.mjs:171:ConditionalExpression#2`
- **Files:** edit `tests/unit/queue-change-core.test.mjs`; edit `tests/unit/queue-core.test.mjs`; edit `tests/unit/queue-history-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/queue-change-core.test.mjs tests/unit/queue-core.test.mjs tests/unit/queue-history-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/queue/scripts/queue-core.mjs:27:ArrayDeclaration`, `core/skills/queue/scripts/queue-core.mjs:33:ConditionalExpression`, `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration`, `core/skills/queue/scripts/queue-core.mjs:146:ArrayDeclaration#2`, `core/skills/queue/scripts/queue-core.mjs:159:ArrayDeclaration#2`, `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration`, `core/skills/queue/scripts/queue-core.mjs:165:ArrayDeclaration#2`, `core/skills/queue/scripts/queue-core.mjs:239:ArrayDeclaration`, `core/skills/queue/scripts/queue-history-core.mjs:94:ArrayDeclaration`, `core/skills/queue/scripts/queue-history-core.mjs:144:BooleanLiteral`, `core/skills/queue/scripts/queue-history-core.mjs:171:ConditionalExpression#2`
- **Rerun waived:** 34
- **Rerun summary:** Mutation: stryker-node-esm - 3 files, 1536 killed, 45 survived, 0 no coverage, score 97.2%
- **Rerun log:** `reports/mutation/stryker.log`

## S11 - Regression cases for S13

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R191-27, R191-28, R191-29, R190-20, R190-21, R190-22, R188-13, R186-27
- **Restores:** R191-27, R191-28, R191-29, R190-20, R190-21, R190-22, R188-13, R186-27
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s11.test.mjs`
- **Goal:** An Entry that is dropped and added again under the same name is a new Entry, as R191 (all changes apply in order), R190 (completion counts from the `main` commit that first held this `Relief`), R189 (dropped is an end state), and R186 require. The merged finding: the replay in `core/skills/queue/scripts/queue-history-core.mjs` knows an Entry only by consecutive file versions with the same name (plus `Product` for a `Relief`), so the new Entry inherits the old one's start, baseline, done state, and Sessions. Build each repository with `core/tools/workflow-core/tests/support/queue-repo.mjs`, as `p43-s02.test.mjs`, `p43-s04.test.mjs`, and `p43-s05.test.mjs` do; the base is that of S05. RELIEF is `defect` `fix-total` on `calc`; READD is `[{"op":"drop","name":"fix-total"},{"op":"add-relief","name":"fix-total","product":"calc","route":"defect","focus":"again"}]`. Assert only the lines, exit codes, and the file fields named here; the committed Entry may hold one more key that this Card does not name, so never compare a re-added Entry with `deepEqual`. Failing inputs:
  - R191-27: done `fix-total` in the file on `main`; `preview`, then `apply`, get READD. Both exit 0 and print `Relief: fix-total on calc (defect) - active` and last `Next: /work-planner calc bug: again`; the committed `relief` has `focus` `again` and `phases` 1.
  - R191-28: active `fix-total` with `phases` 2 and 1 new `completed` `Phase` on `main`; `apply` gets READD. The committed `relief` has `focus` `again` and `phases` 1, and status shows it as `active`.
  - R191-29: done `fix-total` in the file; `apply` gets READD on open `workflow/calc-p04`. The committed `relief` has `focus` `again`, and stdout holds `Relief: fix-total on calc (defect) - pending until workflow/calc-p04 lands on main`.
  - R190-20: `main` holds `fix-total`, once done and once active. On an open `calc` branch, `apply` gets the `drop`, then a second `apply` gets the `add-relief`. The branch lands as one squash commit with its `Phase` `completed` and is deleted. `status` on `main` prints `Relief: fix-total on calc (defect) - active` and `Paused: export`.
  - R190-21: active `change` `fix-total` with a final Session of its own; `apply` gets the `drop` and an `add-relief` of `fix-total` on `calc` with `route` `change` and `focus` `again`. The line below `Relief:` is `- calc: needs session (Next: plan P03)` and the last line is `Next: /brain-storm again - Relief fix-total, Product: calc, one Phase only`.
  - R190-22: done `fix-total`; `apply` gets READD plus `amend-relief` of `fix-total` with `phases` 2, and then 1 new `completed` `Phase` lands on `main`. `status` prints `Relief: fix-total on calc (defect) - active`.
  - R188-13: done `Feature` `export` on `calc` in the file; `apply` gets `drop` `export` and `add-feature` `export` with `products` `["report"]` and `focus` `new`. It exits 0 and prints `Active: export` and `- report: needs session (new Product)`.
  - R186-27: done `Feature` `export` on `main`; the same `drop` and `add-feature` run as two `apply` runs on open `workflow/aaa-p01`, which lands as one squash commit and is deleted. `status` on `main` prints `Active: export`.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R191-27|R191-28|R191-29|R190-20|R190-21|R190-22|R188-13|R186-27)\]" core/tools/workflow-core/tests/acceptance/p43-s11.test.mjs` exits 0
- **Verdict:** approve

## S12 - Regression cases for S14

- **Kind:** test-fix
- **Scope:** regression
- **Depends on:** none
- **Adds:** R189-11, R189-12, R189-13, R189-14, R190-23, R186-28, R186-29
- **Restores:** R189-11, R189-12, R189-13, R189-14, R190-23, R186-28, R186-29
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s12.test.mjs`
- **Goal:** Whether a `Relief` exists is judged on `main`, also when the branch that is read holds an older copy of the `Feature Queue`, as R189 (`main` holds it; at most one that is not done) and R186 (done and dropped Entries are in no output) require. The merged finding: the replay's last step in `core/skills/queue/scripts/queue-history-core.mjs` takes the branch's copy, so a `Relief` that `main` holds is missing from the output, a second one is accepted, and one that `main` dropped or removed comes back. Build each repository with `core/tools/workflow-core/tests/support/queue-repo.mjs`, as `p43-s03.test.mjs` and `p43-s07.test.mjs` do. `Feature` `export` is on `calc`; `fix-total` is a `defect` `Relief` on `calc`; OTHER is an `add-relief` named `other` on `calc`. Failing inputs:
  - R189-11: open `workflow/calc-p03` and `workflow/report-p01`, both cut before any `Relief`. `fix-total` is applied on `workflow/report-p01`, which lands on `main` and is deleted. `status` on `main` and on `workflow/calc-p03` prints `Relief: fix-total on calc (defect) - pending until workflow/calc-p03 lands on main`, directly followed by `Active: export`, and last `Next: /pull-work calc`.
  - R189-12: the same repository; `apply` gets OTHER on `workflow/calc-p03`. It exits 3 with `queue: relief-exists: fix-total is pending; finish or drop it first.`, and HEAD and the file are unchanged.
  - R189-13: branch `notes` changes only `docs/n.md` and was cut before `main` held `fix-total`; `notes` is checked out. `status` prints `Relief: fix-total on calc (defect) - active` and `Paused: export`; OTHER exits 3 with `queue: relief-exists: fix-total is active; finish or drop it first.`
  - R189-14: open `workflow/retire-aaa` cut before `main` held `fix-total`; `status` on `main` prints `Relief: fix-total on calc (defect) - pending until workflow/retire-aaa lands on main`. Build the retire branch name from parts when a locked rule forbids its spelling.
  - R190-23: the repository of R189-13; `node core/skills/queue/scripts/relief.mjs calc` on `notes` prints exactly `{"name":"fix-total","route":"defect","sessions":[]}`.
  - R186-28: `main` holds `fix-total`; `workflow/calc-p03` and `workflow/report-p01` are both cut after that. `apply` drops `fix-total` on `workflow/report-p01`, which lands on `main` and is deleted. `status` on `main` and on `workflow/calc-p03` prints no `Relief:` line, and `preview` of OTHER on `workflow/calc-p03` exits 0.
  - R186-29: `main` holds `fix-total`; `workflow/aaa-p01` and `workflow/report-p01` are both cut after that. The `Relief`'s `Phase` lands on `main`. `workflow/aaa-p01` merges `main`, runs `apply` with `[]`, lands, and is deleted. `status` on `main`, which reads `workflow/report-p01`, prints no `Relief:` line.
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R189-11|R189-12|R189-13|R189-14|R190-23|R186-28|R186-29)\]" core/tools/workflow-core/tests/acceptance/p43-s12.test.mjs` exits 0
- **Verdict:** approve

## S13 - Review round 1 fix: an Entry added again under a dropped name is taken for the old one

- **Kind:** fix
- **Goal:** An Entry that is dropped, or removed as done, and then added again under the same name starts as a new Entry, in `preview`, `apply`, and `status`, on `main` and on an open `Working Branch`, in both lanes. This reaches: (a) a done `Relief` with `drop` and `add-relief` in one array; (b) an active `Relief` with `phases` 2 and 1 landed `Phase`, same array; (c) an active `change` `Relief` with a Session, same array; (d) `drop`, `add-relief`, and `amend-relief` with `phases` 2 in one array; (e) `drop` and `add-relief` as two `apply` runs on a branch that lands as a squash commit; (f) a done `Feature` with `drop` and `add-feature` in one array; (g) the same `Feature` changes as two `apply` runs on a branch that lands as a squash commit.
- **Depends on:** S11
- **Tier:** senior - adds one bookkeeping key to the `Feature Queue` and changes how the replay knows an Entry
- **Restores:** review - an Entry that is dropped and added again under the same name is taken for the old Entry (R186, R188, R189, R190, R191); reaches Card Kinds not applicable; both lanes; run modes `preview`, `apply`, and `status` on `main` and on an open `Working Branch`; inputs (a) to (g) of the Goal
- **Pre-fix:** bf0fde458c310f4340851b3474843235e0027b95
- **Files:** edit `core/skills/queue/scripts/queue-history-core.mjs`, `core/skills/queue/scripts/queue-change-core.mjs`, `core/skills/queue/scripts/queue-file-core.mjs`, `core/skills/queue/scripts/queue.mjs`, `tests/unit/queue-history-core.test.mjs`, `tests/unit/queue-change-core.test.mjs`, `tests/unit/queue-file-core.test.mjs`
- **Patterns:** `core/skills/queue/scripts/queue-history-core.mjs:114 - updateEntries keeps an Entry by name`; `core/skills/queue/scripts/queue-history-core.mjs:133 - updateRelief and the same test`; `core/skills/queue/scripts/queue-change-core.mjs:134 - applyChanges and its facts`; `core/skills/queue/scripts/queue-file-core.mjs:8 - key lists`
- **Decisions:**
  - R186 and Left To Planning allow bookkeeping keys that `apply` writes. The key is `again`, an integer of 1 or more, optional, and the last key of a `Feature` or a `Relief`. It counts how often the name was used again and holds no stage, status, or date. A missing `again` counts as 0.
  - `parseQueue` accepts `again` on a `Feature` and on the `Relief`. Any other value gives `<path>.again is not an integer of 1 or more`, as the last value fault of that Entry. Every other unknown key stays malformed (locked `[R191-02]`), and a file without the key stays valid.
  - `applyChanges` writes the key only for an `add-feature` or `add-relief` whose name an Entry of the same kind holds in the queue before the changes or in `main`'s committed queue: `again` is the larger `again` of those Entries, plus 1. Its facts gain `mainQueue` (the parsed queue of `refs/heads/main`, or `null` with no file or a malformed one), which `checkChanges()` passes; a missing value reads as `null`. An ordinary add writes no key (locked `[R189-08]`, `[R191-25]`).
  - `amend-feature`, `amend-relief`, and `move-feature` keep the key. `status`, `preview`, and `relief.mjs` never print it, and no change object takes it: `again` in a change stays `extra field`.
  - The replay's identity of an Entry is its name and `again`, and for a `Relief` also its `product`. An Entry whose identity leaves the file is dropped when it was not done, as today, also when a new Entry with the same name takes its place.
  - `queue: duplicate-name` stays for an add with no `drop` before it, and `queue: already-landed` for a `Feature` whose `Product`s all landed.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `queue-core.mjs`, `relief.mjs`, or a file in `core/skills/pull-work/scripts/`; edit `.workflow/`; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R191-27|R191-28|R191-29|R190-20|R190-21|R190-22|R188-13|R186-27)\]" core/tools/workflow-core/tests/acceptance/p43-s11.test.mjs` and `node --test --test-reporter=tap tests/unit/queue-history-core.test.mjs tests/unit/queue-change-core.test.mjs tests/unit/queue-file-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S14 - Review round 1 fix: a stale branch copy of the `Feature Queue` overrules `main`'s `Relief`

- **Kind:** fix
- **Goal:** `main` decides whether a `Relief` exists unless the branch that is read changed it itself, in `status`, `preview`, `apply`, and `relief.mjs`, on `main` and on a checked-out branch, in both lanes. This reaches: (a) a leading `workflow/*` branch cut before `main` held the `Relief`; (b) `add-relief` on that branch; (c) an older `workflow/retire-<slug>` branch that leads; (d) a checked-out branch with no `Phase` work, cut before `main` held the `Relief`; (e) a `Relief` that another branch dropped and landed, with a stale copy on the leading branch; (f) a done `Relief` that was removed on `main`, with a stale copy on an older branch.
- **Depends on:** S12, S13
- **Tier:** senior - changes which copy of the `Feature Queue` the replay trusts for the `Relief`
- **Restores:** review - the replay's last step lets a stale branch copy of the `Feature Queue` overrule what `main` holds for the `Relief` (R185, R186, R189, R190); reaches Card Kinds not applicable; both lanes; run modes `status`, `preview`, `apply`, and `relief.mjs` on `main` and on a checked-out branch; inputs (a) to (f) of the Goal
- **Pre-fix:** bf0fde458c310f4340851b3474843235e0027b95
- **Files:** edit `core/skills/queue/scripts/queue.mjs`, `core/skills/queue/scripts/queue-history-core.mjs`, `core/skills/queue/scripts/queue-core.mjs`, `core/skills/queue/scripts/queue-change-core.mjs`, `tests/unit/queue-history-core.test.mjs`, `tests/unit/queue-core.test.mjs`, `tests/unit/queue-change-core.test.mjs`
- **Patterns:** `core/skills/queue/scripts/queue-history-core.mjs:133 - updateRelief`; `core/skills/queue/scripts/queue.mjs:152 - history()`; `core/skills/queue/scripts/queue.mjs:262 - cutFacts`; `core/skills/queue/scripts/queue.mjs:305 - gather()`; `core/skills/queue/scripts/queue.mjs:428 - checkChanges()`
- **Decisions:**
  - Which `Relief` counts, when the queue that is read is not `main`'s own (the leading branch on `main`, or the working tree or preview text on another branch or a detached HEAD): compare its `relief` with the `relief` in the `Feature Queue` at `git merge-base main <that branch or HEAD>`. Equal in every key, or both `null`: the branch did not change it, and `main`'s `relief` counts. Different: the branch's `relief` counts, as today. `git merge-base` is right here, because merging `main` brings its queue along; it stays forbidden for the cut commit (S03).
  - The pure replay takes that answer as an input. When `main`'s `relief` counts, no step off `main`, including the last one, changes the `Relief`; `heldAt`, the baseline, `done`, and the owned Sessions work as today. `Feature`s keep R186's read rule: they come from the branch that is read.
  - `cutFacts` also runs when only `main` holds a `Relief`, and so does the replay when the queue that is read has no Entry. A run with no `Relief` on `main` or in the queue that is read makes no additional `rev-list` call.
  - `checkChanges()`: when `main`'s `Relief` counts and is not done, and the file does not hold it, `applyChanges` gets it as the new fact `otherRelief` (`{ name, state }`, else `null`), and `add-relief` fails with `relief-exists` and that name and state. When the file holds a stale `Relief` that `main` dropped or removed, its `reliefState` is `done`, so an `add-relief` replaces it.
  - `apply` never copies `main`'s `Relief` into the branch's file, and leaves a stale one there unless a change replaces or drops it or it is done.
  - Out of scope: a `Relief` that only another open branch holds and that has not landed. Print nothing for it, as today.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `queue-file-core.mjs`, `relief.mjs`, or a file in `core/skills/pull-work/scripts/`; edit `.workflow/`; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R189-11|R189-12|R189-13|R189-14|R190-23|R186-28|R186-29)\]" core/tools/workflow-core/tests/acceptance/p43-s12.test.mjs` and `node --test --test-reporter=tap tests/unit/queue-history-core.test.mjs tests/unit/queue-core.test.mjs tests/unit/queue-change-core.test.mjs` exit 0
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S15 - Kill P43 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `928c6e658630daa410b2a5f9e4ef9a0d6c19311c`
- **Targets:**
  - `core/skills/queue/scripts/queue-change-core.mjs:101:ConditionalExpression#4` - `core/skills/queue/scripts/queue-change-core.mjs:101` ConditionalExpression -> `true`
- **Waived:** 46
- **Critique:** none
- **Confirmed equivalents:**
  - `core/skills/queue/scripts/queue-change-core.mjs:101:ConditionalExpression#4` - no input within the contract differs: featureAgain passes find() results, and reliefAgain could pass null only with an undefined name, which parseChanges refuses
- **Verdict:** approve
- **Claims:**
  - `core/skills/queue/scripts/queue-change-core.mjs:101:ConditionalExpression#4` - held never contains null, because both callers pass only a found Entry or undefined for any change with a name, which parseChanges requires.
- **Waiver drafts:**
  - `core/skills/queue/scripts/queue-change-core.mjs:101:ConditionalExpression#4` - `{"file":"core/skills/queue/scripts/queue-change-core.mjs","mutator":"ConditionalExpression","source":"  const counts = held.filter((entry) => entry !== undefined && entry !== null).map((entry) => entry.again ?? 0);","diff":"true","occurrences":[1]}` - 1 survivors: `core/skills/queue/scripts/queue-change-core.mjs:101:ConditionalExpression#4`
- **Files:** edit `tests/unit/queue-change-core.test.mjs`; edit `tests/unit/queue-core.test.mjs`; edit `tests/unit/queue-file-core.test.mjs`; edit `tests/unit/queue-history-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/queue-change-core.test.mjs tests/unit/queue-core.test.mjs tests/unit/queue-file-core.test.mjs tests/unit/queue-history-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** `core/skills/queue/scripts/queue-change-core.mjs:101:ConditionalExpression#4`
- **Rerun waived:** 46
- **Rerun summary:** Mutation: stryker-node-esm - 4 files, 1915 killed, 47 survived, 0 no coverage, score 97.6%
- **Rerun log:** `reports/mutation/stryker.log`

## S16 - Review stopped: spec-gap

- **Kind:** fix
- **Diagnosis:** Trigger `spec-gap`, round 2 (refix, pre-fix `81ef1ce`), on M3. No fix Card of the round is dispatched until the spec answers it. All findings were reproduced in temporary repositories.
  - Finding (M3): the spec does not say what `drop` and `amend-relief` do when `main`'s `Relief` is newer than the copy on the checked-out branch. R189 lets a `Relief` be dropped from `pending` or `active` and R190 lets `phases` be raised, and R191 makes the checked-out branch the only place to write. R191 also wants the file not to change on both sides of a landing, and here `main`'s side has changed already.
  - Observed: the branch lacks the `Relief` -> both exit 3 with `unknown-entry`, although status shows it and `add-relief` says "finish or drop it first". The branch holds `phases` 1 and `main` holds 2 -> `phases` 3 is refused, `phases` 2 is accepted, and a `focus` amend commits `phases` 1. `main` dropped the `Relief` and added it again -> `amend-relief` revives the old copy. Every accepted change that differed from `main` gave a merge conflict in `.workflow/feature-queue.json`.
  - Option A (recommended by `phase-lead`): refuse with exit 3 and a pinned line such as `queue: stale-relief: <name> changed on main; merge main into <branch>, then rerun.` It needs no new key and causes no conflict; R134 already merges `main` when `/pull-work` or `/work-planner` starts on the branch. Limit it to `drop` and `amend-relief`: locked `[R186-28]` and `[R189-12]` pin `add-relief`.
  - Option B: write it on the branch. `amend-relief` starts from `main`'s values and `drop` writes a new bookkeeping key; a merge conflict at the next sync is likely.
  - Merged: M1 - a new Entry can take a name that `main` already uses - sources: `core/skills/queue/scripts/queue-change-core.mjs:187` (Contract & Edge Cases; Cross-File & Sibling Consistency), `core/skills/queue/scripts/queue-change-core.mjs:170` (sibling sweep). `add-feature` `fix-total` exits 0, and after merging `main` the file is malformed (`relief.name repeats fix-total`). Pinned by R186 and R188.
  - Merged: M2 - a stale copy of a `Relief` that `main` dropped or replaced can still be amended or dropped, which brings it back or hides `main`'s live `Relief` - sources: `core/skills/queue/scripts/queue.mjs:508` (Contract & Edge Cases; Cross-File & Sibling Consistency), `core/skills/queue/scripts/queue-change-core.mjs:197` (sibling sweep). Pinned by R186, R188, and R189.
  - Merged: M3 - `drop` and `amend-relief` of `main`'s open `Relief` fail, or edit old values, on a branch whose file lacks it or holds an older version - sources: `core/skills/queue/scripts/queue-change-core.mjs:197` and `:175` (Contract & Edge Cases), `core/skills/queue/scripts/queue-change-core.mjs:200` and `core/skills/queue/scripts/queue.mjs:505` (Cross-File & Sibling Consistency). Not pinned.
  - Root cause of all three: status shows the `Relief` that `main` decides, but `applyChanges` checks and edits the branch file's copy; `otherRelief` (S14) covers `add-relief` only.
  - Fix after the answer (one `senior` Card; `core/skills/queue/scripts/queue.mjs`, `core/skills/queue/scripts/queue-change-core.mjs`, `tests/unit/queue-change-core.test.mjs`; under option B also `queue-file-core.mjs`, `queue-history-core.mjs`, and their unit suites): `checkChanges()` works out one effective `Relief` and its state, `main`'s when `mainDecides`, else the file's, and every op uses it in place of `otherRelief`. `drop` and `amend-relief` of another name give `unknown-entry`, except that `drop` may clean a stale copy when `main` holds no `Relief`. `add-feature` checks its name against the effective `Relief`, open or done, and a stale copy in the file. `add-relief` also checks the `Feature`s that `main` holds and the merge base does not; one that the branch itself dropped stays reusable (S13, `[R186-27]`).
  - Regression cases that hold under both options (`core/tools/workflow-core/tests/acceptance/p43-s16.test.mjs` proposed; the next Card number decides), each exit 3 with HEAD and the file unchanged:
    - R188-14: the `[R189-11]` repository, on `workflow/calc-p03`, `add-feature` `fix-total` -> `queue: duplicate-name: fix-total`, in `preview` and `apply`.
    - R188-15: the `[R189-13]` repository, on `notes`, the same change -> the same line.
    - R188-16: `main` still holds done `fix-total` and the open branch was cut before it, the same change -> the same line.
    - R188-17: `Feature` `zz` landed through `report-p01`; on `workflow/calc-p03`, `add-relief` named `zz` -> `queue: duplicate-name: zz`.
    - R188-18: the `[R186-28]` repository, on `workflow/calc-p03`, `amend-relief` `fix-total` with `focus` `x`, and with `phases` 2 -> `queue: unknown-entry: fix-total`, and status prints no `Relief:` line.
    - R188-19: as `[R186-28]`, but `report-p01` also adds `Relief` `other`; on `workflow/calc-p03`, `drop` and `amend-relief` of `fix-total` -> `queue: unknown-entry: fix-total`, and status still prints `other` as `pending until workflow/calc-p03 lands on main`.
    - M3's cases depend on the answer; its next free IDs are R189-15 and R190-24.
- **Resolution:** the spec at `a9e2bc6` settles M3 with option A as a new line, `relief-behind-main` (R189). M2 and M3 -> S17; M1 -> S18. The proposed R188-18 and R188-19 expected `unknown-entry` for an old copy; R189 now gives `relief-behind-main`, so R189-19 and R189-20 replace them. The proposed R188-17 (`add-relief` under the name of a `Feature` that only `main` holds) is dropped: R189 takes only the `Relief` from `main`, not the `Feature`s.

## S17 - `drop` and `amend-relief` are refused on a branch that is behind on the `Relief`

- **Kind:** build
- **Goal:** On a checked-out branch that is behind `main` on the `Relief`, `queue.mjs preview` and `queue.mjs apply` refuse `drop` and `amend-relief` of the `Relief` that the branch or `main` holds, with exit 3 and `queue: relief-behind-main: <name>: merge main into <branch>, then rerun.`, and write nothing.
- **Depends on:** none
- **Tier:** senior - adds the fact that says a branch is behind, and orders the refusal among the existing change rules
- **Scenarios:**
  - Base: `Feature` `export` on `calc`; `fix-total` is a `defect` `Relief` on `calc`. LACKS: open `workflow/calc-p03` and `workflow/report-p01` are cut before any `Relief`; `fix-total` is applied on `workflow/report-p01`, which lands on `main` as a squash commit. HOLDS: `main` holds `fix-total` with `phases` 1 before both branches are cut. REFUSED `<name>`: `preview` and `apply` both exit 3, stdout is empty, stderr is exactly `queue: relief-behind-main: <name>: merge main into <branch>, then rerun.` with the checked-out branch, and HEAD and the file are unchanged.
  - R189-15: Given LACKS with `workflow/calc-p03` checked out, when the change is `drop` `fix-total`, then REFUSED `fix-total` (failure).
  - R189-16: Given R189-15's repository after `main` is merged into `workflow/calc-p03`, when `apply` gets the same `drop`, then it exits 0, HEAD on `workflow/calc-p03` is `docs(workflow): update feature queue`, the committed `relief` is `null`, and `status` there prints no `Relief:` line.
  - R189-17: Given LACKS with `workflow/calc-p03` checked out, when the array is `amend-feature` `export` with `focus` `new focus`, then `amend-relief` `fix-total` with `focus` `x`, then REFUSED `fix-total` (failure).
  - R189-18: Given HOLDS, where `workflow/report-p01` raises `phases` to 2 and lands, and `workflow/calc-p03` is checked out, when `amend-relief` sets `phases` to 2, and then to 3, then each is REFUSED `fix-total`; after `main` is merged in, `apply` with `phases` 3 exits 0 and the committed `relief` has `phases` 3.
  - R189-19: Given HOLDS, where `workflow/report-p01` drops `fix-total` and lands, and `workflow/calc-p03` is checked out, when the change is `amend-relief` with `focus` `x`, and then `drop`, of `fix-total`, then each is REFUSED `fix-total`, and `status` prints no `Relief:` line (failure).
  - R189-20: Given HOLDS, where `workflow/report-p01` applies `drop` `fix-total` with `add-relief` `other` (`defect`, on `calc`) and lands, and `workflow/calc-p03` is checked out, when `drop` and `amend-relief` with `focus` `x` name `fix-total`, and then `other`, then each is REFUSED with that name; `drop` `ghost` exits 3 with `queue: unknown-entry: ghost`; and `status` prints `Relief: other on calc (defect) - pending until workflow/calc-p03 lands on main`.
  - R189-21: Given HOLDS, where `workflow/report-p01` lands with no change to the `Feature Queue`, and `workflow/calc-p03` is checked out, when `apply` gets `drop` `fix-total`, then it exits 0 and the `relief` committed on `workflow/calc-p03` is `null`.
  - R189-22: Given open `workflow/aaa-p01` cut before `main` holds `fix-total`, and a `Phase` of `calc` that then lands on `main` so that `fix-total` is done but still in `main`'s file, when `drop` `fix-total` runs on `workflow/aaa-p01`, then REFUSED `fix-total` (failure).
  - R189-23: Given LACKS, where `workflow/calc-p03` also holds a second `Feature` `fix-total` on `calc`, committed there before the `Relief` lands, when `amend-relief` `fix-total` with `focus` `x` runs there, then it exits 3 with `queue: unknown-entry: fix-total`; and `apply` of `drop` `fix-total` exits 0 and leaves only `export` in the committed `features`.
  - R189-24: Given R189-19's repository, when `apply` gets `add-relief` `other` (`defect`, on `calc`) and then `amend-relief` `other` with `phases` 2, then it exits 0 and the committed `relief` has `name` `other` and `phases` 2.
  - R189-25: Given HOLDS, where `workflow/calc-p03` applies `amend-relief` with `focus` `mine`, and `workflow/report-p01` applies one with `focus` `theirs` and lands, when `apply` on `workflow/calc-p03` gets `amend-relief` with `focus` `mine too`, then it exits 0 and the `relief` committed there has `focus` `mine too`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s17.test.mjs`
- **Files:** edit `core/skills/queue/scripts/queue.mjs`, `core/skills/queue/scripts/queue-change-core.mjs`, `tests/unit/queue-change-core.test.mjs`
- **Patterns:** `core/skills/queue/scripts/queue-change-core.mjs:174 - amend-relief branch of applyChanges`; `core/skills/queue/scripts/queue-change-core.mjs:192 - drop branch of applyChanges`; `core/skills/queue/scripts/queue.mjs:505 - replayed.mainDecides in checkChanges`; `tests/unit/queue-change-core.test.mjs:424 - a unit case with otherRelief`
- **Decisions:**
  - The branch is behind when `replayed.mainDecides` is `true` and `sameRelief(parsed.queue.relief, <relief of mainQueue(), or null>)` is `false`. `mainDecides` already means that the branch's `relief` equals the one at its merge base with `main` in every key; `null`, a missing file, and a malformed file count as `null`. With no replay (`needsReplay` is `false`) the branch is not behind.
  - `applyChanges` gets one new fact, `behind`: `null` when the branch is not behind, else `{ branch, relief }`, where `branch` is the checked-out branch and `relief` is `main`'s `Relief` object, open or done, or `null`. A missing value reads as `null`. The facts comment above `applyChanges` names it. `otherRelief`, `reliefState`, and `mainQueue` stay as they are.
  - `drop` and `amend-relief` fail with `{ ok: false, line: 'queue: relief-behind-main: <name>: merge main into <branch>, then rerun.' }` when all of these hold: `behind` is not `null`; no `Feature` has the name, neither in `queue.features` (the file before the changes) nor in the working list; the name is that of `queue.relief` (the file's copy before the changes) or of `behind.relief`; and the current `Relief` with that name was not added by an earlier `add-relief` of the same array. This check comes before `unknown-entry` and before the `phases` check of the same change. `behind` stays the same for the whole array.
  - Changes are still checked in array order, and the first failing one gives the line. `invalid-change` faults of `parseChanges` and every `gitStop` line still come first.
  - The script never merges, never writes `main`'s `Relief` into the branch's file, and gives no hint on stdout. `status` and `relief.mjs` do not change.
  - So with a `Feature` `fix-total` in the file and a `Relief` `fix-total` on `main`, a second `drop` `fix-total` in one array fails with `unknown-entry`.
  - Unit cases: each of the four conditions alone turned off, that second `drop`, `behind.relief` `null`, a done `Relief`, and the order before the `phases` fault.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `queue-core.mjs`, `queue-history-core.mjs`, `queue-file-core.mjs`, `relief.mjs`, or `core/skills/queue/SKILL.md`; edit `.workflow/`; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R189-15|R189-16|R189-17|R189-18|R189-19|R189-20|R189-21|R189-22|R189-23|R189-24|R189-25)\]" core/tools/workflow-core/tests/acceptance/p43-s17.test.mjs` and `node --test --test-reporter=tap tests/unit/queue-change-core.test.mjs` exit 0; 11 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S18 - A new Entry cannot take the name of the `Relief` that `main` holds

- **Kind:** build
- **Goal:** On a checked-out branch that is behind `main` on the `Relief`, `add-feature` and `add-relief` check their name against the `Relief` that `main` holds, so a merge of `main` cannot give two Entries one name.
- **Depends on:** S17
- **Tier:** junior - two name checks over a fact that `applyChanges` already gets, with every value pinned
- **Scenarios:**
  - Base: `Feature` `export` on `calc`; `fix-total` is a `defect` `Relief` on `calc`; ADDF is `add-feature` `fix-total` with `products` `["calc"]` and `focus` `x`. TAKEN: `preview` and `apply` both exit 3, stdout is empty, stderr is exactly `queue: duplicate-name: fix-total`, and HEAD and the file are unchanged.
  - R188-14: Given open `workflow/calc-p03` cut before any `Relief`, and `fix-total` that reached `main` later with `workflow/report-p01`, when ADDF runs on `workflow/calc-p03`, then TAKEN (failure).
  - R188-15: Given branch `notes`, which changes only `docs/n.md` and was cut before `main` held `fix-total`, when ADDF runs on `notes`, then TAKEN (failure).
  - R188-16: Given open `workflow/aaa-p01` cut before `main` held `fix-total`, and a `Phase` of `calc` that then lands on `main` so that `fix-total` is done but still in `main`'s file, when ADDF, and then `add-relief` `fix-total` (`defect`, on `calc`, `focus` `again`), run on `workflow/aaa-p01`, then each is TAKEN (failure).
  - R188-17: Given `main` that held `fix-total` when `workflow/calc-p03` was cut and dropped it with a later landing, when ADDF runs on `workflow/calc-p03`, then TAKEN, because the branch's file still holds that name; and when `apply` gets `add-relief` `fix-total` (`defect`, on `calc`, `focus` `again`) there, then it exits 0, the committed `relief` has `focus` `again`, and stdout holds `Relief: fix-total on calc (defect) - pending until workflow/calc-p03 lands on main`.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s18.test.mjs`
- **Files:** edit `core/skills/queue/scripts/queue-change-core.mjs`, `tests/unit/queue-change-core.test.mjs`
- **Patterns:** `core/skills/queue/scripts/queue-change-core.mjs:170 - duplicate-name in add-relief`; `core/skills/queue/scripts/queue-change-core.mjs:187 - duplicate-name in add-feature`
- **Decisions:**
  - `applyChanges` reads the fact `behind`: `null` when the branch is not behind `main` on the `Relief`, else `{ branch, relief }`, where `relief` is `main`'s `Relief`, open or done, or `null`. The shell already passes it.
  - `add-feature` fails with `duplicate-name` when a `Feature` in the working list, the current `relief`, or `behind.relief` has the name.
  - `add-relief` keeps its order: `relief-exists` first, then `duplicate-name`. With `behind` `null` its name check stays as it is. With `behind` set, it fails with `duplicate-name` when a `Feature` in the working list or `behind.relief` has the name; the name of the old copy in the file is free, because `main` decides that this `Relief` is gone and the new one takes its place. The new `Relief` still gets `again` from `reliefAgain`.
  - A `Feature` that only `main` holds is not checked: R189 takes only the `Relief` from `main`.
  - Unit cases: `add-feature` and `add-relief` against an open and a done `behind.relief`, `add-relief` over an old copy of the same name with `behind.relief` `null`, and `behind` `null` with a done `Relief` of the same name in the file, which stays `duplicate-name`.
- **Do not:** edit `core/tools/workflow-core/tests/**`, `queue.mjs`, `queue-core.mjs`, `queue-history-core.mjs`, `queue-file-core.mjs`, or `relief.mjs`; edit `.workflow/`; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R188-14|R188-15|R188-16|R188-17)\]" core/tools/workflow-core/tests/acceptance/p43-s18.test.mjs` and `node --test --test-reporter=tap tests/unit/queue-change-core.test.mjs` exit 0; 4 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S19 - Every new Entry gets its own random ending

- **Kind:** build
- **Goal:** `/queue` gives every `Feature` and `Relief` that it proposes to add a name `<words>-<ending>`, where a command makes the 5 random characters, so two branches that add work under the same words give two different names.
- **Depends on:** S18
- **Tier:** junior - one small script after an existing pattern, one step sentence, and two label lines, all pinned
- **Scenarios:**
  - ENDING is `core/skills/queue/scripts/ending.mjs`. SHAPE is `^[a-z0-9]{5}$`.
  - R188-20: Given a Project Repo, when `node ENDING` runs with no argument, then it exits 0, stdout is one line that matches SHAPE and ends in one line feed, and stderr is empty; and with the argument `x` it exits 2, stdout is empty, and stderr is exactly `usage: node ending.mjs`.
  - R188-21: Given 20 runs of `node ENDING`, when their outputs are compared, then all 20 differ, and together they hold at least one digit and at least one letter from `g` to `z`.
  - R188-22: Given the `queue` skill in the copy layout and in the Home layout, each with `WORKFLOW_HOME` set and not set, when its `ending.mjs` runs from the Project Repo root, then each run exits 0 with a line that matches SHAPE, and HEAD, `git status --porcelain`, and the list of files in the repository are unchanged.
  - R188-23: Given the `## Triage` section of `core/skills/queue/SKILL.md`, when it is read, then step 2 holds `node .github/skills/queue/scripts/ending.mjs`, `add-feature`, `add-relief`, and `<words>-<ending>`, and no other step holds `ending.mjs`; its `- Ending:` line holds `Developer`, `Incubation`, `change`, and `keeps`; and its `- Ending failure:` line holds `ending.mjs`, `stop`, and `retry`.
  - R188-24: Given branches `one` and `two` cut from the same `main`, whose `Feature Queue` holds `export` on `calc`, and one ENDING run per new Entry, when `apply` on `one` gets `add-relief` and `apply` on `two` gets `add-feature`, each named `fix-total-<ending>` with its own ending, then both exit 0, each committed file holds exactly the name that was given, the two names differ, and `export` keeps its name on both.
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s19.test.mjs`
- **Files:** create `core/skills/queue/scripts/ending.mjs`; edit `core/skills/queue/SKILL.md`
- **Patterns:** `core/skills/queue/scripts/relief.mjs:1 - header comment, USAGE constant, and the last three lines that write the output and set the exit code`; `core/skills/queue/SKILL.md:34 - step 2`; `core/skills/queue/SKILL.md:45 - label lines after the steps`
- **Decisions:**
  - `ending.mjs` takes no argument. It joins 5 characters, each one `ALPHABET[randomInt(ALPHABET.length)]` with `ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789'` and `randomInt` from `node:crypto`, and prints them with one line feed. It imports nothing else, reads and writes no file, starts no process, and uses no network. Any argument gives exit 2 and `usage: node ending.mjs` on stderr.
  - The script holds no logic that a unit suite imports, so it needs no `-core.mjs` file and no unit suite.
  - Step 2 of `## Triage` gains, after its field list: for each `add-feature` and each `add-relief`, run `node .github/skills/queue/scripts/ending.mjs` once from the Project Repo root, and set `name` to `<words>-<ending>`, where `<words>` is lowercase kebab-case and `<ending>` is the printed line, for example `fix-total-k3f9a`.
  - New line `- Ending:` after the `- Temp file:` line: only `ending.mjs` makes an ending, never make one up; every new Entry gets its own, also when the Developer or an `Incubation` gives the words; after `change`, an Entry that stays in the proposal keeps its ending, also when its words change, and only an Entry that is new in the proposal gets another run.
  - New line `- Ending failure:` directly after `- Ending:`: when `ending.mjs` exits with a code other than 0, show its output word for word and stop before step 4; ask nothing, do not retry, and propose no name without an ending.
  - `queue.mjs` and its `-core.mjs` files stay as they are: they never add, remove, or require an ending.
  - Every existing step label, label line, and command in the skill stays as it is (locked `[R188-09]`, `[R188-10]`, `[R188-12]`, `[R190-15]`, `[R191-20]`, `[Q-cheap-triage]`).
- **Do not:** edit `core/tools/workflow-core/tests/**`, `queue.mjs`, `relief.mjs`, or a `-core.mjs` file; name the retire command or the agent-instructions file; edit `README.md`, `docs/`, or `.workflow/`; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R188-20|R188-21|R188-22|R188-23|R188-24)\]" core/tools/workflow-core/tests/acceptance/p43-s19.test.mjs` exits 0; 5 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S20 - `/queue` finds an Entry by its words without the ending

- **Kind:** build
- **Goal:** the Developer can name an existing Entry without its ending; `/queue` uses the full name that status shows, and asks which Entry is meant when more than one fits.
- **Depends on:** S19
- **Tier:** junior - one label line added to an existing section
- **Scenarios:**
  - R188-25: Given the `## Triage` section of `core/skills/queue/SKILL.md`, when it is read, then its `- Existing Entry:` line holds `full name`, `status`, `ending`, `amend-feature`, `move-feature`, `drop`, `amend-relief`, `which`, and `before step 4`.
  - R188-26: Given a `Feature Queue` that holds `Feature`s `export`, `export-a1b2c`, and `dark-mode`, when `apply` gets `drop` `export`, then it exits 0 and the committed `features` are `export-a1b2c` and `dark-mode`, in that order and otherwise unchanged.
  - R188-27: Given a `Feature Queue` that holds `export-a1b2c` and `export-9zk4q`, when `preview` and `apply` get `drop` `export`, then each exits 3 with `queue: unknown-entry: export` and HEAD and the file are unchanged; and when `apply` gets `drop` `export-9zk4q`, then it exits 0 and only `export-a1b2c` is left (failure).
- **Acceptance tests:** `core/tools/workflow-core/tests/acceptance/p43-s20.test.mjs`
- **Files:** edit `core/skills/queue/SKILL.md`
- **Patterns:** `core/skills/queue/SKILL.md:45 - label lines after the steps`
- **Decisions:**
  - New line `- Existing Entry:` directly after the `- Ending failure:` line: `amend-feature`, `move-feature`, `drop`, and `amend-relief` take the full name that status shows, and never a new ending; the Developer can leave the ending out of the text.
  - The same line gives the match rule: text that equals a full name always means that Entry; else an Entry fits when its name is the text's words, one hyphen, and a 5-character ending; when one Entry fits, use its full name; when more than one fits, ask which one is meant before step 4, and write nothing until the Developer answers.
  - This question is extra to the one question of step 5. The text of step 5 stays as it is.
  - R188-26 and R188-27 pass on the existing `queue.mjs`: a change names an Entry by its full name only, and the script never guesses.
  - Every existing step label, label line, and command in the skill stays as it is (locked `[R188-09]`, `[R188-10]`, `[R188-12]`, `[R190-15]`, `[R191-20]`, `[Q-cheap-triage]`).
- **Do not:** edit `core/tools/workflow-core/tests/**` or a script; name the retire command or the agent-instructions file; edit `README.md`, `docs/`, or `.workflow/`; add dependencies; run the mutation gate; commit
- **Done when:** `node --test --test-reporter=tap --test-name-pattern="\[(R188-25|R188-26|R188-27)\]" core/tools/workflow-core/tests/acceptance/p43-s20.test.mjs` exits 0; 3 target tests run
- **Stop and report if:** a file outside Files must change; a locked test looks wrong; same failure after 3 attempts

## S21 - Kill P43 mutation survivors, round 1

- **Kind:** fix
- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.
- **Depends on:** none
- **Tier:** senior - mutation fix round
- **Review:** none
- **Restores:** mutation - round 1 of 3
- **Round base:** `96f10c04c6d4a57b05e4127afa404e89cd65b1e6`
- **Targets:**
  - `core/skills/queue/scripts/queue-change-core.mjs:162:ConditionalExpression#3` - `core/skills/queue/scripts/queue-change-core.mjs:162` ConditionalExpression -> `true`
  - `core/skills/queue/scripts/queue-change-core.mjs:162:OptionalChaining` - `core/skills/queue/scripts/queue-change-core.mjs:162` OptionalChaining -> `relief.name`
- **Waived:** 47
- **Critique:** none
- **Confirmed equivalents:** none
- **Verdict:** approve
- **Files:** edit `tests/unit/queue-change-core.test.mjs`; edit `tests/unit/queue-core.test.mjs`; edit `tests/unit/queue-file-core.test.mjs`; edit `tests/unit/queue-history-core.test.mjs`
- **Patterns:** none
- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code
- **Do not:** edit production code, `core/tools/workflow-core/tests`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit
- **Done when:** `node --test --test-reporter=tap tests/unit/queue-change-core.test.mjs tests/unit/queue-core.test.mjs tests/unit/queue-file-core.test.mjs tests/unit/queue-history-core.test.mjs` exits 0
- **Stop and report if:** a file outside Files must change; same failure after 3 attempts
- **Rerun survivors:** none
- **Rerun waived:** 47
- **Rerun summary:** stryker-node-esm - 4 files, 1971 killed, 47 survived, 0 no coverage, score 97.7%
- **Rerun log:** `reports/mutation/stryker.log`
