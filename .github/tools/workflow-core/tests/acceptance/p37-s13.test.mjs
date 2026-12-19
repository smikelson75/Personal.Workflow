import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gateRepo, planText } from '../../support/gate-repo.mjs';

test('[R135-23] landing reports a git failure as one stop line and exit 3', () => {
  const repo = gateRepo();
  try {
    repo.write('.workflow/plans/calc/plan.md', planText({ oracle: 'tests/calc', phases: [['P04', 'completed']], next: 'plan P05' }));
    repo.commit('docs(calc): complete P04');
    repo.git('branch', '-D', 'main');
    const res = repo.run('landing');
    assert.equal(res.status, 3);
    assert.equal(res.lines.length, 1);
    assert.ok(res.lines[0].startsWith('Gate suites stopped: '), res.stdout);
    assert.equal(res.stderr.split(/\r?\n/).filter((line) => line.startsWith('    at ')).length, 0, res.stderr);
  } finally {
    repo.cleanup();
  }
});
