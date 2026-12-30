import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  branchStop,
  checkedChanges,
  reliefResult,
  statusResult,
} from '../../core/skills/queue/scripts/queue-live-core.mjs';
import { memoryRepo } from '../../core/tools/workflow-core/tests/support/queue-memory.mjs';
import { queueText, specText } from '../../core/tools/workflow-core/tests/support/queue-repo.mjs';

const EMPTY = `${JSON.stringify({ features: [], relief: null }, null, 2)}\n`;
const ONE = `${JSON.stringify({ features: [{ name: 'a', products: ['calc'], focus: 'a' }], relief: null }, null, 2)}\n`;
const repair = 'Repair .workflow/feature-queue.json by hand or restore it from git, then rerun.';

// A repository on `branch` with an empty queue, no other files, and no open Working Branch.
const fake = ({ branch = 'main', ...over } = {}) => ({
  read: (path) => (path === '.workflow/feature-queue.json' ? EMPTY : null),
  list: () => ({}),
  planSlugs: () => [],
  readAt: () => null,
  listAt: () => ({}),
  filesAt: () => ({}),
  texts: () => new Map(),
  head: () => ({ branch, detached: false }),
  merging: () => false,
  workflowBranches: () => [],
  changedPaths: () => [],
  firstParents: () => [],
  mergeBase: () => null,
  mainCommits: () => [],
  commitsSinceMain: () => [],
  ...over,
});

const fails = (message) => () => {
  throw new Error(message);
};

const gitFailed = (message) => ({ code: 1, lines: [`queue: git-failed: ${message}`] });

test('statusResult prints the status of an empty queue', () => {
  const out = statusResult(fake(), {});
  assert.equal(out.code, 0);
  assert.ok(out.lines.length > 0);
});

test('statusResult stops when HEAD cannot be read', () => {
  assert.deepEqual(statusResult(fake({ head: fails('bad head') }), {}), gitFailed('bad head'));
});

test('statusResult stops when the open branches cannot be read', () => {
  const repo = fake({ workflowBranches: fails('git for-each-ref failed: broken\nmore') });
  assert.deepEqual(statusResult(repo, {}), gitFailed('git for-each-ref failed: broken'));
});

test('statusResult stops when the leading branch cannot be replayed', () => {
  const repo = fake({
    workflowBranches: () => ['workflow/x'],
    changedPaths: () => ['.workflow/specs/calc-spec.md'],
    readAt: () => ONE,
    filesAt: fails('git ls-tree failed: gone'),
  });
  assert.deepEqual(statusResult(repo, {}), gitFailed('git ls-tree failed: gone'));
});

test('statusResult refuses a malformed queue text on main', () => {
  const out = statusResult(fake(), { queueText: '{ broken' });
  assert.equal(out.code, 1);
  assert.match(out.lines[0], /^queue: malformed: /);
  assert.equal(out.lines[1], repair);
});

test('statusResult refuses a malformed queue on the leading branch', () => {
  const repo = fake({
    workflowBranches: () => ['workflow/x'],
    changedPaths: () => ['.workflow/plans/calc/plan.md'],
    readAt: (rev) => (rev === 'refs/heads/workflow/x' ? '{ broken' : null),
  });
  const out = statusResult(repo, {});
  assert.equal(out.code, 1);
  assert.match(out.lines[0], /^queue: malformed: /);
  assert.equal(out.lines[1], repair);
});

test('reliefResult is null with no Relief and passes a Git stop on', () => {
  assert.equal(reliefResult(fake()), null);
  assert.deepEqual(reliefResult(fake({ head: fails('bad head') })), gitFailed('bad head'));
});

test('branchStop checks a detached HEAD before a merge', () => {
  const detached = fake({ head: () => ({ branch: '', detached: true }), merging: () => true });
  assert.deepEqual(branchStop(detached, EMPTY), { code: 3, lines: ['queue: detached-head'] });
  assert.deepEqual(branchStop(fake({ merging: () => true }), EMPTY), { code: 3, lines: ['queue: merge-in-progress'] });
  assert.equal(branchStop(fake(), EMPTY), null);
});

