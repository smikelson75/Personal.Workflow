import assert from 'node:assert/strict';
import { test } from 'node:test';

const moved = await import('../../../../skills/pull-work/scripts/moved-cases-core.mjs').catch(() => ({}));

const PATH_OLD = 'tests/calc/p01-s01.test.mjs';
const PATH_UNIT = 'tests/calc/unit/p04-s03.test.mjs';
const PATH_UNIT_2 = 'tests/calc/unit/p04-s04.test.mjs';

const section = (...moves) =>
  [
    '## S03 - Move slow tests',
    '',
    '- **Kind:** test-fix',
    '- **Scope:** move',
    '- **Moves:**',
    ...moves.map((line) => `  - ${line}`),
    '- **Done when:** PENDING',
    '',
  ].join('\n');

test('[R220-02] readMoves returns each form of a Moves line in file order', () => {
  const text = section(
    '`tests/calc/a.test.mjs` -> `tests/calc/unit/a.test.mjs`, `tests/calc/unit/b.test.mjs`: moves R1-02, Q-speed; stays none',
    'tests/calc/b.test.mjs: stays R3-01, R3-02 - connection between two commands',
    'tests/calc/c.test.mjs -> tests/calc/unit/c.test.mjs: moves R2-01; stays R2-02, R2-03',
  );
  const got = moved.readMoves(text);
  assert.deepEqual(got, {
    moves: [
      {
        path: 'tests/calc/a.test.mjs',
        to: ['tests/calc/unit/a.test.mjs', 'tests/calc/unit/b.test.mjs'],
        ids: ['R1-02', 'Q-speed'],
        stays: [],
      },
      {
        path: 'tests/calc/c.test.mjs',
        to: ['tests/calc/unit/c.test.mjs'],
        ids: ['R2-01'],
        stays: ['R2-02', 'R2-03'],
      },
    ],
    kept: [{ path: 'tests/calc/b.test.mjs', ids: ['R3-01', 'R3-02'], reason: 'connection between two commands' }],
    bad: [],
  });
});

test('[R220-02] readMoves puts each unusable line into bad', () => {
  const lines = [
    'a.test.mjs -> unit/a.test.mjs: stays R1-01',
    'a.test.mjs: stays R1-01 - ',
    'a.test.mjs: stays - slow',
    'a.test.mjs -> unit/a.test.mjs: moves R1; stays none',
  ];
  const got = moved.readMoves(section(...lines));
  assert.deepEqual(got.moves, []);
  assert.deepEqual(got.kept, []);
  assert.deepEqual(
    got.bad.map((line) => line.trim()),
    lines.map((line) => line.trim()),
  );
});

test('[R220-02] readMoves returns three empty arrays for a section without the field', () => {
  const text = ['## S01 - Totals', '', '- **Kind:** build', '- **Goal:** sum the items', ''].join('\n');
  const got = moved.readMoves(text);
  assert.deepEqual(got, { moves: [], kept: [], bad: [] });
});

test('[R220-03] casesOf returns each case of a .mjs file with its first and last line', () => {
  const text = [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    '',
    "test('[R1-01] one line', () => assert.equal(1, 1));",
    '',
    "test('[R1-02] a template holds lines at column 0', () => {",
    '  const text = `first',
    'second',
    '}',
    'third`;',
    '  assert.ok(text);',
    '});',
    '',
    'test(',
    "  '[R1-03] the title stands on the next line',",
    '  () => {',
    '    assert.ok(true);',
    '  },',
    ');',
    '',
    'function helper(value) {',
    '  assert.ok(value);',
    '}',
    '',
    "test('[R1-04] after the helper', () => {",
    '  helper(true);',
    '});',
    '',
    'const FIXTURE = `',
    "test('[R1-09] x', () => {",
    '`;',
    '',
    "test('[R1-05] the last case', () => {",
    '  assert.ok(FIXTURE);',
    '});',
    '',
  ].join('\n');
  const got = moved.casesOf(text, PATH_OLD);
  assert.deepEqual(got, [
    { id: 'R1-01', line: 4, end: 4 },
    { id: 'R1-02', line: 6, end: 12 },
    { id: 'R1-03', line: 14, end: 19 },
    { id: 'R1-04', line: 25, end: 27 },
    { id: 'R1-05', line: 33, end: 35 },
  ]);
});

