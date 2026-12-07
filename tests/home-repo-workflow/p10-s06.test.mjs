import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, existsSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const GATE = resolve('language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs');
const SHIM = resolve('tests/home-repo-workflow/fixtures/p10-s06/fake-dotnet.mjs');
const UNIT = 'tests/CalcRepl.UnitTests';

const git = (cwd, ...a) => {
  const r = spawnSync('git', a, { cwd, encoding: 'utf8' });
  assert.equal(r.status, 0, `git ${a.join(' ')}: ${r.stderr}`);
  return r.stdout;
};

function mutant(id, status, line = 5, mutatorName = 'Arithmetic') {
  return { id: String(id), mutatorName, status, location: { start: { line, column: 1 }, end: { line, column: 9 } } };
}
function report(files, testFiles = [`${UNIT}/CalcTests.cs`]) {
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: Object.fromEntries(Object.entries(files).map(([f, mutants]) => [f, { language: 'cs', source: '', mutants }])),
    testFiles: Object.fromEntries(testFiles.map((f) => [f, { source: '', tests: [{ id: '1', name: 't' }] }])),
  };
}

function fixture({ changed = ['src/Calc.cs'], rep, log, buildFail = false }) {
  const dir = mkdtempSync(join(tmpdir(), 'p10s06-'));
  const side = mkdtempSync(join(tmpdir(), 'p10s06-side-'));
  const w = (rel, text) => {
    mkdirSync(dirname(join(dir, rel)), { recursive: true });
    writeFileSync(join(dir, rel), text);
  };
  git(dir, 'init', '-q');
  git(dir, 'config', 'user.email', 't@example.com');
  git(dir, 'config', 'user.name', 't');
  git(dir, 'config', 'commit.gpgsign', 'false');
  w('stryker-config.json', JSON.stringify({ 'stryker-config': { mutate: ['src/**/*.cs'], thresholds: { break: 0 } } }));
  w('.gitignore', 'reports/\nbin/\nobj/\n');
  w('src/Calc.cs', 'class Calc { }\n');
  w(`${UNIT}/CalcTests.cs`, 'class CalcTests { }\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'base');
  const base = git(dir, 'rev-parse', 'HEAD').trim();
  for (const f of changed) w(f, 'class Changed { int X = 1; }\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'change');
  if (rep) writeFileSync(join(side, 'report.json'), JSON.stringify(rep));
  if (log) writeFileSync(join(side, 'log.txt'), log);
  const env = { ...process.env, STRYKER_DOTNET_SHIM: SHIM, SHIM_CALLS: join(side, 'calls.txt') };
  if (rep) env.SHIM_REPORT = join(side, 'report.json');
  if (log) env.SHIM_LOG = join(side, 'log.txt');
  if (buildFail) env.SHIM_BUILD_FAIL = '1';
  return { dir, side, base, env };
}

function runGate(fx) {
  const before = git(fx.dir, 'status', '--porcelain');
  const r = spawnSync(process.execPath, [GATE, '--config', 'stryker-config.json', '--unit', UNIT, '--since', fx.base], {
    cwd: fx.dir,
    env: fx.env,
    encoding: 'utf8',
  });
  const lines = r.stdout.split(/\r?\n/).filter(Boolean);
  assert.equal(lines.length, 1, `stdout must be one JSON line, got: ${r.stdout}`);
  const result = JSON.parse(lines[0]);
  assert.equal(git(fx.dir, 'status', '--porcelain'), before, 'git status --porcelain unchanged');
  const callsFile = join(fx.side, 'calls.txt');
  const calls = existsSync(callsFile) ? readFileSync(callsFile, 'utf8').split(/\r?\n/).filter(Boolean) : [];
  return { status: r.status, result, calls };
}

function cleanup(fx) {
  rmSync(fx.dir, { recursive: true, force: true });
  rmSync(fx.side, { recursive: true, force: true });
}

test('[R130-09] report test files outside the unit project give exit 1 naming the acceptance project', () => {
  const fx = fixture({
    rep: report(
      { 'src/Calc.cs': [mutant(1, 'Killed'), mutant(2, 'Killed')] },
      [`${UNIT}/CalcTests.cs`, 'tests/CalcRepl.AcceptanceTests/CalcFlowTests.cs'],
    ),
  });
  try {
    const { status, result } = runGate(fx);
    assert.equal(status, 1);
    assert.match(result.cause, /tests\/CalcRepl\.AcceptanceTests/);
    assert.deepEqual(result.files, ['src/Calc.cs']);
    assert.deepEqual(result.unitSuites, [UNIT]);
  } finally {
    cleanup(fx);
  }
});

test('[R130-10] a failing dotnet build gives exit 1 with a build failed cause and never starts Stryker', () => {
  const fx = fixture({ buildFail: true, rep: report({ 'src/Calc.cs': [mutant(1, 'Killed')] }) });
  try {
    const { status, result, calls } = runGate(fx);
    assert.equal(status, 1);
    assert.match(result.cause, /^build failed/);
    assert.deepEqual(result.files, ['src/Calc.cs']);
    assert.equal(result.log, null);
    assert.ok(calls.includes('build'), 'build was attempted through the shim');
    assert.ok(!calls.includes('stryker'), 'stryker never started');
  } finally {
    cleanup(fx);
  }
});

test('[R130-11] a complete report with a survived and a no-coverage mutant exits 2 with both survivors and a reports/ log', () => {
  const fx = fixture({
    rep: report({
      'src/Calc.cs': [mutant(1, 'Killed'), mutant(2, 'Killed'), mutant(3, 'Survived', 7, 'Arithmetic'), mutant(4, 'NoCoverage', 9, 'Boolean')],
    }),
  });
  try {
    const { status, result } = runGate(fx);
    assert.equal(status, 2);
    assert.equal(result.cause, null);
    assert.deepEqual(result.files, ['src/Calc.cs']);
    assert.deepEqual(result.unitSuites, [UNIT]);
    assert.equal(result.counts.killed, 2);
    assert.equal(result.counts.survived, 1);
    assert.equal(result.counts.noCoverage, 1);
    assert.deepEqual(
      [...result.survivors].sort((a, b) => a.id.localeCompare(b.id)),
      [
        { id: 'src/Calc.cs#3', file: 'src/Calc.cs', line: 7, mutator: 'Arithmetic', status: 'survived' },
        { id: 'src/Calc.cs#4', file: 'src/Calc.cs', line: 9, mutator: 'Boolean', status: 'no-coverage' },
      ],
    );
    assert.ok(result.log.startsWith('reports/'), `log starts with reports/: ${result.log}`);
    assert.ok(existsSync(join(fx.dir, result.log)), 'log file exists');
  } finally {
    cleanup(fx);
  }
});

test('[R130-12] a Safe Mode log line gives exit 1 with a cause naming the dropped file', () => {
  const fx = fixture({
    changed: ['src/Calc.cs', 'src/Other.cs'],
    log: 'Safe Mode! Stryker will remove all mutations in src/Calc.cs\n',
    rep: report({ 'src/Calc.cs': [], 'src/Other.cs': [mutant(1, 'Killed'), mutant(2, 'Killed')] }),
  });
  try {
    const { status, result } = runGate(fx);
    assert.equal(status, 1);
    assert.match(result.cause, /src\/Calc\.cs/);
    assert.deepEqual(result.files, ['src/Calc.cs', 'src/Other.cs']);
  } finally {
    cleanup(fx);
  }
});
