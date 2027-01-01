import { test } from 'node:test';
import assert from 'node:assert/strict';
import { oracleEdit } from '../../core/skills/pull-work/scripts/oracle-edit-command-core.mjs';

const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-04.md';
const A = 'tests/acceptance/a.test.mjs';
const B = 'tests/acceptance/b.test.mjs';
const UNIT = 'tests/unit/a.test.mjs';
const ORACLE = 'tests/acceptance';
const LOCK = '0123456789abcdef';
const ASSERT = '  - assert: `^\\s*assert`';
const SCRIPT = 'oracle-edit';
const USAGE = [
  `usage: node ${SCRIPT}.mjs check <slug> <SNN>\n`,
  `usage: node ${SCRIPT}.mjs retry <slug> <SNN> [--miss "<text>"]...\n`,
].join('');

const planText = ({ lane = 'standard', oracle = ORACLE } = {}) =>
  [
    '# Plan',
    '',
    `- Lane: ${lane}`,
    `- Tests locked: \`${LOCK}\``,
    ...(oracle === null ? [] : [`- Oracle: \`${oracle}\``]),
    '',
  ].join('\n');

const card = ({ kind = 'test-fix', scope = 'fixture', paths = [A], more = [] } = {}) =>
  [
    '## S01 - Card',
    '',
    `- **Kind:** ${kind}`,
    `- **Scope:** ${scope}`,
    `- **Acceptance tests:** ${paths.map((path) => `\`${path}\``).join(', ')}`,
    ...more,
    '',
  ].join('\n');

const phaseText = (cardText = card(), header = [ASSERT]) => ['# P04', '', ...header, '', cardText].join('\n');

const rows = (text) => {
  const all = text.split('\n');
  if (all.at(-1) === '') all.pop();
  return all;
};

// One hunk that holds the lines between the unchanged head and tail of the file.
function hunk(path, then, now) {
  const before = rows(then);
  const after = rows(now);
  const most = Math.min(before.length, after.length);
  let head = 0;
  while (head < most && before[head] === after[head]) head += 1;
  let tail = 0;
  while (tail < most - head && before.at(-1 - tail) === after.at(-1 - tail)) tail += 1;
  const removed = before.slice(head, before.length - tail);
  const added = after.slice(head, after.length - tail);
  return [
    `--- a/${path}`,
    `+++ b/${path}`,
    `@@ -${head + 1},${removed.length} +${head + 1},${added.length} @@`,
    ...removed.map((row) => `-${row}`),
    ...added.map((row) => `+${row}`),
    '',
  ].join('\n');
}

const inside = (path, roots) => roots.some((root) => path === root || path.startsWith(`${root}/`));

// A port over plain objects. `base` and `now` hold the test files at the base commit and in the working tree; a file of
// `now` that `base` lacks is untracked.
function fakePort({ plan = planText(), phase = phaseText(), base = {}, now = base, ignoreCase = false } = {}) {
  const files = { ...now, ...(plan === null ? {} : { [PLAN]: plan }), ...(phase === null ? {} : { [PHASE]: phase }) };
  const fold = (path) => (ignoreCase ? path.toLowerCase() : path);
  const under = (path, paths) => inside(fold(path), paths.map(fold));
  const tracked = (paths) => Object.keys(base).filter((path) => under(path, paths) && base[path] !== now[path]);
  const diffed = [];
  const bases = new Set();
  return {
    diffed,
    bases,
    read: (path) => files[path] ?? null,
    phaseFiles: () => (phase === null ? ['plan.md'] : ['plan.md', 'phase-04.md']),
    untracked: (paths) => Object.keys(now).filter((path) => under(path, paths) && !(path in base)),
    changedNames: (rev, paths) => {
      bases.add(rev);
      return tracked(paths);
    },
    diff: (rev, paths) => {
      diffed.push(paths);
      return tracked(paths)
        .map((path) => hunk(path, base[path], now[path] ?? ''))
        .join('');
    },
    namesAt: (rev, paths) => Object.keys(base).filter((path) => paths.map(fold).includes(fold(path))),
    textAt: (rev, path) => base[path] ?? null,
    files: () => Object.keys(now),
    ignoresCase: () => ignoreCase,
  };
}

const check = (options) => oracleEdit(['check', 'calc', 'S01'], fakePort(options));
const retry = (options, ...rest) => oracleEdit(['retry', 'calc', 'S01', ...rest], fakePort(options));
const out = (code, ...lines) => ({ code, stdout: lines.map((line) => `${line}\n`).join(''), stderr: '' });
const pass = (scope) => out(0, `Oracle edit check: pass (${scope})`);
const fail = (...misses) => out(1, ...misses.map((miss) => `Oracle edit check: fail - ${miss}`));
const stop = (reason) => out(3, `Oracle edit stopped: ${reason}`);

const BEFORE = 'const x = 1;\nassert.ok(x);\n';
const EDITED = 'const x = 2;\nassert.ok(x);\n';
const WEAKER = 'const x = 1;\nassert.ok(!x);\n';

test('a wrong argument list of either verb gives the usage', () => {
  const bad = [
    [],
    ['check'],
    ['check', 'calc'],
    ['check', 'calc', 'S1'],
    ['check', 'calc', 'xS01'],
    ['check', 'calc', 'S01x'],
    ['check', 'calc', 'S01', 'more'],
    ['run', 'calc', 'S01'],
    ['retry', 'calc'],
    ['retry', 'calc', 'S1'],
    ['retry', 'calc', 'S01', '--miss'],
    ['retry', 'calc', 'S01', '--miss', '  '],
    ['retry', 'calc', 'S01', '--other', 'x'],
    ['retry', 'calc', 'S01', '--miss', 'x', 'y'],
  ];
  for (const args of bad) {
    assert.deepEqual(oracleEdit(args, {}), { code: 2, stdout: '', stderr: USAGE }, args.join(' '));
  }
});

test('each stop line', () => {
  assert.deepEqual(check({ plan: null }), stop(`missing ${PLAN}`));
  const unreadable = {
    read: () => {
      throw new Error('denied');
    },
  };
  assert.deepEqual(oracleEdit(['check', 'calc', 'S01'], unreadable), stop(`missing ${PLAN}`));
  assert.deepEqual(check({ phase: null }), stop('no phase file'));
  assert.deepEqual(oracleEdit(['check', 'calc', 'S09'], fakePort()), stop('no Card S09'));
  const other = stop('S01 is not a fixture, regression, or call test-fix Card');
  assert.deepEqual(check({ phase: phaseText(card({ kind: 'build' })) }), other);
  assert.deepEqual(check({ phase: phaseText(card({ scope: 'assertion' })) }), other);
  assert.deepEqual(check({ plan: planText({ oracle: null }) }), stop('no Oracle line'));
  assert.deepEqual(retry({}), stop('no miss for S01'));
});

test('every error but a stop passes through', () => {
  const port = fakePort();
  port.changedNames = () => {
    throw new Error('fatal: bad object');
  };
  assert.throws(() => oracleEdit(['check', 'calc', 'S01'], port), /fatal: bad object/);
});

test('a missing assert line is an error for each scope that needs one', () => {
  for (const scope of ['fixture', 'call', 'move']) {
    assert.throws(() => check({ phase: phaseText(card({ scope }), []) }), /no assert line in the phase header/, scope);
  }
});

test('the small lane compares with HEAD, any other with the locked commit', () => {
  for (const [lane, expected] of [
    ['small', 'HEAD'],
    ['standard', LOCK],
  ]) {
    const port = fakePort({ plan: planText({ lane }) });
    oracleEdit(['check', 'calc', 'S01'], port);
    assert.deepEqual([...port.bases], [expected], lane);
  }
});

test('a fixture edit passes and misses', () => {
  assert.deepEqual(check({ base: { [A]: BEFORE }, now: { [A]: EDITED } }), pass('fixture'));
  assert.deepEqual(
    check({ base: { [A]: BEFORE }, now: { [A]: WEAKER } }),
    fail(`${A}:2 assert line changed`, `${A}:2 assert line changed`),
  );
});

test('a regression edit passes and misses', () => {
  const phase = phaseText(card({ scope: 'regression', more: ['- **Adds:** R1-01'] }), []);
  assert.deepEqual(check({ phase, now: { [A]: "test('[R1-01] a');\n" } }), pass('regression'));
  assert.deepEqual(check({ phase, now: { [A]: 'const x = 1;\n' } }), fail('R1-01 has no new case'));
});

test('a call edit passes and misses', () => {
  const calls = ['- **Changed calls:**', '  - src/x.mjs: $sum(a) -> $sum({ a })'];
  const phase = phaseText(card({ scope: 'call', more: calls }));
  assert.deepEqual(
    check({ phase, base: { [A]: 'const x = $sum(1);\n' }, now: { [A]: 'const x = $sum({ a: 1 });\n' } }),
    pass('call'),
  );
  assert.deepEqual(
    check({ phase, base: { [A]: 'const x = 1;\n' }, now: { [A]: 'const x = 2;\n' } }),
    fail(`${A} calls no changed function`),
  );
});

test('a move edit passes, and misses with a side that is missing', () => {
  const moves = ['- **Moves:**', `  - ${A} -> ${UNIT}: moves R1-01; stays none`];
  const phase = phaseText(card({ scope: 'move', paths: [A, UNIT], more: moves }));
  const text = "test('[R1-01] a', () => {\n  assert.ok(1);\n});\n";
  const options = { phase, base: { [A]: text } };
  assert.deepEqual(check({ ...options, now: { [UNIT]: text } }), pass('move'));
  assert.deepEqual(check({ ...options, now: {} }), fail(`no case of R1-01 in ${UNIT}`));
});

test('a new file is read line by line, with or without a final newline', () => {
  const phase = phaseText(card({ paths: ['tests/acceptance/new'] }), ['  - assert: `.*`']);
  const now = { 'tests/acceptance/new/a.txt': 'one\r\ntwo\n\n', 'tests/acceptance/new/b.txt': 'one\ntwo' };
  const places = ['a.txt:1', 'a.txt:2', 'a.txt:3', 'b.txt:1', 'b.txt:2'];
  assert.deepEqual(
    check({ phase, now }),
    fail(...places.map((place) => `tests/acceptance/new/${place} assert line changed`)),
  );
});

test('a Card path in another letter case matches only where the repository ignores case', () => {
  const options = {
    phase: phaseText(card({ paths: ['tests/Acceptance'] })),
    base: { [A]: BEFORE },
    now: { [A]: EDITED },
  };
  assert.deepEqual(check({ ...options, ignoreCase: true }), pass('fixture'));
  assert.deepEqual(check(options), fail(`${A} outside the Card's Acceptance tests`));
});

