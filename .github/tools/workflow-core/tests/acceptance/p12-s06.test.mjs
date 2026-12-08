import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const USER_INTERACTION = '.github/user-interaction.md';
const PULL_WORK = '.github/skills/pull-work/SKILL.md';
const WORK_PLANNER = '.github/skills/work-planner/SKILL.md';

function section(rel, name) {
  const all = lines(rel);
  const start = all.findIndex((l) => l.trimEnd() === `## ${name}` || l.startsWith(`## ${name} (`));
  assert.notEqual(start, -1, `heading "## ${name}" must exist in ${rel}`);
  const rest = all.slice(start + 1);
  const end = rest.findIndex((l) => /^## /.test(l));
  return end === -1 ? rest : rest.slice(0, end);
}

function lineStarting(all, prefix, rel) {
  const found = all.find((l) => l.startsWith(prefix));
  assert.ok(found !== undefined, `${rel} must have a line starting "${prefix}"`);
  return found;
}

test('[R23-08] user-interaction Checkpoint paragraph lists Branch Landing and sibling-mid-phase', () => {
  const sec = section(USER_INTERACTION, 'Checkpoint');
  const paragraph = sec.filter((l) => l.trim() !== '' && !l.startsWith('- ')).join('\n');
  for (const marker of ['setup-card approval', 'Phase Review', 'ADR candidate', 'Branch Landing', 'sibling-mid-phase']) {
    assert.ok(paragraph.includes(marker), `Checkpoint paragraph must contain "${marker}"`);
  }
  assert.equal(
    lines(USER_INTERACTION).some((l) => l.includes('Phase completion is a planned stop with a brief and no question')),
    false,
    `${USER_INTERACTION} must not contain "Phase completion is a planned stop with a brief and no question"`,
  );
});

test('[R23-09] pull-work has ## Branch Landing with required script, choice, and re-verify markers', () => {
  const sec = section(PULL_WORK, 'Branch Landing').join('\n');
  for (const marker of [
    'land.mjs sync <slug>',
    'land.mjs status',
    'land.mjs land <slug>',
    '--subject',
    '`approve`',
    '`hold`',
    'Gate',
    'Review',
  ]) {
    assert.ok(sec.includes(marker), `## Branch Landing must contain "${marker}"`);
  }
});

test('[R92-11] work-planner Never runs and pull-work Route table reflect Branch Landing', () => {
  const neverRuns = lineStarting(lines(WORK_PLANNER), '- Never runs:', WORK_PLANNER);
  assert.ok(neverRuns.includes('Branch Landing'), 'work-planner - Never runs: line must contain "Branch Landing"');

  const routeSec = section(PULL_WORK, 'Route');
  assert.ok(
    routeSec.some((l) => l.startsWith('| `landing` | Branch Landing')),
    'pull-work Route table must have a row starting "| `landing` | Branch Landing"',
  );
});

test('[R92-12] pull-work Review, Commits, and Escalate Only include Branch Landing markers', () => {
  const reviewSec = section(PULL_WORK, 'Review');
  const reviewProse = reviewSec
    .filter((l) => l.trim() !== '' && !l.startsWith('|') && !/^\d+\. /.test(l) && !l.startsWith('   '))
    .join('\n');
  assert.ok(reviewProse.includes('land.mjs status'), '## Review completion paragraph must contain "land.mjs status"');
  assert.ok(reviewProse.includes('Branch Landing'), '## Review completion paragraph must contain "Branch Landing"');

  const commitsRows = section(PULL_WORK, 'Commits').filter((l) => l.startsWith('|'));
  assert.ok(
    commitsRows.some((l) => l.includes('feat(<slug>): land PNN')),
    '## Commits table must have a row containing "feat(<slug>): land PNN"',
  );
  assert.ok(
    commitsRows.some((l) => l.includes('docs(<slug>): sync plan refs after landing')),
    '## Commits table must have a row containing "docs(<slug>): sync plan refs after landing"',
  );

  const escalateSec = section(PULL_WORK, 'Escalate Only');
  assert.ok(
    escalateSec.some((l) => l.includes('Branch Landing')),
    '## Escalate Only must have a line containing "Branch Landing"',
  );
});

test('[R135-16] pull-work Branch Landing documents non-interactive hold and held brief line', () => {
  const sec = section(PULL_WORK, 'Branch Landing');
  assert.ok(
    sec.some((l) => l.includes('hold') && l.includes('no Developer')),
    '## Branch Landing must have a line containing "hold" and "no Developer"',
  );
  assert.ok(
    sec.some((l) => l.startsWith('Branch Landing held:')),
    '## Branch Landing must have a line starting "Branch Landing held:"',
  );
});

test('[Q-checkpoint-cost-branch-landing] user-interaction Cost line includes approve / hold', () => {
  const cost = lineStarting(lines(USER_INTERACTION), '- **Cost:**', USER_INTERACTION);
  for (const marker of ['names no items', 'exactly one question', '`approve` / `hold`']) {
    assert.ok(cost.includes(marker), `Cost line must contain "${marker}"`);
  }
});

test('[Q-clean-plan-closing-overhead-branch-landing] pull-work keeps Next is done line and bounds landing commits', () => {
  assert.ok(
    lines(PULL_WORK).some((l) => l.includes('`Next` is `done`: give the brief with no Continue line')),
    `${PULL_WORK} must keep "\`Next\` is \`done\`: give the brief with no Continue line"`,
  );
  const sec = section(PULL_WORK, 'Branch Landing');
  assert.ok(
    sec.some((l) => l.includes('completion commit') && l.includes('M')),
    '## Branch Landing must have a line containing "completion commit" and "M"',
  );
});
