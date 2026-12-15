import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-round.mjs';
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

function cardSection(phaseText, id) {
  const lines = phaseText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
  assert.notEqual(start, -1, `missing Card ${id} in phase file`);
  const rest = lines.slice(start + 1);
  const next = rest.findIndex((line) => line.startsWith('## '));
  return (next === -1 ? rest : rest.slice(0, next)).join('\n');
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
      `- Phase base: \`${baseSha}\``,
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

test('[R129-01] verdict approve on clean rerun prints R127 summary, marks S03 completed, and leaves edit uncommitted', () => {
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

    const verdictRes = runRound(fx.repo.dir, ['verdict', 'demo', 'P01', 'approve'], fx.env);
    assert.equal(verdictRes.status, 0, verdictRes.stderr);
    assert.deepEqual(stdoutLines(verdictRes.stdout), [
      'Mutation: fake-mut - 1 files, 3 killed, 0 survived, 0 no coverage, score 100.0%',
      'Mutation log: reports/m.log',
      'Mutation fixes: 1 rounds, 2 survivors killed, 0 equivalents',
    ]);

    const planText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/plan.md'), 'utf8');
    assert.match(planText, /^\|\s*S03\s*\|.*\|\s*completed\s*\|$/m);
    assert.equal(readFileSync(join(fx.repo.dir, 'test/unit/a.test.mjs'), 'utf8'), editedTest);
    assert.ok(gitStatusPaths(fx.repo.dir).includes('test/unit/a.test.mjs'));
  } finally {
    fx.cleanup();
  }
});

test('[R129-02] verdict reject writes Outcome on S03, opens S04 with Critique, and keeps unit-suite edit', () => {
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

    const editedTest = "// round 1 edit\nexport const kept = true;\n";
    fx.repo.write('test/unit/a.test.mjs', editedTest);

    fx.setGate(0, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 2, survived: 0 },
      survivors: [],
      cause: null,
      log: 'reports/m.log',
    });
    assert.equal(runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env).status, 4);

    const critique = 'test/unit/a.test.mjs:14 asserts the timestamp in the error text';
    const res = runRound(
      fx.repo.dir,
      ['verdict', 'demo', 'P01', 'reject', '--critique', critique],
      fx.env,
    );
    assert.equal(res.status, 3, res.stderr);
    assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S04']);

    const phaseText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const s03 = cardSection(phaseText, 'S03');
    const s04 = cardSection(phaseText, 'S04');
    assert.ok(
      s03.includes(`- **Outcome:** round 1 failed - reviewer rejected: ${critique}`),
      `S03 missing expected Outcome:\n${s03}`,
    );
    assert.ok(s04.includes(`  - ${critique}`), `S04 missing Critique sub-bullet:\n${s04}`);
    assert.equal(readFileSync(join(fx.repo.dir, 'test/unit/a.test.mjs'), 'utf8'), editedTest);
  } finally {
    fx.cleanup();
  }
});

test('[R129-03] verdict approve with 2 confirmed equivalents waives them without asking Question', () => {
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
    fx.setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 1, survived: 2 },
      survivors: [makeSurvivor(id1), makeSurvivor(id2)],
      cause: null,
      log: 'reports/m.log',
    });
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
        'approve',
        '--confirmed',
        `${id1}=dead branch`,
        '--confirmed',
        `${id2}=returns 0 either way`,
      ],
      fx.env,
    );
    assert.equal(res.status, 0, res.stderr);
    const out = stdoutLines(res.stdout);
    assert.ok(out.includes(`Equivalent: ${id1} - dead branch`), `missing id1 Equivalent in:\n${res.stdout}`);
    assert.ok(
      out.includes(`Equivalent: ${id2} - returns 0 either way`),
      `missing id2 Equivalent in:\n${res.stdout}`,
    );
    assert.ok(
      out.includes('Mutation fixes: 1 rounds, 0 survivors killed, 2 equivalents'),
      `missing Mutation fixes line in:\n${res.stdout}`,
    );
    assert.ok(
      out.every((line) => !line.startsWith('Question:')),
      `unexpected Question line in:\n${res.stdout}`,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R129-04] verdict approve over 3 equivalents exits 6 and cap approve appends (Developer-approved)', () => {
  const fx = setupFixture();
  try {
    const claims = [
      ['src/a.mjs:3:1:Cond', 'reason 1'],
      ['src/a.mjs:5:1:Arith', 'reason 2'],
      ['src/a.mjs:7:1:Logic', 'reason 3'],
      ['src/a.mjs:9:1:Unary', 'reason 4'],
    ];
    fx.setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 0, survived: 4 },
      survivors: claims.map(([id]) => makeSurvivor(id)),
      cause: null,
      log: 'reports/m.log',
    });
    assert.equal(runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env).status, 3);

    fx.repo.write('test/unit/a.test.mjs', '// touched\n');
    const claimArgs = claims.flatMap(([id, r]) => ['--claim', `${id}=${r}`]);
    const checkRes = runRound(fx.repo.dir, ['check', 'demo', 'P01', ...claimArgs], fx.env);
    assert.equal(checkRes.status, 4, checkRes.stderr);

    const confirmedArgs = claims.flatMap(([id, r]) => ['--confirmed', `${id}=${r}`]);
    const verdictRes = runRound(
      fx.repo.dir,
      ['verdict', 'demo', 'P01', 'approve', ...confirmedArgs],
      fx.env,
    );
    assert.equal(verdictRes.status, 6, verdictRes.stderr);
    const qOut = stdoutLines(verdictRes.stdout);
    assert.equal(qOut[0], 'Question: 4 confirmed equivalents exceed the cap of 3');
    const qEq = qOut.filter((line) => line.startsWith('Equivalent: '));
    assert.equal(qEq.length, 4);
    for (const [id, r] of claims) {
      assert.ok(qEq.includes(`Equivalent: ${id} - ${r}`), `missing Equivalent line for ${id}`);
    }

    const capRes = runRound(fx.repo.dir, ['cap', 'demo', 'P01', 'approve'], fx.env);
    assert.equal(capRes.status, 0, capRes.stderr);
    const cOut = stdoutLines(capRes.stdout);
    const cEq = cOut.filter((line) => line.startsWith('Equivalent: '));
    assert.equal(cEq.length, 4);
    for (const line of cEq) {
      assert.ok(line.endsWith(' (Developer-approved)'), `expected (Developer-approved) suffix: ${line}`);
    }
  } finally {
    fx.cleanup();
  }
});

