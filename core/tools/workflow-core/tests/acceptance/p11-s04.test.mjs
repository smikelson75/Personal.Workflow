import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const ROUTE = 'core/skills/pull-work/scripts/route.mjs';

const specText = (version) => `# Behavior Spec - calc

## Requirements

### R1 - a
- Rules:
  - ${version}
`;

const planText = (next, reconciled) => `# Plan - calc

## Current state

- Reconciled: \`${reconciled}\`
- Next: ${next}
`;

const cardText = (id, name, kind, files, tests) => `## ${id} - ${name}

- **Kind:** ${kind}
- **Files:** ${files}
- **Acceptance tests:** ${tests}
`;

const phaseText = (n, cards) => `# P0${n} - phase

${cards.join('\n')}`;

const lineList = (text) => text.split(/\r?\n/).filter((l) => l !== '');

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  }
  return res.stdout.trim();
};

const gitRaw = (repo, ...args) =>
  spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });

function setup({ next = 'P02 S03', cards } = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', '# Language\n\n- **Session**: a unit of work\n');
  repo.write('.workflow/specs/calc-spec.md', specText('v1'));
  const specCommit = repo.commit('docs(calc): spec');
  repo.write('.workflow/plans/calc/plan.md', planText(next, specCommit));
  repo.write(
    '.workflow/plans/calc/phase-02.md',
    phaseText(
      2,
      cards ?? [cardText('S03', 'build it', 'build', 'none', '`tests/p02-s03.test.mjs`')],
    ),
  );
  repo.commit('docs(calc): plan');
  return { repo, specCommit };
}

test('[R134-02] clean Working Branch merges a moved main on entry and notes the merge on stderr', () => {
  const { repo } = setup({ next: 'P02 S03' });
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    git(repo, 'switch', 'main');
    repo.write('README.md', 'updated on main\n');
    const mainHead = repo.commit('docs: update readme');
    git(repo, 'switch', 'workflow/calc-p02');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(JSON.parse(res.stdout).mode, 'dispatch');
    assert.equal(git(repo, 'log', '-1', '--format=%s', 'HEAD'), 'chore: merge main into workflow/calc-p02');
    assert.equal(git(repo, 'rev-parse', 'HEAD^2'), mainHead);
    assert.equal(git(repo, 'rev-parse', 'main'), mainHead);
    assert.ok(
      lineList(res.stderr).some((l) => l.startsWith('Merged main into workflow/calc-p02')),
      `expected stderr to hold a line starting "Merged main into workflow/calc-p02", got:\n${res.stderr}`,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R134-03] merge conflict with moved main stops with merge left in progress and conflict markers intact', () => {
  const { repo } = setup({ next: 'P02 S03' });
  try {
    repo.write('src/parser.mjs', 'export const v = 0;\n');
    repo.commit('feat: add parser');

    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('src/parser.mjs', 'export const v = 1;\n');
    repo.commit('feat: branch parser change');

    git(repo, 'switch', 'main');
    repo.write('src/parser.mjs', 'export const v = 2;\n');
    const mainHead = repo.commit('feat: main parser change');

    git(repo, 'switch', 'workflow/calc-p02');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.deepEqual(lineList(res.stdout), [
      'Merge conflict stops /pull-work: main did not merge cleanly into workflow/calc-p02.',
      '- src/parser.mjs',
      'Resolve the conflicts, commit the merge, then rerun /pull-work calc.',
    ]);
    assert.equal(gitRaw(repo, 'rev-parse', '-q', '--verify', 'MERGE_HEAD').status, 0);
    assert.ok(
      readFileSync(join(repo.dir, 'src/parser.mjs'), 'utf8').includes('<<<<<<<'),
      'expected conflict markers in src/parser.mjs',
    );
    assert.equal(git(repo, 'rev-parse', 'main'), mainHead);
  } finally {
    repo.cleanup();
  }
});

test('[R134-04] work-planner skips main merge when Working Branch has uncommitted phase-review tests', () => {
  const { repo } = setup({
    next: 'phase review P02',
    cards: [cardText('S01', 'build it', 'build', 'create `src/a.js`', '`tests/p02-s01.test.mjs`')],
  });
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    const branchHead = git(repo, 'rev-parse', 'HEAD');

    git(repo, 'switch', 'main');
    repo.write('README.md', 'updated on main\n');
    repo.commit('docs: update readme');

    git(repo, 'switch', 'workflow/calc-p02');
    repo.write('tests/p02-s01.test.mjs', 'test\n');

    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(JSON.parse(res.stdout).mode, 'phase-review');
    assert.equal(git(repo, 'rev-parse', 'HEAD'), branchHead);
    assert.ok(
      git(repo, 'status', '--porcelain', '--untracked-files=all').includes('tests/p02-s01.test.mjs'),
      'expected tests/p02-s01.test.mjs to remain uncommitted',
    );
  } finally {
    repo.cleanup();
  }
});

test('[R134-05] clean Working Branch that already contains main does not merge or print Merged on stderr', () => {
  const { repo } = setup({ next: 'P02 S03' });
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('README.md', 'ahead of main\n');
    const branchHead = repo.commit('docs: branch commit');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(JSON.parse(res.stdout).mode, 'dispatch');
    assert.equal(git(repo, 'rev-parse', 'HEAD'), branchHead);
    assert.ok(
      !lineList(res.stderr).some((l) => l.includes('Merged')),
      `expected no Merged line on stderr, got:\n${res.stderr}`,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R134-08] merge conflict stops list a file with a non-ASCII name by its real name', () => {
  const { repo } = setup({ next: 'P02 S03' });
  try {
    repo.write('docs/é.md', 'v0\n');
    repo.commit('docs: add doc');

    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('docs/é.md', 'v1\n');
    repo.commit('docs: branch doc change');

    git(repo, 'switch', 'main');
    repo.write('docs/é.md', 'v2\n');
    repo.commit('docs: main doc change');

    git(repo, 'switch', 'workflow/calc-p02');

    const first = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(first.status, 3, first.stderr);
    assert.deepEqual(lineList(first.stdout), [
      'Merge conflict stops /pull-work: main did not merge cleanly into workflow/calc-p02.',
      '- docs/é.md',
      'Resolve the conflicts, commit the merge, then rerun /pull-work calc.',
    ]);

    const second = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(second.status, 3, second.stderr);
    assert.deepEqual(lineList(second.stdout), [
      'Merge in progress stops /pull-work on workflow/calc-p02:',
      '- docs/é.md',
      'Resolve the conflicts, commit the merge, then rerun /pull-work calc.',
    ]);
  } finally {
    repo.cleanup();
  }
});
