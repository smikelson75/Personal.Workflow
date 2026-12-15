import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  noCoverageCount,
  noCoverageLines,
  resultBreach,
  survivorText,
  targetLines,
} from '../../.github/skills/pull-work/scripts/mutation-result-core.mjs';

const ok = { id: 'a:1:1:X', diff: 'x' };

test('a result with diffs and unit suites is not a breach', () => {
  assert.equal(resultBreach({ survivors: [ok], unitSuites: ['t.mjs'] }), null);
});

test('no survivors is not a breach, even with no unit suites', () => {
  assert.equal(resultBreach({ survivors: [], unitSuites: [] }), null);
});

test('the first survivor with a missing, empty, or non-string diff is named', () => {
  assert.equal(resultBreach({ survivors: [ok, { id: 'b', diff: '' }, { id: 'c' }], unitSuites: [] }), 'survivor b has no diff');
  assert.equal(resultBreach({ survivors: [{ id: 'c', diff: 5 }], unitSuites: ['t'] }), 'survivor c has no diff');
});

test('a null survivor entry has no diff', () => {
  assert.equal(resultBreach({ survivors: [null], unitSuites: ['t'] }), 'survivor undefined has no diff');
});

test('a diff of one space is valid', () => {
  assert.equal(resultBreach({ survivors: [{ id: 'a', diff: ' ' }], unitSuites: ['t'] }), null);
});

test('survivors with an empty unitSuites are a breach after the diff check', () => {
  assert.equal(resultBreach({ survivors: [ok], unitSuites: [] }), 'unitSuites is empty with survivors');
  assert.equal(resultBreach({ survivors: [{ id: 'z' }], unitSuites: [] }), 'survivor z has no diff');
});

const t = (id, file, line, diff, mutator = 'Cond', status = 'survived') => ({ id, file, line, mutator, status, diff });

test('targetLines fences a plain diff and keeps the result order', () => {
  assert.deepEqual(targetLines([t('a:1', 'src/a.mjs', 1, 'n >= 0'), t('b:2', 'src/a.mjs', 2, 'true', 'Arith')]), [
    '  - `a:1` - `src/a.mjs:1` Cond -> `n >= 0`',
    '  - `b:2` - `src/a.mjs:2` Arith -> `true`',
  ]);
});

test('targetLines fences a diff holding backticks with a longer fence', () => {
  assert.deepEqual(targetLines([t('a:1', 'src/a.mjs', 1, '`x`')]), ['  - `a:1` - `src/a.mjs:1` Cond -> `` `x` ``']);
});

test('targetLines marks a diff with LF, CR, U+2028, U+2029, or outer spaces as a JSON string', () => {
  const lines = targetLines([
    t('lf', 'a.mjs', 1, '{\n}'),
    t('cr', 'a.mjs', 1, 'a\rb'),
    t('ls', 'a.mjs', 1, 'a\u2028b'),
    t('ps', 'a.mjs', 1, 'a\u2029b'),
    t('sp', 'a.mjs', 1, ' x '),
  ]);
  assert.deepEqual(lines, [
    '  - `lf` - `a.mjs:1` Cond -> `"{\\n}"` (JSON string)',
    '  - `cr` - `a.mjs:1` Cond -> `"a\\rb"` (JSON string)',
    '  - `ls` - `a.mjs:1` Cond -> `"a\\u2028b"` (JSON string)',
    '  - `ps` - `a.mjs:1` Cond -> `"a\\u2029b"` (JSON string)',
    '  - `sp` - `a.mjs:1` Cond -> `" x "` (JSON string)',
  ]);
});

test('targetLines skips no-coverage survivors and returns none for an empty list', () => {
  assert.deepEqual(targetLines([t('nc', 'a.mjs', 1, 'x', 'Cond', 'no-coverage')]), []);
  assert.deepEqual(targetLines([]), []);
});

test('noCoverageLines merges runs of 2 or more and lists single lines apart', () => {
  const survivors = [41, 10, 12, 31, 11, 40].map((line) => t(`n${line}`, 'src/report.mjs', line, '0', 'Cond', 'no-coverage'));
  assert.deepEqual(noCoverageLines(survivors), ['  - `src/report.mjs` - 6 no-coverage mutants on lines 10-12, 31, 40-41']);
});

test('noCoverageLines counts repeated lines once in the ranges and every survivor in the count', () => {
  const survivors = [31, 31, 7].map((line, i) => t(`n${i}`, 'a.mjs', line, '0', 'Cond', 'no-coverage'));
  assert.deepEqual(noCoverageLines(survivors), ['  - `a.mjs` - 3 no-coverage mutants on lines 7, 31']);
});

