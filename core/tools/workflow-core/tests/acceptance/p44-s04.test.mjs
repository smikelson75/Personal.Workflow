import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const UNIT_SUITE = 'test/unit/a.test.mjs';

const STOP_LINES = ['Lint stopped: acme tool is not installed', 'Continue: run /acme-lint in a fresh Conversation.'];

const GATE_BODY = `
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(process.env.FAKE_GATE_CFG, 'utf8'));
mkdirSync('reports', { recursive: true });
writeFileSync(cfg.payload.log, 'native gate log\\n');
console.log(JSON.stringify(cfg.payload));
process.exit(cfg.exitCode);
`;

// The synthetic lint script; its outcome is read from a file outside the repository.
const lintBody = (resultFile) => `
import { existsSync, readFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const paths = argv.slice(argv.indexOf('--') + 1);
const { cause } = JSON.parse(readFileSync(${JSON.stringify(resultFile)}, 'utf8'));
const files = cause === null ? paths.filter((p) => p.endsWith('.mjs') && existsSync(p)) : [];
console.log(JSON.stringify({ files, errors: [], unformatted: [], exceptions: [], settings: [], cause }));
process.exit(cause === null ? 0 : 1);
`;

const SURVIVORS = [
  { id: 'src/a.mjs:2:10:Cond', file: 'src/a.mjs', line: 2, mutator: 'Cond', status: 'survived', diff: 'true' },
  { id: 'src/a.mjs:6:10:Arith', file: 'src/a.mjs', line: 6, mutator: 'Arith', status: 'survived', diff: 'a + b' },
];

function setupFixture({ lintConfig = true } = {}) {
  const repo = tempRepo();
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p44-s04-'));
  const gateFile = join(extDir, 'gate.json');
  const lintFile = join(extDir, 'lint.json');
  const setLint = (cause) => writeFileSync(lintFile, JSON.stringify({ cause }));
  setLint(null);
  writeFileSync(
    gateFile,
    JSON.stringify({
      exitCode: 2,
      payload: {
        files: ['src/a.mjs'],
        unitSuites: ['test/unit/**/*.test.mjs'],
        counts: { killed: 1, survived: 2 },
        survivors: SURVIVORS,
        cause: null,
        log: 'reports/m.log',
      },
    }),
  );

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack, acme-stack\n');
  repo.write(
    'src/a.mjs',
    'export function sign(n) {\n  return n > 0 ? 1 : 0;\n}\n\nexport function diff(a, b) {\n  return a - b;\n}\n',
  );
  repo.write(
    UNIT_SUITE,
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { sign } from "../../src/a.mjs";\ntest("sign", () => { assert.equal(sign(1), 1); });\n',
  );
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_BODY);
  if (lintConfig) repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
  repo.write('.github/skills/acme-lint/SKILL.md', '# acme-lint\n\n- **Lint stack:** acme-stack\n');
  repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintBody(lintFile));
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
      '| Card | Title | Status |',
      '| --- | --- | --- |',
      '| S01 | First slice | completed |',
      '',
    ].join('\n'),
  );
  repo.write(
    PHASE_FILE,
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
      '- **Depends on:** none',
      '- **Tier:** junior',
      '- **Review:** none',
      `- **Files:** edit \`src/a.mjs\`; edit \`${UNIT_SUITE}\``,
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '',
    ].join('\n'),
  );
  repo.commit('phase setup');

  const env = { ...process.env, FAKE_GATE_CFG: gateFile };
  delete env.WORKFLOW_HOME;

  return {
    repo,
    setLint,
    run(args) {
      const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
        cwd: repo.dir,
        encoding: 'utf8',
        env,
      });
      return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
    },
    read(rel) {
      return readFileSync(join(repo.dir, rel), 'utf8');
    },
    cleanup() {
      repo.cleanup();
      rmSync(extDir, { recursive: true, force: true });
    },
  };
}

function outLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function git(dir, args) {
  const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

const gitStatus = (dir) => git(dir, ['status', '--porcelain']).trim();

test('[R193-21] open with an unusable lint setup stops with the Lint stopped lines and adds no fix Card', () => {
  const fx = setupFixture();
  try {
    fx.setLint('acme tool is not installed');
    const phaseBefore = fx.read(PHASE_FILE);
    const planBefore = fx.read(PLAN_FILE);

    const res = fx.run(['open', 'demo', 'P01']);

    assert.equal(res.status, 1, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.deepEqual(outLines(res.stdout), STOP_LINES);
    assert.equal(fx.read(PHASE_FILE), phaseBefore);
    assert.equal(fx.read(PLAN_FILE), planBefore);
    assert.equal(gitStatus(fx.repo.dir), '');
  } finally {
    fx.cleanup();
  }
});

test('[R193-22] fail with a lint setup that became unusable reverts the round and stops', () => {
  const fx = setupFixture();
  try {
    const suiteBefore = fx.read(UNIT_SUITE);
    const phaseBefore = fx.read(PHASE_FILE);
    const planBefore = fx.read(PLAN_FILE);

    const opened = fx.run(['open', 'demo', 'P01']);
    assert.equal(opened.status, 3, `open failed: ${opened.stdout}\n${opened.stderr}`);

    fx.repo.write(UNIT_SUITE, `${suiteBefore}test("zero", () => { assert.equal(sign(0), 0); });\n`);
    fx.setLint('acme tool is not installed');

    const res = fx.run(['fail', 'demo', 'P01', '--reason', 'lint miss']);

    assert.equal(res.status, 1, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.deepEqual(outLines(res.stdout), STOP_LINES);
    assert.deepEqual(outLines(res.stdout).filter((line) => line.startsWith('Dispatch:')), []);
    assert.equal(fx.read(UNIT_SUITE), suiteBefore);
    assert.equal(fx.read(PHASE_FILE), phaseBefore);
    assert.equal(fx.read(PLAN_FILE), planBefore);
    git(fx.repo.dir, ['diff', '--exit-code', 'HEAD', '--', UNIT_SUITE, PLAN_FILE, PHASE_FILE]);
    assert.equal(gitStatus(fx.repo.dir), '');
  } finally {
    fx.cleanup();
  }
});

test('[R193-23] open and fail still dispatch with a usable lint setup and with no Lint Config', () => {
  for (const lintConfig of [true, false]) {
    const label = lintConfig ? 'usable lint setup' : 'no lint.workflow.json';
    const fx = setupFixture({ lintConfig });
    try {
      const opened = fx.run(['open', 'demo', 'P01']);
      assert.equal(opened.status, 3, `${label}: ${opened.stdout}\n${opened.stderr}`);
      assert.deepEqual(outLines(opened.stdout), ['Dispatch: S02'], label);

      const failed = fx.run(['fail', 'demo', 'P01', '--reason', 'lint miss']);
      assert.equal(failed.status, 3, `${label}: ${failed.stdout}\n${failed.stderr}`);
      assert.deepEqual(outLines(failed.stdout), ['Dispatch: S03'], label);
    } finally {
      fx.cleanup();
    }
  }
});
