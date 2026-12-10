import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const JS_GATE = join(repoRoot, 'language-addons', 'node-javascript', 'stryker-javascript', 'scripts', 'mutation-gate.mjs');
const TS_GATE = join(repoRoot, 'language-addons', 'node-typescript', 'stryker-typescript', 'scripts', 'mutation-gate.mjs');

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

// Commits a base with no `mutate` key in the Stryker config, then commits `changed`,
// and runs the gate with --since base. `mutated` is what the canned report covers.
function runWithoutMutateKey({ gate, packageJson, bin, ext, changed, mutated, language }) {
  const repo = tempRepo();
  try {
    repo.write('.gitignore', 'reports/\nnode_modules/\n');
    repo.write('package.json', JSON.stringify(packageJson, null, 2));
    repo.write('stryker.config.json', JSON.stringify({ reporters: ['json', 'html'] }, null, 2));
    const testFile = `tests/unit/total.test.${ext}`;
    repo.write(testFile, 'export const ok = true;\n');
    installFakeStryker(repo, bin);
    const baseRef = repo.commit('base');
    for (const file of changed) repo.write(file, 'export const total = 1 + 2;\n');
    repo.commit('change files');

    repo.write('reports/canned-report.json', JSON.stringify(report({ files: mutated, language, testFile })));
    const env = { ...process.env, FAKE_STRYKER_REPORT: join(repo.dir, 'reports', 'canned-report.json') };
    const before = gitStatus(repo.dir);
    const out = runGate(gate, ['--config', 'stryker.config.json', '--unit', 'tests/unit', '--since', baseRef], repo.dir, env);
    assert.equal(gitStatus(repo.dir), before);
    return out;
  } finally {
    repo.cleanup();
  }
}

test('[R130-26] stryker-javascript and stryker-typescript apply StrykerJS default mutate scope when the config has no mutate key', () => {
  const js = runWithoutMutateKey({
    gate: JS_GATE,
    packageJson: { name: 'fixture-app', private: true },
    bin: FAKE_STRYKER_ESM,
    ext: 'js',
    changed: ['src/a.js', 'lib/b.mjs', 'src/a.test.js', 'src/__tests__/c.js', 'app/d.js'],
    mutated: ['lib/b.mjs', 'src/a.js'],
    language: 'javascript',
  });
  assert.deepEqual(js.json.files, ['lib/b.mjs', 'src/a.js']);
  assert.equal(js.json.cause, null);
  assert.equal(js.status, 0);

  const ts = runWithoutMutateKey({
    gate: TS_GATE,
    packageJson: { name: 'demo', private: true },
    bin: FAKE_STRYKER_CJS,
    ext: 'ts',
    changed: ['src/a.ts', 'lib/b.mts', 'src/a.spec.ts', 'src/__tests__/c.ts', 'app/d.ts'],
    mutated: ['lib/b.mts', 'src/a.ts'],
    language: 'typescript',
  });
  assert.deepEqual(ts.json.files, ['lib/b.mts', 'src/a.ts']);
  assert.equal(ts.json.cause, null);
  assert.equal(ts.status, 0);
});
