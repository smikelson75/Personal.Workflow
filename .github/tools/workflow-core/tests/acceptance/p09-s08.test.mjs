import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/work-planner/SKILL.md';
const PLAN_FORMAT = '.github/skills/work-planner/references/PLAN-FORMAT.md';
const PHASE_FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';

function lineContainingAll(rel, markers) {
  const found = lines(rel).find((l) => markers.every((m) => l.includes(m)));
  assert.ok(found !== undefined, `${rel} must have one line containing all of: ${markers.join(' | ')}`);
  return found;
}

test('[R17-21] work-planner step 2a runs mutation-check with --record-none and never mutation-addon', () => {
  const step = lines(SKILL).find((l) => l.startsWith('2a.'));
  assert.ok(step !== undefined, `${SKILL} must have a line starting "2a."`);
  assert.ok(step.includes('node .github/skills/work-planner/scripts/mutation-check.mjs'), 'step 2a must contain `node .github/skills/work-planner/scripts/mutation-check.mjs`');
  assert.ok(step.includes('--record-none'), 'step 2a must contain `--record-none`');
  const old = lines(SKILL).filter((l) => l.includes('mutation-addon.mjs'));
  assert.deepEqual(old, [], 'no line may contain mutation-addon.mjs');
});

test('[R17-22] work-planner asks the one question with the three choices and the non-interactive default', () => {
  lineContainingAll(SKILL, ['continue without mutation (default)', 'exit to set up mutation', 'record none']);
  lineContainingAll(SKILL, ['exit to set up mutation', 'Continue: run /work-planner <slug> in a fresh Conversation.', 'no file']);
  lineContainingAll(SKILL, ['non-interactive', 'continue without mutation (default)']);
});

test('[R17-23] review flag line names the mutation lines and both formats show the new mutation line', () => {
  lineContainingAll(SKILL, ['`senior`', '`main`', 'Review: required - no mutation gate', 'mutation: none', 'mutation: skipped']);
  for (const rel of [PLAN_FORMAT, PHASE_FORMAT]) {
    const all = lines(rel);
    const found = all.find(
      (l) => (l.startsWith('- mutation:') || l.startsWith('  - mutation:')) && ['none', 'skipped - <cause>', '<A> (<stack>)'].every((m) => l.includes(m)),
    );
    assert.ok(found !== undefined, `${rel} must have a "- mutation:" line containing none, skipped - <cause>, and <A> (<stack>)`);
    const old = all.filter((l) => l.includes('unsupported for <stack>'));
    assert.deepEqual(old, [], `${rel} must not contain "unsupported for <stack>"`);
  }
});
