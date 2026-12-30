import assert from 'node:assert/strict';
import { test } from 'node:test';
import { casesOf, moveGaps, readMoves } from '../../core/skills/pull-work/scripts/moved-cases-core.mjs';

const section = (...rows) => ['- **Moves:**', ...rows, '- **Done when:** x'].join('\r\n');

test('readMoves reads both forms and drops backticks around paths', () => {
  const got = readMoves(
    section('  - `t/a` -> `t/u`, t/v: moves R1-02, Q-x; stays R1-01', '  - `t/b`: stays R2-01 - two - parts'),
  );
  assert.deepEqual(got, {
    moves: [{ path: 't/a', to: ['t/u', 't/v'], ids: ['R1-02', 'Q-x'], stays: ['R1-01'] }],
    kept: [{ path: 't/b', ids: ['R2-01'], reason: 'two - parts' }],
    bad: [],
  });
});

test('readMoves rejects a bad ID, an empty unit suite, and an arrow before stays', () => {
  const rows = [
    't/a -> t/u,: moves R1-02; stays none',
    't/a -> t/u: moves R1-02; stays R1',
    't/a -> t/u: moves none; stays none',
    't/a -> t/u: stays R1-01 - slow',
    't/a: stays none - slow',
  ];
  assert.deepEqual(readMoves(section(...rows.map((row) => `  - ${row}`))), { moves: [], kept: [], bad: rows });
});

test('readMoves stops at the first line that is no sub-bullet', () => {
  const text = ['- **Moves:**', '- **Files:**', '  - t/a: stays R1-01 - slow'].join('\n');
  assert.deepEqual(readMoves(text), { moves: [], kept: [], bad: [] });
});

test('casesOf reads CRLF text, the first call of a line, and no commented case', () => {
  const text = [
    "// test('[R1-09] off', () => {});",
    "test('[R1-01] a', () => {}); run(",
    ');',
    "await t.test('[Q-b] b', () => {",
    '});',
  ].join('\r\n');
  assert.deepEqual(casesOf(text, 't/a.cjs'), [
    { id: 'R1-01', line: 2, end: 2 },
    { id: 'Q-b', line: 4, end: 5 },
  ]);
});

test('casesOf finds no case in a text without one', () => {
  assert.deepEqual(casesOf('', 't/a.js'), []);
  assert.deepEqual(casesOf('x = 1\n', 't/a.py'), []);
});

test('moveGaps names every lack of a file that is gone without its unit suite', () => {
  const entry = { path: 't/a', to: ['t/u'], ids: ['R1-02'], stays: ['R1-01'] };
  assert.deepEqual(
    moveGaps(entry, () => null),
    ['t/a has no case of R1-01', 'no case of R1-02 in t/u'],
  );
});

const subBullets = (...rows) => section(...rows.map((row) => `  - ${row}`));
const nothing = { moves: [], kept: [], bad: [] };

test('readMoves reads a Moves line only as a whole, with whole IDs', () => {
  const rows = [
    'x\rt/a -> t/u: moves R1-02; stays none',
    't/a -> t/u: moves R1-02; stays none\rx',
    'x\rt/a: stays R1-01 - slow',
    't/a: stays R1-01 - slow\rx',
    't/a: stays xR1-01 - slow',
    't/a: stays R1-01x - slow',
  ];
  assert.deepEqual(readMoves(subBullets(...rows)), { ...nothing, bad: rows });
  assert.deepEqual(readMoves(subBullets('t/a: stays R147-01 - slow')).bad, []);
});

test('readMoves trims a reason and the end of a line', () => {
  assert.equal(readMoves(subBullets('t/a: stays R1-01 -  slow')).kept[0].reason, 'slow');
  assert.deepEqual(readMoves(subBullets('t/a -> t/u: moves R1-02; stays none ')).moves[0].stays, []);
});

test('readMoves starts only at a line that is the field and nothing else', () => {
  const rows = ['see - **Moves:**', '- **Moves:** below', '- **Moves:** ', '  - t/a: stays R1-01 - slow'];
  assert.equal(readMoves(rows.join('\n')).kept.length, 1);
  assert.deepEqual(readMoves('  - t/a: stays R1-01 - slow'), nothing);
  assert.equal(readMoves('## S01\n- **Moves:**\n  - t/a: stays R1-01 - slow').kept.length, 1);
});

test('casesOf reads a named title with any spaces, and ends a case before blank lines', () => {
  const rows = ['@case(Name = "[R147-01] a")', '@case(Name="[Q-no-loss] b")', '   ', '@case(Name  =  "[R1-03] c")'];
  assert.deepEqual(casesOf(rows.join('\n'), 't/a.py'), [
    { id: 'R147-01', line: 1, end: 1 },
    { id: 'Q-no-loss', line: 2, end: 2 },
    { id: 'R1-03', line: 4, end: 4 },
  ]);
});

test('casesOf reads no title quoted inside a script call, and reads other files as text', () => {
  assert.deepEqual(casesOf(`log("it('[R1-01] a')");`, 't/a.mjs'), []);
  assert.deepEqual(casesOf('x = ("[R1-01] a")', 't/a.mjs.txt'), [{ id: 'R1-01', line: 1, end: 1 }]);
});

test('casesOf never ends a case before its own first line when two openers share a line', () => {
  const cr = 'a("[R1-01] a")\rb("[R1-02] b")\u2028c("[R1-03] c")\u2029';
  assert.deepEqual(
    casesOf(cr, 't/a.txt').map(({ id, line, end }) => ({ id, line, end })),
    [
      { id: 'R1-01', line: 1, end: 1 },
      { id: 'R1-02', line: 1, end: 1 },
      { id: 'R1-03', line: 1, end: 1 },
    ],
  );
});

test('moveGaps calls a file emptied only when it exists, holds no case, and keeps none', () => {
  const emptied = (stays, old) =>
    moveGaps({ path: 't/a', to: ['t/u'], ids: [], stays }, (path) => (path === 't/a' ? old : null)).filter((gap) =>
      gap.endsWith('still exists'),
    );
  assert.deepEqual(emptied([], ''), ['t/a has no case left and still exists']);
  assert.deepEqual(emptied([], null), []);
  assert.deepEqual(emptied([], "test('[R1-01] a');"), []);
  assert.deepEqual(emptied(['R1-01'], ''), []);
});
