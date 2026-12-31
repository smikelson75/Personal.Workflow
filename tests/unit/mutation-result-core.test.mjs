import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  gateStep,
  mergeWaivers,
  parseWaivers,
  splitWaived,
  survivorWaiver,
  WAIVER_FILE,
  waiverFileText,
  waiverKey,
  waiversLine,
} from '../../core/skills/pull-work/scripts/mutation-result-core.mjs';

const wv = (extra = {}) => ({
  file: 'src/a.mjs',
  mutator: 'Cond',
  source: 'x = 1;',
  diff: 'true',
  occurrences: [1],
  reason: 'same result',
  approvedBy: 'developer',
  ...extra,
});

// The broken rule of one Waiver without its `waivers[0]` prefix, else null.
function waiverBreach(waiver) {
  const { breach } = parseWaivers(JSON.stringify({ waivers: [waiver] }));
  if (breach === undefined) return null;
  assert.ok(breach.startsWith('waivers[0]'), breach);
  return breach.slice('waivers[0]'.length);
}

const BREACH = 'Mutation stopped: gate script broke the Mutation Contract - ';
const CONTINUE = 'Continue: run /fake in a fresh Conversation.';

const gateResult = (extra = {}) => ({
  files: ['src/a.mjs'],
  unitSuites: ['t.mjs'],
  counts: { killed: 2, survived: 0 },
  survivors: [],
  cause: null,
  ...extra,
});

// One gate step whose gate script prints `result`, or the text `stdout`.
function step({ status = 0, result = gateResult(), stdout, added = [], ...request } = {}) {
  const run = { status, stdout: stdout ?? `${JSON.stringify(result)}\n`, added };
  const base = { addon: 'fake', slug: 'calc', waivers: { waivers: [] }, linesOf: () => null, logExists: () => false };
  return gateStep({ ...base, ...request }, () => run);
}

// The breach detail of a gate step, or null when the result breaks no contract rule.
function breachDetail(options) {
  const { code, lines, facts } = step(options);
  if (!lines[0].startsWith(BREACH)) return null;
  assert.equal(code, 1);
  assert.equal(facts, null);
  return lines[0].slice(BREACH.length);
}

test('waiverBreach accepts both approvers, ascending gaps, and a CR in source', () => {
  assert.equal(waiverBreach(wv()), null);
  assert.equal(
    waiverBreach(wv({ approvedBy: 'mutation-reviewer', occurrences: [2, 5], source: 'a\rb', file: 'a..b/.c' })),
    null,
  );
});

test('waiverBreach names the first broken rule', () => {
  const cases = [
    [null, ' is not an object'],
    [[], ' is not an object'],
    ['x', ' is not an object'],
    [{ id: 1 }, ' has unknown key "id"'],
    [{}, '.file is missing'],
    [{ file: 'a' }, '.mutator is missing'],
    [wv({ file: '', mutator: '' }), '.file is not a repo-relative path'],
    [wv({ mutator: 1 }), '.mutator is not a non-empty string'],
    [wv({ source: '' }), '.source is not a non-empty string'],
    [wv({ source: 'a\nb', diff: '' }), '.source holds a line break'],
    [wv({ diff: '' }), '.diff is not a non-empty string'],
    [wv({ occurrences: 1 }), '.occurrences is not a non-empty array of integers >= 1'],
    [wv({ occurrences: [] }), '.occurrences is not a non-empty array of integers >= 1'],
    [wv({ occurrences: [0] }), '.occurrences is not a non-empty array of integers >= 1'],
    [wv({ occurrences: [1.5] }), '.occurrences is not a non-empty array of integers >= 1'],
    [wv({ occurrences: [1, 1] }), '.occurrences is not ascending'],
    [wv({ occurrences: [2, 1] }), '.occurrences is not ascending'],
    [wv({ reason: '' }), '.reason is not a non-empty string'],
    [wv({ reason: 'a\rb' }), '.reason holds a line break'],
    [wv({ reason: 'a\nb' }), '.reason holds a line break'],
    [wv({ approvedBy: 'someone' }), '.approvedBy is not mutation-reviewer or developer'],
  ];
  for (const [value, detail] of cases) assert.equal(waiverBreach(value), detail, JSON.stringify(value));
  for (const file of ['src\\a.mjs', '/a', 'c:a', './a', 'a/../b', 'a//b', 'a/', 5]) {
    assert.equal(waiverBreach(wv({ file })), '.file is not a repo-relative path', String(file));
  }
});

