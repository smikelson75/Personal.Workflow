import { test } from 'node:test';
import assert from 'node:assert/strict';
import { posix } from 'node:path';
import {
  globEntry,
  importingSuites,
  leftOutLines,
  listedTests,
  missingReplacement,
  splitLeftOut,
  strykerConfig,
  suiteArgs,
  workerCount,
} from '../../language-addons/node-esm/stryker-node-esm/scripts/mutation-gate-core.mjs';

const IMPORTS = new Map([
  ['tests/unit/z.test.mjs', new Set(['src/a.mjs'])],
  ['tests/unit/a.test.mjs', new Set(['src/a.mjs', 'src/b.mjs'])],
  ['tests/unit/other.test.mjs', new Set(['src/c.mjs'])],
  ['tests/unit/none.test.mjs', new Set()],
]);

test('importingSuites lists each suite importing any of the files once, sorted', () => {
  assert.deepEqual(importingSuites(['src/a.mjs', 'src/b.mjs'], IMPORTS), [
    'tests/unit/a.test.mjs',
    'tests/unit/z.test.mjs',
  ]);
  assert.deepEqual(importingSuites(['src/b.mjs'], IMPORTS), ['tests/unit/a.test.mjs']);
});

test('importingSuites is empty with no file or no importer', () => {
  assert.deepEqual(importingSuites([], IMPORTS), []);
  assert.deepEqual(importingSuites(['src/unused.mjs'], IMPORTS), []);
  assert.deepEqual(importingSuites(['src/a.mjs'], new Map()), []);
});

test('missingReplacement is null when every diff is a non-empty string', () => {
  assert.equal(missingReplacement([]), null);
  assert.equal(
    missingReplacement([
      { id: 'a', diff: 'x' },
      { id: 'b', diff: '  \r\n\t' },
    ]),
    null,
  );
});

test('missingReplacement names the first survivor with an empty, absent, or non-string diff', () => {
  const ok = { id: 'ok', diff: '{}' };
  assert.equal(missingReplacement([ok, { id: 'empty', diff: '' }, { id: 'absent' }]), 'empty');
  assert.equal(missingReplacement([ok, { id: 'absent' }, { id: 'empty', diff: '' }]), 'absent');
  assert.equal(missingReplacement([{ id: 'number', diff: 0 }]), 'number');
  assert.equal(missingReplacement([{ id: 'null', diff: null }]), 'null');
});

test('workerCount applies a percent of the host, capped at 8 and the host, at least 1', () => {
  assert.equal(workerCount('50%', 8), 4);
  assert.equal(workerCount('50%', 32), 8);
  assert.equal(workerCount('50%', 1), 1);
  assert.equal(workerCount('33%', 10), 3);
  assert.equal(workerCount('12%', 4), 1);
  assert.equal(workerCount('100%', 32), 8);
  assert.equal(workerCount('1%', 100), 1);
});

test('workerCount reads a positive integer as the configured count, capped at 8 and the host', () => {
  assert.equal(workerCount(3, 32), 3);
  assert.equal(workerCount(12, 6), 6);
  assert.equal(workerCount(20, 32), 8);
  assert.equal(workerCount(1, 32), 1);
});

test('workerCount counts an absent concurrency as "50%"', () => {
  assert.equal(workerCount(undefined, 32), 8);
  assert.equal(workerCount(undefined, 8), 4);
});

test('workerCount accepts every 1 to 100 percent string and nothing around them', () => {
  assert.equal(workerCount('5%', 100), 5);
  assert.equal(workerCount('9%', 100), 8);
  assert.equal(workerCount('10%', 100), 8);
  assert.equal(workerCount('99%', 4), 3);
  assert.equal(workerCount('100%', 4), 4);
  assert.equal(workerCount('101%', 4), null);
  assert.equal(workerCount('200%', 4), null);
  assert.equal(workerCount('0%', 4), null);
});

test('workerCount is null for any other concurrency value', () => {
  for (const value of [
    '0%',
    0,
    -1,
    2.5,
    '101%',
    '50',
    '2.5%',
    '',
    '050%',
    null,
    true,
    {},
    ['50%'],
    [50],
    '50%x',
    'x50%',
    '5',
    '%',
    '1000%',
    'x100%',
    '100%x',
  ]) {
    assert.equal(workerCount(value, 32), null, JSON.stringify(value));
  }
});

test('globEntry makes every glob character plain and turns a comma into "?"', () => {
  assert.equal(globEntry('src/a.mjs'), 'src/a.mjs');
  assert.equal(globEntry('src/[id].mjs'), 'src/[[]id[]].mjs');
  assert.equal(globEntry('a*?{}(),b'), 'a[*][?][{][}][(][)]?b');
});

test('listedTests returns the files that at least one pattern matches', () => {
  const files = ['tests/unit/a.test.mjs', 'tests/calc/b.test.mjs', 'src/a.mjs'];
  assert.deepEqual(listedTests(['tests/unit/**/*.test.mjs'], files), ['tests/unit/a.test.mjs']);
  assert.deepEqual(listedTests(['./tests/calc/*.test.mjs', 'tests/**/*.test.mjs'], files), [
    'tests/unit/a.test.mjs',
    'tests/calc/b.test.mjs',
  ]);
});

