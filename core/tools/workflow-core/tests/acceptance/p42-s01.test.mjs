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
