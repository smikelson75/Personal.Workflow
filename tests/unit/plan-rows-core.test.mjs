import { test } from 'node:test';
import assert from 'node:assert/strict';
import { completedIds, phaseRows, sliceRows } from '../../core/skills/pull-work/scripts/plan-rows-core.mjs';

const card = (id) => ({ id });
const phases = (...lines) => [...phaseRows(lines.join('\n'))];

test('sliceRows reads only the table of the Phase, and completedIds covers a completed Phase without one', () => {
  const plan = ['## P03 slices', '| S09 | x | completed |', '## P04 slices', '| S01 | a | b | in progress |'].join(
    '\n',
  );
  assert.deepEqual([...sliceRows(plan, 'P04')], [['S01', 'in progress']]);
  const cards = [card('S01')];
  assert.deepEqual(completedIds({ rows: new Map(), phaseCompleted: true, cards }), ['S01']);
  assert.deepEqual(completedIds({ rows: new Map(), phaseCompleted: false, cards }), []);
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

test('phaseRows reads only the rows under ## Phases', () => {
  const lines = [
    '| P01 | a | completed |',
    '## Phases',
    '| P02 | b | gating | R1 |',
    '## Other',
    '| P03 | c | ready |',
  ];
  assert.deepEqual(phases(...lines), [['P02', 'gating']]);
  assert.deepEqual(phases('## Phases of work', '| P04 | d | ready |'), [['P04', 'ready']]);
  assert.deepEqual(phases('## Phasesets', '| P05 | e | ready |'), []);
});

test('phaseRows skips a row with fewer than 3 cells or without a Phase ID first', () => {
  const lines = ['## Phases', '| Phase | Goal | Status |', '|---|---|---|', '| P01 | a |', '| S01 | a | ready |'];
  assert.deepEqual(phases(...lines, 'P02 | b | ready |', '|P03|c|ready|'), [['P03', 'ready']]);
});

test('phaseRows reads CRLF line ends', () => {
  assert.deepEqual([...phaseRows('## Phases\r\n| P01 | a | completed |\r\n')], [['P01', 'completed']]);
});
test('only a line that starts with ## opens or closes the Phase table', () => {
  assert.deepEqual(phases('## Phases', '| P01 | uses ## marks | ready |', '| P02 | b | ready |'), [
    ['P01', 'ready'],
    ['P02', 'ready'],
  ]);
  assert.deepEqual(phases('## Notes on ## Phases', '| P03 | c | ready |'), []);
});

test('a Phase row starts with a pipe, and text after its last pipe is ignored', () => {
  assert.deepEqual(phases('## Phases', 'note | P01 | a | ready |', '| P02 | b | ready | later'), [['P02', 'ready']]);
});

test('a Phase ID is the whole first cell', () => {
  assert.deepEqual(phases('## Phases', '| XP01 | a | ready |', '| P02a | b | ready |'), []);
});
