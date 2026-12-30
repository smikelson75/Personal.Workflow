import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  findMisses,
  lockedRemovals,
  parseCard,
  parseDiff,
  retryOf,
  under,
} from '../../core/skills/pull-work/scripts/oracle-edit-core.mjs';

const PHASE = [
  '# Phase',
  '',
  '## S01 - One',
  '',
  '- **Kind:** test-fix',
  '- **Scope:** regression',
  '- **Adds:** R3-05, Q-no-loss',
  '- **Acceptance tests:** `tests/a.test.mjs`, `tests/fixtures/`',
  '',
  '## S02 - Two',
  '',
  '- **Kind:** build',
  '',
].join('\r\n');

const line = (path, sign, n, text) => ({ path, sign, line: n, text });
const misses = (input) =>
  findMisses({
    scope: 'regression',
    paths: ['t'],
    adds: ['R1-01'],
    changed: [],
    lines: [],
    assertRe: /assert/,
    ...input,
  });

test('parseCard reads one Card, with folder paths and the Adds list', () => {
  assert.deepEqual(parseCard(PHASE, 'S01'), {
    kind: 'test-fix',
    scope: 'regression',
    paths: ['tests/a.test.mjs', 'tests/fixtures'],
    adds: ['R3-05', 'Q-no-loss'],
    calls: [],
    bad: [],
    moves: [],
    kept: [],
    badMoves: [],
    retried: false,
  });
});

test('parseCard does not borrow fields from another Card', () => {
  const none = { calls: [], bad: [], moves: [], kept: [], badMoves: [] };
  const empty = { kind: 'build', scope: '', paths: [], adds: [], ...none, retried: false };
  assert.deepEqual(parseCard(PHASE, 'S02'), empty);
  assert.equal(parseCard(PHASE, 'S03'), null);
});

test('parseDiff numbers removed lines by the old file and added lines by the new file', () => {
  const diff = [
    'diff --git a/t/a b.mjs b/t/a b.mjs',
    '--- a/t/a b.mjs\t',
    '+++ b/t/a b.mjs\t',
    '@@ -3,2 +3 @@ function x() {',
    '--- old comment',
    '-two',
    '+++ new',
    '@@ -9,0 +9,2 @@',
    '+nine\r',
    '+ten',
    '\\ No newline at end of file',
    '',
  ].join('\n');
  assert.deepEqual(parseDiff(diff), [
    line('t/a b.mjs', '-', 3, '-- old comment'),
    line('t/a b.mjs', '-', 4, 'two'),
    line('t/a b.mjs', '+', 3, '++ new'),
    line('t/a b.mjs', '+', 9, 'nine'),
    line('t/a b.mjs', '+', 10, 'ten'),
  ]);
});

test('parseDiff keeps the path of a deleted file', () => {
  const diff = 'diff --git a/t/x b/t/x\ndeleted file mode 100644\n--- a/t/x\n+++ /dev/null\n@@ -1 +0,0 @@\n-gone\n';
  assert.deepEqual(parseDiff(diff), [line('t/x', '-', 1, 'gone')]);
});

test('findMisses orders by path then line, with ID misses last', () => {
  const result = misses({
    changed: ['z.mjs'],
    lines: [line('t/b', '-', 2, 'x'), line('t/a', '+', 7, "test('[R9-09] y')"), line('t/a', '-', 1, 'x')],
  });
  assert.deepEqual(result, [
    't/a:1 locked line removed or changed',
    't/a:7 new case tag R9-09 is not in Adds',
    't/b:2 locked line removed or changed',
    "z.mjs outside the Card's Acceptance tests",
    'R1-01 has no new case',
  ]);
});

test('findMisses reports an empty Adds', () => {
  assert.deepEqual(misses({ adds: [] }), ['no Adds line']);
});

test('findMisses accepts a changed path under a Card folder but not a sibling with the same prefix', () => {
  const input = { scope: 'fixture', paths: ['t/fix'], changed: ['t/fix/a', 't/fixture'] };
  assert.deepEqual(misses(input), ["t/fixture outside the Card's Acceptance tests"]);
});

test('findMisses in fixture scope flags only lines matching the assert regex', () => {
  const lines = [line('t/a', '+', 1, 'const x = 1;'), line('t/a', '+', 2, 'assert.ok(x);')];
  assert.deepEqual(misses({ scope: 'fixture', lines }), ['t/a:2 assert line changed']);
});

test('parseCard starts a Card only at a second-level heading and strips backticks from Adds', () => {
  assert.equal(parseCard('### S01 - Sub\n\n- **Kind:** build\n', 'S01'), null);
  const card = parseCard(
    '## S01 - One\n\n- **Adds:** `R3-05`, `Q-no-loss`\n- **Acceptance tests:** `tests/fixtures//`\n',
    'S01',
  );
  assert.deepEqual(card.adds, ['R3-05', 'Q-no-loss']);
  assert.deepEqual(card.paths, ['tests/fixtures']);
});

