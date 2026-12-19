import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/done-when.mjs';
const PHASE = '.workflow/plans/calc/phase-05.md';
const TAP = 'node --test --test-reporter=tap';
const ACCEPTANCE = 'tests/acceptance/p05-s02.test.mjs';
const SELECT = '--test-name-pattern="\\[(R3-01)\\]"';

// Every field of the phase is spec-valid except the one the scenario names.
function phaseText({ suite, run, marker }) {
  return [
    '# P05 - Parser',
    '',
    '- **Outcome:** the parser reads totals',
    '- **Covers:** R3',
    '- **Harness:**',
    `  - run: ${run}`,
    '  - tag: test title starts with `[R3-01]`',
    '  - count: the `# pass N` line of the tap output',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Gate:**',
    `  - suite: \`${suite}\``,
    ...(marker ? ['    - deferral: off - no test path or glob'] : []),
    '  - traceability: `node trace.mjs R3-01`',
    '  - mutation: fake-mut (node-esm)',
    '',
    [
      '## S02 - Parse totals',
      '',
      '- **Kind:** build',
      '- **Goal:** Parse totals works.',
      '- **Depends on:** none',
      '- **Tier:** junior - one rule',
      '- **Scenarios:**',
      '  - R3-01: Given a ledger line `1+2`, when the parser runs, then it prints `3`.',
      `- **Acceptance tests:** \`${ACCEPTANCE}\``,
      '- **Files:** edit `src/parser.mjs`',
      '- **Do not:** commit',
      '- **Done when:** written at Phase Review',
      '- **Stop and report if:** same failure after 3 attempts',
    ].join('\n'),
    '',
  ].join('\n');
}

function withRepo(options, fn) {
  const repo = tempRepo();
  try {
    repo.write(PHASE, phaseText(options));
    repo.write('.workflow/plans/calc/plan.md', '# calc\n\n- Oracle: `tests/acceptance/`\n');
    repo.write('test/keep.txt', 'a test folder\n');
    repo.commit('fixture');
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

const own = (repo) => repo.run(SCRIPT, ['own', 'calc', 'P05', 'S02']);

test('[R150-37] own builds the command from the Harness run command when the suite line is not splittable', () => {
  withRepo(
    { suite: 'npm test', marker: true, run: '`npx mocha`; select `--grep "<ids>"`' },
    (repo) => {
      const res = own(repo);
      assert.equal(res.status, 0);
      assert.equal(res.stdout, `npx mocha --grep "R3-01" ${ACCEPTANCE}\n`);
      assert.equal(res.stderr, '');
    },
  );
});

test('[R150-38] own keeps the steps around the runner step of a splittable suite line', () => {
  withRepo(
    {
      suite: 'npm run build && node --test tests/calc/*.test.mjs && npm run report',
      run: '`node --test`',
    },
    (repo) => {
      const res = own(repo);
      assert.equal(res.status, 0);
      assert.equal(res.stderr, '');
      assert.equal(res.stdout.split('\n').filter(Boolean).length, 1);
      const line = res.stdout.trimEnd();
      assert.ok(line.startsWith('npm run build && node --test --test-reporter=tap '), line);
      assert.ok(line.endsWith(' && npm run report'), line);
      assert.ok(line.includes('R3-01'), line);
    },
  );
});

test('[R150-39] own uses the Harness run command for an unsplittable unmarked suite line', () => {
  withRepo(
    { suite: 'node --test --test-reporter dot tests/calc', run: '`node --test`' },
    (repo) => {
      const res = own(repo);
      assert.equal(res.status, 0);
      assert.equal(res.stderr, '');
      assert.equal(res.stdout.split('\n').filter(Boolean).length, 1);
      assert.equal(res.stdout, `${TAP} ${SELECT} ${ACCEPTANCE}\n`);
      assert.ok(!/\bdot\b/.test(res.stdout));
    },
  );
});

test('[R150-40] own, before, and mutation stop when the Harness run command is not usable', () => {
  withRepo({ suite: 'npm test', run: '`npx mocha --reporter tap`' }, (repo) => {
    const bytes = () => readFileSync(join(repo.dir, PHASE));
    const was = bytes();
    const runs = [
      ['own', 'calc', 'P05', 'S02'],
      ['before', 'calc', 'P05', 'S02'],
      ['mutation', 'calc', 'P05', 'tests/unit/total.test.mjs'],
    ];
    for (const args of runs) {
      const res = repo.run(SCRIPT, args);
      assert.equal(res.status, 3, args[0]);
      assert.equal(res.stdout, 'done-when: no usable runner - tap is not an option\n', args[0]);
      assert.equal(res.stderr, '', args[0]);
      assert.ok(bytes().equals(was), `${args[0]} changed the phase file`);
    }
  });
});

test('[R150-41] own leaves a placeholder option out of a Harness run command', () => {
  withRepo(
    { suite: 'npm test', run: '`node --test --test-name-pattern="<regex of IDs>"`' },
    (repo) => {
      const res = own(repo);
      assert.equal(res.status, 0);
      assert.equal(res.stderr, '');
      assert.equal(res.stdout.split('\n').filter(Boolean).length, 1);
      assert.equal(res.stdout.split('--test-name-pattern').length - 1, 1);
      assert.ok(!res.stdout.includes('<'));
      assert.ok(res.stdout.includes('R3-01'));
    },
  );
});
