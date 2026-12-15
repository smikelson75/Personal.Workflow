import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-round.mjs';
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

function hasGuardrails(section) {
  return section.some((line) => line.startsWith('- **Guardrails:**'));
}

// Asserts the `- **Guardrails:**` line follows the Critique block directly and holds exactly `expected`.
function assertGuardrails(section, expected) {
  const critIdx = section.findIndex((line) => line.startsWith('- **Critique:**'));
  assert.notEqual(critIdx, -1, `missing Critique in:\n${section.join('\n')}`);
  let after = critIdx + 1;
  while (after < section.length && /^\s+- /.test(section[after])) {
    after += 1;
  }
  assert.equal(
    section[after],
    '- **Guardrails:**',
    `expected - **Guardrails:** directly after the Critique block in:\n${section.join('\n')}`,
  );
  assert.deepEqual(subBullets(section, 'Guardrails'), expected);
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

function setupFixture({ skillText = DEFAULT_SKILL, homeSkillText = null } = {}) {
  const repo = tempRepo();
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p29-s03-'));
  const responseFile = join(extDir, 'gate-response.json');
  const homeDir = join(extDir, 'home');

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
  repo.write('.github/skills/fake-mut/SKILL.md', skillText);
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_SCRIPT);
  repo.commit('phase setup');

  const env = { GATE_RESPONSE_FILE: responseFile };

  if (homeSkillText !== null) {
    const addonDir = join(homeDir, '.workflow-core', 'language-addons', 'node-esm', 'fake-mut');
    mkdirSync(join(addonDir, 'scripts'), { recursive: true });
    writeFileSync(join(addonDir, 'SKILL.md'), homeSkillText);
    writeFileSync(join(addonDir, 'scripts', 'mutation-gate.mjs'), GATE_SCRIPT);
    env.WORKFLOW_HOME = homeDir;
  }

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

const CRASHED = {
  files: [],
  unitSuites: [],
  counts: { killed: 0, survived: 0 },
  survivors: [],
  cause: 'tool crashed',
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

const GUARDRAIL_BULLETS = [
  '  - Keep each new test under 50 ms.',
  '  - Never stub `Date`.',
  '  - Assert return values, not logs.',
];

// Opens round 1 (Card S03) and returns after asserting it dispatched.
function openRound1(repo, env, setGate) {
  setGate(2, FIRST_RUN);
  const openRes = runRound(repo.dir, ['open', 'demo', 'P01'], env);
  assert.equal(openRes.status, 3, `open failed: ${openRes.stderr}`);
  assert.deepEqual(stdoutLines(openRes.stdout), ['Dispatch: S03']);
}

test('[R156-01] check puts the add-on guardrails in the Card right after a reverted exit 1 round, in order', () => {
  const { repo, env, setGate, cleanup } = setupFixture({ skillText: GUARDRAIL_SKILL });
  try {
    openRound1(repo, env, setGate);

    setGate(1, CRASHED);
    const checkRes = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(checkRes.status, 3, `check failed: ${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Dispatch: S04']);

    assertGuardrails(readCard(repo, 'S04'), GUARDRAIL_BULLETS);
    assert.equal(hasGuardrails(readCard(repo, 'S03')), false, 'the failed round Card must have no Guardrails');
  } finally {
    cleanup();
  }
});

test('[R156-02] check leaves Guardrails off the Card after a round that failed with a survivor left unclaimed', () => {
  const { repo, env, setGate, cleanup } = setupFixture({ skillText: GUARDRAIL_SKILL });
  try {
    openRound1(repo, env, setGate);

    setGate(1, CRASHED);
    const check1 = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(check1.status, 3, `round 1 check failed: ${check1.stderr}`);
    assert.deepEqual(stdoutLines(check1.stdout), ['Dispatch: S04']);
    assertGuardrails(readCard(repo, 'S04'), GUARDRAIL_BULLETS);

    setGate(2, {
      files: ['src/a.mjs'],
      unitSuites: ['test/unit/**/*.test.mjs'],
      counts: { killed: 1, survived: 1 },
      survivors: [SURVIVOR_ARITH],
      cause: null,
      log: 'reports/m.log',
    });
    const check2 = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(check2.status, 3, `round 2 check failed: ${check2.stderr}`);
    assert.deepEqual(stdoutLines(check2.stdout), ['Dispatch: S05']);

    assert.equal(hasGuardrails(readCard(repo, 'S05')), false, 'S05 must have no Guardrails');
  } finally {
    cleanup();
  }
});

test('[R156-03] check opens the next Card without Guardrails when the add-on has no guardrails section', () => {
  const { repo, env, setGate, cleanup } = setupFixture();
  try {
    openRound1(repo, env, setGate);

    setGate(1, CRASHED);
    const checkRes = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(checkRes.status, 3, `check failed: ${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Dispatch: S04']);

    assert.equal(hasGuardrails(readCard(repo, 'S04')), false, 'S04 must have no Guardrails');
  } finally {
    cleanup();
  }
});

test('[R156-04] open and fail write no Guardrails even when the add-on has a guardrails section', () => {
  const { repo, env, setGate, cleanup } = setupFixture({ skillText: GUARDRAIL_SKILL });
  try {
    openRound1(repo, env, setGate);
    assert.equal(hasGuardrails(readCard(repo, 'S03')), false, 'the opened Card must have no Guardrails');

    const failRes = runRound(repo.dir, ['fail', 'demo', 'P01', '--reason', 'card stopped'], env);
    assert.equal(failRes.status, 3, `fail failed: ${failRes.stderr}`);
    assert.deepEqual(stdoutLines(failRes.stdout), ['Dispatch: S04']);

    assert.equal(hasGuardrails(readCard(repo, 'S04')), false, 'the Card after a fail must have no Guardrails');
    assert.equal(hasGuardrails(readCard(repo, 'S03')), false, 'the failed Card must have no Guardrails');
  } finally {
    cleanup();
  }
});

test('[R126-14] Guardrails holds only the column-0 bullets of the section, not nested or later-section bullets', () => {
  const skillText = [
    '# fake-mut',
    '',
    '- **Mutation stack:** fake-stack',
    '',
    '## Fix-round guardrails',
    '',
    '- first rule',
    '  - nested',
    '* star bullet',
    'plain prose line',
    '',
    '## Repair',
    '',
    '- later',
    '',
  ].join('\n');
  const { repo, env, setGate, cleanup } = setupFixture({ skillText });
  try {
    openRound1(repo, env, setGate);

    setGate(1, CRASHED);
    const checkRes = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(checkRes.status, 3, `check failed: ${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Dispatch: S04']);

    const s04 = readCard(repo, 'S04');
    assertGuardrails(s04, ['  - first rule', '  - star bullet']);
    const guardrails = subBullets(s04, 'Guardrails').join('\n');
    assert.ok(!guardrails.includes('nested'), `Guardrails must not hold nested:\n${guardrails}`);
    assert.ok(!guardrails.includes('later'), `Guardrails must not hold later:\n${guardrails}`);
  } finally {
    cleanup();
  }
});

test('[R156-05] Home layout takes the guardrails from the Home add-on, not the Project Repo copy', () => {
  const repoSkill = ['# fake-mut', '', '- **Mutation stack:** fake-stack', '', '## Fix-round guardrails', '', '- repo rule', ''].join(
    '\n',
  );
  const homeSkill = ['# fake-mut', '', '- **Mutation stack:** node-esm', '', '## Fix-round guardrails', '', '- home rule', ''].join(
    '\n',
  );
  const { repo, env, setGate, cleanup } = setupFixture({ skillText: repoSkill, homeSkillText: homeSkill });
  try {
    openRound1(repo, env, setGate);

    setGate(1, CRASHED);
    const checkRes = runRound(repo.dir, ['check', 'demo', 'P01'], env);
    assert.equal(checkRes.status, 3, `check failed: ${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Dispatch: S04']);

    const s04 = readCard(repo, 'S04');
    assertGuardrails(s04, ['  - home rule']);
    assert.ok(!s04.join('\n').includes('repo rule'), `S04 must not hold repo rule:\n${s04.join('\n')}`);
  } finally {
    cleanup();
  }
});
