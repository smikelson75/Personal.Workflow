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
const UNIT_SUITE = 'test/unit/a.test.mjs';
const SUBJECT = 'style(demo): format files for S02';

// Committed with trailing spaces; FORMATTED_SUITE is what the synthetic formatter makes of it.
const FORMATTED_SUITE =
  'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { sign } from "../../src/a.mjs";\ntest("sign", () => { assert.equal(sign(1), 1); });\n';
const UNFORMATTED_SUITE = FORMATTED_SUITE.replace(/\n/g, '   \n');

const CRASH = 'the formatter crashed';
const CRASH_LINES = [`Lint stopped: ${CRASH}`, 'Continue: run /acme-lint in a fresh Conversation.'];

const GATE_BODY = `
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(process.env.FAKE_GATE_CFG, 'utf8'));
mkdirSync('reports', { recursive: true });
writeFileSync(cfg.payload.log, 'native gate log\\n');
console.log(JSON.stringify(cfg.payload));
process.exit(cfg.exitCode);
`;

// The synthetic lint script; its outcome is read from a file outside the repository.
// `format` removes trailing spaces from the given .mjs files.
const lintBody = (resultFile) => `
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const argv = process.argv.slice(2);
const operation = argv[0];
const paths = argv.slice(argv.indexOf('--') + 1);
const { formatCause } = JSON.parse(readFileSync(${JSON.stringify(resultFile)}, 'utf8'));
const cause = operation === 'format' ? formatCause : null;
const files = cause === null ? paths.filter((p) => p.endsWith('.mjs') && existsSync(p)) : [];
if (operation === 'format') {
  for (const file of files) writeFileSync(file, readFileSync(file, 'utf8').replace(/ +(?=\\r?\\n|$)/g, ''));
}
console.log(JSON.stringify({ files, errors: [], unformatted: [], exceptions: [], settings: [], cause }));
process.exit(cause === null ? 0 : 1);
`;

const SURVIVORS = [
  { id: 'src/a.mjs:2:10:Cond', file: 'src/a.mjs', line: 2, mutator: 'Cond', status: 'survived', diff: 'true' },
  { id: 'src/a.mjs:6:10:Arith', file: 'src/a.mjs', line: 6, mutator: 'Arith', status: 'survived', diff: 'a + b' },
];

function setupFixture({ formatCause = null } = {}) {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const extDir = mkdtempSync(join(tmpdir(), 'wfcore-p45-s03-'));
  const gateFile = join(extDir, 'gate.json');
  const lintFile = join(extDir, 'lint.json');
  writeFileSync(lintFile, JSON.stringify({ formatCause }));
  writeFileSync(
    gateFile,
    JSON.stringify({
      exitCode: 2,
      payload: {
        files: ['src/a.mjs'],
        unitSuites: ['test/unit/**/*.test.mjs'],
        counts: { killed: 1, survived: 2 },
        survivors: SURVIVORS,
        cause: null,
        log: 'reports/m.log',
      },
    }),
  );

  // The script under test makes commits of its own.
  git(repo.dir, ['config', 'user.name', 't']);
  git(repo.dir, ['config', 'user.email', 't@t']);

  repo.write('.gitignore', 'reports/\n');
  repo.write(AGENT_INSTRUCTIONS, '# Demo\nStack: fake-stack, acme-stack\n');
  repo.write(
    'src/a.mjs',
    'export function sign(n) {\n  return n > 0 ? 1 : 0;\n}\n\nexport function diff(a, b) {\n  return a - b;\n}\n',
  );
  repo.write(UNIT_SUITE, UNFORMATTED_SUITE);
  repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
  repo.write('.github/skills/fake-mut/scripts/mutation-gate.mjs', GATE_BODY);
  repo.write('lint.workflow.json', '{"addon": "acme-lint"}\n');
  repo.write('.github/skills/acme-lint/SKILL.md', '# acme-lint\n\n- **Lint stack:** acme-stack\n');
  repo.write('.github/skills/acme-lint/scripts/lint-check.mjs', lintBody(lintFile));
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
      '| Card | Title | Status |',
      '| --- | --- | --- |',
      '| S01 | First slice | completed |',
      '',
    ].join('\n'),
  );
  repo.write(
    PHASE_FILE,
    [
      '# P01 - Core',
      '',
      '- **Outcome:** Demo works',
      '- **Covers:** R1',
      '- **Invariants:** none',
      '- **Harness:**',
      '  - run: `node --test`',
      '  - tag: `[R1-01]`',
      '  - count: `pass`',
      '  - assert: `assert`',
      '- **Gate:**',
      '  - suite: `node --test "test/unit/*.test.mjs"`',
      '  - traceability: `node trace.mjs R1`',
      `  - lock: \`git diff --exit-code ${baseSha} -- tests/acceptance\``,
      '  - mutation: fake-mut (fake-stack)',
      '',
      '## S01 - First slice',
      '',
      '- **Kind:** build',
      '- **Goal:** First slice',
      '- **Depends on:** none',
      '- **Tier:** junior',
      '- **Review:** none',
      `- **Files:** edit \`src/a.mjs\`; edit \`${UNIT_SUITE}\``,
      '- **Done when:** `node --test "test/unit/*.test.mjs"` exits 0',
      '',
    ].join('\n'),
  );
  repo.commit('phase setup');

  const env = { ...process.env, FAKE_GATE_CFG: gateFile };
  delete env.WORKFLOW_HOME;

  return {
    repo,
    run(args) {
      const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
        cwd: repo.dir,
        encoding: 'utf8',
        env,
      });
      return { status: res.status, stdout: res.stdout ?? '', stderr: res.stderr ?? '' };
    },
    read(rel) {
      return readFileSync(join(repo.dir, rel), 'utf8');
    },
    cleanup() {
      repo.cleanup();
      rmSync(extDir, { recursive: true, force: true });
    },
  };
}

function outLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

function git(dir, args) {
  const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

const gitStatus = (dir) => git(dir, ['status', '--porcelain']).trim();
const headSha = (dir) => git(dir, ['rev-parse', 'HEAD']).trim();
const subjects = (dir) => git(dir, ['log', '--format=%s']).split('\n').filter(Boolean);
const showFile = (dir, rev, path) => git(dir, ['show', `${rev}:${path}`]);
const output = (res) => `stdout: ${res.stdout}\nstderr: ${res.stderr}`;

// The `Round base` sha of one Card of the phase file.
function roundBaseOf(phaseText, id) {
  const card = phaseText.split(/^## /m).find((part) => part.startsWith(`${id} - `));
  assert.ok(card, `no Card ${id} in the phase file`);
  const match = /^- \*\*Round base:\*\* `([0-9a-f]+)`/m.exec(card);
  assert.ok(match, `no Round base on ${id}`);
  return match[1];
}

test('[R194-19] open formats and commits the unit suites before it prints Dispatch', () => {
  const fx = setupFixture();
  try {
    const before = headSha(fx.repo.dir);

    const res = fx.run(['open', 'demo', 'P01']);

    assert.equal(res.status, 3, output(res));
    const head = headSha(fx.repo.dir);
    const printed = outLines(res.stdout);
    assert.equal(printed.length, 2, output(res));
    assert.ok(printed[0].startsWith('Formatted: S02 - 1 files in '), output(res));
    assert.equal(printed[1], 'Dispatch: S02');
    assert.equal(subjects(fx.repo.dir)[0], SUBJECT);
    assert.equal(git(fx.repo.dir, ['rev-parse', 'HEAD~1']).trim(), before);
    assert.deepEqual(
      git(fx.repo.dir, ['diff', '--name-only', 'HEAD~1', 'HEAD']).split('\n').filter(Boolean),
      [UNIT_SUITE],
    );
    assert.equal(showFile(fx.repo.dir, head, UNIT_SUITE), FORMATTED_SUITE);
    const base = roundBaseOf(fx.read(PHASE_FILE), 'S02');
    assert.equal(showFile(fx.repo.dir, base, UNIT_SUITE), showFile(fx.repo.dir, head, UNIT_SUITE));
  } finally {
    fx.cleanup();
  }
});

test('[R194-20] a failed round keeps the one formatting commit and the formatted suite', () => {
  const fx = setupFixture();
  try {
    const opened = fx.run(['open', 'demo', 'P01']);
    assert.equal(opened.status, 3, output(opened));

    fx.repo.write(UNIT_SUITE, `${fx.read(UNIT_SUITE)}test("edit", () => {});   \n`);
    const res = fx.run(['fail', 'demo', 'P01', '--reason', 'lint miss']);

    assert.equal(res.status, 0, output(res));
    assert.equal(outLines(res.stdout).at(-1), 'Commit: docs(demo): record P01 mutation round', output(res));
    assert.equal(subjects(fx.repo.dir).filter((s) => s.startsWith('style(demo): ')).length, 1);
    git(fx.repo.dir, ['diff', '--exit-code', 'HEAD', '--', UNIT_SUITE]);
    assert.equal(showFile(fx.repo.dir, 'HEAD', UNIT_SUITE), FORMATTED_SUITE);
    assert.equal(fx.read(UNIT_SUITE), FORMATTED_SUITE);
  } finally {
    fx.cleanup();
  }
});

test('[R194-21] open stops with the Lint stopped lines when format fails and adds no fix Card', () => {
  const fx = setupFixture({ formatCause: CRASH });
  try {
    const head = headSha(fx.repo.dir);
    const phaseBefore = fx.read(PHASE_FILE);
    const planBefore = fx.read(PLAN_FILE);

    const res = fx.run(['open', 'demo', 'P01']);

    assert.equal(res.status, 1, output(res));
    assert.deepEqual(outLines(res.stdout), CRASH_LINES);
    assert.equal(fx.read(PHASE_FILE), phaseBefore);
    assert.equal(fx.read(PLAN_FILE), planBefore);
    assert.equal(headSha(fx.repo.dir), head);
    assert.equal(gitStatus(fx.repo.dir), '');
  } finally {
    fx.cleanup();
  }
});
