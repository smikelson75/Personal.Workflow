import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tempRepo } from '../../support/harness.mjs';

const LAND = 'core/skills/pull-work/scripts/land.mjs';

const specText = (slug, version = 'v1') => `# Behavior Spec - ${slug}

## Requirements

### R1 - a
- Rules:
  - ${version}
`;

const planText = (slug, next, reconciled, phases, carryForward = '') => `# Plan - ${slug}

- Spec: [${slug}-spec.md](../../specs/${slug}-spec.md)
- Lane: standard
- Next: ${next}
- Reconciled: \`${reconciled}\`

## Phases

| # | Phase | Status | Covers | Detail |
|---|-------|--------|--------|--------|
${phases.map(([num, status]) => `| ${num} | phase ${num} | ${status} | R1 | [phase-${num.slice(1)}](phase-${num.slice(1)}.md) |`).join('\n')}
${carryForward ? `\n## Carry-forward\n\n${carryForward}\n` : ''}`;

const lineList = (text) => text.split(/\r?\n/).filter((l) => l !== '');

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function gitRaw(repo, ...args) {
  return spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
}

function setup({ specs = { calc: 'v1' }, plans } = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', '# Language\n\n- `Working Branch` - plain Git branch cut off `main`.\n');
  for (const [slug, version] of Object.entries(specs)) {
    repo.write(`.workflow/specs/${slug}-spec.md`, specText(slug, version));
  }
  const specCommit = repo.commit('docs: specs');
  const planDefs = plans ?? {
    calc: { next: 'plan P02', phases: [['P01', 'completed']] },
  };
  for (const [slug, plan] of Object.entries(planDefs)) {
    repo.write(
      `.workflow/plans/${slug}/plan.md`,
      planText(slug, plan.next, specCommit, plan.phases, plan.carryForward),
    );
  }
  repo.commit('docs: plans');
  return { repo, specCommit };
}

test('[R135-01] land.mjs status reports Branch Landing ready when all modified Products are green', () => {
  const { repo, specCommit } = setup();
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText('calc', 'done', specCommit, [
        ['P01', 'completed'],
        ['P02', 'completed'],
      ]),
    );
    repo.commit('docs(calc): complete P02');

    const res = repo.run(LAND, ['status']);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(lineList(res.stdout), [
      'Branch Landing ready on workflow/calc-p02:',
      '- calc: completed P02; green; Next: done',
      'main moved ahead: no',
      'On approve: squash-merge onto main as "feat(calc): land P02", delete workflow/calc-p02, then commit plan ref updates when a Plan needs them.',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R135-02] land.mjs status holds with exit 3 when a modified sibling Product is mid-Phase', () => {
  const { repo, specCommit } = setup({
    specs: { calc: 'v1', tax: 'v1' },
    plans: {
      calc: { next: 'plan P02', phases: [['P01', 'completed']] },
      tax: { next: 'plan P11', phases: [['P10', 'completed']] },
    },
  });
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText('calc', 'done', specCommit, [
        ['P01', 'completed'],
        ['P02', 'completed'],
      ]),
    );
    repo.write(
      '.workflow/plans/tax/plan.md',
      planText('tax', 'P11 S02', specCommit, [
        ['P10', 'completed'],
        ['P11', 'in progress'],
      ]),
    );
    repo.commit('docs: update calc and tax');

    const beforeHead = git(repo, 'rev-parse', 'HEAD');
    const beforeMain = git(repo, 'rev-parse', 'main');
    const beforeStatus = git(repo, 'status', '--porcelain');

    const res = repo.run(LAND, ['status']);
    assert.equal(res.status, 3, res.stderr);
    assert.deepEqual(lineList(res.stdout), [
      'Landing held (sibling-mid-phase): workflow/calc-p02 stays open.',
      '- tax: Next: P11 S02',
    ]);
    assert.equal(git(repo, 'rev-parse', 'HEAD'), beforeHead);
    assert.equal(git(repo, 'rev-parse', 'main'), beforeMain);
    assert.equal(git(repo, 'status', '--porcelain'), beforeStatus);
  } finally {
    repo.cleanup();
  }
});

