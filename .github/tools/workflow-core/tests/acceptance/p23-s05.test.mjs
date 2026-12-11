import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/work-planner/SKILL.md';
const PHASE_FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';

test('[R148-07] work-planner SKILL writes no Review flag and its checkpoint lists cards, tests, tiers, ADR candidates, and not-expressible items', () => {
  const all = lines(SKILL);

  const start = all.findIndex((l) => l.startsWith('### Phase Review'));
  assert.ok(start >= 0, 'SKILL.md has a "### Phase Review" section');
  let end = all.length;
  for (let i = start + 1; i < all.length; i++) {
    if (all[i].startsWith('### ')) {
      end = i;
      break;
    }
  }
  const checkpoint = all.slice(start, end).find((l) => l.includes('one checkpoint'));
  assert.ok(checkpoint, 'Phase Review section has a line containing "one checkpoint"');
  for (const word of ['cards', 'tests', 'tiers', 'ADR candidates']) {
    assert.ok(checkpoint.includes(word), `checkpoint line contains "${word}"`);
  }
  assert.ok(
    checkpoint.includes('expressed') || checkpoint.includes('expressible'),
    'checkpoint line contains "expressed" or "expressible"',
  );

  const required = all.filter((l) => l.includes('Review: required'));
  assert.deepEqual(required, [], 'no line contains "Review: required"');
  const flags = all.filter((l) => l.includes('`Review` flags'));
  assert.deepEqual(flags, [], 'no line contains "`Review` flags"');
});

test('[R148-08] PHASE-FORMAT has no Review field and states a legacy Review: line changes nothing', () => {
  const all = lines(PHASE_FORMAT);

  const fields = all.filter((l) => l.startsWith('- **Review:**'));
  assert.deepEqual(fields, [], 'no line starts with "- **Review:**"');

  const legacy = all.filter((l) => l.includes('legacy') && l.includes('Review:'));
  assert.ok(legacy.length > 0, 'a line contains both "legacy" and "Review:"');
  assert.ok(
    legacy.some((l) => l.includes('changes nothing')),
    'that line states a legacy Review: line "changes nothing"',
  );
});
