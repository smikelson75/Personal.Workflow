// Runs the Gate's mutation step: one gate run, at most one mutation fix round Card, and its checks. `late` measures
// only what the `Late Fix`es changed, and opens no round.
// Exit 0: the step or the round is over (summary lines). 1: stopped. 2: usage or a precondition miss, on stderr.
//   3: `Dispatch: SNN`. 4: `Review: SNN`. 5: rejected claims wait for `settle`.
// Usage: node mutation-round.mjs <open|check|fail|verdict|settle|late> <slug> <PNN> [options]
//   (run from the repository root)
// The decisions are those of mutation-step-core.mjs; this script gives it the repository and the programs as `port`.
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readWaivers, sourceLines, writeWaivers } from './mutation-contract.mjs';
import { mutationStep } from './mutation-step-core.mjs';
import { readRecord, recordFolder, writeRecord } from './phase-record.mjs';
import { oldLint } from './old-lint.mjs';
import { setupStop, stopLines } from './lint-run.mjs';
import { formatCard } from './lint-format.mjs';
import { lateSince } from './late-fix.mjs';
import { startedLine } from './gate-suites.mjs';
import { splitPaths } from './lint-core.mjs';

const PLANS = '.workflow/plans';
const HERE = dirname(fileURLToPath(import.meta.url));

function git(args, options = {}) {
  return spawnSync('git', args, { cwd: process.cwd(), encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...options });
}

function changedEntries() {
  const fields = git(['status', '--porcelain', '-z', '--untracked-files=all']).stdout.split('\0');
  if (fields[fields.length - 1] === '') fields.pop();
  const paths = [];
  for (let i = 0; i < fields.length; i += 1) {
    const code = fields[i].slice(0, 2);
    paths.push(fields[i].slice(3));
    if (/[RC]/.test(code)) {
      i += 1;
      if (code.includes('R')) paths.push(fields[i]);
    }
  }
  return paths;
}

// A changed path ending in `/` is a nested repository or worktree folder.
const isNested = (path) => path.endsWith('/');

