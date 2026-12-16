import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL = '.github/skills/pull-work/SKILL.md';
const PLANNER = '.github/skills/work-planner/SKILL.md';
const FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';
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

test('[R128-20] pull-work commit rows and Exit 0 / Exit 5 bullets hold the Waiver File path', () => {
  const rows = section(PULL, '## Commits').filter((l) => l.startsWith('|'));
  for (const msg of ['test(<slug>): kill PNN mutation survivors', 'docs(<slug>): block SNN mutation fixes']) {
    const row = rows.find((r) => r.includes(msg));
    assert.ok(row !== undefined, `## Commits table must have a row holding "${msg}"`);
    assert.ok(row.includes(WAIVER_PATH), `row for "${msg}" must hold "${WAIVER_PATH}"`);
  }
  const roundLines = section(PULL, '## Mutation Fix Rounds');
  for (const start of ['- Exit 0:', '- Exit 5:']) {
    const line = roundLines.find((l) => l.startsWith(start));
    assert.ok(line !== undefined, `## Mutation Fix Rounds must have a line starting "${start}"`);
    assert.ok(line.includes(WAIVER_PATH), `"${start}" line must hold "${WAIVER_PATH}"`);
  }
});

test('[R127-19] skills and PHASE-FORMAT name the Waiver File counts, labels, waiverCap, and Slicing bullet', () => {
  const stop = lines(PULL).find((l) => l.startsWith('At every Gate stop'));
  assert.ok(stop !== undefined, `${PULL} must have a line starting "At every Gate stop"`);
  assert.ok(stop.includes('Mutation waivers:'), '"At every Gate stop" line must hold "Mutation waivers:"');

  const card = section(FORMAT, '## Mutation Fix Card');
  for (const start of ['- `Waived`:', '- `Waiver drafts`:', '- `Rerun waived`:']) {
    assert.ok(card.some((l) => l.startsWith(start)), `## Mutation Fix Card must have a bullet starting "${start}"`);
  }
  assert.ok(card.some((l) => l.includes('waiverCap')), '## Mutation Fix Card must hold "waiverCap"');

  const slicing = section(PLANNER, '## Slicing');
  assert.ok(slicing.some((l) => l.includes(WAIVER_PATH)), `## Slicing must hold "${WAIVER_PATH}"`);

  const step2a = lines(PLANNER).find((l) => l.startsWith('2a.'));
  assert.ok(step2a !== undefined, `${PLANNER} must have a line starting "2a."`);
  assert.ok(step2a.includes('waiverCap'), 'step 2a line must hold "waiverCap"');
});
