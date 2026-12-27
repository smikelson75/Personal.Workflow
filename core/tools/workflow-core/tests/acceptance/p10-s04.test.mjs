import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');

function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  if (!('WORKFLOW_HOME' in extra)) {
    delete env.WORKFLOW_HOME;
  }
  return env;
}

function runRound(repoDir, args, extraEnv = {}) {
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: repoDir,
    encoding: 'utf8',
    env: cleanEnv(extraEnv),
  });
  return {
    status: res.status,
    stdout: res.stdout ?? '',
    stderr: res.stderr ?? '',
  };
}

function stdoutLines(stdout) {
  const trimmed = stdout.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function gitStatusPaths(repoDir) {
  const res = spawnSync('git', ['status', '--porcelain'], {
    cwd: repoDir,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `git status failed: ${res.stderr}`);
  return res.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.slice(3))
    .sort();
}

function makeSurvivor(id) {
  const [file, lineStr, , mutator] = id.split(':');
  return {
    id,
    file,
    line: Number(lineStr),
    mutator,
    status: 'survived',
    diff: mutator === 'Cond' ? 'true' : 'n - 1',
  };
}

function setupFixture() {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const gateDir = mkdtempSync(join(tmpdir(), 'wfcore-gate-'));
  const gateResponseFile = join(gateDir, 'gate-response.json');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write(
    'src/a.mjs',
    [
      'export function calc(n) {',
      '  if (n === 0) return 0;',
      '  return n + 1;',
      '}',
      // Lines 5 to 12, so that every survivor line exists.
      ...Array.from({ length: 8 }, (_, i) => `export const k${i + 5} = ${i + 5};`),
      '',
    ].join('\n'),
  );
  repo.write(
    'test/unit/a.test.mjs',
    [
      "import assert from 'node:assert/strict';",
      "import { test } from 'node:test';",
      "import { calc } from '../../src/a.mjs';",
      '',
      "test('calc works', () => {",
      '  assert.equal(calc(1), 2);',
      '});',
      '',
    ].join('\n'),
  );
  const baseSha = repo.commit('base');

  repo.write(
    '.workflow/plans/demo/plan.md',
    [
      '# Demo plan',
      '',
      '- Spec: [demo-spec.md](../../specs/demo-spec.md)',
      '- Lane: standard',
      '- Next: gate P01',
      `- Tests locked: \`${baseSha}\``,
      '- Oracle: `tests/acceptance`',
      `- Phase base: \`${emptyBase}\``,
      `- Reconciled: \`${baseSha}\``,
      '',
      '## P01 slices',
      '',
      '| Card | Goal | Status |',
      '| --- | --- | --- |',
      '| S01 | First slice | completed |',
      '| S02 | Second slice | completed |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/demo/phase-01.md',
    [
      '# P01 - Core',
      '',
      '- **Outcome:** Demo works',
      '- **Covers:** R1',
      '- **Invariants:** none',
      '- **Harness:**',
      '  - run: `node --test`',
      '  - tag: `[R1-01]`',
      '  - count: `pass`',
      '  - assert: `assert`',
      '- **Gate:**',
      '  - suite: `node --test "test/unit/*.test.mjs"`',
      '  - traceability: `node trace.mjs R1`',
      `  - lock: \`git diff --exit-code ${baseSha} -- tests/acceptance\``,
      '  - mutation: fake-mut (fake-stack)',
      '',
      '## S01 - First slice',
      '',
      '- **Kind:** build',
      '- **Goal:** First slice',
      '',
      '## S02 - Second slice',
      '',
      '- **Kind:** build',
      '- **Goal:** Second slice',
      '',
    ].join('\n'),
  );
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      "import { dirname } from 'node:path';",
      'const spec = JSON.parse(readFileSync(process.env.FAKE_MUT_RES_FILE, "utf8"));',
      'if (spec.payload.log) {',
      '  mkdirSync(dirname(spec.payload.log), { recursive: true });',
      '  writeFileSync(spec.payload.log, "gate log\\n");',
      '}',
      'console.log(JSON.stringify(spec.payload));',
      'process.exit(spec.exitCode);',
      '',
    ].join('\n'),
  );
  const setupSha = repo.commit('phase setup');

  function setGate(exitCode, payload) {
    writeFileSync(gateResponseFile, JSON.stringify({ exitCode, payload }));
  }

  return {
    repo,
    setupSha,
    env: { FAKE_MUT_RES_FILE: gateResponseFile },
    setGate,
    cleanup() {
      repo.cleanup();
      rmSync(gateDir, { recursive: true, force: true });
    },
  };
}

