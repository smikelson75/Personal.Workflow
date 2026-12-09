import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${rel} must have a "${heading}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R100-05] PHASE-FORMAT.md has a Mutation Fix Card section naming all required labels and mutation-round.mjs', () => {
  const rel = '.github/skills/work-planner/references/PHASE-FORMAT.md';
  const secText = section(rel, '## Mutation Fix Card').join('\n');
  const required = [
    '`Round base`',
    '`Targets`',
    '`Critique`',
    '`Claims`',
    '`Confirmed equivalents`',
    '`Rerun survivors`',
    '`Rerun summary`',
    '`Verdict`',
    'mutation-round.mjs',
  ];
  for (const marker of required) {
    assert.ok(secText.includes(marker), `${rel} "## Mutation Fix Card" must name ${marker}`);
  }
});
