// P42 S01: `queue.mjs preview` checks Feature changes and prints the status they would give.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { QUEUE_FILE, SCRIPT, linesOf, queueRepo } from '../support/queue-repo.mjs';

const PREVIEW_LINE = 'Preview: nothing is written.';

function runWith(repo, args, input = '') {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, input, encoding: 'utf8' });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const preview = (repo, changes) =>
  runWith(repo, ['preview'], typeof changes === 'string' ? changes : JSON.stringify(changes));

const feature = (name, products = ['calc'], focus = `work on ${name}`) => ({ name, products, focus });

// A repository whose committed Feature Queue holds the given Features and no Session.
function withFeatures(...features) {
  const repo = queueRepo();
  repo.queue({ features });
  repo.commit('chore: queue');
  return repo;
}

const queueBytes = (repo) => readFileSync(join(repo.dir, QUEUE_FILE)).toString('hex');

function snap(repo) {
  return {
    queue: queueBytes(repo),
    index: readFileSync(join(repo.dir, '.git', 'index')).toString('hex'),
    head: repo.git('rev-parse', 'HEAD'),
    refs: repo.git('for-each-ref'),
  };
}

test('[R191-03] preview of an add-feature prints the status of the queue with it and changes nothing', () => {
  const repo = withFeatures(feature('export', ['calc'], 'faster export'));
  const ref = withFeatures(feature('export', ['calc'], 'faster export'), feature('dark-mode', ['calc'], 'dark theme'));
  try {
    const expected = ref.run();
    assert.equal(expected.status, 0, expected.stderr);
    assert.ok(expected.stdout.includes('Queued:'), expected.stdout);
    assert.ok(expected.stdout.includes('2. dark-mode - calc'), expected.stdout);
    const before = snap(repo);
    const res = preview(repo, [{ op: 'add-feature', name: 'dark-mode', products: ['calc'], focus: 'dark theme' }]);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(res.stdout, `${PREVIEW_LINE}\n${expected.stdout}`);
    assert.deepEqual(snap(repo), before);
  } finally {
    repo.cleanup();
    ref.cleanup();
  }
});

test('[R191-04] move-feature and add-feature positions order the queue', () => {
  const repo = withFeatures(feature('a'), feature('b'), feature('c'));
  try {
    const moved = preview(repo, [{ op: 'move-feature', name: 'c', position: 1 }]);
    assert.equal(moved.status, 0, moved.stderr);
    const out = linesOf(moved.stdout);
    assert.ok(out.includes('Active: c'), out.join('\n'));
    const a = out.indexOf('2. a - calc');
    const b = out.indexOf('3. b - calc');
    assert.ok(a >= 0 && b > a, out.join('\n'));

    const added = preview(repo, [{ op: 'add-feature', name: 'd', products: ['calc'], focus: 'dd', position: 2 }]);
    assert.equal(added.status, 0, added.stderr);
    const addedOut = linesOf(added.stdout);
    const d = addedOut.indexOf('2. d - calc');
    const b2 = addedOut.indexOf('3. b - calc');
    assert.ok(d >= 0 && b2 > d, addedOut.join('\n'));

    const far = preview(repo, [{ op: 'add-feature', name: 'd', products: ['calc'], focus: 'dd', position: 9 }]);
    assert.equal(far.status, 0, far.stderr);
    const queued = linesOf(far.stdout).filter((line) => /^\d+\. /.test(line));
    assert.equal(queued[queued.length - 1], '4. d - calc', far.stdout);
  } finally {
    repo.cleanup();
  }
});

test('[R191-05] amend-feature with a graduated source gives the brain-storm Next line', () => {
  const repo = queueRepo();
  try {
    repo.queue({ features: [feature('export', ['calc'], 'faster export')] });
    repo.incubation('export', 'graduated');
    repo.commit('chore: queue');
    const res = preview(repo, [{
      op: 'amend-feature',
      name: 'export',
      source: '.workflow/incubations/export.md',
      products: ['calc', 'report'],
    }]);
    assert.equal(res.status, 0, res.stderr);
    const out = linesOf(res.stdout);
    assert.equal(
      out[out.length - 1],
      'Next: /brain-storm from .workflow/incubations/export.md - Feature export, Products: calc, report',
    );
  } finally {
    repo.cleanup();
  }
});

