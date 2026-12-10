import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const GATE_SCRIPT = 'language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs';
const SKILL_PATH = 'language-addons/node-javascript/stryker-javascript/SKILL.md';

const FAKE_STRYKER_BIN = [
  "import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';",
  "import { dirname, resolve } from 'node:path';",
  "mkdirSync(resolve('reports'), { recursive: true });",
  "writeFileSync(resolve('reports/stryker-started.txt'), 'started\\n');",
  'const src = process.env.FAKE_STRYKER_REPORT;',
  'if (src) {',
  "  const dest = resolve('reports/mutation/mutation.json');",
  '  mkdirSync(dirname(dest), { recursive: true });',
  '  copyFileSync(src, dest);',
  '}',
  "console.log('fake stryker ran');",
  'process.exit(0);',
  '',
].join('\n');

function makeMutant(id, status, line = 3, mutatorName = 'ArithmeticOperator') {
  return {
    id: String(id),
    mutatorName,
    status,
    location: { start: { line, column: 1 }, end: { line, column: 5 } },
  };
}

function makeReport({
  mutants = [],
  file = 'src/total.js',
  testFiles = { 'tests/unit/total.test.js': { tests: [{ id: 't1', name: 'x' }] } },
  thresholds = { high: 80, low: 60 },
} = {}) {
  return {
    schemaVersion: '1',
    thresholds,
    files: {
      [file]: {
        language: 'javascript',
        source: '',
        mutants,
      },
    },
    testFiles,
  };
}

function setupRepo({ withStryker = true, thresholds = { high: 80, low: 60 } } = {}) {
  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\nnode_modules/\n');
  repo.write('package.json', JSON.stringify({ name: 'fixture-app', private: true }, null, 2));
  repo.write(
    'stryker.config.json',
    JSON.stringify(
      {
        mutate: ['src/**/*.js'],
        reporters: ['json', 'html'],
        thresholds,
      },
      null,
      2,
    ),
  );
  repo.write('src/total.js', 'export function total(a, b) { return a + b; }\n');
  repo.write('tests/unit/total.test.js', 'import assert from "node:assert/strict";\n');
  if (withStryker) {
    repo.write(
      'node_modules/@stryker-mutator/core/package.json',
      JSON.stringify({
        name: '@stryker-mutator/core',
        version: '0.0.0',
        bin: { stryker: 'bin/stryker.js' },
      }),
    );
    repo.write('node_modules/@stryker-mutator/core/bin/stryker.js', FAKE_STRYKER_BIN);
  }
  const baseRef = repo.commit('base');
  return { repo, baseRef };
}

function runGate(repo, { sinceRef, report } = {}) {
  let reportPath;
  if (report !== undefined) {
    reportPath = join(repo.dir, 'reports', 'canned-report.json');
    repo.write('reports/canned-report.json', JSON.stringify(report));
  }
  const env = { ...process.env };
  if (reportPath) env.FAKE_STRYKER_REPORT = reportPath;
  const res = spawnSync(
    process.execPath,
    [join(repoRoot, GATE_SCRIPT), '--config', 'stryker.config.json', '--unit', 'tests/unit', '--since', sinceRef],
    { cwd: repo.dir, env, encoding: 'utf8' },
  );
  const stdout = res.stdout ?? '';
  const nonEmptyLines = stdout.split(/\r?\n/).filter((l) => l.trim() !== '');
  assert.equal(nonEmptyLines.length, 1, `expected 1 JSON line on stdout, got:\n${stdout}\nstderr:\n${res.stderr}`);
  const json = JSON.parse(nonEmptyLines[0]);
  return { status: res.status, json, stdout, stderr: res.stderr ?? '' };
}

function gitStatus(dir) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout.trim();
}

