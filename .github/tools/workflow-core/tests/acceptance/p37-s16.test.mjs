// P37 S16: a Known Failure title written with TAP escapes is excluded, and a title a shell span would change stops the run.
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo } from '../../support/gate-repo.mjs';

// Every path under `dir`, relative, skipping the Git folder.
function listFiles(dir, prefix = '') {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    if (entry.name === '.git') return [];
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    return entry.isDirectory() ? listFiles(dir, path) : [path];
  });
}

test('[R170-25] a Known Failure title holding a backtick command stops the run before any command starts', () => {
  const suite = 'fake-runner "tests/calc/*.test.mjs" "tests/ledger/*.test.mjs"';
  const gate = gateRepo({ suite, known: [['old total `touch pwned.txt`', 'P06']] });
  try {
    const file = join(gate.dir, '.workflow/plans/calc/phase-04.md');
    const text = readFileSync(file, 'utf8');
    const run = '  - run: `node --test`; select `--test-name-pattern="<ids>"`; exclude with `--test-skip-pattern="<regex>"`';
    assert.ok(text.includes(run), 'the fixture Harness run line');
    writeFileSync(file, text.replace(run, '  - run: `fake-runner`; exclude with `--skip "<regex>"`'));
    gate.commit('docs(calc): set exclude span');
    gate.ran();
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.status, 3);
    assert.equal(res.stdout.trim(), 'Gate suites stopped: cannot exclude a Known Failure');
    assert.ok(!listFiles(gate.dir).some((path) => path.endsWith('pwned.txt')), 'no pwned.txt in the repository');
    assert.ok(!existsSync(join(gate.dir, 'pwned.txt')));
    assert.deepEqual(gate.ran(), []);
  } finally {
    gate.cleanup();
  }
});

test('[R170-26] a Known Failure written with a TAP escape excludes the failing test it names', () => {
  const gate = gateRepo({ known: [['legacy \\# parse', 'P06']] });
  try {
    gate.tests('tests/calc/legacy.test.mjs', [{ title: 'legacy # parse', fail: true }]);
    gate.commit('test: add failing legacy test');
    const res = gate.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout);
  } finally {
    gate.cleanup();
  }
});
