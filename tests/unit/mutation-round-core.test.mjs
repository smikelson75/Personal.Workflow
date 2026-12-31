import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MALFORMED_PREFIX,
  endedRecord,
  isBreach,
  isQueueFile,
  skippedLine,
  stoppedLines,
  summaryLines,
  applySettle,
  parseSettle,
  parseVerdict,
  rerunFailedLine,
  settleLine,
  roundSuites,
  underOracle,
  withoutSuite,
} from '../../core/skills/pull-work/scripts/mutation-round-core.mjs';

const BREACH_PREFIX = 'Mutation stopped: gate script broke the Mutation Contract - ';
const QUEUE_FILE = '.workflow/feature-queue.json';
const mutationLine = (mutation) => summaryLines(mutation)[0];

test('a malformed Waiver File line is a breach, only at the start of a line', () => {
  assert.equal(MALFORMED_PREFIX, 'Mutation stopped: Waiver File is malformed - ');
  assert.equal(isBreach(['Mutation stopped: a', `${MALFORMED_PREFIX}waivers is missing`]), true);
  assert.equal(isBreach([`Mutation stopped: tool said ${MALFORMED_PREFIX}x`]), false);
});

test('only the stopped lines are kept, in order and verbatim, for both line endings', () => {
  for (const eol of ['\n', '\r\n']) {
    const stdout = [
      'Mutation stopped: first  ',
      'Log: reports/m.log',
      'Mutation stopped: second',
      'Continue: x',
      '',
    ].join(eol);
    assert.deepEqual(stoppedLines(stdout), ['Mutation stopped: first  ', 'Mutation stopped: second']);
  }
});

