import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gateRepo, id, planText } from '../../support/gate-repo.mjs';

const completeP04 = (repo) => {
  repo.write('.workflow/plans/calc/plan.md', planText({ oracle: 'tests/calc', phases: [['P04', 'completed']], next: 'plan P05' }));
  repo.commit('docs(calc): complete P04');
};

test('[R135-24] landing names a Phase whose full pass after the merge failed', () => {
  const repo = gateRepo();
  try {
    assert.equal(repo.run('run', 'calc', 'P04').status, 0);
    completeP04(repo);
    repo.mergeMain();
    repo.tests('tests/calc/total.test.mjs', [{ title: `[${id('R3', '01')}] total adds`, fail: true }]);
    repo.commit('test(calc): break total');
    const again = repo.run('run', 'calc', 'P04');
    assert.equal(again.status, 1);
    assert.equal(again.lines[0], 'Gate suites: full');
    const res = repo.run('landing');
    assert.equal(res.status, 0);
    assert.equal(res.lines[0], 'Re-verify: calc P04');
  } finally {
    repo.cleanup();
  }
});

test('[R135-25] landing names every listed Phase without a passing full pass, not only the uncovered merge', () => {
  const repo = gateRepo();
  try {
    completeP04(repo);
    repo.write(
      '.workflow/plans/ledger/plan.md',
      planText({ oracle: 'tests/ledger', phases: [['P01', 'completed'], ['P02', 'completed']], next: 'plan P03' }),
    );
    repo.commit('docs(ledger): complete P02');
    repo.mergeMain();
    const first = repo.run('run', 'calc', 'P04');
    assert.equal(first.status, 0);
    assert.equal(first.lines[0], 'Gate suites: full');
    const res = repo.run('landing');
    assert.equal(res.status, 0);
    assert.ok(res.lines.includes('Re-verify: ledger P02'), res.stdout);
    assert.ok(!res.lines.includes('Re-verify: calc P04'), res.stdout);
  } finally {
    repo.cleanup();
  }
});
