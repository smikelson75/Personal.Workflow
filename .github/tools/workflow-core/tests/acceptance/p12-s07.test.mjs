import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tempRepo } from '../../support/harness.mjs';

const ROUTE = '.github/skills/pull-work/scripts/route.mjs';

const specText = (slug) => `# Behavior Spec - ${slug}

## Requirements

### R1 - a
- Rules:
  - v1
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

const P01 = '| P01 | setup | completed | R1 | [phase-01](phase-01.md) |';
const P02 = '| P02 | build | completed | R1 | [phase-02](phase-02.md) |';

const lineList = (text) => text.split(/\r?\n/).filter((l) => l !== '');

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

// main: calc spec + plan `Next: plan P02`; optional unmodified tax spec (and plan).
// Branch workflow/calc-p02: one commit completing calc P02 with `Next: done`.
function setup({ tax = null } = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', '# Language\n\n- `Working Branch` - plain Git branch cut off `main`.\n');
  repo.write('.workflow/specs/calc-spec.md', specText('calc'));
  if (tax !== null) repo.write('.workflow/specs/tax-spec.md', specText('tax'));
  const specCommit = repo.commit('docs: specs');
  repo.write('.workflow/plans/calc/plan.md', planText('calc', 'plan P02', specCommit, [P01]));
  if (tax === 'plan') repo.write('.workflow/plans/tax/plan.md', planText('tax', 'plan P01', specCommit, []));
  repo.commit('docs: plans');
  git(repo, 'switch', '-c', 'workflow/calc-p02');
  repo.write('.workflow/plans/calc/plan.md', planText('calc', 'done', specCommit, [P01, P02]));
  repo.commit('docs(calc): complete P02');
  return repo;
}

test('[R93-17] route.mjs pull-work with no slug lands the only modified Product whose Plan is done', () => {
  const repo = setup();
  try {
    const res = repo.run(ROUTE, ['pull-work']);
    assert.equal(res.status, 0, `stdout: ${res.stdout}\nstderr: ${res.stderr}`);
    assert.deepEqual(lineList(res.stdout), [
      '{"command":"pull-work","slug":"calc","bug":null,"mode":"landing","next":"done"}',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R93-18] route.mjs pull-work with no slug takes the landing slug from the modified Products, not an unmodified candidate', () => {
  for (const tax of ['spec', 'plan']) {
    const repo = setup({ tax });
    try {
      const res = repo.run(ROUTE, ['pull-work']);
      assert.equal(res.status, 0, `tax=${tax} stdout: ${res.stdout}\nstderr: ${res.stderr}`);
      assert.deepEqual(
        lineList(res.stdout),
        ['{"command":"pull-work","slug":"calc","bug":null,"mode":"landing","next":"done"}'],
        `tax=${tax}`,
      );
    } finally {
      repo.cleanup();
    }
  }
});
