import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, '.github/skills/pull-work/scripts/review-scope.mjs');

const git = (repo, ...args) => {
  const res = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

const PLAN = [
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
].join('\n');

const phaseText = (filesValue) =>
  [
    '# P04 - phase',
    '',
    '- **Outcome:** calc works',
    '',
    '## S01 - card',
    '',
    '- **Kind:** build',
    '- **Goal:** do the thing',
    `- **Files:** ${filesValue}`,
    '',
  ].join('\n');

// Repo on main with the plan, the phase file, and one source file; then a commit on the Working Branch.
function setup(separator) {
  const repo = tempRepo();
  repo.write('.workflow/plans/calc/plan.md', PLAN);
  repo.write('.workflow/plans/calc/phase-04.md', phaseText(`edit \`src/total.mjs\` (keeps the total${separator}export)`));
  repo.write('src/total.mjs', 'export const total = 1;\n');
  repo.commit('base');
  git(repo, 'switch', '-c', 'workflow/calc-p04');
  repo.write('src/total.mjs', 'export const total = 2;\n');
  repo.commit('feat(calc): total');
  return repo;
}

function sweep(repo) {
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [SCRIPT, 'sweep', 'calc', 'P04'], { cwd: repo.dir, encoding: 'utf8', env });
  return { status: res.status, lines: (res.stdout ?? '').split(/\r?\n/).filter((line) => line.trim() !== '') };
}

test('[R122-12] sweep reads a Files line holding U+2028, U+2029, or a lone CR and names its path', () => {
  const separators = { 'U+2028': '\u2028', 'U+2029': '\u2029', 'lone CR': '\r' };
  const actual = {};
  const expected = {};
  for (const [name, separator] of Object.entries(separators)) {
    const repo = setup(separator);
    try {
      actual[name] = sweep(repo);
    } finally {
      repo.cleanup();
    }
    expected[name] = { status: 0, lines: ['file: src/total.mjs', 'Review scope: main...HEAD (1 files)'] };
  }
  assert.deepEqual(actual, expected);
});
