import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { tempRepo } from '../../support/harness.mjs';

const ROUTE = '.github/skills/pull-work/scripts/route.mjs';

function git(repo, ...args) {
  const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function setupRepo() {
  const repo = tempRepo();
  git(repo, 'config', 'user.name', 't');
  git(repo, 'config', 'user.email', 't@t');

  repo.write('.workflow/language.md', '# Language\n\n## Terms\n- `Product` - unit\n');
  repo.write(
    '.workflow/specs/calc-spec.md',
    '# Behavior Spec - calc\n\n## Requirements\n\n### R1 - Calc CLI\n- Rules:\n  - Runs `calc.mjs`.\n',
  );
  const specCommit = repo.commit('docs: init calc spec');

  repo.write(
    '.workflow/plans/calc/plan.md',
    [
      '# Plan - calc',
      '',
      '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
      '- Lane: standard',
      '- Next: plan P02',
      `- Reconciled: \`${specCommit}\``,
      '',
      '## Phases',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P01 | Init | completed | R1 | |',
      '',
    ].join('\n'),
  );
  repo.commit('docs: init calc plan');
  return repo;
}

test('[R142-01] route.mjs stops with retire-branch when HEAD is on workflow/retire-calc', () => {
  const repo = setupRepo();
  try {
    git(repo, 'switch', '-c', 'workflow/retire-calc');
    const beforeHead = git(repo, 'rev-parse', 'HEAD');
    const beforeBranch = git(repo, 'symbolic-ref', '--short', 'HEAD');
    const beforeStatus = git(repo, 'status', '--porcelain');

    for (const args of [
      ['work-planner', 'calc'],
      ['pull-work', 'calc'],
    ]) {
      const res = repo.run(ROUTE, args);
      assert.equal(res.status, 3, `expected exit 3 for ${args.join(' ')}, got ${res.status}\nstdout: ${res.stdout}\nstderr: ${res.stderr}`);
      assert.ok(res.stdout.includes('retire-branch'), `expected retire-branch in stdout for ${args.join(' ')}:\n${res.stdout}`);
      assert.ok(
        res.stdout.includes('Continue: run /retire-product calc.'),
        `expected Continue: run /retire-product calc. in stdout for ${args.join(' ')}:\n${res.stdout}`,
      );
      assert.equal(git(repo, 'rev-parse', 'HEAD'), beforeHead);
      assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), beforeBranch);
      assert.equal(git(repo, 'status', '--porcelain'), beforeStatus);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R142-02] route.mjs ignores workflow/retire-calc as a Working Branch candidate when HEAD is on main', () => {
  const repo = setupRepo();
  try {
    git(repo, 'switch', '-c', 'workflow/retire-calc');
    repo.write('.workflow/plans/calc/plan.md', '# Plan - calc\n\n- Next: retired\n');
    repo.commit('refactor: retire calc');
    git(repo, 'switch', 'main');

    const beforeMain = git(repo, 'rev-parse', 'main');

    const pullWithSlug = repo.run(ROUTE, ['pull-work', 'calc']);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'main', `pull-work calc switched off main:\nstderr: ${pullWithSlug.stderr}`);
    assert.equal(git(repo, 'rev-parse', 'HEAD'), beforeMain);
    assert.ok(!pullWithSlug.stderr.includes('Switched to Working Branch'), pullWithSlug.stderr);
    assert.ok(!pullWithSlug.stdout.includes('retire-branch'), pullWithSlug.stdout);

    const pullNoSlug = repo.run(ROUTE, ['pull-work']);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'main', `pull-work switched off main:\nstderr: ${pullNoSlug.stderr}`);
    assert.equal(git(repo, 'rev-parse', 'HEAD'), beforeMain);
    assert.ok(!pullNoSlug.stderr.includes('Switched to Working Branch'), pullNoSlug.stderr);
    assert.ok(!pullNoSlug.stdout.includes('retire-branch'), pullNoSlug.stdout);

    const plannerWithSlug = repo.run(ROUTE, ['work-planner', 'calc']);
    assert.equal(git(repo, 'symbolic-ref', '--short', 'HEAD'), 'main', `work-planner calc switched off main:\nstderr: ${plannerWithSlug.stderr}`);
    assert.equal(git(repo, 'rev-parse', 'HEAD'), beforeMain);
    assert.equal(plannerWithSlug.status, 0, `expected exit 0 for work-planner calc, stderr: ${plannerWithSlug.stderr}`);
    assert.equal(JSON.parse(plannerWithSlug.stdout).mode, 'plan');
    assert.ok(!plannerWithSlug.stderr.includes('Switched to Working Branch'), plannerWithSlug.stderr);
  } finally {
    repo.cleanup();
  }
});
