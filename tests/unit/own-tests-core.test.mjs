import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  dropCreated,
  isTestFile,
  oracleEntries,
  ownTests,
  parseCards,
  preDispatch,
  restoreEntries,
} from '../../core/skills/pull-work/scripts/own-tests-core.mjs';

const card = (id, lines) => [`## ${id} - Card`, '', ...lines, ''].join('\n');
const select = (text, id, { planText = text, oracles = [] } = {}) => {
  const cards = parseCards(text);
  return ownTests(cards.find((c) => c.id === id), { cards, planCards: parseCards(planText), oracles });
};

test('isTestFile matches each test name form on the base name only', () => {
  for (const path of ['a.test.mjs', 'a.spec.js', 'a_test.go', 'test_a.py', 'ATest.java', 'x/ATests.cs']) {
    assert.equal(isTestFile(path), true, path);
  }
  for (const path of ['tests/helpers.mjs', 'a.test.d/b.mjs', 'contest.mjs', 'tests/fixtures/']) {
    assert.equal(isTestFile(path), false, path);
  }
});

test('parseCards splits at line feeds only and reads CRLF text', () => {
  const text = ['## S01 - One', '- **Kind:** build', '- **Scenarios:**', '  - R1-01: a\u2028## S09 - no', '  - Q-x: b',
    '- **Files:** edit `a.mjs`'].join('\r\n');
  const cards = parseCards(text);
  assert.deepEqual(cards.map((c) => c.id), ['S01']);
  assert.deepEqual(cards[0].scenarios, ['R1-01', 'Q-x']);
  assert.deepEqual(cards[0].files, ['a.mjs']);
});

test('oracleEntries reads backticked values, else comma-split text, of every Oracle line', () => {
  assert.deepEqual(oracleEntries('- Oracle: `a/`\u2028`b/`\n- Oracle: c, d\n'), ['a/', 'b/', 'c', 'd']);
});

test('restoreEntries binds " in " to the ID directly before it and treats other words as prose', () => {
  assert.deepEqual(
    restoreEntries('R1-01, R1-02 in `a.test.mjs`, `b.test.mjs` - `--grep R9-99` fails, R1-03 in `notes.md`'),
    [{ id: 'R1-01' }, { id: 'R1-02', path: 'a.test.mjs' }, { path: 'b.test.mjs' }, { id: 'R1-03' }],
  );
});

test('a Card with no test file among its Acceptance tests uses every entry that is not a folder', () => {
  const text = card('S01', ['- **Kind:** verify', '- **Scenarios:**', '  - R1-01: x',
    '- **Acceptance tests:** `t/check.ps1`, `t/fixtures/`']);
  assert.deepEqual(select(text, 'S01'), { lines: [{ ids: ['R1-01'], paths: ['t/check.ps1'] }] });
});

test('a fix Card merges IDs with the same paths and keeps first appearance order', () => {
  const owners = card('S01', ['- **Kind:** build', '- **Scenarios:**', '  - R1-01: x', '  - R1-02: y',
    '- **Acceptance tests:** `a.test.mjs`']);
  const fix = card('S02', ['- **Kind:** fix', '- **Restores:** R1-01, `w.test.mjs`, R1-02']);
  assert.deepEqual(select(fix, 'S02', { planText: owners }), {
    lines: [
      { ids: ['R1-01', 'R1-02'], paths: ['a.test.mjs'] },
      { ids: [], paths: ['w.test.mjs'] },
    ],
  });
});

test('a verify Card never adds a suite line and a Card with nothing to run stops', () => {
  const text = card('S01', ['- **Kind:** verify', '- **Files:** edit `u.test.mjs`']);
  assert.deepEqual(select(text, 'S01'), { stop: 'S01 has no own test' });
});

test('suites under an Oracle path are left out, and a sibling name is not', () => {
  const text = card('S01', ['- **Kind:** build', '- **Files:** edit `t/a.test.mjs`; edit `tx/b.test.mjs`']);
  assert.deepEqual(select(text, 'S01', { oracles: ['t/'] }), { lines: [{ ids: [], paths: ['tx/b.test.mjs'] }] });
});

