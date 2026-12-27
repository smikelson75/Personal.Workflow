import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  changedLines,
  groupEquivalents,
  killedLinesBreach,
  mergeWaivers,
  noCoverageCount,
  noCoverageLines,
  resultBreach,
  splitWaived,
  survivorText,
  survivorWaiver,
  targetLines,
  waiverBreach,
  waiverFileBreach,
  waiverFileText,
  waiverKey,
  waiversLine,
  claimsToSettle,
  unprovenTargets,
} from '../../core/skills/pull-work/scripts/mutation-result-core.mjs';

const wv = (extra = {}) => ({
  file: 'src/a.mjs',
  mutator: 'Cond',
  source: 'x = 1;',
  diff: 'true',
  occurrences: [1],
  reason: 'same result',
  approvedBy: 'developer',
  ...extra,
});

test('waiverBreach accepts both approvers, ascending gaps, and a CR in source', () => {
  assert.equal(waiverBreach(wv()), null);
  assert.equal(
    waiverBreach(wv({ approvedBy: 'mutation-reviewer', occurrences: [2, 5], source: 'a\rb', file: 'a..b/.c' })),
    null,
  );
});

test('waiverBreach names the first broken rule', () => {
  const cases = [
    [null, ' is not an object'],
    [[], ' is not an object'],
    ['x', ' is not an object'],
    [{ id: 1 }, ' has unknown key "id"'],
    [{}, '.file is missing'],
    [{ file: 'a' }, '.mutator is missing'],
    [wv({ file: '', mutator: '' }), '.file is not a repo-relative path'],
    [wv({ mutator: 1 }), '.mutator is not a non-empty string'],
    [wv({ source: '' }), '.source is not a non-empty string'],
    [wv({ source: 'a\nb', diff: '' }), '.source holds a line break'],
    [wv({ diff: '' }), '.diff is not a non-empty string'],
    [wv({ occurrences: 1 }), '.occurrences is not a non-empty array of integers >= 1'],
    [wv({ occurrences: [] }), '.occurrences is not a non-empty array of integers >= 1'],
    [wv({ occurrences: [0] }), '.occurrences is not a non-empty array of integers >= 1'],
    [wv({ occurrences: [1.5] }), '.occurrences is not a non-empty array of integers >= 1'],
    [wv({ occurrences: [1, 1] }), '.occurrences is not ascending'],
    [wv({ occurrences: [2, 1] }), '.occurrences is not ascending'],
    [wv({ reason: '' }), '.reason is not a non-empty string'],
    [wv({ reason: 'a\rb' }), '.reason holds a line break'],
    [wv({ reason: 'a\nb' }), '.reason holds a line break'],
    [wv({ approvedBy: 'someone' }), '.approvedBy is not mutation-reviewer or developer'],
  ];
  for (const [value, detail] of cases) assert.equal(waiverBreach(value), detail, JSON.stringify(value));
  for (const file of ['src\\a.mjs', '/a', 'c:a', './a', 'a/../b', 'a//b', 'a/', 5]) {
    assert.equal(waiverBreach(wv({ file })), '.file is not a repo-relative path', String(file));
  }
});

test('waiverFileBreach checks the top level, each Waiver, then duplicate keys', () => {
  const cases = [
    [[], 'not one JSON object'],
    [null, 'not one JSON object'],
    [{ waivers: [], note: 1 }, 'unknown key "note"'],
    [{}, 'waivers is missing'],
    [{ waivers: {} }, 'waivers is not an array'],
    [{ waivers: [wv(), wv(), 1] }, 'waivers[2] is not an object'],
    [{ waivers: [wv(), wv({ diff: 'no' }), wv({ occurrences: [2] })] }, 'waivers[2] has the same key as waivers[0]'],
    [{ waivers: [] }, null],
    [{ waivers: [wv({ file: 'z' }), wv()] }, null],
  ];
  for (const [data, detail] of cases) assert.equal(waiverFileBreach(data), detail, JSON.stringify(data));
});

test('waiverKey covers file, mutator, source, and diff only', () => {
  assert.equal(waiverKey(wv()), '["src/a.mjs","Cond","x = 1;","true"]');
});

const survivor = (line, extra = {}) => ({
  id: `s${line}`,
  file: 'src/a.mjs',
  line,
  mutator: 'Cond',
  diff: 'true',
  ...extra,
});
const source = ['x = 1;', 'y', 'x = 1;', ''];

test('survivorWaiver counts the copies of a line up to the survivor', () => {
  assert.deepEqual(survivorWaiver(survivor(3), source), {
    file: 'src/a.mjs',
    mutator: 'Cond',
    source: 'x = 1;',
    diff: 'true',
    occurrences: [2],
  });
});

test('survivorWaiver is null without lines, without the line, or when no valid Waiver can hold it', () => {
  assert.equal(survivorWaiver(survivor(1), null), null);
  for (const line of [0, 4, 5, 1.5, '1']) assert.equal(survivorWaiver(survivor(line), source), null, String(line));
  assert.equal(survivorWaiver(survivor(1, { file: '../a' }), source), null);
});

