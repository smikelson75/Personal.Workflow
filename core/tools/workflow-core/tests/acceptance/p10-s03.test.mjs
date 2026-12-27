import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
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
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  // Lines 4 to 12, so that the survivor line 9 exists.
  const pad = Array.from({ length: 9 }, (_, i) => `export const k${i + 4} = ${i + 4};\n`).join('');
  repo.write('src/a.mjs', `export function add(a, b) {\n  return a + b;\n}\n${pad}`);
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
      `- Phase base: \`${emptyBase}\``,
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

test('[R128-08] mutation-round fail reverts only the round changes and ends the round', () => {
  const fx = setupFixture();
  try {
    // Uncommitted before the round opens, so it is not one of the round's changes.
    const beforeRound = `${INITIAL_UNIT_TEST}// edit from before the round\n`;
    fx.repo.write('test/unit/a.test.mjs', beforeRound);

    const openRes = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
    assert.equal(openRes.status, 3, `open failed (${openRes.status}): ${openRes.stderr}`);
    assert.deepEqual(outputLines(openRes.stdout), ['Dispatch: S03']);

    fx.repo.write('test/unit/a.test.mjs', `${INITIAL_UNIT_TEST}// round edit\n`);
    fx.repo.write('test/unit/b.test.mjs', '// round new file\n');

    const failRes = runRound(
      fx.repo.dir,
      ['fail', 'demo', 'P01', '--reason', 'Done when failed'],
      fx.env,
    );
    assert.equal(failRes.status, 0, `fail failed (${failRes.status}): ${failRes.stderr}`);
    const out = outputLines(failRes.stdout);
    assert.deepEqual(out.slice(0, -1), [
      'Mutation round over: Done when failed',
      'Mutation: fake-mut - 1 files, 1 killed, 1 unproven survivors, score 50.0% on changed lines',
      'Mutation log: reports/m.log',
      'Mutation fix round: closed 0 of 1 survivors, 0 equivalents',
    ]);
    assert.ok(out.at(-1).startsWith('Commit: '), failRes.stdout);

    assert.equal(readFileSync(join(fx.repo.dir, 'test/unit/a.test.mjs'), 'utf8'), beforeRound);
    assert.equal(existsSync(join(fx.repo.dir, 'test/unit/b.test.mjs')), false);

    const phaseText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const s03Lines = cardSection(phaseText, 'S03');
    assert.ok(s03Lines !== null, 'S03 section must exist');
    assert.ok(
      s03Lines.includes('- **Outcome:** round over - Done when failed'),
      `S03 missing failed outcome: ${s03Lines.join('\n')}`,
    );
    assert.equal(cardSection(phaseText, 'S04'), null, 'no second fix Card may exist');
  } finally {
    fx.cleanup();
  }
});

test('[Q-bounded-mutation-repair] mutation-round runs one fix round and rejects a further check', () => {
  const fx = setupFixture();
  try {
    const openRes = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
    assert.equal(openRes.status, 3, `open failed (${openRes.status}): ${openRes.stderr}`);

    const checkRes = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(checkRes.status, 0, `check failed (${checkRes.status}): ${checkRes.stderr}`);
    assert.equal(outputLines(checkRes.stdout)[0], 'Mutation round over: no test change and no claim');

    const extraRes = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(extraRes.status, 2);
    assert.deepEqual(outputLines(extraRes.stderr), ['no open mutation fix round']);

    const again = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
    assert.equal(again.status, 0, `second open failed: ${again.stdout}${again.stderr}`);
    assert.deepEqual(outputLines(again.stdout).filter((line) => line.startsWith('Dispatch:')), []);

    const phaseText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const fixCardIds = phaseText
      .split(/\r?\n/)
      .map((line) => /^## (S\d+) - Kill P01 mutation survivors, round \d+$/.exec(line))
      .filter((match) => match !== null)
      .map((match) => match[1]);
    assert.deepEqual(fixCardIds, ['S03']);
  } finally {
    fx.cleanup();
  }
});
