import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const BLAST_RADIUS = '.github/skills/retire-product/scripts/blast-radius.mjs';
const APPLY = '.github/skills/retire-product/scripts/retire-apply.mjs';

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

const glossaryText = `# Language

## Terms
- \`Finding\` - a reported break. Avoid: issue.

## Retired
`;

const sessionText = `# Context - 2026-11-20 11:24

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
`;

const specText = `# Behavior Spec - calc

## Requirements

### R1 - calc behavior 1
- Rules:
  - v1
`;

const planText = (sha) => `# Plan - calc

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
| P01 | init | completed | R1 |

## Current state

- Lane: standard
- Reconciled: \`${sha}\`
- Tests locked: \`${sha}\`
- Next: done
- Oracle: \`tests/calc\`
`;

const SUITE = 'tests/calc/a\u2028b.test.mjs';

const suiteText = `import { test } from 'node:test';

test('[${'R1-01'}] ok', () => {});
`;

test('[R142-26] apply accepts the override naming a suite path holding U+2028 that plan accepts and commits the retirement with that suite dropped', () => {
  const repo = tempRepo();
  try {
    git(repo, 'config', 'user.name', 't');
    git(repo, 'config', 'user.email', 't@t');
    repo.write('README.md', 'demo\n');
    repo.write('.workflow/language.md', glossaryText);
    repo.write('.workflow/sessions/context-2026-11-20-1124.md', sessionText);
    repo.write('.workflow/specs/calc-spec.md', specText);
    repo.write(SUITE, suiteText);
    const sha = repo.commit('chore: init spec and tests').slice(0, 7);
    repo.write('.workflow/plans/calc/plan.md', planText(sha));
    repo.commit('docs: init plan');
    const before = git(repo, 'rev-parse', 'main');
    const override = ['--override', `${SUITE} -> drop`];

    const planned = repo.run(BLAST_RADIUS, ['plan', 'calc', ...override]);
    assert.equal(planned.status, 0, `plan:\n${planned.stdout}\n${planned.stderr}`);

    const res = repo.run(APPLY, ['apply', 'calc', ...override]);
    assert.equal(res.status, 0, `apply:\n${res.stdout}\n${res.stderr}`);
    assert.equal(git(repo, 'log', '--format=%s', 'main..workflow/retire-calc'), 'refactor: retire calc');
    const tracked = git(repo, 'ls-tree', '-r', '-z', '--name-only', 'workflow/retire-calc').split('\0');
    assert.ok(!tracked.includes(SUITE), `suite is dropped: ${JSON.stringify(tracked)}`);
    assert.ok(!tracked.includes('.workflow/specs/calc-spec.md'), 'outgoing spec is deleted');
    assert.ok(!tracked.includes('.workflow/plans/calc/plan.md'), 'outgoing plan is deleted');
    assert.equal(git(repo, 'rev-parse', 'main'), before, 'main is unchanged');
  } finally {
    repo.cleanup();
  }
});
