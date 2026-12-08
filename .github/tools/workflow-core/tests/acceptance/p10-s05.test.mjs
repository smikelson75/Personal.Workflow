import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot } from '../../support/harness.mjs';

const AGENT = '.github/agents/mutation-reviewer.agent.md';
const README = '.github/agents/README.md';

function agentParts(rel) {
  assert.ok(existsSync(join(repoRoot, rel)), `${rel} must exist`);
  const all = lines(rel);
  assert.equal(all[0], '---', `${rel} must open with a frontmatter fence`);
  const end = all.indexOf('---', 1);
  assert.ok(end > 0, `${rel} must close its frontmatter`);
  return {
    frontmatter: all.slice(1, end),
    body: all.slice(end + 1),
  };
}

function parseTools(fm) {
  const idx = fm.findIndex((l) => l.startsWith('tools:'));
  assert.ok(idx !== -1, 'frontmatter must have a tools: entry');
  const rest = fm[idx].slice('tools:'.length).trim();
  if (rest.startsWith('[') && rest.endsWith(']')) {
    return rest
      .slice(1, -1)
      .split(',')
      .map((s) => s.trim().replace(/^['"]|['"]$/g, ''))
      .filter(Boolean);
  }
  const items = [];
  for (let i = idx + 1; i < fm.length; i += 1) {
    const trimmed = fm[i].trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    if (!trimmed.startsWith('- ')) break;
    items.push(trimmed.slice(2).trim().replace(/^['"]|['"]$/g, ''));
  }
  return items;
}

function section(all, heading) {
  const start = all.findIndex((l) => l === heading || l.startsWith(`${heading} `));
  assert.ok(start !== -1, `must have a "${heading}" heading`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    if (all[i].startsWith('## ')) {
      end = i;
      break;
    }
  }
  return all.slice(start + 1, end);
}

test('[R129-07] mutation-reviewer agent has read-only frontmatter and never-asks body line', () => {
  const { frontmatter, body } = agentParts(AGENT);
  assert.ok(frontmatter.includes('name: mutation-reviewer'), 'frontmatter must hold "name: mutation-reviewer"');
  assert.ok(frontmatter.includes('user-invocable: false'), 'frontmatter must hold "user-invocable: false"');
  assert.ok(frontmatter.includes('reasoning-effort: medium'), 'frontmatter must hold "reasoning-effort: medium"');

  const tools = parseTools(frontmatter);
  for (const forbidden of ['edit', 'Edit', 'Write']) {
    assert.ok(!tools.includes(forbidden), `tools: must not include "${forbidden}"`);
  }

  assert.ok(
    body.some((l) => l.startsWith('Asks the Developer: never')),
    `${AGENT} body must have a line starting "Asks the Developer: never"`,
  );
});

test('[R129-08] mutation-reviewer ## Output section holds Verdict, Confirmed, Rejected, and Critique lines', () => {
  const { body } = agentParts(AGENT);
  const output = section(body, '## Output');
  for (const prefix of ['Verdict: ', 'Confirmed: ', 'Rejected: ', 'Critique: ']) {
    assert.ok(
      output.some((l) => l.startsWith(prefix)),
      `## Output must have a line starting "${prefix}"`,
    );
  }
});

test('[R129-09] agents README lists mutation-reviewer in Agent Roster and Pinned Model Lists', () => {
  const all = lines(README);
  const roster = section(all, '## Agent Roster');
  assert.ok(
    roster.some((l) => l.startsWith('|') && l.includes('`mutation-reviewer`')),
    '## Agent Roster must have a table row naming `mutation-reviewer`',
  );

  const pinned = section(all, '## Pinned Model Lists');
  assert.ok(
    pinned.some((l) => l.startsWith('|') && l.includes('`mutation-reviewer`')),
    '## Pinned Model Lists must have a table row naming `mutation-reviewer`',
  );
});
