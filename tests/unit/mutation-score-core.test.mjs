import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  changedLinesOf,
  isChanged,
  scoreOf,
  scoreText,
} from '../../core/skills/pull-work/scripts/mutation-score-core.mjs';

const section = (name, ...body) => [`diff --git a/${name} b/${name}`, 'index 1..2 100644', ...body, ''].join('\n');

test('changedLinesOf gives one range per hunk that adds lines', () => {
  const diff = section(
    'src/a.mjs',
    '--- a/src/a.mjs',
    '+++ b/src/a.mjs',
    '@@ -1 +1 @@',
    '-x',
    '+y',
    '@@ -4,2 +3,0 @@',
    '-p',
    '-q',
    '@@ -9,0 +10,3 @@ function f() {',
    '+1',
    '+2',
    '+3',
  );
  assert.deepEqual(
    changedLinesOf(diff),
    new Map([
      [
        'src/a.mjs',
        [
          [1, 1],
          [10, 12],
        ],
      ],
    ]),
  );
});

test('changedLinesOf has no entry for a deleted file, a deletion only, or a change with no hunk', () => {
  const diff = [
    section('gone', '--- a/gone', '+++ /dev/null', '@@ -1 +0,0 @@', '-x'),
    section('cut', '--- a/cut', '+++ b/cut', '@@ -2 +1,0 @@', '-x'),
    ['diff --git a/mode b/mode', 'old mode 100644', 'new mode 100755', ''].join('\n'),
  ].join('');
  assert.deepEqual(changedLinesOf(diff), new Map());
  assert.deepEqual(changedLinesOf(''), new Map());
});

test('changedLinesOf unquotes a path, drops the tab after a spaced name, and reads CRLF lines', () => {
  const quoted = section('q', '--- /dev/null', '+++ "b/s\\"r\\\\c\\t\\001.mjs"', '@@ -0,0 +1 @@', '+x');
  const spaced = section('s', '--- /dev/null', '+++ b/my file.mjs\t', '@@ -0,0 +1,2 @@', '+x', '+y');
  assert.deepEqual([...changedLinesOf(quoted).keys()], ['s"r\\c\t\x01.mjs']);
  assert.deepEqual([...changedLinesOf(spaced).keys()], ['my file.mjs']);
  assert.deepEqual([...changedLinesOf(spaced.replaceAll('\n', '\r\n')).keys()], ['my file.mjs']);
});

test('changedLinesOf does not take an added line for a file header', () => {
  const diff = section('a', '--- a/a', '+++ b/a', '@@ -0,0 +1 @@', '+++ b/other');
  assert.deepEqual([...changedLinesOf(diff).keys()], ['a']);
});

test('isChanged holds for both ends of a range and for no other line or file', () => {
  const changed = new Map([['a', [[3, 5]]]]);
  assert.deepEqual(
    [2, 3, 5, 6].map((line) => isChanged(changed, 'a', line)),
    [false, true, true, false],
  );
  assert.equal(isChanged(changed, 'b', 3), false);
});

const score = (extra = {}) =>
  scoreOf({
    files: ['a'],
    counts: { killed: 440, survived: 10 },
    unproven: 10,
    survivorsOnChanged: 10,
    changed: new Map([['a', [[1, 40]]]]),
    lineCounts: new Map([['a', 100]]),
    ...extra,
  });
const times = (count, line) => Array.from({ length: count }, () => line);

test('scoreOf is an upper limit without killedLines on a partly changed file', () => {
  assert.deepEqual(score(), { value: '97.8', limit: true, verdict: '90% target not verified' });
  assert.deepEqual(score({ counts: { killed: 84, timeout: 0 } }), {
    value: '89.4',
    limit: true,
    verdict: 'below the 90% target',
  });
});

test('scoreOf counts only the killedLines entries on changed lines', () => {
  const killedLines = { a: [...times(40, 7), ...times(400, 50)] };
  assert.deepEqual(score({ killedLines }), { value: '80.0', limit: false, verdict: 'below the 90% target' });
});

