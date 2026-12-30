import { test } from 'node:test';
import assert from 'node:assert/strict';
import { moveCardProblems } from '../../core/skills/work-planner/scripts/move-cards-core.mjs';

const testFile = (ids) => ids.map((id) => `test('[${id}] a case', () => {\n  assert.ok(true);\n});\n`).join('\n');

const card = (id, lines) => [`## ${id} - Slice`, '', ...lines].join('\n');

const moveCard = (
  moves,
  { id = 'S02', restores = 'R1-01, R1-02', tests = '`t/a.test.mjs`, `t/unit/a.test.mjs`' } = {},
) =>
  card(id, [
    '- **Kind:** test-fix',
    '- **Scope:** move',
    '- **Depends on:** S03',
    '- **Moves:**',
    ...moves.map((line) => `  - ${line}`),
    `- **Restores:** ${restores}`,
    `- **Acceptance tests:** ${tests}`,
    '- **Public functions:**',
    '  - src/m.mjs: f() -> number - used by bin/m.mjs',
  ]);

const MOVE = 't/a.test.mjs -> t/unit/a.test.mjs: moves R1-02; stays R1-01';
const FILES = { 't/a.test.mjs': testFile(['R1-01', 'R1-02']), 't/unit/a.test.mjs': testFile(['R1-02']) };

const problems = (cards, given = {}) =>
  moveCardProblems(['# P05', '', ...(given.header ?? []), '', ...cards].join('\n'), {
    presented: ['S02'],
    lane: 'standard',
    waiting: ['t/a.test.mjs'],
    textOf: (path) => FILES[path] ?? null,
    isSuite: (path) => path.startsWith('t/unit/'),
    ignoreCase: false,
    ...given,
  });

test('a phase without a move Card has no problem, also in the small lane', () => {
  assert.deepEqual(problems([card('S01', ['- **Kind:** build'])], { lane: 'small' }), []);
});

test('the limit counts Cards that are not presented, and off needs a reason', () => {
  const cards = [moveCard([MOVE]), moveCard([MOVE], { id: 'S04' })];
  const many = ['Move Cards: S02, S04 - a Phase has one'];
  assert.deepEqual(problems(cards), many);
  assert.deepEqual(problems(cards, { header: ['- **Move limit:** off - '] }), many);
  assert.deepEqual(problems(cards, { header: ['- **Move limit:** off - R1 asks for it'] }), []);
});

test('a kept line is checked for its state and its IDs, and stands in no other field', () => {
  const kept = 't/k.test.mjs: stays R1-07 - runs two commands';
  const textOf = (path) => (path === 't/k.test.mjs' ? testFile(['R1-08']) : (FILES[path] ?? null));
  assert.deepEqual(problems([moveCard([MOVE, kept])], { textOf }), [
    'Moves: S02: t/k.test.mjs is not waiting in the Slow Test List',
    'Moves: S02: t/k.test.mjs has a case of R1-08 that the Card does not list',
    'Moves: S02: t/k.test.mjs has no case of R1-07',
  ]);
});

test('only the first line of a path that stands twice is checked', () => {
  const kept = 't/a.test.mjs: stays R1-09 - slow';
  assert.deepEqual(problems([moveCard([MOVE, kept])]), ['Moves: S02: t/a.test.mjs is named twice']);
});

test('a Card behind the dependency chain or of kind test-fix needs no direct dependency', () => {
  const build = (id, depends) =>
    card(id, ['- **Kind:** build', `- **Depends on:** ${depends}`, '- **Files:** edit `src/*.mjs`']);
  const fix = card('S05', ['- **Kind:** test-fix', '- **Files:** edit `src/m.mjs`']);
  const cards = [build('S01', 'none'), build('S03', 'S01'), moveCard([MOVE]), fix];
  assert.deepEqual(problems(cards), []);
  assert.deepEqual(problems([...cards, build('S06', 'none')]), [
    'Moves: S02: must depend on S06, which edits src/m.mjs',
  ]);
});

test('old files that share a unit suite are counted together, once per ID', () => {
  const olds = ['t/a.test.mjs', 't/b.test.mjs'];
  const lines = olds.map((path) => `${path} -> t/unit/u.test.mjs: moves R1-02; stays none`);
  const tests = '`t/a.test.mjs`, `t/b.test.mjs`, `t/unit/u.test.mjs`';
  const cards = [moveCard(lines, { tests, restores: 'R1-02' })];
  const given = (unit) => ({
    waiting: olds,
    textOf: (path) => testFile(path.startsWith('t/unit/') ? unit : ['R1-02']),
  });
  assert.deepEqual(problems(cards, given(['R1-02'])), [
    'Moves: S02: R1-02 has 2 cases in t/a.test.mjs, t/b.test.mjs and 1 in the unit suites',
  ]);
  assert.deepEqual(problems(cards, given(['R1-02', 'R1-02'])), []);
});

