import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PLANNER = 'core/skills/work-planner/SKILL.md';
const PHASE_FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const PLAN_FORMAT = 'core/skills/work-planner/references/PLAN-FORMAT.md';
const AUTHOR = 'core/agents/test-author.agent.md';
const LEAD = 'core/agents/phase-lead.agent.md';
const SKILL = 'core/skills/pull-work/SKILL.md';

// Markers are compared without backticks, on the line and on the marker.
const bare = (text) => text.replaceAll('`', '');

// The lines of one section, up to the next heading that matches `next`.
// A heading line inside a code fence ends nothing.
function section(path, heading, next = /^## /) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `expected a line starting \`${heading}\` in ${path}`);
  let fenced = false;
  const end = all.findIndex((line, i) => {
    if (i <= start) return false;
    if (line.trimStart().startsWith('```')) fenced = !fenced;
    return !fenced && next.test(line);
  });
  return all.slice(start, end === -1 ? all.length : end);
}

// The one line of `part` that starts with `prefix`.
function oneLine(part, prefix) {
  const hits = part.filter((line) => bare(line).startsWith(bare(prefix)));
  assert.equal(hits.length, 1, `expected exactly one line starting \`${prefix}\``);
  return hits[0];
}

function assertHolds(line, name, markers) {
  for (const marker of markers) {
    assert.ok(bare(line).includes(bare(marker)), `expected ${name} to contain \`${marker}\``);
  }
}

function assertLine(part, prefix, markers) {
  assertHolds(oneLine(part, prefix), `the \`${prefix}\` line`, markers);
}

const trimmed = (part) => part.map((line) => line.trimStart());

test('[R213-04] Slicing states the Scenario kinds and the stub setup Card', () => {
  const part = section(PLANNER, '## Slicing');
  assertLine(part, '- Scenario kinds:', [
    '(acceptance)',
    '(unit)',
    'Public functions',
    'unit/',
    'at least 1 acceptance',
    'mutation: none',
    'never proven through a command',
  ]);
  assertLine(part, '- Stub setup Card:', ['setup', 'bodies that only fail', 'before the tests are written']);
});

test('[R213-05] Phase Review and the small lane name the locked unit tests', () => {
  assertLine(section(PLANNER, '### Phase Review', /^###? /), '1. ', ['locked unit']);
  assertLine(section(PLANNER, '## Lanes'), '- `small`:', ['locked unit tests']);
});

test('[R213-06] the planner formats define the unit kind and the locked unit suite', () => {
  const schema = section(PHASE_FORMAT, '## Card Schema');
  const scenarios = schema.filter((line) => line.startsWith('- **Scenarios**') || line.startsWith('- **Scenarios:**'));
  assert.equal(scenarios.length, 1, 'expected exactly one Scenarios line in `## Card Schema`');
  assertHolds(scenarios[0], 'the Scenarios line', ['R3-02 (unit): Given']);

  assertLine(schema, '- **Acceptance tests**', ['locked unit suite', 'unit/']);
  assertLine(trimmed(section(PHASE_FORMAT, '## Phase Header')), '- suite:', ['unit/']);
  assertLine(lines(PLAN_FORMAT), '- `Oracle` line', ['locked unit suites']);
});

test('[R213-07] test-author states how to write a locked unit suite', () => {
  const author = lines(AUTHOR);
  assertLine(author, '- Locked unit suite:', [
    'await import(',
    '.catch(',
    'own title',
    'starts no process',
    'reads or writes no file',
    'Public functions',
  ]);

  const imports = author.filter((line) => line.includes('Never import internal modules'));
  assert.equal(imports.length, 1, 'expected exactly one line holding `Never import internal modules`');
  assertHolds(imports[0], 'the `Never import internal modules` line', ['locked unit suite']);
});

test('[R213-08] regression cases follow the same choice of kind', () => {
  // Several bullets of the section mention `Regression:`; one of them states the choice.
  const bullets = section(LEAD, '## Review round').filter(
    (line) => line.startsWith('- ') && line.includes('Regression:'),
  );
  const stated = bullets.some((line) =>
    ['unit/', 'listed public function'].every((marker) => bare(line).includes(marker)),
  );
  assert.ok(
    stated,
    'expected a `Regression:` bullet of `## Review round` to name `unit/` and `listed public function`',
  );

  assertLine(trimmed(lines(SKILL)), '- Regression cases:', ['unit/', 'Public functions']);
});
