import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const RUN = join(repoRoot, '.github/skills/pull-work/scripts/mutation-run.mjs');
const FIX = join(repoRoot, '.github/skills/pull-work/scripts/mutation-fix.mjs');

const GATE_SCRIPT = `import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
const queue = JSON.parse(readFileSync(process.env.FAKE_RESULTS, 'utf8'));
const entry = queue.shift();
writeFileSync(process.env.FAKE_RESULTS, JSON.stringify(queue));
appendFileSync(process.env.FAKE_MARKER, 'run\\n');
process.stdout.write(JSON.stringify(entry.result) + '\\n');
process.exitCode = entry.exit;
`;

const norm = (s) => (s ?? '').replace(/\r\n/g, '\n');
const outLines = (s) => norm(s).split('\n').filter((l) => l !== '');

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
    counts: { killed: 5, survived: 1 },
    survivors: [SURVIVOR],
    cause: null,
    log: 'reports/mutation.log',
    ...over,
  };
}

const PHASE = `# P03

- **Gate:**
  - suite: \`node --test test/unit\`
  - mutation: fake-mut (fake-stack)

## S06 - Earlier card

- **Kind:** build
- **Goal:** earlier.

## S07 - Last card

- **Kind:** build
- **Goal:** last.
`;

function setup({ queue }) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-out-'));
  const base = repo.commit('base');
  repo.write(
    '.workflow/plans/demo/plan.md',
    [
      '# demo',
      '',
      '- **Stack:** fake-stack',
      `- Phase base: \`${base}\``,
      '- Oracle: tests/oracle',
      '- Next: gate P03',
      '',
      '## P03 slices',
      '',
      '| # | Slice | Status |',
      '|---|-------|--------|',
      '| S06 | Earlier card | completed |',
      '| S07 | Last card | completed |',
      '',
    ].join('\n'),
  );
  repo.write('.workflow/plans/demo/phase-03.md', PHASE);
  repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  repo.write('src/total.mjs', 'export const total = (a, b) => (a > 0 ? a + b : b);\n');
  repo.write('test/unit/a.test.mjs', "export const a = 'original';\n");
  repo.commit('fixture');
  const resultsPath = join(outside, 'results.json');
  const markerPath = join(outside, 'marker.txt');
  writeFileSync(resultsPath, JSON.stringify(queue));
  const env = { ...process.env, FAKE_RESULTS: resultsPath, FAKE_MARKER: markerPath };
  delete env.WORKFLOW_HOME;
  const node = (script, args) => {
    const res = spawnSync(process.execPath, [script, ...args], { cwd: repo.dir, env, encoding: 'utf8' });
    return { status: res.status, stdout: norm(res.stdout), stderr: norm(res.stderr) };
  };
  const git = (...args) => spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' }).stdout;
  const roundDir = () => resolve(repo.dir, git('rev-parse', '--git-path', 'workflow-core/mutation/demo-P03').trim());
  const readState = () => JSON.parse(readFileSync(join(roundDir(), 'state.json'), 'utf8'));
  const phaseText = () => norm(readFileSync(join(repo.dir, '.workflow/plans/demo/phase-03.md'), 'utf8'));
  const planText = () => norm(readFileSync(join(repo.dir, '.workflow/plans/demo/plan.md'), 'utf8'));
  const cleanup = () => {
    repo.cleanup();
    rmSync(outside, { recursive: true, force: true });
  };
  return {
    repo,
    run: () => node(RUN, ['demo', 'P03']),
    fix: (...args) => node(FIX, args),
    git,
    roundDir,
    readState,
    phaseText,
    planText,
    cleanup,
  };
}

const exit2 = (r) => [{ exit: 2, result: r }];

test('[R128-04] card writes the next fix Card, its plan row, and advances the state', () => {
  const f = setup({ queue: exit2(result()) });
  try {
    assert.equal(f.run().status, 2);
    const planBefore = f.planText();
    const res = f.fix('card', 'demo', 'P03');
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, 'Fix card: S08\nRound: 1 of 3\n');

    const phase = f.phaseText();
    assert.ok(phase.startsWith(PHASE), 'earlier phase content is unchanged');
    const added = phase.slice(PHASE.length);
    const headings = phase.split('\n').filter((l) => l.startsWith('## '));
    assert.equal(headings.at(-1), '## S08 - Kill P03 mutation survivors, round 1');
    const card = added.split('\n').map((l) => l.trimEnd());
    assert.ok(card.includes('## S08 - Kill P03 mutation survivors, round 1'));
    assert.ok(card.includes('- **Kind:** fix'));
    assert.ok(
      card.some((l) => l.trim() === '- `src/total.mjs:12:9:ConditionalExpression` - src/total.mjs:12 ConditionalExpression (survived)'),
    );
    assert.ok(card.includes('- **Files:** edit `test/unit/**/*.test.mjs`'));
    assert.ok(card.includes('- **Done when:** `node --test test/unit` exits 0'));
    assert.ok(card.some((l) => l.startsWith('- **Tier:** senior')));

    const plan = f.planText();
    assert.ok(plan.split('\n').includes('| S08 | Kill P03 mutation survivors, round 1 | in progress |'));
    assert.equal(
      plan.split('\n').find((l) => l.startsWith('- Next:')),
      planBefore.split('\n').find((l) => l.startsWith('- Next:')),
    );
    assert.equal(plan.split('\n').find((l) => l.startsWith('- Next:')), '- Next: gate P03');

    const state = f.readState();
    assert.equal(state.round, 1);
    assert.equal(state.card, 'S08');
  } finally {
    f.cleanup();
  }
});

