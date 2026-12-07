# 0005. Mutation fix rounds run as a script state machine with state under the git dir

Status: Accepted

## Context
- workflow-core R128 and R129 turn a mutation `exit 2` into up to 3 fix rounds inside one `/pull-work` Gate run. Each round has to carry state forward: rounds run, retries left, the first and latest gate results, survivors confirmed equivalent, the last critique, the current fix Card, and the earlier rounds' uncommitted unit-suite edits.
- Unit-suite edits stay uncommitted until `Mutation Reviewer` approves. Exhaustion and `exit 1` must revert every change and leave `git status --porcelain` empty, and the retry and waiver caps live only in Workflow Core.

## Decision
- The loop runs as the steps of one Node script, `.github/skills/pull-work/scripts/mutation-fix.mjs <card|fail|rerun|verdict|decide> <slug> <PNN>`. Its exit code is the protocol: 0 done, 1 R127 stop, 2 usage or no open round, 3 exhausted, 4 round failed with a retry left, 5 over-cap question. `/pull-work` dispatches the agents, copies their report lines onto the fix Card, asks the one over-cap question, and commits. It never tracks round state itself.
- Round state and the snapshot of earlier rounds' edits live in `<git-path workflow-core/mutation/<slug>-<PNN>>/` (`state.json`, `snapshot/`), written through `mutation-rounds.mjs`, which also holds the caps as constants. `mutation-run.mjs` opens that folder on `exit 2` and clears it on `exit 0` and `exit 1`.

## Alternatives Considered
- `State held by the /pull-work Conversation` - lost when a Conversation is interrupted or compacted, spends model tokens re-deriving it every round, and can only be tested through skill-text markers.
- `A tracked state file under .workflow/` - shows in `git status`, which breaks the clean-tree handoff, and would have to be reverted or committed along with the rounds.

## Consequences
- Caps, reverts, and round outcomes are deterministic and black-box tested, and cost no model tokens.
- The state is invisible to `git status`, so an interrupted run leaves a round folder that only the next `mutation-run.mjs` exit clears, and readers must know to look under the git dir.
- Agent reports reach the script only through fix-Card lines with pinned labels, so changing a report format means changing the script and its tests.