test('branchStop names the open Working Branch on main only', () => {
  const open = {
    workflowBranches: () => ['workflow/x'],
    changedPaths: () => ['.workflow/specs/calc-spec.md'],
  };
  assert.deepEqual(branchStop(fake(open), EMPTY), {
    code: 3,
    lines: ['queue: open-working-branch: switch to workflow/x, then rerun.'],
  });
  assert.equal(branchStop(fake({ ...open, branch: 'workflow/x' }), EMPTY), null);
});

test('branchStop stops on each failed Git read', () => {
  assert.deepEqual(branchStop(fake({ head: fails('bad head') }), EMPTY), gitFailed('bad head'));
  assert.deepEqual(branchStop(fake({ workflowBranches: fails('no refs') }), EMPTY), gitFailed('no refs'));
  const repo = fake({
    workflowBranches: () => ['workflow/x'],
    changedPaths: () => ['.workflow/specs/calc-spec.md'],
    readAt: () => ONE,
    mainCommits: fails('git log failed'),
  });
  assert.deepEqual(branchStop(repo, ONE), gitFailed('git log failed'));
});

test('checkedChanges does not read the input for a malformed queue', () => {
  let reads = 0;
  const out = checkedChanges(fake(), '{ broken', () => {
    reads += 1;
    return '[]';
  });
  assert.equal(out.code, 1);
  assert.match(out.lines[0], /^queue: malformed: /);
  assert.equal(reads, 0);
});

test('checkedChanges refuses input that is no change list', () => {
  const out = checkedChanges(fake(), EMPTY, () => 'nope');
  assert.equal(out.code, 3);
  assert.match(out.lines[0], /^queue: invalid-change: /);
});

test('checkedChanges stops when a Git read fails', () => {
  assert.deepEqual(
    checkedChanges(fake({ head: fails('bad head') }), EMPTY, () => '[]'),
    gitFailed('bad head'),
  );
});

// Cases over an in-memory repository with commits and branches.
const S1 = 'context-2026-01-01-0900.md';
const S2 = 'context-2026-01-02-0900.md';
const S3 = 'context-2026-01-03-0900.md';
const QUEUE = '.workflow/feature-queue.json';
const SPEC = '.workflow/specs/calc-spec.md';
const PLAN = '.workflow/plans/calc/plan.md';
const feature = (name, products) => ({ name, products, focus: name });
const FIX = { name: 'fix', product: 'calc', route: 'change', focus: 'drops rows', phases: 1 };
const sessionPath = (file) => `.workflow/sessions/${file}`;
const ACTIVE_FIX = 'Relief: fix on calc (change) - active';

function queued(features, relief = null) {
  const repo = memoryRepo();
  repo.queue({ features, relief });
  repo.commit('docs: queue');
  return repo;
}

function statusOf(repo) {
  const out = statusResult(repo, {});
  assert.equal(out.code, 0, out.lines.join('\n'));
  return out.lines;
}

const addSession = (repo, file, opts) => {
  repo.session(file, opts);
  repo.commit(`docs: ${file}`);
};

// Cuts an open Working Branch that changes the specs of `slugs`, and returns to main.
function openBranch(repo, name, slugs) {
  repo.branch(name);
  repo.checkout(name);
  for (const slug of slugs) repo.spec(slug, [], { note: name });
  repo.commit(`docs: ${name}`);
  repo.checkout('main');
}

// A Feature on calc with a Session, its spec, and a Plan that is reconciled with that spec.
function planned(next = 'P02 S01') {
  const repo = queued([feature('work', ['calc'])]);
  addSession(repo, S1);
  repo.spec('calc', [S1]);
  repo.commit('docs(calc): spec');
  repo.plan('calc', { next });
  repo.commit('docs(calc): plan');
  return repo;
}

const stageLine = (repo) => statusOf(repo.port).find((line) => line.startsWith('- calc: '));

test('the Card kind of the Next part decides between planning and building', () => {
  const card = (...lines) => ['## S01 - work', ...lines, ''].join('\n');
  const cases = [
    ['no phase file', null, 'building'],
    ['a subheading before the Kind line', card('### Notes', '- **Kind:** setup'), 'planning'],
    ['a heading that is no Card', `## Notes\n\n${card('- **Kind:** setup')}`, 'planning'],
    [
      'a heading that only mentions a Card',
      `## Notes on ## S01\n- **Kind:** setup\n${card('- **Kind:** build')}`,
      'building',
    ],
    ['two spaces before the kind', card('- **Kind:**  setup'), 'planning'],
    ['a Kind label inside a sentence', card('Was - **Kind:** setup', '- **Kind:** build'), 'building'],
    ['a second Kind line', card('- **Kind:** build', '- **Kind:** setup'), 'building'],
  ];
  for (const [name, text, stage] of cases) {
    const repo = planned();
    if (text !== null) repo.write('.workflow/plans/calc/phase-02.md', text);
    assert.equal(stageLine(repo), `- calc: ${stage} (Next: P02 S01)`, name);
  }
});

