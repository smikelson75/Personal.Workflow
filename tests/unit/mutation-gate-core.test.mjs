import { test } from 'node:test';
import assert from 'node:assert/strict';
import { importingSuites, missingReplacement, workerCount } from '../../language-addons/node-esm/stryker-node-esm/scripts/mutation-gate-core.mjs';

const IMPORTS = new Map([
  ['tests/unit/z.test.mjs', new Set(['src/a.mjs'])],
  ['tests/unit/a.test.mjs', new Set(['src/a.mjs', 'src/b.mjs'])],
  ['tests/unit/other.test.mjs', new Set(['src/c.mjs'])],
  ['tests/unit/none.test.mjs', new Set()],
]);

test('importingSuites lists each suite importing any of the files once, sorted', () => {
  assert.deepEqual(importingSuites(['src/a.mjs', 'src/b.mjs'], IMPORTS), ['tests/unit/a.test.mjs', 'tests/unit/z.test.mjs']);
  assert.deepEqual(importingSuites(['src/b.mjs'], IMPORTS), ['tests/unit/a.test.mjs']);
});

test('importingSuites is empty with no file or no importer', () => {
  assert.deepEqual(importingSuites([], IMPORTS), []);
  assert.deepEqual(importingSuites(['src/unused.mjs'], IMPORTS), []);
  assert.deepEqual(importingSuites(['src/a.mjs'], new Map()), []);
});

test('missingReplacement is null when every diff is a non-empty string', () => {
  assert.equal(missingReplacement([]), null);
  assert.equal(missingReplacement([{ id: 'a', diff: 'x' }, { id: 'b', diff: '  \r\n\t' }]), null);
});

test('missingReplacement names the first survivor with an empty, absent, or non-string diff', () => {
  const ok = { id: 'ok', diff: '{}' };
  assert.equal(missingReplacement([ok, { id: 'empty', diff: '' }, { id: 'absent' }]), 'empty');
  assert.equal(missingReplacement([ok, { id: 'absent' }, { id: 'empty', diff: '' }]), 'absent');
  assert.equal(missingReplacement([{ id: 'number', diff: 0 }]), 'number');
  assert.equal(missingReplacement([{ id: 'null', diff: null }]), 'null');
});

test('workerCount applies a percent of the host, capped at 8 and the host, at least 1', () => {
  assert.equal(workerCount('50%', 8), 4);
  assert.equal(workerCount('50%', 32), 8);
  assert.equal(workerCount('50%', 1), 1);
  assert.equal(workerCount('33%', 10), 3);
  assert.equal(workerCount('12%', 4), 1);
  assert.equal(workerCount('100%', 32), 8);
  assert.equal(workerCount('1%', 100), 1);
});

test('workerCount reads a positive integer as the configured count, capped at 8 and the host', () => {
  assert.equal(workerCount(3, 32), 3);
  assert.equal(workerCount(12, 6), 6);
  assert.equal(workerCount(20, 32), 8);
  assert.equal(workerCount(1, 32), 1);
});

test('workerCount counts an absent concurrency as "50%"', () => {
  assert.equal(workerCount(undefined, 32), 8);
  assert.equal(workerCount(undefined, 8), 4);
});

test('workerCount accepts every 1 to 100 percent string and nothing around them', () => {
  assert.equal(workerCount('5%', 100), 5);
  assert.equal(workerCount('9%', 100), 8);
  assert.equal(workerCount('10%', 100), 8);
  assert.equal(workerCount('99%', 4), 3);
  assert.equal(workerCount('100%', 4), 4);
  assert.equal(workerCount('101%', 4), null);
  assert.equal(workerCount('200%', 4), null);
  assert.equal(workerCount('0%', 4), null);
});

test('workerCount is null for any other concurrency value', () => {
  for (const value of ['0%', 0, -1, 2.5, '101%', '50', '2.5%', '', '050%', null, true, {}, ['50%'], [50], '50%x', 'x50%', '5', '%', '1000%', 'x100%', '100%x']) {
    assert.equal(workerCount(value, 32), null, JSON.stringify(value));
  }
});
