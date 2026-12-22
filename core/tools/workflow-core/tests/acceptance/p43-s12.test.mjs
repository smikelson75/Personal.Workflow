// P43 S12: `main` decides whether a Relief exists, also when the branch that is read holds an older copy of the Feature
// Queue, in `queue.mjs status`, `preview`, `apply`, and `relief.mjs`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../support/harness.mjs';
import { linesOf, QUEUE_FILE, queueRepo, SCRIPT } from '../support/queue-repo.mjs';

const RELIEF_SCRIPT = join(repoRoot, 'core/skills/queue/scripts/relief.mjs');
const SESSION = 'context-2026-12-21-0900.md';
const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const FIX = { name: 'fix-total', product: 'calc', route: 'defect', focus: 'total ignores negative rows', phases: 1 };
const ADD_FIX = { op: 'add-relief', name: 'fix-total', product: 'calc', route: 'defect', focus: 'total ignores negative rows' };
const DROP_FIX = { op: 'drop', name: 'fix-total' };
const OTHER = { op: 'add-relief', name: 'other', product: 'calc', route: 'defect', focus: 'another harm' };
const DONE_TWO = [['P01', 'completed'], ['P02', 'completed']];
const ACTIVE = 'Relief: fix-total on calc (defect) - active';
const pending = (branch) => `Relief: fix-total on calc (defect) - pending until ${branch} lands on main`;

function withRepo(body) {
  const repo = queueRepo();
  try {
    body(repo);
  } finally {
    repo.cleanup();
  }
}

// `main` with Feature `export` on `calc`, its final Session in the reconciled spec, and `calc` waiting to plan P03.
function baseRepo(repo) {
  repo.queue({ features: [EXPORT] });
  repo.commit('queue: export');
  repo.session(SESSION, { tags: ['calc'] });
  repo.commit('docs: session');
  repo.land('calc', [SESSION], { next: 'plan P03', rows: [...DONE_TWO, ['P03', 'planned']] });
}

// Commits `fix-total` in the Feature Queue on the checked-out branch.
function holdRelief(repo) {
  repo.queue({ features: [EXPORT], relief: FIX });
  repo.commit('queue: relief');
}

const toMain = (repo) => repo.git('checkout', '-q', 'main');

// Cuts `workflow/calc-p03` from `main`, with `calc` mid-Phase in P03, and returns to `main`.
function openCalcBranch(repo) {
  repo.git('checkout', '-q', '-b', 'workflow/calc-p03', 'main');
  repo.plan('calc', { next: 'P03 S01', rows: [...DONE_TWO, ['P03', 'in progress']] });
  repo.phase('calc', 'P03', [['S01', 'build']]);
  repo.commit('work: calc P03');
  toMain(repo);
}

// Cuts `workflow/<slug>-p01` from `main` for a new Product `slug`, mid-Phase in P01, and returns to `main`.
function openProductBranch(repo, slug) {
  repo.git('checkout', '-q', '-b', `workflow/${slug}-p01`, 'main');
  repo.spec(slug, []);
  repo.commit(`docs(${slug}): spec`);
  repo.plan(slug, { next: 'P01 S01', rows: [['P01', 'in progress']] });
  repo.phase(slug, 'P01', [['S01', 'build']]);
  repo.commit(`work: ${slug} P01`);
  toMain(repo);
}

// Completes P01 on the checked-out `workflow/<slug>-p01`, lands it on `main` as one squash commit, and deletes it.
function landProductBranch(repo, slug) {
  repo.plan(slug, { next: 'done', rows: [['P01', 'completed']] });
  repo.commit(`docs(${slug}): P01 completed`);
  squashLand(repo, `workflow/${slug}-p01`);
}

function squashLand(repo, branch) {
  toMain(repo);
  repo.git('merge', '-q', '--squash', branch);
  repo.git('commit', '-q', '-m', `feat: land ${branch}`);
  repo.git('branch', '-q', '-D', branch);
}

