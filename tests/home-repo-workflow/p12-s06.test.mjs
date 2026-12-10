import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const OPTS = { skip: WIN ? false : 'needs win32 (.cmd stubs for the stryker-dotnet gate)' };

const JS_GATE = join(repoRoot, 'language-addons', 'node-javascript', 'stryker-javascript', 'scripts', 'mutation-gate.mjs');
const TS_GATE = join(repoRoot, 'language-addons', 'node-typescript', 'stryker-typescript', 'scripts', 'mutation-gate.mjs');
const DOTNET_GATE = join(repoRoot, 'language-addons', 'csharp', 'stryker-dotnet', 'scripts', 'mutation-gate.mjs');

// ESM fake Stryker bin: copies the canned report to where the gate reads it.
const FAKE_STRYKER_ESM = [
  "import { copyFileSync, mkdirSync } from 'node:fs';",
  "import { dirname, resolve } from 'node:path';",
  'const src = process.env.FAKE_STRYKER_REPORT;',
  'if (src) {',
  "  const dest = resolve('reports/mutation/mutation.json');",
  '  mkdirSync(dirname(dest), { recursive: true });',
  '  copyFileSync(src, dest);',
  '}',
  'process.exit(0);',
  '',
].join('\n');

// CommonJS variant for the TypeScript fixture, whose package.json has no "type".
const FAKE_STRYKER_CJS = [
  "const { copyFileSync, mkdirSync } = require('node:fs');",
  "const { dirname, resolve } = require('node:path');",
  'const src = process.env.FAKE_STRYKER_REPORT;',
  'if (src) {',
  "  const dest = resolve('reports/mutation/mutation.json');",
  '  mkdirSync(dirname(dest), { recursive: true });',
  '  copyFileSync(src, dest);',
  '}',
  'process.exit(0);',
  '',
].join('\n');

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

// One killed mutant in the changed file, so a run that reaches Stryker completes with no survivors.
function report({ file, language, mutator, testFile }) {
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: {
      [file]: {
        language,
        source: '',
        mutants: [{ id: '1', mutatorName: mutator, status: 'Killed', location: { start: { line: 1, column: 1 }, end: { line: 1, column: 5 } } }],
      },
    },
    testFiles: { [testFile]: { tests: [{ id: 't1', name: 'unit' }] } },
  };
}

function installFakeStryker(repo, bin) {
  repo.write(
    'node_modules/@stryker-mutator/core/package.json',
    JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.js' } }),
  );
  repo.write('node_modules/@stryker-mutator/core/bin/stryker.js', bin);
}

