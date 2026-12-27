import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyRecord,
  openBreak,
  parseRecord,
  withSuite,
} from '../../core/skills/pull-work/scripts/phase-record-core.mjs';

test('the empty record has version 2 and no step', () => {
  assert.deepEqual(emptyRecord(), { version: 2, mutation: null, suite: null, late: null });
});

test('each empty record is a new object', () => {
  const first = emptyRecord();
  first.mutation = { state: 'ended' };
  assert.equal(emptyRecord().mutation, null);
});

test('a version 2 record is read as it is written', () => {
  const record = { version: 2, mutation: { state: 'ended', addon: null }, suite: null, late: null };
  assert.deepEqual(parseRecord(`${JSON.stringify(record)}\n`), record);
});

test('a state of the old order never counts', () => {
  const old = { version: 1, full: { head: 'abc', passed: true }, last: null };
  assert.deepEqual(parseRecord(JSON.stringify(old)), emptyRecord());
});

test('text that does not parse, or is no versioned object, is the empty record', () => {
  for (const text of ['', '{', 'null', '7', '[]', '"x"', '{"version":"2"}', '{"version":3}']) {
    assert.deepEqual(parseRecord(text), emptyRecord(), text);
  }
});

test('withSuite sets the results, keeps the late entry, and drops only its rerun', () => {
  const record = { ...emptyRecord(), late: { measured: 'a', rerun: 'b' } };
  assert.deepEqual(withSuite(record, { head: 'h' }), {
    ...record,
    suite: { head: 'h' },
    late: { measured: 'a', rerun: null },
  });
  assert.equal(withSuite(emptyRecord(), null).late, null);
});

test('an open break is a named break or an unnamed run', () => {
  assert.equal(openBreak({ breaks: [], unnamed: false }), false);
  assert.equal(openBreak({ breaks: [{}], unnamed: false }), true);
  assert.equal(openBreak({ breaks: [], unnamed: true }), true);
});
