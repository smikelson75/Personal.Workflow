import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = 'core/skills/pull-work/SKILL.md';
const VERDICT = 'node .github/skills/pull-work/scripts/mutation-round.mjs verdict <slug> <PNN>';

test('[R129-12] pull-work - Exit 4: passes each Confirmed: line to verdict as --confirmed "<id>=<reason>"', () => {
  const exit4 = lines(SKILL).filter((l) => l.startsWith('- Exit 4:') && l.includes(VERDICT));
  assert.equal(exit4.length, 1, `${SKILL} must have exactly one "- Exit 4:" line holding "${VERDICT}"`);
  const line = exit4[0];
  assert.ok(line.includes('`Confirmed:`'), '"- Exit 4:" line must name the reviewer\'s `Confirmed:` lines');
  assert.ok(
    line.includes('--confirmed "<id>=<reason>"'),
    '"- Exit 4:" line must pass each confirmed equivalent as --confirmed "<id>=<reason>"',
  );
  assert.ok(!line.includes('approve|reject'), '"- Exit 4:" line must not pass "approve|reject" to verdict');
});
