// Locked unit suite for the Relief change cases of P43 S05, S11, S12, S17, and S18, over an in-memory repository.
// A `preview` or `apply` run of `queue.mjs` is `checkedChanges`, then `statusResult` for the lines that it prints.
import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryRepo } from '../support/queue-memory.mjs';
import { NEXT_ALL_DONE, QUEUE_FILE } from '../support/queue-repo.mjs';

const core = await import('../../../../skills/queue/scripts/queue-live-core.mjs').catch(() => ({}));

const SUBJECT = 'docs(workflow): update feature queue';
const S1 = 'context-2026-12-01-0900.md';
const S2 = 'context-2026-12-21-0900.md';
const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const FOCUS = 'total ignores negative rows';
const FIX = { name: 'fix-total', product: 'calc', route: 'defect', focus: FOCUS, phases: 1 };
const ADD_FIX = { op: 'add-relief', name: 'fix-total', product: 'calc', route: 'defect', focus: FOCUS };
const DROP_FIX = { op: 'drop', name: 'fix-total' };
const DONE_TWO = [
  ['P01', 'completed'],
  ['P02', 'completed'],
];
const CALC = 'workflow/calc-p03';
const ACTIVE_LINE = 'Relief: fix-total on calc (defect) - active';
const pendingLine = (branch) => `Relief: fix-total on calc (defect) - pending until ${branch} lands on main`;

// The checks of the changes against the queue of the working tree.
function check(repo, changes) {
  const current = repo.port.read(QUEUE_FILE);
  const input = JSON.stringify(changes);
  return core.checkedChanges(repo.port, current, () => input);
}

// The status lines of the queue `queueText`, or of the working tree's queue with none. The exit code must be 0.
function statusLines(repo, queueText) {
  const got = core.statusResult(repo.port, { queueText });
  assert.equal(got.code, 0, `status exit code; lines: ${got.lines.join('\n')}`);
  return got.lines;
}

// The checked changes, which must not be refused.
function accepted(repo, changes) {
  const checked = check(repo, changes);
  assert.equal(checked.ok, true, `${JSON.stringify(changes)}: refused: ${JSON.stringify(checked)}`);
  return checked;
}

// The lines that `preview` prints after its first line.
function previewOk(repo, changes) {
  const { newText } = accepted(repo, changes);
  return statusLines(repo, newText);
}

// Commits the new queue on the checked-out branch, and returns the lines that `apply` prints after its first line.
function applyOk(repo, changes) {
  const { newText, current } = accepted(repo, changes);
  if (newText !== current) {
    repo.write(QUEUE_FILE, newText);
    repo.commit(SUBJECT);
  }
  return statusLines(repo);
}

const snapshot = (repo) => ({ head: repo.hash(), file: repo.port.read(QUEUE_FILE) });

// The changes must be refused with exit 3 and exactly `line`, and leave HEAD and the queue text as they were.
function assertRefused(repo, command, changes, line) {
  const label = `${command} ${JSON.stringify(changes)}`;
  const before = snapshot(repo);
  const got = check(repo, changes);
  assert.equal(got.code, 3, `${label}: exit code; result: ${JSON.stringify(got)}`);
  assert.deepEqual(got.lines, [line], label);
  assert.deepEqual(snapshot(repo), before, `${label} changed HEAD or the file`);
}

const queueAt = (repo, rev) => JSON.parse(repo.show(rev, QUEUE_FILE));

const committedQueue = (repo) => queueAt(repo, 'HEAD');

// The lines that start with `prefix`, so that a failed comparison shows what was printed.
const starting = (lines, prefix) => lines.filter((line) => line.startsWith(prefix));

const assertRelief = (lines, expected, label) =>
  assert.deepEqual(starting(lines, 'Relief:'), expected, `${label}; output:\n${lines.join('\n')}`);

const reliefLines = (repo) => starting(statusLines(repo), 'Relief:');

const checkout = (repo, branch) => repo.checkout(branch);

