import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL = 'core/skills/pull-work/SKILL.md';
const PHASE_FORMAT = 'core/skills/work-planner/references/PHASE-FORMAT.md';
const TEST_REVIEWER = 'core/agents/test-reviewer.agent.md';
const TEST_AUTHOR = 'core/agents/test-author.agent.md';

const RETRY_COMMAND = 'oracle-edit.mjs retry <slug> <SNN>';

const plain = (line) => line.replaceAll('`', '');

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line === heading || line.startsWith(`${heading} `));
  assert.notEqual(start, -1, `${path} lacks the "${heading}" section`);
  let end = all.findIndex((line, i) => i > start && line.startsWith('## '));
  if (end === -1) end = all.length;
  return all.slice(start + 1, end);
}

function starting(where, sectionLines, start) {
  const found = sectionLines.filter((line) => line.startsWith(start));
  assert.equal(found.length, 1, `${where}: expected exactly one line starting "${start}", found ${found.length}`);
  return found[0];
}

function holds(where, text, markers) {
  for (const marker of markers) {
    assert.ok(plain(text).includes(plain(marker)), `${where} must hold: ${marker}`);
  }
}

function reportPart(path) {
  const all = lines(path);
  const start = all.indexOf('Report:');
  assert.notEqual(start, -1, `${path} lacks the "Report:" line`);
  return all.slice(start + 1).join('\n');
}

const repair = () => section(PULL, '## Fixture Repair');
const repairLine = (start) => starting(`${PULL} ## Fixture Repair`, repair(), start);

test('[R147-112] Fixture Repair has one Repair retry line, and the Tag retry line runs oracle-edit retry', () => {
  holds('the - Repair retry: line', repairLine('- Repair retry:'), [
    RETRY_COMMAND,
    'Retry: restore',
    'Tests locked',
    'test-author',
    'once more',
    "Repair retry: SNN - <miss, or the reviewer's reason>",
    '- **Repair retry:**',
    'docs(<slug>): retry SNN',
    'no phase-lead',
    'asks the Developer nothing',
  ]);
  holds('the - Tag retry: line', repairLine('- Tag retry:'), [RETRY_COMMAND, 'Retry: keep']);
});

test('[R147-113] Fixture Repair has one No retry line, step 4 names Repair retry and Reject, and no line says On any miss or', () => {
  holds('the - No retry: line', repairLine('- No retry:'), [
    'Retry: none',
    'Cannot pass:',
    'spec silent',
    '/behavior-spec <slug>',
  ]);
  holds('Fixture Repair step 4', repairLine('4.'), ['- Repair retry:', '- Reject:']);
  const old = repair().filter((line) => plain(line).includes('On any miss or'));
  assert.deepEqual(old, [], 'no line of ## Fixture Repair may hold "On any miss or"');
});

test('[R147-114] test-reviewer reports a Retry line and test-author reports a Cannot pass line', () => {
  holds(`the report part of ${TEST_REVIEWER}`, reportPart(TEST_REVIEWER), [
    'Retry: allowed',
    'Retry: none - <changed expectation|other result needed|spec silent>',
  ]);
  holds(`the report part of ${TEST_AUTHOR}`, reportPart(TEST_AUTHOR), [
    'Cannot pass: <other result needed|spec silent> - <why>',
  ]);
});

test('[R147-115] PHASE-FORMAT has the Repair retry field and the retry command, and the Brief names Repair retry', () => {
  const schema = section(PHASE_FORMAT, '## Card Schema');
  const field = starting(`${PHASE_FORMAT} ## Card Schema`, schema, '- **Repair retry:**');
  holds('the - **Repair retry:** field', field, ['/pull-work']);

  const check = section(PHASE_FORMAT, '## Fixture Repair Check').join('\n');
  holds(`${PHASE_FORMAT} ## Fixture Repair Check`, check, [RETRY_COMMAND]);
  assert.ok(
    !plain(check).includes('Any miss fails the repair.'),
    '## Fixture Repair Check must no longer hold "Any miss fails the repair."',
  );

  holds(`${PULL} ## Brief`, section(PULL, '## Brief').join('\n'), ['Repair retry:']);
});
