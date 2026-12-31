import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const WAIVER_FILE = '.workflow/mutation-waivers.json';
const INITIAL_A =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n';

// src/a.mjs: line 1 header, line k (2..11) is `  const v<k-1> = n + <k-1>;`, line 12 closes.
function aLine(k) {
  return `  const v${k - 1} = n + ${k - 1};`;
}
const A_LINES = ['export function a(n) {', ...Array.from({ length: 10 }, (_, i) => aLine(i + 2)), '}'];
const SRC_A = `${A_LINES.join('\n')}\n`;
const SRC_B = 'export function b(n) {\n  return n;\n}\n';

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

function cmp(x, y) {
  return x < y ? -1 : x > y ? 1 : 0;
}

function waiver(file, mutator, source, diff, occurrences, reason, approvedBy = 'mutation-reviewer') {
  return { file, mutator, source, diff, occurrences, reason, approvedBy };
}

function waiverText(waivers) {
  const sorted = [...waivers].sort(
    (p, q) => cmp(p.file, q.file) || cmp(p.mutator, q.mutator) || cmp(p.source, q.source) || cmp(p.diff, q.diff),
  );
  return `${JSON.stringify({ waivers: sorted }, null, 2)}\n`;
}

function readWaiverText(fx) {
  assert.ok(existsSync(join(fx.repo.dir, WAIVER_FILE)), `${WAIVER_FILE} does not exist`);
  return readFileSync(join(fx.repo.dir, WAIVER_FILE), 'utf8');
}

function setupFixture({ config = '{"addon": "fake-mut"}\n', waivers = null, files = {} } = {}) {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p33-s04-'));
  const responseFile = join(extDir, 'gate-response.json');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', SRC_A);
  repo.write('src/b.mjs', SRC_B);
  for (const [path, text] of Object.entries(files)) repo.write(path, text);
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
  repo.write('mutation.workflow.json', config);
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
  const waiverFileText = waivers === null ? null : waiverText(waivers);
  if (waiverFileText !== null) repo.write(WAIVER_FILE, waiverFileText);
  repo.commit('phase setup');

  const env = { GATE_RESPONSE_FILE: responseFile };

  return {
    repo,
    env,
    setGate(status, payload) {
      writeFileSync(responseFile, JSON.stringify({ status, payload }));
    },
    cleanup() {
      repo.cleanup();
      rmSync(extDir, { recursive: true, force: true });
    },
  };
}

function surv(id, diff) {
  const [file, line, , mutator] = id.split(':');
  return { id, file, line: Number(line), mutator, status: 'survived', diff };
}

function result(survivors, killed = 0) {
  const files = [...new Set(survivors.map((s) => s.file))].sort();
  return {
    files: files.length > 0 ? files : ['src/a.mjs'],
    unitSuites: ['test/unit/**/*.test.mjs'],
    counts: { killed, survived: survivors.length, noCoverage: 0 },
    survivors,
    cause: null,
    log: 'reports/m.log',
  };
}

function editRound(repo, n) {
  repo.write('test/unit/a.test.mjs', `${INITIAL_A}// round ${n} edit\n`);
}

function claimArgs(pairs, flag) {
  return pairs.flatMap(([id, reason]) => [flag, `${id}=${reason}`]);
}

// Opens round 1 on `first`, then checks round 1 against `rerun` with `claims`; ends awaiting review.
function toReview(fx, first, rerun, claims) {
  fx.setGate(2, result(first));
  const opened = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
  assert.equal(opened.status, 3, `open: ${opened.stdout}${opened.stderr}`);
  assert.deepEqual(stdoutLines(opened.stdout), ['Dispatch: S03']);
  fx.setGate(2, result(rerun));
  editRound(fx.repo, 1);
  const checked = runRound(fx.repo.dir, ['check', 'demo', 'P01', ...claimArgs(claims, '--claim')], fx.env);
  assert.equal(checked.status, 4, `check: ${checked.stdout}${checked.stderr}`);
  assert.deepEqual(stdoutLines(checked.stdout), ['Review: S03']);
}

function approve(fx, confirmed) {
  return runRound(fx.repo.dir, ['verdict', 'demo', 'P01', ...claimArgs(confirmed, '--confirmed')], fx.env);
}

const COND = (n) => surv(`src/a.mjs:${n}:1:Cond`, 'true');

test('[R158-04] verdict writes the 2 confirmed equivalents to a new Waiver File and counts them', () => {
  const fx = setupFixture();
  try {
    const arith = surv('src/a.mjs:3:1:Arith', 'n - 1');
    const cond = COND(2);
    const claims = [
      [cond.id, 'dead branch'],
      [arith.id, 'same result'],
    ];
    toReview(fx, [cond, arith], [cond, arith], claims);
    assert.equal(existsSync(join(fx.repo.dir, WAIVER_FILE)), false);

    const res = approve(fx, claims);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);

    const expected = waiverText([
      waiver('src/a.mjs', 'Cond', aLine(2), 'true', [1], 'dead branch'),
      waiver('src/a.mjs', 'Arith', aLine(3), 'n - 1', [1], 'same result'),
    ]);
    assert.equal(readWaiverText(fx), expected);
    assert.ok(aLine(2).startsWith('  '), 'fixture source line keeps its leading spaces');

    const out = stdoutLines(res.stdout);
    const logIdx = out.indexOf('Mutation log: reports/m.log');
    assert.notEqual(logIdx, -1, res.stdout);
    assert.equal(out[logIdx + 1], 'Mutation waivers: 2 persisted, 0 matched this run, 2 new');
  } finally {
    fx.cleanup();
  }
});

test('[R160-04] waiverCap 5 with 6 matched Waivers and 4 new equivalents asks no question and counts 10 / 6 / 4', () => {
  const matched = [2, 3, 4, 5, 6, 7].map((n) => COND(n));
  const added = [8, 9, 10, 11].map((n) => COND(n));
  const committed = matched.map((s, i) => waiver('src/a.mjs', 'Cond', aLine(s.line), 'true', [1], `old ${i + 1}`));
  const fx = setupFixture({ config: '{"addon": "fake-mut", "waiverCap": 5}\n', waivers: committed });
  try {
    const claims = added.map((s, i) => [s.id, `new ${i + 1}`]);
    toReview(fx, [...matched, ...added], [...matched, ...added], claims);

    const res = approve(fx, claims);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    const out = stdoutLines(res.stdout);
    assert.equal(out.filter((l) => l.startsWith('Question:')).length, 0, res.stdout);
    assert.equal(out.filter((l) => l.startsWith('Equivalent: ')).length, 4, res.stdout);
    assert.ok(out.includes('Mutation waivers: 10 persisted, 6 matched this run, 4 new'), res.stdout);
    assert.equal(JSON.parse(readWaiverText(fx)).waivers.length, 10);
  } finally {
    fx.cleanup();
  }
});