test('the Card kinds are read for every part of Next, however it is spaced', () => {
  for (const next of ['P02  S01', 'P01 S03; P02 S01']) {
    const repo = planned(next);
    repo.phase('calc', 'P02', [['S01', 'setup']]);
    assert.equal(stageLine(repo), `- calc: planning (Next: ${next})`);
  }
});

test('a Plan needs planning again unless its Reconciled line names a commit with the same spec', () => {
  const needsPlan = '- calc: needs plan (Next: P02 S01)';
  const building = '- calc: building (Next: P02 S01)';

  let repo = planned();
  repo.plan('calc', { next: 'P02 S01', reconciled: null });
  assert.equal(stageLine(repo), needsPlan, 'no Reconciled line');

  repo = planned();
  repo.plan('calc', { next: 'P02 S01', reconciled: repo.port.firstParents('main').at(-1) });
  assert.equal(stageLine(repo), needsPlan, 'no spec at the Reconciled commit');

  repo = planned();
  repo.write(PLAN, repo.port.read(PLAN).replace('- Lane: standard', '- Lane: see - Reconciled: `0000000`'));
  assert.equal(stageLine(repo), building, 'a Reconciled label inside another line');

  repo = planned();
  repo.write(PLAN, repo.port.read(PLAN).replace('- Reconciled: ', '- Reconciled:  '));
  assert.equal(stageLine(repo), building, 'two spaces before the commit');

  repo = planned();
  repo.remove(SPEC);
  assert.equal(stageLine(repo), '- calc: needs spec (Next: P02 S01) (new Product)', 'the spec is removed');
});

test('a spec that differs from the Reconciled spec in line endings only is unchanged', () => {
  const lf = specText('calc', [S1]);
  const crlf = lf.replaceAll('\n', '\r\n');
  for (const [committed, working] of [
    [crlf, lf],
    [lf, crlf],
  ]) {
    const repo = queued([feature('work', ['calc'])]);
    addSession(repo, S1);
    repo.write(SPEC, committed);
    repo.commit('docs(calc): spec');
    repo.plan('calc', { next: 'P02 S01' });
    repo.write(SPEC, working);
    assert.equal(stageLine(repo), '- calc: building (Next: P02 S01)');
  }
});

test('a Plan without a Next line counts as no Plan', () => {
  const repo = planned();
  repo.write(PLAN, '# calc plan\n');
  assert.equal(stageLine(repo), '- calc: needs plan');
});

test('a Relief that only main holds is shown on a branch cut before the queue file', () => {
  const repo = memoryRepo();
  repo.branch('workflow/x');
  repo.queue({ relief: FIX });
  repo.commit('docs: relief');
  repo.checkout('workflow/x');
  assert.ok(statusOf(repo.port).includes(ACTIVE_FIX));
});

test('a Relief removed from a repaired queue is gone while main holds a broken file', () => {
  const repo = queued([feature('work', ['calc'])], FIX);
  repo.write(QUEUE, '{ broken');
  repo.commit('docs: broken queue');
  repo.queue({ features: [feature('work', ['calc'])] });
  assert.ok(!statusOf(repo.port).some((line) => line.startsWith('Relief:')));
});

test('a deleted Session no longer counts, committed or not', () => {
  for (const commit of [true, false]) {
    const repo = queued([feature('work', ['calc'])]);
    addSession(repo, S1);
    repo.remove(sessionPath(S1));
    if (commit) repo.commit('docs: remove session');
    assert.equal(stageLine(repo), '- calc: needs session (new Product)');
  }
});

test('the specs of the working tree assign an untagged Session', () => {
  const repo = queued([feature('work', ['calc', 'report'])]);
  addSession(repo, S1);
  repo.land('report', [S1]);
  assert.ok(statusOf(repo.port).includes('- report: landed (Next: done)'));
});

