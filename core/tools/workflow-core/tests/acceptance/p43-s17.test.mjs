// P43 S17: on a branch that is behind `main` on the Relief, `drop` and `amend-relief` of it are refused in
// `queue.mjs preview` and `queue.mjs apply`, and work after `main` is merged in.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { linesOf, QUEUE_FILE, queueRepo, SCRIPT } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const FIX = { name: 'fix-total', product: 'calc', route: 'defect', focus: 'total ignores negative rows', phases: 1 };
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

// Commits `fix-total` in the Feature Queue on `main`.
function holdRelief(repo) {
  repo.queue({ features: [EXPORT], relief: FIX });
  repo.commit('queue: relief');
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

// `preview` and `apply` must exit 3 with exactly `line`, and change neither HEAD nor the file.
function assertRefused(repo, changes, line) {
  const snap = () => ({ head: repo.git('rev-parse', 'HEAD'), file: readFileSync(join(repo.dir, QUEUE_FILE), 'utf8') });
  const before = snap();
  for (const command of ['preview', 'apply']) {
    const label = `${command} ${JSON.stringify(changes)}`;
    const res = run(repo, command, changes);
    assert.equal(res.status, 3, `${label}: exit code; stdout:\n${res.stdout}stderr: ${res.stderr}`);
    assert.deepEqual(linesOf(res.stderr), [line], label);
    assert.equal(res.stdout, '', label);
    assert.deepEqual(snap(), before, `${label} changed HEAD or the file`);
  }
}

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

// `main` holds `fix-total` before both branches are cut; `report-p01` applies `changes` and lands.
// Leaves `workflow/calc-p03` checked out.
function holdsRepo(repo, changes, beforeLanding = () => {}) {
  baseRepo(repo);
  holdRelief(repo);
  openCalcBranch(repo);
  openProductBranch(repo, 'report');
  beforeLanding();
  landReport(repo, changes);
  assert.equal(queueAt(repo, CALC).relief?.name, 'fix-total', 'setup: calc-p03 holds fix-total');
  checkout(repo, CALC);
}

// `workflow/aaa-p01` is cut before `main` holds `fix-total`, whose own Phase then lands, so it is done but still in
// the file of `main`. Leaves `workflow/aaa-p01` checked out.
function doneOnMainRepo(repo) {
  baseRepo(repo);
  openProductBranch(repo, 'aaa');
  holdRelief(repo);
  openCalcBranch(repo);
  checkout(repo, CALC);
  repo.plan('calc', { next: 'plan P04', rows: [...DONE_TWO, ['P03', 'completed'], ['P04', 'planned']] });
  repo.commit('docs(calc): P03 completed');
  squashLand(repo, CALC);
  assert.equal(queueAt(repo, 'main').relief?.name, 'fix-total', 'setup: the file of main still holds fix-total');
  checkout(repo, 'workflow/aaa-p01');
  assert.equal(queueAt(repo, 'HEAD').relief, null, 'setup: aaa-p01 holds no Relief');
  assert.deepEqual(reliefLines(repo), [], 'setup: fix-total is done');
}

function statusLines(repo) {
  const res = repo.run(['status']);
  assert.equal(res.status, 0, `status exit code; stderr: ${res.stderr}`);
  return linesOf(res.stdout);
}

const reliefLines = (repo) => statusLines(repo).filter((line) => line.startsWith('Relief:'));

const ADD_OTHER = { op: 'add-relief', name: 'other', product: 'calc', route: 'defect', focus: 'another harm' };
const amend = (name, fields) => ({ op: 'amend-relief', name, ...fields });
const behind = (name, branch = CALC) => `queue: relief-behind-main: ${name}: merge main into ${branch}, then rerun.`;
const mergeMain = (repo) => repo.git('merge', '-q', '--no-ff', '--no-edit', 'main');

test('[R189-15] drop of a Relief that only main holds is refused on a branch that is behind', () => {
  withRepo((repo) => {
    lacksRepo(repo);
    assertRefused(repo, [DROP_FIX], behind('fix-total'));
  });
});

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

test('[R189-17] a refused amend-relief on a branch that is behind writes no other change of the array', () => {
  withRepo((repo) => {
    lacksRepo(repo);
    const changes = [{ op: 'amend-feature', name: 'export', focus: 'new focus' }, amend('fix-total', { focus: 'x' })];
    assertRefused(repo, changes, behind('fix-total'));
  });
});

test('[R189-18] phases of an older copy cannot be raised until main is merged in', () => {
  withRepo((repo) => {
    holdsRepo(repo, [amend('fix-total', { phases: 2 })]);
    assert.equal(queueAt(repo, 'main').relief.phases, 2, 'setup: main holds phases 2');
    assert.equal(queueAt(repo, CALC).relief.phases, 1, 'setup: calc-p03 holds phases 1');
    for (const phases of [2, 3]) assertRefused(repo, [amend('fix-total', { phases })], behind('fix-total'));
    mergeMain(repo);
    assertOk(repo, 'apply', [amend('fix-total', { phases: 3 })]);
    assert.equal(queueAt(repo, 'HEAD').relief.phases, 3);
  });
});

test('[R189-19] an old copy of a Relief that main dropped cannot be amended or dropped', () => {
  withRepo((repo) => {
    holdsRepo(repo, [DROP_FIX]);
    assert.equal(queueAt(repo, 'main').relief, null, 'setup: main dropped fix-total');
    for (const change of [amend('fix-total', { focus: 'x' }), DROP_FIX]) assertRefused(repo, [change], behind('fix-total'));
    assert.deepEqual(reliefLines(repo), []);
  });
});

test('[R189-20] when main replaced the Relief, both names are refused and an unknown one stays unknown', () => {
  withRepo((repo) => {
    holdsRepo(repo, [DROP_FIX, ADD_OTHER]);
    assert.equal(queueAt(repo, 'main').relief?.name, 'other', 'setup: main holds other');
    for (const name of ['fix-total', 'other']) {
      for (const change of [{ op: 'drop', name }, amend(name, { focus: 'x' })]) assertRefused(repo, [change], behind(name));
    }
    assertRefused(repo, [{ op: 'drop', name: 'ghost' }], 'queue: unknown-entry: ghost');
    assert.deepEqual(reliefLines(repo), [`Relief: other on calc (defect) - pending until ${CALC} lands on main`]);
  });
});

test('[R189-21] a branch that holds the same Relief as main is not behind when only other files moved', () => {
  withRepo((repo) => {
    holdsRepo(repo, []);
    assert.deepEqual(queueAt(repo, 'main').relief, FIX, 'setup: main holds the same value');
    const before = repo.git('rev-parse', 'HEAD');
    assertOk(repo, 'apply', [DROP_FIX]);
    assert.equal(repo.git('rev-parse', `${CALC}~1`), before);
    assert.equal(queueAt(repo, CALC).relief, null);
  });
});

test('[R189-22] drop of a done Relief that main still holds is refused on a branch that is behind', () => {
  withRepo((repo) => {
    doneOnMainRepo(repo);
    assertRefused(repo, [DROP_FIX], behind('fix-total', 'workflow/aaa-p01'));
  });
});

test('[R189-23] a name that a Feature in the branch\'s file has means that Feature', () => {
  withRepo((repo) => {
    lacksRepo(repo, () => {
      checkout(repo, CALC);
      assertOk(repo, 'apply', [{ op: 'add-feature', name: 'fix-total', products: ['calc'], focus: 'better totals' }]);
    });
    assert.deepEqual(queueAt(repo, CALC).features.map((f) => f.name), ['export', 'fix-total'], 'setup: calc-p03 holds both Features');
    assertRefused(repo, [amend('fix-total', { focus: 'x' })], 'queue: unknown-entry: fix-total');
    assertOk(repo, 'apply', [DROP_FIX]);
    assert.deepEqual(queueAt(repo, 'HEAD').features, [EXPORT]);
  });
});

test('[R189-24] a Relief that the same array added can be amended on a branch that is behind', () => {
  withRepo((repo) => {
    holdsRepo(repo, [DROP_FIX]);
    assertOk(repo, 'apply', [ADD_OTHER, amend('other', { phases: 2 })]);
    const { relief } = queueAt(repo, 'HEAD');
    assert.equal(relief.name, 'other');
    assert.equal(relief.phases, 2);
  });
});

test('[R189-25] a branch that changed the Relief itself is not behind and amends its own version', () => {
  withRepo((repo) => {
    holdsRepo(repo, [amend('fix-total', { focus: 'theirs' })], () => {
      checkout(repo, CALC);
      assertOk(repo, 'apply', [amend('fix-total', { focus: 'mine' })]);
    });
    assert.equal(queueAt(repo, 'main').relief.focus, 'theirs', 'setup: main holds its own change');
    assertOk(repo, 'apply', [amend('fix-total', { focus: 'mine too' })]);
    assert.equal(queueAt(repo, CALC).relief.focus, 'mine too');
  });
});
