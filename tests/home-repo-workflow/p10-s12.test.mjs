import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const FAKE = join(here, 'fixtures', 'p10-s12', 'fake-stryker.mjs');
const GATES = [
  ['stryker-javascript', join(root, 'language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs')],
  ['stryker-typescript', join(root, 'language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs')],
];
const STRYKER_DIR = 'node_modules/@stryker-mutator/core';
const LOG = 'reports/mutation/stryker.log';
const CONFIG = { mutate: ['src/**/*.js'], thresholds: { high: 80, low: 60, break: 60 } };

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

// A temp git repo with CONFIG as stryker.config.json and a unit suite in the base commit;
// `changed` is committed after the base, so the tree is clean before the run. The installed
// Stryker splits --mutate on every comma, resolves each entry as a glob, warns for each entry
// that matches no file, and kills three mutants in every file an entry matched.
function setup(changed) {
  const dir = mkdtempSync(join(tmpdir(), 'p10s12-'));
  gitIn(dir, 'init', '-b', 'main');
  gitIn(dir, 'config', 'core.autocrlf', 'false');
  put(dir, '.gitignore', 'node_modules/\nreports/\n.stryker-tmp/\n');
  put(dir, 'stryker.config.json', JSON.stringify(CONFIG, null, 2));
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

function expectComplete(changed, files) {
  for (const [name, script] of GATES) {
    const f = setup(changed);
    try {
      const before = f.status();
      const res = f.gate(script);
      const out = oneLine(res.stdout);
      assert.equal(out.cause, null, `${name}: cause`);
      assert.equal(res.status, 0, `${name}: ${res.stdout}${res.stderr}`);
      assert.deepEqual(out.files, files, `${name}: files`);
      assert.equal(f.started(), true, `${name}: Stryker was started`);
      assert.equal(out.counts.killed, 3 * files.length, `${name}: killed`);
      assert.deepEqual(out.survivors, [], `${name}: survivors`);
      assert.equal(out.log, LOG, `${name}: log`);
      assert.equal(f.status(), before, `${name}: git status changed`);
    } finally {
      f.cleanup();
    }
  }
}

test('[R130-21] changed files whose names hold glob characters are mutated', () => {
  expectComplete(
    {
      'src/routes/[slug].js': 'export const slug = (s) => s.trim();\n',
      'src/[...rest].js': 'export const rest = (a, b) => a + b;\n',
    },
    ['src/[...rest].js', 'src/routes/[slug].js'],
  );
});

test('[R130-22] a changed file whose name holds a comma is mutated', () => {
  expectComplete({ 'src/a,b.js': 'export const ab = (a, b) => a - b;\n' }, ['src/a,b.js']);
});
