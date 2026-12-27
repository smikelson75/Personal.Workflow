import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-01.md';
const SUITE = 'tests/unit/total.test.mjs';
const SUITE_TEXT = "import { test } from 'node:test';\ntest('total', () => {});\n";
const QUEUE = '.workflow/feature-queue.json';
const QUEUE_BASE = '{"features": []}\n';
const QUEUE_NEW = '{"features": [{"name": "dark-mode"}]}\n';
const ID = 'src/total.mjs:2:3:Cond';

const git = (dir, ...args) => {
  const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
};

const survivors = {
  files: ['src/total.mjs'],
  unitSuites: [SUITE],
  counts: { killed: 1, survived: 1 },
  survivors: [{ id: ID, file: 'src/total.mjs', line: 2, mutator: 'Cond', status: 'survived', diff: 'n - 1' }],
  cause: null,
};

// A clean repo at `gate P01` whose HEAD holds the Feature Queue; `gate(status, payload)` sets what the next gate run prints.
function withRound(fn) {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const ext = mkdtempSync(join(tmpdir(), 'wfcore-p42-s06-'));
  const response = join(ext, 'response.json');
  try {
    repo.write('.gitignore', 'reports/\n');
    repo.write(['AGENTS', 'md'].join('.'), '# Calc\nStack: fake-stack\n');
    repo.write('src/total.mjs', 'export function total(n) {\n  return n + 1;\n}\n');
    repo.write(SUITE, SUITE_TEXT);
    repo.write(QUEUE, QUEUE_BASE);
    const base = repo.commit('base');
    repo.write(
      PLAN,
      [
        '# Calc plan', '', '- Lane: standard', '- Next: gate P01', `- Tests locked: \`${base}\``,
        '- Oracle: `tests/acceptance`', `- Phase base: \`${emptyBase}\``, '', '## P01 slices', '',
        '| # | Slice | Status |', '|---|-------|--------|', '| S01 | Total | completed |', '',
      ].join('\n'),
    );
    repo.write(
      PHASE,
      [
        '# P01 - Totals', '', '- **Gate:**', '  - suite: `node --test "tests/unit/*.test.mjs"`',
        '  - mutation: fake-mut (fake-stack)', '', '## S01 - Total', '', '- **Kind:** build', '',
      ].join('\n'),
    );
    repo.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    repo.write(
      '.github/skills/fake-mut/scripts/mutation-gate.mjs',
      [
        "import { readFileSync } from 'node:fs';",
        "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
        'console.log(JSON.stringify(spec.payload));',
        'process.exitCode = spec.status;',
        '',
      ].join('\n'),
    );
    repo.commit('plan');
    const env = { ...process.env, GATE_RESPONSE_FILE: response };
    delete env.WORKFLOW_HOME;
    fn({
      dir: repo.dir,
      write: repo.write,
      gate: (status, payload) => writeFileSync(response, JSON.stringify({ status, payload })),
      round(verb, ...rest) {
        const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), verb, 'calc', 'P01', ...rest], {
          cwd: repo.dir,
          encoding: 'utf8',
          env,
        });
        return { status: res.status, lines: res.stdout.trimEnd().split(/\r?\n/), stderr: res.stderr };
      },
      text: (path) => readFileSync(join(repo.dir, path), 'utf8'),
      head: (path) => git(repo.dir, 'show', `HEAD:${path}`),
    });
  } finally {
    repo.cleanup();
    rmSync(ext, { recursive: true, force: true });
  }
}

// Another session's change to the Feature Queue, committed on its own.
function commitQueue(fx) {
  fx.write(QUEUE, QUEUE_NEW);
  git(fx.dir, 'add', QUEUE);
  git(fx.dir, 'commit', '-q', '-m', 'queue: add dark-mode');
}

test('[R128-23] a Feature Queue change committed during the round is not a stray path', () => {
  withRound((fx) => {
    fx.gate(2, survivors);
    assert.equal(fx.round('open').status, 3);
    fx.write(SUITE, `${SUITE_TEXT}test('more', () => {});\n`);
    commitQueue(fx);
    const head = git(fx.dir, 'rev-parse', 'HEAD');
    fx.gate(0, { ...survivors, survivors: [], counts: { killed: 2, survived: 0 } });
    const res = fx.round('check');
    const out = `${res.lines.join('\n')}\n${res.stderr}`;
    assert.equal(res.status, 4, out);
    assert.ok(!out.includes(`changed ${QUEUE}`), out);
    assert.ok(!/round over/.test(fx.text(PHASE)), fx.text(PHASE));
    assert.equal(git(fx.dir, 'rev-parse', 'HEAD'), head);
    assert.equal(fx.text(QUEUE), QUEUE_NEW);
    assert.equal(fx.head(QUEUE), QUEUE_NEW);
    assert.ok(!git(fx.dir, 'status', '--porcelain').includes(QUEUE));
  });
});

test('[R128-24] an uncommitted Feature Queue change fails the round and is reverted to the Round base', () => {
  withRound((fx) => {
    fx.gate(2, survivors);
    assert.equal(fx.round('open').status, 3);
    fx.write(QUEUE, QUEUE_NEW);
    const res = fx.round('check');
    assert.equal(res.status, 0, `${res.lines.join('\n')}\n${res.stderr}`);
    assert.equal(res.lines[0], 'Mutation round over: changed .workflow/feature-queue.json outside unitSuites');
    assert.match(fx.text(PHASE), /round over - changed \.workflow\/feature-queue\.json outside unitSuites/);
    assert.equal(fx.text(QUEUE), QUEUE_BASE);
    assert.equal(fx.head(QUEUE), QUEUE_BASE);
  });
});

test('[R128-25] failing the round keeps a Feature Queue change that was committed during it', () => {
  withRound((fx) => {
    fx.gate(2, survivors);
    assert.equal(fx.round('open').status, 3);
    commitQueue(fx);
    const head = git(fx.dir, 'rev-parse', 'HEAD');
    const res = fx.round('fail', '--reason', 'engineer stopped');
    assert.equal(res.status, 0, `${res.lines.join('\n')}\n${res.stderr}`);
    assert.match(fx.text(PHASE), /round over - engineer stopped/);
    assert.equal(git(fx.dir, 'rev-parse', 'HEAD'), head);
    assert.equal(fx.text(QUEUE), QUEUE_NEW);
    assert.equal(fx.head(QUEUE), QUEUE_NEW);
    assert.ok(!git(fx.dir, 'status', '--porcelain').includes(QUEUE));
  });
});
