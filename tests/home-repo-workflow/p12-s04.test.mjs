import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const GATE_SCRIPT = 'language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs';
const ACCENTED = 'lib/é.mjs';
const UNIT_SUITE = 'tests/unit/e.test.mjs';

const FAKE_STRYKER_BIN = [
  "import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';",
  "import { dirname, resolve } from 'node:path';",
  "mkdirSync(resolve('reports'), { recursive: true });",
  "writeFileSync(resolve('reports/stryker-argv.json'), JSON.stringify(process.argv.slice(2)));",
  'const src = process.env.FAKE_STRYKER_REPORT;',
  'if (src) {',
  "  const dest = resolve('reports/mutation/mutation.json');",
  '  mkdirSync(dirname(dest), { recursive: true });',
  '  copyFileSync(src, dest);',
  '}',
  'process.exit(0);',
  '',
].join('\n');

const VALID_CONFIG = JSON.stringify(
  { testRunner: 'tap', tap: { testFiles: ['tests/unit/**/*.test.mjs'] }, tempDirName: '.stryker-tmp' },
  null,
  2,
);

function setupRepo({ config = VALID_CONFIG, source = ACCENTED } = {}) {
  const repo = tempRepo();
  const git = (...args) => spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  // git's default: non-ASCII path bytes are octal-quoted in command output.
  assert.equal(git('config', 'core.quotePath', 'true').status, 0);
  repo.write('.gitignore', '/reports/\n/node_modules/\n/.stryker-tmp/\n');
  repo.write('package.json', JSON.stringify({ name: 'fixture', private: true }, null, 2));
  repo.write('stryker.config.json', config);
  repo.write(source, 'export const add = (a, b) => a + b;\n');
  repo.write(
    UNIT_SUITE,
    [
      "import { test } from 'node:test';",
      "import assert from 'node:assert/strict';",
      `import { add } from '../../${source}';`,
      "test('add', () => assert.equal(add(1, 2), 3));",
      '',
    ].join('\n'),
  );
  repo.write(
    'node_modules/@stryker-mutator/core/package.json',
    JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.js' } }),
  );
  repo.write('node_modules/@stryker-mutator/core/bin/stryker.js', FAKE_STRYKER_BIN);
  const baseRef = repo.commit('base');
  return { repo, baseRef };
}

function runGate(repo, args, env = process.env) {
  const res = spawnSync(process.execPath, [join(repoRoot, GATE_SCRIPT), ...args], {
    cwd: repo.dir,
    env,
    encoding: 'utf8',
  });
  const stdout = res.stdout ?? '';
  const nonEmpty = stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
  assert.equal(nonEmpty.length, 1, `expected 1 JSON line on stdout, got:\n${stdout}\nstderr:\n${res.stderr}`);
  return { status: res.status, json: JSON.parse(nonEmpty[0]) };
}

function gitStatus(dir) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout.trim();
}

test('[R131-11] a changed unit-covered file with a non-ASCII name is in scope under default core.quotePath', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write(ACCENTED, 'export const add = (a, b) => b + a;\n');
    repo.commit('change');
    const canned = {
      schemaVersion: '1',
      thresholds: { high: 80, low: 60 },
      files: {
        [ACCENTED]: {
          language: 'javascript',
          source: '',
          mutants: [
            { id: '1', mutatorName: 'ArithmeticOperator', status: 'Killed', location: { start: { line: 1, column: 1 }, end: { line: 1, column: 5 } } },
          ],
        },
      },
      testFiles: { [UNIT_SUITE]: { tests: [{ id: 't1', name: 'add' }] } },
    };
    repo.write('reports/canned-report.json', JSON.stringify(canned));
    const env = { ...process.env, FAKE_STRYKER_REPORT: join(repo.dir, 'reports', 'canned-report.json') };
    const before = gitStatus(repo.dir);

    const { status, json } = runGate(repo, ['--config', 'stryker.config.json', '--since', baseRef], env);

    assert.deepEqual(json.files, [ACCENTED]);
    assert.equal(json.cause, null);
    assert.equal(status, 0);
    const argv = JSON.parse(readFileSync(join(repo.dir, 'reports', 'stryker-argv.json'), 'utf8'));
    const mutateAt = argv.indexOf('--mutate');
    assert.ok(mutateAt >= 0, `stryker argv lacks --mutate: ${JSON.stringify(argv)}`);
    assert.equal(argv[mutateAt + 1], ACCENTED);
    assert.equal(gitStatus(repo.dir), before);
  } finally {
    repo.cleanup();
  }
});

test('[R131-12] a Stryker config that is not valid JSON exits 1 with one contract line naming the config', () => {
  const { repo, baseRef } = setupRepo({ config: '{"testRunner": "tap",}', source: 'lib/add.mjs' });
  try {
    repo.write('lib/add.mjs', 'export const add = (a, b) => b + a;\n');
    repo.commit('change');
    const before = gitStatus(repo.dir);

    const { status, json } = runGate(repo, ['--config', 'stryker.config.json', '--since', baseRef]);

    assert.equal(status, 1);
    assert.equal(json.cause, 'config is not valid JSON: stryker.config.json');
    assert.deepEqual(Object.keys(json).sort(), ['cause', 'counts', 'files', 'log', 'survivors', 'unitSuites']);
    assert.equal(gitStatus(repo.dir), before);
  } finally {
    repo.cleanup();
  }
});