test('[R135-03] land.mjs status treats Next: carry-forward as green and Next: carry-forward P03 as mid-Phase', () => {
  const { repo, specCommit } = setup();
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText(
        'calc',
        'carry-forward',
        specCommit,
        [
          ['P01', 'completed'],
          ['P02', 'completed'],
        ],
        '- P02 -> P03: closing hold',
      ),
    );
    repo.commit('docs(calc): complete P02 with carry-forward');

    const greenRes = repo.run(LAND, ['status']);
    assert.equal(greenRes.status, 0, greenRes.stderr);
    assert.ok(
      lineList(greenRes.stdout).includes('- calc: completed P02; green; Next: carry-forward'),
      `expected green carry-forward line, got:\n${greenRes.stdout}`,
    );

    repo.write(
      '.workflow/plans/calc/plan.md',
      planText(
        'calc',
        'carry-forward P03',
        specCommit,
        [
          ['P01', 'completed'],
          ['P02', 'completed'],
        ],
        '- P02 -> P03: closing hold',
      ),
    );
    repo.commit('docs(calc): start carry-forward P03');

    const heldRes = repo.run(LAND, ['status']);
    assert.equal(heldRes.status, 3, heldRes.stderr);
    assert.ok(
      lineList(heldRes.stdout).includes('- calc: Next: carry-forward P03'),
      `expected held carry-forward P03 line, got:\n${heldRes.stdout}`,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R135-04] land.mjs status holds on unreconciled spec edits and treats spec-only sibling as green', () => {
  const first = setup();
  try {
    git(first.repo, 'switch', '-c', 'workflow/calc-p02');
    first.repo.write(
      '.workflow/plans/calc/plan.md',
      planText('calc', 'done', first.specCommit, [
        ['P01', 'completed'],
        ['P02', 'completed'],
      ]),
    );
    first.repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v2'));
    first.repo.commit('docs(calc): edit spec after Reconciled');

    const heldRes = first.repo.run(LAND, ['status']);
    assert.equal(heldRes.status, 3, heldRes.stderr);
    assert.ok(
      lineList(heldRes.stdout).includes('- calc: Next: done'),
      `expected unreconciled calc line, got:\n${heldRes.stdout}`,
    );
  } finally {
    first.repo.cleanup();
  }

  const second = setup();
  try {
    git(second.repo, 'switch', '-c', 'workflow/calc-p02');
    second.repo.write(
      '.workflow/plans/calc/plan.md',
      planText('calc', 'done', second.specCommit, [
        ['P01', 'completed'],
        ['P02', 'completed'],
      ]),
    );
    second.repo.write('.workflow/specs/tax-spec.md', specText('tax', 'v1'));
    second.repo.commit('docs: complete calc and add tax spec only');

    const readyRes = second.repo.run(LAND, ['status']);
    assert.equal(readyRes.status, 0, readyRes.stderr);
    assert.ok(
      lineList(readyRes.stdout).includes('- tax: spec only; no Plan'),
      `expected spec-only tax line, got:\n${readyRes.stdout}`,
    );
  } finally {
    second.repo.cleanup();
  }
});

test('[R135-05] land.mjs status exits 4 when HEAD is on main or has no commits ahead of main', () => {
  const { repo } = setup();
  try {
    const onMain = repo.run(LAND, ['status']);
    assert.equal(onMain.status, 4, onMain.stderr);
    assert.deepEqual(lineList(onMain.stdout), ['Nothing to land: HEAD is on main.']);

    git(repo, 'switch', '-c', 'workflow/calc-p02');
    const noCommits = repo.run(LAND, ['status']);
    assert.equal(noCommits.status, 4, noCommits.stderr);
    assert.deepEqual(lineList(noCommits.stdout), [
      'Nothing to land: workflow/calc-p02 has no commits ahead of main.',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R134-06] land.mjs sync merges a moved main and reports no merge needed when main has not moved', () => {
  const { repo, specCommit } = setup();
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write(
      '.workflow/plans/calc/plan.md',
      planText('calc', 'done', specCommit, [
        ['P01', 'completed'],
        ['P02', 'completed'],
      ]),
    );
    repo.commit('docs(calc): complete P02');

    git(repo, 'switch', 'main');
    repo.write('README.md', 'updated on main\n');
    repo.commit('docs: update readme');

    git(repo, 'switch', 'workflow/calc-p02');

    const merged = repo.run(LAND, ['sync', 'calc']);
    assert.equal(merged.status, 0, merged.stderr);
    assert.ok(
      merged.stdout.trim().startsWith('Merged main into workflow/calc-p02 ('),
      `expected Merged main line, got:\n${merged.stdout}`,
    );
    assert.equal(git(repo, 'log', '-1', '--format=%s', 'HEAD'), 'chore: merge main into workflow/calc-p02');

    const status = repo.run(LAND, ['status']);
    assert.equal(status.status, 0, status.stderr);
    assert.ok(
      lineList(status.stdout).includes('main moved ahead: no'),
      `expected main moved ahead: no, got:\n${status.stdout}`,
    );

    const headBefore = git(repo, 'rev-parse', 'HEAD');
    const noOp = repo.run(LAND, ['sync', 'calc']);
    assert.equal(noOp.status, 0, noOp.stderr);
    assert.deepEqual(lineList(noOp.stdout), ['main not moved: no merge needed.']);
    assert.equal(git(repo, 'rev-parse', 'HEAD'), headBefore);
  } finally {
    repo.cleanup();
  }
});

test('[R134-07] land.mjs sync stops with exit 3 on merge conflict leaving MERGE_HEAD and main unchanged', () => {
  const { repo } = setup();
  try {
    repo.write('src/parser.mjs', 'export const v = 0;\n');
    repo.commit('feat: add parser');

    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('src/parser.mjs', 'export const v = 1;\n');
    repo.commit('feat: branch parser change');

    git(repo, 'switch', 'main');
    repo.write('src/parser.mjs', 'export const v = 2;\n');
    const mainHead = repo.commit('feat: main parser change');

    git(repo, 'switch', 'workflow/calc-p02');

    const res = repo.run(LAND, ['sync', 'calc']);
    assert.equal(res.status, 3, res.stderr);
    assert.deepEqual(lineList(res.stdout), [
      'Merge conflict stops /pull-work: main did not merge cleanly into workflow/calc-p02.',
      '- src/parser.mjs',
      'Resolve the conflicts, commit the merge, then rerun /pull-work calc.',
    ]);
    assert.equal(gitRaw(repo, 'rev-parse', '-q', '--verify', 'MERGE_HEAD').status, 0);
    assert.equal(git(repo, 'rev-parse', 'main'), mainHead);
  } finally {
    repo.cleanup();
  }
});

test('[R135-28] land.mjs status lists a Product whose only change is a file with a non-ASCII name', () => {
  const { repo } = setup();
  try {
    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('.workflow/plans/calc/é.md', 'note\n');
    repo.commit('docs(calc): add note');

    const res = repo.run(LAND, ['status']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.ok(lineList(res.stdout).includes('- calc: completed none; green; Next: plan P02'), res.stdout);
  } finally {
    repo.cleanup();
  }
});
