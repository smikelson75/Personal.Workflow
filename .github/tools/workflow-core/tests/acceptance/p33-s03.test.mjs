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
const REGEX_LINE = String.raw`  return s.replace(/\\/g, '/');`;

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

function readPhase(repo) {
  return readFileSync(join(repo.dir, PHASE_FILE), 'utf8');
}

function readCard(repo, id) {
  return cardSection(readPhase(repo), id);
}

function waiver(file, mutator, source, diff, occurrences, reason = 'persisted reason') {
  return { file, mutator, source, diff, occurrences, reason, approvedBy: 'mutation-reviewer' };
}

// opts.files: extra files written before the base commit. opts.waivers: array written as a valid Waiver File.
function setupFixture({ files = {}, waivers = null, unitSuites = null } = {}) {
  const repo = tempRepo();
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p33-s03-'));
  const responseFile = join(extDir, 'gate-response.json');

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack\n');
  repo.write('src/a.mjs', 'export function a(n) {\n  return n > 0 ? n + 1 : 0;\n}\n');
  repo.write('src/b.mjs', 'export function b(n) {\n  return n;\n}\n');
  repo.write('src/c.mjs', 'export function c(n) {\n  return n;\n}\n');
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
  if (waivers !== null) repo.write(WAIVER_FILE, `${JSON.stringify({ waivers }, null, 2)}\n`);
  repo.commit('phase setup');

  const env = { GATE_RESPONSE_FILE: responseFile };

  function setGate(status, payload) {
    writeFileSync(responseFile, JSON.stringify({ status, payload }));
  }

  function cleanup() {
    repo.cleanup();
    rmSync(extDir, { recursive: true, force: true });
  }

  return { repo, env, setGate, cleanup, unitSuites };
}

function surv(id, status, diff) {
  const [file, line, , mutator] = id.split(':');
  return { id, file, line: Number(line), mutator, status, diff };
}

