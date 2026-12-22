// P43 S03: a Relief waits for every Working Branch that was cut before main held it, and an active Relief's Product picks
// the leading branch.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { QUEUE_FILE, SCRIPT, linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const FIX = { name: 'fix-total', product: 'calc', route: 'defect', focus: 'total ignores negative rows', phases: 1 };
const ACTIVE = 'Relief: fix-total on calc (defect) - active';
const BUG_NEXT = 'Next: /work-planner calc bug: total ignores negative rows';
const DONE_TWO = [['P01', 'completed'], ['P02', 'completed']];

const exportOn = (slug) => ({ name: 'export', products: [slug], focus: 'faster export' });

// main: Feature `export` on `product`, its final Session, a spec that names it, and a Plan that waits to plan P03.
// The Session is committed before any Relief, so it belongs to `export`.
function base(repo, product = 'calc') {
  repo.queue({ features: [exportOn(product)] });
  repo.commit('chore: queue');
  repo.session(SESSION, { tags: [product] });
  repo.commit('docs: session');
  repo.land(product, [SESSION], { next: 'plan P03', rows: [...DONE_TWO, ['P03', 'planned']] });
}

// Adds `fix-total` to the Feature Queue and commits it on the checked-out branch.
function addRelief(repo, product = 'calc') {
  repo.queue({ features: [exportOn(product)], relief: FIX });
  repo.commit('docs(workflow): update feature queue');
}

// Cuts a branch from the checked-out commit, lets `fn` write files, commits them, and leaves the branch checked out.
function branch(repo, name, fn) {
  repo.git('checkout', '-b', name);
  fn();
  repo.commit(`work: ${name}`);
}

const toMain = (repo) => repo.git('checkout', 'main');

// Writes a Plan that is mid-Phase at `<phase> S01`, and its phase file.
function midPhase(repo, slug, phase, done = []) {
  repo.plan(slug, { next: `${phase} S01`, rows: [...done, [phase, 'in progress']] });
  repo.phase(slug, phase, [['S01', 'build']]);
}

function run(repo) {
  const res = repo.run();
  assert.equal(res.status, 0, `status exit: ${res.stderr}`);
  return linesOf(res.stdout);
}

const first = (out) => out[0];
const last = (out) => out[out.length - 1];
const reliefLines = (out) => out.filter((line) => line.startsWith('Relief:'));

function assertHas(out, line) {
  assert.ok(out.includes(line), `missing "${line}" in:\n${out.join('\n')}`);
}

// Three open branches, all cut after main held `fix-total`; the paused Feature `export` is on `report`.
function threeBranches(repo) {
  base(repo, 'report');
  repo.land('aaa', [], { next: 'plan P02', rows: [['P01', 'completed']] });
  repo.land('calc', [], { next: 'plan P03', rows: [...DONE_TWO, ['P03', 'planned']] });
  addRelief(repo, 'report');
  branch(repo, 'workflow/aaa-p01', () => midPhase(repo, 'aaa', 'P02', [['P01', 'completed']]));
  toMain(repo);
  branch(repo, 'workflow/calc-p03', () => midPhase(repo, 'calc', 'P03', DONE_TWO));
  toMain(repo);
  branch(repo, 'workflow/report-p01', () => midPhase(repo, 'report', 'P03', DONE_TWO));
  toMain(repo);
}

test('[R189-05] a Relief added on a branch is active after that Phase lands on main as one squash commit', () => {
  const repo = queueRepo();
  try {
    base(repo);
    branch(repo, 'workflow/calc-p03', () => midPhase(repo, 'calc', 'P03', DONE_TWO));
    addRelief(repo);
    toMain(repo);
    repo.git('merge', '--squash', 'workflow/calc-p03');
    repo.plan('calc', { next: 'plan P04', rows: [...DONE_TWO, ['P03', 'completed'], ['P04', 'planned']] });
    repo.commit('feat: land calc P03');
    repo.git('branch', '-D', 'workflow/calc-p03');
    const out = run(repo);
    assert.deepEqual(reliefLines(out), [ACTIVE], out.join('\n'));
    assertHas(out, 'Paused: export');
    assert.equal(last(out), BUG_NEXT);
  } finally {
    repo.cleanup();
  }
});

test('[R189-06] a branch cut before main held the Relief keeps it pending, also after main is merged into it', () => {
  const repo = queueRepo();
  try {
    base(repo);
    branch(repo, 'workflow/report-p01', () => {
      repo.spec('report', []);
      repo.commit('docs: report spec');
      midPhase(repo, 'report', 'P01');
    });
    toMain(repo);
    addRelief(repo);
    repo.git('checkout', 'workflow/report-p01');
    repo.git('merge', '--no-ff', '--no-edit', 'main');
    // The fixture is only meaningful when the merge moved the merge base up to main's tip.
    assert.equal(repo.git('merge-base', 'main', 'HEAD'), repo.git('rev-parse', 'main'));
    const onBranch = run(repo);
    toMain(repo);
    const onMain = run(repo);
    for (const out of [onBranch, onMain]) {
      const pending = 'Relief: fix-total on calc (defect) - pending until workflow/report-p01 lands on main';
      assert.deepEqual(reliefLines(out), [pending], out.join('\n'));
      assert.equal(out[out.indexOf(pending) + 1], 'Active: export', out.join('\n'));
      assert.equal(last(out), 'Next: /pull-work report');
    }
  } finally {
    repo.cleanup();
  }
});

test('[R189-07] a branch cut from a main commit that holds the Relief leaves it active', () => {
  const repo = queueRepo();
  try {
    base(repo);
    addRelief(repo);
    branch(repo, 'workflow/calc-p03', () => midPhase(repo, 'calc', 'P03', DONE_TWO));
    const onBranch = run(repo);
    toMain(repo);
    const onMain = run(repo);
    for (const out of [onBranch, onMain]) {
      assert.deepEqual(reliefLines(out), [ACTIVE], out.join('\n'));
      assertHas(out, 'Paused: export');
      assert.equal(last(out), 'Next: /pull-work calc');
    }
  } finally {
    repo.cleanup();
  }
});

test('[R187-15] with 3 open branches the one that changes the active Relief\'s Product leads', () => {
  const repo = queueRepo();
  try {
    threeBranches(repo);
    const out = run(repo);
    assert.equal(first(out), 'Feature Queue: workflow/calc-p03', out.join('\n'));
    assert.equal(last(out), 'Next: /pull-work calc');
  } finally {
    repo.cleanup();
  }
});

test('[R191-24] preview on main names the branch of the active Relief\'s Product and changes nothing', () => {
  const repo = queueRepo();
  try {
    threeBranches(repo);
    const index = join(repo.dir, '.git', 'index');
    const snap = () => ({
      file: readFileSync(join(repo.dir, QUEUE_FILE), 'utf8'),
      index: existsSync(index) ? readFileSync(index).toString('hex') : null,
      head: repo.git('rev-parse', 'HEAD'),
    });
    const before = snap();
    const res = spawnSync(process.execPath, [SCRIPT, 'preview'], { cwd: repo.dir, encoding: 'utf8', input: '[]' });
    assert.equal(res.status, 3, `${res.stdout}|${res.stderr}`);
    assert.equal(res.stdout, '');
    assert.deepEqual(linesOf(res.stderr).slice(0, 1), ['queue: open-working-branch: switch to workflow/calc-p03, then rerun.']);
    assert.deepEqual(snap(), before, 'preview changed the repository');
  } finally {
    repo.cleanup();
  }
});