// `main` with the Feature `export`, its Session in the reconciled spec, and `calc` at `Next: plan P03`.
function baseRepo(session) {
  const repo = memoryRepo();
  repo.queue({ features: [EXPORT] });
  repo.commit('queue: export');
  repo.session(session, { tags: ['calc'] });
  repo.commit('docs: session');
  repo.land('calc', [session], { next: 'plan P03', rows: [...DONE_TWO, ['P03', 'planned']] });
  return repo;
}

// Commits the Relief in the Feature Queue on the checked-out branch.
function holdRelief(repo, relief = FIX) {
  repo.queue({ features: [EXPORT], relief });
  repo.commit('queue: relief');
}

// Cuts `workflow/calc-p03` from `main`, with `calc` mid-Phase in P03, and returns to `main`.
function openCalcBranch(repo) {
  repo.branch(CALC, 'main');
  checkout(repo, CALC);
  repo.plan('calc', { next: 'P03 S01', rows: [...DONE_TWO, ['P03', 'in progress']] });
  repo.phase('calc', 'P03', [['S01', 'build']]);
  repo.commit('work: calc P03');
  checkout(repo, 'main');
}

// Cuts `workflow/<slug>-p01` from `main` for a new Product `slug`, mid-Phase in P01, and returns to `main`.
function openProductBranch(repo, slug) {
  repo.branch(`workflow/${slug}-p01`, 'main');
  checkout(repo, `workflow/${slug}-p01`);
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
  repo.squash(branch, `feat: land ${branch}`);
  repo.deleteBranch(branch);
}

// Completes P01 on the checked-out `workflow/<slug>-p01` and lands it.
function landProductBranch(repo, slug) {
  repo.plan(slug, { next: 'done', rows: [['P01', 'completed']] });
  repo.commit(`docs(${slug}): P01 completed`);
  squashLand(repo, `workflow/${slug}-p01`);
}

// Completes P03 on the checked-out `workflow/calc-p03` and lands it.
function landCalcBranch(repo) {
  repo.plan('calc', { next: 'plan P04', rows: [...DONE_TWO, ['P03', 'completed'], ['P04', 'planned']] });
  repo.commit('docs(calc): P03 completed');
  squashLand(repo, CALC);
}

