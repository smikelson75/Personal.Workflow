import assert from 'node:assert/strict';
import { test } from 'node:test';

const edit = await import('../../../../skills/pull-work/scripts/oracle-edit-core.mjs').catch(() => ({}));

const OLD = 'tests/calc/p01-s01.test.mjs';
const SUITE = 'tests/calc/unit/p04-s03.test.mjs';
const KEPT = 'tests/calc/p01-s03.test.mjs';
const NEW = 'tests/calc/unit/new.test.mjs';
const ASSERT_RE = /^\s*assert|\btest\(/;

const TOP = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "import { count, total } from '../../src/total.mjs';",
  '',
];
// The helper of the staying case R1-01.
const SAME = [
  'function same(actual, expected) {',
  "  assert.equal(typeof actual, 'number');",
  '  assert.equal(actual, expected);',
  '}',
  '',
];
// The helper that only the moved cases use.
const COUNTED = ['function counted(items, expected) {', '  assert.equal(count(items), expected);', '}', ''];
const STAYING = [
  "test('[R1-01] one item is its own total', () => {",
  '  const items = [1];',
  '  const sum = total(items);',
  '  same(sum, 1);',
  '  assert.equal(sum, 1);',
  '});',
  '',
];
const SECOND = [
  "test('[R1-02] two items are added', () => {",
  '  const sum = total([1, 2]);',
  '  counted([1, 2], 2);',
  '  assert.equal(sum, 3);',
  '});',
  '',
];
const THIRD = [
  "test('[R1-03] no item gives zero', () => {",
  '  const sum = total([]);',
  '  counted([], 0);',
  '  assert.equal(sum, 0);',
  '});',
];
const BASE = [...TOP, ...SAME, ...COUNTED, ...STAYING, ...SECOND, ...THIRD];

const SUITE_LINES = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  '// Logic cases of the total.',
  "import { total } from '../../../src/total.mjs';",
  '',
  "test('[R1-02] two items are added', () => {",
  '  const sum = total([1, 2]);',
  '  assert.equal(sum, 3);',
  '});',
  '',
  "test('[R1-03] no item gives zero', () => {",
  '  const sum = total([]);',
  '  assert.equal(sum, 0);',
  '});',
];
const SUITE_COMMENT = 3;

const fileText = (rows) => `${rows.join('\n')}\n`;

// The line numbers of a block, or of one of its lines, in BASE.
const numbersOf = (block) => block.map((_, index) => BASE.indexOf(block[0]) + 1 + index);
const lineOf = (row) => BASE.indexOf(row) + 1;

// The import that only the moved cases needed loses `count`; COUNTED and both moved cases go.
const IMPORT_LINE = 3;
const NARROWED = "import { total } from '../../src/total.mjs';";
const MOVED_LINES = [...numbersOf(COUNTED), ...numbersOf(SECOND), ...numbersOf(THIRD)];

// A draft of `rows`: the text now, and the removed and added lines as parseDiff gives them.
// `drop` holds old line numbers, `swap` maps one to its new text, `add` maps one to the lines put after it.
function draft(path, rows, { drop = [], swap = {}, add = {} }) {
  const now = [];
  const lines = [];
  const put = (text) => {
    now.push(text);
    lines.push({ path, sign: '+', line: now.length, text });
  };
  rows.forEach((text, index) => {
    const line = index + 1;
    const swapped = Object.hasOwn(swap, line);
    if (swapped || drop.includes(line)) lines.push({ path, sign: '-', line, text });
    if (swapped) put(swap[line]);
    else if (!drop.includes(line)) now.push(text);
    for (const extra of add[line] ?? []) put(extra);
  });
  return { now: fileText(now), lines };
}

// The right draft of the old file, with the further changes of one case.
function moved({ drop = [], swap = {}, add = {} } = {}) {
  return draft(OLD, BASE, {
    drop: [...MOVED_LINES, ...drop],
    swap: { [IMPORT_LINE]: NARROWED, ...swap },
    add,
  });
}

const ENTRY = { path: OLD, to: [SUITE], ids: ['R1-02', 'R1-03'], stays: ['R1-01'] };

function input({ old = moved(), suite, more = {} } = {}) {
  return {
    scope: 'move',
    paths: [OLD, SUITE],
    adds: [],
    calls: [],
    bad: [],
    moves: [ENTRY],
    kept: [],
    badMoves: [],
    changed: suite === undefined ? [OLD] : [OLD, SUITE],
    lines: [...old.lines, ...(suite?.lines ?? [])],
    assertRe: ASSERT_RE,
    newFiles: [],
    texts: new Map([
      [OLD, [fileText(BASE), old.now]],
      [SUITE, [fileText(SUITE_LINES), suite?.now ?? fileText(SUITE_LINES)]],
    ]),
    ignoreCase: false,
    ...more,
  };
}

