import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const OPTS = { skip: WIN ? false : 'needs win32 (.cmd stubs for the stryker-dotnet gate)' };

const DOTNET_GATE = join(repoRoot, 'language-addons', 'csharp', 'stryker-dotnet', 'scripts', 'mutation-gate.mjs');

// Fake dotnet: records the stryker arguments, then copies the canned report to where the gate reads it.
const DOTNET_STUB = `import { appendFileSync, copyFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const cmd = args[0];
if (cmd === 'build') process.exit(0);
if (cmd === 'stryker') {
  if (process.env.FAKE_DOTNET_ARGS) appendFileSync(process.env.FAKE_DOTNET_ARGS, JSON.stringify(args) + '\\n');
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

function report() {
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: {
      'src/Calc/Calculator.cs': {
        language: 'cs',
        source: '',
        mutants: [{ id: '1', mutatorName: 'Equality', status: 'Killed', location: { start: { line: 1, column: 1 }, end: { line: 1, column: 5 } } }],
      },
    },
    testFiles: { 'tests/Calc.UnitTests/CalculatorTests.cs': { tests: [{ id: 't1', name: 'unit' }] } },
  };
}

test('[R130-28] stryker-dotnet mutates changed files under an exclude-only mutate list', OPTS, () => {
  const repo = tempRepo();
  const binRoot = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfdotnet-')));
  try {
    const dir = realpathSync.native(repo.dir);
    repo.write('.gitignore', 'reports/\nbin/\nobj/\n');
    repo.write('stryker-config.json', JSON.stringify({ 'stryker-config': { project: 'Calc.csproj', mutate: ['!**/Migrations/*.cs'] } }));
    repo.write('src/Calc/Calc.csproj', '<Project Sdk="Microsoft.NET.Sdk"></Project>\n');
    repo.write('src/Calc/Calculator.cs', 'namespace Calc;\npublic class Calculator {\n  public bool Same(int a, int b) => a == b;\n}\n');
    repo.write('src/Calc/Migrations/Init.cs', 'namespace Calc.Migrations;\npublic class Init {\n  public bool Ok(int a) => a == 1;\n}\n');
    repo.write('tests/Calc.UnitTests/CalculatorTests.cs', '// unit tests\n');
    const baseRef = repo.commit('base');
    repo.write('src/Calc/Calculator.cs', 'namespace Calc;\npublic class Calculator {\n  public bool Same(int a, int b) => a == b && b == a;\n}\n');
    repo.write('src/Calc/Migrations/Init.cs', 'namespace Calc.Migrations;\npublic class Init {\n  public bool Ok(int a) => a == 1 && a == 1;\n}\n');
    repo.commit('change Calculator.cs and Init.cs');

    const bin = join(binRoot, 'bin');
    for (const [rel, text] of [
      ['dotnet.cmd', '@node "%~dp0dotnet-stub.mjs" %*\r\n'],
      ['dotnet-stub.mjs', DOTNET_STUB],
    ]) {
      mkdirSync(dirname(join(bin, rel)), { recursive: true });
      writeFileSync(join(bin, rel), text);
    }
    const reportPath = join(binRoot, 'canned-report.json');
    writeFileSync(reportPath, JSON.stringify(report()));
    const argsPath = join(binRoot, 'dotnet-args.jsonl');

    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (k.toLowerCase() !== 'path') env[k] = v;
    }
    env.PATH = `${bin}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`;
    env.FAKE_STRYKER_REPORT = reportPath;
    env.FAKE_DOTNET_ARGS = argsPath;

    const res = spawnSync(
      process.execPath,
      [DOTNET_GATE, '--config', 'stryker-config.json', '--unit', 'tests/Calc.UnitTests', '--since', baseRef],
      { cwd: dir, env, encoding: 'utf8' },
    );
    const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l.trim() !== '');
    assert.equal(lines.length, 1, `expected 1 JSON line on stdout, got:\n${res.stdout}\nstderr:\n${res.stderr}`);
    const json = JSON.parse(lines[0]);

    assert.deepEqual(json.files, ['src/Calc/Calculator.cs']);

    assert.ok(existsSync(argsPath), 'dotnet stryker was never invoked');
    const calls = readFileSync(argsPath, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));
    assert.equal(calls.length, 1);
    const mutate = [];
    calls[0].forEach((a, i) => {
      if (a === '--mutate') mutate.push(calls[0][i + 1]);
    });
    assert.deepEqual(mutate, ['Calculator.cs', '!**/Migrations/*.cs']);
  } finally {
    repo.cleanup();
    rmSync(binRoot, { recursive: true, force: true });
  }
});