test('a path in another plain form is not the same path as the plain one', () => {
  const spelled = './t/a.test.mjs';
  const textOf = (path) => (path === spelled ? FILES['t/a.test.mjs'] : (FILES[path] ?? null));
  assert.deepEqual(problems([moveCard([`${spelled} -> t/unit/a.test.mjs: moves R1-02; stays R1-01`])], { textOf }), [
    `Moves: S02: ${spelled} is not waiting in the Slow Test List`,
    `Moves: S02: Acceptance tests does not name ${spelled}`,
  ]);
});

test('a suite path with a double slash is no locked unit suite, even when isSuite answers true', () => {
  const suite = 't/unit//a.test.mjs';
  const textOf = (path) => (path === suite ? FILES['t/unit/a.test.mjs'] : (FILES[path] ?? null));
  const cards = [
    moveCard([`t/a.test.mjs -> ${suite}: moves R1-02; stays R1-01`], { tests: '`t/a.test.mjs`, `t/unit//a.test.mjs`' }),
  ];
  assert.deepEqual(problems(cards, { textOf }), [`Moves: S02: ${suite} is no locked unit suite`]);
});

// The problems of one move Card whose old files and unit suites hold the given case IDs.
const problemsOf = (entries, ids) => {
  const lines = entries.map(
    ([old, units, moves = 'R1-02', stays = 'none']) =>
      `t/${old} -> ${units.map((unit) => `t/unit/${unit}`).join(', ')}: moves ${moves}; stays ${stays}`,
  );
  const paths = entries.flatMap(([old, units]) => [`t/${old}`, ...units.map((unit) => `t/unit/${unit}`)]);
  const tests = paths.map((path) => `\`${path}\``).join(', ');
  return problems([moveCard(lines, { tests, restores: 'R1-02, R1-03' })], {
    waiting: entries.map(([old]) => `t/${old}`),
    textOf: (path) => testFile(ids[path.split('/').at(-1)] ?? []),
  });
};
const short = (had, paths, has) => `Moves: S02: R1-02 has ${had} cases in ${paths} and ${has} in the unit suites`;
const ONE = ['R1-02'];
const TWO = ['R1-02', 'R1-02'];

test('old files without a common unit suite are counted apart', () => {
  const entries = [
    ['a.mjs', ['u.mjs']],
    ['b.mjs', ['v.mjs']],
  ];
  const ids = { 'a.mjs': TWO, 'b.mjs': TWO, 'u.mjs': ONE, 'v.mjs': ONE };
  assert.deepEqual(problemsOf(entries, ids), [short(2, 't/a.mjs', 1), short(2, 't/b.mjs', 1)]);
});

test('one shared unit suite joins an old file to a set', () => {
  const entries = [
    ['a.mjs', ['u.mjs']],
    ['c.mjs', ['u.mjs', 'v.mjs']],
    ['b.mjs', ['v.mjs']],
  ];
  const ids = { 'a.mjs': ONE, 'b.mjs': ONE, 'c.mjs': ONE, 'u.mjs': ONE, 'v.mjs': ONE };
  assert.deepEqual(problemsOf(entries, ids), [short(3, 't/a.mjs, t/c.mjs, t/b.mjs', 2)]);
});

test('a set stays counted when an unrelated old file follows it', () => {
  const entries = [
    ['a.mjs', ['u.mjs']],
    ['b.mjs', ['u.mjs']],
    ['c.mjs', ['v.mjs']],
  ];
  const ids = { 'a.mjs': ONE, 'b.mjs': ONE, 'c.mjs': ONE, 'u.mjs': ONE, 'v.mjs': ONE };
  assert.deepEqual(problemsOf(entries, ids), [short(2, 't/a.mjs, t/b.mjs', 1)]);
});

test('only the whole set is counted once a later old file joins it', () => {
  const entries = [
    ['a.mjs', ['u.mjs']],
    ['c.mjs', ['u.mjs']],
    ['d.mjs', ['u.mjs', 'w.mjs']],
  ];
  const ids = { 'a.mjs': ONE, 'c.mjs': ONE, 'u.mjs': ONE, 'w.mjs': ONE };
  assert.deepEqual(problemsOf(entries, ids), ['Moves: S02: t/d.mjs has no case of R1-02']);
});

test('a shared count takes only the old files that move the ID and do not keep it', () => {
  const entries = [
    ['a.mjs', ['u.mjs']],
    ['b.mjs', ['u.mjs'], 'R1-02', 'R1-02'],
    ['c.mjs', ['u.mjs'], 'R1-03', 'R1-02'],
  ];
  const ids = { 'a.mjs': ONE, 'b.mjs': ONE, 'c.mjs': ['R1-02', 'R1-03'], 'u.mjs': ['R1-02', 'R1-03'] };
  assert.deepEqual(problemsOf(entries, ids), []);
});

