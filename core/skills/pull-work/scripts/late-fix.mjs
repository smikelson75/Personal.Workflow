// `Late Fix` rounds: opens the next one for the open breaks of a full run, at most 3, and reads the `Late Fix` commits
// made since a commit. Read-only.
// Exit 0: result lines. Exit 2: usage on stderr. Exit 3: stop line. Exit 5: Stall line.
// Usage: node late-fix.mjs open <slug> <PNN> [--finding]   (run from the repository root)
//   --finding opens a round for a lens finding, which needs no open break.
// The decisions are those of late-command-core.mjs; this script gives it the repository and the record as `port`.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lateChanges, lateCommand } from './late-command-core.mjs';
import { readRecord } from './phase-record.mjs';

const PLANS = '.workflow/plans';

// The stdout of a git command, or null when it fails.
function git(...args) {
  const result = spawnSync('git', ['-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return result.status === 0 ? result.stdout : null;
}

const planFile = (slug) => `${PLANS}/${slug}/plan.md`;
const phaseFile = (slug, phase) => `${PLANS}/${slug}/phase-${phase.slice(1)}.md`;

function readText(path) {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return null;
  }
}

// The first-parent commits after `since`, oldest first, or null when git cannot list them.
function commitsAfter(since) {
  const format = '--format=%x1e%H%x1f%P%x1f%s%x1f%(trailers:key=Late-Fix,valueonly,separator=%x2C)';
  const log = git(
    'log',
    '--no-show-signature',
    '--first-parent',
    '--reverse',
    '--no-renames',
    '--name-only',
    format,
    `${since}..HEAD`,
    '--',
  );
  if (log === null) return null;
  return log
    .split('\x1e')
    .slice(1)
    .map((entry) => {
      const [header, ...paths] = entry.split('\n');
      const [sha, parents, subject, trailers] = header.split('\x1f');
      return {
        sha,
        parents: parents.split(' ').filter(Boolean),
        subject,
        trailers: trailers.split(',').map((value) => value.trim()),
        paths: paths.filter(Boolean),
      };
    });
}

// What the `Late Fix`es did after the commit `since`: their `commits`, each with its `card`, and the IDs of the Cards
// `completed` since then. Null when git cannot list the commits.
export function lateSince(slug, phase, since) {
  const commits = commitsAfter(since);
  if (commits === null) return null;
  const phaseText = readText(phaseFile(slug, phase)) ?? '';
  const before = {
    planText: git('show', `${since}:${planFile(slug)}`) ?? '',
    phaseText: git('show', `${since}:${phaseFile(slug, phase)}`) ?? '',
  };
  const now = { planText: readText(planFile(slug)) ?? '', phaseText };
  return lateChanges({ slug, phase, commits, before, now });
}

// The phase file at the newest first-parent merge of `main`; empty without one.
function mergedPhase(slug, phase) {
  const merges = git('rev-list', '--first-parent', '--merges', 'main..HEAD') ?? '';
  const newest = merges
    .split('\n')
    .filter(Boolean)
    .find((sha) => git('merge-base', '--is-ancestor', `${sha}^2`, 'main') !== null);
  return newest === undefined ? '' : (git('show', `${newest}:${phaseFile(slug, phase)}`) ?? '');
}

const port = {
  read: readText,
  readRecord,
  mergedPhase,
  head: () => git('rev-parse', 'HEAD')?.trim() ?? null,
};

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { code, stdout, stderr } = lateCommand(process.argv.slice(2), port);
  process.stderr.write(stderr);
  process.stdout.write(stdout);
  process.exitCode = code;
}
