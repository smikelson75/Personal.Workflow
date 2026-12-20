import assert from 'node:assert/strict';
import { test } from 'node:test';
import { files, lines } from '../../support/harness.mjs';

const AGENT = '.github/agents/card-reviewer.agent.md';

function agentParts() {
  assert.ok(files('.github/agents').some((f) => f.endsWith('card-reviewer.agent.md')), `${AGENT} must exist`);
  const all = lines(AGENT);
  assert.equal(all[0], '---', 'agent must open with a frontmatter fence');
  const end = all.indexOf('---', 1);
  assert.ok(end > 0, 'agent must close its frontmatter');
  return { frontmatter: all.slice(1, end), body: all.slice(end + 1) };
}

function parseTools(fm) {
  const idx = fm.findIndex((l) => l.startsWith('tools:'));
  assert.ok(idx !== -1, 'frontmatter must have a tools: entry');
  const rest = fm[idx].slice('tools:'.length).trim();
  if (rest.startsWith('[') && rest.endsWith(']')) {
    return rest.slice(1, -1).split(',').map((s) => s.trim().replace(/^['"]|['"]$/g, '')).filter(Boolean);
  }
  const items = [];
  for (let i = idx + 1; i < fm.length; i += 1) {
    const t = fm[i].trim();
    if (t === '' || t.startsWith('#')) continue;
    if (!t.startsWith('- ')) break;
    items.push(t.slice(2).trim().replace(/^['"]|['"]$/g, ''));
  }
  return items;
}

function section(all, heading) {
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `must have a "${heading}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) { end = i; break; }
  }
  return all.slice(start + 1, end);
}

test('[R174-18] card-reviewer frontmatter is read-only, hidden, and medium effort', () => {
  const { frontmatter } = agentParts();
  assert.ok(frontmatter.includes('name: card-reviewer'), 'name: card-reviewer');
  const tools = parseTools(frontmatter);
  for (const t of ['Read', 'Grep', 'Glob']) assert.ok(tools.includes(t), `tools holds ${t}`);
  for (const t of ['edit', 'Edit', 'Write', 'execute', 'Bash', 'agent', 'Agent']) {
    assert.ok(!tools.includes(t), `tools must not hold ${t}`);
  }
  assert.ok(frontmatter.includes('user-invocable: false'), 'user-invocable: false');
  assert.ok(frontmatter.includes('reasoning-effort: medium'), 'reasoning-effort: medium');
});

test('[R174-19] card-reviewer Output block holds the report lines', () => {
  const { body } = agentParts();
  const output = section(body, '## Output');
  const fences = output.map((l, i) => (l.startsWith('```') ? i : -1)).filter((i) => i >= 0);
  assert.ok(fences.length >= 2, '## Output must hold a fenced block');
  const block = output.slice(fences[0] + 1, fences[1]);
  assert.ok(block.some((l) => l.startsWith('Checked: ')), 'line starting "Checked: "');
  const faults = block.filter((l) => l.startsWith('Fault: <SNN> <field> - card: '));
  assert.ok(faults.length >= 2, 'lines starting "Fault: <SNN> <field> - card: "');
  assert.ok(faults.some((l) => l.includes(' - spec: ')), 'a Fault line holds " - spec: "');
  assert.ok(faults.some((l) => l.includes(' - file: ')), 'a Fault line holds " - file: "');
  assert.ok(block.some((l) => l.startsWith('Contradiction: ')), 'line starting "Contradiction: "');
  assert.ok(block.some((l) => l.startsWith('Faults: none')), 'line starting "Faults: none"');
});

test('[R174-20] card-reviewer never asks and its Input names the inputs', () => {
  const { body } = agentParts();
  assert.ok(
    body.includes('Asks the Developer: never - stop and report to the caller.'),
    'body holds the never-asks line',
  );
  const input = section(body, '## Input').join('\n');
  for (const m of ['.workflow/language.md', 'plan.md', 'spec path', 'phase file', 'IDs']) {
    assert.ok(input.includes(m), `## Input names ${m}`);
  }
});

test('[R175-03] card-reviewer Rules hold the Contradiction and Not a fault bullets', () => {
  const { body } = agentParts();
  const rules = section(body, '## Rules');
  assert.equal(rules.filter((l) => l.startsWith('- Contradiction:')).length, 1, 'one "- Contradiction:" bullet');
  const notFault = rules.filter((l) => l.startsWith('- Not a fault:'));
  assert.equal(notFault.length, 1, 'one "- Not a fault:" bullet');
  for (const m of ['Left To Planning', 'Tier', 'Session']) {
    assert.ok(notFault[0].includes(m), `Not a fault bullet names ${m}`);
  }
});
