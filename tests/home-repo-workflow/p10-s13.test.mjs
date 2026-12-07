import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const FAKE_STRYKER = join(here, 'fixtures', 'p10-s13', 'fake-stryker.mjs');
const FAKE_DOTNET = join(here, 'fixtures', 'p10-s13', 'fake-dotnet.mjs');
const JS_GATES = [
  ['stryker-javascript', join(root, 'language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs')],
  ['stryker-typescript', join(root, 'language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs')],
];
const DOTNET_GATE = join(root, 'language-addons/csharp/stryker-dotnet/scripts/mutation-gate.mjs');
const STRYKER_DIR = 'node_modules/@stryker-mutator/core';
const UNIT_CS = 'tests/CalcRepl.UnitTests';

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
  gitIn(dir, '-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', message);
  return gitIn(dir, 'rev-parse', 'HEAD');
}

// A temp git repo whose own config sets `diff.renames` to `copies`. `base` is committed first;
// then `original` is modified and `copy` is added with `original`'s base content, so git reports
// `copy` as a copy of `original`. The tree is clean before the run.
function copiedRepo(prefix, baseFiles, original, copy) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  gitIn(dir, 'init', '-q', '-b', 'main');
  gitIn(dir, 'config', 'core.autocrlf', 'false');
  gitIn(dir, 'config', 'diff.renames', 'copies');
  for (const [rel, text] of Object.entries(baseFiles)) put(dir, rel, text);
  const base = commitAll(dir, 'base');
  put(dir, copy, baseFiles[original]);
  put(dir, original, `${baseFiles[original]}// changed\n`);
  commitAll(dir, 'change');
  // The fixture holds the one fault: git itself reports the new file as a copy.
  const status = gitIn(dir, 'diff', '--name-status', base, '--');
  assert.match(status, new RegExp(`^C\\d+\\s+${original}\\s+${copy}$`, 'm'), `git reports a copy: ${status}`);
  return { dir, base };
}

// stdout must be exactly one JSON line.
function oneLine(stdout) {
  const lines = stdout.split('\n').filter((l) => l !== '');
  assert.equal(lines.length, 1, `stdout is exactly one line, got: ${stdout}`);
  return JSON.parse(lines[0]);
}

const JS_BASE = {
  '.gitignore': 'node_modules/\nreports/\n.stryker-tmp/\n',
  'stryker.config.json': JSON.stringify({ mutate: ['src/**/*.js'], thresholds: { high: 80, low: 60, break: 60 } }, null, 2),
  'tests/unit/total.test.js': "export const t = 'unit';\n",
  'src/a.js': 'export const add = (a, b) => a + b;\nexport const sub = (a, b) => a - b;\nexport const mul = (a, b) => a * b;\n',
};

test('[R130-23] a new file git reports as a copy is mutated by both StrykerJS gate scripts', () => {
  for (const [name, script] of JS_GATES) {
    const { dir, base } = copiedRepo('p10s13-js-', JS_BASE, 'src/a.js', 'src/b.js');
    try {
      put(
        dir,
        `${STRYKER_DIR}/package.json`,
        JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.mjs' } }),
      );
      mkdirSync(join(dir, STRYKER_DIR, 'bin'), { recursive: true });
      copyFileSync(FAKE_STRYKER, join(dir, STRYKER_DIR, 'bin', 'stryker.mjs'));
      const before = gitIn(dir, 'status', '--porcelain');
      const r = spawnSync(process.execPath, [script, '--config', 'stryker.config.json', '--unit', 'tests/unit', '--since', base], {
        cwd: dir,
        encoding: 'utf8',
      });
      const out = oneLine(norm(r.stdout));
      assert.equal(r.status, 0, `${name}: ${r.stdout}${r.stderr}`);
      assert.equal(out.cause, null, `${name}: cause`);
      assert.deepEqual(out.files, ['src/a.js', 'src/b.js'], `${name}: files`);
      assert.equal(gitIn(dir, 'status', '--porcelain'), before, `${name}: git status changed`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

const CS_BASE = {
  '.gitignore': 'reports/\nbin/\nobj/\n',
  'stryker-config.json': JSON.stringify({ 'stryker-config': { mutate: ['src/**/*.cs'], thresholds: { break: 0 } } }),
  [`${UNIT_CS}/CalcTests.cs`]: 'class CalcTests { }\n',
  'src/Calc.cs': 'class Calc\n{\n    public int Add(int a, int b) => a + b;\n    public int Sub(int a, int b) => a - b;\n}\n',
};

function killedReport(files) {
  const mutants = [1, 2].map((id) => ({
    id: String(id),
    mutatorName: 'Arithmetic',
    status: 'Killed',
    location: { start: { line: 3 + id, column: 1 }, end: { line: 3 + id, column: 9 } },
  }));
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: Object.fromEntries(files.map((f) => [f, { language: 'cs', source: '', mutants }])),
    testFiles: { [`${UNIT_CS}/CalcTests.cs`]: { source: '', tests: [{ id: '1', name: 't' }] } },
  };
}

test('[R130-24] a new C# file git reports as a copy is mutated by the Stryker.NET gate script', () => {
  const { dir, base } = copiedRepo('p10s13-cs-', CS_BASE, 'src/Calc.cs', 'src/CalcCopy.cs');
  const side = mkdtempSync(join(tmpdir(), 'p10s13-cs-side-'));
  try {
    writeFileSync(join(side, 'report.json'), JSON.stringify(killedReport(['src/Calc.cs', 'src/CalcCopy.cs'])));
    const env = {
      ...process.env,
      STRYKER_DOTNET_SHIM: FAKE_DOTNET,
      SHIM_CALLS: join(side, 'calls.txt'),
      SHIM_REPORT: join(side, 'report.json'),
    };
    const before = gitIn(dir, 'status', '--porcelain');
    const r = spawnSync(process.execPath, [DOTNET_GATE, '--config', 'stryker-config.json', '--unit', UNIT_CS, '--since', base], {
      cwd: dir,
      env,
      encoding: 'utf8',
    });
    const out = oneLine(norm(r.stdout));
    assert.equal(r.status, 0, `${r.stdout}${r.stderr}`);
    assert.equal(out.cause, null, 'cause');
    assert.deepEqual(out.files, ['src/Calc.cs', 'src/CalcCopy.cs'], 'files');
    assert.equal(gitIn(dir, 'status', '--porcelain'), before, 'git status changed');
    assert.ok(existsSync(join(side, 'calls.txt')), 'the dotnet shim was called');
  } finally {
    rmSync(dir, { recursive: true, force: true });
    rmSync(side, { recursive: true, force: true });
  }
});