test('parseDiff reads multi-digit hunk ranges and keeps following file headers out of the hunk', () => {
  const removed = Array.from({ length: 11 }, (_, i) => `-r${i}`);
  const added = Array.from({ length: 12 }, (_, i) => `+a${i}`);
  const diff = [
    '--- a/t/one',
    '+++ b/t/one',
    '@@ -12,11 +34,12 @@',
    ...removed,
    ...added,
    '--- a/t/two',
    '+++ b/t/two',
    '@@ -100 +200 @@',
    '-old',
    '+new',
    '',
  ].join('\n');
  assert.deepEqual(parseDiff(diff), [
    ...removed.map((text, i) => line('t/one', '-', 12 + i, text.slice(1))),
    ...added.map((text, i) => line('t/one', '+', 34 + i, text.slice(1))),
    line('t/two', '-', 100, 'old'),
    line('t/two', '+', 200, 'new'),
  ]);
});

test('parseDiff reads a hunk header only at the start of a line', () => {
  const diff = [
    'diff --git a/t/@@ -1 +1 @@ b/t/@@ -1 +1 @@',
    '--- a/t/@@ -1 +1 @@',
    '+++ b/t/@@ -1 +1 @@',
    '@@ -5 +5 @@',
    '-old',
    '+new',
  ].join('\n');
  assert.deepEqual(parseDiff(diff), [line('t/@@ -1 +1 @@', '-', 5, 'old'), line('t/@@ -1 +1 @@', '+', 5, 'new')]);
});

test('parseDiff does not read the no-newline marker as an added line', () => {
  const diff = '--- a/t/x\n+++ b/t/x\n@@ -1 +1 @@\n-old\n\\ No newline at end of file\n+new\n';
  assert.deepEqual(parseDiff(diff), [line('t/x', '-', 1, 'old'), line('t/x', '+', 1, 'new')]);
});

test('parseDiff takes the sign of a hunk line from its own prefix', () => {
  const diff = '--- a/t/x\n+++ b/t/x\n@@ -1 +1 @@\n+new\n-old\n';
  assert.deepEqual(parseDiff(diff), [line('t/x', '+', 1, 'new'), line('t/x', '-', 1, 'old')]);
});

test('parseDiff strips quotes and line endings from headers but keeps a carriage return inside a line', () => {
  const quoted = '--- "a/t/say x"\n+++ "b/t/say x"\n@@ -0,0 +1 @@\n+a\rb\r\n';
  assert.deepEqual(parseDiff(quoted), [line('t/say x', '+', 1, 'a\rb')]);
  const crlf = '--- a/t/x\r\n+++ b/t/x\r\n@@ -1 +1 @@\r\n-a\r\n+b\r\n';
  assert.deepEqual(parseDiff(crlf), [line('t/x', '-', 1, 'a'), line('t/x', '+', 1, 'b')]);
});

test('parseDiff attributes a hunk with no file header to no file', () => {
  assert.deepEqual(parseDiff('@@ -1 +0,0 @@\n-a'), [line('', '-', 1, 'a')]);
  assert.deepEqual(parseDiff('@@ -0,0 +1 @@\n+b'), [line('', '+', 1, 'b')]);
});

// Git leaves U+2028 raw inside a quoted header; the quotes that belong to the file name must survive it.
test('parseDiff keeps a double quote that is part of a file name holding a line separator', () => {
  const pathOf = (header) => parseDiff(`+++ ${header}\n@@ -0,0 +1 @@\n+a`)[0].path;
  assert.ok(pathOf('"b/ \\"z"').includes('"z'));
  assert.ok(pathOf('"b/\\" "').includes('" '));
});

test('parseDiff spans a U+2028 inside a quoted header and decodes a \\t escape', () => {
  const diff = '+++ "b/a b\\tc"\n@@ -0,0 +1 @@\n+x';
  assert.deepEqual(parseDiff(diff), [line('a b\tc', '+', 1, 'x')]);
});

test('parseDiff decodes every C-style escape git writes in a quoted header', () => {
  const header = String.raw`+++ "b/\\n \" \a \b \f \n \r \t \v \001 \101 \177"`;
  const [added] = parseDiff(`${header}\n@@ -0,0 +1 @@\n+x`);
  assert.equal(added.path, '\\n " \x07 \b \f \n \r \t \v \x01 A \x7f');
});

test('parseDiff treats a header as quoted only when the quotes wrap the whole of it', () => {
  const pathOf = (header) => parseDiff(`+++ ${header}\n@@ -0,0 +1 @@\n+x`)[0].path;
  assert.equal(pathOf('b/say "x"'), 'say "x"');
  assert.ok(pathOf('"b/say" x').endsWith('say" x'));
});

