import assert from 'node:assert/strict';
import { test } from 'node:test';
import { fillList, topTimes } from '../../core/skills/work-planner/scripts/slow-fill-core.mjs';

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
