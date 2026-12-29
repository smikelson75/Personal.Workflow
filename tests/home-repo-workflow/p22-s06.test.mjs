import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines, read } from '../../core/tools/workflow-core/support/harness.mjs';

const SKILL = 'language-addons/node-esm/stryker-node-esm/SKILL.md';

test('[R131-33] stryker-node-esm SKILL.md states the unit suite, import, and left-out rules', () => {
  const all = lines(SKILL);
  const only = (start) => {
    const found = all.filter((line) => line.startsWith(start));
    assert.equal(found.length, 1, `lines starting with "${start}"`);
    return found[0];
  };

  only('- **Unit suite:**');
  only('- **Import rule:**');
  only('- **Left-out suite:**');
  const kill = only('- **Kill a survivor:**');
  assert.ok(kill.includes('Oracle'), 'the Kill a survivor line names Oracle');
  assert.ok(kill.includes('tests/unit/'), 'the Kill a survivor line names tests/unit/');

  const text = read(SKILL);
  for (const logText of [
    'stryker-node-esm: left out <suite path> - fails without a mutant',
    'no result after 60 seconds',
    'stryker-node-esm: not mutated <file path> - only left-out suites import it',
  ]) {
    assert.ok(text.includes(logText), `the file holds "${logText}"`);
  }

  const row = only('| Exit `2`');
  assert.ok(row.includes('Kill a survivor'), 'the Exit 2 row names Kill a survivor');
});
