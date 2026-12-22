// Acceptance tests for P43 S04: Sessions of a Relief, and the stage and next command of a `change` Relief, through `queue.mjs status`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { linesOf, queueRepo } from '../support/queue-repo.mjs';

const S1 = 'context-2026-12-01-0900.md';
const S2 = 'context-2026-12-21-0900.md';

const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const capRows = (route = 'change') => ({ name: 'cap-rows', product: 'calc', route, focus: 'cap rows at 1000', phases: 1 });

const P03_PLANNED = [['P01', 'completed'], ['P02', 'completed'], ['P03', 'planned']];
const P03_COMPLETED = [['P01', 'completed'], ['P02', 'completed'], ['P03', 'completed'], ['P04', 'planned']];

const FIRST = 'Feature Queue: main';
const RELIEF_CHANGE = 'Relief: cap-rows on calc (change) - active';
const RELIEF_DEFECT = 'Relief: cap-rows on calc (defect) - active';
const PAUSED = 'Paused: export';
const EXPORT_PLANNING = '- calc: planning (Next: plan P03)';
const NEXT_BRAIN_STORM = 'Next: /brain-storm cap rows at 1000 - Relief cap-rows, Product: calc, one Phase only';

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

test('[R190-07] a change Relief with no Session needs one and gives the /brain-storm command with its focus', () => {
  withRepo((repo) => {
    reliefRepo(repo);
    assert.deepEqual(statusLines(repo), [
      FIRST,
      RELIEF_CHANGE,
      '- calc: needs session (Next: plan P03)',
      PAUSED,
      EXPORT_PLANNING,
      NEXT_BRAIN_STORM,
    ]);
  });
});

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

test('[R190-09] a draft Session of the Relief gives the command that finishes the draft', () => {
  withRepo((repo) => {
    reliefRepo(repo);
    repo.session(S2, { status: 'draft' });
    repo.commit('session: S2 draft');
    assert.deepEqual(statusLines(repo), [
      FIRST,
      RELIEF_CHANGE,
      '- calc: draft session (Next: plan P03)',
      PAUSED,
      EXPORT_PLANNING,
      'Next: /brain-storm finish the draft .workflow/sessions/context-2026-12-21-0900.md - Relief cap-rows, Product: calc, one Phase only',
    ]);
  });
});

test('[R190-10] a spec that names the Session and is not reconciled gives needs plan and /work-planner', () => {
  withRepo((repo) => {
    reliefRepo(repo);
    repo.session(S2);
    repo.commit('session: S2');
    repo.spec('calc', [S1, S2]);
    repo.commit('docs(calc): spec names S2');
    const lines = statusLines(repo);
    assert.deepEqual(lines.slice(0, 4), [FIRST, RELIEF_CHANGE, '- calc: needs plan (Next: plan P03)', PAUSED], lines.join('\n'));
    assert.equal(lines.at(-1), 'Next: /work-planner calc');
  });
});

test('[R190-11] a defect Relief with a Session follows the change stages and prints no bug: command', () => {
  withRepo((repo) => {
    reliefRepo(repo, 'defect');
    repo.session(S2);
    repo.commit('session: S2');
    const lines = statusLines(repo);
    assert.deepEqual(lines, [
      FIRST,
      RELIEF_DEFECT,
      '- calc: needs spec (Next: plan P03)',
      PAUSED,
      EXPORT_PLANNING,
      'Next: /behavior-spec calc',
    ]);
    assert.equal(lines.filter((line) => line.includes('bug:')).length, 0, lines.join('\n'));
  });
});

test('[R190-12] a Session committed with the first commit of the Relief, or after it is done, belongs to the Feature', () => {
  withRepo((repo) => {
    baseRepo(repo);
    repo.queue({ features: [EXPORT], relief: capRows() });
    repo.session(S2);
    repo.commit('queue: cap-rows, session: S2');
    assert.deepEqual(statusLines(repo), [
      FIRST,
      RELIEF_CHANGE,
      '- calc: needs session (Next: plan P03)',
      PAUSED,
      '- calc: needs spec (Next: plan P03)',
      NEXT_BRAIN_STORM,
    ], 'S2 in the commit that first holds cap-rows');
  });
  withRepo((repo) => {
    reliefRepo(repo);
    repo.plan('calc', { next: 'plan P04', rows: P03_COMPLETED });
    repo.commit('docs(calc): P03 completed');
    repo.session(S2);
    repo.commit('session: S2');
    assert.deepEqual(statusLines(repo), [
      FIRST,
      'Active: export',
      '- calc: needs spec (Next: plan P04)',
      'Next: /behavior-spec calc',
    ], 'S2 after cap-rows is done');
  });
});

test('[R186-26] a tag that the Relief does not list gives a Mismatch: line that names the Relief', () => {
  withRepo((repo) => {
    reliefRepo(repo);
    repo.session(S2, { tags: ['calc', 'report'] });
    repo.commit('session: S2');
    assert.deepEqual(statusLines(repo), [
      FIRST,
      RELIEF_CHANGE,
      '- calc: needs spec (Next: plan P03)',
      PAUSED,
      EXPORT_PLANNING,
      'Mismatch: context-2026-12-21-0900.md names report, which cap-rows does not list.',
      'Next: /behavior-spec calc',
    ]);
  });
});
