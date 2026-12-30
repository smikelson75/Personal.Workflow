// Locked unit suite for the Feature change cases of P42 S01, S02, and S04, over an in-memory repository.
import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryRepo } from '../support/queue-memory.mjs';
import { QUEUE_FILE } from '../support/queue-repo.mjs';

const core = await import('../../../../skills/queue/scripts/queue-live-core.mjs').catch(() => ({}));

const SESSION = 'context-2026-12-21-0900.md';
const SESSION_PATH = `.workflow/sessions/${SESSION}`;

// What `preview` and `apply` decide for `changes`: the refusal, or the new queue text.
function check(repo, changes) {
  const input = typeof changes === 'string' ? changes : JSON.stringify(changes);
  const current = repo.port.read(QUEUE_FILE);
  const stopped = core.branchStop(repo.port, current);
  if (stopped) return stopped;
  return core.checkedChanges(repo.port, current, () => input);
}

// The refusal of a `preview` run, or the status of the queue with the changes.
function preview(repo, changes) {
  const checked = check(repo, changes);
  if (!checked.ok) return checked;
  return core.statusResult(repo.port, { queueText: checked.newText });
}

// The in-memory HEAD and queue text.
const snap = (repo) => ({ head: repo.hash(), queue: repo.port.read(QUEUE_FILE) });

const shown = (res) => res.lines.join('\n');

// Moved from acceptance/p42-s01.test.mjs.
{
  const feature = (name, products = ['calc'], focus = `work on ${name}`) => ({ name, products, focus });

  // A repository whose committed Feature Queue holds the given Features and no Session.
  function withFeatures(...features) {
    const repo = memoryRepo();
    repo.queue({ features });
    repo.commit('chore: queue');
    return repo;
  }

  test('[R191-04] move-feature and add-feature positions order the queue', () => {
    const repo = withFeatures(feature('a'), feature('b'), feature('c'));
    const moved = preview(repo, [{ op: 'move-feature', name: 'c', position: 1 }]);
    assert.equal(moved.code, 0, shown(moved));
    const out = moved.lines;
    assert.ok(out.includes('Active: c'), out.join('\n'));
    const a = out.indexOf('2. a - calc');
    const b = out.indexOf('3. b - calc');
    assert.ok(a >= 0 && b > a, out.join('\n'));

    const added = preview(repo, [{ op: 'add-feature', name: 'd', products: ['calc'], focus: 'dd', position: 2 }]);
    assert.equal(added.code, 0, shown(added));
    const addedOut = added.lines;
    const d = addedOut.indexOf('2. d - calc');
    const b2 = addedOut.indexOf('3. b - calc');
    assert.ok(d >= 0 && b2 > d, addedOut.join('\n'));

    const far = preview(repo, [{ op: 'add-feature', name: 'd', products: ['calc'], focus: 'dd', position: 9 }]);
    assert.equal(far.code, 0, shown(far));
    const queued = far.lines.filter((line) => /^\d+\. /.test(line));
    assert.equal(queued[queued.length - 1], '4. d - calc', shown(far));
  });

  test('[R191-05] amend-feature with a graduated source gives the brain-storm Next line', () => {
    const repo = memoryRepo();
    repo.queue({ features: [feature('export', ['calc'], 'faster export')] });
    repo.incubation('export', 'graduated');
    repo.commit('chore: queue');
    const res = preview(repo, [
      {
        op: 'amend-feature',
        name: 'export',
        source: '.workflow/incubations/export.md',
        products: ['calc', 'report'],
      },
    ]);
    assert.equal(res.code, 0, shown(res));
    assert.equal(
      res.lines[res.lines.length - 1],
      'Next: /brain-storm from .workflow/incubations/export.md - Feature export, Products: calc, report',
    );
  });

  test('[R191-06] drop removes the Feature from the printed status', () => {
    const repo = withFeatures(feature('export'), feature('dark-mode'));
    const res = preview(repo, [{ op: 'drop', name: 'export' }]);
    assert.equal(res.code, 0, shown(res));
    assert.ok(res.lines.includes('Active: dark-mode'), shown(res));
    assert.ok(!res.lines.some((line) => line.includes('export')), shown(res));
  });

  test('[R191-07] a bad change exits 3 with one invalid-change line and empty stdout', () => {
    const cases = [
      ['{}', 'not a JSON array'],
      ['not json', 'not a JSON array'],
      ['[{"op":"rename","name":"x"}]', 'changes[0].op is not a known op'],
      ['[{"op":"drop"}]', 'changes[0].name is missing'],
      ['[{"op":"drop","name":"x","products":["calc"]}]', 'changes[0] has extra field products'],
      [
        '[{"op":"add-feature","name":"x","products":["calc"],"source":".workflow/incubations/x.md","focus":"y"}]',
        'changes[0] needs exactly one of source or focus',
      ],
      ['[{"op":"amend-feature","name":"export"}]', 'changes[0] changes nothing'],
      ['[{"op":"move-feature","name":"export","position":0}]', 'changes[0].position is not an integer of 1 or more'],
    ];
    const repo = withFeatures(feature('export'));
    for (const [stdin, detail] of cases) {
      const res = preview(repo, stdin);
      assert.equal(res.code, 3, `${stdin}: ${shown(res)}`);
      assert.deepEqual(res.lines, [`queue: invalid-change: ${detail}`], stdin);
    }
  });

  test('[R188-01] adding a name that is already in the queue exits 3 with duplicate-name', () => {
    const repo = withFeatures(feature('export'));
    const res = preview(repo, [{ op: 'add-feature', name: 'export', products: ['calc'], focus: 'again' }]);
    assert.equal(res.code, 3, shown(res));
    assert.deepEqual(res.lines, ['queue: duplicate-name: export']);
  });

  test('[R188-02] a change of an unknown name exits 3 with unknown-entry and empty stdout', () => {
    const repo = withFeatures(feature('export'));
    const cases = [
      [{ op: 'amend-feature', name: 'ghost', focus: 'new focus' }],
      [{ op: 'move-feature', name: 'ghost', position: 1 }],
      [{ op: 'drop', name: 'ghost' }],
      [
        { op: 'drop', name: 'export' },
        { op: 'amend-feature', name: 'ghost', focus: 'new focus' },
      ],
    ];
    for (const changes of cases) {
      const res = preview(repo, changes);
      const label = JSON.stringify(changes);
      assert.equal(res.code, 3, `${label}: ${shown(res)}`);
      assert.deepEqual(res.lines, ['queue: unknown-entry: ghost'], label);
    }
  });
}

