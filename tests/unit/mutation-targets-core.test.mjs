import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  claimsToSettle,
  groupEquivalents,
  noCoverageLines,
  targetLines,
  unprovenTargets,
} from '../../core/skills/pull-work/scripts/mutation-targets-core.mjs';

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
  const survivors = [41, 10, 12, 31, 11, 40].map((line) =>
    t(`n${line}`, 'src/report.mjs', line, '0', 'Cond', 'no-coverage'),
  );
  assert.deepEqual(noCoverageLines(survivors), [
    '  - `src/report.mjs` - 6 no-coverage mutants on lines 10-12, 31, 40-41',
  ]);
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

const draft = (ids, occurrences, survivors, extra = {}) => ({
  ids,
  waiver: { file: 'src/a.mjs', mutator: 'Cond', source: 'x = 1;', diff: 'true', occurrences, ...extra },
  survivors,
});

test('groupEquivalents makes one equivalent per draft key, with the first id and the last reason', () => {
  const drafts = [draft(['a', 'b'], [2, 3], 2), draft(['b'], [1, 3], 3)];
  assert.deepEqual(
    groupEquivalents(
      [
        ['a', 'first'],
        ['b', 'last'],
      ],
      drafts,
    ),
    [{ id: 'a', reason: 'last', waiver: { ...drafts[0].waiver, occurrences: [1, 2, 3] }, survivors: 3 }],
  );
});

test('groupEquivalents keeps ids of different keys apart, in confirmation order', () => {
  const drafts = [draft(['a'], [1], 1), draft(['b'], [1], 4, { diff: 'false' })];
  const groups = groupEquivalents(
    [
      ['b', 'rb'],
      ['a', 'ra'],
    ],
    drafts,
  );
  assert.deepEqual(
    groups.map((g) => [g.id, g.reason, g.survivors]),
    [
      ['b', 'rb', 4],
      ['a', 'ra', 1],
    ],
  );
});

test('groupEquivalents counts a confirmed id in no draft once, on its own', () => {
  assert.deepEqual(
    groupEquivalents(
      [
        ['a', 'r1'],
        ['c', 'rc'],
        ['a', 'r2'],
      ],
      [],
    ),
    [
      { id: 'a', reason: 'r2', waiver: null, survivors: 1 },
      { id: 'c', reason: 'rc', waiver: null, survivors: 1 },
    ],
  );
  assert.deepEqual(groupEquivalents([], [draft(['a'], [1], 1)]), []);
});

const settleTargets = [
  { id: 'a', key: 'k1', file: 'f', line: 1 },
  { id: 'b', key: 'k1', file: 'f', line: 2 },
  { id: 'c', key: null, file: 'f', line: 3 },
  { id: 'd', key: null, file: 'f', line: 4 },
];

test('unprovenTargets drops targets the run no longer reports or a confirmed id or key covers', () => {
  const reported = new Set(['a', 'b', 'c']);
  const none = { reported, confirmed: new Set(), keys: new Set() };
  assert.deepEqual(unprovenTargets(settleTargets, none), ['a', 'b', 'c']);
  const covered = { reported, confirmed: new Set(['c']), keys: new Set(['k1']) };
  assert.deepEqual(unprovenTargets(settleTargets, covered), []);
});

test('claimsToSettle covers every target with the key, only itself without one, and skips a non-target', () => {
  const claim = (id) => ({ id, input: 'i', code: 'c', mutant: 'm' });
  assert.deepEqual(claimsToSettle([claim('b'), claim('c'), claim('z')], settleTargets), [
    { id: 'b', covers: ['a', 'b'], path: 'f', line: 2, input: 'i', code: 'c', mutant: 'm' },
    { id: 'c', covers: ['c'], path: 'f', line: 3, input: 'i', code: 'c', mutant: 'm' },
  ]);
});

test('a target with no Waiver key is covered by its id only', () => {
  const sets = { reported: new Set(['a']), confirmed: new Set(), keys: new Set([null]) };
  assert.deepEqual(unprovenTargets([{ id: 'a', key: null }], sets), ['a']);
});
