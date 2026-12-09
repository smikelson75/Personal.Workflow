import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const DOC_REFRESH = '.github/skills/pull-work/scripts/doc-refresh.mjs';

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

const nonEmpty = (text) => text.split(/\r?\n/).filter((l) => l !== '');

function installHook(repo, name, body) {
  const hooksDir = join(repo.dir, '.git', 'test-hooks');
  mkdirSync(hooksDir, { recursive: true });
  const hookPath = join(hooksDir, name);
  const normalized = body.replace(/\r\n/g, '\n');
  writeFileSync(hookPath, normalized.endsWith('\n') ? normalized : `${normalized}\n`, 'utf8');
  try {
    chmodSync(hookPath, 0o755);
  } catch {
    // Best effort on platforms without POSIX mode bits.
  }
  git(repo, 'config', 'core.hooksPath', '.git/test-hooks');
}

function setupBranch({ slugs = ['workflow-core'], docs = {} } = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  for (const slug of slugs) {
    repo.write(`.workflow/specs/${slug}-spec.md`, `# Behavior Spec - ${slug}\n`);
    repo.write(`.workflow/plans/${slug}/plan.md`, `# ${slug} plan\n\n- Next: plan P02\n`);
  }
  for (const [rel, body] of Object.entries(docs)) {
    repo.write(rel, body);
  }
  repo.commit('chore: init');

  git(repo, 'switch', '-c', `workflow/${slugs[0]}-p15`);
  for (const slug of slugs) {
    repo.write(`.workflow/plans/${slug}/plan.md`, `# ${slug} plan\n\n- Next: plan P16\n`);
  }
  repo.commit(`feat(${slugs[0]}): finish phase`);
  return repo;
}

test('[R140-01] list discovers only docs tagged for modified Product and prints none-tagged line when 0 match', () => {
  const repo = setupBranch({
    slugs: ['workflow-core'],
    docs: {
      'README.md': '# Repo\n\n## Commands\nOld\n\n<!-- tracked-doc: workflow-core, home-repo-workflow -->\n',
      'docs/workflow-process.md': '# Process\n\nNo tag line here.\n',
    },
  });
  try {
    const res = repo.run(DOC_REFRESH, ['list']);
    assert.equal(res.status, 0, `expected exit 0, stderr: ${res.stderr}`);
    assert.deepEqual(nonEmpty(res.stdout), ['README.md']);
  } finally {
    repo.cleanup();
  }

  const repoNone = setupBranch({
    slugs: ['calc'],
    docs: {
      'README.md': '# Repo\n\n<!-- tracked-doc: workflow-core -->\n',
      'docs/workflow-process.md': '# Process\n',
    },
  });
  try {
    const res = repoNone.run(DOC_REFRESH, ['list']);
    assert.equal(res.status, 0, `expected exit 0, stderr: ${res.stderr}`);
    assert.deepEqual(nonEmpty(res.stdout), ['Tracked Docs: none tagged for calc']);
  } finally {
    repoNone.cleanup();
  }
});

test('[R140-02] list with explicit slugs discovers docs tagged for those slugs', () => {
  const repo = setupBranch({
    slugs: ['workflow-core'],
    docs: {
      'README.md': '# Repo\n',
      'docs/guide.md': '# Guide\n\n<!-- tracked-doc: beta -->\n',
      'docs/other.md': '# Other\n\n<!-- tracked-doc: gamma -->\n',
    },
  });
  try {
    const res = repo.run(DOC_REFRESH, ['list', 'alpha', 'beta']);
    assert.equal(res.status, 0, `expected exit 0, stderr: ${res.stderr}`);
    assert.deepEqual(nonEmpty(res.stdout), ['docs/guide.md']);
  } finally {
    repo.cleanup();
  }
});

