import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const LAND = '.github/skills/pull-work/scripts/land.mjs';
const RECONCILE = '.github/skills/pull-work/scripts/reconcile-check.mjs';

const specText = (slug, version) => `# Behavior Spec - ${slug}

## Requirements

### R1 - a
- Rules:
  - ${version}
`;

const planText = ({
  slug,
  lane = 'standard',
  reconciled,
  testsLocked,
  next,
  phaseBase = null,
  phases,
  carryForward = null,
}) => {
  const lines = [
    `# Plan - ${slug}`,
    '',
    '## Phases',
    '',
    '| Phase | Name | Status | Covers |',
    '| --- | --- | --- | --- |',
    ...phases.map(([id, name, status, covers]) => `| ${id} | ${name} | ${status} | ${covers} |`),
    '',
    '## Current state',
    '',
    `- Lane: ${lane}`,
    `- Reconciled: \`${reconciled}\``,
    `- Tests locked: ${testsLocked}`,
    `- Next: ${next}`,
  ];
  if (phaseBase !== null) {
    lines.push(`- Phase base: \`${phaseBase}\``);
  }
  if (carryForward !== null) {
    lines.push('', '## Carry-forward', '', ...carryForward);
  }
  lines.push('');
  return lines.join('\n');
};

const lineList = (text) => text.split(/\r?\n/).filter((l) => l !== '');

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  }
  return res.stdout.trim();
};

const gitRaw = (repo, ...args) =>
  spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });

const short7 = (repo, ref = 'HEAD') => git(repo, 'rev-parse', '--short=7', ref);

const readPlan = (repo, slug) =>
  readFileSync(join(repo.dir, `.workflow/plans/${slug}/plan.md`), 'utf8');

function initRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', '# Language\n\n- **Session**: a unit of work\n');
  repo.commit('chore: init');
  return repo;
}

function setupR13506() {
  const repo = initRepo();
  repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
  repo.commit('docs(calc): spec');
  const spec7 = short7(repo);
  repo.write('tests/p01.test.mjs', 'test\n');
  repo.commit('test(calc): lock p01');
  const lock7 = short7(repo);
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      reconciled: spec7,
      testsLocked: `\`${lock7}\``,
      next: 'plan P02',
      phases: [
        ['P01', 'first', 'completed', 'R1'],
        ['P02', 'second', 'planned', 'R1'],
      ],
    }),
  );
  repo.commit('docs(calc): plan');

  git(repo, 'switch', '-c', 'workflow/calc-p02');
  repo.write('src/calc.mjs', 'export const calc = () => 1;\n');
  repo.write(
    '.workflow/plans/calc/plan.md',
    planText({
      slug: 'calc',
      reconciled: spec7,
      testsLocked: `\`${lock7}\``,
      next: 'done',
      phases: [
        ['P01', 'first', 'completed', 'R1'],
        ['P02', 'second', 'completed', 'R1'],
      ],
    }),
  );
  repo.commit('feat(calc): complete P02');
  return { repo, spec7, lock7 };
}

