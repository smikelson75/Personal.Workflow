import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../core/tools/workflow-core/support/harness.mjs';

const assertNodeFloor = (skill) => {
  const found = lines(skill).filter((line) => line.startsWith('- Node.js '));
  assert.equal(found.length, 1, `${skill}: lines starting with "- Node.js "`);
  const [line] = found;
  assert.ok(line.includes('22.12+'), `${skill}: the Node.js line holds 22.12+, got "${line}"`);
  assert.ok(line.includes('24'), `${skill}: the Node.js line holds 24, got "${line}"`);
  assert.ok(!line.includes('22 or later'), `${skill}: the Node.js line does not hold "22 or later"`);
};

test('[R131-34] stryker-node-esm SKILL.md states the Node.js versions that the gate script needs', () => {
  assertNodeFloor('language-addons/node-esm/stryker-node-esm/SKILL.md');
});

test('[R130-31] stryker-javascript and stryker-typescript SKILL.md state the Node.js versions that the gate script needs', () => {
  assertNodeFloor('language-addons/node-javascript/stryker-javascript/SKILL.md');
  assertNodeFloor('language-addons/node-typescript/stryker-typescript/SKILL.md');
});
