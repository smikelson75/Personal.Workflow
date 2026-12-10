import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const OPTS = { skip: WIN ? false : 'needs win32 (.cmd stubs)' };
const GATE_SCRIPT = join(repoRoot, 'language-addons', 'csharp', 'stryker-dotnet', 'scripts', 'mutation-gate.mjs');

const DOTNET_STUB = `import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const cmd = args[0];

if (cmd === 'build') {
  if (process.env.FAKE_DOTNET_BUILD_OUT) {
    process.stdout.write(process.env.FAKE_DOTNET_BUILD_OUT + '\\n');
  }
  process.exit(Number(process.env.FAKE_DOTNET_BUILD_EXIT ?? 0));
}

if (cmd === 'stryker') {
  if (process.env.FAKE_STRYKER_MARKER) {
    writeFileSync(process.env.FAKE_STRYKER_MARKER, 'started');
  }
  if (process.env.FAKE_STRYKER_LOG) {
    process.stdout.write(process.env.FAKE_STRYKER_LOG + '\\n');
  }
  if (process.env.FAKE_STRYKER_REPORT) {
    const outIdx = args.indexOf('--output');
    if (outIdx >= 0 && args[outIdx + 1]) {
      const reportsDir = join(args[outIdx + 1], 'reports');
      mkdirSync(reportsDir, { recursive: true });
      copyFileSync(process.env.FAKE_STRYKER_REPORT, join(reportsDir, 'mutation-report.json'));
    }
  }
  process.exit(Number(process.env.FAKE_STRYKER_EXIT ?? 0));
}

process.exit(1);
`;

function put(root, rel, text) {
  const target = join(root, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
}

function makeMutants(killedCount, survivedCount = 0) {
  const mutants = [];
  for (let i = 1; i <= killedCount; i++) {
    mutants.push({
      id: String(i),
      mutatorName: 'Arithmetic',
      location: { start: { line: 4, column: 10 }, end: { line: 4, column: 11 } },
      status: 'Killed',
    });
  }
  for (let i = 1; i <= survivedCount; i++) {
    mutants.push({
      id: String(killedCount + i),
      mutatorName: 'Arithmetic',
      location: { start: { line: 5, column: 10 }, end: { line: 5, column: 11 } },
      status: 'Survived',
    });
  }
  return mutants;
}

function makeReport({ killed = 5, survived = 0, extraTestFiles = {} } = {}) {
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: {
      'src/Calc/Calc.cs': {
        language: 'cs',
        source: 'namespace Calc;\npublic class Calc {\n  public int Add(int a, int b) {\n    return a + b;\n  }\n}\n',
        mutants: makeMutants(killed, survived),
      },
    },
    testFiles: {
      'tests/CalcRepl.UnitTests/CalcTests.cs': { tests: [{ id: 't1', name: 'Add_ReturnsSum' }] },
      ...extraTestFiles,
    },
  };
}

function setupFixture(reportData = null) {
  const repo = tempRepo();
  const dir = realpathSync.native(repo.dir);
  repo.write('.gitignore', 'reports/\nbin/\nobj/\n');
  repo.write('stryker-config.json', JSON.stringify({ 'stryker-config': { mutate: ['**/*.cs'], thresholds: { break: 60 } } }));
  repo.write('src/Calc/Calc.cs', 'namespace Calc;\npublic class Calc {\n  public int Add(int a, int b) => a + b;\n}\n');
  repo.write('tests/CalcRepl.UnitTests/CalcTests.cs', '// unit tests\n');
  const base = repo.commit('base');

  repo.write('src/Calc/Calc.cs', 'namespace Calc;\npublic class Calc {\n  public int Add(int a, int b) {\n    return a + b;\n  }\n}\n');
  repo.commit('change Calc.cs');

  const binRoot = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfdotnet-')));
  const bin = join(binRoot, 'bin');
  mkdirSync(bin);
  put(bin, 'dotnet.cmd', '@node "%~dp0dotnet-stub.mjs" %*\r\n');
  put(bin, 'dotnet-stub.mjs', DOTNET_STUB);

  let reportFile = '';
  if (reportData) {
    reportFile = join(binRoot, 'canned-report.json');
    writeFileSync(reportFile, JSON.stringify(reportData));
  }

  return {
    repo,
    dir,
    base,
    binRoot,
    bin,
    reportFile,
    markerFile: join(binRoot, 'stryker-started'),
    cleanup() {
      repo.cleanup();
      rmSync(binRoot, { recursive: true, force: true });
    },
  };
}

