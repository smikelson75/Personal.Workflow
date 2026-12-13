import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';

test('[R149-17] /pull-work records a merge round with no fix Card in an empty commit carrying the audit trailers', () => {
  const commit = lines(SKILL).filter((line) => line.startsWith('- Audit commit:'));
  assert.equal(commit.length, 1);
  assert.ok(!commit[0].includes('records nothing'), 'a merge round with no fix Card must not record nothing');
  for (const marker of [
    'docs(<slug>): record PNN merge review',
    'git commit --allow-empty',
    'docs(<slug>): plan PNN review round <r>',
    'docs(<slug>): block SNN',
    'completion commit',
  ]) {
    assert.ok(commit[0].includes(marker), `missing ${marker}`);
  }
});