// Moved from acceptance/p43-s05.test.mjs.
{
  const RELIEF = FIX;
  const ADD = ADD_FIX;

  // A `fix-total` that `main` held before P03 landed there, so it is done.
  function doneReliefRepo() {
    const repo = baseRepo(S1);
    holdRelief(repo);
    repo.plan('calc', {
      next: 'plan P04',
      rows: [...DONE_TWO, ['P03', 'completed'], ['P04', 'planned']],
    });
    repo.commit('feat: land P03');
    return repo;
  }

  function activeReliefRepo() {
    const repo = baseRepo(S1);
    holdRelief(repo);
    return repo;
  }

  test('[R191-25] apply removes a done Relief, lets a new one replace it, and refuses its name again', () => {
    const removed = doneReliefRepo();
    const before = removed.hash();
    applyOk(removed, []);
    assert.deepEqual(committedQueue(removed), { features: [EXPORT], relief: null });
    assert.equal(removed.port.firstParents('main')[1], before);

    const replaced = doneReliefRepo();
    const out = applyOk(replaced, [{ ...ADD, name: 'other' }]);
    assert.deepEqual(committedQueue(replaced), { features: [EXPORT], relief: { ...RELIEF, name: 'other' } });
    assert.ok(out.includes('Relief: other on calc (defect) - active'), out.join('\n'));
    const shown = statusLines(replaced);
    assert.ok(shown.includes('Relief: other on calc (defect) - active'), shown.join('\n'));

    assertRefused(doneReliefRepo(), 'apply', [ADD], 'queue: duplicate-name: fix-total');
  });

  test('[R190-13] amend-relief to the change route gives the brain-storm command', () => {
    const repo = activeReliefRepo();
    const out = applyOk(repo, [{ op: 'amend-relief', name: 'fix-total', route: 'change' }]);
    assert.deepEqual(committedQueue(repo).relief, { ...RELIEF, route: 'change' });
    assert.equal(
      out.at(-1),
      'Next: /brain-storm total ignores negative rows - Relief fix-total, Product: calc, one Phase only',
      out.join('\n'),
    );
  });

  test('[R190-14] amend-relief raises phases of a done Relief by exactly 1 and makes it active again', () => {
    const repo = doneReliefRepo();
    applyOk(repo, [{ op: 'amend-relief', name: 'fix-total', phases: 2 }]);
    assert.deepEqual(committedQueue(repo).relief, { ...RELIEF, phases: 2 });
    const shown = statusLines(repo);
    assert.ok(shown.includes(ACTIVE_LINE), shown.join('\n'));
    assert.ok(shown.includes('Paused: export'), shown.join('\n'));

    for (const phases of [1, 3]) {
      assertRefused(
        doneReliefRepo(),
        'apply',
        [{ op: 'amend-relief', name: 'fix-total', phases }],
        'queue: invalid-change: changes[0].phases is not 2, one more than now',
      );
    }
  });

  test('[R191-26] preview refuses each badly formed Relief change with its own detail', () => {
    const noRoute = { ...ADD };
    delete noRoute.route;
    const additions = [
      [noRoute, 'changes[0].route is missing'],
      [{ ...ADD, phases: 2 }, 'changes[0] has extra field phases'],
      [{ ...ADD, route: 'urgent' }, 'changes[0].route is not defect or change'],
      [{ ...ADD, product: 'Calc' }, 'changes[0].product is not a Product slug'],
      [{ ...ADD, focus: '' }, 'changes[0].focus is not one non-empty line'],
    ];
    const amendments = [
      [{ op: 'amend-relief', name: 'fix-total' }, 'changes[0] changes nothing'],
      [{ op: 'amend-relief', name: 'fix-total', phases: 0 }, 'changes[0].phases is not an integer of 1 or more'],
    ];
    // An add runs with no Relief in the file, and an amend with one, so each change has one fault.
    for (const [repo, cases] of [
      [baseRepo(S1), additions],
      [activeReliefRepo(), amendments],
    ]) {
      for (const [change, detail] of cases) {
        assertRefused(repo, 'preview', [change], `queue: invalid-change: ${detail}`);
      }
    }
  });

  test('[R188-11] a Relief change names only the Relief, its name is unique, and drop ends it', () => {
    const repo = activeReliefRepo();
    for (const name of ['export', 'ghost']) {
      assertRefused(repo, 'preview', [{ op: 'amend-relief', name, focus: 'totals' }], `queue: unknown-entry: ${name}`);
    }
    const out = previewOk(repo, [DROP_FIX]);
    assert.ok(out.includes('Active: export'), out.join('\n'));
    assert.ok(!out.some((line) => line.startsWith('Relief:')), out.join('\n'));

    assertRefused(baseRepo(S1), 'preview', [{ ...ADD, name: 'export' }], 'queue: duplicate-name: export');
  });
}

