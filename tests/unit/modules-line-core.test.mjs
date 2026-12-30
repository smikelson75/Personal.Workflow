import { test } from 'node:test';
import assert from 'node:assert/strict';
import { modulesProblems } from '../../core/skills/work-planner/scripts/modules-line-core.mjs';

const card = (id, files, extra = []) => [`## ${id} - Slice`, '', ...extra, `- **Files:** ${files}`].join('\n');

const phaseText = (made, cards, { split = 'none', wide = 'none' } = {}) =>
  [
    '# P05',
    '- **Modules:**',
    `  - Made private: ${made}`,
    `  - Split: ${split}`,
    `  - Wide, not split: ${wide}`,
    '',
    ...cards,
  ].join('\n');

const problems = (text, given = {}) =>
  modulesProblems(text, { presented: ['S01', 'S02'], hits: [], unread: [], ignoreCase: false, ...given });

const hit = (name, lockedBy = []) => ({ path: './src/m.mjs', name, lockedBy });
const EDITS = card('S01', 'edit `src/m.mjs`');
const UNUSED = 'is used by no other production file and is not under Made private';

test('a line with no sub-bullet names the order and each label', () => {
  assert.equal(problems('# P05\n- **Modules:**\n').length, 4);
});

test('a label that is repeated or unknown gives the order message alone', () => {
  const order = ['Modules: sub-bullets must be Made private, Split, and Wide, not split'];
  const text = phaseText('none', [EDITS]);
  assert.deepEqual(problems(text.replace('  - Split: none', '  - Split: none\n  - Split: none')), order);
  assert.deepEqual(problems(text.replace('not split: none', 'not split: none\n  - Other: x')), order);
});

test('one item lists several names, and several items are separated by a semicolon', () => {
  const text = phaseText('src/m.mjs: a, b - S01; src/n.mjs: c - S02', [EDITS, card('S02', 'edit `src/n.mjs`')]);
  const hits = [hit('a'), hit('b'), { path: 'src/n.mjs', name: 'c', lockedBy: [] }];
  assert.deepEqual(problems(text, { hits }), []);
});

test('an item of a Card that is not presented lists nothing and is not checked against the hits', () => {
  const text = phaseText('src/m.mjs: a - S01', [EDITS]);
  assert.deepEqual(problems(text, { presented: [], hits: [hit('a', ['tests/x.test.mjs'])] }), []);
  assert.deepEqual(problems(text, { presented: [], hits: [hit('a')] }), [`Modules: ./src/m.mjs: a ${UNUSED}`]);
});

test('a hit with a locked user may be left out', () => {
  assert.deepEqual(problems(phaseText('none', [EDITS]), { hits: [hit('a', ['tests/x.test.mjs'])] }), []);
});

test('each locked user needs an assertion test-fix Card that names it or a folder above it', () => {
  const testFix = (scope) =>
    card('S02', 'none', ['- **Kind:** test-fix', `- **Scope:** ${scope}`, '- **Acceptance tests:** `tests/calc/`']);
  const hits = [hit('a', ['tests/calc/x.test.mjs', 'tests/other.test.mjs'])];
  const locked = (file) => `Modules: src/m.mjs: a is used by ${file}, and no test-fix Card changes that test`;
  const run = (scope) => problems(phaseText('src/m.mjs: a - S01', [EDITS, testFix(scope)]), { hits });
  assert.deepEqual(run('assertion'), [locked('tests/other.test.mjs')]);
  assert.deepEqual(run('fixture'), [locked('tests/calc/x.test.mjs'), locked('tests/other.test.mjs')]);
});

test('a Card edits a path through a glob, not through a path it creates or deletes', () => {
  const wide = (files) => problems(phaseText('none', [card('S01', files)], { wide: 'src/m.mjs - S01' }));
  const missing = ['Modules: S01 does not edit src/m.mjs'];
  assert.deepEqual(wide('edit `src/*.mjs`'), []);
  assert.deepEqual(wide('create `src/m.mjs`'), missing);
  assert.deepEqual(wide('delete `src/m.mjs`'), missing);
});

test('a split item that names no Card gives no dependency message', () => {
  const text = phaseText('none', [EDITS], { split: 'src/m.mjs - S09' });
  assert.deepEqual(problems(text), ['Modules: no Card S09']);
});

test('a missing Modules line is reported alone', () => {
  assert.deepEqual(problems('# P05\n'), ['Modules: line is missing']);
});

test('a sub-bullet without a colon is a label with an empty value', () => {
  const text = phaseText('none', [EDITS]).replace('Made private: none', 'Made private');
  assert.deepEqual(problems(text), ['Modules: Made private: is missing or empty']);
});

test('a space before the colon of a label is not part of the label', () => {
  assert.deepEqual(problems(phaseText('none', [EDITS]).replace('Split: none', 'Split : none')), []);
});

test('an item is read only when the whole text has the form of its label', () => {
  for (const [label, key, item] of [
    ['Split', 'split', 'x:src/m.mjs - S01'],
    ['Split', 'split', 'src/m.mjs - S01 too'],
    ['Made private', 'made', 'x:src/m.mjs: a - S01'],
    ['Made private', 'made', 'src/m.mjs: a - S01 too'],
  ]) {
    const made = key === 'made' ? item : 'none';
    const text = phaseText(made, [EDITS], key === 'split' ? { split: item } : {});
    assert.deepEqual(problems(text), [`Modules: cannot read ${label}: ${item}`], item);
  }
});

test('every name of a list may be longer than one character', () => {
  const text = phaseText('src/m.mjs: first, second - S01', [EDITS]);
  assert.deepEqual(problems(text, { hits: [hit('first'), hit('second')] }), []);
});

test('a path that holds spaces is edited like any other', () => {
  const path = 'Stryker was here';
  const text = phaseText('none', [card('S01', `edit \`${path}\``)], { wide: `${path} - S01` });
  assert.deepEqual(problems(text), []);
});

test('only a test-fix Card changes a locked user', () => {
  const build = card('S02', 'none', [
    '- **Kind:** build',
    '- **Scope:** assertion',
    '- **Acceptance tests:** `tests/x.test.mjs`',
  ]);
  const text = phaseText('src/m.mjs: a - S01', [EDITS, build]);
  assert.deepEqual(problems(text, { hits: [hit('a', ['tests/x.test.mjs'])] }), [
    'Modules: src/m.mjs: a is used by tests/x.test.mjs, and no test-fix Card changes that test',
  ]);
});
