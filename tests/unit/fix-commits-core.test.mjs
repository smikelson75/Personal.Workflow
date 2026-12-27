import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectFixCommits } from '../../core/skills/pull-work/scripts/fix-commits-core.mjs';

const log = (...subjects) => subjects.map((subject, i) => ({ sha: `${i}`.repeat(40), subject }));
const select = (...subjects) => selectFixCommits(log(...subjects), 'calc', 'P04', null);

test('each start subject opens the range, and the sha is cut to 7', () => {
  for (const boundary of ['docs(calc): start P04', 'test(calc): add P04 acceptance tests']) {
    assert.deepEqual(select('fix(calc): before', boundary, 'fix(calc): a', 'fix(calc): b'), [
      'Fix commit: 2222222 fix(calc): a',
      'Fix commit: 3333333 fix(calc): b',
    ]);
  }
});

test('the first start is the boundary, past later starts and review commits', () => {
  assert.deepEqual(
    select('fix(calc): a', 'docs(calc): start P04', 'fix(calc): b', 'docs(calc): triage P04', 'docs(calc): start P04'),
    ['Fix commit: 2222222 fix(calc): b'],
  );
});

test('no boundary selects nothing', () => {
  assert.deepEqual(select('fix(calc): a', 'docs(calc): triage P04'), []);
  assert.deepEqual(selectFixCommits([], 'calc', 'P04', null), []);
});

test('near-miss subjects are not boundaries', () => {
  const nearMisses = [
    'docs(calc): start P040',
    'docs(calc): start P03',
    'docs(calc): plan P04 review round 1',
    'test(calc): add P04 acceptance tests again',
    'docs(ledger): start P04',
    'chore: docs(calc): start P04',
  ];
  assert.deepEqual(select(...nearMisses, 'fix(calc): a'), []);
  assert.equal(select('docs(calc): start P04', 'fix(calc): a', ...nearMisses).length, 1);
});

test('a slug with regex characters is matched literally', () => {
  assert.deepEqual(selectFixCommits(log('docs(a.b): start P04', 'fix(a.b): x'), 'a.b', 'P04', null), [
    'Fix commit: 1111111 fix(a.b): x',
  ]);
});

test('a since sha starts the range after that commit', () => {
  const commits = log('docs(calc): start P04', 'fix(calc): a', 'docs(calc): triage P04', 'fix(calc): b');
  assert.deepEqual(selectFixCommits(commits, 'calc', 'P04', commits[1].sha), ['Fix commit: 3333333 fix(calc): b']);
  assert.deepEqual(selectFixCommits(commits, 'calc', 'P04', commits[3].sha), []);
});

test('an unknown since falls back to the start commit', () => {
  const commits = log('docs(calc): start P04', 'fix(calc): a');
  assert.deepEqual(selectFixCommits(commits, 'calc', 'P04', 'f'.repeat(40)), ['Fix commit: 1111111 fix(calc): a']);
});

test('only the fix commits of this product are selected', () => {
  assert.deepEqual(
    select('docs(calc): start P04', 'fix(ledger): x', 'fix(calc-web): x', 'fix(calc):x', 'feat(calc): fix(calc): x'),
    [],
  );
});
