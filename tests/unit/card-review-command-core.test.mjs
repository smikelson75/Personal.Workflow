import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardReview } from '../../core/skills/work-planner/scripts/card-review-command-core.mjs';

const PLAN = '.workflow/plans/calc/plan.md';
const PHASE = '.workflow/plans/calc/phase-02.md';
const SPEC = '.workflow/specs/calc-spec.md';
const REPORT = 'report.txt';
const USAGE = /^usage: node card-review\.mjs <report .*\n {7}node card-review\.mjs old <slug> <PNN> \[--setup\]\n$/;

const planText = (rows = [['S01', 'planned']], lane) =>
  [
    '# plan',
    ...(lane ? [`- Lane: ${lane}`] : []),
    '',
    '## P02 slices',
    '',
    ...rows.map(([id, status]) => `| ${id} | work | ${status} |`),
    '',
  ].join('\n');

const card = (id, { kind = 'build', extra = [] } = {}) => [
  `## ${id} - work`,
  '',
  `- **Kind:** ${kind}`,
  '- **Depends on:** none',
  '- **Files:** edit `src/a.mjs`',
  '- **Patterns:** `src/b.mjs:1 - header`',
  '- **Decisions:**',
  '  - Print the total once.',
  ...extra,
  '',
];

const phaseText = ({ header = [], cards = [card('S01')] } = {}) =>
  ['# P02 - work', '', ...header, '', ...cards.flat()].join('\n');

const WHOLE_HEADER = [
  '- **Planning sweeps:**',
  '  - Locked tests: none',
  '  - Sibling rules: none',
  '  - Path case: none',
];
const checkLine = (ids, unresolved = 0) =>
  `- **Card Check:** ${ids.length} Cards checked (${ids.join(', ')}); 0 faults fixed (none); ${unresolved} unresolved`;

// A port over plain objects; `calls` lists the Git and lint members used.
function fakePort({ files = {}, state = '', spec = 'abc', lint = null, outcome, facts, map = [] } = {}) {
  const all = {
    [PLAN]: planText(),
    [PHASE]: phaseText(),
    [SPEC]: 'The total is printed once.\n',
    'src/a.mjs': 'a',
    'src/b.mjs': 'b',
    ...files,
  };
  const port = {
    calls: [],
    saved: state,
    spec,
    files: all,
    read: (path) => all[path] ?? null,
    exists: (path) => all[path] !== undefined && all[path] !== null,
    digest: (text) => `d:${text}`,
    fileDigest: (path) => (all[path] === undefined || all[path] === null ? null : `f:${all[path]}`),
    readState: () => port.saved,
    writeState: (slug, phase, text) => {
      port.saved = text;
    },
    slowTests: () => ({ entries: [], oracles: [] }),
    specCommit: () => port.spec,
    ignoresCase: () => false,
    lintSetup: () => lint,
    oldLint: (paths, options) => {
      port.calls.push(['oldLint', paths, options]);
      return outcome ?? { entries: [] };
    },
    expand: (paths) => paths,
    moduleFacts: () => facts ?? { hits: [], unread: [] },
    mapProblems: () => map,
  };
  return port;
}

const run = (port, ...args) => cardReview(args, port);
const report = (port, text, ...ids) => {
  port.files[REPORT] = text;
  return run(port, 'report', 'calc', 'P02', REPORT, ...(ids.length > 0 ? ids : ['S01']));
};
const out = (code, ...lines) => ({ code, stdout: lines.map((line) => `${line}\n`).join(''), stderr: '' });
const FAULT =
  'Fault: S01 Decisions - card: "Print the total" - spec: .workflow/specs/calc-spec.md line 1 "printed once" - x';

test('wrong arguments of every verb print the usage', () => {
  const cases = [
    [],
    ['nope', 'calc', 'P02'],
    ['due', 'calc'],
    ['due', 'Calc', 'P02'],
    ['ready', 'calc', 'P2'],
    ['ready', 'calc', 'P02', '--setup', '--setup'],
    ['old', 'calc', 'P02', '--other'],
    ['record', 'calc', 'P02'],
    ['record', 'calc', 'P02', 'X1'],
    ['report', 'calc', 'P02'],
    ['report', 'calc', 'P02', REPORT],
    ['report', 'calc', 'P02', REPORT, 'S01', 'S02', '--recheck'],
  ];
  for (const args of cases) {
    const result = cardReview(args, fakePort());
    assert.equal(result.code, 2, args.join(' '));
    assert.equal(result.stdout, '');
    assert.match(result.stderr, USAGE);
  }
});

