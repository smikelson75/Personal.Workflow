import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { repoRoot } from '../../.github/tools/workflow-core/support/harness.mjs';

const SCRIPT = '.github/skills/pull-work/scripts/tracked-docs.mjs';
const SLUG = 'home-repo-workflow';
const REQUIRED = ['README.md', 'language-addons/README.md'];

function find(slug) {
  const result = spawnSync(process.execPath, [SCRIPT, 'find', slug], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(result.status, 0, `tracked-docs find ${slug} exits 0: ${result.stderr}`);
  return result.stdout;
}

function slugsByPath(stdout) {
  const map = new Map();
  for (const line of stdout.split(/\r?\n/)) {
    const index = line.indexOf(': ');
    if (index < 0) continue;
    map.set(line.slice(0, index).trim(), line.slice(index + 2).trim().split(', '));
  }
  return map;
}

function missingTrackedDocs(stdout) {
  const map = slugsByPath(stdout);
  return REQUIRED.filter((path) => !(map.get(path) ?? []).includes(SLUG));
}

test('[R47-07] README.md and language-addons/README.md are tracked under home-repo-workflow; README.md keeps workflow-core', () => {
  const missing = missingTrackedDocs(find(SLUG));
  assert.deepEqual(missing, [], `not tracked under ${SLUG}: ${missing.join(', ')}`);

  const readmeSlugs = slugsByPath(find('workflow-core')).get('README.md') ?? [];
  assert.ok(readmeSlugs.includes('workflow-core'), 'README.md slugs include workflow-core');
});
