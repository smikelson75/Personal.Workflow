import { test } from 'node:test';
import assert from 'node:assert/strict';
import { entryKey, entryLine, markAutomatic, oldErrors, withoutTaken } from '../../core/skills/pull-work/scripts/old-lint-core.mjs';

const TODAY = '2030-06-15';
const error = (over) => ({ file: 'a.src', line: 1, rule: 'r', message: 'm', ...over });
const exception = (over) => ({ file: 'a.src', line: 1, rules: ['r'], reason: 'why', until: null, ...over });
const found = ({ errors = [], exceptions = [], files = ['a.src', 'b.src'] }) =>
  oldErrors({ files, errors, exceptions, today: TODAY });
const texts = (over) => found({ exceptions: [exception(over)] }).map((entry) => entry.text);

test('an error gives its rule and its message with white space runs as one space', () => {
  assert.deepEqual(found({ errors: [error({ message: 'one\r\n\t two  three' })] }), [
    { path: 'a.src', line: 1, rules: 'r', text: 'one two three' },
  ]);
});

test('a file that is not covered gives no entry', () => {
  const given = { errors: [error({ file: 'c.src' })], exceptions: [exception({ file: 'c.src', rules: [] })] };
  assert.deepEqual(found(given), []);
});

test('entries are sorted by path, line, and rules', () => {
  const entries = found({
    errors: [error({ file: 'b.src' }), error({ line: 10 }), error({ line: 2, rule: 'z' })],
    exceptions: [exception({ line: 2, rules: ['c'], reason: null })],
  });
  assert.deepEqual(entries.map(entryKey), ['a.src:2 c', 'a.src:2 z', 'a.src:10 r', 'b.src:1 r']);
});

test('a sound Lint Exception gives no entry', () => {
  assert.deepEqual(texts({}), []);
  assert.deepEqual(texts({ until: TODAY }), []);
  assert.deepEqual(texts({ until: '2031-01-01' }), []);
});

test('a reason that is null or only white space is no reason', () => {
  assert.deepEqual(texts({ reason: null }), ['Lint Exception gives no reason']);
  assert.deepEqual(texts({ reason: ' \t ' }), ['Lint Exception gives no reason']);
});

test('only a real date before today has passed', () => {
  assert.deepEqual(texts({ until: '2030-06-14' }), ['Lint Exception date 2030-06-14 has passed']);
  for (const until of ['2029-02-30', '2029-13-01', '2029-1-1', 'soon']) assert.deepEqual(texts({ until }), []);
});

test('one Lint Exception gives one entry with all its rules and faults in order', () => {
  const [entry, ...rest] = found({ exceptions: [exception({ rules: [], reason: '', until: '2000-01-01' })] });
  assert.deepEqual(rest, []);
  assert.equal(
    entryLine(entry),
    'a.src:1 (no rule) - Lint Exception names no rule, gives no reason, date 2000-01-01 has passed',
  );
  assert.equal(found({ exceptions: [exception({ rules: ['b', 'a'], reason: null })] })[0].rules, 'b,a');
});

test('an error is automatic when fix leaves none with its path, rule, and one-space message', () => {
  const entries = found({ errors: [error({ message: 'one  two' }), error({ line: 2, rule: 'gone' })] });
  const marked = markAutomatic(entries, [error({ line: 9, message: 'one\ntwo' }), error({ file: 'b.src', rule: 'gone' })]);
  assert.deepEqual(marked.map((entry) => entry.automatic), [false, true]);
});

test('a Lint Exception entry is never automatic', () => {
  const marked = markAutomatic(found({ exceptions: [exception({ reason: null })] }), []);
  assert.deepEqual(marked.map((entry) => entry.automatic), [false]);
});

const entry = (line, path = 'a.src', rules = 'r') => ({ path, line, rules, text: 'm' });
const left = (entries, texts, ignoreCase = false) => withoutTaken(entries, texts, ignoreCase).map(entryKey);

test('a text takes the entry with its line, else the topmost of its path and rules', () => {
  const entries = [entry(3), entry(8)];
  assert.deepEqual(left(entries, ['a.src:8 r - m']), ['a.src:3 r']);
  assert.deepEqual(left(entries, ['a.src:5 r - m']), ['a.src:8 r']);
  assert.deepEqual(left(entries, ['a.src:5 r', './a.src:8 r - m']), []);
});

test('a text takes nothing of another path or rules', () => {
  const entries = [entry(3), entry(4, 'b.src', 'x,y')];
  assert.deepEqual(left(entries, ['c.src:3 r - m', 'a.src:3 s - m', 'not an entry']), ['a.src:3 r', 'b.src:4 x,y']);
  assert.deepEqual(left(entries, ['b.src:4 x,y - Lint Exception gives no reason']), ['a.src:3 r']);
});

test('paths compare without case only when case is ignored', () => {
  assert.deepEqual(left([entry(3)], ['A.src:3 r - m']), ['a.src:3 r']);
  assert.deepEqual(left([entry(3)], ['A.src:3 r - m'], true), []);
});

test('a year alone, a year and month, or a signed long year is not a date', () => {
  for (const until of ['2029', '2029-01', '+012029-01-01']) assert.deepEqual(texts({ until }), [], until);
});

test('the path decides the order of entries before the line does, in either input order', () => {
  const low = error({ line: 10 });
  const high = error({ file: 'b.src', line: 1 });
  for (const errors of [[low, high], [high, low]]) {
    assert.deepEqual(found({ errors }).map(entryKey), ['a.src:10 r', 'b.src:1 r']);
  }
});

test('a text with a line of several digits takes the entry with that line', () => {
  assert.deepEqual(left([entry(3), entry(12)], ['a.src:12 r - m']), ['a.src:3 r']);
});

test('only leading ./ segments, however many, are not part of a path', () => {
  assert.deepEqual(left([entry(3)], ['././a.src:3 r']), []);
  assert.deepEqual(left([entry(3, 'da.src')], ['d./a.src:3 r']), ['da.src:3 r']);
});

test('white space around a text is not part of it', () => {
  assert.deepEqual(left([entry(3)], ['  a.src:3 r']), []);
  assert.deepEqual(left([entry(3)], ['a.src:3 r \r']), []);
});
