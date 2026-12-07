import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';

function startingWith(prefix) {
  return lines(SKILL).map((l) => l.trimStart()).filter((l) => l.startsWith(prefix));
}

test('[R127-11] pull-work Gate step 4 runs mutation-run and acts on exit 0, 1, and 2', () => {
  const steps = startingWith('4. mutation:');
  assert.equal(steps.length, 1, `${SKILL} must have exactly one line starting "4. mutation:"`);
  assert.ok(
    steps[0].includes('node .github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>'),
    'step 4 must contain `node .github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>`',
  );

  const unsupported = lines(SKILL).filter((l) => l.includes('unsupported for <stack>'));
  assert.deepEqual(unsupported, [], 'no line may contain "unsupported for <stack>"');

  assert.ok(startingWith('- **Mutation exit 0:**').length >= 1, 'must have a line starting "- **Mutation exit 0:**"');

  const exit1 = startingWith('- **Mutation exit 1:**');
  assert.ok(exit1.length >= 1, 'must have a line starting "- **Mutation exit 1:**"');
  assert.ok(
    exit1.some((l) => ['Next: gate PNN', 'mutation.workflow.json', 'Continue:'].every((m) => l.includes(m))),
    'Mutation exit 1 line must contain Next: gate PNN, mutation.workflow.json, and Continue:',
  );

  const exit2 = startingWith('- **Mutation exit 2:**');
  assert.ok(exit2.length >= 1, 'must have a line starting "- **Mutation exit 2:**"');
  assert.ok(
    exit2.some((l) => ['mutation-fix.mjs', 'Mutation Fix Rounds'].every((m) => l.includes(m))),
    'Mutation exit 2 line must contain mutation-fix.mjs and Mutation Fix Rounds',
  );
  assert.deepEqual(
    lines(SKILL).filter((l) => l.includes('Next: triage PNN') && l.includes('Mutation')),
    [],
    'no line may contain both "Next: triage PNN" and "Mutation"',
  );
});
