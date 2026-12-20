// P41 S04: an open Working Branch decides what is read and what comes next.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const RETIRE = ['/retire', 'product'].join('-');
const ROWS_OPEN = [['P01', 'completed'], ['P02', 'in progress']];
const ROWS_DONE = [['P01', 'completed'], ['P02', 'completed']];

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

function run(repo) {
  const res = repo.run();
  assert.equal(res.status, 0, `status exit: ${res.stderr}`);
  return linesOf(res.stdout);
}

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

test('[R187-06] a green Plan on an open branch is ready to land on main and on the branch', () => {
  const repo = queueRepo();
  try {
    base(repo, { products: ['calc'], specs: ['calc'] });
    branch(repo, 'workflow/calc-p02', () => {
      repo.plan('calc', { next: 'plan P03', rows: ROWS_DONE });
    });
    toMain(repo);
    const onMain = run(repo);
    repo.git('checkout', 'workflow/calc-p02');
    const onBranch = run(repo);
    for (const out of [onMain, onBranch]) {
      assert.equal(first(out), 'Feature Queue: workflow/calc-p02');
      assert.ok(out.includes('- calc: ready to land (Next: plan P03)'), out.join('\n'));
      assert.equal(last(out), 'Next: /pull-work calc');
    }
  } finally {
    repo.cleanup();
  }
});

test('[R187-07] a branch that changes only an Incubation and docs changes nothing in the output', () => {
  const repo = queueRepo();
  try {
    base(repo, { products: ['calc'], specs: [], tags: [] });
    const before = repo.run();
    assert.equal(before.status, 0, before.stderr);
    assert.equal(first(linesOf(before.stdout)), 'Feature Queue: main');
    assert.equal(last(linesOf(before.stdout)), 'Next: /behavior-spec calc');
    branch(repo, 'workflow/notes', () => {
      repo.incubation('notes', 'incubating');
      repo.write('docs/notes.md', '# Notes\n');
    });
    toMain(repo);
    const after = repo.run();
    assert.equal(after.status, 0, after.stderr);
    assert.equal(after.stdout, before.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R187-08] two open branches: the one with a Product of the Feature leads and a Warning lists both', () => {
  const repo = queueRepo();
  try {
    base(repo, { products: ['report'], specs: ['report'] });
    repo.spec('calc', []);
    repo.commit('docs: calc spec');
    branch(repo, 'workflow/calc-p02', () => {
      repo.plan('calc', { next: 'P02 S03', rows: ROWS_OPEN });
      repo.phase('calc', 'P02', [['S03', 'build']]);
    });
    toMain(repo);
    branch(repo, 'workflow/report-p01', () => {
      repo.plan('report', { next: 'P01 S02', rows: [['P01', 'in progress']] });
      repo.phase('report', 'P01', [['S01', 'build'], ['S02', 'build']]);
    });
    toMain(repo);
    const out = run(repo);
    assert.equal(first(out), 'Feature Queue: workflow/report-p01');
    assert.equal(out[out.length - 2], 'Warning: open Working Branches: workflow/calc-p02, workflow/report-p01');
    assert.equal(last(out), 'Next: /pull-work report');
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

test('[R187-11] a retire branch with no change is open and prints the retire command', () => {
  const repo = queueRepo();
  try {
    base(repo, { products: ['calc'], specs: ['calc'] });
    repo.git('branch', 'workflow/retire-calc');
    const onMain = run(repo);
    assert.equal(first(onMain), 'Feature Queue: workflow/retire-calc');
    assert.equal(last(onMain), `Next: ${RETIRE} calc`);
    repo.git('checkout', 'workflow/retire-calc');
    const onBranch = run(repo);
    assert.equal(first(onBranch), 'Feature Queue: workflow/retire-calc');
    assert.equal(last(onBranch), `Next: ${RETIRE} calc`);
  } finally {
    repo.cleanup();
  }
});

test('[R187-12] mid-Phase planning due gives /work-planner; a branch that adds only a spec gives /work-planner', () => {
  const one = queueRepo();
  try {
    base(one, { products: ['calc'], specs: ['calc'] });
    branch(one, 'workflow/calc-p02', () => {
      one.plan('calc', { next: 'phase review P02', rows: ROWS_OPEN });
      one.phase('calc', 'P02', [['S01', 'build']]);
    });
    toMain(one);
    const out = run(one);
    assert.equal(first(out), 'Feature Queue: workflow/calc-p02');
    assert.equal(last(out), 'Next: /work-planner calc');
  } finally {
    one.cleanup();
  }
  const two = queueRepo();
  try {
    base(two, { products: ['report'], specs: [] });
    branch(two, 'workflow/report-spec', () => {
      two.spec('report', [SESSION]);
    });
    toMain(two);
    const out = run(two);
    assert.equal(first(out), 'Feature Queue: workflow/report-spec');
    assert.equal(last(out), 'Next: /work-planner report');
  } finally {
    two.cleanup();
  }
});

test('[R187-13] a mid-Phase Product leads over a green one; with both green the first declared leads', () => {
  const one = queueRepo();
  try {
    base(one, { products: ['calc', 'report'], specs: ['calc', 'report'] });
    branch(one, 'workflow/export-p01', () => {
      one.plan('calc', { next: 'done', rows: [['P01', 'completed']] });
      one.plan('report', { next: 'P01 S02', rows: [['P01', 'in progress']] });
      one.phase('report', 'P01', [['S01', 'build'], ['S02', 'build']]);
    });
    toMain(one);
    const out = run(one);
    assert.equal(first(out), 'Feature Queue: workflow/export-p01');
    assert.equal(last(out), 'Next: /pull-work report');
  } finally {
    one.cleanup();
  }
  const two = queueRepo();
  try {
    base(two, { products: ['calc', 'report'], specs: ['calc', 'report'] });
    branch(two, 'workflow/export-p01', () => {
      two.plan('calc', { next: 'done', rows: [['P01', 'completed']] });
      two.plan('report', { next: 'done', rows: [['P01', 'completed']] });
    });
    toMain(two);
    const out = run(two);
    assert.equal(first(out), 'Feature Queue: workflow/export-p01');
    assert.equal(last(out), 'Next: /pull-work calc');
  } finally {
    two.cleanup();
  }
});

test('[R187-14] a checked-out branch with no Plan or spec change is read; another open branch is not', () => {
  const repo = queueRepo();
  try {
    base(repo, { products: ['calc'], specs: [], tags: [] });
    branch(repo, 'workflow/calc-p02', () => {
      repo.spec('calc', [SESSION]);
      repo.plan('calc', { next: 'P02 S03', rows: ROWS_OPEN });
      repo.phase('calc', 'P02', [['S03', 'build']]);
    });
    toMain(repo);
    branch(repo, 'incubate/notes', () => {
      repo.write('docs/notes.md', '# Notes\n');
    });
    const out = run(repo);
    assert.equal(first(out), 'Feature Queue: incubate/notes');
    assert.equal(last(out), 'Next: /behavior-spec calc');
  } finally {
    repo.cleanup();
  }
});