test('listedTests skips a non-string entry and reads a non-array as no pattern', () => {
  const files = ['tests/unit/a.test.mjs'];
  assert.deepEqual(listedTests([1, null, 'tests/unit/*.mjs'], files), files);
  for (const patterns of [undefined, null, 'tests/unit/*.mjs', {}]) {
    assert.deepEqual(listedTests(patterns, files), [], JSON.stringify(patterns));
    assert.deepEqual(listedTests(patterns, ['Stryker was here']), [], JSON.stringify(patterns));
  }
});

test('strykerConfig replaces tap.testFiles, drops testFiles, and keeps the other keys', () => {
  const config = {
    testRunner: 'tap',
    testFiles: ['tests/unit/a.test.mjs'],
    tap: { testFiles: ['x'], nodeArgs: ['--test-reporter=tap'] },
  };
  assert.deepEqual(strykerConfig(config, ['tests/unit/[id].test.mjs']), {
    testRunner: 'tap',
    tap: { testFiles: ['tests/unit/[[]id[]].test.mjs'], nodeArgs: ['--test-reporter=tap'] },
  });
  assert.deepEqual(config.testFiles, ['tests/unit/a.test.mjs']);
  assert.deepEqual(config.tap.testFiles, ['x']);
  assert.deepEqual(strykerConfig({}, []), { tap: { testFiles: [] } });
});

test('strykerConfig matches a test file with a comma in its name only at that comma', () => {
  const [entry] = strykerConfig({}, ['tests/unit/a,b.test.mjs']).tap.testFiles;
  assert.ok(posix.matchesGlob('tests/unit/a,b.test.mjs', entry));
  assert.ok(!posix.matchesGlob('tests/unit/a-b.test.mjs', entry));
});

test('strykerConfig matches a test file with braces and a comma only as itself', () => {
  const [entry] = strykerConfig({}, ['tests/unit/{a,b}.test.mjs']).tap.testFiles;
  assert.ok(posix.matchesGlob('tests/unit/{a,b}.test.mjs', entry));
  assert.ok(!posix.matchesGlob('tests/unit/{a-b}.test.mjs', entry));
  assert.ok(!posix.matchesGlob('tests/unit/a.test.mjs', entry));
});

test('suiteArgs adds the suite at the end, and reads a non-array as no argument', () => {
  assert.deepEqual(suiteArgs(['--test-reporter=tap'], '/r/a.test.mjs'), ['--test-reporter=tap', '/r/a.test.mjs']);
  for (const nodeArgs of [undefined, null, '--test', {}]) {
    assert.deepEqual(suiteArgs(nodeArgs, '/r/a.test.mjs'), ['/r/a.test.mjs'], JSON.stringify(nodeArgs));
  }
});

test('suiteArgs replaces {{testFile}} with the path, taken literally', () => {
  assert.deepEqual(suiteArgs(['{{testFile}}', '--x'], '/r/$&.mjs'), ['/r/$&.mjs', '--x']);
  assert.deepEqual(suiteArgs(['--file={{testFile}}'], '/r/a.mjs'), ['--file=/r/a.mjs']);
});

test('suiteArgs drops each hook file entry with a require flag directly before it', () => {
  const nodeArgs = ['-r', '{{hookFile}}', '--require', '{{hookFile}}', '--require={{hookFile}}', '--x', '{{hookFile}}'];
  assert.deepEqual(suiteArgs(nodeArgs, 'a.mjs'), ['--x', 'a.mjs']);
  assert.deepEqual(suiteArgs(['-r', './setup.cjs', '{{testFile}}'], 'a.mjs'), ['-r', './setup.cjs', 'a.mjs']);
});

test('splitLeftOut keeps a file with at least one importer that is not left out', () => {
  const same = (path) => path;
  const leftOut = new Map([['tests/unit/a.test.mjs', 'fails without a mutant']]);
  assert.deepEqual(splitLeftOut(['src/a.mjs', 'src/b.mjs'], IMPORTS, leftOut, same), {
    files: ['src/a.mjs'],
    notMutated: ['src/b.mjs'],
  });
  assert.deepEqual(splitLeftOut(['src/a.mjs'], IMPORTS, new Map(), same), { files: ['src/a.mjs'], notMutated: [] });
});

test('splitLeftOut looks up the folded path and returns the spelling of Git', () => {
  const imports = new Map([['tests/unit/a.test.mjs', new Set(['src/calc.mjs'])]]);
  const fold = (path) => path.toLowerCase();
  assert.deepEqual(splitLeftOut(['src/Calc.mjs'], imports, new Map(), fold), {
    files: ['src/Calc.mjs'],
    notMutated: [],
  });
});

test('leftOutLines names the suites, then the files, each group in path order', () => {
  const leftOut = new Map([
    ['tests/unit/z.test.mjs', 'no result after 60 seconds'],
    ['tests/calc/unit/b.test.mjs', 'fails without a mutant'],
  ]);
  assert.deepEqual(leftOutLines(leftOut, ['src/z.mjs', 'src/m.mjs']), [
    'stryker-node-esm: left out tests/calc/unit/b.test.mjs - fails without a mutant',
    'stryker-node-esm: left out tests/unit/z.test.mjs - no result after 60 seconds',
    'stryker-node-esm: not mutated src/m.mjs - only left-out suites import it',
    'stryker-node-esm: not mutated src/z.mjs - only left-out suites import it',
  ]);
  assert.deepEqual(leftOutLines(new Map(), []), []);
});
