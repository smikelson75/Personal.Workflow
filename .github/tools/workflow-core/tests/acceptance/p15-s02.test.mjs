import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL_WORK = '.github/skills/pull-work/SKILL.md';

function section(rel, name) {
  const all = lines(rel);
  const start = all.findIndex((l) => l.trimEnd() === `## ${name}` || l.startsWith(`## ${name} (`));
  assert.notEqual(start, -1, `heading "## ${name}" must exist in ${rel}`);
  const rest = all.slice(start + 1);
  const end = rest.findIndex((l) => /^## /.test(l));
  return end === -1 ? rest : rest.slice(0, end);
}

test('[R140-09] pull-work Branch Landing and Commits integrate doc-refresh.mjs and its safeguards', () => {
  const landing = section(PULL_WORK, 'Branch Landing').join('\n');
  for (const marker of [
    'node .github/skills/pull-work/scripts/doc-refresh.mjs list',
    'node .github/skills/pull-work/scripts/doc-refresh.mjs commit',
    'Tracked Docs:',
    'refresh-gate-failed',
    'hook-rejected',
    '--subject',
    'Triage',
  ]) {
    assert.ok(landing.includes(marker), `## Branch Landing must contain "${marker}"`);
  }

  const statusIdx = landing.indexOf('land.mjs status');
  const listIdx = landing.indexOf('doc-refresh.mjs list');
  const commitIdx = landing.indexOf('doc-refresh.mjs commit');
  assert.ok(statusIdx !== -1 && listIdx > statusIdx, 'doc-refresh.mjs list must follow land.mjs status');
  assert.ok(commitIdx > listIdx, 'doc-refresh.mjs commit must follow doc-refresh.mjs list');

  const commitsRows = section(PULL_WORK, 'Commits').filter((l) => l.startsWith('|')).join('\n');
  assert.ok(
    commitsRows.includes('docs(<slug>): refresh tracked docs'),
    '## Commits must list "docs(<slug>): refresh tracked docs"',
  );
  assert.ok(
    commitsRows.includes('docs: refresh tracked docs'),
    '## Commits must list "docs: refresh tracked docs"',
  );
});
