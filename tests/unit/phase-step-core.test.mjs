import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completedIds, nextStep, sliceRows } from '../../core/skills/pull-work/scripts/phase-step-core.mjs';

const card = (id, extra = {}) => ({
  id,
  title: 'work',
  kind: 'build',
  files: ['src/a.mjs'],
  round: null,
  preFix: null,
  ...extra,
});

// A Phase whose Cards are all completed, past Review, with an ended mutation step and standing results.
const facts = ({ done = {}, ...extra } = {}) => {
  const cards = extra.cards ?? [card('S01')];
  return {
    phase: 'P04',
    lane: 'standard',
    phaseCompleted: false,
    cards,
    rows: new Map(cards.map(({ id }) => [id, 'completed'])),
    review: 'r',
    mutationCommit: null,
    completedSince: (sha) => cards.filter(({ id }) => (done[sha] ?? []).includes(id)),
    record: { mutation: { head: 'm', state: 'ended' } },
    standing: true,
    openBreak: false,
    oracles: ['tests/calc'],
    ignoreCase: false,
    ...extra,
  };
};

test('sliceRows reads only the table of the Phase, and completedIds covers a completed Phase without one', () => {
  const plan = ['## P03 slices', '| S09 | x | completed |', '## P04 slices', '| S01 | a | b | in progress |'].join(
    '\n',
  );
  assert.deepEqual([...sliceRows(plan, 'P04')], [['S01', 'in progress']]);
  const cards = [card('S01')];
  assert.deepEqual(completedIds({ rows: new Map(), phaseCompleted: true, cards }), ['S01']);
  assert.deepEqual(completedIds({ rows: new Map(), phaseCompleted: false, cards }), []);
});

test('an unfinished mutation Card comes before any other unfinished Card', () => {
  const cards = [card('S01'), card('S02', { title: 'Kill P04 mutation survivors, round 1' })];
  const rows = new Map([
    ['S01', 'blocked'],
    ['S02', 'in progress'],
  ]);
  assert.equal(nextStep(facts({ cards, rows })), 'mutation round S02');
  assert.equal(nextStep(facts({ cards: [cards[0]], rows: new Map([['S01', 'ready']]) })), 'cards');
});

test('Review is due without its commit or after a round Card', () => {
  assert.equal(nextStep(facts({ review: null })), 'review');
  const cards = [card('S02', { title: 'Review round 1 fix: x' })];
  assert.equal(nextStep(facts({ cards, done: { r: ['S02'] } })), 'review');
});

test('a completed Claim fix Card brings no Review and no mutation step, and an open one is the Cards step', () => {
  const cards = [card('S02', { title: 'Claim fix: x', kind: 'fix' })];
  assert.equal(nextStep(facts({ cards, done: { r: ['S02'], m: ['S02'] } })), 'trace');
  assert.equal(
    nextStep(facts({ cards, mutationCommit: 'k', record: { mutation: null }, done: { k: ['S02'] } })),
    'trace',
  );
  assert.equal(nextStep(facts({ cards, rows: new Map([['S02', 'planned']]) })), 'cards');
});

test('a Late Fix with a Claim fix title is still a Late Fix, and the title needs its colon', () => {
  const late = [card('S02', { title: 'Claim fix: x', round: 1, preFix: 'a' })];
  assert.equal(nextStep(facts({ cards: late, done: { r: ['S02'] } })), 'review refix a');
  const other = [card('S02', { title: 'Claim fixtures' })];
  assert.equal(nextStep(facts({ cards: other, done: { r: ['S02'] } })), 'review refix r');
});

test('a Late Fix that changed code is re-reviewed from the Pre-fix of the lowest Card of its newest round', () => {
  const late = (id, round, preFix, files) => card(id, { round, preFix, files, kind: 'test-fix' });
  const cards = [
    late('S02', 1, 'a', ['src/a.mjs']),
    late('S03', 2, 'b', ['src/a.mjs']),
    late('S04', 2, 'c', ['src/b.mjs']),
    late('S05', 3, 'd', ['tests/calc/x.test.mjs', '.workflow/a.md']),
  ];
  const done = { r: ['S02', 'S03', 'S04', 'S05'] };
  assert.equal(nextStep(facts({ cards, done })), 'review refix b');
});

test('an added Card is re-reviewed from the review commit, and a test-fix Card is ignored', () => {
  assert.equal(nextStep(facts({ done: { r: ['S01'] } })), 'review refix r');
  assert.equal(nextStep(facts({ cards: [card('S01', { kind: 'test-fix' })], done: { r: ['S01'] } })), 'trace');
});

test('the mutation step repeats only for an added Card that changes code after it', () => {
  assert.equal(nextStep(facts({ done: { m: ['S01'] } })), 'mutation --again');
  const quiet = [card('S01', { files: ['tests/calc/a.test.mjs'] })];
  assert.equal(nextStep(facts({ cards: quiet, done: { m: ['S01'] } })), 'trace');
});

test('a mutation step that has not ended is named, settle included, and never in the small lane', () => {
  const at = (state) => nextStep(facts({ record: { mutation: { head: 'm', state } } }));
  assert.equal(at('round'), 'mutation');
  assert.equal(at('settle'), 'settle');
  const none = { record: { mutation: null } };
  assert.equal(nextStep(facts(none)), 'mutation');
  assert.equal(nextStep(facts({ ...none, lane: 'small' })), 'complete');
  assert.equal(nextStep(facts({ ...none, phaseCompleted: true })), 'trace');
  assert.equal(nextStep(facts({ ...none, mutationCommit: 'k' })), 'trace');
  assert.equal(nextStep(facts({ ...none, mutationCommit: 'k', done: { k: ['S01'] } })), 'mutation --again');
});

