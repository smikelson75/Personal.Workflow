import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

function gitStatus(repoDir) {
  const res = spawnSync('git', ['status', '--porcelain'], {
    cwd: repoDir,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `git status failed: ${res.stderr}`);
  return res.stdout.trim();
}

function cardSection(phaseText, id) {
  const lines = phaseText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
  assert.notEqual(start, -1, `missing Card section ${id}`);
  const rest = lines.slice(start + 1);
  const next = rest.findIndex((line) => /^## /.test(line));
  return next === -1 ? lines.slice(start) : lines.slice(start, start + 1 + next);
}

function setupFixture() {
  const repo = tempRepo();
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p10-s02-'));
  const responseFile = join(extDir, 'gate-response.json');
  const countFile = join(extDir, 'gate-count.txt');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n');
  repo.write(
    'test/unit/a.test.mjs',
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n',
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
      '| Slice | Goal | Status |',
      '| --- | --- | --- |',
      '| S01 | Build a | completed |',
      '| S02 | Test a | completed |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/demo/phase-01.md',
    [
      '# P01 - Demo phase',
      '',
      '- **Outcome:** Demo works',
      '- **Covers:** R1',
      '- **Invariants:** none',
      '- **Harness:**',
      '  - run: `node --test "tests/acceptance/*.test.mjs"`',
      '  - tag: `[R1-01]`',
      '  - count: `# pass N`',
      '  - assert: `^\\s*assert|\\btest\\(`',
      '- **Gate:**',
      '  - suite: `node --test "test/unit/*.test.mjs"`',
      '  - traceability: `node trace.mjs R1`',
      `  - lock: \`git diff --exit-code ${baseSha} -- tests/acceptance\``,
      '  - mutation: fake-mut (fake-stack)',
      '',
      '## S01 - Build a',
      '',
      '- **Kind:** build',
      '- **Goal:** Build `src/a.mjs`',
      '- **Depends on:** none',
      '- **Tier:** junior',
      '- **Review:** none',
      '- **Scenarios:** none',
      '- **Acceptance tests:** none',
      '- **Files:** create `src/a.mjs`',
      '- **Patterns:** none',
      '- **Decisions:** none',
      '- **Do not:** edit outside Files',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '- **Stop and report if:** blocked',
      '',
      '## S02 - Test a',
      '',
      '- **Kind:** build',
      '- **Goal:** Test `src/a.mjs`',
      '- **Depends on:** S01',
      '- **Tier:** junior',
      '- **Review:** none',
      '- **Scenarios:** none',
      '- **Acceptance tests:** none',
      '- **Files:** create `test/unit/a.test.mjs`',
      '- **Patterns:** none',
      '- **Decisions:** none',
      '- **Do not:** edit outside Files',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '- **Stop and report if:** blocked',
      '',
    ].join('\n'),
  );
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      'if (process.env.GATE_COUNT_FILE) {',
      "  appendFileSync(process.env.GATE_COUNT_FILE, '1\\n');",
      '}',
      "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
      'if (spec.payload.log) {',
      "  mkdirSync('reports', { recursive: true });",
      "  writeFileSync(spec.payload.log, 'fake mutation log\\n');",
      '}',
      'console.log(JSON.stringify(spec.payload));',
      'process.exit(spec.status);',
      '',
    ].join('\n'),
  );
  repo.commit('phase setup');

  const env = {
    GATE_RESPONSE_FILE: responseFile,
    GATE_COUNT_FILE: countFile,
  };

  function setGate(status, payload) {
    writeFileSync(responseFile, JSON.stringify({ status, payload }));
  }

  function gateCount() {
    try {
      const text = readFileSync(countFile, 'utf8').trim();
      return text === '' ? 0 : text.split(/\r?\n/).length;
    } catch {
      return 0;
    }
  }

  function cleanup() {
    repo.cleanup();
    rmSync(extDir, { recursive: true, force: true });
  }

  return { repo, env, setGate, gateCount, cleanup };
}

const SURVIVOR_COND = {
  id: 'src/a.mjs:3:7:Cond',
  file: 'src/a.mjs',
  line: 3,
  mutator: 'Cond',
  status: 'survived',
  diff: 'true',
};

const SURVIVOR_ARITH = {
  id: 'src/a.mjs:9:2:Arith',
  file: 'src/a.mjs',
  line: 9,
  mutator: 'Arith',
  status: 'survived',
  diff: 'n - 1',
};