test('findMisses accepts new cases tagged with Adds IDs', () => {
  const lines = [line('t/a', '+', 1, "test('[R147-01] a [R1-12]')"), line('t/a', '+', 2, "test('[Q-no-loss] b')")];
  assert.deepEqual(misses({ adds: ['R147-01', 'R1-12', 'Q-no-loss'], lines }), []);
});

test('findMisses orders paths whichever order they arrive in', () => {
  const expected = [
    "a outside the Card's Acceptance tests",
    "b outside the Card's Acceptance tests",
    "c outside the Card's Acceptance tests",
  ];
  const input = { scope: 'fixture' };
  assert.deepEqual(misses({ ...input, changed: ['a', 'b', 'c'] }), expected);
  assert.deepEqual(misses({ ...input, changed: ['c', 'b', 'a'] }), expected);
});

test('parseCard reads both paths of a field holding a line separator or lone CR, and ignores a ## after U+2028', () => {
  for (const sep of [' ', ' ', '\r']) {
    const text = `## S01 - One\n\n- **Kind:** build\n- **Acceptance tests:** \`a/x\`${sep}\`b/y\`\n`;
    assert.deepEqual(parseCard(text, 'S01').paths, ['a/x', 'b/y']);
  }
  const text = '## S01 - One\n\nProse ## S02 - fake\n\n- **Kind:** build\n- **Acceptance tests:** `t/a`\n';
  const none = { calls: [], bad: [], moves: [], kept: [], badMoves: [] };
  const expected = { kind: 'build', scope: '', paths: ['t/a'], adds: [], ...none, retried: false };
  assert.deepEqual(parseCard(text, 'S01'), expected);
  assert.equal(parseCard(text, 'S02'), null);
});

test('findMisses reports only an ID that opens a case title on an added line', () => {
  const lines = [
    line('t/a', '+', 1, "  const s = '[R9-01] totals';"),
    line('t/a', '+', 2, "  assert.equal(title, '[R9-01] totals');"),
    line('t/a', '+', 3, "it('[R1-01] a', () => {});"),
  ];
  assert.deepEqual(misses({ lines }), []);
  assert.deepEqual(misses({ lines: [line('t/a', '+', 4, '  await t.test(`[R9-01] x`, () => {});')] }), [
    't/a:4 new case tag R9-01 is not in Adds',
    'R1-01 has no new case',
  ]);
});

test('findMisses reads a case title opener with or without spaces and a name, for long and Q tags', () => {
  const openers = [
    ["test( '[R9-01] x', () => {});", 'R9-01'],
    ['[Fact(DisplayName = "[R9-01] x")]', 'R9-01'],
    ['[Fact(DisplayName="[R9-01] x")]', 'R9-01'],
    ["test('[R12-01] x', () => {});", 'R12-01'],
    ["test('[Q-other-case] x', () => {});", 'Q-other-case'],
  ];
  for (const [text, id] of openers) {
    assert.deepEqual(
      misses({ lines: [line('t/a', '+', 1, text)] }),
      [`t/a:1 new case tag ${id} is not in Adds`, 'R1-01 has no new case'],
      text,
    );
  }
});

test('findMisses does not read an opener quoted later in a line as a case title', () => {
  const lines = [line('t/a', '+', 1, `const s = "it('[R9-01] a')";`)];
  assert.deepEqual(misses({ lines }), ['R1-01 has no new case']);
});

test('findMisses accepts a path under any of several Card paths, or equal to one', () => {
  const input = { scope: 'fixture', paths: ['t/a.mjs', 't/fix'], changed: ['t/a.mjs', 't/fix/b'] };
  assert.deepEqual(misses(input), []);
});

const CALL = { path: 'src/a.mjs', from: 'f(a)', to: 'g(a)', fromName: 'f', toName: 'g' };
const callMisses = (input) => misses({ scope: 'call', calls: [CALL], ...input });

test('findMisses in call scope orders path misses with line misses, and the field misses last', () => {
  const result = callMisses({
    changed: ['t/new', 't/none', 't/old', 'z'],
    newFiles: ['t/new'],
    texts: new Map([
      ['t/none', ['gf()', 'fg()']],
      ['t/old', ['f()', '']],
    ]),
    lines: [line('t/new', '+', 1, 'assert(x)'), line('t/old', '-', 1, 'f();')],
    bad: ['x'],
  });
  assert.deepEqual(result, [
    't/new is a new file',
    't/new:1 assert line changed',
    't/none calls no changed function',
    "z outside the Card's Acceptance tests",
    'Changed calls line not usable: x',
  ]);
});

test('findMisses without a usable entry skips the name check but not the new file check', () => {
  const input = { calls: [], changed: ['t/new', 't/old'], newFiles: ['t/new'] };
  assert.deepEqual(callMisses(input), ['t/new is a new file', 'no Changed calls line']);
});

test('findMisses folds letter case only with ignoreCase', () => {
  const input = { scope: 'fixture', paths: ['t/A'], changed: ['t/a'] };
  assert.deepEqual(misses({ ...input, ignoreCase: true }), []);
  assert.deepEqual(misses(input), ["t/a outside the Card's Acceptance tests"]);
});

