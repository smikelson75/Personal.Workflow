import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { QUEUE_FILE, SCRIPT, linesOf, queueRepo } from '../support/queue-repo.mjs';

const S1 = 'context-2026-12-01-0900.md';

const feature = (name, products, focus = `work ${name}`) => ({ name, products, focus });

function withRepo(body) {
  const repo = queueRepo();
  try {
    return body(repo);
  } finally {
    repo.cleanup();
  }
}

// Runs queue.mjs with the changes on stdin.
function runWith(repo, args, input) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repo.dir, encoding: 'utf8', input });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const fileBytes = (repo, rel) => (existsSync(join(repo.dir, rel)) ? readFileSync(join(repo.dir, rel)) : null);
const head = (repo) => repo.git('rev-parse', 'HEAD');

function installRejectingHook(repo) {
  const hooksDir = join(repo.dir, '.git', 'test-hooks');
  mkdirSync(hooksDir, { recursive: true });
  const hookPath = join(hooksDir, 'pre-commit');
  writeFileSync(hookPath, '#!/bin/sh\necho "hook says no"\nexit 1\n', 'utf8');
  try {
    chmodSync(hookPath, 0o755);
  } catch {
    // Best effort on platforms without POSIX mode bits.
  }
  repo.git('config', 'core.hooksPath', '.git/test-hooks');
}

const ADD_EXPORT = JSON.stringify([{ op: 'add-feature', name: 'export', products: ['calc'], focus: 'faster export' }]);

function assertRejected(repo, before) {
  const res = runWith(repo, ['apply'], ADD_EXPORT);
  assert.equal(res.status, 1, `exit code; stderr: ${res.stderr}`);
  const errLines = linesOf(res.stderr);
  assert.equal(errLines[0], 'queue: commit-failed', res.stderr);
  assert.ok(errLines.slice(1).some((line) => line.includes('hook says no')), res.stderr);
  assert.equal(res.stdout, '');
  assert.deepEqual(fileBytes(repo, QUEUE_FILE), before.file);
  assert.deepEqual(fileBytes(repo, '.git/index'), before.index);
  assert.equal(head(repo), before.head);
}

function snapshot(repo) {
  return { file: fileBytes(repo, QUEUE_FILE), index: fileBytes(repo, '.git/index'), head: head(repo) };
}

test('[R191-17] a rejected commit leaves no Feature Queue, the index, and HEAD as they were', () => {
  withRepo((repo) => {
    installRejectingHook(repo);
    const before = snapshot(repo);
    assert.equal(before.file, null);
    assertRejected(repo, before);
    assert.equal(existsSync(join(repo.dir, QUEUE_FILE)), false);
  });
});

test('[R191-17] a rejected commit leaves an existing committed Feature Queue byte-identical', () => {
  withRepo((repo) => {
    repo.queue({ features: [feature('b', ['calc'])] });
    repo.commit('queue: b');
    installRejectingHook(repo);
    const before = snapshot(repo);
    assert.notEqual(before.file, null);
    assertRejected(repo, before);
  });
});

// Queue file [a, b], Session S1 (a is current), then calc lands: a is done and still in the file.
function doneRepo(repo) {
  repo.queue({ features: [feature('a', ['calc']), feature('b', ['calc'])] });
  repo.commit('queue: a, b');
  repo.session(S1, { status: 'final' });
  repo.commit('session: S1');
  repo.land('calc', [S1]);
}

const committedQueue = (repo) => JSON.parse(repo.git('show', `HEAD:${QUEUE_FILE}`));
const names = (queue) => queue.features.map((f) => f.name);

test('[R191-18] apply of an add-feature removes the done Feature from the committed file', () => {
  withRepo((repo) => {
    doneRepo(repo);
    assert.deepEqual(names(committedQueue(repo)), ['a', 'b']);
    const before = head(repo);
    const res = runWith(repo, ['apply'], JSON.stringify([{ op: 'add-feature', name: 'c', products: ['calc'], focus: 'work c' }]));
    assert.equal(res.status, 0, `exit code; stderr: ${res.stderr}`);
    assert.notEqual(head(repo), before);
    assert.deepEqual(names(committedQueue(repo)), ['b', 'c']);
    assert.deepEqual(names(JSON.parse(readFileSync(join(repo.dir, QUEUE_FILE), 'utf8'))), ['b', 'c']);
  });
});

test('[R191-18] apply of an empty array commits a file that holds only the not-done Feature', () => {
  withRepo((repo) => {
    doneRepo(repo);
    const before = head(repo);
    const res = runWith(repo, ['apply'], '[]');
    assert.equal(res.status, 0, `exit code; stderr: ${res.stderr}`);
    assert.notEqual(head(repo), before);
    assert.deepEqual(names(committedQueue(repo)), ['b']);
  });
});

test('[R191-19] an empty array with no done Feature in the file writes and commits nothing', () => {
  withRepo((repo) => {
    repo.queue({ features: [feature('b', ['calc'])] });
    repo.commit('queue: b');
    const before = snapshot(repo);
    const expected = runWith(repo, ['status'], undefined);
    assert.equal(expected.status, 0, expected.stderr);
    const res = runWith(repo, ['apply'], '[]');
    assert.equal(res.status, 0, `exit code; stderr: ${res.stderr}`);
    assert.equal(res.stdout, expected.stdout);
    assert.equal(head(repo), before.head);
    assert.deepEqual(fileBytes(repo, QUEUE_FILE), before.file);
  });
});

test('[R191-19] an empty array with no Feature Queue file creates no file and no commit', () => {
  withRepo((repo) => {
    const before = head(repo);
    const expected = runWith(repo, ['status'], undefined);
    assert.equal(expected.status, 0, expected.stderr);
    const res = runWith(repo, ['apply'], '[]');
    assert.equal(res.status, 0, `exit code; stderr: ${res.stderr}`);
    assert.equal(res.stdout, expected.stdout);
    assert.equal(head(repo), before);
    assert.equal(existsSync(join(repo.dir, QUEUE_FILE)), false);
  });
});
