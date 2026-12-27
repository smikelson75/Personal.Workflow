import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const ROUND = 'core/skills/pull-work/scripts/mutation-round.mjs';
const RUN = 'core/skills/pull-work/scripts/mutation-run.mjs';
const AGENT_INSTRUCTIONS = ['AGENTS', 'md'].join('.');
const PHASE_FILE = '.workflow/plans/demo/phase-01.md';
const PLAN_FILE = '.workflow/plans/demo/plan.md';
const WAIVER_FILE = '.workflow/mutation-waivers.json';
const MALFORMED = 'Mutation stopped: Waiver File is malformed - ';
const REPAIR = 'Continue: repair .workflow/mutation-waivers.json by hand or restore it from git, then rerun /pull-work demo.';

function cleanEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  if (!('WORKFLOW_HOME' in extra)) delete env.WORKFLOW_HOME;
  return env;
}

function runScript(repoDir, script, args, extraEnv = {}) {
  const res = spawnSync(process.execPath, [join(repoRoot, script), ...args], {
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

const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function waiver(file, mutator, source, diff, occurrences = [1], extra = {}) {
  return { file, mutator, source, diff, occurrences, reason: 'same result', approvedBy: 'mutation-reviewer', ...extra };
}

function waiverText(waivers) {
  const sorted = [...waivers].sort(
    (a, b) => cmp(a.file, b.file) || cmp(a.mutator, b.mutator) || cmp(a.source, b.source) || cmp(a.diff, b.diff),
  );
  return `${JSON.stringify({ waivers: sorted }, null, 2)}\n`;
}

// Fixture lines of src/paths.mjs. Every line is non-empty.
const REPL = "  return s.replace(/\\\\/g, '/');";
const UPPER = '  return s.toUpperCase();';

function setupFixture({ files = {}, waivers } = {}) {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p33-s02-'));
  const responseFile = join(extDir, 'gate-response.json');
  const runLog = join(extDir, 'gate-runs.log');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n');
  repo.write('src/b.mjs', 'export function b(n) {\n  return n;\n}\n');
  repo.write(
    'src/paths.mjs',
    ['export function norm(s) {', REPL, '}', 'export function up(s) {', UPPER, '}', ''].join('\n'),
  );
  for (const [path, text] of Object.entries(files)) repo.write(path, text);
  repo.write(
    'test/unit/a.test.mjs',
    'import assert from "node:assert/strict";\nimport { test } from "node:test";\ntest("a", () => assert.equal(1, 1));\n',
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
      "import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      "appendFileSync(process.env.GATE_RUN_LOG, 'run\\n');",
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
  if (waivers !== undefined) {
    repo.write(WAIVER_FILE, typeof waivers === 'string' ? waivers : waiverText(waivers));
  }
  repo.commit('phase setup');

  const env = { GATE_RESPONSE_FILE: responseFile, GATE_RUN_LOG: runLog };

  return {
    repo,
    env,
    setGate(status, payload) {
      writeFileSync(responseFile, JSON.stringify({ status, payload }));
    },
    gateRuns() {
      return existsSync(runLog) ? readFileSync(runLog, 'utf8').split('\n').filter((l) => l !== '').length : 0;
    },
    clearRuns() {
      rmSync(runLog, { force: true });
    },
    waiverBytes() {
      return readFileSync(join(repo.dir, WAIVER_FILE), 'utf8');
    },
    porcelain() {
      const res = spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' });
      return res.stdout;
    },
    cleanup() {
      repo.cleanup();
      rmSync(extDir, { recursive: true, force: true });
    },
  };
}

function surv(file, line, mutator, diff, status = 'survived') {
  return { id: `${file}:${line}:1:${mutator}`, file, line, mutator, status, diff };
}

function result(survivors, killed = 0, files = null) {
  const list = files ?? [...new Set(survivors.map((s) => s.file))].sort();
  return {
    files: list,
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

const runDemo = (fx) => runScript(fx.repo.dir, RUN, ['demo', 'P01'], fx.env);
const openDemo = (fx) => runScript(fx.repo.dir, ROUND, ['open', 'demo', 'P01'], fx.env);

const VALID = () => waiver('src/a.mjs', 'Regex', '  return n > 0 ? n + 1 : 0;', 'x');

test('[R157-01] a Waiver File with descending occurrences stops the Gate before the gate script runs', () => {
  const waivers = [
    waiver('src/a.mjs', 'Cond', '  return n > 0 ? n + 1 : 0;', 'true'),
    waiver('src/b.mjs', 'Cond', '  return n;', 'false', [2, 1]),
  ];
  const fx = setupFixture({ waivers });
  try {
    fx.setGate(2, result([surv('src/a.mjs', 2, 'Cond', 'true')]));
    const before = fx.waiverBytes();
    const res = openDemo(fx);
    assert.equal(res.status, 1, `${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), [`${MALFORMED}waivers[1].occurrences is not ascending`, REPAIR]);
    assert.equal(fx.gateRuns(), 0, 'gate script must not run');
    assert.equal(fx.waiverBytes(), before);
    assert.equal(fx.porcelain(), '');
  } finally {
    fx.cleanup();
  }
});

test('[R157-02] every malformed Waiver File stops the Gate with a two-line stop and no gate script run', () => {
  const fx = setupFixture({ waivers: [VALID()] });
  const W = (extra) => ({ ...VALID(), ...extra });
  const without = (key) => {
    const w = VALID();
    delete w[key];
    return w;
  };
  const cases = [
    ['not JSON', 'this is not json\n'],
    ['array', '[]\n'],
    ['extra top-level key', JSON.stringify({ waivers: [VALID()], note: 'x' })],
    ['no waivers', '{}\n'],
    ['extra Waiver key', JSON.stringify({ waivers: [W({ id: 1 })] })],
    ['no reason', JSON.stringify({ waivers: [without('reason')] })],
    ['file with backslash', JSON.stringify({ waivers: [W({ file: 'src\\a.mjs' })] })],
    ['file with leading slash', JSON.stringify({ waivers: [W({ file: '/src/a.mjs' })] })],
    ['file with drive', JSON.stringify({ waivers: [W({ file: 'C:/a.mjs' })] })],
    ['file with dot segment', JSON.stringify({ waivers: [W({ file: './src/a.mjs' })] })],
    ['file with dotdot segment', JSON.stringify({ waivers: [W({ file: 'src/../a.mjs' })] })],
    ['empty diff', JSON.stringify({ waivers: [W({ diff: '' })] })],
    ['source with line feed', JSON.stringify({ waivers: [W({ source: 'a\nb' })] })],
    ['reason with line feed', JSON.stringify({ waivers: [W({ reason: 'a\nb' })] })],
    ['occurrences empty', JSON.stringify({ waivers: [W({ occurrences: [] })] })],
    ['occurrences zero', JSON.stringify({ waivers: [W({ occurrences: [0] })] })],
    ['occurrences fraction', JSON.stringify({ waivers: [W({ occurrences: [1.5] })] })],
    ['occurrences repeated', JSON.stringify({ waivers: [W({ occurrences: [1, 1] })] })],
    ['approvedBy someone', JSON.stringify({ waivers: [W({ approvedBy: 'someone' })] })],
    ['duplicate key', JSON.stringify({ waivers: [W({ occurrences: [1] }), W({ occurrences: [2] })] })],
  ];
  try {
    fx.setGate(2, result([surv('src/a.mjs', 2, 'Cond', 'true')]));
    for (const [name, text] of cases) {
      fx.repo.write(WAIVER_FILE, text);
      fx.clearRuns();
      const res = runDemo(fx);
      const lines = stdoutLines(res.stdout);
      assert.equal(res.status, 1, `${name}: ${res.stdout}${res.stderr}`);
      assert.equal(lines.length, 2, `${name}: ${res.stdout}`);
      assert.ok(lines[0].startsWith(MALFORMED), `${name}: line 1 was ${lines[0]}`);
      assert.equal(fx.gateRuns(), 0, `${name}: gate script must not run`);
    }
  } finally {
    fx.cleanup();
  }
});

test('[R157-03] no Waiver File, and an empty one, leave the gate result untouched', () => {
  for (const waivers of [undefined, '{"waivers": []}\n']) {
    const fx = setupFixture({ waivers });
    try {
      const payload = result([surv('src/a.mjs', 2, 'Cond', 'true')]);
      fx.setGate(2, payload);
      const res = runDemo(fx);
      assert.equal(res.status, 2, `${res.stdout}${res.stderr}`);
      assert.equal(res.stdout, `Mutation result: ${JSON.stringify(payload)}\n`);
      assert.equal(res.stderr, '');
      assert.equal(fx.gateRuns(), 1);
    } finally {
      fx.cleanup();
    }
  }
});

test('[R158-01] survivors that all match a Waiver let the Gate pass with counts and no fix Card', () => {
  const waivers = [
    waiver('src/paths.mjs', 'Regex', REPL, '/x/g'),
    waiver('src/paths.mjs', 'Method', UPPER, 'toLowerCase'),
  ];
  const fx = setupFixture({ waivers });
  try {
    fx.setGate(2, result([surv('src/paths.mjs', 2, 'Regex', '/x/g'), surv('src/paths.mjs', 5, 'Method', 'toLowerCase')], 8));
    const res = openDemo(fx);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), [
      'Mutation: fake-mut - 1 files, 8 killed, 0 unproven survivors, score 100.0% on changed lines',
      'Mutation log: reports/m.log',
      'Mutation waivers: 2 persisted, 2 matched this run, 0 new',
    ]);
    const phase = readFileSync(join(fx.repo.dir, PHASE_FILE), 'utf8');
    assert.ok(!/^## S03 - /m.test(phase), 'no fix Card may exist');
    assert.equal(fx.porcelain(), '');
  } finally {
    fx.cleanup();
  }
});

test('[R158-02] a matching survivor leaves the result and shows only as a Waived count', () => {
  const fx = setupFixture({ waivers: [waiver('src/paths.mjs', 'Regex', REPL, '/x/g')] });
  try {
    const waived = surv('src/paths.mjs', 2, 'Regex', '/x/g');
    const open1 = surv('src/paths.mjs', 1, 'Block', '{}');
    const open2 = surv('src/paths.mjs', 5, 'Method', 'toLowerCase');
    const payload = result([open1, waived, open2], 4);
    fx.setGate(2, payload);
    const res = runDemo(fx);
    assert.equal(res.status, 2, `${res.stdout}${res.stderr}`);
    const lines = stdoutLines(res.stdout);
    assert.equal(lines.length, 2, res.stdout);
    assert.ok(lines[0].startsWith('Mutation result: '), lines[0]);
    assert.deepEqual(JSON.parse(lines[0].slice('Mutation result: '.length)), { ...payload, survivors: [open1, open2] });
    assert.equal(lines[1], 'Waived: 1');
    assert.ok(!res.stdout.includes(waived.id), 'waived id must not print');
  } finally {
    fx.cleanup();
  }
});

test('[R159-01] one Waiver covers its listed occurrences and a later copy returns', () => {
  const lines = ['export function a(s) {', REPL, '}', 'export function b(s) {', REPL, '}', 'export function c(s) {', REPL, '}', ''];
  const fx = setupFixture({
    files: { 'src/paths.mjs': lines.join('\n') },
    waivers: [waiver('src/paths.mjs', 'Regex', REPL, '/x/g', [1, 2])],
  });
  try {
    const third = surv('src/paths.mjs', 8, 'Regex', '/x/g');
    const payload = result([surv('src/paths.mjs', 2, 'Regex', '/x/g'), surv('src/paths.mjs', 5, 'Regex', '/x/g'), third]);
    fx.setGate(2, payload);
    const res = runDemo(fx);
    assert.equal(res.status, 2, `${res.stdout}${res.stderr}`);
    const out = stdoutLines(res.stdout);
    assert.equal(out.length, 2, res.stdout);
    assert.deepEqual(JSON.parse(out[0].slice('Mutation result: '.length)).survivors, [third]);
    assert.equal(out[1], 'Waived: 2');
  } finally {
    fx.cleanup();
  }
});

test('[R159-02] an edited line, another mutator, another diff, or another file is not waived', () => {
  const base = ['export function a(s) {', REPL, '}', ''].join('\n');
  const wv = () => [waiver('src/paths.mjs', 'Regex', REPL, '/x/g')];
  const variants = [
    ['trailing space', { files: { 'src/paths.mjs': ['export function a(s) {', `${REPL} `, '}', ''].join('\n') } }, surv('src/paths.mjs', 2, 'Regex', '/x/g')],
    ['other mutator', { files: { 'src/paths.mjs': base } }, surv('src/paths.mjs', 2, 'Other', '/x/g')],
    ['other diff', { files: { 'src/paths.mjs': base } }, surv('src/paths.mjs', 2, 'Regex', '/y/g')],
    ['other file', { files: { 'src/paths.mjs': base, 'src/other.mjs': base } }, surv('src/other.mjs', 2, 'Regex', '/x/g')],
  ];
  for (const [name, opts, survivor] of variants) {
    const fx = setupFixture({ ...opts, waivers: wv() });
    try {
      fx.setGate(2, result([survivor]));
      const res = runDemo(fx);
      assert.equal(res.status, 2, `${name}: ${res.stdout}${res.stderr}`);
      const out = stdoutLines(res.stdout);
      assert.equal(out.length, 1, `${name}: ${res.stdout}`);
      assert.deepEqual(JSON.parse(out[0].slice('Mutation result: '.length)).survivors, [survivor], name);
      assert.ok(!res.stdout.includes('Waived:'), `${name}: no Waived line expected`);
    } finally {
      fx.cleanup();
    }
  }

  const edited = ['export function a(s) {', "  return s.replaceAll('\\\\', '/');", '}', 'export function b(s) {', REPL, '}', ''].join('\n');
  const fx = setupFixture({
    files: { 'src/paths.mjs': edited },
    waivers: [waiver('src/paths.mjs', 'Regex', REPL, '/x/g', [1, 2])],
  });
  try {
    const first = surv('src/paths.mjs', 2, 'Regex', '/x/g');
    const fifth = surv('src/paths.mjs', 5, 'Regex', '/x/g');
    fx.setGate(2, result([first, fifth]));
    const res = runDemo(fx);
    assert.equal(res.status, 2, `${res.stdout}${res.stderr}`);
    const out = stdoutLines(res.stdout);
    assert.equal(out.length, 2, res.stdout);
    assert.deepEqual(JSON.parse(out[0].slice('Mutation result: '.length)).survivors, [first]);
    assert.equal(out[1], 'Waived: 1');
  } finally {
    fx.cleanup();
  }
});

test('[Q-clean-mutation-pass-waivers] a clean first gate run prints at most 3 Mutation lines, ending with the waiver counts', () => {
  const waivers = [waiver('src/paths.mjs', 'Regex', REPL, '/x/g')];
  const last = 'Mutation waivers: 1 persisted, 0 matched this run, 0 new';

  const fx = setupFixture({ waivers });
  try {
    fx.setGate(0, result([], 10, ['src/paths.mjs']));
    const res = openDemo(fx);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    const lines = stdoutLines(res.stdout);
    assert.deepEqual(lines, [
      'Mutation: fake-mut - 1 files, 10 killed, 0 unproven survivors, score 100.0% on changed lines',
      'Mutation log: reports/m.log',
      last,
    ]);
  } finally {
    fx.cleanup();
  }

  const fx2 = setupFixture({ waivers });
  try {
    fx2.setGate(0, { files: [], unitSuites: [], counts: { killed: 0, survived: 0 }, survivors: [], cause: null });
    const res = openDemo(fx2);
    assert.equal(res.status, 0, `${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Mutation: fake-mut - nothing to mutate', last]);
  } finally {
    fx2.cleanup();
  }
});