test('a Card with no path asks for no diff', () => {
  const port = fakePort({ phase: phaseText(card({ paths: [] })) });
  assert.deepEqual(oracleEdit(['check', 'calc', 'S01'], port), pass('fixture'));
  assert.deepEqual(port.diffed, []);
});

test('retry answers keep for a tag miss and restore for any other', () => {
  const phase = phaseText(card({ scope: 'regression', more: ['- **Adds:** R1-01'] }), []);
  const options = { phase, now: { [A]: 'const x = 1;\n' } };
  assert.deepEqual(
    retry(options, '--miss', 'lint: x'),
    out(0, 'Retry: keep', 'Tag retry: S01 - R1-01 has no new case; lint: x'),
  );
  assert.deepEqual(
    retry(options, '--miss', 'a test fails'),
    out(0, 'Retry: restore', 'Repair retry: S01 - R1-01 has no new case; a test fails'),
  );
});

test('retry gives none after a retry and for a removed assert line', () => {
  const retried = phaseText(card({ more: ['- **Repair retry:** done'] }));
  assert.deepEqual(retry({ phase: retried }), out(1, 'Retry: none - S01 already had its retry'));
  assert.deepEqual(
    retry({ base: { [A]: BEFORE }, now: { [A]: WEAKER } }),
    out(1, `Retry: none - locked assertion line changed: ${A}:2`),
  );
});

