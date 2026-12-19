import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { test } from 'node:test';
import { gateRepo, id, planText } from '../../support/gate-repo.mjs';

const completeP04 = (repo) => {
  repo.write('.workflow/plans/calc/plan.md', planText({ oracle: 'tests/calc', phases: [['P04', 'completed']], next: 'plan P05' }));
  repo.commit('docs(calc): complete P04');
};

test('[R135-18] landing prints Re-verify: none after a full pass and no main merge', () => {
  const repo = gateRepo();
  try {
    const first = repo.run('run', 'calc', 'P04');
    assert.equal(first.status, 0);
    assert.equal(first.lines[0], 'Gate suites: full');
    completeP04(repo);
    const res = repo.run('landing');
    assert.equal(res.status, 0);
    assert.deepEqual(res.lines, ['Re-verify: none']);
    assert.equal(repo.git('status', '--porcelain'), '');
  } finally {
    repo.cleanup();
  }
});

test('[R135-19] landing names the Phase and the merge when main was merged after the full pass', () => {
  const repo = gateRepo();
  try {
    assert.equal(repo.run('run', 'calc', 'P04').status, 0);
    completeP04(repo);
    const sha = repo.mergeMain();
    assert.match(sha, /^[0-9a-f]{40}$/);
    const res = repo.run('landing');
    assert.equal(res.status, 0);
    assert.deepEqual(res.lines, ['Re-verify: calc P04', `Merge: ${sha}`]);
    assert.equal(repo.git('status', '--porcelain'), '');
  } finally {
    repo.cleanup();
  }
});

test('[R135-20] landing prints Re-verify: none after a full pass that follows the merge', () => {
  const repo = gateRepo();
  try {
    assert.equal(repo.run('run', 'calc', 'P04').status, 0);
    completeP04(repo);
    const sha = repo.mergeMain();
    assert.deepEqual(repo.run('landing').lines, ['Re-verify: calc P04', `Merge: ${sha}`]);
    const again = repo.run('run', 'calc', 'P04');
    assert.equal(again.status, 0);
    assert.equal(again.lines[0], 'Gate suites: full');
    const res = repo.run('landing');
    assert.equal(res.status, 0);
    assert.deepEqual(res.lines, ['Re-verify: none']);
  } finally {
    repo.cleanup();
  }
});

test('[R135-21] landing without a state file names the Phase after a merge and prints none without one', () => {
  const merged = gateRepo();
  try {
    completeP04(merged);
    const sha = merged.mergeMain();
    rmSync(merged.results(), { recursive: true, force: true });
    const res = merged.run('landing');
    assert.equal(res.status, 0);
    assert.deepEqual(res.lines, ['Re-verify: calc P04', `Merge: ${sha}`]);
  } finally {
    merged.cleanup();
  }
  const plain = gateRepo();
  try {
    completeP04(plain);
    rmSync(plain.results(), { recursive: true, force: true });
    const res = plain.run('landing');
    assert.equal(res.status, 0);
    assert.deepEqual(res.lines, ['Re-verify: none']);
  } finally {
    plain.cleanup();
  }
});
