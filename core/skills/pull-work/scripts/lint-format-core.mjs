// Every decision of the formatting commit of a Card. No file, Git, or process access: the repository is read and
// changed, and the lint script is started, only through the `port` object that the caller passes.
// Files: read(path) -> text or null; planSlugs() -> the names in `.workflow/plans`.
// Lint and Git: setup() -> what `lintSetup` returns; lint(operation, paths, options) -> what `runLint` returns;
// ignoresCase(); changedPaths() -> every changed or untracked path; trackedFiles() -> the tracked regular files;
// differing() -> the paths that differ from HEAD; restore(paths); commit(subject, paths) -> { status, stdout, stderr };
// head() -> the sha of HEAD.
import { formatSubject, matchesEntry } from './lint-core.mjs';
import { stopLines } from './lint-stop-core.mjs';
import { oracleEntries } from './own-tests-core.mjs';

const PLANS = '.workflow/plans';

export function planOracles(port) {
  return port.planSlugs().flatMap((slug) => {
    const text = port.read(`${PLANS}/${slug}/plan.md`);
    return text === null ? [] : oracleEntries(text);
  });
}

// The tracked regular files that `files` names and no Plan holds as Oracle, spelled as Git spells them.
function formatPaths(port, files, ignoreCase) {
  const oracles = planOracles(port);
  return port
    .trackedFiles()
    .filter((path) => matchesEntry(path, files, ignoreCase) && !matchesEntry(path, oracles, ignoreCase))
    .sort();
}

// Returns { code, lines } and prints nothing. `command` is what to rerun after a stop: work-planner or pull-work.
export function formatCard(port, { slug, id, files, command }) {
  const done = (code, lines = []) => ({ code, lines });
  if (port.setup() === null || files.length === 0) return done(0);

  const ignoreCase = port.ignoresCase();
  const dirty = port
    .changedPaths()
    .filter((path) => matchesEntry(path, files, ignoreCase))
    .sort();
  if (dirty.length > 0) return done(0, [`Formatting skipped: ${id} has uncommitted changes in ${dirty[0]}`]);

  const paths = formatPaths(port, files, ignoreCase);
  if (paths.length === 0) return done(0);

  const outcome = port.lint('format', paths);
  if (outcome.stopped !== undefined) {
    port.restore(paths);
    return done(3, stopLines(outcome, command, slug));
  }

  const differing = new Set(port.differing());
  const changed = paths.filter((path) => differing.has(path));
  if (changed.length === 0) return done(0);

  const commit = port.commit(formatSubject(slug, id), changed);
  if (commit.status !== 0) {
    port.restore(paths);
    const output = `${commit.stdout}\n${commit.stderr}`.split(/\r?\n/).filter((line) => line.trim() !== '');
    const next = `Correct the cause above, then rerun /${command} ${slug}.`;
    return done(1, [`Formatting commit failed: ${id}`, ...output, next]);
  }
  const sha = port.head().slice(0, 7);
  return done(0, [`Formatted: ${id} - ${changed.length} files in ${sha}`]);
}
