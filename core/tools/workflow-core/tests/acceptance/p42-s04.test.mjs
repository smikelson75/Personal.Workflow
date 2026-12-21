// P42 S04: preview and apply stop on an uncommitted Feature Queue, an open Working Branch on main, a detached HEAD, or a merge.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { QUEUE_FILE, SCRIPT, linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const CHANGE = JSON.stringify([{ op: 'add-feature', name: 'dark-mode', products: ['calc'], focus: 'dark theme' }]);
const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const DARK = { name: 'dark-mode', products: ['calc'], focus: 'dark theme' };

function exec(repo, sub, input = CHANGE) {
  const res = spawnSync(process.execPath, [SCRIPT, sub], { cwd: repo.dir, encoding: 'utf8', input });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

// Bytes of the queue file, the index, and HEAD.
function snap(repo) {
  const file = join(repo.dir, QUEUE_FILE);
  const index = join(repo.dir, '.git', 'index');
  return {
    file: existsSync(file) ? readFileSync(file, 'utf8') : null,
    index: existsSync(index) ? readFileSync(index).toString('hex') : null,
    head: repo.git('rev-parse', 'HEAD'),
  };
}

// Committed Feature Queue, Session, and spec for calc.
function base(repo, features = [EXPORT]) {
  repo.queue({ features });
  repo.commit('chore: queue');
  repo.session(SESSION, { tags: ['calc'] });
  repo.commit('docs: session');
  repo.spec('calc', [SESSION]);
  repo.commit('docs: spec');
}

function expectStop(repo, sub, line, code = 3) {
  const before = snap(repo);
  const res = exec(repo, sub);
  const label = `${sub}: ${res.stdout}|${res.stderr}`;
  assert.equal(res.status, code, label);
  assert.equal(res.stdout, '', label);
  assert.deepEqual(linesOf(res.stderr).slice(0, 1), [line], label);
  assert.deepEqual(snap(repo), before, `${sub} changed the repository`);
}

const SUBS = ['preview', 'apply'];

test('[R191-13] an uncommitted Feature Queue (unstaged, staged, or untracked) exits 3 queue-uncommitted', () => {
  const line = 'queue: queue-uncommitted: commit or restore .workflow/feature-queue.json first.';
  for (const mode of ['unstaged', 'staged', 'untracked']) {
    for (const sub of SUBS) {
      const repo = queueRepo();
      try {
        if (mode === 'untracked') {
          repo.queue({ features: [EXPORT] });
        } else {
          base(repo);
          repo.queue({ features: [EXPORT, DARK] });
          if (mode === 'staged') repo.git('add', '--', QUEUE_FILE);
        }
        expectStop(repo, sub, line);
      } finally {
        repo.cleanup();
      }
    }
  }
});

test('[R191-14] main checked out with an open Working Branch exits 3 open-working-branch', () => {
  for (const sub of SUBS) {
    const repo = queueRepo();
    try {
      base(repo);
      repo.git('checkout', '-b', 'workflow/calc-p02');
      repo.plan('calc', { next: 'P02 S03', rows: [['P01', 'completed'], ['P02', 'in progress']] });
      repo.phase('calc', 'P02', [['S03', 'build']]);
      repo.commit('work: calc p02');
      repo.git('checkout', 'main');
      expectStop(repo, sub, 'queue: open-working-branch: switch to workflow/calc-p02, then rerun.');
    } finally {
      repo.cleanup();
    }
  }
});

test('[R191-15] a detached HEAD exits 3 detached-head and a merge in progress exits 3 merge-in-progress', () => {
  for (const sub of SUBS) {
    const repo = queueRepo();
    try {
      base(repo);
      repo.git('checkout', '--detach');
      expectStop(repo, sub, 'queue: detached-head');
    } finally {
      repo.cleanup();
    }
  }
  for (const sub of SUBS) {
    const repo = queueRepo();
    try {
      base(repo);
      repo.git('branch', 'side');
      repo.git('checkout', 'side');
      repo.write('src/app.mjs', 'export const app = 2;\n');
      repo.commit('feat: side');
      repo.git('checkout', 'main');
      repo.write('src/app.mjs', 'export const app = 3;\n');
      repo.commit('feat: main');
      const merge = spawnSync('git', ['merge', 'side', '--no-edit'], { cwd: repo.dir, encoding: 'utf8' });
      assert.notEqual(merge.status, 0, 'the merge must conflict');
      expectStop(repo, sub, 'queue: merge-in-progress');
    } finally {
      repo.cleanup();
    }
  }
});

test('[R191-16] apply on a committed malformed Feature Queue exits 1 and changes nothing', () => {
  const repo = queueRepo();
  try {
    base(repo, [EXPORT, { name: 'dark-mode', products: [], focus: 'dark theme' }]);
    expectStop(repo, 'apply', 'queue: malformed: features[1].products is empty', 1);
  } finally {
    repo.cleanup();
  }
});
