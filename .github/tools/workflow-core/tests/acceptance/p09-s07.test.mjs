import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-run.mjs';
const INSTRUCTIONS_FILE = ['AGENTS', 'md'].join('.');

function setupFixture(configObj, gateScriptBody) {
  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\n');
  repo.write(INSTRUCTIONS_FILE, 'Stack: fake-stack\n');
  repo.write('.workflow/language.md', '# Language\n\n- `Session` - a unit of work\n');
  repo.write(
    '.workflow/plans/calc/plan.md',
    [
      '# calc plan',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Lane: standard',
      '- Next: gate P01',
      '- Tests locked: `abc1234`',
      '- Oracle: `tests/acceptance`',
      '- Phase base: `abc1234`',
      '- Reconciled: `abc1234`',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/calc/phase-01.md',
    [
      '# P01 - phase',
      '',
      '- **Outcome:** calc works',
      '- **Covers:** R1',
      '- **Gate:**',
      '  - suite: `node --test`',
      '  - mutation: fake-mut (fake-stack)',
      '',
    ].join('\n'),
  );
  repo.write('mutation.workflow.json', `${JSON.stringify(configObj)}\n`);
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', gateScriptBody);
  repo.commit('fixture: p09-s07');
  return repo;
}

function runMutationRun(repo, args = ['calc', 'P01'], extraEnv = {}) {
  const env = { ...process.env, ...extraEnv };
  delete env.WORKFLOW_HOME;
  return spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: repo.dir,
    encoding: 'utf8',
    env,
  });
}

test('[R126-06] mutation-run passes config args and --since ref without a shell from repo root', () => {
  const obsDir = mkdtempSync(join(tmpdir(), 'wfcore-obs-'));
  const obsFile = join(obsDir, 'obs.json');
  const repo = setupFixture(
    { addon: 'fake-mut', args: ['--config', 'x.json', '; rm -rf .'] },
    [
      "import { writeFileSync } from 'node:fs';",
      'writeFileSync(',
      '  process.env.FAKE_MUT_OUT,',
      '  JSON.stringify({ argv: process.argv.slice(2), cwd: process.cwd() }),',
      ');',
      'console.log(JSON.stringify({',
      '  files: [],',
      '  unitSuites: [],',
      '  counts: { killed: 0, survived: 0 },',
      '  survivors: [],',
      '  cause: null,',
      '  log: null,',
      '}));',
      '',
    ].join('\n'),
  );
  try {
    const res = runMutationRun(repo, ['calc', 'P01'], { FAKE_MUT_OUT: obsFile });
    assert.equal(res.status, 0, res.stderr);
    const obs = JSON.parse(readFileSync(obsFile, 'utf8'));
    assert.deepEqual(obs.argv, ['--config', 'x.json', '; rm -rf .', '--since', 'abc1234']);
    assert.equal(realpathSync(obs.cwd), realpathSync(repo.dir));
  } finally {
    repo.cleanup();
    rmSync(obsDir, { recursive: true, force: true });
  }
});

test('[R127-06] mutation-run prints summary with score and log path on exit 0', () => {
  const repo = setupFixture(
    { addon: 'fake-mut' },
    [
      "import { mkdirSync, writeFileSync } from 'node:fs';",
      "mkdirSync('reports', { recursive: true });",
      "writeFileSync('reports/m.log', 'native log\\n');",
      'console.log(JSON.stringify({',
      "  files: ['src/a.js', 'src/b.js', 'src/c.js'],",
      "  unitSuites: ['tests/unit.test.mjs'],",
      '  counts: { killed: 41, timeout: 1, survived: 0 },',
      '  survivors: [],',
      '  cause: null,',
      "  log: 'reports/m.log',",
      '}));',
      '',
    ].join('\n'),
  );
  try {
    const res = runMutationRun(repo, ['calc', 'P01']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(
      res.stdout,
      'Mutation: fake-mut - 3 files, 41 killed, 0 survived, 0 no coverage, score 100.0%\nMutation log: reports/m.log\n',
    );
  } finally {
    repo.cleanup();
  }
});

test('[R127-07] mutation-run prints nothing to mutate when files is empty on exit 0', () => {
  const repo = setupFixture(
    { addon: 'fake-mut' },
    [
      'console.log(JSON.stringify({',
      '  files: [],',
      '  unitSuites: [],',
      '  counts: { killed: 0, survived: 0 },',
      '  survivors: [],',
      '  cause: null,',
      '  log: null,',
      '}));',
      '',
    ].join('\n'),
  );
  try {
    const res = runMutationRun(repo, ['calc', 'P01']);
    assert.equal(res.status, 0, res.stderr);
    const outLines = res.stdout.trimEnd().split(/\r?\n/);
    assert.equal(outLines[0], 'Mutation: fake-mut - nothing to mutate');
  } finally {
    repo.cleanup();
  }
});

test('[Q-native-logs-off-context] mutation-run keeps 200-line native log on disk and off stdout and stderr', () => {
  const repo = setupFixture(
    { addon: 'fake-mut' },
    [
      "import { mkdirSync, writeFileSync } from 'node:fs';",
      "mkdirSync('reports', { recursive: true });",
      "const logLines = Array.from({ length: 200 }, (_, i) => `NATIVE_LOG_LINE_${String(i + 1).padStart(3, '0')}`);",
      "writeFileSync('reports/m.log', `${logLines.join('\\n')}\\n`);",
      'console.log(JSON.stringify({',
      "  files: ['src/a.js'],",
      "  unitSuites: ['tests/a.test.mjs'],",
      '  counts: { killed: 5, survived: 0 },',
      '  survivors: [],',
      '  cause: null,',
      "  log: 'reports/m.log',",
      '}));',
      '',
    ].join('\n'),
  );
  try {
    const res = runMutationRun(repo, ['calc', 'P01']);
    assert.equal(res.status, 0, res.stderr);
    const logPath = join(repo.dir, 'reports/m.log');
    assert.equal(existsSync(logPath), true);
    const outLines = res.stdout.trimEnd().split(/\r?\n/).filter(Boolean);
    assert.ok(outLines.length <= 2, `expected at most 2 stdout lines, got ${outLines.length}`);
    const writtenLines = readFileSync(logPath, 'utf8').trimEnd().split(/\r?\n/);
    assert.equal(writtenLines.length, 200);
    for (const line of writtenLines) {
      assert.ok(!res.stdout.includes(line), `stdout must not include native log line ${line}`);
      assert.ok(!res.stderr.includes(line), `stderr must not include native log line ${line}`);
    }
  } finally {
    repo.cleanup();
  }
});
