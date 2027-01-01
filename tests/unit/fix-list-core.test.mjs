import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixListLines, offeredCauses } from '../../core/tools/skill-review/src/fix-list-core.mjs';

const cause = (id, over = {}) => ({
  id,
  state: 'confirmed',
  outcome: 'part change',
  impact: 'High',
  part: 'planner',
  step: 'Plan',
  observations: [],
  ...over,
});
const idsOf = (causes) => offeredCauses({ causes }).map((c) => c.id);

test('offeredCauses orders by Impact, with an unknown Impact last', () => {
  const causes = [
    cause('C1', { impact: 'Severe' }),
    cause('C2', { impact: 'Low' }),
    cause('C3', { impact: 'Medium' }),
    cause('C4', { impact: 'High' }),
    cause('C5', { impact: 'Critical' }),
  ];
  assert.deepEqual(idsOf(causes), ['C5', 'C4', 'C3', 'C2', 'C1']);
});

test('offeredCauses puts more Observations first within one Impact', () => {
  const causes = [
    cause('C1', { observations: ['O1'] }),
    cause('C2', { observations: ['O2', 'O3'] }),
    cause('C3', { observations: undefined }),
  ];
  assert.deepEqual(idsOf(causes), ['C2', 'C1', 'C3']);
});

test('offeredCauses breaks a tie with the oldest ID, C100 after C99', () => {
  assert.deepEqual(idsOf([cause('C100'), cause('C99')]), ['C99', 'C100']);
});

test('offeredCauses offers only confirmed part change Causes', () => {
  const causes = [
    cause('C1', { state: 'suspected' }),
    cause('C2', { state: 'fixed' }),
    cause('C3', { state: undefined }),
    cause('C4', { outcome: 'no change' }),
    cause('C5', { outcome: undefined }),
    cause('C6'),
  ];
  assert.deepEqual(idsOf(causes), ['C6']);
});

test('a record without causes offers nothing', () => {
  assert.deepEqual(offeredCauses({}), []);
  assert.deepEqual(fixListLines({}), ['fix-cause: nothing to fix']);
});

test('fixListLines prints two lines for each offered Cause, in order', () => {
  const record = { causes: [cause('C2', { impact: 'Low' }), cause('C1', { observations: undefined })] };
  assert.deepEqual(fixListLines(record), [
    'C1 High planner Plan - 0 Observations',
    'Change to consider: none recorded',
    'C2 Low planner Plan - 0 Observations',
    'Change to consider: none recorded',
  ]);
});

test('fixListLines takes the change of the newest own Observation that has one', () => {
  const record = {
    causes: [cause('C1', { observations: ['O99', 'O100', 'O101'] })],
    observations: [
      { id: 'O100', change: 'newer' },
      { id: 'O99', change: 'older' },
      { id: 'O101' },
      { id: 'O200', change: 'of another Cause' },
    ],
  };
  assert.deepEqual(fixListLines(record), ['C1 High planner Plan - 3 Observations', 'Change to consider: newer']);
});

test('fixListLines prints none recorded when no own Observation has a change', () => {
  const record = { causes: [cause('C1', { observations: ['O1'] })], observations: [{ id: 'O1', change: '' }] };
  assert.equal(fixListLines(record)[1], 'Change to consider: none recorded');
});

test('a Cause without an Observation list counts as zero Observations in either input order', () => {
  const none = cause('C1', { observations: undefined });
  const one = cause('C2', { observations: ['O1'] });
  assert.deepEqual(idsOf([none, one]), ['C2', 'C1']);
  assert.deepEqual(idsOf([one, none]), ['C2', 'C1']);
});

test('offeredCauses puts more Observations first in either input order', () => {
  const fewer = cause('C1', { observations: ['O1'] });
  const more = cause('C2', { observations: ['O2', 'O3'] });
  assert.deepEqual(idsOf([fewer, more]), ['C2', 'C1']);
  assert.deepEqual(idsOf([more, fewer]), ['C2', 'C1']);
});

test('a Cause without an Observation list takes no change from an Observation it does not name', () => {
  const record = {
    causes: [cause('C1', { observations: undefined })],
    observations: [{ id: 'Stryker was here', change: 'not named by the Cause' }],
  };
  assert.equal(fixListLines(record)[1], 'Change to consider: none recorded');
});
