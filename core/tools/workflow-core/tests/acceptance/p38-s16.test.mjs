// Regression cases for P38 S16: gate-suites.mjs run keeps a quoted word of the suite line whole.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo } from '../../support/gate-repo.mjs';

test('[R170-54] a build step before a mixed-quote option value reaches the runner so own-1.tap holds the passing result', () => {
  const gate = gateRepo({ suite: `npm run build && node --test --test-name-pattern="s"'um' "tests/calc/*.test.mjs"` });
  try {
    gate.write('package.json', `${JSON.stringify({ name: 'fixture', version: '1.0.0', private: true, scripts: { build: 'node -e ""' } })}\n`);
    gate.commit('docs(calc): add package');
    gate.ran();
    gate.run('run', 'calc', 'P04');
    const own = readFileSync(join(gate.results(), 'own-1.tap'), 'utf8');
    assert.match(own, /^\s*ok \d+ - \[R3-01\] sum adds/m);
  } finally {
    gate.cleanup();
  }
});

test('[R170-55] a single-quoted file name that holds two spaces is started whole', () => {
  const gate = gateRepo({ suite: `node --test 'tests/calc/a  b.test.mjs' "tests/ledger/*.test.mjs"` });
  try {
    const odd = 'tests/calc/a  b.test.mjs';
    gate.tests(odd, [{ title: 'odd name passes' }]);
    gate.commit('test(calc): add a test with two spaces in its name');
    gate.ran();
    const res = gate.run('run', 'calc', 'P04');
    assert.deepEqual(gate.ran(), [odd, 'tests/ledger/total.test.mjs'], res.stdout + res.stderr);
  } finally {
    gate.cleanup();
  }
});
