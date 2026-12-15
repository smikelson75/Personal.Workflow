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
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const INITIAL_A =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n';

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
  return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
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

function field(section, name) {
  const idx = section.findIndex((line) => line.startsWith(`- **${name}:**`));
  assert.notEqual(idx, -1, `missing field ${name} in:\n${section.join('\n')}`);
  const subs = [];
  for (let i = idx + 1; i < section.length && section[i].startsWith('  - '); i += 1) subs.push(section[i]);
  return { line: section[idx], subs };
}

function hasField(section, name) {
  return section.some((line) => line.startsWith(`- **${name}:**`));
}

function readCard(repo, id) {
  return cardSection(readFileSync(join(repo.dir, PHASE_FILE), 'utf8'), id);
}

function setupFixture() {
  const repo = tempRepo();
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p32-s04-'));
  const responseFile = join(extDir, 'gate-response.json');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n');
  repo.write('src/b.mjs', 'export function b(n) {\n  return n;\n}\n');
  repo.write('src/c.mjs', 'export function c(n) {\n  return n;\n}\n');
  repo.write('test/unit/a.test.mjs', INITIAL_A);
  repo.write(
    'test/unit/b.test.mjs',
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("b", () => assert.equal(1, 1));\n',
  );
  const baseSha = repo.commit('base');

  repo.write(
    PLAN_FILE,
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
      ...[1, 2].flatMap((n) => [
        `## S0${n} - Slice ${n}`,
        '',
        '- **Kind:** build',
        `- **Goal:** Slice ${n}`,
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
      ]),
    ].join('\n'),
  );
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
      'if (spec.payload.log) {',
      "  mkdirSync('reports', { recursive: true });",
      "  writeFileSync(spec.payload.log, 'fake mutation log\\n');",
      '}',
      'console.log(JSON.stringify(spec.payload));',
      'process.exit(spec.status);',
      '',
    ].join('\n'),
  );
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

function surv(id, status, diff) {
  const [file, line, , mutator] = id.split(':');
  return { id, file, line: Number(line), mutator, status, diff };
}

function result(survivors, killed = 0) {
  const files = [...new Set(survivors.map((s) => s.file))].sort();
  return {
    files: files.length > 0 ? files : ['src/a.mjs'],
    unitSuites: ['test/unit/**/*.test.mjs'],
    counts: {
      killed,
      survived: survivors.filter((s) => s.status === 'survived').length,
      noCoverage: survivors.filter((s) => s.status === 'no-coverage').length,
    },
    survivors,
    cause: null,
    log: 'reports/m.log',
  };
}

function exit1(cause) {
  return { files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause, log: 'reports/m.log' };
}

function editRound(repo, n) {
  repo.write('test/unit/a.test.mjs', `${INITIAL_A}// round ${n} edit\n`);
}

const ARITH = () => surv('src/a.mjs:9:2:Arith', 'survived', 'n - 1');
const NC_B = () => [surv('src/b.mjs:4:1:Cond', 'no-coverage', 'x + 1'), surv('src/b.mjs:5:1:Cond', 'no-coverage', 'x + 2')];
const MIXED = () => result([ARITH(), ...NC_B()]);

const ARITH_LINE = '  - `src/a.mjs:9:2:Arith` - `src/a.mjs:9` Arith -> `n - 1`';
const NC_LINE = '  - `src/b.mjs` - 2 no-coverage mutants on lines 4-5';
const LIST_PLAIN = 'src/a.mjs:9:2:Arith; src/b.mjs - 2 no-coverage mutants on lines 4-5';
const LIST_TICKS = '`src/a.mjs:9:2:Arith`; src/b.mjs - 2 no-coverage mutants on lines 4-5';

function openRound1(fx, payload) {
  fx.setGate(2, payload);
  const res = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
  assert.equal(res.status, 3, `open failed: ${res.stdout}${res.stderr}`);
  assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S03']);
}

function checkRound(fx, n, expectedStatus, dispatch, args = []) {
  editRound(fx.repo, n);
  const res = runRound(fx.repo.dir, ['check', 'demo', 'P01', ...args], fx.env);
  assert.equal(res.status, expectedStatus, `round ${n} check: ${res.stdout}${res.stderr}`);
  if (dispatch !== null) assert.deepEqual(stdoutLines(res.stdout), [`Dispatch: ${dispatch}`]);
  return res;
}

