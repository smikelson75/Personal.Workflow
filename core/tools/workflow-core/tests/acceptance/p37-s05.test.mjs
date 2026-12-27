import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gateRepo, id } from '../../support/gate-repo.mjs';

const LEDGER_TOTAL = 'tests/ledger/total.test.mjs';
const LEDGER_TITLE = `[${id('R2', '01')}] ledger total`;

// A fix commit changes a file outside `.workflow/`.
function fixCommit(g, subject, file) {
  g.write(`src/${file}.txt`, `${subject}\n`);
  return g.commit(subject);
}

function breakLedger(g, subject, file) {
  g.tests(LEDGER_TOTAL, [{ title: LEDGER_TITLE, fail: true }]);
  g.write(`src/${file}.txt`, `${subject}\n`);
  return g.commit(subject);
}

test('[R170-21] a Known Failure owned by a later Phase in a sibling suite does not fail the run', () => {
  const g = gateRepo({ known: [['legacy import keeps BOM', 'P06']] });
  try {
    g.tests('tests/ledger/legacy.test.mjs', [{ title: 'legacy import keeps BOM', fail: true }]);
    g.commit('docs(calc): add legacy test');
    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout);
    assert.equal(res.lines[0], 'Gate suites: full', res.stdout);
    assert.ok(res.lines[1].startsWith('Suite: pass - '), res.stdout);
    assert.ok(!res.stdout.includes('legacy import keeps BOM'), res.stdout);
    assert.deepEqual(g.ran(), ['tests/calc/sum.test.mjs', 'tests/ledger/legacy.test.mjs', LEDGER_TOTAL, 'tests/unit/parser.test.mjs']);
  } finally {
    g.cleanup();
  }
});

// Asserts the whole output of a run whose only break is the ledger total.
function assertLedgerBreak(res, fixLines) {
  assert.equal(res.status, 1, res.stdout);
  assert.deepEqual(res.lines.slice(0, -1), [
    'Gate suites: full',
    'Suite: fail - 1 failing',
    ...fixLines,
    `Break: ${LEDGER_TOTAL} - ${LEDGER_TITLE}`,
  ]);
  assert.ok(res.lines.at(-1).startsWith('Suite results: '), res.stdout);
}

test('[R151-07] a failed full run names every fix commit of the Phase, oldest first', () => {
  const g = gateRepo();
  try {
    const first = fixCommit(g, 'fix(calc): quote parser path', 'one');
    g.write('.workflow/plans/calc/review.md', 'round 2\n');
    g.commit('docs(calc): plan P04 review round 2');
    const second = breakLedger(g, 'fix(calc): guard empty total', 'two');
    assertLedgerBreak(g.run('run', 'calc', 'P04'), [
      `Fix commit: ${first.slice(0, 7)} fix(calc): quote parser path`,
      `Fix commit: ${second.slice(0, 7)} fix(calc): guard empty total`,
    ]);
  } finally {
    g.cleanup();
  }
});

test('[R151-08] the next failed full run names only the fix commits since the last one', () => {
  const g = gateRepo();
  try {
    const first = breakLedger(g, 'fix(calc): quote parser path', 'one');
    assertLedgerBreak(g.run('run', 'calc', 'P04'), [`Fix commit: ${first.slice(0, 7)} fix(calc): quote parser path`]);
    const later = fixCommit(g, 'fix(calc): round totals', 'two');
    assertLedgerBreak(g.run('run', 'calc', 'P04'), [`Fix commit: ${later.slice(0, 7)} fix(calc): round totals`]);
  } finally {
    g.cleanup();
  }
});