test('[R129-01] verdict on a clean rerun prints the summary, marks S03 completed, and leaves the edit uncommitted', () => {
  const fx = setupFixture();
  try {
    fx.setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 1, survived: 2 },
      survivors: [makeSurvivor('src/a.mjs:3:7:Cond'), makeSurvivor('src/a.mjs:9:2:Arith')],
      cause: null,
      log: 'reports/m.log',
    });
    const openRes = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
    assert.equal(openRes.status, 3, openRes.stderr);
    assert.deepEqual(stdoutLines(openRes.stdout), ['Dispatch: S03']);

    const editedTest = [
      "import assert from 'node:assert/strict';",
      "import { test } from 'node:test';",
      "import { calc } from '../../src/a.mjs';",
      '',
      "test('calc works', () => {",
      '  assert.equal(calc(1), 2);',
      '  assert.equal(calc(0), 0);',
      '});',
      '',
    ].join('\n');
    fx.repo.write('test/unit/a.test.mjs', editedTest);

    fx.setGate(0, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 3, survived: 0 },
      survivors: [],
      cause: null,
      log: 'reports/m.log',
    });
    const checkRes = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(checkRes.status, 4, checkRes.stderr);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Review: S03']);

    const verdictRes = runRound(fx.repo.dir, ['verdict', 'demo', 'P01'], fx.env);
    assert.equal(verdictRes.status, 0, verdictRes.stderr);
    assert.deepEqual(stdoutLines(verdictRes.stdout), [
      'Mutation: fake-mut - 1 files, 3 killed, 0 unproven survivors, score 100.0% on changed lines',
      'Mutation log: reports/m.log',
      'Mutation fix round: closed 2 of 2 survivors, 0 equivalents',
      'Commit: test(demo): kill P01 mutation survivors',
    ]);

    const planText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/plan.md'), 'utf8');
    assert.match(planText, /^\|\s*S03\s*\|.*\|\s*completed\s*\|$/m);
    assert.equal(readFileSync(join(fx.repo.dir, 'test/unit/a.test.mjs'), 'utf8'), editedTest);
    assert.ok(gitStatusPaths(fx.repo.dir).includes('test/unit/a.test.mjs'));
  } finally {
    fx.cleanup();
  }
});

test('[R129-03] verdict with 2 confirmed equivalents waives them without asking Question', () => {
  const fx = setupFixture();
  try {
    const id1 = 'src/a.mjs:3:7:Cond';
    const id2 = 'src/a.mjs:9:2:Arith';
    fx.setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 1, survived: 2 },
      survivors: [makeSurvivor(id1), makeSurvivor(id2)],
      cause: null,
      log: 'reports/m.log',
    });
    assert.equal(runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env).status, 3);

    fx.repo.write('test/unit/a.test.mjs', '// touched\n');
    const checkRes = runRound(
      fx.repo.dir,
      ['check', 'demo', 'P01', '--claim', `${id1}=dead branch`, '--claim', `${id2}=returns 0 either way`],
      fx.env,
    );
    assert.equal(checkRes.status, 4, checkRes.stderr);

    const res = runRound(
      fx.repo.dir,
      [
        'verdict',
        'demo',
        'P01',
        '--confirmed',
        `${id1}=dead branch`,
        '--confirmed',
        `${id2}=returns 0 either way`,
      ],
      fx.env,
    );
    assert.equal(res.status, 0, res.stderr);
    const out = stdoutLines(res.stdout);
    assert.deepEqual(out, [
      'Mutation: fake-mut - 1 files, 1 killed, 0 unproven survivors, score 100.0% on changed lines',
      'Mutation log: reports/m.log',
      'Mutation waivers: 2 persisted, 0 matched this run, 2 new',
      'Mutation fix round: closed 2 of 2 survivors, 2 equivalents',
      `Equivalent: ${id1} - dead branch`,
      `Equivalent: ${id2} - returns 0 either way`,
      'Commit: test(demo): kill P01 mutation survivors',
    ]);
    assert.ok(
      out.every((line) => !line.startsWith('Question:')),
      `unexpected Question line in:\n${res.stdout}`,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R128-10] verdict approve, cap, and a confirmed id that is no claim each exit 2 and change nothing', () => {
  const fx = setupFixture();
  try {
    fx.setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 1, survived: 1 },
      survivors: [makeSurvivor('src/a.mjs:3:7:Cond')],
      cause: null,
      log: 'reports/m.log',
    });
    assert.equal(runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env).status, 3);
    const read = (rel) => readFileSync(join(fx.repo.dir, rel), 'utf8');
    const phaseBefore = read('.workflow/plans/demo/phase-01.md');
    const planBefore = read('.workflow/plans/demo/plan.md');

    for (const args of [['verdict', 'demo', 'P01', 'approve'], ['cap', 'demo', 'P01', 'approve']]) {
      const res = runRound(fx.repo.dir, args, fx.env);
      assert.equal(res.status, 2, `${args.join(' ')}: ${res.stdout}${res.stderr}`);
      assert.ok(res.stderr.startsWith('usage: node mutation-round.mjs '), `${args.join(' ')}: ${res.stderr}`);
    }
    const noClaim = runRound(fx.repo.dir, ['verdict', 'demo', 'P01', '--confirmed', 'src/a.mjs:3:7:Cond=x'], fx.env);
    assert.equal(noClaim.status, 2, `${noClaim.stdout}${noClaim.stderr}`);

    assert.equal(read('.workflow/plans/demo/phase-01.md'), phaseBefore);
    assert.equal(read('.workflow/plans/demo/plan.md'), planBefore);
    assert.deepEqual(gitStatusPaths(fx.repo.dir), [
      '.workflow/plans/demo/phase-01.md',
      '.workflow/plans/demo/plan.md',
    ]);
  } finally {
    fx.cleanup();
  }
});