const reliefSessions = (repo) => {
  const { state, sessions } = reliefResult(repo.port);
  return { state, sessions };
};

test('reliefResult lists the final Sessions of a Relief in name order', () => {
  const repo = queued([], FIX);
  addSession(repo, S2);
  addSession(repo, S1);
  addSession(repo, S3, { status: 'draft' });
  assert.deepEqual(reliefResult(repo.port), {
    state: 'active',
    name: 'fix',
    product: 'calc',
    route: 'change',
    sessions: [sessionPath(S1), sessionPath(S2)],
  });
});

test('a Relief owns a Session on main that a branch was cut after', () => {
  const repo = queued([], FIX);
  addSession(repo, S1);
  openBranch(repo, 'workflow/x', ['calc']);
  repo.write('src/app.mjs', 'export const app = 2;\n');
  repo.commit('feat: app');
  assert.deepEqual(reliefSessions(repo), { state: 'active', sessions: [sessionPath(S1)] });
});

test('a Relief owns a Session on a branch cut from the commit that added it', () => {
  const repo = queued([], FIX);
  repo.branch('workflow/x');
  repo.checkout('workflow/x');
  repo.spec('calc', []);
  repo.session(S1);
  repo.commit('docs: session');
  repo.checkout('main');
  assert.deepEqual(reliefSessions(repo), { state: 'active', sessions: [sessionPath(S1)] });
});

test('a Relief added after a branch was cut waits for it and owns no earlier Session of main', () => {
  const repo = memoryRepo();
  openBranch(repo, 'workflow/x', ['calc']);
  repo.queue({ relief: FIX });
  repo.commit('docs: relief');
  addSession(repo, S1);
  repo.checkout('workflow/x');
  repo.merge('main');
  assert.deepEqual(reliefSessions(repo), { state: 'pending', sessions: [] });
});

test('the cut of a branch still counts while main holds a broken queue', () => {
  const repo = memoryRepo();
  openBranch(repo, 'workflow/x', ['calc']);
  repo.queue({ relief: FIX });
  repo.commit('docs: relief');
  repo.write(QUEUE, '{ broken');
  repo.commit('docs: broken queue');
  repo.checkout('workflow/x');
  repo.merge('main');
  repo.queue({ relief: FIX });
  repo.commit('docs: repair queue');
  assert.equal(reliefResult(repo.port).state, 'pending');
});

test('status reads the working tree of a checked-out Working Branch', () => {
  const repo = queued([feature('work', ['calc'])]);
  openBranch(repo, 'workflow/x', ['calc']);
  repo.checkout('workflow/x');
  repo.session(S1);
  assert.equal(stageLine(repo), '- calc: needs spec');
});

test('the next command of a branch takes a changed Product that the first Feature declares', () => {
  const cases = [
    { products: ['zeta'], changed: ['alpha', 'zeta'], relief: null, next: 'zeta' },
    { products: ['beta', 'zeta'], changed: ['zeta'], relief: null, next: 'zeta' },
    // An active Relief pauses the Feature, so the declared order does not count.
    { products: ['zeta'], changed: ['alpha', 'zeta'], relief: FIX, next: 'alpha' },
  ];
  for (const { products, changed, relief, next } of cases) {
    const repo = queued([feature('work', products)], relief);
    openBranch(repo, 'workflow/x', changed);
    assert.equal(statusOf(repo.port).at(-1), `Next: /work-planner ${next}`);
  }
});

test('the changed Products of a branch are taken in name order', () => {
  const repo = memoryRepo();
  repo.branch('workflow/x');
  repo.checkout('workflow/x');
  repo.write('.workflow/plans/zeta/plan.md', '# zeta plan\n');
  repo.spec('alpha', []);
  repo.commit('docs: two Products');
  repo.checkout('main');
  assert.equal(statusOf(repo.port).at(-1), 'Next: /work-planner alpha');
});

