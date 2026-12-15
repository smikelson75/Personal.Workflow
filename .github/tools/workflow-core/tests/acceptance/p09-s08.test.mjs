import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-run.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');

function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  if (!('WORKFLOW_HOME' in extra)) {
    delete env.WORKFLOW_HOME;
  }
  return env;
}

function runMutation(repoDir, args = ['calc', 'P01'], extraEnv = {}) {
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

function gitStatus(repoDir) {
  const res = spawnSync('git', ['status', '--porcelain'], {
    cwd: repoDir,
    encoding: 'utf8',
  });
  assert.equal(res.status, 0, `git status failed: ${res.stderr}`);
  return res.stdout.trim();
}

function stdoutLines(stdout) {
  const trimmed = stdout.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function setupFixture({ configText = '{"addon": "fake-mut"}\n', gateBody, installAddon = true } = {}) {
  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Calc\nStack: fake-stack\n');
  repo.write('src/app.mjs', 'export const x = 1;\n');
  const baseSha = repo.commit('base');

  repo.write(
    '.workflow/plans/calc/plan.md',
    [
      '# Calc plan',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Lane: standard',
      '- Next: gate P01',
      `- Tests locked: \`${baseSha}\``,
      '- Oracle: `tests/acceptance`',
      `- Phase base: \`${baseSha}\``,
      `- Reconciled: \`${baseSha}\``,
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/calc/phase-01.md',
    [
      '# P01 - Core',
      '',
      '- **Outcome:** Calc works',
      '- **Covers:** R1',
      '- **Invariants:** none',
      '- **Harness:**',
      '  - run: `node --test`',
      '  - tag: `[R1-01]`',
      '  - count: `pass`',
      '  - assert: `assert`',
      '- **Gate:**',
      '  - suite: `node --test`',
      '  - traceability: `node trace.mjs R1`',
      `  - lock: \`git diff --exit-code ${baseSha} -- tests/acceptance\``,
      '  - mutation: fake-mut (fake-stack)',
      '',
    ].join('\n'),
  );

  if (configText !== null) {
    repo.write('mutation.workflow.json', configText);
  }
  if (installAddon) {
    repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', gateBody);
  }
  repo.commit('phase setup');
  return repo;
}

test('[R127-08] mutation-run stops on exit 1 with cause, log, and add-on handoff while keeping tree clean', () => {
  const configText = '{"addon": "fake-mut"}\n';
  const gateBody = `
import { mkdirSync, writeFileSync } from 'node:fs';
mkdirSync('reports', { recursive: true });
writeFileSync('reports/m.log', 'native log line\\n');
console.log(JSON.stringify({
  files: [],
  unitSuites: [],
  counts: { killed: 0, survived: 0 },
  survivors: [],
  cause: 'tool is not installed',
  log: 'reports/m.log',
}));
process.exit(1);
`;
  const repo = setupFixture({ configText, gateBody });
  try {
    const res = runMutation(repo.dir);
    assert.equal(res.status, 1);
    assert.deepEqual(stdoutLines(res.stdout), [
      'Mutation stopped: tool is not installed',
      'Log: reports/m.log',
      'Continue: run /fake-mut in a fresh Conversation.',
    ]);
    assert.equal(gitStatus(repo.dir), '');
    assert.equal(readFileSync(join(repo.dir, 'mutation.workflow.json'), 'utf8'), configText);
  } finally {
    repo.cleanup();
  }
});

test('[R127-09] mutation-run stops when Mutation Config is missing or invalid without running gate script', () => {
  const markerDir = mkdtempSync(join(tmpdir(), 'wfcore-marker-'));
  const gateBody = `
import { writeFileSync } from 'node:fs';
if (process.env.MARKER_FILE) writeFileSync(process.env.MARKER_FILE, 'ran');
console.log(JSON.stringify({ files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null }));
`;
  const cases = [
    {
      name: 'missing',
      configText: null,
      checkLine: (line) =>
        assert.equal(line, 'Mutation stopped: no Mutation Config at mutation.workflow.json'),
    },
    {
      name: 'invalid',
      configText: '{"addon": "fake-mut", "extra": 1}\n',
      checkLine: (line) =>
        assert.ok(
          line.startsWith('Mutation stopped: Mutation Config is invalid - '),
          `unexpected line 1: ${line}`,
        ),
    },
  ];

  try {
    for (const c of cases) {
      const markerPath = join(markerDir, `${c.name}.marker`);
      const repo = setupFixture({ configText: c.configText, gateBody });
      try {
        const res = runMutation(repo.dir, ['calc', 'P01'], { MARKER_FILE: markerPath });
        assert.equal(res.status, 1, `${c.name} should exit 1`);
        const out = stdoutLines(res.stdout);
        assert.ok(out.length >= 1, `${c.name} should print at least one line`);
        c.checkLine(out[0]);
        assert.equal(existsSync(markerPath), false, `${c.name} must not run gate script`);
      } finally {
        repo.cleanup();
      }
    }
  } finally {
    rmSync(markerDir, { recursive: true, force: true });
  }
});

test('[R126-07] mutation-run in Home layout ignores Project Repo .github/skills/ add-on', () => {
  const markerDir = mkdtempSync(join(tmpdir(), 'wfcore-marker-'));
  const homeDir = mkdtempSync(join(tmpdir(), 'wfcore-home-'));
  const markerPath = join(markerDir, 'home.marker');
  const gateBody = `
import { writeFileSync } from 'node:fs';
if (process.env.MARKER_FILE) writeFileSync(process.env.MARKER_FILE, 'ran');
console.log(JSON.stringify({ files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null }));
`;
  const repo = setupFixture({ gateBody });
  try {
    const res = runMutation(repo.dir, ['calc', 'P01'], {
      WORKFLOW_HOME: homeDir,
      MARKER_FILE: markerPath,
    });
    assert.equal(res.status, 1);
    const out = stdoutLines(res.stdout);
    assert.equal(out[0], "Mutation stopped: add-on 'fake-mut' is not installed");
    assert.equal(existsSync(markerPath), false);
  } finally {
    repo.cleanup();
    rmSync(homeDir, { recursive: true, force: true });
    rmSync(markerDir, { recursive: true, force: true });
  }
});

test('[R126-08] mutation-run stops as contract breach when gate script exits 0 with survivors', () => {
  const gateBody = `
console.log(JSON.stringify({
  files: ['src/app.mjs'],
  unitSuites: ['tests/app.test.mjs'],
  counts: { killed: 1, survived: 1 },
  survivors: [{ id: 'src/app.mjs:1:1:ArithmeticOperator', file: 'src/app.mjs', line: 1, mutator: 'ArithmeticOperator', status: 'survived', diff: 'n - 1' }],
  cause: null,
}));
process.exit(0);
`;
  const repo = setupFixture({ gateBody });
  try {
    const res = runMutation(repo.dir);
    assert.equal(res.status, 1);
    const out = stdoutLines(res.stdout);
    assert.equal(
      out[0],
      'Mutation stopped: gate script broke the Mutation Contract - exit 0 with survivors',
    );
  } finally {
    repo.cleanup();
  }
});

test('[R126-09] mutation-run stops as contract breach on invalid exit code, output, or missing fields', () => {
  const variants = [
    {
      name: 'exit 3',
      gateBody: `
console.log(JSON.stringify({ files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null }));
process.exit(3);
`,
    },
    {
      name: 'two lines',
      gateBody: `
const line = JSON.stringify({ files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null });
console.log(line);
console.log(line);
process.exit(0);
`,
    },
    {
      name: 'non-JSON',
      gateBody: `
console.log('not json');
process.exit(0);
`,
    },
    {
      name: 'exit 2 with no survivors',
      gateBody: `
console.log(JSON.stringify({ files: ['src/app.mjs'], unitSuites: ['tests/app.test.mjs'], counts: { killed: 1, survived: 0 }, survivors: [], cause: null }));
process.exit(2);
`,
    },
    {
      name: 'exit 1 with no cause',
      gateBody: `
console.log(JSON.stringify({ files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null }));
process.exit(1);
`,
    },
  ];

  for (const v of variants) {
    const repo = setupFixture({ gateBody: v.gateBody });
    try {
      const res = runMutation(repo.dir);
      assert.equal(res.status, 1, `${v.name} should exit 1`);
      const out = stdoutLines(res.stdout);
      assert.ok(
        out[0]?.startsWith('Mutation stopped: gate script broke the Mutation Contract - '),
        `${v.name} line 1 mismatch: ${out[0]}`,
      );
    } finally {
      repo.cleanup();
    }
  }
});

test('[R126-10] mutation-run reverts tracked edits and untracked files created by gate script', () => {
  const gateBody = `
import { writeFileSync } from 'node:fs';
writeFileSync('src/app.mjs', 'export const x = 2;\\n');
writeFileSync('extra.txt', 'dirty\\n');
console.log(JSON.stringify({
  files: [],
  unitSuites: [],
  counts: { killed: 0, survived: 0 },
  survivors: [],
  cause: null,
}));
process.exit(0);
`;
  const repo = setupFixture({ gateBody });
  try {
    const res = runMutation(repo.dir);
    assert.equal(res.status, 1);
    const out = stdoutLines(res.stdout);
    assert.ok(
      out[0]?.startsWith('Mutation stopped: gate script broke the Mutation Contract - '),
      `unexpected line 1: ${out[0]}`,
    );
    assert.equal(readFileSync(join(repo.dir, 'src/app.mjs'), 'utf8'), 'export const x = 1;\n');
    assert.equal(existsSync(join(repo.dir, 'extra.txt')), false);
    assert.equal(gitStatus(repo.dir), '');
  } finally {
    repo.cleanup();
  }
});

test('[R126-11] mutation-run passes through gate JSON on exit 2 with survivor', () => {
  const payload = {
    files: ['src/app.mjs'],
    unitSuites: ['tests/app.test.mjs'],
    counts: { killed: 1, survived: 1 },
    survivors: [
      {
        id: 'src/app.mjs:1:1:ArithmeticOperator',
        file: 'src/app.mjs',
        line: 1,
        mutator: 'ArithmeticOperator',
        status: 'survived',
        diff: 'n - 1',
      },
    ],
    cause: null,
  };
  const jsonLine = JSON.stringify(payload);
  const gateBody = `
console.log(${JSON.stringify(jsonLine)});
process.exit(2);
`;
  const repo = setupFixture({ gateBody });
  try {
    const res = runMutation(repo.dir);
    assert.equal(res.status, 2);
    assert.deepEqual(stdoutLines(res.stdout), [`Mutation result: ${jsonLine}`]);
  } finally {
    repo.cleanup();
  }
});
