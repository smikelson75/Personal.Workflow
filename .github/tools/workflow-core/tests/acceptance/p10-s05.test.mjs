import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPTS = join(repoRoot, '.github/skills/pull-work/scripts');
const RUNNER = join(SCRIPTS, 'mutation-run.mjs');
const FIXER = join(SCRIPTS, 'mutation-fix.mjs');

const GATE_SCRIPT = `import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
appendFileSync(process.env.FAKE_MARKER, 'ran\\n');
const list = JSON.parse(readFileSync(process.env.FAKE_RESULTS, 'utf8'));
const first = list.shift();
writeFileSync(process.env.FAKE_RESULTS, JSON.stringify(list));
console.log(JSON.stringify(first.result));
process.exit(first.exit);
`;

const norm = (s) => (s ?? '').replace(/\r\n/g, '\n');
const outLines = (s) => norm(s).split('\n').filter((l) => l !== '');

const SURVIVOR = {
  id: 's1',
  file: 'src/total.mjs',
  line: 12,
  mutator: 'ConditionalExpression',
  status: 'survived',
};

const GATE_RESULT = {
  files: ['src/total.mjs'],
  unitSuites: ['test/unit/**/*.test.mjs'],
  counts: { killed: 5, survived: 1 },
  survivors: [SURVIVOR],
  cause: null,
  log: 'reports/mutation.log',
};

