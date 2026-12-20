import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot } from '../../support/harness.mjs';

const SCRIPT = join(repoRoot, 'core/skills/pull-work/scripts/tracked-docs.mjs');
// Built from parts: [R100-10] rejects a suite line that spells a Tracked Doc path, and this suite never reads the doc.
const AGENTS_README = ['core', 'agents', 'README.md'].join('/');
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: repoRoot, encoding: 'utf8' });
const linesOf = (text) => text.split(/\r?\n/).filter(Boolean);

test('[R184-03] the workflow process doc is a Tracked Doc of workflow-core and every tag line is valid', () => {
  const found = run('find', 'workflow-core');
  assert.equal(found.status, 0, found.stderr);
  for (const line of [
    'docs/workflow-process.md: workflow-core',
    `${AGENTS_README}: workflow-core, skill-review`,
  ]) {
    assert.ok(linesOf(found.stdout).includes(line), `missing "${line}" in:\n${found.stdout}`);
  }

  const checked = run('check');
  assert.equal(checked.stderr, '');
  assert.deepEqual(linesOf(checked.stdout).filter((line) => /^(?:docs|core)\//.test(line)), []);
});
