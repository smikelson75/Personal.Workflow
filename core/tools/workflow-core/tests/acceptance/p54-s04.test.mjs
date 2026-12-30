import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PLANNER = 'core/skills/work-planner/SKILL.md';
const PHASE_FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const SKILL = 'core/skills/pull-work/SKILL.md';
const LEAD = 'core/agents/phase-lead.agent.md';

// Markers are compared without backticks, on the line and on the marker.
const bare = (text) => text.replaceAll('`', '');

// The lines of one section, up to the next heading that matches `next`.
// A heading line inside a code fence ends nothing.
function section(path, heading, next = /^## /) {
  const all = lines(path);
  const start = all.findIndex((line) => line === heading || line.startsWith(`${heading} `));
  assert.notEqual(start, -1, `expected the heading \`${heading}\` in ${path}`);
  let fenced = false;
  const end = all.findIndex((line, i) => {
    if (i <= start) return false;
    if (line.trimStart().startsWith('```')) fenced = !fenced;
    return !fenced && next.test(line);
  });
  return all.slice(start, end === -1 ? all.length : end);
}

// The one line of `part` that starts with `prefix`.
function oneLine(part, prefix, where) {
  const hits = part.filter((line) => bare(line).startsWith(bare(prefix)));
  assert.equal(hits.length, 1, `expected exactly one line starting \`${prefix}\` in ${where}`);
  return hits[0];
}

function assertHolds(line, name, markers) {
  for (const marker of markers) {
    assert.ok(bare(line).includes(bare(marker)), `expected ${name} to contain \`${marker}\``);
  }
}

function assertLine(part, prefix, where, markers) {
  const line = oneLine(part, prefix, where);
  assertHolds(line, `the \`${prefix}\` line of ${where}`, markers);
}

// The header holds one `Modules:` line with exactly its three sub-bullets, in order.
function assertModulesHeader(heading) {
  const part = section(PHASE_FORMAT, heading);
  const where = `\`${heading}\` of ${PHASE_FORMAT}`;
  const starts = part.flatMap((line, i) => (bare(line).trimStart().startsWith('- **Modules:**') ? [i] : []));
  assert.equal(starts.length, 1, `expected exactly one \`- **Modules:**\` line in ${where}`);

  const indent = (line) => line.length - line.trimStart().length;
  const rest = part.slice(starts[0] + 1);
  const end = rest.findIndex((line) => indent(line) <= indent(part[starts[0]]));
  const nested = end === -1 ? rest : rest.slice(0, end);
  const subs = nested.filter((line) => indent(line) === indent(nested[0]));

  const labels = ['- Made private:', '- Split:', '- Wide, not split:'];
  assert.equal(subs.length, labels.length, `expected three sub-bullets under \`- **Modules:**\` in ${where}`);
  labels.forEach((label, i) => {
    assert.ok(
      bare(subs[i]).trimStart().startsWith(label),
      `expected sub-bullet ${i + 1} under \`- **Modules:**\` in ${where} to start with \`${label}\``,
    );
  });
}

test('[R215-10] Modules states when a Card makes private, splits, or lists a module', () => {
  const part = section(PLANNER, '## Modules');
  const where = '`## Modules`';
  assertLine(part, '- Make private:', where, [
    'Public only for tests',
    'Public but unused',
    'Decisions',
    'rewritten',
    'removed',
    'test-fix',
  ]);
  assertLine(part, '- Split:', where, [
    'Kind: setup',
    'changes no behavior',
    'depends on',
    'import paths',
    'limit of 2',
  ]);
  assertLine(part, '- No split:', where, ['Wide, not split:']);
  assertLine(part, '- Header:', where, []);
  assertLine(part, '- Fix Cards:', where, []);
});

test('[R215-11] the Plan and Phase Review steps and the small lane use Modules', () => {
  const plan = section(PLANNER, '### Plan', /^###? /);
  assertLine(plan, '4c.', '`### Plan`', ['## Modules']);

  const review = section(PLANNER, '### Phase Review', /^###? /);
  assertLine(review, '0b.', '`### Phase Review`', ['## Modules']);
  const cardCheck = oneLine(review, '0a.', '`### Phase Review`');
  const modules = oneLine(review, '0b.', '`### Phase Review`');
  assert.ok(
    review.indexOf(modules) < review.indexOf(cardCheck),
    'expected step `0b.` to stand before step `0a.` in `### Phase Review`',
  );

  assertLine(section(PLANNER, '## Lanes'), '- `small`:', '`## Lanes`', ['split Card']);
});

test('[R215-12] the phase header and the skeleton hold the Modules line with its sub-bullets', () => {
  assertModulesHeader('## Phase Header');
  assertModulesHeader('## Skeleton');
});

test('[R215-13] pull-work and phase-lead keep fix Cards from narrowing or splitting a module', () => {
  const shared = ['private', 'split Card', 'never'];
  const trimmed = (path) => lines(path).map((line) => line.trimStart());
  assertLine(trimmed(SKILL), '- Modules:', SKILL, [...shared, 'Late Fix', 'mutation fix', 'Modules:']);
  assertLine(trimmed(LEAD), '- Modules:', LEAD, shared);
});

test('[R216-08] Slicing cuts Cards by module behind one Walking Skeleton', () => {
  for (const old of ['One slice is one observable behavior', 'thin vertical slices']) {
    const found = lines(PLANNER).some((line) => bare(line).includes(old));
    assert.ok(!found, `expected no line of ${PLANNER} to hold \`${old}\``);
  }

  const part = section(PLANNER, '## Slicing');
  const where = '`## Slicing`';
  assertLine(part, '- Cut by module:', where, ['from the command to the result', 'one build Card', 'shell']);
  assertLine(part, '- Walking skeleton:', where, [
    '## SNN - Walking skeleton: <command or entry point>',
    'two or more changed modules',
    'at least 1 acceptance',
    'Tier: senior',
  ]);
  assertLine(part, '- No walking skeleton:', where, []);
  assertLine(part, '- After the skeleton:', where, []);
  assertLine(part, '- Scenario owner:', where, []);
});

test('[R216-09] Slicing states the Phases with no skeleton, the module Cards, and the Scenario owner', () => {
  const part = section(PLANNER, '## Slicing');
  const where = '`## Slicing`';
  assertLine(part, '- No walking skeleton:', where, ['text-only', 'verify', 'fix Cards', 'small', 'one Card']);
  assertLine(part, '- After the skeleton:', where, ['depends on it', 'no Files path in common', 'parallel']);
  assertLine(part, '- Scenario owner:', where, ['last Card', 'depends on every']);
  assertLine(part, '- Pair coverage:', where, ['- Scenario owner:']);
});

test('[R216-10] the phase rules name the Walking Skeleton and Dispatch stays parallel', () => {
  const rules = section(PHASE_FORMAT, '## Rules');
  assert.ok(
    rules.some((line) => bare(line).includes('Walking skeleton:')),
    `expected \`## Rules\` of ${PHASE_FORMAT} to contain \`Walking skeleton:\``,
  );

  const dispatch = section(SKILL, '## Dispatch');
  assert.ok(
    dispatch.some((line) => /Files (don't|do not) overlap run in parallel/.test(bare(line))),
    'expected `## Dispatch` of pull-work to still say that Cards whose `Files` do not overlap run in parallel',
  );
});
