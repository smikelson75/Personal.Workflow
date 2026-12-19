import { test } from 'node:test';
import assert from 'node:assert/strict';
import { selectFixCommits } from '../../.github/skills/pull-work/scripts/fix-commits-core.mjs';

const log = (...subjects) => subjects.map((subject, i) => ({ sha: `${i}`.repeat(40), subject }));
const select = (...subjects) => selectFixCommits(log(...subjects), 'calc', 'P04');

test('each boundary kind starts the range, and the sha is cut to 7', () => {
  for (const boundary of ['start P04', 'plan P04 review round 12', 'triage P04']) {
    assert.deepEqual(select('fix(calc): before', `docs(calc): ${boundary}`, 'fix(calc): a', 'fix(calc): b'), [
      'Fix commit: 2222222 fix(calc): a',
      'Fix commit: 3333333 fix(calc): b',
    ]);
  }
});

test('the last boundary wins', () => {
  assert.deepEqual(select('docs(calc): start P04', 'fix(calc): old', 'docs(calc): triage P04'), []);
});

test('a later start does not reset the range after a review-round boundary', () => {
  assert.deepEqual(
    select('docs(calc): start P04', 'fix(calc): a', 'docs(calc): plan P04 review round 1', 'fix(calc): b', 'docs(calc): start P04', 'fix(calc): c'),
    ['Fix commit: 3333333 fix(calc): b', 'Fix commit: 5555555 fix(calc): c'],
  );
});

test('the first start is the boundary only when no review-round or triage commit exists', () => {
  assert.deepEqual(select('fix(calc): a', 'docs(calc): start P04', 'fix(calc): b', 'docs(calc): start P04', 'fix(calc): c'), [
    'Fix commit: 2222222 fix(calc): b',
    'Fix commit: 4444444 fix(calc): c',
  ]);
});

test('no boundary selects nothing', () => {
  assert.deepEqual(select('fix(calc): a'), []);
  assert.deepEqual(selectFixCommits([], 'calc', 'P04'), []);
});

test('near-miss subjects are not boundaries', () => {
  const nearMisses = [
    'docs(calc): start P040',
    'docs(calc): start P03',
    'docs(calc): plan P04',
    'docs(calc): triage P04 again',
    'docs(ledger): start P04',
    'chore: docs(calc): start P04',
  ];
  assert.deepEqual(select(...nearMisses, 'fix(calc): a'), []);
  assert.equal(select('docs(calc): start P04', 'fix(calc): a', ...nearMisses).length, 1);
});

test('a slug with regex characters is matched literally', () => {
  assert.deepEqual(selectFixCommits(log('docs(a.b): start P04', 'fix(a.b): x'), 'a.b', 'P04'), [
    'Fix commit: 1111111 fix(a.b): x',
  ]);
});

test('a since sha starts the range after that commit, past any review boundary', () => {
  const commits = log('docs(calc): start P04', 'fix(calc): a', 'docs(calc): triage P04', 'fix(calc): b');
  assert.deepEqual(selectFixCommits(commits, 'calc', 'P04', commits[0].sha), [
    'Fix commit: 1111111 fix(calc): a',
    'Fix commit: 3333333 fix(calc): b',
  ]);
  assert.deepEqual(selectFixCommits(commits, 'calc', 'P04', commits[3].sha), []);
});

test('a null or unknown since falls back to the first start commit, and to nothing without one', () => {
  const commits = log('docs(calc): start P04', 'fix(calc): a', 'docs(calc): triage P04', 'docs(calc): start P04');
  for (const since of [null, 'f'.repeat(40)]) {
    assert.deepEqual(selectFixCommits(commits, 'calc', 'P04', since), ['Fix commit: 1111111 fix(calc): a']);
    assert.deepEqual(selectFixCommits(log('docs(calc): triage P04', 'fix(calc): a'), 'calc', 'P04', since), []);
  }
});

test('only the fix commits of this product are selected', () => {
  assert.deepEqual(
    select('docs(calc): start P04', 'fix(ledger): x', 'fix(calc-web): x', 'fix(calc):x', 'feat(calc): fix(calc): x'),
    [],
  );
});
