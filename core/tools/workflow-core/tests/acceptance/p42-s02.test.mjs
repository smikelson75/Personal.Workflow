// Acceptance tests for P42 S02: triage rules of `queue.mjs preview` (Feature in flight, graduated sources, landed work).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { QUEUE_FILE, SCRIPT, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const IN_FLIGHT = 'queue: feature-in-flight: export is in progress; add a Relief, or drop it first.';

function withRepo(body) {
  const repo = queueRepo();
  try {
    return body(repo);
  } finally {
    repo.cleanup();
  }
}

function preview(repo, changes) {
  const res = spawnSync(process.execPath, [SCRIPT, 'preview'], {
    cwd: repo.dir,
    encoding: 'utf8',
    input: JSON.stringify(changes),
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

function queueBytes(repo) {
  return readFileSync(join(repo.dir, QUEUE_FILE));
}

function assertRejected(res, line) {
  assert.equal(res.status, 3, `exit code; stdout: ${res.stdout} stderr: ${res.stderr}`);
  assert.equal(res.stderr, `${line}\n`);
  assert.equal(res.stdout, '');
}

const focus = (name, products) => ({ name, products, focus: `work ${name}` });

// Committed queue file, then a Session, a spec, and a Plan with `Next: P02 S03` on `calc`: calc is at building.
function buildingRepo(repo, features) {
  repo.queue({ features });
  repo.commit('docs: queue');
  repo.session(SESSION, { tags: ['calc'] });
  repo.commit('docs: session');
  repo.spec('calc', [SESSION]);
  repo.commit('docs(calc): spec');
  repo.plan('calc', { next: 'P02 S03', rows: [['P01', 'completed'], ['P02', 'in progress']] });
  repo.phase('calc', 'P02', [['S03', 'build']]);
  repo.commit('docs(calc): plan');
  const lines = repo.status();
  assert.ok(lines.includes('- calc: building (Next: P02 S03)'), lines.join('\n'));
}

test('[R188-03] a change that puts a Feature ahead of one in flight is rejected', () => {
  withRepo((repo) => {
    buildingRepo(repo, [focus('export', ['calc']), focus('dark-mode', ['report'])]);
    const before = queueBytes(repo);
    assertRejected(
      preview(repo, [{ op: 'move-feature', name: 'dark-mode', position: 1 }]),
      IN_FLIGHT,
    );
    assertRejected(
      preview(repo, [{ op: 'add-feature', name: 'x', products: ['report'], focus: 'work x', position: 1 }]),
      IN_FLIGHT,
    );
    assert.deepEqual(queueBytes(repo), before);
  });
});
