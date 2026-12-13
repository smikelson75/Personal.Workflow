import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const GUARD_HOOK = '.github/hooks/scripts/guard-locked-tests.mjs';
const LOCKED = 'tests/acceptance/p04-s02.test.mjs';
const REPAIR = 'tests/acceptance/p04-s09-regression.test.mjs';

function setup(next) {
  const repo = tempRepo();
  repo.write(LOCKED, "import { test } from 'node:test';\ntest('[R3-01] locked', () => {});\n");
  repo.write(REPAIR, "import { test } from 'node:test';\ntest('[R3-04] locked', () => {});\n");
  const sha = repo.commit('lock tests');
  repo.write(
    '.workflow/plans/calc/plan.md',
    [
      '# Plan - calc',
      '',
      '- Lane: standard',
      `- Tests locked: \`${sha}\``,
      '- Oracle: `tests/acceptance`',
      `- Next: ${next}`,
      '',
    ].join('\n'),
  );
  repo.write(
    '.workflow/plans/calc/phase-04.md',
    [
      '# P04 - Calc',
      '',
      '## S11 - Regression cases for S09',
      '',
      '- **Kind:** test-fix',
      '- **Scope:** regression',
      '- **Adds:** R3-05',
      `- **Acceptance tests:** \`${REPAIR}\``,
      '',
    ].join('\n'),
  );
  return repo;
}

function guard(repo, relPath) {
  const out = spawnSync(process.execPath, [`${repoRoot}/${GUARD_HOOK}`], {
    cwd: repo.dir,
    input: JSON.stringify({ toolName: 'edit', toolArgs: { path: relPath }, cwd: repo.dir }),
    encoding: 'utf8',
  });
  assert.equal(out.status, 0, out.stderr);
  return JSON.parse(out.stdout);
}

test('[R147-17] guard denies an edit of a locked Oracle test outside a repair window', () => {
  const repo = setup('P04 S09');
  try {
    assert.equal(guard(repo, LOCKED).permissionDecision, 'deny');
  } finally {
    repo.cleanup();
  }
});

test('[R147-18] fixture repair window allows only the repair Card Acceptance tests path', () => {
  const repo = setup('fixture repair S11');
  try {
    assert.notEqual(guard(repo, REPAIR).permissionDecision, 'deny');
    assert.equal(guard(repo, LOCKED).permissionDecision, 'deny');
  } finally {
    repo.cleanup();
  }
});
