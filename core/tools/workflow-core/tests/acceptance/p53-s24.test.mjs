// P53 S24: a result is credited to the file that the runner started, and a failing test is searched in that file.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SCRIPT, gateRepo, id, phaseText } from '../../support/gate-repo.mjs';

const TRACE = `\`node ${SCRIPT} trace calc P04\` ${id('R3', '01')} ${id('R3', '02')}`;
const CALC_UNIT = '"tests/calc/unit/*.test.mjs"';
const UNIT = '"tests/unit/*.test.mjs"';
const NODE_LINE = `node --test ${CALC_UNIT} ${UNIT}`;
const PERMISSIONS = '--permission --allow-fs-read=* --allow-fs-write=* --allow-child-process';
const BREAK_LINE = 'node --test "tests/calc/*.test.mjs" "tests/unit/*.test.mjs"';
const LOCKED_UNIT = 'tests/calc/unit/p04-s02.test.mjs';
const LOCKED_HELPED = 'tests/calc/h.test.mjs';
const OUTSIDE = 'tests/unit/total.test.mjs';
const OUTSIDE_MODULE = 'tests/unit/totals.mjs';
const HELPER = 'tests/support/cases.mjs';
const PHASE = '.workflow/plans/calc/phase-04.md';
const PLAN = '.workflow/plans/calc/plan.md';

const tag = (number) => `[${id('R3', number)}]`;
const TOTALS = `${tag('02')} totals`;

// The other runner: expands the folders and `*` globs of its arguments, runs those `.mjs` files, and prints the TAP of
// Node.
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
  "const files = process.argv.slice(2).flatMap(expand).filter((file) => file.endsWith('.mjs'));",
  "const result = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { stdio: 'inherit' });",
  'process.exitCode = result.status ?? 1;',
  '',
].join('\n');

// The text of a module made of the given lines, with `test` of Node imported.
const testFile = (...lines) => ["import { test } from 'node:test';", ...lines, ''].join('\n');

// The helper registers the test its caller names.
const writeHelper = (gate) =>
  gate.write(
    HELPER,
    testFile(
      'export const check = (title, { fail = false } = {}) =>',
      "  test(title, () => { if (fail) throw new Error('broken'); });",
    ),
  );

// A test file at `path` that registers one case through the helper; `from` is the helper as that file imports it.
const writeHelped = (gate, path, from, call) => {
  writeHelper(gate);
  gate.write(path, [`import { check } from '${from}';`, `${call};`, ''].join('\n'));
};

// `calc` with P04, Oracle `tests/calc`, no sibling Plan, and owned IDs 01 and 02, without the base test of ID 01.
function calcRepo(suite) {
  const gate = gateRepo({ products: {}, suite, trace: TRACE });
  rmSync(join(gate.dir, 'tests/calc/sum.test.mjs'));
  gate.write('tools/run.mjs', RUNNER);
  return gate;
}

// The locked unit suite passes ID 01 and holds `locked`, the case of ID 02 (skipped when not given). `files` writes the
// other files of the variant. `marked` adds the deferral marker under the suite line. Then runs `run` and `trace`, and
// gives what they show.
function observe({ suite, locked = [{ title: TOTALS, skip: true }], files, marked = false }) {
  const gate = calcRepo(suite);
  try {
    gate.tests(LOCKED_UNIT, [{ title: `${tag('01')} adds two prices` }, ...locked]);
    files(gate);
    if (marked) {
      const suiteLine = `  - suite: \`${suite}\``;
      const text = phaseText({ suite, trace: TRACE });
      gate.write(PHASE, text.replace(suiteLine, `${suiteLine}\n    - deferral: off - the line runs whole`));
    }
    gate.commit('test(calc): add P04 tests');
    const run = gate.run('run', 'calc', 'P04');
    const trace = gate.run('trace', 'calc', 'P04');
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

// Every name of `variants` with the same expected result.
const each = (variants, expected) => Object.fromEntries(Object.keys(variants).map((name) => [name, expected]));

// Outside files whose case of ID 02 passes.
const literalModule = (gate) => gate.tests(OUTSIDE_MODULE, [{ title: TOTALS }]);
const builtModule = (gate) => gate.write(OUTSIDE_MODULE, testFile("test('[R3-' + '02] totals', () => {});"));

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
      files: (gate) => gate.tests('tests/unit/totals-test.mjs', [{ title: TOTALS }]),
    },
  };
  const seen = observeAll(variants);

  assert.deepEqual(seen, each(variants, uncovered(4)));
});

