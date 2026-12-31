import assert from 'node:assert/strict';
import { test } from 'node:test';

const slowFill = await import('../../../../skills/work-planner/scripts/slow-fill-core.mjs').catch(() => ({}));

const ORACLES = [{ slug: 'calc', paths: ['tests/calc'] }];
const A = 'tests/calc/p01-s01.test.mjs';
const B = 'tests/calc/p01-s02.test.mjs';
const SUITE = 'tests/calc/unit/p04-s03.test.mjs';
const LATER_SUITE = 'tests/calc/unit/p05-s02.test.mjs';

const waiting = (path, seconds = 39.9) => ({ path, state: 'waiting', seconds });
const moved = (path, to = [SUITE]) => ({ path, state: 'moved', seconds: 39.9, to });
const move = (path, stays, to = [SUITE]) => ({ path, to, ids: ['R7-01'], stays });
const ran = (id, ms, file = A) => ({ title: `[${id}] the command prints a total`, ms, file });

const byPath = (entries) => [...entries].sort((a, b) => (a.path < b.path ? -1 : 1));

function fill(entries, cases, moves, ignoreCase = false) {
  const options = { cases, exists: () => true, oracles: ORACLES, ignoreCase, moves };
  const result = slowFill.fillList(entries, options);
  return { ...result, entries: byPath(result.entries) };
}

test('[R217-30] a moved file becomes waiting only for a slow case that is not approved to stay', () => {
  const moves = [move(A, ['R7-04'])];
  const approved = fill([moved(A)], [ran('R7-04', 3400)], moves);
  assert.deepEqual(approved, { entries: [moved(A)], added: 0, lost: [] });

  const unlisted = fill([moved(A)], [ran('R7-04', 3400), ran('R7-09', 3400)], moves);
  assert.deepEqual(unlisted, { entries: [waiting(A, 6.8)], added: 1, lost: [] });

  const untagged = { title: 'the command prints a total', ms: 3400, file: A };
  const withoutId = fill([moved(A)], [ran('R7-04', 3400), untagged], moves);
  assert.deepEqual(withoutId, { entries: [waiting(A, 6.8)], added: 1, lost: [] });
});

test('[R217-31] a waiting file becomes moved only when the run holds approved cases and no other', () => {
  const moves = [move(A, ['R7-04', 'R7-05'])];
  const fast = fill([waiting(A)], [ran('R7-04', 900), ran('R7-05', 200)], moves);
  assert.deepEqual(fast, { entries: [moved(A)], added: 0, lost: [] });
  const slow = fill([waiting(A)], [ran('R7-04', 3400), ran('R7-05', 3000)], moves);
  assert.deepEqual(slow, { entries: [moved(A)], added: 0, lost: [] });

  const unlisted = fill([waiting(A)], [ran('R7-04', 3400), ran('R7-05', 3000), ran('R7-09', 200)], moves);
  assert.deepEqual(unlisted, { entries: [waiting(A)], added: 0, lost: [] });
  const absent = fill([waiting(A)], [ran('R7-04', 900, B)], moves);
  assert.deepEqual(absent, { entries: [waiting(A)], added: 0, lost: [] });
});

test('[R217-32] only the last move of a file counts', () => {
  const moves = [move(A, ['R7-04', 'R7-05']), move(A, ['R7-04'], [LATER_SUITE])];
  const dropped = fill([moved(A)], [ran('R7-04', 900), ran('R7-05', 3400)], moves);
  assert.deepEqual(dropped, { entries: [waiting(A, 4.3)], added: 1, lost: [] });

  const kept = fill([waiting(A)], [ran('R7-04', 3400)], moves);
  assert.deepEqual(kept, { entries: [moved(A, [LATER_SUITE])], added: 0, lost: [] });
});