test('[R153-07] check carries target ids and no-coverage lines to the next Card and states both in Outcome', () => {
  const fx = setupFixture();
  try {
    openRound1(fx, MIXED());
    fx.setGate(2, MIXED());
    const res = checkRound(fx, 1, 3, 'S04');
    assert.equal(res.status, 3);

    const s04 = readCard(fx.repo, 'S04');
    assert.deepEqual(field(s04, 'Targets').subs, [ARITH_LINE]);
    assert.deepEqual(field(s04, 'No coverage').subs, [NC_LINE]);

    const s03 = readCard(fx.repo, 'S03');
    assert.ok(
      s03.includes(`- **Outcome:** round 1 failed - survivors remain: ${LIST_PLAIN}`),
      `S03 Outcome wrong:\n${s03.join('\n')}`,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R153-08] check ignores a claim on a summarized no-coverage mutant and lists it exactly in the next Card', () => {
  const fx = setupFixture();
  try {
    const nc = surv('src/b.mjs:4:1:Cond', 'no-coverage', 'x > 0');
    openRound1(fx, result([nc]));

    fx.setGate(2, result([surv('src/b.mjs:4:1:Cond', 'survived', 'x > 0')]));
    const res = checkRound(fx, 1, 3, 'S04', ['--claim', 'src/b.mjs:4:1:Cond=same result']);
    assert.equal(res.stderr.trim(), 'claim ignored: src/b.mjs:4:1:Cond is not under Targets of S03');

    const s03 = readCard(fx.repo, 'S03');
    assert.equal(hasField(s03, 'Claims'), false, `S03 must have no Claims:\n${s03.join('\n')}`);
    const s04 = readCard(fx.repo, 'S04');
    assert.deepEqual(field(s04, 'Targets').subs, ['  - `src/b.mjs:4:1:Cond` - `src/b.mjs:4` Cond -> `x > 0`']);
  } finally {
    fx.cleanup();
  }
});

function assertS05Matches(fx) {
  const s04 = readCard(fx.repo, 'S04');
  const s05 = readCard(fx.repo, 'S05');
  assert.deepEqual(field(s05, 'Targets').subs, field(s04, 'Targets').subs);
  assert.deepEqual(field(s05, 'No coverage').subs, field(s04, 'No coverage').subs);
  assert.deepEqual(field(s05, 'Targets').subs, [ARITH_LINE]);
  assert.deepEqual(field(s05, 'No coverage').subs, [NC_LINE]);
}

test('[R153-09] a failed round 2 hands round 3 the same Targets and No coverage lines', () => {
  const fx = setupFixture();
  try {
    openRound1(fx, MIXED());
    fx.setGate(2, MIXED());
    checkRound(fx, 1, 3, 'S04');
    fx.setGate(1, exit1('4 mutants errored at runtime'));
    checkRound(fx, 2, 3, 'S05');
    assertS05Matches(fx);
  } finally {
    fx.cleanup();
  }

  const fx2 = setupFixture();
  try {
    openRound1(fx2, MIXED());
    fx2.setGate(2, MIXED());
    checkRound(fx2, 1, 3, 'S04');
    editRound(fx2.repo, 2);
    const res = runRound(fx2.repo.dir, ['fail', 'demo', 'P01', '--reason', 'card stopped'], fx2.env);
    assert.equal(res.status, 3, `fail failed: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S05']);
    assertS05Matches(fx2);
  } finally {
    fx2.cleanup();
  }
});

test('[R153-10] an exhausted round 3 lists id survivors and no-coverage lines in Survivors and Diagnosis', () => {
  const fx = setupFixture();
  try {
    openRound1(fx, MIXED());
    fx.setGate(2, MIXED());
    checkRound(fx, 1, 3, 'S04');
    checkRound(fx, 2, 3, 'S05');
    const res = checkRound(fx, 3, 5, null);
    const line = stdoutLines(res.stdout).find((l) => l.startsWith('Survivors: '));
    assert.equal(line, `Survivors: ${LIST_TICKS}`);

    const s05 = readCard(fx.repo, 'S05');
    const diagnosis = field(s05, 'Diagnosis').line;
    assert.ok(
      diagnosis.startsWith(`- **Diagnosis:** remaining survivors: ${LIST_TICKS}; rounds: 3;`),
      `Diagnosis wrong: ${diagnosis}`,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R127-18] the Brief counts each summarized no-coverage survivor as killed', () => {
  const fx = setupFixture();
  try {
    const targets = [surv('src/a.mjs:9:2:Arith', 'survived', 'n - 1'), surv('src/a.mjs:2:3:Cond', 'survived', 'true')];
    const nc = [4, 5, 6].map((n) => surv(`src/b.mjs:${n}:1:Cond`, 'no-coverage', `x + ${n}`));
    openRound1(fx, result([...targets, ...nc]));
    const s03 = readCard(fx.repo, 'S03');
    assert.equal(field(s03, 'Targets').subs.length, 2);

    fx.setGate(0, { ...result([], 5), files: ['src/a.mjs', 'src/b.mjs'] });
    editRound(fx.repo, 1);
    const checkRes = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(checkRes.status, 4, `check: ${checkRes.stdout}${checkRes.stderr}`);
    assert.deepEqual(stdoutLines(checkRes.stdout), ['Review: S03']);

    const verdictRes = runRound(fx.repo.dir, ['verdict', 'demo', 'P01', 'approve'], fx.env);
    assert.equal(verdictRes.status, 0, verdictRes.stderr);
    assert.deepEqual(stdoutLines(verdictRes.stdout), [
      'Mutation: fake-mut - 2 files, 5 killed, 0 survived, 0 no coverage, score 100.0%',
      'Mutation log: reports/m.log',
      'Mutation fixes: 1 rounds, 5 survivors killed, 0 equivalents',
    ]);
  } finally {
    fx.cleanup();
  }
});

test('[Q-compact-fix-cards] round 1 and round 2 Cards each hold exactly 32 Targets and No coverage lines', () => {
  const fx = setupFixture();
  try {
    const files = ['src/a.mjs', 'src/b.mjs', 'src/c.mjs'];
    const survivors = [];
    for (let i = 1; i <= 29; i += 1) survivors.push(surv(`${files[i % 3]}:${i}:1:Cond`, 'survived', `n > ${i}`));
    for (let i = 0; i < 200; i += 1) survivors.push(surv(`${files[i % 3]}:${100 + i}:1:Arith`, 'no-coverage', `n - ${i}`));
    openRound1(fx, result(survivors));
    fx.setGate(2, result(survivors));
    checkRound(fx, 1, 3, 'S04');

    for (const id of ['S03', 'S04']) {
      const card = readCard(fx.repo, id);
      const targets = field(card, 'Targets').subs;
      const noCoverage = field(card, 'No coverage').subs;
      assert.equal(targets.length, 29, `${id} Targets`);
      assert.equal(noCoverage.length, 3, `${id} No coverage`);
      assert.equal(targets.length + noCoverage.length, 32, id);
    }
  } finally {
    fx.cleanup();
  }
});
