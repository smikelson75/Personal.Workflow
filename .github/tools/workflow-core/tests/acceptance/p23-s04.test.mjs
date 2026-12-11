import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines, read } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';
const AGENT = '.github/agents/code-review.agent.md';
const LENS_1 = 'Contract & Edge Cases';
const LENS_2 = 'Trust, OS & Resource Safety';
const LENS_3 = 'Cross-File & Sibling Consistency';

function reviewSection() {
  const skillLines = lines(SKILL);
  const start = skillLines.findIndex((l) => l.startsWith('## Review'));
  assert.notEqual(start, -1, 'expected ## Review heading in pull-work SKILL.md');
  const next = skillLines.findIndex((l, i) => i > start && l.startsWith('## '));
  return skillLines.slice(start, next === -1 ? skillLines.length : next);
}

test('[R122-08] pull-work Review has a Lenses line naming three lenses and a review-scope sweep line', () => {
  const section = reviewSection();
  const lensLine = section.find((l) => l.startsWith('- Lenses:'));
  assert.ok(lensLine, 'expected a ## Review line starting `- Lenses:`');
  for (const lens of [LENS_1, LENS_2, LENS_3]) {
    assert.ok(lensLine.includes(lens), `expected the Lenses line to contain \`${lens}\``);
  }
  assert.ok(
    section.some((l) => l.includes('review-scope.mjs sweep <slug> <PNN>')),
    'expected ## Review to contain `review-scope.mjs sweep <slug> <PNN>`',
  );
});

test('[R122-09] code-review agent names all lenses, finding format, failing input, proof, none, and never modifies', () => {
  const text = read(AGENT);
  for (const marker of [LENS_1, LENS_2, LENS_3, '<path>:<line> - <lens> - ', 'failing input:', 'proof:', 'none']) {
    assert.ok(text.includes(marker), `expected code-review.agent.md to contain \`${marker}\``);
  }
  assert.ok(
    lines(AGENT).some((l) => l.includes('Never modify a file')),
    'expected a line containing `Never modify a file`',
  );
});

test('[R122-10] pull-work Review has no Review: required and review-scope.mjs line states exit 4', () => {
  const section = reviewSection();
  assert.ok(
    !section.some((l) => l.includes('Review: required')),
    'expected no ## Review line containing `Review: required`',
  );
  assert.ok(
    section.some((l) => l.includes('review-scope.mjs') && l.includes('exit 4')),
    'expected a ## Review line containing both `review-scope.mjs` and `exit 4`',
  );
});

test('[R148-06] pull-work has no literal-in-product-code trigger and Review line pairs fixture-leak with lens 3', () => {
  assert.ok(
    !lines(SKILL).some((l) => l.includes('required - test literal in product code')),
    'expected no line containing `required - test literal in product code`',
  );
  assert.ok(
    reviewSection().some((l) => l.includes('fixture-leak.mjs') && l.includes(LENS_3)),
    `expected a ## Review line containing both \`fixture-leak.mjs\` and \`${LENS_3}\``,
  );
});

test('[Q-one-parallel-sweep] pull-work Lenses line says three and one parallel batch', () => {
  const lensLine = reviewSection().find((l) => l.startsWith('- Lenses:'));
  assert.ok(lensLine, 'expected a ## Review line starting `- Lenses:`');
  assert.ok(lensLine.includes('three'), 'expected the Lenses line to contain `three`');
  assert.ok(lensLine.includes('one parallel batch'), 'expected the Lenses line to contain `one parallel batch`');
});
