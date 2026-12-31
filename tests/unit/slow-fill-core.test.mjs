import assert from 'node:assert/strict';
import { test } from 'node:test';
import { completedMoves, fillList, topTimes } from '../../core/skills/work-planner/scripts/slow-fill-core.mjs';

const ORACLES = [{ slug: 'shop', paths: ['tests/shop'] }];
const FILE = 'tests/shop/cart.test.mjs';

const fill = (entries, cases, more = {}) =>
  fillList(entries, { cases, exists: () => true, oracles: ORACLES, ignoreCase: false, ...more });

test('topTimes reads only the duration that starts the block of a column-0 result', () => {
  assert.deepEqual(topTimes(''), []);
  assert.deepEqual(topTimes('ok 1 - a\n  ---\n  duration_ms: 12\n  ...'), [12]);
  assert.deepEqual(topTimes("not ok 1 - a\n  ---\n  type: 'test'\n  duration_ms: 12\n  ..."), [null]);
  assert.deepEqual(topTimes('ok 1 - a\n  ---'), [null]);
  assert.deepEqual(topTimes('okay\n    ok 1 - nested'), []);
});

test('a case of 2999.96 ms is not slow although its file time rounds to 3.0', () => {
  assert.deepEqual(fill([], [{ title: 'adds', ms: 2999.96, file: FILE }]).entries, []);
});

test('the file time sums every case, without a case that stands for the whole file', () => {
  const result = fill(
    [],
    [
      { title: 'adds', ms: 3000, file: FILE },
      { title: 'removes', ms: 260, file: FILE },
      { title: 'untimed', ms: null, file: FILE },
      { title: `C:\\repo\\${FILE.replaceAll('/', '\\')}`, ms: 9000, file: FILE },
    ],
  );
  assert.deepEqual(result.entries, [{ path: FILE, state: 'waiting', seconds: 3.3 }]);
  assert.equal(result.added, 1);
});

test('a moved entry keeps its listed spelling when a slow case differs in letter case', () => {
  const moved = { path: FILE, state: 'moved', seconds: 8, to: ['tests/shop/unit/cart.test.mjs'] };
  const result = fill([moved], [{ title: 'adds', ms: 4000, file: 'Tests/Shop/Cart.test.mjs' }], { ignoreCase: true });
  assert.deepEqual(result.entries, [{ path: FILE, state: 'waiting', seconds: 4 }]);
  assert.equal(result.added, 1);
});

test('topTimes takes a duration only from a whole line at its indent inside a block', () => {
  const timeOf = (line, open = '  ---') => topTimes(`ok 1 - a\n${open}\n${line}`);
  assert.deepEqual(timeOf('  duration_ms: 12.345\r'), [12.345]);
  assert.deepEqual(timeOf('    duration_ms: 12'), [null]);
  assert.deepEqual(timeOf('  duration_ms: 12 or more'), [null]);
  assert.deepEqual(timeOf('  duration_ms: 1\r2'), [null]);
  assert.deepEqual(timeOf('  duration_ms: 12', '# no block'), [null]);
});

test('lost holds each slow case with no file, from 3000 ms on', () => {
  const cases = [
    { title: 'at the limit', ms: 3000, file: null },
    { title: 'fast', ms: 10, file: null },
  ];
  assert.deepEqual(fill([], cases).lost, ['at the limit']);
  assert.deepEqual(fill([], cases, { ignoreCase: true }).lost, ['at the limit']);
});

const UNIT = 'tests/shop/unit/cart.test.mjs';

test('a file with no entry whose slow cases are all approved to stay ends as moved with the time of this run', () => {
  const moves = [{ path: FILE, to: [UNIT], ids: ['R7-01'], stays: ['R7-04'] }];
  const result = fill([], [{ title: '[R7-04] adds', ms: 3400, file: FILE }], { moves });
  assert.deepEqual(result.entries, [{ path: FILE, state: 'moved', seconds: 3.4, to: [UNIT] }]);
  assert.equal(result.added, 1);
});

test('a whole-file result beside approved cases changes no moved entry', () => {
  const moved = { path: FILE, state: 'moved', seconds: 8, to: [UNIT] };
  const moves = [{ path: FILE, to: [UNIT], ids: ['R7-01'], stays: ['R7-04'] }];
  const cases = [
    { title: '[R7-04] adds', ms: 3400, file: FILE },
    { title: FILE, ms: 9000, file: FILE },
  ];
  const result = fill([moved], cases, { moves });
  assert.deepEqual(result.entries, [moved]);
  assert.equal(result.added, 0);
});

const MOVES = [{ path: FILE, to: [UNIT], ids: ['R7-01'], stays: ['R17-04', 'Q-slow-run'] }];
const WAITING = { path: FILE, state: 'waiting', seconds: 8 };

test('a case is approved by a whole bracketed ID of either form that opens its title', () => {
  const stateOf = (title) => fill([WAITING], [{ title, ms: 3400, file: FILE }], { moves: MOVES }).entries[0].state;
  assert.equal(stateOf('[R17-04] adds'), 'moved');
  assert.equal(stateOf('[Q-slow-run] adds'), 'moved');
  assert.equal(stateOf('adds [R17-04]'), 'waiting');
});

test('cases with no file or of another file do not count for the cases of a waiting entry', () => {
  const cases = [
    { title: '[R17-04] adds', ms: 3400, file: FILE },
    { title: 'lost', ms: 10, file: null },
    { title: 'other', ms: 10, file: 'tests/shop/other.test.mjs' },
  ];
  assert.equal(fill([WAITING], cases, { moves: MOVES, ignoreCase: true }).entries[0].state, 'moved');
});

test('a waiting entry stays waiting with an unapproved case, with no case, or with no move', () => {
  const unapproved = [{ title: '[R7-09] adds', ms: 10, file: FILE }];
  assert.deepEqual(fill([WAITING], unapproved, { moves: MOVES }).entries, [WAITING]);
  assert.deepEqual(fill([WAITING], [], { moves: MOVES }).entries, [WAITING]);
  assert.deepEqual(fill([WAITING], []).entries, [WAITING]);
});

test('completedMoves orders by Phase number and skips a completed Card with no section', () => {
  const phase = (id, card, path, more = []) => ({
    id,
    planText: [`## ${id} slices`, ...[card, ...more].map((name) => `| ${name} | Move | completed |`)].join('\n'),
    phaseCompleted: false,
    text: `# ${id} - Moves\n\n## ${card} - Move\n\n- **Moves:**\n  - ${path} -> ${UNIT}: moves R7-01; stays none\n`,
  });
  const got = completedMoves([phase('P10', 'S01', 'b.test.mjs'), phase('P09', 'S02', 'a.test.mjs', ['S03'])]);
  assert.deepEqual(
    got.map(({ path }) => path),
    ['a.test.mjs', 'b.test.mjs'],
  );
});
