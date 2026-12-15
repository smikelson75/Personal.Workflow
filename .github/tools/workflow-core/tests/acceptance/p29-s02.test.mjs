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
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p29-s02-'));
  const responseFile = join(extDir, 'gate-response.json');
  const countFile = join(extDir, 'gate-count.txt');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n');
  repo.write(
    'test/unit/a.test.mjs',
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n',
  );
  repo.write('test/unit/b.test.mjs', 'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("b", () => assert.equal(1, 1));\n');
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
      ...[3, 4, 5, 6, 7].map((n) => `| S0${n} | Extra ${n} | completed |`),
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
      ...[3, 4, 5, 6, 7].flatMap((n) => [
        `## S0${n} - Extra ${n}`,
        '',
        '- **Kind:** build',
        `- **Goal:** Extra ${n}`,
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
      ]),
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

const SURVIVOR_ARITH = {
  id: 'src/a.mjs:9:2:Arith',
  file: 'src/a.mjs',
  line: 9,
  mutator: 'Arith',
  status: 'survived',
  diff: 'n - 1',
};

const INITIAL_A = readInitial();
const INITIAL_B = 'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("b", () => assert.equal(1, 1));\n';
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';
const PLAN_FILE = '.workflow/plans/demo/plan.md';

function readInitial() {
  return 'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n';
}

const SURVIVING = {
  files: ['src/a.mjs'],
  unitSuites: ['test/unit/**/*.test.mjs'],
  counts: { killed: 0, survived: 1 },
  survivors: [SURVIVOR_ARITH],
  cause: null,
  log: 'reports/m.log',
};

function exit1(cause) {
  return {
    files: [],
    unitSuites: [],
    counts: { killed: 0, survived: 0 },
    survivors: [],
    cause,
    log: 'reports/m.log',
  };
}

function field(section, name) {
  const idx = section.findIndex((line) => line.startsWith(`- **${name}:**`));
  assert.notEqual(idx, -1, `missing field ${name} in:\n${section.join('\n')}`);
  const subs = [];
  for (let i = idx + 1; i < section.length && section[i].startsWith('  - '); i += 1) subs.push(section[i]);
  return { line: section[idx], subs };
}

function readPhase(repo) {
  return readFileSync(join(repo.dir, PHASE_FILE), 'utf8');
}

function hasCard(phaseText, id) {
  return phaseText.split(/\r?\n/).some((line) => line.startsWith(`## ${id} - `) || line === `## ${id}`);
}

// Opens the mutation round (Card S08) and fails it with an unclaimed survivor, keeping an edit to a.test.mjs.
function runRoundOne(fx) {
  fx.setGate(2, SURVIVING);
  const openRes = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
  assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);
  assert.deepEqual(stdoutLines(openRes.stdout), ['Dispatch: S08']);
  const round1 = `${INITIAL_A}// round 1 edit\n`;
  fx.repo.write('test/unit/a.test.mjs', round1);
  const res = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
  assert.equal(res.status, 3, `round 1 check failed: ${res.stdout}${res.stderr}`);
  assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S09']);
  return round1;
}

function runRoundTwo(fx) {
  const round2 = `${INITIAL_B}// round 2 edit\n`;
  fx.repo.write('test/unit/b.test.mjs', round2);
  const res = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
  assert.equal(res.status, 3, `round 2 check failed: ${res.stdout}${res.stderr}`);
  assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S10']);
}

test('[R155-01] check fails the round and opens the next Card when the rerun exits 1 without a breach', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    runRoundOne(fx);
    const round1 = `${INITIAL_A}// round 1 edit\n`;
    repo.write('test/unit/b.test.mjs', `${INITIAL_B}// round 2 edit\n`);

    const beforePhase = readPhase(repo);
    const s09Before = cardSection(beforePhase, 'S09');
    const baseTree = field(s09Before, 'Round base').line.match(/`([^`]+)`/)[1];

    setGate(1, exit1('4 mutants errored at runtime'));
    const res = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(res.status, 3, `check should exit 3: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S10']);

    const atBase = spawnSync('git', ['show', `${baseTree}:test/unit/b.test.mjs`], { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(atBase.status, 0, atBase.stderr);
    assert.equal(readFileSync(join(repo.dir, 'test/unit/b.test.mjs'), 'utf8'), atBase.stdout);
    assert.equal(readFileSync(join(repo.dir, 'test/unit/b.test.mjs'), 'utf8'), INITIAL_B);
    assert.equal(readFileSync(join(repo.dir, 'test/unit/a.test.mjs'), 'utf8'), round1);

    const phaseText = readPhase(repo);
    const s09 = cardSection(phaseText, 'S09');
    assert.ok(
      s09.includes('- **Outcome:** round 2 failed - gate rerun exited 1'),
      `expected round 2 failed outcome:\n${s09.join('\n')}`,
    );
    const s10 = cardSection(phaseText, 'S10');
    const crit = field(s10, 'Critique');
    assert.equal(crit.line, '- **Critique:**');
    assert.deepEqual(crit.subs, ['  - Mutation stopped: 4 mutants errored at runtime']);
    assert.deepEqual(field(s10, 'Targets').subs, field(s09, 'Targets').subs);
    assert.ok(field(s10, 'Targets').subs.length > 0);
  } finally {
    fx.cleanup();
  }
});

