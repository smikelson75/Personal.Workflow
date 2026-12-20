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

function skeletonBlock(file) {
  const all = lines(file);
  const sk = all.findIndex((l) => l.startsWith('## Skeleton'));
  assert.ok(sk >= 0, `${file} has ## Skeleton`);
  const open = all.findIndex((l, i) => i > sk && l.startsWith('```'));
  assert.ok(open >= 0, 'Skeleton has an opening fence');
  const close = all.findIndex((l, i) => i > open && l.startsWith('```'));
  assert.ok(close > open, 'Skeleton has a closing fence');
  return all.slice(open + 1, close);
}

function includesAll(line, markers, where) {
  for (const m of markers) {
    assert.ok(line.includes(m), `${where} lacks marker: ${m}`);
  }
}

function assertSweepLines(block, where) {
  const i = block.findIndex((l) => l.startsWith('- **Planning sweeps:**'));
  assert.ok(i >= 0, `${where} has a line that starts "- **Planning sweeps:**"`);
  const want = ['  - Locked tests:', '  - Sibling rules:', '  - Path case:'];
  want.forEach((prefix, k) => {
    const l = block[i + 1 + k];
    assert.ok(l !== undefined && l.startsWith(prefix),
      `${where}: line ${k + 1} after "Planning sweeps:" must start "${prefix}", got: ${l}`);
  });
}

test('[R172-05] work-planner Phase Review step 0 names ## Planning Sweeps, which holds the three bullets', () => {
  const review = section(PLANNER, '### Phase Review');
  const zero = review.findIndex((l) => l.startsWith('0. Planning sweeps:'));
  assert.ok(zero >= 0, 'Phase Review has a line that starts "0. Planning sweeps:"');
  const one = review.findIndex((l) => l.startsWith('1. '));
  assert.ok(one >= 0, 'Phase Review has a line that starts "1. "');
  assert.ok(zero < one, '"0. Planning sweeps:" stands before the first "1. " line');
  assert.ok(review[zero].includes('## Planning Sweeps'), 'step 0 names ## Planning Sweeps');

  const sweeps = section(PLANNER, '## Planning Sweeps');
  const locked = sweeps.findIndex((l) => l.startsWith('- Locked tests:'));
  const sibling = sweeps.findIndex((l) => l.startsWith('- Sibling rules:'));
  const path = sweeps.findIndex((l) => l.startsWith('- Path case:'));
  assert.ok(locked >= 0, 'Planning Sweeps has a bullet that starts "- Locked tests:"');
  assert.ok(sibling >= 0, 'Planning Sweeps has a bullet that starts "- Sibling rules:"');
  assert.ok(path >= 0, 'Planning Sweeps has a bullet that starts "- Path case:"');
  assert.equal(sweeps.filter((l) => l.startsWith('- Locked tests:')).length, 1, 'one Locked tests bullet');
  assert.equal(sweeps.filter((l) => l.startsWith('- Sibling rules:')).length, 1, 'one Sibling rules bullet');
  assert.equal(sweeps.filter((l) => l.startsWith('- Path case:')).length, 1, 'one Path case bullet');
  assert.ok(locked < sibling && sibling < path, 'bullets stand in order: Locked tests, Sibling rules, Path case');
  includesAll(sweeps[locked], ['Scope: assertion', 'owned by <slug>'], 'Locked tests bullet');
  includesAll(sweeps[sibling], ['git status --porcelain', 'SKILL.md', 'not applicable - <reason>'], 'Sibling rules bullet');
  includesAll(sweeps[path], ['core.ignorecase', 'not applicable - <reason>'], 'Path case bullet');
});

test('[R172-06] PHASE-FORMAT Phase Header and Skeleton each hold the Planning sweeps line and its three sub-bullets', () => {
  assertSweepLines(section(FORMAT, '## Phase Header'), '## Phase Header');
  assertSweepLines(skeletonBlock(FORMAT), 'Skeleton block');
});