test('parseCard sees a used retry only on a line that starts with the field', () => {
  const retried = (row) => parseCard(`## S01 - One\n\n${row}\n`, 'S01').retried;
  assert.equal(retried('- **Repair retry:** x'), true);
  assert.equal(retried('Note - **Repair retry:** x'), false);
});

const retry = (input) =>
  retryOf({ id: 'S01', retried: false, removedAsserts: [], editMisses: [], given: [], ...input });
const none = (why) => ({ code: 1, lines: [`Retry: none - ${why}`] });

test('retryOf refuses a used retry first, then names the first removed assert line in path and line order', () => {
  const removedAsserts = [
    { path: 't/b', line: 1 },
    { path: 't/a', line: 10 },
    { path: 't/a', line: 9 },
  ];
  assert.deepEqual(retry({ retried: true, removedAsserts }), none('S01 already had its retry'));
  assert.deepEqual(retry({ removedAsserts }), none('locked assertion line changed: t/a:9'));
});

test('retryOf keeps only tag, lint, format, and exception misses', () => {
  const verdict = (input) => retry(input).lines[0];
  assert.equal(
    verdict({ editMisses: ['t/a:1 new case tag R9-01 is not in Adds', 'R1-01 has no new case'] }),
    'Retry: keep',
  );
  assert.equal(verdict({ given: ['  lint:  a', 'format: b', 'exception: c'] }), 'Retry: keep');
  assert.equal(verdict({ editMisses: ['lint: a'] }), 'Retry: restore');
  assert.equal(verdict({ editMisses: ['t/a is not in Adds'] }), 'Retry: restore');
  assert.equal(verdict({ given: ['lint: a', 'the lint: b'] }), 'Retry: restore');
  assert.deepEqual(retry({}), { code: 3, lines: ['Oracle edit stopped: no miss for S01'] });
});

test('under keeps letter case unless ignoreCase is given', () => {
  assert.equal(under('t/a/b', ['t/a']), true);
  assert.equal(under('t/A', ['t/a']), false);
});

test('findMisses allows a new file under a Card path outside call scope', () => {
  assert.deepEqual(misses({ scope: 'fixture', paths: ['t'], changed: ['t/new'], newFiles: ['t/new'] }), []);
});

test('findMisses reports a missing Changed calls line only without usable and unusable entries', () => {
  assert.deepEqual(callMisses({}), []);
  assert.deepEqual(callMisses({ calls: [], bad: ['x'] }), ['Changed calls line not usable: x']);
});

test('findMisses without calls, bad, or new files has no entry and no new file', () => {
  const input = { scope: 'call', paths: ['Stryker was here'], changed: ['Stryker was here'] };
  assert.deepEqual(misses(input), ['no Changed calls line']);
});

test('retryOf does not keep a path miss that only mentions a new case tag', () => {
  assert.equal(retry({ editMisses: ['t/new case tag x is a new file'] }).lines[0], 'Retry: restore');
});

test('retryOf labels the line by verdict and collapses the white space of a given miss', () => {
  assert.deepEqual(retry({ given: ['lint: a \n  b', 'format: c'] }), {
    code: 0,
    lines: ['Retry: keep', 'Tag retry: S01 - lint: a b; format: c'],
  });
  assert.deepEqual(retry({ editMisses: ['t/a is a new file'] }), {
    code: 0,
    lines: ['Retry: restore', 'Repair retry: S01 - t/a is a new file'],
  });
});

test('parseCard reads the Moves lines into moves, kept, and badMoves', () => {
  const rows = ['  - t/a -> t/u: moves R1-02; stays none', '  - t/b: stays R1-01 - slow', '  - t/c'];
  const card = parseCard(['## S01 - One', '', '- **Moves:**', ...rows, ''].join('\n'), 'S01');
  assert.deepEqual(card.moves, [{ path: 't/a', to: ['t/u'], ids: ['R1-02'], stays: [] }]);
  assert.deepEqual(card.kept, [{ path: 't/b', ids: ['R1-01'], reason: 'slow' }]);
  assert.deepEqual(card.badMoves, ['t/c']);
  assert.deepEqual(card.bad, []);
});

test('findMisses in move scope puts the gaps after the path and line misses', () => {
  const result = misses({
    scope: 'move',
    moves: [{ path: 't/a', to: ['t/u'], ids: ['R1-02'], stays: [] }],
    changed: ['z', 't/a'],
    lines: [line('t/a', '-', 1, 'assert(x)'), line('t/u', '+', 1, 'assert(x)')],
    texts: new Map([['t/a', ['', '']]]),
  });
  assert.deepEqual(result, [
    't/a:1 assert line removed outside the moved cases',
    "z outside the Card's Acceptance tests",
    't/a has no case left and still exists',
    'no case of R1-02 in t/u',
  ]);
});