test('[R130-01] exits 2 with survivor id when break threshold is 60 and 1 of 41 mutants survives', () => {
  const { repo, baseRef } = setupRepo({ thresholds: { high: 80, low: 60, break: 60 } });
  try {
    repo.write('src/total.js', 'export function total(a, b) { return a + b + 1; }\n');
    const mutants = Array.from({ length: 40 }, (_, i) => makeMutant(i + 1, 'Killed'));
    mutants.push(makeMutant(41, 'Survived', 3, 'ArithmeticOperator'));
    const report = makeReport({ mutants, thresholds: { high: 80, low: 60, break: 60 } });

    const { status, json } = runGate(repo, { sinceRef: baseRef, report });
    assert.equal(status, 2);
    assert.deepEqual(json.files, ['src/total.js']);
    assert.deepEqual(json.unitSuites, ['tests/unit']);
    assert.equal(json.counts.killed, 40);
    assert.equal(json.counts.survived, 1);
    assert.deepEqual(json.survivors, [
      {
        id: 'src/total.js:3:ArithmeticOperator',
        file: 'src/total.js',
        line: 3,
        mutator: 'ArithmeticOperator',
        status: 'survived',
      },
    ]);
    assert.equal(json.cause, null);
  } finally {
    repo.cleanup();
  }
});

test('[R130-02] exits 1 with timeout cause when 12 of 100 attempted mutants time out', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write('src/total.js', 'export function total(a, b) { return a + b + 1; }\n');
    const mutants = [
      ...Array.from({ length: 88 }, (_, i) => makeMutant(i + 1, 'Killed')),
      ...Array.from({ length: 12 }, (_, i) => makeMutant(89 + i, 'Timeout')),
    ];
    const report = makeReport({ mutants });

    const { status, json } = runGate(repo, { sinceRef: baseRef, report });
    assert.equal(status, 1);
    assert.equal(json.cause, 'timeouts 12 of 100 attempted mutants (12%) exceed the 10% limit');
    assert.equal(json.counts.timeout, 12);
    assert.equal(json.counts.killed, 88);
  } finally {
    repo.cleanup();
  }
});

test('[R130-03] exits 0 with null cause when 8 of 100 attempted mutants fail to compile and 92 are killed', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write('src/total.js', 'export function total(a, b) { return a + b + 1; }\n');
    const mutants = [
      ...Array.from({ length: 8 }, (_, i) => makeMutant(i + 1, 'CompileError')),
      ...Array.from({ length: 92 }, (_, i) => makeMutant(9 + i, 'Killed')),
    ];
    const report = makeReport({ mutants });

    const { status, json } = runGate(repo, { sinceRef: baseRef, report });
    assert.equal(status, 0);
    assert.equal(json.cause, null);
    assert.equal(json.counts.compileError, 8);
    assert.equal(json.counts.killed, 92);
    assert.equal(json.counts.survived, 0);
    assert.deepEqual(json.survivors, []);
  } finally {
    repo.cleanup();
  }
});

test('[R130-04] exits 0 with empty files and never starts Stryker when no mutate-scoped file changed', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write('docs/notes.md', '# Unrelated change\n');

    const { status, json } = runGate(repo, { sinceRef: baseRef });
    assert.equal(status, 0);
    assert.deepEqual(json.files, []);
    assert.deepEqual(json.survivors, []);
    assert.equal(json.cause, null);
    assert.equal(json.log, null);
    assert.equal(existsSync(join(repo.dir, 'reports/stryker-started.txt')), false);
  } finally {
    repo.cleanup();
  }
});

test('[R130-05] exits 1 with install cause when @stryker-mutator/core is not installed', () => {
  const { repo, baseRef } = setupRepo({ withStryker: false });
  try {
    repo.write('src/total.js', 'export function total(a, b) { return a + b + 1; }\n');

    const { status, json } = runGate(repo, { sinceRef: baseRef });
    assert.equal(status, 1);
    assert.equal(json.cause, '@stryker-mutator/core is not installed - run npm install');
    assert.equal(json.log, null);
  } finally {
    repo.cleanup();
  }
});

