import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/pull-work/SKILL.md';

function section(heading) {
  const all = lines(SKILL);
  const start = all.findIndex((l) => l.startsWith(heading));
  assert.notEqual(start, -1, `expected a line starting \`${heading}\` in pull-work SKILL.md`);
  const next = all.findIndex((l, i) => i > start && l.startsWith('## '));
  return all.slice(start, next === -1 ? all.length : next);
}
const review = () => section('## Review (');
const landing = () => section('## Branch Landing');
const has = (sec, marker) =>
  assert.ok(sec.some((l) => l.includes(marker)), `expected the section to contain \`${marker}\``);
const lineWith = (sec, prefix, markers) => {
  const hit = sec.find((l) => l.startsWith(prefix) && markers.every((m) => l.includes(m)));
  assert.ok(hit, `expected a line starting \`${prefix}\` containing ${markers.map((m) => `\`${m}\``).join(', ')}`);
};

test('[R122-11] Review has a - Routing: line naming none and phase-lead', () => {
  lineWith(review(), '- Routing:', ['none', 'phase-lead']);
});

test('[R145-05] Review has a - Phase Lead: line naming phase-lead, once, .workflow/language.md, fixture-leak', () => {
  lineWith(review(), '- Phase Lead:', ['phase-lead', 'once', '.workflow/language.md', 'fixture-leak']);
});

test('[R145-06] Review names the fix Card title, Pre-fix line, review-round open command, and plan commit', () => {
  const sec = review();
  for (const m of [
    '## SNN - Review round <r> fix: <defect class>',
    '- **Pre-fix:**',
    'review-round.mjs open <slug> <PNN> <n>',
    'docs(<slug>): plan PNN review round <r>',
  ]) has(sec, m);
});

test('[R145-07] Review names the stop Card, trigger line, blocked Next, behavior-spec, and Continue line', () => {
  const sec = review();
  has(sec, '## SNN - Review stopped: <trigger>');
  assert.ok(
    sec.some((l) => ['spec-gap', 'weakened-assertion', 'adr-candidate'].every((m) => l.includes(m))),
    'expected one line containing `spec-gap`, `weakened-assertion`, and `adr-candidate`',
  );
  for (const m of ['Next: blocked SNN', '/behavior-spec <slug>', 'Continue: run /work-planner <slug> in a fresh Conversation.']) has(sec, m);
});

test('[R145-08] Review no longer runs the ladder or plans build Cards from findings', () => {
  const sec = review();
  for (const m of ['Step 1 (probe)', '| behavior that violates the spec', 'Review pending']) {
    assert.ok(!sec.some((l) => l.includes(m)), `expected no Review line containing \`${m}\``);
  }
  // guard against a vacuous pass from a missing section
  has(sec, '## Review (');
  has(sec, 'review-scope.mjs');
});

test('[R146-07] Review names status, refix, exit 5, stalled Card, and Stall line', () => {
  const sec = review();
  for (const m of [
    'review-round.mjs status <slug> <PNN>',
    'review-scope.mjs refix <slug> <pre-fix>',
    'exit 5',
    '## SNN - Review stalled after 5 fix rounds',
    'Stall: review did not converge after 5 fix rounds',
  ]) has(sec, m);
});

test('[R137-12] Branch Landing runs review-scope.mjs merge and has no Review: required', () => {
  const sec = landing();
  has(sec, 'review-scope.mjs merge <slug> <merge>');
  assert.ok(!sec.some((l) => l.includes('Review: required')), 'expected no Branch Landing line containing `Review: required`');
});

test('[R120-04] Review has a line with Dropped:, never, and ## Carry-forward', () => {
  assert.ok(
    review().some((l) => ['Dropped:', 'never', '## Carry-forward'].every((m) => l.includes(m))),
    'expected a ## Review line containing `Dropped:`, `never`, and `## Carry-forward`',
  );
});
