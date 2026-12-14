import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_ROUNDS, parseCards, roundState } from '../../.github/skills/pull-work/scripts/review-round.mjs';

const fix = (id, n, sha) => `## ${id} - Review round ${n} fix: x\n\n${sha ? `- **Pre-fix:** ${sha}\n` : ''}`;

test('importing the library does not run the command line', () => {
  assert.equal(process.exitCode, undefined);
  assert.equal(MAX_ROUNDS, 5);
});

test('parseCards returns id, title, and body for each Card', () => {
  const cards = parseCards('# P\n\n## S01 - One\n\nbody a\n\n## S02 - Two\nbody b\n');
  assert.deepEqual(cards.map((c) => [c.id, c.title]), [['S01', 'One'], ['S02', 'Two']]);
  assert.match(cards[1].body, /body b/);
});

test('roundState is round 0 with no Pre-fix when there is no round Card', () => {
  assert.deepEqual(roundState('## S01 - One\n'), { round: 0, preFix: null });
});

test('roundState reads the highest round and the Pre-fix of its first Card', () => {
  const text = [fix('S07', 1, 'aaa1111'), fix('S08', 2, 'bbb2222'), fix('S09', 2, 'ccc3333')].join('\n');
  assert.deepEqual(roundState(text), { round: 2, preFix: 'bbb2222' });
});

test('a stop Card resets the window', () => {
  const text = [fix('S07', 1, 'aaa1111'), '## S08 - Review stopped: x\n', fix('S09', 1, 'ddd4444')].join('\n');
  assert.deepEqual(roundState(text), { round: 1, preFix: 'ddd4444' });
  assert.deepEqual(roundState(`${fix('S07', 1, 'aaa1111')}\n## S08 - Review stalled after 5 fix rounds\n`), {
    round: 0,
    preFix: null,
  });
});

test('a round Card with no Pre-fix throws a stop', () => {
  assert.throws(() => roundState(fix('S07', 1, null)), /round 1 has no Pre-fix/);
});

test('parseCards ignores lines that are not Card headings', () => {
  const text = [
    '### S01 - Deep',
    ' ## S02 - Indented',
    'x ## S03 - Prefixed',
    '## S04 -NoSpace',
    '## SX - Letters',
    '## S - NoDigits',
    '## S05 - Real',
    'a',
    'b',
    '',
    'c',
  ].join('\n');
  const cards = parseCards(text);
  assert.deepEqual(cards, [{ id: 'S05', title: 'Real', body: 'a\nb\n\nc' }]);
});

test('a heading is a whole line: a title cut short by a line separator is not a Card', () => {
  assert.deepEqual(parseCards('## S01 - T\u2028x'), []);
  assert.deepEqual(parseCards('## S01 - T\ru'), []);
});

test('parseCards takes the whole rest of the title and handles CRLF', () => {
  const cards = parseCards('## S10 - A - B\r\nx\r\n## S11 - \r\n');
  assert.deepEqual(cards.map((c) => [c.id, c.title]), [['S10', 'A - B'], ['S11', '']]);
  assert.equal(cards[0].body, 'x');
  assert.equal(cards[1].body, '');
});

test('parseCards body of a first line has no leading newline', () => {
  assert.equal(parseCards('## S01 - T\nfirst\nsecond')[0].body, 'first\nsecond');
});

test('roundState title matching is anchored', () => {
  assert.deepEqual(roundState('## S01 - See Review round 1 fix: x\n- **Pre-fix:** abc\n'), { round: 0, preFix: null });
  assert.deepEqual(roundState('## S01 - Review round 1 fix:x\n- **Pre-fix:** abc\n'), { round: 0, preFix: null });
  assert.deepEqual(roundState('## S01 - Review round x fix: y\n- **Pre-fix:** abc\n'), { round: 0, preFix: null });
  assert.deepEqual(roundState(`${fix('S01', 1, 'a1')}\n## S02 - Our Review stopped: x\n`), { round: 1, preFix: 'a1' });
  assert.deepEqual(roundState(`${fix('S01', 1, 'a1')}\n## S02 - Review stopped:x\n`), { round: 1, preFix: 'a1' });
  assert.deepEqual(roundState(`${fix('S01', 1, 'a1')}\n## S02 - Review stalled after 4 fix rounds\n`), { round: 1, preFix: 'a1' });
  assert.deepEqual(roundState(`${fix('S01', 1, 'a1')}\n## S02 - Review stalled after 5 fix rounds - 2 remain\n`), { round: 0, preFix: null });
});

test('roundState picks the highest round, not the last or first', () => {
  const text = [fix('S01', 3, 'c3'), fix('S02', 10, 'j10'), fix('S03', 2, 'b2')].join('\n');
  assert.deepEqual(roundState(text), { round: 10, preFix: 'j10' });
});

test('roundState Pre-fix line shape', () => {
  const st = (line) => roundState(`## S01 - Review round 1 fix: x\n\n${line}\n`);
  assert.equal(st('- **Pre-fix:** `abc123`').preFix, 'abc123');
  assert.equal(st('- **Pre-fix:**   abc123   ').preFix, 'abc123');
  assert.equal(st('- **Pre-fix:**abc123').preFix, 'abc123');
  assert.throws(() => st('- **Pre-fix:** abc 123'), /round 1 has no Pre-fix/);
  assert.throws(() => st('- **Pre-fix:** '), /round 1 has no Pre-fix/);
  assert.throws(() => st('  - **Pre-fix:** abc'), /round 1 has no Pre-fix/);
  assert.throws(() => st('x - **Pre-fix:** abc'), /round 1 has no Pre-fix/);
  assert.throws(() => st('- **Pre-fix:** abc.'.replace('abc.', 'a b')), /round 1 has no Pre-fix/);
});

test('roundState finds the Pre-fix on any line of the body, CRLF included', () => {
  const text = '## S01 - Review round 2 fix: x\r\n\r\n- **Goal:** g\r\n- **Pre-fix:** deadbee\r\n- **Tier:** t\r\n';
  assert.deepEqual(roundState(text), { round: 2, preFix: 'deadbee' });
});

test('roundState uses only the first Card of the highest round for Pre-fix', () => {
  const text = `${fix('S01', 2, null)}\n${fix('S02', 2, 'zzz')}`;
  assert.throws(() => roundState(text), /round 2 has no Pre-fix/);
});
