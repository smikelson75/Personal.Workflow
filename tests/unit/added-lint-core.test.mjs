import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addedMisses, isAutonomousFix } from '../../core/skills/pull-work/scripts/added-lint-core.mjs';

const error = (line, message, over = {}) => ({ file: 'a.src', line, rule: 'r', message, ...over });
const result = (errors, unformatted = [], files = ['a.src']) => ({ files, errors, unformatted });
const linesOf = ({ errors }) => errors.map((entry) => entry.line).sort((a, b) => a - b);

test('an autonomous fix Card is a fix Card with a Pre-fix line', () => {
  const section = (...lines) => lines.join('\r\n');
  assert.equal(isAutonomousFix(section('- **Kind:** fix', '- **Pre-fix:** abc1234')), true);
  assert.equal(isAutonomousFix(section('- **Kind:** fix', '- **Pre-fix:** `abc1234`')), true);
  assert.equal(isAutonomousFix(section('- **Kind:** build', '- **Pre-fix:** abc1234')), false);
  assert.equal(isAutonomousFix(section('- **Kind:** fix')), false);
  assert.equal(isAutonomousFix(section('- **Kind:** fix', '- **Pre-fix:**')), false);
});

test('errors that HEAD holds are not added, wherever they stand and however they are spaced', () => {
  const head = result([error(3, 'too  long')]);
  assert.deepEqual(addedMisses(result([error(20, 'too long')]), head).errors, []);
  assert.deepEqual(addedMisses(result([error(3, 'longer')]), head).errors, []);
});

test('new messages are printed first, then held ones, the highest lines first', () => {
  const head = result([error(2, 'x'), error(4, 'a')]);
  const now = result([error(1, 'b'), error(5, 'a'), error(9, 'a')]);
  assert.deepEqual(linesOf(addedMisses(now, head)), [1]);
  const more = result([error(5, 'a'), error(9, 'a'), error(12, 'a')]);
  assert.deepEqual(linesOf(addedMisses(more, result([error(4, 'a'), error(6, 'a')]))), [12]);
});

test('each path and rule counts on its own', () => {
  const head = result([error(1, 'a')]);
  const now = result([error(1, 'a'), error(2, 'a', { rule: 's' }), error(3, 'a', { file: 'b.src' })]);
  assert.deepEqual(linesOf(addedMisses(now, head)), [2, 3]);
});

test('paths compare without a leading ./ and by case only when asked, rules keep their case', () => {
  const head = result([error(1, 'a', { file: 'A.src' })], ['A.src']);
  const now = result([error(1, 'a', { file: './a.src' })], ['./a.src']);
  assert.deepEqual(addedMisses(now, head, true), { files: ['a.src'], errors: [], unformatted: [] });
  assert.equal(addedMisses(now, head).errors.length, 1);
  assert.deepEqual(addedMisses(now, head).unformatted, ['./a.src']);
  assert.equal(addedMisses(result([error(1, 'a', { rule: 'R' })]), result([error(1, 'a')]), true).errors.length, 1);
});

const KIND = '- **Kind:** fix';
const PRE = '- **Pre-fix:** abc1234';
const isFix = (kind, preFix) => isAutonomousFix([kind, preFix].join('\n'));

test('each field stands at the start of its line and holds one whole value', () => {
  assert.equal(isFix(KIND, PRE), true);
  assert.equal(isFix(`  note ${KIND}`, PRE), false);
  assert.equal(isFix(`${KIND}ture`, PRE), false);
  assert.equal(isFix(KIND, `  note ${PRE}`), false);
  assert.equal(isFix(KIND, `${PRE} and more`), false);
});

test('spaces after a field name and after its value do not count', () => {
  assert.equal(isFix('- **Kind:**  fix  ', PRE), true);
  assert.equal(isFix(KIND, '- **Pre-fix:**  abc1234'), true);
  assert.equal(isFix(KIND, `${PRE}  `), true);
});

test('a written path loses only whole leading ./ segments', () => {
  const left = (held, now) => addedMisses(result([], [now]), result([], [held])).unformatted;
  assert.deepEqual(left('a.src', '././a.src'), []);
  assert.deepEqual(left('a.src', './/a.src'), []);
  assert.deepEqual(left('da.src', 'd./a.src'), ['d./a.src']);
});

test('a run of white space in a message reads as one space, not as none', () => {
  const head = result([error(3, 'a b')]);
  assert.deepEqual(linesOf(addedMisses(result([error(1, 'c'), error(9, 'a \t b')]), head)), [1]);
  assert.deepEqual(linesOf(addedMisses(result([error(1, 'ab'), error(9, 'a b')]), head)), [1]);
});

test('the added error is printed from its own rule, not from a held one', () => {
  const held = error(9, 'a', { rule: 's' });
  assert.deepEqual(addedMisses(result([held, error(1, 'a')]), result([held])).errors, [error(1, 'a')]);
});
