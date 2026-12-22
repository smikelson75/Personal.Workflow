// P43 S09: a Relief starts, ends, and hands over to the next Feature with no write to the Feature Queue.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { linesOf, QUEUE_FILE, queueRepo, SCRIPT } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';
const BRANCH = 'workflow/calc-p02';
const ADD_RELIEF = JSON.stringify([
  { op: 'add-relief', name: 'fix-total', product: 'calc', route: 'defect', focus: 'total ignores negative rows' },
]);
const PENDING = `Relief: fix-total on calc (defect) - pending until ${BRANCH} lands on main`;
const ACTIVE = 'Relief: fix-total on calc (defect) - active';

// The committed bytes of the Feature Queue on main, untrimmed.
function mainBytes(repo) {
  const res = spawnSync('git', ['show', `main:${QUEUE_FILE}`], { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

function status(repo) {
  const res = repo.run();
  assert.equal(res.status, 0, `status exit: ${res.stderr}`);
  return linesOf(res.stdout);
}

// Commits a new state of the calc Plan on main, as the landing of a Phase does.
function landPhase(repo, subject, next, rows) {
  repo.plan('calc', { next, rows });
  repo.commit(subject);
}

test('[Q-zero-bookkeeping] a Relief starts, ends, and hands over to the next Feature with no write to the Feature Queue', () => {
  const repo = queueRepo();
  try {
    repo.queue({
      features: [
        { name: 'export', products: ['calc'], focus: 'faster export' },
        { name: 'dark-mode', products: ['report'], focus: 'dark theme' },
      ],
    });
    repo.commit('chore: queue');
    repo.session(SESSION, { tags: ['calc'] });
    repo.commit('docs: session');
    repo.land('calc', [SESSION], { next: 'plan P02', rows: [['P01', 'completed'], ['P02', 'planned']] });

    repo.git('checkout', '-b', BRANCH);
    repo.plan('calc', { next: 'P02 S01', rows: [['P01', 'completed'], ['P02', 'in progress']] });
    repo.phase('calc', 'P02', [['S01', 'build']]);
    repo.commit('work: start P02');

    const applied = spawnSync(process.execPath, [SCRIPT, 'apply'], { cwd: repo.dir, input: ADD_RELIEF, encoding: 'utf8' });
    assert.equal(applied.status, 0, `apply exit: ${applied.stderr}`);
    const written = readFileSync(join(repo.dir, QUEUE_FILE), 'utf8');

    const pending = status(repo);
    assert.ok(pending.includes(PENDING), pending.join('\n'));
    assert.ok(pending.includes('Active: export'), pending.join('\n'));
    assert.equal(pending.at(-1), 'Next: /pull-work calc');

    // P02 lands on main as one squash commit, and its branch is deleted.
    repo.plan('calc', { next: 'plan P03', rows: [['P01', 'completed'], ['P02', 'completed'], ['P03', 'planned']] });
    repo.commit('work: complete P02');
    repo.git('checkout', 'main');
    repo.git('merge', '--squash', BRANCH);
    repo.git('commit', '-m', 'feat(calc): land P02');
    repo.git('branch', '-D', BRANCH);

    const active = status(repo);
    assert.ok(active.includes(ACTIVE), active.join('\n'));
    assert.ok(active.includes('Paused: export'), active.join('\n'));
    assert.equal(active.at(-1), 'Next: /work-planner calc bug: total ignores negative rows');
    assert.equal(mainBytes(repo), written);

    // The Relief's Phase takes the number P03, and the waiting Phase of export moves to P04.
    landPhase(repo, 'feat(calc): land P03', 'plan P04',
      [['P01', 'completed'], ['P02', 'completed'], ['P03', 'completed'], ['P04', 'planned']]);

    const resumed = status(repo);
    assert.ok(resumed.includes('Active: export'), resumed.join('\n'));
    assert.deepEqual(resumed.filter((line) => line.startsWith('Relief:')), []);
    assert.equal(resumed.at(-1), 'Next: /work-planner calc');
    assert.equal(mainBytes(repo), written);

    landPhase(repo, 'feat(calc): land P04', 'done',
      [['P01', 'completed'], ['P02', 'completed'], ['P03', 'completed'], ['P04', 'completed']]);

    const handedOver = status(repo);
    assert.ok(handedOver.includes('Active: dark-mode'), handedOver.join('\n'));
    assert.deepEqual(handedOver.filter((line) => line.startsWith('Relief:')), []);
    assert.equal(handedOver.at(-1), 'Next: /brain-storm dark theme - Feature dark-mode, Products: report');
    assert.equal(mainBytes(repo), written);
    // No status run left a change to the file that is not committed.
    assert.equal(repo.git('status', '--porcelain', '--', QUEUE_FILE), '');
  } finally {
    repo.cleanup();
  }
});
