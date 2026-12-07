import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..', '..');
const FAKE = join(here, 'fixtures', 'p10-s05', 'fake-stryker.mjs');
const JS_GATE = join(root, 'language-addons/node-javascript/stryker-javascript/scripts/mutation-gate.mjs');
const TS_GATE = join(root, 'language-addons/node-typescript/stryker-typescript/scripts/mutation-gate.mjs');
const RUN = join(root, '.github/skills/pull-work/scripts/mutation-run.mjs');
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

// A StrykerJS mutation-testing-report-schema document.
function report({ counts, files = ['src/total.js'], testFiles = ['tests/unit/total.test.js'], reasons = {} }) {
  const mutants = [];
  let id = 0;
  for (const [status, n] of Object.entries(counts)) {
    for (let i = 0; i < n; i += 1) {
      id += 1;
      const m = {
        id: String(id),
        mutatorName: 'ConditionalExpression',
        status,
        location: { start: { line: 10 + id, column: 1 }, end: { line: 10 + id, column: 5 } },
      };
      if (reasons[status]) m.statusReason = reasons[status];
      mutants.push(m);
    }
  }
  return {
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: Object.fromEntries(
      files.map((f) => [f, { language: 'javascript', source: '', mutants: f === files[0] ? mutants : [] }]),
    ),
    testFiles: Object.fromEntries(testFiles.map((t) => [t, { tests: [{ id: '1', name: 't' }] }])),
  };
}

