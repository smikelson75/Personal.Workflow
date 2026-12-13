import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../../support/harness.mjs';

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `${heading} missing`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.findIndex((line, i) => i > start && /^#{1,6} /.test(line) && line.match(/^#+/)[0].length <= level);
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

test('[R149-11] pull-work Triage titles a fixture-scope test-fix card Repair fixtures for <SMM>', () => {
  const triage = section('.github/skills/pull-work/SKILL.md', '## Triage');
  const rows = triage.filter((line) => line.startsWith('| failing test of a completed slice'));
  const row = rows.find((line) => line.includes('Scope: fixture'));
  assert.ok(row, 'no fixture row');
  assert.ok(row.includes('## SNN - Repair fixtures for <SMM>'), 'row lacks the Repair fixtures title');
});

test('[R149-12] work-planner Revise titles a fixture-scope test-fix card Repair fixtures for <SMM>', () => {
  const revise = section('.github/skills/work-planner/SKILL.md', '### Revise');
  const bullets = revise.filter((line) => line.startsWith('- The test fails only with extra output'));
  assert.equal(bullets.length, 1);
  assert.ok(bullets[0].includes('Scope: fixture'));
  assert.ok(bullets[0].includes('## SNN - Repair fixtures for <SMM>'), 'bullet lacks the Repair fixtures title');
});
