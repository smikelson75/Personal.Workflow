import assert from 'node:assert/strict';
import test from 'node:test';
import { gateRepo, id } from '../../support/gate-repo.mjs';

const LEDGER = 'tests/ledger/total.test.mjs';
const LEDGER_TITLE = `[${id('R2', '01')}] ledger total`;
const BREAK = `Break: ${LEDGER} - ${LEDGER_TITLE}`;
const GATE_USAGE =
  'usage: node gate-suites.mjs run <slug> <PNN> | trace <slug> <PNN> | rerun <slug> <PNN> | landing\n';

// Commits each subject on a gate repository, breaks its ledger test, and runs the full suite once.
function breakAfter(subjects) {
  const gate = gateRepo();
  try {
    const shas = subjects.map((subject) => gate.commit(subject).slice(0, 7));
    gate.tests(LEDGER, [{ title: LEDGER_TITLE, fail: true }]);
    gate.commit('test(calc): break the ledger total');
    return { gate, shas, res: gate.run('run', 'calc', 'P04') };
  } catch (error) {
    gate.cleanup();
    throw error;
  }
}

// Asserts the whole output of a run with one break: the `Fix commit:` lines stand before the `Break:` line.
function assertBreakOutput(res, fixLines) {
  assert.equal(res.status, 1, res.stdout + res.stderr);
  assert.deepEqual(res.lines.slice(0, -1), ['Gate suites: full', 'Suite: fail - 1 failing', ...fixLines, BREAK]);
  assert.ok(res.lines.at(-1).startsWith('Suite results: '), res.stdout);
}

test('[R151-01] lists fix commits after the start boundary, oldest first', () => {
  const { gate, shas, res } = breakAfter([
    'feat(calc): totals',
    'docs(calc): plan P04 review round 1',
    'fix(calc): quote parser path',
    'fix(calc): guard empty total',
  ]);
  try {
    assertBreakOutput(res, [
      `Fix commit: ${shas[2]} fix(calc): quote parser path`,
      `Fix commit: ${shas[3]} fix(calc): guard empty total`,
    ]);
  } finally {
    gate.cleanup();
  }
});

test('[R151-02] prints no fix line when no fix commit follows the boundary', () => {
  const { gate, res } = breakAfter(['feat(calc): totals', 'feat(calc): report']);
  try {
    assertBreakOutput(res, []);
  } finally {
    gate.cleanup();
  }
});

test('[R151-03] only fix commits of the product; a triage or another Phase boundary does not reset', () => {
  const { gate, shas, res } = breakAfter([
    'fix(calc): old fix',
    'docs(calc): triage P04',
    'fix(ledger): other product',
    'fix(calc): new fix',
    'docs(calc): plan P03 review round 1',
    'fix(calc): after p03 boundary',
  ]);
  try {
    assertBreakOutput(res, [
      `Fix commit: ${shas[0]} fix(calc): old fix`,
      `Fix commit: ${shas[3]} fix(calc): new fix`,
      `Fix commit: ${shas[5]} fix(calc): after p03 boundary`,
    ]);
  } finally {
    gate.cleanup();
  }
});

test('[R151-04] bad usage of the gate script exits 2 with the usage line, runs no test, and changes nothing', () => {
  const gate = gateRepo();
  try {
    gate.write('untracked.txt', 'x\n');
    const calls = [
      ['run', 'calc'],
      ['run', 'calc', '4'],
      ['run', 'calc', 'P04', '--full'],
      ['deferred', 'calc', 'P04'],
      ['deferred', 'calc', 'P04', '--second'],
    ];
    for (const args of calls) {
      const headBefore = gate.git('rev-parse', 'HEAD');
      const statusBefore = gate.git('status', '--porcelain');
      const res = gate.run(...args);
      assert.equal(res.status, 2, `args ${args.join(' ')}`);
      assert.equal(res.stderr, GATE_USAGE, `args ${args.join(' ')}`);
      assert.equal(res.stdout, '', `args ${args.join(' ')}`);
      assert.deepEqual(gate.ran(), [], `args ${args.join(' ')}`);
      assert.equal(gate.git('status', '--porcelain'), statusBefore);
      assert.equal(gate.git('rev-parse', 'HEAD'), headBefore);
    }
  } finally {
    gate.cleanup();
  }
});

test('[R151-06] a mid-Phase start commit does not reset the boundary and drop earlier fix commits', () => {
  const { gate, shas, res } = breakAfter([
    'docs(calc): plan P04 review round 1',
    'fix(calc): a',
    'docs(calc): block S12',
    'test(calc): lock P04 acceptance tests',
    'docs(calc): start P04',
    'fix(calc): b',
  ]);
  try {
    assertBreakOutput(res, [`Fix commit: ${shas[1]} fix(calc): a`, `Fix commit: ${shas[5]} fix(calc): b`]);
  } finally {
    gate.cleanup();
  }
});
