// `Late Fix` rounds: opens the next one for the open breaks of a full run, at most 3, and reads the `Late Fix` commits
// made since a commit. Read-only.
// Exit 0: result lines. Exit 2: usage on stderr. Exit 3: stop line. Exit 5: Stall line.
// Usage: node late-fix.mjs open <slug> <PNN> [--finding]   (run from the repository root)
//   --finding opens a round for a lens finding, which needs no open break.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { breakLines } from './gate-suites-core.mjs';
import { phaseRows } from './land.mjs';
import { isLateFixCommit, lateFixCards, roundsUsed } from './late-fix-core.mjs';
import { readRecord } from './phase-record.mjs';
import { completedIds, sliceRows } from './phase-step-core.mjs';

const USAGE = 'usage: node late-fix.mjs open <slug> <PNN> [--finding]';
const PLANS = '.workflow/plans';
const MAX_ROUNDS = 3;

// A stop (exit 3) or a Stall (exit 5): one line for stdout.
class LateStop extends Error {
  constructor(code, line) {
    super(line);
    this.code = code;
  }
}

const stopped = (reason) => new LateStop(3, `Late Fix stopped: ${reason}`);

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

// The IDs of the completed `Late Fix` Cards, from the texts of a plan and its phase file.
function completedFixes(planText, phaseText, phase) {
  const cards = lateFixCards(phaseText);
  const rows = sliceRows(planText, phase);
  const phaseCompleted = phaseRows(planText).get(phase) === 'completed';
  const done = completedIds({ rows, cards, phaseCompleted });
  return cards.map((card) => card.id).filter((id) => done.includes(id));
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
  const cards = lateFixCards(phaseText).map((card) => ({ ...card, slug }));
  const before = completedFixes(
    git('show', `${since}:${planFile(slug)}`) ?? '',
    git('show', `${since}:${phaseFile(slug, phase)}`) ?? '',
    phase,
  );
  const now = completedFixes(readText(planFile(slug)) ?? '', phaseText, phase);
  return {
    commits: commits.flatMap((commit) => {
      const card = cards.find((candidate) => isLateFixCommit(commit, [candidate]));
      return card === undefined ? [] : [{ ...commit, card }];
    }),
    completed: now.filter((id) => !before.includes(id)),
  };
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

function open(slug, phase, finding) {
  const phaseText = readText(phaseFile(slug, phase));
  if (phaseText === null) throw stopped(`missing ${phaseFile(slug, phase)}`);
  const { suite } = readRecord(slug, phase);
  const lines = suite === null ? [] : breakLines(suite);
  if (!finding && lines.length === 0) throw stopped('no open break');
  const used = roundsUsed(phaseText, mergedPhase(slug, phase));
  if (used >= MAX_ROUNDS) {
    throw new LateStop(
      5,
      `Stall: late fixes did not converge after ${MAX_ROUNDS} rounds - ${lines.length} breaks remain`,
    );
  }
  const head = git('rev-parse', 'HEAD');
  if (head === null) throw stopped('cannot read HEAD from git');
  return [`Late Fix round: ${used + 1} of ${MAX_ROUNDS}`, `Pre-fix: ${head.trim()}`, ...lines];
}

function main(argv) {
  const [verb, slug, phase, ...rest] = argv;
  const finding = rest.length === 1 && rest[0] === '--finding';
  const valid =
    verb === 'open' &&
    /^[a-z0-9][a-z0-9-]*$/.test(slug ?? '') &&
    /^P\d{2,}$/.test(phase ?? '') &&
    (rest.length === 0 || finding);
  if (!valid) {
    process.stderr.write(`${USAGE}\n`);
    process.exitCode = 2;
    return;
  }
  try {
    process.stdout.write(`${open(slug, phase, finding).join('\n')}\n`);
  } catch (error) {
    if (!(error instanceof LateStop)) throw error;
    process.stdout.write(`${error.message}\n`);
    process.exitCode = error.code;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
