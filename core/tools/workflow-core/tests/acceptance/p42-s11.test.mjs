// Regression tests for P42 S12: names inherited from Object.prototype are never a known op, a spec, or a Plan.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { QUEUE_FILE, SCRIPT, linesOf, queueRepo } from '../support/queue-repo.mjs';

const SESSION = 'context-2026-12-21-0900.md';

function withRepo(body) {
  const repo = queueRepo();
  try {
    return body(repo);
  } finally {
    repo.cleanup();
  }
}

function runWith(repo, mode, changes) {
  const res = spawnSync(process.execPath, [SCRIPT, mode], {
    cwd: repo.dir,
    encoding: 'utf8',
    input: JSON.stringify(changes),
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('[R191-22] preview rejects an op named constructor with exit 3 invalid-change', () => {
  withRepo((repo) => {
    const res = runWith(repo, 'preview', [{ op: 'constructor', name: 'x' }]);
    assert.equal(res.status, 3, `exit code; stdout: ${res.stdout} stderr: ${res.stderr}`);
    assert.equal(res.stderr, 'queue: invalid-change: changes[0].op is not a known op\n');
    assert.equal(res.stdout, '');
  });
});

test('[R191-23] apply rejects an op named __proto__ at index 1 and changes nothing', () => {
  withRepo((repo) => {
    repo.queue({ features: [{ name: 'export', products: ['calc'], focus: 'work export' }] });
    repo.commit('docs: queue');
    const head = repo.git('rev-parse', 'HEAD');
    const before = readFileSync(join(repo.dir, QUEUE_FILE));
    const res = runWith(repo, 'apply', [
      { op: 'add-feature', name: 'x', products: ['calc'], focus: 'y' },
      { op: '__proto__', name: 'z' },
    ]);
    assert.equal(res.status, 3, `exit code; stdout: ${res.stdout} stderr: ${res.stderr}`);
    assert.equal(res.stderr, 'queue: invalid-change: changes[1].op is not a known op\n');
    assert.equal(res.stdout, '');
    assert.deepEqual(readFileSync(join(repo.dir, QUEUE_FILE)), before);
    assert.equal(repo.git('rev-parse', 'HEAD'), head);
  });
});

test('[R186-24] a Product named constructor with no spec and no Plan is a new Product', () => {
  withRepo((repo) => {
    const res = runWith(repo, 'preview', [
      { op: 'add-feature', name: 'x', products: ['constructor'], focus: 'y' },
    ]);
    assert.equal(res.status, 0, `exit code; stdout: ${res.stdout} stderr: ${res.stderr}`);
    assert.ok(
      linesOf(res.stdout).includes('- constructor: needs session (new Product)'),
      res.stdout,
    );
  });
});

test('[R186-25] a Product named constructor with a final Session needs a spec', () => {
  withRepo((repo) => {
    repo.write(
      `.workflow/sessions/${SESSION}`,
      [
        '# Context - 2026-12-21 09:00',
        '',
        '- Status: final',
        '- Relationship: new',
        '- Size: small',
        '',
        '## Existing Solution',
        '- none',
        '',
        '## Requirements',
        '- R1 - `constructor`: do it.',
        '',
      ].join('\n'),
    );
    repo.commit('docs: session');
    const res = runWith(repo, 'preview', [
      {
        op: 'add-feature',
        name: 'x',
        products: ['constructor'],
        source: `.workflow/sessions/${SESSION}`,
      },
    ]);
    assert.equal(res.status, 0, `exit code; stdout: ${res.stdout} stderr: ${res.stderr}`);
    const lines = linesOf(res.stdout);
    assert.ok(lines.includes('- constructor: needs spec (new Product)'), res.stdout);
    assert.equal(lines.at(-1), 'Next: /behavior-spec constructor');
  });
});
