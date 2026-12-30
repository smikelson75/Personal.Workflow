// P43 S02: a Relief is done when its own Phases land on main, and the Feature resumes with no write to the Feature Queue.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { QUEUE_FILE, linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const RELIEF_LINE = 'Relief: fix-total on calc (defect) - active';

const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const fixTotal = (phases = 1) => ({ name: 'fix-total', product: 'calc', route: 'defect', focus: 'total ignores negative rows', phases });

// The `## Phases` rows of the calc Plan: P01 to P<completed> are completed, and one more Phase has the status `last`.
function rows(completed, last = 'planned') {
  const done = Array.from({ length: completed }, (_, i) => [`P0${i + 1}`, 'completed']);
  return [...done, [`P0${completed + 1}`, last]];
}

// main holds the Feature export, its Session in the reconciled calc spec, and the calc Plan. No Relief yet.
function exportBase(repo, plan = { next: 'plan P03', rows: rows(2) }) {
  repo.queue({ features: [EXPORT] });
  repo.commit('chore: queue');
  repo.session(SESSION);
  repo.commit('docs: session');
  repo.land('calc', [SESSION], plan);
}

function addRelief(repo, { features = [EXPORT], phases = 1 } = {}) {
  repo.queue({ features, relief: fixTotal(phases) });
  repo.commit('chore: add relief');
}

// One commit in which the calc Plan holds `completed` completed Phases and waits to plan the next one.
function completePhases(repo, completed) {
  repo.plan('calc', { next: `plan P0${completed + 1}`, rows: rows(completed) });
  repo.commit(`docs(calc): P0${completed} completed`);
}

function statusOf(repo) {
  const res = repo.run(['status']);
  assert.equal(res.status, 0, `status exit code; stderr: ${res.stderr}`);
  assert.equal(res.stderr, '');
  return { stdout: res.stdout, lines: linesOf(res.stdout) };
}

const startsNone = (lines, prefix) => assert.deepEqual(lines.filter((line) => line.startsWith(prefix)), [], lines.join('\n'));

function assertActive(lines) {
  assert.ok(lines.includes(RELIEF_LINE), lines.join('\n'));
  assert.ok(lines.includes('Paused: export'), lines.join('\n'));
  startsNone(lines, 'Active:');
}

function withRepo(body) {
  const repo = queueRepo();
  try {
    return body(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R190-01] a new completed Phase on main ends the Relief and the Feature is Active again, with no queue write', () => {
  withRepo((repo) => {
    exportBase(repo);
    addRelief(repo);
    assertActive(statusOf(repo).lines);
    const before = readFileSync(join(repo.dir, QUEUE_FILE));
    completePhases(repo, 3);
    const { lines } = statusOf(repo);
    startsNone(lines, 'Relief:');
    startsNone(lines, 'Paused:');
    assert.ok(lines.includes('Active: export'), lines.join('\n'));
    assert.ok(lines.includes('- calc: planning (Next: plan P04)'), lines.join('\n'));
    assert.equal(lines.at(-1), 'Next: /work-planner calc');
    assert.deepEqual(readFileSync(join(repo.dir, QUEUE_FILE)), before);
  });
});
