import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const LINE_SEPARATOR = String.fromCharCode(0x2028);
const PLAN = '.workflow/plans/demo/plan.md';
const UNIT_SUITE = 'test/unit/a.test.mjs';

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
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
}

// Splits on LF and CRLF only, so a line holding U+2028 stays whole.
function outputLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function survivor(line, mutator, diff) {
  return { id: `src/a.mjs:${line}:3:${mutator}`, file: 'src/a.mjs', line, mutator, status: 'survived', diff };
}

// A phase at its Gate whose fake add-on exits 2 with the same survivors on every run.
function setupFixture({ survivors, nextLine = '- Next: gate P01' }) {
  const stateDir = mkdtempSync(join(tmpdir(), 'wfcore-gate-'));
  const stateFile = join(stateDir, 'gate-state.json');
  writeFileSync(
    stateFile,
    JSON.stringify({
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 1, survived: survivors.length },
      survivors,
      cause: null,
      log: 'reports/m.log',
    }),
  );

  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write(
    'src/a.mjs',
    [
      'export function calc(n) {',
      '  if (n === 0) return 0;',
      '  if (n > 100) return 100;',
      '  if (n < -100) return -100;',
      '  return n + 1;',
      '}',
      '',
    ].join('\n'),
  );
  repo.write(
    UNIT_SUITE,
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
    PLAN,
    [
      '# Demo plan',
      '',
      '- Spec: [demo-spec.md](../../specs/demo-spec.md)',
      '- Lane: standard',
      nextLine,
      `- Tests locked: \`${baseSha}\``,
      '- Oracle: `tests/acceptance`',
      `- Phase base: \`${emptyBase}\``,
      `- Reconciled: \`${baseSha}\``,
      '',
      '## P01 slices',
      '',
      '| ID | Title | Status |',
      '| --- | --- | --- |',
      '| S01 | First slice | completed |',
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
      '- **Depends on:** none',
      '- **Tier:** senior',
      '- **Review:** none',
      '- **Files:** edit `src/a.mjs`',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '',
    ].join('\n'),
  );
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      'const payload = JSON.parse(readFileSync(process.env.FAKE_GATE_STATE, "utf8"));',
      "mkdirSync('reports', { recursive: true });",
      "writeFileSync(payload.log, 'native log\\n');",
      'console.log(JSON.stringify(payload));',
      'process.exit(2);',
      '',
    ].join('\n'),
  );
  repo.commit('phase setup');

  return {
    repo,
    env: { FAKE_GATE_STATE: stateFile },
    read: (path) => readFileSync(join(repo.dir, path), 'utf8'),
    cleanup() {
      repo.cleanup();
      rmSync(stateDir, { recursive: true, force: true });
    },
  };
}

test('[R129-13] a confirmed reason holding U+2028 is saved and printed whole', () => {
  const equivalents = [
    [survivor(2, 'ConditionalExpression', 'false'), 'calc(0) falls through to the same value'],
    [survivor(3, 'EqualityOperator', 'n >= 100'), `100 is returned${LINE_SEPARATOR}by both forms`],
    [survivor(4, 'EqualityOperator', 'n <= -100'), '-100 is returned by both forms'],
    [survivor(5, 'ArithmeticOperator', 'n - -1'), 'subtracting -1 adds 1'],
  ];
  const fx = setupFixture({ survivors: equivalents.map(([s]) => s) });
  try {
    const openRes = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
    assert.equal(openRes.status, 3, `open failed (${openRes.status}): ${openRes.stderr}`);

    const claims = equivalents.flatMap(([s, reason]) => ['--claim', `${s.id}=${reason}`]);
    const checkRes = runRound(fx.repo.dir, ['check', 'demo', 'P01', ...claims], fx.env);
    assert.equal(checkRes.status, 4, `check failed (${checkRes.status}): ${checkRes.stderr}`);

    const confirmed = equivalents.flatMap(([s, reason]) => ['--confirmed', `${s.id}=${reason}`]);
    const res = runRound(fx.repo.dir, ['verdict', 'demo', 'P01', ...confirmed], fx.env);

    assert.equal(res.status, 0, `verdict failed:\n${res.stdout}${res.stderr}`);
    const out = outputLines(res.stdout);
    assert.deepEqual(
      out.filter((line) => line.startsWith('Equivalent: ')).sort(),
      equivalents.map(([s, reason]) => `Equivalent: ${s.id} - ${reason}`).sort(),
    );
    assert.ok(out.every((line) => !line.startsWith('Question:')), res.stdout);
    const { waivers } = JSON.parse(fx.read('.workflow/mutation-waivers.json'));
    assert.deepEqual(
      waivers.map((waiver) => waiver.reason).sort(),
      equivalents.map(([, reason]) => reason).sort(),
    );
    assert.match(fx.read(PLAN), /^\|\s*S02\s*\|.*\|\s*completed\s*\|$/m);
  } finally {
    fx.cleanup();
  }
});

test('[R128-19] a failed round leaves a Next line that holds U+2028 as it was', () => {
  const nextLine = `- Next: gate P01 (retry the run${LINE_SEPARATOR}trailing note)`;
  const fx = setupFixture({ survivors: [survivor(2, 'ConditionalExpression', 'false')], nextLine });
  try {
    const openRes = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
    assert.equal(openRes.status, 3, `open failed (${openRes.status}): ${openRes.stderr}`);

    const res = runRound(fx.repo.dir, ['fail', 'demo', 'P01', '--reason', 'card stopped'], fx.env);
    assert.equal(res.status, 0, `fail should end the round (${res.status}): ${res.stderr}`);

    const planText = fx.read(PLAN);
    const nextLines = planText.split(/\r?\n/).filter((line) => line.startsWith('- Next:'));
    assert.deepEqual(nextLines, [nextLine]);
    assert.match(planText, /^\|\s*S02\s*\|.*\|\s*completed\s*\|$/m);
    assert.ok(!planText.includes('blocked'), `nothing may be blocked:\n${planText}`);
  } finally {
    fx.cleanup();
  }
});
