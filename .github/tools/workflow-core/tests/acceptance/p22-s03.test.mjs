import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { files, lines, read, repoRoot } from '../../support/harness.mjs';

const BANNED = [
  'language skill', 'core workflow', 'toolkit', 'approval step', 'validation step',
  'design doc', 'language file', 'dictionary', 'flaky test', 'legacy failure', 'slice card',
  'Setup-Card Checkpoint', 'Phase Review Checkpoint', 'phase review approval',
];

function proseFiles() {
  return [...files('.github/skills'), ...files('.github/agents'), '.github/user-interaction.md'].sort();
}

test('[R32-01] Workflow Core prose has no avoided synonym or variant Checkpoint label', () => {
  const hits = [];
  for (const rel of proseFiles()) {
    const fileLines = lines(rel);
    for (let i = 0; i < fileLines.length; i += 1) {
      const prose = fileLines[i].replace(/`[^`]*`/g, '').toLowerCase();
      for (const phrase of BANNED) {
        if (prose.includes(phrase.toLowerCase())) hits.push(`${rel}:${i + 1}: ${phrase}`);
      }
    }
  }
  assert.deepEqual(hits, [], 'no banned phrase outside backticks');
});

test('[R32-02] no duplicate workflow-terms glossary file exists under .github', () => {
  const names = new Set(['language.md', 'glossary.md', 'workflow-terms.md']);
  const dupes = files('.github').filter((p) => names.has(p.split('/').pop().toLowerCase()));
  assert.deepEqual(dupes, [], 'no glossary-named file under .github');
  assert.ok(
    existsSync(join(repoRoot, '.github', 'skills', 'brain-storm', 'references', 'LANGUAGE-FORMAT.md')),
    'the LANGUAGE-FORMAT.md format template remains',
  );
});

test('[R32-03] the lowercase setup-card markers stay in place', () => {
  assert.ok(read('.github/user-interaction.md').toLowerCase().includes('setup-card approval'), 'user-interaction.md has setup-card approval');
  assert.ok(read('.github/agents/planner.agent.md').toLowerCase().includes('setup-card'), 'planner.agent.md has setup-card');
});
