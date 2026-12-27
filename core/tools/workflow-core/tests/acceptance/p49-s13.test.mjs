import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const AUDIT = 'core/skills/pull-work/scripts/landing-audit.mjs';
const DONE_WHEN = 'core/skills/pull-work/scripts/done-when.mjs';
const TAP = 'node --test --test-reporter=tap';

const planText = (status) => `# Plan - calc

- Spec: [calc-spec.md](../../specs/calc-spec.md)
- Lane: standard
- Next: plan P05
- Tests locked: \`abc1234def\`
- Oracle: \`tests/acceptance\`

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
| P04 | guard | ${status} | R1 | [phase-04](phase-04.md) |
`;

const card = (id, title, fields = []) => [`## ${id} - ${title}`, '', ...fields, ''].join('\n');

const phaseText = (number, cards) =>
  [
    `# P${number} - Guard`,
    '',
    '- **Outcome:** the guard holds',
    '- **Covers:** R1',
    '- **Harness:**',
    '  - run: `node --test --test-reporter=tap`; select `--test-name-pattern="<regex of IDs>"`',
    '  - tag: test title starts with `[R1-01]`',
    '- **Gate:**',
    '  - suite: `node --test "tests/acceptance/*.test.mjs" "tests/unit/*.test.mjs"`',
    '  - mutation: none',
    '',
    ...cards,
  ].join('\n');

// Runs `fn` on a Working Branch where `calc` completed P04 with `cards`; `commits` are further branch commits.
function withAuditRepo({ cards, commits }, fn) {
  const repo = tempRepo();
  try {
    const git = (...args) => {
      const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
      assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    };
    repo.write('.workflow/language.md', '# Language\n');
    repo.write(
      '.workflow/specs/calc-spec.md',
      '# Behavior Spec - calc\n\n## Requirements\n\n### R1 - guard\n- Rules:\n  - v1\n',
    );
    repo.write('.workflow/plans/calc/plan.md', planText('planned'));
    repo.commit('docs: plans');
    git('checkout', '-q', '-b', 'workflow/calc-p04');
    repo.write('.workflow/plans/calc/plan.md', planText('completed'));
    repo.write('.workflow/plans/calc/phase-04.md', phaseText('04', cards));
    repo.commit('docs(calc): plan P04');
    for (const message of commits) repo.commit(message);
    fn(repo);
  } finally {
    repo.cleanup();
  }
}

function auditOutput(repo) {
  const res = repo.run(AUDIT);
  assert.equal(res.status, 0, res.stderr);
  return res.stdout.split(/\r?\n/).filter((line) => line !== '');
}

test('[R149-19] a Late Fix Card counts and is listed with the Review fix Card', () => {
  const cards = [
    card('S07', 'Review round 1 fix: parser misses empty input', [
      '- **Kind:** fix',
      '- **Files:** edit `src/parser.mjs`',
    ]),
    card('S14', 'Late Fix round 1: guard dropped', [
      '- **Kind:** fix',
      '- **Late Fix:** round 1',
      '- **Restores:** R1-04',
      '- **Files:** edit `src/guard.mjs`; edit `tests/unit/guard.test.mjs`',
    ]),
  ];
  const commits = [
    'docs(calc): plan P04 review round 1\n\nAudit-Review: P04 sweep contract=1 trust=0 sibling=0 fix=1 dropped=0',
  ];
  withAuditRepo({ cards, commits }, (repo) => {
    assert.deepEqual(auditOutput(repo), [
      'Landing Audit:',
      'Review: P04: 1 findings (1 contract, 0 trust, 0 sibling) -> 1 fix Cards, 0 dropped, 0 re-review rounds',
      'Fixes: 2 fix Cards (S07, S14), 0 sibling sweeps, 0 senior retries',
      '- S07: parser misses empty input (1 files)',
      '- S14: guard dropped (2 files)',
      'Oracle: unchanged since abc1234',
    ]);
  });
});

test('[R149-20] a fixture repair Card of a Late Fix round counts as 1 autonomous edit', () => {
  const cards = [
    card('S15', 'Repair fixtures for S02', [
      '- **Kind:** test-fix',
      '- **Scope:** fixture',
      '- **Late Fix:** round 1',
      '- **Verdict:** approve',
    ]),
  ];
  const commits = ['docs(calc): complete P04\n\nAudit-Review: P04 sweep contract=0 trust=0 sibling=0 fix=0 dropped=0'];
  withAuditRepo({ cards, commits }, (repo) => {
    assert.deepEqual(auditOutput(repo), [
      'Landing Audit:',
      'Review: P04: clean (3 lenses, 0 findings)',
      'Fixes: none',
      'Oracle: 1 autonomous edits, test-reviewer approve 1/1',
      '- S15: fixture repair - approve',
    ]);
  });
});

test('[R149-21] a refix trailer on a review commit counts 1 finding and 1 re-review round', () => {
  const commits = [
    'docs(calc): complete P04 review\n\nAudit-Review: P04 refix contract=1 trust=0 sibling=0 fix=1 dropped=0',
  ];
  withAuditRepo({ cards: [card('S01', 'Guard', ['- **Kind:** build'])], commits }, (repo) => {
    const lines = auditOutput(repo);
    assert.equal(
      lines[1],
      'Review: P04: 1 findings (1 contract, 0 trust, 0 sibling) -> 1 fix Cards, 0 dropped, 1 re-review rounds',
    );
  });
});

test('[R150-51] own for a Late Fix Card selects its restored scenario and runs its unit suite', () => {
  const repo = tempRepo();
  try {
    const owner = card('S01', 'Guard the input', [
      '- **Kind:** build',
      '- **Depends on:** none',
      '- **Scenarios:**',
      '  - R1-04: Given an empty line, when the total runs, then it exits 1.',
      '- **Acceptance tests:** `tests/acceptance/p01-s01.test.mjs`',
      '- **Files:** create `src/guard.mjs`',
    ]);
    const lateFix = card('S14', 'Late Fix round 1: guard dropped', [
      '- **Kind:** fix',
      '- **Goal:** the guard holds again',
      '- **Depends on:** none',
      '- **Tier:** junior - one rule',
      '- **Late Fix:** round 1',
      '- **Restores:** R1-04',
      '- **Files:** edit `src/guard.mjs`; edit `tests/unit/guard.test.mjs`',
    ]);
    repo.write('.workflow/plans/calc/phase-01.md', phaseText('01', [owner]));
    repo.write('.workflow/plans/calc/phase-04.md', phaseText('04', [lateFix]));
    repo.write('.workflow/plans/calc/plan.md', planText('in progress'));
    repo.write('src/guard.mjs', 'export const guard = (line) => line !== "";\n');
    repo.write('tests/unit/guard.test.mjs', '// unit suite\n');
    repo.write('tests/acceptance/p01-s01.test.mjs', '// acceptance suite\n');
    repo.commit('fixture');
    const res = repo.run(DONE_WHEN, ['own', 'calc', 'P04', 'S14']);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(
      res.stdout.split(/\r?\n/).filter((line) => line !== ''),
      [
        `${TAP} --test-name-pattern="\\[(R1-04)\\]" tests/acceptance/p01-s01.test.mjs`,
        `${TAP} tests/unit/guard.test.mjs`,
      ],
    );
  } finally {
    repo.cleanup();
  }
});
