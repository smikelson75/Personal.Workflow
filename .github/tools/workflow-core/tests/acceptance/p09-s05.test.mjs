import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const RUNNER = join(repoRoot, '.github/skills/pull-work/scripts/mutation-run.mjs');

const GATE_SCRIPT = `import { readFileSync, writeFileSync } from 'node:fs';
if (process.env.FAKE_ARGV_OUT) {
  writeFileSync(process.env.FAKE_ARGV_OUT, JSON.stringify(process.argv.slice(2)));
}
const spec = JSON.parse(readFileSync(process.env.FAKE_GATE_SPEC, 'utf8'));
if (spec.stderr) process.stderr.write(spec.stderr);
if (spec.stdout) process.stdout.write(spec.stdout);
process.exitCode = spec.exit;
`;

const norm = (s) => (s ?? '').replace(/\r\n/g, '\n');
const outLines = (s) => norm(s).split('\n').filter((l) => l !== '');

function result(over = {}) {
  return {
    files: ['src/a.mjs', 'src/b.mjs', 'src/c.mjs'],
    unitSuites: ['tests/a.test.mjs'],
    counts: { killed: 41, timeout: 1, survived: 0 },
    survivors: [],
    cause: null,
    log: 'reports/mutation.log',
    ...over,
  };
}

function setup({ gateLine = '  - mutation: fake-mut (fake-stack)', config = { addon: 'fake-mut' }, behavior }) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-out-'));
  const base = repo.commit('base');
  repo.write('.workflow/plans/demo/plan.md', `# demo\n\n- **Stack:** fake-stack\n- Phase base: \`${base}\`\n`);
  repo.write('.workflow/plans/demo/phase-03.md', `# P03\n\n- **Gate:**\n${gateLine}\n`);
  repo.write('mutation.workflow.json', JSON.stringify(config));
  repo.write('src/a.mjs', 'export const a = 1;\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  repo.commit('fixture');
  const specPath = join(outside, 'gate-spec.json');
  const argvPath = join(outside, 'argv.json');
  writeFileSync(specPath, JSON.stringify(behavior));
  const env = { ...process.env, FAKE_ARGV_OUT: argvPath, FAKE_GATE_SPEC: specPath };
  delete env.WORKFLOW_HOME;
  const run = () => {
    const res = spawnSync(process.execPath, [RUNNER, 'demo', 'P03'], { cwd: repo.dir, env, encoding: 'utf8' });
    return { status: res.status, stdout: norm(res.stdout), stderr: norm(res.stderr) };
  };
  const git = (...args) => spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' }).stdout;
  const argv = () => (existsSync(argvPath) ? JSON.parse(readFileSync(argvPath, 'utf8')) : null);
  const cleanup = () => {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  };
  return { repo, base, run, git, argv, cleanup };
}

const gateOut = (r, exit, extra = {}) => ({ stdout: `${JSON.stringify(r)}\n`, exit, ...extra });

test('[R126-06] gate script receives config args then --since <Phase base>', () => {
  const f = setup({
    config: { addon: 'fake-mut', args: ['--config', 'fake.json'] },
    behavior: gateOut(result(), 0),
  });
  try {
    f.run();
    assert.deepEqual(f.argv(), ['--config', 'fake.json', '--since', f.base]);
  } finally {
    f.cleanup();
  }
});

test('[R126-07] an args entry with shell syntax is one argument and nothing is deleted', () => {
  const f = setup({
    config: { addon: 'fake-mut', args: ['; rm -rf .'] },
    behavior: gateOut(result(), 0),
  });
  try {
    f.run();
    assert.deepEqual(f.argv(), ['; rm -rf .', '--since', f.base]);
    const tracked = f.git('ls-files').split('\n').filter(Boolean);
    assert.ok(tracked.length >= 4);
    for (const rel of tracked) assert.ok(existsSync(join(f.repo.dir, rel)), rel);
  } finally {
    f.cleanup();
  }
});