test('[R217-33] without a move of the file none of its cases is approved to stay', () => {
  const cases = [ran('R7-04', 3400), ran('R7-04', 3400, B)];
  const others = [move(B, ['R7-04'])];
  const back = fill([moved(A), moved(B)], cases, others);
  assert.deepEqual(back, { entries: [waiting(A, 3.4), moved(B)], added: 1, lost: [] });
  const same = fill([waiting(A), waiting(B)], cases, others);
  assert.deepEqual(same, { entries: [waiting(A), moved(B)], added: 0, lost: [] });

  const none = fill([moved(A), waiting(B)], cases, []);
  assert.deepEqual(none, { entries: [waiting(A, 3.4), waiting(B)], added: 1, lost: [] });
});

test('[R217-34] the path of a move is compared without letter case only with ignoreCase', () => {
  const moves = [move('Tests/Calc/p01-s01.test.mjs', ['R7-04'])];
  const folded = fill([waiting(A)], [ran('R7-04', 3400)], moves, true);
  assert.deepEqual(folded, { entries: [moved(A)], added: 0, lost: [] });
  const exact = fill([waiting(A)], [ran('R7-04', 3400)], moves, false);
  assert.deepEqual(exact, { entries: [waiting(A)], added: 0, lost: [] });
});

// The text of a move Card with the given sub-bullets of its `Moves` field.
const cardText = (card, bullets) =>
  [
    `## ${card} - Move slow tests of total`,
    '',
    '- **Kind:** test-fix',
    '- **Scope:** move',
    '- **Moves:**',
    ...bullets.map((bullet) => `  - ${bullet}`),
    '- **Restores:** none',
    '',
  ].join('\n');
const bulletOf = (path) => `${path} -> ${SUITE}: moves R7-01; stays R7-04`;
const phaseFile = (id, cards) =>
  [`# ${id} - Move slow tests`, '', ...cards.map(([card, bullets]) => cardText(card, bullets))].join('\n');

const planOf = (rows) =>
  ['# calc plan', '', '## P10 slices', '', '| # | Slice | Status |', '|---|-------|--------|', ...rows, ''].join('\n');

const pathsOf = (moves) => moves.map(({ path }) => path);

test('[R217-35] completedMoves gives the moves of completed Cards, by Phase and then by Card', () => {
  const planText = planOf([
    '| S10 | Move two | completed |',
    '| S09 | Move one | completed |',
    '| S11 | Move three | in progress |',
  ]);
  const active = {
    id: 'P10',
    planText,
    phaseCompleted: false,
    text: phaseFile('P10', [
      ['S10', [bulletOf('tests/calc/s10.test.mjs')]],
      ['S09', [bulletOf('tests/calc/s09.test.mjs')]],
      ['S11', [bulletOf('tests/calc/s11.test.mjs')]],
    ]),
  };
  const earlier = phaseFile('P09', [['S01', [bulletOf(A)]]]);
  const done = { id: 'P09', planText, phaseCompleted: true, text: earlier };
  const got = slowFill.completedMoves([active, done]);
  assert.deepEqual(pathsOf(got), [A, 'tests/calc/s09.test.mjs', 'tests/calc/s10.test.mjs']);
  assert.deepEqual(got[0], { path: A, to: [SUITE], ids: ['R7-01'], stays: ['R7-04'] });

  const open = slowFill.completedMoves([{ ...done, phaseCompleted: false }]);
  assert.deepEqual(open, []);

  const text = phaseFile('P09', [['S01', [`${A} moves something`, bulletOf(B)]]]);
  const usable = slowFill.completedMoves([{ ...done, text }]);
  assert.deepEqual(pathsOf(usable), [B]);
});

test('[R217-36] a move to a suite outside every unit folder sets no file back to moved', () => {
  const moves = [move(A, ['R7-04'], ['tests/other/p04-s03.test.mjs']), move(B, ['R7-04'])];
  const got = fill([waiting(A), waiting(B)], [ran('R7-04', 900), ran('R7-04', 900, B)], moves);
  assert.deepEqual(got, { entries: [waiting(A), moved(B)], added: 0, lost: [] });
});
