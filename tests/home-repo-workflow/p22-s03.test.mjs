import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join, posix } from 'node:path';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const GATE_SCRIPT = 'language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs';
const INSTALL_CAUSE = '@stryker-mutator/core is not installed - run npm install';

const SRC_V1 = 'export const v = 1;\n';
const SRC_V2 = 'export const v = 2;\n';

const FAKE_STRYKER_BIN = [
  "import { copyFileSync, mkdirSync } from 'node:fs';",
  "import { dirname, resolve } from 'node:path';",
  'const src = process.env.FAKE_STRYKER_REPORT;',
  'if (src) {',
  "  const dest = resolve('reports/mutation/mutation.json');",
  '  mkdirSync(dirname(dest), { recursive: true });',
  '  copyFileSync(src, dest);',
  '}',
  "console.log('fake stryker ran');",
  'process.exit(0);',
  '',
].join('\n');

// A report in which each of the files has only killed mutants and only the suites ran.
function killedReport(files, suites) {
  const mutants = [0, 1, 2].map((i) => ({
    id: `k${i}`,
    mutatorName: 'ArithmeticOperator',
    status: 'Killed',
    location: { start: { line: 1, column: 1 + i }, end: { line: 1, column: 5 + i } },
    replacement: 'a - b',
  }));
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: Object.fromEntries(files.map((file) => [file, { language: 'javascript', source: '', mutants }])),
    testFiles: Object.fromEntries(suites.map((suite, i) => [suite, { tests: [{ id: `t${i}`, name: 'x' }] }])),
  };
}

function specifierFrom(from, target) {
  const path = posix.relative(posix.dirname(from), target);
  return path.startsWith('.') ? path : `./${path}`;
}

// A suite that statically imports `v` from the target and passes when it runs alone.
function importer(path, target, expected = 2) {
  return [
    "import { test } from 'node:test';",
    "import assert from 'node:assert/strict';",
    `import { v } from '${specifierFrom(path, target)}';`,
    `test('x', () => assert.equal(v, ${expected}));`,
    '',
  ].join('\n');
}

function setupRepo({ files, ignored = [], withStryker = true }) {
  const repo = tempRepo();
  repo.write('.gitignore', ['reports/', 'node_modules/', '.stryker-tmp/', ...ignored, ''].join('\n'));
  repo.write('package.json', JSON.stringify({ name: 'fixture', private: true }, null, 2));
  repo.write(
    'stryker.config.json',
    JSON.stringify(
      { testRunner: 'tap', tap: { testFiles: ['tests/unit/**/*.test.mjs'] }, tempDirName: '.stryker-tmp' },
      null,
      2,
    ),
  );
  for (const [path, text] of Object.entries(files)) repo.write(path, text);
  if (withStryker) {
    repo.write(
      'node_modules/@stryker-mutator/core/package.json',
      JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.js' } }),
    );
    repo.write('node_modules/@stryker-mutator/core/bin/stryker.js', FAKE_STRYKER_BIN);
  }
  const baseRef = repo.commit('base');
  return { repo, baseRef };
}

function change(repo, paths) {
  for (const path of paths) repo.write(path, SRC_V2);
  repo.commit('change sources');
}

// Guards the fixture: the exit code of the suite when it runs alone with no mutant.
function suiteStatus(repo, suite) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  return spawnSync(process.execPath, [join(repo.dir, suite)], { cwd: repo.dir, env, encoding: 'utf8' }).status;
}

function assertSuitesPass(repo, suites) {
  for (const suite of suites) assert.equal(suiteStatus(repo, suite), 0, `fixture suite must pass alone: ${suite}`);
}

function runGate(repo, { sinceRef, cannedReport } = {}) {
  const env = { ...process.env };
  delete env.FAKE_STRYKER_REPORT;
  delete env.NODE_TEST_CONTEXT;
  if (cannedReport !== undefined) {
    repo.write('reports/canned-report.json', JSON.stringify(cannedReport));
    env.FAKE_STRYKER_REPORT = join(repo.dir, 'reports', 'canned-report.json');
  }
  const res = spawnSync(
    process.execPath,
    [join(repoRoot, GATE_SCRIPT), '--config', 'stryker.config.json', '--since', sinceRef],
    { cwd: repo.dir, env, encoding: 'utf8' },
  );
  const stdout = res.stdout ?? '';
  const nonEmpty = stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
  assert.equal(nonEmpty.length, 1, `expected 1 JSON line on stdout, got:\n${stdout}\nstderr:\n${res.stderr}`);
  return { status: res.status, json: JSON.parse(nonEmpty[0]) };
}

test('[R131-20] plain dynamic imports in a case of a nested unit suite set files and unitSuites', () => {
  const suite = 'tests/calc/unit/b.test.mjs';
  const { repo, baseRef } = setupRepo({
    files: {
      'src/b.mjs': SRC_V1,
      'src/d.mjs': SRC_V1,
      [suite]: [
        "import { test } from 'node:test';",
        "test('x', async () => {",
        "  await import('../../../src/b.mjs');",
        '  await import("../../../src/d.mjs");',
        '});',
        '',
      ].join('\n'),
    },
  });
  try {
    change(repo, ['src/b.mjs', 'src/d.mjs']);
    assertSuitesPass(repo, [suite]);
    const { status, json } = runGate(repo, {
      sinceRef: baseRef,
      cannedReport: killedReport(['src/b.mjs', 'src/d.mjs'], [suite]),
    });
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.files, ['src/b.mjs', 'src/d.mjs']);
    assert.deepEqual(json.unitSuites, [suite]);
  } finally {
    repo.cleanup();
  }
});