function assertMisses(given, expected) {
  const got = edit.findMisses(given);
  assert.deepEqual(got, expected);
}

test('[R220-05] a draft that only removes the moved cases, their import name, and their helper has no miss', () => {
  assertMisses(input(), []);
  // An added blank line and an added import line are no miss.
  const other = moved({ add: { 2: ["import { join } from 'node:path';", ''] } });
  assertMisses(input({ old: other }), []);
});

test('[R220-05] a changed staying case is a miss', () => {
  const changedCase = [`case of R1-01 changed in ${OLD}`];
  const shorter = moved({ drop: [lineOf('  const items = [1];')] });
  assertMisses(input({ old: shorter }), changedCase);
  const rewritten = moved({ swap: { [lineOf('  const items = [1];')]: '  const items = [2];' } });
  const at = rewritten.now.split('\n').indexOf('  const items = [2];') + 1;
  assertMisses(input({ old: rewritten }), [`${OLD}:${at} line added`, ...changedCase]);
});

test('[R220-05] an added line that is no import is a miss', () => {
  const old = moved({ add: { 4: ['const extra = 1;'] } });
  const at = old.now.split('\n').indexOf('const extra = 1;') + 1;
  assertMisses(input({ old }), [`${OLD}:${at} line added`]);
});

test('[R220-05] an assert line removed from a helper that stays is a miss', () => {
  const at = lineOf("  assert.equal(typeof actual, 'number');");
  const old = moved({ drop: [at] });
  assertMisses(input({ old }), [`${OLD}:${at} assert line removed outside the moved cases`]);
});

test('[R220-05] a changed file whose cases do not move is a miss', () => {
  const suite = draft(SUITE, SUITE_LINES, { drop: [SUITE_COMMENT] });
  assertMisses(input({ suite }), [`${SUITE} is no file whose cases move`]);
  const keptRows = ['// A command case.', "test('[R1-07] a command keeps the connection', () => {});"];
  const kept = draft(KEPT, keptRows, { drop: [1] });
  const withKept = input({
    more: {
      paths: [OLD, SUITE, KEPT],
      kept: [{ path: KEPT, ids: ['R1-07'], reason: 'connection between two commands' }],
      changed: [OLD, KEPT],
      lines: [...moved().lines, ...kept.lines],
    },
  });
  assertMisses(withKept, [`${KEPT} is no file whose cases move`]);
  const added = "import { total } from '../../../src/total.mjs';";
  const withNew = input({
    more: {
      paths: [OLD, SUITE, NEW],
      changed: [OLD, NEW],
      newFiles: [NEW],
      lines: [...moved().lines, { path: NEW, sign: '+', line: 1, text: added }],
    },
  });
  assertMisses(withNew, [`${NEW} is no file whose cases move`]);
});

test('[R220-05] a Card with no Moves line or with an unusable one is a miss', () => {
  const untouched = { moves: [], changed: [], lines: [], texts: new Map() };
  assertMisses(input({ more: untouched }), ['no Moves line']);
  const bad = 'tests/calc/p01-s03.test.mjs: stays R1-07 - ';
  assertMisses(input({ more: { badMoves: [bad] } }), [`Moves line not usable: ${bad}`]);
});

const CASED = 'tests/calc/P01-S01.test.mjs';

test('[R220-06] a path in another letter case is the Card path only with ignoreCase', () => {
  const old = moved();
  const lines = old.lines.map((row) => ({ ...row, path: CASED }));
  assertMisses(input({ old, more: { changed: [CASED], lines, ignoreCase: true } }), []);
  // No lines here: the path is the only fault.
  const outside = input({ old, more: { changed: [CASED], lines: [] } });
  assertMisses(outside, [`${CASED} outside the Card's Acceptance tests`]);
});

// A second case of R1-02, so the old file holds two at the base.
const TWIN = [
  "test('[R1-02] a command prints the sum', () => {",
  '  const shown = String(total([1, 2]));',
  "  assert.equal(shown, '3');",
  '});',
  '',
];
const TWIN_BASE = [...TOP, ...SAME, ...COUNTED, ...STAYING, ...SECOND, ...TWIN, ...THIRD];

const twinNumbers = (block) => block.map((_, index) => TWIN_BASE.indexOf(block[0]) + 1 + index);

