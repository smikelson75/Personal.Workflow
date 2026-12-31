// Checks a card-reviewer report, prints its findings, and saves which Cards were checked; `old` prints the old lint
// errors of the files that the presented Cards edit. Connects card-review-command-core.mjs with Git, the files, and the
// hashes.
// Exit 0: usable. Exit 1: unusable. Exit 2: usage on stderr. Exit 3: stop line.
// Usage: node card-review.mjs report <slug> <PNN> <report-file> <SNN>... [--recheck]   (run from the repository root)
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ignoresCase, lintPaths } from '../../pull-work/scripts/lint-paths.mjs';
import { lintSetup } from '../../pull-work/scripts/lint-run.mjs';
import { oldLint } from '../../pull-work/scripts/old-lint.mjs';
import { moduleFacts } from '../../pull-work/scripts/public-functions.mjs';
import { cardReview } from './card-review-command-core.mjs';
import { headerProblems } from './product-map.mjs';
import { readSlowTests } from './slow-tests.mjs';

const sha = (data) => createHash('sha256').update(data).digest('hex');

function git(...args) {
  const res = spawnSync('git', args, { encoding: 'utf8' });
  return res.status === 0 ? res.stdout.trim() : null;
}

// The text of a file, or null when it cannot be read.
function textOf(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

function fileDigest(path) {
  try {
    return sha(readFileSync(path));
  } catch {
    return null;
  }
}

// The place of the saved state of each Phase, asked from Git once; null when Git gives none.
const statePaths = new Map();

function statePath(slug, phase) {
  const name = `workflow-core/card-check/${slug}-${phase}.json`;
  if (!statePaths.has(name)) statePaths.set(name, git('rev-parse', '--git-path', name));
  return statePaths.get(name);
}

function readState(slug, phase) {
  const path = statePath(slug, phase);
  // missing state reads as empty
  return path === null ? '' : (textOf(resolve(path)) ?? '');
}

function writeState(slug, phase, text) {
  const path = statePath(slug, phase);
  if (path === null) return;
  const file = resolve(path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
}

// The newest commit of the spec, or ''. Where Git gave no state path there is no repository to ask.
function specCommit(slug) {
  if ([...statePaths.values()].includes(null)) return '';
  const spec = `.workflow/specs/${slug}-spec.md`;
  return git('log', '--no-show-signature', '--no-follow', '-1', '--format=%H', '--', spec) ?? '';
}

const port = {
  // A required read lets the error of the read through, so that the command ends with it.
  read: (path, { required } = {}) => (required ? readFileSync(path, 'utf8') : textOf(path)),
  exists: existsSync,
  digest: sha,
  fileDigest,
  readState,
  writeState,
  slowTests: readSlowTests,
  specCommit,
  ignoresCase: () => ignoresCase(process.cwd()),
  lintSetup: () => lintSetup(process.cwd()),
  oldLint: (paths, options) => oldLint(process.cwd(), paths, options),
  expand: (paths, ignoreCase) => lintPaths(process.cwd(), paths, ignoreCase),
  moduleFacts,
  mapProblems: headerProblems,
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, stdout, stderr } = cardReview(process.argv.slice(2), port);
  process.stdout.write(stdout);
  process.stderr.write(stderr);
  process.exitCode = code;
}
