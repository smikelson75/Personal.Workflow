import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';

function runRound(repoDir, args, extraEnv) {
  const env = { ...process.env, ...extraEnv };
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: repoDir,
    encoding: 'utf8',
    env,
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

// Splits on LF / CRLF only, so U+2028, U+2029, and a lone CR stay inside their line.
function cardSection(phaseText, id) {
  const lines = phaseText.split(/\r?\n/);
  const start = lines.findIndex((line) => line.startsWith(`## ${id} - `));
  assert.notEqual(start, -1, `missing Card section ${id}`);
  const rest = lines.slice(start + 1);
  const next = rest.findIndex((line) => line.startsWith('## '));
  return next === -1 ? lines.slice(start) : lines.slice(start, start + 1 + next);
}

// Sub-bullet lines directly under a `- **<label>:**` line, or null when the label is absent.
function subBullets(section, label) {
  const idx = section.findIndex((line) => line.startsWith(`- **${label}:**`));
  if (idx === -1) {
    return null;
  }
  const subs = [];
  for (let i = idx + 1; i < section.length && /^\s+- /.test(section[i]); i += 1) {
    subs.push(section[i]);
  }
  return subs;
}

const GATE_SCRIPT = [
  "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
  "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
  'if (spec.payload.log) {',
  "  mkdirSync('reports', { recursive: true });",
  "  writeFileSync(spec.payload.log, 'fake mutation log\\n');",
  '}',
  'console.log(JSON.stringify(spec.payload));',
  'process.exit(spec.status);',
  '',
].join('\n');

const BULLETS = [
  'Keep each new test\u2028under 50 ms.',
  'Never stub\u2029`Date`.',
  'Assert return values,\rnot logs.',
  'Name each test after its behavior.',
];

const GUARDRAIL_SKILL = [
  '# fake-mut',
  '',
  '- **Mutation stack:** fake-stack',
  '',
  '## Fix-round guardrails',
  '',
  ...BULLETS.map((bullet) => `- ${bullet}`),
  '',
].join('\n');

function setupFixture() {
  const repo = tempRepo();
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p30-s01-'));
  const responseFile = join(extDir, 'gate-response.json');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n');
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
      `- Phase base: \`${baseSha}\``,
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
  repo.write('.github/skills/fake-mut/SKILL.md', GUARDRAIL_SKILL);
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

const FIRST_RUN = {
  files: ['src/a.mjs'],
  unitSuites: ['test/unit/**/*.test.mjs'],
  counts: { killed: 0, survived: 1 },
  survivors: [
    {
      id: 'src/a.mjs:2:10:Cond',
      file: 'src/a.mjs',
      line: 2,
      mutator: 'Cond',
      status: 'survived',
      diff: '-  return n > 0 ? n + 1 : 0;\n+  return true ? n + 1 : 0;',
    },
  ],
  cause: null,
  log: 'reports/m.log',
};

const CRASHED = {
  files: [],
  unitSuites: [],
  counts: { killed: 0, survived: 0 },
  survivors: [],
  cause: 'tool crashed',
  log: 'reports/m.log',
};

test('[R156-07] check keeps guardrail bullets holding U+2028, U+2029, or a lone CR, verbatim and in order', () => {
  const { repo, env, setGate, cleanup } = setupFixture();
  try {
    setGate(2, FIRST_RUN);
    const openRes = runRound(repo.dir, ['open', 'demo', 'P01'], env);
    assert.equal(openRes.status, 3, `open failed: ${openRes.stdout}${openRes.stderr}`);
    assert.deepEqual(stdoutLines(openRes.stdout), ['Dispatch: S03']);

    setGate(1, CRASHED);
    const checkRes = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(checkRes.status, 3, `check failed: ${checkRes.stdout}${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Dispatch: S04']);

    const card = cardSection(readFileSync(join(repo.dir, PHASE_FILE), 'utf8'), 'S04');
    assert.deepEqual(
      subBullets(card, 'Guardrails'),
      BULLETS.map((bullet) => `  - ${bullet}`),
    );
  } finally {
    cleanup();
  }
});
