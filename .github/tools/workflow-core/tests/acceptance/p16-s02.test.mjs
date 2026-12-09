import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { files, read, repoRoot } from '../../support/harness.mjs';

const SKILL = '.github/skills/retire-product/SKILL.md';

test('[R141-08] retire-product SKILL.md carries required frontmatter, Core paths, blast-radius CLI, and approval markers', () => {
  assert.ok(existsSync(join(repoRoot, SKILL)), `${SKILL} must exist`);
  const text = read(SKILL);

  for (const marker of [
    'name: retire-product',
    'user-invocable: true',
    'Question rules: follow `.github/user-interaction.md`.',
    'Core paths:',
    'WORKFLOW_HOME',
    'node .github/skills/retire-product/scripts/blast-radius.mjs plan',
    '--override',
    'approve',
    'cancel',
    '-> move',
    '-> keep',
    '-> drop',
    'retire-cancelled',
  ]) {
    assert.ok(text.includes(marker), `${SKILL} must contain "${marker}"`);
  }
});

test('[Q-no-everyday-cost-for-retire-product] no other skill, agent, or user-interaction.md mentions retire-product', () => {
  assert.ok(existsSync(join(repoRoot, SKILL)), `${SKILL} must exist`);

  const otherSkills = files('.github/skills').filter(
    (rel) => !rel.startsWith('.github/skills/retire-product/'),
  );
  const agents = files('.github/agents').filter((rel) => rel.endsWith('.agent.md'));
  const checked = [...otherSkills, ...agents, '.github/user-interaction.md'];

  const hits = [];
  for (const rel of checked) {
    const content = read(rel);
    if (/retire-product|Retire Product/.test(content)) {
      hits.push(rel);
    }
  }
  assert.deepEqual(hits, [], `Unexpected references to retire-product in: ${hits.join(', ')}`);
});
