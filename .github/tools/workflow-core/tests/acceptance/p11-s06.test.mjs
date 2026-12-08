import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { lines, read, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/branch.mjs';
const BEHAVIOR_SPEC = '.github/skills/behavior-spec/SKILL.md';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

function initRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('.workflow/language.md', '# Language\n\n- **Session**: a unit of work\n');
  repo.commit('docs: init');
  return repo;
}

test('[R136-01] branch.mjs head stops on detached HEAD without changing status', () => {
  const repo = initRepo();
  try {
    git(repo, 'switch', '--detach', 'HEAD');
    const beforeHead = git(repo, 'rev-parse', 'HEAD').trim();
    const beforeStatus = git(repo, 'status', '--porcelain');

    const res = repo.run(SCRIPT, ['head', 'behavior-spec']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(
      res.stdout.trim(),
      'Detached HEAD stops /behavior-spec: switch to main or a Working Branch and rerun.',
    );
    assert.equal(git(repo, 'rev-parse', 'HEAD').trim(), beforeHead);
    assert.equal(git(repo, 'status', '--porcelain'), beforeStatus);
  } finally {
    repo.cleanup();
  }
});

test('[R136-02] branch.mjs head prints the checked-out branch when main has moved ahead', () => {
  const repo = initRepo();
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    git(repo, 'switch', 'main');
    repo.write('README.md', '# repo\n');
    repo.commit('docs: advance main');
    git(repo, 'switch', 'workflow/calc-p02');

    const beforeHead = git(repo, 'rev-parse', 'HEAD').trim();
    const beforeMain = git(repo, 'rev-parse', 'main').trim();

    const res = repo.run(SCRIPT, ['head', 'behavior-spec']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout.trim(), 'Branch: workflow/calc-p02');
    assert.equal(git(repo, 'branch', '--show-current').trim(), 'workflow/calc-p02');
    assert.equal(git(repo, 'rev-parse', 'HEAD').trim(), beforeHead);
    assert.equal(git(repo, 'rev-parse', 'main').trim(), beforeMain);
  } finally {
    repo.cleanup();
  }
});

test('[R136-03] behavior-spec SKILL.md runs branch.mjs head and never switches or merges branches', () => {
  const markers = ['branch.mjs head behavior-spec', 'exit 3'];
  const found = lines(BEHAVIOR_SPEC).find((l) => markers.every((m) => l.includes(m)));
  assert.ok(
    found !== undefined,
    `${BEHAVIOR_SPEC} must have one line containing all of: ${markers.join(' | ')}`,
  );

  const content = read(BEHAVIOR_SPEC);
  for (const forbidden of ['git switch', 'git checkout', 'git merge', 'branch.mjs cut']) {
    assert.ok(!content.includes(forbidden), `${BEHAVIOR_SPEC} must not contain "${forbidden}"`);
  }
});
