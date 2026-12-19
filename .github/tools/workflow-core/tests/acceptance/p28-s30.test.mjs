import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/done-when.mjs';

function phaseText(suiteLine) {
  return [
    '# P05 - Totals',
    '',
    '- **Outcome:** totals are computed',
    '- **Gate:**',
    `  - suite: \`${suiteLine}\``,
    '  - traceability: `node trace.mjs R1-01`',
    '',
  ].join('\n');
}

function withRepo(suite, fn) {
  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/phase-05.md', phaseText(suite));
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R150-15] mutation keeps an equals-joined --test-name-pattern value in the runner prefix', () => {
  withRepo('node --test --test-name-pattern="R1-0[1-2]" "tests/**/*.test.mjs"', (repo) => {
    const res = repo.run(SCRIPT, ['mutation', 'calc', 'P05', 'tests/unit/a.test.mjs']);
    assert.equal(res.status, 0);
    assert.equal(
      res.stdout,
      'node --test --test-reporter=tap --test-name-pattern="R1-0[1-2]" tests/unit/a.test.mjs\n',
    );
  });
});

test('[R152-15] tap finds --test after a spaced --test-shard value', () => {
  withRepo('node --test "tests/**/*.test.mjs"', (repo) => {
    const res = repo.run(SCRIPT, ['tap', 'node --test-shard "1/2" --test "tests/**/*.test.mjs"']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, 'node --test-shard "1/2" --test --test-reporter=tap "tests/**/*.test.mjs"\n');
  });
});

test('[R150-17] mutation keeps an equals-joined --env-file-if-exists value and --test in the runner prefix', () => {
  withRepo('node --env-file-if-exists=.env --test "tests/**/*.test.mjs"', (repo) => {
    const res = repo.run(SCRIPT, ['mutation', 'calc', 'P05', 'tests/unit/a.test.mjs']);
    assert.equal(res.status, 0);
    assert.equal(
      res.stdout,
      'node --env-file-if-exists=.env --test --test-reporter=tap tests/unit/a.test.mjs\n',
    );
  });
});

test('[R152-21] tap and mutation keep a --test-global-setup value after --test', () => {
  withRepo('node --test --test-global-setup=./setup.mjs "tests/**/*.test.mjs"', (repo) => {
    const tap = repo.run(SCRIPT, ['tap', 'node --test --test-global-setup ./setup.mjs "tests/**/*.test.mjs"']);
    assert.equal(tap.status, 0);
    assert.equal(
      tap.stdout,
      'node --test --test-reporter=tap --test-global-setup ./setup.mjs "tests/**/*.test.mjs"\n',
    );
    const res = repo.run(SCRIPT, ['mutation', 'calc', 'P05', 'tests/unit/a.test.mjs']);
    assert.equal(res.status, 0);
    assert.equal(
      res.stdout,
      'node --test --test-reporter=tap --test-global-setup=./setup.mjs tests/unit/a.test.mjs\n',
    );
  });
});
