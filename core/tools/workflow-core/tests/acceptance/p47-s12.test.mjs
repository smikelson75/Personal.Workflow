import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL = 'core/skills/pull-work/SKILL.md';
const HEADING = '## Fixture Repair';

const plain = (line) => line.replaceAll('`', '');

function fixtureRepair() {
  const all = lines(PULL);
  const start = all.findIndex((line) => line === HEADING || line.startsWith(`${HEADING} `));
  assert.notEqual(start, -1, `${PULL} lacks the "${HEADING}" section`);
  let end = all.findIndex((line, i) => i > start && line.startsWith('## '));
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

test('[R196-12] Fixture Repair step 1 gives test-author the lint command with a Lint Config', () => {
  const found = fixtureRepair().filter((line) => line.startsWith('1.'));
  assert.equal(found.length, 1, `${PULL} ${HEADING}: expected exactly one line starting "1.", found ${found.length}`);

  const step1 = plain(found[0]);
  assert.ok(step1.includes('dispatch test-author'), 'Fixture Repair step 1 must dispatch test-author');
  for (const marker of ['Lint Config', 'focused-lint.mjs tests fix <slug> <PNN> <SNN>']) {
    assert.ok(step1.includes(marker), `Fixture Repair step 1 must hold: ${marker}`);
  }
});
