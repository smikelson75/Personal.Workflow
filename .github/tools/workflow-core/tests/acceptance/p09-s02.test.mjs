import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = '.github/skills/work-planner/scripts/mutation-check.mjs';

function runCheck(repo, args = []) {
  const env = { ...process.env };
  delete env.WORKFLOW_HOME;
  return spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
    cwd: repo.dir,
    encoding: 'utf8',
    env,
  });
}

function outLines(text) {
  const trimmed = text.replace(/\r?\n$/, '');
  return trimmed === '' ? [] : trimmed.split(/\r?\n/);
}

test('[R17-11] mutation-check reports none config and exits 0', () => {
  const repo = tempRepo();
  try {
    repo.write('mutation.workflow.json', '{"addon": "none"}\n');
    const res = runCheck(repo);
    assert.equal(res.status, 0, res.stderr);
    assert.deepEqual(outLines(res.stdout), [
      'warning: mutation: Mutation Config is none',
      'mutation: none',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R17-12] mutation-check reports missing Mutation Config and exits 3', () => {
  const repo = tempRepo();
  try {
    const res = runCheck(repo);
    assert.equal(res.status, 3, res.stderr);
    assert.deepEqual(outLines(res.stdout), [
      'warning: mutation: no Mutation Config at mutation.workflow.json',
      'mutation: skipped - no Mutation Config at mutation.workflow.json',
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R17-13] mutation-check reports unknown key in Mutation Config as invalid and exits 3', () => {
  const repo = tempRepo();
  try {
    repo.write('mutation.workflow.json', '{"addon": "fake-mut", "extra": 1}\n');
    const res = runCheck(repo);
    assert.equal(res.status, 3, res.stderr);
    const lines = outLines(res.stdout);
    assert.equal(lines.length, 2);
    assert.ok(
      lines[0].startsWith('warning: mutation: Mutation Config is invalid - '),
      `unexpected line 1: ${lines[0]}`,
    );
    assert.ok(
      lines[1].startsWith('mutation: skipped - Mutation Config is invalid - '),
      `unexpected line 2: ${lines[1]}`,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R17-14] mutation-check exits 2 with usage on stderr and empty stdout for unknown args', () => {
  const repo = tempRepo();
  try {
    const res = runCheck(repo, ['--bad-arg']);
    assert.equal(res.status, 2);
    assert.equal(res.stdout, '');
    assert.ok(
      res.stderr.includes('usage: node mutation-check.mjs [--record-none]'),
      `unexpected stderr: ${res.stderr}`,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R126-01] mutation-check rejects path-traversal addon name as invalid and exits 3', () => {
  const repo = tempRepo();
  try {
    repo.write('mutation.workflow.json', '{"addon": "../../tools/evil"}\n');
    const res = runCheck(repo);
    assert.equal(res.status, 3, res.stderr);
    const lines = outLines(res.stdout);
    assert.equal(lines.length, 2);
    assert.ok(
      lines[0].startsWith('warning: mutation: Mutation Config is invalid - '),
      `unexpected line 1: ${lines[0]}`,
    );
    assert.ok(
      lines[1].startsWith('mutation: skipped - Mutation Config is invalid - '),
      `unexpected line 2: ${lines[1]}`,
    );
  } finally {
    repo.cleanup();
  }
});

test('[R126-02] mutation-check rejects --since in args, non-string-array args, and non-object JSON as invalid', () => {
  const invalidPayloads = [
    '{"addon": "fake-mut", "args": ["--since", "x"]}\n',
    '{"addon": "fake-mut", "args": [123]}\n',
    '{"addon": "fake-mut", "args": "--config"}\n',
    '[]\n',
    '{not json\n',
  ];

  for (const payload of invalidPayloads) {
    const repo = tempRepo();
    try {
      repo.write('mutation.workflow.json', payload);
      const res = runCheck(repo);
      assert.equal(res.status, 3, `expected exit 3 for ${payload.trim()}, stderr: ${res.stderr}`);
      const lines = outLines(res.stdout);
      assert.equal(lines.length, 2, `expected 2 lines for ${payload.trim()}`);
      assert.ok(
        lines[0].startsWith('warning: mutation: Mutation Config is invalid - '),
        `unexpected line 1 for ${payload.trim()}: ${lines[0]}`,
      );
      assert.ok(
        lines[1].startsWith('mutation: skipped - Mutation Config is invalid - '),
        `unexpected line 2 for ${payload.trim()}: ${lines[1]}`,
      );
    } finally {
      repo.cleanup();
    }
  }
});
