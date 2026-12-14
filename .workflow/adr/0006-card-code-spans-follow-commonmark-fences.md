# 0006. Card code spans follow CommonMark fences

Status: Accepted

## Context
- Card lines carry machine-read values inside backtick code spans: `Files` paths, `Done when` commands, and from P30 exact mutation `diff` text on `Targets` lines.
- ADR 0005 prints a path holding a backtick in single quotes, but a single-backtick span cut that path at its backtick, so `done-when.mjs tap --card` ran a broken command.
- `materialize` treated every backticked span of a `Done when` line as a command, so prose spans (target IDs, regexes, expected output) printed as commands.

## Decision
- A writer puts a value in a fence one backtick longer than its longest backtick run, with one space inside each fence when the value holds a backtick (`gate-core.mjs` `codeSpan`).
- Readers parse spans by the CommonMark code-span rule (`gate-core.mjs` `codeSpans`): a run of `n` backticks closes only at the next run of exactly `n`.
- Each code span on a `Done when` line is one command; target IDs, regexes, counts, and expected output stay plain text.

## Alternatives Considered
- `Backtick path is an exit-3 stop` - reverses part of ADR 0005, loosens locked R150-12, and leaves P30's exact `diff` with no way onto one Card line.
- `Dedicated command delimiter` - a new Card syntax that every writer, every reader, and the existing `Done when` lines would have to learn.

## Consequences
- Any value, including one holding backticks, round-trips through one Card line; P30's `Targets` lines reuse the same writer and reader.
- Scripts that read Card spans must use `codeSpans`, not a single-backtick regex.
- Hand-written Cards must keep prose out of `Done when` code spans; no script checks completed Cards, because `tap --card` reads only the Card being dispatched.
