import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${rel} must have a "${heading}" heading`);
  const level = heading.match(/^#+/)[0].length;
  const stopRe = new RegExp(`^#{1,${level}} `);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (stopRe.test(all[i])) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R147-14] PHASE-FORMAT defines Scope: regression, Adds, and oracle-edit.mjs check in Fixture Repair Check', () => {
  const rel = '.github/skills/work-planner/references/PHASE-FORMAT.md';
  const all = lines(rel);
  const scope = all.find((l) => l.startsWith('- **Scope**'));
  assert.ok(scope, `${rel} must have a line starting "- **Scope**"`);
  assert.ok(scope.includes('regression'), '- **Scope** line must contain "regression"');
  assert.ok(all.some((l) => l.startsWith('- **Adds**')), `${rel} must have a line starting "- **Adds**"`);
  const check = section(rel, '## Fixture Repair Check');
  assert.ok(
    check.some((l) => l.includes('oracle-edit.mjs check <slug> <SNN>')),
    '## Fixture Repair Check must contain "oracle-edit.mjs check <slug> <SNN>"',
  );
});

test('[R147-15] test-author has a Scope: regression bullet naming Adds, byte-identical, assertion failure', () => {
  const all = lines('.github/agents/test-author.agent.md');
  const line = all.find((l) => l.startsWith('- `test-fix` cards with `Scope: regression`'));
  assert.ok(line, 'test-author.agent.md must have a line starting "- `test-fix` cards with `Scope: regression`"');
  for (const word of ['Adds', 'byte-identical', 'assertion failure']) {
    assert.ok(line.includes(word), `Scope: regression line must contain "${word}"`);
  }
});

test('[R147-16] test-reviewer names Scope: regression and has a - Regression cards: rule', () => {
  const all = lines('.github/agents/test-reviewer.agent.md');
  assert.ok(all.some((l) => l.includes('Scope: regression')), 'test-reviewer.agent.md must contain "Scope: regression"');
  const line = all.find((l) => l.startsWith('- Regression cards:'));
  assert.ok(line, 'test-reviewer.agent.md must have a line starting "- Regression cards:"');
  for (const word of ['unchanged', 'only adds', 'tagged', 'fails on the current code']) {
    assert.ok(line.includes(word), `- Regression cards: line must contain "${word}"`);
  }
});
