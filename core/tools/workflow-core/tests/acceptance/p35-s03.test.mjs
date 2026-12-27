import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const SKILL = 'core/skills/pull-work/SKILL.md';
const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-01.md';
const SUITE = 'tests/unit/total.test.mjs';
const SUITE_TEXT = "import { test } from 'node:test';\ntest('total', () => {});\n";
const ID = 'src/total.mjs:2:3:Cond';
const CHANGED = 'Changed during the mutation run:';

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

// A clean repo at `gate P01`; `gate(status, payload, notes)` sets what the next gate run prints and whether it writes notes.md.
function withRound(fn) {
  const repo = tempRepo();
  // Every file added after this commit holds only changed lines.
  const emptyBase = repo.commit('empty');
  const ext = mkdtempSync(join(tmpdir(), 'wfcore-p35-s03-'));
  const response = join(ext, 'response.json');
  try {
    repo.write('.gitignore', 'reports/\n');
    repo.write(['AGENTS', 'md'].join('.'), '# Calc\nStack: fake-stack\n');
    repo.write('src/total.mjs', 'export function total(n) {\n  return n + 1;\n}\n');
    repo.write(SUITE, SUITE_TEXT);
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
        "import { readFileSync, writeFileSync } from 'node:fs';",
        "const spec = JSON.parse(readFileSync(process.env.GATE_RESPONSE_FILE, 'utf8'));",
        "if (spec.notes) writeFileSync('notes.md', 'mine\\n');",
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
      gate: (status, payload, notes = false) => writeFileSync(response, JSON.stringify({ status, payload, notes })),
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

// Another session's nested repository with one commit, or with none.
function nest(fx, path, committed = true) {
  fx.write(`${path}/a.txt`, 'work\n');
  git(fx.dir, 'init', '-q', path);
  git(join(fx.dir, path), 'config', 'core.autocrlf', 'false');
  if (!committed) return;
  git(join(fx.dir, path), 'add', '-A');
  git(join(fx.dir, path), 'commit', '-q', '-m', 'work');
}

const LOCATIONS = [SUITE, `${SUITE}/deep`];

// Replace the tracked suite file with another session's nested repository at `path`.
function replaceSuite(fx, path) {
  rmSync(join(fx.dir, SUITE), { force: true });
  nest(fx, path);
}

function survives(fx, path) {
  assert.ok(existsSync(join(fx.dir, path, '.git')), `nested repository at ${path} was deleted`);
  assert.equal(fx.text(`${path}/a.txt`), 'work\n');
  assert.equal(git(join(fx.dir, path), 'log', '--format=%s'), 'work\n');
}

test('[R127-28] a failed rerun keeps a nested repository standing at or below the suite path', () => {
  for (const path of LOCATIONS) {
    withRound((fx) => {
      fx.gate(2, survivors);
      assert.equal(fx.round('open').status, 3);
      fx.write(SUITE, `${SUITE_TEXT}test('more', () => {});\n`);
      assert.equal(fx.round('check').status, 4);
      replaceSuite(fx, path);
      fx.gate(1, { ...survivors, survivors: [], cause: 'tool crashed' });
      const res = fx.round('verdict');
      assert.equal(res.status, 0, `${path}: ${res.stderr}`);
      assert.equal(res.lines[0], "Mutation rerun failed: tool crashed - the round's tests were reverted", path);
      survives(fx, path);
    });
  }
});

test('[R127-29] a fail keeps a nested repository standing at or below the suite path', () => {
  for (const path of LOCATIONS) {
    withRound((fx) => {
      fx.gate(2, survivors);
      assert.equal(fx.round('open').status, 3);
      replaceSuite(fx, path);
      const res = fx.round('fail', '--reason', 'card stopped');
      assert.equal(res.status, 0, `${path}: ${res.stderr}`);
      assert.ok(res.lines.includes('Mutation round over: card stopped'), res.lines.join('\n'));
      survives(fx, path);
    });
  }
});

test('[R127-30] a fail reverts an edited file and keeps a nested repository staged with git add', () => {
  withRound((fx) => {
    fx.gate(2, survivors);
    assert.equal(fx.round('open').status, 3);
    fx.write('src/total.mjs', 'export const total = 0;\n');
    nest(fx, 'nested');
    git(fx.dir, 'add', 'nested');
    const res = fx.round('fail', '--reason', 'card stopped');
    assert.equal(res.status, 0, res.stderr);
    assert.equal(fx.text('src/total.mjs'), fx.head('src/total.mjs'));
    survives(fx, 'nested');
  });
});

test('[R127-31] a fail keeps a nested repository below a suite path that differs only in case', (t) => {
  withRound((fx) => {
    // git init sets core.ignorecase=true only on a case-insensitive file system.
    const ignoreCase = spawnSync('git', ['config', '--get', 'core.ignorecase'], { cwd: fx.dir, encoding: 'utf8' });
    if (ignoreCase.stdout.trim() !== 'true') {
      t.skip('needs core.ignorecase=true');
      return;
    }
    const path = 'tests/unit/TOTAL.test.mjs/deep';
    fx.gate(2, survivors);
    assert.equal(fx.round('open').status, 3);
    replaceSuite(fx, path);
    const res = fx.round('fail', '--reason', 'card stopped');
    assert.equal(res.status, 0, res.stderr);
    assert.ok(res.lines.includes('Mutation round over: card stopped'), res.lines.join('\n'));
    survives(fx, path);
  });
});
