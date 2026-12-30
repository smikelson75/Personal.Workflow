// Acceptance tests for P41 S02: live stages and the next command of the active Feature, through `queue.mjs status`.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { QUEUE_FILE, linesOf, queueRepo } from '../support/queue-repo.mjs';

const INC = (slug) => `.workflow/incubations/${slug}.md`;

// Runs status, asserts exit 0 first, and returns the stdout lines.
function statusLines(repo) {
  const res = repo.run(['status']);
  assert.equal(res.status, 0, `status exit code (stderr: ${res.stderr})`);
  return linesOf(res.stdout);
}

// Writes and commits the Feature Queue (and graduated Incubations) before anything that belongs to its Features.
function start(repo, features, incubations = []) {
  repo.queue({ features });
  for (const slug of incubations) repo.incubation(slug, 'graduated');
  repo.commit('docs: queue');
}

function assertOrder(lines, expected) {
  let at = -1;
  for (const line of expected) {
    const found = lines.indexOf(line, at + 1);
    assert.ok(found > at, `line ${JSON.stringify(line)} after index ${at} in ${JSON.stringify(lines)}`);
    at = found;
  }
}

test('[R186-03] after the spec names the Session the stage is needs plan and the queue file is unchanged', () => {
  const repo = queueRepo();
  try {
    start(repo, [{ name: 'feature-queue', products: ['workflow-core'], source: INC('feature-queue') }], ['feature-queue']);
    const session = 'context-2026-12-19-2243.md';
    repo.session(session, { names: INC('feature-queue') });
    repo.commit('docs: session');
    repo.spec('workflow-core', []);
    repo.commit('docs(workflow-core): spec');
    repo.plan('workflow-core', { next: 'done' });
    repo.commit('docs(workflow-core): plan');
    repo.spec('workflow-core', [session], { note: 'names the session' });
    repo.commit('docs(workflow-core): name the session');
    const before = readFileSync(join(repo.dir, QUEUE_FILE), 'utf8');
    const lines = statusLines(repo);
    assertOrder(lines, ['Active: feature-queue', '- workflow-core: needs plan (Next: done)']);
    assert.equal(lines.at(-1), 'Next: /work-planner workflow-core');
    assert.equal(readFileSync(join(repo.dir, QUEUE_FILE), 'utf8'), before);
  } finally {
    repo.cleanup();
  }
});

test('[R186-09] an uncommitted final Session that names no Incubation belongs to the active Feature', () => {
  const repo = queueRepo();
  try {
    start(repo, [{ name: 'export', products: ['calc'], focus: 'faster export' }]);
    repo.spec('calc', []);
    repo.commit('docs(calc): spec');
    repo.plan('calc', { next: 'done' });
    repo.commit('docs(calc): plan');
    repo.session('context-2026-12-21-0900.md');
    const lines = statusLines(repo);
    assertOrder(lines, ['Active: export', '- calc: needs spec (Next: done)']);
    assert.equal(lines.at(-1), 'Next: /behavior-spec calc');
  } finally {
    repo.cleanup();
  }
});

test('[R186-30] a reconciled spec of 1.2 MB leaves a Product with a build Card at building', () => {
  const repo = queueRepo();
  try {
    start(repo, [{ name: 'calc-work', products: ['calc'], focus: 'calc work' }]);
    const session = 'context-2026-12-10-0900.md';
    repo.session(session);
    repo.commit('docs: session');
    repo.spec('calc', [session], { note: 'one more rule of a large spec. '.repeat(40000) });
    repo.commit('docs(calc): spec');
    repo.plan('calc', { next: 'P02 S01', rows: [['P01', 'completed'], ['P02', 'in progress']] });
    repo.phase('calc', 'P02', [['S01', 'build']]);
    repo.commit('docs(calc): plan');
    const lines = statusLines(repo);
    assert.ok(lines.includes('- calc: building (Next: P02 S01)'), JSON.stringify(lines));
    assert.equal(lines.at(-1), 'Next: /pull-work calc');
  } finally {
    repo.cleanup();
  }
});
