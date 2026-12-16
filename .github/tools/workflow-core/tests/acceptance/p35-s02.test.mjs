import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL_WORK = '.github/skills/pull-work/SKILL.md';
const WORK_PLANNER = '.github/skills/work-planner/SKILL.md';

function sectionByPrefix(rel, headingPrefix, stop) {
  const all = lines(rel);
  const start = all.findIndex((l) => l.startsWith(headingPrefix));
  assert.ok(start !== -1, `${rel} must have a heading starting "${headingPrefix}"`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (stop(all[i])) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

function nestedLine(sec, where, markers) {
  const rows = sec.filter((l) => l.startsWith('- Nested repository:'));
  assert.equal(rows.length, 1, `${where} must have exactly one line starting "- Nested repository:"`);
  for (const m of markers) {
    assert.ok(rows[0].includes(m), `${where} "- Nested repository:" line must contain: ${m}`);
  }
}

const COMMON = [
  '--revert',
  'exits 1',
  '`Left in place:',
  '`Diagnosis`',
  'no `senior-engineer` escalation',
  'no `phase-lead` dispatch',
  'no retry',
  '`Move or delete each folder above before the next run.`',
];

function cleanHandoff(rel) {
  const rows = lines(rel).filter((l) => l.startsWith('Clean handoff:'));
  assert.equal(rows.length, 1, `${rel} must have exactly one line starting "Clean handoff:"`);
  return rows[0];
}

test('[R99-26] pull-work Escalation has one Nested repository line with the blocked-path markers', () => {
  const sec = sectionByPrefix(PULL_WORK, '## Escalation', (l) => l.startsWith('## '));
  nestedLine(sec, '## Escalation', [...COMMON, 'blocked path']);
});

test('[R96-06] work-planner Setup Build has one Nested repository line with the block markers', () => {
  const sec = sectionByPrefix(WORK_PLANNER, '### Setup Build', (l) => /^#{1,6} /.test(l));
  nestedLine(sec, '### Setup Build', [...COMMON, 'no tightening', 'no second dispatch']);
});

test('[R99-27] both Clean handoff lines name the Left in place folders as an exception', () => {
  for (const rel of [PULL_WORK, WORK_PLANNER]) {
    const row = cleanHandoff(rel);
    assert.ok(row.includes('`Left in place:`'), `${rel} Clean handoff line must contain: \`Left in place:\``);
  }
});

test('[R99-28] pull-work Commits status rule exempts the Left in place folders from revert and block', () => {
  const sec = sectionByPrefix(PULL_WORK, '## Commits', (l) => l.startsWith('## '));
  const rows = sec.filter((l) => l.startsWith('Moving the lock takes two commits'));
  assert.equal(rows.length, 1, '## Commits must have exactly one line starting "Moving the lock takes two commits"');
  assert.ok(rows[0].includes('`Left in place:`'), '## Commits status rule line must contain: `Left in place:`');
  assert.match(rows[0], /never revert/i, '## Commits status rule line must say the excepted paths are never reverted');
  assert.ok(rows[0].includes('`blocked`'), '## Commits status rule line must say no slice is set `blocked` for them');
});
