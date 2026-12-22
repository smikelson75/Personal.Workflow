// P43 S01: status shows a Relief and pauses the Feature.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const ROWS_PLANNED = [['P01', 'completed'], ['P02', 'completed'], ['P03', 'planned']];
const ROWS_BUILDING = [['P01', 'completed'], ['P02', 'completed'], ['P03', 'in progress']];

const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const DARK_MODE = { name: 'dark-mode', products: ['calc'], source: '.workflow/incubations/gone.md' };
const FIX_TOTAL = { name: 'fix-total', product: 'calc', route: 'defect', focus: 'total ignores negative rows', phases: 1 };

const RELIEF_ACTIVE = 'Relief: fix-total on calc (defect) - active';
const BUG_NEXT = 'Next: /work-planner calc bug: total ignores negative rows';

function withRepo(body) {
  const repo = queueRepo();
  try {
    body(repo);
  } finally {
    repo.cleanup();
  }
}

function statusOf(repo) {
  const res = repo.run(['status']);
  assert.equal(res.status, 0, `status exit code; stderr: ${res.stderr}`);
  assert.equal(res.stderr, '');
  return linesOf(res.stdout);
}

function commitQueue(repo, content) {
  repo.queue(content);
  repo.commit('chore: queue');
}

// The calc spec names the final Session, and the Plan is reconciled with it at `Next: plan P03`.
function landCalc(repo) {
  repo.session(SESSION, { tags: ['calc'] });
  repo.commit('docs: session');
  repo.land('calc', [SESSION], { next: 'plan P03', rows: ROWS_PLANNED });
}

// The Feature Queue without a Relief first, so the Session belongs to `export`.
function base(repo, features = [EXPORT]) {
  commitQueue(repo, { features });
  landCalc(repo);
}

test('[R189-01] an active Relief pauses the Feature and gives the defect command', () => {
  withRepo((repo) => {
    base(repo);
    commitQueue(repo, { features: [EXPORT], relief: FIX_TOTAL });
    assert.deepEqual(statusOf(repo), [
      'Feature Queue: main',
      RELIEF_ACTIVE,
      '- calc: needs session (Next: plan P03)',
      'Paused: export',
      '- calc: planning (Next: plan P03)',
      BUG_NEXT,
    ]);
  });
});

test('[R189-02] an active Relief with no Feature is not empty and pauses nothing', () => {
  withRepo((repo) => {
    landCalc(repo);
    commitQueue(repo, { relief: FIX_TOTAL });
    const lines = statusOf(repo);
    assert.equal(lines[0], 'Feature Queue: main');
    assert.ok(lines.includes(RELIEF_ACTIVE), lines.join('\n'));
    assert.deepEqual(lines.filter((line) => /^(Paused|Active):/.test(line)), []);
    assert.equal(lines.at(-1), BUG_NEXT);
  });
});

test('[R189-03] a Relief committed on the open Working Branch is pending until that branch lands', () => {
  withRepo((repo) => {
    base(repo);
    repo.git('checkout', '-b', 'workflow/calc-p03');
    repo.plan('calc', { next: 'P03 S03', rows: ROWS_BUILDING });
    repo.phase('calc', 'P03', [['S01', 'build'], ['S02', 'build'], ['S03', 'build']]);
    repo.commit('work: P03');
    commitQueue(repo, { features: [EXPORT], relief: FIX_TOTAL });
    for (const checkedOut of ['workflow/calc-p03', 'main']) {
      repo.git('checkout', checkedOut);
      const lines = statusOf(repo);
      const at = lines.indexOf('Relief: fix-total on calc (defect) - pending until workflow/calc-p03 lands on main');
      assert.ok(at > 0, `on ${checkedOut}:\n${lines.join('\n')}`);
      assert.equal(lines[at + 1], 'Active: export', `on ${checkedOut}:\n${lines.join('\n')}`);
      assert.equal(lines.at(-1), 'Next: /pull-work calc', `on ${checkedOut}`);
    }
  });
});

test('[R189-04] a pending Relief on a branch that is not open Phase work says what it waits for', () => {
  withRepo((repo) => {
    landCalc(repo);
    repo.git('checkout', '-b', 'notes');
    commitQueue(repo, { relief: FIX_TOTAL });
    const lines = statusOf(repo);
    assert.equal(lines.at(-1), 'Next: none - Relief fix-total waits until notes lands on main.', lines.join('\n'));
  });
});

test('[R185-11] the parts of status come in order, with and without a Relief', () => {
  withRepo((repo) => {
    base(repo, [EXPORT, DARK_MODE]);
    repo.incubation('idea', 'incubating');
    repo.commit('incubation: idea');
    commitQueue(repo, { features: [EXPORT, DARK_MODE], relief: FIX_TOTAL });
    const queued = [
      'Queued:',
      '2. dark-mode - calc',
      'Parked Incubations: idea',
      'Mismatch: dark-mode source .workflow/incubations/gone.md is missing.',
    ];
    assert.deepEqual(statusOf(repo), [
      'Feature Queue: main',
      RELIEF_ACTIVE,
      '- calc: needs session (Next: plan P03)',
      'Paused: export',
      '- calc: planning (Next: plan P03)',
      ...queued,
      BUG_NEXT,
    ]);

    commitQueue(repo, { features: [EXPORT, DARK_MODE], relief: null });
    assert.deepEqual(statusOf(repo), [
      'Feature Queue: main',
      'Active: export',
      '- calc: planning (Next: plan P03)',
      ...queued,
      'Next: /work-planner calc',
    ]);
  });
});
