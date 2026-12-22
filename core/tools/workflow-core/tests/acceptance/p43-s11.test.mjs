// P43 S11: an Entry that is dropped and added again under the same name is a new Entry, in `queue.mjs preview`,
// `queue.mjs apply`, and `queue.mjs status`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { linesOf, NEXT_ALL_DONE, QUEUE_FILE, queueRepo, SCRIPT } from '../support/queue-repo.mjs';

const S1 = 'context-2026-12-01-0900.md';
const S2 = 'context-2026-12-21-0900.md';
const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const RELIEF = { name: 'fix-total', product: 'calc', route: 'defect', focus: 'total ignores negative rows', phases: 1 };

const DROP_RELIEF = { op: 'drop', name: 'fix-total' };
const ADD_AGAIN = { op: 'add-relief', name: 'fix-total', product: 'calc', route: 'defect', focus: 'again' };
const READD = [DROP_RELIEF, ADD_AGAIN];
const DROP_EXPORT = { op: 'drop', name: 'export' };
const ADD_EXPORT = { op: 'add-feature', name: 'export', products: ['report'], focus: 'new' };

const ACTIVE_LINE = 'Relief: fix-total on calc (defect) - active';
const BUG_NEXT = 'Next: /work-planner calc bug: again';
const pendingLine = (branch) => `Relief: fix-total on calc (defect) - pending until ${branch} lands on main`;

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

function statusLines(repo) {
  const res = repo.run(['status']);
  assert.equal(res.status, 0, `status exit code; stderr: ${res.stderr}`);
  return linesOf(res.stdout);
}

const committedQueue = (repo) => JSON.parse(repo.git('show', `HEAD:${QUEUE_FILE}`));

// The lines that start with `prefix`, so that a failed comparison shows what was printed.
const starting = (lines, prefix) => lines.filter((line) => line.startsWith(prefix));

const assertRelief = (lines, expected, label) =>
  assert.deepEqual(starting(lines, 'Relief:'), expected, `${label}; output:\n${lines.join('\n')}`);

// The `## Phases` rows of the calc Plan: P01 to P<completed> are completed, and one more Phase has the status `last`.
function rows(completed, last = 'planned') {
  const done = Array.from({ length: completed }, (_, i) => [`P0${i + 1}`, 'completed']);
  return [...done, [`P0${completed + 1}`, last]];
}

// `main` with the Feature `export`, its Session in the reconciled spec, and `calc` at `Next: plan P03`.
function baseRepo(repo) {
  repo.queue({ features: [EXPORT] });
  repo.commit('queue: export');
  repo.session(S1, { tags: ['calc'] });
  repo.commit('docs: session');
  repo.land('calc', [S1], { next: 'plan P03', rows: rows(2) });
}

// Commits the Relief in the Feature Queue on the checked-out branch.
function holdRelief(repo, relief = RELIEF) {
  repo.queue({ features: [EXPORT], relief });
  repo.commit('queue: relief');
}

// One commit in which the calc Plan holds `completed` completed Phases and waits to plan the next one.
function completePhases(repo, completed) {
  repo.plan('calc', { next: `plan P0${completed + 1}`, rows: rows(completed) });
  repo.commit(`docs(calc): P0${completed} completed`);
}

// A `fix-total` that `main` held before P03 landed there, so it is done and still in the file.
function doneReliefRepo(repo) {
  baseRepo(repo);
  holdRelief(repo);
  completePhases(repo, 3);
  assertRelief(statusLines(repo), [], 'setup: fix-total is done');
  assert.equal(committedQueue(repo).relief?.name, 'fix-total', 'setup: the done Relief is still in the file');
}

// Checks out `branch` with the calc Phase `P0<phase>` open.
function openCalcBranch(repo, branch, phase) {
  repo.git('checkout', '-q', '-b', branch);
  repo.plan('calc', { next: `P0${phase} S01`, rows: rows(phase - 1, 'in progress') });
  repo.phase('calc', `P0${phase}`, [['S01', 'build']]);
  repo.commit(`work: P0${phase}`);
}

// Lands `branch` on `main` as one squash commit and deletes it.
function squashLand(repo, branch) {
  repo.git('checkout', '-q', 'main');
  repo.git('merge', '-q', '--squash', branch);
  repo.git('commit', '-q', '-m', `feat: land ${branch}`);
  repo.git('branch', '-q', '-D', branch);
}

// A repository on `main` with the done Feature `export`, still in the file.
function doneFeatureRepo(repo) {
  repo.queue({ features: [EXPORT] });
  repo.commit('queue: export');
  repo.session(S1, { tags: ['calc'] });
  repo.commit('docs: session');
  repo.land('calc', [S1], { next: 'done', rows: [['P01', 'completed'], ['P02', 'completed']] });
  const lines = statusLines(repo);
  assert.equal(lines.at(-1), NEXT_ALL_DONE, `setup: export is done; output:\n${lines.join('\n')}`);
  assert.equal(committedQueue(repo).features[0]?.name, 'export', 'setup: the done Feature is still in the file');
}

function withRepo(body) {
  const repo = queueRepo();
  try {
    body(repo);
  } finally {
    repo.cleanup();
  }
}

test('[R191-27] a done Relief dropped and added again in one array is a new active Relief, in preview and apply', () => {
  withRepo((repo) => {
    doneReliefRepo(repo);
    for (const command of ['preview', 'apply']) {
      const out = assertOk(repo, command, READD);
      assertRelief(out, [ACTIVE_LINE], command);
      assert.equal(out.at(-1), BUG_NEXT, `${command}; output:\n${out.join('\n')}`);
    }
    const { relief } = committedQueue(repo);
    assert.equal(relief?.focus, 'again');
    assert.equal(relief?.phases, 1);
  });
});