test('parseWaivers gives no Waivers for no file and a breach for a text that is no JSON', () => {
  assert.deepEqual(parseWaivers(null), { waivers: [] });
  for (const text of ['', 'x', '{']) assert.deepEqual(parseWaivers(text), { breach: 'not one JSON object' }, text);
});

test('waiverFileBreach checks the top level, each Waiver, then duplicate keys', () => {
  const cases = [
    [[], 'not one JSON object'],
    [null, 'not one JSON object'],
    [{ waivers: [], note: 1 }, 'unknown key "note"'],
    [{}, 'waivers is missing'],
    [{ waivers: {} }, 'waivers is not an array'],
    [{ waivers: [wv(), wv(), 1] }, 'waivers[2] is not an object'],
    [{ waivers: [wv(), wv({ diff: 'no' }), wv({ occurrences: [2] })] }, 'waivers[2] has the same key as waivers[0]'],
    [{ waivers: [] }, null],
    [{ waivers: [wv({ file: 'z' }), wv()] }, null],
  ];
  for (const [data, detail] of cases) {
    const parsed = detail === null ? { waivers: data.waivers } : { breach: detail };
    assert.deepEqual(parseWaivers(JSON.stringify(data)), parsed, JSON.stringify(data));
  }
});

test('waiverKey covers file, mutator, source, and diff only', () => {
  assert.equal(waiverKey(wv()), '["src/a.mjs","Cond","x = 1;","true"]');
});

const survivor = (line, extra = {}) => ({
  id: `s${line}`,
  file: 'src/a.mjs',
  line,
  mutator: 'Cond',
  diff: 'true',
  ...extra,
});
const source = ['x = 1;', 'y', 'x = 1;', ''];

test('survivorWaiver counts the copies of a line up to the survivor', () => {
  assert.deepEqual(survivorWaiver(survivor(3), source), {
    file: 'src/a.mjs',
    mutator: 'Cond',
    source: 'x = 1;',
    diff: 'true',
    occurrences: [2],
  });
});

test('survivorWaiver is null without lines, without the line, or when no valid Waiver can hold it', () => {
  assert.equal(survivorWaiver(survivor(1), null), null);
  for (const line of [0, 4, 5, 1.5, '1']) assert.equal(survivorWaiver(survivor(line), source), null, String(line));
  assert.equal(survivorWaiver(survivor(1, { file: '../a' }), source), null);
});

test('splitWaived keeps input order and waives only listed occurrences', () => {
  const survivors = [survivor(3), survivor(2), survivor(1), survivor(1, { file: 'gone' })];
  const linesOf = (file) => (file === 'gone' ? null : source);
  assert.deepEqual(splitWaived(survivors, [wv()], linesOf), {
    open: [survivors[0], survivors[1], survivors[3]],
    waived: [survivors[2]],
  });
  assert.deepEqual(splitWaived(survivors, [], linesOf), { open: survivors, waived: [] });
});

test('waiversLine prints the three counts', () => {
  assert.equal(waiversLine(3, 2, 1), 'Mutation waivers: 3 persisted, 2 matched this run, 1 new');
});

const ok = { id: 'a:1:1:X', diff: 'x' };

const resultBreach = ({ survivors, unitSuites }) =>
  breachDetail({ status: survivors.length > 0 ? 2 : 0, result: gateResult({ survivors, unitSuites }) });

test('a result with diffs and unit suites is not a breach', () => {
  assert.equal(resultBreach({ survivors: [ok], unitSuites: ['t.mjs'] }), null);
});

