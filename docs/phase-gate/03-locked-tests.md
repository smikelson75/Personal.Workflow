# Gate Step 4 — Locked Tests

[← Phase Gate hub](./README.md)

The fourth and last Gate step proves the oracle was not weakened: `git diff --exit-code <Tests locked> -- <oracle paths>` must show the acceptance tests and the locked unit tests byte-identical to the commit where they were locked. This is the backstop behind the real-time guard hook — together they stop an implementer from making code pass by changing what the tests expect.

## The Pieces

| Piece | Where | What it contributes |
| --- | --- | --- |
| `Tests locked:` ref | [plan.md](../../core/skills/work-planner/references/PLAN-FORMAT.md) | One plan-wide git ref: the commit the approved tests were locked at (`none (small lane)` for small plans) |
| `Oracle:` line | plan.md | Repo-relative paths whose union holds every Card's `Acceptance tests`, fixtures, and test configuration |
| Locked unit suites | A `unit/` folder directly inside an `Oracle` path | The tests of `(unit)` scenarios. They call only functions that the Card lists in `Public functions`, start no process, and touch no file. The Card names them under `Acceptance tests`, so the lock, the guard hook, and Fixture Repair treat them like acceptance tests |
| [public-functions.mjs](../../core/skills/pull-work/scripts/public-functions.mjs) `tests` | pull-work script, run by `/work-planner` before the Phase Review question | Names each function that a locked unit suite uses and its Card does not list. The Card stays `planned` until the line is gone |
| `Gate: lock:` | [phase-NN.md header](../../core/skills/work-planner/references/PHASE-FORMAT.md) | `git diff --exit-code <Tests locked> -- <oracle paths>` |
| [guard-locked-tests.mjs](../../core/hooks/scripts/guard-locked-tests.mjs) + [claude-settings.json](../../core/claude-settings.json) | Pre-tool hook | Denies edit/create/write/patch tool calls that target locked paths, in real time. Also denies `sleep`, `Start-Sleep`, `git archive`, and `git clone` to `junior-engineer` and `senior-engineer` |
| Fixture Repair pipeline | [pull-work SKILL.md](../../core/skills/pull-work/SKILL.md) + `test-author` + `test-reviewer` | The only sanctioned way a locked file changes mid-Phase without the user: fixture or harness-environment repairs, added regression cases, and changed calls of a public function, never a changed expectation. It also removes the old cases of a move Card that the user approved at Phase Review |
| [oracle-edit.mjs](../../core/skills/pull-work/scripts/oracle-edit.mjs) | pull-work script | Read-only. `check` tests that the uncommitted repair stays in the Card's `Acceptance tests` paths and keeps every locked assertion; for a move Card, that each moved case left its old file and stands in its unit suite. `retry` says whether a missed or rejected repair gets the Card's one retry |
| Two-commit relock | pull-work Commits table | `test(<slug>): repair fixtures for <SMM>` (or `add regression cases for <SMM>`, or `change calls for <SMM>`), then `docs(<slug>): relock tests after <SMM>`, where `<SMM>` is the Card served. A move Card serves no other Card, so its commits are `test(<slug>): move cases for SNN` and `docs(<slug>): relock tests after SNN` — a commit cannot record its own hash |

## Defense in Depth

```mermaid
flowchart TD
    subgraph T0["Phase Review (the lock is created)"]
        Approve["User approves Cards + tests"] --> LockC["Tests committed;<br/>plan.md Tests locked = that commit<br/>(separate commit: a commit cannot<br/>record its own hash)"]
    end

    subgraph T1["Layer 1 — real time, during implementation"]
        Hook["PreToolUse hook:<br/>guard-locked-tests.mjs"]
    end

    subgraph T2["Layer 2 — at the Gate"]
        Diff["git diff --exit-code<br/>&lt;Tests locked&gt; -- &lt;oracle&gt;"]
    end

    LockC --> Hook
    Hook -->|"edit targets oracle path<br/>tracked at the lock ref"| Deny["deny + reason:<br/>'Stop and report instead of editing it'"]
    Hook -->|not an oracle path,<br/>or repair/review window open| Allow["allow"]
    Allow --> Diff
    Diff -->|exit 0| PASS(["Step passes → Phase completed"])
    Diff -->|oracle changed| FAIL(["Gate fails → Triage:<br/>report to the user; never write a<br/>Card that accepts the change"])
```

### How the guard hook decides

[guard-locked-tests.mjs](../../core/hooks/scripts/guard-locked-tests.mjs) runs before every tool call ([claude-settings.json](../../core/claude-settings.json) wires it as a `PreToolUse` command hook, 10s timeout):

1. **Shell commands of the engineers:** deny a `Bash` or `PowerShell` call of `junior-engineer` or `senior-engineer` that starts `sleep`, `Start-Sleep`, `git archive`, or `git clone`, with or without a plan. The reason says what to do instead, and the denial is no stop of the Card. Text inside quotes, comments, and here-documents starts no command, and quotes and escapes are read by the rules of the call's shell. No other agent, and not the main session, is denied these commands.
2. Ignore non-edit tools (every tool whose name does not match `edit|create|write|patch|replace|insert`), then extract every target path from the tool arguments (including patch-format `*** Update File:` and `*** Move to:` lines).
3. For each path, find its repository root. Deny any edit of the Waiver File `.workflow/mutation-waivers.json`, with or without a plan; only the [mutation step](./04-mutation-testing.md) writes it. Then read every `.workflow/plans/*/plan.md` there: collect `Tests locked`, `Oracle`, and `Next`.
4. **Allow windows:** a plan whose `Next` is `phase review …` is skipped entirely (Phase Review may change tests); a plan whose `Next` is `fixture repair SNN` allows only that Card's `Acceptance tests` paths, read from the newest phase file.
5. Deny when the path is under an `Oracle` root, outside the allowed repair paths, and tracked at the lock ref — new test files for a future Card are not blocked.
6. **Fail open by design:** any internal error allows the call, because a broken guard must not block every call — the Gate's diff is the backstop. The same is true when `node` is missing from the PATH, or when Claude Code is started without the guard settings / Copilot CLI runs in an untrusted folder.

