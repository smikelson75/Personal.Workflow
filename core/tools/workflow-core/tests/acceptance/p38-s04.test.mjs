// Acceptance tests for P38 S04: after a pass that ran the suite line whole, trace ignores a sibling's test.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SCRIPT, gateRepo, id, phaseText } from '../../support/gate-repo.mjs';

const R301 = id('R3', '01');
const R304 = id('R3', '04');
const TRACE = `\`node ${SCRIPT} trace calc P04\` ${R301} ${R304}`;
const TEST_SCRIPT = 'node --test --test-reporter=tap "tests/**/*.test.mjs"';

// P04 owns R3-01 and R3-04, its suite line is `npm test` with the deferral marker, and the
// only passing R3-04 test is in tests/ledger/ unless `calcHasR304` is true.
function repoWith({ calcHasR304 = false } = {}) {
  const gate = gateRepo({ suite: 'npm test', trace: TRACE });
  gate.write('package.json', `${JSON.stringify({ name: 'fixture', private: true, scripts: { test: TEST_SCRIPT } }, null, 2)}\n`);
  const phase = phaseText({ suite: 'npm test', trace: TRACE }).replace(
    '  - suite: `npm test`\n',
    '  - suite: `npm test`\n    - deferral: off - no test path or glob\n',
  );
  gate.write('.workflow/plans/calc/phase-04.md', phase);
  gate.tests('tests/calc/sum.test.mjs', [
    { title: `[${R301}] sum adds` },
    ...(calcHasR304 ? [{ title: `[${R304}] sum subtracts` }] : []),
  ]);
  gate.tests('tests/ledger/total.test.mjs', [{ title: `[${id('R2', '01')}] ledger total` }, { title: `[${R304}] ledger subtracts` }]);
  gate.commit('test: whole-line fixture');
  return gate;
}

test('[R171-12] trace ignores a sibling test after an unsplit pass', () => {
  const gate = repoWith();
  try {
    const run = gate.run('run', 'calc', 'P04');
    assert.equal(run.status, 0, run.stdout + run.stderr);
    assert.equal(run.lines[0], 'Gate suites: full');
    gate.ran();
    const res = gate.run('trace', 'calc', 'P04');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.ok(res.lines.includes(`no passing test for: ${R304}`), res.stdout);
    assert.deepEqual(gate.ran(), []);
  } finally {
    gate.cleanup();
  }
});

// Passes on today's code: the own test already covers the ID.
test('[R171-13] trace passes when the active Product also has a passing test with the ID', () => {
  const gate = repoWith({ calcHasR304: true });
  try {
    const run = gate.run('run', 'calc', 'P04');
    assert.equal(run.status, 0, run.stdout + run.stderr);
    gate.ran();
    const res = gate.run('trace', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(res.lines, ['Traceability: pass - 2 IDs']);
    assert.deepEqual(gate.ran(), []);
  } finally {
    gate.cleanup();
  }
});
