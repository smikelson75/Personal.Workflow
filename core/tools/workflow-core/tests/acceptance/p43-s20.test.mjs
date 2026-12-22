// P43 S20: /queue finds an Entry by its words without the ending; `queue.mjs` itself takes the full name only.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { repoRoot } from '../../support/harness.mjs';
import { linesOf, QUEUE_FILE, queueRepo, SCRIPT } from '../support/queue-repo.mjs';

const SKILL_FILE = join(repoRoot, 'core/skills/queue/SKILL.md');
const feature = (name) => ({ name, products: ['calc'], focus: `work on ${name}` });
const DROP_EXPORT = [{ op: 'drop', name: 'export' }];

// A repository whose committed Feature Queue holds one Feature per name.
function withQueue(names, body) {
  const repo = queueRepo();
  try {
    repo.queue({ features: names.map(feature) });
    repo.commit('queue: start');
    body(repo);
  } finally {
    repo.cleanup();
  }
}

function run(repo, command, changes) {
  const res = spawnSync(process.execPath, [SCRIPT, command], { cwd: repo.dir, input: JSON.stringify(changes), encoding: 'utf8' });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

const committed = (repo) => JSON.parse(repo.git('show', `HEAD:${QUEUE_FILE}`)).features;

test('[R188-25] the Existing Entry line orders the full name, and a question before step 4 when more than one fits', () => {
  assert.ok(existsSync(SKILL_FILE), 'core/skills/queue/SKILL.md exists');
  const all = readFileSync(SKILL_FILE, 'utf8').split(/\r?\n/);
  const start = all.indexOf('## Triage');
  assert.ok(start >= 0, 'SKILL.md holds a `## Triage` heading');
  const next = all.findIndex((l, i) => i > start && l.startsWith('## '));
  const found = all.slice(start + 1, next < 0 ? all.length : next).filter((l) => l.startsWith('- Existing Entry:'));
  assert.equal(found.length, 1, 'the Triage section holds one line that starts - Existing Entry:');
  for (const part of ['full name', 'status', 'ending', 'amend-feature', 'move-feature', 'drop', 'amend-relief', 'which', 'before step 4']) {
    assert.ok(found[0].includes(part), `- Existing Entry: holds ${part}`);
  }
});

test('[R188-26] drop of a full name with no ending drops only that Entry', () => {
  withQueue(['export', 'export-a1b2c', 'dark-mode'], (repo) => {
    const res = run(repo, 'apply', DROP_EXPORT);
    assert.equal(res.status, 0, `exit code; stderr: ${res.stderr}`);
    assert.deepEqual(committed(repo), [feature('export-a1b2c'), feature('dark-mode')]);
  });
});

test('[R188-27] queue.mjs never guesses an Entry from its words, and drops the one that the full name means', () => {
  withQueue(['export-a1b2c', 'export-9zk4q'], (repo) => {
    const snap = () => ({ head: repo.git('rev-parse', 'HEAD'), file: readFileSync(join(repo.dir, QUEUE_FILE), 'utf8') });
    const before = snap();
    for (const command of ['preview', 'apply']) {
      const res = run(repo, command, DROP_EXPORT);
      assert.equal(res.status, 3, `${command}: exit code; stderr: ${res.stderr}`);
      assert.deepEqual(linesOf(res.stderr), ['queue: unknown-entry: export'], command);
      assert.equal(res.stdout, '', command);
      assert.deepEqual(snap(), before, `${command} changed HEAD or the file`);
    }
    const res = run(repo, 'apply', [{ op: 'drop', name: 'export-9zk4q' }]);
    assert.equal(res.status, 0, `exit code; stderr: ${res.stderr}`);
    assert.deepEqual(committed(repo), [feature('export-a1b2c')]);
  });
});