test('[R140-03] commit creates one scoped refresh commit for single Product and formats refreshed and unchanged', () => {
  const repo = setupBranch({
    slugs: ['workflow-core'],
    docs: {
      'README.md': '# Repo\n\n## Commands\nOld\n\n<!-- tracked-doc: workflow-core -->\n',
      'docs/guide.md': '# Guide\n\n## Intro\nSame\n\n<!-- tracked-doc: workflow-core -->\n',
    },
  });
  try {
    repo.write('README.md', '# Repo\n\n## Commands\nNew\n\n<!-- tracked-doc: workflow-core -->\n');
    const before = git(repo, 'rev-parse', 'HEAD');
    const res = repo.run(DOC_REFRESH, ['commit']);
    assert.equal(res.status, 0, `expected exit 0, stderr: ${res.stderr}`);

    const after = git(repo, 'rev-parse', 'HEAD');
    const short7 = git(repo, 'rev-parse', '--short=7', 'HEAD');
    assert.notEqual(after, before);
    assert.equal(git(repo, 'log', '-1', '--format=%s'), 'docs(workflow-core): refresh tracked docs');
    assert.deepEqual(nonEmpty(git(repo, 'diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD')), ['README.md']);
    assert.equal(git(repo, 'status', '--porcelain'), '');
    assert.deepEqual(nonEmpty(res.stdout), [
      `Refreshed: ${short7} docs(workflow-core): refresh tracked docs`,
      'Tracked Docs: refreshed README.md; unchanged docs/guide.md',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R140-04] commit uses unscoped subject for 2+ modified Products and omits unchanged when all refreshed', () => {
  const repo = setupBranch({
    slugs: ['alpha', 'beta'],
    docs: {
      'README.md': '# Repo\n\n<!-- tracked-doc: alpha, beta -->\n',
    },
  });
  try {
    repo.write('README.md', '# Repo\n\nUpdated\n\n<!-- tracked-doc: alpha, beta -->\n');
    const res = repo.run(DOC_REFRESH, ['commit']);
    assert.equal(res.status, 0, `expected exit 0, stderr: ${res.stderr}`);
    const short7 = git(repo, 'rev-parse', '--short=7', 'HEAD');
    assert.equal(git(repo, 'log', '-1', '--format=%s'), 'docs: refresh tracked docs');
    assert.deepEqual(nonEmpty(res.stdout), [
      `Refreshed: ${short7} docs: refresh tracked docs`,
      'Tracked Docs: refreshed README.md',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R140-05] commit makes 0 commits when no files changed and reports unchanged docs', () => {
  const repo = setupBranch({
    slugs: ['workflow-core'],
    docs: {
      'README.md': '# Repo\n\n<!-- tracked-doc: workflow-core -->\n',
    },
  });
  try {
    const before = git(repo, 'rev-parse', 'HEAD');
    const res = repo.run(DOC_REFRESH, ['commit']);
    assert.equal(res.status, 0, `expected exit 0, stderr: ${res.stderr}`);
    assert.equal(git(repo, 'rev-parse', 'HEAD'), before);
    assert.deepEqual(nonEmpty(res.stdout), ['Tracked Docs: unchanged README.md']);
  } finally {
    repo.cleanup();
  }
});

test('[R140-06] commit exits 3 when a non-doc path is changed alongside a Tracked Doc', () => {
  const repo = setupBranch({
    slugs: ['workflow-core'],
    docs: {
      'README.md': '# Repo\n\n<!-- tracked-doc: workflow-core -->\n',
      '.github/skills/pull-work/SKILL.md': '# pull-work\n',
    },
  });
  try {
    repo.write('README.md', '# Repo\n\nUpdated\n\n<!-- tracked-doc: workflow-core -->\n');
    repo.write('.github/skills/pull-work/SKILL.md', '# pull-work\nchanged\n');
    const res = repo.run(DOC_REFRESH, ['commit']);
    assert.equal(res.status, 3, `expected exit 3, stdout: ${res.stdout}, stderr: ${res.stderr}`);
    const short7 = git(repo, 'rev-parse', '--short=7', 'HEAD');
    assert.deepEqual(
      nonEmpty(git(repo, 'diff-tree', '--no-commit-id', '--name-only', '-r', 'HEAD')).sort(),
      ['.github/skills/pull-work/SKILL.md', 'README.md'],
    );
    assert.deepEqual(nonEmpty(res.stdout), [
      `Refreshed: ${short7} docs(workflow-core): refresh tracked docs`,
      'Non-doc paths changed (rerun Gate): .github/skills/pull-work/SKILL.md',
      'Tracked Docs: refreshed README.md',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R140-07] commit hook rejection exits 5 with rewrites unstaged on disk, and --subject retry succeeds', () => {
  const repo = setupBranch({
    slugs: ['workflow-core'],
    docs: {
      'README.md': '# Repo\n\nOld\n\n<!-- tracked-doc: workflow-core -->\n',
    },
  });
  try {
    installHook(
      repo,
      'commit-msg',
      `#!/bin/sh
if grep -q "refresh tracked docs" "$1"; then
  echo "subject rejected by hook"
  exit 1
fi
exit 0`,
    );
    const updated = '# Repo\n\nNew\n\n<!-- tracked-doc: workflow-core -->\n';
    repo.write('README.md', updated);
    const before = git(repo, 'rev-parse', 'HEAD');

    const first = repo.run(DOC_REFRESH, ['commit']);
    assert.equal(first.status, 5, `expected exit 5, stdout: ${first.stdout}, stderr: ${first.stderr}`);
    assert.equal(git(repo, 'rev-parse', 'HEAD'), before);
    assert.ok(first.stdout.includes('Refresh commit hook rejected (hook-rejected):'));
    assert.ok(first.stdout.includes('subject rejected by hook'));
    assert.equal(readFileSync(join(repo.dir, 'README.md'), 'utf8'), updated);
    assert.equal(git(repo, 'diff', '--cached', '--name-only'), '');

    const retry = repo.run(DOC_REFRESH, ['commit', '--subject', 'docs(workflow-core): update tracked docs']);
    assert.equal(retry.status, 0, `expected exit 0 on retry, stdout: ${retry.stdout}, stderr: ${retry.stderr}`);
    assert.equal(git(repo, 'log', '-1', '--format=%s'), 'docs(workflow-core): update tracked docs');
    assert.equal(git(repo, 'status', '--porcelain'), '');
  } finally {
    repo.cleanup();
  }
});

test('[R140-08] invalid CLI arguments exit 2 with usage on stderr', () => {
  const repo = setupBranch({ slugs: ['workflow-core'] });
  try {
    for (const args of [[], ['bad'], ['commit', '--subject']]) {
      const res = repo.run(DOC_REFRESH, args);
      assert.equal(res.status, 2, `args ${JSON.stringify(args)} expected exit 2, got ${res.status}`);
      assert.ok(res.stderr.includes('usage: node doc-refresh.mjs'), `stderr missing usage: ${res.stderr}`);
    }
  } finally {
    repo.cleanup();
  }
});

test('[Q-tag-scoped-doc-refresh] discovery returns only tagged docs and refresh makes at most 1 commit', () => {
  const repo = setupBranch({
    slugs: ['workflow-core'],
    docs: {
      'README.md': '# Repo\n\n<!-- tracked-doc: workflow-core -->\n',
      'docs/untagged.md': '# Untagged\n',
    },
  });
  try {
    const listed = repo.run(DOC_REFRESH, ['list']);
    assert.equal(listed.status, 0, `expected exit 0, stderr: ${listed.stderr}`);
    assert.deepEqual(nonEmpty(listed.stdout), ['README.md']);

    const beforeCount = Number(git(repo, 'rev-list', '--count', 'main..HEAD'));
    repo.write('README.md', '# Repo\n\nRefreshed\n\n<!-- tracked-doc: workflow-core -->\n');
    const committed = repo.run(DOC_REFRESH, ['commit']);
    assert.equal(committed.status, 0, `expected exit 0, stderr: ${committed.stderr}`);
    const afterCount = Number(git(repo, 'rev-list', '--count', 'main..HEAD'));
    assert.equal(afterCount - beforeCount, 1);
  } finally {
    repo.cleanup();
  }
});
