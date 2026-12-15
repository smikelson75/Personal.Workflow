import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { read, repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const GATE_SCRIPT = join(
  repoRoot,
  'language-addons',
  'node-typescript',
  'stryker-typescript',
  'scripts',
  'mutation-gate.mjs',
);

const FAKE_STRYKER_BIN = `const { copyFileSync, mkdirSync } = require('node:fs');
const { dirname, resolve } = require('node:path');
const src = process.env.FAKE_STRYKER_REPORT;
if (!src) {
  console.error('ERROR: FAKE_STRYKER_REPORT not set');
  process.exit(1);
}
const dest = resolve(process.cwd(), 'reports/mutation/mutation.json');
mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
console.log('Fake Stryker ran');
`;

function mutant(id, status, { mutatorName = 'ArithmeticOperator', line = 1, statusReason } = {}) {
  const m = {
    id: String(id),
    mutatorName,
    status,
    location: { start: { line, column: 1 }, end: { line, column: 5 } },
  };
  if (statusReason !== undefined) m.statusReason = statusReason;
  return m;
}

function makeReport(mutants) {
  return JSON.stringify({
    schemaVersion: '1',
    thresholds: { high: 80, low: 60, break: null },
    files: { 'src/total.ts': { language: 'typescript', source: 'export const x = 1;', mutants } },
    testFiles: { 'tests/unit/total.test.ts': { tests: [{ id: '1', name: 'adds' }] } },
  });
}

function installFakeStryker(repo) {
  repo.write(
    'node_modules/@stryker-mutator/core/package.json',
    JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0-fake', bin: { stryker: 'bin/stryker.js' } }),
  );
  repo.write('node_modules/@stryker-mutator/core/bin/stryker.js', FAKE_STRYKER_BIN);
}

function setupTsRepo() {
  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\nnode_modules/\n');
  repo.write('package.json', JSON.stringify({ name: 'demo', private: true }));
  repo.write('stryker.config.json', JSON.stringify({ mutate: ['src/**/*.ts'] }));
  const baseSha = repo.commit('base');
  repo.write('src/total.ts', 'export const total = (a: number, b: number) => a + b;\n');
  repo.write('tests/unit/total.test.ts', 'export const ok = true;\n');
  repo.commit('add total');
  installFakeStryker(repo);
  return { repo, baseSha };
}

function parseSingleJsonLine(stdout) {
  const outLines = (stdout ?? '').split(/\r?\n/).filter((l) => l.trim() !== '');
  assert.equal(outLines.length, 1, `expected exactly one JSON stdout line, got:\n${stdout}`);
  return JSON.parse(outLines[0]);
}

test('[R130-11] copy layout runs stryker-typescript through mutation-run.mjs and prints the Brief line', () => {
  const repo = tempRepo();
  try {
    repo.write('.gitignore', 'reports/\nnode_modules/\n');
    repo.write('package.json', JSON.stringify({ name: 'demo', private: true }));
    repo.write('stryker.config.json', JSON.stringify({ mutate: ['src/**/*.ts'] }));
    repo.write(
      'mutation.workflow.json',
      JSON.stringify({
        addon: 'stryker-typescript',
        args: ['--config', 'stryker.config.json', '--unit', 'tests/unit'],
      }),
    );

    cpSync(
      join(repoRoot, 'language-addons', 'node-typescript', 'stryker-typescript'),
      join(repo.dir, '.github', 'skills', 'stryker-typescript'),
      { recursive: true },
    );
    mkdirSync(join(repo.dir, '.github', 'skills', 'pull-work', 'scripts'), { recursive: true });
    for (const file of ['mutation-run.mjs', 'mutation-contract.mjs', 'mutation-result-core.mjs', 'gate-core.mjs']) {
      cpSync(
        join(repoRoot, '.github', 'skills', 'pull-work', 'scripts', file),
        join(repo.dir, '.github', 'skills', 'pull-work', 'scripts', file),
      );
    }

    repo.write(
      '.workflow/plans/demo/phase-01.md',
      '# P01 - Demo\n\n- **Gate:**\n  - mutation: stryker-typescript (node-typescript)\n',
    );
    const baseSha = repo.commit('base');

    repo.write('.workflow/plans/demo/plan.md', `# Plan\n\n- Phase base: ${baseSha}\n`);
    repo.write('src/total.ts', 'export const total = (a: number, b: number) => a + b;\n');
    repo.write('tests/unit/total.test.ts', 'export const ok = true;\n');
    repo.commit('phase work');

    installFakeStryker(repo);
    const reportPath = join(repo.dir, 'node_modules', 'canned-r130-11.json');
    const mutants = Array.from({ length: 10 }, (_, i) => mutant(i + 1, 'Killed', { line: i + 1 }));
    writeFileSync(reportPath, makeReport(mutants));

    const env = { ...process.env, FAKE_STRYKER_REPORT: reportPath };
    delete env.WORKFLOW_HOME;
    const res = spawnSync(process.execPath, ['.github/skills/pull-work/scripts/mutation-run.mjs', 'demo', 'P01'], {
      cwd: repo.dir,
      env,
      encoding: 'utf8',
    });

    assert.equal(res.status, 0, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    const outLines = res.stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
    assert.equal(
      outLines[0],
      'Mutation: stryker-typescript - 1 files, 10 killed, 0 survived, 0 no coverage, score 100.0%',
    );

    const status = spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(status.stdout.trim(), '');
  } finally {
    repo.cleanup();
  }
});

test('[R130-12] TypeScript-checker CompileError mutants count in typeRejected and are excluded from attempted', () => {
  const { repo, baseSha } = setupTsRepo();
  try {
    const reportPath = join(repo.dir, 'node_modules', 'canned-r130-12.json');
    const mutants = [
      ...Array.from({ length: 10 }, (_, i) =>
        mutant(i + 1, 'CompileError', {
          mutatorName: 'StringLiteral',
          statusReason: "error TS2322: Type '\"\"' is not assignable to type 'number'.",
        }),
      ),
      ...Array.from({ length: 5 }, (_, i) =>
        mutant(i + 11, 'CompileError', { statusReason: 'Instrumentation failure' }),
      ),
      ...Array.from({ length: 85 }, (_, i) => mutant(i + 16, 'Killed')),
    ];
    writeFileSync(reportPath, makeReport(mutants));

    const res = spawnSync(
      process.execPath,
      [GATE_SCRIPT, '--config', 'stryker.config.json', '--unit', 'tests/unit', '--since', baseSha],
      { cwd: repo.dir, env: { ...process.env, FAKE_STRYKER_REPORT: reportPath }, encoding: 'utf8' },
    );

    assert.equal(res.status, 0, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    const result = parseSingleJsonLine(res.stdout);
    assert.equal(result.counts.typeRejected, 10);
    assert.equal(result.counts.compileError, 5);
    assert.equal(result.counts.killed, 85);
    assert.equal(result.cause, null);
  } finally {
    repo.cleanup();
  }
});

test('[R130-13] non-TypeScript CompileError above 10% of attempted mutants exits 1 with cause', () => {
  const { repo, baseSha } = setupTsRepo();
  try {
    const reportPath = join(repo.dir, 'node_modules', 'canned-r130-13.json');
    const mutants = [
      ...Array.from({ length: 11 }, (_, i) =>
        mutant(i + 1, 'CompileError', { statusReason: 'Instrumentation failure' }),
      ),
      ...Array.from({ length: 89 }, (_, i) => mutant(i + 12, 'Killed')),
    ];
    writeFileSync(reportPath, makeReport(mutants));

    const res = spawnSync(
      process.execPath,
      [GATE_SCRIPT, '--config', 'stryker.config.json', '--unit', 'tests/unit', '--since', baseSha],
      { cwd: repo.dir, env: { ...process.env, FAKE_STRYKER_REPORT: reportPath }, encoding: 'utf8' },
    );

    assert.equal(res.status, 1, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    const result = parseSingleJsonLine(res.stdout);
    assert.equal(result.cause, 'compile errors 11 of 100 attempted mutants (11%) exceed the 10% limit');
  } finally {
    repo.cleanup();
  }
});

test('[R130-14] stryker-typescript SKILL.md conforms to R130', () => {
  const text = read('language-addons/node-typescript/stryker-typescript/SKILL.md');
  const lines = text.split(/\r?\n/);
  assert.equal(lines.filter((l) => l === '- **Mutation stack:** node-typescript').length, 1);
  assert.ok(text.includes('"addon": "stryker-typescript"'));
  assert.ok(!text.includes('.github/skills/'));
  assert.ok(!text.includes('Mutation command'));
  assert.ok(!text.includes('mutation-testing/'));
  assert.ok(!text.includes('protocol.md'));
});
