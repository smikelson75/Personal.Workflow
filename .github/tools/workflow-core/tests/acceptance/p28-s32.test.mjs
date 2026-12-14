import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../../support/harness.mjs';

const FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';

test('[R152-18] PHASE-FORMAT Done when schema line keeps code spans for commands only and fences backtick commands', () => {
  const found = lines(FORMAT).filter((line) => line.startsWith('- **Done when:**'));
  assert.ok(found.length >= 1, 'no line starts with - **Done when:**');
  const schema = found[0];
  assert.ok(schema.includes('Each code span on this line is one command'), 'Done when schema line lacks the one-command marker');
  assert.ok(
    schema.includes('one backtick more than its longest backtick run'),
    'Done when schema line lacks the backtick fence marker',
  );
});