// Moved from acceptance/p42-s02.test.mjs.
{
  const IN_FLIGHT = 'queue: feature-in-flight: export is in progress; add a Relief, or drop it first.';

  const focus = (name, products) => ({ name, products, focus: `work ${name}` });

  function assertRejected(res, line) {
    assert.equal(res.code, 3, `exit code; lines: ${res.lines?.join('\n')}`);
    assert.deepEqual(res.lines, [line]);
  }

  // Committed queue file, then a Session, a spec, and a Plan with `Next: P02 S03` on `calc`: calc is at building.
  function buildingRepo(features) {
    const repo = memoryRepo();
    repo.queue({ features });
    repo.commit('docs: queue');
    repo.session(SESSION, { tags: ['calc'] });
    repo.commit('docs: session');
    repo.spec('calc', [SESSION]);
    repo.commit('docs(calc): spec');
    repo.plan('calc', {
      next: 'P02 S03',
      rows: [
        ['P01', 'completed'],
        ['P02', 'in progress'],
      ],
    });
    repo.phase('calc', 'P02', [['S03', 'build']]);
    repo.commit('docs(calc): plan');
    const status = core.statusResult(repo.port, {});
    assert.equal(status.code, 0, shown(status));
    assert.ok(status.lines.includes('- calc: building (Next: P02 S03)'), shown(status));
    return repo;
  }

  test('[R188-04] a Feature with no Session may be passed, one with a draft Session may not', () => {
    const repo = memoryRepo();
    repo.queue({ features: [focus('export', ['calc']), focus('dark-mode', ['report'])] });
    repo.commit('docs: queue');
    const ok = preview(repo, [{ op: 'move-feature', name: 'dark-mode', position: 1 }]);
    assert.equal(ok.code, 0, shown(ok));
    assert.ok(ok.lines.includes('Active: dark-mode'), shown(ok));

    repo.session(SESSION, { status: 'draft', tags: ['calc'] });
    repo.commit('docs: draft session');
    const before = snap(repo);
    const res = preview(repo, [{ op: 'move-feature', name: 'dark-mode', position: 1 }]);
    assertRejected(res, IN_FLIGHT);
    assert.deepEqual(snap(repo), before);
  });

  test('[R188-05] a source Incubation that is not graduated is rejected', () => {
    const repo = memoryRepo();
    repo.queue({ features: [focus('export', ['calc'])] });
    repo.incubation('idea', 'incubating');
    repo.commit('docs: queue and incubation');
    const line =
      'queue: not-graduated: .workflow/incubations/idea.md: finish it with /incubate, or add the work with a focus.';
    const source = '.workflow/incubations/idea.md';
    const added = preview(repo, [{ op: 'add-feature', name: 'idea', products: ['report'], source }]);
    assertRejected(added, line);
    const amended = preview(repo, [{ op: 'amend-feature', name: 'export', source }]);
    assertRejected(amended, line);
  });

  test('[R188-06] a source Session that does not exist is rejected', () => {
    const repo = memoryRepo();
    repo.queue({ features: [focus('export', ['calc'])] });
    repo.commit('docs: queue');
    const res = preview(repo, [{ op: 'add-feature', name: 'x', products: ['report'], source: SESSION_PATH }]);
    assertRejected(res, `queue: source-missing: ${SESSION_PATH}`);
  });

  test('[R188-07] adding a Feature that has already landed is rejected', () => {
    const repo = memoryRepo();
    repo.queue({ features: [focus('a', ['calc'])] });
    repo.commit('docs: queue');
    repo.session(SESSION, { tags: ['calc'] });
    repo.commit('docs: session');
    repo.land('calc', [SESSION]);
    const before = snap(repo);
    const res = preview(repo, [{ op: 'add-feature', name: 'again', products: ['calc'], source: SESSION_PATH }]);
    assertRejected(res, 'queue: already-landed: again');
    assert.deepEqual(snap(repo), before);
  });

  test('[R188-08] dropping the Feature in flight first lets a Feature take its place', () => {
    const repo = buildingRepo([focus('export', ['calc'])]);
    const res = preview(repo, [
      { op: 'drop', name: 'export' },
      { op: 'add-feature', name: 'x', products: ['report'], focus: 'work x', position: 1 },
    ]);
    assert.equal(res.code, 0, shown(res));
    assert.ok(res.lines.includes('Active: x'), shown(res));
  });
}

