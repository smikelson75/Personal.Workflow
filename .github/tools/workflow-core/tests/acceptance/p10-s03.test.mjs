import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const RUNNER = join(repoRoot, '.github/skills/pull-work/scripts/mutation-run.mjs');

const GATE_SCRIPT = `import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
const file = process.env.FAKE_RESULTS;
const entries = JSON.parse(readFileSync(file, 'utf8'));
const first = entries.shift();
writeFileSync(file, JSON.stringify(entries));
if (process.env.FAKE_MARKER) appendFileSync(process.env.FAKE_MARKER, 'run\\n');
process.stdout.write(JSON.stringify(first.result) + '\\n');
process.exitCode = first.exit;
`;

const norm = (s) => (s ?? '').replace(/\r\n/g, '\n');

const SURVIVOR = {
  id: 'src/total.mjs:12:9:ConditionalExpression',
  file: 'src/total.mjs',
  line: 12,
  mutator: 'ConditionalExpression',
  status: 'survived',
};

function result(over = {}) {
  return {
    files: ['src/total.mjs'],
    unitSuites: ['test/unit/**/*.test.mjs'],
    counts: { killed: 5, timeout: 0, survived: 0 },
    survivors: [],
    cause: null,
    log: 'reports/mutation.log',
    ...over,
  };
}

function setup(entries) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-out-'));
  const base = repo.commit('base');
  repo.write(
    '.workflow/plans/demo/plan.md',
    `# demo\n\n- **Stack:** fake-stack\n- Phase base: \`${base}\`\n- Oracle: \`node --test\`\n- Next: gate P03\n\n## P03 slices\n\n| Card | Title | Status |\n| --- | --- | --- |\n| S01 | one | done |\n`,
  );
  repo.write(
    '.workflow/plans/demo/phase-03.md',
    '# P03\n\n- **Gate:**\n  - suite: `node --test test/unit`\n  - mutation: fake-mut (fake-stack)\n',
  );
  repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
  repo.write('src/total.mjs', 'export const total = 1;\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  repo.commit('fixture');
  const resultsPath = join(outside, 'results.json');
  const markerPath = join(outside, 'marker.txt');
  writeFileSync(resultsPath, JSON.stringify(entries));
  const env = { ...process.env, FAKE_RESULTS: resultsPath, FAKE_MARKER: markerPath };
  delete env.WORKFLOW_HOME;
  const git = (...args) => spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' }).stdout;
  const roundDir = resolve(repo.dir, git('rev-parse', '--git-path', 'workflow-core/mutation/demo-P03').trim());
  const run = () => {
    const res = spawnSync(process.execPath, [RUNNER, 'demo', 'P03'], { cwd: repo.dir, env, encoding: 'utf8' });
    return { status: res.status, stdout: norm(res.stdout), stderr: norm(res.stderr) };
  };
  const seedStale = () => {
    mkdirSync(roundDir, { recursive: true });
    writeFileSync(join(roundDir, 'state.json'), JSON.stringify({ addon: 'fake-mut', round: 2 }));
  };
  const cleanup = () => {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  };
  return { repo, git, roundDir, run, seedStale, markerPath, cleanup };
}

test('[R128-01] exit 2 opens fresh round state outside the working tree', () => {
  const r = result({ counts: { killed: 5, timeout: 0, survived: 1 }, survivors: [SURVIVOR] });
  const f = setup([{ exit: 2, result: r }]);
  try {
    const res = f.run();
    assert.equal(res.status, 2);
    const lines = res.stdout.split('\n').filter((l) => l !== '');
    assert.equal(lines.length, 1);
    assert.ok(lines[0].startsWith('Mutation result: '));
    assert.equal(f.git('status', '--porcelain').trim(), '');
    const state = JSON.parse(readFileSync(join(f.roundDir, 'state.json'), 'utf8'));
    assert.equal(state.addon, 'fake-mut');
    assert.equal(state.round, 0);
    assert.equal(state.retriesLeft, 2);
    assert.deepEqual(state.confirmed, []);
    assert.equal(state.critique, null);
    assert.equal(state.card, null);
    assert.deepEqual(state.changed, []);
    assert.deepEqual(state.first, r);
    assert.deepEqual(state.result, r);
  } finally {
    f.cleanup();
  }
});

test('[R128-02] exit 0 clears a stale round folder', () => {
  const f = setup([{ exit: 0, result: result() }]);
  try {
    f.seedStale();
    assert.ok(existsSync(join(f.roundDir, 'state.json')));
    const res = f.run();
    assert.equal(res.status, 0);
    assert.equal(existsSync(f.roundDir), false);
  } finally {
    f.cleanup();
  }
});

test('[R128-03] exit 1 keeps the P09 stop lines and clears a stale round folder', () => {
  const f = setup([
    { exit: 1, result: result({ files: [], counts: { killed: 0, survived: 0 }, cause: 'fake-mut core is not installed' }) },
  ]);
  try {
    f.seedStale();
    const res = f.run();
    assert.equal(res.status, 1);
    assert.equal(
      res.stdout,
      'Mutation stopped: fake-mut core is not installed\nLog: reports/mutation.log\nContinue: run /fake-mut in a fresh Conversation.\n',
    );
    assert.equal(existsSync(f.roundDir), false);
  } finally {
    f.cleanup();
  }
});
