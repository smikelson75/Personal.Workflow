import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/done-when.mjs';

function phaseText(suite) {
  return ['# P05 - Totals', '', '- **Gate:**', `  - suite: \`${suite}\``, ''].join('\n');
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

// Runs `tap <command>` for each [command, expected line] pair.
function assertTap(pairs) {
  withRepo('node --test a.mjs', (repo) => {
    for (const [command, expected] of pairs) {
      const res = repo.run(SCRIPT, ['tap', command]);
      assert.equal(res.status, 0, res.stderr);
      assert.equal(res.stdout, `${expected}\n`);
    }
  });
}

test('[R152-22] tap adds the TAP reporter after a double-quoted --test', () => {
  assertTap([
    ['node "--test" a.mjs', 'node "--test" --test-reporter=tap a.mjs'],
    ['node --no-warnings "--test" a.mjs', 'node --no-warnings "--test" --test-reporter=tap a.mjs'],
    ['node "--no-warnings" "--test" a.mjs', 'node "--no-warnings" "--test" --test-reporter=tap a.mjs'],
  ]);
});

test('[R152-23] tap leaves a script that follows a Node flag and takes its own --test unchanged', () => {
  const commands = [
    'node --no-warnings run.mjs --test',
    'node --enable-source-maps ./run.mjs --test a.mjs',
    'node --import ./hook.mjs --no-warnings run.mjs --test',
  ];
  assertTap(commands.map((command) => [command, command]));
});

test('[R152-24] tap leaves a command whose --test comes after -- unchanged', () => {
  const commands = ['node -- --test a.mjs', 'node -- "--test" a.mjs', 'node --no-warnings -- --test a.mjs'];
  assertTap(commands.map((command) => [command, command]));
});

test('[R150-21] mutation keeps a double-quoted --test in the scoped command', () => {
  withRepo('node --no-warnings "--test" "tests/**/*.test.mjs"', (repo) => {
    const res = repo.run(SCRIPT, ['mutation', 'calc', 'P05', 'tests/unit/a.test.mjs']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, 'node --no-warnings "--test" --test-reporter=tap tests/unit/a.test.mjs\n');
  });
});