### Fixture Repair — the sanctioned exception

`Next: fixture repair SNN` opens a narrow window (no user involved) for a `test-fix` Card of one of four kinds:

- **`Scope: fixture`:** a locked test fails because its fixture had a second, unchecked fault, or because of its harness environment (environment variables, spawn options, temp folders, working folder). A harness-environment repair may touch a shared support file that the Card's `Acceptance tests` name. A `senior-engineer` stop can raise this Card as well as a `Late Fix`.
- **`Scope: regression`:** a Review fix gets new tagged cases that show the defect, with no existing line changed. A case is a unit case when its outcome is only what a listed public function returns. Every other case is an acceptance case. Every regression Card of a Review round is locked before any fix Card of that round starts.
- **`Scope: call`:** a public function that a Card lists needs another shape, so the locked unit tests that call it must follow. The Card names each function in `Changed calls` as `<path>: <old shape> -> <new shape>`. Only the import, the name, the form of the arguments, or the way the result is read may change. The input values, assertions, and titles stay. A call Card of a Review round is locked together with the regression Cards.
- **`Scope: move`:** the logic cases of slow tests go to locked unit suites and leave their old files. The user approves the Card, with the new unit cases, at Phase Review. The removal runs here once every Card in its `Depends on` is `completed` and no other kind of slice is `ready` or `in progress`. `Moves` names, per old file, the IDs that move and the IDs that stay. A moved case keeps its `Scenario` ID, input values, and expected result, and a staying case does not change.

```mermaid
sequenceDiagram
    participant PW as pull-work (main session)
    participant TA as test-author
    participant CHK as Fixture Repair Check (commands)
    participant TR as test-reviewer

    PW->>PW: restore card's test paths to Tests locked
    PW->>TA: card + Harness lines + spec + Glossary<br/>(+ focused-lint.mjs tests fix, with a lint.workflow.json)
    TA-->>PW: fixture repair, new regression cases,<br/>changed calls, or moved cases removed
    PW->>CHK: 1) oracle-edit.mjs check<br/>2) focused-lint.mjs tests check<br/>3) done-when.mjs own: only the Card's own tests run<br/>fixture: they pass, and the served card's scenarios<br/>may fail while it is not completed<br/>regression: each Adds test fails on an assertion<br/>call: each case is reported, passed or failed<br/>move: the staying and the new unit cases pass
    CHK-->>PW: pass / fail
    PW->>TR: card + spec + Glossary + lock ref (read-only)
    TR-->>PW: approve / reject
    alt both pass
        PW->>PW: commit repair, move Tests locked to that commit,<br/>second commit records the new ref in plan.md
        PW->>PW: dispatch a fresh engineer for the served card once<br/>no regression or call Card of the round is still planned<br/>(unless the served card is already completed;<br/>a move Card serves none)
    else first miss or reject, and oracle-edit.mjs retry allows it
        PW->>TA: once more, with the misses<br/>(draft kept, or restored to Tests locked)
        Note over PW,TR: the checks and the review run again
    else no retry allowed, or a second miss or reject
        PW->>PW: restore paths, set Scope: assertion,<br/>Next: phase review PNN (user decides)<br/>(a move Card keeps its Scope and ends blocked)
    end
```

`oracle-edit.mjs` is what makes "no expectation changed" a mechanical check: a fixture edit may not add or remove a line matching the Harness `assert` regex (e.g. `^\s*(assert|expect)|\btest\(`), and a regression edit may not remove a line and must tag its new cases with `Adds` IDs. A call edit may not add or remove an assert line or add a file, and each file it changes must name a function in `Changed calls`. A move edit is checked against `Moves`: each moved case is gone from its old file and stands in a unit suite of its line, and each staying case is still there. `test-reviewer` exists so the agent that edited a locked test never approves its own change. Any change to what a test *expects* (`Scope: assertion`) is an Escalate Only item — it goes to the user at Phase Review, never through this pipeline.

In a Project Repo with a `lint.workflow.json`, `focused-lint.mjs tests check` lints a new test file in full. A locked test file fails only for a lint or format miss it did not have at the lock, and the script never writes to it. Without that file the step checks nothing.

A Card gets one retry in total, whatever the kind of miss. The Card line `- **Repair retry:**` records it, so a new Conversation gives no second one. After a miss of the checks or a `reject`, `oracle-edit.mjs retry` prints one of three answers:

- **`Retry: keep`:** every miss is a tag, lint, format, or exception miss. The draft stays, and `test-author` changes only what the misses name.
- **`Retry: restore`:** there is another miss, such as a failed own test or a reviewer's reason. The paths go back to `Tests locked`, and `test-author` starts again with the misses.
- **`Retry: none`:** a locked assertion line or test title changed, or the Card already had its retry.

A `Cannot pass:` line from `test-author` or a `Retry: none` line from `test-reviewer` also rules the retry out. The repair is rejected when there is no retry, or when the retry misses too. If the spec does not say the result, the Brief also prints the `/behavior-spec` command to run.

## Non-negotiable at Triage

If this step fails — an oracle file changed since the lock outside an approved path — [Triage](./06-triage.md) reports it to the user and **never writes a Card that accepts the change**. It is one of the few hard escalations in the workflow.

<!-- tracked-doc: workflow-core -->
