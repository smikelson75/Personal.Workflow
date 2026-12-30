import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PLANNER = 'core/skills/work-planner/SKILL.md';
const HEADING = '## Modules';

// Markers are compared without backticks, on the line and on the marker.
const bare = (text) => text.replaceAll('`', '');

test('[R215-14] the Header line of Modules covers every Phase, also one that edits no existing module', () => {
  const all = lines(PLANNER);
  const start = all.indexOf(HEADING);
  assert.notEqual(start, -1, `expected the heading \`${HEADING}\` in ${PLANNER}`);
  const end = all.findIndex((line, i) => i > start && line.startsWith('## '));
  const part = all.slice(start, end === -1 ? all.length : end);

  const hits = part.filter((line) => bare(line).startsWith('- Header:'));
  assert.equal(hits.length, 1, `expected exactly one line starting \`- Header:\` in \`${HEADING}\``);

  for (const marker of ['every Phase', 'no planned Card edits an existing module', 'none']) {
    assert.ok(
      bare(hits[0]).includes(marker),
      `expected the \`- Header:\` line of \`${HEADING}\` to contain \`${marker}\``,
    );
  }
});
