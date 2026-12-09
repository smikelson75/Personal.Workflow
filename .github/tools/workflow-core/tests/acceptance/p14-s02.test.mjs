import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/behavior-spec/SKILL.md';

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${rel} must have a "${heading}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R138-09] behavior-spec SKILL.md defines Product Placement using placement.mjs and New Product stop markers', () => {
  const placement = section(SKILL, '## Product Placement').join('\n');
  const markers = [
    'node .github/skills/behavior-spec/scripts/placement.mjs check',
    'placement.mjs resolve',
    'Existing Product',
    'First Product',
    'New Product',
    'New Product proposed:',
    '- Interface:',
    '- Coupling:',
    '- Fold-into alternative:',
    '- Recommendation:',
    'none found',
    'create <slug>',
    'fold into <existing-slug>',
    'stop',
    'new-product-declined',
    'Unknown Product <x>: choose create <slug>, fold into <existing-slug>, or stop.',
  ];
  for (const marker of markers) {
    assert.ok(placement.includes(marker), `## Product Placement must include "${marker}"`);
  }
});

test('[R138-10] behavior-spec Exit requires Placement as the first brief line', () => {
  const exitBullets = section(SKILL, '## Exit').filter((l) => l.startsWith('- '));
  assert.ok(exitBullets.length > 0, '## Exit must contain bullet items');
  const first = exitBullets[0];
  for (const marker of ['Placement:', 'existing Product', 'first Product', 'new Product']) {
    assert.ok(first.includes(marker), `First ## Exit bullet must include "${marker}"`);
  }
});

test('[Q-no-routine-product-detours] behavior-spec asks 0 Product questions for an existing Product and prints Placement first', () => {
  const placement = section(SKILL, '## Product Placement').join('\n');
  assert.match(
    placement,
    /(?:0|no)\s+`?Product`?\s+questions?/i,
    '## Product Placement must state 0 Product questions for an existing Product',
  );
  const exitBullets = section(SKILL, '## Exit').filter((l) => l.startsWith('- '));
  assert.ok(exitBullets.length > 0 && exitBullets[0].includes('Placement:'), 'First ## Exit bullet must require Placement:');
});
