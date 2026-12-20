// Acceptance tests for P37 S03: later passes of a Phase skip the sibling suites.
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo, id, phaseText, planText } from '../../support/gate-repo.mjs';

const CALC = 'tests/calc/sum.test.mjs';
const UNIT = 'tests/unit/parser.test.mjs';
const LEDGER = 'tests/ledger/total.test.mjs';
const ALL = [CALC, LEDGER, UNIT];
const REDUCED = [CALC, UNIT];

const fix = (gate, name = 'fix.txt', subject = 'fix(calc): quote parser path') => {
  gate.write(name, `${name}\n`);
  gate.commit(subject);
};

// Runs the first pass and checks that it was full, so a script that always prints one mode cannot pass.
const firstPass = (gate, expected = ALL, status = 0) => {
  const res = gate.run('run', 'calc', 'P04');
  assert.equal(res.lines[0], 'Gate suites: full');
  assert.equal(res.status, status);
  assert.deepEqual(gate.ran(), expected);
  return res;
};

test('[R170-05] a later pass after a passed full pass defers the ledger suite', () => {
  const gate = gateRepo();
  try {
    firstPass(gate);
    fix(gate);
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.lines[0], 'Gate suites: deferred ledger');
    assert.equal(res.status, 0);
    assert.deepEqual(gate.ran(), REDUCED);
  } finally {
    gate.cleanup();
  }
});

test('[R170-06] a failed full pass still lets the next pass defer the ledger suite', () => {
  const gate = gateRepo();
  try {
    gate.tests(CALC, [{ title: `[${id('R3', '01')}] sum adds`, fail: true }]);
    gate.commit('docs(calc): break sum');
    firstPass(gate, ALL, 1);
    fix(gate);
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.lines[0], 'Gate suites: deferred ledger');
    assert.deepEqual(gate.ran(), REDUCED);
  } finally {
    gate.cleanup();
  }
});

test('[R170-07] two sibling Plans are both deferred, in ascending order', () => {
  const suite = 'node --test "tests/calc/*.test.mjs" "tests/unit/*.test.mjs" "tests/ledger/*.test.mjs" "tests/audit/*.test.mjs"';
  const gate = gateRepo({ products: { ledger: 'tests/ledger', audit: 'tests/audit' }, suite });
  try {
    firstPass(gate, ['tests/audit/total.test.mjs', CALC, LEDGER, UNIT]);
    fix(gate);
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.lines[0], 'Gate suites: deferred audit, ledger');
    assert.deepEqual(gate.ran(), REDUCED);
  } finally {
    gate.cleanup();
  }
});

test('[R170-08] a main merge makes the next pass full and the one after it reduced', () => {
  const gate = gateRepo();
  try {
    firstPass(gate);
    gate.mergeMain();
    const merged = gate.run('run', 'calc', 'P04');
    assert.equal(merged.lines[0], 'Gate suites: full');
    assert.deepEqual(gate.ran(), ALL);
    const after = gate.run('run', 'calc', 'P04');
    assert.equal(after.lines[0], 'Gate suites: deferred ledger');
    assert.deepEqual(gate.ran(), REDUCED);
  } finally {
    gate.cleanup();
  }
});

test('[R170-09] --full runs every file after a full pass', () => {
  const gate = gateRepo();
  try {
    firstPass(gate);
    const reduced = gate.run('run', 'calc', 'P04');
    assert.equal(reduced.lines[0], 'Gate suites: deferred ledger');
    assert.deepEqual(gate.ran(), REDUCED);
    const forced = gate.run('run', 'calc', 'P04', '--full');
    assert.equal(forced.lines[0], 'Gate suites: full');
    assert.equal(forced.status, 0);
    assert.deepEqual(gate.ran(), ALL);
  } finally {
    gate.cleanup();
  }
});

