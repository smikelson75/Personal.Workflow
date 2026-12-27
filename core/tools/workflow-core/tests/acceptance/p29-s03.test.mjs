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

function stdoutLines(stdout) {
  const trimmed = stdout.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function cardSection(phaseText, id) {
  const lines = phaseText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
  assert.notEqual(start, -1, `missing Card section ${id}`);
  const rest = lines.slice(start + 1);
  const next = rest.findIndex((line) => /^## /.test(line));
  return next === -1 ? lines.slice(start) : lines.slice(start, start + 1 + next);
}

function readCard(repo, id) {
  return cardSection(readFileSync(join(repo.dir, PHASE_FILE), 'utf8'), id);
}

function hasGuardrails(section) {
  return section.some((line) => line.startsWith('- **Guardrails:**'));
}

const GATE_SCRIPT = [
  "import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
  'if (process.env.GATE_COUNT_FILE) {',
  "  appendFileSync(process.env.GATE_COUNT_FILE, '1\\n');",
  '}',
  "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
  'if (spec.payload.log) {',
  "  mkdirSync('reports', { recursive: true });",
  "  writeFileSync(spec.payload.log, 'fake mutation log\\n');",
  '}',
  'console.log(JSON.stringify(spec.payload));',
  'process.exit(spec.status);',
  '',
].join('\n');

const DEFAULT_SKILL = '# fake-mut\n\n- **Mutation stack:** fake-stack\n';

function setupFixture({ skillText = DEFAULT_SKILL } = {}) {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p29-s03-'));
  const responseFile = join(extDir, 'gate-response.json');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  // Lines 4 to 12, so that the survivor line 9 exists.
  const pad = Array.from({ length: 9 }, (_, i) => `export const k${i + 4} = ${i + 4};\n`).join('');
  repo.write('src/a.mjs', `export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n${pad}`);
  repo.write(
    'test/unit/a.test.mjs',
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n',
  );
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
      '## S01 - Build a',
      '',
      '- **Kind:** build',
      '- **Goal:** Build `src/a.mjs`',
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
      '## S02 - Test a',
      '',
      '- **Kind:** build',
      '- **Goal:** Test `src/a.mjs`',
      '- **Depends on:** S01',
      '- **Tier:** junior',
      '- **Review:** none',
      '- **Scenarios:** none',
      '- **Acceptance tests:** none',
      '- **Files:** create `test/unit/a.test.mjs`',
      '- **Patterns:** none',
      '- **Decisions:** none',
      '- **Do not:** edit outside Files',
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '- **Stop and report if:** blocked',
      '',
    ].join('\n'),
  );
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', skillText);
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  repo.commit('phase setup');

  const env = { GATE_RESPONSE_FILE: responseFile };

  function setGate(status, payload) {
    writeFileSync(responseFile, JSON.stringify({ status, payload }));
  }

  function cleanup() {
    repo.cleanup();
    rmSync(extDir, { recursive: true, force: true });
  }

  return { repo, env, setGate, cleanup };
}

const SURVIVOR_COND = {
  id: 'src/a.mjs:3:7:Cond',
  file: 'src/a.mjs',
  line: 3,
  mutator: 'Cond',
  status: 'survived',
  diff: 'true',
};

const SURVIVOR_ARITH = {
  id: 'src/a.mjs:9:2:Arith',
  file: 'src/a.mjs',
  line: 9,
  mutator: 'Arith',
  status: 'survived',
  diff: 'n - 1',
};

const FIRST_RUN = {
  files: ['src/a.mjs'],
  unitSuites: ['test/unit/**/*.test.mjs'],
  counts: { killed: 0, survived: 2 },
  survivors: [SURVIVOR_COND, SURVIVOR_ARITH],
  cause: null,
  log: 'reports/m.log',
};

const GUARDRAIL_SKILL = [
  '# fake-mut',
  '',
  '- **Mutation stack:** fake-stack',
  '',
  '## Fix-round guardrails',
  '',
  '- Keep each new test under 50 ms.',
  '- Never stub `Date`.',
  '- Assert return values, not logs.',
  '',
].join('\n');

// Opens round 1 (Card S03) and returns after asserting it dispatched.
function openRound1(repo, env, setGate) {
  setGate(2, FIRST_RUN);
  const openRes = runRound(repo.dir, ['open', 'demo', 'P01'], env);
  assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);
  assert.deepEqual(stdoutLines(openRes.stdout), ['Dispatch: S03']);
}

test('[R156-04] open and fail write no Guardrails even when the add-on has a guardrails section', () => {
  const { repo, env, setGate, cleanup } = setupFixture({ skillText: GUARDRAIL_SKILL });
  try {
    openRound1(repo, env, setGate);
    assert.equal(hasGuardrails(readCard(repo, 'S03')), false, 'the opened Card must have no Guardrails');

    const failRes = runRound(repo.dir, ['fail', 'demo', 'P01', '--reason', 'card stopped'], env);
    assert.equal(failRes.status, 0, `fail failed: ${failRes.stderr}`);
    assert.equal(stdoutLines(failRes.stdout)[0], 'Mutation round over: card stopped');

    const phaseText = readFileSync(join(repo.dir, PHASE_FILE), 'utf8');
    assert.ok(!/^## S04 /m.test(phaseText), 'no second fix Card may exist');
    assert.ok(!phaseText.includes('- **Guardrails:**'), `no Card may hold Guardrails:\n${phaseText}`);
  } finally {
    cleanup();
  }
});