test('lockedRemovals keeps the removed assert lines, and every removed line without a regex', () => {
  const lines = [line('t/a', '-', 1, 'x'), line('t/a', '-', 2, 'assert(x)'), line('t/a', '+', 3, 'assert(y)')];
  assert.deepEqual(lockedRemovals(lines, { assertRe: /assert/ }), [{ path: 't/a', line: 2 }]);
  assert.deepEqual(lockedRemovals(lines, { assertRe: null }), [
    { path: 't/a', line: 1 },
    { path: 't/a', line: 2 },
  ]);
});

const OLD = 't/a.test.mjs';
const MOVED_BASE = [
  'function helper() {',
  '  assert(1);',
  '}',
  'describe(() => {',
  "  test('[R1-01] stays', () => {",
  '    assert(2);',
  '  });',
  "  test('[R1-02] moves', () => {",
  '    assert(3);',
  '  });',
  '});',
];
const moveEntry = { path: OLD, to: ['t/u.test.mjs'], ids: ['R1-02'], stays: ['R1-01'] };
const removedRows = (...numbers) => numbers.map((n) => line(OLD, '-', n, MOVED_BASE[n - 1]));
const lockedLines = (lines) =>
  lockedRemovals(lines, {
    scope: 'move',
    assertRe: /^\s*assert/,
    moves: [moveEntry],
    texts: new Map([[OLD, [MOVED_BASE.join('\r\n'), null]]]),
  }).map((removal) => removal.line);

test('lockedRemovals in move scope drops the moved cases and a helper that is gone as a whole', () => {
  assert.deepEqual(lockedLines(removedRows(1, 2, 3, 9)), []);
  assert.deepEqual(lockedLines(removedRows(2, 6, 9)), [2, 6]);
  assert.deepEqual(lockedLines([line('t/other', '-', 1, 'assert(x)')]), [1]);
});

test('findMisses in move scope reads no line of a path that is a miss as a whole', () => {
  const result = misses({
    scope: 'move',
    paths: ['t'],
    moves: [moveEntry],
    changed: ['t/u.test.mjs'],
    lines: [line('t/u.test.mjs', '+', 1, 'const x = 1;')],
    texts: new Map([
      [OLD, [MOVED_BASE.join('\n'), null]],
      ['t/u.test.mjs', [null, "test('[R1-02] moves', () => {});"]],
    ]),
  });
  assert.deepEqual(result, ['t/u.test.mjs is no file whose cases move', `${OLD} has no case of R1-01`]);
});

const caseOf = (id) => `test('[${id}] a', () => {\n  assert(1);\n});\n`;
const movedFrom = (path, to) => ({ path, to, ids: ['R1-02'], stays: [] });
const sharedMisses = (moves, files) => misses({ scope: 'move', moves, texts: new Map(Object.entries(files)) });

test('findMisses counts an ID over the entries that a chain of shared unit suites joins', () => {
  const moves = [movedFrom('t/a', ['t/u']), movedFrom('t/b', ['t/v']), movedFrom('t/c', ['t/u', 't/v'])];
  const one = [null, caseOf('R1-02')];
  const gone = [caseOf('R1-02'), null];
  const files = { 't/a': gone, 't/b': gone, 't/c': gone, 't/u': one, 't/v': one };
  assert.deepEqual(sharedMisses(moves, files), ['R1-02 had 3 cases and has 2']);
  assert.deepEqual(sharedMisses(moves.slice(0, 2), files), []);
});

test('findMisses counts a shared suite once in any letter case with ignoreCase', () => {
  const moves = [movedFrom('t/a', ['t/u']), movedFrom('t/b', ['t/U'])];
  const gone = [caseOf('R1-02'), null];
  const one = [null, caseOf('R1-02')];
  const texts = new Map([
    ['t/a', gone],
    ['t/b', gone],
    ['t/u', one],
    ['t/U', one],
  ]);
  assert.deepEqual(misses({ scope: 'move', moves, texts, ignoreCase: true }), ['R1-02 had 2 cases and has 1']);
  assert.deepEqual(misses({ scope: 'move', moves, texts }), []);
});

test('findMisses names a lost unlisted case before an emptied file and the unit gaps', () => {
  const moves = [movedFrom('t/a', ['t/u'])];
  const files = { 't/a': [caseOf('R1-02') + caseOf('R1-04'), ''] };
  assert.deepEqual(sharedMisses(moves, files), [
    't/a has no case of R1-04',
    't/a has no case left and still exists',
    'no case of R1-02 in t/u',
  ]);
});

// The removed lines of `rows` that stay locked when the lines `drop` are removed and no other line.
const lockedOf = (rows, drop) =>
  lockedRemovals(
    drop.map((n) => line(OLD, '-', n, rows[n - 1])),
    { scope: 'move', assertRe: /assert/, moves: [moveEntry], texts: new Map([[OLD, [rows.join('\n'), null]]]) },
  ).map((removal) => removal.line);

