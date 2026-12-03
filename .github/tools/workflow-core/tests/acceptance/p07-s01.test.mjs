import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { files, lines, read, repoRoot } from '../../support/harness.mjs';

function liveDocs() {
  const docs = [
    ...files('.github').filter((p) => !/^\.github\/tools\/[^/]+\/tests\//.test(p)),
    ...files('language-addons'),
    'README.md',
    ...files('docs').filter((p) => /^docs\/walkthrough-.*\.md$/.test(p)),
    '.workflow/language.md',
  ];
  return [...new Set(docs)].sort();
}

function section(rel, heading) {
  const all = lines(rel);
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `${rel} must have a "${heading}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R100-01] live docs contain zero whole-word matches for coder', () => {
  const matches = [];
  for (const rel of liveDocs()) {
    const fileLines = lines(rel);
    for (let i = 0; i < fileLines.length; i += 1) {
      if (/\bcoder\b/i.test(fileLines[i])) {
        matches.push(`${rel}:${i + 1}: ${fileLines[i].trim()}`);
      }
    }
  }
  assert.deepEqual(matches, [], 'live docs must not contain the whole word "coder"');
});

test('[R100-02] every live doc line using delegate as a Tier value also names junior', () => {
  const tierDelegateRe = /`delegate`|\bTier:\*{0,2}\s*`?delegate\b/i;
  const bad = [];
  for (const rel of liveDocs()) {
    const fileLines = lines(rel);
    for (let i = 0; i < fileLines.length; i += 1) {
      if (tierDelegateRe.test(fileLines[i]) && !/\bjunior\b/i.test(fileLines[i])) {
        bad.push(`${rel}:${i + 1}: ${fileLines[i].trim()}`);
      }
    }
  }
  assert.deepEqual(bad, [], 'every live doc line with delegate as a Tier value must also name junior');
});

test('[R100-03] .github/agents/ has junior-engineer and senior-engineer, no coder, and README lists both in roster and pinned-models table', () => {
  assert.equal(existsSync(join(repoRoot, '.github/agents/coder.agent.md')), false, 'coder.agent.md must not exist');
  assert.equal(existsSync(join(repoRoot, '.github/agents/junior-engineer.agent.md')), true, 'junior-engineer.agent.md must exist');
  assert.equal(existsSync(join(repoRoot, '.github/agents/senior-engineer.agent.md')), true, 'senior-engineer.agent.md must exist');

  const readme = '.github/agents/README.md';
  const roster = section(readme, '## Agent Roster');
  assert.ok(roster.some((l) => l.startsWith('|') && l.includes('`junior-engineer`')), 'Agent Roster must list `junior-engineer`');
  assert.ok(roster.some((l) => l.startsWith('|') && l.includes('`senior-engineer`')), 'Agent Roster must list `senior-engineer`');

  const pinned = section(readme, '## Pinned Model Lists');
  assert.ok(pinned.some((l) => l.startsWith('|') && l.includes('`junior-engineer`')), 'Pinned Model Lists must list `junior-engineer`');
  assert.ok(pinned.some((l) => l.startsWith('|') && l.includes('`senior-engineer`')), 'Pinned Model Lists must list `senior-engineer`');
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
