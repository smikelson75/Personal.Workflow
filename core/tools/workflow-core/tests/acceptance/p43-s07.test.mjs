// P43 S07: `relief.mjs <slug>` and the `## Relief Phase` section of work-planner.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { lines, repoRoot } from '../../support/harness.mjs';
import { QUEUE_FILE, linesOf, queueRepo, queueText } from '../support/queue-repo.mjs';

const RELIEF_SCRIPT = join(repoRoot, 'core/skills/queue/scripts/relief.mjs');
const WORK_PLANNER = 'core/skills/work-planner/SKILL.md';

const S1 = 'context-2026-12-20-0900.md';
const S2 = 'context-2026-12-21-0900.md';
const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const CAP_ROWS = { name: 'cap-rows', product: 'calc', route: 'change', focus: 'cap rows at 1000', phases: 1 };
const BASE_ROWS = [['P01', 'completed'], ['P02', 'completed'], ['P03', 'planned']];

const WITH_S2 = `{"name":"cap-rows","route":"change","sessions":[".workflow/sessions/${S2}"]}\n`;
const WITHOUT_SESSIONS = '{"name":"cap-rows","route":"change","sessions":[]}\n';

function assertScriptExists() {
  assert.ok(existsSync(RELIEF_SCRIPT), 'core/skills/queue/scripts/relief.mjs must exist');
}

const relief = (repo, args) => repo.run(args, { script: RELIEF_SCRIPT });

// `main` with Feature `export` on `calc`, its Session S1 in the reconciled spec, and `calc` at `Next: plan P03`.
// With `queued` false the repository has no Feature Queue file.
function featureRepo({ queued = true } = {}) {
  const repo = queueRepo();
  if (queued) repo.queue({ features: [EXPORT] });
  repo.session(S1, { tags: ['calc'] });
  repo.commit('docs: session');
  repo.land('calc', [S1], { next: 'plan P03', rows: BASE_ROWS });
  return repo;
}

// The base: `featureRepo` plus the active `change` Relief `cap-rows`, committed on `main`.
function reliefRepo() {
  const repo = featureRepo();
  repo.queue({ features: [EXPORT], relief: CAP_ROWS });
  repo.commit('docs: relief');
  return repo;
}

function commitS2(repo) {
  repo.session(S2, { tags: ['calc'] });
  repo.commit('docs: relief session');
}

// Every file outside .git as a sorted list of [relative path, hex of bytes].
function fileSnapshot(dir) {
  const out = [];
  const walk = (abs, rel) => {
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      if (rel === '' && entry.name === '.git') continue;
      const childRel = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (entry.isDirectory()) walk(join(abs, entry.name), childRel);
      else out.push([childRel, readFileSync(join(abs, entry.name)).toString('hex')]);
    }
  };
  walk(dir, '');
  return out.sort((a, b) => (a[0] < b[0] ? -1 : 1));
}

// Runs `relief.mjs <slug>` and asserts that it prints `none` and changes no file, index entry, or ref.
function assertNone(repo, slug, label) {
  // A stale time stamp makes a Git command that refreshes the index rewrite it.
  const past = new Date('2020-01-01T00:00:00Z');
  utimesSync(join(repo.dir, 'src', 'app.mjs'), past, past);
  const snap = () => ({
    index: readFileSync(join(repo.dir, '.git', 'index')).toString('hex'),
    head: readFileSync(join(repo.dir, '.git', 'HEAD'), 'utf8'),
    refs: repo.git('for-each-ref'),
    files: fileSnapshot(repo.dir),
  });
  const before = snap();
  const res = relief(repo, [slug]);
  assert.equal(res.status, 0, `${label}: ${res.stderr}`);
  assert.equal(res.stdout, 'none\n', label);
  assert.deepEqual(snap(), before, label);
}