test('a single short old file does not hide a later short set', () => {
  const entries = [
    ['a.mjs', ['v.mjs']],
    ['b.mjs', ['u.mjs']],
    ['c.mjs', ['u.mjs']],
  ];
  const ids = { 'a.mjs': TWO, 'b.mjs': ONE, 'c.mjs': ONE, 'u.mjs': ONE, 'v.mjs': ONE };
  assert.deepEqual(problemsOf(entries, ids), [short(2, 't/a.mjs', 1), short(2, 't/b.mjs, t/c.mjs', 1)]);
});

test('an ID without any case in the unit suites is named once and not counted', () => {
  const entries = [
    ['a.mjs', ['u.mjs']],
    ['b.mjs', ['u.mjs']],
  ];
  const found = problemsOf(entries, { 'a.mjs': ONE, 'b.mjs': ONE });
  assert.deepEqual(found, ['Moves: S02: no case of R1-02 in t/unit/u.mjs']);
});

test('a missing unit suite holds no case', () => {
  const textOf = (path) => (path === 't/a.test.mjs' ? FILES[path] : null);
  assert.deepEqual(problems([moveCard([MOVE])], { textOf }), ['Moves: S02: no case of R1-02 in t/unit/a.test.mjs']);
});

test('an ID that moves and stays may have fewer cases in the unit suites', () => {
  const textOf = (path) => (path === 't/a.test.mjs' ? testFile(['R1-01', ...TWO]) : FILES[path]);
  const move = 't/a.test.mjs -> t/unit/a.test.mjs: moves R1-02; stays R1-01, R1-02';
  assert.deepEqual(problems([moveCard([move])], { textOf }), []);
});

test('long and Q IDs count as named by Restores', () => {
  const ids = 'R147-01, Q-no-loss';
  const textOf = () => testFile(['R147-01', 'Q-no-loss']);
  const move = `t/a.test.mjs -> t/unit/a.test.mjs: moves ${ids}; stays none`;
  assert.deepEqual(problems([moveCard([move], { restores: ids })], { textOf }), []);
});

test('a Restores without any ID names none of them', () => {
  assert.deepEqual(problems([moveCard([MOVE], { restores: 'none' })]).sort(), [
    'Moves: S02: Restores does not name R1-01',
    'Moves: S02: Restores does not name R1-02',
  ]);
});

test('an absolute suite path and one above the root are no locked unit suite', () => {
  for (const suite of ['/t/unit/a.test.mjs', '../t/unit/a.test.mjs']) {
    const move = `t/a.test.mjs -> ${suite}: moves R1-02; stays R1-01`;
    const cards = [moveCard([move], { tests: `\`t/a.test.mjs\`, \`${suite}\`` })];
    const textOf = (path) => (path === suite ? FILES['t/unit/a.test.mjs'] : FILES[path]);
    const found = problems(cards, { textOf, isSuite: () => true });
    assert.deepEqual(found, [`Moves: S02: ${suite} is no locked unit suite`]);
  }
});

test('the Moves field is the line that holds only its name', () => {
  const rows = ['see - **Moves:**', '- **Moves:** listed below', '- **Moves:** '].join('\n');
  assert.deepEqual(problems([moveCard([MOVE]).replace('- **Moves:**', () => rows)]), []);
});

test('the Moves field may stand directly below the heading', () => {
  const [heading, , kind, scope, depends, ...rest] = moveCard([MOVE]).split('\n');
  const moves = rest.slice(0, 2);
  const card1 = [heading, ...moves, kind, scope, depends, ...rest.slice(2)].join('\n');
  assert.deepEqual(problems([card1]), []);
});

test('the Move limit may be off with more than one space before the word', () => {
  const cards = [moveCard([MOVE]), moveCard([MOVE], { id: 'S04' })];
  assert.deepEqual(problems(cards, { header: ['- **Move limit:**  off - R1 asks for it'] }), []);
});

test('only a test-fix Card of Scope move is a move Card', () => {
  const cards = [
    card('S01', ['- **Kind:** build', '- **Scope:** move']),
    card('S02', ['- **Kind:** test-fix', '- **Scope:** regression']),
  ];
  assert.deepEqual(problems(cards, { lane: 'small' }), []);
});

test('a move Card that is not presented is not checked by itself', () => {
  const cards = [moveCard([MOVE]), moveCard(['bad'], { id: 'S04' })];
  assert.deepEqual(problems(cards), ['Move Cards: S02, S04 - a Phase has one']);
});

test('a Card depends only for the listed modules that another Card edits', () => {
  const build = (file) => card('S06', ['- **Kind:** build', '- **Depends on:** none', `- **Files:** edit \`${file}\``]);
  const two = `${moveCard([MOVE])}\n  - src/n.mjs: g() -> number - used by bin/n.mjs`;
  assert.deepEqual(problems([two, build('src/n.mjs')]), ['Moves: S02: must depend on S06, which edits src/n.mjs']);
  assert.deepEqual(problems([two, build('src/other.mjs')]), []);
  const odd = `${moveCard([MOVE])}\n  - Stryker was here: g() - used`;
  assert.deepEqual(problems([odd, build('Stryker was here')]), [
    'Moves: S02: must depend on S06, which edits Stryker was here',
  ]);
});
