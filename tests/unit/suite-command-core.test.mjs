import { test } from 'node:test';
import assert from 'node:assert/strict';
import { passFiles, suiteCommand } from '../../core/skills/pull-work/scripts/suite-command-core.mjs';

const PLANS = '.workflow/plans';
const PLAN = `${PLANS}/calc/plan.md`;
const PHASE = `${PLANS}/calc/phase-04.md`;
const SUM = 'tests/calc/sum.test.mjs';
const TOTAL = 'tests/ledger/total.test.mjs';
const PARSER = 'tests/unit/parser.test.mjs';
const SUITE = `node --test ${SUM} ${PARSER} ${TOTAL}`;
const ID = ['R3', '01'].join('-');
const SUM_TITLE = `[${ID}] sum adds`;
const HEAD = '1234567890abcdef';
const USAGE = 'usage: node gate-suites.mjs run <slug> <PNN> | trace <slug> <PNN> | rerun <slug> <PNN> | landing\n';

const phaseText = ({
  suite = SUITE,
  run = '`node --test`; select `--test-name-pattern="<ids>"`',
  known,
  trace = ID,
} = {}) =>
  [
    '# P04 - work',
    '',
    '- **Harness:**',
    ...(run === null ? [] : [`  - run: ${run}`]),
    ...(known === undefined ? [] : ['- **Known failures:**', `  - \`${known}\` - owner P09`]),
    '- **Gate:**',
    ...(suite === null ? [] : [`  - suite: \`${suite}\``]),
    `  - traceability: ${trace}`,
    '',
  ].join('\n');

const planText = (oracle) => `# plan\n\n- Oracle: \`${oracle}\`\n\n## Phases\n\n| P04 | work | completed | R3 |\n`;

// One TAP text of `tests` as `[title, file, passed]`.
const tap = (tests) =>
  [
    'TAP version 13',
    ...tests.flatMap(([title, file, passed = true], index) => [
      `${passed ? 'ok' : 'not ok'} ${index + 1} - ${title}`,
      '  ---',
      `  location: '${file}:1:1'`,
      '  ...',
    ]),
    `1..${tests.length}`,
    '',
  ].join('\n');

const passing = {
  own: tap([
    [SUM_TITLE, SUM],
    ['parser reads', PARSER],
  ]),
  ledger: tap([['ledger total', TOTAL]]),
};

// A port over plain objects. `outcome(name, command)` gives the `{ status, text }` of each test start.
function fakePort({ phase = {}, files = {}, outcome, record, results = {}, ...overrides } = {}) {
  const texts = {
    [PLAN]: planText('tests/calc'),
    [`${PLANS}/ledger/plan.md`]: planText('tests/ledger'),
    [PHASE]: phaseText(phase),
    [SUM]: SUM_TITLE,
    [PARSER]: 'parser reads',
    [TOTAL]: 'ledger total',
    ...files,
  };
  const calls = [];
  const state = {
    record: record ?? { version: 2, mutation: null, suite: null, late: null },
    results: { ...results },
    started: [],
  };
  const port = {
    read: (path) => texts[path] ?? null,
    exists: (path) => texts[path] !== undefined,
    isDir: () => false,
    planSlugs: () => ['calc', 'ledger'],
    phaseFiles: () => ['phase-04.md', 'plan.md'],
    filesUnder: (entries) =>
      new Set(Object.keys(texts).filter((file) => entries.some((e) => file === e || file.startsWith(`${e}/`)))),
    expand: undefined,
    repositoryFiles: () => Object.keys(texts),
    insideRepository: (location) => (location && texts[location] !== undefined ? location : null),
    openResults: () => ({ gitPath: '.git/gate/calc-P04', head: HEAD }),
    resultsAt: () => ({ gitPath: '.git/gate/calc-P04', head: HEAD }),
    clearResults: () => {
      calls.push('clear');
      state.results = {};
    },
    tapNames: () => Object.keys(state.results).sort(),
    readResult: (slug, phaseId, name) => state.results[name] ?? null,
    start: (slug, phaseId, { command, name, append }) => {
      calls.push(`start ${name}`);
      state.started.push({ command, name, append });
      const fallback = { status: 0, text: name.startsWith('ledger') ? passing.ledger : passing.own };
      const { status, text } = outcome?.(name, command) ?? fallback;
      state.results[`${name}.tap`] = (append ? state.results[`${name}.tap`] : '') + text;
      return { status };
    },
    atRev: () => null,
    ignoresCase: () => false,
    fixLog: () => ({ commits: [] }),
    lateSince: () => ({ commits: [], completed: [] }),
    standing: () => (state.record.suite?.ended === true ? null : { sha: null, reason: 'other' }),
    recordedPhases: () => [{ slug: 'calc', phase: 'P04' }],
    modifiedProducts: () => ({ slugs: ['calc'] }),
    mainMerges: () => [],
    isAncestor: () => false,
    readRecord: () => structuredClone(state.record),
    writeRecord: (slug, phaseId, next) => {
      calls.push(`write ${next.suite === null ? 'null' : 'suite'}`);
      state.record = structuredClone(next);
    },
    cmd: false,
    reporter: 'tap',
    ...overrides,
  };
  return { port, state, calls };
}

const lines = (result) => result.stdout.split('\n').filter(Boolean);
const gate = (verb, options) => {
  const fake = fakePort(options);
  return { ...fake, result: suiteCommand([verb, 'calc', 'P04'], fake.port) };
};
const stopLine = (verb, options) => {
  const { result } = gate(verb, options);
  assert.equal(result.code, 3);
  return result.stdout;
};

