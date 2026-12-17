import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/done-when.mjs';
const USAGE =
  'usage: node done-when.mjs mutation <slug> <PNN> <path>... | own <slug> <PNN> <SNN> | before <slug> <PNN> <SNN> | tap <command> | tap --card <slug> <PNN> <SNN> [--exclude "<IDs>"]\n';

const PHASE = [
  '# P05 - Totals',
  '',
  '- **Outcome:** totals are computed',
  '',
  '## S03 - Totals',
  '',
  '- **Kind:** build',
  '- **Done when:** `node --test --test-skip-pattern="{regression-exclude}" "tests/**/*.test.mjs"` exits 0 with 2 target tests',
  '- **Stop and report if:** same failure after 3 attempts',
  '',
  '## S04 - Setup',
  '',
  '- **Kind:** build',
  '- **Done when:** `node -e "import(\'./a.mjs\')"` exits 0, and `node --test --test-reporter=spec "t/*.test.mjs"` exits 0',
  '',
  '## S05 - Note',
  '',
  '- **Kind:** build',
  '- **Done when:** the note is written',
  '',
].join('\n');

function withRepo(fn) {
  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/phase-05.md', PHASE);
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R152-12] tap --card fills {regression-exclude} with the --exclude IDs', () => {
  withRepo((repo) => {
    const res = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05', 'S03', '--exclude', 'R1-01|R1-02']);
    assert.equal(res.status, 0);
    assert.equal(
      res.stdout,
      'node --test --test-reporter=tap --test-skip-pattern="R1-01|R1-02" "tests/**/*.test.mjs"\n',
    );
  });
});

test('[R152-13] tap --card drops {regression-exclude} without --exclude and prints one line per command', () => {
  withRepo((repo) => {
    const one = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05', 'S03']);
    assert.equal(one.status, 0);
    assert.equal(one.stdout, 'node --test --test-reporter=tap "tests/**/*.test.mjs"\n');
    const two = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05', 'S04']);
    assert.equal(two.status, 0);
    assert.equal(
      two.stdout,
      'node -e "import(\'./a.mjs\')"\nnode --test --test-reporter=tap "t/*.test.mjs"\n',
    );
  });
});

test('[R152-14] tap --card reports a missing Card or command with exit 3 and bad usage with exit 2', () => {
  withRepo((repo) => {
    const noCard = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05', 'S09']);
    assert.equal(noCard.status, 3);
    assert.equal(noCard.stdout, 'done-when: no Card S09 in .workflow/plans/calc/phase-05.md\n');
    const noCmd = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05', 'S05']);
    assert.equal(noCmd.status, 3);
    assert.equal(noCmd.stdout, 'done-when: Card S05 has no Done when command\n');
    const badIds = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05', 'S03', '--exclude', 'R1-01;rm']);
    assert.equal(badIds.status, 2);
    assert.equal(badIds.stderr, USAGE);
    const noCardId = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05']);
    assert.equal(noCardId.status, 2);
    assert.equal(noCardId.stderr, USAGE);
    const badPhase = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P5', 'S03']);
    assert.equal(badPhase.status, 2);
    assert.equal(badPhase.stderr, USAGE);
  });
});
