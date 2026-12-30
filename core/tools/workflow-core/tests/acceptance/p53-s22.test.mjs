// P53 S22: a result names its file also when the path of the repository holds a `'`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { SCRIPT, gateRepo, id, phaseText } from '../../support/gate-repo.mjs';
import { repoRoot } from '../../support/harness.mjs';

const TRACE = `\`node ${SCRIPT} trace calc P04\` ${id('R3', '01')} ${id('R3', '02')}`;
const SUITE_LINE = 'node --test "tests/calc/unit/*.test.mjs" "tests/unit/*.test.mjs"';
const LOCKED_UNIT = 'tests/calc/unit/p04-s02.test.mjs';
const OUTSIDE = 'tests/unit/total.test.mjs';
const FLAKY = 'tests/calc/h.test.mjs';
const PHASE = '.workflow/plans/calc/phase-04.md';
const QUOTED_FOLDER = "it's";

const tag = (number) => `[${id('R3', number)}]`;
const TOTALS = `${tag('02')} totals`;

// The text of a test file made of the given lines.
const testFile = (...lines) => ["import { test } from 'node:test';", ...lines, ''].join('\n');

// Starts gate-suites.mjs in `dir`, with the environment that `gate.run` gives it.
function runIn(dir, ...args) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  delete env.NODE_OPTIONS;
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], { cwd: dir, encoding: 'utf8', env });
  return { status: res.status, lines: res.stdout.split(/\r?\n/).filter((line) => line !== '') };
}

// `calc` with P04, Oracle `tests/calc`, no sibling Plan, and owned IDs 01 and 02. The locked unit suite passes ID 01
// and holds `locked`, the case of ID 02. `arrange` writes the other files; its second argument is a folder outside the
// repository. `marked` adds the deferral marker under the suite line. The finished repository is copied into a folder
// whose name holds a `'`, and `act` gets a function that starts gate-suites.mjs there.
function inQuotedFolder({ suite = SUITE_LINE, locked, arrange, marked = false }, act) {
  const parent = mkdtempSync(join(tmpdir(), 'wfs22-'));
  try {
    const gate = gateRepo({ products: {}, suite, trace: TRACE });
    const dir = join(parent, QUOTED_FOLDER);
    // The test files of the copy log each run beside the source repository, so it stays until `act` ends.
    try {
      rmSync(join(gate.dir, 'tests/calc/sum.test.mjs'));
      gate.tests(LOCKED_UNIT, [{ title: `${tag('01')} adds two prices` }, locked]);
      arrange(gate, parent);
      if (marked) {
        const suiteLine = `  - suite: \`${suite}\``;
        const text = phaseText({ suite, trace: TRACE });
        gate.write(PHASE, text.replace(suiteLine, `${suiteLine}\n    - deferral: off - the line runs whole`));
      }
      gate.commit('test(calc): add P04 tests');
      cpSync(gate.dir, dir, { recursive: true });
      return act((...args) => runIn(dir, ...args));
    } finally {
      gate.cleanup();
    }
  } finally {
    rmSync(parent, { recursive: true, force: true });
  }
}

// What `run` and then `trace` show.
const observe = (variant) =>
  inQuotedFolder(variant, (start) => {
    const run = start('run', 'calc', 'P04');
    const trace = start('trace', 'calc', 'P04');
    return {
      runStatus: run.status,
      passed: run.lines.filter((line) => line.startsWith('Suite: pass')),
      traceStatus: trace.status,
      traceLines: trace.lines,
    };
  });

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

test('[R213-22] in a folder whose name holds a quote a passing locked case covers its ID beside an outside comment or title', () => {
  const locked = { title: TOTALS };
  const seen = {
    'outside comment': observe({
      locked,
      arrange: (gate) => gate.write(OUTSIDE, testFile(`// ${TOTALS}`, "test('total rounds a row', () => {});")),
    }),
    'same outside title with the deferral marker': observe({
      locked,
      arrange: (gate) => gate.tests(OUTSIDE, [{ title: TOTALS }]),
      marked: true,
    }),
  };

  assert.deepEqual(seen, {
    'outside comment': covered(4),
    'same outside title with the deferral marker': covered(4),
  });
});

test('[R213-23] in a folder whose name holds a quote an outside case does not stand for a skipped locked case', () => {
  const seen = observe({
    locked: { title: TOTALS, skip: true },
    arrange: (gate) => gate.write(OUTSIDE, testFile("test('[R3-' + '02] totals', () => {});")),
  });

  assert.deepEqual(seen, uncovered(4));
});

test('[R202-09] in a folder whose name holds a quote a test with a title built at run time passes by itself', () => {
  const failsOnce = (gate, outside) => {
    const marker = JSON.stringify(join(outside, 'failed-once'));
    gate.write(
      FLAKY,
      testFile(
        "import { existsSync, writeFileSync } from 'node:fs';",
        'test(`flaky ${1}`, () => {',
        `  if (!existsSync(${marker})) {`,
        `    writeFileSync(${marker}, '');`,
        "    throw new Error('failed once');",
        '  }',
        '});',
      ),
    );
  };
  const variant = { suite: `${SUITE_LINE} ${FLAKY}`, locked: { title: TOTALS }, arrange: failsOnce };

  const seen = inQuotedFolder(variant, (start) => {
    const run = start('run', 'calc', 'P04');
    return {
      runStatus: run.status,
      passedByItself: run.lines.filter((line) => line.startsWith('Passed by itself:')),
      breaks: run.lines.filter((line) => line.startsWith('Break:')),
    };
  });

  assert.deepEqual(seen, { runStatus: 0, passedByItself: [`Passed by itself: ${FLAKY} - flaky 1`], breaks: [] });
});
