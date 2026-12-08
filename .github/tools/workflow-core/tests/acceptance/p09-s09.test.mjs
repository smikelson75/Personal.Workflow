import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';

function briefSection(rel) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === '## Brief');
  assert.ok(start !== -1, `${rel} must have a "## Brief" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (/^## /.test(all[i])) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end).join('\n');
}

test('[R127-10] pull-work has one line starting "4. mutation" that runs mutation-run.mjs', () => {
  const matches = lines(SKILL).filter((l) => l.startsWith('4. mutation'));
  assert.equal(matches.length, 1, `${SKILL} must have exactly one line starting "4. mutation"`);
  assert.ok(
    matches[0].includes('node .github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>'),
    'the "4. mutation" line must hold "node .github/skills/pull-work/scripts/mutation-run.mjs <slug> <PNN>"',
  );
});

test('[R127-11] pull-work documents Mutation stopped: with Next: gate PNN and Brief names Mutation: and Mutation log:', () => {
  const stopLine = lines(SKILL).find(
    (l) => l.includes('Mutation stopped:') && l.includes('Next: gate PNN'),
  );
  assert.ok(
    stopLine !== undefined,
    `${SKILL} must have one line holding both "Mutation stopped:" and "Next: gate PNN"`,
  );

  const brief = briefSection(SKILL);
  assert.ok(brief.includes('Mutation:'), '## Brief section must name "Mutation:"');
  assert.ok(brief.includes('Mutation log:'), '## Brief section must name "Mutation log:"');
});
