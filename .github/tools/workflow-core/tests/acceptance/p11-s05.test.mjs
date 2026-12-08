import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, tempRepo } from '../../support/harness.mjs';

const BRANCH = '.github/skills/pull-work/scripts/branch.mjs';
const WORK_PLANNER = '.github/skills/work-planner/SKILL.md';

const lineList = (text) => text.split(/\r?\n/).filter((l) => l !== '');

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed (${res.status}): ${res.stderr}`);
  }
  return res.stdout.trim();
}

function setupRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 'Test User');
  git(repo, 'config', 'user.email', 'test@example.com');
  repo.write('.workflow/language.md', '# Glossary\n');
  repo.write('README.md', 'demo\n');
  repo.commit('chore: init');
  return repo;
}

function listBranches(repo, prefix = '') {
  const ref = prefix ? `refs/heads/${prefix}` : 'refs/heads/';
  const out = git(repo, 'for-each-ref', '--format=%(refname:short)', ref);
  return out === '' ? [] : lineList(out).sort();
}

test('[R133-12] branch.mjs cut creates workflow/<slug>-p<NN> from clean main without worktrees', () => {
  const repo = setupRepo();
  try {
    const priorMain = git(repo, 'rev-parse', 'main');
    const res = repo.run(BRANCH, ['cut', 'calc', 'P01']);

    assert.equal(res.status, 0);
    assert.deepEqual(lineList(res.stdout), ['Working Branch: workflow/calc-p01']);
    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/calc-p01');
    assert.equal(git(repo, 'rev-parse', 'main'), priorMain);
    assert.equal(lineList(git(repo, 'worktree', 'list')).length, 1);
  } finally {
    repo.cleanup();
  }
});

test('[R133-13] branch.mjs cut stops on dirty main without creating branch or stash', () => {
  const repo = setupRepo();
  try {
    repo.write('src/app.mjs', 'export const x = 1;\n');
    repo.commit('feat: add app');
    repo.write('src/app.mjs', 'export const x = 2;\n');

    const res = repo.run(BRANCH, ['cut', 'calc', 'P01']);

    assert.equal(res.status, 3);
    assert.deepEqual(lineList(res.stdout), [
      'Uncommitted changes stop /work-planner:',
      '- src/: app.mjs',
      'Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /work-planner.',
    ]);
    assert.deepEqual(listBranches(repo, 'workflow/'), []);
    assert.equal(git(repo, 'stash', 'list'), '');
    assert.equal(readFileSync(join(repo.dir, 'src/app.mjs'), 'utf8'), 'export const x = 2;\n');
    assert.equal(git(repo, 'branch', '--show-current'), 'main');
  } finally {
    repo.cleanup();
  }
});

test('[R133-14] branch.mjs cut stays on an existing non-main branch', () => {
  const repo = setupRepo();
  try {
    git(repo, 'switch', '-c', 'workflow/tax-p01');
    const branchesBefore = listBranches(repo);

    const res = repo.run(BRANCH, ['cut', 'calc', 'P01']);

    assert.equal(res.status, 0);
    assert.deepEqual(lineList(res.stdout), ['Working Branch: workflow/tax-p01']);
    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/tax-p01');
    assert.deepEqual(listBranches(repo), branchesBefore);
  } finally {
    repo.cleanup();
  }
});

test('[R133-15] branch.mjs cut resumes one matching branch or stops when ambiguous', () => {
  const single = setupRepo();
  try {
    git(single, 'branch', 'workflow/calc-p02');
    const res = single.run(BRANCH, ['cut', 'calc', 'P03']);

    assert.equal(res.status, 0);
    assert.deepEqual(lineList(res.stdout), ['Working Branch: workflow/calc-p02']);
    assert.equal(git(single, 'branch', '--show-current'), 'workflow/calc-p02');
  } finally {
    single.cleanup();
  }

  const ambiguous = setupRepo();
  try {
    git(ambiguous, 'branch', 'workflow/calc-p01');
    git(ambiguous, 'branch', 'workflow/calc-p02');
    const res = ambiguous.run(BRANCH, ['cut', 'calc', 'P03']);

    assert.equal(res.status, 3);
    const outLines = lineList(res.stdout);
    assert.ok(outLines.length > 0, 'stdout must not be empty');
    assert.ok(
      outLines[0].startsWith('Ambiguous Working Branches for calc:'),
      `expected first line to start with "Ambiguous Working Branches for calc:", got: ${outLines[0]}`,
    );
    assert.equal(git(ambiguous, 'branch', '--show-current'), 'main');
  } finally {
    ambiguous.cleanup();
  }
});

test('[R133-16] branch.mjs exits 2 with usage on invalid arguments and changes nothing', () => {
  const repo = setupRepo();
  try {
    const priorMain = git(repo, 'rev-parse', 'main');
    const branchesBefore = listBranches(repo);

    for (const args of [['cut', 'calc', '11'], ['cut', 'Calc', 'P01'], ['merge']]) {
      const res = repo.run(BRANCH, args);

      assert.equal(res.status, 2);
      assert.equal(res.stdout, '');
      assert.deepEqual(lineList(res.stderr), [
        'usage: node branch.mjs <cut <slug> <PNN>|head <command>>',
      ]);
      assert.equal(git(repo, 'rev-parse', 'main'), priorMain);
      assert.equal(git(repo, 'branch', '--show-current'), 'main');
      assert.equal(git(repo, 'status', '--porcelain'), '');
      assert.deepEqual(listBranches(repo), branchesBefore);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R133-17] work-planner SKILL.md documents Working Branch cut before Phase work', () => {
  const markers = [
    'branch.mjs cut <slug> <PNN>',
    'exit 3',
    'Reconcile',
    'Carry-forward',
    'baseline halt',
  ];
  const found = lines(WORK_PLANNER).find((l) => markers.every((m) => l.includes(m)));
  assert.ok(
    found !== undefined,
    `${WORK_PLANNER} must have one line containing all of: ${markers.join(' | ')}`,
  );
});
