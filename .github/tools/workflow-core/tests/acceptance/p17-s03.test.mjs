import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tempRepo } from '../../support/harness.mjs';

const LAND = '.github/skills/retire-product/scripts/retire-land.mjs';

const git = (repo, ...args) => {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
};

const gitRaw = (repo, ...args) =>
  spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });

const short7 = (repo, ref = 'HEAD') => git(repo, 'rev-parse', '--short=7', ref);

const readPlan = (repo, slug) =>
  readFileSync(join(repo.dir, `.workflow/plans/${slug}/plan.md`), 'utf8');

const glossaryText = () => `# Language

## Terms
- \`Finding\` - a reported break. Avoid: issue.

## Retired
`;

const sessionText = (problem = '- users need a tool.', status = 'final') => `# Context - 2026-11-20 11:24

- Status: ${status}
- Relationship: new
- Size: small

## Problem
${problem}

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

const specText = (slug, body = 'v1') => `# Behavior Spec - ${slug}

## Requirements

### R1 - ${slug} behavior
- Rules:
  - ${body}
`;

const planText = ({ slug, reconciled, testsLocked, next = 'done', oracle }) => `# Plan - ${slug}

## Phases

| Phase | Name | Status | Covers |
| --- | --- | --- | --- |
| P01 | init | completed | R1 |

## Current state

- Lane: standard
- Reconciled: \`${reconciled}\`
- Tests locked: \`${testsLocked}\`
- Next: ${next}
- Oracle: \`${oracle}\`
`;

const passingTest = (name) => `import { test } from 'node:test';
import assert from 'node:assert/strict';

test('${name}', () => {
  assert.equal(1, 1);
});
`;

const failingTest = (name, msg = 'failed') => `import { test } from 'node:test';
import assert from 'node:assert/strict';

test('${name}', () => {
  assert.fail('${msg}');
});
`;

function initBaseRepo({
  products = ['calc', 'target', 'sib'],
  problem = '- users need a tool.',
  status = 'final',
  failingSib = false,
} = {}) {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');
  repo.write('README.md', 'demo\n');
  repo.write('.workflow/language.md', glossaryText());
  repo.write('.workflow/sessions/context-2026-11-20-1124.md', sessionText(problem, status));
  for (const p of products) {
    repo.write(`.workflow/specs/${p}-spec.md`, specText(p));
    repo.write(
      `tests/${p}/${p}.test.mjs`,
      failingSib && p === 'sib' ? failingTest('pre-existing broken') : passingTest(`${p} ok`),
    );
  }
  const baseSha = repo.commit('chore: init specs and tests');
  const base7 = baseSha.slice(0, 7);
  for (const p of products) {
    repo.write(
      `.workflow/plans/${p}/plan.md`,
      planText({ slug: p, reconciled: base7, testsLocked: base7, oracle: `tests/${p}` }),
    );
  }
  repo.commit('docs: init plans');
  return { repo, base7 };
}

function retireBranch(repo, slug, targets = [], editFn = null) {
  const branch = `workflow/retire-${slug}`;
  git(repo, 'switch', '-c', branch);
  git(repo, 'rm', '-r', `.workflow/specs/${slug}-spec.md`, `.workflow/plans/${slug}/plan.md`, `tests/${slug}/${slug}.test.mjs`);
  if (editFn) editFn(repo);
  const subject =
    targets.length === 0
      ? `refactor: retire ${slug}`
      : `refactor: fold ${slug} into ${targets.join(', ')}`;
  repo.commit(subject);
  return branch;
}