// The outcome of a run in which `SUM_TITLE` fails in the full run, and also by itself when `alone` is false.
const sumFails =
  ({ alone = false } = {}) =>
  (name) => {
    if (name.startsWith('ledger')) return null;
    const passed = name.startsWith('alone') && alone;
    return { status: passed ? 0 : 1, text: tap([[SUM_TITLE, SUM, passed]]) };
  };

test('every usage error exits 2 with the usage on stderr and touches nothing', () => {
  const wrong = [
    [],
    ['nope'],
    ['run'],
    ['run', 'calc', 'P4'],
    ['run', 'Calc', 'P04'],
    ['trace', 'calc', 'P04', 'x'],
    ['rerun', 'calc'],
    ['landing', 'calc'],
    ['run', 'calc!', 'P04'],
    ['run', 'calc', 'P04x'],
    ['run', 'calc', 'xP04'],
    ['nope', 'calc', 'P04'],
  ];
  for (const args of wrong) {
    assert.deepEqual(suiteCommand(args, {}), { code: 2, stdout: '', stderr: USAGE }, args.join(' '));
  }
});

test('a run with no break plans first, clears the suite, and writes the record last', () => {
  const { result, state, calls } = gate('run');
  assert.deepEqual(result, {
    code: 0,
    stdout: 'Gate suites: full\nSuite: pass - 3 tests\nSuite results: .git/gate/calc-P04\n',
    stderr: '',
  });
  assert.deepEqual(calls, ['clear', 'write null', 'start own-1', 'start ledger-1', 'write suite']);
  assert.equal(state.record.suite.head, HEAD);
  assert.equal(state.record.suite.ended, true);
  assert.deepEqual(state.record.suite.files, [SUM, TOTAL, PARSER].sort());
});

test('a test that fails by itself too is a named break with its fix commits', () => {
  const commits = [
    { sha: 'aaaaaaaaaa', subject: 'docs(calc): start P04' },
    { sha: 'bbbbbbbbbb', subject: 'fix(calc): sum' },
  ];
  const { result, state } = gate('run', { outcome: sumFails(), fixLog: () => ({ commits }) });
  assert.equal(result.code, 1);
  assert.deepEqual(lines(result).slice(1), [
    'Suite: fail - 1 failing',
    'Fix commit: bbbbbbb fix(calc): sum',
    `Break: ${SUM} - ${SUM_TITLE}`,
    'Suite results: .git/gate/calc-P04',
  ]);
  assert.deepEqual(state.record.suite.breaks, [{ path: SUM, title: SUM_TITLE, id: ID }]);
});

test('a failed command that names no failing test is an unnamed break', () => {
  const outcome = (name) => (name === 'own-1' ? { status: 1, text: 'crashed\n' } : null);
  const { result } = gate('run', { outcome });
  assert.equal(result.code, 1);
  assert.ok(lines(result).includes('Break: the full suite failed and named no failing test'));
});

test('a test that passes by itself is no break', () => {
  const { result, state } = gate('run', { outcome: sumFails({ alone: true }) });
  assert.equal(result.code, 0);
  assert.ok(lines(result).includes(`Passed by itself: ${SUM} - ${SUM_TITLE}`));
  assert.ok(state.started.at(-1).command.argv.includes(`--test-name-pattern=\\[(${ID})\\]`));
});

test('without a select form the file runs whole by itself', () => {
  const phase = { suite: `npx jest ${SUM}`, run: '`npx jest`' };
  const { state } = gate('run', { phase, outcome: sumFails() });
  assert.deepEqual(state.started.at(-1).command, { shell: `npx jest ${SUM}` });
});

test('an unusable runner starts no test by itself and stops a rerun', () => {
  const phase = { suite: 'npm test', run: null };
  const outcome = () => ({ status: 1, text: tap([[SUM_TITLE, SUM, false]]) });
  const full = gate('run', { phase, outcome });
  assert.equal(full.result.code, 1);
  assert.deepEqual(
    full.state.started.map(({ name }) => name),
    ['own-1'],
  );
  assert.equal(full.state.record.suite.files, null);
  assert.equal(
    stopLine('rerun', { phase, record: full.state.record }),
    'Gate suites stopped: no usable runner - no run line\n',
  );
});

test('every stop of a run prints one stop line and exits 3', () => {
  const stopped = (reason) => `Gate suites stopped: ${reason}\n`;
  assert.equal(stopLine('run', { files: { [PHASE]: undefined } }), stopped(`no phase file ${PHASE}`));
  assert.equal(stopLine('run', { phase: { suite: null } }), stopped(`no Gate suite line in ${PHASE}`));
  const excluded = gate('run', { phase: { suite: `npx jest ${SUM}`, known: 'old' } });
  assert.equal(excluded.result.stdout, stopped('cannot exclude a Known Failure'));
  assert.deepEqual(excluded.calls, []);
  assert.equal(stopLine('run', { openResults: () => null }), stopped('cannot read HEAD from git'));
  assert.equal(
    stopLine('run', { start: () => ({ failed: 'cannot start node: ENOENT' }) }),
    stopped('cannot start node: ENOENT'),
  );
  assert.equal(
    stopLine('run', { outcome: sumFails(), fixLog: () => ({ failed: 'bad object' }) }),
    stopped('cannot read the git log: bad object'),
  );
});

