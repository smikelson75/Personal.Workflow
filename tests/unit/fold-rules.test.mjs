import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  addFindings,
  approvalRefusal,
  checkTargetRules,
  fileKind,
  movesForTarget,
  sortSuite,
  sortSupportFiles,
  uniqueDests,
  untestedAfterFold,
  untestedFromFold,
} from '../../core/skills/retire-product/scripts/fold-rules.mjs';
import { listReferences } from '../../core/skills/retire-product/scripts/suite-paths.mjs';

const TARGETS = ['one', 'two'];
const move = (id, target) => ({ id, action: 'move', target });
const drop = (id) => ({ id, action: 'drop', target: null });
const moveSuite = (path, target) => ({ path, action: 'move', target });

function sortSupport({ suites = [], support, refs = {}, pinned = new Map(), targets = TARGETS }) {
  const entries = sortSupportFiles({
    suites,
    supportPaths: new Map(support.map((path) => [path, 'old'])),
    targets,
    refsOf: (path) => refs[path] ?? [],
    pinned,
  });
  return entries.map((e) => [e.path, e.action, e.target]);
}

test('a file holding a scenario ID is a suite and any other file is support', () => {
  assert.equal(fileKind("test('[R3-01] holds', () => {});"), 'suite');
  assert.equal(fileKind('// see R3, R3- and XR3-01\nexport const a = 1;'), 'support');
  assert.equal(fileKind(''), 'support');
});

test('a suite moves to the target with the most of its moving requirements', () => {
  const requirements = [move('R1', 'one'), move('R2', 'two'), move('R3', 'two'), drop('R4')];
  const sort = (text) => sortSuite(text, { requirements, targets: TARGETS });
  assert.deepEqual(sort('R1-01 R2-01 R3-01'), { action: 'move', target: 'two' });
  assert.deepEqual(sort('R1-01 R1-02 R1-03 R2-01 R3-01'), { action: 'move', target: 'two' });
  assert.deepEqual(sort('R1-01 R2-01'), { action: 'move', target: 'one' });
  assert.deepEqual(sort('R4-01 R9-01'), { action: 'drop', target: null });
});

test('a suite is dropped when there is no target', () => {
  assert.deepEqual(sortSuite('R1-01', { requirements: [drop('R1')], targets: [] }), {
    action: 'drop',
    target: null,
  });
});

test('support files take every target of the Move suites that reach them, in targets order', () => {
  const rows = sortSupport({
    suites: [moveSuite('b.test', 'two'), moveSuite('a.test', 'one'), { path: 'c.test', action: 'drop', target: null }],
    support: ['z', 'deep', 'only-dropped'],
    refs: { 'b.test': ['z'], 'a.test': ['z'], 'c.test': ['only-dropped'], z: ['deep'], deep: ['z'] },
  });
  assert.deepEqual(rows, [
    ['deep', 'move', 'one'],
    ['deep', 'move', 'two'],
    ['only-dropped', 'drop', null],
    ['z', 'move', 'one'],
    ['z', 'move', 'two'],
  ]);
});

test('reach does not pass through another suite', () => {
  const rows = sortSupport({
    suites: [moveSuite('a.test', 'one'), { path: 'b.test', action: 'drop', target: null }],
    support: ['helper'],
    refs: { 'a.test': ['b.test'], 'b.test': ['helper'] },
  });
  assert.deepEqual(rows, [['helper', 'drop', null]]);
});

test('a pinned drop wins over reach and pinned targets are added to it', () => {
  const rows = sortSupport({
    suites: [moveSuite('a.test', 'two')],
    support: ['gone', 'extra', 'unused'],
    refs: { 'a.test': ['gone', 'extra'] },
    pinned: new Map([
      ['gone', 'drop'],
      ['extra', new Set(['one'])],
      ['unused', new Set(['two'])],
    ]),
  });
  assert.deepEqual(rows, [
    ['extra', 'move', 'one'],
    ['extra', 'move', 'two'],
    ['gone', 'drop', null],
    ['unused', 'move', 'two'],
  ]);
});

