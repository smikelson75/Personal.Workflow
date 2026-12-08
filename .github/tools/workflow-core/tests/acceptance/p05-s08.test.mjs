import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/route.mjs';

const card = (id, name, kind, files, tests) => `## ${id} - ${name}

- **Kind:** ${kind}
- **Files:** ${files}
- **Acceptance tests:** ${tests}
`;

const planText = (next, reconciled) => `# Plan - calc

## Current state

- Reconciled: \`${reconciled}\`
- Next: ${next}
`;

// Commits glossary and spec, then writes the plan (reconciled at the spec commit) and phase-02.md.
// The caller commits the fixture.
function setup(next, cards) {
  const repo = tempRepo();
  repo.write('.workflow/language.md', '# Language\n\n- **Session**: a unit of work\n');
  repo.write('.workflow/specs/calc-spec.md', '# Behavior Spec - calc\n\n## Requirements\n\n### R1 - a\n- Rules:\n  - v1\n');
  const specCommit = repo.commit('docs(calc): spec');
  repo.write('.workflow/plans/calc/plan.md', planText(next, specCommit));
  repo.write('.workflow/plans/calc/phase-02.md', `# P02 - phase\n\n${cards.join('\n')}`);
  return { repo, specCommit };
}

test('[R94-19] a running card Files path with a space still dispatches', () => {
  const { repo } = setup('running S03', [
    card('S03', 'build it', 'build', 'edit `src/my file.js`', '`tests/p02-s03.test.mjs`'),
  ]);
  try {
    repo.write('src/my file.js', 'one\n');
    repo.commit('docs(calc): plan');
    spawnSync('git', ['switch', '-c', 'workflow/calc-p02'], { cwd: repo.dir });
    repo.write('src/my file.js', 'two\n');
    const res = repo.run(SCRIPT, ['pull-work', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout.trim(), '{"command":"pull-work","slug":"calc","bug":null,"mode":"dispatch","next":"running S03"}');
  } finally {
    repo.cleanup();
  }
});

test('[R94-20] an unexpected file with a space is listed by its real name', () => {
  const { repo } = setup('P02 S03', [
    card('S03', 'build it', 'build', 'edit `src/a.js`', '`tests/p02-s03.test.mjs`'),
  ]);
  try {
    repo.commit('docs(calc): plan');
    repo.write('my notes.txt', 'n\n');
    const res = repo.run(SCRIPT, ['work-planner', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(
      res.stdout,
      [
        'Uncommitted changes stop /work-planner:',
        '- ./: my notes.txt',
        'Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /work-planner.',
        '',
      ].join('\n'),
    );
  } finally {
    repo.cleanup();
  }
});
