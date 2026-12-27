import { test } from 'node:test';
import assert from 'node:assert/strict';
import { finalLines, gateEnabled, recordFault } from '../../core/skills/pull-work/scripts/landing-checks-core.mjs';

const EMPTY = { mutation: null, suite: null, late: null };
const score = { value: '100.0', limit: false, verdict: 'meets the 90% target' };
const step = (overrides = {}) => ({
  head: 'a'.repeat(40),
  addon: 'acme-mut',
  state: 'ended',
  score,
  targets: null,
  closed: null,
  unproven: [],
  questions: [],
  ...overrides,
});

// One completed Phase's entry for finalLines.
const entry = (overrides = {}) => ({
  slug: 'calc',
  lane: 'standard',
  enabled: true,
  cards: [],
  state: { ...EMPTY },
  headAt: -1,
  measuredAt: -1,
  ...overrides,
});

test('gateEnabled is false for an empty value, none, skipped, and unsupported lines, with or without backticks', () => {
  for (const value of [
    '',
    '   ',
    'none',
    '`none`',
    ' `none` ',
    'skipped - no config',
    '`skipped - no config`',
    'unsupported for rust',
    '`unsupported for rust`',
  ]) {
    assert.equal(gateEnabled(value), false, value);
  }
});

test('gateEnabled is true for any other value, such as an add-on name', () => {
  for (const value of ['acme-mut', '`acme-mut`', 'acme-mut --fast', 'noneish', 'skipped later']) {
    assert.equal(gateEnabled(value), true, value);
  }
});

test('recordFault names the part that is not valid and passes valid parts', () => {
  assert.equal(recordFault({ mutation: null, late: null }), null);
  assert.equal(recordFault({ mutation: step(), late: { measured: 'b'.repeat(40) } }), null);
  assert.equal(recordFault({ mutation: 7, late: null }), 'mutation record is not valid');
  assert.equal(recordFault({ mutation: null, late: 'x' }), 'late record is not valid');
});

test('a fault replaces every line with one Final checks line', () => {
  const lines = finalLines({
    multi: false,
    records: [entry({ state: { mutation: 7, suite: { alone: [{}] }, late: null } })],
  });
  assert.deepEqual(lines, ['Final checks: not available - mutation record is not valid']);
});

test('a standard-lane Phase with no saved step gives the not-available line, a small lane gives none', () => {
  assert.deepEqual(finalLines({ multi: false, records: [entry()] }), ['Mutation: not available - no saved result']);
  assert.deepEqual(finalLines({ multi: false, records: [entry({ lane: 'small' })] }), []);
  assert.deepEqual(finalLines({ multi: false, records: [entry({ enabled: false })] }), []);
});

test('a skipped step or a step with no add-on gives no Mutation line', () => {
  const none = entry({ state: { ...EMPTY, mutation: step({ addon: null }) }, headAt: 0 });
  const skipped = entry({ state: { ...EMPTY, mutation: step({ state: 'skipped' }) }, headAt: 0 });
  assert.deepEqual(finalLines({ multi: false, records: [none] }), []);
  assert.deepEqual(finalLines({ multi: false, records: [skipped] }), []);
});

test('the step nearest to HEAD gives the Mutation line and an unscored step shows only with survivors', () => {
  const near = entry({
    state: { ...EMPTY, mutation: step({ score: null, unproven: ['s-1'] }) },
    headAt: 1,
  });
  const far = entry({
    slug: 'ledger',
    state: { ...EMPTY, mutation: step({ score: { value: '50.0', limit: false, verdict: 'below the 90% target' } }) },
    headAt: 4,
  });
  // The nearest step has no score and no `Late Fix` survivor, so it gives no line; the farther step is not used.
  assert.deepEqual(finalLines({ multi: true, records: [far, near] }), []);
});

test('Late Fix cards are prefixed with their Product when there are several', () => {
  const lines = finalLines({
    multi: true,
    records: [entry({ cards: ['S14'] }), entry({ slug: 'ledger', cards: ['S08'] })],
  });
  assert.deepEqual(lines, ['Mutation: not available - no saved result', 'Late Fixes: 2 (calc S14, ledger S08)']);
});

