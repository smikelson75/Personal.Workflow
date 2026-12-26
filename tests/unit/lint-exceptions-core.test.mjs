import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  exceptionEntries,
  splitReason,
} from '../../language-addons/node-esm/eslint-node-esm/scripts/lint-exceptions-core.mjs';

const facts = (parts) => ({
  tokens: [],
  functions: [],
  wholeFunctions: [],
  directives: [],
  configs: [],
  ignores: [],
  ...parts,
});
const directive = (type, start, value = '', justification = '') => ({
  type,
  value,
  justification,
  range: [start, start + 10],
  line: start,
});
const scopes = (parts) => exceptionEntries('a.mjs', facts(parts)).map((e) => e.scope);

test('splitReason reads a date only when it exists and no digit follows', () => {
  assert.deepEqual(splitReason('until 2028-02-29: leap'), { reason: 'leap', until: '2028-02-29' });
  assert.deepEqual(splitReason('until 2027-03-31'), { reason: null, until: '2027-03-31' });
  assert.deepEqual(splitReason('until 2027-03-31 later'), { reason: 'later', until: '2027-03-31' });
  for (const text of ['until 2027-02-29', 'until 2027-13-01: x', 'until 2027-03-311', 'soon until 2027-03-31']) {
    assert.deepEqual(splitReason(text), { reason: text, until: null });
  }
  assert.deepEqual(splitReason('  '), { reason: null, until: null });
});

test('rule names lose one pair of quotes, empty names, and repeats', () => {
  const [entry] = exceptionEntries(
    'a.mjs',
    facts({ directives: [directive('disable-line', 0, ` "no-var", 'no-empty',, no-var `)] }),
  );
  assert.deepEqual(entry.rules, ['no-var', 'no-empty']);
});

test('the end of a disable is the last of the first closing comment of each rule', () => {
  const directives = [
    directive('disable', 0, 'a, b'),
    directive('enable', 20, 'a'),
    directive('enable', 40, 'b'),
  ];
  assert.deepEqual(scopes({ directives, functions: [[0, 50]] }), ['function']);
  assert.deepEqual(scopes({ directives, functions: [[0, 35]] }), ['file']);
});

test('a bare disable needs a bare enable that comes after it', () => {
  const functions = [[0, 100]];
  assert.deepEqual(scopes({ functions, directives: [directive('disable', 0), directive('enable', 20, 'a')] }), ['file']);
  assert.deepEqual(scopes({ functions, directives: [directive('enable', 0), directive('disable', 20)] }), ['file']);
  assert.deepEqual(scopes({ functions, directives: [directive('disable', 0), directive('enable', 20)] }), ['function']);
});

test('the code between the comments must be exactly one function', () => {
  const directives = [directive('disable', 0), directive('enable', 40)];
  const tokens = [
    [12, 20],
    [21, 30],
  ];
  assert.deepEqual(scopes({ directives, tokens, wholeFunctions: [[12, 30]] }), ['function']);
  assert.deepEqual(scopes({ directives, tokens, wholeFunctions: [[12, 20]] }), ['file']);
  assert.deepEqual(scopes({ directives, wholeFunctions: [[12, 30]] }), ['file']);
});

test('a prettier-ignore with no node or a one-line node is a line exception, even inside a function', () => {
  const ignore = (covered) => ({ range: [5, 10], line: 1, covered, above: null });
  const functions = [[0, 100]];
  const ignores = [ignore(null), ignore({ range: [12, 20], oneLine: true })];
  assert.deepEqual(scopes({ functions, ignores }), ['line', 'line']);
});

test('only eslint, global, globals, and exported comments set something', () => {
  const comment = (text, start, rules = []) => ({ text, rules, range: [start, start + 1], line: start });
  const configs = [
    comment(' eslint-disable ', 0),
    comment(' globals a -- until 2027-03-31: b', 2),
    comment(' eslint bad ', 4),
    comment(' eslint-env node ', 6),
  ];
  assert.deepEqual(exceptionEntries('a.mjs', facts({ configs })), [
    { file: 'a.mjs', line: 2, scope: 'file', rules: ['no-undef'], reason: 'b', until: '2027-03-31' },
    { file: 'a.mjs', line: 4, scope: 'file', rules: [], reason: null, until: null },
  ]);
});

test('entries of every kind follow the position of their comments', () => {
  const entries = exceptionEntries(
    'a.mjs',
    facts({
      ignores: [{ range: [1, 2], line: 1, covered: null, above: ' format: table' }],
      directives: [directive('disable-next-line', 9)],
      configs: [{ text: ' exported k ', rules: [], range: [5, 6], line: 5 }],
    }),
  );
  assert.deepEqual(
    entries.map((e) => e.line),
    [1, 5, 9],
  );
  assert.equal(entries[0].reason, 'table');
});

test('splitReason removes only a colon that leads the text after the date', () => {
  assert.deepEqual(splitReason('until 2027-03-31 note: x'), {
    reason: 'note: x',
    until: '2027-03-31',
  });
});

