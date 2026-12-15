import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const ADDON_DIR = 'language-addons/node-esm/stryker-node-esm';
const GATE_SCRIPT = `${ADDON_DIR}/scripts/mutation-gate.mjs`;
const SKILL_PATH = `${ADDON_DIR}/SKILL.md`;
const GLOSSARY = '.github/tools/workflow-check/src/glossary-model.mjs';
const UNIT_SUITE = 'tests/unit/glossary-model.test.mjs';
const INSTALL_CAUSE = '@stryker-mutator/core is not installed - run npm install';
const NO_CONCURRENCY = Symbol('no concurrency key');

const FAKE_STRYKER_BIN = [
  "import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs';",
  "import { dirname, resolve } from 'node:path';",
  "mkdirSync(resolve('reports'), { recursive: true });",
  "writeFileSync(resolve('reports/stryker-started.txt'), 'started\\n');",
  "writeFileSync(resolve('reports/stryker-argv.json'), JSON.stringify(process.argv.slice(2)));",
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

const PRELOAD = [
  "import os from 'node:os';",
  "import { syncBuiltinESMExports } from 'node:module';",
  'const n = Number(process.env.FAKE_HOST_CPUS);',
  'os.availableParallelism = () => n;',
  'os.cpus = () => Array.from({ length: n }, () => ({ model: "fake", speed: 1, times: {} }));',
  'syncBuiltinESMExports();',
  '',
].join('\n');

function mutant(id, status, line = 3, mutatorName = 'ArithmeticOperator') {
  return { id: String(id), mutatorName, status, location: { start: { line, column: 1 }, end: { line, column: 5 } } };
}

function killedReport() {
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: { [GLOSSARY]: { language: 'javascript', source: '', mutants: [1, 2, 3].map((i) => mutant(i, 'Killed')) } },
    testFiles: { [UNIT_SUITE]: { tests: [{ id: 't1', name: 'x' }] } },
  };
}

function strykerConfig(concurrency) {
  const cfg = { testRunner: 'tap', tap: { testFiles: ['tests/unit/**/*.test.mjs'] }, tempDirName: '.stryker-tmp' };
  if (concurrency !== NO_CONCURRENCY) cfg.concurrency = concurrency;
  return JSON.stringify(cfg, null, 2);
}

function installStryker(repo) {
  repo.write(
    'node_modules/@stryker-mutator/core/package.json',
    JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.js' } }),
  );
  repo.write('node_modules/@stryker-mutator/core/bin/stryker.js', FAKE_STRYKER_BIN);
}

function setupRepo({ withStryker = true, concurrency = NO_CONCURRENCY } = {}) {
  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\nnode_modules/\n.stryker-tmp/\n');
  repo.write('package.json', JSON.stringify({ name: 'fixture', private: true }, null, 2));
  repo.write('stryker.config.json', strykerConfig(concurrency));
  repo.write(GLOSSARY, 'export function parseGlossary(doc) { return doc ? 1 : 0; }\n');
  repo.write('scripts/update-home.mjs', "import { join } from 'node:path';\nexport const x = join('a', 'b');\n");
  repo.write(
    UNIT_SUITE,
    [
      "import { test } from 'node:test';",
      "import { parseGlossary } from '../../.github/tools/workflow-check/src/glossary-model.mjs';",
      "test('x', () => parseGlossary({}));",
      '',
    ].join('\n'),
  );
  if (withStryker) installStryker(repo);
  const baseRef = repo.commit('base');
  return { repo, baseRef };
}

function changeGlossary(repo, n) {
  repo.write(GLOSSARY, `export function parseGlossary(doc) { return doc ? ${n} : 0; }\n`);
  repo.commit('change glossary');
}

function runGate(repo, sinceRef, { host = 32, canned = true } = {}) {
  const pre = realpathSync.native(mkdtempSync(join(tmpdir(), 'wfpre-p14-')));
  try {
    const preload = join(pre, 'preload.mjs');
    writeFileSync(preload, PRELOAD);
    const env = { ...process.env, FAKE_HOST_CPUS: String(host) };
    if (canned) {
      repo.write('reports/canned-report.json', JSON.stringify(killedReport()));
      env.FAKE_STRYKER_REPORT = join(repo.dir, 'reports', 'canned-report.json');
    }
    const res = spawnSync(
      process.execPath,
      ['--import', pathToFileURL(preload).href, join(repoRoot, GATE_SCRIPT), '--config', 'stryker.config.json', '--since', sinceRef],
      { cwd: repo.dir, env, encoding: 'utf8' },
    );
    const nonEmpty = (res.stdout ?? '').split(/\r?\n/).filter((l) => l.trim() !== '');
    assert.equal(nonEmpty.length, 1, `expected 1 JSON line on stdout, got:\n${res.stdout}\nstderr:\n${res.stderr}`);
    return { status: res.status, json: JSON.parse(nonEmpty[0]) };
  } finally {
    rmSync(pre, { recursive: true, force: true });
  }
}

function gitStatus(dir) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout.trim();
}

function strykerStarted(repo) {
  return existsSync(join(repo.dir, 'reports', 'stryker-started.txt'));
}

