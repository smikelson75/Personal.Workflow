import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const ESM_GATE = join(repoRoot, 'language-addons', 'node-esm', 'stryker-node-esm', 'scripts', 'mutation-gate.mjs');

// CommonJS fake Stryker bin: copies the canned report to where the gate reads it.
const FAKE_STRYKER_BIN = [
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

function report({ files, testFile }) {
  const entries = {};
  for (const file of files) {
    entries[file] = {
      language: 'javascript',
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

test('[R131-14] stryker-node-esm sees static imports written without spaces', () => {
  const repo = tempRepo();
  try {
    const testFile = 'tests/unit/lib.test.mjs';
    const changed = ['lib/a.mjs', 'lib/b.mjs', 'lib/c.mjs'];
    repo.write('.gitignore', '/reports/\n/node_modules/\n/.stryker-tmp/\n');
    repo.write('package.json', JSON.stringify({ name: 'fixture-app', private: true }, null, 2));
    repo.write(
      'stryker.config.json',
      JSON.stringify({ testRunner: 'tap', tap: { testFiles: ['tests/unit/**/*.test.mjs'] }, tempDirName: '.stryker-tmp' }, null, 2),
    );
    repo.write(
      testFile,
      ["import{total}from'../../lib/a.mjs';", "export*from'../../lib/b.mjs';", "import'../../lib/c.mjs';", ''].join('\n'),
    );
    repo.write(
      'node_modules/@stryker-mutator/core/package.json',
      JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.js' } }),
    );
    repo.write('node_modules/@stryker-mutator/core/bin/stryker.js', FAKE_STRYKER_BIN);
    const baseRef = repo.commit('base');
    for (const file of changed) repo.write(file, 'export const total = 1 + 2;\n');
    repo.commit('change files');

    repo.write('reports/canned-report.json', JSON.stringify(report({ files: changed, testFile })));
    const env = { ...process.env, FAKE_STRYKER_REPORT: join(repo.dir, 'reports', 'canned-report.json') };
    const res = spawnSync(process.execPath, [ESM_GATE, '--config', 'stryker.config.json', '--since', baseRef], {
      cwd: repo.dir,
      env,
      encoding: 'utf8',
    });
    const lines = (res.stdout ?? '').split(/\r?\n/).filter((l) => l.trim() !== '');
    assert.equal(lines.length, 1, `expected 1 JSON line on stdout, got:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.deepEqual(JSON.parse(lines[0]).files, ['lib/a.mjs', 'lib/b.mjs', 'lib/c.mjs']);
  } finally {
    repo.cleanup();
  }
});