const NESTED_CASES = [
  'describe(() => {',
  "  test('[R1-01] stays', () => {",
  '  });',
  "  test('[R1-02] moves', () => {",
  '  });',
  '});',
];

test('lockedRemovals in move scope reads a removed declaration line as the header of its own helper', () => {
  const headers = [
    'function assertA() {}',
    'async function assertB() {}',
    'const assertC = 1;',
    'let assertD;',
    'var assertE;',
    'class AssertF {} // assert',
    'def assert_g(): pass',
    'export const assertH = 1;',
    'export default function assertI() {}',
    'export  const assertJ = 1;',
    'export default  function assertK() {}',
    'async  function assertL() {}',
  ];
  const rows = [...headers, ...NESTED_CASES];
  for (let n = 1; n <= headers.length; n += 1) assert.deepEqual(lockedOf(rows, [n]), []);
});

test('lockedRemovals in move scope keeps a removed statement that is no declaration', () => {
  const rows = [
    'const kept = 1;',
    'assert(kept);',
    'for (const x of y) assert(x);',
    'constant(assert);',
    ...NESTED_CASES,
  ];
  assert.deepEqual(lockedOf(rows, [2]), [2]);
  assert.deepEqual(lockedOf(rows, [3]), [3]);
  assert.deepEqual(lockedOf(rows, [4]), [4]);
});

test('lockedRemovals in move scope keeps a declaration line inside a helper whose header line stays', () => {
  const rows = [
    'function helper(a, {',
    '  b,',
    '}) {',
    '  const first = assert(a);',
    '  if (b) {',
    '  }',
    '}',
    ...NESTED_CASES,
  ];
  assert.deepEqual(lockedOf(rows, [4]), [4]);
});

test('lockedRemovals in move scope drops a one-line method helper of a class that stays', () => {
  const path = 't/test_a.py';
  const rows = [
    'class TestSum:',
    '    def assert_total(self): pass',
    '',
    '    @case("[R1-01] stays")',
    '    def test_stays(self): pass',
  ];
  const removals = lockedRemovals([line(path, '-', 2, rows[1])], {
    scope: 'move',
    assertRe: /assert/,
    moves: [{ ...moveEntry, path }],
    texts: new Map([[path, [rows.join('\n'), null]]]),
  });
  assert.deepEqual(removals, []);
});

const moved = { path: 't/a.test.mjs', to: ['t/u'], ids: ['R1-02'], stays: [] };
const moveRun = (entry, texts, more = {}) =>
  misses({ scope: 'move', moves: [entry], texts: new Map(Object.entries(texts)), ...more });

test('findMisses in move scope lets a moved file gain only blank lines and imports', () => {
  const added = (text) =>
    moveRun(
      moved,
      { [moved.path]: ['', null], 't/u': [null, caseOf('R1-02')] },
      { lines: [line(moved.path, '+', 1, text)] },
    );
  for (const text of ['  from a import b', '   ']) assert.deepEqual(added(text), [], text);
  assert.deepEqual(added('run(); // import'), [`${moved.path}:1 line added`]);
});

test('findMisses in move scope takes an old file without any text as a file without cases', () => {
  assert.deepEqual(moveRun(moved, { 't/u': [null, caseOf('R1-02')] }), []);
});

const changedOf = (before, after) =>
  moveRun({ ...moved, ids: [], stays: ['R1-01'] }, { [moved.path]: [before, after], 't/u': [null, caseOf('R1-01')] });
const CHANGED = [`case of R1-01 changed in ${moved.path}`];
const body = (rows) => `test('[R1-01] a', () => {\n${rows}\n});\n`;
const [ONE_CALL, TWO_CALL, THREE_CALL] = ['  one();', '  two();', '  three();'].map(body);

test('findMisses in move scope compares the lines of a staying case, not only its characters', () => {
  assert.deepEqual(changedOf(body('  x = 1 +\n2;'), body('  x = 1 \n+2;')), CHANGED);
  assert.deepEqual(changedOf(body('  // a\rb'), body('  // ab')), CHANGED);
  assert.deepEqual(changedOf(body('  run();').replaceAll('\n', '\r\n'), body('  run();')), []);
});

test('findMisses in move scope locks every case of a staying ID', () => {
  assert.deepEqual(changedOf(ONE_CALL + TWO_CALL, ONE_CALL), CHANGED);
  assert.deepEqual(changedOf(ONE_CALL, ONE_CALL + TWO_CALL), CHANGED);
  assert.deepEqual(changedOf(ONE_CALL + TWO_CALL, ONE_CALL + THREE_CALL), CHANGED);
});

test('findMisses in move scope lets a moving and staying ID lose cases but not change one', () => {
  const entry = { ...moved, ids: ['R1-01'], stays: ['R1-01'] };
  const run = (after) => moveRun(entry, { [moved.path]: [ONE_CALL + TWO_CALL, after], 't/u': [null, TWO_CALL] });
  assert.deepEqual(run(ONE_CALL), []);
  assert.deepEqual(run(ONE_CALL + THREE_CALL), CHANGED);
});

