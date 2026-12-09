import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const TRACKED_DOCS = '.github/skills/pull-work/scripts/tracked-docs.mjs';

const specText = (slug) => `# Behavior Spec - ${slug}

## Requirements

### R1 - sample
- Rules:
  - sample rule
`;

function readRepo(repo, rel) {
  return readFileSync(join(repo.dir, rel), 'utf8');
}

function gitStatus(repo) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

function setupRepo(slugs, files = {}) {
  const repo = tempRepo();
  for (const slug of slugs) {
    repo.write(`.workflow/specs/${slug}-spec.md`, specText(slug));
  }
  for (const [rel, content] of Object.entries(files)) {
    repo.write(rel, content);
  }
  repo.commit('init');
  return repo;
}

test('[R139-01] tracked-docs.mjs tag appends a slug to an existing single tag line without changing other lines', () => {
  const initial = '# Project\n\nIntro paragraph.\n\n<!-- tracked-doc: workflow-core -->\n';
  const repo = setupRepo(['workflow-core', 'skill-review'], {
    'README.md': initial,
  });
  try {
    const res = repo.run(TRACKED_DOCS, ['tag', 'README.md', 'skill-review']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, 'tagged README.md: workflow-core, skill-review\n');

    const beforeLines = initial.split(/\r?\n/);
    const afterLines = readRepo(repo, 'README.md').split(/\r?\n/);
    const tagLines = afterLines.filter((line) => line.startsWith('<!-- tracked-doc:'));
    assert.equal(tagLines.length, 1);
    assert.equal(tagLines[0], '<!-- tracked-doc: workflow-core, skill-review -->');
    assert.equal(afterLines.length, beforeLines.length);
    for (let i = 0; i < beforeLines.length; i += 1) {
      if (!beforeLines[i].startsWith('<!-- tracked-doc:')) {
        assert.equal(afterLines[i], beforeLines[i]);
      }
    }
  } finally {
    repo.cleanup();
  }
});

test('[R139-02] tracked-docs.mjs tag appends a tag line to an untagged doc and is idempotent on repeat', () => {
  const repo = setupRepo(['calc'], {
    'docs/guide.md': '# Guide\n\nText.\n',
  });
  try {
    const first = repo.run(TRACKED_DOCS, ['tag', 'docs/guide.md', 'calc']);
    assert.equal(first.status, 0, first.stderr);
    assert.equal(first.stdout, 'tagged docs/guide.md: calc\n');
    assert.equal(readRepo(repo, 'docs/guide.md'), '# Guide\n\nText.\n\n<!-- tracked-doc: calc -->\n');

    const second = repo.run(TRACKED_DOCS, ['tag', 'docs/guide.md', 'calc']);
    assert.equal(second.status, 0, second.stderr);
    assert.equal(second.stdout, 'unchanged docs/guide.md\n');
    assert.equal(readRepo(repo, 'docs/guide.md'), '# Guide\n\nText.\n\n<!-- tracked-doc: calc -->\n');
  } finally {
    repo.cleanup();
  }
});

test('[R139-03] tracked-docs.mjs find lists only tagged docs matching the requested slugs', () => {
  const repo = setupRepo(['workflow-core', 'skill-review', 'calc'], {
    'README.md': '# Readme\n\n<!-- tracked-doc: workflow-core, skill-review -->\n',
    'docs/a.md': '# A\n\n<!-- tracked-doc: calc -->\n',
    'docs/b.md': '# B\n\nUntagged.\n',
    '.workflow/tracked-docs.md': '# Tracked Docs\n\n- docs/b.md\n',
  });
  try {
    const multi = repo.run(TRACKED_DOCS, ['find', 'workflow-core', 'calc']);
    assert.equal(multi.status, 0, multi.stderr);
    assert.equal(multi.stdout, 'README.md: workflow-core, skill-review\ndocs/a.md: calc\n');

    const single = repo.run(TRACKED_DOCS, ['find', 'skill-review']);
    assert.equal(single.status, 0, single.stderr);
    assert.equal(single.stdout, 'README.md: workflow-core, skill-review\n');

    const none = repo.run(TRACKED_DOCS, ['find', 'nope']);
    assert.equal(none.status, 0, none.stderr);
    assert.equal(none.stdout, '');
  } finally {
    repo.cleanup();
  }
});

