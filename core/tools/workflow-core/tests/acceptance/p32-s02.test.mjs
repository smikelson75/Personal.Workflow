import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const ROUND = 'core/skills/pull-work/scripts/mutation-round.mjs';
const RUN = 'core/skills/pull-work/scripts/mutation-run.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const UNIT_TEST = 'test/unit/a.test.mjs';

const BREACH = 'Mutation stopped: gate script broke the Mutation Contract - ';
const NO_DIFF_LINE = `${BREACH}survivor src/a.mjs:2:10:Cond has no diff`;
const CONTINUE = 'Continue: run /fake-mut in a fresh Conversation.';

function spawnScript(script, repoDir, args, extraEnv) {
  const env = { ...process.env, ...extraEnv };
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [join(repoRoot, script), ...args], {
    cwd: repoDir,
    encoding: 'utf8',
    env,
  });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

const runRound = (repoDir, args, env) => spawnScript(ROUND, repoDir, args, env);
const runGateCli = (repoDir, env) => spawnScript(RUN, repoDir, ['demo', 'P01'], env);

function stdoutLines(stdout) {
  const trimmed = stdout.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function gitStatus(repoDir) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: repoDir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git status failed: ${res.stderr}`);
  return res.stdout;
}

function hasCard(phaseText, id) {
  return phaseText.split(/\r?\n/).some((line) => line.startsWith(`## ${id} - `));
}

const readText = (repo, rel) => readFileSync(join(repo.dir, rel), 'utf8');

const GATE_SCRIPT = [
  "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
  "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
  'if (spec.payload && spec.payload.log) {',
  "  mkdirSync('reports', { recursive: true });",
  "  writeFileSync(spec.payload.log, 'fake mutation log\\n');",
  '}',
  'console.log(spec.raw !== undefined ? spec.raw : JSON.stringify(spec.payload));',
  'process.exit(spec.status);',
  '',
].join('\n');

function setupFixture() {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p32-s02-'));
  const responseFile = join(extDir, 'gate-response.json');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n');
  repo.write(
    UNIT_TEST,
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n',
  );
  const baseSha = repo.commit('base');

  repo.write(
    PLAN_FILE,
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
      '',
    ].join('\n'),
  );
  repo.write(
    PHASE_FILE,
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
      `- **Files:** create \`${UNIT_TEST}\``,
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
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  repo.commit('phase setup');

  const env = { GATE_RESPONSE_FILE: responseFile };

  function setGate(status, payload) {
    writeFileSync(responseFile, JSON.stringify({ status, payload }));
  }
  function setRawGate(status, raw) {
    writeFileSync(responseFile, JSON.stringify({ status, raw }));
  }
  function cleanup() {
    repo.cleanup();
    rmSync(extDir, { recursive: true, force: true });
  }

  return { repo, env, setGate, setRawGate, cleanup };
}

const COND = {
  id: 'src/a.mjs:2:10:Cond',
  file: 'src/a.mjs',
  line: 2,
  mutator: 'Cond',
  status: 'survived',
  diff: '-  return n > 0 ? n + 1 : 0;\n+  return true ? n + 1 : 0;',
};
const ARITH = {
  id: 'src/a.mjs:3:10:Arith',
  file: 'src/a.mjs',
  line: 3,
  mutator: 'Arith',
  status: 'survived',
  diff: 'n - 1',
};

function result(survivors, extra = {}) {
  return {
    files: ['src/a.mjs'],
    unitSuites: ['test/unit/**/*.test.mjs'],
    counts: { killed: 0, survived: survivors.length },
    survivors,
    cause: null,
    log: 'reports/m.log',
    ...extra,
  };
}

function withoutDiff(survivor) {
  const { diff, ...rest } = survivor;
  return rest;
}

function openRoundOne(fx) {
  fx.setGate(2, result([COND]));
  const res = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
  assert.equal(res.status, 3, `round 1 open failed: ${res.stdout}${res.stderr}`);
  assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S03']);
}

// Edits the unit suite and passes the checks, so the next gate run is the verdict's rerun.
function passChecks(fx, text) {
  fx.repo.write(UNIT_TEST, text);
  const res = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
  assert.equal(res.status, 4, `check failed: ${res.stdout}${res.stderr}`);
}

test('[R161-01] open stops on a survivor with no diff, with no Card and a clean tree', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    setGate(2, result([withoutDiff(COND)]));
    const phaseBefore = readText(repo, PHASE_FILE);
    const res = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(res.status, 1, `open should exit 1: ${res.stdout}${res.stderr}`);
    assert.equal(stdoutLines(res.stdout)[0], NO_DIFF_LINE);
    const phaseText = readText(repo, PHASE_FILE);
    assert.equal(hasCard(phaseText, 'S03'), false, 'no fix Card may exist');
    assert.equal(phaseText, phaseBefore);
    assert.ok(readText(repo, PLAN_FILE).split(/\r?\n/).includes('- Next: gate P01'));
    assert.equal(gitStatus(repo.dir), '');
  } finally {
    fx.cleanup();
  }
});

