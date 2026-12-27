import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');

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
  // The survivor lines 3 and 9 are changed on a Working Branch, so both are changed lines.
  const branched = spawnSync('git', ['switch', '-c', 'workflow/demo-p01'], { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(branched.status, 0, branched.stderr);
  const pad = Array.from({ length: 8 }, (_, i) => `export const k${i + 5} = ${i + 5};\n`).join('');
  repo.write('src/a.mjs', `export function add(a, b) {\n  const sum = a + b;\n  return sum;\n}\n${pad}`);

  repo.write(
    '.workflow/plans/calc/plan.md',
    [
      '# Calc plan',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Lane: standard',
      '- Next: gate P05',
      `- Tests locked: \`${baseSha}\``,
      '- Oracle: `tests/acceptance`',
      `- Phase base: \`${baseSha}\``,
      `- Reconciled: \`${baseSha}\``,
      '',
      '## P05 slices',
      '',
      '| Card | Title | Status |',
      '| --- | --- | --- |',
      '| S01 | First slice | completed |',
      '| S02 | Second slice | completed |',
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/calc/phase-05.md',
    [
      '# P05 - Core',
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
      '  - suite: `node --test "tests/**/*.test.mjs"`',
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
    unitSuites: [P],
    counts: { killed: 3, survived: 2 },
    survivors: [
      { id: 'src/a.mjs:3:7:Cond', file: 'src/a.mjs', line: 3, mutator: 'Cond', status: 'survived', diff: 'true' },
      { id: 'src/a.mjs:9:2:Arith', file: 'src/a.mjs', line: 9, mutator: 'Arith', status: 'survived', diff: 'n - 1' },
    ],
    cause: null,
    log: 'reports/m.log',
  };
}

function cardLine(repoDir, id, prefix) {
  const text = readFileSync(join(repoDir, '.workflow/plans/calc/phase-05.md'), 'utf8');
  const sec = cardSection(text, id);
  assert.ok(sec, `${id} section must exist`);
  return sec.find((line) => line.startsWith(prefix));
}

const SCRIPT_DW = 'core/skills/pull-work/scripts/done-when.mjs';
const P = 'tests/unit/a' + '`' + 'b.test.mjs';
const F = '``';
const QP = `'${P}'`;

test('[R150-16] mutation-round open writes fenced Files and Done when spans that tap --card reads back whole', () => {
  const fx = setupFixture();
  const payload = exit2Payload();
  payload.unitSuites = [P];
  fx.setGate(2, payload);
  try {
    const res = runRound(fx.repo.dir, ['open', 'calc', 'P05'], fx.env());
    assert.equal(res.status, 3, `stderr: ${res.stderr}`);
    assert.deepEqual(outLines(res.stdout), ['Dispatch: S03']);
    assert.equal(cardLine(fx.repo.dir, 'S03', '- **Files:**'), `- **Files:** edit ${F} ${P} ${F}`);
    assert.equal(
      cardLine(fx.repo.dir, 'S03', '- **Done when:**'),
      `- **Done when:** ${F} node --test --test-reporter=tap ${QP} ${F} exits 0`,
    );
    const tap = fx.repo.run(SCRIPT_DW, ['tap', '--card', 'calc', 'P05', 'S03']);
    assert.equal(tap.status, 0, `stderr: ${tap.stderr}`);
    assert.equal(tap.stdout, `node --test --test-reporter=tap ${QP}\n`);
  } finally {
    fx.cleanup();
  }
});

test('[R152-19] tap --card reads a double-fenced Done when span holding a backtick path', () => {
  const repo = tempRepo();
  try {
    const q = `'tests/a` + '`' + `b.test.mjs'`;
    repo.write(
      '.workflow/plans/calc/phase-05.md',
      [
        '# P05 - Totals',
        '',
        '- **Outcome:** totals are computed',
        '',
        '## S03 - Totals',
        '',
        '- **Kind:** build',
        `- **Done when:** ${F} node --test ${q} ${F} exits 0, and ` + '`' + 'node --test "t/*.test.mjs"' + '`' + ' exits 0',
        '',
      ].join('\n'),
    );
    repo.commit('fixture');
    const res = repo.run(SCRIPT_DW, ['tap', '--card', 'calc', 'P05', 'S03']);
    assert.equal(res.status, 0, `stderr: ${res.stderr}`);
    assert.equal(
      res.stdout,
      `node --test --test-reporter=tap ${q}\n` + 'node --test --test-reporter=tap "t/*.test.mjs"\n',
    );
  } finally {
    repo.cleanup();
  }
});