test('an error that is no stop passes through', () => {
  const read = () => {
    throw new TypeError('broken port');
  };
  for (const args of [['run', 'calc', 'P04'], ['landing']]) {
    assert.throws(() => suiteCommand(args, fakePort({ read }).port), /broken port/);
  }
});

const openRecord = () => ({
  version: 2,
  mutation: null,
  late: null,
  suite: {
    head: HEAD,
    command: SUITE,
    files: [SUM],
    ended: true,
    breaks: [{ path: SUM, title: SUM_TITLE, id: ID }],
    alone: [],
    unnamed: false,
  },
});

const lateCommit = { paths: ['src/sum.mjs'], card: { preFix: 'base1' } };
const rerun = (list, options = {}) =>
  gate('rerun', {
    record: openRecord(),
    lateSince: () => ({ commits: [lateCommit], completed: [] }),
    atRev: () => list,
    ...options,
  });

test('rerun needs an ended full run and the commits since it', () => {
  assert.equal(stopLine('rerun'), 'Gate suites stopped: no full run to rerun\n');
  assert.equal(
    stopLine('rerun', { record: openRecord(), lateSince: () => null }),
    'Gate suites stopped: cannot read the commits since the full run from git\n',
  );
});

test('a rerun with an unchanged shared list runs only the open breaks', () => {
  const { result, state } = rerun('{"shared":["package.json"]}');
  assert.deepEqual(result, { code: 0, stdout: 'Late Fix rerun: pass - 2 tests\n', stderr: '' });
  assert.deepEqual(
    state.started.map(({ name }) => name),
    ['rerun-1'],
  );
  assert.equal(state.record.late.rerun, HEAD);
});

test('a rerun that still fails lists the break and numbers after earlier reruns', () => {
  const outcome = () => ({ status: 1, text: tap([[SUM_TITLE, SUM, false]]) });
  const { result, state } = rerun('{"shared":[]}', { outcome, results: { 'rerun-3.tap': '' } });
  assert.equal(result.code, 1);
  assert.deepEqual(lines(result), [
    'Late Fix rerun: fail - 1 of 1 tests',
    `Break: ${SUM} - ${SUM_TITLE}`,
    'Suite results: .git/gate/calc-P04',
  ]);
  assert.equal(state.started[0].name, 'rerun-4');
});

test('a changed or invalid shared list runs the whole suite again', () => {
  const changed = rerun('{"shared":["src/sum.mjs"]}');
  assert.deepEqual(lines(changed.result).slice(0, 2), [
    'Shared file changed: src/sum.mjs - full suite runs again',
    'Gate suites: full',
  ]);
  const invalid = rerun('nope');
  assert.deepEqual(lines(invalid.result).slice(0, 2), [
    'Shared files: suite.workflow.json is not valid - not one JSON object; full suite runs again',
    'Gate suites: full',
  ]);
});

test('a missing shared list is said once per Phase', () => {
  const first = rerun(null);
  assert.equal(lines(first.result)[0], 'Shared files: no list at suite.workflow.json');
  assert.equal(first.state.record.late.noList, true);
  const second = rerun(null, { record: { ...openRecord(), late: { noList: true } } });
  assert.deepEqual(lines(second.result), ['Late Fix rerun: pass - 2 tests']);
});

const traced = ({ files = [SUM], results, ...options } = {}) =>
  gate('trace', {
    record: { ...openRecord(), suite: { ...openRecord().suite, files, breaks: [] } },
    results: results ?? { 'own-1.tap': passing.own },
    ...options,
  });

test('trace stops without IDs, Git, results, or with stale, cut off, or unreadable ones', () => {
  const none = 'Traceability stopped: no suite results - ';
  assert.equal(stopLine('trace', { phase: { trace: 'x' } }), `Traceability stopped: no scenario IDs in ${PHASE}\n`);
  assert.equal(traced({ resultsAt: () => null }).result.stdout, `${none}cannot read HEAD from git\n`);
  assert.equal(traced({ results: {} }).result.stdout, `${none}no results for this pass\n`);
  assert.equal(
    traced({ standing: () => ({ sha: 'x' }) }).result.stdout,
    `${none}results are from 1234567 and HEAD is 1234567\n`,
  );
  const cut = { 'own-1.tap': passing.own.replace('1..2', '') };
  assert.equal(traced({ results: cut }).result.stdout, `${none}own-1.tap is cut off\n`);
  const unreadable = traced({
    results: { 'own-1.tap': passing.own, 'own-2.tap': passing.own },
    readResult: (slug, phaseId, name) => (name === 'own-1.tap' ? passing.own : null),
  });
  assert.equal(unreadable.result.stdout, `${none}own-2.tap cannot be read\n`);
});

test('trace by file passes, starts no test, and writes nothing', () => {
  const { result, calls } = traced();
  assert.deepEqual(result, { code: 0, stdout: 'Traceability: pass - 1 IDs\n', stderr: '' });
  assert.deepEqual(calls, []);
});

test('trace by title leaves out a title that a sibling Oracle holds', () => {
  const options = { files: null, phase: { suite: 'npm test' } };
  assert.equal(traced(options).result.code, 0);
  const held = gate('trace', {
    record: { ...openRecord(), suite: { ...openRecord().suite, files: null, breaks: [] } },
    results: { 'own-1.tap': passing.own },
    phase: options.phase,
    files: { [TOTAL]: SUM_TITLE },
  });
  assert.deepEqual(lines(held.result), [`no passing test for: ${ID}`]);
  assert.equal(held.result.code, 1);
});

