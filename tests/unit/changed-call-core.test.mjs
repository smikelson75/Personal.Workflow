import { test } from 'node:test';
import assert from 'node:assert/strict';
import { holdsChangedName, readChangedCalls } from '../../core/skills/pull-work/scripts/changed-call-core.mjs';

const section = (...lines) => ['## S10 - Card', '', ...lines, ''].join('\n');
const call = (path, from, to, fromName, toName) => ({ path, from, to, fromName, toName });

test('readChangedCalls reads the entries in file order, with CRLF and with backticks', () => {
  const text = section(
    '- **Changed calls:**',
    '  - src/a.mjs: total(items) -> total({ items })',
    '  - `src/b.mjs: $a(x: 1) -> _b2()`',
    '- **Done when:** x',
    '  - src/c.mjs: c() -> d()',
  ).replaceAll('\n', '\r\n');
  assert.deepEqual(readChangedCalls(text), {
    calls: [
      call('src/a.mjs', 'total(items)', 'total({ items })', 'total', 'total'),
      call('src/b.mjs', '$a(x: 1)', '_b2()', '$a', '_b2'),
    ],
    bad: [],
  });
});

test('readChangedCalls keeps the text of each line that does not fit', () => {
  const lines = [
    'src/a.mjs: total(items)',
    'total(a) -> total(b)',
    ': f() -> g()',
    'p: f() -> g() -> h()',
    'p: f -> g()',
    'p: f() -> 2g()',
    'p: f () -> g()',
  ];
  const text = section('- **Changed calls:**', ...lines.map((line) => `  - ${line}`), '  - `nope`');
  assert.deepEqual(readChangedCalls(text), { calls: [], bad: [...lines, 'nope'] });
});

test('readChangedCalls finds nothing without the field or with no line directly below it', () => {
  const none = { calls: [], bad: [] };
  assert.deepEqual(readChangedCalls(section('  - p: f() -> g()')), none);
  assert.deepEqual(readChangedCalls(section('- **Changed calls:**', '', '  - p: f() -> g()')), none);
});

test('holdsChangedName looks for the old and new names as whole words', () => {
  const calls = [{ fromName: '$a', toName: 'sumOf' }];
  assert.equal(holdsChangedName(['', 'x = $a(1)'], calls), true);
  assert.equal(holdsChangedName(['sumOf.call()', ''], calls), true);
  assert.equal(holdsChangedName(['$$a() sumOfAll() a()', 'x$a'], calls), false);
});

const one = { calls: [call('p', 'f()', 'g()', 'f', 'g')], bad: [] };

test('readChangedCalls takes the field only as a whole line, with or without trailing spaces', () => {
  const none = { calls: [], bad: [] };
  const entry = '  - p: f() -> g()';
  assert.deepEqual(readChangedCalls(section('- **Changed calls:**  ', entry)), one);
  assert.deepEqual(readChangedCalls(section('- **Changed calls:** none', entry)), none);
  assert.deepEqual(readChangedCalls(section('See - **Changed calls:**', entry)), none);
});

test('readChangedCalls reads no entry of a section without the field, even at its start', () => {
  assert.deepEqual(readChangedCalls('  - p: f() -> g()\n'), { calls: [], bad: [] });
});

test('readChangedCalls reads a field on the second line and an entry that ends the text', () => {
  assert.deepEqual(readChangedCalls('## S10 - Card\n- **Changed calls:**\n  - p: f() -> g()'), one);
});

test('readChangedCalls trims an entry and unwraps backticks only around the whole of it', () => {
  assert.deepEqual(readChangedCalls(section('- **Changed calls:**', '  -  p: f() -> g()  ')), one);
  const text = section('- **Changed calls:**', '  - see `nope`', '  - `a` note');
  assert.deepEqual(readChangedCalls(text), { calls: [], bad: ['see `nope`', '`a` note'] });
});
