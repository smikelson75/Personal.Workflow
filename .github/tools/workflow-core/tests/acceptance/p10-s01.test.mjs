import assert from 'node:assert/strict';
import { test } from 'node:test';
import { files, lines, read } from '../../support/harness.mjs';

const ALLOWED = '.github/skills/work-planner/scripts/mutation-addon.mjs';
const SKILL = '.github/skills/onboard-project/SKILL.md';
const TOOLS = [['stry', 'ker'].join(''), ['grem', 'lins'].join(''), ['cargo', 'mutants'].join('-')];

test('[R126-22] no file under .github/ except mutation-addon.mjs names a mutation tool', () => {
  const hits = [];
  for (const rel of files('.github')) {
    if (rel === ALLOWED) continue;
    const text = read(rel).toLowerCase();
    for (const tool of TOOLS) {
      if (text.includes(tool)) hits.push(`${rel}: ${tool}`);
    }
  }
  assert.deepEqual(hits, [], 'files naming a mutation tool');
});

test('[R126-23] onboard-project Rule 5 routes by a Mutation stack line and cites no protocol file', () => {
  const all = lines(SKILL);
  const start = all.findIndex((l) => l.trim() === '## Rule 5: Route Mutation Testing Setup');
  assert.notEqual(start, -1, `${SKILL} must have the heading "## Rule 5: Route Mutation Testing Setup"`);
  let end = all.findIndex((l, i) => i > start && /^## /.test(l));
  if (end === -1) end = all.length;
  const section = all.slice(start + 1, end);
  assert.ok(
    section.some((l) => l.includes('- **Mutation stack:** <stack>')),
    'Rule 5 section must have a line containing `- **Mutation stack:** <stack>`',
  );
  assert.deepEqual(
    all.filter((l) => l.includes('mutation-testing/protocol.md')),
    [],
    'no line may contain mutation-testing/protocol.md',
  );
});
