// Locked unit suite for the trace cases of P37 S04 and P53 S20 that prove only which result covers an ID, over an
// in-memory repository.
import assert from 'node:assert/strict';
import test from 'node:test';
import { SCRIPT, id, memorySuites, phaseText } from '../support/suite-memory.mjs';

const suiteCore = await import('../../../../skills/pull-work/scripts/suite-command-core.mjs').catch(() => ({}));

// One run of the gate command: { status, stdout, lines }.
function run(suites, ...args) {
  const res = suiteCore.suiteCommand(args, suites.port);
  return { status: res.code, stdout: res.stdout, lines: res.stdout.split(/\r?\n/).filter((line) => line !== '') };
}

// Moved from acceptance/p37-s04.test.mjs.
{
  const R301 = id('R3', '01');
  const R302 = id('R3', '02');
  const OWN_TESTS = [{ title: `[${R301}] sum adds` }, { title: `[${R302}] sum subtracts` }];
  const TRACE = `\`node ${SCRIPT} trace calc P04\` ${R301} ${R302}`;
  const MISSING = `no passing test for: ${R302}`;

  // A repository whose P04 owns R3-01 and R3-02, with `calcTests` in tests/calc/sum.test.mjs.
  function repoWith({ calcTests = OWN_TESTS, trace = TRACE } = {}) {
    const suites = memorySuites({ trace });
    suites.tests('tests/calc/sum.test.mjs', calcTests);
    suites.commit('test(calc): own tests');
    return suites;
  }

  test('[R171-03] trace fails when no passing test holds an owned ID, failed or skipped', () => {
    for (const variant of [{ fail: true }, { skip: true }]) {
      const suites = repoWith({ calcTests: [OWN_TESTS[0], { ...OWN_TESTS[1], ...variant }] });
      run(suites, 'run', 'calc', 'P04');
      suites.ran();
      const res = run(suites, 'trace', 'calc', 'P04');
      assert.equal(res.status, 1, JSON.stringify(variant));
      assert.ok(res.lines.includes(MISSING), `${JSON.stringify(variant)}: ${res.stdout}`);
      assert.deepEqual(suites.ran(), []);
    }
  });

  test('[R171-04] a passing owned ID only in tests/ledger/ does not cover it', () => {
    const suites = repoWith({ calcTests: [OWN_TESTS[0]] });
    suites.tests('tests/ledger/total.test.mjs', [{ title: `[${id('R2', '01')}] ledger total` }, OWN_TESTS[1]]);
    suites.commit('test(ledger): same ID in a sibling');
    const ran = run(suites, 'run', 'calc', 'P04');
    assert.equal(ran.status, 0);
    suites.ran();
    const res = run(suites, 'trace', 'calc', 'P04');
    assert.equal(res.status, 1);
    assert.deepEqual(res.lines, [MISSING]);
    assert.deepEqual(suites.ran(), []);
  });

  test('[R171-05] trace names an unlisted failing test', () => {
    const suites = repoWith();
    suites.tests('tests/unit/parser.test.mjs', [{ title: 'parser reads a row' }, { title: 'old total', fail: true }]);
    suites.commit('test(unit): old total');
    run(suites, 'run', 'calc', 'P04');
    suites.ran();
    const res = run(suites, 'trace', 'calc', 'P04');
    assert.equal(res.status, 1);
    assert.deepEqual(res.lines, ['unlisted failing test: old total']);
    assert.deepEqual(suites.ran(), []);
  });

  test('[R171-08] trace reads the IDs of a phase header written with a trace.mjs command line', () => {
    const legacy = `\`node .github/tools/workflow-core/scripts/trace.mjs --phase-file .workflow/plans/calc/phase-04.md ${R301} ${R302}\``;
    for (const calcTests of [OWN_TESTS, [OWN_TESTS[0]]]) {
      const suites = repoWith({ calcTests, trace: legacy });
      run(suites, 'run', 'calc', 'P04');
      suites.ran();
      const res = run(suites, 'trace', 'calc', 'P04');
      if (calcTests.length === 2) {
        assert.equal(res.status, 0);
        assert.deepEqual(res.lines, ['Traceability: pass - 2 IDs']);
      } else {
        assert.equal(res.status, 1);
        assert.deepEqual(res.lines, [MISSING]);
      }
      assert.deepEqual(suites.ran(), []);
    }
  });
}

