// Acceptance tests for P43 S04: Sessions of a Relief, and the stage and next command of a `change` Relief, through `queue.mjs status`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linesOf, queueRepo } from '../support/queue-repo.mjs';

const S1 = 'context-2026-12-01-0900.md';
const S2 = 'context-2026-12-21-0900.md';

const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const capRows = (route = 'change') => ({ name: 'cap-rows', product: 'calc', route, focus: 'cap rows at 1000', phases: 1 });

const P03_PLANNED = [['P01', 'completed'], ['P02', 'completed'], ['P03', 'planned']];

const FIRST = 'Feature Queue: main';
const RELIEF_CHANGE = 'Relief: cap-rows on calc (change) - active';
const PAUSED = 'Paused: export';
const EXPORT_PLANNING = '- calc: planning (Next: plan P03)';

function withRepo(body) {
  const repo = queueRepo();
  try {
    return body(repo);
  } finally {
    repo.cleanup();
  }
}

function statusLines(repo) {
  const res = repo.run(['status']);
  assert.equal(res.status, 0, `status exit code; stderr: ${res.stderr}`);
  assert.equal(res.stderr, '');
  return linesOf(res.stdout);
}

// On main: the Feature `export`, its final Session S1, and the calc spec that names S1 with the Plan reconciled at
// `Next: plan P03`. No Relief yet.
function baseRepo(repo) {
  repo.queue({ features: [EXPORT] });
  repo.commit('queue: export');
  repo.session(S1);
  repo.commit('session: S1');
  repo.land('calc', [S1], { next: 'plan P03', rows: P03_PLANNED });
}

// The base plus the commit on main that first holds the Relief `cap-rows`.
function reliefRepo(repo, route) {
  baseRepo(repo);
  repo.queue({ features: [EXPORT], relief: capRows(route) });
  repo.commit('queue: cap-rows');
}

test('[R190-08] a final Session first committed while the Relief is active belongs to it, also before the commit', () => {
  withRepo((repo) => {
    reliefRepo(repo);
    repo.session(S2);
    const expected = [
      FIRST,
      RELIEF_CHANGE,
      '- calc: needs spec (Next: plan P03)',
      PAUSED,
      EXPORT_PLANNING,
      'Next: /behavior-spec calc',
    ];
    assert.deepEqual(statusLines(repo), expected, 'S2 not committed');
    repo.commit('session: S2');
    assert.deepEqual(statusLines(repo), expected, 'S2 committed');
  });
});
