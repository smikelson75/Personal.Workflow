import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  cardSection,
  exceptionMisses,
  newOnes,
  readExceptionPlan,
  settingsHits,
  unplannedExceptions,
} from '../../core/skills/pull-work/scripts/lint-exception-core.mjs';

const field = (...bullets) =>
  ['## S01 - a', '- **Lint exceptions:**', ...bullets.map((text) => `  - ${text}`), '- **Patterns:** x'].join('\n');
const NONE = { adds: [], removes: [] };
const exception = (over) => ({ file: 'a.src', line: 1, rules: ['r'], reason: 'why', ...over });
const misses = (exceptions, removes = [], files = ['a.src', 'b.src']) =>
  exceptionMisses({ files, exceptions, plan: { adds: [], removes }, before: exceptions });

test('a Card section runs from its heading to the next second-level heading', () => {
  const text = '# P\r\n## S01 - a\r\none\u2028## no\r\n### sub\r\n## S02 - b\r\ntwo';
  assert.equal(cardSection(text, 'S01'), '## S01 - a\none\u2028## no\n### sub');
  assert.equal(cardSection(text, 'S02'), '## S02 - b\ntwo');
  assert.equal(cardSection(text, 'S03'), null);
});

test('without the field, or outside it, no sub-bullet is read', () => {
  assert.deepEqual(readExceptionPlan('## S01 - a\n- **Files:** x\n  - bad'), NONE);
  assert.deepEqual(readExceptionPlan(`${field()}\n  - bad`), NONE);
});

test('add and remove lines are read with sorted rules and a joined reason', () => {
  const plan = readExceptionPlan(
    field(
      'add `a b.src` - z, a - line - one - two',
      'add a.src - r - function - x',
      'add a.src - r - file until 2028-02-29 - x',
      'remove `` a`b.src `` - z,a - gone',
    ),
  );
  assert.deepEqual(plan, {
    adds: [
      { path: 'a b.src', rules: ['a', 'z'], scope: 'line', until: null, reason: 'one - two' },
      { path: 'a.src', rules: ['r'], scope: 'function', until: null, reason: 'x' },
      { path: 'a.src', rules: ['r'], scope: 'file', until: '2028-02-29', reason: 'x' },
    ],
    removes: [{ path: 'a`b.src', rules: ['a', 'z'], reason: 'gone' }],
  });
});

test('any other sub-bullet is invalid, with its text', () => {
  const cases = [
    'keep a.src - r - x',
    'add a.src - r - x',
    'add a.src - r - block - x',
    'add a.src - r - file - x',
    'add a.src - r - file until 2027-02-29 - x',
    'add a.src - r - file until 2027-13-01 - x',
    'add a.src - r - line - ',
    'remove a.src - r',
    'remove a.src - r,, s - x',
    'remove `a.src` `b.src` - r - x',
    'remove `a.src - r - x',
  ];
  for (const text of cases) {
    assert.deepEqual(readExceptionPlan(field('remove a.src - r - x', text)), { invalid: text }, text);
  }
});

test('misses are sorted by path, line, then broken rule, only in the given files', () => {
  const lines = misses(
    [
      exception({ file: 'b.src', rules: [] }),
      exception({ line: 10, reason: null }),
      exception({ line: 2, rules: [], reason: ' \t' }),
      exception({ file: 'c.src', rules: [] }),
    ],
    [],
  );
  assert.deepEqual(lines, [
    'exception: a.src:2 (no rule) - names no rule',
    'exception: a.src:2 (no rule) - gives no reason',
    'exception: a.src:10 r - gives no reason',
    'exception: b.src:1 (no rule) - names no rule',
  ]);
});

test('a remove line needs the same path and a shared rule', () => {
  const remove = [{ path: './a.src', rules: ['s'], reason: 'x' }];
  assert.deepEqual(misses([exception({ rules: ['r', 's'] })], remove), [
    'exception: a.src:1 r,s - still there after its remove line',
  ]);
  assert.deepEqual(misses([exception({}), exception({ file: 'b.src', rules: ['s'] })], remove), []);
});

const UNPLANNED = 'unplanned, only senior-engineer may add one';
const NEEDS_DATE = 'file scope needs the date of its add line';
const judge = (exceptions, over = {}) =>
  exceptionMisses({ files: ['a.src', 'b.src'], exceptions, plan: NONE, ...over });
const at = (line, over) => exception({ line, scope: 'line', ...over });
const add = (over) => ({ path: 'a.src', rules: ['r'], scope: 'line', until: null, reason: 'x', ...over });

test('new ones are taken from unheld lines from the top, then from the highest line down', () => {
  const line = (number) => `exception: a.src:${number} r - ${UNPLANNED}`;
  assert.deepEqual(judge([at(9), at(2), at(5)], { before: [at(5), at(1)] }), [line(2)]);
  assert.deepEqual(judge([at(1), at(2), at(3)], { before: [at(2)] }), [line(1), line(3)]);
  assert.deepEqual(judge([at(3), at(8), at(9)], { before: [at(3), at(8)] }), [line(9)]);
  assert.deepEqual(judge([at(3), at(3)], { before: [at(3)] }), [line(3)]);
  assert.deepEqual(judge([at(7)], { before: [at(3), at(4)] }), []);
});

