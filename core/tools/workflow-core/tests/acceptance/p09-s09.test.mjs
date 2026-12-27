import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = 'core/skills/pull-work/SKILL.md';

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

test('[R127-10] pull-work has one line starting "1. mutation", and Mutation Fix Rounds opens the step with mutation-round.mjs open', () => {
  const all = lines(SKILL);
  const matches = all.filter((l) => l.startsWith('1. mutation'));
  assert.equal(matches.length, 1, `${SKILL} must have exactly one line starting "1. mutation"`);

  const start = all.indexOf('## Mutation Fix Rounds');
  assert.ok(start !== -1, `${SKILL} must have a "## Mutation Fix Rounds" heading`);
  const end = all.findIndex((l, i) => i > start && /^## /.test(l));
  const rounds = all.slice(start + 1, end === -1 ? all.length : end).join('\n');
  const open = 'node .github/skills/pull-work/scripts/mutation-round.mjs open <slug> <PNN>';
  assert.ok(rounds.includes(open), `## Mutation Fix Rounds must hold "${open}"`);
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
