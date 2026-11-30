import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL_WORK = '.github/skills/pull-work/SKILL.md';
const CONTINUE = 'Continue: run /work-planner <slug> in a fresh Conversation.';
const SKILL_REVIEW = "Next: run /skill-review to review this Phase's Conversations.";

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading);
  assert.ok(start !== -1, `${rel} must have a line exactly "${heading}"`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R92-04] pull-work has no line that loads work-planner', () => {
  const offending = lines(PULL_WORK).filter((l) => /\b(load|loads|loading)\b/i.test(l) && l.includes('work-planner'));
  assert.deepEqual(offending, [], 'no line may contain load/loads/loading together with work-planner');
});

test('[R92-05] pull-work has one line naming route.mjs pull-work, exit 3, and exit 4', () => {
  const found = lines(PULL_WORK).find((l) => ['route.mjs pull-work', 'exit 3', 'exit 4'].every((m) => l.includes(m)));
  assert.ok(found !== undefined, `${PULL_WORK} must have one line containing: route.mjs pull-work | exit 3 | exit 4`);
});

test('[R92-06] pull-work has the pinned Continue line', () => {
  assert.ok(lines(PULL_WORK).includes(CONTINUE), `${PULL_WORK} must have a line exactly "${CONTINUE}"`);
});

test('[R92-07] pull-work Brief puts the Continue line before the skill-review line', () => {
  const brief = section(PULL_WORK, '## Brief');
  const cont = brief.indexOf(CONTINUE);
  const review = brief.indexOf(SKILL_REVIEW);
  assert.ok(cont !== -1, `## Brief must have the line "${CONTINUE}"`);
  assert.ok(review !== -1, `## Brief must have the line "${SKILL_REVIEW}"`);
  assert.ok(cont < review, 'Continue line must come before the skill-review line');
});

test('[R92-08] pull-work Route table has no planning rows', () => {
  const rows = section(PULL_WORK, '## Route').filter((l) => l.startsWith('|'));
  assert.ok(rows.length > 0, '## Route must have table rows');
  for (const m of ['phase review', 'plan PNN', 'blocked']) {
    const bad = rows.find((r) => r.includes(m));
    assert.ok(bad === undefined, `no Route row may contain "${m}": ${bad}`);
  }
});

test('[R23-07] pull-work has one line naming the user-interaction Checkpoint rules run by /work-planner', () => {
  const markers = ['.github/user-interaction.md', '## Checkpoint', 'Phase Review', '/work-planner'];
  const found = lines(PULL_WORK).find((l) => markers.every((m) => l.includes(m)));
  assert.ok(found !== undefined, `${PULL_WORK} must have one line containing: ${markers.join(' | ')}`);
});
