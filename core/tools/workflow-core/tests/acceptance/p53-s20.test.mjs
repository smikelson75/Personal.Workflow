// P53 S20: a passing result covers an owned ID only when the file that ran it is in the Oracle of the active Product.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { SCRIPT, gateRepo, id, phaseText } from '../../support/gate-repo.mjs';
import { repoRoot } from '../../support/harness.mjs';

const TRACE = `\`node ${SCRIPT} trace calc P04\` ${id('R3', '01')} ${id('R3', '02')}`;
const NODE_LINE = 'node --test "tests/calc/unit/*.test.mjs" "tests/unit/*.test.mjs"';
const OTHER_LINE = 'node tools/run.mjs tests/calc/unit "tests/unit/*.test.mjs"';
const FOLDER_ABOVE_LINE = 'node tools/run.mjs tests';
const LOCKED_UNIT = 'tests/calc/unit/p04-s02.test.mjs';
const OUTSIDE = 'tests/unit/total.test.mjs';
const PHASE = '.workflow/plans/calc/phase-04.md';
const PRELOAD = 'tools/acme-no-glob.mjs';

const tag = (number) => `[${id('R3', number)}]`;
const TOTALS = `${tag('02')} totals`;
const EMPTY_LIST = `${tag('02')} an empty list totals 0`;

// The other runner: expands the folders and `*` globs of its arguments, runs those test files, and prints the TAP of Node.
const RUNNER = [
  "import { spawnSync } from 'node:child_process';",
  "import { readdirSync, statSync } from 'node:fs';",
  "const names = (folder) => readdirSync(folder).sort().map((name) => `${folder.replace(/\\/+$/, '')}/${name}`);",
  'const walk = (path) => (statSync(path).isDirectory() ? names(path).flatMap(walk) : [path]);',
  'const expand = (arg) => {',
  "  if (!arg.includes('*')) return walk(arg);",
  "  const [start, end] = arg.split('*');",
  "  return names(start.replace(/\\/+$/, '')).filter((path) => path.startsWith(start) && path.endsWith(end));",
  '};',
  "const files = process.argv.slice(2).flatMap(expand).filter((file) => file.endsWith('.test.mjs'));",
  "const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { stdio: 'inherit' });",
  'process.exitCode = result.status ?? 1;',
  '',
].join('\n');

// Takes `fs.globSync` away from the process that loads it, as on a Node release without it.
const NO_GLOB = [
  "import fs from 'node:fs';",
  "import { syncBuiltinESMExports } from 'node:module';",
  'fs.globSync = undefined;',
  'syncBuiltinESMExports();',
  '',
].join('\n');

// The text of a test file made of the given lines.
const testFile = (...lines) => ["import { test } from 'node:test';", ...lines, ''].join('\n');

// Outside files whose one title is, or is not, spelled out in their text.
const templateTitle = (gate) =>
  gate.write(OUTSIDE, testFile(`test(\`${tag('02')} an empty list totals \${0}\`, () => {});`));
const concatenatedTitle = (gate) =>
  gate.write(OUTSIDE, testFile(`test('${tag('02')} an empty list totals ' + 0, () => {});`));
const loopedTitle = (gate) =>
  gate.write(OUTSIDE, testFile('for (const value of [1, 2]) {', `  test('${EMPTY_LIST}', () => {});`, '}'));
const literalTitle = (gate) => gate.tests(OUTSIDE, [{ title: EMPTY_LIST }]);

// Starts gate-suites.mjs behind the preload, with the environment that `gate.run` gives it.
function runWithoutGlob(gate, ...args) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_OPTIONS;
  const preload = pathToFileURL(join(gate.dir, PRELOAD)).href;
  const res = spawnSync(process.execPath, ['--import', preload, join(repoRoot, SCRIPT), ...args], {
    cwd: gate.dir,
    encoding: 'utf8',
    env,
  });
  return {
    status: res.status,
    stdout: res.stdout,
    stderr: res.stderr,
    lines: res.stdout.split(/\r?\n/).filter((line) => line !== ''),
  };
}