test('a global comment sets no-undef and an exported comment sets no-unused-vars', () => {
  const configs = [' global zed ', ' exported k '].map((text, i) => ({
    text,
    rules: [],
    range: [i, i + 1],
    line: i,
  }));
  assert.deepEqual(
    exceptionEntries('a.mjs', facts({ configs })).map((e) => e.rules),
    [['no-undef'], ['no-unused-vars']],
  );
});

test('a rule name keeps quotes that do not surround the whole name', () => {
  const [entry] = exceptionEntries('a.mjs', facts({ directives: [directive('disable-line', 0, `"a"b`)] }));
  assert.deepEqual(entry.rules, ['"a"b']);
});

test('a line disable stays a line exception when a later enable could close it', () => {
  const functions = [[0, 100]];
  for (const type of ['disable-line', 'disable-next-line']) {
    const directives = [directive(type, 0), directive('enable', 20)];
    assert.deepEqual(scopes({ functions, directives }), ['line']);
  }
});

test('a function must hold the disable comment and all of its end', () => {
  const directives = [directive('disable', 0), directive('enable', 20)];
  assert.deepEqual(scopes({ directives, functions: [[5, 100]] }), ['file']);
  assert.deepEqual(scopes({ directives, functions: [[0, 25]] }), ['file']);
});

test('a later disable does not close an earlier one', () => {
  const directives = [directive('disable', 0), directive('disable', 20)];
  assert.deepEqual(scopes({ directives, functions: [[0, 100]] }), ['file', 'file']);
});

test('a disable ends at the closing comment that comes first in the file', () => {
  const near = directive('enable', 20, 'a');
  const far = directive('enable', 40, 'a');
  for (const enables of [
    [near, far],
    [far, near],
  ]) {
    const directives = [directive('disable', 0, 'a'), ...enables];
    assert.deepEqual(scopes({ directives, functions: [[0, 35]] }), ['function']);
  }
});

test('the end of a disable does not depend on the order of its rule names', () => {
  const enables = [directive('enable', 20, 'a'), directive('enable', 40, 'b')];
  for (const names of ['a, b', 'b, a']) {
    const directives = [directive('disable', 0, names), ...enables];
    assert.deepEqual(scopes({ directives, functions: [[0, 35]] }), ['file']);
  }
});

test('one of several whole functions can be the code between the comments', () => {
  const directives = [directive('disable', 0), directive('enable', 40)];
  const tokens = [[12, 30]];
  const wholeFunctions = [
    [12, 30],
    [60, 70],
  ];
  assert.deepEqual(scopes({ directives, tokens, wholeFunctions }), ['function']);
  assert.deepEqual(scopes({ directives, tokens, wholeFunctions: [[15, 30]] }), ['file']);
});

test('code outside the comments is not part of the code between them', () => {
  const directives = [directive('disable', 20), directive('enable', 60)];
  const tokens = [
    [0, 5],
    [32, 40],
    [41, 50],
    [72, 80],
  ];
  assert.deepEqual(scopes({ directives, tokens, wholeFunctions: [[32, 50]] }), ['function']);
});

test('the code between the comments may touch both of them', () => {
  const directives = [directive('disable', 0), directive('enable', 40)];
  assert.deepEqual(scopes({ directives, tokens: [[10, 40]], wholeFunctions: [[10, 40]] }), ['function']);
});

test('comments with no code between them are a file exception', () => {
  const wholeFunctions = [[0, 5]];
  const directives = [directive('disable', 20), directive('enable', 40)];
  assert.deepEqual(scopes({ directives, wholeFunctions, tokens: [[0, 5]] }), ['file']);
  assert.deepEqual(scopes({ directives, wholeFunctions, tokens: [[60, 70]] }), ['file']);
});

test('a prettier-ignore of several lines is a function exception only for one function or inside one', () => {
  const ignores = [
    {
      range: [5, 10],
      line: 1,
      covered: { range: [12, 40], oneLine: false },
      above: null,
    },
  ];
  assert.deepEqual(scopes({ ignores, functions: [[0, 100]] }), ['function']);
  assert.deepEqual(scopes({ ignores, wholeFunctions: [[12, 40]] }), ['function']);
  assert.deepEqual(scopes({ ignores }), ['file']);
  assert.deepEqual(scopes({ ignores, functions: [[11, 100]] }), ['file']);
  assert.deepEqual(scopes({ ignores, functions: [[0, 30]] }), ['file']);
});

test('a prettier-ignore entry names format and takes a reason only from a format comment', () => {
  const ignore = (above) => ({ range: [5, 10], line: 1, covered: null, above });
  const [entry] = exceptionEntries('a.mjs', facts({ ignores: [ignore(' matrix layout ')] }));
  assert.deepEqual(entry, {
    file: 'a.mjs',
    line: 1,
    scope: 'line',
    rules: ['format'],
    reason: null,
    until: null,
  });
});