// The input for a draft of TWIN_BASE that drops the helper of the moved cases, the given blocks, and `drop`.
function twinInput({ blocks, stays, drop = [] }) {
  const old = draft(OLD, TWIN_BASE, {
    drop: [...[COUNTED, ...blocks].flatMap(twinNumbers), ...drop],
    swap: { [IMPORT_LINE]: NARROWED },
  });
  const texts = new Map([
    [OLD, [fileText(TWIN_BASE), old.now]],
    [SUITE, [fileText(SUITE_LINES), fileText(SUITE_LINES)]],
  ]);
  return input({ old, more: { moves: [{ ...ENTRY, stays }], texts } });
}

// R1-02 stands under `moves` and under `stays`: its first case moves and its command case stays.
const BOTH = { blocks: [SECOND, THIRD], stays: ['R1-01', 'R1-02'] };

test('[R220-06] an ID under both lists with one case moved and the other unchanged has no miss', () => {
  assertMisses(twinInput(BOTH), []);
});

test('[R220-06] a changed staying case of an ID under both lists is a miss', () => {
  const line = TWIN_BASE.indexOf('  const shown = String(total([1, 2]));') + 1;
  assertMisses(twinInput({ ...BOTH, drop: [line] }), [`case of R1-02 changed in ${OLD}`]);
});

test('[R220-06] two old cases of a moved ID and one new case are a miss', () => {
  const given = twinInput({ blocks: [SECOND, TWIN, THIRD], stays: ['R1-01'] });
  assertMisses(given, ['R1-02 had 2 cases and has 1']);
});

// One case of `id` that asserts the total of one number.
const oneCase = (id, value) => [
  `test('[${id}] the total of ${value}', () => {`,
  `  const sum = total([${value}]);`,
  `  assert.equal(sum, ${value});`,
  '});',
  '',
];
// R1-04 stands in the old file and under no list of the Moves line.
const UNLISTED = oneCase('R1-04', 4);
const UNLISTED_BASE = [...TOP, ...oneCase('R1-01', 1), ...oneCase('R1-02', 2), ...UNLISTED];
const UNLISTED_ENTRY = { path: OLD, to: [SUITE], ids: ['R1-02'], stays: ['R1-01'] };
const TWO_LEFT = [...TOP, ...oneCase('R1-02', 2), ...UNLISTED];

// The line numbers of the `count` rows of `rows` from the row `first` on.
const rowNumbers = (rows, first, count) => {
  const start = rows.indexOf(first) + 1;
  return Array.from({ length: count }, (_, index) => start + index);
};
const caseNumbers = (rows, id, value) => {
  const block = oneCase(id, value);
  return rowNumbers(rows, block[0], block.length);
};

// The input for a draft of UNLISTED_BASE that drops the lines `drop`.
function unlistedInput(drop) {
  const old = draft(OLD, UNLISTED_BASE, { drop });
  const unitText = fileText(SUITE_LINES);
  const texts = new Map([
    [OLD, [fileText(UNLISTED_BASE), old.now]],
    [SUITE, [unitText, unitText]],
  ]);
  return input({ old, more: { moves: [UNLISTED_ENTRY], texts } });
}

// The draft that deletes the whole file `path` of `rows`, and its texts at the base and now.
function deleted(path, rows) {
  const every = rows.map((_, index) => index + 1);
  const { lines } = draft(path, rows, { drop: every });
  return { lines, texts: [fileText(rows), null] };
}

test('[R220-18] one new case for two old cases of an ID in two files is a miss', () => {
  const first = 'tests/calc/a.test.mjs';
  const second = 'tests/calc/b.test.mjs';
  const unit = 'tests/calc/unit/u.test.mjs';
  const rows = [...TOP, ...oneCase('R1-02', 2)];
  const unitText = fileText(SUITE_LINES);
  const one = deleted(first, rows);
  const two = deleted(second, rows);
  const entry = { to: [unit], ids: ['R1-02'], stays: [] };
  const given = input({
    more: {
      paths: [first, second, unit],
      moves: [
        { ...entry, path: first },
        { ...entry, path: second },
      ],
      changed: [first, second],
      lines: [...one.lines, ...two.lines],
      texts: new Map([
        [first, one.texts],
        [second, two.texts],
        [unit, [unitText, unitText]],
      ]),
    },
  });
  assertMisses(given, ['R1-02 had 2 cases and has 1']);
});

