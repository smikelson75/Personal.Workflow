import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const WIN_OPTS = { skip: WIN ? false : 'needs win32 (.cmd stubs for the stryker-dotnet gate)' };

const JS_GATE = join(repoRoot, 'language-addons', 'node-javascript', 'stryker-javascript', 'scripts', 'mutation-gate.mjs');
const TS_GATE = join(repoRoot, 'language-addons', 'node-typescript', 'stryker-typescript', 'scripts', 'mutation-gate.mjs');
const DOTNET_GATE = join(repoRoot, 'language-addons', 'csharp', 'stryker-dotnet', 'scripts', 'mutation-gate.mjs');

const BAD_CONFIG = '{"testRunner": "tap",}';
const CONTRACT_KEYS = ['cause', 'counts', 'files', 'log', 'survivors', 'unitSuites'];

const DOTNET_STUB = `import { copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const cmd = args[0];
if (cmd === 'build') process.exit(0);
if (cmd === 'stryker') {
  const outIdx = args.indexOf('--output');
  if (process.env.FAKE_STRYKER_REPORT && outIdx >= 0 && args[outIdx + 1]) {
    const reportsDir = join(args[outIdx + 1], 'reports');
    mkdirSync(reportsDir, { recursive: true });
    copyFileSync(process.env.FAKE_STRYKER_REPORT, join(reportsDir, 'mutation-report.json'));
  }
  process.exit(0);
}
process.exit(1);
`;

function runGate(gate, args, cwd, env = process.env) {
  const res = spawnSync(process.execPath, [gate, ...args], { cwd, env, encoding: 'utf8' });
  const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l.trim() !== '');
  assert.equal(lines.length, 1, `expected 1 JSON line on stdout, got:\n${res.stdout}\nstderr:\n${res.stderr}`);
  return { status: res.status, json: JSON.parse(lines[0]) };
}

function gitStatus(dir) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout.trim();
}

function assertInvalidJson(gate, configName, setup) {
  const repo = tempRepo();
  try {
    repo.write('.gitignore', 'reports/\nnode_modules/\nbin/\nobj/\n');
    repo.write(configName, BAD_CONFIG);
    setup(repo);
    const baseRef = repo.commit('base');
    return { repo, baseRef };
  } catch (e) {
    repo.cleanup();
    throw e;
  }
}

function checkInvalid(gate, configName, setup, changedFile, extraArgs) {
  const { repo, baseRef } = assertInvalidJson(gate, configName, setup);
  try {
    repo.write(changedFile, `${'// changed\n'}`);
    repo.commit('change');
    const before = gitStatus(repo.dir);
    const { status, json } = runGate(gate, ['--config', configName, ...extraArgs, '--since', baseRef], repo.dir);
    assert.equal(status, 1, `${configName}: exit code`);
    assert.equal(json.cause, `config is not valid JSON: ${configName}`);
    assert.deepEqual(Object.keys(json).sort(), CONTRACT_KEYS);
    assert.equal(gitStatus(repo.dir), before);
  } finally {
    repo.cleanup();
  }
}

test('[R130-29] stryker-dotnet, stryker-javascript, and stryker-typescript exit 1 with one contract line when the config is not valid JSON', () => {
  checkInvalid(
    JS_GATE,
    'stryker.config.json',
    (repo) => {
      repo.write('package.json', JSON.stringify({ name: 'fixture-app', private: true }));
      repo.write('src/add.js', 'export const add = (a, b) => a + b;\n');
      repo.write('tests/unit/add.test.js', '// unit\n');
    },
    'src/add.js',
    ['--unit', 'tests/unit'],
  );
  checkInvalid(
    TS_GATE,
    'stryker.config.json',
    (repo) => {
      repo.write('package.json', JSON.stringify({ name: 'fixture-app', private: true }));
      repo.write('src/add.ts', 'export const add = (a: number, b: number) => a + b;\n');
      repo.write('tests/unit/add.test.ts', '// unit\n');
    },
    'src/add.ts',
    ['--unit', 'tests/unit'],
  );
  checkInvalid(
    DOTNET_GATE,
    'stryker-config.json',
    (repo) => {
      repo.write('src/App/Calc.cs', 'namespace App;\npublic class Calc {\n  public int Add(int a, int b) => a + b;\n}\n');
      repo.write('tests/App.UnitTests/CalcTests.cs', '// unit tests\n');
    },
    'src/App/Calc.cs',
    ['--unit', 'tests/App.UnitTests'],
  );
});

test('[R130-30] stryker-dotnet reads a valid config that starts with a UTF-8 byte-order mark', WIN_OPTS, () => {
  const repo = tempRepo();
  const binRoot = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfdotnet-')));
  try {
    const dir = realpathSync.native(repo.dir);
    repo.write('.gitignore', 'reports/\nbin/\nobj/\n');
    repo.write('stryker-config.json', `﻿${JSON.stringify({ 'stryker-config': { mutate: ['**/*.cs'] } })}`);
    repo.write('src/Calc/Calculator.cs', 'namespace Calc;\npublic class Calculator {\n  public bool Same(int a, int b) => a == b;\n}\n');
    repo.write('tests/Calc.UnitTests/CalculatorTests.cs', '// unit tests\n');
    const baseRef = repo.commit('base');
    repo.write('src/Calc/Calculator.cs', 'namespace Calc;\npublic class Calculator {\n  public bool Same(int a, int b) => a == b && b == a;\n}\n');
    repo.commit('change Calculator.cs');

    const bin = join(binRoot, 'bin');
    for (const [rel, text] of [
      ['dotnet.cmd', '@node "%~dp0dotnet-stub.mjs" %*\r\n'],
      ['dotnet-stub.mjs', DOTNET_STUB],
    ]) {
      mkdirSync(dirname(join(bin, rel)), { recursive: true });
      writeFileSync(join(bin, rel), text);
    }
    const reportPath = join(binRoot, 'canned-report.json');
    writeFileSync(
      reportPath,
      JSON.stringify({
        schemaVersion: '1',
        thresholds: { high: 80, low: 60 },
        files: {
          'src/Calc/Calculator.cs': {
            language: 'cs',
            source: '',
            mutants: [{ id: '1', mutatorName: 'Equality', status: 'Killed', location: { start: { line: 3, column: 1 }, end: { line: 3, column: 5 } } }],
          },
        },
        testFiles: { 'tests/Calc.UnitTests/CalculatorTests.cs': { tests: [{ id: 't1', name: 'unit' }] } },
      }),
    );
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (k.toLowerCase() !== 'path') env[k] = v;
    }
    env.PATH = `${bin}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`;
    env.FAKE_STRYKER_REPORT = reportPath;
    const before = gitStatus(dir);

    const { status, json } = runGate(DOTNET_GATE, ['--config', 'stryker-config.json', '--unit', 'tests/Calc.UnitTests', '--since', baseRef], dir, env);

    assert.deepEqual(json.files, ['src/Calc/Calculator.cs']);
    assert.equal(json.cause, null);
    assert.equal(status, 0);
    assert.equal(gitStatus(dir), before);
  } finally {
    repo.cleanup();
    rmSync(binRoot, { recursive: true, force: true });
  }
});
