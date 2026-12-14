import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';

function section(prefix) {
  const all = lines(SKILL);
  const start = all.findIndex((l) => l.startsWith(`## ${prefix}`));
  assert.ok(start >= 0, `section ## ${prefix} exists`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) { end = i; break; }
  }
  return all.slice(start, end);
}

const lineStarting = (sec, start) => sec.find((l) => l.startsWith(start));

test('[R150-07] review fix Card line runs done-when.mjs review, not the full suite', () => {
  const line = lineStarting(section('Review'), '  - Exit 0: write one `fix` Card');
  assert.ok(line, 'Review has the Exit 0 fix Card line');
  assert.ok(line.includes('node .github/skills/pull-work/scripts/done-when.mjs review <slug> <PNN>'));
  assert.ok(!line.includes('the full suite carrying'));
});

test('[Q-one-full-suite] Gate runs the full suite exactly once per Gate pass', () => {
  const matches = section('Gate').filter((l) => l.startsWith('- Full suite once:'));
  assert.equal(matches.length, 1);
  assert.ok(matches[0].includes('exactly once per Gate pass'));
  assert.ok(matches[0].includes('Done when'));
});

test('[R151-05] Gate prints Fix commit lines, Triage names them, Commits has triage row', () => {
  const gate = lineStarting(section('Gate'), '- Fix commits:');
  assert.ok(gate, 'Gate has a Fix commits line');
  assert.ok(gate.includes('node .github/skills/pull-work/scripts/fix-commits.mjs <slug> <PNN>'));
  assert.ok(gate.includes('Fix commit:'));
  assert.ok(section('Triage').some((l) => l.includes('Fix commit:')), 'Triage mentions Fix commit:');
  const row = section('Commits').find((l) => l.startsWith('|')
    && l.split('|').some((c) => c.trim() === '`docs(<slug>): triage PNN`'));
  assert.ok(row, 'Commits table has a row with message cell docs(<slug>): triage PNN');
});

test('[R152-05] Dispatch steps 3 and 5 and Exit 3 name tap and Exit code: not read', () => {
  const dispatch = section('Dispatch');
  const s3 = lineStarting(dispatch, '3.');
  const s5 = lineStarting(dispatch, '5.');
  assert.ok(s3 && s5, 'Dispatch has steps 3 and 5');
  assert.ok(s3.includes('node .github/skills/pull-work/scripts/done-when.mjs tap'));
  assert.ok(s5.includes('Exit code: not read'));
  const exit3 = lineStarting(section('Mutation Fix Rounds'), '- Exit 3:');
  assert.ok(exit3, 'Mutation Fix Rounds has Exit 3 line');
  assert.ok(exit3.includes('done-when.mjs tap'));
});

test('[R154-01] Background Work section precedes Brief with its three bullets', () => {
  const all = lines(SKILL);
  const bw = all.findIndex((l) => l.startsWith('## Background Work'));
  const brief = all.findIndex((l) => l.startsWith('## Brief'));
  assert.ok(bw >= 0, '## Background Work exists');
  assert.ok(brief >= 0 && bw < brief, 'Background Work before Brief');
  const sec = section('Background Work');
  const end = lineStarting(sec, '- End the turn:');
  assert.ok(end, 'End the turn bullet');
  assert.ok(lineStarting(sec, '- On a completion notice:'));
  assert.ok(lineStarting(sec, '- Foreground:'));
  assert.ok(end.includes('status, diff, file, or output reads'));
  assert.ok(end.includes('completion notice'));
});

test('[R152-10] Dispatch step 3 reads the Done when from the Card through done-when.mjs tap --card', () => {
  const s3 = lineStarting(section('Dispatch'), '3.');
  assert.ok(s3, 'Dispatch has step 3');
  assert.ok(s3.includes('done-when.mjs tap --card <slug> <PNN> <SNN>'), 'step 3 lacks the tap --card template');
  assert.ok(!s3.includes("done-when.mjs tap '<command>'"), 'step 3 keeps the single-quoted tap template');
  assert.ok(!s3.includes('done-when.mjs tap "<command>"'), 'step 3 keeps the double-quoted tap template');
});
