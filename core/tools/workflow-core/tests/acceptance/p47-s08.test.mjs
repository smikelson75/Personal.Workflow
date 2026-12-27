import assert from 'node:assert/strict';
import { test } from 'node:test';
import { lines } from '../../support/harness.mjs';

const PULL = 'core/skills/pull-work/SKILL.md';
const JUNIOR = 'core/agents/junior-engineer.agent.md';
const SENIOR = 'core/agents/senior-engineer.agent.md';
const PHASE_LEAD = 'core/agents/phase-lead.agent.md';
const TEST_AUTHOR = 'core/agents/test-author.agent.md';

const MISSED = '- **Missed old lint error:**';
const LINT_FIXES = '- **Lint fixes:**';

const plain = (line) => line.replaceAll('`', '');

function section(path, heading) {
  const all = lines(path);
  const start = all.findIndex((line) => line === heading || line.startsWith(`${heading} `));
  assert.notEqual(start, -1, `${path} lacks the "${heading}" section`);
  let end = all.findIndex((line, i) => i > start && line.startsWith('## '));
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

const repair = () => section(PULL, '## Fixture Repair');
const tagRetry = () => starting(`${PULL} ## Fixture Repair`, repair(), '- Tag retry:');

test('[R195-20] pull-work Dispatch has the Old lint errors and Cleanup Card bullets', () => {
  const dispatch = section(PULL, '## Dispatch');
  const old = starting(`${PULL} ## Dispatch`, dispatch, '- Old lint errors:');
  holds('the - Old lint errors: bullet', old, [
    'focused-lint.mjs old pull-work <slug>',
    'Old lint fixes',
    'Files add:',
    'Review',
    'no cleanup Card',
    'no question',
  ]);
  const cleanup = starting(`${PULL} ## Dispatch`, dispatch, '- Cleanup Card:');
  holds('the - Cleanup Card: bullet', cleanup, ['Restores: cleanup', 'Suites', 'locked test']);
});

test('[R195-21] the Retry line names - Old lint errors:, and the Review Exit 0 line does not', () => {
  const retry = starting(`${PULL} ## Escalation`, section(PULL, '## Escalation'), '- Retry:');
  holds('the - Retry: line', retry, ['- Old lint errors:']);

  const exit0 = only(
    `${PULL} ## Review`,
    section(PULL, '## Review'),
    (line) => line.trimStart().startsWith('- Exit 0: write one'),
    '"Exit 0: write one" line',
  );
  assert.ok(
    !plain(exit0).includes('- Old lint errors:'),
    'the Exit 0: write one line must not name - Old lint errors:, because a Review fix Card gets no old-error search',
  );
});

test('[R99-35] engineers have the Missed old lint error line and phase-lead retry names it', () => {
  const found = {};
  for (const path of [JUNIOR, SENIOR]) {
    const all = lines(path);
    found[path] = starting(path, all, MISSED);
    holds(`${path} Missed old lint error line`, found[path], ['Old lint fixes', 'stop', 'Files']);
    const fixes = starting(path, all, LINT_FIXES);
    holds(`${path} Lint fixes line`, fixes, ['Missed old lint error']);
  }

  for (const marker of ['stop report', 'Decisions']) {
    assert.ok(plain(found[SENIOR]).includes(marker), `the senior line must hold: ${marker}`);
    assert.ok(!plain(found[JUNIOR]).includes(marker), `the junior line must not hold: ${marker}`);
  }

  const retry = starting(`${PHASE_LEAD} ## Senior stop`, section(PHASE_LEAD, '## Senior stop'), '- `retry`');
  assert.ok(
    plain(retry).toLowerCase().includes('missed old lint error'),
    'the phase-lead retry line must name a missed old lint error',
  );
});

test('[R147-100] Fixture Repair step 2 runs the edit check, then the lint check, then done-when own', () => {
  const step2 = plain(starting(`${PULL} ## Fixture Repair`, repair(), '2.'));
  const commands = [
    'oracle-edit.mjs check <slug> <SNN>',
    'focused-lint.mjs tests check <slug> <PNN> <SNN>',
    'done-when.mjs own <slug> <PNN> <SNN>',
  ];
  holds('Fixture Repair step 2', step2, commands);
  const at = commands.map((command) => step2.indexOf(command));
  assert.ok(at[0] < at[1] && at[1] < at[2], `step 2 must name in this order: ${commands.join(', ')}`);
});

test('[R147-101] the Tag retry line covers the lint check for Scope: fixture and Reject names a lint or format miss', () => {
  const retry = tagRetry();
  for (const marker of ['focused-lint.mjs tests check', '`Scope: fixture`', 'exit 1']) {
    assert.ok(retry.includes(marker), `the - Tag retry: line must hold: ${marker}`);
  }
  const reject = starting(`${PULL} ## Fixture Repair`, repair(), '- Reject:');
  holds('the - Reject: line', reject, ['lint or format miss']);
});

test('[Q-bounded-tag-retry-lint] tag and lint misses share one retry, and no other line retries once more', () => {
  holds('the - Tag retry: line', tagRetry(), ['share one retry', 'at most once per Card in a run']);
  const others = repair().filter((line) => !line.startsWith('- Tag retry:') && line.includes('once more'));
  assert.deepEqual(others, [], 'no other line of ## Fixture Repair may start a second retry with "once more"');
});

test('[R196-11] test-author has one Lint line and the Scope: regression bullet names a lint or format miss', () => {
  const all = lines(TEST_AUTHOR);
  const lint = starting(TEST_AUTHOR, all, '- Lint:');
  holds('the - Lint: line', lint, ['focused-lint.mjs tests fix', 'locked', 'Lint exceptions']);
  const regression = starting(TEST_AUTHOR, all, '- `test-fix` cards with `Scope: regression`');
  holds('the Scope: regression bullet', regression, ['lint or format miss']);
});