test('status names a detached HEAD and a merge in progress', () => {
  const detached = memoryRepo();
  detached.detach();
  const lines = statusOf(detached.port);
  assert.equal(lines[0], 'Feature Queue: detached HEAD - empty');
  assert.equal(lines.at(-1), 'Next: none - HEAD is detached: switch to main or a Working Branch.');

  const merging = memoryRepo();
  merging.branch('workflow/x');
  merging.write('src/app.mjs', 'export const app = 2;\n');
  merging.commit('feat: main');
  merging.checkout('workflow/x');
  merging.write('src/app.mjs', 'export const app = 3;\n');
  merging.commit('feat: branch');
  merging.merge('main');
  assert.equal(
    statusOf(merging.port).at(-1),
    'Next: none - a merge is in progress: resolve the conflicts and commit the merge.',
  );
});

test('a spec that names an untagged Session keeps it from a Product without requirements', () => {
  const repo = queued([feature('work', ['aaa', 'bbb', 'ccc'])]);
  addSession(repo, S1, { tags: ['aaa'] });
  repo.session(S2);
  repo.spec('ccc', [S2]);
  repo.commit('docs: second session');
  assert.deepEqual(
    statusOf(repo.port).filter((line) => line.startsWith('Mismatch:')),
    [`Mismatch: work lists bbb, but ${S1} has no requirement for it.`],
  );
});

test('status reports the source of a Feature only when the file is missing', () => {
  const source = '.workflow/incubations/x.md';
  const repo = queued([{ name: 'work', products: ['calc'], source }]);
  const mismatches = () => statusOf(repo.port).filter((line) => line.startsWith('Mismatch:'));
  assert.deepEqual(mismatches(), [`Mismatch: work source ${source} is missing.`]);
  repo.incubation('x', 'graduated');
  assert.deepEqual(mismatches(), []);
});

test('an empty queue with no Relief reads no history', () => {
  const repo = fake({ mainCommits: fails('git log failed') });
  assert.equal(statusResult(repo, {}).code, 0);
  assert.deepEqual(
    checkedChanges(repo, EMPTY, () => '[]'),
    { ok: true, newText: EMPTY, current: EMPTY, empty: true },
  );
});

const addOne = JSON.stringify([{ op: 'add-feature', name: 'new', products: ['report'], focus: 'x', position: 1 }]);

test('checkedChanges stops when the changed queue cannot be replayed', () => {
  const repo = fake({ mainCommits: fails('git log failed') });
  assert.deepEqual(
    checkedChanges(repo, EMPTY, () => addOne),
    gitFailed('git log failed'),
  );
  assert.equal(checkedChanges(fake(), EMPTY, () => addOne).empty, false);
});

test('a queue with no Relief anywhere needs no merge base', () => {
  const repo = fake({ read: (path) => (path === QUEUE ? ONE : null), mergeBase: fails('no merge base') });
  assert.equal(statusResult(repo, {}).code, 0);
});

const RELIEF_ONLY = queueText({ relief: FIX });

test('a queue that holds only a Relief shows it without reading any branch', () => {
  const repo = fake({ read: (path) => (path === QUEUE ? RELIEF_ONLY : null), firstParents: fails('no rev-list') });
  assert.ok(statusOf(repo).includes(ACTIVE_FIX));
});

const openCalc = { workflowBranches: () => ['workflow/x'], changedPaths: () => [SPEC] };

test('an open branch with no Relief anywhere needs no first-parent history', () => {
  const lines = statusOf(fake({ ...openCalc, firstParents: fails('no rev-list') }));
  assert.equal(lines.at(-1), 'Next: /work-planner calc');
});

const switchTo = (name) => ({ code: 3, lines: [`queue: open-working-branch: switch to ${name}, then rerun.`] });

test('branchStop names the first branch by name, with no history for an empty queue', () => {
  const repo = fake({
    ...openCalc,
    workflowBranches: () => ['workflow/b', 'workflow/a'],
    mainCommits: fails('git log failed'),
  });
  assert.deepEqual(branchStop(repo, EMPTY), switchTo('workflow/a'));
});

test('only the Plans and specs under .workflow at the root make a branch open', () => {
  const paths = [`docs/${PLAN}`, `docs/${SPEC}`, `${SPEC}.bak`];
  assert.equal(branchStop(fake({ ...openCalc, changedPaths: () => paths }), EMPTY), null);
});

