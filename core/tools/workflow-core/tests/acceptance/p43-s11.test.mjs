// P43 S11: an Entry that is dropped and added again under the same name is a new Entry, in `queue.mjs preview`,
// `queue.mjs apply`, and `queue.mjs status`.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { linesOf, NEXT_ALL_DONE, QUEUE_FILE, queueRepo, SCRIPT } from '../support/queue-repo.mjs';

const S1 = 'context-2026-12-01-0900.md';
const EXPORT = { name: 'export', products: ['calc'], focus: 'faster export' };
const DROP_EXPORT = { op: 'drop', name: 'export' };
const ADD_EXPORT = { op: 'add-feature', name: 'export', products: ['report'], focus: 'new' };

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
