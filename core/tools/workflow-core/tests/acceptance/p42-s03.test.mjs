// P42 S03: `queue.mjs apply` commits only the Feature Queue.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { linesOf, QUEUE_FILE, queueRepo, SCRIPT } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const ADD_DARK = JSON.stringify([{ op: 'add-feature', name: 'dark-mode', products: ['calc'], focus: 'dark theme' }]);

function apply(repo, input) {
  const res = spawnSync(process.execPath, [SCRIPT, 'apply'], {
    cwd: repo.dir,
    input,
    encoding: 'utf8',
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const fileBytes = (repo) => readFileSync(join(repo.dir, QUEUE_FILE), 'utf8');

test('[R191-09] apply commits only the Feature Queue and keeps staged and unstaged changes', () => {
  const repo = queueRepo();
  try {
    repo.queue({ features: [{ name: 'export', products: ['calc'], focus: 'faster export' }] });
    repo.write('notes.txt', 'one\n');
    repo.commit('chore: queue and notes');
    repo.write('src/app.mjs', 'export const app = 2;\n');
    repo.git('add', '--', 'src/app.mjs');
    repo.write('notes.txt', 'two\n');
    const before = repo.git('rev-parse', 'HEAD');

    const res = apply(repo, ADD_DARK);
    assert.equal(res.status, 0, res.stderr);
    assert.notEqual(repo.git('rev-parse', 'HEAD'), before, 'HEAD did not move');
    assert.equal(repo.git('log', '-1', '--format=%s'), 'docs(workflow): update feature queue');
    assert.equal(repo.git('show', '--name-only', '--format=', 'HEAD'), QUEUE_FILE);
    assert.equal(repo.git('diff', '--cached', '--name-only'), 'src/app.mjs');
    assert.equal(repo.git('show', ':src/app.mjs'), 'export const app = 2;');
    assert.equal(repo.git('diff', '--name-only'), 'notes.txt');
    assert.equal(readFileSync(join(repo.dir, 'notes.txt'), 'utf8'), 'two\n');
  } finally {
    repo.cleanup();
  }
});

test('[R191-10] apply writes the file, commits it, and prints the commit and the new status', () => {
  const repo = queueRepo();
  try {
    assert.equal(existsSync(join(repo.dir, QUEUE_FILE)), false);
    const res = apply(repo, '[{"op":"add-feature","name":"export","products":["calc"],"focus":"faster export"}]');
    assert.equal(res.status, 0, res.stderr);
    const expected = `${JSON.stringify({ features: [{ name: 'export', products: ['calc'], focus: 'faster export' }], relief: null }, null, 2)}\n`;
    assert.equal(fileBytes(repo), expected);
    const out = linesOf(res.stdout);
    assert.equal(out[0], `Committed ${repo.git('rev-parse', '--short', 'HEAD')} on main.`);
    assert.deepEqual(out.slice(1), repo.status());
    assert.ok(out.length > 1, 'no status lines');
  } finally {
    repo.cleanup();
  }
});

test('[R191-11] apply with an unknown entry exits 3 and changes nothing', () => {
  const repo = queueRepo();
  try {
    repo.queue({ features: [{ name: 'export', products: ['calc'], focus: 'faster export' }] });
    repo.commit('chore: queue');
    const bytes = fileBytes(repo);
    const head = repo.git('rev-parse', 'HEAD');
    const res = apply(repo, JSON.stringify([
      { op: 'add-feature', name: 'x', products: ['calc'], focus: 'y' },
      { op: 'amend-feature', name: 'ghost', focus: 'z' },
    ]));
    assert.equal(res.status, 3, res.stderr);
    assert.equal(res.stdout, '');
    assert.deepEqual(linesOf(res.stderr), ['queue: unknown-entry: ghost']);
    assert.equal(fileBytes(repo), bytes);
    assert.equal(repo.git('rev-parse', 'HEAD'), head);
  } finally {
    repo.cleanup();
  }
});

test('[R191-12] apply on an open Working Branch commits on that branch and leaves main alone', () => {
  const repo = queueRepo();
  try {
    repo.queue({ features: [{ name: 'export', products: ['calc'], focus: 'faster export' }] });
    repo.commit('chore: queue');
    repo.session(SESSION, { tags: ['calc'] });
    repo.commit('docs: session');
    repo.spec('calc', [SESSION]);
    repo.commit('docs: specs');
    repo.git('checkout', '-b', 'workflow/calc-p02');
    repo.plan('calc', { next: 'P02 S03', rows: [['P01', 'completed'], ['P02', 'in progress']] });
    repo.phase('calc', 'P02', [['S01', 'build'], ['S03', 'build']]);
    repo.commit('work: workflow/calc-p02');
    const mainBefore = repo.git('rev-parse', 'main');
    const branchBefore = repo.git('rev-parse', 'HEAD');

    const res = apply(repo, ADD_DARK);
    assert.equal(res.status, 0, res.stderr);
    assert.equal(repo.git('rev-parse', 'main'), mainBefore);
    assert.equal(repo.git('rev-parse', '--abbrev-ref', 'HEAD'), 'workflow/calc-p02');
    assert.equal(repo.git('rev-parse', 'HEAD~1'), branchBefore);
    assert.equal(linesOf(res.stdout)[0], `Committed ${repo.git('rev-parse', '--short', 'HEAD')} on workflow/calc-p02.`);
    assert.ok(fileBytes(repo).includes('dark-mode'));
  } finally {
    repo.cleanup();
  }
});
