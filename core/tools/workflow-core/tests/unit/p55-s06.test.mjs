import assert from 'node:assert/strict';
import { test } from 'node:test';

const slow = await import('../../../../skills/work-planner/scripts/slow-tests-core.mjs').catch(() => ({}));

const SOURCE = 'core/x/scripts/total.mjs';

test('[R217-19] namesSource is true for a source named in full beside another quoted path', () => {
  const texts = [
    "['core/x/scripts/other.mjs', 'core/x/scripts/total.mjs']",
    "['core/x/scripts/total.mjs', 'core/x/scripts/other.mjs']",
    "['../../core/x/scripts/other.mjs', '../../core/x/scripts/total.mjs']",
    "['scripts/other.mjs', 'scripts/total.mjs']",
  ];
  const got = texts.map((text) => slow.namesSource(text, SOURCE));
  assert.deepEqual(got, [true, true, true, true]);
});

test('[R217-20] namesSource is true for a source named in full beside another quoted argument', () => {
  const texts = [
    "run('node', 'core/x/scripts/total.mjs')",
    "run('core/x/scripts/total.mjs', 'list')",
    "run('total.mjs', 'list')",
    "join(ROOT, 'core', 'y', 'scripts', 'total.mjs')",
  ];
  const got = texts.map((text) => slow.namesSource(text, SOURCE));
  assert.deepEqual(got, [true, true, true, false]);
});