test('retry counts a removed assert line outside the paths of the Card', () => {
  const options = { phase: phaseText(card({ paths: [B] })), base: { [A]: BEFORE }, now: { [A]: 'const x = 1;\n' } };
  assert.deepEqual(check(options), fail(`${A} outside the Card's Acceptance tests`));
  assert.deepEqual(retry(options), out(1, `Retry: none - locked assertion line changed: ${A}:2`));
});

// A port whose required read of `bad` fails with the error of the file system, as a dangling link or a file deleted
// after the listing does.
function failingRead(options, bad) {
  const port = fakePort(options);
  const read = port.read;
  port.read = (path, opts) => {
    if (path === bad && opts?.required) throw new Error(`ENOENT: no such file, open '${path}'`);
    return read(path, opts);
  };
  return port;
}

test('an error of a required read of the phase file passes through, for check and retry', () => {
  for (const args of [
    ['check', 'calc', 'S01'],
    ['retry', 'calc', 'S01'],
  ]) {
    const port = failingRead({}, PHASE);
    assert.throws(() => oracleEdit(args, port), /ENOENT: no such file, open '.*phase-04\.md'/, args.join(' '));
  }
});

test('an error of a required read of an untracked file passes through, for check and retry', () => {
  for (const args of [
    ['check', 'calc', 'S01'],
    ['retry', 'calc', 'S01'],
  ]) {
    const port = failingRead({ now: { [A]: EDITED } }, A);
    assert.throws(
      () => oracleEdit(args, port),
      /ENOENT: no such file, open 'tests\/acceptance\/a\.test\.mjs'/,
      args.join(' '),
    );
  }
});

