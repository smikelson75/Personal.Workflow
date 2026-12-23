// The formatting commit of a Card: formats the existing files of its `Files` and commits the ones that changed.
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatSubject, matchesEntry } from './lint-core.mjs';
import { lintSetup, runLint, stopLines } from './lint-run.mjs';
import { oracleEntries } from './own-tests-core.mjs';

const PLANS = '.workflow/plans';
const MAX_BUFFER = 64 * 1024 * 1024;
const REGULAR_MODES = ['100644', '100755'];
const FROM_STDIN = ['--pathspec-from-file=-', '--pathspec-file-nul'];

const run = (root, args, input) => spawnSync('git', args, { cwd: root, input, encoding: 'utf8', maxBuffer: MAX_BUFFER });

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

export function planOracles(root) {
  let slugs;
  try {
    slugs = readdirSync(join(root, PLANS));
  } catch {
    return [];
  }
  return slugs.flatMap((slug) => {
    try {
      return oracleEntries(readFileSync(join(root, PLANS, slug, 'plan.md'), 'utf8'));
    } catch {
      return [];
    }
  });
}

// The tracked regular files that `files` names and no Plan holds as Oracle, spelled as Git spells them.
function formatPaths(root, files, ignoreCase) {
  const oracles = planOracles(root);
  return fields(git(root, ['ls-files', '-s', '-z']))
    .filter((entry) => REGULAR_MODES.includes(entry.slice(0, entry.indexOf(' '))))
    .map((entry) => entry.slice(entry.indexOf('\t') + 1))
    .filter((path) => matchesEntry(path, files, ignoreCase) && !matchesEntry(path, oracles, ignoreCase))
    .sort();
}

// Index and working tree back to HEAD, for these paths only.
function restore(root, paths) {
  const args = ['--literal-pathspecs', 'restore', '--source=HEAD', '--staged', '--worktree', ...FROM_STDIN];
  git(root, args, paths.join('\0'));
}

// Returns { code, lines } and prints nothing. `command` is what to rerun after a stop: work-planner or pull-work.
export function formatCard(root, { slug, id, files, command }) {
  const done = (code, lines = []) => ({ code, lines });
  if (lintSetup(root) === null || files.length === 0) return done(0);

  const ignoreCase = run(root, ['config', '--bool', 'core.ignorecase']).stdout.trim() === 'true';
  const dirty = changedPaths(root)
    .filter((path) => matchesEntry(path, files, ignoreCase))
    .sort();
  if (dirty.length > 0) return done(0, [`Formatting skipped: ${id} has uncommitted changes in ${dirty[0]}`]);

  const paths = formatPaths(root, files, ignoreCase);
  if (paths.length === 0) return done(0);

  const outcome = runLint(root, 'format', paths);
  if (outcome.stopped !== undefined) {
    restore(root, paths);
    return done(3, stopLines(outcome, command, slug));
  }

  const differing = new Set(fields(git(root, ['diff', '--name-only', '--no-renames', '-z', 'HEAD'])));
  const changed = paths.filter((path) => differing.has(path));
  if (changed.length === 0) return done(0);

  const args = ['--literal-pathspecs', 'commit', '-q', '-m', formatSubject(slug, id), ...FROM_STDIN];
  const commit = run(root, args, changed.join('\0'));
  if (commit.status !== 0) {
    restore(root, paths);
    const output = `${commit.stdout}\n${commit.stderr}`.split(/\r?\n/).filter((line) => line.trim() !== '');
    const next = `Correct the cause above, then rerun /${command} ${slug}.`;
    return done(1, [`Formatting commit failed: ${id}`, ...output, next]);
  }
  const sha = git(root, ['rev-parse', 'HEAD']).slice(0, 7);
  return done(0, [`Formatted: ${id} - ${changed.length} files in ${sha}`]);
}
