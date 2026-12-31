import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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

// opts.files: extra files written before the base commit. opts.waivers: array written as a valid Waiver File.
function setupFixture({ files = {}, waivers = null, unitSuites = null } = {}) {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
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

test('[R159-03] one claim covers every survivor with the same Waiver key and the equivalent counts once', () => {
  const fx = setupFixture({ files: { 'src/paths.mjs': PATHS6 } });
  try {
    const two = [surv('src/paths.mjs:2:1:Regex', 'survived', 'x'), surv('src/paths.mjs:5:1:Regex', 'survived', 'x')];
    openRound1(fx, result(two));
    const res = check(fx, 1, ['--claim', 'src/paths.mjs:2:1:Regex=same result']);
    assert.equal(res.status, 4, `check: ${res.stdout}${res.stderr}`);
    assert.deepEqual(stdoutLines(res.stdout), ['Review: S03']);

    const verdictRes = runRound(
      fx.repo.dir,
      ['verdict', 'demo', 'P01', '--confirmed', 'src/paths.mjs:2:1:Regex=same result'],
      fx.env,
    );
    assert.equal(verdictRes.status, 0, `verdict: ${verdictRes.stdout}${verdictRes.stderr}`);
    const lines = stdoutLines(verdictRes.stdout);
    assert.deepEqual(
      lines.filter((l) => l.startsWith('Equivalent: ')),
      ['Equivalent: src/paths.mjs:2:1:Regex - same result'],
    );
    assert.deepEqual(
      lines.filter((l) => l.startsWith('Mutation fix round: ')),
      ['Mutation fix round: closed 2 of 2 survivors, 1 equivalents'],
    );
    assert.equal(
      lines.some((l) => l.startsWith('Question:')),
      false,
    );
  } finally {
    fx.cleanup();
  }
});
