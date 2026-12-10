import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const JS_GATE = join(repoRoot, 'language-addons', 'node-javascript', 'stryker-javascript', 'scripts', 'mutation-gate.mjs');
const TS_GATE = join(repoRoot, 'language-addons', 'node-typescript', 'stryker-typescript', 'scripts', 'mutation-gate.mjs');
const ESM_GATE = join(repoRoot, 'language-addons', 'node-esm', 'stryker-node-esm', 'scripts', 'mutation-gate.mjs');

// CommonJS fake Stryker bin (fixture package.json files have no "type"): records its
// arguments and copies the canned report to where the gate reads it.
const FAKE_STRYKER_BIN = [
  "const { copyFileSync, mkdirSync, writeFileSync } = require('node:fs');",
  "const { dirname, resolve } = require('node:path');",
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

// One killed mutant per mutated file, so a run that reaches Stryker completes with no survivors.
function report({ files, language, testFile }) {
  const entries = {};
  for (const file of files) {
    entries[file] = {
      language,
      source: '',
      mutants: [{ id: file, mutatorName: 'ArithmeticOperator', status: 'Killed', location: { start: { line: 1, column: 1 }, end: { line: 1, column: 5 } } }],
    };
  }
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: entries,
    testFiles: { [testFile]: { tests: [{ id: 't1', name: 'unit' }] } },
  };
}

function gitStatus(dir) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout.trim();
}

// Commits a base, then commits `changed`, runs the gate with --since base, and
// returns the gate's JSON line, its exit code, and the --mutate value Stryker got.
function runGate({ gate, args, config, testFile, testSource, changed, language }) {
  const repo = tempRepo();
  try {
    repo.write('.gitignore', '/reports/\n/node_modules/\n/.stryker-tmp/\n');
    repo.write('package.json', JSON.stringify({ name: 'fixture-app', private: true }, null, 2));
    repo.write('stryker.config.json', JSON.stringify(config, null, 2));
    repo.write(testFile, testSource);
    repo.write(
      'node_modules/@stryker-mutator/core/package.json',
      JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.js' } }),
    );
    repo.write('node_modules/@stryker-mutator/core/bin/stryker.js', FAKE_STRYKER_BIN);
    const baseRef = repo.commit('base');
    for (const file of changed) repo.write(file, 'export const total = 1 + 2;\n');
    repo.commit('change files');

    repo.write('reports/canned-report.json', JSON.stringify(report({ files: changed, language, testFile })));
    const env = { ...process.env, FAKE_STRYKER_REPORT: join(repo.dir, 'reports', 'canned-report.json') };
    const before = gitStatus(repo.dir);
    const res = spawnSync(process.execPath, [gate, ...args, '--since', baseRef], { cwd: repo.dir, env, encoding: 'utf8' });
    const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l.trim() !== '');
    assert.equal(lines.length, 1, `expected 1 JSON line on stdout, got:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.equal(gitStatus(repo.dir), before);
    const argv = JSON.parse(readFileSync(join(repo.dir, 'reports', 'stryker-argv.json'), 'utf8'));
    const at = argv.indexOf('--mutate');
    assert.notEqual(at, -1, `Stryker got no --mutate argument: ${JSON.stringify(argv)}`);
    return { status: res.status, json: JSON.parse(lines[0]), mutate: argv[at + 1].split(',') };
  } finally {
    repo.cleanup();
  }
}

test('[R130-27] stryker-javascript, stryker-typescript, and stryker-node-esm pass glob characters in changed file names to --mutate escaped', () => {
  const js = runGate({
    gate: JS_GATE,
    args: ['--config', 'stryker.config.json', '--unit', 'tests/unit'],
    config: { reporters: ['json', 'html'] },
    testFile: 'tests/unit/total.test.js',
    testSource: 'export const ok = true;\n',
    changed: ['src/app/[slug]/page.js', 'src/a,b.js'],
    language: 'javascript',
  });
  assert.deepEqual(js.json.files, ['src/a,b.js', 'src/app/[slug]/page.js']);
  assert.deepEqual([...js.mutate].sort(), ['src/a?b.js', 'src/app/[[]slug[]]/page.js']);
  assert.equal(js.json.cause, null);
  assert.equal(js.status, 0);

  const ts = runGate({
    gate: TS_GATE,
    args: ['--config', 'stryker.config.json', '--unit', 'tests/unit'],
    config: { reporters: ['json', 'html'] },
    testFile: 'tests/unit/total.test.ts',
    testSource: 'export const ok = true;\n',
    changed: ['src/app/[slug]/page.ts', 'src/a,b.ts'],
    language: 'typescript',
  });
  assert.deepEqual(ts.json.files, ['src/a,b.ts', 'src/app/[slug]/page.ts']);
  assert.deepEqual([...ts.mutate].sort(), ['src/a?b.ts', 'src/app/[[]slug[]]/page.ts']);
  assert.equal(ts.json.cause, null);
  assert.equal(ts.status, 0);

  const esm = runGate({
    gate: ESM_GATE,
    args: ['--config', 'stryker.config.json'],
    config: { testRunner: 'tap', tap: { testFiles: ['tests/unit/**/*.test.mjs'] }, tempDirName: '.stryker-tmp' },
    testFile: 'tests/unit/lib.test.mjs',
    testSource: [
      "import { test } from 'node:test';",
      "import { total as a } from '../../lib/[id].mjs';",
      "import { total as b } from '../../lib/a,b.mjs';",
      "test('totals', () => {});",
      '',
    ].join('\n'),
    changed: ['lib/[id].mjs', 'lib/a,b.mjs'],
    language: 'javascript',
  });
  assert.deepEqual(esm.json.files, ['lib/[id].mjs', 'lib/a,b.mjs']);
  assert.deepEqual([...esm.mutate].sort(), ['lib/[[]id[]].mjs', 'lib/a?b.mjs']);
  assert.equal(esm.json.cause, null);
  assert.equal(esm.status, 0);
});
