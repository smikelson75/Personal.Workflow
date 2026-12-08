import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines, read } from '../../support/harness.mjs';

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

test('[R100-05] PHASE-FORMAT.md has a Mutation Fix Card section naming all required labels and mutation-round.mjs', () => {
  const rel = '.github/skills/work-planner/references/PHASE-FORMAT.md';
  const secText = section(rel, '## Mutation Fix Card').join('\n');
  const required = [
    '`Round base`',
    '`Targets`',
    '`Critique`',
    '`Claims`',
    '`Confirmed equivalents`',
    '`Rerun survivors`',
    '`Rerun summary`',
    '`Verdict`',
    'mutation-round.mjs',
  ];
  for (const marker of required) {
    assert.ok(secText.includes(marker), `${rel} "## Mutation Fix Card" must name ${marker}`);
  }
});

test('[R100-06] docs/phase-gate/04-mutation-testing.md names mutation-round.mjs and mutation-reviewer and has no triage lines', () => {
  const rel = 'docs/phase-gate/04-mutation-testing.md';
  const text = read(rel);
  assert.ok(text.includes('mutation-round.mjs'), `${rel} must name mutation-round.mjs`);
  assert.ok(text.includes('mutation-reviewer'), `${rel} must name mutation-reviewer`);

  const triageLines = lines(rel)
    .map((l, i) => `${i + 1}: ${l.trim()}`)
    .filter((entry) => /triage/i.test(entry));
  assert.deepEqual(triageLines, [], `${rel} must not hold "triage" (any case)`);
});

test('[R100-07] docs/phase-gate/06-triage.md has no mutant/survivor lines and README.md has no line with both survivor and Triage', () => {
  const triageRel = 'docs/phase-gate/06-triage.md';
  const badTriage = lines(triageRel)
    .map((l, i) => `${i + 1}: ${l.trim()}`)
    .filter((entry) => /mutant|survivor/i.test(entry));
  assert.deepEqual(badTriage, [], `${triageRel} must not hold "mutant" or "survivor" (any case)`);

  const readmeRel = 'docs/phase-gate/README.md';
  const badReadme = lines(readmeRel)
    .map((l, i) => `${i + 1}: ${l.trim()}`)
    .filter((entry) => entry.includes('survivor') && entry.includes('Triage'));
  assert.deepEqual(badReadme, [], `${readmeRel} must not hold both "survivor" and "Triage" on the same line`);
});