test('[R135-06] land squash-merges green Working Branch, syncs Tests locked to M7, and deletes branch', () => {
  const { repo } = setupR13506();
  try {
    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'main');
    assert.equal(git(repo, 'branch', '--list', 'workflow/calc-p02'), '');
    assert.equal(git(repo, 'log', '-1', '--format=%s', 'main~1'), 'feat(calc): land P02');
    assert.equal(
      git(repo, 'log', '-1', '--format=%s', 'main'),
      'docs(calc): sync plan refs after landing',
    );
    const m7 = short7(repo, 'main~1');
    const r7 = short7(repo, 'main');
    assert.match(readPlan(repo, 'calc'), new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));
    assert.deepEqual(lineList(res.stdout), [
      `Landed: ${m7} feat(calc): land P02`,
      `Ref sync: ${r7} docs(calc): sync plan refs after landing`,
      'Deleted branch: workflow/calc-p02',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R135-07] land skips ref-sync commit on small-lane branch with none (small lane)', () => {
  const repo = initRepo();
  try {
    repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
    repo.commit('docs(calc): spec');
    const spec7 = short7(repo);
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText({
        slug: 'calc',
        lane: 'small',
        reconciled: spec7,
        testsLocked: 'none (small lane)',
        next: 'P01 S01',
        phases: [['P01', 'first', 'in progress', 'R1']],
      }),
    );
    repo.commit('docs(calc): plan');

    git(repo, 'switch', '-c', 'workflow/calc-p01');
    repo.write('src/calc.mjs', 'export const calc = () => 1;\n');
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText({
        slug: 'calc',
        lane: 'small',
        reconciled: spec7,
        testsLocked: 'none (small lane)',
        next: 'done',
        phases: [['P01', 'first', 'completed', 'R1']],
      }),
    );
    repo.commit('feat(calc): complete P01');

    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'main');
    assert.equal(git(repo, 'log', '-1', '--format=%s', 'main'), 'feat(calc): land P01');
    const m7 = short7(repo, 'main');
    assert.match(readPlan(repo, 'calc'), /^- Tests locked: none \(small lane\)$/m);
    assert.equal(git(repo, 'branch', '--list', 'workflow/calc-p01'), '');
    assert.deepEqual(lineList(res.stdout), [
      `Landed: ${m7} feat(calc): land P01`,
      'Ref sync: none',
      'Deleted branch: workflow/calc-p01',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R135-08] land updates both Plans to M7 in one multi-Product ref-sync commit', () => {
  const repo = initRepo();
  try {
    repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
    repo.write('.workflow/specs/tax-spec.md', specText('tax', 'v1'));
    repo.commit('docs: specs');
    const spec7 = short7(repo);
    repo.write('tests/locked.test.mjs', 'test\n');
    repo.commit('test: lock');
    const lock7 = short7(repo);
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText({
        slug: 'calc',
        reconciled: spec7,
        testsLocked: `\`${lock7}\``,
        next: 'plan P02',
        phases: [
          ['P01', 'first', 'completed', 'R1'],
          ['P02', 'second', 'planned', 'R1'],
        ],
      }),
    );
    repo.write(
      '.workflow/plans/tax/plan.md',
      planText({
        slug: 'tax',
        reconciled: spec7,
        testsLocked: `\`${lock7}\``,
        next: 'plan P11',
        phases: [
          ['P10', 'tenth', 'completed', 'R1'],
          ['P11', 'eleventh', 'planned', 'R1'],
        ],
      }),
    );
    repo.commit('docs: plans');

    git(repo, 'switch', '-c', 'workflow/shared-p11');
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText({
        slug: 'calc',
        reconciled: spec7,
        testsLocked: `\`${lock7}\``,
        next: 'done',
        phases: [
          ['P01', 'first', 'completed', 'R1'],
          ['P02', 'second', 'completed', 'R1'],
        ],
      }),
    );
    repo.write(
      '.workflow/plans/tax/plan.md',
      planText({
        slug: 'tax',
        reconciled: spec7,
        testsLocked: `\`${lock7}\``,
        next: 'done',
        phases: [
          ['P10', 'tenth', 'completed', 'R1'],
          ['P11', 'eleventh', 'completed', 'R1'],
        ],
      }),
    );
    repo.commit('feat: complete calc P02 and tax P11');

    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'main');
    assert.equal(
      git(repo, 'log', '-1', '--format=%s', 'main~1'),
      'feat: land calc P02, tax P11',
    );
    assert.equal(
      git(repo, 'log', '-1', '--format=%s', 'main'),
      'docs: sync plan refs after landing',
    );
    const m7 = short7(repo, 'main~1');
    const r7 = short7(repo, 'main');
    assert.match(readPlan(repo, 'calc'), new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));
    assert.match(readPlan(repo, 'tax'), new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));
    assert.equal(git(repo, 'branch', '--list', 'workflow/shared-p11'), '');
    assert.deepEqual(lineList(res.stdout), [
      `Landed: ${m7} feat: land calc P02, tax P11`,
      `Ref sync: ${r7} docs: sync plan refs after landing`,
      'Deleted branch: workflow/shared-p11',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R135-09] land keeps Next: carry-forward and Carry-forward bullet verbatim', () => {
  const repo = initRepo();
  try {
    repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
    repo.commit('docs(calc): spec');
    const spec7 = short7(repo);
    repo.write('tests/p01.test.mjs', 'test\n');
    repo.commit('test(calc): lock');
    const lock7 = short7(repo);
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText({
        slug: 'calc',
        reconciled: spec7,
        testsLocked: `\`${lock7}\``,
        next: 'plan P02',
        phases: [
          ['P01', 'first', 'completed', 'R1'],
          ['P02', 'second', 'planned', 'R1'],
        ],
      }),
    );
    repo.commit('docs(calc): plan');

    git(repo, 'switch', '-c', 'workflow/calc-p02');
    const bullet = '- P02 -> P03: carry closing hold for formatter';
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText({
        slug: 'calc',
        reconciled: spec7,
        testsLocked: `\`${lock7}\``,
        next: 'carry-forward',
        phases: [
          ['P01', 'first', 'completed', 'R1'],
          ['P02', 'second', 'completed', 'R1'],
        ],
        carryForward: [bullet],
      }),
    );
    repo.commit('feat(calc): complete P02 with carry-forward');

    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'main');
    const plan = readPlan(repo, 'calc');
    assert.match(plan, /^- Next: carry-forward$/m);
    assert.ok(plan.includes(bullet), `expected bullet verbatim in plan:\n${plan}`);
    assert.equal(git(repo, 'branch', '--list', 'workflow/calc-p02'), '');
  } finally {
    repo.cleanup();
  }
});