// Moved from acceptance/p53-s20.test.mjs.
{
  const TRACE = `\`node ${SCRIPT} trace calc P04\` ${id('R3', '01')} ${id('R3', '02')}`;
  const NODE_LINE = 'node --test "tests/calc/unit/*.test.mjs" "tests/unit/*.test.mjs"';
  const OTHER_LINE = 'node tools/run.mjs tests/calc/unit "tests/unit/*.test.mjs"';
  const FOLDER_ABOVE_LINE = 'node tools/run.mjs tests';
  const LOCKED_UNIT = 'tests/calc/unit/p04-s02.test.mjs';
  const OUTSIDE = 'tests/unit/total.test.mjs';
  const PHASE = '.workflow/plans/calc/phase-04.md';

  const tag = (number) => `[${id('R3', number)}]`;
  const TOTALS = `${tag('02')} totals`;
  const EMPTY_LIST = `${tag('02')} an empty list totals 0`;

  // The text of a test file made of the given lines.
  const testFile = (...lines) => ["import { test } from 'node:test';", ...lines, ''].join('\n');

  // Outside files whose one title is, or is not, spelled out in their text, each with the cases a runner reports.
  const templateTitle = (suites) =>
    suites.tests(
      OUTSIDE,
      [{ title: EMPTY_LIST }],
      testFile(`test(\`${tag('02')} an empty list totals \${0}\`, () => {});`),
    );
  const concatenatedTitle = (suites) =>
    suites.tests(
      OUTSIDE,
      [{ title: EMPTY_LIST }],
      testFile(`test('${tag('02')} an empty list totals ' + 0, () => {});`),
    );
  const loopedTitle = (suites) =>
    suites.tests(
      OUTSIDE,
      [{ title: EMPTY_LIST }, { title: EMPTY_LIST }],
      testFile('for (const value of [1, 2]) {', `  test('${EMPTY_LIST}', () => {});`, '}'),
    );
  const literalTitle = (suites) => suites.tests(OUTSIDE, [{ title: EMPTY_LIST }]);

  // `calc` with P04, Oracle `tests/calc`, no sibling Plan, and owned IDs 01 and 02. The locked unit suite passes ID 01
  // and holds `locked`, the case of ID 02. `outside` writes tests/unit/total.test.mjs. `marked` adds the deferral marker
  // under the suite line. Then runs `run` and `trace`, and gives what they show.
  function observe({ suite, locked, outside, marked = false }) {
    const suites = memorySuites({ products: {}, suite, trace: TRACE });
    suites.remove('tests/calc/sum.test.mjs');
    suites.write('tools/run.mjs', '// runs the test files of its arguments and prints the TAP of Node\n');
    suites.tests(LOCKED_UNIT, [{ title: `${tag('01')} adds two prices` }, locked]);
    outside(suites);
    if (marked) {
      const suiteLine = `  - suite: \`${suite}\``;
      const text = phaseText({ suite, trace: TRACE });
      suites.write(PHASE, text.replace(suiteLine, `${suiteLine}\n    - deferral: off - the line runs whole`));
    }
    suites.commit('test(calc): add P04 tests');
    const ran = run(suites, 'run', 'calc', 'P04');
    const trace = run(suites, 'trace', 'calc', 'P04');
    return {
      runStatus: ran.status,
      passed: ran.lines.filter((line) => line.startsWith('Suite: pass')),
      traceStatus: trace.status,
      traceLines: trace.lines,
    };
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
        outside: (suites) => suites.tests(OUTSIDE, [{ title: `${TOTALS} of an empty list` }]),
      },
      'outside comment': {
        suite: NODE_LINE,
        locked,
        outside: (suites) =>
          suites.tests(
            OUTSIDE,
            [{ title: 'total rounds a row' }],
            testFile(`// ${TOTALS}`, "test('total rounds a row', () => {});"),
          ),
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
}