test('[R17-20] a legacy enabled line runs the resolved gate script, not the npx command', () => {
  const f = setup({
    gateLine: '  - mutation: `npx fake-mut run --since <phase-base>`',
    behavior: gateOut(result(), 0),
  });
  try {
    const res = f.run();
    assert.deepEqual(f.argv(), ['--since', f.base]);
    assert.equal(res.status, 0);
    assert.equal(outLines(res.stdout)[0], 'Mutation: fake-mut - 3 files, 41 killed, 0 survived, 0 no coverage, score 100.0%');
  } finally {
    f.cleanup();
  }
});

test('[R127-07] exit 0 prints the summary line and the log line', () => {
  const f = setup({ behavior: gateOut(result(), 0) });
  try {
    const res = f.run();
    assert.equal(res.status, 0);
    assert.equal(
      res.stdout,
      'Mutation: fake-mut - 3 files, 41 killed, 0 survived, 0 no coverage, score 100.0%\nMutation log: reports/mutation.log\n',
    );
  } finally {
    f.cleanup();
  }
});

test('[R127-08] nothing to mutate, and a score rounded to one decimal', () => {
  const empty = setup({
    behavior: gateOut(result({ files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, log: null }), 0),
  });
  try {
    const res = empty.run();
    assert.equal(res.status, 0);
    assert.equal(outLines(res.stdout)[0], 'Mutation: fake-mut - nothing to mutate');
  } finally {
    empty.cleanup();
  }
  const partial = setup({
    behavior: gateOut(result({ files: ['src/a.mjs'], counts: { killed: 2, survived: 0, noCoverage: 1 } }), 0),
  });
  try {
    const res = partial.run();
    assert.equal(res.status, 0);
    assert.match(outLines(res.stdout)[0], /score 66\.7%$/);
  } finally {
    partial.cleanup();
  }
});

test('[R127-09] exit 1 prints the stop lines and leaves the repo untouched', () => {
  const f = setup({
    behavior: gateOut(result({ files: [], counts: { killed: 0, survived: 0 }, cause: 'fake-mut core is not installed' }), 1),
  });
  try {
    const configBefore = readFileSync(join(f.repo.dir, 'mutation.workflow.json'));
    const res = f.run();
    assert.equal(res.status, 1);
    assert.equal(
      res.stdout,
      'Mutation stopped: fake-mut core is not installed\nLog: reports/mutation.log\nContinue: run /fake-mut in a fresh Conversation.\n',
    );
    assert.ok(readFileSync(join(f.repo.dir, 'mutation.workflow.json')).equals(configBefore));
    assert.equal(f.git('status', '--porcelain').trim(), '');
  } finally {
    f.cleanup();
  }
});

test('[R127-10] exit 2 prints one Mutation result line carrying the gate result', () => {
  const r = result({
    counts: { killed: 5, survived: 1 },
    survivors: [{ id: 's1', file: 'src/a.mjs', mutator: 'ArithmeticOperator', line: 3, status: 'survived' }],
  });
  const f = setup({ behavior: gateOut(r, 2) });
  try {
    const res = f.run();
    assert.equal(res.status, 2);
    const lines = outLines(res.stdout);
    assert.equal(lines.length, 1);
    assert.ok(lines[0].startsWith('Mutation result: '));
    assert.deepEqual(JSON.parse(lines[0].slice('Mutation result: '.length)), r);
  } finally {
    f.cleanup();
  }
});

test('[Q-native-logs-stay-off-the-context] gate stderr never reaches stdout', () => {
  const noise = Array.from({ length: 500 }, (_, i) => `native-log-line-${i}`).join('\n') + '\n';
  const f = setup({ behavior: gateOut(result(), 0, { stderr: noise }) });
  try {
    const res = f.run();
    assert.equal(res.status, 0);
    assert.ok(!res.stdout.includes('native-log-line'));
    assert.ok(outLines(res.stdout).length >= 1);
    assert.ok(outLines(res.stdout).length <= 2);
  } finally {
    f.cleanup();
  }
});
