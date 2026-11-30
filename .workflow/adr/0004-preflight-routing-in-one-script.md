# 0004. Preflight routing for `/work-planner` and `/pull-work` runs in one script

Status: Accepted

## Context
- The command split (workflow-core R92-R94) gives each command a fixed Preflight order (arguments, Glossary, plan selection, planning-due checks, clean tree, spec reconcile) and pins exact output lines: `Planning is due ...`, `Nothing to plan ...`, `Continue: run ...`, usage lines, and the Glossary message naming the invoking command.
- Both commands share plan selection, the Glossary check, the clean-tree check, and `Next` parsing, and run in two Harnesses and two layouts.

## Decision
- One Node script, `.github/skills/pull-work/scripts/route.mjs <work-planner|pull-work> [<argument text>...]`, runs Preflight for both commands. Its exit code is the protocol: 0 prints one JSON line naming the mode, 2 prints a usage line on stderr, 3 prints lines the skill relays verbatim and stops, 4 prints the candidates for the one plan-selection question.
- The skills only relay its output and act on the mode; they never re-derive routing in prose.

## Alternatives Considered
- `Routing written as skill prose` - the pinned output lines would depend on each model following the text, could only be tested through text markers, and would spend tokens on every run.
- `One script per command` - plan selection, Glossary, clean-tree, and `Next` parsing would be duplicated and free to drift between the commands.

## Consequences
- Routing is deterministic, black-box tested, and costs no model tokens; a routing change is one script edit plus its tests.
- The script lives under `pull-work/scripts/` but serves `/work-planner` too, so moving or renaming it touches both skills.
- New `Next` values or modes need a script change before a skill can use them.
