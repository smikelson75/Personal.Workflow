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

const phaseText = (n, cards) => `# P0${n} - phase

${cards.join('\n')}`;

const planText = (next, reconciled) => `# Plan - calc

## Current state

- Reconciled: \`${reconciled}\`
- Next: ${next}
`;

// Commits glossary and spec, then writes the plan (reconciled at the spec commit) and the phase files.
// The caller commits the fixture. Returns the repo and the spec commit.
function setup(next, phases) {
  const repo = tempRepo();
  repo.write('.workflow/language.md', '# Language\n\n- **Session**: a unit of work\n');
  repo.write('.workflow/specs/calc-spec.md', '# Behavior Spec - calc\n\n## Requirements\n\n### R1 - a\n- Rules:\n  - v1\n');
  const specCommit = repo.commit('docs(calc): spec');
  repo.write('.workflow/plans/calc/plan.md', planText(next, specCommit));
  for (const [n, cards] of Object.entries(phases)) {
    repo.write(`.workflow/plans/calc/phase-0${n}.md`, phaseText(n, cards));
  }
  return { repo, specCommit };
}

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
};

test('[R94-10] an untracked acceptance test of the reviewed phase still routes to phase-review', () => {
  const { repo } = setup('phase review P03', {
    3: [card('S01', 'build it', 'build', 'create `src/c.js`', '`tests/p03-s01.test.mjs`')],
  });
  try {
    repo.commit('docs(calc): plan');
    repo.write('tests/p03-s01.test.mjs', 'x\n');
    const res = repo.run(SCRIPT, ['work-planner', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout.trim(), '{"command":"work-planner","slug":"calc","bug":null,"mode":"phase-review","next":"phase review P03"}');
  } finally {
    repo.cleanup();
  }
});

test('[R94-11] an untracked Files path of the named setup card still routes to setup-build', () => {
  const { repo } = setup('P01 S01', {
    1: [card('S01', 'setup', 'setup', 'create `scripts/setup.sh`', 'none')],
  });
  try {
    repo.commit('docs(calc): plan');
    repo.write('scripts/setup.sh', '#!/bin/sh\n');
    const res = repo.run(SCRIPT, ['work-planner', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout.trim(), '{"command":"work-planner","slug":"calc","bug":null,"mode":"setup-build","next":"P01 S01"}');
  } finally {
    repo.cleanup();
  }
});

test('[R94-12] unexpected changes stop work-planner, listed by folder, and nothing changes', () => {
  const { repo } = setup('P02 S03', {
    2: [card('S03', 'build it', 'build', 'edit `src/a.js`', '`tests/p02-s03.test.mjs`')],
  });
  try {
    repo.write('src/a.js', 'one\n');
    repo.commit('docs(calc): plan');
    repo.write('notes.txt', 'n\n');
    repo.write('src/a.js', 'two\n');
    const head = git(repo, 'rev-parse', 'HEAD');
    const status = git(repo, 'status', '--porcelain');
    const res = repo.run(SCRIPT, ['work-planner', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(
      res.stdout,
      [
        'Uncommitted changes stop /work-planner:',
        '- ./: notes.txt',
        '- src/: a.js',
        'Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /work-planner.',
        '',
      ].join('\n'),
    );
    assert.equal(git(repo, 'rev-parse', 'HEAD'), head);
    assert.equal(git(repo, 'status', '--porcelain'), status);
  } finally {
    repo.cleanup();
  }
});

test('[R94-17] changes to the running card Files and plan.md still dispatch', () => {
  const { repo, specCommit } = setup('running S03', {
    2: [card('S03', 'build it', 'build', 'edit `src/b.js`', '`tests/p02-s03.test.mjs`')],
  });
  try {
    repo.write('src/b.js', 'one\n');
    repo.commit('docs(calc): plan');
    spawnSync('git', ['switch', '-c', 'workflow/calc-p02'], { cwd: repo.dir });
    repo.write('src/b.js', 'two\n');
    repo.write('.workflow/plans/calc/plan.md', `${planText('running S03', specCommit)}- note: edited\n`);
    const res = repo.run(SCRIPT, ['pull-work', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout.trim(), '{"command":"pull-work","slug":"calc","bug":null,"mode":"dispatch","next":"running S03"}');
  } finally {
    repo.cleanup();
  }
});

test('[R94-18] an unexpected untracked file stops pull-work', () => {
  const { repo } = setup('P02 S03', {
    2: [card('S03', 'build it', 'build', 'edit `src/b.js`', '`tests/p02-s03.test.mjs`')],
  });
  try {
    repo.commit('docs(calc): plan');
    spawnSync('git', ['switch', '-c', 'workflow/calc-p02'], { cwd: repo.dir });
    repo.write('notes.txt', 'n\n');
    const res = repo.run(SCRIPT, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stdout.split('\n')[0], 'Uncommitted changes stop /pull-work:');
  } finally {
    repo.cleanup();
  }
});
