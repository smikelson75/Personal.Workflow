import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/done-when.mjs';

function phaseFile(harnessRun, doneWhen, cardTitle) {
  return [
    '# P05 - Totals',
    '',
    '- **Outcome:** totals are computed',
    '- **Harness:**',
    harnessRun,
    '',
    `## ${cardTitle}`,
    '',
    '- **Kind:** build',
    `- **Done when:** ${doneWhen}`,
    '- **Stop and report if:** same failure after 3 attempts',
    '',
  ]
    .filter((l) => l !== null)
    .join('\n');
}

function withRepo(phase, fn) {
  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/phase-05.md', phase);
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R152-16] tap --card removes the whole exclusion option spelled by the Harness exclude with span', () => {
  const phase = phaseFile(
    '  - run: `npx mocha "test/**/*.spec.js"`; exclude with `--grep "<regex>" --invert`',
    '`npx mocha --grep "{regression-exclude}" --invert "test/**/*.spec.js"` exits 0',
    'S03 - Totals',
  );
  withRepo(phase, (repo) => {
    const none = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05', 'S03']);
    assert.equal(none.status, 0);
    assert.equal(none.stdout, 'npx mocha "test/**/*.spec.js"\n');
    const some = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05', 'S03', '--exclude', 'R1-01']);
    assert.equal(some.status, 0);
    assert.equal(some.stdout, 'npx mocha --grep "R1-01" --invert "test/**/*.spec.js"\n');
  });
});

test('[R152-17] tap --card without an exclude with span drops the placeholder and the option flag before it', () => {
  const phase = phaseFile(
    '  - run: `node --test "tests/**/*.test.mjs"`',
    '`node --test --test-skip-pattern "{regression-exclude}" "tests/**/*.test.mjs"` exits 0',
    'S04 - Setup',
  );
  withRepo(phase, (repo) => {
    const res = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05', 'S04']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, 'node --test --test-reporter=tap "tests/**/*.test.mjs"\n');
  });
});

test('[R152-20] tap --card removes the whole exclusion option spelled by the Harness exclude span without with', () => {
  const phase = phaseFile(
    '  - run: `npx mocha "test/**/*.spec.js"`; select `--grep "<ids>"`; exclude `--grep "<ids>" --invert`',
    '`npx mocha --grep "{regression-exclude}" --invert "test/**/*.spec.js"` exits 0',
    'S03 - Totals',
  );
  withRepo(phase, (repo) => {
    const res = repo.run(SCRIPT, ['tap', '--card', 'calc', 'P05', 'S03']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, 'npx mocha "test/**/*.spec.js"\n');
  });
});
