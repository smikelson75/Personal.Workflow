// P43 S17: on a branch that is behind `main` on the Relief, `drop` and `amend-relief` of it are refused in
// `queue.mjs preview` and `queue.mjs apply`, and work after `main` is merged in.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { linesOf, QUEUE_FILE, queueRepo, SCRIPT } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const ADD_FIX = { op: 'add-relief', name: 'fix-total', product: 'calc', route: 'defect', focus: 'total ignores negative rows' };
const DROP_FIX = { op: 'drop', name: 'fix-total' };
const DONE_TWO = [['P01', 'completed'], ['P02', 'completed']];
const CALC = 'workflow/calc-p03';

function withRepo(body) {
  const repo = queueRepo();
  try {
    body(repo);
  } finally {
    repo.cleanup();
  }
}

const checkout = (repo, branch) => repo.git('checkout', '-q', branch);

// `main` with Feature `export` on `calc`, its final Session in the reconciled spec, and `calc` waiting to plan P03.
function baseRepo(repo) {
  repo.queue({ features: [EXPORT] });
  repo.commit('queue: export');
  repo.session(SESSION, { tags: ['calc'] });
  repo.commit('docs: session');
  repo.land('calc', [SESSION], { next: 'plan P03', rows: [...DONE_TWO, ['P03', 'planned']] });
}

// Cuts `workflow/calc-p03` from `main`, with `calc` mid-Phase in P03, and returns to `main`.
function openCalcBranch(repo) {
  repo.git('checkout', '-q', '-b', CALC, 'main');
  repo.plan('calc', { next: 'P03 S01', rows: [...DONE_TWO, ['P03', 'in progress']] });
  repo.phase('calc', 'P03', [['S01', 'build']]);
  repo.commit('work: calc P03');
  checkout(repo, 'main');
}

// Cuts `workflow/<slug>-p01` from `main` for a new Product `slug`, mid-Phase in P01, and returns to `main`.
function openProductBranch(repo, slug) {
  repo.git('checkout', '-q', '-b', `workflow/${slug}-p01`, 'main');
  repo.spec(slug, []);
  repo.commit(`docs(${slug}): spec`);
  repo.plan(slug, { next: 'P01 S01', rows: [['P01', 'in progress']] });
  repo.phase(slug, 'P01', [['S01', 'build']]);
  repo.commit(`work: ${slug} P01`);
  checkout(repo, 'main');
}

// Lands `branch` on `main` as one squash commit, deletes it, and leaves `main` checked out.
function squashLand(repo, branch) {
  checkout(repo, 'main');
  repo.git('merge', '-q', '--squash', branch);
  repo.git('commit', '-q', '-m', `feat: land ${branch}`);
  repo.git('branch', '-q', '-D', branch);
}

// On `workflow/report-p01`: applies `changes` when there are any, completes P01, and lands the branch.
function landReport(repo, changes) {
  checkout(repo, 'workflow/report-p01');
  if (changes.length > 0) assertOk(repo, 'apply', changes);
  repo.plan('report', { next: 'done', rows: [['P01', 'completed']] });
  repo.commit('docs(report): P01 completed');
  squashLand(repo, 'workflow/report-p01');
}

function run(repo, command, changes) {
  const res = spawnSync(process.execPath, [SCRIPT, command], {
    cwd: repo.dir,
    input: JSON.stringify(changes),
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

// The output lines of a run that must exit 0.
function assertOk(repo, command, changes) {
  const res = run(repo, command, changes);
  assert.equal(res.status, 0, `${command} ${JSON.stringify(changes)}: exit code; stderr: ${res.stderr}`);
  return linesOf(res.stdout);
}

const queueAt = (repo, rev) => JSON.parse(repo.git('show', `${rev}:${QUEUE_FILE}`));

// `workflow/calc-p03` and `workflow/report-p01` are cut before any Relief; `fix-total` lands with `report-p01`.
// `beforeLanding` runs while both branches are open. Leaves `workflow/calc-p03` checked out.
function lacksRepo(repo, beforeLanding = () => {}) {
  baseRepo(repo);
  openCalcBranch(repo);
  openProductBranch(repo, 'report');
  beforeLanding();
  landReport(repo, [ADD_FIX]);
  assert.equal(queueAt(repo, 'main').relief?.name, 'fix-total', 'setup: main holds fix-total');
  assert.equal(queueAt(repo, CALC).relief, null, 'setup: calc-p03 holds no Relief');
  checkout(repo, CALC);
}

function statusLines(repo) {
  const res = repo.run(['status']);
  assert.equal(res.status, 0, `status exit code; stderr: ${res.stderr}`);
  return linesOf(res.stdout);
}

const reliefLines = (repo) => statusLines(repo).filter((line) => line.startsWith('Relief:'));

const mergeMain = (repo) => repo.git('merge', '-q', '--no-ff', '--no-edit', 'main');

test('[R189-16] after main is merged in, the same drop commits on the branch', () => {
  withRepo((repo) => {
    lacksRepo(repo);
    mergeMain(repo);
    const merged = repo.git('rev-parse', 'HEAD');
    assertOk(repo, 'apply', [DROP_FIX]);
    assert.equal(repo.git('rev-parse', '--abbrev-ref', 'HEAD'), CALC);
    assert.equal(repo.git('rev-parse', 'HEAD~1'), merged);
    assert.equal(repo.git('log', '-1', '--format=%s'), 'docs(workflow): update feature queue');
    assert.equal(queueAt(repo, 'HEAD').relief, null);
    assert.deepEqual(reliefLines(repo), []);
  });
});
