import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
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

function gitStatus(repoDir) {
  const res = spawnSync('git', ['status', '--porcelain'], {
    cwd: repoDir,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `git status failed: ${res.stderr}`);
  return res.stdout.trim();
}

function setupFixture() {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p29-s02-'));
  const responseFile = join(extDir, 'gate-response.json');
  const countFile = join(extDir, 'gate-count.txt');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  // Lines 4 to 12, so that the survivor line 9 exists.
  const pad = Array.from({ length: 9 }, (_, i) => `export const k${i + 4} = ${i + 4};\n`).join('');
  repo.write('src/a.mjs', `export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n${pad}`);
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
      `- Phase base: \`${emptyBase}\``,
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

function readPhase(repo) {
  return readFileSync(join(repo.dir, PHASE_FILE), 'utf8');
}

function hasCard(phaseText, id) {
  return phaseText.split(/\r?\n/).some((line) => line.startsWith(`## ${id} - `) || line === `## ${id}`);
}

// Opens the fix round (Card S08), edits `path`, and passes the checks, so the round waits for the verdict.
function reachReview(fx, path, text) {
  fx.setGate(2, SURVIVING);
  const openRes = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
  assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);
  assert.deepEqual(stdoutLines(openRes.stdout), ['Dispatch: S08']);
  fx.repo.write(path, text);
  const res = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
  assert.equal(res.status, 4, `check failed: ${res.stdout}${res.stderr}`);
  assert.deepEqual(stdoutLines(res.stdout), ['Review: S08']);
}

test('[R155-01] verdict reverts the round and ends the step when the rerun exits 1 without a breach', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    reachReview(fx, 'test/unit/b.test.mjs', `${INITIAL_B}// round edit\n`);

    setGate(1, exit1('4 mutants errored at runtime'));
    const res = runRound(repo.dir, ['verdict', 'demo', 'P01'], env);
    assert.equal(res.status, 0, `verdict should exit 0: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), [
      "Mutation rerun failed: 4 mutants errored at runtime - the round's tests were reverted",
      'Mutation: fake-mut - 1 files, 0 killed, 1 unproven survivors, score 0.0% on changed lines',
      'Mutation log: reports/m.log',
      'Mutation fix round: closed 0 of 1 survivors, 0 equivalents',
      'Commit: docs(demo): record P01 mutation round',
    ]);

    assert.equal(readFileSync(join(repo.dir, 'test/unit/b.test.mjs'), 'utf8'), INITIAL_B);
    assert.equal(readFileSync(join(repo.dir, 'test/unit/a.test.mjs'), 'utf8'), INITIAL_A);
    assert.match(readFileSync(join(repo.dir, PLAN_FILE), 'utf8'), /^\|\s*S08\s*\|.*\|\s*completed\s*\|$/m);
    assert.equal(hasCard(readPhase(repo), 'S09'), false, 'no second fix Card may exist');
  } finally {
    fx.cleanup();
  }
});

test('[Q-no-wiped-tests] a rerun exit 1 keeps a unit-suite edit made before the round', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    const beforeRound = `${INITIAL_A}// edit from before the round\n`;
    repo.write('test/unit/a.test.mjs', beforeRound);
    reachReview(fx, 'test/unit/b.test.mjs', `${INITIAL_B}// round edit\n`);

    setGate(1, exit1('4 mutants errored at runtime'));
    const res = runRound(repo.dir, ['verdict', 'demo', 'P01'], env);
    assert.equal(res.status, 0, `verdict should exit 0: ${res.stdout}${res.stderr}`);

    assert.equal(readFileSync(join(repo.dir, 'test/unit/a.test.mjs'), 'utf8'), beforeRound);
    assert.equal(readFileSync(join(repo.dir, 'test/unit/b.test.mjs'), 'utf8'), INITIAL_B);
    const status = gitStatus(repo.dir).split(/\r?\n/).map((l) => l.trim());
    assert.ok(
      status.some((l) => l === 'M test/unit/a.test.mjs'),
      `git status must list test/unit/a.test.mjs:\n${status.join('\n')}`,
    );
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

test('[R155-04] verdict stops on a contract breach in the rerun', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    reachReview(fx, 'test/unit/b.test.mjs', `${INITIAL_B}// round edit\n`);

    setGate(0, { ...SURVIVING, counts: { killed: 0, survived: 1 }, survivors: [SURVIVOR_ARITH] });
    const res = runRound(repo.dir, ['verdict', 'demo', 'P01'], env);
    assert.equal(res.status, 1, `verdict should exit 1: ${res.stdout}${res.stderr}`);
    assert.equal(
      stdoutLines(res.stdout)[0],
      'Mutation stopped: gate script broke the Mutation Contract - exit 0 with survivors',
    );
    assert.equal(hasCard(readPhase(repo), 'S09'), false, 'S09 must not exist');
    assert.equal(gitStatus(repo.dir), '');
  } finally {
    fx.cleanup();
  }
});
