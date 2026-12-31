import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LINT_CONFIG_FILE, stopLines } from '../../core/skills/pull-work/scripts/lint-stop-core.mjs';

test('a stop without an add-on asks to correct the Lint Config', () => {
  assert.equal(LINT_CONFIG_FILE, 'lint.workflow.json');
  assert.deepEqual(stopLines({ stopped: 'broken', addon: null }, 'work-planner', 'calc'), [
    'Lint stopped: broken',
    'Correct or delete lint.workflow.json, then rerun /work-planner calc.',
  ]);
});

test('a stop with an add-on asks to run it', () => {
  assert.deepEqual(stopLines({ stopped: 'no linter', addon: 'node-style' }, 'pull-work', 'calc'), [
    'Lint stopped: no linter',
    'Continue: run /node-style in a fresh Conversation.',
  ]);
});
