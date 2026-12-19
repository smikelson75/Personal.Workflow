// Acceptance tests for P37 S14: gate-suites.mjs trace after a reduced pass reads only the own results.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gateRepo, id } from '../../support/gate-repo.mjs';

const LEDGER_TITLE = `[${id('R2', '01')}] ledger total`;

test('[R171-11] trace after a reduced pass ignores the sibling results of a failed deferred run', () => {
  const g = gateRepo();
  try {
    const first = g.run('run', 'calc', 'P04');
    assert.equal(first.status, 0, first.stdout);
    g.tests('tests/ledger/total.test.mjs', [{ title: LEDGER_TITLE, fail: true }]);
    g.write('src/one.txt', 'fix(calc): tighten total\n');
    g.commit('fix(calc): tighten total');
    const second = g.run('run', 'calc', 'P04');
    assert.equal(second.status, 0, second.stdout);
    assert.ok(second.lines.includes('Gate suites: deferred ledger'), second.stdout);
    const deferred = g.run('deferred', 'calc', 'P04');
    assert.equal(deferred.status, 1, deferred.stdout);
    assert.ok(deferred.lines.includes('Deferred suites: fail - ledger'), deferred.stdout);
    g.ran();
    const res = g.run('trace', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout);
    assert.ok(!res.lines.some((line) => line.startsWith('unlisted failing test:')), res.stdout);
  } finally {
    g.cleanup();
  }
});
