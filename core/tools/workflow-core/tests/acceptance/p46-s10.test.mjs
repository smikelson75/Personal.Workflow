import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL = 'core/skills/pull-work/SKILL.md';
const DISPATCH_MARKERS = [
  'done-when.mjs tap --card <slug> <PNN> <SNN>',
  '--exclude "<IDs>"',
  '--engineer senior',
];

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line === heading || line.startsWith(`${heading} `));
  assert.notEqual(start, -1, `${path} lacks the "${heading}" section`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.findIndex(
    (line, i) => i > start && /^#{1,6} /.test(line) && line.match(/^#+/)[0].length <= level,
  );
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function only(where, sectionLines, matches, what) {
  const found = sectionLines.filter(matches);
  assert.equal(found.length, 1, `${where}: expected exactly one ${what}, found ${found.length}`);
  return found[0];
}

function holds(where, line, markers) {
  for (const marker of markers) {
    assert.ok(line.includes(marker), `${where} must hold: ${marker}`);
  }
}

function escalationLine(prefix) {
  return only(
    `${PULL} ## Escalation`,
    section(PULL, '## Escalation'),
    (line) => line.startsWith(prefix),
    `"${prefix}" line`,
  );
}

test('[R150-47] the escalated dispatch of a junior stop keeps the exclusion in its done-when.mjs tap --card command', () => {
  holds('the - Junior stop: line', escalationLine('- Junior stop:'), DISPATCH_MARKERS);
});

test('[R150-48] the retry dispatch keeps the exclusion in its done-when.mjs tap --card command', () => {
  holds('the - Retry: line', escalationLine('- Retry:'), DISPATCH_MARKERS);
});