test('[R129-05] cap decline exits 5, reverts unit suites to HEAD, blocks S03 with over-cap diagnosis', () => {
  const fx = setupFixture();
  try {
    const headUnit = readFileSync(join(fx.repo.dir, 'test/unit/a.test.mjs'), 'utf8');
    const claims = [
      ['src/a.mjs:3:1:Cond', 'reason 1'],
      ['src/a.mjs:5:1:Arith', 'reason 2'],
      ['src/a.mjs:7:1:Logic', 'reason 3'],
      ['src/a.mjs:9:1:Unary', 'reason 4'],
    ];
    fx.setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 0, survived: 4 },
      survivors: claims.map(([id]) => makeSurvivor(id)),
      cause: null,
      log: 'reports/m.log',
    });
    assert.equal(runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env).status, 3);

    fx.repo.write('test/unit/a.test.mjs', '// round 1 edit\n');
    const claimArgs = claims.flatMap(([id, r]) => ['--claim', `${id}=${r}`]);
    assert.equal(runRound(fx.repo.dir, ['check', 'demo', 'P01', ...claimArgs], fx.env).status, 4);

    const confirmedArgs = claims.flatMap(([id, r]) => ['--confirmed', `${id}=${r}`]);
    assert.equal(
      runRound(fx.repo.dir, ['verdict', 'demo', 'P01', 'approve', ...confirmedArgs], fx.env).status,
      6,
    );

    const capRes = runRound(fx.repo.dir, ['cap', 'demo', 'P01', 'decline'], fx.env);
    assert.equal(capRes.status, 5, capRes.stderr);
    assert.equal(readFileSync(join(fx.repo.dir, 'test/unit/a.test.mjs'), 'utf8'), headUnit);

    const planText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/plan.md'), 'utf8');
    assert.match(planText, /^\|\s*S03\s*\|.*\|\s*blocked\s*\|$/m);

    const phaseText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const s03 = cardSection(phaseText, 'S03');
    const diagLine = s03.split(/\r?\n/).find((line) => line.startsWith('- **Diagnosis:**'));
    assert.ok(diagLine, `missing Diagnosis line in S03:\n${s03}`);
    assert.ok(diagLine.includes('over-cap equivalents:'), `Diagnosis missing over-cap equivalents: ${diagLine}`);

    assert.deepEqual(gitStatusPaths(fx.repo.dir), [
      '.workflow/plans/demo/phase-01.md',
      '.workflow/plans/demo/plan.md',
    ]);
  } finally {
    fx.cleanup();
  }
});

test('[R129-06] confirmed equivalent from round 1 carries into round 2 without needing a new claim', () => {
  const fx = setupFixture();
  try {
    const condId = 'src/a.mjs:3:7:Cond';
    const arithId = 'src/a.mjs:9:2:Arith';
    fx.setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 1, survived: 2 },
      survivors: [makeSurvivor(condId), makeSurvivor(arithId)],
      cause: null,
      log: 'reports/m.log',
    });
    assert.equal(runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env).status, 3);

    fx.repo.write('test/unit/a.test.mjs', '// round 1 edit\n');
    fx.setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 2, survived: 1 },
      survivors: [makeSurvivor(arithId)],
      cause: null,
      log: 'reports/m.log',
    });
    assert.equal(
      runRound(
        fx.repo.dir,
        ['check', 'demo', 'P01', '--claim', `${arithId}=n is never negative`],
        fx.env,
      ).status,
      4,
    );

    const rejectRes = runRound(
      fx.repo.dir,
      [
        'verdict',
        'demo',
        'P01',
        'reject',
        '--confirmed',
        `${arithId}=n is never negative`,
        '--critique',
        'test/unit/a.test.mjs:10 is tautological',
      ],
      fx.env,
    );
    assert.equal(rejectRes.status, 3, rejectRes.stderr);

    fx.repo.write('test/unit/a.test.mjs', '// round 2 edit\n');
    const check2Res = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(check2Res.status, 4, check2Res.stderr);
    assert.deepEqual(stdoutLines(check2Res.stdout), ['Review: S04']);
  } finally {
    fx.cleanup();
  }
});

test('[R128-10] verdict without Rerun survivors and cap without over-cap approve both exit 2', () => {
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

    const verdictRes = runRound(fx.repo.dir, ['verdict', 'demo', 'P01', 'approve'], fx.env);
    assert.equal(verdictRes.status, 2);
    assert.equal(verdictRes.stderr.trim(), 'round S03 is not awaiting review');

    const capRes = runRound(fx.repo.dir, ['cap', 'demo', 'P01', 'approve'], fx.env);
    assert.equal(capRes.status, 2);
    assert.equal(capRes.stderr.trim(), 'round S03 is not awaiting the cap question');
  } finally {
    fx.cleanup();
  }
});
