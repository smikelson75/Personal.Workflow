import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL_WORK = '.github/skills/pull-work/SKILL.md';
const WORK_PLANNER = '.github/skills/work-planner/SKILL.md';

function lineContainingAll(rel, markers) {
  const found = lines(rel).find((l) => markers.every((m) => l.includes(m)));
  assert.ok(found !== undefined, `${rel} must have one line containing all of: ${markers.join(' | ')}`);
  return found;
}

test('[R93-12] pull-work Preflight reports route.mjs stderr branch notes in the brief', () => {
  lineContainingAll(PULL_WORK, ['route.mjs', 'stderr', 'Switched to Working Branch', 'Merged main into', 'brief']);
});

test('[R94-22] work-planner Preflight reports route.mjs stderr branch notes in the brief', () => {
  lineContainingAll(WORK_PLANNER, ['route.mjs', 'stderr', 'Switched to Working Branch', 'Merged main into', 'brief']);
});

test('[Q-clean-handoff-merge-conflict] pull-work and work-planner Clean handoff lines allow unresolved merge conflict', () => {
  lineContainingAll(PULL_WORK, ['Clean handoff', 'git status --porcelain', 'merge conflict']);
  lineContainingAll(WORK_PLANNER, ['Clean handoff', 'git status --porcelain', 'merge conflict']);
});