test('no survivors is not a breach, even with no unit suites', () => {
  assert.equal(resultBreach({ survivors: [], unitSuites: [] }), null);
});

test('the first survivor with a missing, empty, or non-string diff is named', () => {
  assert.equal(
    resultBreach({ survivors: [ok, { id: 'b', diff: '' }, { id: 'c' }], unitSuites: [] }),
    'survivor b has no diff',
  );
  assert.equal(resultBreach({ survivors: [{ id: 'c', diff: 5 }], unitSuites: ['t'] }), 'survivor c has no diff');
});

test('a null survivor entry has no diff', () => {
  assert.equal(resultBreach({ survivors: [null], unitSuites: ['t'] }), 'survivor undefined has no diff');
});

test('a diff of one space is valid', () => {
  assert.equal(resultBreach({ survivors: [{ id: 'a', diff: ' ' }], unitSuites: ['t'] }), null);
});

test('survivors with an empty unitSuites are a breach after the diff check', () => {
  assert.equal(resultBreach({ survivors: [ok], unitSuites: [] }), 'unitSuites is empty with survivors');
  assert.equal(resultBreach({ survivors: [{ id: 'z' }], unitSuites: [] }), 'survivor z has no diff');
});

const anyLines = () => ['x = 1;', 'x = 1;', 'x = 1;'];

test('mergeWaivers unions occurrences of one key and takes the added reason and approver', () => {
  const existing = [wv({ occurrences: [1, 3], reason: 'old' })];
  const added = [wv({ occurrences: [2, 3], reason: 'new', approvedBy: 'mutation-reviewer' })];
  assert.deepEqual(mergeWaivers(existing, added, anyLines), [
    wv({ occurrences: [1, 2, 3], reason: 'new', approvedBy: 'mutation-reviewer' }),
  ]);
  assert.deepEqual(existing[0].occurrences, [1, 3]);
});

test('mergeWaivers drops extra occurrences, vanished lines, and unreadable files', () => {
  const existing = [
    wv({ occurrences: [1, 2] }),
    wv({ source: 'gone' }),
    wv({ file: 'old.mjs' }),
    wv({ diff: 'no', occurrences: [2] }),
  ];
  const linesOf = (file) => (file === 'old.mjs' ? null : ['x = 1;', 'x = 1; ']);
  assert.deepEqual(mergeWaivers(existing, [], linesOf), [wv()]);
});

test('mergeWaivers sorts by file, mutator, source, then diff in code-unit order', () => {
  const sorted = [
    wv({ file: 'Z.mjs' }),
    wv({ mutator: 'Arith', source: 'y' }),
    wv({ diff: 'B' }),
    wv({ diff: 'a' }),
    wv({ source: 'y', diff: 'A' }),
  ];
  const linesOf = () => ['x = 1;', 'y'];
  assert.deepEqual(mergeWaivers([...sorted].reverse(), [], linesOf), sorted);
});

test('waiverFileText orders the keys, indents by 2, and ends in one line feed', () => {
  const shuffled = Object.fromEntries(Object.entries(wv()).reverse());
  assert.equal(waiverFileText([shuffled]), `${JSON.stringify({ waivers: [wv()] }, null, 2)}\n`);
  assert.equal(waiverFileText([]), '{\n  "waivers": []\n}\n');
});

test('waiverBreach accepts a colon that is not a drive prefix', () => {
  assert.equal(waiverBreach(wv({ file: 'src/ab:c.mjs' })), null);
});

test('waiverBreach rejects occurrences where only some entries are integers >= 1', () => {
  assert.equal(waiverBreach(wv({ occurrences: [0, 1] })), '.occurrences is not a non-empty array of integers >= 1');
});

test('waiverBreach allows line breaks in a diff and a mutator', () => {
  assert.equal(waiverBreach(wv({ diff: '{\n}', mutator: 'a\nb' })), null);
});