// Moved from acceptance/p43-s11.test.mjs.
{
  const RELIEF = FIX;
  const DROP_RELIEF = DROP_FIX;
  const ADD_AGAIN = { op: 'add-relief', name: 'fix-total', product: 'calc', route: 'defect', focus: 'again' };
  const READD = [DROP_RELIEF, ADD_AGAIN];
  const DROP_EXPORT = { op: 'drop', name: 'export' };
  const ADD_EXPORT = { op: 'add-feature', name: 'export', products: ['report'], focus: 'new' };
  const BUG_NEXT = 'Next: /work-planner calc bug: again';

  // The `## Phases` rows of the calc Plan: P01 to P<completed> are completed, and one more Phase has the status `last`.
  function rows(completed, last = 'planned') {
    const done = Array.from({ length: completed }, (_, i) => [`P0${i + 1}`, 'completed']);
    return [...done, [`P0${completed + 1}`, last]];
  }

  // One commit in which the calc Plan holds `completed` completed Phases and waits to plan the next one.
  function completePhases(repo, completed) {
    repo.plan('calc', { next: `plan P0${completed + 1}`, rows: rows(completed) });
    repo.commit(`docs(calc): P0${completed} completed`);
  }

  // A `fix-total` that `main` held before P03 landed there, so it is done and still in the file.
  function doneReliefRepo() {
    const repo = baseRepo(S1);
    holdRelief(repo);
    completePhases(repo, 3);
    assertRelief(statusLines(repo), [], 'setup: fix-total is done');
    assert.equal(committedQueue(repo).relief?.name, 'fix-total', 'setup: the done Relief is still in the file');
    return repo;
  }

  // Checks out `branch` with the calc Phase `P0<phase>` open.
  function openPhaseBranch(repo, branch, phase) {
    repo.branch(branch);
    checkout(repo, branch);
    repo.plan('calc', { next: `P0${phase} S01`, rows: rows(phase - 1, 'in progress') });
    repo.phase('calc', `P0${phase}`, [['S01', 'build']]);
    repo.commit(`work: P0${phase}`);
  }

  // A repository on `main` with the done Feature `export`, still in the file.
  function doneFeatureRepo() {
    const repo = memoryRepo();
    repo.queue({ features: [EXPORT] });
    repo.commit('queue: export');
    repo.session(S1, { tags: ['calc'] });
    repo.commit('docs: session');
    repo.land('calc', [S1], { next: 'done', rows: DONE_TWO });
    const lines = statusLines(repo);
    assert.equal(lines.at(-1), NEXT_ALL_DONE, `setup: export is done; output:\n${lines.join('\n')}`);
    assert.equal(committedQueue(repo).features[0]?.name, 'export', 'setup: the done Feature is still in the file');
    return repo;
  }

  test('[R191-27] a done Relief dropped and added again in one array is a new active Relief, in preview and apply', () => {
    const repo = doneReliefRepo();
    for (const [command, runOk] of [
      ['preview', previewOk],
      ['apply', applyOk],
    ]) {
      const out = runOk(repo, READD);
      assertRelief(out, [ACTIVE_LINE], command);
      assert.equal(out.at(-1), BUG_NEXT, `${command}; output:\n${out.join('\n')}`);
    }
    const { relief } = committedQueue(repo);
    assert.equal(relief?.focus, 'again');
    assert.equal(relief?.phases, 1);
  });

  test('[R191-28] an active Relief dropped and added again does not keep the Phase that already landed', () => {
    const repo = baseRepo(S1);
    holdRelief(repo, { ...RELIEF, phases: 2 });
    completePhases(repo, 3);
    assertRelief(statusLines(repo), [ACTIVE_LINE], 'setup: fix-total is active');

    applyOk(repo, READD);
    const { relief } = committedQueue(repo);
    assert.equal(relief?.focus, 'again', `committed relief: ${JSON.stringify(relief)}`);
    assert.equal(relief?.phases, 1);
    assertRelief(statusLines(repo), [ACTIVE_LINE], 'status after apply');
  });

  test('[R191-29] a done Relief dropped and added again on an open Working Branch is committed and pending', () => {
    const repo = doneReliefRepo();
    openPhaseBranch(repo, 'workflow/calc-p04', 4);

    const out = applyOk(repo, READD);
    const { relief } = committedQueue(repo);
    assert.equal(relief?.focus, 'again', `committed relief: ${JSON.stringify(relief)}`);
    assertRelief(out, [pendingLine('workflow/calc-p04')], 'apply');
  });

  test('[R190-20] a Relief dropped and added again on a branch does not count the Phase that lands with it', () => {
    const variants = [
      { label: 'old Relief done', build: doneReliefRepo, phase: 4 },
      {
        label: 'old Relief active',
        build: () => {
          const repo = baseRepo(S1);
          holdRelief(repo);
          assertRelief(statusLines(repo), [ACTIVE_LINE], 'setup: fix-total is active');
          return repo;
        },
        phase: 3,
      },
    ];
    for (const { label, build, phase } of variants) {
      const branch = `workflow/calc-p0${phase}`;
      const repo = build();
      openPhaseBranch(repo, branch, phase);
      applyOk(repo, [DROP_RELIEF]);
      applyOk(repo, [ADD_AGAIN]);
      completePhases(repo, phase);
      squashLand(repo, branch);

      const lines = statusLines(repo);
      assertRelief(lines, [ACTIVE_LINE], label);
      assert.deepEqual(starting(lines, 'Paused:'), ['Paused: export'], `${label}; output:\n${lines.join('\n')}`);
    }
  });

  test('[R190-21] a change Relief added again under a dropped name does not keep the old Sessions', () => {
    const changeLine = 'Relief: fix-total on calc (change) - active';
    const repo = baseRepo(S1);
    holdRelief(repo, { ...RELIEF, route: 'change' });
    repo.session(S2, { tags: ['calc'] });
    repo.commit('docs: relief session');
    const before = statusLines(repo);
    assert.equal(
      before[before.indexOf(changeLine) + 1],
      '- calc: needs spec (Next: plan P03)',
      `setup: ${before.join('\n')}`,
    );

    const out = applyOk(repo, [DROP_RELIEF, { ...ADD_AGAIN, route: 'change' }]);
    assertRelief(out, [changeLine], 'apply');
    assert.equal(out[out.indexOf(changeLine) + 1], '- calc: needs session (Next: plan P03)', out.join('\n'));
    assert.equal(
      out.at(-1),
      'Next: /brain-storm again - Relief fix-total, Product: calc, one Phase only',
      out.join('\n'),
    );
  });

  test('[R190-22] a re-added Relief with phases 2 is still active after 1 new completed Phase', () => {
    const repo = doneReliefRepo();
    const out = applyOk(repo, [...READD, { op: 'amend-relief', name: 'fix-total', phases: 2 }]);
    assertRelief(out, [ACTIVE_LINE], 'setup: apply');
    assert.equal(committedQueue(repo).relief?.phases, 2, 'setup: phases');

    completePhases(repo, 4);
    assertRelief(statusLines(repo), [ACTIVE_LINE], 'status after 1 new completed Phase');
  });

  test('[R188-13] a done Feature dropped and added again in one array is a new active Feature', () => {
    const repo = doneFeatureRepo();
    const out = applyOk(repo, [DROP_EXPORT, ADD_EXPORT]);
    assert.deepEqual(starting(out, 'Active:'), ['Active: export'], out.join('\n'));
    assert.deepEqual(starting(out, '- report:'), ['- report: needs session (new Product)'], out.join('\n'));
  });
}

