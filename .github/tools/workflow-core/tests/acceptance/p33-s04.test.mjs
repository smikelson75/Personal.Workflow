import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/mutation-round.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const WAIVER_FILE = '.workflow/mutation-waivers.json';
const INITIAL_A =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { a } from "../../src/a.mjs";\ntest("a", () => assert.equal(a(1), 2));\n';
const CONTINUE_LINE = 'Continue: run /work-planner demo in a fresh Conversation.';

// src/a.mjs: line 1 header, line k (2..11) is `  const v<k-1> = n + <k-1>;`, line 12 closes.
function aLine(k) {
  return `  const v${k - 1} = n + ${k - 1};`;
}
const A_LINES = ['export function a(n) {', ...Array.from({ length: 10 }, (_, i) => aLine(i + 2)), '}'];
const SRC_A = `${A_LINES.join('\n')}\n`;
const SRC_B = 'export function b(n) {\n  return n;\n}\n';

// The same text on lines 2, 5, and 8 of src/paths.mjs.
const COPY = String.raw`  return s.replace(/\\/g, '/');`;
const SRC_PATHS_3 = [
  'export function p1(s) {',
  COPY,
  '}',
  'export function p2(s) {',
  COPY,
  '}',
  'export function p3(s) {',
  COPY,
  '}',
  '',
].join('\n');
const SRC_PATHS_1 = ['export function p1(s) {', COPY, '}', ''].join('\n');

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

function gitStatusPaths(repoDir) {
  const res = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: repoDir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git status failed: ${res.stderr}`);
  return res.stdout
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => line.slice(3))
    .sort();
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
    waiverFileText,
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

function exit1(cause) {
  return { files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause, log: 'reports/m.log' };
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
  return runRound(fx.repo.dir, ['verdict', 'demo', 'P01', 'approve', ...claimArgs(confirmed, '--confirmed')], fx.env);
}

const COND = (n) => surv(`src/a.mjs:${n}:1:Cond`, 'true');

test('[R158-04] approve within the cap writes the 2 confirmed equivalents to a new Waiver File and counts them', () => {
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

test('[R158-05] over the default cap nothing is written at exit 6, and cap approve writes 4 developer Waivers', () => {
  const fx = setupFixture();
  try {
    const survivors = [2, 3, 4, 5].map(COND);
    const claims = survivors.map((s, i) => [s.id, `reason ${i + 1}`]);
    toReview(fx, survivors, survivors, claims);

    const verdictRes = approve(fx, claims);
    assert.equal(verdictRes.status, 6, `${verdictRes.stdout}${verdictRes.stderr}`);
    assert.equal(stdoutLines(verdictRes.stdout)[0], 'Question: 4 confirmed equivalents exceed the cap of 3');
    assert.equal(existsSync(join(fx.repo.dir, WAIVER_FILE)), false);

    const capRes = runRound(fx.repo.dir, ['cap', 'demo', 'P01', 'approve'], fx.env);
    assert.equal(capRes.status, 0, `${capRes.stdout}${capRes.stderr}`);
    const expected = waiverText(
      survivors.map((s, i) => waiver('src/a.mjs', 'Cond', aLine(s.line), 'true', [1], `reason ${i + 1}`, 'developer')),
    );
    assert.equal(readWaiverText(fx), expected);
    assert.ok(stdoutLines(capRes.stdout).includes('Mutation waivers: 4 persisted, 0 matched this run, 4 new'), capRes.stdout);
  } finally {
    fx.cleanup();
  }
});

test('[R158-06] cap decline leaves the committed Waiver File byte-identical and prints its count before Continue', () => {
  const committed = [waiver('src/b.mjs', 'Cond', '  return n;', 'true', [1], 'kept')];
  const fx = setupFixture({ waivers: committed });
  try {
    const survivors = [2, 3, 4, 5].map(COND);
    const claims = survivors.map((s, i) => [s.id, `reason ${i + 1}`]);
    toReview(fx, survivors, survivors, claims);
    assert.equal(approve(fx, claims).status, 6);

    const res = runRound(fx.repo.dir, ['cap', 'demo', 'P01', 'decline'], fx.env);
    assert.equal(res.status, 5, `${res.stdout}${res.stderr}`);
    assert.equal(readWaiverText(fx), fx.waiverFileText);

    const out = stdoutLines(res.stdout);
    assert.equal(out[out.length - 1], CONTINUE_LINE);
    assert.equal(out[out.length - 2], 'Mutation waivers: 1 persisted, 0 matched this run, 0 new');
    assert.deepEqual(gitStatusPaths(fx.repo.dir), [PHASE_FILE, PLAN_FILE]);
  } finally {
    fx.cleanup();
  }
});

test('[R158-07] exhaustion within the cap writes the round 1 equivalent; a contract breach writes nothing', () => {
  const equivalent = COND(2);
  const other = surv('src/a.mjs:3:1:Arith', 'n - 1');
  const rejectRound1 = (fx) => {
    toReview(fx, [equivalent, other], [equivalent, other], [
      [equivalent.id, 'dead branch'],
      [other.id, 'maybe'],
    ]);
    const res = runRound(
      fx.repo.dir,
      ['verdict', 'demo', 'P01', 'reject', '--confirmed', `${equivalent.id}=dead branch`, '--critique', 'the second claim is wrong'],
      fx.env,
    );
    assert.equal(res.status, 3, `${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S04']);
  };

  const fx = setupFixture();
  try {
    rejectRound1(fx);
    fx.setGate(1, exit1('4 mutants errored at runtime'));
    editRound(fx.repo, 2);
    const r2 = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(r2.status, 3, `${r2.stdout}${r2.stderr}`);
    assert.deepEqual(stdoutLines(r2.stdout), ['Dispatch: S05']);
    editRound(fx.repo, 3);
    const r3 = runRound(fx.repo.dir, ['check', 'demo', 'P01'], fx.env);
    assert.equal(r3.status, 5, `${r3.stdout}${r3.stderr}`);

    assert.equal(
      readWaiverText(fx),
      waiverText([waiver('src/a.mjs', 'Cond', aLine(2), 'true', [1], 'dead branch')]),
    );
    assert.equal(readFileSync(join(fx.repo.dir, 'test/unit/a.test.mjs'), 'utf8'), INITIAL_A);
    assert.deepEqual(gitStatusPaths(fx.repo.dir), [WAIVER_FILE, PHASE_FILE, PLAN_FILE]);
  } finally {
    fx.cleanup();
  }

  const fx2 = setupFixture();
  try {
    rejectRound1(fx2);
    fx2.setGate(7, exit1('unused'));
    editRound(fx2.repo, 2);
    const res = runRound(fx2.repo.dir, ['check', 'demo', 'P01'], fx2.env);
    assert.equal(res.status, 1, `${res.stdout}${res.stderr}`);
    assert.equal(existsSync(join(fx2.repo.dir, WAIVER_FILE)), false);
  } finally {
    fx2.cleanup();
  }
});