const C = 'tests/acceptance/A.test.mjs';
const caseOf = (id, value = 1) => `test('[${id}] a', () => {\n  assert.ok(${value});\n});\n`;
const moveCard = (stays) =>
  phaseText(
    card({
      scope: 'move',
      paths: [A, UNIT],
      more: ['- **Moves:**', `  - ${A} -> ${UNIT}: moves R1-01; stays ${stays}`],
    }),
  );
const run = (port) => oracleEdit(['check', 'calc', 'S01'], port);

test('a new file at the old path of a move Card holds added lines', () => {
  const now = { [A]: 'const y = 1;\n', [UNIT]: caseOf('R1-01') };
  assert.ok(check({ phase: moveCard('none'), now }).stdout.includes(`fail - ${A}:1 line added\n`));
});

test('a moved file is read under the listed name, and the exact name goes first', () => {
  const base = { [A]: caseOf('R1-01') + caseOf('R1-02') };
  const renamed = { phase: moveCard('R1-02'), base, now: { [C]: caseOf('R1-02', 2), [UNIT]: caseOf('R1-01') } };
  assert.ok(check({ ...renamed, ignoreCase: true }).stdout.includes(`case of R1-02 changed in ${A}`));

  const port = fakePort({
    phase: moveCard('R1-02'),
    base,
    now: { [A]: caseOf('R1-02'), [UNIT]: caseOf('R1-01') },
    ignoreCase: true,
  });
  const listed = port.files();
  port.files = () => [C, ...listed];
  assert.deepEqual(run(port), pass('move'));
});