// Moved from acceptance/p43-s12.test.mjs.
{
  const OTHER = { op: 'add-relief', name: 'other', product: 'calc', route: 'defect', focus: 'another harm' };

  const assertReliefExists = (repo, state) =>
    assertRefused(repo, 'apply', [OTHER], `queue: relief-exists: fix-total is ${state}; finish or drop it first.`);

  // `calc-p03` and `report-p01` are cut before any Relief; `fix-total` is applied on `report-p01`, which lands.
  function landedAddRepo() {
    const repo = baseRepo(S2);
    openCalcBranch(repo);
    openProductBranch(repo, 'report');
    checkout(repo, 'workflow/report-p01');
    applyOk(repo, [ADD_FIX]);
    landProductBranch(repo, 'report');
    assert.equal(queueAt(repo, 'main').relief?.name, 'fix-total', 'setup: main holds fix-total');
    assert.equal(queueAt(repo, CALC).relief, null, 'setup: calc-p03 holds no Relief');
    return repo;
  }

  // Branch `notes` changes only docs/n.md and is cut before `main` holds `fix-total`; `notes` is left checked out.
  function notesRepo() {
    const repo = baseRepo(S2);
    repo.branch('notes');
    checkout(repo, 'notes');
    repo.write('docs/n.md', '# Notes\n');
    repo.commit('docs: notes');
    checkout(repo, 'main');
    holdRelief(repo);
    assertRelief(statusLines(repo), [ACTIVE_LINE], 'setup: fix-total is active on main');
    checkout(repo, 'notes');
    assert.equal(queueAt(repo, 'HEAD').relief, null, 'setup: notes holds no Relief');
    return repo;
  }

  test('[R189-11] a Relief that landed with one branch is pending for an older open branch that lacks it', () => {
    const repo = landedAddRepo();
    const line = pendingLine(CALC);
    for (const branch of ['main', CALC]) {
      checkout(repo, branch);
      const lines = statusLines(repo);
      assertRelief(lines, [line], `status on ${branch}`);
      assert.equal(
        lines[lines.indexOf(line) + 1],
        'Active: export',
        `status on ${branch}; output:\n${lines.join('\n')}`,
      );
      assert.equal(lines.at(-1), 'Next: /pull-work calc', `status on ${branch}; output:\n${lines.join('\n')}`);
    }
  });

  test("[R189-12] an older open branch that lacks main's pending Relief cannot add a second one", () => {
    const repo = landedAddRepo();
    checkout(repo, CALC);
    assertReliefExists(repo, 'pending');
  });

  test("[R189-13] a branch with no Phase work that lacks main's Relief shows it active and cannot add a second one", () => {
    const repo = notesRepo();
    const lines = statusLines(repo);
    assertRelief(lines, [ACTIVE_LINE], 'status on notes');
    assert.deepEqual(starting(lines, 'Paused:'), ['Paused: export'], lines.join('\n'));
    assertReliefExists(repo, 'active');
  });

  test("[R189-14] an older open retire branch leaves main's Relief pending", () => {
    const repo = baseRepo(S2);
    repo.branch('workflow/retire-aaa');
    holdRelief(repo);
    assert.equal(queueAt(repo, 'workflow/retire-aaa').relief, null, 'setup: the retire branch holds no Relief');
    const lines = statusLines(repo);
    assert.equal(
      lines[0],
      'Feature Queue: workflow/retire-aaa',
      `setup: the retire branch is read; output:\n${lines.join('\n')}`,
    );
    assertRelief(lines, [pendingLine('workflow/retire-aaa')], 'status on main');
  });

  test('[R186-28] a Relief that another branch dropped and landed is not brought back by an older copy', () => {
    const repo = baseRepo(S2);
    holdRelief(repo);
    openCalcBranch(repo);
    openProductBranch(repo, 'report');
    checkout(repo, 'workflow/report-p01');
    applyOk(repo, [DROP_FIX]);
    landProductBranch(repo, 'report');
    assert.equal(queueAt(repo, 'main').relief, null, 'setup: main dropped fix-total');
    assert.equal(queueAt(repo, CALC).relief?.name, 'fix-total', 'setup: calc-p03 holds the old copy');

    for (const branch of ['main', CALC]) {
      checkout(repo, branch);
      assertRelief(statusLines(repo), [], `status on ${branch}`);
    }
    previewOk(repo, [OTHER]);
  });
}

