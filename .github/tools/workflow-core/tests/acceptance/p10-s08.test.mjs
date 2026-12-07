import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const AGENT = '.github/agents/mutation-reviewer.agent.md';
const README = '.github/agents/README.md';

function linesOf(rel) {
  try {
    return lines(rel);
  } catch (err) {
    assert.fail(`${rel} must exist and be readable: ${err.code ?? err.message}`);
  }
}

test('[R129-09] mutation-reviewer agent is read-only, asks the Developer never, and pins its output lines', () => {
  const all = linesOf(AGENT);
  assert.equal(all[0], '---', `${AGENT} must start with frontmatter`);
  const close = all.indexOf('---', 1);
  assert.ok(close > 0, `${AGENT} frontmatter must close with ---`);
  const front = all.slice(1, close);
  const body = all.slice(close + 1);
  for (const want of ['name: mutation-reviewer', 'user-invocable: false', 'reasoning-effort: medium']) {
    assert.ok(front.includes(want), `frontmatter must have the line "${want}"`);
  }
  const tools = front.filter((l) => l.startsWith('tools:'));
  assert.equal(tools.length, 1, 'frontmatter must have exactly one tools: line');
  for (const bad of ['edit', 'Edit', 'Write', 'execute', 'Bash']) {
    assert.ok(!tools[0].includes(bad), `tools line must not contain "${bad}": ${tools[0]}`);
  }
  assert.ok(
    body.some((l) => l.startsWith('Asks the Developer: never')),
    'body must have a line starting "Asks the Developer: never"',
  );
  for (const marker of ['`Verdict: approve`', '`Verdict: reject`', '`Critique:', '`Confirmed:', '`Rejected:']) {
    assert.ok(
      body.some((l) => l.includes(marker)),
      `body must have a line containing ${marker}`,
    );
  }
});

test('[R129-10] agents README lists mutation-reviewer in the roster and the pinned-model table', () => {
  const all = linesOf(README);
  const roster = all.filter((l) => l.includes('`mutation-reviewer`') && l.includes('(./mutation-reviewer.agent.md)'));
  assert.equal(roster.length, 1, 'exactly one roster row must name `mutation-reviewer` and link (./mutation-reviewer.agent.md)');
  const pinned = all.filter(
    (l) => l.startsWith('| `mutation-reviewer` | ') && !l.includes('(./mutation-reviewer.agent.md)'),
  );
  assert.equal(pinned.length, 1, 'exactly one pinned-model row must start "| `mutation-reviewer` | "');
});
