import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tempRepo } from '../../support/harness.mjs';

const LAND = '.github/skills/pull-work/scripts/land.mjs';
const RETIRE_LAND = '.github/skills/retire-product/scripts/retire-land.mjs';

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  if (res.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed: ${res.stderr}`);
  }
  return res.stdout.trim();
};

const short7 = (repo, ref = 'HEAD') => git(repo, 'rev-parse', '--short=7', ref);

// Lines of the committed Plan on main, split on LF only so U+2028 and a lone CR stay inside their line.
const mainPlanLines = (repo, slug) => git(repo, 'show', `main:.workflow/plans/${slug}/plan.md`).split('\n');

const lineStarting = (lines, prefix) => lines.filter((l) => l.startsWith(prefix));

const specText = (slug, body = 'v1') => `# Behavior Spec - ${slug}

## Requirements

### R1 - ${slug} behavior
- Rules:
  - ${body}
`;

const planText = ({ slug, phases, current }) =>
  [
    `# Plan - ${slug}`,
    '',
    '## Phases',
    '',
    '| Phase | Name | Status | Covers |',
    '| --- | --- | --- | --- |',
    ...phases.map(([id, name, status]) => `| ${id} | ${name} | ${status} | R1 |`),
    '',
    '## Current state',
    '',
    ...current,
    '',
  ].join('\n');

function initRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write(
    '.workflow/language.md',
    '# Language\n\n## Terms\n- `Finding` - a reported break. Avoid: issue.\n\n## Retired\n',
  );
  return repo;
}

test('[R135-17] land syncs Tests locked and Reconciled lines that hold U+2028 and keeps the rest of each line', () => {
  const repo = initRepo();
  try {
    repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v1'));
    repo.commit('docs(calc): spec');
    const spec7 = short7(repo);
    repo.write('tests/p01.test.mjs', 'test\n');
    repo.commit('test(calc): lock p01');
    const lock7 = short7(repo);

    const lockedLine = (sha) => `- Tests locked: \`${sha}\` re-locked\u2028after repair`;
    const reconciledLine = (sha) => `- Reconciled: \`${sha}\` ok\u2028done`;
    const calcPlan = ({ reconciled, next, p02 }) =>
      planText({
        slug: 'calc',
        phases: [
          ['P01', 'first', 'completed'],
          ['P02', 'second', p02],
        ],
        current: ['- Lane: standard', reconciledLine(reconciled), lockedLine(lock7), `- Next: ${next}`],
      });

    repo.write('.workflow/plans/calc/plan.md', calcPlan({ reconciled: spec7, next: 'plan P02', p02: 'planned' }));
    repo.commit('docs(calc): plan');

    git(repo, 'switch', '-c', 'workflow/calc-p02');
    repo.write('.workflow/specs/calc-spec.md', specText('calc', 'v2'));
    repo.commit('docs(calc): specify behavior');
    const branchSpec7 = short7(repo);
    repo.write('src/calc.mjs', 'export const calc = () => 1;\n');
    repo.write('.workflow/plans/calc/plan.md', calcPlan({ reconciled: branchSpec7, next: 'done', p02: 'completed' }));
    repo.commit('feat(calc): reconcile and complete P02');

    const res = repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 0, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    const m7 = short7(repo, ':/^feat\\(calc\\): land P02');
    const plan = mainPlanLines(repo, 'calc');
    assert.deepEqual(lineStarting(plan, '- Tests locked:'), [lockedLine(m7)]);
    assert.deepEqual(lineStarting(plan, '- Reconciled:'), [reconciledLine(m7)]);
  } finally {
    repo.cleanup();
  }
});

test('[R143-14] retire-land syncs a target Tests locked line that holds a lone CR and keeps the rest of the line', () => {
  const repo = initRepo();
  try {
    const passingTest = (name) => `import { test } from 'node:test';
import assert from 'node:assert/strict';

test('${name}', () => {
  assert.equal(1, 1);
});
`;
    repo.write(
      '.workflow/sessions/context-2026-11-20-1124.md',
      `# Context - 2026-11-20 11:24

- Status: final
- Relationship: new
- Size: small

## Problem
- users need a tool.

## Users
- \`Developer\` - runs it.

## Workflow
- run it -> see output.

## Requirements
- R1 - Users can run it. Accept: it runs.

## Scope Guardrails
- in: running.
- out: nothing.

## Constraints
- none.

## Success
- v1 succeeds when it runs.

## Decisions
- parked: extras - later.

## Language
- \`Finding\` - a reported break.
`,
    );
    for (const p of ['calc', 'target']) {
      repo.write(`.workflow/specs/${p}-spec.md`, specText(p));
      repo.write(`tests/${p}/${p}.test.mjs`, passingTest(`${p} ok`));
    }
    repo.commit('chore: init specs and tests');
    const base7 = short7(repo);

    const lockedLine = (sha) => `- Tests locked: \`${sha}\` re-locked\u000Dafter repair`;
    const productPlan = (slug, reconciled, locked) =>
      planText({
        slug,
        phases: [['P01', 'init', 'completed']],
        current: [
          '- Lane: standard',
          `- Reconciled: \`${reconciled}\``,
          locked,
          '- Next: done',
          `- Oracle: \`tests/${slug}\``,
        ],
      });

    repo.write('.workflow/plans/calc/plan.md', productPlan('calc', base7, `- Tests locked: \`${base7}\``));
    repo.write('.workflow/plans/target/plan.md', productPlan('target', base7, lockedLine(base7)));
    repo.commit('docs: init plans');

    git(repo, 'switch', '-c', 'workflow/retire-calc');
    git(repo, 'rm', '-r', '.workflow/specs/calc-spec.md', '.workflow/plans/calc/plan.md', 'tests/calc/calc.test.mjs');
    repo.write('.workflow/specs/target-spec.md', specText('target', 'v1 + folded calc'));
    repo.write('tests/target/calc-folded.test.mjs', passingTest('folded calc ok'));
    repo.commit('refactor: fold calc into target');
    const fold7 = short7(repo);
    repo.write('.workflow/plans/target/plan.md', productPlan('target', fold7, lockedLine(base7)));
    repo.commit('docs(target): reconcile folded spec');

    const verified = repo.run(RETIRE_LAND, ['verify', 'calc', 'into', 'target']);
    assert.equal(verified.status, 0, `stdout:\n${verified.stdout}\nstderr:\n${verified.stderr}`);

    const res = repo.run(RETIRE_LAND, ['land', 'calc', 'into', 'target']);
    assert.equal(res.status, 0, `stdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    const m7 = short7(repo, 'main~1');
    assert.deepEqual(lineStarting(mainPlanLines(repo, 'target'), '- Tests locked:'), [lockedLine(m7)]);
  } finally {
    repo.cleanup();
  }
});
