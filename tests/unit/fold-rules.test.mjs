import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileKind, sortSuite, sortSupportFiles } from '../../.github/skills/retire-product/scripts/fold-rules.mjs';
import { listReferences } from '../../.github/skills/retire-product/scripts/suite-paths.mjs';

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