function check(text, { kind = 'suite', destPath = 'tests/one/a', targetRids = [], outgoing = {} } = {}) {
  return checkTargetRules({
    entry: { kind, destPath },
    text,
    targetRids: new Set(targetRids),
    outgoingRids: new Set(Object.keys(outgoing)),
    moveTargetOf: (rid) => outgoing[rid] ?? null,
  }).map((f) => [f.rule, f.evidence, f.lines]);
}

test('R139 matches only quoted docs and README paths, once per value with unique ascending lines', () => {
  const text = [
    `a('docs', "docs");`,
    `b('docs/a.md', 'x/README.md', 'README.md');`,
    `c('docsite', 'x/docs/a', 'MYREADME.md', docs, \`docs\`);`,
    `d("docs");`,
  ].join('\r\n');
  assert.deepEqual(check(text), [
    ['R139', 'docs', [1, 4]],
    ['R139', 'docs/a.md', [2]],
    ['R139', 'x/README.md', [2]],
    ['R139', 'README.md', [2]],
  ]);
});

test('R126 applies only to a destination under .github/ and keeps the word as written', () => {
  const upper = 'Grem' + 'lins';
  const lower = 'cargo-' + 'mutants';
  const text = `// ${upper} ${lower}\n// ${upper}`;
  assert.deepEqual(check(text, { kind: 'support', destPath: '.github/x' }), [
    ['R126', upper, [1, 2]],
    ['R126', lower, [1]],
  ]);
  assert.deepEqual(check(text, { destPath: 'tests/.github/x' }), []);
});

test('R126 under a Workflow source also applies to a destination under core/', () => {
  const upper = 'Grem' + 'lins';
  const findingsFor = (destPath, workflowSource) =>
    checkTargetRules({
      entry: { kind: 'support', destPath },
      text: `// ${upper}`,
      targetRids: new Set(),
      outgoingRids: new Set(),
      moveTargetOf: () => null,
      workflowSource,
    }).map((f) => [f.rule, f.evidence, f.lines]);
  assert.deepEqual(findingsFor('core/x', true), findingsFor('.github/x', true));
  assert.deepEqual(findingsFor('core/x', true), [['R126', upper, [1]]]);
  assert.deepEqual(findingsFor('tests/core/x', true), []);
  assert.deepEqual(findingsFor('core/x', false), []);
});

test('scenario findings name why the R# is absent from the target, in suites only', () => {
  const text = 'R1-01 R2-01 R3-01 R4-01\nR2-01';
  const options = { targetRids: ['R1'], outgoing: { R1: 'one', R2: null, R3: 'two' } };
  assert.deepEqual(check(text, options), [
    ['scenario', 'R2-01 (drop)', [1, 2]],
    ['scenario', 'R3-01 (moves to two)', [1]],
    ['scenario', 'R4-01 (unknown)', [1]],
  ]);
  assert.deepEqual(check(text, { ...options, kind: 'support' }), []);
});

test('findings are ordered by first line, then rule', () => {
  const word = 'stry' + 'ker';
  const text = `R9-01 ${word} 'docs'\n'README.md'`;
  assert.deepEqual(
    check(text, { destPath: '.github/x' }).map(([rule]) => rule),
    ['R139', 'R126', 'scenario', 'R139'],
  );
});

test('addFindings flags suites via broken support files of the same target and clears stale findings', () => {
  const texts = {
    'a.test': 'R1-01',
    'b.test': "'docs' R2-01",
    deep: "'docs'",
    mid: '',
  };
  const entry = (path, kind, target) => ({
    path,
    kind,
    action: target ? 'move' : 'drop',
    target,
    destPath: target ? `tests/${target}/${path}` : null,
    findings: ['stale'],
  });
  const result = addFindings({
    entries: [
      entry('a.test', 'suite', 'one'),
      entry('b.test', 'suite', null),
      entry('deep', 'support', 'one'),
      entry('mid', 'support', 'one'),
    ],
    requirements: [move('R1', 'one'), drop('R2')],
    specTextOf: () => '',
    readText: (path) => texts[path],
    refsOf: (path) => ({ 'a.test': ['mid'], mid: ['deep'] })[path] ?? [],
  });
  assert.deepEqual(
    result.map((e) => e.findings),
    [['via deep'], undefined, ['R139 docs line 1'], []],
  );
});

