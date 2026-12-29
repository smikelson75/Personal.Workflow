import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const SKILL = 'core/skills/pull-work/SKILL.md';
const PHASE_FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const PLAN_FORMAT = 'core/skills/work-planner/references/PLAN-FORMAT.md';
const LEAD = 'core/agents/phase-lead.agent.md';
const AUTHOR = 'core/agents/test-author.agent.md';
const REVIEWER = 'core/agents/test-reviewer.agent.md';

// Markers are compared without backticks, on the line and on the marker.
const bare = (text) => text.replaceAll('`', '');

// The lines of one `##` section; a `## ` line inside a code fence ends nothing.
function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `expected a line starting \`${heading}\` in ${path}`);
  let fenced = false;
  const end = all.findIndex((line, i) => {
    if (i <= start) return false;
    if (line.trimStart().startsWith('```')) fenced = !fenced;
    return !fenced && line.startsWith('## ');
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

test('[R99-36] the Escalation section states how a changed call becomes a Card', () => {
  const part = section(SKILL, '## Escalation');
  assertLine(part, '- Changed call:', [
    '## SNN - Changed calls for <SMM>',
    'Scope: call',
    '- **Changed calls:**',
    'Public functions',
    'Files add:',
    'focused-lint.mjs settings',
    'Next: fixture repair SNN',
  ]);
  assertLine(part, '- Fixture repair:', ['- Changed call:']);
});

test('[R145-14] phase-lead returns a changed call for a listed public function', () => {
  assertLine(section(LEAD, '## Senior stop'), '- `fixture repair`', [
    'listed public function',
    'Changed call:',
    'Files add:',
  ]);
  assertLine(trimmed(section(LEAD, '## Review round')), '- `adr-candidate`', ['no public interface']);

  const output = section(LEAD, '## Output');
  const open = output.findIndex((line) => line.startsWith('```'));
  const close = output.findIndex((line, i) => i > open && line.startsWith('```'));
  assert.ok(open !== -1 && close !== -1, 'expected a fenced block under `## Output`');
  const expected =
    'Changed call: <M<n>|SNN> - <path>: <old shape> -> <new shape> - cases: <ID>[, <ID>...] - tests: <test path>[, <test path>...]';
  assert.ok(output.slice(open + 1, close).includes(expected), `expected the Output block to hold \`${expected}\``);
});

test('[R147-116] Fixture Repair and the commit table cover Scope: call', () => {
  const repair = section(SKILL, '## Fixture Repair');
  const first = repair.slice(1).find((line) => line.trim() !== '');
  assertHolds(first ?? '', 'the first paragraph of `## Fixture Repair`', ['Scope: call']);

  const subject = 'test(<slug>): change calls for <SMM>';
  assertLine(repair, '4. ', [subject]);
  const rows = section(SKILL, '## Commits').filter((line) => line.startsWith('|'));
  assert.ok(
    rows.some((line) => line.includes(subject)),
    `expected the commit table to hold \`${subject}\``,
  );

  assertLine(lines(SKILL), 'When a `Scope: fixture`', ['Scope: call']);
});

test('[R147-117] both test agents state the rules of a changed call', () => {
  const author = lines(AUTHOR);
  assertLine(author, '- `test-fix` cards with `Scope: call`', [
    'Changed calls',
    'assertion',
    'import',
    'same input values',
    'added argument',
  ]);
  assertLine(author, '- Call on its own line:', ['assert', 'locked unit test']);
  assertLine(lines(REVIEWER), '- Call cards:', ['Changed calls', 'belongs to a call', 'input values']);
});

test('[R147-118] the Review section writes and locks a changed calls Card', () => {
  const part = trimmed(section(SKILL, '## Review ('));
  assertLine(part, '- Changed calls:', [
    '## SNN - Changed calls for <SMM>',
    'Public functions',
    'Files',
    'Next: fixture repair SNN',
  ]);
  assertLine(part, '- Lock first:', ['Scope: call']);
  assertLine(part, '- Exit 0: write one', ['Changed calls']);
});

test('[R150-52] the planner formats define the call scope and the Changed calls field', () => {
  const schema = section(PHASE_FORMAT, '## Card Schema');
  const scope = schema.filter((line) => line.startsWith('- **Scope:**') || line.startsWith('- **Scope**'));
  assert.equal(scope.length, 1, 'expected exactly one Scope line in `## Card Schema`');
  assert.ok(scope[0].includes('`call`'), 'expected the Scope line to define `call`');

  assertLine(schema, '- **Changed calls:**', ['<path>: <old shape> -> <new shape>']);

  const own = section(PHASE_FORMAT, '## Fixture Repair Check').filter((line) => line.includes('done-when.mjs own'));
  assert.equal(own.length, 1, 'expected exactly one `done-when.mjs own` line in `## Fixture Repair Check`');
  assert.ok(own[0].includes('`call`'), 'expected the `done-when.mjs own` line to name `call`');
  assert.ok(own[0].includes('reported'), 'expected the `done-when.mjs own` line to contain `reported`');

  assertLine(lines(PLAN_FORMAT), '- `fixture repair S06`', ['Scope: call']);
});
