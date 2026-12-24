import assert from 'node:assert/strict';
import { test } from 'node:test';
import { files, lines, read } from '../../support/harness.mjs';

const PULL = 'core/skills/pull-work/SKILL.md';
const PLANNER = 'core/skills/work-planner/SKILL.md';
const PHASE_FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';

const RECORD = '- Lint record:';
const RECORD_COMMAND = 'focused-lint.mjs record <slug> <PNN> <SNN>';

const plain = (line) => line.replaceAll('`', '');

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line === heading || line.startsWith(`${heading} `));
  assert.notEqual(start, -1, `${path} lacks the "${heading}" section`);
  const level = heading.indexOf(' ');
  let end = all.findIndex((line, i) => i > start && /^#+ /.test(line) && line.indexOf(' ') <= level);
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function only(where, sectionLines, matches, what) {
  const found = sectionLines.filter(matches);
  assert.equal(found.length, 1, `${where}: expected exactly one ${what}, found ${found.length}`);
  return found[0];
}

function starting(where, sectionLines, start) {
  return only(where, sectionLines, (line) => line.startsWith(start), `line starting "${start}"`);
}

function holds(where, line, markers) {
  for (const marker of markers) {
    assert.ok(plain(line).includes(plain(marker)), `${where} must hold: ${marker}`);
  }
}

const lineOf = (path, heading, start) => starting(`${path} ${heading}`, section(path, heading), start);

test('[R200-12] pull-work has one Lint record bullet and each pass and stop step names it', () => {
  const bullet = lineOf(PULL, '## Dispatch', RECORD);
  holds('the - Lint record: bullet of ## Dispatch', bullet, [
    RECORD_COMMAND,
    '--stop',
    'lint:',
    'format:',
    'exception:',
    'old lint error',
    '`main`',
    'no question',
  ]);

  holds('step 7 of ## Dispatch', lineOf(PULL, '## Dispatch', '7. '), [RECORD]);
  holds('step 4 of ## Fixture Repair', lineOf(PULL, '## Fixture Repair', '4. '), [RECORD]);
  holds('the - Junior stop: line', lineOf(PULL, '## Escalation', '- Junior stop:'), [RECORD, '--stop']);
  holds('the - Senior stop line', lineOf(PULL, '## Escalation', '- Senior stop'), [RECORD, '--stop']);
  holds('the - Exit 3: line', lineOf(PULL, '## Mutation Fix Rounds', '- Exit 3:'), [RECORD, '--stop']);
});

test('[R200-13] work-planner Setup Build has one Lint record bullet and Phase Review step 3 records', () => {
  const bullet = lineOf(PLANNER, '### Setup Build', RECORD);
  holds('the - Lint record: bullet of ### Setup Build', bullet, [RECORD_COMMAND, '--stop']);
  holds('step 3 of ### Phase Review', lineOf(PLANNER, '### Phase Review', '3. '), [RECORD_COMMAND]);
});

test('[R200-14] PHASE-FORMAT Card Schema has the Lint checked and Lint stops fields', () => {
  for (const field of ['- **Lint checked**', '- **Lint stops**']) {
    const line = lineOf(PHASE_FORMAT, '## Card Schema', field);
    holds(`the ${field} line`, line, ['focused-lint.mjs record']);
  }
});

test('[R200-15] Branch Landing runs landing-lint.mjs at step 2c and retire-product never does', () => {
  const landing = section(PULL, '## Branch Landing');
  const lint = starting(`${PULL} ## Branch Landing`, landing, '2c. Lint line:');
  holds('the 2c. Lint line: line', lint, ['node .github/skills/pull-work/scripts/landing-lint.mjs', 'hold']);

  const at = landing.indexOf(lint);
  const audit = landing.findIndex((line) => line.startsWith('2b. Landing Audit:'));
  const print = landing.findIndex((line) => line.startsWith('   Then print'));
  assert.ok(audit !== -1 && audit < at, 'the 2c line must stand after the 2b. Landing Audit: line');
  assert.ok(print !== -1 && at < print, 'the 2c line must stand before the Then print line');

  for (const path of files('core/skills/retire-product')) {
    assert.ok(!read(path).includes('landing-lint'), `${path} names landing-lint`);
  }
});

test('[R149-18] Then print names the Landing Audit, Tracked Docs, step 2c, and the question in order', () => {
  const print = lineOf(PULL, '## Branch Landing', '   Then print');
  let from = 0;
  for (const marker of ['Landing Audit', 'Tracked Docs:', '2c', 'ask one question']) {
    const at = print.indexOf(marker, from);
    assert.notEqual(at, -1, `the Then print line must hold, in order: ${marker}`);
    from = at + marker.length;
  }
});
