import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL = 'core/skills/pull-work/SKILL.md';
const PLANNER = 'core/skills/work-planner/SKILL.md';
const FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const WAIVER_PATH = '.workflow/mutation-waivers.json';

function section(rel, headingPrefix) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === headingPrefix || l.startsWith(`${headingPrefix} `));
  assert.ok(start !== -1, `${rel} must have a "${headingPrefix}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (/^## /.test(all[i])) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R128-20] pull-work mutation commit rows and the Exit 0 bullet hold the Waiver File path', () => {
  const rows = section(PULL, '## Commits').filter((l) => l.startsWith('|'));
  for (const msg of ['test(<slug>): kill PNN mutation survivors', 'docs(<slug>): record PNN mutation round']) {
    const row = rows.find((r) => r.includes(msg));
    assert.ok(row !== undefined, `## Commits table must have a row holding "${msg}"`);
    assert.ok(row.includes(WAIVER_PATH), `row for "${msg}" must hold "${WAIVER_PATH}"`);
  }
  const roundLines = section(PULL, '## Mutation Fix Rounds');
  const exit0 = roundLines.find((l) => l.startsWith('- Exit 0:'));
  assert.ok(exit0 !== undefined, '## Mutation Fix Rounds must have a line starting "- Exit 0:"');
  assert.ok(exit0.includes(WAIVER_PATH), `"- Exit 0:" line must hold "${WAIVER_PATH}"`);
});

test('[R127-19] skills and PHASE-FORMAT name the Waiver File counts, labels, step 2a waiverCap, and Slicing bullet', () => {
  const stop = lines(PULL).find((l) => l.startsWith('At every Gate stop'));
  assert.ok(stop !== undefined, `${PULL} must have a line starting "At every Gate stop"`);
  assert.ok(stop.includes('Mutation waivers:'), '"At every Gate stop" line must hold "Mutation waivers:"');

  const card = section(FORMAT, '## Mutation Fix Card');
  for (const start of ['- `Waived`:', '- `Waiver drafts`:', '- `Rerun waived`:']) {
    assert.ok(card.some((l) => l.startsWith(start)), `## Mutation Fix Card must have a bullet starting "${start}"`);
  }

  const slicing = section(PLANNER, '## Slicing');
  assert.ok(slicing.some((l) => l.includes(WAIVER_PATH)), `## Slicing must hold "${WAIVER_PATH}"`);

  const step2a = lines(PLANNER).find((l) => l.startsWith('2a.'));
  assert.ok(step2a !== undefined, `${PLANNER} must have a line starting "2a."`);
  assert.ok(step2a.includes('waiverCap'), 'step 2a line must hold "waiverCap"');
});
