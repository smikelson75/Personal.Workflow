# 0005. Workflow commands stay literal in both POSIX sh and PowerShell

Status: Accepted

## Context
- Workflow Core scripts print commands that agents then run (scoped `Done when` lines from `done-when.mjs`), and they receive commands from skill templates (`done-when.mjs tap '<command>'`).
- The two Harnesses run commands in different shells: POSIX sh (Git Bash on Windows) and PowerShell. ADR 0003 keeps both agent forms.
- Single quotes are literal in both shells, but a `'` inside them is escaped differently (`'\''` in sh, `''` in PowerShell). Double quotes expand `$` in both, and a backtick is command substitution in sh and the escape character in PowerShell. No single quoting covers every string in both shells.
- P28 Review found the `tap '<command>'` template breaking on any command holding a single quote, and a path printer emitting unbalanced quotes.

## Decision
- Every command a Core script prints or receives means the same in POSIX sh and PowerShell 7+; Windows PowerShell 5.1 is not a target.
- A command never reaches a Core script as one quoted command string. It arrives as short shell-safe arguments (slug, `PNN`, `SNN`, and values validated to a literal character set), or the script reads it from the file that holds it (`done-when.mjs tap --card <slug> <PNN> <SNN>` reads the Card's `Done when`).
- A path a Core script prints is bare when it is plain, single-quoted when it holds `$` or a backtick, and double-quoted otherwise. A path no quoting keeps literal in both shells (one holding `"`, or `'` together with `$` or a backtick) is a stop, exit 3, never a guess.

## Alternatives Considered
- `Per-shell escape rules in skill templates` - every template doubles and the agent must know which shell it is in.
- `Pin POSIX sh only` - breaks PowerShell sessions on Windows, which ADR 0003's second agent form uses.
- `Keep passing the command as one quoted argument` - breaks on any command holding a single quote, including setup `node -e "import('...')"` commands.

## Consequences
- Core never changes a command on its way in, and no value is expanded or substituted by the shell between Core and the runner.
- New Core CLIs take identifiers or file references instead of free command text; values that must cross the shell are validated to characters literal in both shells.
- Rare paths holding both quote kinds or `'` with `$` cannot be scoped; they stop the run for the Developer to rename.
- Card commands themselves are trusted, planner-written text and still run in the engineer's shell; this decision does not sandbox them.
