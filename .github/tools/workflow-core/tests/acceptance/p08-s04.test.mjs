import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tempRepo } from '../../support/harness.mjs';

const ROUTE = '.github/skills/pull-work/scripts/route.mjs';
const PLAN_CHECK = '.github/skills/pull-work/scripts/plan-check.mjs';

const SPEC = `# Behavior Spec - calc

## Requirements

### R1 - a
- Rules:
  - v1
`;

const planText = (next, reconciled, extra = '') => `# Plan - calc

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
| P01 | first | completed | R1 |

## Current state

- harness: something
- suite baseline: something
- in place: something
- Reconciled: \`${reconciled}\`
- gap to spec: none
- Next: ${next}
${extra}`;

function setupRoute(next) {
  const repo = tempRepo();
  repo.write('.workflow/language.md', '# Language\n\n- `Session` - a unit of work\n');
  repo.write('.workflow/specs/calc-spec.md', SPEC);
  const specCommit = repo.commit('docs(calc): spec');
  repo.write('.workflow/plans/calc/plan.md', planText(next, specCommit));
  repo.commit('docs(calc): plan');
  return repo;
}

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
};

test('[R92-01] work-planner routes carry-forward and carry-forward P08 to mode carry-forward', () => {
  for (const next of ['carry-forward', 'carry-forward P08']) {
    const repo = setupRoute(next);
    try {
      const res = repo.run(ROUTE, ['work-planner', 'calc']);
      assert.equal(res.status, 0, res.stderr);
      assert.equal(
        res.stdout.trim(),
        JSON.stringify({ command: 'work-planner', slug: 'calc', bug: null, mode: 'carry-forward', next }),
      );
    } finally {
      repo.cleanup();
    }
  }
});

test('[R93-01] pull-work redirects carry-forward and carry-forward P07 as planning due with no changes', () => {
  for (const next of ['carry-forward', 'carry-forward P07']) {
    const repo = setupRoute(next);
    try {
      const head = git(repo, 'rev-parse', 'HEAD');
      const status = git(repo, 'status', '--porcelain');
      const res = repo.run(ROUTE, ['pull-work', 'calc']);
      assert.equal(res.status, 3, res.stderr);
      assert.equal(res.stderr, '');
      assert.equal(
        res.stdout,
        [
          `Planning is due for calc: Next: ${next}.`,
          'Continue: run /work-planner calc in a fresh Conversation.',
          '',
        ].join('\n'),
      );
      assert.equal(git(repo, 'rev-parse', 'HEAD'), head);
      assert.equal(git(repo, 'status', '--porcelain'), status);
    } finally {
      repo.cleanup();
    }
  }
});

test('[R94-01] work-planner with carry-forward P08 on a clean tree routes to carry-forward without failing clean-tree check', () => {
  const repo = setupRoute('carry-forward P08');
  try {
    const res = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stderr, '');
    assert.equal(
      res.stdout.trim(),
      '{"command":"work-planner","slug":"calc","bug":null,"mode":"carry-forward","next":"carry-forward P08"}',
    );
  } finally {
    repo.cleanup();
  }
});

test('[R15-01] plan-check rejects Next: done with a non-empty Carry-forward section and allows Next: carry-forward', () => {
  const carryForwardSection = '\n## Carry-forward\n\n- Failing suite (`skill-review`): `node --test` (1 failing test)\n';

  const badRepo = tempRepo();
  try {
    badRepo.write('.workflow/specs/calc-spec.md', SPEC);
    const specCommit = badRepo.commit('docs(calc): spec');
    badRepo.write('.workflow/plans/calc/plan.md', planText('done', specCommit, carryForwardSection));
    badRepo.commit('docs(calc): plan');
    const res = badRepo.run(PLAN_CHECK, ['calc', 'P01']);
    assert.equal(res.status, 1, res.stderr);
    assert.match(res.stderr, /carry-forward/i);
  } finally {
    badRepo.cleanup();
  }

  const okRepo = tempRepo();
  try {
    okRepo.write('.workflow/specs/calc-spec.md', SPEC);
    const specCommit = okRepo.commit('docs(calc): spec');
    okRepo.write('.workflow/plans/calc/plan.md', planText('carry-forward', specCommit, carryForwardSection));
    okRepo.commit('docs(calc): plan');
    const res = okRepo.run(PLAN_CHECK, ['calc', 'P01']);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stderr, '');
  } finally {
    okRepo.cleanup();
  }
});