// Pins git's default core.quotePath, so a global override cannot hide the quoting.
function defaultQuotePath(dir) {
  const res = spawnSync('git', ['config', 'core.quotePath', 'true'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
}

function runGate(gate, args, cwd, env) {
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

function runJavascriptGate() {
  const repo = tempRepo();
  try {
    defaultQuotePath(repo.dir);
    repo.write('.gitignore', 'reports/\nnode_modules/\n');
    repo.write('package.json', JSON.stringify({ name: 'fixture-app', private: true }, null, 2));
    repo.write('stryker.config.json', JSON.stringify({ mutate: ['src/**/*.js'], reporters: ['json', 'html'] }, null, 2));
    repo.write('src/café.js', 'export function total(a, b) { return a + b; }\n');
    repo.write('tests/unit/cafe.test.js', 'import assert from "node:assert/strict";\n');
    installFakeStryker(repo, FAKE_STRYKER_ESM);
    const baseRef = repo.commit('base');
    repo.write('src/café.js', 'export function total(a, b) { return a + b + 0; }\n');
    repo.commit('change café.js');

    repo.write(
      'reports/canned-report.json',
      JSON.stringify(report({ file: 'src/café.js', language: 'javascript', mutator: 'ArithmeticOperator', testFile: 'tests/unit/cafe.test.js' })),
    );
    const env = { ...process.env, FAKE_STRYKER_REPORT: join(repo.dir, 'reports', 'canned-report.json') };
    const before = gitStatus(repo.dir);
    const out = runGate(JS_GATE, ['--config', 'stryker.config.json', '--unit', 'tests/unit', '--since', baseRef], repo.dir, env);
    assert.equal(gitStatus(repo.dir), before);
    return out;
  } finally {
    repo.cleanup();
  }
}

function runTypescriptGate() {
  const repo = tempRepo();
  try {
    defaultQuotePath(repo.dir);
    repo.write('.gitignore', 'reports/\nnode_modules/\n');
    repo.write('package.json', JSON.stringify({ name: 'demo', private: true }));
    repo.write('stryker.config.json', JSON.stringify({ mutate: ['src/**/*.ts'] }));
    repo.write('src/café.ts', 'export const total = (a: number, b: number) => a + b;\n');
    repo.write('tests/unit/cafe.test.ts', 'export const ok = true;\n');
    installFakeStryker(repo, FAKE_STRYKER_CJS);
    const baseRef = repo.commit('base');
    repo.write('src/café.ts', 'export const total = (a: number, b: number) => a + b + 0;\n');
    repo.commit('change café.ts');

    const reportPath = join(repo.dir, 'node_modules', 'canned-report.json');
    writeFileSync(
      reportPath,
      JSON.stringify(report({ file: 'src/café.ts', language: 'typescript', mutator: 'ArithmeticOperator', testFile: 'tests/unit/cafe.test.ts' })),
    );
    const env = { ...process.env, FAKE_STRYKER_REPORT: reportPath };
    const before = gitStatus(repo.dir);
    const out = runGate(TS_GATE, ['--config', 'stryker.config.json', '--unit', 'tests/unit', '--since', baseRef], repo.dir, env);
    assert.equal(gitStatus(repo.dir), before);
    return out;
  } finally {
    repo.cleanup();
  }
}

function runDotnetGate() {
  const repo = tempRepo();
  const binRoot = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfdotnet-')));
  try {
    const dir = realpathSync.native(repo.dir);
    defaultQuotePath(dir);
    repo.write('.gitignore', 'reports/\nbin/\nobj/\n');
    repo.write('stryker-config.json', JSON.stringify({ 'stryker-config': { mutate: ['**/*.cs'] } }));
    repo.write('src/App/Café.cs', 'namespace App;\npublic class Cafe {\n  public bool Same(int a, int b) => a == b;\n}\n');
    repo.write('tests/App.UnitTests/CafeTests.cs', '// unit tests\n');
    const baseRef = repo.commit('base');
    repo.write('src/App/Café.cs', 'namespace App;\npublic class Cafe {\n  public bool Same(int a, int b) => a == b && b == a;\n}\n');
    repo.commit('change Café.cs');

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
      JSON.stringify(report({ file: 'src/App/Café.cs', language: 'cs', mutator: 'Equality', testFile: 'tests/App.UnitTests/CafeTests.cs' })),
    );
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (k.toLowerCase() !== 'path') env[k] = v;
    }
    env.PATH = `${bin}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`;
    env.FAKE_STRYKER_REPORT = reportPath;
    const before = gitStatus(dir);
    const out = runGate(DOTNET_GATE, ['--config', 'stryker-config.json', '--unit', 'tests/App.UnitTests', '--since', baseRef], dir, env);
    assert.equal(gitStatus(dir), before);
    return out;
  } finally {
    repo.cleanup();
    rmSync(binRoot, { recursive: true, force: true });
  }
}

test('[R130-25] stryker-javascript, stryker-typescript, and stryker-dotnet mutate a changed file with a non-ASCII name under default core.quotePath', OPTS, () => {
  const js = runJavascriptGate();
  assert.deepEqual(js.json.files, ['src/café.js']);
  assert.equal(js.json.cause, null);
  assert.equal(js.status, 0);

  const ts = runTypescriptGate();
  assert.deepEqual(ts.json.files, ['src/café.ts']);
  assert.equal(ts.json.cause, null);
  assert.equal(ts.status, 0);

  const dotnet = runDotnetGate();
  assert.deepEqual(dotnet.json.files, ['src/App/Café.cs']);
  assert.equal(dotnet.json.cause, null);
  assert.equal(dotnet.status, 0);
});