function setup({ lastCard = 'S07' } = {}) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-out-'));
  repo.write('README.md', 'demo\n');
  repo.write('src/total.mjs', 'export const total = (a, b) => a + b;\n');
  repo.write('test/unit/a.test.mjs', "// original a\nexport const a = 'original';\n");
  const base = repo.commit('chore: base');
  repo.write(
    '.workflow/plans/demo/plan.md',
    `# Plan - demo\n\n## Current state\n\n- Phase base: \`${base}\`\n- Oracle: \`tests/acceptance\`\n- Next: gate P03\n\n## P03 slices\n\n| # | Slice | Status |\n|---|-------|--------|\n| ${lastCard} | earlier card | completed |\n`,
  );
  repo.write(
    '.workflow/plans/demo/phase-03.md',
    `# P03 - third\n\n- **Outcome:** something\n- **Gate:**\n  - suite: \`node --test test/unit\`\n  - mutation: fake-mut (fake-stack)\n\n## ${lastCard} - earlier card\n\n- **Kind:** build\n- **Goal:** earlier.\n`,
  );
  repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  repo.commit('chore: fixture');
  const results = join(outside, 'results.json');
  writeFileSync(results, JSON.stringify([{ exit: 2, result: GATE_RESULT }]));
  const env = { ...process.env, FAKE_RESULTS: results, FAKE_MARKER: join(outside, 'marker.txt') };
  delete env.WORKFLOW_HOME;
  const spawn = (script, args) => {
    const res = spawnSync(process.execPath, [script, ...args], { cwd: repo.dir, env, encoding: 'utf8' });
    return { status: res.status, stdout: norm(res.stdout), stderr: norm(res.stderr) };
  };
  const git = (...args) => norm(spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' }).stdout);
  const abs = (rel) => join(repo.dir, rel);
  const read = (rel) => readFileSync(abs(rel), 'utf8');
  const roundDir = () => resolve(repo.dir, git('rev-parse', '--git-path', 'workflow-core/mutation/demo-P03').trim());
  return {
    repo,
    abs,
    read,
    git,
    roundDir,
    run: () => spawn(RUNNER, ['demo', 'P03']),
    card: () => spawn(FIXER, ['card', 'demo', 'P03']),
    fail: (...cause) => spawn(FIXER, ['fail', 'demo', 'P03', ...cause]),
    phase: () => read('.workflow/plans/demo/phase-03.md'),
    plan: () => read('.workflow/plans/demo/plan.md'),
    head: (rel) => git('show', `HEAD:${rel}`),
    state: () => JSON.parse(readFileSync(join(roundDir(), 'state.json'), 'utf8')),
    cleanup() {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
}

test('[R128-08] a failed round with a retry left reverts only this round and keeps earlier rounds', () => {
  const f = setup();
  try {
    assert.equal(f.run().status, 2);
    // an earlier round's uncommitted edit, snapshotted by the card step
    f.repo.write('test/unit/a.test.mjs', "// earlier round\nexport const a = 'earlier';\n");
    const card = f.card();
    assert.equal(card.status, 0);
    assert.equal(card.stdout, 'Fix card: S08\nRound: 1 of 3\n');
    const snapshot = readFileSync(join(f.roundDir(), 'snapshot', 'test/unit/a.test.mjs'), 'utf8');
    assert.equal(snapshot, "// earlier round\nexport const a = 'earlier';\n");

    f.repo.write('src/total.mjs', 'export const total = () => 0;\n');
    f.repo.write('test/unit/a.test.mjs', "// this round\nexport const a = 'this round';\n");
    f.repo.write('test/unit/b.test.mjs', "export const b = 'new';\n");

    const res = f.fail('changed', 'src/total.mjs', 'outside', 'unitSuites');
    assert.equal(res.status, 4);
    assert.equal(res.stdout, 'Round failed: changed src/total.mjs outside unitSuites\nRetries left: 1\n');
    assert.equal(f.read('src/total.mjs'), f.head('src/total.mjs'));
    assert.equal(existsSync(f.abs('test/unit/b.test.mjs')), false);
    assert.equal(f.read('test/unit/a.test.mjs'), snapshot);

    const phase = f.phase();
    assert.ok(f.plan().split('\n').some((l) => /^\|\s*S08\s*\|.*\|\s*completed\s*\|\s*$/.test(l)), 'S08 row completed');
    const s08 = phase.slice(phase.indexOf('## S08'));
    assert.ok(
      s08.split('\n').some((l) => l.trim() === '- **Outcome:** round failed - changed src/total.mjs outside unitSuites'),
      'S08 outcome line',
    );
    const state = f.state();
    assert.equal(state.retriesLeft, 1);
    assert.equal(state.critique, 'changed src/total.mjs outside unitSuites');
  } finally {
    f.cleanup();
  }
});

test('[R128-09] exhaustion reverts every round, blocks the card, and hands off to the planner', () => {
  const f = setup({ lastCard: 'S09' });
  try {
    assert.equal(f.run().status, 2);
    const card = f.card();
    assert.equal(card.status, 0);
    assert.equal(card.stdout, 'Fix card: S10\nRound: 1 of 3\n');

    const stateFile = join(f.roundDir(), 'state.json');
    const state = JSON.parse(readFileSync(stateFile, 'utf8'));
    state.retriesLeft = 0;
    state.round = 3;
    writeFileSync(stateFile, JSON.stringify(state, null, 2));

    f.repo.write('test/unit/a.test.mjs', "// uncommitted\nexport const a = 'changed';\n");

    const res = f.fail('survivors', 'remain:', 's1');
    assert.equal(res.status, 3);
    assert.deepEqual(outLines(res.stdout), [
      'Mutation fixes exhausted: 3 rounds',
      'Survivors: s1',
      'Critique: survivors remain: s1',
      'Continue: run /work-planner demo in a fresh Conversation.',
    ]);
    assert.equal(f.read('test/unit/a.test.mjs'), f.head('test/unit/a.test.mjs'));
    assert.equal(f.git('status', '--porcelain', '--', 'test/unit').trim(), '');
    assert.ok(f.plan().split('\n').some((l) => /^\|\s*S10\s*\|.*\|\s*blocked\s*\|\s*$/.test(l)), 'S10 row blocked');
    const phase = f.phase();
    const s10 = phase.slice(phase.indexOf('## S10'));
    assert.ok(
      s10.split('\n').some((l) => l.trim() === '- **Diagnosis:** survivors s1; 3 rounds; last critique: survivors remain: s1'),
      'S10 diagnosis line',
    );
    assert.ok(f.plan().split('\n').some((l) => l.trim() === '- Next: blocked S10'), 'Next line');
    assert.equal(existsSync(f.roundDir()), false);
    const changed = f
      .git('status', '--porcelain')
      .split('\n')
      .filter(Boolean)
      .map((l) => l.slice(3))
      .sort();
    assert.deepEqual(changed, ['.workflow/plans/demo/phase-03.md', '.workflow/plans/demo/plan.md']);
  } finally {
    f.cleanup();
  }
});

test('[Q-bounded-mutation-repair] three fix rounds at most, then exhaustion and no open round', () => {
  const f = setup();
  try {
    assert.equal(f.run().status, 2);
    const codes = [];
    for (let i = 1; i <= 3; i += 1) {
      const card = f.card();
      assert.equal(card.status, 0, `card ${i}: ${card.stderr}`);
      codes.push(f.fail('still', 'surviving').status);
    }
    assert.deepEqual(codes, [4, 4, 3]);
    const titles = f.phase().split('\n').filter((l) => /^## S\d+ - Kill P03 mutation survivors/.test(l));
    assert.equal(titles.length, 3);
    const fourth = f.card();
    assert.equal(fourth.status, 2);
    assert.equal(f.phase().split('\n').filter((l) => /^## S\d+ - Kill P03 mutation survivors/.test(l)).length, 3);
  } finally {
    f.cleanup();
  }
});