test('[R191-28] an active Relief dropped and added again does not keep the Phase that already landed', () => {
  withRepo((repo) => {
    baseRepo(repo);
    holdRelief(repo, { ...RELIEF, phases: 2 });
    completePhases(repo, 3);
    assertRelief(statusLines(repo), [ACTIVE_LINE], 'setup: fix-total is active');

    assertOk(repo, 'apply', READD);
    const { relief } = committedQueue(repo);
    assert.equal(relief?.focus, 'again', `committed relief: ${JSON.stringify(relief)}`);
    assert.equal(relief?.phases, 1);
    assertRelief(statusLines(repo), [ACTIVE_LINE], 'status after apply');
  });
});

test('[R191-29] a done Relief dropped and added again on an open Working Branch is committed and pending', () => {
  withRepo((repo) => {
    doneReliefRepo(repo);
    openCalcBranch(repo, 'workflow/calc-p04', 4);

    const out = assertOk(repo, 'apply', READD);
    const { relief } = committedQueue(repo);
    assert.equal(relief?.focus, 'again', `committed relief: ${JSON.stringify(relief)}`);
    assertRelief(out, [pendingLine('workflow/calc-p04')], 'apply');
  });
});

test('[R190-20] a Relief dropped and added again on a branch does not count the Phase that lands with it', () => {
  const variants = [
    { label: 'old Relief done', build: doneReliefRepo, phase: 4 },
    {
      label: 'old Relief active',
      build: (repo) => {
        baseRepo(repo);
        holdRelief(repo);
        assertRelief(statusLines(repo), [ACTIVE_LINE], 'setup: fix-total is active');
      },
      phase: 3,
    },
  ];
  for (const { label, build, phase } of variants) {
    withRepo((repo) => {
      const branch = `workflow/calc-p0${phase}`;
      build(repo);
      openCalcBranch(repo, branch, phase);
      assertOk(repo, 'apply', [DROP_RELIEF]);
      assertOk(repo, 'apply', [ADD_AGAIN]);
      completePhases(repo, phase);
      squashLand(repo, branch);

      const lines = statusLines(repo);
      assertRelief(lines, [ACTIVE_LINE], label);
      assert.deepEqual(starting(lines, 'Paused:'), ['Paused: export'], `${label}; output:\n${lines.join('\n')}`);
    });
  }
});

test('[R190-21] a change Relief added again under a dropped name does not keep the old Sessions', () => {
  const changeLine = 'Relief: fix-total on calc (change) - active';
  withRepo((repo) => {
    baseRepo(repo);
    holdRelief(repo, { ...RELIEF, route: 'change' });
    repo.session(S2, { tags: ['calc'] });
    repo.commit('docs: relief session');
    const before = statusLines(repo);
    assert.equal(before[before.indexOf(changeLine) + 1], '- calc: needs spec (Next: plan P03)', `setup: ${before.join('\n')}`);

    const out = assertOk(repo, 'apply', [DROP_RELIEF, { ...ADD_AGAIN, route: 'change' }]);
    assertRelief(out, [changeLine], 'apply');
    assert.equal(out[out.indexOf(changeLine) + 1], '- calc: needs session (Next: plan P03)', out.join('\n'));
    assert.equal(out.at(-1), 'Next: /brain-storm again - Relief fix-total, Product: calc, one Phase only', out.join('\n'));
  });
});

test('[R190-22] a re-added Relief with phases 2 is still active after 1 new completed Phase', () => {
  withRepo((repo) => {
    doneReliefRepo(repo);
    const out = assertOk(repo, 'apply', [...READD, { op: 'amend-relief', name: 'fix-total', phases: 2 }]);
    assertRelief(out, [ACTIVE_LINE], 'setup: apply');
    assert.equal(committedQueue(repo).relief?.phases, 2, 'setup: phases');

    completePhases(repo, 4);
    assertRelief(statusLines(repo), [ACTIVE_LINE], 'status after 1 new completed Phase');
  });
});

test('[R188-13] a done Feature dropped and added again in one array is a new active Feature', () => {
  withRepo((repo) => {
    doneFeatureRepo(repo);
    const out = assertOk(repo, 'apply', [DROP_EXPORT, ADD_EXPORT]);
    assert.deepEqual(starting(out, 'Active:'), ['Active: export'], out.join('\n'));
    assert.deepEqual(starting(out, '- report:'), ['- report: needs session (new Product)'], out.join('\n'));
  });
});

test('[R186-27] a done Feature dropped and added again on a branch is active after the squash landing', () => {
  withRepo((repo) => {
    doneFeatureRepo(repo);
    const branch = 'workflow/aaa-p01';
    repo.git('checkout', '-q', '-b', branch);
    repo.spec('aaa', []);
    repo.commit('docs(aaa): spec');
    repo.plan('aaa', { next: 'P01 S01', rows: [['P01', 'in progress']] });
    repo.phase('aaa', 'P01', [['S01', 'build']]);
    repo.commit('work: P01');
    assertOk(repo, 'apply', [DROP_EXPORT]);
    assertOk(repo, 'apply', [ADD_EXPORT]);
    squashLand(repo, branch);

    const lines = statusLines(repo);
    assert.deepEqual(starting(lines, 'Active:'), ['Active: export'], lines.join('\n'));
  });
});