test('a moving R# is untested unless a Move entry to its target holds one of its scenario IDs', () => {
  const texts = { a: 'R1-01 R2-01', b: 'R3-01', c: 'R40-01 XR4-01' };
  const requirements = [move('R1', 'one'), move('R2', 'two'), move('R3', 'one'), move('R4', 'one'), drop('R5')];
  const suites = [moveSuite('a', 'one'), { path: 'b', action: 'drop', target: null }, moveSuite('c', 'one')];
  const untested = untestedAfterFold({ requirements, suites, readText: (path) => texts[path] });
  assert.deepEqual(
    untested.map((r) => r.id),
    ['R2', 'R3', 'R4'],
  );
});

test('listReferences returns tracked targets with 1-based lines', () => {
  const text = [
    "import './help.mjs';",
    "import missing from './nope.mjs';",
    "// import './commented.mjs';",
    "const c = require('./cjs');",
    "const u = new URL('../data/x.json', import.meta.url);",
    "const d = join(__dirname, '..', 'data');",
  ].join('\n');
  const tracked = new Set(['old/suite/help.mjs', 'old/suite/commented.mjs', 'old/suite/cjs.js', 'old/data/x.json']);
  assert.deepEqual(listReferences(text, { fromPath: 'old/suite/a.test.mjs', tracked }), [
    { target: 'old/suite/help.mjs', line: 1 },
    { target: 'old/suite/cjs.js', line: 4 },
    { target: 'old/data/x.json', line: 5 },
  ]);
});

test('approvalRefusal is null when no Move entry has findings and counts each Move entry with findings', () => {
  const clean = { suites: [{ path: 'a', action: 'move', findings: [] }, { path: 'b', action: 'drop', findings: [] }] };
  assert.equal(approvalRefusal(clean), null);

  const one = {
    suites: [
      { path: 'a', action: 'move', findings: ['R139 docs/x.md line 3'] },
      { path: 'b', action: 'drop', findings: [] },
      { path: 'c', action: 'move', findings: [] },
    ],
  };
  assert.equal(
    approvalRefusal(one),
    'Approval refused: 1 Move rows break target rules; change each to -> drop, or cancel.',
  );

  const two = {
    suites: [
      { path: 'a', action: 'move', findings: ['via x'] },
      { path: 'b', action: 'move', findings: ['R126 word line 2'] },
    ],
  };
  assert.equal(
    approvalRefusal(two),
    'Approval refused: 2 Move rows break target rules; change each to -> drop, or cancel.',
  );
});

test('movesForTarget prefers the copy in the target and falls back to the first Move entry', () => {
  const entry = (path, target) => ({ path, action: 'move', target, destPath: `${target}/${path}` });
  const suites = [
    entry('shared', 'one'),
    entry('shared', 'two'),
    entry('only-one', 'one'),
    { path: 'gone', action: 'drop', target: null, destPath: null },
  ];
  assert.deepEqual([...movesForTarget(suites, 'two')], [
    ['shared', 'two/shared'],
    ['only-one', 'one/only-one'],
  ]);
  assert.deepEqual([...movesForTarget(suites, 'one')], [
    ['shared', 'one/shared'],
    ['only-one', 'one/only-one'],
  ]);
  assert.equal(movesForTarget(suites, 'three').get('shared'), 'one/shared');
});

test('untestedFromFold lists R#s the fold added with no added scenario ID, ascending', () => {
  const baseSpec = '### R1 - old\n';
  const headSpec = '### R1 - old\n### R30 - b\n### R2 - a\n### R29 - c\n### R3 - d\n';
  assert.deepEqual(
    untestedFromFold({ baseSpec, headSpec, addedTexts: ["test('[R2-01] ok', () => {});", 'R3-02 and XR29-01'] }),
    ['R29', 'R30'],
  );
  assert.deepEqual(untestedFromFold({ baseSpec: null, headSpec: '### R5 - x\n', addedTexts: [] }), ['R5']);
  assert.deepEqual(untestedFromFold({ baseSpec, headSpec: null, addedTexts: [] }), []);
});