test('[R128-04] check sends round to review when unit-suite edit passes rerun with exit 0', () => {
  const { repo, env, setGate, cleanup } = setupFixture();
  try {
    setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 0, survived: 2 },
      survivors: [SURVIVOR_COND, SURVIVOR_ARITH],
      cause: null,
      log: 'reports/m.log',
    });
    const openRes = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);
    assert.deepEqual(stdoutLines(openRes.stdout), ['Dispatch: S03']);

    const editedTest =
      'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => { assert.equal(a(1), 2); assert.equal(a(-1), 0); });\n';
    repo.write('test/unit/a.test.mjs', editedTest);

    setGate(0, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 2, survived: 0 },
      survivors: [],
      cause: null,
      log: 'reports/m.log',
    });
    const checkRes = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(checkRes.status, 4, `check failed: ${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Review: S03']);
    assert.equal(readFileSync(join(repo.dir, 'test/unit/a.test.mjs'), 'utf8'), editedTest);

    const phaseText = readFileSync(join(repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const s03 = cardSection(phaseText, 'S03');
    assert.ok(
      s03.includes('- **Rerun survivors:** none'),
      `expected - **Rerun survivors:** none in S03:\n${s03.join('\n')}`,
    );
  } finally {
    cleanup();
  }
});

test('[R128-05] check sends round to review when remaining survivor is claimed', () => {
  const { repo, env, setGate, cleanup } = setupFixture();
  try {
    setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 0, survived: 2 },
      survivors: [SURVIVOR_COND, SURVIVOR_ARITH],
      cause: null,
      log: 'reports/m.log',
    });
    const openRes = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);

    const editedTest =
      'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => { assert.equal(a(1), 2); assert.equal(a(-1), 0); });\n';
    repo.write('test/unit/a.test.mjs', editedTest);

    setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 1, survived: 1 },
      survivors: [SURVIVOR_ARITH],
      cause: null,
      log: 'reports/m.log',
    });
    const checkRes = runRound(
      repo.dir,
      ['check', 'demo', 'P01', '--claim', 'src/a.mjs:9:2:Arith=both branches return 0 when n is 0'],
      env,
    );
    assert.equal(checkRes.status, 4, `check failed: ${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Review: S03']);

    const phaseText = readFileSync(join(repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const s03 = cardSection(phaseText, 'S03');
    const claimsIdx = s03.indexOf('- **Claims:**');
    assert.notEqual(claimsIdx, -1, `expected - **Claims:** in S03:\n${s03.join('\n')}`);
    assert.equal(
      s03[claimsIdx + 1],
      '  - `src/a.mjs:9:2:Arith` - both branches return 0 when n is 0',
    );
  } finally {
    cleanup();
  }
});

test('[R128-06] check fails round and opens round 2 when rerun leaves unclaimed survivor', () => {
  const { repo, env, setGate, cleanup } = setupFixture();
  try {
    setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 0, survived: 2 },
      survivors: [SURVIVOR_COND, SURVIVOR_ARITH],
      cause: null,
      log: 'reports/m.log',
    });
    const openRes = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);

    const editedTest =
      'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => { assert.equal(a(1), 2); assert.equal(a(-1), 0); });\n';
    repo.write('test/unit/a.test.mjs', editedTest);

    setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 1, survived: 1 },
      survivors: [SURVIVOR_ARITH],
      cause: null,
      log: 'reports/m.log',
    });
    const checkRes = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(checkRes.status, 3, `check failed: ${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Dispatch: S04']);

    const planText = readFileSync(join(repo.dir, '.workflow/plans/demo/plan.md'), 'utf8');
    assert.ok(
      planText.includes('| S03 | Kill P01 mutation survivors, round 1 | completed |'),
      `expected S03 completed in plan.md:\n${planText}`,
    );

    const phaseText = readFileSync(join(repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const s03 = cardSection(phaseText, 'S03');
    assert.ok(
      s03.includes('- **Outcome:** round 1 failed - survivors remain: src/a.mjs:9:2:Arith'),
      `expected S03 outcome:\n${s03.join('\n')}`,
    );

    const s04 = cardSection(phaseText, 'S04');
    assert.ok(s04[0].startsWith('## S04 - Kill P01 mutation survivors, round 2'));
    const targetsIdx = s04.indexOf('- **Targets:**');
    assert.notEqual(targetsIdx, -1, `expected - **Targets:** in S04:\n${s04.join('\n')}`);
    assert.ok(s04[targetsIdx + 1]?.includes('src/a.mjs:9:2:Arith'));
    assert.ok(!s04.some((line) => line.includes('src/a.mjs:3:7:Cond')));

    assert.equal(readFileSync(join(repo.dir, 'test/unit/a.test.mjs'), 'utf8'), editedTest);
  } finally {
    cleanup();
  }
});

test('[R128-07] check reverts round edits and skips gate when path outside unitSuites changed', () => {
  const { repo, env, setGate, gateCount, cleanup } = setupFixture();
  try {
    const origSrc = readFileSync(join(repo.dir, 'src/a.mjs'), 'utf8');
    const origTest = readFileSync(join(repo.dir, 'test/unit/a.test.mjs'), 'utf8');

    setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 0, survived: 1 },
      survivors: [SURVIVOR_ARITH],
      cause: null,
      log: 'reports/m.log',
    });
    const openRes = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);
    assert.equal(gateCount(), 1);

    repo.write('src/a.mjs', 'export function a(n) { return 0; }\n');
    repo.write('test/unit/a.test.mjs', 'import { a } from "../../src/a.mjs";\n');

    const checkRes = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(checkRes.status, 3, `check failed: ${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Dispatch: S04']);

    assert.equal(readFileSync(join(repo.dir, 'src/a.mjs'), 'utf8'), origSrc);
    assert.equal(readFileSync(join(repo.dir, 'test/unit/a.test.mjs'), 'utf8'), origTest);
    assert.equal(gateCount(), 1, 'gate script must not run on scope-check failure');

    const phaseText = readFileSync(join(repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const s03 = cardSection(phaseText, 'S03');
    assert.ok(
      s03.includes('- **Outcome:** round 1 failed - changed src/a.mjs outside unitSuites'),
      `expected S03 scope-failure outcome:\n${s03.join('\n')}`,
    );
  } finally {
    cleanup();
  }
});

test('[R127-13] check stops and reverts all round changes when rerun breaks the Mutation Contract', () => {
  const { repo, env, setGate, cleanup } = setupFixture();
  try {
    setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 0, survived: 1 },
      survivors: [SURVIVOR_ARITH],
      cause: null,
      log: 'reports/m.log',
    });
    const openRes = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);

    const round1Test =
      'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => { assert.equal(a(1), 2); assert.equal(a(-1), 0); });\n';
    repo.write('test/unit/a.test.mjs', round1Test);

    const check1Res = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(check1Res.status, 3, `round 1 check failed: ${check1Res.stderr}`);
    assert.deepEqual(stdoutLines(check1Res.stdout), ['Dispatch: S04']);

    setGate(0, { files: ['src/a.mjs'], unitSuites: ['test/unit/**/*.test.mjs'], counts: { killed: 0, survived: 1 }, survivors: [SURVIVOR_ARITH], cause: null, log: 'reports/m.log' });
    const check2Res = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(check2Res.status, 1, `round 2 check should exit 1: ${check2Res.stderr}`);
    const out = stdoutLines(check2Res.stdout);
    assert.equal(out[0], 'Mutation stopped: gate script broke the Mutation Contract - exit 0 with survivors');
    assert.equal(gitStatus(repo.dir), '');

    const planText = readFileSync(join(repo.dir, '.workflow/plans/demo/plan.md'), 'utf8');
    assert.ok(planText.includes('- Next: gate P01'), `expected - Next: gate P01 in plan.md:\n${planText}`);
  } finally {
    cleanup();
  }
});