test('trace with an open break prints the breaks when the IDs pass', () => {
  const { result } = gate('trace', { record: openRecord(), results: { 'own-1.tap': passing.own } });
  assert.deepEqual(result, { code: 1, stdout: `Break: ${SUM} - ${SUM_TITLE}\n`, stderr: '' });
});

const landing = (options) => {
  const fake = fakePort(options);
  return { ...fake, result: suiteCommand(['landing'], fake.port) };
};
const coveredRecord = () => ({ ...openRecord(), suite: { ...openRecord().suite, breaks: [] } });

test('landing with a covered line has nothing to re-verify', () => {
  const { result, calls } = landing({ record: coveredRecord() });
  assert.deepEqual(result, { code: 0, stdout: 'Re-verify: none\n', stderr: '' });
  assert.deepEqual(calls, []);
});

test('landing names an uncovered Phase and each merge no passing run holds', () => {
  const { result } = landing({
    record: openRecord(),
    mainMerges: () => ['m1', 'm2'],
    isAncestor: () => false,
  });
  assert.equal(result.stdout, 'Re-verify: calc P04\nMerge: m1\nMerge: m2\n');
});

test('landing covers no line that cannot be read', () => {
  const { result } = landing({ record: coveredRecord(), files: { [PHASE]: phaseText({ suite: null }) } });
  assert.equal(result.stdout, 'Re-verify: calc P04\n');
});

test('landing stops when the Products or the merges cannot be listed', () => {
  const failed = landing({ modifiedProducts: () => ({ failed: 'git diff failed:\r\nbad' }) });
  assert.deepEqual(failed.result, { code: 3, stdout: 'Gate suites stopped: git diff failed: bad\n', stderr: '' });
  const merges = landing({ record: coveredRecord(), mainMerges: () => null });
  assert.equal(merges.result.stdout, 'Gate suites stopped: cannot list the merges of main from git\n');
});

test('passFiles leaves out the later runs and marks an unreadable file', () => {
  const names = ['alone-1.tap', 'own-1.tap', 'own-2.tap', 'rerun-2.tap'];
  const found = passFiles(names, (name) => (name === 'own-2.tap' ? null : passing.own));
  assert.deepEqual(
    found.map(({ name, pass }) => [name, pass?.complete ?? null]),
    [
      ['own-1.tap', true],
      ['own-2.tap', null],
    ],
  );
});

// A `filesUnder` that also expands `*` in an entry.
const globbing = (files) => (entries) =>
  new Set(
    files.filter((file) =>
      entries.some(
        (entry) =>
          new RegExp(`^${entry.replaceAll('.', '\\.').replaceAll('*', '[^/]*')}$`).test(file) ||
          file.startsWith(`${entry}/`),
      ),
    ),
  );
const REPOSITORY = [SUM, TOTAL, PARSER];
const names = ({ state }) => state.started.map(({ name }) => name);
const folders = (path) => path === 'tests' || path === 'tests/calc';
const folderPort = { exists: (path) => folders(path) || path.includes('.'), isDir: folders };

// The outcome of a whole line `npm test` in which these `[title, file]` tests fail, also by themselves.
const failsOnce =
  (...failing) =>
  () => ({ status: 1, text: tap(failing.map(([title, file]) => [title, file, false])) });
const whole = (options) => gate('run', { phase: { suite: 'npm test' }, ...options });
const breaksOf = ({ state }) => state.record.suite.breaks.map(({ path, title }) => [path, title]);

test('a folder on the suite line stands for its test files only', () => {
  const extra = 'tests/unit/data.test.d/input.json';
  const found = gate('run', { phase: { suite: 'node --test tests' }, files: { [extra]: '{}' }, ...folderPort });
  assert.deepEqual(found.state.record.suite.files, [SUM, TOTAL, PARSER].sort());
});

test('a runner known only through an existing folder runs a file by itself', () => {
  const phase = { suite: 'npx jest --ci tests', run: null };
  const { state } = gate('run', { phase, outcome: sumFails(), ...folderPort });
  assert.deepEqual(state.started.at(-1).command, { shell: `npx jest --ci ${SUM}` });
});

test('the own part keeps its paths when a sibling Oracle also holds them', () => {
  const files = { [`${PLANS}/ledger/plan.md`]: planText('tests') };
  const folder = gate('run', { phase: { suite: 'node --test tests/calc' }, files, ...folderPort });
  assert.deepEqual(names(folder), ['own-1']);
  const glob = gate('run', {
    phase: { suite: `node --test ${SUM}` },
    files: { ...files, [PLAN]: planText('tests/calc/*.test.mjs') },
    filesUnder: globbing(REPOSITORY),
  });
  assert.deepEqual(names(glob), ['own-1']);
});

test('the Oracle of the active Plan is never a sibling Oracle', () => {
  const { result } = whole({
    files: { [PLAN]: planText('tests/calc/*.test.mjs'), [`${PLANS}/ledger/plan.md`]: '# plan\n' },
    filesUnder: globbing(REPOSITORY),
  });
  assert.ok(!result.stdout.includes('Sibling deferral off'));
});

test('a marked suite line is not split', () => {
  const line = `  - suite: \`${SUITE}\``;
  const marked = phaseText().replace(line, `${line}\n    - deferral: off - one database`);
  assert.deepEqual(names(gate('run', { files: { [PHASE]: marked } })), ['own-1']);
});

test('a line with only sibling paths runs no own part', () => {
  const found = gate('run', { phase: { suite: `node --test ${TOTAL}` } });
  assert.deepEqual(names(found), ['ledger-1']);
  assert.deepEqual(found.state.record.suite.files, [TOTAL]);
});

