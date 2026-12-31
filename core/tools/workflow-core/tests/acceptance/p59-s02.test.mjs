// P59 S02: the planner leaves out a waiting file whose cases are all approved to stay.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PLANNER = 'core/skills/work-planner/SKILL.md';
const APPROVED = '- Approved to stay:';

// Markers are compared without backticks, on the line and on the marker.
const bare = (text) => text.replaceAll('`', '');

// The lines of the section `heading`, up to the next `## ` heading.
function section(heading) {
  const all = lines(PLANNER);
  const start = all.findIndex((line) => line.trimEnd() === heading);
  assert.notEqual(start, -1, `expected the heading \`${heading}\` in ${PLANNER}`);
  const end = all.findIndex((line, i) => i > start && line.startsWith('## '));
  return all.slice(start, end === -1 ? all.length : end);
}

function assertLine(part, prefix, markers) {
  const hits = part.filter((line) => line.startsWith(prefix));
  assert.equal(hits.length, 1, `expected exactly one line starting \`${prefix}\``);
  for (const marker of markers) {
    assert.ok(bare(hits[0]).includes(marker), `expected the \`${prefix}\` line to contain \`${marker}\``);
  }
}

test('[R217-37] work-planner plans no Card for a file whose cases are all approved to stay', () => {
  const part = section('## Slow Tests');
  const markers = ['waiting', 'completed', 'Moves', 'stays', 'no ID', 'slow-tests.mjs fill', 'moved'];
  assertLine(part, APPROVED, markers);
  assertLine(part, '- Ask:', [APPROVED]);
  assertLine(part, '- Card:', [APPROVED]);
});
