import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const GATE_SCRIPT = join(repoRoot, 'language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs');
const SOURCE = 'src/a.mjs';
const UNIT_SUITE = 'tests/unit/a.test.mjs';
const LOCKED_SUITE = 'tests/calc/unit/a.test.mjs';
const ACCEPTANCE_SUITE = 'tests/calc/p04-s02.test.mjs';

// Behaves like StrykerJS at its command line: it reads the configuration named after "run",
// resolves tap.testFiles as globs, and reports those test files with one killed mutant.
const FAKE_STRYKER_BIN = `import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const config = JSON.parse(readFileSync(args[args.indexOf('run') + 1], 'utf8'));
const patterns = config.tap?.testFiles ?? ['**/tests/**/*.mjs'];
const found = patterns.flatMap((pattern) => globSync(pattern)).map((file) => file.replaceAll('\\\\', '/'));
const testFiles = [...new Set(found)].filter((file) => !file.split('/').includes('node_modules')).sort();
const mutant = {
  id: '1',
  mutatorName: 'ArithmeticOperator',
  status: 'Killed',
  replacement: 'a - b',
  location: { start: { line: 1, column: 1 }, end: { line: 1, column: 5 } },
};
mkdirSync('reports/mutation', { recursive: true });
writeFileSync(
  'reports/mutation/mutation.json',
  JSON.stringify({
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: { 'src/a.mjs': { language: 'javascript', source: '', mutants: [mutant] } },
    testFiles: Object.fromEntries(testFiles.map((file, i) => [file, { tests: [{ id: 't' + i, name: 'x' }] }])),
  }),
);
`;

// A suite that passes when it runs alone and imports the changed source.
const suite = (specifier, body = 'big(1)') =>
  [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    `import { big } from '${specifier}';`,
    `test('big', () => { ${body}; });`,
    '',
  ].join('\n');

const passing = "import { test } from 'node:test';\ntest('passes', () => {});\n";

// A committed Project Repo whose src/a.mjs changes after the base commit.
function setupRepo(config, extra) {
  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\nnode_modules\n.stryker-tmp/\ntests/calc/gen.test.mjs\n');
  repo.write('package.json', JSON.stringify({ name: 'fixture', private: true }, null, 2));
  repo.write('stryker.config.json', `${JSON.stringify(config, null, 2)}\n`);
  repo.write(SOURCE, 'export const big = (n) => n > 9;\n');
  for (const [rel, text] of Object.entries(extra)) repo.write(rel, text);
  const baseRef = repo.commit('base');
  repo.write(SOURCE, 'export const big = (n) => n > 10;\n');
  repo.commit('change a');
  return { repo, baseRef };
}

function installFakeStryker(repo) {
  repo.write(
    'node_modules/@stryker-mutator/core/package.json',
    JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.mjs' } }),
  );
  repo.write('node_modules/@stryker-mutator/core/bin/stryker.mjs', FAKE_STRYKER_BIN);
}

function runGate(repo, baseRef) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const res = spawnSync(process.execPath, [GATE_SCRIPT, '--config', 'stryker.config.json', '--since', baseRef], {
    cwd: repo.dir,
    env,
    encoding: 'utf8',
  });
  const printed = (res.stdout ?? '').split(/\r?\n/).filter((line) => line.trim() !== '');
  assert.equal(printed.length, 1, `expected 1 JSON line on stdout, got:\n${res.stdout}\nstderr:\n${res.stderr}`);
  return { status: res.status, json: JSON.parse(printed[0]) };
}

function gitStatus(dir) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

const ranAgainstMutants = (repo) =>
  Object.keys(JSON.parse(readFileSync(join(repo.dir, 'reports/mutation/mutation.json'), 'utf8')).testFiles).sort();

test('[R131-25] a mutant that only a locked unit suite kills is no survivor', () => {
  const config = {
    testRunner: 'tap',
    concurrency: 2,
    tap: { testFiles: ['tests/unit/**/*.test.mjs'] },
    tempDirName: '.stryker-tmp',
  };
  const { repo, baseRef } = setupRepo(config, { [UNIT_SUITE]: suite('../../src/a.mjs') });
  const link = join(repo.dir, 'node_modules');
  let linked = false;
  try {
    symlinkSync(join(repoRoot, 'node_modules'), link, 'junction');
    linked = true;

    const unasserted = runGate(repo, baseRef);
    assert.equal(unasserted.status, 2, JSON.stringify(unasserted.json));
    assert.ok(unasserted.json.survivors.length > 0, JSON.stringify(unasserted.json));
    assert.deepEqual([...new Set(unasserted.json.survivors.map((survivor) => survivor.file))], [SOURCE]);

    repo.write(LOCKED_SUITE, suite('../../../src/a.mjs', 'assert.equal(big(10), false); assert.equal(big(11), true)'));
    repo.commit('add locked suite');
    const configBefore = readFileSync(join(repo.dir, 'stryker.config.json'), 'utf8');
    const statusBefore = gitStatus(repo.dir);

    const { status, json } = runGate(repo, baseRef);
    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.survivors, []);
    assert.deepEqual(json.unitSuites, [LOCKED_SUITE, UNIT_SUITE]);
    assert.equal(readFileSync(join(repo.dir, 'stryker.config.json'), 'utf8'), configBefore);
    assert.equal(gitStatus(repo.dir), statusBefore);
  } finally {
    // The link goes first, so that deleting the temp repository cannot reach the real packages.
    if (linked) unlinkSync(link);
    repo.cleanup();
  }
});

test('[R131-26] a listed acceptance suite stops the run, and a Git-ignored listed file never runs', () => {
  const config = { testRunner: 'tap', tap: { testFiles: ['tests/unit/**/*.test.mjs', 'tests/calc/*.test.mjs'] } };
  const { repo, baseRef } = setupRepo(config, {
    [UNIT_SUITE]: suite('../../src/a.mjs'),
    [ACCEPTANCE_SUITE]: passing,
    'tests/calc/gen.test.mjs': passing,
  });
  try {
    installFakeStryker(repo);

    const { status, json } = runGate(repo, baseRef);

    assert.equal(status, 1, JSON.stringify(json));
    assert.equal(json.cause, `non-unit tests ran against mutants: ${ACCEPTANCE_SUITE}`);
  } finally {
    repo.cleanup();
  }
});

test('[R131-27] with no tap.testFiles, exactly the unit suites run against the mutants', () => {
  const bracketSuite = 'tests/unit/[id].test.mjs';
  const nestedSuite = 'tests/calc/unit/b.test.mjs';
  const { repo, baseRef } = setupRepo(
    { testRunner: 'tap' },
    {
      [bracketSuite]: suite('../../src/a.mjs'),
      [nestedSuite]: suite('../../../src/a.mjs'),
      [ACCEPTANCE_SUITE]: passing,
    },
  );
  try {
    installFakeStryker(repo);

    const { status, json } = runGate(repo, baseRef);

    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(ranAgainstMutants(repo), [nestedSuite, bracketSuite]);
  } finally {
    repo.cleanup();
  }
});