test('preDispatch gives the word and the source of the commands by Card kind', () => {
  const text = [
    card('S01', ['- **Kind:** test-fix', '- **Scope:** regression']),
    card('S02', ['- **Kind:** fix', '- **Depends on:** S01', '- **Restores:** review - x']),
    card('S03', ['- **Kind:** fix', '- **Restores:** review - x']),
    card('S04', ['- **Kind:** fix', '- **Restores:** mutation - round 1']),
    card('S05', ['- **Kind:** fix', '- **Restores:** R1-01']),
  ].join('');
  const cards = parseCards(text);
  assert.deepEqual(cards.map((c) => preDispatch(c, cards)), [
    { stop: 'S01 is a test-fix Card; Fixture Repair runs it' },
    { word: 'none', from: 'none' },
    { word: 'runs', from: 'doneWhen' },
    { word: 'none', from: 'none' },
    { word: 'fails', from: 'own' },
  ]);
});

test('ownTests with suites off leaves out the test files of Files', () => {
  const text = card('S01', ['- **Kind:** build', '- **Scenarios:**', '  - R1-01: x',
    '- **Acceptance tests:** `a.test.mjs`', '- **Files:** edit `u.test.mjs`']);
  const cards = parseCards(text);
  assert.deepEqual(ownTests(cards[0], { cards, planCards: cards, oracles: [] }, { suites: false }), {
    lines: [{ ids: ['R1-01'], paths: ['a.test.mjs'] }],
  });
});

test('dropCreated removes created test files and drops commands with nothing left to run', () => {
  const [setup] = parseCards(card('S01', ['- **Kind:** setup',
    '- **Files:** create `t/new.test.mjs`, `t/two words.test.mjs`, `src/a.mjs`; edit `t/old.test.mjs`']));
  assert.deepEqual(setup.created, ['t/new.test.mjs', 't/two words.test.mjs', 'src/a.mjs']);
  assert.deepEqual(dropCreated([
    'node --test --test-reporter=tap "./t/new.test.mjs" "t/two words.test.mjs"',
    'npx vitest run t/new.test.mjs',
    'node --test t/new.test.mjs && node --check src/a.mjs',
    'node --test t/new.test.mjs t/old.test.mjs',
    'git  diff --check',
  ], setup), [
    'node --check src/a.mjs',
    'node --test t/old.test.mjs',
    'git  diff --check',
  ]);
});

test('isTestFile reads the test_ prefix only at the start of a name of any length', () => {
  assert.equal(isTestFile('test_parser.py'), true);
  assert.equal(isTestFile('contest_a.py'), false);
});

test('parseCards reads IDs with several digits and letters, and only at the start of a scenario item', () => {
  const [parsed] = parseCards(card('S01', ['- **Adds:** R12-01, Q-abc', '- **Scenarios:** from the spec',
    '  - R12-02: x', '  - Q-def: y', '  see also  - R1-09', '']));
  assert.deepEqual(parsed.adds, ['R12-01', 'Q-abc']);
  assert.deepEqual(parsed.scenarios, ['R12-02', 'Q-def']);
});

test('parseCards gives empty values for the fields a Card does not have', () => {
  const [parsed] = parseCards(card('S01', ['  - R1-01: not under Scenarios']));
  assert.deepEqual(parsed, {
    id: 'S01', kind: '', scope: '', depends: [], scenarios: [], adds: [], restores: '', tests: [], files: [],
    suites: [], created: [], deleted: [], lintFixes: [],
  });
});

test('parseCards ends the Scenarios list at the next field or at the end of the file', () => {
  const [ended] = parseCards(card('S01', ['- **Scenarios:**', '  - R1-01: x', '- **Decisions:**', '  - R1-02: y']));
  assert.deepEqual(ended.scenarios, ['R1-01']);
  const [last] = parseCards('## S01 - Card\n- **Scenarios:**\n  - R1-01: x');
  assert.deepEqual(last.scenarios, ['R1-01']);
});

test('parseCards removes only the carriage return that ends a line', () => {
  const [parsed] = parseCards('## S01 - Card\r\n- **Restores:** a\rb\r\n');
  assert.equal(parsed.restores, 'a\rb');
});

test('parseCards takes a Card only from a heading that starts with its ID and ends it at the next heading', () => {
  const text = ['## Goal', '## Notes on ## S09 - x', '## S01 - One', '## S02 - Two', '- **Kind:** build'].join('\n');
  const cards = parseCards(text);
  assert.deepEqual(cards.map((c) => c.id), ['S01', 'S02']);
  assert.deepEqual(cards.map((c) => c.kind), ['', 'build']);
});