test('open questions are counted and each one is written on its own line', () => {
  const question = { path: 'src/tax.mjs', line: 7, input: '""', code: 'throws', mutant: 'returns 0' };
  const lines = finalLines({
    multi: false,
    records: [entry({ state: { ...EMPTY, mutation: step({ questions: [question] }) }, headAt: 0 })],
  });
  assert.deepEqual(lines, [
    'Mutation: score 100.0% on changed lines - meets the 90% target; 0 unproven',
    'Open spec questions: 1',
    '- src/tax.mjs:7 - input: "" - code: throws; mutant: returns 0',
  ]);
});

test('a Late Fix measured before the nearest step does not count toward its unproven survivors', () => {
  const earlier = entry({
    slug: 'ledger',
    state: { ...EMPTY, late: { measured: 'c'.repeat(40), survivors: ['late-1'], notMeasured: [] } },
    headAt: 3,
    measuredAt: 5,
  });
  const lines = finalLines({
    multi: true,
    records: [earlier, entry({ state: { ...EMPTY, mutation: step() }, headAt: 1 })],
  });
  assert.deepEqual(lines, ['Mutation: score 100.0% on changed lines - meets the 90% target; 0 unproven']);
});

test('recordFault accepts absent parts and refuses a mutation record with no text head or an array', () => {
  assert.equal(recordFault({ late: null }), null);
  assert.equal(recordFault({ mutation: null }), null);
  for (const mutation of [{}, { head: 1 }, Object.assign([], { head: 'a' })]) {
    assert.equal(recordFault({ mutation }), 'mutation record is not valid');
  }
});

test('a fault in any record, not only the first, replaces the lines', () => {
  const bad = entry({ slug: 'ledger', state: { ...EMPTY, late: 'x' } });
  assert.deepEqual(finalLines({ multi: true, records: [entry(), bad] }), [
    'Final checks: not available - late record is not valid',
  ]);
});

test('a record without a step or without a head in the history is not the last step', () => {
  const unplaced = entry({ state: { ...EMPTY, mutation: step() }, headAt: -1 });
  assert.deepEqual(finalLines({ multi: false, records: [unplaced] }), []);
  const placed = entry({ state: { ...EMPTY, mutation: step() }, headAt: 2 });
  assert.deepEqual(finalLines({ multi: false, records: [entry({ slug: 'ledger', headAt: 0 }), placed] }), [
    'Mutation: score 100.0% on changed lines - meets the 90% target; 0 unproven',
  ]);
});

test('the step nearest to HEAD wins when it is listed first', () => {
  const near = entry({ state: { ...EMPTY, mutation: step() }, headAt: 1 });
  const far = entry({ state: { ...EMPTY, mutation: step({ unproven: ['s-1'] }) }, headAt: 4 });
  assert.deepEqual(finalLines({ multi: false, records: [near, far] }), [
    'Mutation: score 100.0% on changed lines - meets the 90% target; 0 unproven',
  ]);
});

test('one standard Phase with no saved step is enough for the not-available line', () => {
  const records = [entry(), entry({ slug: 'ledger', lane: 'small' })];
  assert.deepEqual(finalLines({ multi: true, records }), ['Mutation: not available - no saved result']);
  const measured = entry({ state: { ...EMPTY, late: { survivors: ['late-1'] } }, measuredAt: 5 });
  assert.deepEqual(finalLines({ multi: false, records: [measured] }), ['Mutation: not available - no saved result']);
});

// A step at index 2 and one later record whose `Late Fix` run was made at `measuredAt`.
const withLate = ({ late, measuredAt = 0, multi = false, mutation = {} }) =>
  finalLines({
    multi,
    records: [
      entry({ state: { ...EMPTY, mutation: step(mutation) }, headAt: 2 }),
      entry({ slug: 'ledger', state: { ...EMPTY, late }, measuredAt }),
    ],
  });
const clean = 'Mutation: score 100.0% on changed lines - meets the 90% target';

test('Late Fix survivors count only from a run made after the step', () => {
  const late = { survivors: ['x', 'y'] };
  const counted = `${clean}; 3 unproven, 2 of them from Late Fixes`;
  const mutation = { unproven: ['s-1'] };
  assert.deepEqual(withLate({ late, mutation, measuredAt: 0 }), [counted]);
  assert.deepEqual(withLate({ late, mutation, measuredAt: 1 }), [counted]);
  for (const measuredAt of [-1, 2, 3]) {
    assert.deepEqual(withLate({ late, mutation, measuredAt }), [`${clean}; 1 unproven`]);
  }
});

