// P53 S06: Traceability counts only the cases inside the Oracle of the active Product.
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { SCRIPT, gateRepo, id, phaseText } from '../../support/gate-repo.mjs';

const SUITE = 'node --test "tests/calc/*.test.mjs" "tests/calc/unit/*.test.mjs" "tests/unit/*.test.mjs"';
const TRACE = `\`node ${SCRIPT} trace calc P04\` ${id('R3', '01')} ${id('R3', '02')}`;
const ACCEPTANCE = 'tests/calc/p04-s02.test.mjs';
const LOCKED_UNIT = 'tests/calc/unit/p04-s02.test.mjs';
const UNLOCKED_UNIT = 'tests/unit/total.test.mjs';
const PHASE = '.workflow/plans/calc/phase-04.md';

const tag = (number) => `[${id('R3', number)}]`;
const EMPTY_LIST = `${tag('02')} an empty list totals 0`;

// A test file with one passing case whose title is the template literal with the source text `source`.
const templateFile = (source) => ["import { test } from 'node:test';", `test(\`${source}\`, () => {});`, ''].join('\n');

// `calc` with P04, Oracle `tests/calc`, and owned IDs 01 and 02. `fill` writes the test files of the case. `marked` adds
// the deferral marker under the suite line. Then runs `run` and `trace`.
function runAndTrace(fill, { marked = false } = {}) {
  const gate = gateRepo({ products: {}, suite: SUITE, trace: TRACE });
  try {
    rmSync(join(gate.dir, 'tests/calc/sum.test.mjs'));
    fill(gate);
    if (marked) {
      const text = phaseText({ suite: SUITE, trace: TRACE });
      const suiteLine = `  - suite: \`${SUITE}\``;
      gate.write(PHASE, text.replace(suiteLine, `${suiteLine}\n    - deferral: off - the line runs whole`));
    }
    gate.commit('test(calc): add P04 tests');
    const run = gate.run('run', 'calc', 'P04');
    const trace = gate.run('trace', 'calc', 'P04');
    return { run, trace };
  } finally {
    gate.cleanup();
  }
}

test('[R213-01] IDs proven by an acceptance case and a locked unit case pass Traceability', () => {
  const { run, trace } = runAndTrace((gate) => {
    gate.tests(ACCEPTANCE, [{ title: `${tag('01')} prints the total` }]);
    gate.tests(LOCKED_UNIT, [{ title: EMPTY_LIST }]);
  });

  assert.equal(run.status, 0, run.stdout + run.stderr);
  assert.deepEqual(trace.lines, ['Traceability: pass - 2 IDs']);
  assert.equal(trace.status, 0);
});

test('[R213-02] an ID whose only passing case is outside the Oracle fails Traceability', () => {
  // The locked unit suite holds an unrelated case unless a variant says otherwise.
  const base = (gate, locked = { title: `${tag('01')} adds two prices` }) => {
    gate.tests(ACCEPTANCE, [{ title: `${tag('01')} prints the total` }]);
    gate.tests(LOCKED_UNIT, [locked]);
  };
  const literal = (gate) => {
    base(gate);
    gate.tests(UNLOCKED_UNIT, [{ title: EMPTY_LIST }]);
  };
  const variants = {
    'literal title': runAndTrace(literal),
    'template title': runAndTrace((gate) => {
      base(gate);
      gate.write(UNLOCKED_UNIT, templateFile(`${tag('02')} an empty list totals \${0}`));
    }),
    'skipped in the locked suite': runAndTrace((gate) => {
      base(gate, { title: EMPTY_LIST, skip: true });
      gate.tests(UNLOCKED_UNIT, [{ title: EMPTY_LIST }]);
    }),
    'deferral marker, line runs whole': runAndTrace(literal, { marked: true }),
  };

  const seen = Object.fromEntries(
    Object.entries(variants).map(([name, { run, trace }]) => [
      name,
      { runStatus: run.status, traceStatus: trace.status, traceLines: trace.lines },
    ]),
  );
  const expected = { runStatus: 0, traceStatus: 1, traceLines: [`no passing test for: ${id('R3', '02')}`] };

  assert.deepEqual(seen, Object.fromEntries(Object.keys(variants).map((name) => [name, expected])));
});

test('[R213-03] a title shared with an unlocked suite and a template title in the Oracle both count', () => {
  const { run, trace } = runAndTrace((gate) => {
    gate.write(ACCEPTANCE, templateFile(`${tag('01')} prints the total \${6 * 7}`));
    gate.tests(LOCKED_UNIT, [{ title: EMPTY_LIST }]);
    gate.tests(UNLOCKED_UNIT, [{ title: EMPTY_LIST }]);
  });

  // One case in each of the two Oracle files, the unlocked suite, and tests/unit/parser.test.mjs.
  assert.equal(run.lines[1], 'Suite: pass - 4 tests', run.stdout + run.stderr);
  assert.equal(run.status, 0);
  assert.deepEqual(trace.lines, ['Traceability: pass - 2 IDs']);
  assert.equal(trace.status, 0);
});
