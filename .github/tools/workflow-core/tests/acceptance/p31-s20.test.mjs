import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const GUARD_HOOK = '.github/hooks/scripts/guard-locked-tests.mjs';
const SCOPE_SCRIPT = '.github/skills/pull-work/scripts/review-scope.mjs';
const LS = '\u2028';
const A = 'tests/a.test.mjs';
const B = 'tests/b.test.mjs';

function cleanEnv() {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.WORKFLOW_HOME;
  return env;
}

function guard(repo, relPath) {
  const out = spawnSync(process.execPath, [join(repoRoot, GUARD_HOOK)], {
    cwd: repo.dir,
    input: JSON.stringify({ toolName: 'edit', toolArgs: { path: relPath }, cwd: repo.dir }),
    encoding: 'utf8',
    env: cleanEnv(),
  });
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
}

test('[R147-24] fixture repair window ignores a ## S02 heading that follows U+2028 inside Card S01', () => {
  const repo = tempRepo();
  try {
    for (const path of [A, B]) repo.write(path, "import { test } from 'node:test';\ntest('locked', () => {});\n");
    const sha = repo.commit('lock tests');
    repo.write(
      '.workflow/plans/calc/plan.md',
      [
        '# Plan - calc',
        '',
        '- Lane: standard',
        `- Tests locked: \`${sha}\``,
        '- Oracle: `tests`',
        '- Next: fixture repair S02',
        '',
      ].join('\n'),
    );
    repo.write(
      '.workflow/plans/calc/phase-04.md',
      [
        '# P04 - Calc',
        '',
        '## S01 - First',
        '',
        '- **Kind:** build',
        `- **Goal:** text${LS}## S02 - fake`,
        `- **Acceptance tests:** \`${A}\``,
        '',
        '## S02 - Real',
        '',
        '- **Kind:** test-fix',
        '- **Scope:** fixture',
        `- **Acceptance tests:** \`${B}\``,
        '',
      ].join('\n'),
    );
    repo.commit('plan');

    assert.deepEqual(
      {
        [B]: guard(repo, B).permissionDecision ?? 'allow',
        [A]: guard(repo, A).permissionDecision ?? 'allow',
      },
      { [B]: 'allow', [A]: 'deny' },
    );
  } finally {
    repo.cleanup();
  }
});

test('[R122-13] sweep reads the Files line of a Card whose Goal line holds a ## heading after U+2028', () => {
  const sources = ['src/first.mjs', 'src/second.mjs', 'src/third.mjs'];
  const repo = tempRepo();
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  };
  try {
    repo.write(
      '.workflow/plans/calc/plan.md',
      [
        '# calc plan',
        '',
        '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
        '- Lane: standard',
        '- Oracle: `tests/acceptance`',
        '',
        '## P04 slices',
        '',
        '| # | Slice | Status |',
        '|---|-------|--------|',
        '| S01 | total | completed |',
        '',
      ].join('\n'),
    );
    repo.write(
      '.workflow/plans/calc/phase-04.md',
      [
        '# P04 - phase',
        '',
        '- **Outcome:** calc works',
        '',
        '## S01 - card',
        '',
        '- **Kind:** build',
        `- **Goal:** do the thing${LS}## S02 - fake`,
        `- **Files:** ${sources.map((path) => `edit \`${path}\``).join('; ')}`,
        '',
      ].join('\n'),
    );
    for (const path of sources) repo.write(path, 'export const value = 1;\n');
    repo.commit('base');
    git('switch', '-c', 'workflow/calc-p04');
    for (const path of sources) repo.write(path, 'export const value = 2;\n');
    repo.commit('feat(calc): values');

    const res = spawnSync(process.execPath, [join(repoRoot, SCOPE_SCRIPT), 'sweep', 'calc', 'P04'], {
      cwd: repo.dir,
      encoding: 'utf8',
      env: cleanEnv(),
    });
    assert.deepEqual(
      { status: res.status, stdout: res.stdout, stderr: res.stderr },
      {
        status: 0,
        stdout: `${sources.map((path) => `file: ${path}\n`).join('')}Review scope: main...HEAD (3 files)\n`,
        stderr: '',
      },
    );
  } finally {
    repo.cleanup();
  }
});
