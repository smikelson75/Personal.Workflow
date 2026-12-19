// Acceptance tests for P38 S03: the Gate splits only a splittable suite line without the deferral marker.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo } from '../../support/gate-repo.mjs';

const CALC = 'tests/calc/sum.test.mjs';
const UNIT = 'tests/unit/parser.test.mjs';
const LEDGER = 'tests/ledger/total.test.mjs';
const PHASE = '.workflow/plans/calc/phase-04.md';
const BUILD_LINE = 'npm run build && node --test tests/calc/*.test.mjs tests/ledger/*.test.mjs';

// Puts `    - deferral: off - <reason>` directly under the suite line of the fixture's phase file and commits.
function addMarker(gate, reason) {
  const file = join(gate.dir, PHASE);
  const lines = readFileSync(file, 'utf8').split('\n');
  const at = lines.findIndex((line) => line.startsWith('  - suite: '));
  assert.ok(at >= 0, 'the fixture has a suite line');
  lines.splice(at + 1, 0, `    - deferral: off - ${reason}`);
  writeFileSync(file, lines.join('\n'));
  gate.commit('docs(calc): mark the suite line');
}

// The run log of the fixture's test files: the path is written into each test file by the support module.
function logPath(gate) {
  const text = readFileSync(join(gate.dir, UNIT), 'utf8');
  const match = /appendFileSync\(("(?:[^"\\]|\\.)*"),/.exec(text);
  assert.ok(match, 'the test file names its log');
  return JSON.parse(match[1]);
}

// Writes a package.json whose scripts only log. `build` appends `build` to the run log, so order shows in the log.
function addPackage(gate, { test: testScript = 'node --test "tests/**/*.test.mjs"' } = {}) {
  gate.write('package.json', `${JSON.stringify({ name: 'fixture', version: '1.0.0', private: true, scripts: { test: testScript, build: 'node build.mjs' } }, null, 2)}\n`);
  gate.write('build.mjs', `import { appendFileSync } from 'node:fs';\nappendFileSync(${JSON.stringify(logPath(gate))}, 'build\\n');\n`);
  gate.commit('docs(calc): add package');
}

// The log lines in the order they were written; clears the log like `ran()`.
function ordered(gate) {
  const path = logPath(gate);
  let text = '';
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    text = '';
  }
  gate.ran();
  return text.split('\n').filter((line) => line !== '');
}

const touch = (gate, name = 'fix.txt') => {
  gate.write(name, `${name}\n`);
  gate.commit('fix(calc): change');
};

test('[R170-37] an unsplittable unmarked line runs whole on every pass and is reported', () => {
  const suite = 'node --test --test-reporter dot tests/calc/*.test.mjs tests/ledger/*.test.mjs';
  const gate = gateRepo({ suite });
  try {
    for (let pass = 1; pass <= 2; pass += 1) {
      const res = gate.run('run', 'calc', 'P04');
      assert.equal(res.lines[0], 'Gate suites: full', res.stdout);
      assert.equal(res.lines[1], 'Sibling deferral off: dot is not a test path or glob', res.stdout);
      assert.deepEqual(gate.ran(), [CALC, LEDGER]);
    }
    const deferred = gate.run('deferred', 'calc', 'P04');
    assert.ok(deferred.lines.includes('No deferred suite run is due.'), deferred.stdout);
    assert.deepEqual(gate.ran(), []);
  } finally {
    gate.cleanup();
  }
});

test('[R170-38] a marked npm test line runs whole on every pass and prints no deferral line', () => {
  const gate = gateRepo({ suite: 'npm test' });
  try {
    addPackage(gate);
    addMarker(gate, 'no test path or glob');
    gate.ran();
    for (let pass = 1; pass <= 2; pass += 1) {
      const res = gate.run('run', 'calc', 'P04');
      assert.equal(res.lines[0], 'Gate suites: full', res.stdout);
      assert.ok(!res.lines.some((line) => line.startsWith('Sibling deferral off:')), res.stdout);
      assert.deepEqual(gate.ran(), [CALC, LEDGER, UNIT]);
    }
  } finally {
    gate.cleanup();
  }
});

test('[R170-39] a marked splittable line is not split on the second pass', () => {
  const gate = gateRepo({ suite: 'node --test "tests/calc/*.test.mjs" "tests/ledger/*.test.mjs"' });
  try {
    addMarker(gate, 'no splitting wanted');
    gate.ran();
    const first = gate.run('run', 'calc', 'P04');
    assert.equal(first.lines[0], 'Gate suites: full', first.stdout);
    assert.deepEqual(gate.ran(), [CALC, LEDGER]);
    const second = gate.run('run', 'calc', 'P04');
    assert.equal(second.lines[0], 'Gate suites: full', second.stdout);
    assert.deepEqual(gate.ran(), [CALC, LEDGER]);
  } finally {
    gate.cleanup();
  }
});

test('[R170-40] a splittable line with a build step runs the build before the tests of each part', () => {
  const gate = gateRepo({ suite: BUILD_LINE });
  try {
    addPackage(gate);
    gate.ran();
    const full = gate.run('run', 'calc', 'P04');
    assert.equal(full.lines[0], 'Gate suites: full', full.stdout);
    assert.equal(ordered(gate)[0], 'build');
    touch(gate);
    const reduced = gate.run('run', 'calc', 'P04');
    assert.equal(reduced.lines[0], 'Gate suites: deferred ledger', reduced.stdout);
    assert.deepEqual(ordered(gate), ['build', CALC]);
    const deferred = gate.run('deferred', 'calc', 'P04');
    assert.equal(deferred.status, 0, deferred.stdout);
    assert.deepEqual(ordered(gate), ['build', LEDGER]);
  } finally {
    gate.cleanup();
  }
});

test('[R170-41] a repository with no sibling suite prints no deferral line for an unmarked npm test line', () => {
  const gate = gateRepo({ products: {}, suite: 'npm test' });
  try {
    addPackage(gate);
    gate.ran();
    const res = gate.run('run', 'calc', 'P04');
    assert.ok(!res.lines.some((line) => line.startsWith('Sibling deferral off:')), res.stdout);
    assert.ok(res.lines.length > 0 && res.lines[0].startsWith('Gate suites:'), res.stdout);
  } finally {
    gate.cleanup();
  }
});

test('[R170-42] an unmarked line with a cd step runs its file and exits 0', () => {
  const gate = gateRepo({ suite: 'cd tools && node --test tests/a.test.mjs' });
  try {
    gate.tests('tools/tests/a.test.mjs', [{ title: 'a passes' }]);
    gate.commit('test: add tools test');
    gate.ran();
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(gate.ran(), ['tools/tests/a.test.mjs']);
  } finally {
    gate.cleanup();
  }
});

test('[R170-43] a Known Failure of another Phase does not fail a line with a build step', () => {
  const gate = gateRepo({ suite: BUILD_LINE, known: [['old total', 'P06']] });
  try {
    addPackage(gate);
    gate.tests('tests/calc/old.test.mjs', [{ title: 'old total', fail: true }]);
    gate.commit('test: add a failing old test');
    gate.ran();
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout);
    assert.ok(!res.lines.includes('- old total'), res.stdout);
  } finally {
    gate.cleanup();
  }
});
