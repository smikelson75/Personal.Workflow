import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tempRepo } from '../../support/harness.mjs';

const AUDIT = '.github/skills/pull-work/scripts/landing-audit.mjs';
const SMALL = 'small';

const specText = (slug) => `# Behavior Spec - ${slug}

## Requirements

### R1 - a
- Rules:
  - v1
`;

// testsLocked: a hash string, or SMALL for a small-lane plan.
const planText = (slug, phases, testsLocked) => `# Plan - ${slug}

- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)
- Lane: ${testsLocked === SMALL ? 'small' : 'standard'}
- Next: plan P${String(Number(phases[phases.length - 1][0].slice(1)) + 1).padStart(2, '0')}
${testsLocked === SMALL ? '- Tests locked: none (small lane)\n' : `- Tests locked: \`${testsLocked}\`\n`}
## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
${phases.map(([num, status]) => `| ${num} | phase ${num} | ${status} | R1 | [phase-${num.slice(1)}](phase-${num.slice(1)}.md) |`).join('\n')}
`;

const card = (id, title, lines = []) => `## ${id} - ${title}

- **Kind:** build
${lines.map((line) => `${line}\n`).join('')}`;

const phaseText = (num, cards) => `# ${num} - phase\n\n- **Covers:** R1\n\n${cards.join('\n')}`;

const CLEAN = (pnn) => `Audit-Review: ${pnn} sweep contract=0 trust=0 sibling=0 fix=0 dropped=0`;

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout;
}

function setup({ products, commits, branch }) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', '# Language\n\n- `Working Branch` - plain Git branch cut off `main`.\n');
  for (const [slug, p] of Object.entries(products)) {
    repo.write(`.workflow/specs/${slug}-spec.md`, specText(slug));
    repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, p.main, p.testsLocked));
  }
  repo.commit('docs: plans');
  git(repo, 'checkout', '-q', '-b', branch);
  for (const [slug, p] of Object.entries(products)) {
    repo.write(`.workflow/plans/${slug}/plan.md`, planText(slug, p.branch, p.testsLocked));
    for (const [nn, text] of Object.entries(p.phaseFiles ?? {})) {
      repo.write(`.workflow/plans/${slug}/phase-${nn}.md`, text);
    }
  }
  repo.commit('docs: plan');
  for (const message of commits) repo.commit(message);
  return repo;
}

const out = (res) => res.stdout.split(/\r?\n/).filter((line) => line !== '');

const smallCalc = (cards) => ({
  calc: {
    main: [['P01', 'planned']],
    branch: [['P01', 'completed']],
    testsLocked: SMALL,
    phaseFiles: { '01': phaseText('P01', cards) },
  },
});

test('[R149-14] a small-lane Product with no Oracle edit prints "unchanged, no lock (small lane)"', () => {
  const repo = setup({
    branch: 'workflow/calc-p01',
    products: smallCalc([card('S01', 'Totals')]),
    commits: [`docs(calc): complete P01\n\n${CLEAN('P01')}`],
  });
  try {
    const res = repo.run(AUDIT);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(out(res), [
      'Landing Audit:',
      'Review: P01: clean (3 lenses, 0 findings)',
      'Fixes: none',
      'Oracle: unchanged, no lock (small lane)',
    ]);
    for (const line of out(res)) {
      assert.ok(!line.includes('since none'), line);
      assert.ok(!line.includes('since main'), line);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R149-15] in a multi-Product list a small-lane Product reads "<slug> no lock (small lane)"', () => {
  const repo = setup({
    branch: 'workflow/calc-p04',
    products: {
      calc: {
        main: [['P04', 'planned']],
        branch: [['P04', 'completed']],
        testsLocked: 'abc1234def',
        phaseFiles: { '04': phaseText('P04', [card('S01', 'Totals')]) },
      },
      ledger: {
        main: [['P02', 'planned']],
        branch: [['P02', 'completed']],
        testsLocked: SMALL,
        phaseFiles: { '02': phaseText('P02', [card('S01', 'Post')]) },
      },
    },
    commits: [`docs(calc): complete P04\n\n${CLEAN('P04')}`, `docs(ledger): complete P02\n\n${CLEAN('P02')}`],
  });
  try {
    const res = repo.run(AUDIT);
    assert.equal(res.status, 0, res.stderr);
    const lines = out(res);
    assert.equal(lines[lines.length - 1], 'Oracle: unchanged since calc abc1234, ledger no lock (small lane)');
  } finally {
    repo.cleanup();
  }
});

test('[R149-16] a small-lane Product with an Oracle edit Card keeps the edit form and no "no lock"', () => {
  const repo = setup({
    branch: 'workflow/calc-p01',
    products: smallCalc([
      card('S01', 'Totals'),
      card('S02', 'Repair fixtures for S01', ['- **Verdict:** approve']),
    ]),
    commits: [`docs(calc): complete P01\n\n${CLEAN('P01')}`],
  });
  try {
    const res = repo.run(AUDIT);
    assert.equal(res.status, 0, res.stderr);
    const lines = out(res);
    assert.deepEqual(lines.slice(-2), [
      'Oracle: 1 autonomous edits, test-reviewer approve 1/1',
      '- S02: fixture repair - approve',
    ]);
    for (const line of lines) assert.ok(!line.includes('no lock'), line);
  } finally {
    repo.cleanup();
  }
});
