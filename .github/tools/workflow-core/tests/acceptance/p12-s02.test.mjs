import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tempRepo } from '../../support/harness.mjs';

const ROUTE = '.github/skills/pull-work/scripts/route.mjs';

const specText = (slug, version = 'v1') => `# Behavior Spec - ${slug}

## Requirements

### R1 - a
- Rules:
  - ${version}
`;

const planText = (slug, next, reconciled, phaseRows) => `# Plan - ${slug}

## Current state

- harness: something
- suite baseline: something
- in place: something
- Reconciled: \`${reconciled}\`
- gap to spec: none
- Next: ${next}

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
${phaseRows.join('\n')}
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
    const { next, phaseRows, phases = {} } = plan;
    repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, next, specCommit, phaseRows));
    for (const [file, cards] of Object.entries(phases)) {
      const phaseNum = Number(/^phase-(\d+)\.md$/.exec(file)?.[1] ?? 1);
      repo.write(`.workflow/plans/${slug}/${file}`, phaseText(phaseNum, cards));
    }
  }
  repo.commit('docs: plans');
  return { repo, specCommit };
}

test('[R93-13] route.mjs pull-work returns mode landing on clean green Working Branch with Next: done', () => {
  const { repo, specCommit } = setup({
    specs: { calc: 'v1' },
    plans: {
      calc: {
        next: 'plan P02',
        phaseRows: ['| P01 | setup | completed | R1 | [phase-01](phase-01.md) |'],
      },
    },
  });
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText('calc', 'done', specCommit, [
        '| P01 | setup | completed | R1 | [phase-01](phase-01.md) |',
        '| P02 | build | completed | R1 | [phase-02](phase-02.md) |',
      ]),
    );
    repo.commit('docs(calc): complete P02');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(lineList(res.stdout), [
      '{"command":"pull-work","slug":"calc","bug":null,"mode":"landing","next":"done"}',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R93-14] route.mjs pull-work returns mode landing on clean green Working Branch with Next: plan P03', () => {
  const { repo, specCommit } = setup({
    specs: { calc: 'v1' },
    plans: {
      calc: {
        next: 'plan P02',
        phaseRows: ['| P01 | setup | completed | R1 | [phase-01](phase-01.md) |'],
      },
    },
  });
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText('calc', 'plan P03', specCommit, [
        '| P01 | setup | completed | R1 | [phase-01](phase-01.md) |',
        '| P02 | build | completed | R1 | [phase-02](phase-02.md) |',
      ]),
    );
    repo.commit('docs(calc): complete P02');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    const out = JSON.parse(res.stdout);
    assert.equal(out.mode, 'landing');
    assert.ok(!res.stdout.includes('Planning is due'), `unexpected Planning is due in stdout: ${res.stdout}`);
  } finally {
    repo.cleanup();
  }
});

test('[R93-15] route.mjs pull-work redirects to planning when Working Branch has no unlanded commits', () => {
  const { repo } = setup({
    specs: { calc: 'v1' },
    plans: {
      calc: {
        next: 'plan P03',
        phaseRows: [
          '| P01 | setup | completed | R1 | [phase-01](phase-01.md) |',
          '| P02 | build | completed | R1 | [phase-02](phase-02.md) |',
        ],
      },
    },
  });
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');

    const res = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.equal(lineList(res.stdout)[0], 'Planning is due for calc: Next: plan P03.');
  } finally {
    repo.cleanup();
  }
});

test('[R93-16] route.mjs pull-work does not enter landing when a sibling Product on the Working Branch is mid-Phase', () => {
  const { repo, specCommit } = setup({
    specs: { calc: 'v1', tax: 'v1' },
    plans: {
      calc: {
        next: 'plan P02',
        phaseRows: ['| P01 | setup | completed | R1 | [phase-01](phase-01.md) |'],
      },
      tax: {
        next: 'plan P11',
        phaseRows: ['| P10 | setup | completed | R1 | [phase-10](phase-10.md) |'],
        phases: { 'phase-11.md': [['S02', 'build']] },
      },
    },
  });
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText('calc', 'plan P03', specCommit, [
        '| P01 | setup | completed | R1 | [phase-01](phase-01.md) |',
        '| P02 | build | completed | R1 | [phase-02](phase-02.md) |',
      ]),
    );
    repo.write(
      '.workflow/plans/tax/plan.md',
      planText('tax', 'P11 S02', specCommit, [
        '| P10 | setup | completed | R1 | [phase-10](phase-10.md) |',
        '| P11 | build | in progress | R1 | [phase-11](phase-11.md) |',
      ]),
    );
    repo.commit('docs: calc green, tax mid-phase');

    const resPlan = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(resPlan.status, 3, resPlan.stderr);
    assert.equal(lineList(resPlan.stdout)[0], 'Planning is due for calc: Next: plan P03.');

    repo.write(
      '.workflow/plans/calc/plan.md',
      planText('calc', 'done', specCommit, [
        '| P01 | setup | completed | R1 | [phase-01](phase-01.md) |',
        '| P02 | build | completed | R1 | [phase-02](phase-02.md) |',
      ]),
    );
    repo.commit('docs(calc): set Next: done');

    const resDone = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(resDone.status, 3, resDone.stderr);
    assert.equal(lineList(resDone.stdout)[0], 'The calc Plan is complete (Next: done).');
  } finally {
    repo.cleanup();
  }
});