function receivedConcurrency(repo) {
  const argv = JSON.parse(readFileSync(join(repo.dir, 'reports', 'stryker-argv.json'), 'utf8'));
  const at = argv.indexOf('--concurrency');
  assert.notEqual(at, -1, `expected --concurrency in ${JSON.stringify(argv)}`);
  return argv[at + 1];
}

function logFirstLine(repo) {
  return readFileSync(join(repo.dir, 'reports', 'mutation', 'stryker.log'), 'utf8').split(/\r?\n/)[0];
}

test('[R163-01] 32-CPU host and "50%" gives StrykerJS --concurrency 8 and a first log line recording it', () => {
  const { repo, baseRef } = setupRepo({ concurrency: '50%' });
  try {
    changeGlossary(repo, 2);
    const { status, json } = runGate(repo, baseRef, { host: 32 });
    assert.equal(status, 0, JSON.stringify(json));
    assert.equal(receivedConcurrency(repo), '8');
    assert.equal(logFirstLine(repo), 'stryker-node-esm: concurrency 8 (host 32, config 50%)');
  } finally {
    repo.cleanup();
  }
});

test('[R163-02] worker count is min(8, host, config) for each host and concurrency pair', () => {
  const pairs = [
    [8, '50%', 4],
    [32, 3, 3],
    [6, 12, 6],
    [1, '50%', 1],
    [10, '33%', 3],
    [4, '12%', 1],
    [32, '100%', 8],
  ];
  for (const [host, concurrency, expected] of pairs) {
    const { repo, baseRef } = setupRepo({ concurrency });
    try {
      changeGlossary(repo, 2);
      const { status, json } = runGate(repo, baseRef, { host });
      const label = `host ${host}, config ${JSON.stringify(concurrency)}`;
      assert.equal(status, 0, `${label}: ${JSON.stringify(json)}`);
      assert.equal(receivedConcurrency(repo), String(expected), label);
      assert.equal(logFirstLine(repo), `stryker-node-esm: concurrency ${expected} (host ${host}, config ${concurrency})`, label);
    } finally {
      repo.cleanup();
    }
  }
});

test('[R163-03] 32-CPU host and no concurrency key gives --concurrency 8 and config none', () => {
  const { repo, baseRef } = setupRepo();
  try {
    assert.equal('concurrency' in JSON.parse(readFileSync(join(repo.dir, 'stryker.config.json'), 'utf8')), false);
    changeGlossary(repo, 2);
    const { status, json } = runGate(repo, baseRef, { host: 32 });
    assert.equal(status, 0, JSON.stringify(json));
    assert.equal(receivedConcurrency(repo), '8');
    assert.equal(logFirstLine(repo), 'stryker-node-esm: concurrency 8 (host 32, config none)');
  } finally {
    repo.cleanup();
  }
});

test('[R163-04] an invalid concurrency exits 1 with the cause, StrykerJS does not start, git status is unchanged', () => {
  const values = ['0%', 0, -1, 2.5, '101%', '50', '2.5%', null, true];
  for (const value of values) {
    const { repo, baseRef } = setupRepo({ concurrency: value });
    try {
      changeGlossary(repo, 2);
      const before = gitStatus(repo.dir);
      const { status, json } = runGate(repo, baseRef, { host: 32 });
      const label = JSON.stringify(value);
      assert.equal(status, 1, `${label}: ${JSON.stringify(json)}`);
      assert.equal(json.cause, `invalid concurrency in stryker.config.json: ${label}`);
      assert.equal(strykerStarted(repo), false, `${label}: StrykerJS must not start`);
      assert.equal(gitStatus(repo.dir), before, label);
    } finally {
      repo.cleanup();
    }
  }
});

test('[R163-05] concurrency "0%" is read only after scope and the install check', () => {
  const { repo, baseRef } = setupRepo({ withStryker: false, concurrency: '0%' });
  try {
    repo.write('scripts/update-home.mjs', "import { join } from 'node:path';\nexport const x = join('a', 'c');\n");
    repo.commit('change update-home');
    const scoped = runGate(repo, baseRef, { canned: false });
    assert.equal(scoped.status, 0, JSON.stringify(scoped.json));
    assert.deepEqual(scoped.json.files, []);
    assert.equal(scoped.json.cause, null);

    changeGlossary(repo, 2);
    const missing = runGate(repo, baseRef, { canned: false });
    assert.equal(missing.status, 1, JSON.stringify(missing.json));
    assert.equal(missing.json.cause, INSTALL_CAUSE);

    installStryker(repo);
    const installed = runGate(repo, baseRef, { canned: false });
    assert.equal(installed.status, 1, JSON.stringify(installed.json));
    assert.equal(installed.json.cause, 'invalid concurrency in stryker.config.json: "0%"');
    assert.equal(strykerStarted(repo), false, 'StrykerJS must not start');
  } finally {
    repo.cleanup();
  }
});

test('[R163-06] the SKILL.md config block sets concurrency "50%"', () => {
  const text = readFileSync(join(repoRoot, SKILL_PATH), 'utf8');
  const blocks = [...text.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map((m) => m[1]);
  const block = blocks.filter((b) => b.includes('"testRunner": "tap"'));
  assert.equal(block.length, 1, 'expected one json block holding "testRunner": "tap"');
  assert.equal(JSON.parse(block[0]).concurrency, '50%');
});
