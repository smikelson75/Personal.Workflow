import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/behavior-spec/scripts/placement.mjs';
const USAGE = 'usage: node placement.mjs <check [<slug>]|resolve <slug> <answer>>';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

function initRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('.workflow/language.md', '# Language\n\n- `Product` - unit of delivery\n');
  repo.commit('docs: init');
  return repo;
}

function writeSpec(repo, slug, sessions = []) {
  const src = sessions.length
    ? `- Sessions: ${sessions.map((s) => `\`${s}\``).join(', ')}\n`
    : '- Sessions: `context-2026-11-01-1000.md`\n';
  repo.write(`.workflow/specs/${slug}-spec.md`, `# Behavior Spec - ${slug}\n\n## Sources\n${src}\n## Requirements\n`);
}

function writeSession(repo, name, { status = 'final', buildsOn = [] } = {}) {
  const lines = [`# Context - ${name}`, '', `- Status: ${status}`];
  if (buildsOn.length) {
    lines.push(`- Builds on: ${buildsOn.map((b) => `\`${b}\``).join(', ')}`);
  }
  lines.push('', '## Requirements', '- R1: example', '');
  repo.write(`.workflow/sessions/${name}`, lines.join('\n'));
}

test('[R138-01] check resolves an existing Product among 6 specs without touching the tree', () => {
  const repo = initRepo();
  try {
    const slugs = ['alpha', 'beta', 'calc', 'gamma', 'omega', 'workflow-core'];
    for (const slug of slugs) writeSpec(repo, slug);
    writeSession(repo, 'context-2026-12-08-1611.md');
    repo.commit('docs: add specs and session');

    const beforeStatus = git(repo, 'status', '--porcelain');
    const res = repo.run(SCRIPT, ['check', 'workflow-core']);
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout.trim());
    assert.deepEqual(out, {
      slug: 'workflow-core',
      kind: 'existing',
      existing: slugs,
      placement: 'Placement: workflow-core (existing Product)',
    });
    assert.equal(git(repo, 'status', '--porcelain'), beforeStatus);
  } finally {
    repo.cleanup();
  }
});

test('[R138-02] check without slug resolves via newest final Session Builds on ancestry or reports unresolved', () => {
  const repo = initRepo();
  try {
    writeSpec(repo, 'alpha', ['context-2026-11-01-1000.md']);
    writeSpec(repo, 'beta', ['context-2026-11-02-1000.md']);
    writeSession(repo, 'context-2026-11-01-1000.md');
    writeSession(repo, 'context-2026-11-02-1000.md');
    writeSession(repo, 'context-2026-11-03-1000.md', { buildsOn: ['context-2026-11-01-1000.md'] });
    repo.commit('docs: add ancestry');

    const res = repo.run(SCRIPT, ['check']);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(JSON.parse(res.stdout.trim()), {
      slug: 'alpha',
      kind: 'existing',
      existing: ['alpha', 'beta'],
      placement: 'Placement: alpha (existing Product)',
    });

    writeSession(repo, 'context-2026-11-04-1000.md');
    repo.commit('docs: add unrelated session');
    const resUnresolved = repo.run(SCRIPT, ['check']);
    assert.equal(resUnresolved.status, 0, resUnresolved.stderr);
    assert.deepEqual(JSON.parse(resUnresolved.stdout.trim()), {
      slug: null,
      kind: 'unresolved',
      existing: ['alpha', 'beta'],
      placement: null,
    });
  } finally {
    repo.cleanup();
  }
});

test('[R138-03] check classifies first Product when .workflow/specs/ is absent or empty', () => {
  const repo = initRepo();
  try {
    const resAbsent = repo.run(SCRIPT, ['check', 'calc']);
    assert.equal(resAbsent.status, 0, resAbsent.stderr);
    assert.deepEqual(JSON.parse(resAbsent.stdout.trim()), {
      slug: 'calc',
      kind: 'first',
      existing: [],
      placement: 'Placement: calc (first Product)',
    });

    mkdirSync(join(repo.dir, '.workflow', 'specs'), { recursive: true });
    const resEmpty = repo.run(SCRIPT, ['check', 'calc']);
    assert.equal(resEmpty.status, 0, resEmpty.stderr);
    assert.deepEqual(JSON.parse(resEmpty.stdout.trim()), {
      slug: 'calc',
      kind: 'first',
      existing: [],
      placement: 'Placement: calc (first Product)',
    });
  } finally {
    repo.cleanup();
  }
});

test('[R138-04] check classifies a second-or-later absent spec as new Product', () => {
  const repo = initRepo();
  try {
    writeSpec(repo, 'workflow-core');
    repo.commit('docs: add workflow-core spec');

    const res = repo.run(SCRIPT, ['check', 'doc-refresh']);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(JSON.parse(res.stdout.trim()), {
      slug: 'doc-refresh',
      kind: 'new',
      existing: ['workflow-core'],
      placement: null,
    });
  } finally {
    repo.cleanup();
  }
});

test('[R138-05] resolve accepts create and valid fold into answers', () => {
  const repo = initRepo();
  try {
    writeSpec(repo, 'workflow-core');
    repo.commit('docs: add workflow-core spec');

    const resCreate = repo.run(SCRIPT, ['resolve', 'doc-refresh', 'create doc-refresh']);
    assert.equal(resCreate.status, 0, resCreate.stderr);
    assert.deepEqual(JSON.parse(resCreate.stdout.trim()), {
      action: 'create',
      slug: 'doc-refresh',
      placement: 'Placement: doc-refresh (new Product)',
    });

    const resFold = repo.run(SCRIPT, ['resolve', 'doc-refresh', 'fold into workflow-core']);
    assert.equal(resFold.status, 0, resFold.stderr);
    assert.deepEqual(JSON.parse(resFold.stdout.trim()), {
      action: 'fold',
      slug: 'workflow-core',
      placement: 'Placement: workflow-core (existing Product)',
    });
  } finally {
    repo.cleanup();
  }
});

test('[R138-06] resolve exits 3 with new-product-declined on stop or empty answer without changing the tree', () => {
  const repo = initRepo();
  try {
    writeSpec(repo, 'workflow-core');
    repo.commit('docs: add workflow-core spec');
    const beforeStatus = git(repo, 'status', '--porcelain');

    for (const answer of ['stop', '']) {
      const res = repo.run(SCRIPT, ['resolve', 'doc-refresh', answer]);
      assert.equal(res.status, 3, res.stderr);
      assert.equal(res.stdout.trim(), 'new-product-declined');
      assert.equal(git(repo, 'status', '--porcelain'), beforeStatus);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R138-07] resolve rejects fold into an unknown Product with exact message and unchanged tree', () => {
  const repo = initRepo();
  try {
    writeSpec(repo, 'workflow-core');
    repo.commit('docs: add workflow-core spec');
    const beforeStatus = git(repo, 'status', '--porcelain');

    const res = repo.run(SCRIPT, ['resolve', 'doc-refresh', 'fold into ghost']);
    assert.equal(res.status, 1, res.stderr);
    assert.equal(
      res.stdout.trim(),
      'Unknown Product ghost: choose create doc-refresh, fold into <existing-slug>, or stop.',
    );
    assert.equal(git(repo, 'status', '--porcelain'), beforeStatus);
  } finally {
    repo.cleanup();
  }
});

test('[R138-08] placement.mjs prints usage on stderr and exits 2 on bad CLI arguments', () => {
  const repo = initRepo();
  try {
    for (const args of [[], ['bogus'], ['resolve']]) {
      const res = repo.run(SCRIPT, args);
      assert.equal(res.status, 2);
      assert.equal(res.stderr.trim(), USAGE);
    }
  } finally {
    repo.cleanup();
  }
});
