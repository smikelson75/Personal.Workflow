import test from 'node:test';
import assert from 'node:assert/strict';
import { NEXT_ALL_DONE, linesOf, queueRepo } from '../support/queue-repo.mjs';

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

// Queue file [export: report, calc], Session S1 tagged for both, then report lands at carry-forward, calc has a spec and no Plan.
function r18611Repo(repo, next) {
  repo.queue({ features: [feature('export', ['report', 'calc'])] });
  repo.commit('queue: export');
  repo.session(S1, { status: 'final', tags: ['report', 'calc'] });
  repo.commit('session: S1');
  repo.land('report', [S1], { next });
  repo.spec('calc', [S1]);
  repo.commit('spec: calc names S1');
}

test('[R186-11] carry-forward counts as landed, and the Feature is done once every Product has landed', () => {
  withRepo((repo) => {
    r18611Repo(repo, 'carry-forward');
    const first = statusOf(repo).lines;
    assert.ok(first.includes('- report: landed (Next: carry-forward)'), first.join('\n'));
    assert.equal(first.at(-1), 'Next: /work-planner calc');
    repo.land('calc', [S1]);
    const second = statusOf(repo).lines;
    assert.equal(second.at(-1), NEXT_ALL_DONE);
  });
});

test('[R186-12] carry-forward with a Phase number does not count as landed', () => {
  withRepo((repo) => {
    r18611Repo(repo, 'carry-forward P02');
    const { lines } = statusOf(repo);
    assert.ok(lines.includes('- report: planning (Next: carry-forward P02)'), lines.join('\n'));
  });
});

test('[R186-13] a Session stays with the Entry that was current when it was first committed', () => {
  withRepo((repo) => {
    // Queue file [a, b] first, then S1 (a is current), a lands (a is done), then S2 (b is current).
    repo.queue({ features: [feature('a', ['calc']), feature('b', ['calc'])] });
    repo.commit('queue: a, b');
    repo.session(S1, { status: 'final' });
    repo.commit('session: S1');
    repo.land('calc', [S1]);
    repo.session(S2, { status: 'final' });
    repo.commit('session: S2');
    const { lines } = statusOf(repo);
    assert.ok(lines.includes('Active: b'), lines.join('\n'));
    assert.ok(lines.includes('- calc: needs spec (Next: done)'), lines.join('\n'));
  });
});

test('[R186-13] a Session committed before the Feature Queue file existed belongs to no Entry', () => {
  withRepo((repo) => {
    // S2 is committed first, with no queue file. Then the queue file [a, b], then S1 (a is current), then a lands.
    repo.session(S2, { status: 'final' });
    repo.commit('session: S2 before the queue file');
    repo.queue({ features: [feature('a', ['calc']), feature('b', ['calc'])] });
    repo.commit('queue: a, b');
    repo.session(S1, { status: 'final' });
    repo.commit('session: S1');
    repo.land('calc', [S1]);
    const { lines } = statusOf(repo);
    assert.ok(lines.includes('Active: b'), lines.join('\n'));
    assert.ok(lines.includes('- calc: needs session (Next: done)'), lines.join('\n'));
  });
});

test('[R186-14] later work on the Product of a done Feature never reopens it', () => {
  withRepo((repo) => {
    repo.queue({ features: [feature('a', ['calc'])] });
    repo.commit('queue: a');
    repo.session(S1, { status: 'final' });
    repo.commit('session: S1');
    repo.land('calc', [S1]);
    // After a is done: a new Session, a changed spec, then the Plan moves to Next: P05 S01.
    repo.session(S2, { status: 'final' });
    repo.commit('session: S2');
    repo.spec('calc', [S1, S2]);
    repo.commit('spec: calc names S1 and S2');
    repo.plan('calc', { next: 'P05 S01', rows: [['P01', 'completed'], ['P05', 'in progress']] });
    repo.commit('plan: P05 S01');
    const { lines } = statusOf(repo);
    assert.ok(lines[0].endsWith(' - empty'), lines[0]);
    assert.equal(lines.at(-1), NEXT_ALL_DONE);
  });
});

test('[R186-15] removing a done Feature from the file does not change the status output', () => {
  withRepo((repo) => {
    r18610Repo(repo);
    const before = statusOf(repo);
    repo.queue({ features: [feature('b', ['calc'])] });
    repo.commit('queue: remove a');
    const after = statusOf(repo);
    assert.equal(after.stdout, before.stdout);
    assert.ok(after.lines.includes('Active: b'), after.lines.join('\n'));
  });
});

test('[R186-16] a second final Session for a landed Product reopens its stage to needs spec', () => {
  withRepo((repo) => {
    repo.queue({ features: [feature('export', ['calc', 'report'])] });
    repo.commit('queue: export');
    repo.session(S1, { status: 'final', tags: ['calc', 'report'] });
    repo.commit('session: S1');
    repo.land('calc', [S1]);
    const before = statusOf(repo).lines;
    assert.ok(before.includes('- calc: landed (Next: done)'), before.join('\n'));
    repo.session(S2, { status: 'final', tags: ['calc'] });
    repo.commit('session: S2 for calc');
    const { lines } = statusOf(repo);
    assert.ok(lines.includes('- calc: needs spec (Next: done)'), lines.join('\n'));
    assert.equal(lines.filter((line) => line.startsWith('- calc: landed')).length, 0);
  });
});

test('[R187-04] with every Feature done and one parked Incubation, status prints exactly 3 lines', () => {
  withRepo((repo) => {
    repo.queue({ features: [feature('a', ['calc'])] });
    repo.commit('queue: a');
    repo.session(S1, { status: 'final' });
    repo.commit('session: S1');
    repo.land('calc', [S1]);
    repo.incubation('dark-mode', 'incubating');
    repo.commit('incubation: dark-mode');
    const { lines } = statusOf(repo);
    assert.deepEqual(lines, [
      'Feature Queue: main - empty',
      'Parked Incubations: dark-mode',
      NEXT_ALL_DONE,
    ]);
  });
});