test('report and record stop on a missing file or Card', () => {
  const stop = (port, args, text) => assert.deepEqual(run(port, ...args), out(3, `card-review: ${text}`));
  const args = ['report', 'calc', 'P02', REPORT, 'S01'];
  stop(fakePort({ files: { [PHASE]: null } }), args, `no phase file ${PHASE}`);
  stop(fakePort({ files: { [SPEC]: null } }), args, `no spec file ${SPEC}`);
  stop(fakePort(), ['report', 'calc', 'P02', REPORT, 'S09'], `no Card S09 in ${PHASE}`);
  stop(fakePort(), args, `no report file ${REPORT}`);
  stop(fakePort({ files: { [PHASE]: null } }), ['record', 'calc', 'P02', 'S01'], `no phase file ${PHASE}`);
  stop(fakePort(), ['record', 'calc', 'P02', 'S09'], `no Card S09 in ${PHASE}`);
  stop(fakePort(), ['record', 'calc', 'P02', 'S01'], 'no usable report for calc P02');
});

test('due, ready and old stop without slices or a Card', () => {
  for (const verb of ['due', 'ready', 'old']) {
    const lint = { addon: 'x' };
    assert.deepEqual(
      run(fakePort({ lint, files: { [PLAN]: null } }), verb, 'calc', 'P02'),
      out(3, `card-review: no P02 slices in ${PLAN}`),
    );
    assert.deepEqual(
      run(fakePort({ lint, files: { [PHASE]: null } }), verb, 'calc', 'P02'),
      out(3, `card-review: no Card S01 in ${PHASE}`),
    );
  }
  assert.deepEqual(
    run(fakePort(), 'ready', 'calc', 'P02', '--setup'),
    out(3, 'card-review: no planned Card in calc P02'),
  );
});

test('a usable report prints its findings and saves the checked Cards', () => {
  const port = fakePort();
  assert.deepEqual(report(port, `Checked: S01\n${FAULT}\n`), out(0, FAULT));
  const saved = JSON.parse(port.saved);
  assert.deepEqual(saved.findings, [FAULT]);
  assert.equal(saved.cards.S01.spec, 'abc');
  assert.deepEqual(saved.cards.S01.files, { 'src/a.mjs': 'f:a', 'src/b.mjs': 'f:b' });
  assert.ok(port.saved.endsWith('}\n'));
  assert.deepEqual(report(fakePort(), 'Checked: S01\nFaults: none\n'), out(0, 'Faults: none'));
});

test('a report quote from a file is read through the port, and a missing file is unusable', () => {
  const line = 'Fault: S01 Decisions - card: "Print the total" - file: src/c.mjs:1 "hello" - x';
  assert.deepEqual(report(fakePort({ files: { 'src/c.mjs': 'hello\r\n' } }), `Checked: S01\n${line}\n`), out(0, line));
  assert.deepEqual(
    report(fakePort(), `Checked: S01\n${line}\n`),
    out(1, 'Card Check report unusable: quote not in src/c.mjs: "hello"'),
  );
});

test('an unusable report saves nothing', () => {
  const port = fakePort();
  assert.deepEqual(report(port, 'Faults: none\n'), out(1, 'Card Check report unusable: no Checked: line'));
  assert.equal(port.saved, '');
});

test('--recheck labels each line with the Card', () => {
  const port = fakePort();
  port.files[REPORT] = 'Checked: S01\nFaults: none\n';
  assert.deepEqual(run(port, 'report', 'calc', 'P02', REPORT, 'S01', '--recheck'), out(0, 'Recheck: S01 - no fault'));
});