test('the base is asked only for files that it holds', () => {
  const port = fakePort({ phase: moveCard('none'), base: { [A]: caseOf('R1-01') }, now: { [UNIT]: caseOf('R1-01') } });
  const textAt = port.textAt;
  port.textAt = (rev, path) => {
    assert.equal(typeof path, 'string');
    return textAt(rev, path);
  };
  assert.deepEqual(run(port), pass('move'));
});

test('a call Card finds a changed name on either side, also when a side has no file', () => {
  const phase = phaseText(
    card({ scope: 'call', more: ['- **Changed calls:**', '  - src/x.mjs: $sum(a) -> $sum({ a })'] }),
  );
  const uses = 'const x = $sum(1);\n';
  const plain = 'const x = 1;\n';
  assert.deepEqual(check({ phase, base: { [A]: uses }, now: { [A]: plain } }), pass('call'));
  assert.deepEqual(check({ phase, base: { [A]: plain }, now: { [A]: uses } }), pass('call'));
  assert.deepEqual(check({ phase, base: { [A]: uses }, now: {} }), pass('call'));
  assert.deepEqual(check({ phase, now: { [A]: uses } }), fail(`${A} is a new file`));
});

test('a fixture edit needs no whole file text of the base', () => {
  const port = fakePort({ base: { [A]: BEFORE }, now: { [A]: EDITED } });
  port.textAt = () => {
    throw new Error('not needed');
  };
  assert.deepEqual(run(port), pass('fixture'));
});

test('the phase file is the last one named phase-<n>.md', () => {
  const read = (names) => {
    const port = fakePort();
    port.phaseFiles = () => names;
    return run(port);
  };
  assert.deepEqual(read(['phase-04.md', 'phase-03.md']), pass('fixture'));
  assert.deepEqual(read(['phase-04.md', 'phase-05.md.bak', 'x-phase-09.md']), pass('fixture'));
});

test('only a line of the Plan that starts with its key is read', () => {
  const noted = ['see - Oracle: `not/this`', 'see - Lane: small', 'see - Tests locked: `fffffff`', planText()].join(
    '\n',
  );
  const port = fakePort({ plan: noted, base: { [A]: BEFORE }, now: { [A]: EDITED } });
  assert.deepEqual(run(port), pass('fixture'));
  assert.deepEqual([...port.bases], [LOCK]);
  assert.deepEqual(check({ plan: 'see - Oracle: `tests`\n' }), stop('no Oracle line'));
});

test('a Plan without a Lane or a lock compares with HEAD', () => {
  const port = fakePort({ plan: `- Oracle: \`${ORACLE}\`\n` });
  assert.deepEqual(run(port), pass('fixture'));
  assert.deepEqual([...port.bases], ['HEAD']);
});

test('the phase header ends at the first Card heading line', () => {
  const titled = ['# P04 (see ## S07 notes)', '', ASSERT, '', card()].join('\n');
  assert.deepEqual(check({ phase: titled }), pass('fixture'));
  assert.throws(() => check({ phase: phaseText(card({ more: [ASSERT] }), []) }), /no assert line/);
});

test('an assert line counts only as a whole header line', () => {
  assert.deepEqual(check({ phase: phaseText(card(), ['see  - assert: `zzz`', `${ASSERT}  `]) }), pass('fixture'));
  assert.deepEqual(
    check({
      phase: phaseText(card(), ['see  - assert: `zzz`', ASSERT]),
      base: { [A]: BEFORE },
      now: { [A]: WEAKER },
    }).code,
    1,
  );
  assert.throws(() => check({ phase: phaseText(card(), [`${ASSERT} junk`]) }), /no assert line/);
});

test('retry does not read a new file outside the paths of the Card', () => {
  const options = { phase: phaseText(card({ paths: [B] })), now: { [A]: EDITED } };
  const port = failingRead(options, A);
  assert.deepEqual(
    oracleEdit(['retry', 'calc', 'S01'], port),
    out(0, 'Retry: restore', `Repair retry: S01 - ${A} outside the Card's Acceptance tests`),
  );
});