// Moved from acceptance/p42-s04.test.mjs.
{
  const CHANGE = JSON.stringify([{ op: 'add-feature', name: 'dark-mode', products: ['calc'], focus: 'dark theme' }]);
  const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };

  // Committed Feature Queue, Session, and spec for calc.
  function base(repo, features = [EXPORT]) {
    repo.queue({ features });
    repo.commit('chore: queue');
    repo.session(SESSION, { tags: ['calc'] });
    repo.commit('docs: session');
    repo.spec('calc', [SESSION]);
    repo.commit('docs: spec');
  }

  test('[R191-14] main checked out with an open Working Branch exits 3 open-working-branch', () => {
    for (const sub of ['preview', 'apply']) {
      const repo = memoryRepo();
      base(repo);
      repo.branch('workflow/calc-p02');
      repo.checkout('workflow/calc-p02');
      repo.plan('calc', {
        next: 'P02 S03',
        rows: [
          ['P01', 'completed'],
          ['P02', 'in progress'],
        ],
      });
      repo.phase('calc', 'P02', [['S03', 'build']]);
      repo.commit('work: calc p02');
      repo.checkout('main');
      const before = snap(repo);
      const res = check(repo, CHANGE);
      const label = `${sub}: ${res.lines?.join('|')}`;
      assert.equal(res.code, 3, label);
      assert.deepEqual(
        res.lines.slice(0, 1),
        ['queue: open-working-branch: switch to workflow/calc-p02, then rerun.'],
        label,
      );
      assert.deepEqual(snap(repo), before, `${sub} changed the repository`);
    }
  });
}