test('a Known Failure that the runner of one file cannot leave out stops the run', () => {
  const phase = { suite: `cd . && node --test ${SUM}`, run: '`npx jest`', known: 'old' };
  assert.equal(
    stopLine('run', { phase, outcome: sumFails() }),
    'Gate suites stopped: cannot exclude a Known Failure\n',
  );
});

test('the steps of a whole line share one result file, and each result is counted once', () => {
  const phase = { suite: 'npm run a && npm run b' };
  let calls = 0;
  const outcome = () => ({ status: 0, text: tap([[`case ${(calls += 1)}`, SUM]]) });
  const found = gate('run', { phase, outcome });
  assert.deepEqual(
    found.state.started.map(({ name, append }) => [name, append]),
    [
      ['own-1', false],
      ['own-1', true],
    ],
  );
  assert.ok(lines(found.result).includes('Suite: pass - 2 tests'));
});

test('a whole line goes on after a named failure and ends after a failure that names no test', () => {
  const phase = { suite: 'npm run a && npm run b' };
  const starts = (text) => {
    const outcome = (name) => (name === 'own-1' ? { status: 1, text } : null);
    return names(gate('run', { phase, outcome })).filter((name) => name === 'own-1').length;
  };
  assert.equal(
    starts(
      tap([
        [SUM_TITLE, SUM, false],
        ['parser reads', PARSER],
      ]),
    ),
    2,
  );
  assert.equal(starts('crashed\n'), 1);
});

test('a command that writes no result file counts no test', () => {
  const { result } = gate('run', { readResult: () => null });
  assert.ok(lines(result).includes('Suite: pass - 0 tests'));
});

test('the run of one file selects its failing IDs through the form of the run line, quoted for cmd.exe', () => {
  const phase = { suite: `npx jest ${SUM}`, run: "`npx jest`; select `-t '<ids>'`" };
  const text = tap([
    [SUM_TITLE, SUM, false],
    ['[R3-02] sum carries', SUM, false],
  ]);
  const { state } = gate('run', { phase, cmd: true, outcome: () => ({ status: 1, text }) });
  assert.deepEqual(state.started.at(-1).command, { shell: `npx jest -t "R3-01|R3-02" ${SUM}` });
  assert.equal(state.started.at(-1).append, false);
});

test('a whole file that passes by itself without the title clears it, a selection does not', () => {
  const outcome = (name) =>
    name.startsWith('alone') ? { status: 0, text: tap([['sum other', SUM]]) } : sumFails()(name);
  const wholeFile = gate('run', { phase: { suite: `npx jest ${SUM}`, run: '`npx jest`' }, outcome });
  assert.deepEqual(breaksOf(wholeFile), []);
  assert.deepEqual(breaksOf(gate('run', { outcome })), [[SUM, SUM_TITLE]]);
});

test('the Known Failures are left out at the runner step of a file run by itself', () => {
  const run = '`npx jest`; exclude `-x "<regex>"`';
  const alone = (suite) =>
    gate('run', { phase: { suite, run, known: 'old' }, outcome: sumFails() }).state.started.at(-1).command;
  assert.deepEqual(alone(`npx jest ${SUM}`), { shell: `npx jest ${SUM} -x "^old$"` });
  assert.deepEqual(alone(`npm run build && npx jest ${SUM}`), {
    shell: `npm run build && npx jest ${SUM} -x "^old$"`,
  });
});

test('a runner with a step before it starts that step too', () => {
  const { state } = gate('run', { phase: { suite: `node --test && node --test ${SUM}` }, outcome: sumFails() });
  assert.match(state.started.at(-1).command.shell, /^node --test .*&& node --test .*sum\.test\.mjs$/);
});

test('every test start of a run and of a rerun names the Phase', () => {
  const at = [];
  const record = (options) => {
    const fake = fakePort(options);
    const { start } = fake.port;
    fake.port.start = (slug, phase, step) => {
      at.push(`${slug} ${phase}`);
      return start(slug, phase, step);
    };
    return fake.port;
  };
  suiteCommand(['run', 'calc', 'P04'], record({ outcome: sumFails() }));
  suiteCommand(['rerun', 'calc', 'P04'], record({ record: openRecord() }));
  assert.deepEqual([...new Set(at)], ['calc P04']);
  assert.equal(at.length, 4);
});

test('a failing test with an empty title is an unnamed break', () => {
  const found = whole({ outcome: failsOnce(['', 'nowhere']) });
  assert.equal(found.result.code, 1);
  assert.ok(lines(found.result).includes('Break: the full suite failed and named no failing test'));
  assert.deepEqual(names(found), ['own-1']);
});

test('a failing test is held by the file of its location, whatever its title', () => {
  const found = whole({ outcome: failsOnce(['computed name', SUM]) });
  assert.deepEqual(breaksOf(found), [[SUM, 'computed name']]);
});

test('a failing test without a location is looked for in the readable test files', () => {
  const found = whole({
    outcome: failsOnce([SUM_TITLE, 'nowhere']),
    files: { 'src/sum.mjs': SUM_TITLE },
    repositoryFiles: () => [SUM, 'src/sum.mjs', 'tests/gone.test.mjs'],
  });
  assert.deepEqual(breaksOf(found), [[SUM, SUM_TITLE]]);
});

test('a title is found in a file that writes it with an escape', () => {
  const title = "[R3-01] it's fine";
  const found = whole({ outcome: failsOnce([title, 'nowhere']), files: { [SUM]: "test('[R3-01] it\\'s fine')" } });
  assert.deepEqual(breaksOf(found), [[SUM, title]]);
});