test('[Q-no-wiped-tests] a retried exit 1 round keeps earlier rounds unit-suite edits', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    const round1 = runRoundOne(fx);
    repo.write('test/unit/b.test.mjs', `${INITIAL_B}// round 2 edit\n`);
    setGate(1, exit1('4 mutants errored at runtime'));
    const res = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(res.status, 3, `check should exit 3: ${res.stdout}${res.stderr}`);

    assert.equal(readFileSync(join(repo.dir, 'test/unit/a.test.mjs'), 'utf8'), round1);
    const status = gitStatus(repo.dir).split(/\r?\n/).map((l) => l.trim());
    assert.ok(
      status.some((l) => l === 'M test/unit/a.test.mjs'),
      `git status must list test/unit/a.test.mjs:\n${status.join('\n')}`,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R128-17] check retries a first-round rerun exit 1 as round 2 of 3', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    setGate(2, SURVIVING);
    const openRes = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);
    assert.deepEqual(stdoutLines(openRes.stdout), ['Dispatch: S08']);
    repo.write('test/unit/a.test.mjs', `${INITIAL_A}// round 1 edit\n`);

    setGate(1, exit1('incomplete run'));
    const res = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(res.status, 3, `check should exit 3: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S09']);
    const s09 = cardSection(readPhase(repo), 'S09');
    assert.ok(
      s09.includes('- **Restores:** mutation - round 2 of 3'),
      `expected round 2 of 3 in S09:\n${s09.join('\n')}`,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R155-02] check exhausts on a round 3 rerun exit 1 and reverts every unit-suite edit', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    runRoundOne(fx);
    runRoundTwo(fx);
    repo.write('test/unit/a.test.mjs', `${INITIAL_A}// round 3 edit\n`);

    setGate(1, exit1('4 mutants errored at runtime'));
    const res = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(res.status, 5, `check should exit 5: ${res.stdout}${res.stderr}`);
    const out = stdoutLines(res.stdout);
    assert.equal(out[out.length - 1], 'Continue: run /work-planner demo in a fresh Conversation.');

    const phaseText = readPhase(repo);
    assert.equal(hasCard(phaseText, 'S11'), false, 'S11 must not exist');
    const s10 = cardSection(phaseText, 'S10');
    const diagnosis = s10.find((line) => line.startsWith('- **Diagnosis:**'));
    assert.ok(diagnosis, `expected Diagnosis in S10:\n${s10.join('\n')}`);
    assert.ok(
      diagnosis.includes('last critique: Mutation stopped: 4 mutants errored at runtime'),
      `Diagnosis: ${diagnosis}`,
    );
    const planText = readFileSync(join(repo.dir, PLAN_FILE), 'utf8');
    assert.ok(planText.split(/\r?\n/).includes('- Next: blocked S10'), `plan.md:\n${planText}`);

    assert.equal(readFileSync(join(repo.dir, 'test/unit/a.test.mjs'), 'utf8'), INITIAL_A);
    assert.equal(readFileSync(join(repo.dir, 'test/unit/b.test.mjs'), 'utf8'), INITIAL_B);
    const unitStatus = spawnSync('git', ['status', '--porcelain', '--', 'test/unit'], { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(unitStatus.stdout.trim(), '');
  } finally {
    fx.cleanup();
  }
});

test('[R155-03] open stops when the first gate run exits 1', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    const before = readPhase(repo);
    setGate(1, exit1('fake-mut is not installed'));
    const res = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(res.status, 1, `open should exit 1: ${res.stdout}${res.stderr}`);
    assert.equal(stdoutLines(res.stdout)[0], 'Mutation stopped: fake-mut is not installed');
    assert.equal(readPhase(repo), before);
    assert.equal(gitStatus(repo.dir), '');
  } finally {
    fx.cleanup();
  }
});

test('[R155-04] check stops on a contract breach in a fix round', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    runRoundOne(fx);
    repo.write('test/unit/b.test.mjs', `${INITIAL_B}// round 2 edit\n`);

    setGate(0, { ...SURVIVING, counts: { killed: 0, survived: 1 }, survivors: [SURVIVOR_ARITH] });
    const res = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(res.status, 1, `check should exit 1: ${res.stdout}${res.stderr}`);
    assert.equal(
      stdoutLines(res.stdout)[0],
      'Mutation stopped: gate script broke the Mutation Contract - exit 0 with survivors',
    );
    assert.equal(hasCard(readPhase(repo), 'S10'), false, 'S10 must not exist');
    const outside = gitStatus(repo.dir)
      .split(/\r?\n/)
      .filter((l) => l.trim() !== '')
      .map((l) => l.slice(3).trim())
      .filter((p) => !p.startsWith('.workflow/plans/demo/'));
    assert.deepEqual(outside, []);
  } finally {
    fx.cleanup();
  }
});