test('[R128-16] check keeps an edit inside a unit-suite directory sent without a trailing slash', () => {
  const { repo, env, setGate, cleanup } = setupFixture();
  try {
    const phaseFile = '.workflow/plans/demo/phase-01.md';
    const phase = readFileSync(join(repo.dir, phaseFile), 'utf8')
      .replaceAll('test/unit/a.test.mjs', 'tests/unit/total.test.mjs')
      .replaceAll('test/unit/', 'tests/unit/');
    repo.write(phaseFile, phase);
    repo.write('tests/unit/total.test.mjs', readFileSync(join(repo.dir, 'test/unit/a.test.mjs'), 'utf8'));
    rmSync(join(repo.dir, 'test'), { recursive: true });
    repo.commit('unit suite folder');

    setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['tests/unit'],
      counts: { killed: 0, survived: 1 },
      survivors: [{ ...SURVIVOR_COND, diff: 'n > 0 -> n >= 0' }],
      cause: null,
      log: 'reports/m.log',
    });
    const openRes = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);
    assert.deepEqual(stdoutLines(openRes.stdout), ['Dispatch: S03']);

    const editedTest =
      'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => { assert.equal(a(1), 2); assert.equal(a(0), 0); });\n';
    repo.write('tests/unit/total.test.mjs', editedTest);

    setGate(0, {
      files: ['src/a.mjs'],
      unitSuites: ['tests/unit'],
      counts: { killed: 1, survived: 0 },
      survivors: [],
      cause: null,
      log: 'reports/m.log',
    });
    const checkRes = runRound(repo.dir, ['check', 'demo', 'P01'], env);

    const phaseText = readFileSync(join(repo.dir, phaseFile), 'utf8');
    const s03 = cardSection(phaseText, 'S03');
    assert.ok(
      !s03.includes('- **Outcome:** round 1 failed - changed tests/unit/total.test.mjs outside unitSuites'),
      `unexpected scope failure in S03:\n${s03.join('\n')}`,
    );
    assert.equal(readFileSync(join(repo.dir, 'tests/unit/total.test.mjs'), 'utf8'), editedTest);
    assert.equal(checkRes.status, 4, `check failed: ${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Review: S03']);
  } finally {
    cleanup();
  }
});
