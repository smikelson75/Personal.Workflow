import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const SURVIVOR_ID = 'src/a.mjs:9:2:Arith';
const INITIAL_UNIT_TEST = [
  "import assert from 'node:assert/strict';",
  "import { test } from 'node:test';",
  "import { add } from '../../src/a.mjs';",
  '',
  "test('adds', () => {",
  '  assert.equal(add(1, 2), 3);',
  '});',
  '',
].join('\n');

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

function outputLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function gitStatusPaths(repoDir) {
  const res = spawnSync('git', ['status', '--porcelain'], {
    cwd: repoDir,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `git status failed: ${res.stderr}`);
  return outputLines(res.stdout).map((line) => line.slice(3).trim());
}

function cardSection(phaseText, id) {
  const lines = phaseText.split(/\r?\n/);
  let current = null;
  for (const line of lines) {
    if (/^## /.test(line)) {
      if (current !== null) return current;
      if (line.startsWith(`## ${id} - `)) current = [];
    } else if (current !== null) {
      current.push(line);
    }
  }
  return current;
}

function writeGateState(stateFile, { exitCode = 2, logContent = 'native log line\n' } = {}) {
  const payload = {
    files: ['src/a.mjs'],
    unitSuites: ['test/unit/**/*.test.mjs'],
    counts: { killed: 1, survived: 1 },
    survivors: [
      {
        id: SURVIVOR_ID,
        file: 'src/a.mjs',
        line: 9,
        mutator: 'Arith',
        status: 'survived',
        diff: 'n - 1',
      },
    ],
    cause: null,
    log: 'reports/m.log',
  };
  writeFileSync(stateFile, JSON.stringify({ exitCode, payload, logContent }));
}

function setupFixture() {
  const stateDir = mkdtempSync(join(tmpdir(), 'wfcore-gate-'));
  const stateFile = join(stateDir, 'gate-state.json');
  writeGateState(stateFile);

  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', 'export function add(a, b) {\n  return a + b;\n}\n');
  repo.write('test/unit/a.test.mjs', INITIAL_UNIT_TEST);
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
      '| ID | Title | Status |',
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
      '- **Depends on:** none',
      '- **Tier:** senior',
      '- **Review:** none',
      '- **Files:** edit `src/a.mjs`',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '',
      '## S02 - Second slice',
      '',
      '- **Kind:** build',
      '- **Goal:** Second slice',
      '- **Depends on:** S01',
      '- **Tier:** senior',
      '- **Review:** none',
      '- **Files:** edit `test/unit/a.test.mjs`',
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
      'const state = JSON.parse(readFileSync(process.env.FAKE_GATE_STATE, "utf8"));',
      'if (state.payload.log) {',
      "  mkdirSync('reports', { recursive: true });",
      "  writeFileSync(state.payload.log, state.logContent ?? 'native log\\n');",
      '}',
      'console.log(JSON.stringify(state.payload));',
      'process.exit(state.exitCode);',
      '',
    ].join('\n'),
  );
  repo.commit('phase setup');

  return {
    repo,
    env: { FAKE_GATE_STATE: stateFile },
    cleanup() {
      repo.cleanup();
      rmSync(stateDir, { recursive: true, force: true });
    },
  };
}

