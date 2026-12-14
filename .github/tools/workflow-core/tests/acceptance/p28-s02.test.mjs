import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/done-when.mjs';
const NODE_SUITE = 'node --test --test-reporter=tap "tests/**/*.test.mjs" ".github/tools/*/tests/**/*.test.mjs"';
const USAGE = 'usage: node done-when.mjs <mutation|review> <slug> <PNN> [<path>...] | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"]\n';

function phaseText(suiteLine) {
  const gate = suiteLine === null ? '' : `  - suite: \`${suiteLine}\`\n`;
  return [
    '# P05 - Totals',
    '',
    '- **Outcome:** totals are computed',
    '- **Gate:**',
    gate + '  - traceability: `node trace.mjs R1-01`',
    '',
  ].join('\n');
}

function planText(oracle) {
  return `# calc\n\n- Oracle: \`${oracle}\`\n`;
}

function withRepo(fn, { suite = NODE_SUITE, oracle = null } = {}) {
  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/phase-05.md', phaseText(suite));
    if (oracle !== null) {
      repo.write('.workflow/plans/calc/plan.md', planText(oracle));
      repo.write('.workflow/plans/ledger/plan.md', planText('tests/ledger/'));
    }
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R150-01] mutation prints the scoped unit suite command as TAP', () => {
  withRepo((repo) => {
    const res = repo.run(SCRIPT, ['mutation', 'calc', 'P05', 'tests/unit/total.test.mjs']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, 'node --test --test-reporter=tap tests/unit/total.test.mjs\n');
  });
});

test('[R150-02] review puts the Oracle directory before the unit suite and skips regression-exclude', () => {
  withRepo(
    (repo) => {
      repo.write('tests/acceptance/a.test.mjs', '// acceptance\n');
      repo.write('tests/ledger/l.test.mjs', '// ledger\n');
      repo.commit('dirs');
      const res = repo.run(SCRIPT, ['review', 'calc', 'P05', 'tests/unit/parser.test.mjs']);
      assert.equal(res.status, 0);
      assert.equal(
        res.stdout,
        'node --test --test-reporter=tap --test-skip-pattern="{regression-exclude}" "tests/acceptance/**/*.test.mjs" tests/unit/parser.test.mjs\n',
      );
      assert.ok(!res.stdout.includes('ledger'));
    },
    { oracle: 'tests/acceptance/' },
  );
});

test('[R150-03] non-node suite passes paths unchanged for mutation and review', () => {
  withRepo(
    (repo) => {
      const mut = repo.run(SCRIPT, ['mutation', 'calc', 'P05', 'tests/Unit/Unit.csproj']);
      assert.equal(mut.status, 0);
      assert.equal(mut.stdout, 'dotnet test tests/Unit/Unit.csproj\n');
      const rev = repo.run(SCRIPT, ['review', 'calc', 'P05', 'tests/Unit/Unit.csproj']);
      assert.equal(rev.status, 0);
      assert.equal(rev.stdout, 'dotnet test tests/Acceptance tests/Unit/Unit.csproj\n');
    },
    { suite: 'dotnet test Calc.sln', oracle: 'tests/Acceptance' },
  );
});

test('[R150-04] missing Gate suite line exits 3; bad usage exits 2 with the usage line', () => {
  withRepo(
    (repo) => {
      const missing = repo.run(SCRIPT, ['mutation', 'calc', 'P05', 'tests/unit/a.test.mjs']);
      assert.equal(missing.status, 3);
      assert.equal(missing.stdout, 'done-when: no Gate suite line in .workflow/plans/calc/phase-05.md\n');
      const noPath = repo.run(SCRIPT, ['mutation', 'calc', 'P05']);
      assert.equal(noPath.status, 2);
      assert.equal(noPath.stderr, USAGE);
      const other = repo.run(SCRIPT, ['other']);
      assert.equal(other.status, 2);
      assert.equal(other.stderr, USAGE);
    },
    { suite: null },
  );
});

test('[R152-01] tap inserts the TAP reporter after --test', () => {
  withRepo((repo) => {
    const res = repo.run(SCRIPT, ['tap', 'node --test tests/unit/total.test.mjs']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, 'node --test --test-reporter=tap tests/unit/total.test.mjs\n');
  });
});

test('[R152-02] tap replaces other reporters and their destinations', () => {
  withRepo((repo) => {
    const want = 'node --test --test-reporter=tap tests/unit/a.test.mjs\n';
    const eq = repo.run(SCRIPT, [
      'tap',
      'node --test --test-reporter=spec --test-reporter-destination=stdout tests/unit/a.test.mjs',
    ]);
    assert.equal(eq.stdout, want);
    const spaced = repo.run(SCRIPT, ['tap', 'node --test --test-reporter spec tests/unit/a.test.mjs']);
    assert.equal(spaced.stdout, want);
  });
});

test('[R152-03] tap leaves a non-node command unchanged', () => {
  withRepo((repo) => {
    const res = repo.run(SCRIPT, ['tap', 'dotnet test Calc.sln']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, 'dotnet test Calc.sln\n');
  });
});

test('[R152-04] tap normalizes every node segment of a chained command', () => {
  withRepo((repo) => {
    const res = repo.run(SCRIPT, ['tap', 'node --test --test-reporter=tap a.test.mjs && node --test b.test.mjs']);
    assert.equal(res.status, 0);
    assert.equal(
      res.stdout,
      'node --test --test-reporter=tap a.test.mjs && node --test --test-reporter=tap b.test.mjs\n',
    );
  });
});

test('[R152-09] tap finds --test after a Node option with a spaced value', () => {
  withRepo((repo) => {
    const res = repo.run(SCRIPT, ['tap', 'node --import ./register.mjs --test "tests/**/*.test.mjs"']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, 'node --import ./register.mjs --test --test-reporter=tap "tests/**/*.test.mjs"\n');
  });
});

test('[R150-10] mutation keeps a spaced Node option value before --test in the runner prefix', () => {
  withRepo(
    (repo) => {
      const res = repo.run(SCRIPT, ['mutation', 'calc', 'P05', 'tests/unit/a.test.mjs']);
      assert.equal(res.status, 0);
      assert.equal(res.stdout, 'node --import ./register.mjs --test --test-reporter=tap tests/unit/a.test.mjs\n');
    },
    { suite: 'node --import ./register.mjs --test "tests/**/*.test.mjs"' },
  );
});

test('[R150-11] mutation scopes the test segment of a chained suite and keeps the build segment', () => {
  withRepo(
    (repo) => {
      const res = repo.run(SCRIPT, ['mutation', 'calc', 'P05', 'tests/Unit/Unit.csproj']);
      assert.equal(res.status, 0);
      assert.equal(res.stdout, 'dotnet build Calc.sln && dotnet test tests/Unit/Unit.csproj\n');
    },
    { suite: 'dotnet build Calc.sln && dotnet test Calc.sln' },
  );
});

test('[R150-12] mutation single-quotes a path holding $ so the shell does not expand it', () => {
  withRepo(
    (repo) => {
      const res = repo.run(SCRIPT, ['mutation', 'calc', 'P05', 'tests/unit/users.$id.test.mjs']);
      assert.equal(res.status, 0);
      assert.equal(res.stdout, "node --test --test-reporter=tap 'tests/unit/users.$id.test.mjs'\n");
    },
    { suite: 'node --test "tests/**/*.test.mjs"' },
  );
});
