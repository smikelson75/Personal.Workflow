import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, '.github', 'skills', 'pull-work', 'scripts', 'fix-commits.mjs');

function git(dir, ...args) {
  const res = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  return res.stdout.trim();
}

function build(subjects) {
  const repo = tempRepo();
  const shas = subjects.map((subject) => {
    git(repo.dir, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--allow-empty', '-m', subject);
    return git(repo.dir, 'rev-parse', '--short=7', 'HEAD');
  });
  return { repo, shas };
}

function run(dir, args) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: 'utf8' });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('[R151-01] lists fix commits after the start boundary, oldest first', () => {
  const subjects = [
    'docs(calc): start P04',
    'feat(calc): totals',
    'docs(calc): plan P04 review round 1',
    'fix(calc): quote parser path',
    'fix(calc): guard empty total',
  ];
  const { repo, shas } = build(subjects);
  try {
    const res = run(repo.dir, ['calc', 'P04']);
    assert.equal(res.status, 0);
    assert.equal(
      res.stdout,
      `Fix commit: ${shas[3]} fix(calc): quote parser path\nFix commit: ${shas[4]} fix(calc): guard empty total\n`,
    );
    assert.equal(res.stderr, '');
  } finally {
    repo.cleanup();
  }
});

test('[R151-02] prints nothing when no fix commit follows the boundary', () => {
  const { repo } = build(['docs(calc): start P04', 'feat(calc): totals', 'feat(calc): report']);
  try {
    const res = run(repo.dir, ['calc', 'P04']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, '');
    assert.equal(res.stderr, '');
  } finally {
    repo.cleanup();
  }
});

test('[R151-03] only fix commits of the product after the last triage boundary; another Phase boundary does not reset', () => {
  const first = build([
    'docs(calc): start P04',
    'fix(calc): old fix',
    'docs(calc): triage P04',
    'fix(ledger): other product',
    'fix(calc): new fix',
  ]);
  const second = build([
    'docs(calc): start P04',
    'fix(calc): old fix',
    'docs(calc): triage P04',
    'fix(ledger): other product',
    'fix(calc): new fix',
    'docs(calc): plan P03 review round 1',
    'fix(calc): after p03 boundary',
  ]);
  try {
    const a = run(first.repo.dir, ['calc', 'P04']);
    assert.equal(a.status, 0);
    assert.equal(a.stdout, `Fix commit: ${first.shas[4]} fix(calc): new fix\n`);
    assert.equal(a.stderr, '');

    const b = run(second.repo.dir, ['calc', 'P04']);
    assert.equal(b.status, 0);
    assert.equal(
      b.stdout,
      `Fix commit: ${second.shas[4]} fix(calc): new fix\nFix commit: ${second.shas[6]} fix(calc): after p03 boundary\n`,
    );
    assert.equal(b.stderr, '');
  } finally {
    first.repo.cleanup();
    second.repo.cleanup();
  }
});

test('[R151-04] bad usage exits 2 with the usage line and changes nothing', () => {
  const { repo } = build(['docs(calc): start P04', 'fix(calc): quote parser path']);
  try {
    repo.write('untracked.txt', 'x\n');
    for (const args of [['calc'], ['calc', '4']]) {
      const headBefore = git(repo.dir, 'rev-parse', 'HEAD');
      const statusBefore = git(repo.dir, 'status', '--porcelain');
      const res = run(repo.dir, args);
      assert.equal(res.status, 2, `args ${args.join(' ')}`);
      assert.equal(res.stderr, 'usage: node fix-commits.mjs <slug> <PNN>\n');
      assert.equal(res.stdout, '');
      assert.equal(git(repo.dir, 'status', '--porcelain'), statusBefore);
      assert.equal(git(repo.dir, 'rev-parse', 'HEAD'), headBefore);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R151-06] a mid-Phase start commit does not reset the boundary and drop earlier fix commits', () => {
  const { repo, shas } = build([
    'docs(calc): start P04',
    'docs(calc): plan P04 review round 1',
    'fix(calc): a',
    'docs(calc): block S12',
    'test(calc): lock P04 acceptance tests',
    'docs(calc): start P04',
    'fix(calc): b',
  ]);
  try {
    const res = run(repo.dir, ['calc', 'P04']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout, `Fix commit: ${shas[2]} fix(calc): a\nFix commit: ${shas[6]} fix(calc): b\n`);
    assert.equal(res.stderr, '');
  } finally {
    repo.cleanup();
  }
});
