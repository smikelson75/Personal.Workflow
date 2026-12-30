// P53 S10: a suite path above the Oracle of the active Product does not let a case outside it cover an ID.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SCRIPT, gateRepo, id } from '../../support/gate-repo.mjs';

const TRACE = `\`node ${SCRIPT} trace calc P04\` ${id('R3', '01')} ${id('R3', '02')}`;
const EMPTY_LIST = `[${id('R3', '02')}] an empty list totals 0`;
const PACKAGE = `${JSON.stringify({ name: 'acme-app', private: true, scripts: { suite: 'node tools/acme-walk.mjs' } })}\n`;

// The runner behind the `suite` script: walks the given folders, runs every test file in them, and prints TAP.
const RUNNER = [
  "import { spawnSync } from 'node:child_process';",
  "import { readdirSync, statSync } from 'node:fs';",
  'const walk = (path) =>',
  '  statSync(path).isDirectory()',
  "    ? readdirSync(path).sort().flatMap((name) => walk(`${path.replace(/\\/+$/, '')}/${name}`))",
  '    : [path];',
  "const files = process.argv.slice(2).flatMap(walk).filter((file) => file.endsWith('.test.mjs'));",
  "const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { stdio: 'inherit' });",
  'process.exitCode = result.status ?? 1;',
  '',
].join('\n');

// `calc` with P04, Oracle `tests/calc` holding the passing case of ID 01, owned IDs 01 and 02, and the suite line
// `npm run suite -- <folder>`. `fill` writes the test files of the case. Then runs `run` and `trace`.
function runAndTrace({ folder, products, fill }) {
  const suite = `npm run suite -- ${folder}`;
  const gate = gateRepo({ products, suite, trace: TRACE });
  try {
    gate.write('package.json', PACKAGE);
    gate.write('tools/acme-walk.mjs', RUNNER);
    fill(gate);
    gate.commit('test(calc): add P04 tests');
    const run = gate.run('run', 'calc', 'P04');
    const ran = gate.ran();
    const trace = gate.run('trace', 'calc', 'P04');
    return { run, ran, trace };
  } finally {
    gate.cleanup();
  }
}

// What a variant shows: the full run passed and ran every file, then what `trace` printed.
const seen = ({ run, ran, trace }) => ({
  runStatus: run.status,
  passed: run.lines.filter((line) => line.startsWith('Suite: pass')),
  ran,
  traceStatus: trace.status,
  traceLines: trace.lines,
});

const uncovered = { traceStatus: 1, traceLines: [`no passing test for: ${id('R3', '02')}`] };

test('[R213-13] a suite folder above the Oracle does not let an unlocked case cover an ID', () => {
  const unlockedOnly = (folder) =>
    runAndTrace({
      folder,
      products: {},
      fill: (gate) => gate.tests('tests/unit/total.test.mjs', [{ title: EMPTY_LIST }]),
    });
  const variants = { tests: unlockedOnly('tests'), './tests/': unlockedOnly('./tests/') };

  const expected = {
    runStatus: 0,
    passed: ['Suite: pass - 3 tests'],
    ran: ['tests/calc/sum.test.mjs', 'tests/unit/parser.test.mjs', 'tests/unit/total.test.mjs'],
    ...uncovered,
  };
  assert.deepEqual(Object.fromEntries(Object.entries(variants).map(([name, result]) => [name, seen(result)])), {
    tests: expected,
    './tests/': expected,
  });
});

test('[R171-15] a suite folder above the Oracle does not let a sibling case cover an ID', () => {
  const result = runAndTrace({
    folder: 'tests',
    fill: (gate) => gate.tests('tests/ledger/total.test.mjs', [{ title: EMPTY_LIST }]),
  });

  assert.deepEqual(seen(result), {
    runStatus: 0,
    passed: ['Suite: pass - 3 tests'],
    ran: ['tests/calc/sum.test.mjs', 'tests/ledger/total.test.mjs', 'tests/unit/parser.test.mjs'],
    ...uncovered,
  });
});
