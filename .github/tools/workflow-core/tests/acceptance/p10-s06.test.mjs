import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const RUN = join(repoRoot, '.github/skills/pull-work/scripts/mutation-run.mjs');
const FIX = join(repoRoot, '.github/skills/pull-work/scripts/mutation-fix.mjs');

const GATE_SCRIPT = `import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';
if (process.env.FAKE_MARKER) appendFileSync(process.env.FAKE_MARKER, 'run\\n');
const entries = JSON.parse(readFileSync(process.env.FAKE_RESULTS, 'utf8'));
const first = entries.shift();
writeFileSync(process.env.FAKE_RESULTS, JSON.stringify(entries));
if (first) {
  process.stdout.write(JSON.stringify(first.result) + '\\n');
  process.exitCode = first.exit;
}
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
const s1 = { id: 's1', file: 'src/total.mjs', line: 12, mutator: 'ConditionalExpression', status: 'survived' };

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

const first = (survivors = [SURVIVOR]) =>
  ({ exit: 2, result: result({ counts: { killed: 5, survived: survivors.length }, survivors }) });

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
- **Done when:** \`node --test test/unit\` exits 0
`;

function setup(entries) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-out-'));
  const base = repo.commit('base');
  repo.write(
    '.workflow/plans/demo/plan.md',
    `# demo\n\n- **Stack:** fake-stack\n- Phase base: \`${base}\`\n- Oracle: tests/acceptance/\n- Next: gate P03\n\n## P03 slices\n\n| # | Slice | Status |\n|---|-------|--------|\n| S06 | Earlier card | completed |\n| S07 | Last card | completed |\n`,
  );
  repo.write('.workflow/plans/demo/phase-03.md', PHASE);
  repo.write('mutation.workflow.json', JSON.stringify({ addon: 'fake-mut' }));
  repo.write('src/total.mjs', 'export const total = (a) => a.reduce((s, x) => s + x, 0);\n');
  repo.write('test/unit/keep.test.mjs', "import { test } from 'node:test';\ntest('keep', () => {});\n");
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  repo.commit('fixture');
  const resultsPath = join(outside, 'results.json');
  const markerPath = join(outside, 'marker.txt');
  writeFileSync(resultsPath, JSON.stringify(entries));
  const env = { ...process.env, FAKE_RESULTS: resultsPath, FAKE_MARKER: markerPath };
  delete env.WORKFLOW_HOME;
  const node = (script, args) => {
    const res = spawnSync(process.execPath, [script, ...args], { cwd: repo.dir, env, encoding: 'utf8' });
    return { status: res.status, stdout: norm(res.stdout), stderr: norm(res.stderr) };
  };
  const git = (...args) => spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' }).stdout;
  const markerCount = () =>
    existsSync(markerPath) ? readFileSync(markerPath, 'utf8').split('\n').filter(Boolean).length : 0;
  const fixture = {
    repo,
    run: () => node(RUN, ['demo', 'P03']),
    fix: (step, ...rest) => node(FIX, [step, 'demo', 'P03', ...rest]),
    git,
    markerCount,
    read: (rel) => readFileSync(join(repo.dir, rel), 'utf8'),
    cleanup: () => {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
  return fixture;
}

// Opens the rounds and writes round 1's fix Card S08.
function openRound1(f) {
  const opened = f.run();
  assert.equal(opened.status, 2, `mutation-run: ${opened.stderr}`);
  const card = f.fix('card');
  assert.equal(card.status, 0, `card: ${card.stderr}`);
  assert.equal(outLines(card.stdout)[0], 'Fix card: S08');
}

test('[R128-10] a passing rerun prints the round lines and writes the reviewer packet', () => {
  const f = setup([first(), { exit: 0, result: result() }]);
  try {
    openRound1(f);
    f.repo.write('test/unit/total.test.mjs', "import { test } from 'node:test';\ntest('total', () => {});\n");
    const res = f.fix('rerun');
    assert.equal(res.status, 0, res.stderr);
    const lines = outLines(res.stdout);
    assert.equal(lines.length, 2);
    assert.equal(lines[0], 'Round passed: 1');
    assert.ok(lines[1].startsWith('Mutation review packet: '));
    const packetPath = lines[1].slice('Mutation review packet: '.length);
    assert.ok(existsSync(packetPath), packetPath);
    const packet = readFileSync(packetPath, 'utf8');
    assert.ok(packet.includes('test/unit/total.test.mjs'));
    assert.ok(packet.includes('src/total.mjs:12:9:ConditionalExpression'));
    assert.ok(existsSync(join(f.repo.dir, 'test/unit/total.test.mjs')));
  } finally {
    f.cleanup();
  }
});

test('[R128-11] an equivalent claim on the card lets a rerun with only that survivor pass', () => {
  const f = setup([first([s1]), { exit: 2, result: result({ counts: { killed: 5, survived: 1 }, survivors: [s1] }) }]);
  try {
    openRound1(f);
    const phasePath = join(f.repo.dir, '.workflow/plans/demo/phase-03.md');
    const phase = readFileSync(phasePath, 'utf8').replace(/\s*$/, '\n');
    writeFileSync(phasePath, `${phase}- **Equivalent claims:**\n  - \`s1\` - loop bound never negative\n`);
    const res = f.fix('rerun');
    assert.equal(res.status, 0, res.stderr);
    const lines = outLines(res.stdout);
    assert.equal(lines[0], 'Round passed: 1');
    const packetPath = lines[1].slice('Mutation review packet: '.length);
    const packet = readFileSync(packetPath, 'utf8');
    assert.ok(packet.includes('`s1` - loop bound never negative'));
  } finally {
    f.cleanup();
  }
});

test('[R128-12] a rerun with an unclaimed survivor fails the round', () => {
  const f = setup([first([s1]), { exit: 2, result: result({ counts: { killed: 5, survived: 1 }, survivors: [s1] }) }]);
  try {
    openRound1(f);
    f.repo.write('test/unit/total.test.mjs', "import { test } from 'node:test';\ntest('total', () => {});\n");
    const res = f.fix('rerun');
    assert.equal(res.status, 4);
    assert.equal(outLines(res.stdout)[0], 'Round failed: survivors remain: s1');
  } finally {
    f.cleanup();
  }
});

test('[R128-13] a round that edited production code fails before the gate script runs', () => {
  const f = setup([first(), { exit: 0, result: result() }]);
  try {
    openRound1(f);
    const runsBefore = f.markerCount();
    assert.equal(runsBefore, 1);
    f.repo.write('src/total.mjs', 'export const total = () => 0;\n');
    const res = f.fix('rerun');
    assert.equal(res.status, 4);
    assert.equal(outLines(res.stdout)[0], 'Round failed: changed src/total.mjs outside unitSuites');
    assert.equal(f.markerCount(), runsBefore);
    assert.equal(f.read('src/total.mjs'), f.git('show', 'HEAD:src/total.mjs').replace(/\r\n/g, '\n'));
  } finally {
    f.cleanup();
  }
});

test('[R127-12] a rerun gate exit 1 prints the stop lines and reverts every round change', () => {
  const f = setup([
    first(),
    { exit: 2, result: result({ counts: { killed: 5, survived: 1 }, survivors: [SURVIVOR] }) },
    {
      exit: 1,
      result: result({ files: [], counts: { killed: 0, survived: 0 }, cause: 'fake-mut core is not installed', log: 'reports/mutation.log' }),
    },
  ]);
  try {
    openRound1(f);
    f.repo.write('test/unit/a.test.mjs', "import { test } from 'node:test';\ntest('a', () => {});\n");
    const failed = f.fix('rerun');
    assert.equal(failed.status, 4, failed.stderr);
    const second = f.fix('card');
    assert.equal(second.status, 0, second.stderr);
    assert.equal(outLines(second.stdout)[0], 'Fix card: S09');
    f.repo.write('test/unit/a.test.mjs', "import { test } from 'node:test';\ntest('a2', () => {});\n");
    const configBefore = readFileSync(join(f.repo.dir, 'mutation.workflow.json'));
    assert.notEqual(f.git('status', '--porcelain').trim(), '');
    const res = f.fix('rerun');
    assert.equal(res.status, 1, res.stderr);
    assert.equal(
      res.stdout,
      'Mutation stopped: fake-mut core is not installed\nLog: reports/mutation.log\nContinue: run /fake-mut in a fresh Conversation.\n',
    );
    assert.equal(f.git('status', '--porcelain').trim(), '');
    assert.ok(readFileSync(join(f.repo.dir, 'mutation.workflow.json')).equals(configBefore));
    const folder = f.git('rev-parse', '--git-path', 'workflow-core/mutation/demo-P03').trim();
    assert.ok(!existsSync(join(f.repo.dir, folder)));
  } finally {
    f.cleanup();
  }
});