const goneFile = (count) => [caseOf('R1-02').repeat(count), null];
const newSuite = [null, caseOf('R1-02')];

test('findMisses counts entries without a common unit suite apart', () => {
  const moves = [movedFrom('t/a', ['t/u']), movedFrom('t/b', ['t/v'])];
  const files = { 't/a': goneFile(2), 't/b': goneFile(2), 't/u': newSuite, 't/v': newSuite };
  assert.deepEqual(sharedMisses(moves, files), ['R1-02 had 2 cases and has 1']);
});

test('findMisses joins two unit suites through one shared suite only', () => {
  const moves = [movedFrom('t/a', ['t/u']), movedFrom('t/c', ['t/u', 't/v']), movedFrom('t/b', ['t/v'])];
  const files = { 't/a': goneFile(1), 't/b': goneFile(1), 't/c': goneFile(1), 't/u': newSuite, 't/v': newSuite };
  assert.deepEqual(sharedMisses(moves, files), ['R1-02 had 3 cases and has 2']);
});

test('findMisses leaves an entry that does not move the ID out of its count', () => {
  const other = { path: 't/b', to: ['t/u'], ids: ['R1-03'], stays: ['R1-02'] };
  const files = {
    't/a': goneFile(2),
    't/b': [caseOf('R1-02') + caseOf('R1-03'), caseOf('R1-02')],
    't/u': [null, caseOf('R1-02') + caseOf('R1-03')],
  };
  assert.deepEqual(sharedMisses([movedFrom('t/a', ['t/u']), other], files), ['R1-02 had 2 cases and has 1']);
});

test('findMisses counts only the whole set once a later entry joins it', () => {
  const moves = [movedFrom('t/a', ['t/u']), movedFrom('t/c', ['t/u']), movedFrom('t/d', ['t/u', 't/w'])];
  const files = { 't/a': goneFile(1), 't/c': goneFile(1), 't/d': goneFile(0), 't/u': newSuite, 't/w': newSuite };
  assert.deepEqual(sharedMisses(moves, files), []);
});

test('findMisses names one entry that lost a case although its set lost none', () => {
  const moves = [movedFrom('t/a', ['t/u']), movedFrom('t/b', ['t/u', 't/w'])];
  const files = { 't/a': goneFile(2), 't/b': goneFile(0), 't/u': newSuite, 't/w': newSuite };
  assert.deepEqual(sharedMisses(moves, files), ['R1-02 had 2 cases and has 1']);
});

test('findMisses counts no case in a unit suite without a text', () => {
  const moves = [movedFrom('t/a', ['t/u', 't/none'])];
  assert.deepEqual(sharedMisses(moves, { 't/a': goneFile(1), 't/u': newSuite }), []);
});

test('findMisses names a lost unlisted case after the lost staying ones and before the unit gaps', () => {
  const entry = { ...moved, stays: ['R1-01'] };
  const texts = { [moved.path]: [caseOf('R1-01') + caseOf('R1-02') + caseOf('R1-04'), ''] };
  const lost = [`${moved.path} has no case of R1-01`, `${moved.path} has no case of R1-04`];
  assert.deepEqual(moveRun(entry, texts), [...lost, 'no case of R1-02 in t/u']);
  assert.deepEqual(moveRun(entry, { ...texts, 't/u': newSuite }), lost);
});

test('findMisses in move scope without any Moves field reports the path and the missing line', () => {
  assert.deepEqual(misses({ scope: 'move', changed: ['t/a'] }), ['t/a is no file whose cases move', 'no Moves line']);
});

test('findMisses reads no line of a moved file that lies outside the Card paths', () => {
  const result = moveRun(
    moved,
    { [moved.path]: ['', null], 't/u': newSuite },
    { paths: ['z'], changed: [moved.path], lines: [line(moved.path, '+', 1, 'const x = 1;')] },
  );
  assert.deepEqual(result, [`${moved.path} outside the Card's Acceptance tests`]);
});

test('findMisses outside move scope reads the lines of a path with any name', () => {
  const lines = [line('Stryker was here', '+', 1, 'assert(x)')];
  assert.deepEqual(misses({ scope: 'fixture', lines }), ['Stryker was here:1 assert line changed']);
});

const CASES_AT_4 = NESTED_CASES.map((row) => `  ${row}`);

test('lockedRemovals in move scope finds the helper above a removed declaration', () => {
  const inHelper = ['function helper() {', '  const first = assert(1);', '}', ...NESTED_CASES];
  assert.deepEqual(lockedOf(inHelper, [2]), [2]);
  const afterCloser = ['  function helper(a, {', '    b,', '  }) {', '    const first = assert(a);', '  }'];
  assert.deepEqual(lockedOf([...afterCloser, ...CASES_AT_4], [4]), [4]);
  const afterBlank = ['  function helper() {', ' ', '    const first = assert(1);', '  }'];
  assert.deepEqual(lockedOf([...afterBlank, ...CASES_AT_4], [3]), [3]);
});