test('[R159-05] a confirmed third copy merges into the Waiver: occurrences union, new reason, counts 1 / 2 / 1', () => {
  const committed = [waiver('src/paths.mjs', 'Regex', COPY, 'replaceAll', [1, 2], 'old')];
  const fx = setupFixture({ waivers: committed, files: { 'src/paths.mjs': SRC_PATHS_3 } });
  try {
    const all = [2, 5, 8].map((n) => surv(`src/paths.mjs:${n}:1:Regex`, 'replaceAll'));
    toReview(fx, all, all, [[all[2].id, 'new']]);

    const res = approve(fx, [[all[2].id, 'new']]);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.equal(
      readWaiverText(fx),
      waiverText([waiver('src/paths.mjs', 'Regex', COPY, 'replaceAll', [1, 2, 3], 'new')]),
    );
    assert.ok(
      stdoutLines(res.stdout).includes('Mutation waivers: 1 persisted, 2 matched this run, 1 new'),
      res.stdout,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R159-06] a write prunes Waivers of deleted files, vanished lines, and extra occurrences; a clean first run does not write', () => {
  const stale = [
    waiver('src/old.mjs', 'Cond', '  return 1;', 'true', [1], 'gone file'),
    waiver('src/paths.mjs', 'Regex', '  return gone();', 'x', [1], 'gone line'),
    waiver('src/paths.mjs', 'Regex', COPY, 'replaceAll', [1, 2], 'two to one'),
  ];
  const fx = setupFixture({ waivers: stale, files: { 'src/paths.mjs': SRC_PATHS_1 } });
  try {
    const eq = COND(2);
    toReview(fx, [eq], [eq], [[eq.id, 'dead branch']]);
    const res = approve(fx, [[eq.id, 'dead branch']]);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.equal(
      readWaiverText(fx),
      waiverText([
        waiver('src/a.mjs', 'Cond', aLine(2), 'true', [1], 'dead branch'),
        waiver('src/paths.mjs', 'Regex', COPY, 'replaceAll', [1], 'two to one'),
      ]),
    );
  } finally {
    fx.cleanup();
  }

  const fx2 = setupFixture({ waivers: stale, files: { 'src/paths.mjs': SRC_PATHS_1 } });
  try {
    fx2.setGate(0, { ...result([], 3), files: ['src/a.mjs'] });
    const res = runRound(fx2.repo.dir, ['open', 'demo', 'P01'], fx2.env);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.equal(readWaiverText(fx2), fx2.waiverFileText);
    assert.deepEqual(gitStatusPaths(fx2.repo.dir), []);
  } finally {
    fx2.cleanup();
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

test('[Q-zero-repeated-equivalent-approvals] after the Developer approved 2 equivalents at cap 0, a later run asks and judges nothing', () => {
  const fx = setupFixture({ config: '{"addon": "fake-mut", "waiverCap": 0}\n' });
  try {
    const survivors = [COND(2), surv('src/a.mjs:3:1:Arith', 'n - 1')];
    const claims = survivors.map((s, i) => [s.id, `reason ${i + 1}`]);
    toReview(fx, survivors, survivors, claims);

    const verdictRes = approve(fx, claims);
    assert.equal(verdictRes.status, 6, `${verdictRes.stdout}${verdictRes.stderr}`);
    assert.equal(stdoutLines(verdictRes.stdout)[0], 'Question: 2 confirmed equivalents exceed the cap of 0');
    const capRes = runRound(fx.repo.dir, ['cap', 'demo', 'P01', 'approve'], fx.env);
    assert.equal(capRes.status, 0, `${capRes.stdout}${capRes.stderr}`);
    fx.repo.commit('test(demo): kill P01 mutation survivors');

    fx.setGate(2, result(survivors));
    const again = runRound(fx.repo.dir, ['open', 'demo', 'P01'], fx.env);
    assert.equal(again.status, 0, `${again.stdout}${again.stderr}`);
    const out = stdoutLines(again.stdout);
    for (const prefix of ['Dispatch:', 'Review:', 'Question:', 'Equivalent:']) {
      assert.equal(out.filter((l) => l.startsWith(prefix)).length, 0, `${prefix} in:\n${again.stdout}`);
    }
    assert.equal(out[out.length - 1], 'Mutation waivers: 2 persisted, 2 matched this run, 0 new');
    assert.deepEqual(gitStatusPaths(fx.repo.dir), []);
  } finally {
    fx.cleanup();
  }
});
