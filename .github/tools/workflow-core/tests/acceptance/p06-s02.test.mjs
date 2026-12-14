import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/card-check.mjs';
const USAGE = 'usage: node card-check.mjs <slug> <SNN> [--revert]';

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

// Committed fixture: S05 owns src/a.js, S03 owns src/b.js, no other card running unless rows say so.
function setup(rows = ['| S03 | b | ready |', '| S05 | a | ready |']) {
  const repo = tempRepo();
  repo.write('.workflow/language.md', '# Language\n\n- **Session**: a unit of work\n');
  repo.write('.workflow/plans/calc/plan.md', planText(rows));
  repo.write('.workflow/plans/calc/phase-02.md', `# P02 - phase\n\n${card('S03', 'b', 'edit `src/b.js`')}\n${card('S05', 'a', 'edit `src/a.js`')}`);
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

test('[R98-03] a modified path outside Files is reported and nothing is changed', () => {
  const repo = setup();
  try {
    repo.write('src/a.js', 'a2\n');
    repo.write('src/registry.js', 'r2\n');
    const status = git(repo, 'status', '--porcelain');
    const res = repo.run(SCRIPT, ['calc', 'S05']);
    assert.equal(res.status, 1, res.stderr);
    assert.equal(res.stdout, 'outside Files: src/registry.js\n');
    assert.equal(content(repo, 'src/a.js'), 'a2\n');
    assert.equal(content(repo, 'src/registry.js'), 'r2\n');
    assert.equal(git(repo, 'status', '--porcelain'), status);
  } finally {
    repo.cleanup();
  }
});

test('[R98-04] a modified Oracle path is reported as Oracle changed', () => {
  const repo = setup();
  try {
    repo.write('src/a.js', 'a2\n');
    repo.write('tests/acceptance/x.test.mjs', 'x2\n');
    const res = repo.run(SCRIPT, ['calc', 'S05']);
    assert.equal(res.status, 1, res.stderr);
    assert.ok(res.stdout.split('\n').includes('Oracle changed: tests/acceptance/x.test.mjs'), res.stdout);
    assert.ok(!res.stdout.includes('outside Files: tests/acceptance/x.test.mjs'), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R98-05] changes only inside Files and the plan directory pass with empty output', () => {
  const repo = setup();
  try {
    repo.write('src/a.js', 'a2\n');
    repo.write('.workflow/plans/calc/plan.md', `${content(repo, '.workflow/plans/calc/plan.md')}\nnote\n`);
    const res = repo.run(SCRIPT, ['calc', 'S05']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, '');
  } finally {
    repo.cleanup();
  }
});

test('[R98-06] wrong arguments exit 2 with usage; an unknown Card exits 2 naming it', () => {
  const repo = setup();
  try {
    const bad = repo.run(SCRIPT, ['calc']);
    assert.equal(bad.status, 2, bad.stderr);
    assert.equal(bad.stderr.trim(), USAGE);
    const missing = repo.run(SCRIPT, ['calc', 'S09']);
    assert.equal(missing.status, 2, missing.stderr);
    assert.equal(missing.stderr.trim(), 'No Card S09 in .workflow/plans/calc/.');
  } finally {
    repo.cleanup();
  }
});

test('[R99-01] --revert restores every changed path except the plan directory and lists them sorted', () => {
  const repo = setup();
  try {
    repo.write('src/a.js', 'a2\n');
    git(repo, 'add', 'src/a.js');
    repo.write('src/new.js', 'n\n');
    repo.write('src/registry.js', 'r2\n');
    repo.write('tests/acceptance/x.test.mjs', 'x2\n');
    const plan = `${content(repo, '.workflow/plans/calc/plan.md')}\nnote\n`;
    repo.write('.workflow/plans/calc/plan.md', plan);
    const res = repo.run(SCRIPT, ['calc', 'S05', '--revert']);
    assert.equal(res.status, 0, res.stderr);
    for (const rel of ['src/a.js', 'src/registry.js', 'tests/acceptance/x.test.mjs']) {
      assert.equal(content(repo, rel), headContent(repo, rel), rel);
    }
    assert.equal(existsSync(join(repo.dir, 'src/new.js')), false);
    assert.equal(content(repo, '.workflow/plans/calc/plan.md'), plan);
    assert.equal(
      res.stdout,
      'reverted: src/a.js\nreverted: src/new.js\nreverted: src/registry.js\nreverted: tests/acceptance/x.test.mjs\n',
    );
  } finally {
    repo.cleanup();
  }
});

test('[R99-02] --revert leaves the Files of another in-progress Card alone', () => {
  const repo = setup(['| S03 | b | in progress |', '| S05 | a | ready |']);
  try {
    repo.write('src/b.js', 'b2\n');
    repo.write('src/a.js', 'a2\n');
    const res = repo.run(SCRIPT, ['calc', 'S05', '--revert']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(content(repo, 'src/a.js'), headContent(repo, 'src/a.js'));
    assert.equal(content(repo, 'src/b.js'), 'b2\n');
    assert.equal(res.stdout, 'reverted: src/a.js\n');
  } finally {
    repo.cleanup();
  }
});

test('[R99-03] after --revert the working tree lists only plan directory paths', () => {
  const repo = setup();
  try {
    repo.write('src/a.js', 'a2\n');
    repo.write('src/new.js', 'n\n');
    repo.write('src/registry.js', 'r2\n');
    repo.write('.workflow/plans/calc/plan.md', `${content(repo, '.workflow/plans/calc/plan.md')}\nnote\n`);
    const res = repo.run(SCRIPT, ['calc', 'S05', '--revert']);
    assert.equal(res.status, 0, res.stderr);
    const status = git(repo, 'status', '--porcelain', '--untracked-files=all').split('\n').filter(Boolean);
    assert.ok(status.length > 0);
    for (const line of status) assert.ok(line.slice(3).startsWith('.workflow/plans/calc/'), line);
  } finally {
    repo.cleanup();
  }
});

test('[R99-04] an untracked test under the Oracle is reported when no tests are locked', () => {
  const repo = setup();
  try {
    repo.write('tests/acceptance/y.test.mjs', 'y\n');
    const res = repo.run(SCRIPT, ['calc', 'S05']);
    assert.equal(res.status, 1, res.stderr);
    assert.ok(res.stdout.split('\n').includes('Oracle changed: tests/acceptance/y.test.mjs'), res.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R98-11] a modified Files path holding a backtick is read from its double-backtick span', () => {
  const repo = tempRepo();
  try {
    const path = 'tests/unit/a`b.test.mjs';
    repo.write('.workflow/language.md', '# Language\n\n- **Session**: a unit of work\n');
    repo.write('.workflow/plans/calc/plan.md', planText(['| S01 | a | ready |']));
    repo.write('.workflow/plans/calc/phase-02.md', `# P02 - phase\n\n${card('S01', 'a', 'edit `` tests/unit/a`b.test.mjs ``')}`);
    repo.write(path, 'u1\n');
    repo.write('tests/acceptance/x.test.mjs', 'x1\n');
    repo.commit('docs(calc): plan');
    repo.write(path, 'u2\n');
    const res = repo.run(SCRIPT, ['calc', 'S01']);
    assert.equal(res.stdout, '');
    assert.equal(res.status, 0, res.stderr);
    assert.equal(content(repo, path), 'u2\n');
  } finally {
    repo.cleanup();
  }
});
