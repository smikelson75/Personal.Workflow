// Oracle edit check: tells /pull-work whether a fixture, regression, or call test-fix Card's uncommitted Oracle edit
// keeps every locked assertion, whether a move Card's edit moved exactly its cases, and whether a Card whose draft
// missed gets its one retry.
// Read-only: it reads the plan, the phase file, and changed files, writes nothing, and runs only git diff, ls-files,
// ls-tree, cat-file, and config --bool.
// check exits 0: pass line. 1: fail lines. retry exits 0: keep or restore, and the Brief line. 1: no retry.
// Both exit 2: usage on stderr. 3: stop line.
// Usage (run from the repository root):
//   node oracle-edit.mjs check <slug> <SNN>
//   node oracle-edit.mjs retry <slug> <SNN> [--miss "<text>"]...
// The decisions are those of oracle-edit-command-core.mjs; this script gives it Git and the files as `port`.
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pathsAtRef } from './lint-paths.mjs';
import { oracleEdit } from './oracle-edit-command-core.mjs';

// --literal-pathspecs keeps a Card or Oracle path from being read as a pattern.
function git(args) {
  return execFileSync('git', ['--literal-pathspecs', '-c', 'core.quotepath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

const names = (output) => output.split('\0').filter((name) => name !== '');
const untracked = (paths) => names(git(['ls-files', '-z', '--others', '--exclude-standard', '--', ...paths]));

// git config exits 1 when the key is unset.
function ignoresCase() {
  try {
    return git(['config', '--bool', 'core.ignorecase']).trim() === 'true';
  } catch (err) {
    if (err.status === 1) return false;
    throw err;
  }
}

// The `<base>:<path>` entries that a listing of the commit has shown, so that git lists none of them twice.
const held = new Set();

function namesAt(base, paths, ignoreCase) {
  const found = pathsAtRef(process.cwd(), base, paths, ignoreCase);
  for (const name of found) held.add(`${base}:${name}`);
  return found;
}

function textAt(base, path) {
  const entry = `${base}:${path}`;
  if (!held.has(entry) && names(git(['ls-tree', '-z', '--name-only', base, '--', path])).length === 0) return null;
  return git(['cat-file', 'blob', entry]);
}

// The flags override user config and attributes that would hide or reshape lines.
function diff(base, paths) {
  return git([
    'diff',
    '-U0',
    '--inter-hunk-context=0',
    '--text',
    '--no-renames',
    '--no-color',
    '--no-ext-diff',
    '--no-textconv',
    '--src-prefix=a/',
    '--dst-prefix=b/',
    base,
    '--',
    ...paths,
  ]);
}

const port = {
  read: (path, { required } = {}) => (required || existsSync(path) ? readFileSync(path, 'utf8') : null),
  phaseFiles: (slug) => readdirSync(`.workflow/plans/${slug}`),
  untracked,
  changedNames: (base, paths) => names(git(['diff', '--name-only', '-z', '--no-renames', base, '--', ...paths])),
  diff,
  namesAt,
  textAt,
  files: () => names(git(['ls-files', '-z', '--cached', '--others', '--exclude-standard'])),
  ignoresCase,
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { code, stdout, stderr } = oracleEdit(process.argv.slice(2), port);
    process.stderr.write(stderr);
    process.stdout.write(stdout);
    process.exitCode = code;
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exitCode = 1;
  }
}