test('survivorWaiver covers a survivor on the last line of its file', () => {
  assert.deepEqual(survivorWaiver(survivor(2), ['y', 'x = 1;'])?.occurrences, [1]);
});

test('mergeWaivers adds a Waiver whose key is not yet held', () => {
  assert.deepEqual(mergeWaivers([], [wv({ occurrences: [1, 2] })], anyLines), [wv({ occurrences: [1, 2] })]);
});

const permutations = (items) =>
  items.length < 2
    ? [items]
    : items.flatMap((item, i) => permutations(items.toSpliced(i, 1)).map((rest) => [item, ...rest]));

const changedLines = (added, slug) => {
  const { lines } = step({ added, slug });
  return lines[0] === `${BREACH}run changed the working tree` ? lines.slice(1, -1) : [];
};

test('changedLines is empty for no paths', () => {
  assert.deepEqual(changedLines([], 'calc'), []);
});

test('changedLines names each path in ascending order and ends with the session line', () => {
  const paths = ['notes.md', '.worktrees/fix/', 'README.md'];
  assert.deepEqual(changedLines(paths, 'calc'), [
    'Changed during the mutation run: .worktrees/fix/',
    'Changed during the mutation run: README.md',
    'Changed during the mutation run: notes.md',
    'If another session made these changes, commit or move them, then rerun /pull-work calc.',
  ]);
  assert.deepEqual(paths, ['notes.md', '.worktrees/fix/', 'README.md']);
});

test('mergeWaivers gives the same sorted result for every input order', () => {
  const sorted = [
    wv({ file: 'Z.mjs', mutator: 'Z', source: 'y', diff: 'z' }),
    wv({ mutator: 'Arith', source: 'y', diff: 'z' }),
    wv({ diff: 'B' }),
    wv({ diff: 'a' }),
    wv({ source: 'y', diff: 'A' }),
  ];
  const linesOf = () => ['x = 1;', 'y'];
  for (const input of permutations(sorted)) assert.deepEqual(mergeWaivers(input, [], linesOf), sorted);
});

const killedLinesBreach = ({ files, counts, killedLines }) =>
  breachDetail({ result: gateResult({ files, counts: { survived: 0, ...counts }, killedLines }) });

const killed = (killedLines, counts = { killed: 2, timeout: 1 }) =>
  killedLinesBreach({ files: ['a', 'b'], counts, killedLines });

test('killedLinesBreach accepts an absent killedLines and one entry per kill and timeout', () => {
  assert.equal(killed(undefined), null);
  assert.equal(killed({ a: [3, 3], b: [9] }), null);
  assert.equal(killed({ a: [1], b: [] }, { killed: 1 }), null);
});

test('killedLinesBreach rejects a wrong shape, key, line, or number of entries', () => {
  const faults = [null, [], [1, 2, 3], 3, { a: 3 }, { c: [1, 2, 3] }, { a: [0, 1, 2] }, { a: [1.5, 1, 2] }];
  for (const value of [...faults, { a: ['1', 2, 3] }, { a: [1, 2] }, { a: [1, 2, 3, 4] }]) {
    assert.equal(killed(value), 'result field killedLines is invalid', JSON.stringify(value));
  }
});

test('killedLinesBreach needs every file of killedLines to be a mutated file', () => {
  const result = { files: ['a'], counts: { killed: 2 }, killedLines: { a: [1], b: [2] } };
  assert.equal(killedLinesBreach(result), 'result field killedLines is invalid');
});

test('a malformed Waiver File stops the step before the gate runs', () => {
  let runs = 0;
  const request = { addon: 'fake', slug: 'calc', waivers: parseWaivers('{}'), linesOf: () => null };
  assert.deepEqual(
    gateStep({ ...request, logExists: () => true }, () => (runs += 1)),
    {
      code: 1,
      lines: [
        'Mutation stopped: Waiver File is malformed - waivers is missing',
        `Continue: repair ${WAIVER_FILE} by hand or restore it from git, then rerun /pull-work calc.`,
      ],
      facts: null,
    },
  );
  assert.equal(runs, 0);
});

