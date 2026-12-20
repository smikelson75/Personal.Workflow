import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PLANNER = '.github/skills/work-planner/SKILL.md';
const FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';

function section(file, heading) {
  const all = lines(file);
  const level = heading.match(/^#+/)[0].length;
  const start = all.findIndex((l) => l.startsWith(heading));
  assert.ok(start >= 0, `${file} has section ${heading}`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    const m = all[i].match(/^(#+) /);
    if (m && m[1].length <= level) { end = i; break; }
  }
  return all.slice(start, end);
}

test('[R178-10] Card Check Ready bullet holds --setup and Setup-Card Approval', () => {
  const found = section(PLANNER, '## Card Check').filter((l) => l.startsWith('- Ready:'));
  assert.equal(found.length, 1, '## Card Check has one bullet starting "- Ready:"');
  for (const m of ['--setup', 'Setup-Card Approval']) {
    assert.ok(found[0].includes(m), `Ready bullet lacks marker: ${m}`);
  }
});

test('[R178-11] Phase Header holds the exact contradiction sub-bullet form', () => {
  const form = '<SNN>[, <SNN>...]: contradiction - <spec path>:<line> "<quote>" vs <spec path>:<line> "<quote>"';
  const found = section(FORMAT, '## Phase Header').filter((l) => l.includes(form));
  assert.ok(found.length >= 1, 'Phase Header lacks a line holding the exact contradiction form');
  const line = found[0];
  const tail = line.slice(line.indexOf(form) + form.length);
  assert.equal(tail, '', 'no text may follow the last quote');
});