test('[R220-03] casesOf ends each case of a .py file before the next one', () => {
  const text = [
    'import unittest',
    '',
    "case('[R1-01] adds', [",
    '    1,',
    '])',
    '',
    "@case('[R1-02] subtracts')",
    'def subtracts():',
    '    assert 1 - 1 == 0',
    '',
    '',
    'run_case(',
    "    '[R1-03] the title stands on the next line',",
    ')',
    '',
    '',
  ].join('\n');
  const got = moved.casesOf(text, 'tests/calc/test_total.py');
  assert.deepEqual(got, [
    { id: 'R1-01', line: 3, end: 5 },
    { id: 'R1-02', line: 7, end: 9 },
    { id: 'R1-03', line: 12, end: 14 },
  ]);
});

// A test file that holds one case per ID.
const fileOf = (...ids) =>
  [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    '',
    ...ids.flatMap((id) => [`test('[${id}] a case', () => {`, '  assert.ok(true);', '});', '']),
  ].join('\n');

const entryOf = ({ to = [PATH_UNIT], ids = ['R1-02'], stays = ['R1-01'] } = {}) => ({ path: PATH_OLD, to, ids, stays });

// The gaps of `entry` when `texts` holds every file that exists.
function gapsOf(entry, texts) {
  const textOf = (path) => texts[path] ?? null;
  return moved.moveGaps(entry, textOf);
}

test('[R220-04] moveGaps names a case that is still in the old file', () => {
  const got = gapsOf(entryOf(), { [PATH_OLD]: fileOf('R1-01', 'R1-02'), [PATH_UNIT]: fileOf('R1-02') });
  assert.deepEqual(got, [`${PATH_OLD} still has a case of R1-02`]);
});

test('[R220-04] moveGaps names a staying case that the old file lost', () => {
  const entry = entryOf({ stays: ['R1-01', 'R1-03'] });
  const got = gapsOf(entry, { [PATH_OLD]: fileOf('R1-03'), [PATH_UNIT]: fileOf('R1-02') });
  assert.deepEqual(got, [`${PATH_OLD} has no case of R1-01`]);
});

test('[R220-04] moveGaps names a moved case that no unit suite has', () => {
  const one = gapsOf(entryOf(), { [PATH_OLD]: fileOf('R1-01'), [PATH_UNIT]: fileOf() });
  assert.deepEqual(one, [`no case of R1-02 in ${PATH_UNIT}`]);
  const two = entryOf({ to: [PATH_UNIT, PATH_UNIT_2] });
  const neither = gapsOf(two, { [PATH_OLD]: fileOf('R1-01'), [PATH_UNIT]: fileOf() });
  assert.deepEqual(neither, [`no case of R1-02 in ${PATH_UNIT}, ${PATH_UNIT_2}`]);
  const second = gapsOf(two, { [PATH_OLD]: fileOf('R1-01'), [PATH_UNIT]: fileOf(), [PATH_UNIT_2]: fileOf('R1-02') });
  assert.deepEqual(second, []);
});

test('[R220-04] moveGaps returns its texts in order', () => {
  const entry = entryOf({ stays: ['R1-01', 'R1-03'] });
  const got = gapsOf(entry, { [PATH_OLD]: fileOf('R1-02', 'R1-03'), [PATH_UNIT]: fileOf() });
  assert.deepEqual(got, [
    `${PATH_OLD} still has a case of R1-02`,
    `${PATH_OLD} has no case of R1-01`,
    `no case of R1-02 in ${PATH_UNIT}`,
  ]);
});

test('[R220-04] moveGaps names an old file with no case left, and nothing when the file is gone', () => {
  const entry = entryOf({ stays: [] });
  const left = gapsOf(entry, { [PATH_OLD]: fileOf(), [PATH_UNIT]: fileOf('R1-02') });
  assert.deepEqual(left, [`${PATH_OLD} has no case left and still exists`]);
  const gone = gapsOf(entry, { [PATH_UNIT]: fileOf('R1-02') });
  assert.deepEqual(gone, []);
});

test('[R220-04] moveGaps accepts a case in both files for an ID under moves and stays', () => {
  const entry = entryOf({ stays: ['R1-01', 'R1-02'] });
  const got = gapsOf(entry, { [PATH_OLD]: fileOf('R1-01', 'R1-02'), [PATH_UNIT]: fileOf('R1-02') });
  assert.deepEqual(got, []);
});

// Line ends for a case opener that are no `\n`: a lone CR, U+2028, and U+2029.
const LONE_ENDS = ['\r', '\u2028', '\u2029'];

test('[R220-29] casesOf ends no case before its own first line when two openers share one line', () => {
  for (const lineEnd of LONE_ENDS) {
    const text = `("[R1-01] a")${lineEnd}("[R1-02] b")`;
    const got = moved.casesOf(text, 't/a.py');
    assert.deepEqual(got, [
      { id: 'R1-01', line: 1, end: 1 },
      { id: 'R1-02', line: 1, end: 1 },
    ]);
  }
});