test('a group is one file, the rules in any order, and the scope', () => {
  const now = at(1, { rules: ['b', 'a'] });
  assert.deepEqual(judge([now], { before: [at(4, { rules: ['a', 'b'] })] }), []);
  for (const other of [{ file: 'b.src' }, { rules: ['a'] }, { scope: 'function' }]) {
    const before = [at(1, { rules: ['a', 'b'], ...other })];
    assert.deepEqual(judge([now], { before }), [`exception: a.src:1 b,a - ${UNPLANNED}`], JSON.stringify(other));
  }
});

test('an unplanned file scope breaks both rules without a senior engineer', () => {
  const now = [at(1, { scope: 'file', until: '2027-01-01' })];
  const scoped = 'exception: a.src:1 r - unplanned with file scope';
  assert.deepEqual(judge(now), [`exception: a.src:1 r - ${UNPLANNED}`, scoped]);
  assert.deepEqual(judge(now, { engineer: 'senior' }), [scoped]);
});

test('a planned file scope takes the date of an add line of that scope', () => {
  const adds = [add({ path: './a.src', scope: 'file', until: '2020-01-01' })];
  const misses = (until) => judge([at(1, { scope: 'file', until })], { plan: { adds, removes: [] } });
  assert.deepEqual(misses('2020-01-01'), []);
  for (const until of [null, undefined, '2020-01-02']) {
    assert.deepEqual(misses(until), [`exception: a.src:1 r - ${NEEDS_DATE}`], String(until));
  }
});

test('paths differ by case only when case is not ignored', () => {
  const plan = { adds: [add({ path: 'A.src' })], removes: [] };
  assert.deepEqual(judge([at(1)], { plan }), [`exception: a.src:1 r - ${UNPLANNED}`]);
  assert.deepEqual(judge([at(1)], { plan, ignoreCase: true }), []);
  assert.deepEqual(judge([at(1)], { before: [at(1, { file: 'A.src' })], ignoreCase: true }), []);
});

test('settings hits are the given paths that name the Lint Config or a settings path, sorted, each once', () => {
  const settings = ['eslint.config.mjs', '.prettierignore'];
  const paths = ['src/a.mjs', './lint.workflow.json', 'eslint.config.mjs', './eslint.config.mjs', 'eslint.config.mjs'];
  assert.deepEqual(settingsHits(paths, settings), ['./eslint.config.mjs', './lint.workflow.json', 'eslint.config.mjs']);
  assert.deepEqual(settingsHits(['src/a.mjs'], settings), []);
  assert.deepEqual(settingsHits(['./ESLint.config.mjs'], settings), []);
  assert.deepEqual(settingsHits(['./ESLint.config.mjs'], settings, true), ['./ESLint.config.mjs']);
});

test('a Card section is found in text with line feeds only', () => {
  assert.equal(cardSection('# P\n## S01 - a\none\n## S02 - b', 'S01'), '## S01 - a\none');
});

test('only the sub-bullets under a line that starts with the field are read', () => {
  const texts = [
    '## S01 - a\n  - bad\n- **Files:** x',
    '- **Do not:** touch - **Lint exceptions:**\n  - bad',
    '  - bad\n- **Lint exceptions:**\n- **Patterns:** x',
  ];
  for (const text of texts) assert.deepEqual(readExceptionPlan(text), NONE, text);
});

test('the field may end the section, and lines that are not sub-bullets are skipped', () => {
  const text = '## S01 - a\n- **Lint exceptions:**\n\nnote\n  - remove a.src - r - x';
  assert.deepEqual(readExceptionPlan(text), { adds: [], removes: [{ path: 'a.src', rules: ['r'], reason: 'x' }] });
});

test('spaces around the path, scope and reason are not part of them', () => {
  assert.deepEqual(readExceptionPlan(field('add   a.src  - r -  line  -   x  ')), {
    adds: [{ path: 'a.src', rules: ['r'], scope: 'line', until: null, reason: 'x' }],
    removes: [],
  });
});

test('a sub-bullet with missing parts or text around a part is invalid', () => {
  const cases = [
    'add a.src',
    'add a.src - r',
    'remove a.src',
    'remove    - r - x',
    'please remove a.src - r - x',
    'remove a.src\u2028junk - r - x',
    'remove `a.src` junk - r - x',
    'remove junk `a.src` - r - x',
    'add a.src - r - file until 2028-02-29 junk - x',
    'add a.src - r - junk file until 2028-02-29 - x',
  ];
  for (const text of cases) assert.deepEqual(readExceptionPlan(field(text)), { invalid: text }, text);
});

test('leading current-folder segments are ignored, however many and however many slashes', () => {
  assert.deepEqual(settingsHits(['././a.src', './/a.src'], ['a.src']), ['././a.src', './/a.src']);
  assert.deepEqual(settingsHits(['d./a.src'], ['da.src']), []);
});

