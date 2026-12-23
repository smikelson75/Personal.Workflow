import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../../support/harness.mjs';

const PLANNER = 'core/skills/work-planner/SKILL.md';

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `${heading} missing in ${path}`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.findIndex((line, i) => i > start && /^#{1,6} /.test(line) && line.match(/^#+/)[0].length <= level);
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function only(sectionLines, prefix) {
  const found = sectionLines.filter((line) => line.startsWith(prefix));
  assert.equal(found.length, 1, `expected exactly one line starting ${prefix}, found ${found.length}`);
  return found[0];
}

test('[R193-38] work-planner Setup Build has one Retry line naming Lint stopped: and no retry', () => {
  const line = only(section(PLANNER, '### Setup Build'), '- Retry:');
  assert.ok(line.includes('Lint stopped:'), 'Retry line lacks "Lint stopped:"');
  assert.ok(line.replace(/`/g, '').toLowerCase().includes('no retry'), 'Retry line lacks "no retry"');
});