// The fixtures of acceptance/p43-s17.test.mjs and acceptance/p43-s18.test.mjs.

// `preview` and `apply` must each be refused with exactly `line`, and change neither HEAD nor the file.
function assertBothRefused(repo, changes, line) {
  for (const command of ['preview', 'apply']) assertRefused(repo, command, changes, line);
}

// On `workflow/report-p01`: applies `changes` when there are any, completes P01, and lands the branch.
function landReport(repo, changes) {
  checkout(repo, 'workflow/report-p01');
  if (changes.length > 0) applyOk(repo, changes);
  landProductBranch(repo, 'report');
}

// `workflow/calc-p03` and `workflow/report-p01` are cut before any Relief; `fix-total` lands with `report-p01`.
// `beforeLanding` runs while both branches are open. Leaves `workflow/calc-p03` checked out.
function lacksRepo(beforeLanding = () => {}) {
  const repo = baseRepo(S2);
  openCalcBranch(repo);
  openProductBranch(repo, 'report');
  beforeLanding(repo);
  landReport(repo, [ADD_FIX]);
  assert.equal(queueAt(repo, 'main').relief?.name, 'fix-total', 'setup: main holds fix-total');
  assert.equal(queueAt(repo, CALC).relief, null, 'setup: calc-p03 holds no Relief');
  checkout(repo, CALC);
  return repo;
}

// `main` holds `fix-total` before both branches are cut; `report-p01` applies `changes` and lands.
// Leaves `workflow/calc-p03` checked out.
function holdsRepo(changes, beforeLanding = () => {}) {
  const repo = baseRepo(S2);
  holdRelief(repo);
  openCalcBranch(repo);
  openProductBranch(repo, 'report');
  beforeLanding(repo);
  landReport(repo, changes);
  assert.equal(queueAt(repo, CALC).relief?.name, 'fix-total', 'setup: calc-p03 holds fix-total');
  checkout(repo, CALC);
  return repo;
}