test('[R220-20] a removed case that the Moves line does not list is a miss and a locked removal', () => {
  const drop = [...caseNumbers(UNLISTED_BASE, 'R1-02', 2), ...caseNumbers(UNLISTED_BASE, 'R1-04', 4)];
  const given = unlistedInput(drop);
  assertMisses(given, [`${OLD} has no case of R1-04`]);
  const removals = edit.lockedRemovals(given.lines, given);
  const locked = [UNLISTED[0], UNLISTED[2]].map((row) => ({ path: OLD, line: UNLISTED_BASE.indexOf(row) + 1 }));
  assert.deepEqual(removals, locked);
});

test('[R220-21] a changed case that the Moves line does not list is a miss', () => {
  const assertLine = UNLISTED_BASE.indexOf(UNLISTED[2]) + 1;
  const given = unlistedInput([...caseNumbers(UNLISTED_BASE, 'R1-02', 2), assertLine]);
  assertMisses(given, [`case of R1-04 changed in ${OLD}`]);
});

test('[R220-22] a deleted file with a case that the Moves line does not list is a miss', () => {
  const gone = deleted(OLD, TWO_LEFT);
  const unitText = fileText(SUITE_LINES);
  const given = input({
    more: {
      moves: [{ ...UNLISTED_ENTRY, stays: [] }],
      lines: gone.lines,
      texts: new Map([
        [OLD, gone.texts],
        [SUITE, [unitText, unitText]],
      ]),
    },
  });
  assertMisses(given, [`${OLD} has no case of R1-04`]);
});

// A helper on one line: its header matches ASSERT_RE, and only the moved case calls it.
const ONE_LINE = 'const isTotal = (text) => /^total/.test(text);';
const KEPT_IMPORT = "import { total } from '../../src/total.mjs';";
const ONE_LINE_HEAD = [...TOP.slice(0, 2), KEPT_IMPORT, '', ONE_LINE, ''];
const ONE_LINE_MOVED = [
  "test('[R1-02] the sum is shown as a total', () => {",
  '  const shown = `total ${total([1, 2])}`;',
  '  assert.ok(isTotal(shown));',
  '});',
];

// The input for a draft of `rows` that drops the helper line, the moved case, and the lines `drop`.
function oneLineInput(rows, drop = []) {
  const movedRows = rowNumbers(rows, ONE_LINE_MOVED[0], ONE_LINE_MOVED.length);
  const old = draft(OLD, rows, { drop: [rows.indexOf(ONE_LINE) + 1, ...movedRows, ...drop] });
  const unitText = fileText(SUITE_LINES);
  const texts = new Map([
    [OLD, [fileText(rows), old.now]],
    [SUITE, [unitText, unitText]],
  ]);
  return input({ old, more: { moves: [UNLISTED_ENTRY], texts } });
}

test('[R220-17] a helper removed as a whole is no miss when its header line matches the assert regex', () => {
  const helperOnly = oneLineInput([...ONE_LINE_HEAD, ...oneCase('R1-01', 1), ...ONE_LINE_MOVED]);
  assertMisses(helperOnly, []);
  const helperRemovals = edit.lockedRemovals(helperOnly.lines, helperOnly);
  assert.deepEqual(helperRemovals, []);
  // A top-level assert statement is no helper: its removal still counts.
  const statement = 'assert.ok(true);';
  const rows = [...ONE_LINE_HEAD, ...oneCase('R1-01', 1), statement, '', ...ONE_LINE_MOVED];
  const line = rows.indexOf(statement) + 1;
  const withStatement = oneLineInput(rows, [line]);
  assertMisses(withStatement, [`${OLD}:${line} assert line removed outside the moved cases`]);
  const statementRemovals = edit.lockedRemovals(withStatement.lines, withStatement);
  assert.deepEqual(statementRemovals, [{ path: OLD, line }]);
});

test('[R220-30] a removed assert line of a staying case counts when two openers share one line', () => {
  const path = 't/a.py';
  const moves = [{ path, to: ['t/unit/b.py'], ids: ['R1-02'], stays: ['R1-01'] }];
  const now = 'it("[R1-01] a", assert 9)';
  // A lone CR, U+2028, and U+2029 are no `\n`, so both cases of the old file stand on row 1.
  for (const lineEnd of ['\r', '\u2028', '\u2029']) {
    const old = `it("[R1-01] a", assert 1)${lineEnd}it("[R1-02] b", assert 2)`;
    const lines = [
      { path, sign: '-', line: 1, text: old },
      { path, sign: '+', line: 1, text: now },
    ];
    const texts = new Map([[path, [`${old}\n`, `${now}\n`]]]);
    const got = edit.lockedRemovals(lines, { scope: 'move', assertRe: /assert/, moves, texts, ignoreCase: false });
    assert.deepEqual(got, [{ path, line: 1 }]);
  }
});
