import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const USAGE = 'usage: node mutation-round.mjs <open|check|fail|verdict|cap> <slug> <PNN> [options]';

const GATE_BODY = `
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

if (process.env.FAKE_GATE_COUNT) {
  appendFileSync(process.env.FAKE_GATE_COUNT, '1\\n');
}
const cfg = JSON.parse(readFileSync(process.env.FAKE_GATE_CFG, 'utf8'));
if (cfg.payload.log) {
  mkdirSync('reports', { recursive: true });
  writeFileSync(cfg.payload.log, 'native gate log\\n');
}
console.log(JSON.stringify(cfg.payload));
process.exit(cfg.exitCode);
`;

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

function outLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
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
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (/^## /.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end);
}

function setupFixture() {
  const repo = tempRepo();
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-gate-'));
  const cfgPath = join(extDir, 'gate.json');
  const countPath = join(extDir, 'count.log');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', 'export function add(a, b) {\n  return a + b;\n}\n');
  repo.write(
    'test/unit/a.test.mjs',
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { add } from "../../src/a.mjs";\ntest("add", () => { assert.equal(add(1, 2), 3); });\n',
  );
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_BODY);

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
      '| Card | Title | Status |',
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
      '  - suite: `node --test --test-reporter=tap "tests/**/*.test.mjs" ".github/tools/*/tests/**/*.test.mjs"`',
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
      '- **Files:** edit `src/a.mjs`',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '',
      '## S02 - Second slice',
      '',
      '- **Kind:** build',
      '- **Goal:** Second slice',
      '- **Depends on:** S01',
      '- **Tier:** junior',
      '- **Review:** none',
      '- **Files:** edit `test/unit/a.test.mjs`',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '',
    ].join('\n'),
  );
  repo.commit('phase setup');

  return {
    repo,
    cfgPath,
    countPath,
    setGate(exitCode, payload) {
      writeFileSync(cfgPath, JSON.stringify({ exitCode, payload }));
    },
    env() {
      return { FAKE_GATE_CFG: cfgPath, FAKE_GATE_COUNT: countPath };
    },
    cleanup() {
      repo.cleanup();
      rmSync(extDir, { recursive: true, force: true });
    },
  };
}

function exit2Payload() {
  return {
    files: ['src/a.mjs'],
    unitSuites: ['tests/unit/total.test.mjs'],
    counts: { killed: 3, survived: 2 },
    survivors: [
      { id: 'src/a.mjs:3:7:Cond', file: 'src/a.mjs', line: 3, mutator: 'Cond', status: 'survived', diff: 'true' },
      { id: 'src/a.mjs:9:2:Arith', file: 'src/a.mjs', line: 9, mutator: 'Arith', status: 'survived', diff: 'n - 1' },
    ],
    cause: null,
    log: 'reports/m.log',
  };
}

const GATE_SUITE = '`node --test --test-reporter=tap "tests/**/*.test.mjs" ".github/tools/*/tests/**/*.test.mjs"`';
const SCOPED_DONE = '- **Done when:** `node --test --test-reporter=tap tests/unit/total.test.mjs` exits 0';

function cardLine(repoDir, id, prefix) {
  const text = readFileSync(join(repoDir, '.workflow/plans/demo/phase-01.md'), 'utf8');
  const sec = cardSection(text, id);
  assert.ok(sec, `${id} section must exist`);
  return sec.find((line) => line.startsWith(prefix));
}

function openTwoRounds(fx) {
  const open = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env());
  assert.equal(open.status, 3, `open failed: ${open.stderr}`);
  assert.deepEqual(outLines(open.stdout), ['Dispatch: S03']);
  const fail = runRound(fx.repo.dir, ['fail', 'demo', 'P01', '--reason', 'stopped'], fx.env());
  assert.equal(fail.status, 3, `fail failed: ${fail.stderr}`);
  assert.deepEqual(outLines(fail.stdout), ['Dispatch: S04']);
}

test('[R150-05] mutation-round open writes a Done when scoped to the gate result unit suites', () => {
  const fx = setupFixture();
  fx.setGate(2, exit2Payload());
  try {
    const res = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env());
    assert.equal(res.status, 3, `stderr: ${res.stderr}`);
    const line = cardLine(fx.repo.dir, 'S03', '- **Done when:**');
    assert.equal(line, SCOPED_DONE);
    assert.notEqual(line, `- **Done when:** ${GATE_SUITE} exits 0`);
  } finally {
    fx.cleanup();
  }
});

test('[R150-06] mutation-round fail opens round 2 with the same scoped Done when', () => {
  const fx = setupFixture();
  fx.setGate(2, exit2Payload());
  try {
    openTwoRounds(fx);
    assert.equal(cardLine(fx.repo.dir, 'S03', '- **Done when:**'), SCOPED_DONE);
    assert.equal(cardLine(fx.repo.dir, 'S04', '- **Done when:**'), SCOPED_DONE);
  } finally {
    fx.cleanup();
  }
});