test('splitWaived keeps input order and waives only listed occurrences', () => {
  const survivors = [survivor(3), survivor(2), survivor(1), survivor(1, { file: 'gone' })];
  const linesOf = (file) => (file === 'gone' ? null : source);
  assert.deepEqual(splitWaived(survivors, [wv()], linesOf), {
    open: [survivors[0], survivors[1], survivors[3]],
    waived: [survivors[2]],
  });
  assert.deepEqual(splitWaived(survivors, [], linesOf), { open: survivors, waived: [] });
});

test('waiversLine prints the three counts', () => {
  assert.equal(waiversLine(3, 2, 1), 'Mutation waivers: 3 persisted, 2 matched this run, 1 new');
});

const ok = { id: 'a:1:1:X', diff: 'x' };

test('a result with diffs and unit suites is not a breach', () => {
  assert.equal(resultBreach({ survivors: [ok], unitSuites: ['t.mjs'] }), null);
});

test('no survivors is not a breach, even with no unit suites', () => {
  assert.equal(resultBreach({ survivors: [], unitSuites: [] }), null);
});

test('the first survivor with a missing, empty, or non-string diff is named', () => {
  assert.equal(
    resultBreach({ survivors: [ok, { id: 'b', diff: '' }, { id: 'c' }], unitSuites: [] }),
    'survivor b has no diff',
  );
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
  const lines = [
    '  - `src/b.mjs` - 2 no-coverage mutants on lines 4-5',
    '  - `src/c.mjs` - 1 no-coverage mutants on lines 7',
  ];
  assert.equal(
    survivorText(['a:1', 'b:2'], lines),
    'a:1, b:2; src/b.mjs - 2 no-coverage mutants on lines 4-5; src/c.mjs - 1 no-coverage mutants on lines 7',
  );
  assert.equal(survivorText(['a:1', 'b:2'], [], { ticks: true }), '`a:1`, `b:2`');
});

test('noCoverageCount reads a multi-digit count and needs the whole marker', () => {
  assert.equal(noCoverageCount(['  - `a.mjs` - 12 no-coverage mutants on lines 1-12']), 12);
  assert.equal(
    noCoverageCount([
      '  - `a.mjs` - 7 no-coverage mutants on lines 1',
      '  - `b.mjs` - 105 no-coverage mutants on lines 2',
    ]),
    112,
  );
  assert.equal(noCoverageCount(['5 no-coverage mutants on lines 1']), 0);
  assert.equal(noCoverageCount(['  - x - 5 no-coverage mutants on lines']), 0);
  assert.equal(noCoverageCount(['  - x - a no-coverage mutants on lines 1']), 0);
  assert.equal(noCoverageCount(['  - x - 5 no-coverage mutants on lines 1 -  no-coverage mutants on lines 2']), 5);
});

test('survivorText strips only a leading bullet, with any or no indent', () => {
  assert.equal(
    survivorText([], ['- a.mjs - 1 no-coverage mutants on lines 2']),
    'a.mjs - 1 no-coverage mutants on lines 2',
  );
  assert.equal(survivorText([], ['      - a.mjs']), 'a.mjs');
  assert.equal(
    survivorText([], ['a.mjs - 1 no-coverage mutants on lines 2']),
    'a.mjs - 1 no-coverage mutants on lines 2',
  );
  assert.equal(survivorText([], ['  - a - b - c']), 'a - b - c');
  assert.equal(survivorText([], ['  -a']), '  -a');
});

