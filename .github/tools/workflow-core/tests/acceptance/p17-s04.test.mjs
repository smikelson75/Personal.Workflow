import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, read, repoRoot } from '../../support/harness.mjs';

const SKILL = '.github/skills/retire-product/SKILL.md';

function section(rel, name) {
  const all = lines(rel);
  const start = all.findIndex((l) => l.trimEnd() === `## ${name}` || l.startsWith(`## ${name} (`));
  assert.notEqual(start, -1, `heading "## ${name}" must exist in ${rel}`);
  const rest = all.slice(start + 1);
  const end = rest.findIndex((l) => /^## /.test(l));
  return end === -1 ? rest : rest.slice(0, end);
}

function lineContainingAll(rel, markers) {
  const found = lines(rel).find((l) => markers.every((m) => l.includes(m)));
  assert.ok(found !== undefined, `${rel} must have one line containing all of: ${markers.join(' | ')}`);
  return found;
}

test('[R142-09] retire-product SKILL.md wires retire-apply.mjs resume/apply, rollback/retry markers, branch, and zero tombstones', () => {
  assert.ok(existsSync(join(repoRoot, SKILL)), `${SKILL} must exist`);
  const text = read(SKILL);

  for (const marker of [
    'node .github/skills/retire-product/scripts/retire-apply.mjs resume',
    'node .github/skills/retire-product/scripts/retire-apply.mjs apply',
    'retire-step-failed',
    'hook-rejected',
    '--subject',
    'workflow/retire-<slug>',
  ]) {
    assert.ok(text.includes(marker), `${SKILL} must contain "${marker}"`);
  }

  assert.match(text, /at most (1 retry|once)/i, `${SKILL} must limit hook-rejected retry to at most 1 retry`);
  assert.match(text, /zero tombstones?/i, `${SKILL} must state zero tombstones`);
});

test('[R143-09] retire-product SKILL.md wires retire-land.mjs verify/land, doc-refresh.mjs, failure labels, and no mutation/code-review', () => {
  assert.ok(existsSync(join(repoRoot, SKILL)), `${SKILL} must exist`);
  const text = read(SKILL);

  for (const marker of [
    'node .github/skills/retire-product/scripts/retire-land.mjs verify',
    'node .github/skills/retire-product/scripts/retire-land.mjs land',
    'node .github/skills/pull-work/scripts/doc-refresh.mjs',
    'Tracked Doc',
    'workflow-check-failed',
    'target-not-green',
    'new-sibling-failure',
    'Pre-existing holds:',
    'main-moved-during-landing',
    'landing-held',
  ]) {
    assert.ok(text.includes(marker), `${SKILL} must contain "${marker}"`);
  }

  assert.match(text, /no\b[^.\n]*mutation/i, `${SKILL} must state no mutation run`);
  assert.match(text, /no\b[^.\n]*code-review/i, `${SKILL} must state no code-review run`);
});

test('[R23-10] retire-product SKILL.md has ## Branch Landing Checkpoint markers and Clean handoff line', () => {
  assert.ok(existsSync(join(repoRoot, SKILL)), `${SKILL} must exist`);
  const sec = section(SKILL, 'Branch Landing').join('\n');

  for (const marker of [
    '.github/user-interaction.md',
    'Checkpoint',
    '`approve`',
    '`hold`',
  ]) {
    assert.ok(sec.includes(marker), `## Branch Landing in ${SKILL} must contain "${marker}"`);
  }

  lineContainingAll(SKILL, ['Clean handoff:', 'git status --porcelain', 'main', 'merge conflict', 'R134']);
});
