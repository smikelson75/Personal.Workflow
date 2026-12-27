// The lint errors that given files already hold: the file and process work around old-lint-core.mjs.
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { matchesEntry } from './lint-core.mjs';
import { planOracles } from './lint-format.mjs';
import { fromRoot, ignoresCase, lintPaths } from './lint-paths.mjs';
import { lintSetup, runLint } from './lint-run.mjs';
import { markAutomatic, oldErrors } from './old-lint-core.mjs';

export function localDate(now) {
  const two = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

function bytesOf(file) {
  try {
    return readFileSync(file);
  } catch {
    return null;
  }
}

// What `fix` does to `entries`, found by running it on the files that hold an error and writing their bytes back.
function withAutomatic(root, entries, errors) {
  const held = new Set(errors.map((error) => error.file));
  const files = [...new Set(entries.map((entry) => entry.path))].filter((path) => held.has(path));
  if (files.length === 0) return { entries: markAutomatic(entries, []) };

  const kept = files.map((path) => resolve(root, path)).map((file) => ({ file, bytes: readFileSync(file) }));
  let outcome;
  try {
    outcome = runLint(root, 'fix', files);
  } finally {
    for (const { file, bytes } of kept) {
      if (!bytesOf(file)?.equals(bytes)) writeFileSync(file, bytes);
    }
  }
  if (outcome.stopped !== undefined) return outcome;
  return { entries: markAutomatic(entries, outcome.result.errors) };
}

// Returns null without a Lint Config, else { stopped: <cause>, addon } or { entries }. No path of a Plan's Oracle is
// linted. With `automatic`, each entry also says whether the lint script's `fix` removes it.
export function oldLint(root, paths, { automatic = false } = {}) {
  const setup = lintSetup(root);
  if (setup === null || setup.stopped !== undefined) return setup;

  const ignoreCase = ignoresCase(root);
  const oracles = planOracles(root);
  const linted = lintPaths(root, paths, ignoreCase)
    .map(fromRoot)
    .filter((path) => !matchesEntry(path, oracles, ignoreCase));
  // Without a path no lint script starts.
  if (linted.length === 0) return { entries: [] };

  const outcome = runLint(root, 'check', linted);
  if (outcome.stopped !== undefined) return outcome;
  const entries = oldErrors({ ...outcome.result, today: localDate(new Date()) });
  return automatic ? withAutomatic(root, entries, outcome.result.errors) : { entries };
}