// `workflow/aaa-p01` is cut before `main` holds `fix-total`, whose own Phase then lands, so it is done but still in
// the file of `main`. Leaves `workflow/aaa-p01` checked out.
function doneOnMainRepo() {
  const repo = baseRepo(S2);
  openProductBranch(repo, 'aaa');
  holdRelief(repo);
  openCalcBranch(repo);
  checkout(repo, CALC);
  landCalcBranch(repo);
  assert.equal(queueAt(repo, 'main').relief?.name, 'fix-total', 'setup: the file of main still holds fix-total');
  checkout(repo, 'workflow/aaa-p01');
  assert.equal(queueAt(repo, 'HEAD').relief, null, 'setup: aaa-p01 holds no Relief');
  assert.deepEqual(reliefLines(repo), [], 'setup: fix-total is done');
  return repo;
}

// Moved from acceptance/p43-s17.test.mjs.
{
  const ADD_OTHER = { op: 'add-relief', name: 'other', product: 'calc', route: 'defect', focus: 'another harm' };
  const amend = (name, fields) => ({ op: 'amend-relief', name, ...fields });
  const behind = (name, branch = CALC) => `queue: relief-behind-main: ${name}: merge main into ${branch}, then rerun.`;
  // A conflict fails the case, as the real merge does.
  const mergeMain = (repo) => {
    const { conflicts } = repo.merge('main');
    assert.deepEqual(conflicts, [], 'setup: main merges with no conflict');
  };

  test('[R189-15] drop of a Relief that only main holds is refused on a branch that is behind', () => {
    const repo = lacksRepo();
    assertBothRefused(repo, [DROP_FIX], behind('fix-total'));
  });

  test('[R189-17] a refused amend-relief on a branch that is behind writes no other change of the array', () => {
    const repo = lacksRepo();
    const changes = [{ op: 'amend-feature', name: 'export', focus: 'new focus' }, amend('fix-total', { focus: 'x' })];
    assertBothRefused(repo, changes, behind('fix-total'));
  });

  test('[R189-18] phases of an older copy cannot be raised until main is merged in', () => {
    const repo = holdsRepo([amend('fix-total', { phases: 2 })]);
    assert.equal(queueAt(repo, 'main').relief.phases, 2, 'setup: main holds phases 2');
    assert.equal(queueAt(repo, CALC).relief.phases, 1, 'setup: calc-p03 holds phases 1');
    for (const phases of [2, 3]) assertBothRefused(repo, [amend('fix-total', { phases })], behind('fix-total'));
    mergeMain(repo);
    applyOk(repo, [amend('fix-total', { phases: 3 })]);
    assert.equal(queueAt(repo, 'HEAD').relief.phases, 3);
  });

  test('[R189-19] an old copy of a Relief that main dropped cannot be amended or dropped', () => {
    const repo = holdsRepo([DROP_FIX]);
    assert.equal(queueAt(repo, 'main').relief, null, 'setup: main dropped fix-total');
    for (const change of [amend('fix-total', { focus: 'x' }), DROP_FIX]) {
      assertBothRefused(repo, [change], behind('fix-total'));
    }
    assert.deepEqual(reliefLines(repo), []);
  });

  test('[R189-20] when main replaced the Relief, both names are refused and an unknown one stays unknown', () => {
    const repo = holdsRepo([DROP_FIX, ADD_OTHER]);
    assert.equal(queueAt(repo, 'main').relief?.name, 'other', 'setup: main holds other');
    for (const name of ['fix-total', 'other']) {
      for (const change of [{ op: 'drop', name }, amend(name, { focus: 'x' })]) {
        assertBothRefused(repo, [change], behind(name));
      }
    }
    assertBothRefused(repo, [{ op: 'drop', name: 'ghost' }], 'queue: unknown-entry: ghost');
    assert.deepEqual(reliefLines(repo), [`Relief: other on calc (defect) - pending until ${CALC} lands on main`]);
  });

  test('[R189-21] a branch that holds the same Relief as main is not behind when only other files moved', () => {
    const repo = holdsRepo([]);
    assert.deepEqual(queueAt(repo, 'main').relief, FIX, 'setup: main holds the same value');
    const before = repo.hash();
    applyOk(repo, [DROP_FIX]);
    assert.equal(repo.port.firstParents(CALC)[1], before);
    assert.equal(queueAt(repo, CALC).relief, null);
  });

  test('[R189-22] drop of a done Relief that main still holds is refused on a branch that is behind', () => {
    const repo = doneOnMainRepo();
    assertBothRefused(repo, [DROP_FIX], behind('fix-total', 'workflow/aaa-p01'));
  });

  test("[R189-23] a name that a Feature in the branch's file has means that Feature", () => {
    const repo = lacksRepo((early) => {
      checkout(early, CALC);
      applyOk(early, [{ op: 'add-feature', name: 'fix-total', products: ['calc'], focus: 'better totals' }]);
    });
    assert.deepEqual(
      queueAt(repo, CALC).features.map((f) => f.name),
      ['export', 'fix-total'],
      'setup: calc-p03 holds both Features',
    );
    assertBothRefused(repo, [amend('fix-total', { focus: 'x' })], 'queue: unknown-entry: fix-total');
    applyOk(repo, [DROP_FIX]);
    assert.deepEqual(queueAt(repo, 'HEAD').features, [EXPORT]);
  });

  test('[R189-24] a Relief that the same array added can be amended on a branch that is behind', () => {
    const repo = holdsRepo([DROP_FIX]);
    applyOk(repo, [ADD_OTHER, amend('other', { phases: 2 })]);
    const { relief } = queueAt(repo, 'HEAD');
    assert.equal(relief.name, 'other');
    assert.equal(relief.phases, 2);
  });

  test('[R189-25] a branch that changed the Relief itself is not behind and amends its own version', () => {
    const repo = holdsRepo([amend('fix-total', { focus: 'theirs' })], (early) => {
      checkout(early, CALC);
      applyOk(early, [amend('fix-total', { focus: 'mine' })]);
    });
    assert.equal(queueAt(repo, 'main').relief.focus, 'theirs', 'setup: main holds its own change');
    applyOk(repo, [amend('fix-total', { focus: 'mine too' })]);
    assert.equal(queueAt(repo, CALC).relief.focus, 'mine too');
  });
}

