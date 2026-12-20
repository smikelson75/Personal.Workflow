// P41 S05: `Mismatch:` lines of `queue.mjs status`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';

function mismatches(out) {
  return linesOf(out).filter((line) => line.startsWith('Mismatch:'));
}

test('[R186-17] an Entry lists a Product that its final Session has no requirement for', () => {
  const repo = queueRepo();
  try {
    repo.queue({ features: [{ name: 'export', products: ['calc', 'report'], focus: 'faster export' }] });
    repo.commit('docs: queue');
    repo.session(SESSION, { tags: ['calc'] });
    repo.commit('docs: session');
    const res = repo.run(['status']);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(mismatches(res.stdout), [
      `Mismatch: export lists report, but ${SESSION} has no requirement for it.`,
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R186-18] a Session names a Product that the Entry does not list', () => {
  const repo = queueRepo();
  try {
    repo.queue({ features: [{ name: 'export', products: ['calc'], focus: 'faster export' }] });
    repo.commit('docs: queue');
    repo.session(SESSION, { tags: ['calc', 'report'] });
    repo.commit('docs: session');
    const res = repo.run(['status']);
    assert.equal(res.status, 0, res.stderr);
    const out = linesOf(res.stdout);
    assert.deepEqual(mismatches(res.stdout), [
      `Mismatch: ${SESSION} names report, which export does not list.`,
    ]);
    assert.equal(out.filter((line) => line.startsWith('- report:')).length, 0);
  } finally {
    repo.cleanup();
  }
});

test('[R186-19] a missing source is a Mismatch line before the Warning line, and status continues', () => {
  const repo = queueRepo();
  try {
    repo.queue({ features: [{ name: 'export', products: ['calc'], source: '.workflow/incubations/export.md' }] });
    repo.commit('docs: queue');
    repo.session(SESSION, { tags: ['calc'] });
    repo.commit('docs: session');
    repo.git('checkout', '-b', 'workflow/calc-p01');
    repo.land('calc', [SESSION], { next: 'P01 S01', rows: [['P01', 'in progress']] });
    repo.phase('calc', 'P01', [['S01', 'build']]);
    repo.commit('docs(calc): phase');
    repo.git('checkout', 'main');
    repo.git('checkout', '-b', 'workflow/calc-p02');
    repo.spec('calc', [SESSION], { note: 'other' });
    repo.commit('docs(calc): spec');
    repo.git('checkout', 'main');
    const res = repo.run(['status']);
    assert.equal(res.status, 0, res.stderr);
    const out = linesOf(res.stdout);
    assert.deepEqual(mismatches(res.stdout), [
      'Mismatch: export source .workflow/incubations/export.md is missing.',
    ]);
    const warn = out.indexOf('Warning: open Working Branches: workflow/calc-p01, workflow/calc-p02');
    assert.notEqual(warn, -1, res.stdout);
    assert.ok(out.findIndex((line) => line.startsWith('Mismatch:')) < warn);
    assert.ok(out.some((line) => line.startsWith('- calc:')));
    assert.equal(out.filter((line) => line.startsWith('Next: ')).length, 1);
    assert.ok(out[out.length - 1].startsWith('Next: '));
  } finally {
    repo.cleanup();
  }
});
