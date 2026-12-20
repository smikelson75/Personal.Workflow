import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bodyOf, newestFirst, sameSkillText } from '../../.github/tools/skill-review/src/version-match-core.mjs';

test('bodyOf removes CRLF, the base-directory line and frontmatter', () => {
  assert.equal(bodyOf('---\r\nname: x\r\n---\r\n\r\nbody\r\nmore\r\n'), 'body\nmore');
  assert.equal(bodyOf('Base directory for this skill: /a/b\n\nbody'), 'body');
  assert.equal(bodyOf('  plain  '), 'plain');
  assert.equal(bodyOf('---\nunterminated'), '---\nunterminated');
});

test('sameSkillText accepts equal bodies and a trailing ARGUMENTS line', () => {
  assert.equal(sameSkillText('a\n\nb', '---\nn: x\n---\na\r\n\r\nb\r\n'), true);
  assert.equal(sameSkillText('body\n\nARGUMENTS: do it', 'body'), true);
  assert.equal(sameSkillText('body\n\nmore', 'body'), false);
  assert.equal(sameSkillText('body ARGUMENTS: x', 'body'), false);
});

test('sameSkillText: an empty committed body equals only an empty logged body', () => {
  assert.equal(sameSkillText('', '---\nn: x\n---\n'), true);
  assert.equal(sameSkillText('ARGUMENTS: x', ''), false);
  assert.equal(sameSkillText('text', ''), false);
});

test('newestFirst keeps commits at or before the time, newest first, ties in given order', () => {
  const commits = [
    { id: 'a', timeMs: 5 },
    { id: 'b', timeMs: 9 },
    { id: 'c', timeMs: 5 },
    { id: 'd', timeMs: 20 },
  ];
  assert.deepEqual(newestFirst(commits, 9).map((c) => c.id), ['b', 'a', 'c']);
  assert.deepEqual(newestFirst(commits, 4), []);
});

test('newestFirst gives [] when the time is not a number', () => {
  assert.deepEqual(newestFirst([{ id: 'a', timeMs: 1 }], NaN), []);
  assert.deepEqual(newestFirst([{ id: 'a', timeMs: 1 }], undefined), []);
  assert.deepEqual(newestFirst([{ id: 'a', timeMs: 1 }], '5'), []);
});

test('bodyOf gives an empty body for missing text or a base-directory line with no newline', () => {
  assert.equal(bodyOf(undefined), '');
  assert.equal(bodyOf(null), '');
  assert.equal(bodyOf('Base directory for this skill: /a/b'), '');
});

test('bodyOf strips a base-directory line and frontmatter that follow leading whitespace', () => {
  assert.equal(bodyOf('  \nBase directory for this skill: /a\nbody'), 'body');
  assert.equal(bodyOf('\n\n---\nn: x\n---\nbody'), 'body');
});

test('bodyOf only treats a leading --- line as frontmatter', () => {
  assert.equal(bodyOf('text\n---\nmore'), 'text\n---\nmore');
  assert.equal(bodyOf('---x\nfoo\n---\nbody'), '---x\nfoo\n---\nbody');
  assert.equal(bodyOf('---'), '---');
});

test('bodyOf handles empty and unspaced frontmatter and exact closing lines', () => {
  assert.equal(bodyOf('---\n---\nbody'), 'body');
  assert.equal(bodyOf('---\nname\n---\nbody'), 'body');
  assert.equal(bodyOf('--- \t\nk: a---\nz\n---\nbody'), 'body');
  assert.equal(bodyOf('---\nk: 1\n---x\n---\nbody'), 'body');
  assert.equal(bodyOf('---\nk: 1\n--- \t\nbody'), 'body');
});

test('sameSkillText needs the ARGUMENTS line directly after the committed body', () => {
  assert.equal(sameSkillText('body\n\nx\nARGUMENTS: y', 'body'), false);
  assert.equal(sameSkillText('body\nARGUMENTS: y', 'body'), true);
});

test('newestFirst keeps the given order for all-equal times', () => {
  const commits = ['a', 'b', 'c', 'd'].map((id) => ({ id, timeMs: 7 }));
  assert.deepEqual(newestFirst(commits, 7).map((c) => c.id), ['a', 'b', 'c', 'd']);
});
