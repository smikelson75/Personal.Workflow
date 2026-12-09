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

test('[R139-08] work-planner Slicing has a - Tracked Docs: rule naming Oracle:, tag format, tag, and find', () => {
  const slicing = section('.github/skills/work-planner/SKILL.md', '## Slicing');
  const line = slicing.find((l) => l.startsWith('- Tracked Docs:'));
  assert.ok(line, '## Slicing must have a line starting "- Tracked Docs:"');
  assert.ok(line.includes('Oracle:'), '- Tracked Docs: line must contain "Oracle:"');
  assert.ok(line.includes('<!-- tracked-doc: <slug> -->'), '- Tracked Docs: line must contain "<!-- tracked-doc: <slug> -->"');
  assert.ok(line.includes('tracked-docs.mjs tag'), '- Tracked Docs: line must contain "tracked-docs.mjs tag"');
  assert.ok(line.includes('tracked-docs.mjs find'), '- Tracked Docs: line must contain "tracked-docs.mjs find"');
});

test('[R139-09] work-planner Phase Review runs tracked-docs.mjs check at 1a. before step 2.', () => {
  const review = section('.github/skills/work-planner/SKILL.md', '### Phase Review');
  const idx1a = review.findIndex((l) => l.startsWith('1a.'));
  assert.ok(idx1a !== -1, '### Phase Review must have a line starting "1a."');
  assert.ok(
    review[idx1a].includes('node .github/skills/pull-work/scripts/tracked-docs.mjs check'),
    '1a. line must contain "node .github/skills/pull-work/scripts/tracked-docs.mjs check"',
  );
  const idx2 = review.findIndex((l) => l.startsWith('2.'));
  assert.ok(idx2 !== -1, '### Phase Review must have a line starting "2."');
  assert.ok(idx1a < idx2, '1a. line must come before 2. line in ### Phase Review');
});

test('[R139-10] test-author.agent.md has a - Human-facing docs: rule naming tracked-docs.mjs find and tag prefix', () => {
  const fileLines = lines('.github/agents/test-author.agent.md');
  const line = fileLines.find((l) => l.startsWith('- Human-facing docs:'));
  assert.ok(line, 'test-author.agent.md must have a line starting "- Human-facing docs:"');
  assert.ok(line.includes('tracked-docs.mjs find'), '- Human-facing docs: line must contain "tracked-docs.mjs find"');
  assert.ok(line.includes('<!-- tracked-doc:'), '- Human-facing docs: line must contain "<!-- tracked-doc:"');
});