test('the gate runs once', () => {
  let runs = 0;
  const request = { addon: 'fake', slug: 'calc', waivers: { waivers: [] }, linesOf: () => null };
  gateStep({ ...request, logExists: () => false }, () => {
    runs += 1;
    return { status: 0, stdout: JSON.stringify(gateResult()), added: [] };
  });
  assert.equal(runs, 1);
});

test('an exit code outside 0 to 2 is a breach', () => {
  for (const status of [3, -1, null]) assert.equal(breachDetail({ status }), `exit code ${status}`);
});

test('a stdout that is not one JSON object line is a breach', () => {
  const line = JSON.stringify(gateResult());
  for (const stdout of ['', 'x', '[]', 'null', '5', `${line}\n${line}`, `note\r\n${line}`]) {
    assert.equal(breachDetail({ stdout }), 'stdout is not one JSON line', stdout);
  }
  assert.equal(breachDetail({ stdout: `\r\n  \n${line}\r\n\n` }), null);
});

test('each invalid result field is named', () => {
  const cases = [
    [{ files: 'a' }, 'files'],
    [{ files: [1] }, 'files'],
    [{ unitSuites: null }, 'unitSuites'],
    [{ unitSuites: ['t', 1] }, 'unitSuites'],
    [{ counts: null }, 'counts'],
    [{ counts: [] }, 'counts'],
    [{ counts: 1 }, 'counts'],
    [{ counts: { survived: 0 } }, 'counts.killed'],
    [{ counts: { killed: 1.5, survived: 0 } }, 'counts.killed'],
    [{ counts: { killed: 1 } }, 'counts.survived'],
    [{ survivors: {} }, 'survivors'],
    [{ cause: '' }, 'cause'],
    [{ cause: 1 }, 'cause'],
    [{ cause: undefined }, 'cause'],
    [{ log: 1 }, 'log'],
  ];
  for (const [extra, field] of cases) {
    assert.equal(breachDetail({ result: gateResult(extra) }), `result field ${field} is invalid`, field);
  }
  assert.equal(breachDetail({ result: gateResult({ log: null }) }), null);
});

test('the exit code must agree with the survivors and the cause', () => {
  const survivors = [ok];
  assert.equal(breachDetail({ status: 0, result: gateResult({ survivors }) }), 'exit 0 with survivors');
  assert.equal(breachDetail({ status: 2 }), 'exit 2 with no survivors');
  assert.equal(breachDetail({ status: 1 }), 'exit 1 with no cause');
});

test('a log that does not exist is a breach', () => {
  assert.equal(breachDetail({ result: gateResult({ log: 'm.log' }) }), 'log m.log does not exist');
});

test('the checks keep their order', () => {
  const killedLines = { z: [1] };
  assert.equal(breachDetail({ status: 3, stdout: 'x', added: ['a'] }), 'exit code 3');
  assert.equal(
    breachDetail({ result: gateResult({ files: 1, killedLines }), added: ['a'] }),
    'result field files is invalid',
  );
  assert.equal(breachDetail({ status: 2, result: gateResult({ killedLines }) }), 'result field killedLines is invalid');
  assert.equal(breachDetail({ status: 2, result: gateResult({ log: 'm.log' }) }), 'exit 2 with no survivors');
  assert.equal(breachDetail({ result: gateResult({ log: 'm.log' }), added: ['a'] }), 'log m.log does not exist');
});

test('a breach names an existing log, then the changed paths, then the add-on', () => {
  const result = gateResult({ log: 'm.log' });
  assert.deepEqual(step({ status: 2, result, added: ['b'], logExists: (path) => path === 'm.log' }).lines, [
    `${BREACH}exit 2 with no survivors`,
    'Log: m.log',
    'Changed during the mutation run: b',
    'If another session made these changes, commit or move them, then rerun /pull-work calc.',
    CONTINUE,
  ]);
  assert.deepEqual(step({ status: 2, result }).lines, [`${BREACH}exit 2 with no survivors`, CONTINUE]);
});

