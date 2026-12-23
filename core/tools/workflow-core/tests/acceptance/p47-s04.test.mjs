import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/done-when.mjs';
const TAP = 'node --test --test-reporter=tap';
const UNIT = 'tests/unit/total.test.mjs';
const ACCEPTANCE = 'tests/acceptance/p01-s01.test.mjs';
const SUITES = `\`${UNIT}\`, \`${ACCEPTANCE}\``;
const SUITE_COMMAND = `${TAP} ${UNIT} ${ACCEPTANCE}`;
const DIFF_COMMAND = 'git diff --check HEAD -- src/total.mjs';

function phaseText(number, cards) {
  return [
    `# P${number} - Totals`,
    '',
    '- **Outcome:** the totals are summed',
    '- **Covers:** R1',
    '- **Harness:**',
    '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`',
    '  - tag: test title starts with `[R1-01]`',
    '  - count: the `# pass N` line of the tap output',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Gate:**',
    '  - suite: `node --test "tests/acceptance/*.test.mjs" "tests/unit/*.test.mjs"`',
    '  - traceability: `node trace.mjs R1-01`',
    '  - mutation: acme-mut (node-esm)',
    '',
    ...cards,
  ].join('\n');
}

// The cleanup Card S01; `suites` is the text of its `Suites` field, or undefined for no field.
function cleanupCard({ suites, files = 'edit `src/total.mjs`', doneWhen }) {
  return [
    '## S01 - Clean up the total module',
    '',
    '- **Kind:** fix',
    '- **Goal:** the total module holds no old lint error',
    '- **Depends on:** none',
    '- **Tier:** junior - one rule',
    '- **Restores:** cleanup - old lint errors in src/total.mjs',
    ...(suites === undefined ? [] : [`- **Suites:** ${suites}`]),
    `- **Files:** ${files}`,
    '- **Do not:** change behavior',
    `- **Done when:** \`${doneWhen}\` exits 0`,
    '- **Stop and report if:** same failure after 3 attempts',
    '',
  ].join('\n');
}

const OWNER = [
  '## S01 - Sum a line',
  '',
  '- **Kind:** build',
  '- **Goal:** a line is summed',
  '- **Depends on:** none',
  '- **Tier:** junior - one rule',
  '- **Scenarios:**',
  '  - R1-01: Given a line `1+2`, when the total runs, then it prints `3`.',
  `- **Acceptance tests:** \`${ACCEPTANCE}\``,
  '- **Files:** create `src/total.mjs`',
  '- **Do not:** commit',
  `- **Done when:** \`${TAP} --test-name-pattern="R1-01" ${ACCEPTANCE}\` exits 0`,
  '- **Stop and report if:** same failure after 3 attempts',
  '',
].join('\n');

const TRIAGE_FIX = [
  '## S02 - Restore the sum',
  '',
  '- **Kind:** fix',
  '- **Goal:** a line is summed again',
  '- **Depends on:** S01',
  '- **Tier:** junior - one rule',
  '- **Restores:** R1-01',
  '- **Files:** edit `src/total.mjs`',
  '- **Do not:** commit',
  `- **Done when:** \`${TAP} --test-name-pattern="R1-01" ${ACCEPTANCE}\` exits 0`,
  '- **Stop and report if:** same failure after 3 attempts',
  '',
].join('\n');

function withRepo(cards, fn) {
  const repo = tempRepo();
  try {
    repo.write('.workflow/plans/calc/phase-01.md', phaseText('01', [OWNER]));
    repo.write('.workflow/plans/calc/phase-04.md', phaseText('04', cards));
    repo.write('.workflow/plans/calc/plan.md', '# calc\n\n- Oracle: `tests/acceptance`\n');
    repo.write('src/total.mjs', 'export const total = (a, b) => a + b;\n');
    repo.write(UNIT, '// unit suite\n');
    repo.write(ACCEPTANCE, '// acceptance suite\n');
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

const run = (repo, verb, id = 'S01') => repo.run(SCRIPT, [verb, 'calc', 'P04', id]);

function assertPrints(res, stdout) {
  assert.equal(res.stdout, stdout);
  assert.equal(res.status, 0);
  assert.equal(res.stderr, '');
}

test('[R150-49] own for a cleanup Card prints one command that runs exactly the two Suites files whole', () => {
  for (const files of ['edit `src/total.mjs`', `edit \`src/total.mjs\`; edit \`${UNIT}\``]) {
    withRepo([cleanupCard({ suites: SUITES, files, doneWhen: SUITE_COMMAND })], (repo) => {
      const res = run(repo, 'own');
      assertPrints(res, `${SUITE_COMMAND}\n`);
      assert.ok(!res.stdout.includes('--test-name-pattern'));
    });
  }
});

test('[R150-50] own for a cleanup Card with Suites none, or no Suites field, prints git diff --check', () => {
  for (const suites of ['none', undefined]) {
    withRepo([cleanupCard({ suites, doneWhen: DIFF_COMMAND })], (repo) => {
      assertPrints(run(repo, 'own'), `${DIFF_COMMAND}\n`);
    });
  }
});

test('[R169-11] before for a cleanup Card prints Pre-Dispatch: passes and its own command; a Restores fix still fails', () => {
  withRepo([cleanupCard({ suites: SUITES, doneWhen: SUITE_COMMAND })], (repo) => {
    const res = run(repo, 'before');
    assertPrints(res, `Pre-Dispatch: passes\n${SUITE_COMMAND}\n`);
    assert.equal(res.stdout, `Pre-Dispatch: passes\n${run(repo, 'own').stdout}`);
  });
  withRepo([cleanupCard({ suites: SUITES, doneWhen: SUITE_COMMAND }), TRIAGE_FIX], (repo) => {
    assertPrints(
      run(repo, 'before', 'S02'),
      `Pre-Dispatch: fails\n${TAP} --test-name-pattern="\\[(R1-01)\\]" ${ACCEPTANCE}\n`,
    );
  });
});