test('[R130-06] exits 1 with non-unit tests cause when testFiles includes tests/acceptance/total.test.js', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write('src/total.js', 'export function total(a, b) { return a + b + 1; }\n');
    const report = makeReport({
      mutants: [makeMutant(1, 'Killed')],
      testFiles: {
        'tests/unit/total.test.js': { tests: [{ id: 't1', name: 'x' }] },
        'tests/acceptance/total.test.js': { tests: [{ id: 't2', name: 'y' }] },
      },
    });

    const { status, json } = runGate(repo, { sinceRef: baseRef, report });
    assert.equal(status, 1);
    assert.equal(json.cause, 'non-unit tests ran against mutants: tests/acceptance/total.test.js');
  } finally {
    repo.cleanup();
  }
});

test('[R130-07] reports timeouts before runtime-error when both 12% timeouts and 1 RuntimeError occur', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write('src/total.js', 'export function total(a, b) { return a + b + 1; }\n');
    const mutants = [
      ...Array.from({ length: 87 }, (_, i) => makeMutant(i + 1, 'Killed')),
      ...Array.from({ length: 12 }, (_, i) => makeMutant(88 + i, 'Timeout')),
      makeMutant(100, 'RuntimeError'),
    ];
    const report = makeReport({ mutants });

    const { status, json } = runGate(repo, { sinceRef: baseRef, report });
    assert.equal(status, 1);
    assert.equal(json.cause, 'timeouts 12 of 100 attempted mutants (12%) exceed the 10% limit');
    assert.equal(json.cause.includes('runtime-error'), false);
  } finally {
    repo.cleanup();
  }
});

test('[R130-08] exits 1 with runtime-error cause when 1 RuntimeError and no other blocking signal remain', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write('src/total.js', 'export function total(a, b) { return a + b + 1; }\n');
    const mutants = [
      ...Array.from({ length: 10 }, (_, i) => makeMutant(i + 1, 'Killed')),
      makeMutant(11, 'RuntimeError'),
    ];
    const report = makeReport({ mutants });

    const { status, json } = runGate(repo, { sinceRef: baseRef, report });
    assert.equal(status, 1);
    assert.equal(json.cause, 'runtime-error or untested mutants remain: 1 runtime-error, 0 untested');
    assert.equal(json.counts.runtimeError, 1);
    assert.equal(json.counts.untested, 0);
  } finally {
    repo.cleanup();
  }
});

test('[R130-09] writes reports/mutation/stryker.log and leaves git status --porcelain unchanged', () => {
  const { repo, baseRef } = setupRepo();
  try {
    repo.write('src/total.js', 'export function total(a, b) { return a + b + 1; }\n');
    repo.commit('update total');
    const beforeStatus = gitStatus(repo.dir);
    const report = makeReport({ mutants: Array.from({ length: 5 }, (_, i) => makeMutant(i + 1, 'Killed')) });

    const { status, json } = runGate(repo, { sinceRef: baseRef, report });
    assert.equal(status, 0);
    assert.equal(json.log, 'reports/mutation/stryker.log');
    assert.equal(existsSync(join(repo.dir, 'reports/mutation/stryker.log')), true);
    assert.equal(gitStatus(repo.dir), beforeStatus);
  } finally {
    repo.cleanup();
  }
});

test('[R130-10] stryker-javascript SKILL.md conforms to R130 markers and exclusions', () => {
  const text = readFileSync(join(repoRoot, SKILL_PATH), 'utf8');
  const lines = text.split(/\r?\n/);
  const stackLines = lines.filter((l) => l === '- **Mutation stack:** node-javascript');
  assert.equal(stackLines.length, 1, 'expected exactly one "- **Mutation stack:** node-javascript" line');
  assert.ok(text.includes('"addon": "stryker-javascript"'), 'expected "addon": "stryker-javascript"');
  for (const forbidden of ['.github/skills/', 'Mutation command', 'mutation-testing/', 'protocol.md']) {
    assert.equal(text.includes(forbidden), false, `unexpected forbidden text: ${forbidden}`);
  }
});
