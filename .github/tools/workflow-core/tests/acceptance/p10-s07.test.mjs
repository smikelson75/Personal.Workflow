import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPTS = join(repoRoot, '.github/skills/pull-work/scripts');
const RUN = join(SCRIPTS, 'mutation-run.mjs');
const FIX = join(SCRIPTS, 'mutation-fix.mjs');

const GATE_SCRIPT = `import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
const file = process.env.FAKE_RESULTS;
const list = JSON.parse(readFileSync(file, 'utf8'));
if (process.env.FAKE_MARKER) appendFileSync(process.env.FAKE_MARKER, 'run\\n');
const first = list.shift();
writeFileSync(file, JSON.stringify(list));
process.stdout.write(JSON.stringify(first.result) + '\\n');
process.exitCode = first.exit;
`;

const TEST_ORIGINAL = "import test from 'node:test';\ntest('total', () => {});\n";
const TEST_EDITED = `${TEST_ORIGINAL}test('total adds up', () => { if (1 + 1 !== 2) throw new Error('x'); });\n`;

const norm = (s) => (s ?? '').replace(/\r\n/g, '\n');
const outLines = (s) => norm(s).split('\n').filter((l) => l !== '');

const survivor = (id) => ({ id, file: 'src/total.mjs', line: 12, mutator: 'ConditionalExpression', status: 'survived' });

function result(over = {}) {
  return {
    files: ['src/total.mjs'],
    unitSuites: ['test/unit/**/*.test.mjs'],
    counts: { killed: 5, survived: 0 },
    survivors: [],
    cause: null,
    log: 'reports/mutation.log',
    ...over,
  };
}

const survived = (ids, counts) =>
  result({ counts: counts ?? { killed: 3, survived: ids.length }, survivors: ids.map(survivor) });

