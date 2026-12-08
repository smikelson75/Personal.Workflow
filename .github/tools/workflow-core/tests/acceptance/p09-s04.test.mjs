import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, '.github', 'skills', 'work-planner', 'scripts', 'mutation-check.mjs');

function runCheck(cwd, args = []) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    env,
  });
  return { status: res.status, stdout: res.stdout, stderr: res.stderr };
}

test('[R17-19] mutation-check --record-none writes none config when check asks and plain run then exits 0', () => {
  const repo = tempRepo();
  try {
    const res = runCheck(repo.dir, ['--record-none']);
    assert.equal(res.status, 0);
    assert.equal(res.stdout.trimEnd(), 'mutation: none');
    assert.equal(res.stderr, '');

    const configText = readFileSync(join(repo.dir, 'mutation.workflow.json'), 'utf8');
    assert.equal(configText, '{"addon": "none"}\n');

    const plain = runCheck(repo.dir);
    assert.equal(plain.status, 0);
    const plainLines = plain.stdout.trimEnd().split(/\r?\n/);
    assert.ok(plainLines.includes('mutation: none'), `expected "mutation: none" in stdout, got: ${plain.stdout}`);
  } finally {
    repo.cleanup();
  }
});

test('[R17-20] mutation-check --record-none exits 2 and leaves config byte-identical when plain check exits 0', () => {
  const repo = tempRepo();
  try {
    const original = '{"addon":"none"}';
    repo.write('mutation.workflow.json', original);
    const beforeBytes = readFileSync(join(repo.dir, 'mutation.workflow.json'));

    const res = runCheck(repo.dir, ['--record-none']);
    assert.equal(res.status, 2);
    assert.ok(
      res.stderr.includes('mutation-check: --record-none applies only when the check asks the question'),
      `expected error message on stderr, got: ${res.stderr}`,
    );

    const afterBytes = readFileSync(join(repo.dir, 'mutation.workflow.json'));
    assert.deepEqual(afterBytes, beforeBytes);
  } finally {
    repo.cleanup();
  }
});