test('[R143-02] verify passes and prints Branch Landing summary when workflow-check, targets, and siblings are green', () => {
  const { repo } = initBaseRepo({ products: ['calc', 'target', 'sib'] });
  try {
    retireBranch(repo, 'calc', ['target'], (r) => {
      r.write('.workflow/specs/target-spec.md', specText('target', 'v1 + folded calc'));
      r.write('tests/target/calc-folded.test.mjs', passingTest('folded calc ok'));
    });
    // Reconcile target spec to current tree/commit so reconcile-check reports unchanged
    const specCommit7 = short7(repo);
    const lock7 = short7(repo, 'main');
    repo.write(
      '.workflow/plans/target/plan.md',
      planText({ slug: 'target', reconciled: specCommit7, testsLocked: lock7, oracle: 'tests/target' }),
    );
    repo.commit('docs(target): reconcile folded spec');

    const mainBefore = git(repo, 'rev-parse', 'main');
    const res = repo.run(LAND, ['verify', 'calc', 'into', 'target']);
    assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /Branch Landing/);
    assert.match(res.stdout, /workflow\/retire-calc/);
    assert.match(res.stdout, /calc/);
    assert.match(res.stdout, /target/);
    assert.match(res.stdout, /Move/i);
    assert.match(res.stdout, /Keep/i);
    assert.match(res.stdout, /Drop/i);
    assert.match(res.stdout, /workflow-check/);
    assert.match(res.stdout, /Pre-existing holds: none/);
    assert.match(res.stdout, /Tracked Docs:/);
    assert.match(res.stdout, /approve/i);
    assert.match(res.stdout, /hold/i);
    assert.equal(git(repo, 'rev-parse', 'main'), mainBefore);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'workflow/retire-calc');
  } finally {
    repo.cleanup();
  }
});

test('[R143-03] verify stops with workflow-check-failed on error Finding and passes on warning-only Finding', () => {
  const errCase = initBaseRepo({ products: ['calc'], status: 'draft' });
  try {
    // Force an error Finding by using an invalid glossary section on the branch
    retireBranch(errCase.repo, 'calc', [], (r) => {
      r.write('.workflow/language.md', '# Language\n\n## Terms\nnot-a-valid-term-line\n\n## Retired\n');
    });
    const mainBefore = git(errCase.repo, 'rev-parse', 'main');
    const res = errCase.repo.run(LAND, ['verify', 'calc']);
    assert.equal(res.status, 3, `expected exit 3, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /workflow-check-failed/);
    assert.equal(git(errCase.repo, 'symbolic-ref', '--short', 'HEAD'), 'workflow/retire-calc');
    assert.equal(git(errCase.repo, 'rev-parse', 'main'), mainBefore);
  } finally {
    errCase.repo.cleanup();
  }

  const warnCase = initBaseRepo({
    products: ['calc'],
    problem: '- users have an issue with tools.',
  });
  try {
    retireBranch(warnCase.repo, 'calc', []);
    const res = warnCase.repo.run(LAND, ['verify', 'calc']);
    assert.equal(res.status, 0, `expected exit 0 on warning-only, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
  } finally {
    warnCase.repo.cleanup();
  }
});

test('[R143-04] verify stops with target-not-green when target suite fails or target spec is unreconciled', () => {
  const failSuite = initBaseRepo({ products: ['calc', 'target'] });
  try {
    retireBranch(failSuite.repo, 'calc', ['target'], (r) => {
      r.write('tests/target/target.test.mjs', failingTest('target broken check'));
    });
    const mainBefore = git(failSuite.repo, 'rev-parse', 'main');
    const res = failSuite.repo.run(LAND, ['verify', 'calc', 'into', 'target']);
    assert.equal(res.status, 3, `expected exit 3, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /target-not-green/);
    assert.match(res.stdout, /target broken check/);
    assert.equal(git(failSuite.repo, 'symbolic-ref', '--short', 'HEAD'), 'workflow/retire-calc');
    assert.equal(git(failSuite.repo, 'rev-parse', 'main'), mainBefore);
  } finally {
    failSuite.repo.cleanup();
  }

  const unreconciled = initBaseRepo({ products: ['calc', 'target'] });
  try {
    retireBranch(unreconciled.repo, 'calc', ['target'], (r) => {
      r.write('.workflow/specs/target-spec.md', specText('target', 'v2 unreconciled'));
    });
    const mainBefore = git(unreconciled.repo, 'rev-parse', 'main');
    const res = unreconciled.repo.run(LAND, ['verify', 'calc', 'into', 'target']);
    assert.equal(res.status, 3, `expected exit 3, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /target-not-green/);
    assert.equal(git(unreconciled.repo, 'symbolic-ref', '--short', 'HEAD'), 'workflow/retire-calc');
    assert.equal(git(unreconciled.repo, 'rev-parse', 'main'), mainBefore);
  } finally {
    unreconciled.repo.cleanup();
  }
});

test('[R143-05] verify exits 0 and lists pre-existing sibling failure under Pre-existing holds', () => {
  const { repo } = initBaseRepo({ products: ['calc', 'target', 'sib'], failingSib: true });
  try {
    retireBranch(repo, 'calc', ['target']);
    const mainBefore = git(repo, 'rev-parse', 'main');
    const res = repo.run(LAND, ['verify', 'calc', 'into', 'target']);
    assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /Pre-existing holds:.*tests\/sib\/sib\.test\.mjs > pre-existing broken/);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'workflow/retire-calc');
    assert.equal(git(repo, 'rev-parse', 'main'), mainBefore);
  } finally {
    repo.cleanup();
  }
});