test('[R139-04] tracked-docs.mjs check reports duplicate tag lines and tag refuses to edit the file', () => {
  const content = [
    '# A',
    '',
    '<!-- tracked-doc: calc -->',
    '',
    'Body.',
    '',
    '<!-- tracked-doc: calc -->',
    '',
  ].join('\n');
  const repo = setupRepo(['calc'], {
    'docs/a.md': content,
  });
  try {
    const checkRes = repo.run(TRACKED_DOCS, ['check']);
    assert.equal(checkRes.status, 1);
    assert.equal(checkRes.stdout, 'docs/a.md:7: more than one tag line\n');

    const tagRes = repo.run(TRACKED_DOCS, ['tag', 'docs/a.md', 'calc']);
    assert.equal(tagRes.status, 1);
    assert.equal(tagRes.stderr, 'fix tag lines first: docs/a.md\n');
    assert.equal(readRepo(repo, 'docs/a.md'), content);
  } finally {
    repo.cleanup();
  }
});

test('[R139-05] tracked-docs.mjs check reports unknown Product, duplicate slug, and malformed tag line', () => {
  const repo = setupRepo(['calc'], {
    'docs/a.md': '# A\n\n<!-- tracked-doc: calc, ghost -->\n',
    'docs/b.md': '# B\n\n<!-- tracked-doc: calc, calc -->\n',
    'docs/c.md': '# C\n\n<!-- tracked-doc: calc,ghost -->\n',
  });
  try {
    const res = repo.run(TRACKED_DOCS, ['check']);
    assert.equal(res.status, 1);
    assert.equal(
      res.stdout,
      [
        'docs/a.md:3: unknown Product ghost',
        'docs/b.md:3: duplicate slug calc',
        'docs/c.md:3: malformed tag line',
        '',
      ].join('\n'),
    );
  } finally {
    repo.cleanup();
  }
});

test('[R139-06] tracked-docs.mjs check flags human-facing docs in Oracle and Acceptance tests and ignores skill READMEs', () => {
  const repo = setupRepo(['calc'], {
    '.workflow/plans/calc/plan.md': [
      '# Plan - calc',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Lane: standard',
      '- Next: P01 S01',
      '- Oracle: `tests/acceptance`, `docs/guide.md`',
      '',
    ].join('\n'),
    '.workflow/plans/calc/phase-01.md': [
      '# P01 - Calc',
      '',
      '## S01 - One',
      '',
      '- **Acceptance tests:** `tests/acceptance/p01.test.mjs`, `README.md`',
      '',
    ].join('\n'),
  });
  try {
    const failRes = repo.run(TRACKED_DOCS, ['check']);
    assert.equal(failRes.status, 1);
    assert.equal(
      failRes.stdout,
      [
        '.workflow/plans/calc/phase-01.md:5: Acceptance tests name human-facing doc README.md',
        '.workflow/plans/calc/plan.md:6: Oracle names human-facing doc docs/guide.md',
        '',
      ].join('\n'),
    );

    repo.write(
      '.workflow/plans/calc/plan.md',
      [
        '# Plan - calc',
        '',
        '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
        '- Lane: standard',
        '- Next: P01 S01',
        '- Oracle: `tests/acceptance`, `.github/skills/x/references/README.md`',
        '',
      ].join('\n'),
    );
    repo.write(
      '.workflow/plans/calc/phase-01.md',
      [
        '# P01 - Calc',
        '',
        '## S01 - One',
        '',
        '- **Acceptance tests:** `tests/acceptance/p01.test.mjs`',
        '',
      ].join('\n'),
    );
    repo.commit('fix plan and phase paths');

    const passRes = repo.run(TRACKED_DOCS, ['check']);
    assert.equal(passRes.status, 0, passRes.stderr);
    assert.equal(passRes.stdout, '');
  } finally {
    repo.cleanup();
  }
});

test('[R139-07] tracked-docs.mjs exits 2 with usage on stderr for invalid arguments and changes no file', () => {
  const repo = setupRepo(['calc'], {
    'README.md': '# Demo\n',
  });
  try {
    for (const args of [[], ['find'], ['tag', 'README.md']]) {
      const res = repo.run(TRACKED_DOCS, args);
      assert.equal(res.status, 2);
      assert.equal(res.stderr, 'usage: node tracked-docs.mjs <find <slug>...|check|tag <path> <slug>>\n');
      assert.equal(gitStatus(repo), '');
      assert.equal(readRepo(repo, 'README.md'), '# Demo\n');
    }
  } finally {
    repo.cleanup();
  }
});
