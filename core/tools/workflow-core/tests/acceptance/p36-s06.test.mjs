import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL_WORK = 'core/skills/pull-work/SKILL.md';
const norm = (s) => s.replace(/`/g, '').toLowerCase();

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

function lineWith(sectionLines, start, markers) {
  const row = sectionLines.find((l) => l.startsWith(start));
  assert.ok(row !== undefined, `section must have a line starting "${start}"`);
  const n = norm(row);
  for (const m of markers) {
    assert.ok(n.includes(norm(m)), `line starting "${start}" must contain: ${m}`);
  }
}

const review = () => section(PULL_WORK, '## Review');

test('[R173-01] Review Lock first line runs regression Cards one at a time in Card order and starts no fix Card early, even one with no regression case', () => {
  lineWith(review(), '- Lock first:', [
    'regression',
    'Fixture Repair',
    'one at a time in Card order',
    'including a fix Card with no regression case',
  ]);
});

test('[R173-02] Review Then dispatch line names one parallel batch, Card order for shared paths, main inline one at a time, and no Gate run', () => {
  lineWith(review(), '- Then dispatch:', [
    'one parallel batch',
    'Card order',
    'main',
    'inline',
    'one at a time',
    'completed',
  ]);
  const row = review().find((l) => l.startsWith('- Then dispatch:'));
  assert.ok(!norm(row).includes('gate runs once'), '"- Then dispatch:" line must not say that Gate runs once');
});

test('[R173-03] Review Rejected regression line dispatches 0 fix Cards, keeps locked tests, and sets Next: phase review PNN', () => {
  lineWith(review(), '- Rejected regression:', ['0 fix Cards', 'locked', 'stay', 'Next: phase review PNN']);
});

test('[R173-04] Fixture Repair step 4 dispatches a fresh engineer only when no regression Card of the round is still planned', () => {
  const row = section(PULL_WORK, '## Fixture Repair').find((l) => l.startsWith('4.'));
  assert.ok(row !== undefined, 'step 4 must exist');
  const n = norm(row);
  for (const m of ['fresh', 'engineer', 'regression card', 'round', 'planned']) {
    assert.ok(n.includes(m), `step 4 must contain: ${m}`);
  }
  assert.ok(/only when no regression card of the round is still planned/.test(n), 'step 4 must say the engineer is dispatched only when no regression Card of the round is still planned');
});
