import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const WORK_PLANNER = '.github/skills/work-planner/SKILL.md';

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading);
  assert.ok(start !== -1, `${rel} must have a line exactly "${heading}"`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    const m = all[i].match(/^(#+) /);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R95-02] work-planner Phase Review has one line naming the small lane commit and the Continue line', () => {
  const markers = ['`small`', 'test(<slug>): add PNN acceptance tests', 'Continue line'];
  const found = section(WORK_PLANNER, '### Phase Review (`Next: phase review PNN`)').find((l) =>
    markers.every((m) => l.includes(m)),
  );
  assert.ok(found !== undefined, `Phase Review must have one line containing all of: ${markers.join(' | ')}`);
});

test('[R95-03] work-planner Lanes small bullet names /pull-work', () => {
  const found = section(WORK_PLANNER, '## Lanes').find((l) => l.startsWith('- `small`:'));
  assert.ok(found !== undefined, 'Lanes must have a line starting "- `small`:"');
  assert.ok(found.includes('/pull-work'), 'the small bullet must contain "/pull-work"');
});
