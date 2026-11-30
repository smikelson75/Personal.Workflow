import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const WORK_PLANNER = '.github/skills/work-planner/SKILL.md';
const PLANNER = '.github/agents/planner.agent.md';

function lineContainingAll(rel, markers) {
  const found = lines(rel).find((l) => markers.every((m) => l.includes(m)));
  assert.ok(found !== undefined, `${rel} must have one line containing all of: ${markers.join(' | ')}`);
  return found;
}

function lineStarting(rel, prefix, markers) {
  const found = lines(rel).find((l) => l.startsWith(prefix));
  assert.ok(found !== undefined, `${rel} must have a line starting "${prefix}"`);
  for (const m of markers) {
    assert.ok(found.includes(m), `line starting "${prefix}" must contain "${m}"`);
  }
  return found;
}

test('[R92-09] work-planner ends with the Continue line for /pull-work', () => {
  assert.ok(
    lines(WORK_PLANNER).includes('Continue: run /pull-work <slug> in a fresh Conversation.'),
    `${WORK_PLANNER} must have the exact Continue line`,
  );
});

test('[R92-10] work-planner Never runs line names the execution modes', () => {
  lineStarting(WORK_PLANNER, '- Never runs:', ['Dispatch', 'Fixture Repair', 'Gate', 'Review', 'Triage']);
});

test('[R94-16] work-planner Preflight names route.mjs work-planner and exits 3 and 4', () => {
  lineContainingAll(WORK_PLANNER, ['route.mjs work-planner', 'exit 3', 'exit 4']);
});

test('[R95-01] work-planner small lane commit row names the acceptance tests commit', () => {
  lineStarting(WORK_PLANNER, '| Phase Review approved (small lane)', ['test(<slug>): add PNN acceptance tests']);
});

test('[R21-12] work-planner Defect Next line runs phase review in the same run', () => {
  const all = lines(WORK_PLANNER);
  const start = all.findIndex((l) => l.startsWith('### Defect'));
  assert.ok(start !== -1, `${WORK_PLANNER} must have a line starting "### Defect"`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (/^#{1,3} /.test(all[i])) {
      end = i;
      break;
    }
  }
  const next = all.slice(start + 1, end).find((l) => l.startsWith('- Next:'));
  assert.ok(next !== undefined, 'Defect section must have a line starting "- Next:"');
  for (const m of ['phase review PNN', 'same run']) {
    assert.ok(next.includes(m), `Next line must contain "${m}"`);
  }
});

test('[R13-07] planner Never line names setup Cards', () => {
  lineStarting(PLANNER, '- Never:', ['setup Cards']);
});

test('[R13-08] work-planner has a line naming planner and the committed Next', () => {
  lineContainingAll(WORK_PLANNER, ['planner', 'committed `Next`']);
});

test('[Q-clean-handoff-work-planner] work-planner Clean handoff line checks git status and Phase Review', () => {
  lineStarting(WORK_PLANNER, 'Clean handoff:', ['git status --porcelain', 'Phase Review']);
});
