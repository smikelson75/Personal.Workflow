// P42 S08: a parked Incubation's Status starts with `incubating`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { NEXT_EMPTY, linesOf, queueRepo } from '../support/queue-repo.mjs';

test('[R186-23] a Status that starts with incubating parks the Incubation', () => {
  const repo = queueRepo();
  try {
    const dir = '.workflow/incubations';
    repo.write(`${dir}/a.md`, '# Incubation - a\n\nStatus: incubatingx\n');
    repo.write(`${dir}/b.md`, '# Incubation - b\n\nStatus: incubating\n');
    repo.commit('docs: incubations');
    const res = repo.run();
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(linesOf(res.stdout), [
      'Feature Queue: main - empty',
      'Parked Incubations: a, b',
      NEXT_EMPTY,
    ]);
  } finally {
    repo.cleanup();
  }
});