test('the round, the unproven count, and the Cards not measured share the Mutation line', () => {
  const late = { survivors: ['x'], notMeasured: ['S08', 'S09'] };
  assert.deepEqual(withLate({ late, multi: true, mutation: { targets: 3, closed: 2 } }), [
    `${clean}; fix round closed 2 of 3 survivors; 1 unproven, 1 of them from Late Fixes; ledger S08, ledger S09 not measured`,
  ]);
  assert.deepEqual(withLate({ late: {}, mutation: { targets: undefined } }), [`${clean}; 0 unproven`]);
});

test('an unscored step shows a line for Late Fix survivors alone or for Cards not measured alone', () => {
  const mutation = { score: null };
  assert.deepEqual(withLate({ late: { survivors: ['x'] }, mutation }), [
    'Mutation: no score on changed lines; 1 unproven, 1 of them from Late Fixes',
  ]);
  assert.deepEqual(withLate({ late: { notMeasured: ['S08'] }, mutation }), [
    'Mutation: no score on changed lines; 0 unproven; S08 not measured',
  ]);
});

test('tests that passed only by themselves are summed over the Phases', () => {
  const alone = (count) => ({ ...EMPTY, suite: { alone: Array.from({ length: count }, () => ({})) } });
  const records = [entry({ lane: 'small', state: alone(2) }), entry({ lane: 'small', state: alone(1) })];
  assert.deepEqual(finalLines({ multi: false, records }), ['Tests that passed only by themselves: 3']);
});

test('of two scored steps that ended on the same commit, the first-listed record gives the Mutation line', () => {
  const first = entry({ state: { ...EMPTY, mutation: step() }, headAt: 1 });
  const second = entry({ slug: 'ledger', state: { ...EMPTY, mutation: step({ unproven: ['s-1'] }) }, headAt: 1 });
  assert.deepEqual(finalLines({ multi: true, records: [first, second] }), [
    'Mutation: score 100.0% on changed lines - meets the 90% target; 0 unproven',
  ]);
});

test('on one commit, a scored step gives the Mutation line whether it is listed first or second', () => {
  const skipped = entry({ state: { ...EMPTY, mutation: step({ state: 'skipped' }) }, headAt: 1 });
  const scored = entry({
    slug: 'ledger',
    state: { ...EMPTY, mutation: step({ score: { value: '84.2', limit: false, verdict: 'below the 90% target' } }) },
    headAt: 1,
  });
  const line = ['Mutation: score 84.2% on changed lines - below the 90% target; 0 unproven'];
  assert.deepEqual(finalLines({ multi: true, records: [skipped, scored] }), line);
  assert.deepEqual(finalLines({ multi: true, records: [scored, skipped] }), line);
});

test('on one commit, a scored step beats a none step whether it is listed first or second', () => {
  const none = entry({ state: { ...EMPTY, mutation: step({ addon: null }) }, headAt: 1 });
  const scored = entry({ slug: 'ledger', state: { ...EMPTY, mutation: step() }, headAt: 1 });
  const line = ['Mutation: score 100.0% on changed lines - meets the 90% target; 0 unproven'];
  assert.deepEqual(finalLines({ multi: true, records: [none, scored] }), line);
  assert.deepEqual(finalLines({ multi: true, records: [scored, none] }), line);
});

test('on one commit, a step with nothing to score does not displace a first-listed skipped or none step', () => {
  const unscored = entry({ slug: 'ledger', state: { ...EMPTY, mutation: step({ score: null }) }, headAt: 2 });
  const later = entry({ slug: 'audit', state: { ...EMPTY, late: { survivors: ['late-1'] } }, measuredAt: 0 });
  const shown = ['Mutation: no score on changed lines; 1 unproven, 1 of them from Late Fixes'];
  for (const overrides of [{ state: 'skipped' }, { addon: null }]) {
    const first = entry({ state: { ...EMPTY, mutation: step({ score: null, ...overrides }) }, headAt: 2 });
    assert.deepEqual(finalLines({ multi: true, records: [first, unscored, later] }), []);
    assert.deepEqual(finalLines({ multi: true, records: [unscored, first, later] }), shown);
  }
});
