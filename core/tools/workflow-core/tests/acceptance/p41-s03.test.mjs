import test from 'node:test';
import assert from 'node:assert/strict';
import { linesOf, queueRepo } from '../support/queue-repo.mjs';

const S1 = 'context-2026-12-01-0900.md';
const S2 = 'context-2026-12-02-0900.md';

const feature = (name, products, focus = `work ${name}`) => ({ name, products, focus });

function statusOf(repo) {
  const res = repo.run(['status']);
  assert.equal(res.status, 0, `status exit code; stderr: ${res.stderr}`);
  assert.equal(res.stderr, '');
  return { stdout: res.stdout, lines: linesOf(res.stdout) };
}

function withRepo(body) {
  const repo = queueRepo();
  try {
    return body(repo);
  } finally {
    repo.cleanup();
  }
}

// Commit order on main: queue file [a], Session S1 (a is active), calc spec + Plan at done (a is done),
// queue file [a, b], Session S2 (b is current), then a spec that names S1 and S2 with the Plan not reconciled with it.
function r18610Repo(repo) {
  repo.queue({ features: [feature('a', ['calc'])] });
  repo.commit('queue: a');
  repo.session(S1, { status: 'final' });
  repo.commit('session: S1');
  repo.land('calc', [S1]);
  repo.queue({ features: [feature('a', ['calc']), feature('b', ['calc'])] });
  repo.commit('queue: a, b');
  repo.session(S2, { status: 'final' });
  repo.commit('session: S2');
  repo.spec('calc', [S1, S2]);
  repo.commit('spec: calc names S1 and S2');
}

test('[R186-10] a done Feature gives way to the next Feature with no write to the Feature Queue', () => {
  withRepo((repo) => {
    r18610Repo(repo);
    const { lines } = statusOf(repo);
    assert.ok(lines.includes('Active: b'), lines.join('\n'));
    assert.ok(lines.includes('- calc: needs plan (Next: done)'), lines.join('\n'));
    assert.equal(lines.filter((line) => /^(Active|Paused): a$|^\d+\. a - /.test(line)).length, 0);
    assert.equal(lines.at(-1), 'Next: /work-planner calc');
  });
});