test('[R213-25] an outside test file that registers the case through a helper does not cover a skipped locked case', () => {
  const seen = observe({
    suite: NODE_LINE,
    files: (gate) => writeHelped(gate, OUTSIDE, '../support/cases.mjs', "check('[R3-' + '02] totals')"),
  });

  assert.deepEqual(seen, uncovered(4));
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

// The outside test file only names the ID 02 title in a comment.
test('[R213-27] an outside comment does not stop a locked case in a .mjs file or behind a helper from covering', () => {
  const comment = (gate) => gate.write(OUTSIDE, testFile(`// ${TOTALS}`, "test('total rounds a row', () => {});"));
  const variants = {
    'locked case in a .mjs file': {
      suite: `node --test "tests/calc/unit/*.mjs" ${UNIT}`,
      locked: [],
      files: (gate) => {
        gate.tests('tests/calc/unit/totals.mjs', [{ title: TOTALS }]);
        comment(gate);
      },
    },
    'locked case through the helper': {
      suite: NODE_LINE,
      files: (gate) => {
        writeHelper(gate);
        gate.write(
          LOCKED_UNIT,
          testFile(
            "import { check } from '../../support/cases.mjs';",
            `test('${tag('01')} adds two prices', () => {});`,
            `check('${TOTALS}');`,
          ),
        );
        comment(gate);
      },
    },
  };
  const seen = observeAll(variants);

  assert.deepEqual(seen, each(variants, covered(4)));
});

// Writes the locked file whose case of `title` the helper registers, failing or passing.
const writeLockedHelped = (gate, title, fail) =>
  writeHelped(gate, LOCKED_HELPED, '../support/cases.mjs', `check('${title}', { fail: ${fail} })`);

// Runs `run` on the line `suite` with a locked case `shared check` that the helper registers and that always fails.
function runFailing(suite) {
  const gate = calcRepo(suite);
  try {
    writeLockedHelped(gate, 'shared check', true);
    gate.commit('test(calc): add a helped case');
    return gate.run('run', 'calc', 'P04');
  } finally {
    gate.cleanup();
  }
}

test('[R202-10] a test that a helper registers and that fails again by itself is a break', () => {
  const node = runFailing(BREAK_LINE);
  const other = runFailing(`node tools/run.mjs ${LOCKED_HELPED}`);
  const starting = (res, start) => res.lines.filter((line) => line.startsWith(start));
  const seen = {
    'Node line': { status: node.status, passed: starting(node, 'Suite: pass'), breaks: starting(node, 'Break:') },
    'other runner': {
      status: other.status,
      passed: starting(other, 'Suite: pass'),
      broken: starting(other, 'Break:').length > 0,
    },
  };

  assert.deepEqual(seen, {
    'Node line': { status: 1, passed: [], breaks: [`Break: ${LOCKED_HELPED} - shared check`] },
    'other runner': { status: 1, passed: [], broken: true },
  });
});

const LATE_CARD = 'S14';

// The plan file of `calc` with its slices table. `rows` is [[card, status]].
const slicedPlan = (rows) =>
  [
    '# plan',
    '',
    '- Lane: standard',
    '- Next: gate P04',
    '- Oracle: `tests/calc`',
    '',
    '## Phases',
    '',
    '| # | Phase | Status | Covers | Detail |',
    '|---|-------|--------|--------|--------|',
    '| P04 | work | gating | R3 | |',
    '',
    '## P04 slices',
    '',
    '| ID | Title | Status |',
    '|----|-------|--------|',
    ...rows.map(([card, status]) => `| ${card} | work | ${status} |`),
    '',
  ].join('\n');

const FIRST_CARD = [
  '## S01 - Add the shared case',
  '',
  '- **Kind:** build',
  '- **Goal:** the shared case passes',
  '- **Depends on:** none',
  `- **Acceptance tests:** \`${LOCKED_HELPED}\``,
  '- **Files:** none',
  '',
].join('\n');

const fixtureCard = (preFix) =>
  [
    `## ${LATE_CARD} - Repair fixtures for S01`,
    '',
    '- **Kind:** test-fix',
    '- **Scope:** fixture',
    '- **Late Fix:** round 1',
    `- **Pre-fix:** ${preFix}`,
    '- **Goal:** the shared fixture is complete',
    '- **Depends on:** none',
    `- **Restores:** ${id('R3', '02')}`,
    `- **Acceptance tests:** \`${LOCKED_HELPED}\``,
    '- **Files:** none',
    '',
  ].join('\n');

test('[R201-12] rerun runs a broken test that a helper registers in the file that the runner started', () => {
  const gate = calcRepo(BREAK_LINE);
  try {
    const title = `${tag('02')} shared`;
    const savePlan = (cards, rows) => {
      gate.write(PHASE, `${phaseText({ suite: BREAK_LINE, trace: TRACE })}\n${cards.join('\n')}`);
      gate.write(PLAN, slicedPlan(rows));
    };
    writeLockedHelped(gate, title, true);
    gate.write('suite.workflow.json', '{"shared": []}\n');
    savePlan([FIRST_CARD], [['S01', 'completed']]);
    gate.commit('test(calc): add a helped case');
    const run = gate.run('run', 'calc', 'P04');

    const preFix = gate.git('rev-parse', 'HEAD');
    savePlan(
      [FIRST_CARD, fixtureCard(preFix)],
      [
        ['S01', 'completed'],
        [LATE_CARD, 'completed'],
      ],
    );
    writeLockedHelped(gate, title, false);
    gate.commit(`test(calc): repair P04 fixtures\n\nLate-Fix: P04 ${LATE_CARD}`);
    const rerun = gate.run('rerun', 'calc', 'P04');

    const seen = {
      runStatus: run.status,
      runSuite: run.lines.filter((line) => line.startsWith('Suite:')),
      rerunStatus: rerun.status,
      rerunLines: rerun.lines.filter((line) => line.startsWith('Late Fix rerun:')),
      openBreaks: rerun.lines.filter((line) => line.startsWith('Break:')),
    };
    assert.deepEqual(seen, {
      runStatus: 1,
      runSuite: ['Suite: fail - 1 failing'],
      rerunStatus: 0,
      rerunLines: ['Late Fix rerun: pass - 1 tests'],
      openBreaks: [],
    });
  } finally {
    gate.cleanup();
  }
});
