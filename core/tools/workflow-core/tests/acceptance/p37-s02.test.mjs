// P37 S02: gate-suites.mjs run runs the suite step, splits sibling suites, and keeps its results.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { gateRepo, id } from '../../support/gate-repo.mjs';

const ALL_FILES = ['tests/calc/sum.test.mjs', 'tests/ledger/total.test.mjs', 'tests/unit/parser.test.mjs'];

test('[R170-01] the first run runs every test file once and prints a full pass', () => {
  const gate = gateRepo();
  try {
    gate.ran();
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.lines[0], 'Gate suites: full');
    assert.equal(res.lines[1], 'Suite: pass - 3 tests');
    assert.equal(res.status, 0);
    assert.deepEqual(gate.ran(), ALL_FILES);
  } finally {
    gate.cleanup();
  }
});

test('[R170-02] a failing sibling test is listed and the run exits 1', () => {
  const gate = gateRepo();
  try {
    gate.tests('tests/ledger/total.test.mjs', [{ title: `[${id('R2', '02')}] totals add up`, fail: true }]);
    gate.commit('test: break ledger');
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.status, 1);
    assert.equal(res.lines[0], 'Gate suites: full');
    assert.equal(res.lines[1], 'Suite: fail - 1 failing');
    assert.equal(res.lines[2], `Break: tests/ledger/total.test.mjs - [${id('R2', '02')}] totals add up`);
  } finally {
    gate.cleanup();
  }
});

test('[R170-03] a repository with one Plan prints a full pass on every run', () => {
  const gate = gateRepo({ products: {} });
  try {
    gate.tests('tests/ledger/total.test.mjs', [{ title: 'ledger total' }]);
    gate.commit('test: add ledger tests');
    const first = gate.run('run', 'calc', 'P04');
    const second = gate.run('run', 'calc', 'P04');
    assert.equal(first.lines[0], 'Gate suites: full');
    assert.equal(second.lines[0], 'Gate suites: full');
    assert.equal(first.status, 0);
    assert.equal(second.status, 0);
  } finally {
    gate.cleanup();
  }
});

test('[R170-04] only a Known Failure owned by the gated Phase is listed as failing', () => {
  const gate = gateRepo({
    known: [
      ['legacy import keeps BOM', 'P06'],
      ['old total', 'P04'],
    ],
  });
  try {
    gate.tests('tests/unit/legacy.test.mjs', [{ title: 'legacy import keeps BOM', fail: true }]);
    gate.tests('tests/calc/old.test.mjs', [{ title: 'old total', fail: true }]);
    gate.commit('test: add failing tests');
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.status, 1);
    assert.equal(res.lines[1], 'Suite: fail - 1 failing');
    assert.equal(res.lines[2], 'Break: tests/calc/old.test.mjs - old total');
    assert.ok(!res.stdout.includes('legacy import keeps BOM'));
  } finally {
    gate.cleanup();
  }
});

test('[R171-01] results are kept in the Git folder, one file per part, and the tree stays clean', () => {
  const gate = gateRepo();
  try {
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.status, 0);
    assert.equal(gate.git('status', '--porcelain'), '');
    const line = res.lines.find((text) => text.startsWith('Suite results: '));
    assert.ok(line, 'a Suite results line');
    const folder = resolve(gate.dir, line.slice('Suite results: '.length));
    const own = readFileSync(resolve(folder, 'own-1.tap'), 'utf8');
    const ledger = readFileSync(resolve(folder, 'ledger-1.tap'), 'utf8');
    assert.ok(own.includes(`[${id('R3', '01')}]`));
    assert.ok(!own.includes(`[${id('R2', '01')}]`));
    assert.ok(ledger.includes(`[${id('R2', '01')}]`));
    assert.ok(!ledger.includes(`[${id('R3', '01')}]`));
  } finally {
    gate.cleanup();
  }
});
