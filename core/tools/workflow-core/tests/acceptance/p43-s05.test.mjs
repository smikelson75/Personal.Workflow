// P43 S05: `add-relief` and `amend-relief` in `queue.mjs preview` and `queue.mjs apply`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { linesOf, QUEUE_FILE, queueRepo, queueText, SCRIPT } from '../support/queue-repo.mjs';

const S1 = 'context-2026-12-01-0900.md';
const FOCUS = 'total ignores negative rows';
const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const RELIEF = { name: 'fix-total', product: 'calc', route: 'defect', focus: FOCUS, phases: 1 };
const ADD = { op: 'add-relief', name: 'fix-total', product: 'calc', route: 'defect', focus: FOCUS };
const ACTIVE_LINE = 'Relief: fix-total on calc (defect) - active';
const PENDING_LINE = 'Relief: fix-total on calc (defect) - pending until workflow/calc-p03 lands on main';

function run(repo, command, changes) {
  const res = spawnSync(process.execPath, [SCRIPT, command], {
    cwd: repo.dir,
    input: JSON.stringify(changes),
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

// `main` with the Feature `export`, its Session in the reconciled spec, and `calc` at `Next: plan P03`.
function baseRepo() {
  const repo = queueRepo();
  repo.queue({ features: [EXPORT] });
  repo.commit('queue: export');
  repo.session(S1, { tags: ['calc'] });
  repo.commit('docs: session');
  repo.land('calc', [S1], { next: 'plan P03', rows: [['P01', 'completed'], ['P02', 'completed'], ['P03', 'planned']] });
  return repo;
}

// Commits the Relief in the Feature Queue on the checked-out branch.
function holdRelief(repo, relief = RELIEF) {
  repo.queue({ features: [EXPORT], relief });
  repo.commit('queue: relief');
}

// Checks out `workflow/calc-p03` with P03 open at `Next: P03 S03`.
function openPhase(repo) {
  repo.git('checkout', '-q', '-b', 'workflow/calc-p03');
  repo.plan('calc', { next: 'P03 S03', rows: [['P01', 'completed'], ['P02', 'completed'], ['P03', 'in progress']] });
  repo.phase('calc', 'P03', [['S01', 'build'], ['S03', 'build']]);
  repo.commit('work: P03');
}

// A `fix-total` that `main` held before P03 landed there, so it is done.
function doneReliefRepo() {
  const repo = baseRepo();
  holdRelief(repo);
  repo.plan('calc', {
    next: 'plan P04',
    rows: [['P01', 'completed'], ['P02', 'completed'], ['P03', 'completed'], ['P04', 'planned']],
  });
  repo.commit('feat: land P03');
  return repo;
}

function withRepo(build, body) {
  const repo = build();
  try {
    body(repo);
  } finally {
    repo.cleanup();
  }
}

const activeReliefRepo = () => {
  const repo = baseRepo();
  holdRelief(repo);
  return repo;
};

const snapshot = (repo) => ({
  head: repo.git('rev-parse', 'HEAD'),
  file: readFileSync(join(repo.dir, QUEUE_FILE), 'utf8'),
  index: readFileSync(join(repo.dir, '.git', 'index')).toString('hex'),
});

const committedQueue = (repo) => JSON.parse(repo.git('show', `HEAD:${QUEUE_FILE}`));

// Asserts exit 3 with exactly the one stderr line, and HEAD, the file, and the index as before.
function assertRefused(repo, command, changes, line) {
  const label = `${command} ${JSON.stringify(changes)}`;
  const before = snapshot(repo);
  const res = run(repo, command, changes);
  assert.equal(res.status, 3, `${label}: exit code; stderr: ${res.stderr}`);
  assert.deepEqual(linesOf(res.stderr), [line], label);
  assert.equal(res.stdout, '', label);
  assert.deepEqual(snapshot(repo), before, label);
}

// The output lines of a run that must exit 0.
function assertOk(repo, command, changes) {
  const res = run(repo, command, changes);
  assert.equal(res.status, 0, `${command} ${JSON.stringify(changes)}: exit code; stderr: ${res.stderr}`);
  return linesOf(res.stdout);
}

test('[R189-08] apply of an add-relief on clean main commits it with phases 1 and shows it active, as preview did', () => {
  withRepo(baseRepo, (repo) => {
    const before = snapshot(repo);
    const previewed = assertOk(repo, 'preview', [ADD]);
    assert.equal(previewed[0], 'Preview: nothing is written.');
    assert.deepEqual(snapshot(repo), before);

    const applied = assertOk(repo, 'apply', [ADD]);
    assert.equal(repo.git('log', '-1', '--format=%s'), 'docs(workflow): update feature queue');
    assert.equal(repo.git('rev-parse', 'HEAD~1'), before.head);
    assert.equal(repo.git('show', '--name-only', '--format=', 'HEAD'), QUEUE_FILE);
    const committed = committedQueue(repo);
    assert.deepEqual(Object.keys(committed.relief), ['name', 'product', 'route', 'focus', 'phases']);
    assert.deepEqual(committed, { features: [EXPORT], relief: RELIEF });
    assert.equal(readFileSync(join(repo.dir, QUEUE_FILE), 'utf8'), queueText({ features: [EXPORT], relief: RELIEF }));
    assert.ok(applied.includes(ACTIVE_LINE), applied.join('\n'));
    assert.deepEqual(previewed.slice(1), applied.slice(1));
  });
});

test('[R189-09] apply of an add-relief on an open Working Branch commits there and shows it pending', () => {
  withRepo(baseRepo, (repo) => {
    openPhase(repo);
    const branchBefore = repo.git('rev-parse', 'HEAD');
    const mainBefore = repo.git('rev-parse', 'main');

    const out = assertOk(repo, 'apply', [ADD]);
    assert.equal(repo.git('rev-parse', '--abbrev-ref', 'HEAD'), 'workflow/calc-p03');
    assert.equal(repo.git('rev-parse', 'HEAD~1'), branchBefore);
    assert.equal(repo.git('rev-parse', 'main'), mainBefore);
    assert.deepEqual(committedQueue(repo).relief, RELIEF);
    assert.ok(out.includes(PENDING_LINE), out.join('\n'));
    assert.equal(out.at(-1), 'Next: /pull-work calc', out.join('\n'));
  });
});

test('[R189-10] a second add-relief is refused while the Relief is pending or active', () => {
  const other = { ...ADD, name: 'other' };
  withRepo(baseRepo, (repo) => {
    openPhase(repo);
    holdRelief(repo);
    assertRefused(repo, 'apply', [other], 'queue: relief-exists: fix-total is pending; finish or drop it first.');
  });
  withRepo(activeReliefRepo, (repo) => {
    assertRefused(repo, 'apply', [other], 'queue: relief-exists: fix-total is active; finish or drop it first.');
  });
});

test('[R191-25] apply removes a done Relief, lets a new one replace it, and refuses its name again', () => {
  withRepo(doneReliefRepo, (repo) => {
    const before = repo.git('rev-parse', 'HEAD');
    assertOk(repo, 'apply', []);
    assert.deepEqual(committedQueue(repo), { features: [EXPORT], relief: null });
    assert.equal(repo.git('rev-parse', 'HEAD~1'), before);
  });
  withRepo(doneReliefRepo, (repo) => {
    const out = assertOk(repo, 'apply', [{ ...ADD, name: 'other' }]);
    assert.deepEqual(committedQueue(repo), { features: [EXPORT], relief: { ...RELIEF, name: 'other' } });
    assert.ok(out.includes('Relief: other on calc (defect) - active'), out.join('\n'));
    assert.ok(repo.status().includes('Relief: other on calc (defect) - active'), repo.status().join('\n'));
  });
  withRepo(doneReliefRepo, (repo) => {
    assertRefused(repo, 'apply', [ADD], 'queue: duplicate-name: fix-total');
  });
});

test('[R190-13] amend-relief to the change route gives the brain-storm command', () => {
  withRepo(activeReliefRepo, (repo) => {
    const out = assertOk(repo, 'apply', [{ op: 'amend-relief', name: 'fix-total', route: 'change' }]);
    assert.deepEqual(committedQueue(repo).relief, { ...RELIEF, route: 'change' });
    assert.equal(
      out.at(-1),
      'Next: /brain-storm total ignores negative rows - Relief fix-total, Product: calc, one Phase only',
      out.join('\n'),
    );
  });
});

test('[R190-14] amend-relief raises phases of a done Relief by exactly 1 and makes it active again', () => {
  withRepo(doneReliefRepo, (repo) => {
    assertOk(repo, 'apply', [{ op: 'amend-relief', name: 'fix-total', phases: 2 }]);
    assert.deepEqual(committedQueue(repo).relief, { ...RELIEF, phases: 2 });
    const shown = repo.status();
    assert.ok(shown.includes(ACTIVE_LINE), shown.join('\n'));
    assert.ok(shown.includes('Paused: export'), shown.join('\n'));
  });
  for (const phases of [1, 3]) {
    withRepo(doneReliefRepo, (repo) => {
      assertRefused(
        repo,
        'apply',
        [{ op: 'amend-relief', name: 'fix-total', phases }],
        'queue: invalid-change: changes[0].phases is not 2, one more than now',
      );
    });
  }
});

test('[R191-26] preview refuses each badly formed Relief change with its own detail', () => {
  const { route, ...noRoute } = ADD;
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
  for (const [build, cases] of [[baseRepo, additions], [activeReliefRepo, amendments]]) {
    withRepo(build, (repo) => {
      for (const [change, detail] of cases) {
        assertRefused(repo, 'preview', [change], `queue: invalid-change: ${detail}`);
      }
    });
  }
});

test('[R188-11] a Relief change names only the Relief, its name is unique, and drop ends it', () => {
  withRepo(activeReliefRepo, (repo) => {
    for (const name of ['export', 'ghost']) {
      assertRefused(repo, 'preview', [{ op: 'amend-relief', name, focus: 'totals' }], `queue: unknown-entry: ${name}`);
    }
    const out = assertOk(repo, 'preview', [{ op: 'drop', name: 'fix-total' }]);
    assert.ok(out.includes('Active: export'), out.join('\n'));
    assert.ok(!out.some((line) => line.startsWith('Relief:')), out.join('\n'));
  });
  withRepo(baseRepo, (repo) => {
    assertRefused(repo, 'preview', [{ ...ADD, name: 'export' }], 'queue: duplicate-name: export');
  });
});