function run(repo, command, changes) {
  const res = spawnSync(process.execPath, [SCRIPT, command], {
    cwd: repo.dir,
    input: JSON.stringify(changes),
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

function assertOk(repo, command, changes) {
  const res = run(repo, command, changes);
  assert.equal(res.status, 0, `${command} ${JSON.stringify(changes)}: exit code; stderr: ${res.stderr}`);
  return linesOf(res.stdout);
}

function statusLines(repo) {
  const res = repo.run(['status']);
  assert.equal(res.status, 0, `status exit code; stderr: ${res.stderr}`);
  return linesOf(res.stdout);
}

const reliefLines = (lines) => lines.filter((line) => line.startsWith('Relief:'));

const assertReliefLines = (lines, expected, label) =>
  assert.deepEqual(reliefLines(lines), expected, `${label}; output:\n${lines.join('\n')}`);

const reliefAt = (repo, rev) => JSON.parse(repo.git('show', `${rev}:${QUEUE_FILE}`)).relief;

// `apply` of a second Relief must be refused and change neither HEAD nor the file.
function assertReliefExists(repo, state) {
  const snap = () => ({ head: repo.git('rev-parse', 'HEAD'), file: readFileSync(join(repo.dir, QUEUE_FILE), 'utf8') });
  const before = snap();
  const res = run(repo, 'apply', [OTHER]);
  assert.equal(res.status, 3, `apply of a second Relief: exit code; stdout:\n${res.stdout}stderr: ${res.stderr}`);
  assert.equal(res.stderr, `queue: relief-exists: fix-total is ${state}; finish or drop it first.\n`);
  assert.equal(res.stdout, '');
  assert.deepEqual(snap(), before, 'a refused apply changed HEAD or the file');
}

// `calc-p03` and `report-p01` are cut before any Relief; `fix-total` is applied on `report-p01`, which lands.
function landedAddRepo(repo) {
  baseRepo(repo);
  openCalcBranch(repo);
  openProductBranch(repo, 'report');
  repo.git('checkout', '-q', 'workflow/report-p01');
  assertOk(repo, 'apply', [ADD_FIX]);
  landProductBranch(repo, 'report');
  assert.equal(reliefAt(repo, 'main')?.name, 'fix-total', 'setup: main holds fix-total');
  assert.equal(reliefAt(repo, 'workflow/calc-p03'), null, 'setup: calc-p03 holds no Relief');
}

// Branch `notes` changes only docs/n.md and is cut before `main` holds `fix-total`; `notes` is left checked out.
function notesRepo(repo) {
  baseRepo(repo);
  repo.git('checkout', '-q', '-b', 'notes');
  repo.write('docs/n.md', '# Notes\n');
  repo.commit('docs: notes');
  toMain(repo);
  holdRelief(repo);
  assertReliefLines(statusLines(repo), [ACTIVE], 'setup: fix-total is active on main');
  repo.git('checkout', '-q', 'notes');
  assert.equal(reliefAt(repo, 'HEAD'), null, 'setup: notes holds no Relief');
}

test('[R189-11] a Relief that landed with one branch is pending for an older open branch that lacks it', () => {
  withRepo((repo) => {
    landedAddRepo(repo);
    const line = pending('workflow/calc-p03');
    for (const branch of ['main', 'workflow/calc-p03']) {
      repo.git('checkout', '-q', branch);
      const lines = statusLines(repo);
      assertReliefLines(lines, [line], `status on ${branch}`);
      assert.equal(lines[lines.indexOf(line) + 1], 'Active: export', `status on ${branch}; output:\n${lines.join('\n')}`);
      assert.equal(lines.at(-1), 'Next: /pull-work calc', `status on ${branch}; output:\n${lines.join('\n')}`);
    }
  });
});

test('[R189-12] an older open branch that lacks main\'s pending Relief cannot add a second one', () => {
  withRepo((repo) => {
    landedAddRepo(repo);
    repo.git('checkout', '-q', 'workflow/calc-p03');
    assertReliefExists(repo, 'pending');
  });
});

test('[R189-13] a branch with no Phase work that lacks main\'s Relief shows it active and cannot add a second one', () => {
  withRepo((repo) => {
    notesRepo(repo);
    const lines = statusLines(repo);
    assertReliefLines(lines, [ACTIVE], 'status on notes');
    assert.deepEqual(lines.filter((line) => line.startsWith('Paused:')), ['Paused: export'], lines.join('\n'));
    assertReliefExists(repo, 'active');
  });
});

test('[R189-14] an older open retire branch leaves main\'s Relief pending', () => {
  withRepo((repo) => {
    baseRepo(repo);
    repo.git('branch', 'workflow/retire-aaa');
    holdRelief(repo);
    assert.equal(reliefAt(repo, 'workflow/retire-aaa'), null, 'setup: the retire branch holds no Relief');
    const lines = statusLines(repo);
    assert.equal(lines[0], 'Feature Queue: workflow/retire-aaa', `setup: the retire branch is read; output:\n${lines.join('\n')}`);
    assertReliefLines(lines, [pending('workflow/retire-aaa')], 'status on main');
  });
});

test('[R190-23] relief.mjs on a branch that lacks main\'s active Relief prints it', () => {
  withRepo((repo) => {
    notesRepo(repo);
    const res = repo.run(['calc'], { script: RELIEF_SCRIPT });
    assert.equal(res.status, 0, `relief.mjs exit code; stderr: ${res.stderr}`);
    assert.equal(res.stdout, '{"name":"fix-total","route":"defect","sessions":[]}\n');
  });
});

test('[R186-28] a Relief that another branch dropped and landed is not brought back by an older copy', () => {
  withRepo((repo) => {
    baseRepo(repo);
    holdRelief(repo);
    openCalcBranch(repo);
    openProductBranch(repo, 'report');
    repo.git('checkout', '-q', 'workflow/report-p01');
    assertOk(repo, 'apply', [DROP_FIX]);
    landProductBranch(repo, 'report');
    assert.equal(reliefAt(repo, 'main'), null, 'setup: main dropped fix-total');
    assert.equal(reliefAt(repo, 'workflow/calc-p03')?.name, 'fix-total', 'setup: calc-p03 holds the old copy');

    for (const branch of ['main', 'workflow/calc-p03']) {
      repo.git('checkout', '-q', branch);
      assertReliefLines(statusLines(repo), [], `status on ${branch}`);
    }
    assertOk(repo, 'preview', [OTHER]);
  });
});

test('[R186-29] a done Relief that was removed on main is not brought back by an older copy', () => {
  withRepo((repo) => {
    baseRepo(repo);
    holdRelief(repo);
    openProductBranch(repo, 'aaa');
    openProductBranch(repo, 'report');

    // The Relief's own Phase: cut from a main that holds it, completed, and landed.
    openCalcBranch(repo);
    repo.git('checkout', '-q', 'workflow/calc-p03');
    repo.plan('calc', { next: 'plan P04', rows: [...DONE_TWO, ['P03', 'completed'], ['P04', 'planned']] });
    repo.commit('docs(calc): P03 completed');
    squashLand(repo, 'workflow/calc-p03');

    repo.git('checkout', '-q', 'workflow/aaa-p01');
    repo.git('merge', '-q', '--no-ff', '--no-edit', 'main');
    assertOk(repo, 'apply', []);
    assert.equal(reliefAt(repo, 'HEAD'), null, 'setup: apply removed the done Relief');
    landProductBranch(repo, 'aaa');
    assert.equal(reliefAt(repo, 'main'), null, 'setup: main holds no Relief');
    assert.equal(reliefAt(repo, 'workflow/report-p01')?.name, 'fix-total', 'setup: report-p01 holds the old copy');

    const lines = statusLines(repo);
    assert.equal(lines[0], 'Feature Queue: workflow/report-p01', `setup: report-p01 is read; output:\n${lines.join('\n')}`);
    assertReliefLines(lines, [], 'status on main');
  });
});