// A temp git repo with one committed base, then changed files committed after it, so the tree is
// clean before the run. `stryker: false` leaves node_modules out.
function setup({ canned, stryker = true, changed = { 'src/total.js': 'export const total = (a, b) => a + b;\n' } }) {
  const dir = mkdtempSync(join(tmpdir(), 'p10s05-'));
  gitIn(dir, 'init', '-b', 'main');
  gitIn(dir, 'config', 'core.autocrlf', 'false');
  put(dir, '.gitignore', 'node_modules/\nreports/\n.stryker-tmp/\n');
  put(
    dir,
    'stryker.config.json',
    JSON.stringify({ mutate: ['src/**/*.js'], thresholds: { high: 80, low: 60, break: 60 } }, null, 2),
  );
  put(dir, 'tests/unit/total.test.js', "export const t = 'unit';\n");
  const base = commitAll(dir, 'base');
  for (const [rel, text] of Object.entries(changed)) put(dir, rel, text);
  commitAll(dir, 'change');
  if (stryker) {
    put(
      dir,
      `${STRYKER_DIR}/package.json`,
      JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.mjs' } }),
    );
    mkdirSync(join(dir, STRYKER_DIR, 'bin'), { recursive: true });
    copyFileSync(FAKE, join(dir, STRYKER_DIR, 'bin', 'stryker.mjs'));
    put(dir, `${STRYKER_DIR}/bin/canned.json`, JSON.stringify(canned));
  }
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
  return { dir, base, status, started, gate, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

// stdout must be exactly one JSON line.
function oneLine(stdout) {
  assert.ok(stdout.endsWith('\n'), `stdout ends with a newline: ${stdout}`);
  const lines = stdout.split('\n').filter((l) => l !== '');
  assert.equal(lines.length, 1, `stdout is exactly one line, got: ${stdout}`);
  return JSON.parse(lines[0]);
}

test('[R130-01] a survivor below the break threshold exits 2 with the survivor listed', () => {
  const f = setup({ canned: { exit: 1, report: report({ counts: { Killed: 40, Survived: 1 } }) } });
  try {
    const before = f.status();
    const res = f.gate(JS_GATE);
    const out = oneLine(res.stdout);
    assert.equal(res.status, 2, res.stdout);
    assert.deepEqual(out.files, ['src/total.js']);
    assert.deepEqual(out.unitSuites, ['tests/unit/**']);
    assert.equal(out.counts.killed, 40);
    assert.equal(out.counts.survived, 1);
    assert.equal(out.survivors.length, 1);
    const [s] = out.survivors;
    assert.equal(s.id, 'src/total.js#41');
    assert.equal(s.file, 'src/total.js');
    assert.equal(s.line, 51);
    assert.equal(s.mutator, 'ConditionalExpression');
    assert.equal(s.status, 'survived');
    assert.equal(out.cause, null);
    assert.equal(out.log, LOG);
    assert.equal(f.status(), before);
  } finally {
    f.cleanup();
  }
});

test('[R130-02] 12 timeouts out of 100 attempted mutants exit 1 naming the 10% limit', () => {
  const f = setup({ canned: { exit: 0, report: report({ counts: { Killed: 88, Timeout: 12 } }) } });
  try {
    const before = f.status();
    const res = f.gate(JS_GATE);
    const out = oneLine(res.stdout);
    assert.equal(res.status, 1, res.stdout);
    assert.equal(out.cause, 'timeouts 12% of attempted mutants exceed the 10% limit');
    assert.equal(out.counts.timeout, 12);
    assert.equal(out.log, LOG);
    assert.equal(f.status(), before);
  } finally {
    f.cleanup();
  }
});

test('[R130-03] 8 compile errors out of 100 attempted mutants and no survivor exit 0', () => {
  const f = setup({
    canned: {
      exit: 0,
      report: report({
        counts: { Killed: 92, CompileError: 8 },
        reasons: { CompileError: 'SyntaxError: unexpected token' },
      }),
    },
  });
  try {
    const before = f.status();
    const res = f.gate(JS_GATE);
    const out = oneLine(res.stdout);
    assert.equal(res.status, 0, res.stdout);
    assert.equal(out.cause, null);
    assert.deepEqual(out.survivors, []);
    assert.deepEqual(out.files, ['src/total.js']);
    assert.equal(out.counts.killed, 92);
    assert.equal(out.log, LOG);
    assert.equal(f.status(), before);
  } finally {
    f.cleanup();
  }
});

test('[R130-04] a test file outside the unit folder exits 1 naming it', () => {
  const f = setup({
    canned: {
      exit: 0,
      report: report({
        counts: { Killed: 10 },
        testFiles: ['tests/unit/total.test.js', 'tests/acceptance/a.test.js'],
      }),
    },
  });
  try {
    const before = f.status();
    const res = f.gate(JS_GATE);
    const out = oneLine(res.stdout);
    assert.equal(res.status, 1, res.stdout);
    assert.equal(out.cause, 'non-unit tests ran against mutants: tests/acceptance/a.test.js');
    assert.equal(out.log, LOG);
    assert.equal(f.status(), before);
  } finally {
    f.cleanup();
  }
});

test('[R130-05] a missing @stryker-mutator/core exits 1 with the install cause and an unchanged tree', () => {
  const f = setup({ stryker: false });
  try {
    const before = f.status();
    const res = f.gate(JS_GATE);
    const out = oneLine(res.stdout);
    assert.equal(res.status, 1, res.stdout);
    assert.equal(out.cause, '@stryker-mutator/core is not installed - run npm install');
    assert.equal(out.log, null);
    assert.deepEqual(out.files, ['src/total.js']);
    assert.equal(f.status(), before);
  } finally {
    f.cleanup();
  }
});

test('[R130-06] no changed file in the mutate globs exits 0 with no files and starts no Stryker', () => {
  const f = setup({
    canned: { exit: 0, report: report({ counts: { Killed: 5 } }) },
    changed: { 'docs/notes.md': 'notes\n' },
  });
  try {
    const before = f.status();
    const res = f.gate(JS_GATE);
    const out = oneLine(res.stdout);
    assert.equal(res.status, 0, res.stdout);
    assert.deepEqual(out.files, []);
    assert.deepEqual(out.survivors, []);
    assert.equal(out.cause, null);
    assert.equal(out.log, null);
    assert.equal(f.started(), false, 'Stryker was not started');
    assert.equal(f.status(), before);
  } finally {
    f.cleanup();
  }
});

test('[R130-07] a RuntimeError mutant exits 1 naming the runtime error', () => {
  const f = setup({
    canned: { exit: 1, report: report({ counts: { Killed: 40, Survived: 2, RuntimeError: 1 } }) },
  });
  try {
    const before = f.status();
    const res = f.gate(TS_GATE);
    const out = oneLine(res.stdout);
    assert.equal(res.status, 1, res.stdout);
    assert.equal(out.cause, '1 runtime-error mutants remain');
    assert.equal(out.log, LOG);
    assert.equal(f.status(), before);
  } finally {
    f.cleanup();
  }
});

test('[R130-08] mutation-run runs the copied stryker-typescript gate and prints no contract breach', () => {
  const f = setup({ canned: { exit: 0, report: report({ counts: { Killed: 10 } }) } });
  try {
    // Copy layout: the add-on's gate script from the source, with the stack line the resolver needs.
    const skill = '.github/skills/stryker-typescript';
    mkdirSync(join(f.dir, skill, 'scripts'), { recursive: true });
    copyFileSync(TS_GATE, join(f.dir, skill, 'scripts', 'mutation-gate.mjs'));
    put(f.dir, `${skill}/SKILL.md`, '# stryker-typescript\n\n- **Mutation stack:** node-typescript\n');
    cpSync(join(root, '.github/skills/pull-work'), join(f.dir, '.github/skills/pull-work'), { recursive: true });
    put(
      f.dir,
      'mutation.workflow.json',
      JSON.stringify({ addon: 'stryker-typescript', args: ['--config', 'stryker.config.json', '--unit', 'tests/unit'] }),
    );
    put(
      f.dir,
      '.workflow/plans/demo/plan.md',
      `# demo\n\n- **Stack:** node-typescript\n- Phase base: \`${f.base}\`\n- Next: gate P01\n`,
    );
    put(
      f.dir,
      '.workflow/plans/demo/phase-01.md',
      '# P01\n\n- **Gate:**\n  - suite: `node --test tests/unit`\n  - mutation: stryker-typescript (node-typescript)\n\n## S01 - Card\n\n- **Kind:** build\n',
    );
    commitAll(f.dir, 'workflow files');
    const before = f.status();
    const env = { ...process.env };
    delete env.WORKFLOW_HOME;
    const res = spawnSync(process.execPath, [RUN, 'demo', 'P01'], { cwd: f.dir, env, encoding: 'utf8' });
    const stdout = norm(res.stdout);
    assert.equal(res.status, 0, stdout + norm(res.stderr));
    assert.ok(!stdout.includes('Mutation stopped'), stdout);
    assert.ok(!stdout.includes('broke the Mutation Contract'), stdout);
    assert.ok(stdout.startsWith('Mutation: stryker-typescript - 1 files, 10 killed, 0 survived'), stdout);
    assert.equal(f.started(), true, 'the copied gate started the stubbed Stryker');
    assert.equal(f.status(), before);
  } finally {
    f.cleanup();
  }
});
