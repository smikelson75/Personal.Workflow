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
  assert.ok(row !== undefined, `section must have a line starting "${label}"`);
  for (const m of markers) {
    assert.ok(row.includes(m), `line starting "${label}" must contain: ${m}`);
  }
}

function contains(sectionLines, markers) {
  for (const m of markers) {
    assert.ok(sectionLines.some((l) => l.includes(m)), `section must contain: ${m}`);
  }
}

const escalation = () => section(PULL_WORK, '## Escalation');

test('[R99-14] Escalation Phase Lead line names phase-lead, once, stop report, check output, and the Glossary', () => {
  labeled(escalation(), '- Phase Lead:', ['phase-lead', 'once', 'stop report', 'check output', '.workflow/language.md']);
});

test('[R99-15] Escalation Retry line names Files add, Decisions add, Retry card line, retry commit, and fresh', () => {
  labeled(escalation(), '- Retry:', ['Files add:', 'Decisions add:', '- **Retry <i>:**', 'docs(<slug>): retry SNN', 'fresh']);
});

test('[R99-16] Escalation Fixture repair line names the repair Card title, Scope: fixture, and the Next line', () => {
  labeled(escalation(), '- Fixture repair:', ['## SNN - Repair fixtures for <SMM>', 'Scope: fixture', 'Next: fixture repair SNN']);
});

test('[R99-17] Escalation Stop outcome line names the triggers, /behavior-spec, and blocked', () => {
  labeled(escalation(), '- Stop outcome:', ['spec-gap', 'weakened-assertion', 'adr-candidate', '/behavior-spec <slug>', 'blocked']);
});

test('[R99-18] Escalation Stall line names the Stall output and no phase-lead', () => {
  labeled(escalation(), '- Stall:', ['Stall: SNN stopped after 2 senior retries - <cause>', 'no `phase-lead`']);
});

test('[R99-19] Escalation Outside cause line names no phase-lead and no retry', () => {
  labeled(escalation(), '- Outside cause:', ['no `phase-lead`', 'no retry']);
});

test('[Q-bounded-autonomy-retries] Escalation Limit line names twice, 2 fresh, and 3 senior-engineer dispatches', () => {
  labeled(escalation(), '- Limit:', ['twice', '2 fresh', '3 `senior-engineer` dispatches']);
});

test('[Q-no-courier-bounce] Escalation Phase Lead line names asks no question and no work-planner redirect', () => {
  labeled(escalation(), '- Phase Lead:', ['asks no question', 'no `/work-planner` redirect']);
});

test('[R147-11] Fixture Repair names oracle-edit check, Scope: regression, both commit subjects, relock, and Verdict', () => {
  contains(section(PULL_WORK, '## Fixture Repair'), [
    'oracle-edit.mjs check <slug> <SNN>',
    'Scope: regression',
    'test(<slug>): repair fixtures for <SMM>',
    'test(<slug>): add regression cases for <SMM>',
    'docs(<slug>): relock tests after <SMM>',
    '- **Verdict:**',
  ]);
});

test('[R147-12] Fixture Repair has a line naming Scope, assertion, Next: phase review PNN, and no engineer', () => {
  const markers = ['Scope', 'assertion', 'Next: phase review PNN', 'no engineer'];
  assert.ok(
    section(PULL_WORK, '## Fixture Repair').some((l) => markers.every((m) => l.includes(m))),
    `## Fixture Repair must have one line containing: ${markers.join(', ')}`,
  );
});

test('[R147-13] Review names Regression:, the regression Card title, Scope: regression, Adds, and traceability:', () => {
  contains(section(PULL_WORK, '## Review'), [
    'Regression:',
    '## SNN - Regression cases for <SMM>',
    'Scope: regression',
    '- **Adds:**',
    'traceability:',
  ]);
});

test('[R128-15] Mutation Fix Rounds Ladder line names once, failed round, and phase-lead', () => {
  labeled(section(PULL_WORK, '## Mutation Fix Rounds'), '- Ladder:', ['once', 'failed round', 'phase-lead']);
});