test('after the mutation step come the suite, an open break, and the lane end', () => {
  assert.equal(nextStep(facts({ standing: false, openBreak: true })), 'suite');
  assert.equal(nextStep(facts({ openBreak: true })), 'late-fix');
  assert.equal(nextStep(facts()), 'trace');
  assert.equal(nextStep(facts({ lane: 'small' })), 'complete');
});

test('a Late Fix since the full run asks for the late mutation run, then the rerun', () => {
  const cards = [card('S14', { round: 1 })];
  const base = { cards, done: { h: ['S14'] } };
  const late = (entry, extra = {}) =>
    nextStep(facts({ ...base, record: { mutation: { state: 'ended' }, suite: { head: 'h' }, late: entry }, ...extra }));
  assert.equal(late(null), 'late mutation');
  assert.equal(late(null, { standing: false, sharedOnly: true }), 'late mutation');
  assert.equal(late(null, { standing: false }), 'suite');
  assert.equal(late(null, { lane: 'small' }), 'rerun');
  assert.equal(late({ measured: 'm2' }), 'rerun');
  assert.equal(late({ measured: 'm2', rerun: 'r2' }), 'trace');
  assert.equal(late({ measured: 'm2', rerun: 'r2' }, { openBreak: true }), 'late-fix');
  assert.equal(late(null, { cards: [card('S14', { round: 1, files: ['tests/calc/a.test.mjs'] })] }), 'rerun');
});

test('a slice row is a whole table line, with or without padding', () => {
  const rows = (line) => [...sliceRows(`## P04 slices \n${line}`, 'P04')];
  for (const line of ['|S01|x|ready|', '|  S01  |  x  |  ready  |', '| S01 | x | ready | ']) {
    assert.deepEqual(rows(line), [['S01', 'ready']], line);
  }
  assert.deepEqual(rows('note | S01 | x | ready |'), []);
  assert.deepEqual(rows('| S01 | x | ready | trailing'), []);
  assert.deepEqual([...sliceRows('| S01 | x | ready |', 'P04')], []);
});

test('completedIds takes the completed rows of a slice table', () => {
  const rows = new Map([
    ['S01', 'completed'],
    ['S02', 'ready'],
  ]);
  assert.deepEqual(completedIds({ rows, phaseCompleted: false, cards: [card('S01'), card('S02')] }), ['S01']);
});

test('a completed or unlisted mutation Card is no open round, and one open row keeps the Cards step', () => {
  const round = card('S02', { title: 'Kill P04 mutation survivors, round 1' });
  assert.equal(nextStep(facts({ cards: [round] })), 'trace');
  assert.equal(nextStep(facts({ cards: [round], rows: new Map() })), 'trace');
  const rows = new Map([
    ['S01', 'completed'],
    ['S02', 'ready'],
  ]);
  assert.equal(nextStep(facts({ cards: [card('S01'), card('S02')], rows })), 'cards');
});

test('one code path among the Files makes a Card change code, and Oracle and .workflow paths do not', () => {
  const after = (files, extra = {}) =>
    nextStep(facts({ cards: [card('S01', { files })], done: { r: ['S01'] }, ...extra }));
  const late = (files, extra) =>
    nextStep(facts({ cards: [card('S01', { files, round: 1, preFix: 'p' })], done: { r: ['S01'] }, ...extra }));
  assert.equal(late(['src/a.mjs', '.workflow/a.md']), 'review refix p');
  assert.notEqual(late(['./tests/calc/a.test.mjs']), 'review refix p');
  assert.notEqual(late(['./.workflow/a.md']), 'review refix p');
  assert.notEqual(late(['tests/v2./a.test.mjs'], { oracles: ['tests/v2.'] }), 'review refix p');
  assert.equal(after(['src/a.mjs']), 'review refix r');
});

test('Late Fixes of one round are re-reviewed from the first of them, and an earlier round is left out', () => {
  const late = (id, round, preFix) => card(id, { round, preFix });
  const done = { r: ['S02', 'S03', 'S04'] };
  const same = [late('S02', 1, 'a'), late('S03', 1, 'b')];
  assert.equal(nextStep(facts({ cards: same, done })), 'review refix a');
  const two = [late('S02', 1, 'a'), late('S03', 1, 'b'), late('S04', 2, 'c')];
  assert.equal(nextStep(facts({ cards: two, done })), 'review refix c');
});

test('a test-fix Card after the mutation step does not repeat it', () => {
  const cards = [card('S01', { kind: 'test-fix' })];
  assert.equal(nextStep(facts({ cards, done: { m: ['S01'] } })), 'trace');
});

test('only Late Fixes since the full run ask for late steps, also after an earlier late run', () => {
  const record = (late) => ({ mutation: { state: 'ended' }, suite: { head: 'h' }, late });
  assert.equal(nextStep(facts({ record: record(null), done: { h: ['S01'] } })), 'trace');
  const cards = [card('S14', { round: 1 })];
  const next = (late, done) => nextStep(facts({ cards, done, record: record(late) }));
  assert.equal(next({ measured: 'm2' }, { h: ['S14'], m2: ['S14'] }), 'late mutation');
  assert.equal(next({ measured: 'm2', rerun: 'r2' }, { h: ['S14'], r2: ['S14'] }), 'rerun');
});
