// Every decision of the search for the lint errors that given files already hold. No file, Git, or process access:
// the repository is read, and the lint script is started, only through the `port` object that the caller passes.
// Files: read(path) -> text or null; planSlugs() -> the names in `.workflow/plans`; expand(entries, ignoreCase) ->
// the paths the lint script gets; keeping(paths, run) -> the result of `run()`, after which each of `paths` has the
// bytes it had before.
// Lint and Git: setup() -> what `lintSetup` returns; lint(operation, paths, options) -> what `runLint` returns;
// ignoresCase(); today() -> the local date as `YYYY-MM-DD`.
import { matchesEntry } from './lint-core.mjs';
import { planOracles } from './lint-format-core.mjs';
import { fromRoot } from './lint-paths-core.mjs';
import { markAutomatic, oldErrors } from './old-lint-core.mjs';

// What `fix` does to `entries`, found by running it on the files that hold an error and writing their bytes back.
function withAutomatic(port, entries, errors) {
  const held = new Set(errors.map((error) => error.file));
  const files = [...new Set(entries.map((entry) => entry.path))].filter((path) => held.has(path));
  if (files.length === 0) return { entries: markAutomatic(entries, []) };

  const outcome = port.keeping(files, () => port.lint('fix', files));
  if (outcome.stopped !== undefined) return outcome;
  return { entries: markAutomatic(entries, outcome.result.errors) };
}

// Returns null without a Lint Config, else { stopped: <cause>, addon } or { entries }. No path of a Plan's Oracle is
// linted. With `automatic`, each entry also says whether the lint script's `fix` removes it.
export function oldLint(port, paths, { automatic = false } = {}) {
  const setup = port.setup();
  if (setup === null || setup.stopped !== undefined) return setup;

  const ignoreCase = port.ignoresCase();
  const oracles = planOracles(port);
  const linted = port
    .expand(paths, ignoreCase)
    .map(fromRoot)
    .filter((path) => !matchesEntry(path, oracles, ignoreCase));
  // Without a path no lint script starts.
  if (linted.length === 0) return { entries: [] };

  const outcome = port.lint('check', linted);
  if (outcome.stopped !== undefined) return outcome;
  const entries = oldErrors({ ...outcome.result, today: port.today() });
  return automatic ? withAutomatic(port, entries, outcome.result.errors) : { entries };
}
