import assert from 'node:assert/strict';
import { test } from 'node:test';

const slow = await import('../../../../skills/work-planner/scripts/slow-tests-core.mjs').catch(() => ({}));

const ORACLES = [{ slug: 'calc', paths: ['tests/calc'] }];
const UPPER = {
  path: 'tests/calc/A.test.mjs',
  state: 'stays',
  seconds: 5,
  reason: 'connection between two commands',
};
const BETWEEN = { path: 'tests/calc/B.test.mjs', state: 'waiting', seconds: 5 };
const LOWER = { path: 'tests/calc/a.test.mjs', state: 'waiting', seconds: 5 };
const LISTS = [
  [UPPER, LOWER],
  [UPPER, BETWEEN, LOWER],
];

function parsed(tests, ignoreCase) {
  const text = JSON.stringify({ tests });
  return slow.parseList(text, { oracles: ORACLES, ignoreCase });
}

test('[R217-22] parseList takes two spellings of one path as listed twice only with ignoreCase', () => {
  for (const tests of LISTS) {
    const exact = parsed(tests, false);
    assert.deepEqual(exact, { entries: tests });
    const folded = parsed(tests, true);
    assert.deepEqual(folded, { detail: '"tests/calc/a.test.mjs" is listed twice' });
  }
});
