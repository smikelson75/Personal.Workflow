import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL_WORK = '.github/skills/pull-work/SKILL.md';

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${rel} must have a "${heading}" section`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

function labeled(sectionLines, label, markers) {
  const row = sectionLines.find((l) => l.startsWith(label));
  assert.ok(row !== undefined, `## Escalation must have a line starting "${label}"`);
  for (const m of markers) {
    assert.ok(row.includes(m), `line starting "${label}" must contain: ${m}`);
  }
}

test('[R99-05] Escalation Junior stop line names card-check revert, senior-engineer, and stop report', () => {
  labeled(section(PULL_WORK, '## Escalation'), '- Junior stop:', ['card-check.mjs <slug> <SNN> --revert', 'senior-engineer', 'stop report']);
});

test('[R99-06] Escalation Senior stop line names read-only, Diagnosis, blocked Next, and Continue', () => {
  labeled(section(PULL_WORK, '## Escalation'), '- Senior stop', [
    'read-only',
    'Diagnosis',
    'Next: blocked SNN',
    'Continue: run /work-planner <slug> in a fresh Conversation.',
  ]);
});

test('[R99-07] Escalation Main stop line names --revert and no agent', () => {
  labeled(section(PULL_WORK, '## Escalation'), '- Main stop:', ['--revert', 'no agent']);
});

test('[R99-08] Escalation Outside cause line names network, credential, and Escalate Only', () => {
  labeled(section(PULL_WORK, '## Escalation'), '- Outside cause:', ['network', 'credential', 'Escalate Only']);
});

test('[R99-09] Escalation Limit line names twice and Dispatch has no climbs line', () => {
  labeled(section(PULL_WORK, '## Escalation'), '- Limit:', ['twice']);
  const bad = section(PULL_WORK, '## Dispatch').find((l) => l.includes('climbs'));
  assert.ok(bad === undefined, `## Dispatch must have no line containing "climbs": ${bad}`);
});
