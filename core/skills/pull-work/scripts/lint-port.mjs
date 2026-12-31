// The `port` of the focused lint command, the formatting commit, and the search for old lint errors: the file, Git,
// and lint work of one repository. It holds no decision, and each member starts its work only when it is called.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { ignoresCase, lintPaths, pathsAtRef } from './lint-paths.mjs';
import { lintSetup, runLint, setupStop } from './lint-run.mjs';
import { readStack } from './mutation-contract.mjs';

const PLANS = '.workflow/plans';
const MAX_BUFFER = 64 * 1024 * 1024;
const REGULAR_MODES = ['100644', '100755'];
const FROM_STDIN = ['--pathspec-from-file=-', '--pathspec-file-nul'];

function localDate(now) {
  const two = (value) => String(value).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

const run = (root, args, input) =>
  spawnSync('git', args, { cwd: root, input, encoding: 'utf8', maxBuffer: MAX_BUFFER });

function git(root, args, input) {
  const res = run(root, args, input);
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.error?.message ?? res.stderr}`);
  return res.stdout;
}

const fields = (text) => text.split('\0').filter((field) => field !== '');

// Every changed or untracked path, with both paths of a rename.
function changedPaths(root) {
  const entries = fields(git(root, ['status', '--porcelain', '-z', '--untracked-files=all']));
  const paths = [];
  for (let i = 0; i < entries.length; i += 1) {
    const code = entries[i].slice(0, 2);
    paths.push(entries[i].slice(3));
    if (/[RC]/.test(code)) {
      i += 1;
      if (code.includes('R')) paths.push(entries[i]);
    }
  }
  return paths;
}

const trackedFiles = (root) =>
  fields(git(root, ['ls-files', '-s', '-z']))
    .filter((entry) => REGULAR_MODES.includes(entry.slice(0, entry.indexOf(' '))))
    .map((entry) => entry.slice(entry.indexOf('\t') + 1));

// Index and working tree back to HEAD, for these paths only.
function restore(root, paths) {
  const args = ['--literal-pathspecs', 'restore', '--source=HEAD', '--staged', '--worktree', ...FROM_STDIN];
  git(root, args, paths.join('\0'));
}

function commit(root, subject, paths) {
  const args = ['--literal-pathspecs', 'commit', '-q', '-m', subject, ...FROM_STDIN];
  const { status, stdout, stderr } = run(root, args, paths.join('\0'));
  return { status, stdout, stderr };
}

function textOf(file) {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return null;
  }
}

function namesIn(folder) {
  try {
    return readdirSync(folder);
  } catch {
    return [];
  }
}

function bytesOf(file) {
  try {
    return readFileSync(file);
  } catch {
    return null;
  }
}

function keeping(root, paths, action) {
  const kept = paths.map((path) => resolve(root, path)).map((file) => ({ file, bytes: readFileSync(file) }));
  try {
    return action();
  } finally {
    for (const { file, bytes } of kept) {
      if (!bytesOf(file)?.equals(bytes)) writeFileSync(file, bytes);
    }
  }
}

// One spelling per file, so that `a/../b` cannot slip a locked file past the lock.
const fromRootOf = (root, path) => relative(root, resolve(root, path)).split(sep).join('/');

const isFolder = (root, path) => statSync(resolve(root, path), { throwIfNoEntry: false })?.isDirectory() === true;

const isCommit = (root, ref) =>
  spawnSync('git', ['rev-parse', '--verify', '--quiet', `${ref}^{commit}`], { cwd: root }).status === 0;

export function lintPort(root) {
  return {
    // A required read lets the error of the read through, so that the command ends with it.
    read: (path, { required } = {}) => (required ? readFileSync(join(root, path), 'utf8') : textOf(join(root, path))),
    planSlugs: () => namesIn(join(root, PLANS)),
    expand: (entries, ignoreCase) => lintPaths(root, entries, ignoreCase),
    keeping: (paths, action) => keeping(root, paths, action),
    setup: () => lintSetup(root),
    lint: (operation, paths, options) => runLint(root, operation, paths, options),
    ignoresCase: () => ignoresCase(root),
    changedPaths: () => changedPaths(root),
    trackedFiles: () => trackedFiles(root),
    differing: () => fields(git(root, ['diff', '--name-only', '--no-renames', '-z', 'HEAD'])),
    restore: (paths) => restore(root, paths),
    commit: (subject, paths) => commit(root, subject, paths),
    head: () => git(root, ['rev-parse', 'HEAD']).trim(),
    today: () => localDate(new Date()),
    write: (path, text) => writeFileSync(join(root, path), text),
    exists: (path) => existsSync(join(root, path)),
    isFolder: (path) => isFolder(root, path),
    spelled: (path) => fromRootOf(root, path),
    stacks: () => readStack(root).ids,
    setupStop: (command, slug) => setupStop(root, command, slug),
    namesAt: (ref, paths, ignoreCase) => pathsAtRef(root, ref, paths, ignoreCase),
    isCommit: (ref) => isCommit(root, ref),
  };
}