test('survivorText leaves out an empty part and is empty for an empty list', () => {
  assert.equal(
    survivorText([], ['  - `a.mjs` - 1 no-coverage mutants on lines 2']),
    'a.mjs - 1 no-coverage mutants on lines 2',
  );
  assert.equal(survivorText(['a:1'], []), 'a:1');
  assert.equal(survivorText([], []), '');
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

const anyLines = () => ['x = 1;', 'x = 1;', 'x = 1;'];

test('mergeWaivers unions occurrences of one key and takes the added reason and approver', () => {
  const existing = [wv({ occurrences: [1, 3], reason: 'old' })];
  const added = [wv({ occurrences: [2, 3], reason: 'new', approvedBy: 'mutation-reviewer' })];
  assert.deepEqual(mergeWaivers(existing, added, anyLines), [
    wv({ occurrences: [1, 2, 3], reason: 'new', approvedBy: 'mutation-reviewer' }),
  ]);
  assert.deepEqual(existing[0].occurrences, [1, 3]);
});

test('mergeWaivers drops extra occurrences, vanished lines, and unreadable files', () => {
  const existing = [
    wv({ occurrences: [1, 2] }),
    wv({ source: 'gone' }),
    wv({ file: 'old.mjs' }),
    wv({ diff: 'no', occurrences: [2] }),
  ];
  const linesOf = (file) => (file === 'old.mjs' ? null : ['x = 1;', 'x = 1; ']);
  assert.deepEqual(mergeWaivers(existing, [], linesOf), [wv()]);
});

test('mergeWaivers sorts by file, mutator, source, then diff in code-unit order', () => {
  const sorted = [
    wv({ file: 'Z.mjs' }),
    wv({ mutator: 'Arith', source: 'y' }),
    wv({ diff: 'B' }),
    wv({ diff: 'a' }),
    wv({ source: 'y', diff: 'A' }),
  ];
  const linesOf = () => ['x = 1;', 'y'];
  assert.deepEqual(mergeWaivers([...sorted].reverse(), [], linesOf), sorted);
});

test('waiverFileText orders the keys, indents by 2, and ends in one line feed', () => {
  const shuffled = Object.fromEntries(Object.entries(wv()).reverse());
  assert.equal(waiverFileText([shuffled]), `${JSON.stringify({ waivers: [wv()] }, null, 2)}\n`);
  assert.equal(waiverFileText([]), '{\n  "waivers": []\n}\n');
});

test('waiverBreach accepts a colon that is not a drive prefix', () => {
  assert.equal(waiverBreach(wv({ file: 'src/ab:c.mjs' })), null);
});

test('waiverBreach rejects occurrences where only some entries are integers >= 1', () => {
  assert.equal(waiverBreach(wv({ occurrences: [0, 1] })), '.occurrences is not a non-empty array of integers >= 1');
});

test('waiverBreach allows line breaks in a diff and a mutator', () => {
  assert.equal(waiverBreach(wv({ diff: '{\n}', mutator: 'a\nb' })), null);
});

test('survivorWaiver covers a survivor on the last line of its file', () => {
  assert.deepEqual(survivorWaiver(survivor(2), ['y', 'x = 1;'])?.occurrences, [1]);
});

test('mergeWaivers adds a Waiver whose key is not yet held', () => {
  assert.deepEqual(mergeWaivers([], [wv({ occurrences: [1, 2] })], anyLines), [wv({ occurrences: [1, 2] })]);
});

const permutations = (items) =>
  items.length < 2
    ? [items]
    : items.flatMap((item, i) => permutations(items.toSpliced(i, 1)).map((rest) => [item, ...rest]));

test('changedLines is empty for no paths', () => {
  assert.deepEqual(changedLines([], 'calc'), []);
});

test('changedLines names each path in ascending order and ends with the session line', () => {
  const paths = ['notes.md', '.worktrees/fix/', 'README.md'];
  assert.deepEqual(changedLines(paths, 'calc'), [
    'Changed during the mutation run: .worktrees/fix/',
    'Changed during the mutation run: README.md',
    'Changed during the mutation run: notes.md',
    'If another session made these changes, commit or move them, then rerun /pull-work calc.',
  ]);
  assert.deepEqual(paths, ['notes.md', '.worktrees/fix/', 'README.md']);
});

test('mergeWaivers gives the same sorted result for every input order', () => {
  const sorted = [
    wv({ file: 'Z.mjs', mutator: 'Z', source: 'y', diff: 'z' }),
    wv({ mutator: 'Arith', source: 'y', diff: 'z' }),
    wv({ diff: 'B' }),
    wv({ diff: 'a' }),
    wv({ source: 'y', diff: 'A' }),
  ];
  const linesOf = () => ['x = 1;', 'y'];
  for (const input of permutations(sorted)) assert.deepEqual(mergeWaivers(input, [], linesOf), sorted);
});

const killed = (killedLines, counts = { killed: 2, timeout: 1 }) =>
  killedLinesBreach({ files: ['a', 'b'], counts, killedLines });

test('killedLinesBreach accepts an absent killedLines and one entry per kill and timeout', () => {
  assert.equal(killed(undefined), null);
  assert.equal(killed({ a: [3, 3], b: [9] }), null);
  assert.equal(killed({ a: [1], b: [] }, { killed: 1 }), null);
});

test('killedLinesBreach rejects a wrong shape, key, line, or number of entries', () => {
  const faults = [null, [], [1, 2, 3], 3, { a: 3 }, { c: [1, 2, 3] }, { a: [0, 1, 2] }, { a: [1.5, 1, 2] }];
  for (const value of [...faults, { a: ['1', 2, 3] }, { a: [1, 2] }, { a: [1, 2, 3, 4] }]) {
    assert.equal(killed(value), 'result field killedLines is invalid', JSON.stringify(value));
  }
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

test('killedLinesBreach needs every file of killedLines to be a mutated file', () => {
  const result = { files: ['a'], counts: { killed: 2 }, killedLines: { a: [1], b: [2] } };
  assert.equal(killedLinesBreach(result), 'result field killedLines is invalid');
});

test('a target with no Waiver key is covered by its id only', () => {
  const sets = { reported: new Set(['a']), confirmed: new Set(), keys: new Set([null]) };
  assert.deepEqual(unprovenTargets([{ id: 'a', key: null }], sets), ['a']);
});
