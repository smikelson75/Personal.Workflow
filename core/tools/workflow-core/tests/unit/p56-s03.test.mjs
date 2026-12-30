import assert from 'node:assert/strict';
import { test } from 'node:test';

const slow = await import('../../../../skills/work-planner/scripts/slow-tests-core.mjs').catch(() => ({}));

const OPTIONS = { oracles: [{ slug: 'calc', paths: ['tests/calc'] }], ignoreCase: false };
const A = 'tests/calc/a.test.mjs';
const B = 'tests/calc/b.test.mjs';
const SUITE = 'tests/calc/unit/a.test.mjs';
const REASON = 'connection between two commands';

const waiting = (path) => ({ path, state: 'waiting', seconds: 5 });
const moved = (path) => ({ path, state: 'moved', seconds: 5, to: [SUITE] });
const stays = (path) => ({ path, state: 'stays', seconds: 5, reason: REASON });
const toMoved = (path, to = [SUITE]) => ({ path, state: 'moved', to });
const toStays = (path) => ({ path, state: 'stays', reason: REASON });

test('[R217-27] setStates names a change for a path with no entry', () => {
  const got = slow.setStates([waiting(A)], [toMoved(B)], OPTIONS);
  assert.deepEqual(got, { fault: `${B} is not in the Slow Test List` });
});

test('[R217-27] setStates does not set an entry that stays to moved', () => {
  const got = slow.setStates([stays(A)], [toMoved(A)], OPTIONS);
  assert.deepEqual(got, { fault: `${A} is stays, not waiting` });
});

test('[R217-27] setStates names a to that is outside every unit folder', () => {
  const got = slow.setStates([waiting(A)], [toMoved(A, [B])], OPTIONS);
  assert.deepEqual(got, { fault: `${B} is no locked unit suite` });
});

test('[R217-27] setStates changes nothing for an entry that has the wanted state and value', () => {
  const entries = [moved(A), stays(B)];
  const got = slow.setStates(entries, [toMoved(A), toStays(B)], OPTIONS);
  assert.deepEqual(got, { entries: [moved(A), stays(B)], changed: 0 });
});

test('[R217-27] setStates finds an entry in another letter case and keeps its spelling', () => {
  const change = toMoved('Tests/Calc/a.test.mjs');
  const got = slow.setStates([waiting(A), waiting(B)], [change], { ...OPTIONS, ignoreCase: true });
  assert.deepEqual(got, { entries: [moved(A), waiting(B)], changed: 1 });
});
