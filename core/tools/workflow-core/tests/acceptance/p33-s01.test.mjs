import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const RUN = join(repoRoot, 'core', 'skills', 'pull-work', 'scripts', 'mutation-run.mjs');
const CHECK = join(repoRoot, 'core', 'skills', 'work-planner', 'scripts', 'mutation-check.mjs');
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const INITIAL_A =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n';
const INVALID_LINE = 'Mutation stopped: Mutation Config is invalid - waiverCap must be an integer >= 0';

function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  if (!('WORKFLOW_HOME' in extra)) delete env.WORKFLOW_HOME;
  return env;
}

function runNode(script, cwd, args = [], extraEnv = {}) {
  const res = spawnSync(process.execPath, [script, ...args], { cwd, encoding: 'utf8', env: cleanEnv(extraEnv) });
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

function stdoutLines(stdout) {
  const trimmed = stdout.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function setupFixture(configText) {
  const repo = tempRepo();
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p33-s01-'));
  const responseFile = join(extDir, 'gate-response.json');
  const runLog = join(extDir, 'gate-runs.log');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n');
  repo.write('test/unit/a.test.mjs', INITIAL_A);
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
      ...[1, 2].flatMap((n) => [
        `## S0${n} - Slice ${n}`,
        '',
        '- **Kind:** build',
        `- **Goal:** Slice ${n}`,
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
  repo.write('mutation.workflow.json', configText);
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      "appendFileSync(process.env.GATE_RUN_LOG, 'ran\\n');",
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

  const env = { GATE_RESPONSE_FILE: responseFile, GATE_RUN_LOG: runLog };

  function setGate(status, payload) {
    writeFileSync(responseFile, JSON.stringify({ status, payload }));
  }

  function cleanup() {
    repo.cleanup();
    rmSync(extDir, { recursive: true, force: true });
  }

  return { repo, env, setGate, runLog, cleanup };
}

function result(survivors) {
  return {
    files: ['src/a.mjs'],
    unitSuites: ['test/unit/**/*.test.mjs'],
    counts: { killed: 0, survived: survivors.length, noCoverage: 0 },
    survivors,
    cause: null,
    log: 'reports/m.log',
  };
}

test('[R126-17] mutation-run stops on an invalid waiverCap before the gate script runs', () => {
  const values = [-1, '5', 2.5, null, true];
  for (const value of values) {
    const fx = setupFixture(`${JSON.stringify({ addon: 'fake-mut', waiverCap: value })}\n`);
    try {
      fx.setGate(0, { ...result([]), log: null });
      const res = runNode(RUN, fx.repo.dir, ['demo', 'P01'], fx.env);
      const label = `waiverCap ${JSON.stringify(value)}`;
      assert.equal(res.status, 1, `${label}: ${res.stdout}${res.stderr}`);
      assert.equal(stdoutLines(res.stdout)[0], INVALID_LINE, label);
      assert.equal(existsSync(fx.runLog), false, `${label}: gate script ran`);
    } finally {
      fx.cleanup();
    }
  }

  const fx = setupFixture('{"addon": "none", "waiverCap": -1}\n');
  try {
    fx.setGate(0, { ...result([]), log: null });
    const res = runNode(RUN, fx.repo.dir, ['demo', 'P01'], fx.env);
    assert.equal(res.status, 1, `${res.stdout}${res.stderr}`);
    assert.equal(stdoutLines(res.stdout)[0], INVALID_LINE);
    assert.equal(existsSync(fx.runLog), false, 'gate script ran');
  } finally {
    fx.cleanup();
  }
});

test('[R17-23] mutation-check --record-none keeps a valid waiverCap', () => {
  const repo = tempRepo();
  try {
    repo.write('mutation.workflow.json', '{"addon": "fake-mut", "args": ["--x"], "waiverCap": 5}\n');
    const res = runNode(CHECK, repo.dir, ['--record-none']);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.equal(readFileSync(join(repo.dir, 'mutation.workflow.json'), 'utf8'), '{"addon": "none", "waiverCap": 5}\n');

    const plain = runNode(CHECK, repo.dir);
    assert.equal(plain.status, 0, `${plain.stdout}${plain.stderr}`);
    assert.ok(stdoutLines(plain.stdout).includes('mutation: none'), `stdout: ${plain.stdout}`);
  } finally {
    repo.cleanup();
  }
});

test('[R17-24] mutation-check warns on an invalid waiverCap and --record-none drops it', () => {
  const repo = tempRepo();
  try {
    repo.write('mutation.workflow.json', '{"addon": "fake-mut", "waiverCap": -1}\n');
    const res = runNode(CHECK, repo.dir);
    assert.equal(res.status, 3, `${res.stdout}${res.stderr}`);
    assert.equal(
      stdoutLines(res.stdout)[0],
      'warning: mutation: Mutation Config is invalid - waiverCap must be an integer >= 0',
    );

    const rec = runNode(CHECK, repo.dir, ['--record-none']);
    assert.equal(rec.status, 0, `${rec.stdout}${rec.stderr}`);
    assert.equal(readFileSync(join(repo.dir, 'mutation.workflow.json'), 'utf8'), '{"addon": "none"}\n');
  } finally {
    repo.cleanup();
  }
});
