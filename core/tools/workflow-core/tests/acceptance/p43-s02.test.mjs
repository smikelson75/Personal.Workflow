// P43 S02: a Relief is done when its own Phases land on main, and the Feature resumes with no write to the Feature Queue.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { NEXT_EMPTY, QUEUE_FILE, linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const RELIEF_LINE = 'Relief: fix-total on calc (defect) - active';
const BUG_NEXT = 'Next: /work-planner calc bug: total ignores negative rows';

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

test('[R190-02] a completed Phase only on an open Working Branch does not end the Relief', () => {
  withRepo((repo) => {
    exportBase(repo);
    addRelief(repo);
    repo.git('checkout', '-b', 'workflow/calc-p03');
    completePhases(repo, 3);
    const onBranch = statusOf(repo).lines;
    repo.git('checkout', 'main');
    const onMain = statusOf(repo).lines;
    for (const lines of [onBranch, onMain]) {
      assertActive(lines);
      assert.equal(lines.at(-1), 'Next: /pull-work calc');
    }
  });
});

test('[R190-03] a Relief with phases 2 is done after the second new completed Phase, not after the first', () => {
  withRepo((repo) => {
    exportBase(repo);
    addRelief(repo, { phases: 2 });
    completePhases(repo, 3);
    const first = statusOf(repo).lines;
    assertActive(first);
    assert.equal(first.at(-1), BUG_NEXT);
    completePhases(repo, 4);
    const second = statusOf(repo).lines;
    startsNone(second, 'Relief:');
    assert.ok(second.includes('Active: export'), second.join('\n'));
    assert.equal(second.at(-1), 'Next: /work-planner calc');
  });
});

test('[R190-04] a Phase completed in the commit that adds the Relief does not count', () => {
  withRepo((repo) => {
    exportBase(repo, { next: 'P03 S01', rows: rows(2, 'in progress') });
    repo.queue({ features: [EXPORT], relief: fixTotal() });
    repo.plan('calc', { next: 'plan P04', rows: rows(3) });
    repo.commit('chore: add relief and complete P03');
    const { lines } = statusOf(repo);
    assertActive(lines);
    assert.equal(lines.at(-1), BUG_NEXT);
  });
});

test('[R190-05] raising phases on a done Relief that is still in the file makes it active again', () => {
  withRepo((repo) => {
    exportBase(repo);
    addRelief(repo);
    completePhases(repo, 3);
    const done = statusOf(repo).lines;
    startsNone(done, 'Relief:');
    repo.queue({ features: [EXPORT], relief: fixTotal(2) });
    repo.commit('chore: extend relief');
    assertActive(statusOf(repo).lines);
  });
});

test('[R190-06] with no Feature and a done Relief, status says that the Feature Queue is empty', () => {
  withRepo((repo) => {
    repo.land('calc', [], { next: 'plan P03', rows: rows(2) });
    addRelief(repo, { features: [] });
    const active = statusOf(repo).lines;
    assert.ok(active.includes(RELIEF_LINE), active.join('\n'));
    completePhases(repo, 3);
    assert.equal(statusOf(repo).stdout, `Feature Queue: main - empty\n${NEXT_EMPTY}\n`);
  });
});
