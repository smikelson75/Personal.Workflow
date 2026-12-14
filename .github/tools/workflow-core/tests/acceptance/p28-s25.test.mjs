import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/done-when.mjs';
const SUITE = 'node --test "tests/**/*.test.mjs"';

function withRepo(fn, { suite = SUITE } = {}) {
  const repo = tempRepo();
  try {
    repo.write(
      '.workflow/plans/calc/phase-05.md',
      [
        '# P05 - Totals',
        '',
        '- **Outcome:** totals are computed',
        '- **Gate:**',
        `  - suite: \`${suite}\``,
        '  - traceability: `node trace.mjs R1-01`',
        '',
      ].join('\n'),
    );
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R150-13] mutation stops with exit 3 on a path no quote protects in both shells', () => {
  withRepo((repo) => {
    for (const path of ["tests/unit/it's-$id.test.mjs", 'tests/unit/a"b.test.mjs']) {
      const res = repo.run(SCRIPT, ['mutation', 'calc', 'P05', path]);
      assert.equal(res.status, 3, path);
      assert.equal(res.stdout, `done-when: cannot quote ${path} for both POSIX sh and PowerShell\n`, path);
    }
    const ok = repo.run(SCRIPT, ['mutation', 'calc', 'P05', "tests/unit/it's.test.mjs"]);
    assert.equal(ok.status, 0);
    assert.equal(ok.stdout, `node --test --test-reporter=tap "tests/unit/it's.test.mjs"\n`);
  });
});