test('[R170-10] missing or unreadable state makes the pass full', () => {
  const gate = gateRepo();
  try {
    firstPass(gate);
    const state = join(gate.results(), 'state.json');
    rmSync(state);
    const deleted = gate.run('run', 'calc', 'P04');
    assert.equal(deleted.lines[0], 'Gate suites: full');
    assert.deepEqual(gate.ran(), ALL);
    const reduced = gate.run('run', 'calc', 'P04');
    assert.equal(reduced.lines[0], 'Gate suites: deferred ledger');
    assert.deepEqual(gate.ran(), REDUCED);
    writeFileSync(state, '{');
    const broken = gate.run('run', 'calc', 'P04');
    assert.equal(broken.lines[0], 'Gate suites: full');
    assert.deepEqual(gate.ran(), ALL);
  } finally {
    gate.cleanup();
  }
});

test('[R170-11] a full pass of P04 does not make a P05 pass reduced', () => {
  const gate = gateRepo();
  try {
    firstPass(gate);
    gate.write(
      '.workflow/plans/calc/plan.md',
      planText({ oracle: 'tests/calc', phases: [['P04', 'completed'], ['P05', 'gating']], next: 'gate P05' }),
    );
    gate.write('.workflow/plans/calc/phase-05.md', phaseText({ phase: 'P05' }));
    gate.commit('docs(calc): start P05');
    const other = gate.run('run', 'calc', 'P05');
    assert.equal(other.lines[0], 'Gate suites: full');
    assert.deepEqual(gate.ran(), ALL);
    const same = gate.run('run', 'calc', 'P04');
    assert.equal(same.lines[0], 'Gate suites: deferred ledger');
    assert.deepEqual(gate.ran(), REDUCED);
  } finally {
    gate.cleanup();
  }
});

test('[R170-12] a full pass at a commit that a reset removed makes the pass full', () => {
  const gate = gateRepo();
  try {
    fix(gate, 'first.txt', 'fix(calc): first');
    firstPass(gate);
    gate.git('reset', '--hard', 'HEAD~1');
    fix(gate, 'second.txt', 'fix(calc): second');
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.lines[0], 'Gate suites: full');
    assert.deepEqual(gate.ran(), ALL);
  } finally {
    gate.cleanup();
  }
});

test('[R170-13] a path no Plan names and a path both Plans name are never deferred', () => {
  const suite =
    'node --test "tests/calc/*.test.mjs" "tests/unit/*.test.mjs" "tests/ledger/*.test.mjs" "tests/shared/*.test.mjs" "tests/both/*.test.mjs"';
  const gate = gateRepo({ suite });
  try {
    gate.write('.workflow/plans/calc/plan.md', planText({ oracle: 'tests/calc`, `tests/both' }));
    gate.write('.workflow/plans/ledger/plan.md', planText({ oracle: 'tests/ledger`, `tests/both', phases: [['P01', 'completed']], next: 'done' }));
    gate.tests('tests/shared/a.test.mjs', [{ title: 'shared a' }]);
    gate.tests('tests/both/b.test.mjs', [{ title: 'both b' }]);
    gate.commit('docs(calc): add shared and both');
    const shared = 'tests/shared/a.test.mjs';
    const both = 'tests/both/b.test.mjs';
    firstPass(gate, [both, CALC, LEDGER, shared, UNIT]);
    fix(gate);
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.lines[0], 'Gate suites: deferred ledger');
    assert.deepEqual(gate.ran(), [both, CALC, shared, UNIT]);
  } finally {
    gate.cleanup();
  }
});

test('[R170-14] a recursive glob runs every file except the ledger ones in the second pass', () => {
  const gate = gateRepo({ suite: 'node --test "tests/**/*.test.mjs"' });
  try {
    firstPass(gate);
    fix(gate);
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.lines[0], 'Gate suites: deferred ledger');
    assert.deepEqual(gate.ran(), REDUCED);
  } finally {
    gate.cleanup();
  }
});