test('a run by itself that writes no result file leaves the break open', () => {
  const found = gate('run', {
    outcome: sumFails(),
    readResult: (slug, phase, name) => (name.startsWith('alone') ? null : tap([[SUM_TITLE, SUM, false]])),
  });
  assert.deepEqual(breaksOf(found), [[SUM, SUM_TITLE]]);
});

test('a file that no shell can quote stops the run', () => {
  const file = 'tests/calc/a"b.test.mjs';
  assert.equal(
    stopLine('run', { phase: { suite: 'npm test' }, files: { [file]: '' }, outcome: failsOnce(['odd', file]) }),
    `Gate suites stopped: cannot quote ${file} for both POSIX sh and PowerShell\n`,
  );
});

test('the fix commits of a full run start after the head of the run before it', () => {
  const commits = [
    { sha: 'aaaaaaaaaa', subject: 'docs(calc): start P04' },
    { sha: 'mid', subject: 'fix(calc): old' },
    { sha: 'cccccccccc', subject: 'fix(calc): new' },
  ];
  const record = { ...openRecord(), suite: { ...openRecord().suite, head: 'mid' } };
  const { result } = gate('run', { record, outcome: sumFails(), fixLog: () => ({ commits }) });
  assert.deepEqual(
    lines(result).filter((line) => line.startsWith('Fix commit:')),
    ['Fix commit: ccccccc fix(calc): new'],
  );
});

const fixCard = (id, restores, kind = 'fix') => [
  `## ${id} - fix`,
  '',
  `- **Kind:** ${kind}`,
  `- **Restores:** ${restores}`,
  '',
];
const owningCard = (file) =>
  ['## S01 - build', '', '- **Scenarios:**', '  - R5-01 adds', `- **Acceptance tests:** \`${file}\``, ''].join('\n');

test('a rerun also runs the own tests of the completed Late Fix Cards, numbered after earlier reruns', () => {
  const right = 'tests/calc/right.test.mjs';
  const dotted = 'tests/calc/dot.test.mjs';
  const plain = 'tests/v2./plain.test.mjs';
  const other = 'tests/calc/other.test.mjs';
  const wrong = 'tests/calc/wrong.test.mjs';
  const restores = [
    'R5-01',
    `R5-02 in \`./${dotted}\``,
    `R5-03 in \`${plain}\``,
    'R5-04 in `tests/calc/gone.test.mjs`',
  ].join(', ');
  const phaseFile = [
    phaseText(),
    ...fixCard('S02', restores),
    ...fixCard('S03', 'none', 'setup'),
    ...fixCard('S04', `R5-05 in \`${other}\``),
  ].join('\n');
  const decoys = ['old-phase-12.md', 'phase-12.md.bak', 'phase-notes.md'];
  const found = rerun('{"shared":[]}', {
    lateSince: () => ({ commits: [], completed: ['S02', 'S03'] }),
    results: { 'alone-7.tap': '', 'own-1.tap': '', 'rerun-2.tap': '' },
    phaseFiles: () => [...decoys, 'phase-99.md', 'phase-12.md', 'phase-04.md'],
    files: {
      [PHASE]: phaseFile,
      ...Object.fromEntries(decoys.map((name) => [`${PLANS}/calc/${name}`, owningCard(wrong)])),
      [`${PLANS}/calc/phase-12.md`]: owningCard(right),
      ...Object.fromEntries([right, dotted, plain, other, wrong].map((file) => [file, ''])),
    },
  });
  assert.deepEqual(
    found.state.started.map(({ name, command }) => [
      name,
      command.argv.at(-1),
      command.argv.find((arg) => arg.startsWith('--test-name-pattern=')),
    ]),
    [
      ['rerun-3', dotted, '--test-name-pattern=\\[(R5-02)\\]'],
      ['rerun-4', right, '--test-name-pattern=\\[(R5-01)\\]'],
      ['rerun-5', SUM, `--test-name-pattern=\\[(${ID})\\]`],
      ['rerun-6', plain, '--test-name-pattern=\\[(R5-03)\\]'],
    ],
  );
});

test('a rerun that writes no result file keeps the break', () => {
  const { result } = rerun('{"shared":[]}', { readResult: () => null });
  assert.deepEqual(lines(result).slice(0, 2), ['Late Fix rerun: fail - 0 of 0 tests', `Break: ${SUM} - ${SUM_TITLE}`]);
});

test('a commit without a Pre-fix reads no shared list', () => {
  const commits = [{ paths: ['src/sum.mjs'], card: { preFix: null } }];
  const { result } = rerun(null, { lateSince: () => ({ commits, completed: [] }) });
  assert.deepEqual(lines(result), ['Late Fix rerun: pass - 2 tests']);
});

test('each shared list judges only the commits of its own round', () => {
  const commits = [
    { paths: ['src/a.mjs'], card: { preFix: 'base1' } },
    { paths: ['src/sum.mjs'], card: { preFix: 'base2' } },
  ];
  const { result } = rerun(null, {
    lateSince: () => ({ commits, completed: [] }),
    atRev: (rev) => (rev === 'base1' ? '{"shared":["src/sum.mjs"]}' : '{"shared":[]}'),
  });
  assert.deepEqual(lines(result), ['Late Fix rerun: pass - 2 tests']);
});

test('a present shared list is not noted as missing', () => {
  const { state } = rerun('{"shared":[]}');
  assert.equal(state.record.late.noList, false);
});