test('due lists a Card when its text, spec, or named file changed', () => {
  const due = (port) => run(port, 'due', 'calc', 'P02').stdout;
  const port = fakePort();
  assert.equal(due(port), 'Check due: S01\n');
  report(port, 'Checked: S01\nFaults: none\n');
  assert.equal(due(port), 'Check due: none\n');

  port.files['src/b.mjs'] = 'changed';
  assert.equal(due(port), 'Check due: S01\n');
  assert.deepEqual(run(port, 'record', 'calc', 'P02', 'S01'), out(0, 'Recorded: S01'));
  assert.equal(due(port), 'Check due: none\n');

  port.spec = 'def';
  assert.equal(due(port), 'Check due: S01\n');
  run(port, 'record', 'calc', 'P02', 'S01');

  port.files[PHASE] = phaseText().replace('total once', 'total twice');
  assert.equal(due(port), 'Check due: S01\n');
});

test('due prints Unresolved lines with the saved faults of a disputed Card', () => {
  const header = [checkLine(['S01'], 2), '  - S01: disputed - no', '  - S01: contradiction - a vs b'];
  const port = fakePort({ files: { [PHASE]: phaseText({ header }) } });
  report(port, `Checked: S01\n${FAULT}\n`);
  assert.deepEqual(
    run(port, 'due', 'calc', 'P02'),
    out(0, 'Check due: none', 'Unresolved: S01: disputed - no', FAULT, 'Unresolved: S01: contradiction - a vs b'),
  );
});

const readyPort = (options = {}, header = [...WHOLE_HEADER, checkLine(['S01'])]) => {
  const port = fakePort({ ...options, files: { [PHASE]: phaseText({ header }), ...options.files } });
  report(port, 'Checked: S01\nFaults: none\n');
  return port;
};
const WIDE_HEADER = ['- **Modules:**', '  - Made private: none', '  - Split: none', '  - Wide, not split: none'];

test('ready with no problem prints the presented Cards', () => {
  const port = readyPort({}, [...WHOLE_HEADER, ...WIDE_HEADER, checkLine(['S01'])]);
  assert.deepEqual(run(port, 'ready', 'calc', 'P02'), out(0, 'Checkpoint ready: S01'));
});

test('ready prints a problem of each source', () => {
  const header = [...WIDE_HEADER];
  const port = fakePort({
    lint: { addon: 'x' },
    outcome: { entries: [{ path: 'src/a.mjs', line: 3, rules: 'r', text: 'bad' }] },
    facts: { hits: [], unread: [] },
    map: ['Product Map: missing'],
    files: {
      [PHASE]: phaseText({ header, cards: [card('S01', { kind: 'test-fix', extra: ['- **Scope:** move'] })] }),
    },
  });
  const result = run(port, 'ready', 'calc', 'P02');
  assert.equal(result.code, 1);
  for (const start of ['Planning sweeps:', 'Moves:', 'Old lint errors:', 'Card Check:', 'Product Map:']) {
    assert.ok(result.stdout.includes(`\n${start}`) || result.stdout.startsWith(start), start);
  }
  assert.ok(result.stdout.includes('Card Check: S01 has no saved check of its current text\n'));
});

test('ready prints Walking skeleton and Modules problems, and a module stop', () => {
  const skeleton = card('S01').with(0, '## S01 - Walking skeleton: x');
  const port = readyPort({ files: { [PLAN]: planText([['S01', 'planned']], 'small') } });
  port.files[PHASE] = phaseText({ header: [...WHOLE_HEADER, checkLine(['S01'])], cards: [skeleton] });
  const result = run(port, 'ready', 'calc', 'P02');
  assert.ok(result.stdout.includes('Walking skeleton: the small lane has none\n'), result.stdout);
  assert.ok(result.stdout.includes('Modules:'), result.stdout);
  assert.deepEqual(
    run(fakePort({ facts: { stopped: 'git ls-files failed' } }), 'ready', 'calc', 'P02'),
    out(3, 'card-review: git ls-files failed'),
  );
});

test('a contradiction sub-bullet is checked against the lines read through the port', () => {
  const header = [
    ...WHOLE_HEADER,
    ...WIDE_HEADER,
    checkLine(['S01'], 1),
    '  - S01: contradiction - src/a.mjs:1 "a" vs src/none.mjs:1 "b"',
  ];
  assert.deepEqual(
    run(readyPort({}, header), 'ready', 'calc', 'P02'),
    out(1, 'Card Check: quote not at src/none.mjs:1'),
  );
});

