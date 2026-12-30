// P56 S05: the skills, formats, and agents carry a move Card from plan to `moved`.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PLANNER = 'core/skills/work-planner/SKILL.md';
const PULL = 'core/skills/pull-work/SKILL.md';
const PHASE_FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const PLAN_FORMAT = 'core/skills/work-planner/references/PLAN-FORMAT.md';
const AUTHOR = 'core/agents/test-author.agent.md';
const REVIEWER = 'core/agents/test-reviewer.agent.md';

// Markers are compared without backticks, on the line and on the marker.
const bare = (text) => text.replaceAll('`', '');

// The lines from the heading that starts with `heading` to the next heading of the
// same or a higher level; a `#` line inside a code fence ends nothing.
function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `expected a line starting \`${heading}\` in ${path}`);
  const level = heading.indexOf(' ');
  let fenced = false;
  const end = all.findIndex((line, i) => {
    if (i <= start) return false;
    if (line.trimStart().startsWith('```')) fenced = !fenced;
    const hashes = /^(#+) /.exec(line);
    return !fenced && hashes !== null && hashes[1].length <= level;
  });
  return all.slice(start, end === -1 ? all.length : end);
}

// The one line of `part` that starts with `prefix`.
function oneLine(part, prefix) {
  const hits = part.filter((line) => bare(line).startsWith(bare(prefix)));
  assert.equal(hits.length, 1, `expected exactly one line starting \`${prefix}\``);
  return hits[0];
}

function assertHolds(text, name, markers) {
  for (const marker of markers) {
    assert.ok(bare(text).includes(bare(marker)), `expected ${name} to contain \`${marker}\``);
  }
}

function assertLine(part, prefix, markers) {
  assertHolds(oneLine(part, prefix), `the \`${prefix}\` line`, markers);
}

// A numbered step: its own line and the indented lines below it.
function step(part, prefix) {
  const start = part.findIndex((line) => line.startsWith(prefix));
  assert.notEqual(start, -1, `expected a step starting \`${prefix}\``);
  const end = part.findIndex((line, i) => i > start && !/^\s/.test(line));
  return part.slice(start, end === -1 ? part.length : end).join('\n');
}

test('[R220-13] work-planner plans and presents a move Card', () => {
  const part = section(PLANNER, '## Slow Tests');
  assert.equal(part[0].trimEnd(), '## Slow Tests');
  assertLine(part, '- Ask:', ['slow-tests.mjs list --product <slug> --state waiting --for']);
  assertLine(part, '- Limit:', ['Move limit']);
  assertLine(part, '- Never:', ['Relief', 'small', 'sibling']);
  oneLine(part, '- Card:');
  assertLine(part, '- Compare:', ['test-reviewer']);
  assertLine(part, '- Approved:', ['slow-tests.mjs stays <slug> <PNN> <SNN>']);

  const review = section(PLANNER, '### Phase Review');
  assertHolds(step(review, '0b. '), 'step `0b.` of Phase Review', ['## Slow Tests']);
  assertHolds(step(review, '1. '), 'step 1 of Phase Review', ['## Slow Tests']);
});

test('[R220-14] pull-work removes the old cases and records the state', () => {
  const subject = 'test(<slug>): move cases for SNN';
  assertLine(section(PULL, '## Fixture Repair'), '- Move Card:', [
    'Scope: move',
    'Depends on',
    'done-when.mjs own',
    'slow-tests.mjs moved <slug> <PNN> <SNN>',
    subject,
    'blocked',
  ]);
  assertLine(section(PULL, '## Commits'), '| Fixture Repair passed |', [subject]);
});

test('[R220-15] the planner formats define the move scope, its fields, and its Next lines', () => {
  const schema = section(PHASE_FORMAT, '## Card Schema');
  const scope = schema.filter((line) => line.startsWith('- **Scope:**') || line.startsWith('- **Scope**'));
  assert.equal(scope.length, 1, 'expected exactly one Scope line in `## Card Schema`');
  assert.ok(scope[0].includes('`move`'), 'expected the Scope line to define `move`');

  const format = lines(PHASE_FORMAT);
  assertLine(format, '- **Moves:**', [
    '<old path> -> <unit suite>[, <unit suite>...]: moves <ID>[, <ID>...]; stays <none|ID[, ID...]>',
    '<old path>: stays <ID>[, <ID>...] - <reason>',
  ]);
  oneLine(format, '- **Move limit:**');

  const check = section(PHASE_FORMAT, '## Fixture Repair Check').join('\n');
  assertHolds(check, '`## Fixture Repair Check`', ['Scope: move']);

  const plan = lines(PLAN_FORMAT);
  assertLine(plan, '- `PNN S03, S04`', ['Scope: move']);
  assertLine(plan, '- `fixture repair S06`', ['Scope: move']);
});

test('[R220-16] both test agents state the rules of a move', () => {
  const kept = ['Scenario ID', 'input values', 'expected result'];
  assertLine(lines(AUTHOR), '- `test-fix` cards with `Scope: move`', kept);
  assertLine(lines(REVIEWER), '- Move cards:', [...kept, 'replace checks 1-4']);
});

test('[R220-27] the tag retry rule names the move Card scope', () => {
  assertLine(section(PULL, '## Fixture Repair'), '- Tag retry:', ['Scope: move']);
});

test('[R220-28] a waiting move Card does not block the Phase Review rule', () => {
  const markers = ['other `planned` cards remain', 'Next: phase review PNN'];
  const hits = section(PULL, '## Dispatch').filter((line) =>
    markers.every((marker) => bare(line).includes(bare(marker))),
  );
  assert.equal(hits.length, 1, 'expected exactly one line that sets `Next: phase review PNN`');
  assertHolds(hits[0], 'the `Next: phase review PNN` line', ['move Card', 'Depends on']);
});
