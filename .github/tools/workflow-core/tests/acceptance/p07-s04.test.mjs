import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { files, lines, repoRoot } from '../../support/harness.mjs';

function stale(line) {
  if (/\bcoder\b/i.test(line)) return true;
  return (line.includes('`delegate`') || line.includes('Tier: delegate')) && !line.includes('junior');
}

test('[R100-03] README, walkthroughs, language and addons name the engineers, not coder or stale delegate', () => {
  const targets = ['README.md', '.workflow/language.md'];
  if (existsSync(join(repoRoot, 'docs'))) {
    for (const name of readdirSync(join(repoRoot, 'docs')).sort()) {
      if (/^walkthrough-.*\.md$/.test(name)) targets.push(`docs/${name}`);
    }
  }
  if (existsSync(join(repoRoot, 'language-addons'))) targets.push(...files('language-addons'));
  const offenders = [];
  for (const path of targets) {
    lines(path).forEach((line, i) => {
      if (stale(line)) offenders.push(`${path}:${i + 1}`);
    });
  }
  assert.deepEqual(offenders, [], `stale coder/delegate at ${offenders.length} lines: ${offenders.join(', ')}`);
});