test('[R191-06] drop removes the Feature from the printed status', () => {
  const repo = withFeatures(feature('export'), feature('dark-mode'));
  try {
    const res = preview(repo, [{ op: 'drop', name: 'export' }]);
    assert.equal(res.status, 0, res.stderr);
    const out = linesOf(res.stdout);
    assert.ok(out.includes('Active: dark-mode'), res.stdout);
    assert.ok(!out.slice(1).some((line) => line.includes('export')), res.stdout);
  } finally {
    repo.cleanup();
  }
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
  try {
    for (const [stdin, detail] of cases) {
      const res = preview(repo, stdin);
      assert.equal(res.status, 3, `${stdin}: ${res.stderr}`);
      assert.deepEqual(linesOf(res.stderr), [`queue: invalid-change: ${detail}`], stdin);
      assert.equal(res.stdout, '', stdin);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R191-08] a malformed Feature Queue exits 1 with the repair line and the file unchanged', () => {
  const repo = withFeatures(feature('export'), { name: 'dark-mode', products: [], focus: 'darker' });
  try {
    const before = queueBytes(repo);
    const res = preview(repo, [{ op: 'add-feature', name: 'x', products: ['calc'], focus: 'y' }]);
    assert.equal(res.status, 1, res.stderr);
    assert.equal(
      res.stderr,
      'queue: malformed: features[1].products is empty\n'
        + 'Repair .workflow/feature-queue.json by hand or restore it from git, then rerun.\n',
    );
    assert.equal(res.stdout, '');
    assert.equal(queueBytes(repo), before);
  } finally {
    repo.cleanup();
  }
});

test('[R185-10] preview and apply take no argument: exit 2 with one usage line', () => {
  const repo = withFeatures(feature('export'));
  try {
    for (const args of [['preview', 'extra'], ['apply', 'extra']]) {
      const res = runWith(repo, args, '[]');
      const label = args.join(' ');
      assert.equal(res.status, 2, `${label}: ${res.stderr}`);
      const errLines = linesOf(res.stderr);
      assert.equal(errLines.length, 1, label);
      assert.ok(errLines[0].startsWith('usage: node queue.mjs '), `${label}: ${errLines[0]}`);
      assert.equal(res.stdout, '', label);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R188-01] adding a name that is already in the queue exits 3 with duplicate-name', () => {
  const repo = withFeatures(feature('export'));
  try {
    const res = preview(repo, [{ op: 'add-feature', name: 'export', products: ['calc'], focus: 'again' }]);
    assert.equal(res.status, 3, res.stderr);
    assert.deepEqual(linesOf(res.stderr), ['queue: duplicate-name: export']);
    assert.equal(res.stdout, '');
  } finally {
    repo.cleanup();
  }
});

test('[R188-02] a change of an unknown name exits 3 with unknown-entry and empty stdout', () => {
  const repo = withFeatures(feature('export'));
  try {
    const cases = [
      [{ op: 'amend-feature', name: 'ghost', focus: 'new focus' }],
      [{ op: 'move-feature', name: 'ghost', position: 1 }],
      [{ op: 'drop', name: 'ghost' }],
      [{ op: 'drop', name: 'export' }, { op: 'amend-feature', name: 'ghost', focus: 'new focus' }],
    ];
    for (const changes of cases) {
      const res = preview(repo, changes);
      const label = JSON.stringify(changes);
      assert.equal(res.status, 3, `${label}: ${res.stderr}`);
      assert.deepEqual(linesOf(res.stderr), ['queue: unknown-entry: ghost'], label);
      assert.equal(res.stdout, '', label);
    }
  } finally {
    repo.cleanup();
  }
});
