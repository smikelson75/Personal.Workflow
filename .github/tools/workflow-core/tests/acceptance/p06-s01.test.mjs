import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { lines, repoRoot } from '../../support/harness.mjs';

const JUNIOR = '.github/agents/junior-engineer.agent.md';
const SENIOR = '.github/agents/senior-engineer.agent.md';
const NEVER_ASKS = 'Asks the Developer: never - stop and report to the caller.';

function agentLines(rel) {
  assert.ok(existsSync(join(repoRoot, rel)), `${rel} must exist`);
  return lines(rel);
}

function frontMatter(rel) {
  const all = agentLines(rel);
  assert.equal(all[0], '---', `${rel} must open with a front matter fence`);
  const end = all.indexOf('---', 1);
  assert.ok(end > 0, `${rel} must close its front matter`);
  return all.slice(1, end);
}

function firstModel(fm) {
  const at = fm.findIndex((l) => l.trim() === 'model:');
  if (at === -1) return undefined;
  for (let i = at + 1; i < fm.length; i += 1) {
    const t = fm[i].trim();
    if (t.startsWith('#') || t === '') continue;
    return t.startsWith('- ') ? t.slice(2).trim() : undefined;
  }
  return undefined;
}

test('[R22-05] both engineer agents have the never-asks line', () => {
  for (const rel of [JUNIOR, SENIOR]) {
    assert.ok(agentLines(rel).includes(NEVER_ASKS), `${rel} must have a line exactly "${NEVER_ASKS}"`);
  }
});

test('[R22-06] engineer agents have the pinned name and first model', () => {
  const expected = [
    [JUNIOR, 'junior-engineer', 'Claude Haiku 5.5 (copilot)'],
    [SENIOR, 'senior-engineer', 'Claude Sonnet 5.5 (copilot)'],
  ];
  for (const [rel, name, model] of expected) {
    const fm = frontMatter(rel);
    assert.ok(fm.includes(`name: ${name}`), `${rel} front matter must have "name: ${name}"`);
    assert.equal(firstModel(fm), model, `${rel} first model entry`);
  }
});

test('[R98-01] senior-engineer has the May choose and Never edits boundary lines', () => {
  const all = agentLines(SENIOR);
  const may = all.find((l) => l.startsWith('- **May choose:**'));
  assert.ok(may !== undefined, `${SENIOR} must have a line starting "- **May choose:**"`);
  for (const m of ['Files', 'Decisions']) assert.ok(may.includes(m), `May choose line must contain ${m}`);
  const never = all.find((l) => l.startsWith('- **Never edits:**'));
  assert.ok(never !== undefined, `${SENIOR} must have a line starting "- **Never edits:**"`);
  for (const m of ['Files', 'Oracle', 'public interface', 'persisted format', 'Do not']) {
    assert.ok(never.includes(m), `Never edits line must contain ${m}`);
  }
});

test('[R98-02] engineer agents are closed-world and each has a Stops when line naming Files', () => {
  for (const rel of [JUNIOR, SENIOR]) {
    const all = agentLines(rel);
    for (const m of ['language.md', 'Glossary']) {
      assert.ok(!all.some((l) => l.includes(m)), `${rel} must not contain ${m}`);
    }
    const stops = all.find((l) => l.startsWith('- **Stops when:**'));
    assert.ok(stops !== undefined, `${rel} must have a line starting "- **Stops when:**"`);
    assert.ok(stops.includes('Files'), `${rel} Stops when line must contain Files`);
  }
});
