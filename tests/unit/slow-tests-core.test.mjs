import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  countsLine,
  entryLine,
  isAcceptanceFile,
  isUnitSuite,
  namesSource,
  parseList,
  selectEntries,
  setStates,
} from '../../core/skills/work-planner/scripts/slow-tests-core.mjs';

const oracles = [
  { slug: 'calc', paths: ['./tests/calc/', 'tests/calc/unit/listed.test.mjs'] },
  { slug: 'ledger', paths: ['tests/ledger/one.test.mjs'] },
];
const context = { oracles, ignoreCase: false };
const entry = (path, more = {}) => ({ path, state: 'waiting', seconds: 1, ...more });
const detail = (tests) => parseList(JSON.stringify({ tests }), context).detail;

test('isAcceptanceFile takes a test file of an Oracle that is no unit suite', () => {
  assert.equal(isAcceptanceFile('tests/calc/a.test.mjs', context), true);
  assert.equal(isAcceptanceFile('tests/calc/deep/unit/a.test.mjs', context), true);
  assert.equal(isAcceptanceFile('tests/ledger/one.test.mjs', context), true);
  assert.equal(isAcceptanceFile('tests/ledger/two.test.mjs', context), false);
  assert.equal(isAcceptanceFile('tests/calculator/a.test.mjs', context), false);
  assert.equal(isAcceptanceFile('tests/calc/unit/listed.test.mjs', context), false);
});

test('parseList takes an empty list and seconds of 0', () => {
  assert.deepEqual(parseList('{"tests":[]}', context), { entries: [] });
  assert.equal(detail([entry('tests/calc/a.test.mjs', { seconds: 0 })]), undefined);
});

test('parseList reports the first fault of an entry in the checked order', () => {
  assert.equal(detail([null]), 'entry 1 has no path');
  assert.equal(detail([entry(5)]), 'entry 1 has no path');
  assert.equal(
    detail([entry('src/a.test.mjs', { state: 'later' })]),
    '"src/a.test.mjs" is no acceptance test file inside an Oracle',
  );
  const moved = entry('tests/calc/a.test.mjs', { state: 'moved', to: ['tests/calc/unit/a.test.mjs', 7] });
  assert.equal(detail([moved]), '"tests/calc/a.test.mjs" names 7, which is no locked unit suite');
});

test('parseList counts two spellings of one path as listed twice when case is ignored', () => {
  const tests = [entry('tests/calc/a.test.mjs'), entry('Tests/Calc/A.test.mjs')];
  const text = JSON.stringify({ tests });
  assert.equal(parseList(text, { oracles, ignoreCase: true }).detail, '"Tests/Calc/A.test.mjs" is listed twice');
  assert.equal(parseList(text, context).detail, '"Tests/Calc/A.test.mjs" is no acceptance test file inside an Oracle');
});

test('selectEntries filters by state and names', () => {
  const entries = [entry('tests/calc/a.test.mjs'), entry('tests/calc/b.test.mjs', { state: 'stays' })];
  assert.deepEqual(selectEntries(entries, { ...context, state: 'stays' }), [entries[1]]);
  const names = (path) => path.endsWith('a.test.mjs');
  assert.deepEqual(selectEntries(entries, { ...context, names }), [entries[0]]);
  assert.deepEqual(selectEntries(entries, { ...context, product: 'tax' }), []);
});

test('namesSource reads escaped backslashes, template paths, and parts over several lines', () => {
  const source = 'core/x/total.mjs';
  assert.equal(namesSource("const p = 'core\\\\x\\\\total.mjs';", source), true);
  assert.equal(namesSource('const p = `${ROOT}/core/x/total.mjs`;', source), true);
  assert.equal(namesSource("join(ROOT,\n  'core',\n  'y',\n  'total.mjs',\n)", source), false);
  assert.equal(namesSource("join(ROOT,\n  'core',\n  'x',\n  'total.mjs',\n)", source), true);
});

test('namesSource finds the source in full beside another quoted text, first or second', () => {
  const source = 'core/x/scripts/total.mjs';
  assert.equal(namesSource("['core/x/scripts/other.mjs', 'core/x/scripts/total.mjs']", source), true);
  assert.equal(namesSource("['core/x/scripts/total.mjs', 'core/x/scripts/other.mjs']", source), true);
  assert.equal(namesSource("run('node', 'core/x/scripts/total.mjs')", source), true);
  assert.equal(namesSource("run('core/x/scripts/total.mjs', 'list')", source), true);
  assert.equal(namesSource("run('total.mjs', 'list')", source), true);
  assert.equal(namesSource("run('node', 'total.mjs')", source), false);
  assert.equal(namesSource("join(ROOT, 'core', 'y', 'scripts', 'total.mjs')", source), false);
  assert.equal(namesSource("['../../core/x/scripts/other.mjs', '../../core/x/scripts/total.mjs']", source), true);
  assert.equal(namesSource("['scripts/other.mjs', 'scripts/total.mjs']", source), true);
  assert.equal(namesSource("['.github', 'core/x/scripts/total.mjs']", source), true);
});