test('noCoverageLines merges an adjacent pair at the end and keeps lines two apart separate', () => {
  const survivors = [3, 5, 8, 9].map((line) => t(`n${line}`, 'a.mjs', line, '0', 'Cond', 'no-coverage'));
  assert.deepEqual(noCoverageLines(survivors), ['  - `a.mjs` - 4 no-coverage mutants on lines 3, 5, 8-9']);
});

test('noCoverageLines uses one mutants word for one survivor', () => {
  assert.deepEqual(noCoverageLines([t('n', 'a.mjs', 5, '0', 'Cond', 'no-coverage')]), [
    '  - `a.mjs` - 1 no-coverage mutants on lines 5',
  ]);
});

test('noCoverageLines orders files by code unit and ignores survived survivors', () => {
  const survivors = [
    t('b', 'src/format.mjs', 2, '0', 'Cond', 'no-coverage'),
    t('c', 'src/report.mjs', 1, '0', 'Cond', 'no-coverage'),
    t('d', 'src/Zeta.mjs', 1, '0', 'Cond', 'no-coverage'),
    t('e', 'src/a.mjs', 9, 'x'),
  ];
  assert.deepEqual(noCoverageLines(survivors), [
    '  - `src/Zeta.mjs` - 1 no-coverage mutants on lines 1',
    '  - `src/format.mjs` - 1 no-coverage mutants on lines 2',
    '  - `src/report.mjs` - 1 no-coverage mutants on lines 1',
  ]);
  assert.deepEqual(noCoverageLines([t('e', 'src/a.mjs', 9, 'x')]), []);
});

test('noCoverageCount sums the count of each line and reads the last marker of a line', () => {
  assert.equal(
    noCoverageCount([
      '  - `src/a.mjs` - 3 no-coverage mutants on lines 1-3',
      '  - `x - 9 no-coverage mutants on lines 1.mjs` - 2 no-coverage mutants on lines 4, 9',
    ]),
    5,
  );
});

test('noCoverageCount is 0 for no lines and ignores lines without the marker', () => {
  assert.equal(noCoverageCount([]), 0);
  assert.equal(noCoverageCount(['  - `a.mjs` - many']), 0);
});

test('survivorText joins ids with a comma and lines without bullets or backticks with a semicolon', () => {
  const lines = ['  - `src/b.mjs` - 2 no-coverage mutants on lines 4-5', '  - `src/c.mjs` - 1 no-coverage mutants on lines 7'];
  assert.equal(
    survivorText(['a:1', 'b:2'], lines),
    'a:1, b:2; src/b.mjs - 2 no-coverage mutants on lines 4-5; src/c.mjs - 1 no-coverage mutants on lines 7',
  );
  assert.equal(survivorText(['a:1', 'b:2'], [], { ticks: true }), '`a:1`, `b:2`');
});

test('noCoverageCount reads a multi-digit count and needs the whole marker', () => {
  assert.equal(noCoverageCount(['  - `a.mjs` - 12 no-coverage mutants on lines 1-12']), 12);
  assert.equal(noCoverageCount(['  - `a.mjs` - 7 no-coverage mutants on lines 1', '  - `b.mjs` - 105 no-coverage mutants on lines 2']), 112);
  assert.equal(noCoverageCount(['5 no-coverage mutants on lines 1']), 0);
  assert.equal(noCoverageCount(['  - x - 5 no-coverage mutants on lines']), 0);
  assert.equal(noCoverageCount(['  - x - a no-coverage mutants on lines 1']), 0);
  assert.equal(noCoverageCount(['  - x - 5 no-coverage mutants on lines 1 -  no-coverage mutants on lines 2']), 5);
});

test('survivorText strips only a leading bullet, with any or no indent', () => {
  assert.equal(survivorText([], ['- a.mjs - 1 no-coverage mutants on lines 2']), 'a.mjs - 1 no-coverage mutants on lines 2');
  assert.equal(survivorText([], ['      - a.mjs']), 'a.mjs');
  assert.equal(survivorText([], ['a.mjs - 1 no-coverage mutants on lines 2']), 'a.mjs - 1 no-coverage mutants on lines 2');
  assert.equal(survivorText([], ['  - a - b - c']), 'a - b - c');
  assert.equal(survivorText([], ['  -a']), '  -a');
});

test('survivorText leaves out an empty part and is empty for an empty list', () => {
  assert.equal(survivorText([], ['  - `a.mjs` - 1 no-coverage mutants on lines 2']), 'a.mjs - 1 no-coverage mutants on lines 2');
  assert.equal(survivorText(['a:1'], []), 'a:1');
  assert.equal(survivorText([], []), '');
});