function runGate(fx, extraEnv = {}) {
  const env = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (k.toLowerCase() !== 'path') env[k] = v;
  }
  env.PATH = `${fx.bin}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`;
  env.FAKE_STRYKER_MARKER = fx.markerFile;
  if (fx.reportFile) env.FAKE_STRYKER_REPORT = fx.reportFile;
  Object.assign(env, extraEnv);

  const res = spawnSync(
    process.execPath,
    [GATE_SCRIPT, '--config', 'stryker-config.json', '--unit', 'tests/CalcRepl.UnitTests', '--since', fx.base],
    { cwd: fx.dir, env, encoding: 'utf8' },
  );
  const outLines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l.trim() !== '');
  assert.equal(outLines.length, 1, `expected 1 JSON line on stdout, got:\n${res.stdout}\nstderr:\n${res.stderr}`);
  const result = JSON.parse(outLines[0]);
  return { res, result };
}

test('[R130-15] non-unit testFiles in Stryker.NET report exits 1 with folder name', OPTS, () => {
  const fx = setupFixture(
    makeReport({
      killed: 5,
      extraTestFiles: {
        'tests/CalcRepl.AcceptanceTests/ReplTests.cs': { tests: [{ id: 't2', name: 'Repl_Runs' }] },
      },
    }),
  );
  try {
    const { res, result } = runGate(fx);
    assert.equal(res.status, 1);
    assert.equal(result.cause, 'non-unit tests ran against mutants: tests/CalcRepl.AcceptanceTests');
  } finally {
    fx.cleanup();
  }
});

test('[R130-16] dotnet build failure exits 1 with first error line and never starts Stryker', OPTS, () => {
  const fx = setupFixture();
  try {
    const { res, result } = runGate(fx, {
      FAKE_DOTNET_BUILD_EXIT: '1',
      FAKE_DOTNET_BUILD_OUT: 'Calc.cs(3,1): error CS1002: ; expected',
    });
    assert.equal(res.status, 1);
    assert.equal(result.cause, 'build failed: Calc.cs(3,1): error CS1002: ; expected');
    assert.equal(existsSync(fx.markerFile), false, 'Stryker should never have been started');
  } finally {
    fx.cleanup();
  }
});

test('[R130-17] Safe Mode log line exits 1 with dropped file cause', OPTS, () => {
  const fx = setupFixture(makeReport({ killed: 5 }));
  try {
    const { res, result } = runGate(fx, {
      FAKE_STRYKER_LOG: '[INF] Safe Mode! Stryker will remove all mutations in src/Calc/Parser.cs',
    });
    assert.equal(res.status, 1);
    assert.equal(result.cause, 'every mutant of src/Calc/Parser.cs was dropped');
  } finally {
    fx.cleanup();
  }
});

test('[R130-18] 40 killed and 1 survived exits 2 with survivor despite break threshold 60', OPTS, () => {
  const fx = setupFixture(makeReport({ killed: 40, survived: 1 }));
  try {
    const { res, result } = runGate(fx);
    assert.equal(res.status, 2);
    assert.equal(result.cause, null);
    assert.deepEqual(result.files, ['src/Calc/Calc.cs']);
    assert.deepEqual(result.unitSuites, ['tests/CalcRepl.UnitTests']);
    assert.equal(result.counts.killed, 40);
    assert.equal(result.counts.survived, 1);
    assert.deepEqual(result.survivors, [
      {
        id: 'src/Calc/Calc.cs:5:Arithmetic',
        file: 'src/Calc/Calc.cs',
        line: 5,
        mutator: 'Arithmetic',
        status: 'survived',
      },
    ]);
    assert.equal(result.log, 'reports/stryker-dotnet/stryker.log');
    assert.equal(existsSync(join(fx.dir, result.log)), true);
  } finally {
    fx.cleanup();
  }
});

test('[R130-19] missing dotnet-stryker tool exits 1 with tool restore cause', OPTS, () => {
  const fx = setupFixture();
  try {
    const { res, result } = runGate(fx, {
      FAKE_STRYKER_EXIT: '1',
      FAKE_STRYKER_LOG: 'Could not execute because the specified command or file was not found.',
    });
    assert.equal(res.status, 1);
    assert.equal(result.cause, 'dotnet-stryker is not installed - run dotnet tool restore');
  } finally {
    fx.cleanup();
  }
});

test('[R130-20] stryker-dotnet SKILL.md conforms to the Mutation Contract', () => {
  const text = readFileSync(join(repoRoot, 'language-addons', 'csharp', 'stryker-dotnet', 'SKILL.md'), 'utf8');
  const lines = text.split(/\r?\n/);
  assert.equal(lines.filter((l) => l === '- **Mutation stack:** csharp').length, 1);
  assert.ok(text.includes('"addon": "stryker-dotnet"'));
  assert.ok(!text.includes('.github/skills/'));
  assert.ok(!text.includes('Mutation command'));
  assert.ok(!text.includes('mutation-testing/'));
  assert.ok(!text.includes('protocol.md'));
});