test('exit 0 gives the pass lines with the score, the log, and the facts', () => {
  const counts = { killed: 5, timeout: 1, survived: 1, noCoverage: 2 };
  const result = gateResult({ counts, log: 'm.log' });
  assert.deepEqual(step({ result, logExists: () => true }), {
    code: 0,
    lines: ['Mutation: fake - 1 files, 5 killed, 1 survived, 2 no coverage, score 66.7%', 'Mutation log: m.log'],
    facts: { status: 0, result, waived: [] },
  });
});

test('a result with nothing counted scores 100.0', () => {
  assert.deepEqual(step({ result: gateResult({ counts: { killed: 0, survived: 0 } }) }).lines, [
    'Mutation: fake - 1 files, 0 killed, 0 survived, 0 no coverage, score 100.0%',
  ]);
});

test('a result with no files has nothing to mutate, and still counts the Waivers', () => {
  const result = gateResult({ files: [], counts: { killed: 0, survived: 0 } });
  assert.deepEqual(step({ result }).lines, ['Mutation: fake - nothing to mutate']);
  assert.deepEqual(step({ result, waivers: { waivers: [wv()] } }).lines, [
    'Mutation: fake - nothing to mutate',
    'Mutation waivers: 1 persisted, 0 matched this run, 0 new',
  ]);
});

test('exit 1 gives the cause, the log, and the facts', () => {
  const result = gateResult({ cause: 'tool failed', log: 'm.log' });
  assert.deepEqual(step({ status: 1, result, logExists: () => true }), {
    code: 1,
    lines: ['Mutation stopped: tool failed', 'Log: m.log', CONTINUE],
    facts: { status: 1, result, waived: [] },
  });
  assert.deepEqual(step({ status: 1, result: gateResult({ cause: 'x' }) }).lines, ['Mutation stopped: x', CONTINUE]);
});

const survivorStep = (survivors, waivers) => {
  const result = gateResult({ counts: { killed: 1, survived: survivors.length }, survivors });
  const stdout = JSON.stringify(result, null, 1).replaceAll('\n', ' ');
  return { result, stdout, out: step({ status: 2, stdout, waivers: { waivers }, linesOf: () => source }) };
};

test('exit 2 with no survivor waived prints the gate line as it came', () => {
  for (const waivers of [[], [wv({ diff: 'other' })]]) {
    const { result, stdout, out } = survivorStep([survivor(1), survivor(3)], waivers);
    assert.deepEqual(out, {
      code: 2,
      lines: [`Mutation result: ${stdout}`],
      facts: { status: 2, result, waived: [] },
    });
  }
});

test('exit 2 with some survivors waived prints the open ones and the number waived', () => {
  const { result, out } = survivorStep([survivor(1), survivor(3)], [wv()]);
  assert.deepEqual(out, {
    code: 2,
    lines: [`Mutation result: ${JSON.stringify({ ...result, survivors: [survivor(3)] })}`, 'Waived: 1'],
    facts: { status: 2, result, waived: ['s1'] },
  });
});

test('exit 2 with all survivors waived passes with code 0 and keeps the status of the gate', () => {
  const { result, out } = survivorStep([survivor(1), survivor(3)], [wv({ occurrences: [1, 2] })]);
  assert.deepEqual(out, {
    code: 0,
    lines: [
      'Mutation: fake - 1 files, 1 killed, 2 survived, 0 no coverage, score 33.3%',
      'Mutation waivers: 1 persisted, 2 matched this run, 0 new',
    ],
    facts: { status: 2, result, waived: ['s1', 's3'] },
  });
});

test('a log that is no string is named as a breach and never printed as a path', () => {
  const { lines } = step({ result: gateResult({ log: 5 }), logExists: () => true });
  assert.deepEqual(lines, [`${BREACH}result field log is invalid`, CONTINUE]);
});
