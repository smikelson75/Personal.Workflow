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
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p32-s04-'));
  const responseFile = join(extDir, 'gate-response.json');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  // Lines up to 300 in each file, so that every survivor line exists.
  const rows = Array.from({ length: 297 }, (_, i) => `export const k${i + 4} = ${i + 4};\n`).join('');
  repo.write('src/a.mjs', `export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n${rows}`);
  repo.write('src/b.mjs', `export function b(n) {\n  return n;\n}\n${rows}`);
  repo.write('src/c.mjs', `export function c(n) {\n  return n;\n}\n${rows}`);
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

function editRound(repo, n) {
  repo.write('test/unit/a.test.mjs', `${INITIAL_A}// round ${n} edit\n`);
}

function openRound1(fx, payload) {
  fx.setGate(2, payload);
  const res = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
  assert.equal(res.status, 3, `open failed: ${res.stdout}${res.stderr}`);
  assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S03']);
}

test('[R153-08] check ignores a claim on a summarized no-coverage mutant, and it stays unproven', () => {
  const fx = setupFixture();
  try {
    const nc = surv('src/b.mjs:4:1:Cond', 'no-coverage', 'x > 0');
    openRound1(fx, result([nc]));

    editRound(fx.repo, 1);
    const res = runRound(fx.repo.dir, ['check', 'demo', 'P01', '--claim', 'src/b.mjs:4:1:Cond=same result'], fx.env);
    assert.equal(res.status, 4, `check: ${res.stdout}${res.stderr}`);
    assert.equal(res.stderr.trim(), 'claim ignored: src/b.mjs:4:1:Cond is not under Targets of S03');
    const s03 = readCard(fx.repo, 'S03');
    assert.equal(hasField(s03, 'Claims'), false, `S03 must have no Claims:\n${s03.join('\n')}`);

    fx.setGate(2, result([surv('src/b.mjs:4:1:Cond', 'survived', 'x > 0')]));
    const verdictRes = runRound(fx.repo.dir, ['verdict', 'demo', 'P01'], fx.env);
    assert.equal(verdictRes.status, 0, `verdict: ${verdictRes.stdout}${verdictRes.stderr}`);
    assert.deepEqual(stdoutLines(verdictRes.stdout), [
      'Mutation: fake-mut - 1 files, 0 killed, 1 unproven survivors, score 0.0% on changed lines',
      'Mutation log: reports/m.log',
      'Mutation fix round: closed 0 of 1 survivors, 0 equivalents',
      'Commit: test(demo): kill P01 mutation survivors',
    ]);
  } finally {
    fx.cleanup();
  }
});

test('[R127-18] the Brief counts each summarized no-coverage survivor as closed', () => {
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

    const verdictRes = runRound(fx.repo.dir, ['verdict', 'demo', 'P01'], fx.env);
    assert.equal(verdictRes.status, 0, verdictRes.stderr);
    assert.deepEqual(stdoutLines(verdictRes.stdout), [
      'Mutation: fake-mut - 2 files, 5 killed, 0 unproven survivors, score 100.0% on changed lines',
      'Mutation log: reports/m.log',
      'Mutation fix round: closed 5 of 5 survivors, 0 equivalents',
      'Commit: test(demo): kill P01 mutation survivors',
    ]);
  } finally {
    fx.cleanup();
  }
});

test('[Q-compact-fix-cards] the fix Card holds exactly 32 Targets and No coverage lines', () => {
  const fx = setupFixture();
  try {
    const files = ['src/a.mjs', 'src/b.mjs', 'src/c.mjs'];
    const survivors = [];
    for (let i = 1; i <= 29; i += 1) survivors.push(surv(`${files[i % 3]}:${i}:1:Cond`, 'survived', `n > ${i}`));
    for (let i = 0; i < 200; i += 1) survivors.push(surv(`${files[i % 3]}:${100 + i}:1:Arith`, 'no-coverage', `n - ${i}`));
    openRound1(fx, result(survivors));

    const card = readCard(fx.repo, 'S03');
    const targets = field(card, 'Targets').subs;
    const noCoverage = field(card, 'No coverage').subs;
    assert.equal(targets.length, 29, 'Targets');
    assert.equal(noCoverage.length, 3, 'No coverage');
    assert.equal(targets.length + noCoverage.length, 32);
  } finally {
    fx.cleanup();
  }
});