test('lockedRemovals in move scope drops a removed declaration without a kept helper around it', () => {
  const alone = ['  const a = assert(1);', ...NESTED_CASES];
  assert.deepEqual(lockedOf(alone, [1]), []);
  const beforeOther = ['  const a = assert(1);', 'function next() {}', ...NESTED_CASES];
  assert.deepEqual(lockedOf(beforeOther, [1]), []);
  const sibling = ['  const kept = 1;', '  const a = assert(1);', ...NESTED_CASES];
  assert.deepEqual(lockedOf(sibling, [2]), []);
  const inCall = ['run(() => {', '  const a = assert(1);', '});', ...NESTED_CASES];
  assert.deepEqual(lockedOf(inCall, [2]), []);
  const goneHelper = ['function helper() {', '  const kept = 1;', '  const a = assert(1);', '}', ...NESTED_CASES];
  assert.deepEqual(lockedOf(goneHelper, [1, 3]), []);
});

test('lockedRemovals in move scope judges a statement by the nearest line at the case depth or above it', () => {
  const gone = (row) => ['function helper() {', row, '  assert(1);', '}', ...NESTED_CASES];
  assert.deepEqual(lockedOf(gone('  '), [1, 3]), []);
  assert.deepEqual(lockedOf(gone('      deeper();'), [1, 3]), []);
  assert.deepEqual(lockedOf(gone('  run();'), [1, 3]), [3]);
  const second = ['run();', 'function helper() {', '  assert(1);', '}', ...NESTED_CASES];
  assert.deepEqual(lockedOf(second, [2, 3]), []);
  const longCase = ['function helper() {', '    a();', '  assert(1);', '}', 'describe(() => {'];
  const longRows = [...longCase, "  test('[R1-01] stays', () => {", '    b();', '    c();', '  });', '});'];
  assert.deepEqual(lockedOf(longRows, [1, 3]), []);
});

test('lockedRemovals in move scope counts only removed lines of the old file as removed', () => {
  const rows = ['function helper() {', '  const a = assert(1);', '}', ...NESTED_CASES];
  const texts = new Map([[OLD, [rows.join('\n'), null]]]);
  const options = { scope: 'move', assertRe: /assert/, moves: [moveEntry], texts };
  const own = line(OLD, '-', 2, rows[1]);
  const elsewhere = line('t/other', '-', 1, 'assert(x)');
  assert.deepEqual(lockedRemovals([own, elsewhere], options), [
    { path: OLD, line: 2 },
    { path: 't/other', line: 1 },
  ]);
  assert.deepEqual(lockedRemovals([own, line(OLD, '+', 1, 'assert(y)')], options), [{ path: OLD, line: 2 }]);
});

test('lockedRemovals in move scope reads the last line of a case as part of it', () => {
  const rows = ['describe(() => {', "  test('[R1-02] moves', () => assert(1));", '});'];
  assert.deepEqual(lockedOf(rows, [2]), []);
});

test('lockedRemovals in move scope locks a line of a staying case nested in a moved one', () => {
  const inner = ["  test('[R1-01] stays', () => {", '    assert(1);', '  });'];
  const rows = ["test('[R1-02] moves', () => {", ...inner, '});'];
  assert.deepEqual(lockedOf(rows, [3]), [3]);
});

test('lockedRemovals in move scope drops a case of a moving and staying ID that stayed unchanged', () => {
  const texts = new Map([[OLD, [caseOf('R1-01').repeat(2), caseOf('R1-01')]]]);
  const moves = [{ ...moveEntry, ids: ['R1-01'] }];
  const removal = line(OLD, '-', 5, '  assert(1);');
  assert.deepEqual(lockedRemovals([removal], { scope: 'move', assertRe: /assert/, moves, texts }), []);
});

test('lockedRemovals matches letter case by default, and reads Moves only in move scope', () => {
  const texts = new Map([[OLD, [MOVED_BASE.join('\n'), null]]]);
  const options = { assertRe: /assert/, moves: [moveEntry], texts };
  const other = [line('t/A.test.mjs', '-', 9, 'assert(3);')];
  assert.deepEqual(lockedRemovals(other, { ...options, scope: 'move' }), [{ path: 't/A.test.mjs', line: 9 }]);
  assert.deepEqual(lockedRemovals(removedRows(9), { ...options, scope: 'regression' }), [{ path: OLD, line: 9 }]);
});

test('lockedRemovals in move scope locks a removed line of an old file without any text', () => {
  const options = { scope: 'move', assertRe: /assert/, moves: [moveEntry] };
  assert.deepEqual(lockedRemovals([line(OLD, '-', 1, 'assert(x)')], options), [{ path: OLD, line: 1 }]);
});
