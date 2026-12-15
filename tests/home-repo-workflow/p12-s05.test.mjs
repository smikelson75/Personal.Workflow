import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const WIN = process.platform === 'win32';
const OPTS = { skip: WIN ? false : 'needs win32 (.cmd stubs for the stryker-dotnet gate)' };

const ESM_GATE = join(repoRoot, 'language-addons', 'node-esm', 'stryker-node-esm', 'scripts', 'mutation-gate.mjs');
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

function mutant(id, status, mutatorName, line, column) {
  return {
    id: String(id),
    mutatorName,
    status,
    replacement: 'a !== b',
    location: { start: { line, column }, end: { line, column: column + 4 } },
  };
}

function report({ file, language, mutants, testFile }) {
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: { [file]: { language, source: '', mutants } },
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

function survivorIds(json) {
  return json.survivors.map((s) => s.id).sort();
}

test('[R131-13] stryker-node-esm numbers same-line same-mutator mutants by column, counting killed ones', () => {
  const repo = tempRepo();
  try {
    repo.write('.gitignore', '/reports/\n/node_modules/\n/.stryker-tmp/\n');
    repo.write('package.json', JSON.stringify({ name: 'fixture', private: true }, null, 2));
    repo.write(
      'stryker.config.json',
      JSON.stringify({ testRunner: 'tap', tap: { testFiles: ['tests/unit/**/*.test.mjs'] }, tempDirName: '.stryker-tmp' }, null, 2),
    );
    repo.write('lib/a.mjs', 'export const same = (a, b) => a === b || a == b || b === a;\n');
    repo.write(
      'tests/unit/a.test.mjs',
      [
        "import { test } from 'node:test';",
        "import assert from 'node:assert/strict';",
        "import { same } from '../../lib/a.mjs';",
        "test('same', () => assert.equal(same(1, 1), true));",
        '',
      ].join('\n'),
    );
    installFakeStryker(repo, FAKE_STRYKER_ESM);
    const baseRef = repo.commit('base');
    repo.write('lib/a.mjs', 'export const same = (a, b) => a === b || b == a || b === a;\n');
    repo.commit('change');

    // Report order differs from column order on purpose.
    const canned = report({
      file: 'lib/a.mjs',
      language: 'javascript',
      testFile: 'tests/unit/a.test.mjs',
      mutants: [
        mutant(3, 'Survived', 'EqualityOperator', 1, 21),
        mutant(1, 'Killed', 'EqualityOperator', 1, 1),
        mutant(2, 'Survived', 'EqualityOperator', 1, 11),
      ],
    });
    repo.write('reports/canned-report.json', JSON.stringify(canned));
    const env = { ...process.env, FAKE_STRYKER_REPORT: join(repo.dir, 'reports', 'canned-report.json') };
    const before = gitStatus(repo.dir);

    const { status, json } = runGate(ESM_GATE, ['--config', 'stryker.config.json', '--since', baseRef], repo.dir, env);

    assert.equal(status, 2);
    assert.equal(json.cause, null);
    assert.deepEqual(json.files, ['lib/a.mjs']);
    assert.equal(json.counts.killed, 1);
    assert.equal(json.counts.survived, 2);
    assert.deepEqual(survivorIds(json), ['lib/a.mjs:1:EqualityOperator#2', 'lib/a.mjs:1:EqualityOperator#3']);
    assert.equal(gitStatus(repo.dir), before);
  } finally {
    repo.cleanup();
  }
});

function runJavascriptGate() {
  const repo = tempRepo();
  try {
    repo.write('.gitignore', 'reports/\nnode_modules/\n');
    repo.write('package.json', JSON.stringify({ name: 'fixture-app', private: true }, null, 2));
    repo.write('stryker.config.json', JSON.stringify({ mutate: ['src/**/*.js'], reporters: ['json', 'html'] }, null, 2));
    repo.write('src/total.js', 'export function total(a, b) { return a > b ? a : b; }\n');
    repo.write('tests/unit/total.test.js', 'import assert from "node:assert/strict";\n');
    installFakeStryker(repo, FAKE_STRYKER_ESM);
    const baseRef = repo.commit('base');
    repo.write('src/total.js', 'export function total(a, b) { return a > b ? a : a > b ? a : b; }\n');

    const canned = report({
      file: 'src/total.js',
      language: 'javascript',
      testFile: 'tests/unit/total.test.js',
      mutants: [
        mutant(1, 'Survived', 'ConditionalExpression', 1, 38),
        mutant(2, 'Survived', 'ConditionalExpression', 1, 50),
      ],
    });
    repo.write('reports/canned-report.json', JSON.stringify(canned));
    const env = { ...process.env, FAKE_STRYKER_REPORT: join(repo.dir, 'reports', 'canned-report.json') };
    const before = gitStatus(repo.dir);
    const out = runGate(
      JS_GATE,
      ['--config', 'stryker.config.json', '--unit', 'tests/unit', '--since', baseRef],
      repo.dir,
      env,
    );
    assert.equal(gitStatus(repo.dir), before);
    return out;
  } finally {
    repo.cleanup();
  }
}

function runTypescriptGate() {
  const repo = tempRepo();
  try {
    repo.write('.gitignore', 'reports/\nnode_modules/\n');
    repo.write('package.json', JSON.stringify({ name: 'demo', private: true }));
    repo.write('stryker.config.json', JSON.stringify({ mutate: ['src/**/*.ts'] }));
    const baseRef = repo.commit('base');
    repo.write('src/total.ts', 'export const total = (a: number, b: number) => a + b + a;\n');
    repo.write('tests/unit/total.test.ts', 'export const ok = true;\n');
    repo.commit('add total');
    installFakeStryker(repo, FAKE_STRYKER_CJS);

    const reportPath = join(repo.dir, 'node_modules', 'canned-report.json');
    writeFileSync(
      reportPath,
      JSON.stringify(
        report({
          file: 'src/total.ts',
          language: 'typescript',
          testFile: 'tests/unit/total.test.ts',
          mutants: [
            mutant(1, 'Survived', 'ArithmeticOperator', 1, 48),
            mutant(2, 'Survived', 'ArithmeticOperator', 1, 52),
          ],
        }),
      ),
    );
    const env = { ...process.env, FAKE_STRYKER_REPORT: reportPath };
    const before = gitStatus(repo.dir);
    const out = runGate(
      TS_GATE,
      ['--config', 'stryker.config.json', '--unit', 'tests/unit', '--since', baseRef],
      repo.dir,
      env,
    );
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
    repo.write('.gitignore', 'reports/\nbin/\nobj/\n');
    repo.write('stryker-config.json', JSON.stringify({ 'stryker-config': { mutate: ['**/*.cs'] } }));
    repo.write('src/Calc/Calc.cs', 'namespace Calc;\npublic class Calc {\n  public bool Same(int a, int b) => a == b;\n}\n');
    repo.write('tests/CalcRepl.UnitTests/CalcTests.cs', '// unit tests\n');
    const baseRef = repo.commit('base');
    repo.write(
      'src/Calc/Calc.cs',
      'namespace Calc;\npublic class Calc {\n  public bool Same(int a, int b) => a == b && b == a;\n}\n',
    );
    repo.commit('change Calc.cs');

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
      JSON.stringify(
        report({
          file: 'src/Calc/Calc.cs',
          language: 'cs',
          testFile: 'tests/CalcRepl.UnitTests/CalcTests.cs',
          mutants: [
            mutant(1, 'Survived', 'Equality', 3, 40),
            mutant(2, 'Survived', 'Equality', 3, 50),
          ],
        }),
      ),
    );
    const env = {};
    for (const [k, v] of Object.entries(process.env)) {
      if (k.toLowerCase() !== 'path') env[k] = v;
    }
    env.PATH = `${bin}${delimiter}${process.env.PATH ?? process.env.Path ?? ''}`;
    env.FAKE_STRYKER_REPORT = reportPath;
    const before = gitStatus(dir);
    const out = runGate(
      DOTNET_GATE,
      ['--config', 'stryker-config.json', '--unit', 'tests/CalcRepl.UnitTests', '--since', baseRef],
      dir,
      env,
    );
    assert.equal(gitStatus(dir), before);
    return out;
  } finally {
    repo.cleanup();
    rmSync(binRoot, { recursive: true, force: true });
  }
}

test('[R130-24] stryker-dotnet, stryker-javascript, and stryker-typescript give two same-line same-mutator survivors distinct ids', OPTS, () => {
  const js = runJavascriptGate();
  assert.equal(js.status, 2);
  assert.equal(js.json.cause, null);
  assert.equal(js.json.counts.survived, 2);
  assert.deepEqual(survivorIds(js.json), ['src/total.js:1:ConditionalExpression', 'src/total.js:1:ConditionalExpression#2']);

  const ts = runTypescriptGate();
  assert.equal(ts.status, 2);
  assert.equal(ts.json.cause, null);
  assert.equal(ts.json.counts.survived, 2);
  assert.deepEqual(survivorIds(ts.json), ['src/total.ts:1:ArithmeticOperator', 'src/total.ts:1:ArithmeticOperator#2']);

  const dotnet = runDotnetGate();
  assert.equal(dotnet.status, 2);
  assert.equal(dotnet.json.cause, null);
  assert.equal(dotnet.json.counts.survived, 2);
  assert.deepEqual(survivorIds(dotnet.json), ['src/Calc/Calc.cs:3:Equality', 'src/Calc/Calc.cs:3:Equality#2']);
});
