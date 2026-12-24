// The `tests` verb of the focused lint: checks a Card's `Acceptance tests`. A file that is not in the locked commit is
// linted in full; a locked file only fails for what it did not have at the lock, and is never written.
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { foldPath } from './gate-core.mjs';
import { addedErrors, missLines } from './lint-core.mjs';
import { exceptionMisses } from './lint-exception-core.mjs';
import { ignoresCase, lintPaths, pathsAtRef } from './lint-paths.mjs';
import { runLint } from './lint-run.mjs';

const NO_RESULT = { files: [], errors: [], unformatted: [], exceptions: [] };

// HEAD in the small lane or without a `Tests locked` sha, else that sha.
function lockedRef(root, slug) {
  let plan = '';
  try {
    plan = readFileSync(join(root, '.workflow/plans', slug, 'plan.md'), 'utf8');
  } catch {
    // Without a plan there is no lane and no sha.
  }
  const lane = /^- Lane: (\S+)/m.exec(plan)?.[1];
  const sha = /^- Tests locked: `([0-9a-f]{7,40})`/m.exec(plan)?.[1];
  return lane === 'small' || sha === undefined ? 'HEAD' : sha;
}

const isCommit = (root, ref) =>
  spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: root }).status === 0;

// One spelling per file, so that `a/../b` cannot slip a locked file past the lock.
const fromRootOf = (root, path) => relative(root, resolve(root, path)).split(sep).join('/');

const isFolder = (root, entry) =>
  entry.endsWith('/') || statSync(resolve(root, entry), { throwIfNoEntry: false })?.isDirectory() === true;

// The files among the `Acceptance tests` entries: no folder, and nothing under one.
function testPaths(root, entries, ignoreCase) {
  const key = (path) => foldPath(fromRootOf(root, path), ignoreCase);
  const folders = entries.filter((entry) => isFolder(root, entry)).map(key);
  const files = entries.filter((entry) => {
    const own = key(entry);
    return !folders.some((folder) => folder === '' || own === folder || own.startsWith(`${folder}/`));
  });
  return lintPaths(root, files, ignoreCase);
}

// { locked, names, fresh }: the paths the ref holds, their names there, and every other path.
function splitAtRef(root, ref, paths, ignoreCase) {
  const key = (path) => foldPath(path, ignoreCase);
  const own = paths.map((path) => fromRootOf(root, path));
  const names = pathsAtRef(root, ref, own, ignoreCase);
  const held = new Set(names.map(key));
  const isLocked = (path, index) => held.has(key(own[index]));
  return { names, locked: paths.filter(isLocked), fresh: paths.filter((path, index) => !isLocked(path, index)) };
}

// Returns { result } or { stopped }. An empty list starts no run.
function lint(root, operation, paths, options) {
  if (paths.length === 0) return { result: NO_RESULT };
  const outcome = runLint(root, operation, paths, options);
  return outcome.stopped === undefined ? { result: outcome.result } : { stopped: outcome.stopped };
}

// The three runs: { fresh, locked, before } results, or { stopped }.
function lintRuns(root, operation, ref, { fresh, locked, names }) {
  const first = lint(root, operation, fresh);
  if (first.stopped !== undefined) return first;
  const second = lint(root, 'check', locked);
  if (second.stopped !== undefined) return second;
  const { errors, exceptions } = second.result;
  const atRef = errors.length + exceptions.length > 0 ? names : [];
  const third = lint(root, 'check', atRef, { at: ref });
  if (third.stopped !== undefined) return third;
  return { fresh: first.result, locked: second.result, before: third.result };
}

const stop = (line) => ({ code: 3, lines: [line] });

// Returns { code, lines }, with the covered `files` unless it stopped, and prints nothing. `setup` is the usable or
// stopped lint setup of the repository.
export function lintTests(root, { operation, slug, entries, plan, setup }) {
  const ref = lockedRef(root, slug);
  if (ref !== 'HEAD' && !isCommit(root, ref)) return stop(`focused-lint: cannot read Tests locked ${ref}`);

  const ignoreCase = ignoresCase(root);
  const paths = testPaths(root, entries, ignoreCase);
  // Without a path no lint script starts, so only the setup itself can stop.
  if (paths.length === 0 && setup.stopped !== undefined) return stop(`Lint stopped: ${setup.stopped}`);
  const split = splitAtRef(root, ref, paths, ignoreCase);
  const runs = lintRuns(root, operation, ref, split);
  if (runs.stopped !== undefined) return stop(`Lint stopped: ${runs.stopped}`);

  const { fresh, locked, before } = runs;
  const files = [...fresh.files, ...locked.files];
  const errors = [...fresh.errors, ...addedErrors(locked.errors, before.errors, ignoreCase)];
  const exceptionLines = exceptionMisses({
    files,
    exceptions: [...fresh.exceptions, ...locked.exceptions],
    plan,
    before: before.exceptions,
    ignoreCase,
    locked: split.locked,
  });
  const misses = [...missLines({ files, errors, unformatted: fresh.unformatted }), ...exceptionLines];
  return { code: misses.length > 0 ? 1 : 0, lines: [...misses, `Lint checked: ${files.length} files`], files };
}