test('[R128-05] confirmed equivalents leave the targets and the critique is copied to the card', () => {
  const r = result({
    counts: { killed: 5, survived: 2 },
    survivors: [
      { id: 's1', file: 'src/total.mjs', line: 3, mutator: 'ArithmeticOperator', status: 'survived' },
      { id: 's2', file: 'src/total.mjs', line: 7, mutator: 'BooleanLiteral', status: 'survived' },
    ],
  });
  const f = setup({ queue: [] });
  try {
    const dir = f.roundDir();
    mkdirSync(join(dir, 'snapshot'), { recursive: true });
    writeFileSync(
      join(dir, 'state.json'),
      JSON.stringify(
        {
          addon: 'fake-mut',
          round: 0,
          retriesLeft: 2,
          first: r,
          result: r,
          confirmed: [{ id: 's2', reason: 'dead branch' }],
          critique: 'asserts a timestamp',
          card: null,
          changed: [],
        },
        null,
        2,
      ),
    );
    const res = f.fix('card', 'demo', 'P03');
    assert.equal(res.status, 0, res.stderr);
    const card = f.phaseText().slice(PHASE.length).split('\n').map((l) => l.trimEnd());
    assert.ok(card.some((l) => l.trim() === '- `s1` - src/total.mjs:3 ArithmeticOperator (survived)'));
    assert.ok(!card.some((l) => l.includes('s2')), 'confirmed s2 is not a target');
    assert.ok(card.includes('- **Critique:** asserts a timestamp'));
  } finally {
    f.cleanup();
  }
});

test('[R128-06] an earlier round edit is listed in changed and snapshotted byte for byte', () => {
  const f = setup({ queue: exit2(result()) });
  try {
    assert.equal(f.run().status, 2);
    const bytes = Buffer.from([0x65, 0x64, 0x69, 0x74, 0x0d, 0x0a, 0x00, 0xff, 0x0a]);
    writeFileSync(join(f.repo.dir, 'test/unit/a.test.mjs'), bytes);
    const res = f.fix('card', 'demo', 'P03');
    assert.equal(res.status, 0, res.stderr);
    const state = f.readState();
    assert.deepEqual(state.changed, ['test/unit/a.test.mjs']);
    const snap = join(f.roundDir(), 'snapshot', 'test/unit/a.test.mjs');
    assert.ok(existsSync(snap));
    assert.ok(readFileSync(snap).equals(bytes));
  } finally {
    f.cleanup();
  }
});

test('[R128-07] usage and no-open-round errors exit 2 on stderr', () => {
  const f = setup({ queue: [] });
  try {
    const phaseBefore = f.phaseText();
    const none = f.fix();
    assert.equal(none.status, 2);
    assert.equal(
      none.stderr.trim(),
      'usage: node mutation-fix.mjs <card|fail|rerun|verdict|decide> <slug> <PNN> [...]',
    );
    const noRound = f.fix('card', 'demo', 'P03');
    assert.equal(noRound.status, 2);
    assert.equal(noRound.stderr.trim(), 'no open mutation round for demo P03');
    assert.equal(f.phaseText(), phaseBefore);
  } finally {
    f.cleanup();
  }
});

test('[Q-clean-mutation-pass] a first-run exit 0 leaves nothing for the fix rounds', () => {
  const f = setup({ queue: [{ exit: 0, result: result({ counts: { killed: 6, survived: 0 }, survivors: [] }) }] });
  try {
    const phaseBefore = f.phaseText();
    const run = f.run();
    assert.equal(run.status, 0);
    const lines = outLines(run.stdout);
    assert.ok(lines.length >= 1 && lines.length <= 2);
    for (const l of lines) assert.ok(l.startsWith('Mutation'), l);
    const res = f.fix('card', 'demo', 'P03');
    assert.equal(res.status, 2);
    assert.equal(f.phaseText(), phaseBefore);
    assert.ok(!existsSync(join(f.roundDir(), 'review.md')));
  } finally {
    f.cleanup();
  }
});