test('a scenario ID is read whole when its R# has several digits', () => {
  assert.equal(fileKind('R12-01'), 'suite');
});

test('R126 evidence is the whole tool name', () => {
  const words = ['Stry' + 'ker', 'GREM' + 'LINS', 'cargo-' + 'mutants'];
  assert.deepEqual(
    check(words.join(' '), { kind: 'support', destPath: '.github/x' }).map(([, evidence]) => evidence),
    words,
  );
});

test('support reach asks for the references of the suite and the reached support files only', () => {
  const refs = new Map([
    ['a.test', ['helper']],
    ['helper', []],
  ]);
  const refsOf = (path) => {
    assert.ok(refs.has(path), `unexpected path ${path}`);
    return refs.get(path);
  };
  const entries = sortSupportFiles({
    suites: [moveSuite('a.test', 'one')],
    supportPaths: new Map([['helper', 'old']]),
    targets: TARGETS,
    refsOf,
    pinned: new Map(),
  });
  assert.deepEqual(entries, [{ path: 'helper', oraclePath: 'old', kind: 'support', action: 'move', target: 'one' }]);
});

const planEntry = (path, kind, target) => ({
  path,
  kind,
  action: target ? 'move' : 'drop',
  target,
  destPath: target ? `tests/${target}/${path}` : null,
});

function findingsOf({ entries, requirements, texts, specs = {}, refs = {} }) {
  const result = addFindings({
    entries,
    requirements,
    specTextOf: (target) => specs[target] ?? '',
    readText: (path) => texts[path],
    refsOf: (path) => refs[path] ?? [],
  });
  return Object.fromEntries(result.map((e) => [e.path, e.findings]));
}

test('addFindings names the fate of each R# that will not be in the target', () => {
  const found = findingsOf({
    entries: [planEntry('a.test', 'suite', 'one')],
    requirements: [move('R1', 'one'), drop('R2'), move('R3', 'two')],
    texts: { 'a.test': 'R1-01 R2-01 R3-01 R9-01\nR2-01' },
  });
  assert.deepEqual(found['a.test'], [
    'scenario R2-01 (drop) line 1, 2',
    'scenario R3-01 (moves to two) line 1',
    'scenario R9-01 (unknown) line 1',
  ]);
});

test('addFindings counts the R# headings already in the target spec', () => {
  const found = findingsOf({
    entries: [planEntry('a.test', 'suite', 'one')],
    requirements: [],
    specs: { one: '# Spec\n### R12 - kept\n#### R5 - sub-heading\nsee ### R6 here\n' },
    texts: { 'a.test': 'R12-01 R5-01 R6-01' },
  });
  assert.deepEqual(found['a.test'], ['scenario R5-01 (unknown) line 1', 'scenario R6-01 (unknown) line 1']);
});

test('addFindings flags a suite only for broken support files it reaches with its own target, by path', () => {
  const found = findingsOf({
    entries: [
      planEntry('a.test', 'suite', 'one'),
      planEntry('b.test', 'suite', 'one'),
      planEntry('z', 'support', 'one'),
      planEntry('m', 'support', 'one'),
      planEntry('elsewhere', 'support', 'two'),
      planEntry('unreached', 'support', 'one'),
      planEntry('unused', 'support', null),
    ],
    requirements: [move('R1', 'one')],
    texts: {
      'a.test': 'R1-01',
      'b.test': "R1-02 'docs'",
      z: "'docs'",
      m: "'docs'",
      elsewhere: "'docs'",
      unreached: "'docs'",
    },
    refs: { 'a.test': ['z', 'b.test', 'm', 'elsewhere'] },
  });
  assert.deepEqual(found['a.test'], ['via m', 'via z']);
});

test('only a level-three heading adds an R# to a target spec during the fold', () => {
  const headSpec = '#### R7 - sub-heading\nsee ### R8 here\n';
  assert.deepEqual(untestedFromFold({ baseSpec: '', headSpec, addedTexts: [] }), []);
});

test('approvalRefusal is null for a Move entry that carries no findings list', () => {
  assert.equal(approvalRefusal({ suites: [{ path: 'a', action: 'move' }] }), null);
});