test('[R153-01] mutation fix Cards forbid running the mutation tool and name the config and Oracle', () => {
  const fx = setupFixture();
  fx.setGate(2, exit2Payload());
  try {
    openTwoRounds(fx);
    for (const id of ['S03', 'S04']) {
      const line = cardLine(fx.repo.dir, id, '- **Do not:**');
      assert.ok(line, `${id} must have a Do not line`);
      assert.ok(
        line.includes('run the mutation gate or any mutation tool; /pull-work reruns it'),
        `${id} Do not lacks the mutation rule: ${line}`,
      );
      assert.ok(line.includes('mutation.workflow.json'), `${id}: ${line}`);
      assert.ok(line.includes('tests/acceptance'), `${id}: ${line}`);
    }
  } finally {
    fx.cleanup();
  }
});

// Opens round 1 on the fake-mut fixture with the given Gate suite line and returns the run and its Done when line.
function openWithSuiteLine(suiteLine) {
  const fx = setupFixture();
  try {
    const phaseFile = '.workflow/plans/demo/phase-01.md';
    const phase = readFileSync(join(fx.repo.dir, phaseFile), 'utf8')
      .replace(/^ {2}- suite: .*$/m, () => suiteLine)
      .replaceAll('node --test "test/unit/*.test.mjs"', 'node --test --test-reporter=tap "test/unit/*.test.mjs"');
    fx.repo.write(phaseFile, phase);
    fx.repo.write(
      'tests/unit/total.test.mjs',
      'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { add } from "../../src/a.mjs";\ntest("total", () => { assert.ok(add(1, 2)); });\n',
    );
    fx.repo.commit('suite line');
    const payload = exit2Payload();
    payload.survivors = [
      { id: 'src/a.mjs:2:10:Arith', file: 'src/a.mjs', line: 2, mutator: 'Arith', status: 'survived', diff: 'a + b -> a - b' },
      { id: 'src/a.mjs:2:3:Return', file: 'src/a.mjs', line: 2, mutator: 'Return', status: 'survived', diff: 'return a + b; -> return;' },
    ];
    fx.setGate(2, payload);
    const res = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env());
    assert.equal(res.status, 3, `stderr: ${res.stderr}`);
    assert.deepEqual(outLines(res.stdout), ['Dispatch: S03']);
    return cardLine(fx.repo.dir, 'S03', '- **Done when:**');
  } finally {
    fx.cleanup();
  }
}

test('[R152-08] mutation-round open writes a Done when with the TAP reporter added to the node suite command', () => {
  const line = openWithSuiteLine('  - suite: `node --test "tests/unit/*.test.mjs"`');
  assert.equal(line, SCOPED_DONE);
});

test('[R150-09] mutation-round open builds Done when from only the backticked command of the Gate suite line', () => {
  const line = openWithSuiteLine('  - suite: `npm test`, excluding `Known failures`');
  assert.equal(line, '- **Done when:** `node --test --test-reporter=tap tests/unit/total.test.mjs` exits 0');
});

test('[R150-18] mutation-round open expands a unit-suite directory in Done when to its test glob', () => {
  const fx = setupFixture();
  try {
    const phaseFile = '.workflow/plans/demo/phase-01.md';
    const phase = readFileSync(join(fx.repo.dir, phaseFile), 'utf8')
      .replace(/^ {2}- suite: .*$/m, () => '  - suite: `node --test "tests/**/*.test.mjs"`')
      .replaceAll('node --test "test/unit/*.test.mjs"', 'node --test --test-reporter=tap "test/unit/*.test.mjs"');
    fx.repo.write(phaseFile, phase);
    fx.repo.write(
      'tests/unit/total.test.mjs',
      'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { add } from "../../src/a.mjs";\ntest("total", () => { assert.ok(add(1, 2)); });\n',
    );
    fx.repo.commit('suite directory');
    const payload = exit2Payload();
    payload.unitSuites = ['tests/unit'];
    payload.survivors = [
      { id: 'src/a.mjs:2:10:Arith', file: 'src/a.mjs', line: 2, mutator: 'Arith', status: 'survived', diff: 'a + b -> a - b' },
      { id: 'src/a.mjs:2:3:Return', file: 'src/a.mjs', line: 2, mutator: 'Return', status: 'survived', diff: 'return a + b; -> return;' },
    ];
    fx.setGate(2, payload);
    const res = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env());
    assert.equal(res.status, 3, `stderr: ${res.stderr}`);
    assert.deepEqual(outLines(res.stdout), ['Dispatch: S03']);
    assert.equal(
      cardLine(fx.repo.dir, 'S03', '- **Done when:**'),
      '- **Done when:** `node --test --test-reporter=tap "tests/unit/**/*.test.mjs"` exits 0',
    );
  } finally {
    fx.cleanup();
  }
});
