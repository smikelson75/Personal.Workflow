import { test } from 'node:test';
import assert from 'node:assert/strict';
import { BranchStop, folderLines } from '../../core/skills/pull-work/scripts/branch-core.mjs';

test('BranchStop is an Error with its lines, exit code 3, and the joined message', () => {
  const stop = new BranchStop(['first', 'second']);
  assert.ok(stop instanceof Error);
  assert.deepEqual(stop.lines, ['first', 'second']);
  assert.equal(stop.code, 3);
  assert.equal(stop.message, 'first\nsecond');
});

test('folderLines puts a root file under ./', () => {
  assert.deepEqual(folderLines(['a.txt']), ['- ./: a.txt']);
});

test('folderLines sorts the files of one folder', () => {
  assert.deepEqual(folderLines(['src/b.mjs', 'src/a.mjs']), ['- src/: a.mjs, b.mjs']);
});

test('folderLines sorts the folders', () => {
  assert.deepEqual(folderLines(['tests/t.mjs', 'docs/d.md']), ['- docs/: d.md', '- tests/: t.mjs']);
});
