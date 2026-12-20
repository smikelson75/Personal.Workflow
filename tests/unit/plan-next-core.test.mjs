import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextOf, partsOf, planningDueReason, setupCardIn, sliceIdsOf } from '../../core/skills/pull-work/scripts/plan-next-core.mjs';

const kindOf = (kinds) => (phase, id) => kinds[`${phase}/${id}`] ?? null;

test('nextOf reads the trimmed Next line, or null', () => {
  assert.equal(nextOf('# p\n- Next:  P02 S03 \n'), 'P02 S03');
  assert.equal(nextOf('# p\n'), null);
  assert.equal(nextOf(null), null);
});

test('partsOf splits on semicolons', () => {
  assert.deepEqual(partsOf('P01 S01; gate P01'), ['P01 S01', 'gate P01']);
  assert.deepEqual(partsOf(null), []);
});

test('sliceIdsOf names the phase and Card IDs', () => {
  assert.deepEqual(sliceIdsOf('P02 S03, S04'), { phase: '02', ids: ['S03', 'S04'] });
  assert.equal(sliceIdsOf('gate P02'), null);
});

test('setupCardIn finds the first setup Card', () => {
  assert.equal(setupCardIn(['P02 S01, S02'], kindOf({ '02/S02': 'setup' })), 'S02');
  assert.equal(setupCardIn(['P02 S01'], kindOf({})), null);
});

test('planningDueReason orders the reasons', () => {
  const plan = (spec, next, hasPlan = true) => ({ hasPlan, spec, parts: partsOf(next) });
  assert.equal(planningDueReason(plan('x', null, false), kindOf({})), 'the spec has no Plan');
  assert.equal(planningDueReason(plan('changed', 'gate P01'), kindOf({})), 'the spec changed since the Plan last reconciled');
  assert.equal(planningDueReason(plan('unchanged', 'plan P02'), kindOf({})), 'Next: plan P02');
  assert.equal(planningDueReason(plan('unchanged', 'blocked S02 - why'), kindOf({})), 'Next: blocked S02');
  assert.equal(planningDueReason(plan('unchanged', 'P02 S01'), kindOf({ '02/S01': 'setup' })), 'setup Card S01 is not built');
  assert.equal(planningDueReason(plan('unchanged', 'P02 S01'), kindOf({ '02/S01': 'build' })), null);
});

test('nextOf only reads a line that starts with the Next label', () => {
  assert.equal(nextOf(undefined), null);
  assert.equal(nextOf('see - Next: bogus\n- Next: real\n'), 'real');
  assert.equal(nextOf('  - Next: indented\n'), null);
  assert.equal(nextOf('# p\r\n- Next: crlf\r\n'), 'crlf');
});

test('sliceIdsOf matches the whole part and tolerates spacing', () => {
  assert.deepEqual(sliceIdsOf('P02  S03'), { phase: '02', ids: ['S03'] });
  assert.deepEqual(sliceIdsOf('P02 S03 , S04'), { phase: '02', ids: ['S03', 'S04'] });
  assert.deepEqual(sliceIdsOf('P02 S03,S04'), { phase: '02', ids: ['S03', 'S04'] });
  assert.deepEqual(sliceIdsOf('P02 S03,  S04, S05'), { phase: '02', ids: ['S03', 'S04', 'S05'] });
  assert.equal(sliceIdsOf('P02 S03 extra'), null);
  assert.equal(sliceIdsOf('xP02 S03'), null);
});

test('setupCardIn skips a part that names no Cards', () => {
  assert.equal(setupCardIn(['gate P02', 'P02 S01'], kindOf({ '02/S01': 'setup' })), 'S01');
});

test('planningDueReason matches the Next parts exactly', () => {
  const plan = (next) => ({ hasPlan: true, spec: 'unchanged', parts: partsOf(next) });
  const none = kindOf({});
  assert.equal(planningDueReason(plan('phase review P03'), none), 'Next: phase review P03');
  assert.equal(planningDueReason(plan('plan P12'), none), 'Next: plan P12');
  assert.equal(planningDueReason(plan('carry-forward'), none), 'Next: carry-forward');
  assert.equal(planningDueReason(plan('carry-forward P12'), none), 'Next: carry-forward P12');
  assert.equal(planningDueReason(plan('carry-forward  P02'), none), 'Next: carry-forward  P02');
  assert.equal(planningDueReason(plan('carry-forward P'), none), null);
  assert.equal(planningDueReason(plan('replan P02'), none), null);
  assert.equal(planningDueReason(plan('plan P02 x'), none), null);
  assert.equal(planningDueReason(plan('not blocked S02'), none), null);
  assert.equal(planningDueReason(plan('blocked S12 - why'), none), 'Next: blocked S12');
});
