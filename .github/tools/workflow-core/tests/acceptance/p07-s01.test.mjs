import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { files, lines, read, repoRoot } from '../../support/harness.mjs';

function checkedFiles() {
  const docs = [
    ...files('.github/skills'),
    ...files('.github/agents').filter((p) => p.endsWith('.agent.md')),
  ];
  return [...new Set(docs)].sort();
}

test('[R100-01] checked files contain zero whole-word matches for coder', () => {
  const matches = [];
  for (const rel of checkedFiles()) {
    const fileLines = lines(rel);
    for (let i = 0; i < fileLines.length; i += 1) {
      if (/\bcoder\b/i.test(fileLines[i])) {
        matches.push(`${rel}:${i + 1}: ${fileLines[i].trim()}`);
      }
    }
  }
  assert.deepEqual(matches, [], 'checked files must not contain the whole word "coder"');
});

test('[R100-02] every checked file line using delegate as a Tier value also names junior', () => {
  const tierDelegateRe = /`delegate`|\bTier:\*{0,2}\s*`?delegate\b/i;
  const bad = [];
  for (const rel of checkedFiles()) {
    const fileLines = lines(rel);
    for (let i = 0; i < fileLines.length; i += 1) {
      if (tierDelegateRe.test(fileLines[i]) && !/\bjunior\b/i.test(fileLines[i])) {
        bad.push(`${rel}:${i + 1}: ${fileLines[i].trim()}`);
      }
    }
  }
  assert.deepEqual(bad, [], 'every checked file line with delegate as a Tier value must also name junior');
});

test('[R100-03] .github/agents/ has junior-engineer and senior-engineer and no coder.agent.md', () => {
  assert.equal(existsSync(join(repoRoot, '.github/agents/coder.agent.md')), false, 'coder.agent.md must not exist');
  assert.equal(existsSync(join(repoRoot, '.github/agents/junior-engineer.agent.md')), true, 'junior-engineer.agent.md must exist');
  assert.equal(existsSync(join(repoRoot, '.github/agents/senior-engineer.agent.md')), true, 'senior-engineer.agent.md must exist');
});

test('[R100-04] PHASE-FORMAT.md, pull-work/SKILL.md, and work-planner/SKILL.md reflect the split and handoff commands', () => {
  const phaseFormat = '.github/skills/work-planner/references/PHASE-FORMAT.md';
  const tierLine = lines(phaseFormat).find((l) => l.startsWith('- **Tier:**'));
  assert.ok(tierLine, `${phaseFormat} must have a "- **Tier:**" line`);
  assert.ok(tierLine.includes('`junior`'), 'PHASE-FORMAT.md Tier line must list `junior`');
  assert.ok(tierLine.includes('`senior`'), 'PHASE-FORMAT.md Tier line must list `senior`');
  assert.ok(tierLine.includes('`main`'), 'PHASE-FORMAT.md Tier line must list `main`');

  const pullWork = '.github/skills/pull-work/SKILL.md';
  const pullWorkText = read(pullWork);
  assert.ok(pullWorkText.includes('/work-planner'), `${pullWork} must name /work-planner`);
  const loadLines = lines(pullWork).filter((l) => /\bload\b.*\bwork-planner\b/i.test(l));
  assert.deepEqual(loadLines, [], `${pullWork} must never instruct loading work-planner`);

  const workPlanner = '.github/skills/work-planner/SKILL.md';
  const continueLine = lines(workPlanner).find((l) => l.startsWith('Continue:'));
  assert.ok(continueLine && continueLine.includes('/pull-work'), `${workPlanner} Continue: line must name /pull-work`);
});
