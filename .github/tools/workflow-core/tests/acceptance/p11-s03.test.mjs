import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const ROUTE = '.github/skills/pull-work/scripts/route.mjs';

const specText = (slug, version = 'v1') => `# Behavior Spec - ${slug}

## Requirements

### R1 - a
- Rules:
  - ${version}
`;

const planText = (slug, next, reconciled) => `# Plan - ${slug}

## Current state

- harness: something
- suite baseline: something
- in place: something
${reconciled ? `- Reconciled: \`${reconciled}\`\n` : ''}- gap to spec: none
- Next: ${next}
`;

const phaseText = (n, cards) =>
  `# P${String(n).padStart(2, '0')} - phase

${cards
  .map(
    ([id, kind = 'build']) =>
      `## ${id} - card\n\n- **Kind:** ${kind}\n- **Files:** \`src/${id.toLowerCase()}.mjs\`\n- **Acceptance tests:** \`tests/p${String(n).padStart(2, '0')}-${id.toLowerCase()}.test.mjs\`\n`,
  )
  .join('\n')}`;

const lineList = (text) => text.split(/\r?\n/).filter((l) => l !== '');

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function setup({ specs = {}, plans = {} } = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', '# Language\n\n- `Working Branch` - plain Git branch cut off `main`.\n');
  for (const [slug, version] of Object.entries(specs)) {
    repo.write(`.workflow/specs/${slug}-spec.md`, specText(slug, version));
  }
  const specCommit = repo.commit('docs: specs');
  for (const [slug, plan] of Object.entries(plans)) {
    const { next, phases = {} } = plan;
    repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, next, specCommit));
    for (const [file, cards] of Object.entries(phases)) {
      const phaseNum = Number(/^phase-(\d+)\.md$/.exec(file)?.[1] ?? 1);
      repo.write(`.workflow/plans/${slug}/${file}`, phaseText(phaseNum, cards));
    }
  }
  repo.commit('docs: plans');
  return { repo, specCommit };
}

test('[R133-03] pull-work resumes the single matching Working Branch from clean main', () => {
  const { repo, specCommit } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'plan P02', phases: { 'phase-02.md': [['S03', 'build']] } } },
  });
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('.workflow/plans/calc/plan.md', planText('calc', 'P02 S03', specCommit));
    repo.commit('docs(calc): start P02');
    git(repo, 'switch', 'main');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.mode, 'dispatch');
    assert.equal(out.next, 'P02 S03');
    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/calc-p02');
    assert.ok(
      lineList(res.stderr).includes('Switched to Working Branch workflow/calc-p02.'),
      `expected switch note on stderr, got: ${res.stderr}`,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R133-04] dirty main stops pull-work and work-planner from switching to a matching Working Branch', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } } },
  });
  try {
    git(repo, 'branch', 'workflow/calc-p02');
    repo.write('notes.txt', 'uncommitted\n');

    for (const command of ['pull-work', 'work-planner']) {
      const res = repo.run(ROUTE, [command, 'calc']);
      assert.equal(res.status, 3, res.stderr);
      assert.deepEqual(lineList(res.stdout), [
        `Uncommitted changes stop /${command} from switching to workflow/calc-p02:`,
        '- ./: notes.txt',
        `Commit finished work with /conventional-commit, or set experiments aside with git stash, then rerun /${command}.`,
      ]);
      assert.equal(git(repo, 'branch', '--show-current'), 'main');
      assert.equal(git(repo, 'stash', 'list'), '');
      assert.equal(readFileSync(join(repo.dir, 'notes.txt'), 'utf8'), 'uncommitted\n');
    }
  } finally {
    repo.cleanup();
  }
});

test('[R133-05] multiple matching Working Branches for a slug stop pull-work on main', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } } },
  });
  try {
    git(repo, 'branch', 'workflow/calc-p01');
    git(repo, 'branch', 'workflow/calc-p02');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.deepEqual(lineList(res.stdout), [
      'Ambiguous Working Branches for calc: workflow/calc-p01, workflow/calc-p02',
      'Switch to the intended Working Branch or delete stale branches, then rerun /pull-work calc.',
    ]);
    assert.equal(git(repo, 'branch', '--show-current'), 'main');
  } finally {
    repo.cleanup();
  }
});

test('[R133-06] multiple Working Branches with no slug stop pull-work on main', () => {
  const { repo } = setup({
    specs: { calc: 'v1', tax: 'v1' },
    plans: {
      calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } },
      tax: { next: 'P01 S01', phases: { 'phase-01.md': [['S01', 'build']] } },
    },
  });
  try {
    git(repo, 'branch', 'workflow/calc-p02');
    git(repo, 'branch', 'workflow/tax-p01');

    const res = repo.run(ROUTE, ['pull-work']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(
      lineList(res.stdout)[0],
      'Ambiguous Working Branches: workflow/calc-p02, workflow/tax-p01',
    );
    assert.equal(git(repo, 'branch', '--show-current'), 'main');
  } finally {
    repo.cleanup();
  }
});

test('[R133-07] pull-work matches a Working Branch whose commits modify the slug plan.md', () => {
  const { repo, specCommit } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'plan P03', phases: { 'phase-03.md': [['S01', 'build']] } } },
  });
  try {
    git(repo, 'switch', '-c', 'workflow/shared-p03');
    repo.write('.workflow/plans/calc/plan.md', planText('calc', 'P03 S01', specCommit));
    repo.commit('docs(calc): start P03');
    git(repo, 'switch', 'main');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/shared-p03');
  } finally {
    repo.cleanup();
  }
});

test('[R133-08] executable Next on main with no Working Branch stops pull-work', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'P02 S03', phases: { 'phase-02.md': [['S03', 'build']] } } },
  });
  try {
    const beforeHead = git(repo, 'rev-parse', 'HEAD');
    const beforeStatus = git(repo, 'status', '--porcelain');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.deepEqual(lineList(res.stdout), [
      'Active Phase work stops /pull-work on main: calc has Next: P02 S03.',
      'Cut a Working Branch with git switch -c workflow/calc-p02 off main, then rerun /pull-work calc.',
    ]);
    assert.equal(git(repo, 'rev-parse', 'HEAD'), beforeHead);
    assert.equal(git(repo, 'status', '--porcelain'), beforeStatus);
  } finally {
    repo.cleanup();
  }
});

test('[R133-09] done Plan on main with no Working Branch reports complete and creates no branch', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'done' } },
  });
  try {
    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.deepEqual(lineList(res.stdout), ['The calc Plan is complete (Next: done).']);
    assert.equal(git(repo, 'for-each-ref', 'refs/heads/workflow/'), '');
  } finally {
    repo.cleanup();
  }
});

test('[R133-10] work-planner resumes the single matching Working Branch from clean main', () => {
  const { repo, specCommit } = setup({
    specs: { calc: 'v1' },
    plans: { calc: { next: 'plan P02', phases: { 'phase-02.md': [['S01', 'build']] } } },
  });
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('.workflow/plans/calc/plan.md', planText('calc', 'phase review P02', specCommit));
    repo.commit('docs(calc): phase review P02');
    git(repo, 'switch', 'main');

    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(JSON.parse(res.stdout).mode, 'phase-review');
    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/calc-p02');
  } finally {
    repo.cleanup();
  }
});

test('[R133-11] work-planner stays on the current Working Branch when another branch exists', () => {
  const { repo } = setup({
    specs: { calc: 'v1', tax: 'v1' },
    plans: {
      calc: { next: 'plan P02', phases: { 'phase-02.md': [['S01', 'build']] } },
      tax: { next: 'P01 S01', phases: { 'phase-01.md': [['S01', 'build']] } },
    },
  });
  try {
    git(repo, 'branch', 'workflow/calc-p02');
    git(repo, 'switch', '-c', 'workflow/tax-p01');

    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(git(repo, 'branch', '--show-current'), 'workflow/tax-p01');
    assert.ok(!res.stderr.includes('Switched'), `unexpected Switched line on stderr: ${res.stderr}`);
  } finally {
    repo.cleanup();
  }
});
