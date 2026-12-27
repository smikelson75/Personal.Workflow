// Acceptance tests for P37 S04: gate-suites.mjs trace reads the saved results and starts no test.
import assert from 'node:assert/strict';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { SCRIPT, gateRepo, id } from '../../support/gate-repo.mjs';

const R301 = id('R3', '01');
const R302 = id('R3', '02');
const OWN_TESTS = [{ title: `[${R301}] sum adds` }, { title: `[${R302}] sum subtracts` }];
const TRACE = `\`node ${SCRIPT} trace calc P04\` ${R301} ${R302}`;
const MISSING = `no passing test for: ${R302}`;
const STOP = 'Traceability stopped: no suite results - ';

// A repository whose P04 owns R3-01 and R3-02, with `calcTests` in tests/calc/sum.test.mjs.
function repoWith({ calcTests = OWN_TESTS, trace = TRACE } = {}) {
  const gate = gateRepo({ trace });
  gate.tests('tests/calc/sum.test.mjs', calcTests);
  gate.commit('test(calc): own tests');
  return gate;
}

test('[R171-02] trace passes both owned IDs from the pass results and runs no test', () => {
  const gate = repoWith();
  try {
    assert.equal(gate.run('run', 'calc', 'P04').status, 0);
    gate.ran();
    const res = gate.run('trace', 'calc', 'P04');
    assert.equal(res.status, 0);
    assert.deepEqual(res.lines, ['Traceability: pass - 2 IDs']);
    assert.deepEqual(gate.ran(), []);
  } finally {
    gate.cleanup();
  }
});

test('[R171-03] trace fails when no passing test holds an owned ID, failed or skipped', () => {
  for (const variant of [{ fail: true }, { skip: true }]) {
    const gate = repoWith({ calcTests: [OWN_TESTS[0], { ...OWN_TESTS[1], ...variant }] });
    try {
      gate.run('run', 'calc', 'P04');
      gate.ran();
      const res = gate.run('trace', 'calc', 'P04');
      assert.equal(res.status, 1, JSON.stringify(variant));
      assert.ok(res.lines.includes(MISSING), `${JSON.stringify(variant)}: ${res.stdout}`);
      assert.deepEqual(gate.ran(), []);
    } finally {
      gate.cleanup();
    }
  }
});

test('[R171-04] a passing owned ID only in tests/ledger/ does not cover it', () => {
  const gate = repoWith({ calcTests: [OWN_TESTS[0]] });
  try {
    gate.tests('tests/ledger/total.test.mjs', [{ title: `[${id('R2', '01')}] ledger total` }, OWN_TESTS[1]]);
    gate.commit('test(ledger): same ID in a sibling');
    assert.equal(gate.run('run', 'calc', 'P04').status, 0);
    gate.ran();
    const res = gate.run('trace', 'calc', 'P04');
    assert.equal(res.status, 1);
    assert.deepEqual(res.lines, [MISSING]);
    assert.deepEqual(gate.ran(), []);
  } finally {
    gate.cleanup();
  }
});

test('[R171-05] trace names an unlisted failing test', () => {
  const gate = repoWith();
  try {
    gate.tests('tests/unit/parser.test.mjs', [{ title: 'parser reads a row' }, { title: 'old total', fail: true }]);
    gate.commit('test(unit): old total');
    gate.run('run', 'calc', 'P04');
    gate.ran();
    const res = gate.run('trace', 'calc', 'P04');
    assert.equal(res.status, 1);
    assert.deepEqual(res.lines, ['unlisted failing test: old total']);
    assert.deepEqual(gate.ran(), []);
  } finally {
    gate.cleanup();
  }
});

test('[R171-06] trace stops when the results folder is gone or own-1.tap is cut off', () => {
  for (const damage of ['gone', 'cut off']) {
    const gate = repoWith();
    try {
      assert.equal(gate.run('run', 'calc', 'P04').status, 0, damage);
      gate.ran();
      if (damage === 'gone') {
        rmSync(gate.results(), { recursive: true, force: true });
      } else {
        const file = join(gate.results(), 'own-1.tap');
        const text = readFileSync(file, 'utf8');
        writeFileSync(file, text.slice(0, Math.floor(text.length / 2)));
      }
      const res = gate.run('trace', 'calc', 'P04');
      assert.equal(res.status, 3, damage);
      assert.equal(res.lines.length, 1, `${damage}: ${res.stdout}`);
      assert.ok(res.lines[0].startsWith(STOP), `${damage}: ${res.stdout}`);
      assert.deepEqual(gate.ran(), [], damage);
    } finally {
      gate.cleanup();
    }
  }
});

test('[R171-07] trace stops when a commit follows the pass, naming both commits', () => {
  const gate = repoWith();
  try {
    assert.equal(gate.run('run', 'calc', 'P04').status, 0);
    gate.ran();
    const passHead = gate.git('rev-parse', 'HEAD').slice(0, 7);
    gate.write('notes.txt', 'later\n');
    gate.commit('fix(calc): later');
    const head = gate.git('rev-parse', 'HEAD').slice(0, 7);
    const res = gate.run('trace', 'calc', 'P04');
    assert.equal(res.status, 3);
    assert.equal(res.lines.length, 1, res.stdout);
    assert.ok(res.lines[0].startsWith(STOP), res.stdout);
    assert.ok(res.lines[0].includes(passHead), res.stdout);
    assert.ok(res.lines[0].includes(head), res.stdout);
    assert.deepEqual(gate.ran(), []);
  } finally {
    gate.cleanup();
  }
});

test('[R171-08] trace reads the IDs of a phase header written with a trace.mjs command line', () => {
  const legacy = `\`node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/calc/phase-04.md ${R301} ${R302}\``;
  for (const calcTests of [OWN_TESTS, [OWN_TESTS[0]]]) {
    const gate = repoWith({ calcTests, trace: legacy });
    try {
      gate.run('run', 'calc', 'P04');
      gate.ran();
      const res = gate.run('trace', 'calc', 'P04');
      if (calcTests.length === 2) {
        assert.equal(res.status, 0);
        assert.deepEqual(res.lines, ['Traceability: pass - 2 IDs']);
      } else {
        assert.equal(res.status, 1);
        assert.deepEqual(res.lines, [MISSING]);
      }
      assert.deepEqual(gate.ran(), []);
    } finally {
      gate.cleanup();
    }
  }
});

test('[Q-one-suite-run-per-gate-pass] each run starts every part once, and trace starts no test', () => {
  const gate = repoWith();
  try {
    const all = ['tests/calc/sum.test.mjs', 'tests/ledger/total.test.mjs', 'tests/unit/parser.test.mjs'];
    for (const pass of ['first', 'second']) {
      const res = gate.run('run', 'calc', 'P04');
      assert.equal(res.status, 0, `${pass}: ${res.stdout}`);
      assert.deepEqual(res.lines.filter((line) => line.startsWith('Gate suites:')), ['Gate suites: full'], pass);
      assert.deepEqual(gate.ran(), all, pass);
      assert.equal(gate.run('trace', 'calc', 'P04').status, 0, pass);
      assert.deepEqual(gate.ran(), [], pass);
      gate.write('notes.txt', `${pass}\n`);
      gate.commit('fix(calc): later');
    }
  } finally {
    gate.cleanup();
  }
});
