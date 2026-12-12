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
