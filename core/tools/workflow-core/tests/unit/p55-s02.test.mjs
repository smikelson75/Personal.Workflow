import assert from 'node:assert/strict';
import { test } from 'node:test';

const slowFill = await import('../../../../skills/work-planner/scripts/slow-fill-core.mjs').catch(() => ({}));

const ORACLES = [{ slug: 'calc', paths: ['tests/calc'] }];
const A = 'tests/calc/a.test.mjs';
const C = 'tests/calc/c.test.mjs';
const D = 'tests/calc/d.test.mjs';

const waiting = { path: A, state: 'waiting', seconds: 4.5 };
const stays = { path: C, state: 'stays', seconds: 3.2, reason: 'connection between two commands' };
const moved = { path: D, state: 'moved', seconds: 7.1, to: ['tests/calc/unit/d.test.mjs'] };

const options = (cases, more = {}) => ({ cases, exists: () => true, oracles: ORACLES, ignoreCase: false, ...more });

const byPath = (entries) => [...entries].sort((a, b) => (a.path < b.path ? -1 : 1));

test('[R217-15] a slow run changes only the moved entry, and a run under 3 seconds changes nothing', () => {
  const slow = [
    { title: 'a adds', ms: 6000, file: A },
    { title: 'c joins', ms: 5000, file: C },
    { title: 'd reads', ms: 3000, file: D },
    { title: 'd writes', ms: 400, file: D },
  ];
  const slowResult = slowFill.fillList([waiting, stays, moved], options(slow));
  assert.deepEqual(byPath(slowResult.entries), [waiting, stays, { path: D, state: 'waiting', seconds: 3.4 }]);
  assert.equal(slowResult.added, 1);
  assert.deepEqual(slowResult.lost, []);

  const fast = [
    { title: 'a adds', ms: 2999.9, file: A },
    { title: 'c joins', ms: 2999.9, file: C },
    { title: 'd reads', ms: 2999.9, file: D },
    { title: 'd writes', ms: 2999.9, file: D },
    { title: 'e is new', ms: 2999.9, file: 'tests/calc/e.test.mjs' },
  ];
  const fastResult = slowFill.fillList([waiting, stays, moved], options(fast));
  assert.deepEqual(byPath(fastResult.entries), [waiting, stays, moved]);
  assert.equal(fastResult.added, 0);
  assert.deepEqual(fastResult.lost, []);
});

test('[R217-16] fill drops entries of missing files and adds none for a case it cannot place', () => {
  const gone = slowFill.fillList([waiting, stays, moved], options([], { exists: () => false }));
  assert.deepEqual(gone.entries, [moved]);
  assert.equal(gone.added, 0);
  assert.deepEqual(gone.lost, []);

  const untold = slowFill.fillList([], options([{ title: 'totals a ledger', ms: 4000, file: null }]));
  assert.deepEqual(untold.entries, []);
  assert.equal(untold.added, 0);
  assert.deepEqual(untold.lost, ['totals a ledger']);

  const own = 'tests/calc/e.test.mjs';
  const unlisted = [
    { title: 'b rounds', ms: 4000, file: 'tests/calc/unit/b.test.mjs' },
    { title: 'x runs', ms: 4000, file: 'tests/other/x.test.mjs' },
    { title: own, ms: 4000, file: own },
    { title: 'C:\\work\\repo\\tests\\calc\\e.test.mjs', ms: 4000, file: own },
  ];
  for (const slow of unlisted) {
    const result = slowFill.fillList([], options([slow]));
    assert.deepEqual(result.entries, [], slow.title);
    assert.equal(result.added, 0, slow.title);
    assert.deepEqual(result.lost, [], slow.title);
  }

  const otherCase = [{ title: 'a adds', ms: 4000, file: 'Tests/Calc/A.test.mjs' }];
  const folded = slowFill.fillList([waiting], options(otherCase, { ignoreCase: true }));
  assert.deepEqual(folded.entries, [waiting]);
  assert.equal(folded.added, 0);
});

test('[R217-18] topTimes gives one time or null for each top-level result', () => {
  const text = [
    'TAP version 13',
    '# Subtest: totals',
    '    # Subtest: nested row',
    '    ok 1 - nested row',
    '      ---',
    '      duration_ms: 7000',
    "      type: 'test'",
    '      ...',
    '    1..1',
    'ok 1 - totals',
    '  ---',
    '  duration_ms: 3100.5',
    "  type: 'suite'",
    '  ...',
    '# Subtest: has no block',
    'ok 2 - has no block',
    '# Subtest: breaks',
    'not ok 3 - breaks',
    '  ---',
    '  duration_ms: 42',
    "  failureType: 'testCodeFailure'",
    '  error: |-',
    '    the run printed',
    '    duration_ms: 9000',
    "  code: 'ERR_TEST_FAILURE'",
    '  ...',
    '1..3',
    '# tests 4',
    '# duration_ms 9500',
    '',
  ];
  const unix = slowFill.topTimes(text.join('\n'));
  assert.deepEqual(unix, [3100.5, null, 42]);
  const windows = slowFill.topTimes(text.join('\r\n'));
  assert.deepEqual(windows, [3100.5, null, 42]);
});