test('near-miss lines are not stopped lines', () => {
  const stdout = [
    '  Mutation stopped: indented',
    'Mutation stopped:no space',
    'Mutation: ok',
    'x Mutation stopped: mid',
  ].join('\n');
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

test('isQueueFile matches the Feature Queue path exactly', () => {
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

const step = {
  addon: 'fake',
  files: 2,
  killed: 7,
  score: { value: '77.8', limit: true },
  targets: null,
  closed: null,
  unproven: ['a', 'b'],
};

test('skippedLine names why no gate script runs', () => {
  assert.equal(skippedLine('none'), 'Mutation: none');
  assert.equal(skippedLine('skipped - no tool'), 'Mutation: skipped - no tool');
  assert.equal(skippedLine('unsupported for x'), 'Mutation: skipped - unsupported for x');
  assert.equal(skippedLine('fake (stack)'), 'Mutation: skipped - Mutation Config is none');
});

test('mutationLine has one form for no files, no score, and a score', () => {
  assert.equal(mutationLine({ ...step, files: 0, score: null }), 'Mutation: fake - nothing to mutate');
  assert.equal(mutationLine({ ...step, score: null }), 'Mutation: fake - 2 files, nothing to score on changed lines');
  assert.equal(
    mutationLine(step),
    'Mutation: fake - 2 files, 7 killed, 2 unproven survivors, score at most 77.8% on changed lines',
  );
});

test('summaryLines of a step with no round has no round line', () => {
  assert.deepEqual(summaryLines(step), [
    'Mutation: fake - 2 files, 7 killed, 2 unproven survivors, score at most 77.8% on changed lines',
  ]);
});

test('summaryLines keeps the order of log, waivers, round, and equivalents', () => {
  const mutation = { ...step, targets: 3, closed: 1 };
  const equivalents = [{ id: 'c', reason: 'same value' }];
  assert.deepEqual(summaryLines(mutation, { log: 'l.log', waivers: 'Mutation waivers: x', equivalents }), [
    'Mutation: fake - 2 files, 7 killed, 2 unproven survivors, score at most 77.8% on changed lines',
    'Mutation log: l.log',
    'Mutation waivers: x',
    'Mutation fix round: closed 1 of 3 survivors, 1 equivalents',
    'Equivalent: c - same value',
  ]);
});

test('endedRecord ends the step and clears what the step covers of a Late Fix', () => {
  const late = { rerun: 1, survivors: ['s'], notMeasured: ['S09'] };
  const ended = endedRecord({ version: 2, mutation: null, suite: null, late }, { state: 'round' });
  assert.deepEqual(ended.mutation, { state: 'ended' });
  assert.deepEqual(ended.late, { rerun: 1, survivors: [], notMeasured: [] });
  assert.deepEqual(late.survivors, ['s']);
});

test('endedRecord keeps an absent Late Fix absent', () => {
  assert.equal(endedRecord({ version: 2, mutation: null, suite: null, late: null }, {}).late, null);
});

test('parseVerdict reads each option and splits a rejected claim into its three parts', () => {
  const args = ['--confirmed', 'a=same\nvalue', '--rejected', 'b=n = -1 | x || y | 0', '--took-back', 't.mjs - none'];
  assert.deepEqual(parseVerdict(args), {
    confirmed: [['a', 'same value']],
    rejected: [{ id: 'b', input: 'n = -1', code: 'x || y', mutant: '0' }],
    tookBack: ['t.mjs - none'],
  });
});

test('parseVerdict refuses the old words and options and a value of the wrong shape', () => {
  const bad = [
    ['approve'],
    ['reject'],
    ['--critique', 'x'],
    ['--confirmed'],
    ['--confirmed', '=x'],
    ['--rejected', 'b=in | code'],
    ['--rejected', 'b=in |  | mutant'],
    ['--took-back', 't.mjs'],
    ['--confirmed', 'a=r', '--rejected', 'a=i | c | m'],
  ];
  for (const args of bad) assert.deepEqual(parseVerdict(args), { problem: null }, args.join(' '));
  assert.deepEqual(parseVerdict(['--confirmed', 'a= ']), { problem: 'no reason for a' });
});

test('settleLine and rerunFailedLine name the claim and the cause', () => {
  assert.equal(
    settleLine({ id: 'a', input: 'i', code: 'c', mutant: 'm' }),
    'Settle: a - input: i - code: c; mutant: m',
  );
  assert.equal(
    rerunFailedLine('Mutation stopped: 4 mutants errored\nLog: x\n'),
    "Mutation rerun failed: 4 mutants errored - the round's tests were reverted",
  );
});

test('parseSettle reads each result as an id, a word, and a reason', () => {
  assert.deepEqual(parseSettle(['--result', 'a=fixed - fix card built', '--result', 'b=open']), {
    results: [
      { id: 'a', word: 'fixed', reason: 'fix card built' },
      { id: 'b', word: 'open', reason: '' },
    ],
  });
  assert.deepEqual(parseSettle([]), { results: [] });
});

test('parseSettle refuses an unknown word, a dropped claim with no reason, and a value of the wrong shape', () => {
  for (const args of [
    ['--result', 'a=maybe'],
    ['--result', 'a=fixed-ish'],
    ['--result', 'a=dropped'],
    ['--result', 'a=dropped - '],
    ['--result', '=fixed'],
    ['--result'],
    ['--confirmed', 'a=fixed'],
  ]) {
    assert.ok('problem' in parseSettle(args), args.join(' '));
  }
  assert.deepEqual(
    parseSettle(['--result', 'a=maybe']).problem,
    'a result is not one of fixed, needs-test, dropped, open',
  );
  assert.deepEqual(parseSettle(['--result', 'a=dropped']).problem, 'no reason for a');
  assert.deepEqual(parseSettle(['--result']), { problem: null });
  assert.deepEqual(parseSettle(['--confirmed', 'a=fixed']), { problem: null });
});

const pending = {
  unproven: ['a', 'b', 'c', 'd'],
  questions: [{ id: 'old', path: 'p', line: 1, input: 'i', code: 'c', mutant: 'm' }],
};
const claimOf = (id, covers) => ({ id, covers, path: 'src/x.mjs', line: 4, input: 'i', code: 'c', mutant: 'm' });
const claims = [claimOf('a', ['a', 'b']), claimOf('c', ['c']), claimOf('d', ['d'])];

test('applySettle fixed and dropped leave every covered target unproven', () => {
  const out = applySettle(pending, claims, [
    { id: 'a', word: 'fixed', reason: 'built' },
    { id: 'c', word: 'dropped', reason: 'not required' },
  ]);
  assert.deepEqual(out.unproven, ['d']);
  assert.deepEqual(out.dropped, [{ id: 'c', reason: 'not required' }]);
  assert.deepEqual(out.questions, pending.questions);
});

test('applySettle needs-test and claims without a result keep their targets unproven', () => {
  const out = applySettle(pending, claims, [{ id: 'a', word: 'needs-test', reason: 'spec requires it' }]);
  assert.deepEqual(out.unproven, ['a', 'b', 'c', 'd']);
  assert.deepEqual(out.dropped, []);
});

test('applySettle open asks a question in place of an entry with the same id', () => {
  const out = applySettle(pending, claims, [{ id: 'c', word: 'open', reason: 'unset' }]);
  assert.deepEqual(out.unproven, ['a', 'b', 'c', 'd']);
  assert.deepEqual(out.questions, [
    { id: 'old', path: 'p', line: 1, input: 'i', code: 'c', mutant: 'm' },
    { id: 'c', path: 'src/x.mjs', line: 4, input: 'i', code: 'c', mutant: 'm' },
  ]);
  const again = applySettle(out, claims, [{ id: 'c', word: 'open', reason: 'still unset' }]);
  assert.equal(again.questions.filter((q) => q.id === 'c').length, 1);
});

test('a reason that spans lines becomes one line with single spaces at each break', () => {
  assert.deepEqual(parseVerdict(['--confirmed', 'a=x \n y']).confirmed, [['a', 'x y']]);
});

test('a rejected claim takes its parts without the spaces around the bars, whatever their words', () => {
  assert.deepEqual(parseVerdict(['--rejected', 'b=i   |   c   |   m']).rejected, [
    { id: 'b', input: 'i', code: 'c', mutant: 'm' },
  ]);
  assert.equal(parseVerdict(['--rejected', 'b=Stryker was here! | c | m']).rejected.length, 1);
  assert.deepEqual(parseVerdict(['--rejected', 'no-equals-sign']), { problem: null });
});

test('a took-back text must be one line from its start', () => {
  assert.deepEqual(parseVerdict(['--took-back', 'x\u2028a - b']), { problem: null });
});

test('any rejected claim that is also confirmed refuses the verdict, and none rejected does not', () => {
  const rejected = (id) => ['--rejected', `${id}=i | c | m`];
  assert.deepEqual(parseVerdict(['--confirmed', 'a=r', ...rejected('a'), ...rejected('b')]), { problem: null });
  assert.deepEqual(parseVerdict(['--confirmed', 'a=r']).confirmed, [['a', 'r']]);
});

test('a dropped claim with a reason is taken', () => {
  assert.deepEqual(parseSettle(['--result', 'a=dropped - not required']), {
    results: [{ id: 'a', word: 'dropped', reason: 'not required' }],
  });
});

test('a rerun that printed no stopped line has no result', () => {
  assert.equal(rerunFailedLine(''), "Mutation rerun failed: no result - the round's tests were reverted");
});

const suitesFor = (unitSuites, more = {}) =>
  roundSuites({
    unitSuites,
    oracles: ['tests/calc/'],
    tests: ['tests/calc/unit/a.test.mjs', 'tests/unit/a.test.mjs'],
    source: 'src/a.mjs',
    phase: 'P04',
    ignoreCase: false,
    ...more,
  });

test('a path that differs from an Oracle path only in letter case is inside it only with ignoreCase', () => {
  const entry = 'tests/Calc/unit/a.test.mjs';
  assert.deepEqual(suitesFor([entry]), { edit: [entry], create: null });
  assert.deepEqual(suitesFor([entry], { ignoreCase: true }), {
    edit: [],
    create: 'tests/unit/p04-survivors.test.mjs',
  });
  assert.equal(underOracle('TESTS/CALC', ['tests/calc'], true), true);
  assert.equal(underOracle('TESTS/CALC', ['tests/calc'], false), false);
  assert.equal(underOracle('tests/calculator/a.test.mjs', ['tests/calc'], true), false);
});

test('a glob or folder on both sides becomes its files outside every Oracle, else it stays as written', () => {
  for (const entry of ['tests/**/*.test.mjs', 'tests', 'tests/']) {
    assert.deepEqual(suitesFor([entry]).edit, ['tests/unit/a.test.mjs'], entry);
  }
  assert.deepEqual(suitesFor(['tests/unit/*.test.mjs', 'tests/unit/']).edit, ['tests/unit/*.test.mjs', 'tests/unit/']);
  assert.deepEqual(suitesFor(['tests/calc/unit/*.test.mjs']).edit, []);
});

test('the new suite takes the source extension and the first free number', () => {
  const tests = ['tests/unit/P04-survivors.test.ts', 'tests/unit/p04-survivors-2.test.ts'];
  const options = { tests, source: 'src/a.ts' };
  assert.equal(suitesFor([], { ...options, ignoreCase: true }).create, 'tests/unit/p04-survivors-3.test.ts');
  assert.equal(suitesFor([], options).create, 'tests/unit/p04-survivors.test.ts');
});

test('only the missing new suite leaves a command, and every other suite still runs', () => {
  const empty = 'node --test --test-reporter=tap';
  const path = 'tests/unit/p04-survivors.test.mjs';
  const command = `${empty} "tests/calc/**/*.test.mjs" unit_dir ${path}`;
  assert.deepEqual(withoutSuite([command, 'npm run x'], path, empty), [
    `${empty} "tests/calc/**/*.test.mjs" unit_dir`,
    'npm run x',
  ]);
  assert.deepEqual(withoutSuite([`${empty} ${path}`], path, empty), []);
});

const createFor = (oracles, tests = [], ignoreCase = false) =>
  roundSuites({ unitSuites: [], oracles, tests, source: 'src/a.mjs', phase: 'P04', ignoreCase }).create;

test('the new suite goes under tests/unit when no Oracle holds that folder', () => {
  assert.equal(createFor(['tests/calc']), 'tests/unit/p04-survivors.test.mjs');
  assert.equal(createFor(['tests/unit/calc']), 'tests/unit/p04-survivors.test.mjs');
});

test('the new suite goes under unlocked/tests/unit when an Oracle holds tests/unit', () => {
  assert.equal(createFor(['tests']), 'unlocked/tests/unit/p04-survivors.test.mjs');
  assert.equal(createFor(['tests/calc', 'tests/unit']), 'unlocked/tests/unit/p04-survivors.test.mjs');
});

test('the numbered name is the first free one under unlocked/tests/unit', () => {
  const tests = ['unlocked/tests/unit/p04-survivors.test.mjs', 'unlocked/tests/unit/p04-survivors-2.test.mjs'];
  assert.equal(createFor(['tests'], tests), 'unlocked/tests/unit/p04-survivors-3.test.mjs');
});

test('an Oracle that differs from tests/unit only in letter case moves the suite only with ignoreCase', () => {
  assert.equal(createFor(['TESTS/UNIT'], [], false), 'tests/unit/p04-survivors.test.mjs');
  assert.equal(createFor(['TESTS/UNIT'], [], true), 'unlocked/tests/unit/p04-survivors.test.mjs');
});

test('underOracle drops only a leading ./ and every trailing slash', () => {
  assert.equal(underOracle('tests/a./b', ['tests/ab'], false), false);
  assert.equal(underOracle('./tests/calc/a.mjs', ['tests/calc'], false), true);
  assert.equal(underOracle('tests/calc', ['tests/calc//'], false), true);
});

test('a unit suite entry is read with its leading ./ only dropped', () => {
  const tests = ['x./unit/a.test.mjs', 'x./unit/locked/b.test.mjs'];
  const oracles = ['x./unit/locked'];
  assert.deepEqual(suitesFor(['x./unit/'], { tests, oracles }).edit, ['x./unit/a.test.mjs']);
  assert.deepEqual(suitesFor(['./tests']).edit, ['tests/unit/a.test.mjs']);
});

test('an entry inside an Oracle is never editable, also when it holds no file yet', () => {
  assert.deepEqual(suitesFor(['tests/calc/empty/']).edit, []);
});

test('withoutSuite drops the quoted new suite, and no word that only holds a quote', () => {
  const empty = 'node --test';
  const path = 'tests/unit/its.test.mjs';
  for (const word of [`"${path}"`, `'${path}'`]) {
    assert.deepEqual(withoutSuite([`${empty} a.mjs ${word}`], path, empty), [`${empty} a.mjs`], word);
  }
  const other = `${empty} tests/unit/it's.test.mjs`;
  assert.deepEqual(withoutSuite([other, empty], path, empty), [other, empty]);
});