test('[R161-02] open stops on survivors with an empty unitSuites, with no Card and a clean tree', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    const three = [
      COND,
      ARITH,
      { ...ARITH, id: 'src/a.mjs:3:14:Arith', diff: 'n * 1' },
    ];
    setGate(2, result(three, { unitSuites: [] }));
    const res = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(res.status, 1, `open should exit 1: ${res.stdout}${res.stderr}`);
    assert.equal(stdoutLines(res.stdout)[0], `${BREACH}unitSuites is empty with survivors`);
    assert.equal(hasCard(readText(repo, PHASE_FILE), 'S03'), false, 'no fix Card may exist');
    assert.equal(gitStatus(repo.dir), '');
  } finally {
    fx.cleanup();
  }
});

test('[R161-03] verdict stops on a rerun survivor with an empty diff and reverts the unit suite', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    openRoundOne(fx);
    const headUnit = spawnSync('git', ['show', `HEAD:${UNIT_TEST}`], { cwd: repo.dir, encoding: 'utf8' }).stdout;
    passChecks(fx, `${headUnit}// round 1 edit\n`);

    setGate(2, result([COND, { ...ARITH, diff: '' }]));
    const res = runRound(repo.dir, ['verdict', 'demo', 'P01'], env);
    assert.equal(res.status, 1, `verdict should exit 1: ${res.stdout}${res.stderr}`);
    const first = stdoutLines(res.stdout)[0];
    assert.ok(first.startsWith('Mutation stopped: gate script broke the Mutation Contract - '), first);
    assert.ok(first.endsWith('survivor src/a.mjs:3:10:Arith has no diff'), first);
    assert.equal(hasCard(readText(repo, PHASE_FILE), 'S04'), false, 'no second fix Card may exist');
    assert.equal(readText(repo, UNIT_TEST), headUnit);
    assert.equal(gitStatus(repo.dir), '');
  } finally {
    fx.cleanup();
  }
});

test('[R126-16] verdict treats a breach found with an exit 1 rerun as a stop', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate } = fx;
    openRoundOne(fx);
    const headUnit = spawnSync('git', ['show', `HEAD:${UNIT_TEST}`], { cwd: repo.dir, encoding: 'utf8' }).stdout;
    passChecks(fx, `${headUnit}// round 1 edit\n`);

    setGate(1, result([withoutDiff(COND)], { cause: 'tool crashed', counts: { killed: 0, survived: 0 } }));
    const res = runRound(repo.dir, ['verdict', 'demo', 'P01'], env);
    assert.equal(res.status, 1, `verdict should exit 1: ${res.stdout}${res.stderr}`);
    assert.equal(stdoutLines(res.stdout)[0], NO_DIFF_LINE);
    assert.equal(hasCard(readText(repo, PHASE_FILE), 'S04'), false, 'no second round may open');
    assert.equal(readText(repo, UNIT_TEST), headUnit);
    assert.equal(gitStatus(repo.dir), '');
  } finally {
    fx.cleanup();
  }
});

test('[R127-16] mutation-run ends every breach stop with the Continue line', () => {
  const fx = setupFixture();
  try {
    const { repo, env, setGate, setRawGate } = fx;
    setGate(2, result([withoutDiff(COND)]));
    const res = runGateCli(repo.dir, env);
    assert.equal(res.status, 1, `exit: ${res.stdout}${res.stderr}`);
    assert.ok(existsSync(join(repo.dir, 'reports/m.log')), 'the gate script must have written the log');
    assert.deepEqual(stdoutLines(res.stdout), [NO_DIFF_LINE, 'Log: reports/m.log', CONTINUE]);

    setRawGate(2, 'not json at all');
    const bad = runGateCli(repo.dir, env);
    assert.equal(bad.status, 1, `exit: ${bad.stdout}${bad.stderr}`);
    assert.deepEqual(stdoutLines(bad.stdout), [`${BREACH}stdout is not one JSON line`, CONTINUE]);
  } finally {
    fx.cleanup();
  }
});

test('[R127-17] mutation-run ends a config or install stop with the Continue line', () => {
  const fx = setupFixture();
  try {
    const { repo, env } = fx;

    rmSync(join(repo.dir, 'mutation.workflow.json'));
    const missing = runGateCli(repo.dir, env);
    assert.equal(missing.status, 1, `${missing.stdout}${missing.stderr}`);
    assert.deepEqual(stdoutLines(missing.stdout), [
      'Mutation stopped: no Mutation Config at mutation.workflow.json',
      CONTINUE,
    ]);

    repo.write('mutation.workflow.json', '{"addon": "fake-mut", "args": "x"}\n');
    const invalid = runGateCli(repo.dir, env);
    assert.equal(invalid.status, 1, `${invalid.stdout}${invalid.stderr}`);
    const invalidLines = stdoutLines(invalid.stdout);
    assert.equal(invalidLines.length, 2, invalid.stdout);
    assert.ok(invalidLines[0].startsWith('Mutation stopped: Mutation Config is invalid - '), invalidLines[0]);
    assert.equal(invalidLines[1], CONTINUE);

    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    rmSync(join(repo.dir, '.github/skills/fake-mut'), { recursive: true, force: true });
    const missingAddon = runGateCli(repo.dir, env);
    assert.equal(missingAddon.status, 1, `${missingAddon.stdout}${missingAddon.stderr}`);
    assert.deepEqual(stdoutLines(missingAddon.stdout), [
      "Mutation stopped: add-on 'fake-mut' is not installed",
      CONTINUE,
    ]);
  } finally {
    fx.cleanup();
  }
});