test('an unnamed break runs the whole suite again and names no shared file', () => {
  const record = { ...openRecord(), suite: { ...openRecord().suite, unnamed: true } };
  const { result } = rerun('{"shared":["src/sum.mjs"]}', { record });
  assert.equal(lines(result)[0], 'Gate suites: full');
});

const NONE = `no passing test for: ${ID}`;
const PASS = 'Traceability: pass - 1 IDs';
const QUOTED = `test('${SUM_TITLE}')`;
const HELPER = 'src/a.mjs';
const FOREIGN = 'tests/ledger/total.test.mjs';
const byFiles = { suite: `node --test ${SUM} ${TOTAL}` };
const helped = { 'own-1.tap': tap([[SUM_TITLE, HELPER]]) };
const traceOf = ({ suiteFiles = [SUM], alone = [], ...options }) => {
  const suite = { ...openRecord().suite, files: suiteFiles, breaks: [], alone };
  return lines(gate('trace', { record: { ...openRecord(), suite }, ...options }).result);
};
// A trace of a whole line, so by title, of a passing result whose location is no test file.
const byTitle = (options) => traceOf({ suiteFiles: null, phase: { suite: 'npm test' }, results: helped, ...options });
// A TAP text of one passing test with the file that the runner started.
const startedTap = (location, started) =>
  [
    'TAP version 13',
    `ok 1 - ${SUM_TITLE}`,
    '  ---',
    ...(location === null ? [] : [`  location: '${location}:1:1'`]),
    `  started: '${started}'`,
    '  ...',
    '1..1',
    '',
  ].join('\n');

test('by title, a source file outside the workflow and Markdown files can give a quoted title', () => {
  const unreadable = { 'tests/unit/gone.test.mjs': null };
  assert.deepEqual(byTitle({ files: { ...unreadable, 'src/page.mdx': QUOTED } }), [NONE]);
  assert.deepEqual(byTitle({ files: { '.workflow/notes.txt': QUOTED } }), [PASS]);
  assert.deepEqual(byTitle({ files: { 'docs/notes.md': QUOTED } }), [PASS]);
});

test('a file that resolves outside the repository does not hide another such file', () => {
  const files = { 'tests/calc/link.test.mjs': '', 'vendor/link.test.mjs': QUOTED };
  const insideRepository = (location) => (!location || /link|a\.mjs/.test(location) ? null : location);
  assert.deepEqual(byTitle({ files, insideRepository }), [NONE]);
});

test('by title, a file of a sibling Oracle can give a title from a template', () => {
  assert.deepEqual(byTitle({ files: { [FOREIGN]: 'test(`[R3-01] sum ${verb}`)' } }), [NONE]);
});

test('by title, a title is foreign when a sibling Oracle file writes it with an escape', () => {
  const title = "[R3-01] it's fine";
  const results = { 'own-1.tap': tap([[title, SUM]]) };
  assert.deepEqual(byTitle({ results, files: { [FOREIGN]: "test('[R3-01] it\\'s fine')" } }), [NONE]);
});

test('by title, a backslash in a title is left out of the foreign comparison', () => {
  const results = { 'own-1.tap': tap([['[R3-01] a\\\\b', SUM]]) };
  assert.deepEqual(byTitle({ results, files: { [FOREIGN]: "test('[R3-01] ab')" } }), [NONE]);
});

test('a file that both Oracles hold is not foreign, and an unreadable file holds nothing', () => {
  const files = { [`${PLANS}/ledger/plan.md`]: planText('tests'), 'tests/ledger/gone.test.mjs': null };
  assert.deepEqual(byTitle({ results: { 'own-1.tap': passing.own }, files }), [PASS]);
});

test('by file, the result counts and neither a sibling Oracle nor a source file takes it away', () => {
  const files = { [FOREIGN]: QUOTED, 'src/page.mjs': QUOTED };
  assert.deepEqual(traceOf({ phase: byFiles, suiteFiles: [SUM, TOTAL], results: helped, files }), [PASS]);
});

test('a result located in a test file outside the Oracle does not count', () => {
  const results = { 'own-1.tap': tap([[SUM_TITLE, PARSER]]) };
  assert.deepEqual(traceOf({ phase: byFiles, suiteFiles: [SUM, TOTAL], results }), [NONE]);
});

test('with paths outside every Oracle, a source file can give the title and a sibling test cannot', () => {
  const phase = { suite: `node --test ${SUM} ${PARSER}` };
  const check = (files) => traceOf({ phase, suiteFiles: [SUM, PARSER], results: helped, files });
  assert.deepEqual(check({ 'src/page.mjs': QUOTED }), [NONE]);
  assert.deepEqual(check({ [FOREIGN]: QUOTED }), [PASS]);
});

test('a line with a path above the Oracle, or that cannot be read, is traced by title', () => {
  const files = { [FOREIGN]: QUOTED };
  const above = traceOf({ phase: { suite: 'node --test tests/' }, results: helped, files, ...folderPort });
  assert.deepEqual(above, [NONE]);
  assert.deepEqual(traceOf({ phase: { suite: null }, results: helped, files }), [NONE]);
});

test('a line with sibling paths only is traced by file', () => {
  const phase = { suite: `node --test ${TOTAL}` };
  assert.deepEqual(traceOf({ phase, suiteFiles: [TOTAL], results: { 'own-1.tap': passing.own } }), [PASS]);
});