test('--setup presents only the setup Cards and skips the build checks', () => {
  const files = {
    [PLAN]: planText([
      ['S01', 'planned'],
      ['S02', 'planned'],
    ]),
    [PHASE]: phaseText({ header: [checkLine(['S02'])], cards: [card('S01'), card('S02', { kind: 'setup' })] }),
  };
  const port = fakePort({ files, facts: { stopped: 'never asked' } });
  assert.equal(run(port, 'due', 'calc', 'P02', '--setup').stdout, 'Check due: S02\n');
  report(port, 'Checked: S02\nFaults: none\n', 'S02');
  assert.deepEqual(run(port, 'ready', 'calc', 'P02', '--setup'), out(0, 'Checkpoint ready: S02'));
});

const ENTRY = { path: 'src/a.mjs', line: 3, rules: 'r', text: 'bad', automatic: true };

test('old without a Lint Config prints nothing and runs no lint', () => {
  const port = fakePort();
  assert.deepEqual(run(port, 'old', 'calc', 'P02'), out(0));
  assert.deepEqual(port.calls, []);
});

test('old with a Lint Config prints each old error and who edits the file', () => {
  const port = fakePort({ lint: { addon: 'x' }, outcome: { entries: [ENTRY] } });
  assert.deepEqual(
    run(port, 'old', 'calc', 'P02'),
    out(0, 'Old lint error: src/a.mjs:3 r - bad (automatic) - edited by S01', 'Old lint checked: 1 errors in 1 files'),
  );
  assert.deepEqual(port.calls, [['oldLint', ['src/a.mjs'], { automatic: true }]]);
});

test('old leaves out an error that an approved Card already takes', () => {
  const taker = card('S02', { extra: ['- **Old lint fixes:**', '  - src/a.mjs:3 r - bad'] });
  const port = fakePort({
    lint: { addon: 'x' },
    outcome: { entries: [ENTRY] },
    files: {
      [PLAN]: planText([
        ['S01', 'planned'],
        ['S02', 'ready'],
      ]),
      [PHASE]: phaseText({ cards: [card('S01'), taker] }),
    },
  });
  assert.deepEqual(run(port, 'old', 'calc', 'P02'), out(0, 'Old lint checked: 0 errors in 0 files'));
});

test('a lint stop ends old and ready', () => {
  const options = { lint: { addon: 'x' }, outcome: { stopped: 'broken', addon: 'x' } };
  for (const verb of ['old', 'ready']) {
    assert.deepEqual(
      run(fakePort(options), verb, 'calc', 'P02'),
      out(3, 'Lint stopped: broken', 'Continue: run /x in a fresh Conversation.'),
    );
  }
});

test('a slug, Phase, or Card id that is only partly right prints the usage', () => {
  const cases = [
    ['due'],
    ['due', 'calc!', 'P02'],
    ['due', 'calc', 'XP02'],
    ['due', 'calc', 'P02x'],
    ['record', 'calc', 'P02', 'XS01'],
    ['record', 'calc', 'P02', 'S01x'],
    ['record', 'calc', 'P02', 'S01', 'X1'],
    ['report', 'Calc', 'P02', REPORT, 'S01'],
    ['nope', 'calc', 'P02', REPORT, 'S01'],
  ];
  for (const args of cases) assert.equal(cardReview(args, fakePort()).code, 2, args.join(' '));
});

test('a required file that cannot be read shows the error of the read', () => {
  const unreadable = (path, args) => {
    const port = fakePort({ files: { [REPORT]: 'Checked: S01\nFaults: none\n' } });
    const { read } = port;
    port.read = (file, options) => {
      if (options?.required && file === path) throw new Error(`cannot read ${file}`);
      return read(file);
    };
    assert.throws(() => run(port, ...args), new RegExp(`cannot read ${path}`), `${args[0]} ${path}`);
  };
  const reportArgs = ['report', 'calc', 'P02', REPORT, 'S01'];
  for (const path of [PHASE, SPEC, REPORT]) unreadable(path, reportArgs);
  for (const path of [PLAN, PHASE]) unreadable(path, ['due', 'calc', 'P02']);
  unreadable(PHASE, ['record', 'calc', 'P02', 'S01']);
});

const SECOND = FAULT.replace('Decisions', 'Goal').replace('- x', '- y');

