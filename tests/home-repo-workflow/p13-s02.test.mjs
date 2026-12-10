import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { repoRoot, tempRepo } from '../../.github/tools/workflow-core/support/harness.mjs';

const TOOL = '.github/skills/pull-work/scripts/tracked-docs.mjs';
const TAG = '<!-- tracked-doc: home-repo-workflow -->';
const DOCS = ['README.md', 'language-addons/README.md'];

function missingTrackedDocs(stdout) {
  const covered = new Set();
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^(.*?): (.*)$/.exec(line);
    if (m && m[2].split(', ').includes('home-repo-workflow')) covered.add(m[1]);
  }
  return DOCS.filter((p) => !covered.has(p));
}

function stubSpecs(repo) {
  repo.write('.workflow/specs/home-repo-workflow-spec.md', '# home-repo-workflow spec\n');
  repo.write('.workflow/specs/workflow-core-spec.md', '# workflow-core spec\n');
}

test('[R47-08] check at the source repository names no README or home-repo-workflow plan finding', () => {
  const res = spawnSync(process.execPath, [`${repoRoot}/${TOOL}`, 'check'], { cwd: repoRoot, encoding: 'utf8' });
  assert.equal(res.error, undefined);
  const bad = res.stdout
    .split(/\r?\n/)
    .filter(
      (l) =>
        l.startsWith('README.md:') ||
        l.startsWith('language-addons/README.md:') ||
        l.startsWith('.workflow/plans/home-repo-workflow/'),
    );
  assert.deepEqual(bad, []);
});

test('[R47-09] find reports a README with no home-repo-workflow tag as missing', () => {
  const repo = tempRepo();
  try {
    stubSpecs(repo);
    repo.write('README.md', '# Title\n\nSome text.\n');
    repo.write('language-addons/README.md', `# Addons\n\n${TAG}\n`);
    repo.commit('docs');
    const res = repo.run(TOOL, ['find', 'home-repo-workflow']);
    assert.equal(res.status, 0);
    assert.deepEqual(missingTrackedDocs(res.stdout), ['README.md']);
  } finally {
    repo.cleanup();
  }
});

test('[R47-10] a doubled tag line is reported as missing by find and by path by check', () => {
  const repo = tempRepo();
  try {
    stubSpecs(repo);
    repo.write('README.md', '# Title\n\n<!-- tracked-doc: workflow-core, home-repo-workflow -->\n');
    repo.write('language-addons/README.md', `# Addons\n\n${TAG}\n\nMore.\n\n${TAG}\n`);
    repo.commit('docs');
    const found = repo.run(TOOL, ['find', 'home-repo-workflow']);
    assert.equal(found.status, 0);
    assert.deepEqual(missingTrackedDocs(found.stdout), ['language-addons/README.md']);
    const checked = repo.run(TOOL, ['check']);
    const lines = checked.stdout.split(/\r?\n/);
    assert.ok(
      lines.some((l) => l.startsWith('language-addons/README.md:') && l.endsWith('more than one tag line')),
      checked.stdout,
    );
  } finally {
    repo.cleanup();
  }
});
