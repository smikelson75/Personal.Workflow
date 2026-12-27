import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = 'core/skills/pull-work/SKILL.md';
const PHASE_FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';

function section(rel, headingPrefix) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === headingPrefix || l.startsWith(`${headingPrefix} `));
  assert.ok(start !== -1, `${rel} must have a "${headingPrefix}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (/^## /.test(all[i])) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R127-14] pull-work Gate step 1 classifies no exit 1 and - Rerun exit 1: reverts the round with no next round', () => {
  const gate = section(SKILL, '## Gate');
  const step1 = gate.find((l) => l.startsWith('1. mutation'));
  assert.ok(step1 !== undefined, '## Gate must have a line starting "1. mutation"');
  assert.ok(!step1.includes('classifies or retries'), 'step 1 must not hold "classifies or retries"');

  const rerun = section(SKILL, '## Mutation Fix Rounds').find((l) => l.startsWith('- Rerun exit 1:'));
  assert.ok(rerun !== undefined, '## Mutation Fix Rounds must have a line starting "- Rerun exit 1:"');
  assert.match(rerun, /revert/i, '"- Rerun exit 1:" line must say that the round is reverted');
  for (const token of ['Dispatch: SNN', 'Guardrails']) {
    assert.ok(!rerun.includes(token), `"- Rerun exit 1:" line must not hold "${token}"`);
  }
});

test('[R156-06] PHASE-FORMAT Mutation Fix Card lists no Guardrails and Critique holds no Mutation stopped:', () => {
  const card = section(PHASE_FORMAT, '## Mutation Fix Card');
  assert.ok(!card.some((l) => l.startsWith('- `Guardrails`')), '## Mutation Fix Card must have no "- `Guardrails`" bullet');

  const critique = card.find((l) => l.startsWith('- `Critique`:'));
  assert.ok(critique !== undefined, '## Mutation Fix Card must have a line starting "- `Critique`:"');
  assert.ok(!critique.includes('Mutation stopped:'), 'Critique line must not hold "Mutation stopped:"');
});
