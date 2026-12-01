import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/card-check.mjs';

const card = (id, name, files) => `## ${id} - ${name}

- **Kind:** build
- **Files:** ${files}
- **Acceptance tests:** \`tests/acceptance/x.test.mjs\`
`;

const planText = (rows) => `# Plan - calc

## Current state

- Oracle: \`tests/acceptance\`
- Tests locked: none (small lane)
- Next: running S05

## Slices

| ID | Slice | Status |
| --- | --- | --- |
${rows.join('\n')}
`;

// Committed fixture: S05 creates src/c.js; S03 owns src/b.js and runs only when the rows say so.
function setup(rows = ['| S03 | b | ready |', '| S05 | c | ready |']) {
  const repo = tempRepo();
  repo.write('.workflow/language.md', '# Language\n\n- **Session**: a unit of work\n');
  repo.write('.workflow/plans/calc/plan.md', planText(rows));
  repo.write('.workflow/plans/calc/phase-02.md', `# P02 - phase\n\n${card('S03', 'b', 'edit `src/b.js`')}\n${card('S05', 'c', 'create `src/c.js`')}`);
  repo.write('src/a.js', 'a1\n');
  repo.write('src/b.js', 'b1\n');
  repo.write('src/registry.js', 'r1\n');
  repo.write('tests/acceptance/x.test.mjs', 'x1\n');
  repo.commit('docs(calc): plan');
  return repo;
}

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
};
const content = (repo, rel) => readFileSync(join(repo.dir, rel), 'utf8');
const headContent = (repo, rel) => git(repo, 'show', `HEAD:${rel}`);
const statusLines = (repo) =>
  git(repo, 'status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean);

test('[R98-09] a staged rename from outside Files onto a Files path reports the original path', () => {
  const repo = setup();
  try {
    git(repo, 'mv', 'src/registry.js', 'src/c.js');
    const res = repo.run(SCRIPT, ['calc', 'S05']);
    assert.equal(res.status, 1, res.stderr);
    assert.equal(res.stdout, 'outside Files: src/registry.js\n');
  } finally {
    repo.cleanup();
  }
});

test('[R98-10] a staged rename of an Oracle file onto a Files path reports the Oracle change', () => {
  const repo = setup();
  try {
    git(repo, 'mv', 'tests/acceptance/x.test.mjs', 'src/c.js');
    const res = repo.run(SCRIPT, ['calc', 'S05']);
    assert.equal(res.status, 1, res.stderr);
    const out = res.stdout.split('\n');
    assert.ok(out.includes('Oracle changed: tests/acceptance/x.test.mjs'), res.stdout);
    assert.ok(!out.includes('outside Files: tests/acceptance/x.test.mjs'), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R99-10] --revert restores a rename source whose new path is in the plan folder', () => {
  const repo = setup();
  try {
    git(repo, 'mv', 'src/registry.js', '.workflow/plans/calc/registry.md');
    const res = repo.run(SCRIPT, ['calc', 'S05', '--revert']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(content(repo, 'src/registry.js'), headContent(repo, 'src/registry.js'));
    assert.equal(existsSync(join(repo.dir, '.workflow/plans/calc/registry.md')), true);
    assert.equal(res.stdout, 'reverted: src/registry.js\n');
    for (const line of statusLines(repo)) assert.ok(line.slice(3).startsWith('.workflow/plans/calc/'), line);
  } finally {
    repo.cleanup();
  }
});

test('[R99-11] --revert moves another in-progress Card\'s renamed file back with its content', () => {
  const repo = setup(['| S03 | b | in progress |', '| S05 | c | ready |']);
  try {
    repo.write('src/b.js', 'b2\n');
    git(repo, 'mv', 'src/b.js', 'src/c.js');
    const res = repo.run(SCRIPT, ['calc', 'S05', '--revert']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(existsSync(join(repo.dir, 'src/c.js')), false);
    assert.equal(content(repo, 'src/b.js'), 'b2\n');
    assert.equal(res.stdout, 'reverted: src/c.js\n');
    assert.deepEqual(
      statusLines(repo).map((line) => line.slice(3)),
      ['src/b.js'],
    );
  } finally {
    repo.cleanup();
  }
});
