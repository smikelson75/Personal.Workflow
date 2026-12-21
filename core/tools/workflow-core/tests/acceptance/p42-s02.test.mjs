// Acceptance tests for P42 S02: triage rules of `queue.mjs preview` (Feature in flight, graduated sources, landed work).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { QUEUE_FILE, SCRIPT, linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const SESSION_PATH = `.workflow/sessions/${SESSION}`;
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

test('[R188-04] a Feature with no Session may be passed, one with a draft Session may not', () => {
  withRepo((repo) => {
    repo.queue({ features: [focus('export', ['calc']), focus('dark-mode', ['report'])] });
    repo.commit('docs: queue');
    const ok = preview(repo, [{ op: 'move-feature', name: 'dark-mode', position: 1 }]);
    assert.equal(ok.status, 0, ok.stderr);
    assert.ok(linesOf(ok.stdout).includes('Active: dark-mode'), ok.stdout);

    repo.session(SESSION, { status: 'draft', tags: ['calc'] });
    repo.commit('docs: draft session');
    const before = queueBytes(repo);
    assertRejected(
      preview(repo, [{ op: 'move-feature', name: 'dark-mode', position: 1 }]),
      IN_FLIGHT,
    );
    assert.deepEqual(queueBytes(repo), before);
  });
});

test('[R188-05] a source Incubation that is not graduated is rejected', () => {
  withRepo((repo) => {
    repo.queue({ features: [focus('export', ['calc'])] });
    repo.incubation('idea', 'incubating');
    repo.commit('docs: queue and incubation');
    const line = 'queue: not-graduated: .workflow/incubations/idea.md: finish it with /incubate, or add the work with a focus.';
    const source = '.workflow/incubations/idea.md';
    assertRejected(preview(repo, [{ op: 'add-feature', name: 'idea', products: ['report'], source }]), line);
    assertRejected(preview(repo, [{ op: 'amend-feature', name: 'export', source }]), line);
  });
});

test('[R188-06] a source Session that does not exist is rejected', () => {
  withRepo((repo) => {
    repo.queue({ features: [focus('export', ['calc'])] });
    repo.commit('docs: queue');
    assertRejected(
      preview(repo, [{ op: 'add-feature', name: 'x', products: ['report'], source: SESSION_PATH }]),
      `queue: source-missing: ${SESSION_PATH}`,
    );
  });
});

test('[R188-07] adding a Feature that has already landed is rejected', () => {
  withRepo((repo) => {
    repo.queue({ features: [focus('a', ['calc'])] });
    repo.commit('docs: queue');
    repo.session(SESSION, { tags: ['calc'] });
    repo.commit('docs: session');
    repo.land('calc', [SESSION]);
    const before = queueBytes(repo);
    assertRejected(
      preview(repo, [{ op: 'add-feature', name: 'again', products: ['calc'], source: SESSION_PATH }]),
      'queue: already-landed: again',
    );
    assert.deepEqual(queueBytes(repo), before);
  });
});

test('[R188-08] dropping the Feature in flight first lets a Feature take its place', () => {
  withRepo((repo) => {
    buildingRepo(repo, [focus('export', ['calc'])]);
    const res = preview(repo, [
      { op: 'drop', name: 'export' },
      { op: 'add-feature', name: 'x', products: ['report'], focus: 'work x', position: 1 },
    ]);
    assert.equal(res.status, 0, res.stderr);
    assert.ok(linesOf(res.stdout).includes('Active: x'), res.stdout);
  });
});