test('a report prints each finding on its own line, also on a recheck', () => {
  const text = `Checked: S01\n${FAULT}\n${SECOND}\n`;
  assert.deepEqual(report(fakePort(), text), out(0, FAULT, SECOND));
  const port = fakePort({ files: { [REPORT]: text } });
  assert.deepEqual(
    run(port, 'report', 'calc', 'P02', REPORT, 'S01', '--recheck'),
    out(0, `Recheck: S01 - ${FAULT}`, `Recheck: S01 - ${SECOND}`),
  );
});

test('a carriage return inside a line stays part of the line', () => {
  const line = 'Fault: S01 Decisions - card: "Print the total" - file: src/c.mjs:1 "ab" - x';
  assert.equal(report(fakePort({ files: { 'src/c.mjs': 'a\rb\n' } }), `Checked: S01\n${line}\n`).code, 1);
});

test('--setup presents only a Card whose Kind line says setup', () => {
  const ids = ['S01', 'S02', 'S03', 'S04'];
  const cards = [
    card('S01', { kind: 'setup ' }),
    card('S02', { kind: ' setup' }),
    card('S03', { kind: 'setup-check' }),
    card('S04', { extra: ['  - **Kind:** setup'] }),
  ];
  const files = { [PLAN]: planText(ids.map((id) => [id, 'planned'])), [PHASE]: phaseText({ cards }) };
  assert.deepEqual(run(fakePort({ files }), 'due', 'calc', 'P02', '--setup'), out(0, 'Check due: S01, S02'));
});

test('due prints only the saved faults of the disputed Card, and only for a dispute', () => {
  const files = {
    [PLAN]: planText([
      ['S01', 'planned'],
      ['S02', 'planned'],
    ]),
    [PHASE]: phaseText({
      header: [checkLine(['S01', 'S02'], 2), '  - S02: disputed - no', '  - S02: contradiction - S01: disputed'],
      cards: [card('S01'), card('S02')],
    }),
  };
  const port = fakePort({ files });
  const other = FAULT.replace('S01', 'S02');
  report(port, `Checked: S01, S02\n${FAULT}\n${other}\n`, 'S01', 'S02');
  assert.deepEqual(
    run(port, 'due', 'calc', 'P02'),
    out(
      0,
      'Check due: none',
      'Unresolved: S02: disputed - no',
      other,
      'Unresolved: S02: contradiction - S01: disputed',
    ),
  );
});

test('record saves no new finding under the slug and Phase, and names each Card', () => {
  const files = { [PHASE]: phaseText({ cards: [card('S01'), card('S02')] }) };
  const port = fakePort({ files });
  report(port, `Checked: S01\n${FAULT}\n`);
  const written = [];
  const { writeState } = port;
  port.writeState = (slug, phase, text) => {
    written.push([slug, phase]);
    writeState(slug, phase, text);
  };
  assert.deepEqual(run(port, 'record', 'calc', 'P02', 'S01', 'S02'), out(0, 'Recorded: S01, S02'));
  assert.deepEqual(written, [['calc', 'P02']]);
  assert.deepEqual(JSON.parse(port.saved).findings, []);
});

const skeletonProblems = (laneLine) => {
  const skeleton = card('S01').with(0, '## S01 - Walking skeleton: x');
  const files = {
    [PLAN]: planText().replace('# plan', `# plan\n${laneLine}`),
    [PHASE]: phaseText({ cards: [skeleton] }),
  };
  return run(fakePort({ files }), 'ready', 'calc', 'P02').stdout.includes('Walking skeleton: the small lane has none');
};

test('ready reads the lane from the Lane line, with or without spaces', () => {
  assert.equal(skeletonProblems('- Lane:small'), true);
  assert.equal(skeletonProblems('- Lane:  small'), true);
  assert.equal(skeletonProblems('not the - Lane: small'), false);
});