test('scoreOf is exact when every line of every file is changed', () => {
  const whole = { counts: { killed: 42, timeout: 1 }, unproven: 3, lineCounts: new Map([['a', 40]]) };
  assert.deepEqual(score(whole), { value: '93.5', limit: false, verdict: 'meets the 90% target' });
  const two = {
    files: ['a', 'b'],
    lineCounts: new Map([
      ['a', 40],
      ['b', 2],
    ]),
  };
  assert.equal(score(two).limit, true);
});

test('scoreOf gives an exact 100.0 with no unproven survivor', () => {
  const clean = { value: '100.0', limit: false, verdict: 'meets the 90% target' };
  assert.deepEqual(score({ unproven: 0 }), clean);
  assert.deepEqual(score({ unproven: 0, counts: { killed: 0 } }), clean);
});

test('scoreOf compares the rounded number with the target', () => {
  const near = score({ counts: { killed: 8995 }, unproven: 1005 });
  assert.deepEqual([near.value, near.verdict], ['90.0', '90% target not verified']);
});

test('scoreOf is null when there is nothing to score', () => {
  assert.equal(score({ files: ['b'] }), null);
  assert.equal(score({ files: [] }), null);
  assert.equal(score({ killedLines: { a: [50] }, unproven: 0, survivorsOnChanged: 0 }), null);
});

test('scoreOf keeps a score when a kill or a survivor is on a changed line', () => {
  assert.equal(score({ killedLines: { a: [50] } }).value, '0.0');
  assert.equal(score({ killedLines: { a: [1] }, unproven: 0, survivorsOnChanged: 0 }).value, '100.0');
  assert.equal(score({ killedLines: { a: [] }, unproven: 0, survivorsOnChanged: 1 }).value, '100.0');
});

test('scoreText marks an upper limit', () => {
  assert.equal(scoreText({ value: '80.0', limit: false }), 'score 80.0% on changed lines');
  assert.equal(scoreText({ value: '97.8', limit: true }), 'score at most 97.8% on changed lines');
});

test('changedLinesOf reads every letter escape of a quoted path and leaves a bare path whole', () => {
  const added = (header) => section('q', '--- /dev/null', header, '@@ -0,0 +1 @@', '+x');
  assert.deepEqual([...changedLinesOf(added('+++ "b/\\a\\b\\n\\v\\f\\r.mjs"')).keys()], ['\x07\b\n\v\f\r.mjs']);
  assert.deepEqual([...changedLinesOf(added('+++ b/odd"')).keys()], ['odd"']);
});

test('changedLinesOf takes header marks only at the start of a line', () => {
  const added = (name) => section(name, '--- /dev/null', `+++ b/${name}`, '@@ -0,0 +1 @@', '+x');
  for (const name of ['x@@ y.mjs', 'a +++ b.mjs']) {
    assert.deepEqual([...changedLinesOf(added(name)).keys()], [name]);
  }
  const diff = section('a', '--- a/a', '+++ b/a', '@@ -0,0 +1 @@', '+diff --git x', '@@ -5,0 +7 @@', '+y');
  assert.deepEqual(changedLinesOf(diff).get('a'), [
    [1, 1],
    [7, 7],
  ]);
});

test('changedLinesOf has no entry for /dev/null, even with a hunk that adds lines', () => {
  const diff = section('gone', '--- a/gone', '+++ /dev/null', '@@ -0,0 +1 @@', '+x');
  assert.deepEqual(changedLinesOf(diff), new Map());
});

test('scoreOf counts an unchanged empty file as fully changed and adds up the range sizes', () => {
  const empty = {
    files: ['a', 'b'],
    lineCounts: new Map([
      ['a', 40],
      ['b', 0],
    ]),
  };
  assert.equal(score(empty).limit, false);
  assert.equal(score({ changed: new Map([['a', [[5, 6]]]]), lineCounts: new Map([['a', 8]]) }).limit, true);
});
