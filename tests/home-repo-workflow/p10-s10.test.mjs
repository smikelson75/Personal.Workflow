import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const FAKE = join(here, 'fixtures', 'p10-s10', 'fake-stryker.mjs');
const GATES = [
  ['stryker-javascript', join(root, 'language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs')],
  ['stryker-typescript', join(root, 'language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs')],
];
const STRYKER_DIR = 'node_modules/@stryker-mutator/core';
const LOG = 'reports/mutation/stryker.log';

const norm = (s) => (s ?? '').replace(/\r\n/g, '\n');
const put = (dir, rel, text) => {
  const target = join(dir, rel);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, text);
};

function gitIn(dir, ...args) {
  const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${r.stderr}`);
  return r.stdout.trim();
}
function commitAll(dir, message) {
  gitIn(dir, 'add', '-A');
  gitIn(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--allow-empty', '-m', message);
  return gitIn(dir, 'rev-parse', 'HEAD');
}

// A StrykerJS mutation-testing-report-schema document where every mutant of src/total.js is killed.
function allKilled(n) {
  const mutants = [];
  for (let id = 1; id <= n; id += 1) {
    mutants.push({
      id: String(id),
      mutatorName: 'ConditionalExpression',
      status: 'Killed',
      location: { start: { line: 10 + id, column: 1 }, end: { line: 10 + id, column: 5 } },
    });
  }
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: { 'src/total.js': { language: 'javascript', source: '', mutants } },
    testFiles: { 'tests/unit/total.test.js': { tests: [{ id: '1', name: 't' }] } },
  };
}

// A temp git repo whose stryker.config.json has no `mutate` key. The base commit holds the config,
// a unit suite, and every file the scenario later changes; `changed` is committed after the base,
// so the tree is clean before the run.
function setup(changed) {
  const dir = mkdtempSync(join(tmpdir(), 'p10s10-'));
  gitIn(dir, 'init', '-b', 'main');
  gitIn(dir, 'config', 'core.autocrlf', 'false');
  put(dir, '.gitignore', 'node_modules/\nreports/\n.stryker-tmp/\n');
  put(dir, 'stryker.config.json', JSON.stringify({ thresholds: { high: 80, low: 60, break: 60 } }, null, 2));
  put(dir, 'tests/unit/total.test.js', "export const t = 'unit';\n");
  const base = commitAll(dir, 'base');
  for (const [rel, text] of Object.entries(changed)) put(dir, rel, text);
  commitAll(dir, 'change');
  put(
    dir,
    `${STRYKER_DIR}/package.json`,
    JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.mjs' } }),
  );
  mkdirSync(join(dir, STRYKER_DIR, 'bin'), { recursive: true });
  copyFileSync(FAKE, join(dir, STRYKER_DIR, 'bin', 'stryker.mjs'));
  put(dir, `${STRYKER_DIR}/bin/canned.json`, JSON.stringify({ exit: 0, report: allKilled(5) }));
  const status = () => gitIn(dir, 'status', '--porcelain');
  const started = () => existsSync(join(dir, STRYKER_DIR, 'bin', 'started.txt'));
  const gate = (script) => {
    const r = spawnSync(
      process.execPath,
      [script, '--config', 'stryker.config.json', '--unit', 'tests/unit', '--since', base],
      { cwd: dir, encoding: 'utf8' },
    );
    return { status: r.status, stdout: norm(r.stdout), stderr: norm(r.stderr) };
  };
  return { status, started, gate, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

// stdout must be exactly one JSON line.
function oneLine(stdout) {
  assert.ok(stdout.endsWith('\n'), `stdout ends with a newline: ${stdout}`);
  const lines = stdout.split('\n').filter((l) => l !== '');
  assert.equal(lines.length, 1, `stdout is exactly one line, got: ${stdout}`);
  return JSON.parse(lines[0]);
}

test('[R130-16] a config with no mutate key mutates a changed src/ file and exits 0 when every mutant is killed', () => {
  for (const [name, script] of GATES) {
    const f = setup({ 'src/total.js': 'export const total = (a, b) => a + b;\n' });
    try {
      const before = f.status();
      const res = f.gate(script);
      const out = oneLine(res.stdout);
      assert.equal(res.status, 0, `${name}: ${res.stdout}${res.stderr}`);
      assert.deepEqual(out.files, ['src/total.js'], `${name}: files`);
      assert.equal(f.started(), true, `${name}: Stryker was started`);
      assert.equal(out.counts.killed, 5, `${name}: killed`);
      assert.deepEqual(out.survivors, [], `${name}: survivors`);
      assert.equal(out.cause, null, `${name}: cause`);
      assert.equal(out.log, LOG, `${name}: log`);
      assert.equal(f.status(), before, `${name}: git status changed`);
    } finally {
      f.cleanup();
    }
  }
});

test('[R130-17] a config with no mutate key ignores changed test, __tests__, and out-of-scope files and starts no Stryker', () => {
  for (const [name, script] of GATES) {
    const f = setup({
      'src/total.test.js': "export const t = 'colocated';\n",
      'src/__tests__/total.js': "export const t = 'tests folder';\n",
      'scripts/build.js': "export const build = 'build';\n",
    });
    try {
      const before = f.status();
      const res = f.gate(script);
      const out = oneLine(res.stdout);
      assert.equal(res.status, 0, `${name}: ${res.stdout}${res.stderr}`);
      assert.deepEqual(out.files, [], `${name}: files`);
      assert.deepEqual(out.survivors, [], `${name}: survivors`);
      assert.equal(out.cause, null, `${name}: cause`);
      assert.equal(out.log, null, `${name}: log`);
      assert.equal(f.started(), false, `${name}: Stryker was not started`);
      assert.equal(f.status(), before, `${name}: git status changed`);
    } finally {
      f.cleanup();
    }
  }
});
