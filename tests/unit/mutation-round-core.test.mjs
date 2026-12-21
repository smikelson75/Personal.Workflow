import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  BREACH_PREFIX,
  MALFORMED_PREFIX,
  QUEUE_FILE,
  guardrailBullets,
  isBreach,
  isQueueFile,
  stoppedLines,
} from '../../core/skills/pull-work/scripts/mutation-round-core.mjs';

test('a malformed Waiver File line is a breach, only at the start of a line', () => {
  assert.equal(MALFORMED_PREFIX, 'Mutation stopped: Waiver File is malformed - ');
  assert.equal(isBreach(['Mutation stopped: a', `${MALFORMED_PREFIX}waivers is missing`]), true);
  assert.equal(isBreach([`Mutation stopped: tool said ${MALFORMED_PREFIX}x`]), false);
});

test('only the stopped lines are kept, in order and verbatim, for both line endings', () => {
  for (const eol of ['\n', '\r\n']) {
    const stdout = ['Mutation stopped: first  ', 'Log: reports/m.log', 'Mutation stopped: second', 'Continue: x', ''].join(eol);
    assert.deepEqual(stoppedLines(stdout), ['Mutation stopped: first  ', 'Mutation stopped: second']);
  }
});

test('near-miss lines are not stopped lines', () => {
  const stdout = ['  Mutation stopped: indented', 'Mutation stopped:no space', 'Mutation: ok', 'x Mutation stopped: mid'].join('\n');
  assert.deepEqual(stoppedLines(stdout), []);
  assert.deepEqual(stoppedLines(''), []);
});

test('any line with the breach prefix is a breach', () => {
  assert.equal(isBreach(['Mutation stopped: a', `${BREACH_PREFIX}exit 0 with survivors`]), true);
});

test('an ordinary cause, or no lines, is not a breach', () => {
  assert.equal(isBreach(['Mutation stopped: 4 mutants errored at runtime']), false);
  assert.equal(isBreach(['Mutation stopped: tool said gate script broke the Mutation Contract - x']), false);
  assert.equal(isBreach([]), false);
});

test('guardrailBullets keeps the column-0 bullets of the guardrails section, verbatim and in order', () => {
  for (const eol of ['\n', '\r\n']) {
    const text = ['# fake', '', '## Fix-round guardrails ', '', '- one `x`', '* two', '  - nested', 'prose', '## Other', '- no'].join(eol);
    assert.deepEqual(guardrailBullets(text), ['one `x`', 'two']);
  }
});

test('guardrailBullets stops at a level-1 heading and is empty without the section', () => {
  assert.deepEqual(guardrailBullets(['## Fix-round guardrails', '- a', '# Top', '- b'].join('\n')), ['a']);
  assert.deepEqual(guardrailBullets('# fake\n\n- plain\n'), []);
});

test('guardrailBullets ignores bullets in a text with no guardrails heading', () => {
  assert.deepEqual(guardrailBullets('- plain\n* other'), []);
});

test('guardrailBullets finds the section on the second line', () => {
  assert.deepEqual(guardrailBullets('\n## Fix-round guardrails\n- a'), ['a']);
});

test('guardrailBullets reads a section that runs to the end of the text', () => {
  assert.deepEqual(guardrailBullets('## Fix-round guardrails\n- a\n- b'), ['a', 'b']);
});

test('guardrailBullets keeps bullets holding U+2028, U+2029, or a lone CR whole and in order', () => {
  const text = '## Fix-round guardrails\n- a\u2028b\n* c\u2029d\n- e\rf\n- g';
  assert.deepEqual(guardrailBullets(text), ['a\u2028b', 'c\u2029d', 'e\rf', 'g']);
});

test('guardrailBullets never returns part of a line', () => {
  assert.equal(guardrailBullets('## Fix-round guardrails\n- head\u2028tail\n- whole').includes('head'), false);
});

test('isQueueFile matches the Feature Queue path exactly', () => {
  assert.equal(QUEUE_FILE, '.workflow/feature-queue.json');
  assert.equal(isQueueFile(QUEUE_FILE, false), true);
  assert.equal(isQueueFile(QUEUE_FILE, true), true);
  assert.equal(isQueueFile('.workflow/feature-queue.jsonl', true), false);
  assert.equal(isQueueFile('other/.workflow/feature-queue.json', false), false);
});

test('isQueueFile ignores letter case only when core.ignorecase is true', () => {
  const upper = '.WORKFLOW/Feature-Queue.JSON';
  assert.equal(isQueueFile(upper, false), false);
  assert.equal(isQueueFile(upper, true), true);
});
