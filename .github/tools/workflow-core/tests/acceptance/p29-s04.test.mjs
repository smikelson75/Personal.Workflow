import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';
const PHASE_FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';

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

test('[R127-14] pull-work Gate step 4 routes exit 1 retries to check and Mutation Fix Rounds has - Rerun exit 1:', () => {
  const gate = section(SKILL, '## Gate');
  const step4 = gate.find((l) => l.startsWith('4. mutation'));
  assert.ok(step4 !== undefined, '## Gate must have a line starting "4. mutation"');
  assert.ok(step4.includes('mutation-round.mjs check'), 'step 4 must hold "mutation-round.mjs check"');
  assert.ok(!step4.includes('classifies or retries'), 'step 4 must not hold "classifies or retries"');

  const rerun = section(SKILL, '## Mutation Fix Rounds').find((l) => l.startsWith('- Rerun exit 1:'));
  assert.ok(rerun !== undefined, '## Mutation Fix Rounds must have a line starting "- Rerun exit 1:"');
  for (const token of ['Round base', 'Dispatch: SNN', 'Mutation stopped:', 'Guardrails']) {
    assert.ok(rerun.includes(token), `"- Rerun exit 1:" line must hold "${token}"`);
  }
});

test('[R156-06] PHASE-FORMAT Mutation Fix Card lists Guardrails and Critique holds Mutation stopped:', () => {
  const card = section(PHASE_FORMAT, '## Mutation Fix Card');
  const guardrails = card.find((l) => l.startsWith('- `Guardrails`'));
  assert.ok(guardrails !== undefined, '## Mutation Fix Card must have a line starting "- `Guardrails`"');
  assert.ok(guardrails.startsWith('- `Guardrails`:') || guardrails.startsWith('- `Guardrails` ('), 'Guardrails line must be a label bullet');
  assert.ok(guardrails.includes('## Fix-round guardrails'), 'Guardrails line must hold "## Fix-round guardrails"');

  const critique = card.find((l) => l.startsWith('- `Critique`:'));
  assert.ok(critique !== undefined, '## Mutation Fix Card must have a line starting "- `Critique`:"');
  assert.ok(critique.includes('Mutation stopped:'), 'Critique line must hold "Mutation stopped:"');
});