const CASES = "test('[R1-1] adds', () => {});\n";
const moveLinesOf = ({ unit = 'tests/unit/a.test.mjs', slow } = {}) => {
  const old = 'tests/slow.test.mjs';
  const moveCard = [
    '## S01 - move',
    '- **Kind:** test-fix',
    '- **Scope:** move',
    '- **Depends on:** none',
    `- **Acceptance tests:** \`${old}\`, \`${unit}\``,
    '- **Restores:** R1-1',
    '- **Moves:**',
    `  - ${old} -> ${unit}: moves R1-1; stays none`,
    '',
  ];
  const port = fakePort({ files: { [PHASE]: phaseText({ cards: [moveCard] }), [old]: CASES, [unit]: CASES } });
  const oracles = [
    { slug: 'calc', paths: ['tests'] },
    { slug: 'other', paths: ['other'] },
  ];
  port.slowTests = () => ({ entries: [{ path: old, state: 'waiting', seconds: 1 }], oracles, ...slow });
  const lines = run(port, 'ready', 'calc', 'P02').stdout.split('\n');
  return lines.filter((line) => line.startsWith('Moves:') || line.startsWith('Move Cards:'));
};

test('ready accepts a move of a waiting file into a unit suite of the Product', () => {
  assert.deepEqual(moveLinesOf(), []);
});

test('a suite in the Oracle of another Product is no locked unit suite', () => {
  const unit = 'other/unit/a.test.mjs';
  assert.deepEqual(moveLinesOf({ unit }), [`Moves: S01: ${unit} is no locked unit suite`]);
});

test('a Slow Test List without entries has no waiting file', () => {
  assert.deepEqual(moveLinesOf({ slow: { entries: undefined } }), [
    'Moves: S01: tests/slow.test.mjs is not waiting in the Slow Test List',
  ]);
});

const AUTO = ['- **Pre-fix:** abc1234'];
const editing = (id, path, { kind = 'build', extra = [] } = {}) =>
  card(id, { kind, extra }).with(4, `- **Files:** edit \`${path}\``);
const planned = (...ids) => planText(ids.map((id) => [id, 'planned']));
const LINTED = { addon: 'x' };
const entryAt = (path, line = 3, over = {}) => ({ path, line, rules: 'r', text: 'bad', ...over });

test('a broken Lint Config stop names the command to rerun', () => {
  const options = { lint: LINTED, outcome: { stopped: 'broken', addon: null } };
  for (const verb of ['old', 'ready']) {
    assert.deepEqual(
      run(fakePort(options), verb, 'calc', 'P02'),
      out(3, 'Lint stopped: broken', 'Correct or delete lint.workflow.json, then rerun /work-planner calc.'),
    );
  }
});

test('old lints only the files that a Card edits, not those it creates or deletes, and no autonomous fix Card', () => {
  const cards = [
    card('S01').with(4, '- **Files:** edit `src/a.mjs`; create `src/new.mjs`; delete `src/gone.mjs`'),
    editing('S02', 'src/c.mjs'),
    editing('S03', 'src/auto.mjs', { kind: 'fix', extra: AUTO }),
  ];
  const files = { [PLAN]: planned('S01', 'S02', 'S03'), [PHASE]: phaseText({ cards }) };
  const port = fakePort({ lint: LINTED, files });
  run(port, 'old', 'calc', 'P02');
  assert.deepEqual(port.calls, [['oldLint', ['src/a.mjs', 'src/c.mjs'], { automatic: true }]]);
});

test('old names the editors of each file and counts the files', () => {
  const cards = [editing('S01', 'src/a.mjs'), editing('S02', 'src/c.mjs'), editing('S03', 'src/a.mjs')];
  const files = { [PLAN]: planned('S01', 'S02', 'S03'), [PHASE]: phaseText({ cards }) };
  const outcome = { entries: [entryAt('src/a.mjs'), entryAt('src/c.mjs', 4, { automatic: true })] };
  assert.deepEqual(
    run(fakePort({ lint: LINTED, outcome, files }), 'old', 'calc', 'P02'),
    out(
      0,
      'Old lint error: src/a.mjs:3 r - bad - edited by S01, S03',
      'Old lint error: src/c.mjs:4 r - bad (automatic) - edited by S02',
      'Old lint checked: 2 errors in 2 files',
    ),
  );
});

const FIXES = ['- **Old lint fixes:**', '  - src/a.mjs:3 r - bad'];
const oldChecked = (rows, extraPlan = []) => {
  const plan = [planText(rows), ...extraPlan].join('\n');
  const cards = [card('S01'), card('S02', { extra: FIXES })];
  const files = { [PLAN]: plan, [PHASE]: phaseText({ cards }) };
  return run(fakePort({ lint: LINTED, outcome: { entries: [ENTRY] }, files }), 'old', 'calc', 'P02').stdout;
};
const LEFT = /Old lint checked: 1 errors in 1 files\n$/;
const TAKEN = /^Old lint checked: 0 errors in 0 files\n$/;

