import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  findMisses,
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
    retried: false,
  });
});

test('parseCard does not borrow fields from another Card', () => {
  const empty = { kind: 'build', scope: '', paths: [], adds: [], calls: [], bad: [], retried: false };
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
  const expected = { kind: 'build', scope: '', paths: ['t/a'], adds: [], calls: [], bad: [], retried: false };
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
