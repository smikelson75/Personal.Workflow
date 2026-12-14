import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lines } from '../../support/harness.mjs';

const SKILL = '.github/skills/work-planner/SKILL.md';
const FORMAT = '.github/skills/work-planner/references/PHASE-FORMAT.md';

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line.startsWith(heading));
  assert.notEqual(start, -1, `${heading} missing`);
  const level = heading.match(/^#+/)[0].length;
  let end = all.findIndex((line, i) => i > start && /^#{1,6} /.test(line) && line.match(/^#+/)[0].length <= level);
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function only(sectionLines, prefix) {
  const found = sectionLines.filter((line) => line.startsWith(prefix));
  assert.equal(found.length, 1, `expected exactly one line starting ${prefix}, found ${found.length}`);
  return found[0];
}

const RULE =
  'A production file is mixed when it holds logic that a unit suite imports and also does any of: read the command line or environment, read or write files or the network, start processes, write to standard output or error, or set the process exit status.';

test('[R164-01] work-planner Slicing has a Mixed files line carrying the pinned rule sentence', () => {
  const slicing = section(SKILL, '## Slicing');
  const line = only(slicing, '- Mixed files:');
  assert.ok(line.includes(RULE), 'Mixed files line lacks the pinned rule sentence');
});

test('[R164-02] work-planner Plan step 4a prints the mixed-file warning and adds the split Card', () => {
  const plan = section(SKILL, '### Plan');
  const line = only(plan, '4a. Mixed-file check:');
  assert.ok(
    line.includes('warning: mixed file <path> - unit-tested logic and CLI or I/O in one file; S<NN> splits it first'),
    '4a lacks the warning line',
  );
  assert.ok(line.includes('## SNN - Split <path> into logic and shell'), '4a lacks the split Card title');
  assert.ok(line.includes('<base>-core.mjs'), '4a lacks the logic file name');
  assert.ok(line.includes('ahead of every Card that edits'), '4a lacks the ordering rule');
});

test('[R164-03] Mixed files and 4a lines apply only when mutation is active, and 4a names no detector script', () => {
  const mixed = only(section(SKILL, '## Slicing'), '- Mixed files:');
  const step = only(section(SKILL, '### Plan'), '4a. Mixed-file check:');
  assert.ok(mixed.includes('mutation: <A> (<stack>)'), 'Mixed files line lacks the mutation condition');
  assert.ok(step.includes('mutation: <A> (<stack>)'), '4a lacks the mutation condition');
  assert.ok(step.includes('no detector script'), '4a lacks no detector script');
});

test('[R152-07] work-planner Setup Build Dispatch passes the Done when through done-when.mjs tap', () => {
  const setup = section(SKILL, '### Setup Build');
  const line = only(setup, '- Dispatch:');
  assert.ok(
    line.includes('node .github/skills/pull-work/scripts/done-when.mjs tap'),
    'Dispatch lacks the done-when.mjs tap command',
  );
});

test('[R150-08] PHASE-FORMAT documents the scoped and TAP Done when rules and the no-mutation-tool Do not', () => {
  const materializing = section(FORMAT, '## Materializing Done When').join('\n');
  for (const marker of ['done-when.mjs tap', 'done-when.mjs mutation', 'done-when.mjs review']) {
    assert.ok(materializing.includes(marker), `Materializing Done When lacks ${marker}`);
  }
  const fixCard = section(FORMAT, '## Mutation Fix Card').join('\n');
  assert.ok(
    fixCard.includes('run the mutation gate or any mutation tool; /pull-work reruns it'),
    'Mutation Fix Card lacks the no-mutation-tool Do not',
  );
});

test('[R152-11] work-planner Setup Build and PHASE-FORMAT read the Done when from the Card through done-when.mjs tap --card', () => {
  const dispatch = only(section(SKILL, '### Setup Build'), '- Dispatch:');
  const materializing = section(FORMAT, '## Materializing Done When').join('\n');
  for (const [name, text] of [['Setup Build Dispatch', dispatch], ['Materializing Done When', materializing]]) {
    assert.ok(text.includes('done-when.mjs tap --card <slug> <PNN> <SNN>'), `${name} lacks the tap --card template`);
    assert.ok(!text.includes("done-when.mjs tap '<command>'"), `${name} keeps the single-quoted tap template`);
    assert.ok(!text.includes('done-when.mjs tap "<command>"'), `${name} keeps the double-quoted tap template`);
  }
});