test('[R128-08] mutation-round fail reverts only open round changes and starts next round', () => {
  const fx = setupFixture();
  try {
    const openRes = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
    assert.equal(openRes.status, 3, `open failed (${openRes.status}): ${openRes.stderr}`);
    assert.deepEqual(outputLines(openRes.stdout), ['Dispatch: S03']);

    const round1Content = `${INITIAL_UNIT_TEST}// round 1 edit\n`;
    fx.repo.write('test/unit/a.test.mjs', round1Content);

    const check1Res = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(check1Res.status, 3, `check 1 failed (${check1Res.status}): ${check1Res.stderr}`);
    assert.deepEqual(outputLines(check1Res.stdout), ['Dispatch: S04']);

    fx.repo.write('test/unit/a.test.mjs', `${INITIAL_UNIT_TEST}// round 2 edit\n`);
    fx.repo.write('test/unit/b.test.mjs', "// round 2 new file\n");

    const failRes = runRound(
      fx.repo.dir,
      ['fail', 'demo', 'P01', '--reason', 'Done when failed'],
      fx.env,
    );
    assert.equal(failRes.status, 3, `fail failed (${failRes.status}): ${failRes.stderr}`);
    assert.deepEqual(outputLines(failRes.stdout), ['Dispatch: S05']);

    assert.equal(
      readFileSync(join(fx.repo.dir, 'test/unit/a.test.mjs'), 'utf8'),
      round1Content,
    );
    assert.equal(existsSync(join(fx.repo.dir, 'test/unit/b.test.mjs')), false);

    const phaseText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const s04Lines = cardSection(phaseText, 'S04');
    assert.ok(s04Lines !== null, 'S04 section must exist');
    assert.ok(
      s04Lines.includes('- **Outcome:** round 2 failed - Done when failed'),
      `S04 missing failed outcome: ${s04Lines.join('\n')}`,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R128-09] mutation-round fail on round 3 exhausts, reverts all round edits, and blocks S05', () => {
  const fx = setupFixture();
  try {
    const openRes = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
    assert.equal(openRes.status, 3, `open failed (${openRes.status}): ${openRes.stderr}`);
    assert.deepEqual(outputLines(openRes.stdout), ['Dispatch: S03']);

    fx.repo.write('test/unit/a.test.mjs', `${INITIAL_UNIT_TEST}// round 1 edit\n`);
    const check1Res = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(check1Res.status, 3, `check 1 failed (${check1Res.status}): ${check1Res.stderr}`);
    assert.deepEqual(outputLines(check1Res.stdout), ['Dispatch: S04']);

    fx.repo.write('test/unit/a.test.mjs', `${INITIAL_UNIT_TEST}// round 2 edit\n`);
    const check2Res = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(check2Res.status, 3, `check 2 failed (${check2Res.status}): ${check2Res.stderr}`);
    assert.deepEqual(outputLines(check2Res.stdout), ['Dispatch: S05']);

    const failRes = runRound(
      fx.repo.dir,
      ['fail', 'demo', 'P01', '--reason', 'agent stopped'],
      fx.env,
    );
    assert.equal(failRes.status, 5, `fail on round 3 failed (${failRes.status}): ${failRes.stderr}`);
    assert.deepEqual(outputLines(failRes.stdout), [
      'Mutation fixes exhausted: 3 rounds',
      `Survivors: \`${SURVIVOR_ID}\``,
      'Critique: none',
      'Continue: run /work-planner demo in a fresh Conversation.',
    ]);

    const phaseText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    assert.equal(cardSection(phaseText, 'S06'), null, 'S06 must not exist');
    const s05Lines = cardSection(phaseText, 'S05');
    assert.ok(s05Lines !== null, 'S05 section must exist');
    const diagnosisLine = s05Lines.find((line) => line.startsWith('- **Diagnosis:**'));
    assert.ok(diagnosisLine, 'S05 must have a - **Diagnosis:** line');
    assert.ok(diagnosisLine.includes(SURVIVOR_ID), `Diagnosis missing survivor: ${diagnosisLine}`);
    assert.ok(diagnosisLine.includes('rounds: 3'), `Diagnosis missing rounds: 3: ${diagnosisLine}`);

    const planText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/plan.md'), 'utf8');
    assert.ok(
      planText.split(/\r?\n/).some((line) => /^\|\s*S05\s*\|.*\|\s*blocked\s*\|\s*$/.test(line)),
      'S05 slice row must be blocked',
    );
    assert.ok(
      planText.split(/\r?\n/).includes('- Next: blocked S05'),
      'plan.md must hold - Next: blocked S05',
    );

    assert.equal(
      readFileSync(join(fx.repo.dir, 'test/unit/a.test.mjs'), 'utf8'),
      INITIAL_UNIT_TEST,
    );
    assert.deepEqual(gitStatusPaths(fx.repo.dir).sort(), [
      '.workflow/plans/demo/phase-01.md',
      '.workflow/plans/demo/plan.md',
    ]);
  } finally {
    fx.cleanup();
  }
});

test('[Q-bounded-mutation-repair] mutation-round caps fix rounds at 3 and rejects further check', () => {
  const fx = setupFixture();
  try {
    const openRes = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
    assert.equal(openRes.status, 3, `open failed (${openRes.status}): ${openRes.stderr}`);

    let checkRes;
    let checkCount = 0;
    do {
      checkRes = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
      checkCount += 1;
    } while (checkRes.status === 3 && checkCount < 5);

    assert.equal(checkCount, 3, `expected 3 check runs, got ${checkCount}`);
    assert.equal(checkRes.status, 5, `third check should exit 5: ${checkRes.stderr}`);

    const phaseText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const fixCardIds = phaseText
      .split(/\r?\n/)
      .map((line) => /^## (S\d+) - Kill P01 mutation survivors, round \d+$/.exec(line))
      .filter((match) => match !== null)
      .map((match) => match[1]);
    assert.deepEqual(fixCardIds, ['S03', 'S04', 'S05']);

    const extraRes = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(extraRes.status, 2);
    assert.deepEqual(outputLines(extraRes.stderr), ['no open mutation fix round']);
  } finally {
    fx.cleanup();
  }
});