test('entryLine and countsLine print one decimal and every state', () => {
  assert.equal(entryLine(entry('a.test.mjs', { seconds: 12 })), 'a.test.mjs - waiting - 12.0s');
  assert.equal(countsLine([]), 'Slow tests: 0 waiting, 0 moved, 0 stays');
});

test('parseList takes only a repo-relative path and a JSON object', () => {
  assert.equal(detail([entry('C:/tests/calc/a.test.mjs')]), '"C:/tests/calc/a.test.mjs" is not a repo-relative path');
  assert.equal(parseList('[]', context).detail, 'not a JSON object');
});

test('parseList takes a first path that sorts before any lower case word', () => {
  const upper = { oracles: [{ slug: 'calc', paths: ['Apps'] }], ignoreCase: false };
  const text = JSON.stringify({ tests: [entry('Apps/a.test.mjs')] });
  assert.equal(parseList(text, upper).detail, undefined);
});

test('isAcceptanceFile reads an Oracle folder with a dot at its end or several slashes after it', () => {
  const holds = (folder, path) =>
    isAcceptanceFile(path, { oracles: [{ slug: 'calc', paths: [folder] }], ignoreCase: false });
  assert.equal(holds('tests/v1./calc', 'tests/v1./calc/a.test.mjs'), true);
  assert.equal(holds('tests/calc//', 'tests/calc/a.test.mjs'), true);
});

test('selectEntries takes only the entries inside the Oracle of the product', () => {
  const entries = [entry('tests/calc/a.test.mjs'), entry('tests/ledger/one.test.mjs')];
  assert.deepEqual(selectEntries(entries, { ...context, product: 'calc' }), [entries[0]]);
  assert.deepEqual(selectEntries(entries, { ...context, product: 'ledger' }), [entries[1]]);
});

test('namesSource reads an end of the path with a leading dot folder or escaped backslashes', () => {
  const source = 'core/x/total.mjs';
  assert.equal(namesSource("'x\\\\total.mjs'", source), true);
  assert.equal(namesSource("'./x/total.mjs'", source), true);
});

test('namesSource finds a source without an extension in full before another quoted text', () => {
  assert.equal(namesSource("run('core\\\\x\\\\run', 'list')", 'core/x/run'), true);
  assert.equal(namesSource("run('./core/x/run', 'list')", 'core/x/run'), true);
});

test('namesSource finds nothing in a text without a path', () => {
  assert.equal(namesSource('', 'core/x/total.mjs'), false);
});

test('entryLine and countsLine tell the states apart', () => {
  const stays = entry('a.test.mjs', { state: 'stays', seconds: 4, reason: 'why' });
  assert.equal(entryLine(stays), 'a.test.mjs - stays - 4.0s - why');
  const entries = [entry('b'), entry('c'), entry('d'), entry('e', { state: 'moved' }), entry('f', { state: 'moved' })];
  assert.equal(countsLine([...entries, stays]), 'Slow tests: 3 waiting, 2 moved, 1 stays');
});

test('isUnitSuite takes only a path inside the unit folder of an Oracle entry', () => {
  assert.equal(isUnitSuite('tests/calc/unit/a.test.mjs', context), true);
  assert.equal(isUnitSuite('tests/calc/deep/unit/a.test.mjs', context), false);
  assert.equal(isUnitSuite('tests/calc/a.test.mjs', context), false);
});

test('setStates gives an entry only the key of its new state and leaves the given entries', () => {
  const entries = [entry('tests/calc/a.test.mjs'), entry('tests/calc/b.test.mjs')];
  const change = { path: 'tests/calc/b.test.mjs', state: 'stays', reason: 'why', to: ['x'] };
  assert.deepEqual(setStates(entries, [change], context), {
    entries: [entries[0], entry('tests/calc/b.test.mjs', { state: 'stays', reason: 'why' })],
    changed: 1,
  });
  assert.equal(entries[1].state, 'waiting');
});

test('setStates refuses another value for a state that is set, and a to that climbs out of unit', () => {
  const path = 'tests/calc/a.test.mjs';
  const moved = entry(path, { state: 'moved', to: ['tests/calc/unit/a.test.mjs'] });
  const other = { path, state: 'moved', to: ['tests/calc/unit/b.test.mjs'] };
  assert.deepEqual(setStates([moved], [other], context), { fault: `${path} is moved, not waiting` });
  const climbing = { path, state: 'moved', to: ['tests/calc/unit/../b.test.mjs'] };
  assert.deepEqual(setStates([entry(path)], [climbing], context), {
    fault: 'tests/calc/unit/../b.test.mjs is no locked unit suite',
  });
});

test('setStates matches the letter case of a path when case counts', () => {
  const change = { path: 'Tests/calc/a.test.mjs', state: 'stays', reason: 'why' };
  assert.deepEqual(setStates([entry('tests/calc/a.test.mjs')], [change], context), {
    fault: 'Tests/calc/a.test.mjs is not in the Slow Test List',
  });
});
