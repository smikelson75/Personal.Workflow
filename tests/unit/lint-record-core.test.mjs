import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readLintRecord, withLintCheck, withLintStop } from '../../core/skills/pull-work/scripts/lint-record-core.mjs';

const phase = (...lines) => lines.join('\n');
const BASE = phase('# P', '', '## S01 - a', '- **Goal:** x', '', '## S02 - b', '- **Goal:** y', '');
const unplanned = (over) => ({ file: 'a.src', line: 1, rules: ['r'], scope: 'line', reason: 'why', ...over });
const checked = (files, ...list) => ({ files, unplanned: list });

test('a new field goes after the last line of the Card that is not blank', () => {
  assert.equal(
    withLintCheck(BASE, 'S01', checked(2)),
    BASE.replace('- **Goal:** x', '- **Goal:** x\n- **Lint checked:** 2 files'),
  );
  assert.equal(withLintCheck(BASE, 'S02', checked(2)), `${BASE}- **Lint checked:** 2 files\n`);
});

test('a field that is there is replaced in place with its sub-bullets', () => {
  const text = phase('## S01 - a', '- **Lint checked:** 9 files', '  - unplanned `old` - r - line - x', '- **Do:** y');
  assert.equal(
    withLintCheck(text, 'S01', checked(1, unplanned({ file: './a.src', rules: ['b', 'a'], reason: ' x \n\t - y ' }))),
    phase('## S01 - a', '- **Lint checked:** 1 files', '  - unplanned `a.src` - b, a - line - x - y', '- **Do:** y'),
  );
});

test('with no covered file the field is left out or removed', () => {
  assert.equal(withLintCheck(BASE, 'S01', checked(0)), BASE);
  assert.equal(withLintCheck(withLintCheck(BASE, 'S01', checked(3, unplanned())), 'S01', checked(0)), BASE);
});

test('line ends stay as they are, with and without a final one', () => {
  const crlf = '## S01 - a\r\n- **Goal:** x\r\n';
  assert.equal(withLintCheck(crlf, 'S01', checked(1)), `${crlf}- **Lint checked:** 1 files\r\n`);
  const open = '## S01 - a\r\n- **Goal:** x';
  const once = withLintCheck(open, 'S01', checked(1));
  assert.equal(once, `${open}\r\n- **Lint checked:** 1 files`);
  assert.equal(withLintCheck(once, 'S01', checked(1)), once);
  assert.equal(withLintCheck(once, 'S01', checked(2)), `${open}\r\n- **Lint checked:** 2 files`);
});

test('a stop raises the count of that Card only, from 0', () => {
  const first = withLintStop(BASE, 'S01');
  assert.equal(first.stops, 1);
  const second = withLintStop(first.text, 'S01');
  assert.equal(second.stops, 2);
  assert.equal(second.text, BASE.replace('- **Goal:** x', '- **Goal:** x\n- **Lint stops:** 2'));
  assert.equal(withLintStop(second.text, 'S02').stops, 1);
});

test('absent fields read as 0, 0, and no exception', () => {
  assert.deepEqual(readLintRecord('## S01 - a\n- **Goal:** x'), { files: 0, stops: 0, unplanned: [] });
});

test('what is written is read back, with sorted rules and a reason that may hold the separator', () => {
  const written = unplanned({ file: 'a - `b`.src', rules: ['z', 'a'], scope: 'function', reason: 'one - two' });
  const bare = unplanned({ rules: [], reason: null });
  const stopped = withLintStop(BASE, 'S02').text;
  const text = withLintCheck(stopped, 'S02', checked(4, written, bare));
  assert.deepEqual(readLintRecord(text.slice(text.indexOf('## S02'))), {
    files: 4,
    stops: 1,
    unplanned: [
      { path: 'a - `b`.src', rules: ['a', 'z'], scope: 'function', reason: 'one - two' },
      { path: 'a.src', rules: [], scope: 'line', reason: '' },
    ],
  });
});
