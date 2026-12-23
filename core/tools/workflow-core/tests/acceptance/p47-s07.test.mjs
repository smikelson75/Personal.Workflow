import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PLANNER = 'core/skills/work-planner/SKILL.md';
const FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const INTERACTION = 'core/user-interaction.md';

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

function startingWith(where, sectionLines, prefix) {
  return only(where, sectionLines, (line) => line.startsWith(prefix), `line starting "${prefix}"`);
}

function holds(where, line, markers) {
  for (const marker of markers) {
    assert.ok(line.includes(marker), `${where} must hold: ${marker}`);
  }
}

test('[R195-18] work-planner has the Old Lint Errors section and names it in Phase Review and Plan step 5', () => {
  const where = `${PLANNER} ## Old Lint Errors`;
  const old = section(PLANNER, '## Old Lint Errors');
  const bullet = (label) => startingWith(where, old, label);
  holds('the - Run: bullet', bullet('- Run:'), ['card-review.mjs old <slug> <PNN>', '--setup']);
  bullet('- Place:');
  holds('the - Cleanup Card: bullet', bullet('- Cleanup Card:'), [
    'Restores: cleanup - old lint errors in <path>',
    'Suites',
    'Depends on',
  ]);
  bullet('- Exception:');
  bullet('- Locked tests:');
  bullet('- Header:');

  const review = section(PLANNER, '### Phase Review');
  const sweeps = review.findIndex((line) => line.startsWith('0. Planning sweeps:'));
  const cardCheck = review.findIndex((line) => line.startsWith('0a. Card Check:'));
  assert.notEqual(sweeps, -1, '### Phase Review keeps the "0. Planning sweeps:" line');
  assert.notEqual(cardCheck, -1, '### Phase Review keeps the "0a. Card Check:" line');
  assert.ok(
    review.slice(sweeps + 1, cardCheck).some((line) => line.includes('## Old Lint Errors')),
    'a line naming ## Old Lint Errors must stand after "0. Planning sweeps:" and before "0a. Card Check:"',
  );

  const step5 = startingWith(`${PLANNER} ### Plan`, section(PLANNER, '### Plan'), '5. ');
  holds('step 5 of ### Plan', step5, ['## Old Lint Errors', '## Card Check']);
  assert.ok(
    step5.indexOf('## Old Lint Errors') < step5.indexOf('## Card Check'),
    'step 5 of ### Plan must name ## Old Lint Errors before ## Card Check',
  );
});

test('[R195-19] PHASE-FORMAT has the old lint header line, the Card fields, and the cleanup Card pre-dispatch rule', () => {
  const header = startingWith(
    `${FORMAT} ## Phase Header`,
    section(FORMAT, '## Phase Header'),
    '- **Old lint errors:**',
  );
  holds('the - **Old lint errors:** line', header, ['in Cards:', 'cleanup Cards:']);

  const schemaWhere = `${FORMAT} ## Card Schema`;
  const schema = section(FORMAT, '## Card Schema');
  startingWith(schemaWhere, schema, '- **Old lint fixes**');
  startingWith(schemaWhere, schema, '- **Suites**');
  holds('the - **Restores:** line', startingWith(schemaWhere, schema, '- **Restores:**'), [
    'cleanup - old lint errors in <path>',
  ]);

  const dispatchWhere = `${FORMAT} ## Pre-Dispatch Check`;
  const dispatch = section(FORMAT, '## Pre-Dispatch Check');
  holds('the passes bullet', startingWith(dispatchWhere, dispatch, '- `passes`:'), ['cleanup Card']);
  holds('the fails bullet', startingWith(dispatchWhere, dispatch, '- `fails`:'), ['cleanup Card']);
});

test('[R196-09] Phase Review step 1b checks new acceptance tests between steps 1a and 2', () => {
  const where = `${PLANNER} ### Phase Review`;
  const review = section(PLANNER, '### Phase Review');
  const step = startingWith(where, review, '1b.');
  holds('the 1b. line', step, [
    'focused-lint.mjs tests fix <slug> <PNN> <SNN>',
    'earlier run',
    'once',
    'named item',
    'planned',
  ]);
  const before = review.indexOf(startingWith(where, review, '1a.'));
  const at = review.indexOf(step);
  const after = review.indexOf(startingWith(where, review, '2.'));
  assert.ok(before < at && at < after, 'the 1b. line must stand after 1a. and before 2.');
});

test('[R196-10] Checkpoint has the Lint misses bullet and Fixture Repair Check runs tests check', () => {
  const misses = startingWith(
    `${INTERACTION} ## Checkpoint`,
    section(INTERACTION, '## Checkpoint'),
    '- **Lint misses:**',
  );
  holds('the - **Lint misses:** bullet', misses, ['approve all', 'planned']);

  only(
    `${FORMAT} ## Fixture Repair Check`,
    section(FORMAT, '## Fixture Repair Check'),
    (line) => line.includes('focused-lint.mjs tests check <slug> <PNN> <SNN>'),
    'line holding "focused-lint.mjs tests check <slug> <PNN> <SNN>"',
  );
});