test('[R143-06] verify stops with new-sibling-failure when sibling passes at main and fails at HEAD', () => {
  const { repo } = initBaseRepo({ products: ['calc', 'target', 'sib'], failingSib: false });
  try {
    retireBranch(repo, 'calc', ['target'], (r) => {
      r.write('tests/sib/sib.test.mjs', failingTest('newly broken sibling test'));
    });
    const mainBefore = git(repo, 'rev-parse', 'main');
    const res = repo.run(LAND, ['verify', 'calc', 'into', 'target']);
    assert.equal(res.status, 3, `expected exit 3, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /new-sibling-failure/);
    assert.match(res.stdout, /newly broken sibling test/);
    assert.doesNotMatch(res.stdout, /Branch Landing/);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'workflow/retire-calc');
    assert.equal(git(repo, 'rev-parse', 'main'), mainBefore);
  } finally {
    repo.cleanup();
  }
});

test('[R143-07] verify merges clean main, stops on conflict per R134, and land --resynced stops on main-moved-during-landing', () => {
  // 1) Clean main move before verify
  const clean = initBaseRepo({ products: ['calc'] });
  try {
    retireBranch(clean.repo, 'calc', []);
    git(clean.repo, 'switch', 'main');
    clean.repo.write('README.md', 'main moved ahead cleanly\n');
    const mainHead = clean.repo.commit('docs: move main');
    git(clean.repo, 'switch', 'workflow/retire-calc');

    const res = clean.repo.run(LAND, ['verify', 'calc']);
    assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.equal(gitRaw(clean.repo, 'merge-base', '--is-ancestor', mainHead, 'HEAD').status, 0);
  } finally {
    clean.repo.cleanup();
  }

  // 2) Merge conflict with main
  const conflict = initBaseRepo({ products: ['calc'] });
  try {
    retireBranch(conflict.repo, 'calc', [], (r) => {
      r.write('README.md', 'branch edit\n');
    });
    git(conflict.repo, 'switch', 'main');
    conflict.repo.write('README.md', 'conflicting main edit\n');
    const mainHead = conflict.repo.commit('docs: conflict on main');
    git(conflict.repo, 'switch', 'workflow/retire-calc');

    const res = conflict.repo.run(LAND, ['verify', 'calc']);
    assert.equal(res.status, 3, `expected exit 3, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /Merge conflict/);
    assert.match(res.stdout, /README\.md/);
    assert.equal(gitRaw(conflict.repo, 'rev-parse', '-q', '--verify', 'MERGE_HEAD').status, 0);
    assert.equal(git(conflict.repo, 'rev-parse', 'main'), mainHead);
  } finally {
    conflict.repo.cleanup();
  }

  // 3) main moved after approval with --resynced
  const movedAfter = initBaseRepo({ products: ['calc'] });
  try {
    retireBranch(movedAfter.repo, 'calc', []);
    git(movedAfter.repo, 'switch', 'main');
    movedAfter.repo.write('README.md', 'moved during landing\n');
    const mainHead = movedAfter.repo.commit('docs: moved during landing');
    git(movedAfter.repo, 'switch', 'workflow/retire-calc');

    const res = movedAfter.repo.run(LAND, ['land', 'calc', '--resynced']);
    assert.equal(res.status, 3, `expected exit 3, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.match(res.stdout, /main-moved-during-landing/);
    assert.equal(git(movedAfter.repo, 'rev-parse', 'main'), mainHead);
    assert.equal(git(movedAfter.repo, 'symbolic-ref', '--short', 'HEAD'), 'workflow/retire-calc');
  } finally {
    movedAfter.repo.cleanup();
  }
});

test('[R143-08] land squash-merges 0-target and 1-target/2-target retirements, deletes branch, and syncs target plan refs', () => {
  // 0-target retirement
  const zero = initBaseRepo({ products: ['calc'] });
  try {
    retireBranch(zero.repo, 'calc', []);
    const res = zero.repo.run(LAND, ['land', 'calc']);
    assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.equal(git(zero.repo, 'symbolic-ref', '--short', 'HEAD'), 'main');
    assert.equal(git(zero.repo, 'branch', '--list', 'workflow/retire-calc'), '');
    assert.equal(git(zero.repo, 'log', '-1', '--format=%s', 'main'), 'refactor: retire calc');
  } finally {
    zero.repo.cleanup();
  }

  // 1-target retirement
  const one = initBaseRepo({ products: ['ga', 'target'] });
  try {
    retireBranch(one.repo, 'ga', ['target'], (r) => {
      r.write('.workflow/specs/target-spec.md', specText('target', 'v1 + ga'));
    });
    const res = one.repo.run(LAND, ['land', 'ga', 'into', 'target']);
    assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.equal(git(one.repo, 'symbolic-ref', '--short', 'HEAD'), 'main');
    assert.equal(git(one.repo, 'branch', '--list', 'workflow/retire-ga'), '');
    assert.equal(git(one.repo, 'log', '-1', '--format=%s', 'main~1'), 'refactor: fold ga into target');
    assert.equal(git(one.repo, 'log', '-1', '--format=%s', 'main'), 'docs(target): sync plan refs after landing');
    const m7 = short7(one.repo, 'main~1');
    const targetPlan = readPlan(one.repo, 'target');
    assert.match(targetPlan, new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));
    assert.match(targetPlan, new RegExp(`^- Reconciled: \`${m7}\`$`, 'm'));
  } finally {
    one.repo.cleanup();
  }

  // 2-target retirement
  const two = initBaseRepo({ products: ['ga', 't1', 't2'] });
  try {
    retireBranch(two.repo, 'ga', ['t1', 't2'], (r) => {
      r.write('.workflow/specs/t1-spec.md', specText('t1', 'v1 + ga1'));
      r.write('.workflow/specs/t2-spec.md', specText('t2', 'v1 + ga2'));
    });
    const res = two.repo.run(LAND, ['land', 'ga', 'into', 't1,', 't2']);
    assert.equal(res.status, 0, `expected exit 0, got ${res.status}:\nstdout:\n${res.stdout}\nstderr:\n${res.stderr}`);
    assert.equal(git(two.repo, 'symbolic-ref', '--short', 'HEAD'), 'main');
    assert.equal(git(two.repo, 'branch', '--list', 'workflow/retire-ga'), '');
    assert.equal(git(two.repo, 'log', '-1', '--format=%s', 'main~1'), 'refactor: fold ga into t1, t2');
    assert.equal(git(two.repo, 'log', '-1', '--format=%s', 'main'), 'docs: sync plan refs after landing');
    const m7 = short7(two.repo, 'main~1');
    assert.match(readPlan(two.repo, 't1'), new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));
    assert.match(readPlan(two.repo, 't2'), new RegExp(`^- Tests locked: \`${m7}\`$`, 'm'));
    assert.match(readPlan(two.repo, 't1'), new RegExp(`^- Reconciled: \`${m7}\`$`, 'm'));
    assert.match(readPlan(two.repo, 't2'), new RegExp(`^- Reconciled: \`${m7}\`$`, 'm'));
  } finally {
    two.repo.cleanup();
  }
});
