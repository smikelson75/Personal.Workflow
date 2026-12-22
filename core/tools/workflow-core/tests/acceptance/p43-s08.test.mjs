import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const WORK_PLANNER = 'core/skills/work-planner/SKILL.md';

function defectLine(label) {
  const all = lines(WORK_PLANNER);
  const start = all.findIndex((l) => l.startsWith('### Defect'));
  assert.ok(start !== -1, `${WORK_PLANNER} must have a line starting "### Defect"`);
  const after = all.slice(start + 1);
  const end = after.findIndex((l) => /^#{1,3} /.test(l));
  const section = end === -1 ? after : after.slice(0, end);
  const found = section.find((l) => l.startsWith(label));
  assert.ok(found !== undefined, `Defect section must have a line starting "${label}"`);
  return found;
}

test('[R21-15] work-planner Defect Place line uses the active phase only when there is one, else a phase with only the fix', () => {
  const place = defectLine('- Place:');
  for (const m of ['in progress', 'gating', 'phase review PNN', 'PNN+1', 'only the fix']) {
    assert.ok(place.includes(m), `Place line must contain "${m}"`);
  }
  assert.ok(
    !place.includes('otherwise the fix goes into the active phase'),
    'Place line must not contain "otherwise the fix goes into the active phase"',
  );
});

test('[R21-16] work-planner Defect Order line names Relief Phase and the phases not started', () => {
  const order = defectLine('- Order:');
  for (const m of ['Relief Phase', 'not started']) {
    assert.ok(order.includes(m), `Order line must contain "${m}"`);
  }
});