test('[R135-10] land formats multi-phase subject P02-P03 and drops branch-only Phase base line', () => {
  const repo = initRepo();
  try {
    repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
    repo.commit('docs(calc): spec');
    const spec7 = short7(repo);
    repo.write('tests/p01.test.mjs', 'test\n');
    repo.commit('test(calc): lock');
    const lock7 = short7(repo);
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText({
        slug: 'calc',
        reconciled: spec7,
        testsLocked: `\`${lock7}\``,
        next: 'plan P02',
        phases: [
          ['P01', 'first', 'completed', 'R1'],
          ['P02', 'second', 'planned', 'R1'],
          ['P03', 'third', 'planned', 'R1'],
        ],
      }),
    );
    repo.commit('docs(calc): plan');

    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('src/p02.mjs', 'export const p02 = 2;\n');
    repo.commit('feat(calc): p02 work');
    const branchBase7 = short7(repo);
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText({
        slug: 'calc',
        reconciled: spec7,
        testsLocked: `\`${lock7}\``,
        next: 'done',
        phaseBase: branchBase7,
        phases: [
          ['P01', 'first', 'completed', 'R1'],
          ['P02', 'second', 'completed', 'R1'],
          ['P03', 'third', 'completed', 'R1'],
        ],
      }),
    );
    repo.commit('feat(calc): complete P02 and P03');

    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'main');
    assert.equal(git(repo, 'log', '-1', '--format=%s', 'main~1'), 'feat(calc): land P02-P03');
    const m7 = short7(repo, 'main~1');
    const plan = readPlan(repo, 'calc');
    assert.doesNotMatch(plan, /^- Phase base:/m);
    assert.match(plan, new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));
  } finally {
    repo.cleanup();
  }
});

test('[R136-04] land syncs Reconciled to M7 when spec was amended and reconciled on the branch', () => {
  const repo = initRepo();
  try {
    repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
    repo.commit('docs(calc): spec v1');
    const spec7 = short7(repo);
    repo.write('tests/p01.test.mjs', 'test\n');
    repo.commit('test(calc): lock');
    const lock7 = short7(repo);
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText({
        slug: 'calc',
        reconciled: spec7,
        testsLocked: `\`${lock7}\``,
        next: 'plan P02',
        phases: [
          ['P01', 'first', 'completed', 'R1'],
          ['P02', 'second', 'planned', 'R1'],
        ],
      }),
    );
    repo.commit('docs(calc): plan');

    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v2'));
    repo.commit('docs(calc): specify behavior');
    const branchSpec7 = short7(repo);
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText({
        slug: 'calc',
        reconciled: branchSpec7,
        testsLocked: `\`${lock7}\``,
        next: 'done',
        phases: [
          ['P01', 'first', 'completed', 'R1'],
          ['P02', 'second', 'completed', 'R1'],
        ],
      }),
    );
    repo.commit('feat(calc): reconcile and complete P02');

    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'main');
    const m7 = short7(repo, 'main~1');
    const plan = readPlan(repo, 'calc');
    assert.match(plan, new RegExp(`^- Reconciled: \`${m7}\`$`, 'm'));
    assert.match(plan, new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));

    const rec = repo.run(RECONCILE, ['status', 'calc']);
    assert.equal(rec.status, 0, rec.stderr);
    assert.equal(rec.stdout.trim(), 'unchanged');
  } finally {
    repo.cleanup();
  }
});

test('[Q-zero-manual-branch-or-ref-cleanup] after landing, 1 worktree, 0 workflow branches, Tests locked reachable on main, clean tree', () => {
  const { repo } = setupR13506();
  try {
    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 0, res.stderr);

    const worktrees = lineList(git(repo, 'worktree', 'list', '--porcelain')).filter((l) =>
      l.startsWith('worktree '),
    );
    assert.equal(worktrees.length, 1);
    assert.equal(git(repo, 'for-each-ref', 'refs/heads/workflow/'), '');

    const match = /^- Tests locked:\s*`([0-9a-f]{7,40})`/m.exec(readPlan(repo, 'calc'));
    assert.ok(match, 'expected hex Tests locked in main plan');
    assert.equal(gitRaw(repo, 'merge-base', '--is-ancestor', match[1], 'main').status, 0);
    assert.equal(git(repo, 'status', '--porcelain'), '');
  } finally {
    repo.cleanup();
  }
});