function result(survivors, unitSuites = ['test/unit/**/*.test.mjs']) {
  const files = [...new Set(survivors.map((s) => s.file))].sort();
  return {
    files: files.length > 0 ? files : ['src/a.mjs'],
    unitSuites,
    counts: {
      killed: 0,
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

function check(fx, n, args = []) {
  editRound(fx.repo, n);
  return runRound(fx.repo.dir, ['check', 'demo', 'P01', ...args], fx.env);
}

const PATHS6 = `export function norm(s) {\n${REGEX_LINE}\n}\nexport function norm2(s) {\n${REGEX_LINE}\n}\n`;
const PATHS9 = `${PATHS6}export function norm3(s) {\n${REGEX_LINE}\n}\n`;

test('[R158-03] a Card shows waived survivors only as a count, and shows none without a match', () => {
  const waivedId = 'src/a.mjs:2:1:Cond';
  const reason = 'waived-reason-zq81';
  const fx = setupFixture({
    waivers: [waiver('src/a.mjs', 'Cond', '  return n > 0 ? n + 1 : 0;', 'n > 0', [1], reason)],
  });
  try {
    openRound1(
      fx,
      result([
        surv(waivedId, 'survived', 'n > 0'),
        surv('src/b.mjs:2:1:Arith', 'survived', 'n + 1'),
        surv('src/c.mjs:2:1:Arith', 'survived', 'n + 2'),
      ]),
    );
    const s03 = readCard(fx.repo, 'S03');
    assert.equal(field(s03, 'Waived').line, '- **Waived:** 1');
    assert.equal(field(s03, 'Targets').subs.length, 2);
    const phase = readPhase(fx.repo);
    assert.equal(phase.includes(waivedId), false, 'waived id leaked into the phase file');
    assert.equal(phase.includes('src/a.mjs:2'), false, 'waived file:line leaked into the phase file');
    assert.equal(phase.includes(reason), false, 'waived reason leaked into the phase file');
  } finally {
    fx.cleanup();
  }

  const fx2 = setupFixture({
    waivers: [waiver('src/a.mjs', 'Cond', '  return n > 0 ? n + 1 : 0;', 'other diff', [1])],
  });
  try {
    openRound1(
      fx2,
      result([
        surv(waivedId, 'survived', 'n > 0'),
        surv('src/b.mjs:2:1:Arith', 'survived', 'n + 1'),
        surv('src/c.mjs:2:1:Arith', 'survived', 'n + 2'),
      ]),
    );
    const s03 = readCard(fx2.repo, 'S03');
    assert.equal(
      s03.some((line) => line.startsWith('- **Waived:**')),
      false,
      `no Waived line expected:\n${s03.join('\n')}`,
    );
    assert.equal(field(s03, 'Targets').subs.length, 3);
  } finally {
    fx2.cleanup();
  }
});

test('[R159-03] one claim covers every survivor with the same Waiver key and the equivalent counts once', () => {
  const fx = setupFixture({ files: { 'src/paths.mjs': PATHS6 } });
  try {
    const two = [surv('src/paths.mjs:2:1:Regex', 'survived', 'x'), surv('src/paths.mjs:5:1:Regex', 'survived', 'x')];
    openRound1(fx, result(two));
    fx.setGate(2, result(two));
    const res = check(fx, 1, ['--claim', 'src/paths.mjs:2:1:Regex=same result']);
    assert.equal(res.status, 4, `check: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Review: S03']);

    const verdictRes = runRound(
      fx.repo.dir,
      ['verdict', 'demo', 'P01', 'approve', '--confirmed', 'src/paths.mjs:2:1:Regex=same result'],
      fx.env,
    );
    assert.equal(verdictRes.status, 0, `verdict: ${verdictRes.stdout}${verdictRes.stderr}`);
    const lines = stdoutLines(verdictRes.stdout);
    assert.deepEqual(
      lines.filter((l) => l.startsWith('Equivalent: ')),
      ['Equivalent: src/paths.mjs:2:1:Regex - same result'],
    );
    assert.deepEqual(
      lines.filter((l) => l.startsWith('Mutation fixes: ')),
      ['Mutation fixes: 1 rounds, 0 survivors killed, 1 equivalents'],
    );
    assert.equal(
      lines.some((l) => l.startsWith('Question:')),
      false,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R159-04] a survivor with the same line text but another diff is not covered by the claim', () => {
  const fx = setupFixture({ files: { 'src/paths.mjs': PATHS9 } });
  try {
    const three = [
      surv('src/paths.mjs:2:1:Regex', 'survived', 'x'),
      surv('src/paths.mjs:5:1:Regex', 'survived', 'x'),
      surv('src/paths.mjs:8:1:Regex', 'survived', 'y'),
    ];
    openRound1(fx, result(three));
    fx.setGate(2, result(three));
    const res = check(fx, 1, ['--claim', 'src/paths.mjs:2:1:Regex=same result']);
    assert.equal(res.status, 3, `check: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S04']);
    const s03 = readCard(fx.repo, 'S03');
    assert.ok(
      s03.includes('- **Outcome:** round 1 failed - survivors remain: src/paths.mjs:8:1:Regex'),
      `S03 Outcome wrong:\n${s03.join('\n')}`,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R129-14] equivalents confirmed again in a later round count once each, within the cap', () => {
  const fx = setupFixture();
  try {
    const x = 'src/a.mjs:2:1:Cond';
    const y = 'src/b.mjs:2:1:Arith';
    const both = () => result([surv(x, 'survived', 'true'), surv(y, 'survived', 'n + 1')]);
    openRound1(fx, both());

    fx.setGate(2, both());
    let res = check(fx, 1, ['--claim', `${x}=r1 x`, '--claim', `${y}=r1 y`]);
    assert.equal(res.status, 4, `round 1 check: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Review: S03']);

    res = runRound(
      fx.repo.dir,
      ['verdict', 'demo', 'P01', 'reject', '--confirmed', `${x}=r1 x`, '--confirmed', `${y}=r1 y`, '--critique', 'weak'],
      fx.env,
    );
    assert.equal(res.status, 3, `reject: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Dispatch: S04']);

    fx.setGate(2, both());
    res = check(fx, 2, ['--claim', `${x}=r2 x`, '--claim', `${y}=r2 y`]);
    assert.equal(res.status, 4, `round 2 check: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Review: S04']);

    res = runRound(
      fx.repo.dir,
      ['verdict', 'demo', 'P01', 'approve', '--confirmed', `${x}=r2 x`, '--confirmed', `${y}=r2 y`],
      fx.env,
    );
    assert.equal(res.status, 0, `approve: ${res.stdout}${res.stderr}`);
    const lines = stdoutLines(res.stdout);
    assert.equal(
      lines.some((l) => l.startsWith('Question:')),
      false,
    );
    assert.deepEqual(
      lines.filter((l) => l.startsWith('Equivalent: ')),
      [`Equivalent: ${x} - r2 x`, `Equivalent: ${y} - r2 y`],
    );
    assert.deepEqual(
      lines.filter((l) => l.startsWith('Mutation fixes: ')),
      ['Mutation fixes: 2 rounds, 0 survivors killed, 2 equivalents'],
    );
  } finally {
    fx.cleanup();
  }
});

test('[R157-04] a fix Card that creates the Waiver File fails the round even when unitSuites match it', () => {
  const fx = setupFixture();
  try {
    const payload = result([surv('src/b.mjs:2:1:Arith', 'survived', 'n + 1')], [
      'test/unit/**/*.test.mjs',
      '.workflow/*.json',
    ]);
    openRound1(fx, payload);
    fx.setGate(2, payload);
    fx.repo.write(WAIVER_FILE, '{"waivers": []}\n');
    const res = check(fx, 1);
    assert.equal(res.status, 3, `check: ${res.stdout}${res.stderr}`);
    const s03 = readCard(fx.repo, 'S03');
    assert.ok(
      s03.includes('- **Outcome:** round 1 failed - changed .workflow/mutation-waivers.json outside unitSuites'),
      `S03 Outcome wrong:\n${s03.join('\n')}`,
    );
    assert.equal(existsSync(join(fx.repo.dir, WAIVER_FILE)), false, 'the Waiver File must be removed');
  } finally {
    fx.cleanup();
  }
});

test('[R157-08] a Waiver File found malformed at persist time stops with the repair line and reverts the round', () => {
  const fx = setupFixture({ waivers: [] });
  try {
    openRound1(fx, result([surv('src/b.mjs:2:1:Arith', 'survived', 'n + 1')]));
    fx.setGate(0, result([]));
    const res = check(fx, 1);
    assert.equal(res.status, 4, `check: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Review: S03']);
    fx.repo.write(WAIVER_FILE, '[');

    const verdictRes = runRound(fx.repo.dir, ['verdict', 'demo', 'P01', 'approve'], fx.env);
    assert.equal(verdictRes.status, 1, `verdict: ${verdictRes.stdout}${verdictRes.stderr}`);
    assert.deepEqual(stdoutLines(verdictRes.stdout).slice(-2), [
      'Mutation stopped: Waiver File is malformed - not one JSON object',
      'Continue: repair .workflow/mutation-waivers.json by hand or restore it from git, then rerun /pull-work demo.',
    ]);
    const status = spawnSync('git', ['status', '--porcelain', '--untracked-files=all'], {
      cwd: fx.repo.dir,
      encoding: 'utf8',
    });
    assert.equal(status.status, 0, status.stderr);
    assert.equal(status.stdout, '');
  } finally {
    fx.cleanup();
  }
});