test('oracleEntries ignores other lines and empty entries', () => {
  assert.deepEqual(oracleEntries('- Gate: `z/`, y\n- Oracle: c,, d,\n'), ['c', 'd']);
});

test('suites are left out when any Oracle path is them or holds them', () => {
  const text = card('S01', ['- **Kind:** build',
    '- **Files:** edit `t/a.test.mjs`; edit `u/b.test.mjs`; edit `v/c.test.mjs`; edit `w./d.test.mjs`']);
  assert.deepEqual(select(text, 'S01', { oracles: ['t//', './u/b.test.mjs', 'wd.test.mjs'] }), {
    lines: [{ ids: [], paths: ['v/c.test.mjs', 'w./d.test.mjs'] }],
  });
});

test('a test file among the Acceptance tests is the only target of the IDs', () => {
  const text = card('S01', ['- **Kind:** build', '- **Scenarios:**', '  - R1-01: x',
    '- **Acceptance tests:** `a.test.mjs`, `t/helper.mjs`']);
  assert.deepEqual(select(text, 'S01'), { lines: [{ ids: ['R1-01'], paths: ['a.test.mjs'] }] });
});

test('a Card whose IDs have no path to run in stops', () => {
  const text = card('S01', ['- **Kind:** build', '- **Scenarios:**', '  - R1-01: x']);
  assert.deepEqual(select(text, 'S01'), { stop: 'S01 has no own test' });
});

test('restoreEntries takes a trailing " in " with no path as a plain ID', () => {
  assert.deepEqual(restoreEntries('R1-01 in '), [{ id: 'R1-01' }]);
});

test('a fix Card runs a file whole apart from the IDs selected in it, and its own suites', () => {
  const text = card('S01', ['- **Kind:** fix', '- **Restores:** R1-01 in `a.test.mjs`, `a.test.mjs`',
    '- **Files:** edit `u.test.mjs`']);
  assert.deepEqual(select(text, 'S01'), {
    lines: [
      { ids: ['R1-01'], paths: ['a.test.mjs'] },
      { ids: [], paths: ['a.test.mjs'] },
      { ids: [], paths: ['u.test.mjs'] },
    ],
  });
});

test('a fix Card finds the owner of an ID by its Scenarios or Adds and stops for an unowned ID', () => {
  const owners = [
    card('S01', ['- **Kind:** build', '- **Acceptance tests:** `other.test.mjs`']),
    card('S02', ['- **Kind:** build', '- **Scenarios:**', '  - R1-01: x', '- **Acceptance tests:** `a.test.mjs`']),
    card('S03', ['- **Kind:** test-fix', '- **Adds:** R1-02', '- **Acceptance tests:** `b.test.mjs`']),
  ].join('');
  const fix = card('S04', ['- **Kind:** fix', '- **Restores:** R1-01, R1-02']);
  assert.deepEqual(select(fix, 'S04', { planText: owners }), {
    lines: [{ ids: ['R1-01'], paths: ['a.test.mjs'] }, { ids: ['R1-02'], paths: ['b.test.mjs'] }],
  });
  const unowned = card('S05', ['- **Kind:** fix', '- **Restores:** R9-09']);
  assert.deepEqual(select(unowned, 'S05', { planText: owners }), {
    stop: 'no Card owns R9-09; write it as R9-09 in its backticked test path',
  });
});

test('only a fix Card runs what its Restores names', () => {
  const text = card('S01', ['- **Kind:** docs', '- **Restores:** `a.test.mjs`']);
  assert.deepEqual(select(text, 'S01'), { stop: 'S01 has no own test' });
});

test('a test-fix Card runs its Adds when its Scope is regression, else its Restores', () => {
  const lines = (scope) => card('S01', ['- **Kind:** test-fix', `- **Scope:** ${scope}`, '- **Adds:** R1-01',
    '- **Restores:** R1-02', '- **Acceptance tests:** `a.test.mjs`']);
  assert.deepEqual(select(lines('regression'), 'S01'), { lines: [{ ids: ['R1-01'], paths: ['a.test.mjs'] }] });
  assert.deepEqual(select(lines('fixture'), 'S01'), { lines: [{ ids: ['R1-02'], paths: ['a.test.mjs'] }] });
});