function setup(entries) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-out-'));
  repo.write('src/total.mjs', 'export const total = (a, b) => a + b;\n');
  repo.write('test/unit/total.test.mjs', TEST_ORIGINAL);
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
  const base = repo.commit('base');
  repo.write(
    '.workflow/plans/demo/plan.md',
    [
      '# demo',
      '',
      `- Phase base: \`${base}\``,
      '- Oracle: `tests/oracle/**`',
      '- Next: gate P03',
      '',
      '## P03 slices',
      '',
      '| # | Slice | Status |',
      '|---|-------|--------|',
      '| S07 | Earlier card | completed |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/demo/phase-03.md',
    [
      '# P03 - Demo',
      '',
      '- **Gate:**',
      '  - suite: `node --test test/unit`',
      '  - mutation: fake-mut (fake-stack)',
      '',
      '## S07 - Earlier card',
      '',
      '- **Kind:** build',
      '',
    ].join('\n'),
  );
  repo.commit('fixture');
  const resultsPath = join(outside, 'results.json');
  writeFileSync(resultsPath, JSON.stringify(entries));
  const env = { ...process.env, FAKE_RESULTS: resultsPath, FAKE_MARKER: join(outside, 'marker.txt') };
  delete env.WORKFLOW_HOME;
  const spawn = (script, args) => {
    const res = spawnSync(process.execPath, [script, ...args], { cwd: repo.dir, env, encoding: 'utf8' });
    return { status: res.status, stdout: norm(res.stdout), stderr: norm(res.stderr) };
  };
  const git = (...args) => spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' }).stdout;
  const phasePath = join(repo.dir, '.workflow/plans/demo/phase-03.md');
  const planPath = join(repo.dir, '.workflow/plans/demo/plan.md');
  const f = {
    repo,
    run: () => spawn(RUN, ['demo', 'P03']),
    fix: (sub, ...extra) => spawn(FIX, [sub, 'demo', 'P03', ...extra]),
    git,
    phase: () => norm(readFileSync(phasePath, 'utf8')),
    plan: () => norm(readFileSync(planPath, 'utf8')),
    appendPhase: (lines) => writeFileSync(phasePath, `${f.phase().replace(/\n*$/, '\n')}${lines.join('\n')}\n`),
    unit: () => readFileSync(join(repo.dir, 'test/unit/total.test.mjs'), 'utf8'),
    roundDir: () => resolve(repo.dir, git('rev-parse', '--git-path', 'workflow-core/mutation/demo-P03').trim()),
    cleanup: () => {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
  return f;
}

// Opens the rounds, writes the round-1 card, edits the unit suite, optionally records claims, and reruns.
function toPassingRound(f, { claims = [], confirmed = [] } = {}) {
  assert.equal(f.run().status, 2);
  if (confirmed.length > 0) {
    const statePath = join(f.roundDir(), 'state.json');
    const state = JSON.parse(readFileSync(statePath, 'utf8'));
    state.confirmed = confirmed;
    writeFileSync(statePath, JSON.stringify(state, null, 2));
  }
  const card = f.fix('card');
  assert.equal(card.status, 0, card.stderr);
  assert.equal(outLines(card.stdout)[0], 'Fix card: S08');
  f.repo.write('test/unit/total.test.mjs', TEST_EDITED);
  if (claims.length > 0) {
    f.appendPhase(['- **Equivalent claims:**', ...claims.map(([id, why]) => `  - \`${id}\` - ${why}`)]);
  }
  const rerun = f.fix('rerun');
  assert.equal(rerun.status, 0, `${rerun.stdout}${rerun.stderr}`);
  assert.equal(outLines(rerun.stdout)[0], 'Round passed: 1');
}

const reviewer = ({ verdict, critique, confirmed = [], rejected = [] }) => [
  ...(verdict ? [`- **Reviewer verdict:** ${verdict}`] : []),
  ...(critique ? [`- **Reviewer critique:** ${critique}`] : []),
  ...(confirmed.length ? ['- **Confirmed equivalents:**', ...confirmed.map(([i, w]) => `  - \`${i}\` - ${w}`)] : []),
  ...(rejected.length ? ['- **Rejected claims:**', ...rejected.map(([i, w]) => `  - \`${i}\` - ${w}`)] : []),
];

const rowOf = (plan, card) => plan.split('\n').find((l) => l.startsWith(`| ${card} |`)) ?? '';

test('[R129-01] approve finishes the round with the summary and the round summary line', () => {
  const f = setup([
    { exit: 2, result: survived(['s1']) },
    { exit: 0, result: result() },
  ]);
  try {
    toPassingRound(f);
    f.appendPhase(reviewer({ verdict: 'approve' }));
    const res = f.fix('verdict');
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(outLines(res.stdout), [
      'Mutation: fake-mut - 1 files, 5 killed, 0 survived, 0 no coverage, score 100.0%',
      'Mutation log: reports/mutation.log',
      'Mutation fixes: 1 rounds, 1 survivors killed, 0 equivalents',
    ]);
    assert.ok(rowOf(f.plan(), 'S08').includes('completed'));
    assert.ok(!existsSync(f.roundDir()));
    assert.equal(f.unit(), TEST_EDITED);
  } finally {
    f.cleanup();
  }
});

test('[R129-02] confirmed equivalents are listed after the round summary', () => {
  const f = setup([
    { exit: 2, result: survived(['s2', 's3']) },
    { exit: 2, result: survived(['s2', 's3']) },
  ]);
  try {
    toPassingRound(f, { claims: [['s2', 'dead branch'], ['s3', 'same result for every input']] });
    f.appendPhase(
      reviewer({ verdict: 'approve', confirmed: [['s2', 'dead branch'], ['s3', 'same result for every input']] }),
    );
    const res = f.fix('verdict');
    assert.equal(res.status, 0, res.stderr);
    const lines = outLines(res.stdout);
    assert.ok(!lines.some((l) => l.startsWith('Mutation question:')));
    assert.deepEqual(lines.slice(-3), [
      'Mutation fixes: 1 rounds, 0 survivors killed, 2 equivalents',
      'Equivalent: s2 - dead branch',
      'Equivalent: s3 - same result for every input',
    ]);
  } finally {
    f.cleanup();
  }
});

test('[R129-03] reject fails the round with the critique and reverts the round edit', () => {
  const f = setup([
    { exit: 2, result: survived(['s1']) },
    { exit: 0, result: result() },
  ]);
  try {
    toPassingRound(f);
    const critique = 'test/unit/total.test.mjs:9 asserts the full error text including a timestamp';
    f.appendPhase(reviewer({ verdict: 'reject', critique }));
    const res = f.fix('verdict');
    assert.equal(res.status, 4, res.stderr);
    assert.equal(outLines(res.stdout)[0], `Round failed: ${critique}`);
    assert.equal(f.unit(), TEST_ORIGINAL);
  } finally {
    f.cleanup();
  }
});

test('[R129-04] a rejected claim fails the round', () => {
  const f = setup([
    { exit: 2, result: survived(['s1', 's3']) },
    { exit: 2, result: survived(['s3']) },
  ]);
  try {
    toPassingRound(f, { claims: [['s3', 'len never negative']] });
    f.appendPhase(reviewer({ verdict: 'approve', rejected: [['s3', 'input len = -1']] }));
    const res = f.fix('verdict');
    assert.equal(res.status, 4, res.stderr);
    assert.equal(outLines(res.stdout)[0], 'Round failed: claim s3 rejected - input len = -1');
  } finally {
    f.cleanup();
  }
});

test('[R129-05] a card with no reviewer verdict fails the round', () => {
  const f = setup([
    { exit: 2, result: survived(['s1']) },
    { exit: 0, result: result() },
  ]);
  try {
    toPassingRound(f);
    const res = f.fix('verdict');
    assert.equal(res.status, 4, res.stderr);
    assert.equal(outLines(res.stdout)[0], 'Round failed: reviewer returned no verdict');
  } finally {
    f.cleanup();
  }
});

const EQUIV = [
  ['e1', 'first reason'],
  ['e2', 'second reason'],
  ['s3', 'third reason'],
  ['s4', 'fourth reason'],
];

// Two confirmed equivalents in the state, two more confirmed by the reviewer on S08, with approve.
function overCap() {
  const all = ['e1', 'e2', 's3', 's4'];
  const f = setup([
    { exit: 2, result: survived(all) },
    { exit: 2, result: survived(all) },
  ]);
  toPassingRound(f, {
    confirmed: EQUIV.slice(0, 2).map(([id, reason]) => ({ id, reason })),
    claims: EQUIV.slice(2),
  });
  f.appendPhase(reviewer({ verdict: 'approve', confirmed: EQUIV.slice(2) }));
  return f;
}

test('[R129-06] more than 3 confirmed equivalents asks the Developer and changes nothing', () => {
  const f = overCap();
  try {
    const statusBefore = f.git('status', '--porcelain');
    const res = f.fix('verdict');
    assert.equal(res.status, 5, res.stderr);
    const lines = outLines(res.stdout);
    assert.equal(lines[0], 'Mutation question: 4 confirmed equivalents exceed the cap of 3');
    const equivalents = lines.slice(1).filter((l) => l.startsWith('Equivalent: '));
    assert.equal(equivalents.length, 4);
    assert.deepEqual(
      [...equivalents].sort(),
      EQUIV.map(([id, why]) => `Equivalent: ${id} - ${why}`).sort(),
    );
    assert.equal(f.git('status', '--porcelain'), statusBefore);
    assert.equal(f.unit(), TEST_EDITED);
    assert.ok(existsSync(join(f.roundDir(), 'state.json')));
  } finally {
    f.cleanup();
  }
});

test('[R129-07] decide approve finishes with the Developer-approved equivalents', () => {
  const f = overCap();
  try {
    assert.equal(f.fix('verdict').status, 5);
    const res = f.fix('decide', 'approve');
    assert.equal(res.status, 0, res.stderr);
    const lines = outLines(res.stdout);
    assert.ok(lines.includes('Mutation fixes: 1 rounds, 0 survivors killed, 4 equivalents'));
    const equivalents = lines.filter((l) => l.startsWith('Equivalent: '));
    assert.equal(equivalents.length, 4);
    for (const l of equivalents) assert.ok(l.endsWith(' (Developer-approved)'), l);
    assert.ok(!existsSync(f.roundDir()));
    assert.equal(f.unit(), TEST_EDITED);
  } finally {
    f.cleanup();
  }
});

test('[R129-08] decide decline blocks the card and reverts the unit-suite edit', () => {
  const f = overCap();
  try {
    assert.equal(f.fix('verdict').status, 5);
    const res = f.fix('decide', 'decline');
    assert.equal(res.status, 3, res.stderr);
    assert.equal(f.unit(), TEST_ORIGINAL);
    assert.ok(rowOf(f.plan(), 'S08').includes('blocked'));
    const diagnosis = f.phase().split('\n').find((l) => l.startsWith('- **Diagnosis:**')) ?? '';
    assert.match(diagnosis, /over-cap equivalents: e1,\s?e2,\s?s3,\s?s4/);
  } finally {
    f.cleanup();
  }
});
