import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asRuntimePath } from '../../core/skills/pull-work/scripts/workflow-source-core.mjs';

test('asRuntimePath maps a core/ path to .github/ in a Workflow source', () => {
  assert.equal(asRuntimePath('core/skills/a.md', true), '.github/skills/a.md');
});

test('asRuntimePath keeps another path in a Workflow source', () => {
  assert.equal(asRuntimePath('docs/core/a.md', true), 'docs/core/a.md');
});

test('asRuntimePath keeps each path outside a Workflow source', () => {
  assert.equal(asRuntimePath('core/skills/a.md', false), 'core/skills/a.md');
  assert.equal(asRuntimePath('docs/a.md', false), 'docs/a.md');
});
