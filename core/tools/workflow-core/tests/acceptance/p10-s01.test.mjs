import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const USAGE_START = 'usage: node mutation-round.mjs ';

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
    unitSuites: ['test/unit/**/*.test.mjs'],
    counts: { killed: 3, survived: 2 },
    survivors: [
      { id: 'src/a.mjs:3:7:Cond', file: 'src/a.mjs', line: 3, mutator: 'Cond', status: 'survived', diff: 'true' },
      { id: 'src/a.mjs:9:2:Arith', file: 'src/a.mjs', line: 9, mutator: 'Arith', status: 'survived', diff: 'n - 1' },
    ],
    cause: null,
    log: 'reports/m.log',
  };
}

test('[R128-01] mutation-round open creates round-1 fix Card S03, updates plan.md, and exits 3', () => {
  const fx = setupFixture();
  fx.setGate(2, exit2Payload());
  try {
    const res = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env());
    assert.equal(res.status, 3, `stderr: ${res.stderr}`);
    assert.deepEqual(outLines(res.stdout), ['Dispatch: S03']);

    const phaseText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const headings = phaseText.split(/\r?\n/).filter((line) => /^## /.test(line));
    assert.equal(headings[headings.length - 1], '## S03 - Kill P01 mutation survivors, round 1');

    const s03 = cardSection(phaseText, 'S03');
    assert.ok(s03, 'S03 section must exist');
    const tierLine = s03.find((line) => line.startsWith('- **Tier:**'));
    assert.ok(tierLine?.startsWith('- **Tier:** senior'), `unexpected Tier line: ${tierLine}`);
    const filesLine = s03.find((line) => line.startsWith('- **Files:**'));
    assert.equal(filesLine, '- **Files:** edit `test/unit/**/*.test.mjs`');

    const targetsIdx = s03.indexOf('- **Targets:**');
    assert.notEqual(targetsIdx, -1, 'S03 must have - **Targets:**');
    const targetBullets = [];
    for (let i = targetsIdx + 1; i < s03.length && s03[i].startsWith('  - '); i += 1) {
      targetBullets.push(s03[i]);
    }
    assert.equal(targetBullets.length, 2);
    assert.ok(targetBullets.some((b) => b.includes('src/a.mjs:3:7:Cond')));
    assert.ok(targetBullets.some((b) => b.includes('src/a.mjs:9:2:Arith')));

    const baseLine = s03.find((line) => line.startsWith('- **Round base:**'));
    assert.match(baseLine ?? '', /^- \*\*Round base:\*\* `[0-9a-f]{40}`$/);

    const planText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/plan.md'), 'utf8');
    const planLines = planText.split(/\r?\n/);
    assert.ok(planLines.includes('| S03 | Kill P01 mutation survivors, round 1 | in progress |'));
    assert.ok(planLines.includes('- Next: gate P01'));
  } finally {
    fx.cleanup();
  }
});

test('[R128-02] mutation-round open sets S03 Do not to mutation.workflow.json and Oracle', () => {
  const fx = setupFixture();
  fx.setGate(2, exit2Payload());
  try {
    const res = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env());
    assert.equal(res.status, 3, `stderr: ${res.stderr}`);

    const phaseText = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    const s03 = cardSection(phaseText, 'S03');
    assert.ok(s03, 'S03 section must exist');

    const doNotLine = s03.find((line) => line.startsWith('- **Do not:**'));
    assert.ok(
      doNotLine?.includes('mutation.workflow.json'),
      `Do not must name mutation.workflow.json, got: ${doNotLine}`,
    );
    assert.ok(
      doNotLine?.includes('tests/acceptance'),
      `Do not must name Oracle path tests/acceptance, got: ${doNotLine}`,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R127-12] mutation-round open passes through exit 1 stop without adding a Card and leaves tree clean', () => {
  const fx = setupFixture();
  fx.setGate(1, {
    files: [],
    unitSuites: [],
    counts: { killed: 0, survived: 0 },
    survivors: [],
    cause: 'tool is not installed',
    log: null,
  });
  const phaseBefore = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
  try {
    const res = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env());
    assert.equal(res.status, 1, `stderr: ${res.stderr}`);
    assert.deepEqual(outLines(res.stdout), [
      'Mutation stopped: tool is not installed',
      'Continue: run /fake-mut in a fresh Conversation.',
    ]);
    const phaseAfter = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');
    assert.equal(phaseAfter, phaseBefore);
    assert.equal(gitStatus(fx.repo.dir), '');
  } finally {
    fx.cleanup();
  }
});

test('[R128-03] mutation-round rejects duplicate open round and bad verb or missing PNN with exit 2', () => {
  const fx = setupFixture();
  fx.setGate(2, exit2Payload());
  try {
    const first = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env());
    assert.equal(first.status, 3, `initial open failed: ${first.stderr}`);
    const phaseAfterFirst = readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8');

    const dup = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env());
    assert.equal(dup.status, 2);
    assert.deepEqual(outLines(dup.stderr), ['mutation fix round already open: S03']);
    assert.equal(
      readFileSync(join(fx.repo.dir, '.workflow/plans/demo/phase-01.md'), 'utf8'),
      phaseAfterFirst,
    );

    for (const badArgs of [['run', 'demo', 'P01'], ['open', 'demo']]) {
      const bad = runRound(fx.repo.dir, badArgs, fx.env());
      assert.equal(bad.status, 2, `args ${badArgs.join(' ')} should exit 2`);
      assert.equal(outLines(bad.stderr).length, 1, bad.stderr);
      assert.ok(bad.stderr.startsWith(USAGE_START), bad.stderr);
    }
  } finally {
    fx.cleanup();
  }
});
