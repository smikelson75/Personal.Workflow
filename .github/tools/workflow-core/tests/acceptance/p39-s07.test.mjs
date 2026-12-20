import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PHASE_LEAD = '.github/agents/phase-lead.agent.md';
const TEST_AUTHOR = '.github/agents/test-author.agent.md';
const PULL = '.github/skills/pull-work/SKILL.md';

function section(file, heading) {
  const all = lines(file);
  const level = heading.match(/^#+/)[0].length;
  const start = all.findIndex((l) => l.startsWith(heading));
  assert.ok(start >= 0, `${file} has section ${heading}`);
  let end = all.length;
  for (let i = start + 1; i < all.length; i += 1) {
    const m = all[i].match(/^(#+) /);
    if (m && m[1].length <= level) { end = i; break; }
  }
  return all.slice(start, end);
}

function includesAll(line, markers, where) {
  for (const m of markers) {
    assert.ok(line.includes(m), `${where} lacks marker: ${m}`);
  }
}

function oneBullet(file, start, markers) {
  const matches = lines(file).filter((l) => l.startsWith(start));
  assert.equal(matches.length, 1, `${file} has one bullet starting "${start}"`);
  includesAll(matches[0], markers, `${start} bullet`);
}

test('[R145-11] phase-lead Review round has Trigger coverage, Output Confirmed holds reaches:, pull-work fix line holds reaches', () => {
  const bullets = section(PHASE_LEAD, '## Review round').filter((l) => l.startsWith('- Trigger coverage:'));
  assert.equal(bullets.length, 1, 'Review round has one bullet starting "- Trigger coverage:"');
  includesAll(bullets[0], ['Kind', 'lane', 'edge-case', 'Restores', 'Goal', 'Regression:'], 'Trigger coverage bullet');
  const confirmed = section(PHASE_LEAD, '## Output').find((l) => l.startsWith('Confirmed: '));
  assert.ok(confirmed, 'Output block has a Confirmed: line');
  assert.ok(confirmed.includes('reaches: '), 'Output Confirmed: line lacks reaches: ');
  const fixLine = lines(PULL).find((l) => l.includes('write one `fix` Card per `Fix card:` line'));
  assert.ok(fixLine, 'pull-work has the line holding write one `fix` Card per `Fix card:` line');
  assert.ok(fixLine.includes('reaches'), 'pull-work fix Card line lacks reaches');
});

test('[R147-33] test-author has a Synthetic tool names bullet', () => {
  oneBullet(TEST_AUTHOR, '- Synthetic tool names:', ['acme-mut', 'manifest', 'Stack:']);
});

test('[R147-34] test-author has a Real helper shape bullet', () => {
  oneBullet(TEST_AUTHOR, '- Real helper shape:', ['read', 'field names', 'order']);
});