test('a result that only a run by itself holds counts unless a source file can give its title', () => {
  const results = { 'own-1.tap': tap([['parser reads', PARSER]]), 'alone-1.tap': tap([[SUM_TITLE, HELPER]]) };
  const check = (files) => traceOf({ phase: byFiles, suiteFiles: [SUM, TOTAL], results, files });
  assert.deepEqual(check({}), [PASS]);
  assert.deepEqual(check({ 'src/page.mjs': QUOTED }), [NONE]);
});

test('a result of a started Oracle file counts unless the file of its location can give the title', () => {
  const check = (location, helper, options) =>
    traceOf({
      phase: { suite: 'npm test' },
      suiteFiles: null,
      results: { 'own-1.tap': startedTap(location, SUM) },
      files: { 'src/helper.mjs': helper },
      ...options,
    });
  assert.deepEqual(check('src/helper.mjs', QUOTED), [NONE]);
  assert.deepEqual(check('src/helper.mjs', 'export const n = 1;'), [PASS]);
  assert.deepEqual(check(null, QUOTED), [PASS]);
  const insideRepository = (location) => location || null;
  assert.deepEqual(check('src/gone.mjs', '', { insideRepository }), [PASS]);
});

test('the last rerun by number decides, and an unreadable rerun says nothing', () => {
  const failing = tap([[SUM_TITLE, SUM, false]]);
  const results = { 'own-1.tap': passing.own, 'rerun-2.tap': failing, 'rerun-10.tap': passing.own };
  assert.deepEqual(traceOf({ results }), [PASS]);
  const readResult = (slug, phase, name) => (name === 'own-1.tap' ? passing.own : null);
  assert.deepEqual(traceOf({ results: { 'own-1.tap': '', 'rerun-3.tap': '' }, readResult }), [PASS]);
});

test('a test that passed by itself is not listed as failing', () => {
  const results = { 'own-1.tap': tap([[SUM_TITLE, SUM, false]]) };
  assert.deepEqual(traceOf({ results, alone: [{ path: SUM, title: SUM_TITLE, id: ID }] }), [NONE]);
});

test('a result file of command output is left out of the trace', () => {
  assert.deepEqual(traceOf({ results: { 'own-1.tap': passing.own, 'own-2.tap': 'npm output\n' } }), [PASS]);
});

test('only a readable TAP result of an own part makes results for a pass', () => {
  const none = ['Traceability stopped: no suite results - no results for this pass'];
  for (const name of ['ledger-1.tap', 'calc-own-1.tap', 'own-1.tap.tap']) {
    assert.deepEqual(traceOf({ results: { [name]: passing.own } }), none, name);
  }
  assert.deepEqual(traceOf({ results: { 'own-1.tap': 'npm output\n' } }), none);
  assert.deepEqual(traceOf({ results: { 'own-1.tap': '' }, readResult: () => null }), none);
  assert.deepEqual(traceOf({ results: { 'own-12.tap': passing.own } }), [PASS]);
});

test('a trace without a phase file stops for the missing IDs', () => {
  assert.equal(traced({ read: () => null }).result.stdout, `Traceability stopped: no scenario IDs in ${PHASE}\n`);
});

test('an error that is no stop passes through the split of a trace and of landing', () => {
  const exists = () => {
    throw new TypeError('broken exists');
  };
  const files = { [PHASE]: phaseText({ suite: 'node --test tests' }) };
  assert.throws(() => traced({ exists, phase: { suite: 'node --test tests' } }), /broken exists/);
  assert.throws(() => landing({ record: coveredRecord(), exists, files }), /broken exists/);
});

test('a Plan without a plan file has no Oracle', () => {
  const found = gate('run', { planSlugs: () => ['calc', 'empty', 'ledger'] });
  assert.equal(found.result.code, 0);
  assert.deepEqual(names(found), ['own-1', 'ledger-1']);
});

test('landing lists no Phase for a Product without a completed one on this branch', () => {
  const none = 'Re-verify: none\n';
  assert.equal(landing({ record: openRecord(), files: { [PLAN]: undefined } }).result.stdout, none);
  const atRev = (rev, path) => (rev === 'main' && path === PLAN ? planText('tests/calc') : null);
  assert.equal(landing({ record: openRecord(), atRev }).result.stdout, none);
});

test('landing lets only an ended run with no open break hold a merge', () => {
  const output = (suite) =>
    landing({
      record: { ...openRecord(), suite },
      mainMerges: () => ['m1', 'm2'],
      isAncestor: (sha, head) => sha === 'm1' && head === HEAD,
    }).result.stdout;
  const other = { ...coveredRecord().suite, command: 'other', files: [] };
  const all = 'Re-verify: calc P04\nMerge: m1\nMerge: m2\n';
  assert.equal(output(other), 'Re-verify: calc P04\nMerge: m2\n');
  assert.equal(output({ ...other, unnamed: true }), all);
  assert.equal(output({ ...other, ended: false }), all);
  assert.equal(output(null), all);
});

test('landing puts a failure over several lines on one line', () => {
  const failed = landing({ modifiedProducts: () => ({ failed: 'git diff failed:\nbad' }) });
  assert.equal(failed.result.stdout, 'Gate suites stopped: git diff failed: bad\n');
});

test('passFiles takes a later run only by its whole name', () => {
  const found = passFiles(['home-alone-1.tap', 'alone-1.tap.tap', 'rerun-12.tap'], () => passing.own);
  assert.deepEqual(
    found.map(({ name }) => name),
    ['home-alone-1.tap', 'alone-1.tap.tap'],
  );
});