test('old leaves out what a Card in progress or blocked takes, not what a planned Card names', () => {
  for (const status of ['in progress', 'blocked']) {
    assert.match(
      oldChecked([
        ['S01', 'planned'],
        ['S02', status],
      ]),
      TAKEN,
      status,
    );
  }
  assert.match(
    oldChecked([
      ['S01', 'planned'],
      ['S02', 'planned'],
    ]),
    LEFT,
  );
});

test('only the rows of the slice table of the Phase approve a Card', () => {
  const first = [['S01', 'planned']];
  const approves = (...lines) => TAKEN.test(oldChecked(first, lines));
  assert.equal(approves('|S02|work|ready|'), true);
  assert.equal(approves('|  S02  |  work  |  ready  |  '), true);
  assert.equal(approves('note | S02 | work | ready |'), false);
  assert.equal(approves('| S02 | work | ready | more'), false);
  assert.equal(approves('## P03 slices', '| S02 | work | ready |'), false);
});

test('the slice table is found with space after its heading and with CRLF line ends', () => {
  const rows = [
    ['S01', 'planned'],
    ['S02', 'ready'],
  ];
  const spaced = planText(rows).replace('## P02 slices', '## P02 slices  ');
  for (const plan of [spaced, planText(rows).replaceAll('\n', '\r\n')]) {
    const cards = [card('S01'), card('S02', { extra: FIXES })];
    const files = { [PLAN]: plan, [PHASE]: phaseText({ cards }) };
    const port = fakePort({ lint: LINTED, outcome: { entries: [ENTRY] }, files });
    assert.match(run(port, 'old', 'calc', 'P02').stdout, TAKEN);
  }
});

const lintLines = (cards, line, rows = cards.map((_, index) => `S0${index + 1}`)) => {
  const files = { [PLAN]: planned(...rows), [PHASE]: phaseText({ header: [`- **Old lint errors:** ${line}`], cards }) };
  const port = fakePort({ lint: LINTED, outcome: { entries: [entryAt('src/a.mjs')] }, files });
  return run(port, 'ready', 'calc', 'P02')
    .stdout.split('\n')
    .filter((text) => text.startsWith('Old lint errors:'));
};
const IN_CARDS = (id) => `1 in 1 files; in Cards: ${id} (1); cleanup Cards: none`;

test('ready reads the old lint fixes of each Card from that Card', () => {
  const cards = [editing('S01', 'src/c.mjs'), editing('S02', 'src/a.mjs', { extra: FIXES })];
  assert.deepEqual(lintLines(cards, IN_CARDS('S02')), []);
});

test('only a fix Card that restores a cleanup is a cleanup Card', () => {
  const only = (kind, restores) => [editing('S01', 'src/a.mjs', { kind, extra: [...restores, ...FIXES] })];
  const cleanup = '1 in 1 files; in Cards: none; cleanup Cards: S01 (src/a.mjs, 1)';
  assert.deepEqual(lintLines(only('fix', ['- **Restores:** cleanup - old lint']), cleanup), []);
  assert.deepEqual(lintLines(only('fix', ['- **Restores:** mutation']), IN_CARDS('S01')), []);
  assert.deepEqual(lintLines(only('fix', []), IN_CARDS('S01')), []);
  assert.deepEqual(lintLines(only('build', ['- **Restores:** cleanup - old lint']), IN_CARDS('S01')), []);
  assert.deepEqual(lintLines(only('build', []), IN_CARDS('S01')), []);
});

test('ready does not ask again for an error that an approved Card takes', () => {
  const cards = [editing('S01', 'src/a.mjs'), editing('S02', 'src/a.mjs', { extra: FIXES })];
  const files = {
    [PLAN]: planText([
      ['S01', 'planned'],
      ['S02', 'ready'],
    ]),
    [PHASE]: phaseText({ header: ['- **Old lint errors:** none'], cards }),
  };
  const port = fakePort({ lint: LINTED, outcome: { entries: [entryAt('src/a.mjs')] }, files });
  assert.ok(!run(port, 'ready', 'calc', 'P02').stdout.includes('Old lint errors:'));
});
