// Locked unit suite for the cases of P53 S24 that prove only that a passing outside file does not cover a skipped
// locked case, over an in-memory repository.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SCRIPT, id, memorySuites, phaseText } from '../support/suite-memory.mjs';

const suiteCore = await import('../../../../skills/pull-work/scripts/suite-command-core.mjs').catch(() => ({}));

// One run of the gate command: { status, lines }.
function run(suites, ...args) {
  const res = suiteCore.suiteCommand(args, suites.port);
  return { status: res.code, lines: res.stdout.split(/\r?\n/).filter((line) => line !== '') };
}

// Moved from acceptance/p53-s24.test.mjs.
{
  const TRACE = `\`node ${SCRIPT} trace calc P04\` ${id('R3', '01')} ${id('R3', '02')}`;
  const CALC_UNIT = '"tests/calc/unit/*.test.mjs"';
  const UNIT = '"tests/unit/*.test.mjs"';
  const PERMISSIONS = '--permission --allow-fs-read=* --allow-fs-write=* --allow-child-process';
  const LOCKED_UNIT = 'tests/calc/unit/p04-s02.test.mjs';
  const OUTSIDE_MODULE = 'tests/unit/totals.mjs';
  const PHASE = '.workflow/plans/calc/phase-04.md';

  const tag = (number) => `[${id('R3', number)}]`;
  const TOTALS = `${tag('02')} totals`;

  // The text of a module made of the given lines, with `test` of Node imported.
  const testFile = (...lines) => ["import { test } from 'node:test';", ...lines, ''].join('\n');

  // `calc` with P04, Oracle `tests/calc`, no sibling Plan, and owned IDs 01 and 02, without the base test of ID 01.
  function calcRepo(suite) {
    const suites = memorySuites({ products: {}, suite, trace: TRACE });
    suites.remove('tests/calc/sum.test.mjs');
    suites.write('tools/run.mjs', '// the other runner\n');
    return suites;
  }

  // The locked unit suite passes ID 01 and holds the skipped case of ID 02. `files` writes the other files of the
  // variant. `marked` adds the deferral marker under the suite line. Then runs `run` and `trace`, and gives what they
  // show.
  function observe({ suite, files, marked = false }) {
    const suites = calcRepo(suite);
    suites.tests(LOCKED_UNIT, [{ title: `${tag('01')} adds two prices` }, { title: TOTALS, skip: true }]);
    files(suites);
    if (marked) {
      const suiteLine = `  - suite: \`${suite}\``;
      const text = phaseText({ suite, trace: TRACE });
      suites.write(PHASE, text.replace(suiteLine, `${suiteLine}\n    - deferral: off - the line runs whole`));
    }
    suites.commit('test(calc): add P04 tests');
    const full = run(suites, 'run', 'calc', 'P04');
    const trace = run(suites, 'trace', 'calc', 'P04');
    return {
      runStatus: full.status,
      passed: full.lines.filter((line) => line.startsWith('Suite: pass')),
      traceStatus: trace.status,
      traceLines: trace.lines,
    };
  }

  // What a variant shows when its full run passed `tests` tests and the ID 02 is not covered.
  const uncovered = (tests) => ({
    runStatus: 0,
    passed: [`Suite: pass - ${tests} tests`],
    traceStatus: 1,
    traceLines: [`no passing test for: ${id('R3', '02')}`],
  });

  // Every variant of `variants`, observed, under its name.
  const observeAll = (variants) =>
    Object.fromEntries(Object.entries(variants).map(([name, variant]) => [name, observe(variant)]));

  // Every name of `variants` with the same expected result.
  const each = (variants, expected) => Object.fromEntries(Object.keys(variants).map((name) => [name, expected]));

  // Outside files whose case of ID 02 passes.
  const literalModule = (suites) => suites.tests(OUTSIDE_MODULE, [{ title: TOTALS }]);
  const builtModule = (suites) =>
    suites.tests(OUTSIDE_MODULE, [{ title: TOTALS }], testFile("test('[R3-' + '02] totals', () => {});"));

  // The full run counts the two locked cases, the parser case, and the case of the outside file.
  test('[R213-24] on a Node line a passing case of an outside .mjs file does not cover a skipped locked case', () => {
    const globLine = `node --test ${CALC_UNIT} "tests/unit/*.mjs"`;
    const namedLine = `node --test ${CALC_UNIT} ${OUTSIDE_MODULE} ${UNIT}`;
    const variants = {
      'named by its path': { suite: namedLine, files: literalModule },
      'matched by a glob': { suite: globLine, files: literalModule },
      'behind a first step': { suite: `node -v && ${globLine}`, files: literalModule },
      'deferral marker': { suite: globLine, files: literalModule, marked: true },
      'ID built at run time': { suite: globLine, files: builtModule },
      'ID built at run time, marked': { suite: globLine, files: builtModule, marked: true },
      'line without paths': {
        suite: 'node --test',
        files: (suites) => suites.tests('tests/unit/totals-test.mjs', [{ title: TOTALS }]),
      },
    };
    const seen = observeAll(variants);

    assert.deepEqual(seen, each(variants, uncovered(4)));
  });

  test('[R213-26] a passing case of an outside .mjs file does not cover a skipped locked case with another runner', () => {
    const namedLine = `node tools/run.mjs tests/calc/unit ${OUTSIDE_MODULE} ${UNIT}`;
    const globLine = 'node tools/run.mjs tests/calc/unit "tests/unit/*.mjs"';
    const permissionLine = `node ${PERMISSIONS} --test ${CALC_UNIT} ${OUTSIDE_MODULE} ${UNIT}`;
    const variants = {
      'named by its path': { suite: namedLine, files: literalModule },
      'matched by a glob': { suite: globLine, files: literalModule },
      'deferral marker': { suite: globLine, files: literalModule, marked: true },
      'folder above the Oracle': { suite: 'node tools/run.mjs tests', files: literalModule },
      'Node line with permissions': { suite: permissionLine, files: literalModule },
    };
    const seen = observeAll(variants);

    assert.deepEqual(seen, each(variants, uncovered(4)));
  });
}