function roundBase() {
  const dir = mkdtempSync(join(tmpdir(), 'mutation-round-'));
  const index = join(dir, 'index');
  try {
    const env = { ...process.env, GIT_INDEX_FILE: index };
    git(['read-tree', 'HEAD'], { env });
    // A nested repository with no commit makes `git add -A` fail.
    const nested = changedEntries().filter(isNested);
    git(['add', '-A', '--', '.', ...nested.map((p) => `:(exclude,literal)${p.slice(0, -1)}`)], { env });
    const res = git(['write-tree'], { env });
    return res.stdout.trim();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const factsFile = (slug, phase, name = 'facts.json') => join(recordFolder(slug, phase), name);

// The facts that mutation-run.mjs wrote for a gate run of the step, or null. Without a name: the last completed run.
function readFacts(slug, phase, name) {
  try {
    return JSON.parse(readFileSync(factsFile(slug, phase, name), 'utf8'));
  } catch {
    return null;
  }
}

// The diff from `since` to HEAD of `paths` alone, in batches that fit a command line: { text }, or { failed: <cause> }
// of the first batch that failed or was cut off.
function diff(since, paths) {
  const args = [
    ...['--literal-pathspecs', '-c', 'core.quotepath=off'],
    ...['-c', 'diff.noprefix=false', '-c', 'diff.mnemonicPrefix=false'],
    // The flags override user config and attributes that would hide or reshape lines.
    ...[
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
      since,
      'HEAD',
      '--',
    ],
  ];
  let text = '';
  for (const batch of splitPaths(['git', ...args], paths)) {
    const res = git([...args, ...batch]);
    if (res.status !== 0 || res.error) {
      return { failed: res.error?.code ?? (res.stderr.trim().split(/\r?\n/)[0] || `exit ${res.status}`) };
    }
    text += res.stdout;
  }
  return { text };
}

// One run of mutation-run.mjs for the step: { status, stdout, stderr, facts }.
function gateRun(slug, phase, name, since) {
  const facts = factsFile(slug, phase, name);
  mkdirSync(dirname(facts), { recursive: true });
  rmSync(facts, { force: true });
  const from = since === undefined ? [] : ['--since', since];
  const args = [join(HERE, 'mutation-run.mjs'), slug, phase, ...from, '--facts', facts];
  const res = spawnSync(process.execPath, args, { encoding: 'utf8' });
  return {
    status: res.status,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
    facts: readFacts(slug, phase, name),
  };
}

function isDir(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

// A real folder, not a symlink to one: lstat does not follow links. A missing path is not a folder.
function isRealDir(path) {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

const inTree = (tree, path) => git(['cat-file', '-e', `${tree}:${path}`]).status === 0;

// Removes a path that is no real folder.
function removeFile(path) {
  if (!isRealDir(path)) rmSync(path, { force: true });
}

function resetPath(path) {
  if (inTree('HEAD', path)) {
    git(['restore', '--source=HEAD', '--staged', '--worktree', '--', `:(literal)${path}`]);
  } else {
    git(['rm', '-q', '-f', '--cached', '--ignore-unmatch', '--', `:(literal)${path}`]);
    removeFile(path);
  }
}

function restorePath(tree, path) {
  if (inTree(tree, path)) git(['restore', `--source=${tree}`, '--worktree', '--', `:(literal)${path}`]);
  else removeFile(path);
}

// Runs one command in a shell; its output goes to stderr.
function runCommand(command) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(startedLine(command), { shell: true, env, stdio: ['ignore', 2, 2] }).status;
}

function oldLintErrors(paths, slug) {
  const outcome = oldLint(process.cwd(), paths);
  if (outcome === null) return { entries: [] };
  if (outcome.stopped !== undefined) return { stop: stopLines(outcome, 'pull-work', slug) };
  return { entries: outcome.entries };
}

const port = {
  read: (path) => (existsSync(path) ? readFileSync(path, 'utf8') : null),
  write: (path, text) => writeFileSync(path, text),
  exists: (path) => existsSync(path),
  isDir,
  planFiles: () =>
    readdirSync(PLANS)
      .map((slug) => `${PLANS}/${slug}/plan.md`)
      .filter((file) => existsSync(file)),
  sourceLines: () => sourceLines(process.cwd()),
  waivers: () => readWaivers(process.cwd()),
  writeWaivers: (waivers) => writeWaivers(process.cwd(), waivers),
  head: () => git(['rev-parse', 'HEAD']).stdout.trim(),
  ignoresCase: () => git(['config', '--bool', 'core.ignorecase']).stdout.trim() === 'true',
  readAtHead: (path) => {
    const res = git(['show', `HEAD:${path}`]);
    return res.status === 0 ? res.stdout : null;
  },
  trackedFiles: () => git(['ls-files', '-z']).stdout.split('\0').filter(Boolean),
  changedPaths: changedEntries,
  isChanged: (path) =>
    git(['status', '--porcelain', '-z', '--untracked-files=all', '--', `:(literal)${path}`]).stdout !== '',
  isRepository: (path) => existsSync(join(path, '.git')),
  snapshot: roundBase,
  changedSince: (tree) =>
    git(['diff', '--name-only', '--no-renames', '-z', tree, roundBase()]).stdout.split('\0').filter(Boolean),
  diff,
  unstage: (path) => git(['reset', '-q', 'HEAD', '--', `:(literal)${path}`]),
  resetPath,
  restorePath,
  readRecord,
  writeRecord,
  readFacts,
  promoteFacts: (slug, phase, name) => renameSync(factsFile(slug, phase, name), factsFile(slug, phase)),
  runGate: (slug, phase, { name, since }) => gateRun(slug, phase, name, since),
  runCommand,
  lateCommits: lateSince,
  lintStop: (slug) => setupStop(process.cwd(), 'pull-work', slug),
  formatSuites: (round) => formatCard(process.cwd(), { ...round, command: 'pull-work' }),
  oldLintErrors,
};

const { code, stdout, stderr } = mutationStep(process.argv.slice(2), port);
process.stderr.write(stderr);
process.stdout.write(stdout);
process.exitCode = code;