test('[R190-16] relief.mjs prints the active Relief with its final Sessions, or an empty list', () => {
  assertScriptExists();
  const repo = reliefRepo();
  try {
    const empty = relief(repo, ['calc']);
    assert.equal(empty.status, 0, empty.stderr);
    assert.equal(empty.stdout, WITHOUT_SESSIONS);
    commitS2(repo);
    const res = relief(repo, ['calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, WITH_S2);

    // A superseded Session and a draft are left out, and the paths are sorted by name, not by commit.
    const [older, newer, superseded, draft] = ['1100', '1200', '1000', '1300'].map((hour) => `context-2026-12-21-${hour}.md`);
    repo.session(superseded, { tags: ['calc'] });
    repo.commit('docs: superseded session');
    repo.session(newer, { tags: ['calc'], supersedes: superseded });
    repo.commit('docs: newer session');
    repo.session(older, { tags: ['calc'] });
    repo.session(draft, { status: 'draft', tags: ['calc'] });
    repo.commit('docs: older and draft sessions');
    const many = relief(repo, ['calc']);
    assert.equal(many.status, 0, many.stderr);
    assert.deepEqual(JSON.parse(many.stdout).sessions, [S2, older, newer].map((file) => `.workflow/sessions/${file}`));
  } finally {
    repo.cleanup();
  }
});

test('[R190-17] relief.mjs prints none for no queue file, a pending or done Relief, or another Product', () => {
  assertScriptExists();

  const noQueue = featureRepo({ queued: false });
  try {
    assertNone(noQueue, 'calc', 'no Feature Queue file');
    assert.equal(existsSync(join(noQueue.dir, QUEUE_FILE)), false);
  } finally {
    noQueue.cleanup();
  }

  // Pending: `cap-rows` is committed only on the open Working Branch that holds P03.
  const pending = featureRepo();
  try {
    pending.git('checkout', '-q', '-b', 'workflow/calc-p03');
    pending.plan('calc', {
      next: 'P03 S03',
      rows: [['P01', 'completed'], ['P02', 'completed'], ['P03', 'in progress']],
    });
    pending.phase('calc', 'P03', [['S03', 'build']]);
    pending.queue({ features: [EXPORT], relief: CAP_ROWS });
    pending.commit('build(calc): start P03');
    assertNone(pending, 'calc', 'pending, on the branch');
    pending.git('checkout', '-q', 'main');
    assertNone(pending, 'calc', 'pending, on main');
  } finally {
    pending.cleanup();
  }

  // Done: P03 is `completed` on `main` after `main` first held `cap-rows`.
  const done = reliefRepo();
  try {
    commitS2(done);
    done.plan('calc', {
      next: 'plan P04',
      rows: [['P01', 'completed'], ['P02', 'completed'], ['P03', 'completed'], ['P04', 'planned']],
    });
    done.commit('build(calc): land P03');
    assertNone(done, 'calc', 'done');
  } finally {
    done.cleanup();
  }

  const other = reliefRepo();
  try {
    commitS2(other);
    assertNone(other, 'report', 'argument report');
  } finally {
    other.cleanup();
  }
});

test('[R190-18] relief.mjs exits 2 on a bad argument list and 1 on a malformed Feature Queue', () => {
  assertScriptExists();
  const repo = reliefRepo();
  try {
    for (const args of [[], ['calc', 'report'], ['Calc']]) {
      const res = relief(repo, args);
      const label = `args ${JSON.stringify(args)}`;
      assert.equal(res.status, 2, `${label}: ${res.stderr}`);
      const errLines = linesOf(res.stderr);
      assert.equal(errLines.length, 1, `${label}: ${res.stderr}`);
      assert.ok(errLines[0].startsWith('usage: node relief.mjs '), `${label}: ${errLines[0]}`);
      assert.equal(res.stdout, '', label);
    }

    repo.write(QUEUE_FILE, queueText({ features: [EXPORT], relief: { ...CAP_ROWS, route: 'urgent' } }));
    repo.commit('docs: queue');
    const res = relief(repo, ['calc']);
    assert.equal(res.status, 1, res.stderr);
    assert.equal(
      res.stderr,
      'queue: malformed: relief.route is not defect or change\n'
        + 'Repair .workflow/feature-queue.json by hand or restore it from git, then rerun.\n',
    );
    assert.equal(res.stdout, '');
  } finally {
    repo.cleanup();
  }
});

// The body of the first section whose heading line matches `heading`, up to the next heading of the same or a higher level.
function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => heading.test(l));
  assert.ok(start !== -1, `${rel} must have a heading that matches ${heading}`);
  const level = /^#+/.exec(all[start])[0].length;
  const next = new RegExp(`^#{1,${level}} `);
  let end = start + 1;
  while (end < all.length && !next.test(all[end])) end += 1;
  return all.slice(start + 1, end).join('\n');
}

test('[R190-19] work-planner has a Relief Phase section that Plan and Reconcile refer to', () => {
  const reliefPhase = section(WORK_PLANNER, /^## Relief Phase\s*$/);
  for (const marker of [
    'node .github/skills/queue/scripts/relief.mjs <slug>',
    'Relief <name> does not fit in one Phase: extend it or queue the rest with /queue.',
  ]) {
    assert.ok(reliefPhase.includes(marker), `Relief Phase section must hold: ${marker}`);
  }
  assert.ok(section(WORK_PLANNER, /^### Plan \(/).includes('Relief Phase'), 'Plan section must hold "Relief Phase"');
  assert.ok(section(WORK_PLANNER, /^### Reconcile \(/).includes('Relief Phase'), 'Reconcile section must hold "Relief Phase"');
});
