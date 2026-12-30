import { test } from 'node:test';
import assert from 'node:assert/strict';
import { retiredEntries, slowRow } from '../../core/skills/retire-product/scripts/retire-slow-core.mjs';

const isOutgoing = (path) => path.startsWith('old/');
const newPathOf = (path) => (path.includes('gone') ? null : path.replace('old/', 'new/'));
const moved = (path, to) => ({ path, state: 'moved', seconds: 1, to });

test('slowRow counts an entry once, also when path and several to paths are outgoing', () => {
  const entries = [moved('old/a.test.mjs', ['old/unit/a.test.mjs', 'old/unit/b.test.mjs'])];
  assert.deepEqual(slowRow({ entries, isOutgoing }), { count: 1 });
});

test('slowRow gives null for an empty list', () => {
  assert.equal(slowRow({ entries: [], isOutgoing }), null);
});

test('retiredEntries drops only the gone to paths and keeps the entry while one is left', () => {
  const entries = [moved('old/a.test.mjs', ['old/unit/gone.test.mjs', 'old/unit/b.test.mjs', 'else/unit/c.test.mjs'])];
  assert.deepEqual(retiredEntries(entries, { isOutgoing, newPathOf }), [
    moved('new/a.test.mjs', ['new/unit/b.test.mjs', 'else/unit/c.test.mjs']),
  ]);
});

test('retiredEntries rewrites the to path of an entry whose own path stays', () => {
  const entries = [moved('else/a.test.mjs', ['old/unit/b.test.mjs'])];
  assert.deepEqual(retiredEntries(entries, { isOutgoing, newPathOf }), [
    moved('else/a.test.mjs', ['new/unit/b.test.mjs']),
  ]);
  assert.deepEqual(retiredEntries(entries, { isOutgoing, newPathOf: () => null }), []);
});

test('retiredEntries keeps the other values of an entry and adds no to', () => {
  const entries = [{ path: 'old/a.test.mjs', state: 'stays', seconds: 2.5, reason: 'why' }];
  assert.deepEqual(retiredEntries(entries, { isOutgoing, newPathOf }), [
    { path: 'new/a.test.mjs', state: 'stays', seconds: 2.5, reason: 'why' },
  ]);
});

test('slowRow reads no to path from an entry without to', () => {
  const entries = [{ path: 'kept/a.test.mjs', state: 'waiting', seconds: 1 }];
  assert.equal(slowRow({ entries, isOutgoing: (path) => !path.startsWith('kept/') }), null);
});