test('[R131-21] helper calls, computed specifiers, templates, comments, and strings are no imports', () => {
  const suite = 'tests/calc/unit/b.test.mjs';
  const others = [1, 2, 3, 4, 5, 6, 7].map((n) => `src/c${n}.mjs`);
  const { repo, baseRef } = setupRepo({
    files: {
      'src/b.mjs': SRC_V1,
      ...Object.fromEntries(others.map((path) => [path, SRC_V1])),
      [suite]: [
        "import { test } from 'node:test';",
        'const load = (path) => path;',
        "const base = '../../../src/';",
        "// await import('../../../src/c5.mjs');",
        "/* await import('../../../src/c6.mjs'); */",
        'const text = "await import(\'../../../src/c7.mjs\')";',
        "test('x', async () => {",
        "  await import('../../../src/b.mjs');",
        "  load('../../../src/c1.mjs');",
        "  await import(base + 'c2.mjs');",
        "  await import('../../../src/' + 'c3.mjs');",
        '  await import(`../../../src/c4.mjs`);',
        '  load(text);',
        '});',
        '',
      ].join('\n'),
    },
  });
  try {
    change(repo, ['src/b.mjs', ...others]);
    assertSuitesPass(repo, [suite]);
    const { status, json } = runGate(repo, { sinceRef: baseRef, cannedReport: killedReport(['src/b.mjs'], [suite]) });
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.files, ['src/b.mjs']);
  } finally {
    repo.cleanup();
  }
});

test('[R131-22] a unit suite is a .test.mjs file with a unit folder below a tests folder', () => {
  const suites = ['core/tools/x/tests/unit/deep/b.test.mjs', 'tests/calc/unit/c.test.mjs', 'tests/unit/a.test.mjs'];
  const notSuites = [
    'tests/calc/d.test.mjs',
    'unit/tests/e.test.mjs',
    'src/unit/f.test.mjs',
    'tests/unit.test.mjs',
    'tests/calc/unit/helper.mjs',
  ];
  const { repo, baseRef } = setupRepo({
    files: {
      'src/a.mjs': SRC_V1,
      ...Object.fromEntries([...suites, ...notSuites].map((path) => [path, importer(path, 'src/a.mjs')])),
    },
  });
  try {
    change(repo, ['src/a.mjs']);
    assertSuitesPass(repo, suites);
    const { status, json } = runGate(repo, { sinceRef: baseRef, cannedReport: killedReport(['src/a.mjs'], suites) });
    assert.deepEqual(json.unitSuites, suites);
    assert.equal(status, 0, JSON.stringify(json));
  } finally {
    repo.cleanup();
  }
});

test('[R131-23] a suite that Git ignores is no unit suite', () => {
  const suite = 'tests/unit/a.test.mjs';
  const ignoredSuites = ['.worktrees/fix/tests/unit/a.test.mjs', 'tests/unit/old/a.test.mjs'];
  const { repo, baseRef } = setupRepo({
    ignored: ['.worktrees/', 'tests/unit/old/'],
    files: {
      'src/a.mjs': SRC_V1,
      ...Object.fromEntries([suite, ...ignoredSuites].map((path) => [path, importer(path, 'src/a.mjs')])),
    },
  });
  try {
    change(repo, ['src/a.mjs']);
    assertSuitesPass(repo, [suite]);
    const { status, json } = runGate(repo, { sinceRef: baseRef, cannedReport: killedReport(['src/a.mjs'], [suite]) });
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.unitSuites, [suite]);
  } finally {
    repo.cleanup();
  }
});

test('[R131-24] an import that differs in letter case names the file when core.ignorecase is true', () => {
  const suite = 'tests/unit/calc.test.mjs';
  const { repo, baseRef } = setupRepo({
    files: { 'src/Calc.mjs': SRC_V1, [suite]: importer(suite, 'src/calc.mjs') },
  });
  try {
    change(repo, ['src/Calc.mjs']);
    const config = spawnSync('git', ['config', '--bool', 'core.ignorecase'], { cwd: repo.dir, encoding: 'utf8' });
    const ignoreCase = config.stdout.trim() === 'true';
    // On a case-sensitive file system the import cannot load, and nothing is in scope.
    if (ignoreCase) assertSuitesPass(repo, [suite]);
    const { status, json } = runGate(repo, {
      sinceRef: baseRef,
      cannedReport: killedReport(['src/Calc.mjs'], [suite]),
    });
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.files, ignoreCase ? ['src/Calc.mjs'] : []);
  } finally {
    repo.cleanup();
  }
});

test('[R162-07] the install cause lists every importing suite, also one that fails with no mutant', () => {
  const failing = 'tests/calc/unit/a.test.mjs';
  const passing = 'tests/unit/z.test.mjs';
  const { repo, baseRef } = setupRepo({
    withStryker: false,
    files: {
      'src/a.mjs': SRC_V1,
      [passing]: importer(passing, 'src/a.mjs'),
      [failing]: importer(failing, 'src/a.mjs', 3),
    },
  });
  try {
    change(repo, ['src/a.mjs']);
    assertSuitesPass(repo, [passing]);
    assert.notEqual(suiteStatus(repo, failing), 0, `fixture suite must fail alone: ${failing}`);
    const { status, json } = runGate(repo, { sinceRef: baseRef });
    assert.equal(status, 1, JSON.stringify(json));
    assert.equal(json.cause, INSTALL_CAUSE);
    assert.deepEqual(json.unitSuites, [failing, passing]);
  } finally {
    repo.cleanup();
  }
});