test('a review fix Card runs its regression Cards, else diffs its Files, else stops', () => {
  const text = [
    card('S01', ['- **Kind:** test-fix', '- **Scope:** regression', '- **Adds:** R1-01',
      '- **Acceptance tests:** `a.test.mjs`']),
    card('S02', ['- **Kind:** fix', '- **Depends on:** S01', '- **Restores:** review - x']),
    card('S03', ['- **Kind:** fix', '- **Restores:** review - x', '- **Files:** edit `a.md`']),
    card('S04', ['- **Kind:** fix', '- **Restores:** review - x']),
  ].join('');
  assert.deepEqual(select(text, 'S02'), { lines: [{ ids: ['R1-01'], paths: ['a.test.mjs'] }] });
  assert.deepEqual(select(text, 'S03'), { diff: ['a.md'] });
  assert.deepEqual(select(text, 'S04'), { stop: 'S04 has no own test' });
});

test('setup and mutation fix Cards stop, and only a fix Card is a mutation fix', () => {
  const text = [
    card('S01', ['- **Kind:** setup']),
    card('S02', ['- **Kind:** fix', '- **Restores:** mutation - round 1']),
    card('S03', ['- **Kind:** build', '- **Restores:** mutation - x', '- **Files:** edit `a.test.mjs`']),
  ].join('');
  assert.deepEqual(select(text, 'S01'), { stop: 'S01 is a setup Card; name each suite file in its Done when by hand' });
  assert.deepEqual(select(text, 'S02'), {
    stop: 'S02 is a mutation fix Card; mutation-round.mjs writes its Done when',
  });
  assert.deepEqual(select(text, 'S03'), { lines: [{ ids: [], paths: ['a.test.mjs'] }] });
});

test('preDispatch treats only a fix Card as a review fix and only regression Cards as regressions', () => {
  const cards = parseCards([
    card('S01', ['- **Kind:** setup']),
    card('S02', ['- **Kind:** verify', '- **Restores:** review - x']),
    card('S03', ['- **Kind:** test-fix', '- **Scope:** regression']),
    card('S04', ['- **Kind:** fix', '- **Depends on:** S01', '- **Restores:** review - x']),
  ].join(''));
  assert.deepEqual([0, 1, 3].map((i) => preDispatch(cards[i], cards)), [
    { word: 'runs', from: 'doneWhen' },
    { word: 'passes', from: 'own' },
    { word: 'runs', from: 'doneWhen' },
  ]);
});

test('dropCreated unwraps a wholly quoted path only and keeps the rest of each command', () => {
  const [setup] = parseCards(card('S01', ['- **Kind:** setup',
    '- **Files:** create `t/new.test.mjs`, `t/two words.test.mjs`']));
  assert.deepEqual(dropCreated([
    "node --test 't/new.test.mjs'",
    'node --test "t/two words.test.mjs',
    "node --test t/'new.test.mjs'",
    "node --test 't/new'.test.mjs",
    'node --test t/new.test.mjs && npm test',
    'node --test t/new.test.mjs t/old.test.mjs && node --check src/a.mjs',
    'check t/new.test.mjs t/old.test.mjs tail&&',
    '',
  ], setup), [
    "node --test t/'new.test.mjs'",
    "node --test 't/new'.test.mjs",
    'npm test',
    'node --test t/old.test.mjs && node --check src/a.mjs',
    'check t/old.test.mjs tail&&',
    '',
  ]);
});

test('dropCreated counts neither an option, an option value, nor another file as a test file left to run', () => {
  const [setup] = parseCards(card('S01', ['- **Kind:** setup', '- **Files:** create `t/new.test.mjs`']));
  assert.deepEqual(dropCreated([
    'npx vitest run t/new.test.mjs src/a.mjs --config=x.test.mjs',
    'node --test t/new.test.mjs --require ./setup.test.mjs',
  ], setup), []);
});

test('dropCreated keeps a segment that lost a path only when a test file is left after its runner prefix', () => {
  const [setup] = parseCards(card('S01', ['- **Kind:** setup', '- **Files:** create `t/new.test.mjs`']));
  assert.deepEqual(dropCreated([
    'node --test t/new.test.mjs --test-force-exit',
    'node --test t/new.test.mjs --require ./setup.mjs',
    'npx vitest run t/new.test.mjs --config=x.test.mjs',
    'node --test t/new.test.mjs "--import=./a.test.mjs"',
    't/new.test.mjs',
    'node --test t/new.test.mjs "t/**/*.test.mjs"',
    "npx vitest run t/new.test.mjs 't/old.test.mjs' --coverage",
  ], setup), [
    'node --test "t/**/*.test.mjs"',
    "npx vitest run 't/old.test.mjs' --coverage",
  ]);
});