test('a dropped requirement that still names a target is reported as drop', () => {
  const found = findingsOf({
    entries: [planEntry('a.test', 'suite', 'one')],
    requirements: [{ id: 'R2', action: 'drop', target: 'two' }],
    texts: { 'a.test': 'R2-01' },
  });
  assert.deepEqual(found['a.test'], ['scenario R2-01 (drop) line 1']);
});

test('only a moving requirement adds its R# to the target it names', () => {
  const found = findingsOf({
    entries: [planEntry('a.test', 'suite', 'one')],
    requirements: [{ id: 'R2', action: 'keep', target: 'one' }],
    texts: { 'a.test': 'R2-01' },
  });
  assert.deepEqual(found['a.test'], ['scenario R2-01 (drop) line 1']);
});

test('a dropped suite does not test a moving requirement, even when it names the target', () => {
  const requirement = { id: 'R2', title: 'x', action: 'move', target: 'one' };
  assert.deepEqual(
    untestedAfterFold({
      requirements: [requirement],
      suites: [{ path: 'a', action: 'drop', target: 'one' }],
      readText: () => 'R2-01',
    }),
    [{ id: 'R2', title: 'x', target: 'one' }],
  );
});

test('approvalRefusal ignores findings on an entry that is not a Move', () => {
  assert.equal(approvalRefusal({ suites: [{ path: 'a', action: 'drop', findings: ['R139 docs line 1'] }] }), null);
});

test('uniqueDests gives a repeated Move destination the smallest free slug-n name and leaves other entries alone', () => {
  const move = (path, destPath) => ({ path, action: 'move', target: 'one', destPath });
  const result = uniqueDests(
    [
      move('a', 'tests/one/ga-helper.mjs'),
      { path: 'x', action: 'drop', target: null, destPath: null },
      move('b', 'tests/one/ga-helper.mjs'),
      move('c', 'tests/one/ga-helper.mjs'),
      move('d', 'tests/one/ga-other.mjs'),
      move('e', 'tests/one/ga-helper.mjs'),
    ],
    'ga',
  );
  assert.deepEqual(
    result.map((e) => e.destPath),
    [
      'tests/one/ga-helper.mjs',
      null,
      'tests/one/ga-2-helper.mjs',
      'tests/one/ga-3-helper.mjs',
      'tests/one/ga-other.mjs',
      'tests/one/ga-4-helper.mjs',
    ],
  );
});

test('uniqueDests keeps the whole basename of a repeated destination that has no slug prefix', () => {
  const entry = (path) => ({ path, action: 'move', target: 'one', destPath: 'tests/one/helper.mjs' });
  assert.deepEqual(
    uniqueDests([entry('a'), entry('b')], 'ga').map((e) => e.destPath),
    ['tests/one/helper.mjs', 'tests/one/ga-2-helper.mjs'],
  );
});

test('uniqueDests leaves several Drop entries without a destination unchanged', () => {
  const dropped = (path) => ({ path, action: 'drop', target: null, destPath: null });
  const entries = [dropped('a'), dropped('b')];
  assert.deepEqual(uniqueDests(entries, 'ga'), [dropped('a'), dropped('b')]);
});

test('a dropped suite does not carry its support files to the target it names', () => {
  const entries = sortSupportFiles({
    suites: [{ path: 'c', action: 'drop', target: 'one' }],
    supportPaths: new Map([['h', 'old']]),
    targets: ['one'],
    refsOf: (path) => (path === 'c' ? ['h'] : []),
    pinned: new Map(),
  });
  assert.deepEqual(entries, [{ path: 'h', oraclePath: 'old', kind: 'support', action: 'drop', target: null }]);
});

test('R126 does not apply to a destination under core/ unless the source is a Workflow source', () => {
  const word = 'Grem' + 'lins';
  assert.deepEqual(check(`// ${word}`, { kind: 'support', destPath: 'core/x' }), []);
  const found = findingsOf({
    entries: [{ ...planEntry('a', 'support', 'one'), destPath: 'core/a' }],
    requirements: [],
    texts: { a: `// ${word}` },
  });
  assert.deepEqual(found.a, []);
});
