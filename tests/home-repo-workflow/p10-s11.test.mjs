import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const FAKE = join(here, 'fixtures', 'p10-s11', 'fake-stryker.mjs');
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

// A StrykerJS mutation-testing-report-schema document where every mutant of `files` is killed.
function allKilled(files) {
  const report = {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: {},
    testFiles: { 'tests/unit/total.test.js': { tests: [{ id: '1', name: 't' }] } },
  };
  for (const file of files) {
    const mutants = [];
    for (let id = 1; id <= 3; id += 1) {
      mutants.push({
        id: String(id),
        mutatorName: 'ConditionalExpression',
        status: 'Killed',
        location: { start: { line: id, column: 1 }, end: { line: id, column: 5 } },
      });
    }
    report.files[file] = { language: 'javascript', source: '', mutants };
  }
  return report;
}

// A temp git repo with `config` as stryker.config.json and a unit suite in the base commit;
// `changed` is committed after the base, so the tree is clean before the run. The installed
// Stryker splits --mutate on every comma and reports a canned run that kills every mutant of `killed`.
function setup(config, changed, killed) {
  const dir = mkdtempSync(join(tmpdir(), 'p10s11-'));
  gitIn(dir, 'init', '-b', 'main');
  gitIn(dir, 'config', 'core.autocrlf', 'false');
  put(dir, '.gitignore', 'node_modules/\nreports/\n.stryker-tmp/\n');
  put(dir, 'stryker.config.json', JSON.stringify(config, null, 2));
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
  put(dir, `${STRYKER_DIR}/bin/canned.json`, JSON.stringify({ exit: 0, report: allKilled(killed) }));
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

const BREAK = { thresholds: { high: 80, low: 60, break: 60 } };

function expectComplete(config, changed, files) {
  for (const [name, script] of GATES) {
    const f = setup(config, changed, files);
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

test('[R130-18] a config with no mutate key is not stopped by comma-containing default exclusions', () => {
  expectComplete(BREAK, { 'src/total.js': 'export const total = (a, b) => a + b;\n' }, ['src/total.js']);
});

test('[R130-19] a mutate exclusion with a brace list neither stops the run nor lets the excluded file in', () => {
  expectComplete(
    { ...BREAK, mutate: ['src/**/*.js', '!src/**/*.{gen,stub}.js'] },
    {
      'src/total.js': 'export const total = (a, b) => a + b;\n',
      'src/total.gen.js': "export const generated = 'gen';\n",
    },
    ['src/total.js'],
  );
});

test('[R130-20] a config with no mutate key mutates changed .mts and .cts files under src/ and lib/', () => {
  expectComplete(
    BREAK,
    {
      'src/a.mts': 'export const a = (x: number) => x + 1;\n',
      'lib/b.cts': 'export const b = (x: number) => x - 1;\n',
    },
    ['lib/b.cts', 'src/a.mts'],
  );
});