test('a remove line that shares only one of its rules still applies', () => {
  assert.deepEqual(misses([exception({})], [{ path: 'a.src', rules: ['r', 's'], reason: 'x' }]), [
    'exception: a.src:1 r - still there after its remove line',
  ]);
});

test('an add line plans only the same scope and the same rules', () => {
  for (const other of [{ scope: 'function' }, { rules: ['s'] }, { rules: ['r', 's'] }]) {
    const plan = { adds: [add(other)], removes: [] };
    assert.deepEqual(judge([at(1)], { plan }), [`exception: a.src:1 r - ${UNPLANNED}`], JSON.stringify(other));
  }
});

test('a planned file scope may take the date of any of its add lines', () => {
  const adds = ['2027-01-01', '2027-02-01'].map((until) => add({ scope: 'file', until }));
  for (const { until } of adds) {
    assert.deepEqual(judge([at(1, { scope: 'file', until })], { plan: { adds, removes: [] } }), [], until);
  }
});

test('unheld lines are taken from the top even when one path is spelled two ways', () => {
  const now = [at(9, { file: 'A.src' }), at(2)];
  const over = { files: ['A.src', 'a.src'], before: [at(5)], ignoreCase: true };
  assert.deepEqual(judge(now, over), [`exception: a.src:2 r - ${UNPLANNED}`]);
});

test('extra exceptions on held lines are taken from the bottom', () => {
  const lines = judge([at(3), at(8), at(8)], { before: [at(3), at(8)] });
  assert.deepEqual(lines, [`exception: a.src:8 r - ${UNPLANNED}`]);
});

test('every unheld line is taken before any held line is taken again', () => {
  const lines = judge([at(2), at(2), at(9)], { before: [at(2)] });
  assert.deepEqual(lines, [`exception: a.src:2 r - ${UNPLANNED}`, `exception: a.src:9 r - ${UNPLANNED}`]);
});

test('the path decides the order of misses before the line does', () => {
  const low = exception({ line: 10, rules: [] });
  const high = exception({ file: 'b.src', line: 1, rules: [] });
  const expected = ['exception: a.src:10 (no rule) - names no rule', 'exception: b.src:1 (no rule) - names no rule'];
  assert.deepEqual(misses([low, high]), expected);
  assert.deepEqual(misses([high, low]), expected);
});

test('in a locked file an old exception needs no rule and no reason, and a new one does', () => {
  const old = exception({ rules: [], reason: null });
  const run = (before) =>
    exceptionMisses({ files: ['a.src'], exceptions: [old], plan: NONE, before, locked: ['./a.src'] });
  assert.deepEqual(run([old]), []);
  assert.deepEqual(run([]), [
    'exception: a.src:1 (no rule) - names no rule',
    'exception: a.src:1 (no rule) - gives no reason',
    'exception: a.src:1 (no rule) - unplanned, only senior-engineer may add one',
  ]);
});

test('with no locked paths given, no file is locked, whatever its name', () => {
  const file = 'Stryker was here';
  const old = exception({ file, rules: [] });
  assert.deepEqual(exceptionMisses({ files: [file], exceptions: [old], plan: NONE, before: [old] }), [
    `exception: ${file}:1 (no rule) - names no rule`,
  ]);
});

test('new ones are the covered exceptions the earlier ones do not account for, sorted by path, then line', () => {
  const exceptions = [at(9, { file: 'b.src' }), at(4), at(2), at(1, { file: 'c.src' })];
  const options = { files: ['a.src', 'b.src'], exceptions };
  assert.deepEqual(newOnes(options), [exceptions[2], exceptions[1], exceptions[0]]);
  assert.deepEqual(newOnes({ ...options, before: [at(2)] }), [exceptions[1], exceptions[0]]);
  const before = [at(2, { file: 'A.src' })];
  assert.deepEqual(newOnes({ ...options, before, ignoreCase: true }), [exceptions[1], exceptions[0]]);
});

test('unplanned exceptions are the new ones no add line names by path, rules, and scope', () => {
  const planned = at(1, { rules: ['s', 'r'] });
  const others = [at(2), at(3, { scope: 'function' }), at(4, { file: 'b.src', rules: ['r', 's'] })];
  const options = { files: ['a.src', 'b.src'], exceptions: [planned, ...others] };
  const plan = { adds: [add({ path: './a.src', rules: ['r', 's'] })], removes: [] };
  assert.deepEqual(unplannedExceptions({ ...options, plan }), others);
  assert.deepEqual(unplannedExceptions({ ...options, plan, before: others }), []);
});

test('an unplanned exception matches an add line in another case only when case is ignored', () => {
  const options = { files: ['a.src'], exceptions: [at(1)], plan: { adds: [add({ path: 'A.src' })], removes: [] } };
  assert.deepEqual(unplannedExceptions(options), [at(1)]);
  assert.deepEqual(unplannedExceptions({ ...options, ignoreCase: true }), []);
});

test('new ones tell paths in another case apart unless case is ignored', () => {
  const options = { files: ['a.src'], exceptions: [at(1)], before: [at(1, { file: 'A.src' })] };
  assert.deepEqual(newOnes(options), [at(1)]);
});
