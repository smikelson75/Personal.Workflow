// The `record` verb of the focused lint: writes what a Card's lint check covered, and the engineer stops lint
// caused, on the Card in its phase file. Also holds the baseline at HEAD that `check` shares with it.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { isAutonomousFix } from './added-lint-core.mjs';
import { cardSection, unplannedExceptions } from './lint-exception-core.mjs';
import { ignoresCase, lintPaths, pathsAtRef } from './lint-paths.mjs';
import { withLintCheck, withLintStop, withOldErrorsLeft } from './lint-record-core.mjs';
import { runLint } from './lint-run.mjs';
import { lintTests } from './lint-tests.mjs';
import { oldErrors } from './old-lint-core.mjs';
import { localDate } from './old-lint.mjs';

const stop = (line) => ({ code: 3, lines: [line] });

// { result } of the check at HEAD of the paths that HEAD holds, an empty result when it holds none, or
// { stopped: <cause> }.
export function headResult(root, paths, ignoreCase) {
  const basePaths = pathsAtRef(root, 'HEAD', paths, ignoreCase);
  if (basePaths.length === 0) return { result: { files: [], errors: [], unformatted: [], exceptions: [] } };
  const outcome = runLint(root, 'check', basePaths, { at: 'HEAD' });
  return outcome.stopped === undefined ? { result: outcome.result } : { stopped: outcome.stopped };
}

// { before } with the exceptions the Card's paths hold at HEAD, or { stopped: <cause> }. Without an exception now,
// none can be new, so nothing is read.
export function baseline(root, paths, { files, exceptions }, ignoreCase) {
  if (!exceptions.some((exception) => files.includes(exception.file))) return { before: [] };
  const head = headResult(root, paths, ignoreCase);
  return head.stopped === undefined ? { before: head.result.exceptions } : head;
}

// { files, unplanned } of a `test-fix` Card, from the check of its `Acceptance tests`, or { stopped: <line> }.
function testsCheck(root, { slug, card, plan, setup }) {
  const outcome = lintTests(root, { operation: 'check', slug, entries: card.tests, plan, setup });
  if (outcome.code === 3) return { stopped: outcome.lines[0] };
  return { files: outcome.files.length, unplanned: [] };
}

// { files, unplanned, result } of every other Card, from the check of its lint paths, or { stopped: <line> }.
function filesCheck(root, { card, plan, setup }) {
  const stopped = (cause) => ({ stopped: `Lint stopped: ${cause}` });
  const ignoreCase = ignoresCase(root);
  const paths = lintPaths(root, card.files, ignoreCase);
  // Without a path no lint script starts, so only the setup itself can stop.
  const outcome = paths.length > 0 ? runLint(root, 'check', paths) : setup;
  if (outcome.stopped !== undefined) return stopped(outcome.stopped);
  const result = outcome.result ?? { files: [], exceptions: [] };
  const head = baseline(root, paths, result, ignoreCase);
  if (head.stopped !== undefined) return stopped(head.stopped);
  const unplanned = unplannedExceptions({ ...result, plan, before: head.before, ignoreCase });
  return { files: result.files.length, unplanned, result };
}

// The phase text with the check on the Card; an autonomous fix Card also gets the old lint errors it left.
function withRecord(phaseText, id, found) {
  const text = withLintCheck(phaseText, id, found);
  if (!isAutonomousFix(cardSection(phaseText, id) ?? '')) return text;
  const today = localDate(new Date());
  const left = found.files === 0 ? null : oldErrors({ ...found.result, today }).length;
  return withOldErrorsLeft(text, id, left);
}

// Returns { code, lines } and writes the Card's `Lint checked` field. A stop writes nothing.
export function recordCheck(root, { file, slug, card, plan, setup }) {
  const check = card.kind === 'test-fix' ? testsCheck : filesCheck;
  const found = check(root, { slug, card, plan, setup });
  if (found.stopped !== undefined) return stop(found.stopped);
  // Read after the lint runs, so that the write starts from the file as it is now.
  const path = join(root, file);
  writeFileSync(path, withRecord(readFileSync(path, 'utf8'), card.id, found));
  const line = `Lint recorded: ${card.id} - ${found.files} files, ${found.unplanned.length} unplanned`;
  return { code: 0, lines: [line] };
}

// Returns { code, lines } and adds 1 to the Card's `Lint stops`. Starts no lint script.
export function recordStop(root, { file, card }) {
  const path = join(root, file);
  const { text, stops } = withLintStop(readFileSync(path, 'utf8'), card.id);
  writeFileSync(path, text);
  return { code: 0, lines: [`Lint recorded: ${card.id} - ${stops} stops`] };
}
