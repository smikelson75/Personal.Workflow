import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';
const SKILL = '.github/skills/work-planner/SKILL.md';

function lineStarting(rel, prefix, markers) {
  const found = lines(rel).find((l) => l.startsWith(prefix) && markers.every((m) => l.includes(m)));
  assert.ok(found !== undefined, `${rel} must have a line starting "${prefix}" containing: ${markers.join(' | ')}`);
  return found;
}

function lineContainingAll(rel, markers) {
  const found = lines(rel).find((l) => markers.every((m) => l.includes(m)));
  assert.ok(found !== undefined, `${rel} must have one line containing all of: ${markers.join(' | ')}`);
  return found;
}

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading);
  assert.ok(start !== -1, `${rel} must have a line exactly "${heading}"`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (/^#{1,3} /.test(all[i])) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R97-01] PHASE-FORMAT Tier line names the three Tiers and both engineer agents', () => {
  lineStarting(FORMAT, '- **Tier:**', ['`junior`', '`senior`', '`main`', 'junior-engineer', 'senior-engineer']);
});

test('[R97-02] PHASE-FORMAT Diagnosis line names blocked', () => {
  lineStarting(FORMAT, '- **Diagnosis**', ['blocked']);
});

test('[R97-03] work-planner has one line limiting main to the small lane and one-line fix cards', () => {
  lineContainingAll(SKILL, ['`main`', '`small`', '`fix`', 'one line in one product file']);
});

test('[R97-04] work-planner says setup cards are senior and never main', () => {
  lineContainingAll(SKILL, ['Setup cards are `senior`']);
  const offending = lines(SKILL).filter((l) => l.includes('Setup cards are `main`'));
  assert.deepEqual(offending, [], 'no line may contain "Setup cards are `main`"');
});

test('[R97-05] work-planner Phase Review line with Define names the three Tiers', () => {
  const body = section(SKILL, '### Phase Review (`Next: phase review PNN`)');
  const found = body.find((l) => l.includes('Define') && ['`junior`', '`senior`', '`main`'].every((m) => l.includes(m)));
  assert.ok(found !== undefined, 'Phase Review section must have a line with Define, `junior`, `senior`, and `main`');
});

test('[R17-10] work-planner has no line containing no mutation gate', () => {
  const found = lines(SKILL).find((l) => l.includes('no mutation gate'));
  assert.equal(found, undefined, `${SKILL} must have no line containing "no mutation gate"`);
});
