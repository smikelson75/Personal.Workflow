// P41 S04: an open Working Branch decides what is read and what comes next.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const ROWS_OPEN = [['P01', 'completed'], ['P02', 'in progress']];

// Commits the Feature Queue, then the Session, then a spec that names the Session for each slug in `specs`.
function base(repo, { products, specs, tags = products, name = 'export' }) {
  repo.queue({ features: [{ name, products, focus: 'faster export' }] });
  repo.commit('chore: queue');
  repo.session(SESSION, { tags });
  repo.commit('docs: session');
  for (const slug of specs) repo.spec(slug, [SESSION]);
  repo.commit('docs: specs');
}

// Cuts a branch from main, lets `fn` write files, commits them, and leaves the branch checked out.
function branch(repo, name, fn) {
  repo.git('checkout', '-b', name);
  fn();
  repo.commit(`work: ${name}`);
}

const toMain = (repo) => repo.git('checkout', 'main');

const first = (out) => out[0];
const last = (out) => out[out.length - 1];

test('[R187-05] an open branch with calc mid-Phase reads that branch and prints /pull-work calc', () => {
  const repo = queueRepo();
  try {
    base(repo, { products: ['calc', 'report'], specs: ['calc'] });
    branch(repo, 'workflow/calc-p02', () => {
      repo.plan('calc', { next: 'P02 S03', rows: ROWS_OPEN });
      repo.phase('calc', 'P02', [['S01', 'build'], ['S03', 'build']]);
    });
    toMain(repo);
    const res = repo.run();
    assert.equal(res.status, 0, res.stderr);
    const out = linesOf(res.stdout);
    assert.equal(first(out), 'Feature Queue: workflow/calc-p02');
    assert.ok(out.includes('Active: export'), out.join('\n'));
    assert.ok(out.includes('- calc: building (Next: P02 S03)'), out.join('\n'));
    assert.equal(last(out), 'Next: /pull-work calc');
  } finally {
    repo.cleanup();
  }
});

test('[R187-09] a detached HEAD exits 0, prints Next: none, and changes nothing', () => {
  const repo = queueRepo();
  try {
    base(repo, { products: ['calc'], specs: ['calc'] });
    repo.git('checkout', '--detach');
    const head = repo.git('rev-parse', 'HEAD');
    const tree = repo.git('status', '--porcelain');
    const res = repo.run();
    assert.equal(res.status, 0, res.stderr);
    const out = linesOf(res.stdout);
    assert.ok(first(out).startsWith('Feature Queue: detached HEAD'), first(out));
    assert.equal(last(out), 'Next: none - HEAD is detached: switch to main or a Working Branch.');
    assert.equal(repo.git('rev-parse', 'HEAD'), head);
    assert.equal(repo.git('status', '--porcelain'), tree);
    assert.equal(repo.git('rev-parse', '--abbrev-ref', 'HEAD'), 'HEAD');
  } finally {
    repo.cleanup();
  }
});

test('[R187-10] a merge stopped on a conflict exits 0 and prints Next: none', () => {
  const repo = queueRepo();
  try {
    base(repo, { products: ['calc'], specs: ['calc'] });
    repo.git('branch', 'side');
    repo.git('checkout', 'side');
    repo.write('src/app.mjs', 'export const app = 2;\n');
    repo.commit('feat: side');
    toMain(repo);
    repo.write('src/app.mjs', 'export const app = 3;\n');
    repo.commit('feat: main');
    const merge = spawnSync('git', ['merge', 'side', '--no-edit'], { cwd: repo.dir, encoding: 'utf8' });
    assert.notEqual(merge.status, 0, 'the merge must conflict');
    assert.equal(repo.git('rev-parse', '-q', '--verify', 'MERGE_HEAD').length > 0, true);
    const res = repo.run();
    assert.equal(res.status, 0, res.stderr);
    const out = linesOf(res.stdout);
    assert.equal(first(out), 'Feature Queue: main');
    assert.equal(last(out), 'Next: none - a merge is in progress: resolve the conflicts and commit the merge.');
  } finally {
    repo.cleanup();
  }
});