test('branchStop names the branch that changes the current Entry', () => {
  const repo = fake({
    workflowBranches: () => ['workflow/a', 'workflow/z'],
    changedPaths: (name) => [`.workflow/specs/${name === 'workflow/z' ? 'zeta' : 'alpha'}-spec.md`],
  });
  const zetaRelief = { ...FIX, product: 'zeta' };
  for (const current of [
    queueText({ features: [feature('work', ['zeta'])] }),
    queueText({ features: [feature('work', ['alpha'])], relief: zetaRelief }),
  ]) {
    assert.deepEqual(branchStop(repo, current), switchTo('workflow/z'));
  }
  assert.deepEqual(branchStop(repo, RELIEF_ONLY), switchTo('workflow/a'));
});

const change = (repo, changes) => checkedChanges(repo.port, repo.port.read(QUEUE), () => JSON.stringify(changes));
const inFlight = (name) => ({
  code: 3,
  lines: [`queue: feature-in-flight: ${name} is in progress; add a Relief, or drop it first.`],
});

test('a Feature is in flight once one of its Products is past needs session', () => {
  const idle = queued([feature('work', ['calc'])]);
  idle.spec('calc', []);
  idle.commit('docs(calc): spec');
  assert.equal(change(idle, JSON.parse(addOne)).ok, true);

  const busy = queued([feature('work', ['calc', 'other'])]);
  addSession(busy, S1, { tags: ['calc'] });
  assert.deepEqual(change(busy, JSON.parse(addOne)), inFlight('work'));
});

// Feature `a` on calc is done; feature `b` on report is open.
function oneDone() {
  const repo = queued([feature('a', ['calc']), feature('b', ['report'])]);
  addSession(repo, S1, { tags: ['calc'] });
  repo.land('calc', [S1]);
  return repo;
}

test('the Feature in flight is the first one that is not done', () => {
  const repo = oneDone();
  addSession(repo, S2, { tags: ['report'] });
  assert.deepEqual(change(repo, JSON.parse(addOne)), inFlight('b'));
});

test('a done Feature cannot be amended, and a move drops it', () => {
  const repo = oneDone();
  assert.deepEqual(change(repo, [{ op: 'amend-feature', name: 'a', focus: 'more' }]), {
    code: 3,
    lines: ['queue: already-landed: a'],
  });
  const moved = change(repo, [{ op: 'move-feature', name: 'a', position: 1 }]);
  assert.equal(moved.newText, queueText({ features: [feature('b', ['report'])] }));
});

test('a Session after a Relief that waits for the branch belongs to the Feature', () => {
  const repo = queued([feature('work', ['calc'])]);
  openBranch(repo, 'workflow/x', ['calc']);
  repo.queue({ features: [feature('work', ['calc'])], relief: FIX });
  repo.commit('docs: relief');
  repo.checkout('workflow/x');
  repo.merge('main');
  addSession(repo, S1, { tags: ['calc'] });
  assert.deepEqual(change(repo, JSON.parse(addOne)), inFlight('work'));
});

test("a done Relief of main leaves a branch Feature that has the Relief's name", () => {
  const repo = memoryRepo();
  repo.branch('workflow/x');
  repo.checkout('workflow/x');
  repo.queue({ features: [feature('fix', ['report'])] });
  repo.commit('docs: feature');
  repo.checkout('main');
  repo.queue({ relief: FIX });
  repo.commit('docs: relief');
  repo.plan('calc', { next: 'done' });
  repo.commit('docs(calc): plan');
  repo.checkout('workflow/x');
  const out = change(repo, []);
  assert.equal(out.newText, queueText({ features: [feature('fix', ['report'])] }));
});

test('a new Relief is active on main and pending on a Working Branch', () => {
  const add = (name) => ({ op: 'add-relief', name, product: 'calc', route: 'change', focus: 'x' });
  const two = () => JSON.stringify([add('fix'), add('other')]);
  for (const [branch, state] of [
    ['main', 'active'],
    ['workflow/x', 'pending'],
  ]) {
    assert.deepEqual(checkedChanges(fake({ branch }), EMPTY, two), {
      code: 3,
      lines: [`queue: relief-exists: fix is ${state}; finish or drop it first.`],
    });
  }
  const uncommitted = fake({ branch: 'workflow/x', read: (path) => (path === QUEUE ? RELIEF_ONLY : null) });
  assert.deepEqual(
    checkedChanges(uncommitted, RELIEF_ONLY, () => JSON.stringify([add('other')])),
    { code: 3, lines: ['queue: relief-exists: fix is pending; finish or drop it first.'] },
  );
});
