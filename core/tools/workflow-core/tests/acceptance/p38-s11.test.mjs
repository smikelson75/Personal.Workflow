// Regression cases for P38 S11: gate-suites.mjs run starts every test file the suite line names, however it is quoted.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo } from '../../support/gate-repo.mjs';

const CALC = 'tests/calc/sum.test.mjs';
const UNIT = 'tests/unit/parser.test.mjs';
const LEDGER = 'tests/ledger/total.test.mjs';
const sorted = (list) => [...list].sort();

// Adds a test file with `name` under tests/calc and commits it; clears the run log.
function addCalc(gate, path) {
  gate.tests(path, [{ title: 'odd name passes' }]);
  gate.commit('test(calc): add an oddly named test');
  gate.ran();
}

const touch = (gate) => {
  gate.write('fix.txt', 'fix.txt\n');
  gate.commit('fix(calc): change');
};

test('[R170-47] a double-quoted glob starts a file whose name holds a dollar sign', () => {
  const gate = gateRepo({ suite: 'node --test "tests/**/*.test.mjs"' });
  try {
    const odd = 'tests/calc/a$b.test.mjs';
    addCalc(gate, odd);
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(gate.ran(), sorted([odd, CALC, LEDGER, UNIT]));
  } finally {
    gate.cleanup();
  }
});

test('[R170-48] single-quoted globs start each file once, and the reduced pass starts only calc', () => {
  const gate = gateRepo({ suite: "node --test 'tests/calc/*.test.mjs' 'tests/ledger/*.test.mjs'" });
  try {
    gate.ran();
    const full = gate.run('run', 'calc', 'P04');
    assert.equal(full.lines[0], 'Gate suites: full', full.stdout);
    assert.deepEqual(gate.ran(), [CALC, LEDGER]);
    touch(gate);
    const reduced = gate.run('run', 'calc', 'P04');
    assert.equal(reduced.lines[0], 'Gate suites: deferred ledger', reduced.stdout);
    assert.deepEqual(gate.ran(), [CALC]);
  } finally {
    gate.cleanup();
  }
});

test('[R170-49] an unsplittable unmarked line with single quotes starts both files and reports the deferral', () => {
  const gate = gateRepo({ suite: "node --test --test-reporter dot 'tests/calc/*.test.mjs' 'tests/ledger/*.test.mjs'" });
  try {
    gate.ran();
    const res = gate.run('run', 'calc', 'P04');
    assert.ok(res.lines.includes('Sibling deferral off: dot is not a test path or glob'), res.stdout);
    assert.deepEqual(gate.ran(), [CALC, LEDGER]);
  } finally {
    gate.cleanup();
  }
});

test('[R170-50] a single-quoted option value reaches the runner so own-1.tap holds the passing result', () => {
  const gate = gateRepo({ suite: "node --test --test-name-pattern='sum' tests/calc/*.test.mjs" });
  try {
    gate.ran();
    gate.run('run', 'calc', 'P04');
    const own = readFileSync(join(gate.results(), 'own-1.tap'), 'utf8');
    assert.match(own, /^\s*ok \d+ - \[R3-01\] sum adds/m);
  } finally {
    gate.cleanup();
  }
});

test('[R170-51] a double-quoted glob starts a file whose name holds a quote and a dollar sign and exits 0', () => {
  const gate = gateRepo({ suite: 'node --test "tests/**/*.test.mjs"' });
  try {
    const odd = "tests/calc/a'$b.test.mjs";
    addCalc(gate, odd);
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.ok(gate.ran().includes(odd), res.stdout);
  } finally {
    gate.cleanup();
  }
});

test('[R170-52] a build step before a double-quoted glob still starts a file with a dollar sign', () => {
  const gate = gateRepo({ suite: 'npm run build && node --test "tests/**/*.test.mjs"' });
  try {
    gate.write('package.json', `${JSON.stringify({ name: 'fixture', version: '1.0.0', private: true, scripts: { build: 'node -e ""' } })}\n`);
    const odd = 'tests/calc/a$b.test.mjs';
    gate.tests(odd, [{ title: 'odd name passes' }]);
    gate.commit('test(calc): add package and an oddly named test');
    gate.ran();
    const res = gate.run('run', 'calc', 'P04');
    assert.ok(gate.ran().includes(odd), res.stdout + res.stderr);
  } finally {
    gate.cleanup();
  }
});

test('[R170-53] a build step before single-quoted globs still starts both files', () => {
  const gate = gateRepo({ suite: "npm run build && node --test 'tests/calc/*.test.mjs' 'tests/ledger/*.test.mjs'" });
  try {
    gate.write('package.json', `${JSON.stringify({ name: 'fixture', version: '1.0.0', private: true, scripts: { build: 'node -e ""' } })}\n`);
    gate.commit('docs(calc): add package');
    gate.ran();
    const res = gate.run('run', 'calc', 'P04');
    assert.deepEqual(gate.ran(), [CALC, LEDGER], res.stdout + res.stderr);
  } finally {
    gate.cleanup();
  }
});