// `calc` with P04, Oracle `tests/calc`, no sibling Plan, and owned IDs 01 and 02. The locked unit suite passes ID 01
// and holds `locked`, the case of ID 02. `outside` writes tests/unit/total.test.mjs. `marked` adds the deferral marker
// under the suite line, and `noGlob` starts both commands without `fs.globSync`. Then runs `run` and `trace`, and
// gives what they show.
function observe({ suite, locked, outside, marked = false, noGlob = false }) {
  const gate = gateRepo({ products: {}, suite, trace: TRACE });
  try {
    rmSync(join(gate.dir, 'tests/calc/sum.test.mjs'));
    gate.write('tools/run.mjs', RUNNER);
    gate.write(PRELOAD, NO_GLOB);
    gate.tests(LOCKED_UNIT, [{ title: `${tag('01')} adds two prices` }, locked]);
    outside(gate);
    if (marked) {
      const suiteLine = `  - suite: \`${suite}\``;
      const text = phaseText({ suite, trace: TRACE });
      gate.write(PHASE, text.replace(suiteLine, `${suiteLine}\n    - deferral: off - the line runs whole`));
    }
    gate.commit('test(calc): add P04 tests');
    const start = noGlob ? (...args) => runWithoutGlob(gate, ...args) : gate.run;
    const run = start('run', 'calc', 'P04');
    const trace = start('trace', 'calc', 'P04');
    return {
      runStatus: run.status,
      passed: run.lines.filter((line) => line.startsWith('Suite: pass')),
      traceStatus: trace.status,
      traceLines: trace.lines,
    };
  } finally {
    gate.cleanup();
  }
}

// What a variant shows when its full run passed `tests` tests and the ID 02 is covered, or is not.
const covered = (tests) => ({
  runStatus: 0,
  passed: [`Suite: pass - ${tests} tests`],
  traceStatus: 0,
  traceLines: ['Traceability: pass - 2 IDs'],
});
const uncovered = (tests) => ({
  runStatus: 0,
  passed: [`Suite: pass - ${tests} tests`],
  traceStatus: 1,
  traceLines: [`no passing test for: ${id('R3', '02')}`],
});

// Every variant of `variants`, observed, under its name.
const observeAll = (variants) =>
  Object.fromEntries(Object.entries(variants).map(([name, variant]) => [name, observe(variant)]));

const skipped = { title: EMPTY_LIST, skip: true };

// The full run counts the two locked cases, the parser case, and each case of the outside file.
test('[R213-16] a longer outside title or a comment does not stop a passing locked case from covering its ID', () => {
  const locked = { title: TOTALS };
  const seen = observeAll({
    'longer outside title': {
      suite: NODE_LINE,
      locked,
      outside: (gate) => gate.tests(OUTSIDE, [{ title: `${TOTALS} of an empty list` }]),
    },
    'outside comment': {
      suite: NODE_LINE,
      locked,
      outside: (gate) => gate.write(OUTSIDE, testFile(`// ${TOTALS}`, "test('total rounds a row', () => {});")),
    },
  });

  assert.deepEqual(seen, { 'longer outside title': covered(4), 'outside comment': covered(4) });
});

test('[R213-17] an outside title built at run time does not stand for a skipped locked case on a Node line', () => {
  const seen = observeAll({
    template: { suite: NODE_LINE, locked: skipped, outside: templateTitle },
    concatenation: { suite: NODE_LINE, locked: skipped, outside: concatenatedTitle },
    loop: { suite: NODE_LINE, locked: skipped, outside: loopedTitle },
    'template behind a first step': { suite: `node -v && ${NODE_LINE}`, locked: skipped, outside: templateTitle },
  });

  assert.deepEqual(seen, {
    template: uncovered(4),
    concatenation: uncovered(4),
    loop: uncovered(5),
    'template behind a first step': uncovered(4),
  });
});

test('[R213-18] on a marked Node line an outside case does not stand for a skipped locked case', () => {
  const seen = observe({ suite: NODE_LINE, locked: skipped, outside: literalTitle, marked: true });

  assert.deepEqual(seen, uncovered(4));
});

test('[R213-19] an outside case does not stand for a skipped locked case with another runner', () => {
  const seen = observeAll({
    template: { suite: OTHER_LINE, locked: skipped, outside: templateTitle },
    loop: { suite: OTHER_LINE, locked: skipped, outside: loopedTitle },
    'deferral marker': { suite: OTHER_LINE, locked: skipped, outside: literalTitle, marked: true },
    'folder above the Oracle': { suite: FOLDER_ABOVE_LINE, locked: skipped, outside: literalTitle },
  });

  assert.deepEqual(seen, {
    template: uncovered(4),
    loop: uncovered(5),
    'deferral marker': uncovered(4),
    'folder above the Oracle': uncovered(4),
  });
});

test('[R213-20] with another runner a longer outside title does not stop a passing locked case', () => {
  const seen = observe({
    suite: OTHER_LINE,
    locked: { title: TOTALS },
    outside: (gate) => gate.tests(OUTSIDE, [{ title: `${TOTALS} of an empty list` }]),
  });

  assert.deepEqual(seen, covered(4));
});

test('[R213-21] without fs.globSync an outside case does not stand for a skipped locked case', () => {
  const variant = (suite) => ({ suite, locked: skipped, outside: literalTitle, noGlob: true });
  const seen = observeAll({ 'Node line': variant(NODE_LINE), 'other runner': variant(OTHER_LINE) });

  assert.deepEqual(seen, { 'Node line': uncovered(4), 'other runner': uncovered(4) });
});