test('dropCreated drops a created test file written in single quotes with a space in its name', () => {
  const [setup] = parseCards(card('S01', ['- **Kind:** setup', '- **Files:** create `t/two words.test.mjs`']));
  assert.deepEqual(dropCreated(["node --test 't/two words.test.mjs' t/old.test.mjs"], setup), ['node --test t/old.test.mjs']);
});

test('dropCreated drops a created test file in the literal pattern form and as written', () => {
  const [setup] = parseCards(card('S01', ['- **Kind:** setup', '- **Files:** create `./t/[id]/{a}.test.mjs`']));
  assert.deepEqual(dropCreated([
    'node --test "t/[[]id]/?a?.test.mjs" t/old.test.mjs',
    'node --test "./t/[[]id]/?a?.test.mjs"',
    'npx vitest run "t/[id]/{a}.test.mjs" t/old.test.mjs',
    'node --test "t/[[]id]/other.test.mjs"',
  ], setup), [
    'node --test t/old.test.mjs',
    'npx vitest run t/old.test.mjs',
    'node --test "t/[[]id]/other.test.mjs"',
  ]);
});

test('parseCards gives the paths whose nearest verb is delete', () => {
  const [parsed] = parseCards(card('S01', ['- **Files:** edit `a.mjs`; delete `b.mjs`, `c.mjs`; create `d.mjs`']));
  assert.deepEqual(parsed.deleted, ['b.mjs', 'c.mjs']);
  assert.deepEqual(parsed.created, ['d.mjs']);
});

test('a cleanup fix Card runs its Suites whole, or diffs its Files when it has none', () => {
  const withSuites = card('S01', ['- **Kind:** fix', '- **Restores:** cleanup - old lint errors in a.mjs',
    '- **Suites:** `u/a.test.mjs`, `u/b.test.mjs`', '- **Files:** edit `a.mjs`; edit `u/c.test.mjs`']);
  assert.deepEqual(select(withSuites, 'S01'), { lines: [{ ids: [], paths: ['u/a.test.mjs', 'u/b.test.mjs'] }] });
  assert.deepEqual(select(withSuites, 'S01', { oracles: ['u/'] }), {
    lines: [{ ids: [], paths: ['u/a.test.mjs', 'u/b.test.mjs'] }],
  });
  const noSuites = card('S02', ['- **Kind:** fix', '- **Restores:** cleanup - x', '- **Suites:** none',
    '- **Files:** edit `a.mjs`']);
  assert.deepEqual(select(noSuites, 'S02'), { diff: ['a.mjs'] });
});

test('parseCards reads the Old lint fixes sub-bullets up to the next field', () => {
  const [parsed] = parseCards(card('S01', ['- **Old lint fixes:**', '  - a.mjs:1 r - m', '', '  - b.mjs:2 s - n',
    '- **Patterns:** x', '  - not a fix']));
  assert.deepEqual(parsed.lintFixes, ['a.mjs:1 r - m', 'b.mjs:2 s - n']);
});

test('parseCards reads Old lint fixes only from the line that starts with the field', () => {
  const [parsed] = parseCards(card('S01', ['- **Do not:** add a - **Old lint fixes:**', '  - a.mjs:1 r - m']));
  assert.deepEqual(parsed.lintFixes, []);
});

test('parseCards ends the Old lint fixes list at the end of the file', () => {
  const [parsed] = parseCards('## S01 - Card\n- **Old lint fixes:**\n  - a.mjs:1 r - m');
  assert.deepEqual(parsed.lintFixes, ['a.mjs:1 r - m']);
});

test('preDispatch expects the own tests of a cleanup fix Card to pass, and only a fix Card is one', () => {
  const cards = parseCards([
    card('S01', ['- **Kind:** fix', '- **Restores:** cleanup - old lint errors']),
    card('S02', ['- **Kind:** build', '- **Restores:** cleanup - old lint errors']),
  ].join(''));
  assert.deepEqual(cards.map((c) => preDispatch(c, cards)), [
    { word: 'passes', from: 'own' },
    { word: 'fails', from: 'own' },
  ]);
});