// Moved from acceptance/p43-s18.test.mjs.
{
  const ADD_FEATURE = { op: 'add-feature', name: 'fix-total', products: ['calc'], focus: 'x' };
  const ADD_AGAIN = { op: 'add-relief', name: 'fix-total', product: 'calc', route: 'defect', focus: 'again' };
  const TAKEN = 'queue: duplicate-name: fix-total';

  test('[R188-14] add-feature under the name of a Relief that reached main later is refused', () => {
    const repo = lacksRepo();
    assertBothRefused(repo, [ADD_FEATURE], TAKEN);
  });

  test("[R188-15] add-feature under the name of main's Relief is refused on a branch with no Phase work", () => {
    const repo = baseRepo(S2);
    repo.branch('notes');
    checkout(repo, 'notes');
    repo.write('docs/n.md', '# Notes\n');
    repo.commit('docs: notes');
    checkout(repo, 'main');
    holdRelief(repo);
    checkout(repo, 'notes');
    assert.equal(queueAt(repo, 'HEAD').relief, null, 'setup: notes holds no Relief');
    assertBothRefused(repo, [ADD_FEATURE], TAKEN);
  });

  test('[R188-16] the name of a done Relief that main still holds is refused for a Feature and for a Relief', () => {
    const repo = doneOnMainRepo();
    for (const change of [ADD_FEATURE, ADD_AGAIN]) assertBothRefused(repo, [change], TAKEN);
  });

  test('[R188-17] over an old copy that main dropped, a Feature cannot take the name and a new Relief can', () => {
    const repo = holdsRepo([DROP_FIX]);
    assert.equal(queueAt(repo, 'main').relief, null, 'setup: main dropped fix-total');
    assertBothRefused(repo, [ADD_FEATURE], TAKEN);
    const out = applyOk(repo, [ADD_AGAIN]);
    const { relief } = queueAt(repo, 'HEAD');
    assert.equal(relief.name, 'fix-total');
    assert.equal(relief.focus, 'again');
    assert.ok(out.includes(`Relief: fix-total on calc (defect) - pending until ${CALC} lands on main`), out.join('\n'));
  });
}
