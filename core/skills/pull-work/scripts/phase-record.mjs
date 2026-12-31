// The local record of a Phase's end steps, in the Git folder of the repository at the current directory, and whether
// its suite results still stand.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { modifiedProducts } from './land.mjs';
import { lateFixCards, standing } from './late-fix-core.mjs';
import { parseRecord } from './phase-record-core.mjs';
import { findTagged } from './tracked-docs.mjs';

const RECORD_FILE = 'state.json';
const SHARED_FILE = 'suite.workflow.json';

// The stdout of a git command, or null when it fails.
function git(...args) {
  const res = spawnSync('git', ['-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  return res.status === 0 ? res.stdout : null;
}

// The successful answers of recordFolder, by folder of the process, slug, and Phase.
const folders = new Map();

export function recordFolder(slug, phase) {
  const key = JSON.stringify([process.cwd(), slug, phase]);
  const known = folders.get(key);
  if (known !== undefined) return known;
  const path = git('rev-parse', '--git-path', `workflow-core/gate/${slug}-${phase}`);
  if (path === null) throw new Error('cannot find the Git folder of the repository');
  const folder = resolve(path.replace(/\r?\n$/, ''));
  folders.set(key, folder);
  return folder;
}

export function readRecord(slug, phase) {
  let text = '';
  try {
    text = readFileSync(join(recordFolder(slug, phase), RECORD_FILE), 'utf8');
  } catch {
    // A record that cannot be read means that no result stands.
  }
  return parseRecord(text);
}

export function writeRecord(slug, phase, record) {
  const folder = recordFolder(slug, phase);
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, RECORD_FILE), `${JSON.stringify(record)}\n`);
}

// The first-parent commits after `head`, oldest first, or null when `head` is not in the history of HEAD.
function commitsSince(head) {
  if (git('merge-base', '--is-ancestor', head, 'HEAD') === null) return null;
  const format = '--format=%x1e%H%x1f%P%x1f%s%x1f%(trailers:key=Late-Fix,valueonly,separator=%x2C)';
  const log = git(
    'log',
    '--no-show-signature',
    '--first-parent',
    '--reverse',
    '--no-renames',
    '--name-only',
    format,
    `${head}..HEAD`,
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

// The shared files listed at the commit `rev`; none without a list that can be read.
function sharedAt(rev) {
  try {
    const { shared } = JSON.parse(git('show', `${rev}:${SHARED_FILE}`));
    return Array.isArray(shared) ? shared.filter((path) => typeof path === 'string') : [];
  } catch {
    return [];
  }
}

function lateCards(slug, phase) {
  try {
    const text = readFileSync(`.workflow/plans/${slug}/phase-${phase.slice(1)}.md`, 'utf8');
    return lateFixCards(text).map((card) => ({ ...card, slug }));
  } catch {
    return [];
  }
}

// Null when the suite results of the Phase's record stand, else `{ sha, reason }` of the commit that cancels them.
// `sha` is null when there are no results of an ended run, or git cannot tell.
export function standingFor(slug, phase) {
  const none = { sha: null, reason: 'other' };
  const { suite } = readRecord(slug, phase);
  if (suite?.ended !== true || typeof suite.head !== 'string') return none;
  try {
    const commits = commitsSince(suite.head);
    if (commits === null) return none;
    if (commits.length === 0) return null;
    const cards = lateCards(slug, phase);
    return standing(commits, {
      cards,
      shared: cards.flatMap((card) => (card.preFix === null ? [] : sharedAt(card.preFix))),
      docs: findTagged(modifiedProducts()).map((doc) => doc.path),
      ignoreCase: git('config', '--bool', 'core.ignorecase')?.trim() === 'true',
    });
  } catch {
    return none;
  }
}
