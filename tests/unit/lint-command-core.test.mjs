import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintCommand } from '../../core/skills/pull-work/scripts/lint-command-core.mjs';

const PHASE = '.workflow/plans/calc/phase-04.md';
const PLAN = '.workflow/plans/calc/plan.md';
const SRC = 'src/sum.mjs';
const NEW_TEST = 'tests/new.test.mjs';
const OLD_TEST = 'tests/old.test.mjs';
const SHA = 'abcdef1234567';
const CHECK = ['check', 'calc', 'P04', 'S01'];
const TESTS = ['tests', 'check', 'calc', 'P04', 'S01'];
const RECORD = ['record', 'calc', 'P04', 'S01'];
const SETUP = { addon: 'some-lint', args: [], dir: 'addon' };
const STOPPED = { stopped: 'no tool', addon: 'some-lint' };

const card = (...extra) => ['## S01 - a', '- **Kind:** build', `- **Files:** edit \`${SRC}\``, ...extra, ''].join('\n');
const AUTONOMOUS = ['- **Kind:** fix', '- **Pre-fix:** abc1234'];
const autonomous = () => ['## S01 - a', ...AUTONOMOUS, `- **Files:** edit \`${SRC}\``, ''].join('\n');

const error = (file, rule = 'no-x', line = 3) => ({ file, line, rule, message: 'bad' });
const exception = (file, over) => ({
  file,
  line: 5,
  scope: 'line',
  rules: ['no-x'],
  reason: 'why',
  until: null,
  ...over,
});
const result = (files, over) => ({ files, errors: [], unformatted: [], exceptions: [], settings: [], ...over });

// A port over plain objects. `lint(operation, paths, options)` gives the outcome of each lint start.
function fakePort({ files = {}, lint, held = [SRC, OLD_TEST], ...overrides } = {}) {
  const texts = { [PHASE]: card(), ...files };
  const calls = [];
  const port = {
    calls,
    texts,
    read: (path) => texts[path] ?? null,
    write: (path, text) => {
      texts[path] = text;
    },
    exists: () => false,
    isFolder: () => false,
    spelled: (path) => path.replace(/\/$/, ''),
    planSlugs: () => [],
    stacks: () => ['node-esm'],
    setup: () => SETUP,
    setupStop: () => null,
    lint: (operation, paths, options) => {
      calls.push([operation, paths, options?.at]);
      return lint ? lint(operation, paths, options) : { result: result(paths) };
    },
    ignoresCase: () => false,
    expand: (entries) => entries,
    namesAt: (ref, paths) => paths.filter((path) => held.includes(path)),
    isCommit: () => true,
    today: () => '2030-01-02',
    ...overrides,
  };
  return port;
}

const run = (args, options) => {
  const port = fakePort(options);
  return { ...lintCommand(args, port), port };
};
const out = (code, ...lines) => ({ code, stdout: lines.map((line) => `${line}\n`).join(''), stderr: '' });
const outputOf = ({ code, stdout, stderr }) => ({ code, stdout, stderr });

test('every usage error prints the usage text on stderr', () => {
  const bad = [
    [],
    ['nope'],
    ['ready', 'other', 'calc'],
    ['ready', 'pull-work'],
    ['remind', 'x'],
    ['check', 'calc', 'P04'],
    ['check', 'calc', '04', 'S01'],
    [...CHECK, '--engineer', 'junior'],
    ['format', 'calc', 'P04', 'S01', '--engineer', 'senior'],
    ['settings', 'pull-work', 'calc'],
    ['old', 'nope', 'calc', SRC],
    ['tests', 'format', 'calc', 'P04', 'S01'],
    [...TESTS, '--engineer', 'senior'],
    [...RECORD, '--other'],
    [...RECORD, '--stop', 'x'],
  ];
  for (const args of bad) {
    const { code, stdout, stderr } = run(args);
    assert.equal(code, 2, args.join(' '));
    assert.equal(stdout, '');
    assert.ok(stderr.startsWith('usage: node focused-lint.mjs ready'));
    assert.ok(stderr.endsWith('[--stop]\n'));
  }
});

test('ready prints the lines of a stopped setup', () => {
  assert.deepEqual(outputOf(run(['ready', 'pull-work', 'calc'])), out(0));
  const stopped = run(['ready', 'pull-work', 'calc'], { setupStop: (command, slug) => [command, slug] });
  assert.deepEqual(outputOf(stopped), out(3, 'pull-work', 'calc'));
});

test('remind prints only for node-esm without a Lint Config', () => {
  assert.match(run(['remind']).stdout, /^Reminder: no Lint Config at lint\.workflow\.json/);
  assert.deepEqual(outputOf(run(['remind'], { exists: () => true })), out(0));
  assert.deepEqual(outputOf(run(['remind'], { stacks: () => [] })), out(0));
});

test('without a Lint Config the Card verbs print nothing', () => {
  for (const args of [CHECK, TESTS, RECORD]) assert.deepEqual(outputOf(run(args, { setup: () => null })), out(0));
});

test('a missing Card and an invalid Lint exceptions line stop', () => {
  const missing = out(3, `focused-lint: no Card S01 in ${PHASE}`);
  const invalid = out(3, 'focused-lint: invalid Lint exceptions line in S01: nonsense');
  const files = { [PHASE]: card('- **Lint exceptions:**', '  - nonsense') };
  for (const args of [CHECK, TESTS, RECORD]) {
    assert.deepEqual(outputOf(run(args, { files: { [PHASE]: '' } })), missing);
    assert.deepEqual(outputOf(run(args, { files })), invalid);
  }
});

test('check passes with the number of covered files', () => {
  assert.deepEqual(outputOf(run(CHECK)), out(0, 'Lint checked: 1 files'));
});

test('a stopped run stops, now and at HEAD', () => {
  const stop = out(3, 'Lint stopped: no tool');
  assert.deepEqual(outputOf(run(CHECK, { lint: () => STOPPED })), stop);
  const atHead = (operation, paths, options) =>
    options?.at ? STOPPED : { result: result(paths, { errors: [error(SRC)], exceptions: [exception(SRC)] }) };
  assert.deepEqual(outputOf(run(CHECK, { lint: atHead })), stop);
  assert.deepEqual(outputOf(run(CHECK, { lint: atHead, files: { [PHASE]: autonomous() } })), stop);
});

const MISSES = {
  errors: [error(SRC)],
  unformatted: [SRC],
  exceptions: [exception(SRC)],
};
const MISS_LINES = [
  `lint: ${SRC}:3 no-x - bad`,
  `format: ${SRC}`,
  `exception: ${SRC}:5 no-x - unplanned, only senior-engineer may add one`,
  'Lint checked: 1 files',
];

test('each kind of miss is printed for a planned Card and for an autonomous fix Card', () => {
  const lint = (operation, paths, options) => ({ result: result(paths, options?.at ? {} : MISSES) });
  assert.deepEqual(outputOf(run(CHECK, { lint })), out(1, ...MISS_LINES));
  assert.deepEqual(outputOf(run(CHECK, { lint, files: { [PHASE]: autonomous() } })), out(1, ...MISS_LINES));
});

test('an autonomous fix Card passes for what HEAD already holds', () => {
  const lint = (operation, paths) => ({ result: result(paths, MISSES) });
  const checked = run(CHECK, { lint, files: { [PHASE]: autonomous() } });
  assert.deepEqual(outputOf(checked), out(0, 'Lint checked: 1 files'));
});

test('format prints what the formatting step returns', () => {
  const skipped = run(['format', 'calc', 'P04', 'S01'], { changedPaths: () => [SRC] });
  assert.deepEqual(outputOf(skipped), out(0, `Formatting skipped: S01 has uncommitted changes in ${SRC}`));
});

const testCard = (...entries) => card(`- **Acceptance tests:** ${entries.map((entry) => `\`${entry}\``).join(', ')}`);
const testFiles = (plan) => ({
  [PHASE]: testCard(NEW_TEST, OLD_TEST),
  ...(plan === undefined ? {} : { [PLAN]: plan }),
});
const testLint = (operation, paths) => ({ result: result(paths, { errors: paths.map((path) => error(path)) }) });

test('tests lints a new file in full and a locked file only for what the lock lacks', () => {
  const checked = run(TESTS, { files: testFiles(`- Tests locked: \`${SHA}\``), lint: testLint });
  assert.deepEqual(outputOf(checked), out(1, `lint: ${NEW_TEST}:3 no-x - bad`, 'Lint checked: 2 files'));
  assert.deepEqual(checked.port.calls, [
    ['check', [NEW_TEST], undefined],
    ['check', [OLD_TEST], undefined],
    ['check', [OLD_TEST], SHA],
  ]);
});

test('tests compares with HEAD in the small lane', () => {
  const plan = `- Lane: small\n- Tests locked: \`${SHA}\``;
  const { port } = run(TESTS, { files: testFiles(plan), lint: testLint });
  assert.equal(port.calls.at(-1)[2], 'HEAD');
});

test('tests stops on an unreadable Tests locked and on a stopped setup without a path', () => {
  const unreadable = run(TESTS, { files: testFiles(`- Tests locked: \`${SHA}\``), isCommit: () => false });
  assert.deepEqual(outputOf(unreadable), out(3, `focused-lint: cannot read Tests locked ${SHA}`));
  const stopped = run(TESTS, { setup: () => STOPPED });
  assert.deepEqual(outputOf(stopped), out(3, 'Lint stopped: no tool'));
});

test('tests leaves out a folder and what is under it', () => {
  const files = { [PHASE]: testCard('tests/', NEW_TEST) };
  assert.deepEqual(outputOf(run(TESTS, { files })), out(0, 'Lint checked: 0 files'));
});

const recorded = (line) => out(0, `Lint recorded: S01 - ${line}`);

test('record writes the field, and the old errors left on an autonomous fix Card', () => {
  const plain = run(RECORD);
  assert.deepEqual(outputOf(plain), recorded('1 files, 0 unplanned'));
  assert.match(plain.port.texts[PHASE], /- \*\*Lint checked:\*\* 1 files/);
  const lint = (operation, paths) => ({ result: result(paths, { errors: [error(SRC)] }) });
  const fix = run(RECORD, { lint, files: { [PHASE]: autonomous() } });
  assert.match(fix.port.texts[PHASE], /- \*\*Old lint errors left:\*\* 1/);
});

test('record of a test-fix Card checks its Acceptance tests', () => {
  const text = testCard(NEW_TEST).replace('- **Kind:** build', '- **Kind:** test-fix');
  const checked = run(RECORD, { files: { [PHASE]: text } });
  assert.deepEqual(outputOf(checked), recorded('1 files, 0 unplanned'));
  assert.deepEqual(checked.port.calls, [['check', [NEW_TEST], undefined]]);
  const stopped = run(RECORD, { files: { [PHASE]: text }, lint: () => STOPPED });
  assert.deepEqual(outputOf(stopped), out(3, 'Lint stopped: no tool'));
  assert.equal(stopped.port.texts[PHASE], text);
});

test('a stopped record writes nothing', () => {
  const stopped = run(RECORD, { lint: () => STOPPED });
  assert.deepEqual(outputOf(stopped), out(3, 'Lint stopped: no tool'));
  assert.equal(stopped.port.texts[PHASE], card());
});

test('record with --stop counts a stop and starts no lint', () => {
  const stopped = run([...RECORD, '--stop']);
  assert.deepEqual(outputOf(stopped), recorded('1 stops'));
  assert.match(stopped.port.texts[PHASE], /- \*\*Lint stops:\*\* 1/);
  assert.deepEqual(stopped.port.calls, []);
});

test('settings names the settings paths among the given ones', () => {
  const lint = () => ({ result: result([], { settings: ['lint.settings'] }) });
  const args = ['settings', 'pull-work', 'calc'];
  const hit = run([...args, SRC, 'lint.settings'], { lint });
  assert.deepEqual(outputOf(hit), out(1, 'Lint settings path: lint.settings'));
  assert.deepEqual(outputOf(run([...args, SRC], { lint })), out(0));
  assert.deepEqual(outputOf(run([...args, SRC], { lint: () => null })), out(0));
  const stopped = run([...args, SRC], { lint: () => STOPPED });
  assert.equal(stopped.code, 3);
  assert.ok(stopped.stdout.startsWith('Lint stopped: no tool\n'));
});

test('old names the errors the files already hold', () => {
  const args = ['old', 'pull-work', 'calc', SRC];
  const lint = (operation, paths) => ({
    result: result(paths, { errors: operation === 'check' ? [error(SRC)] : [] }),
  });
  const keeping = (paths, action) => action();
  const hit = run(args, { lint, keeping });
  assert.equal(hit.code, 1);
  assert.ok(hit.stdout.startsWith(`Old lint error: ${SRC}:3 no-x - bad`));
  assert.deepEqual(outputOf(run(args, { keeping })), out(0));
  assert.deepEqual(outputOf(run(args, { setup: () => null, lint: () => null, keeping })), out(0));
});

test('both commands, the fix operation of tests, and a senior check are accepted', () => {
  assert.deepEqual(outputOf(run(['ready', 'work-planner', 'calc'])), out(0));
  assert.deepEqual(outputOf(run(['tests', 'fix', 'calc', 'P04', 'S01'])), out(0, 'Lint checked: 0 files'));
  assert.deepEqual(outputOf(run([...CHECK, '--engineer', 'senior'])), out(0, 'Lint checked: 1 files'));
});

test('a missing phase file has no Card', () => {
  const missing = run(CHECK, { files: { [PHASE]: null } });
  assert.deepEqual(outputOf(missing), out(3, `focused-lint: no Card S01 in ${PHASE}`));
});

const refOfTests = (plan) => run(TESTS, { files: testFiles(plan), lint: testLint }).port.calls.at(-1)[2];

test('the lane and the locked sha are read only from the start of a plan line', () => {
  assert.equal(refOfTests(), 'HEAD');
  assert.equal(refOfTests(`see - Lane: small\n- Tests locked: \`${SHA}\``), SHA);
  assert.equal(refOfTests(`see - Tests locked: \`${SHA}\``), 'HEAD');
});

test('tests in HEAD needs no commit lookup', () => {
  const checked = run(TESTS, { isCommit: () => false });
  assert.deepEqual(outputOf(checked), out(0, 'Lint checked: 0 files'));
});

test('a folder entry leaves the files outside it, and the root folder leaves none', () => {
  const beside = { [PHASE]: testCard('tests/', 'lib/sum.test.mjs') };
  assert.deepEqual(outputOf(run(TESTS, { files: beside })), out(0, 'Lint checked: 1 files'));
  const root = run(TESTS, {
    files: { [PHASE]: testCard('.', NEW_TEST) },
    isFolder: (path) => path === '.',
    spelled: (path) => (path === '.' ? '' : path),
  });
  assert.deepEqual(outputOf(root), out(0, 'Lint checked: 0 files'));
});

test('a locked file is never reported as unformatted, whatever its name', () => {
  const name = 'Stryker was here';
  const checked = run(TESTS, { files: { [PHASE]: testCard(name) }, held: [name] });
  assert.deepEqual(outputOf(checked), out(0, 'Lint checked: 1 files'));
});

test('tests stops when the run of the locked files or the run at the ref stops', () => {
  const files = { [PHASE]: testCard(OLD_TEST) };
  const stop = out(3, 'Lint stopped: no tool');
  assert.deepEqual(outputOf(run(TESTS, { files, lint: () => STOPPED })), stop);
  const atRef = (operation, paths, options) =>
    options?.at ? STOPPED : { result: result(paths, { errors: [error(OLD_TEST)] }) };
  assert.deepEqual(outputOf(run(TESTS, { files, lint: atRef })), stop);
});

test('tests lints at the ref only when a locked file holds an error or an exception', () => {
  const files = { [PHASE]: testCard(OLD_TEST) };
  const runsAtRef = (over) => {
    const lint = (operation, paths) => ({ result: result(paths, over) });
    return run(TESTS, { files, lint }).port.calls.filter(([, , at]) => at !== undefined).length;
  };
  assert.equal(runsAtRef({}), 0);
  assert.equal(runsAtRef({ exceptions: [exception(OLD_TEST)] }), 1);
  assert.equal(runsAtRef({ errors: [error(OLD_TEST)], exceptions: [exception(OLD_TEST)] }), 1);
});

test('tests with paths takes its stop from the lint run', () => {
  const stopped = run(TESTS, {
    files: testFiles(),
    setup: () => STOPPED,
    lint: () => ({ stopped: 'crash', addon: 'some-lint' }),
  });
  assert.deepEqual(outputOf(stopped), out(3, 'Lint stopped: crash'));
});

test('tests prints an unplanned exception of a new file', () => {
  const lint = (operation, paths) => ({ result: result(paths, { exceptions: paths.map((path) => exception(path)) }) });
  const checked = run(TESTS, { files: { [PHASE]: testCard(NEW_TEST) }, lint });
  const line = `exception: ${NEW_TEST}:5 no-x - unplanned, only senior-engineer may add one`;
  assert.deepEqual(outputOf(checked), out(1, line, 'Lint checked: 1 files'));
});

test('an autonomous fix Card lints HEAD only for misses, and only for paths that HEAD holds', () => {
  const files = { [PHASE]: autonomous() };
  const lint = (operation, paths) => ({ result: result(paths, { errors: [error(SRC)] }) });
  assert.deepEqual(run(CHECK, { lint, files }).port.calls, [
    ['check', [SRC], undefined],
    ['check', [SRC], 'HEAD'],
  ]);
  const fresh = run(CHECK, { lint, files, held: [] });
  assert.deepEqual(outputOf(fresh), out(1, `lint: ${SRC}:3 no-x - bad`, 'Lint checked: 1 files'));
  assert.deepEqual(fresh.port.calls, [['check', [SRC], undefined]]);
  assert.deepEqual(run(CHECK, { files }).port.calls, [['check', [SRC], undefined]]);
});

test('a Card without a path starts no lint script', () => {
  const checked = run(CHECK, { expand: () => [] });
  assert.deepEqual(outputOf(checked), out(0, 'Lint checked: 0 files'));
  assert.deepEqual(checked.port.calls, []);
  const record = run(RECORD, { expand: () => [] });
  assert.deepEqual(outputOf(record), recorded('0 files, 0 unplanned'));
  assert.deepEqual(record.port.calls, []);
  assert.deepEqual(run(RECORD).port.calls, [['check', [SRC], undefined]]);
});

test('record writes nothing when the run at HEAD stops', () => {
  const lint = (operation, paths, options) =>
    options?.at ? STOPPED : { result: result(paths, { exceptions: [exception(SRC)] }) };
  const stopped = run(RECORD, { lint });
  assert.deepEqual(outputOf(stopped), out(3, 'Lint stopped: no tool'));
  assert.equal(stopped.port.texts[PHASE], card());
});

test('record shows the error of the read that its write starts from', () => {
  const read = (path, options) => {
    if (options?.required) throw new Error('read failed');
    return path === PHASE ? card() : null;
  };
  assert.throws(() => run(RECORD, { read }), /read failed/);
  assert.throws(() => run([...RECORD, '--stop'], { read }), /read failed/);
});

test('record keeps a phase file that lost the Card during the lint run', () => {
  const found = (path) => (path === PHASE ? card() : null);
  const read = (path, options) => (options?.required ? '# P04\n' : found(path));
  const checked = run(RECORD, { read });
  assert.deepEqual(outputOf(checked), recorded('1 files, 0 unplanned'));
  assert.equal(checked.port.texts[PHASE], '# P04\n');
});

test('settings asks the lint script for its settings only, and old passes a stop on', () => {
  const settingsRun = run(['settings', 'pull-work', 'calc', SRC]);
  assert.deepEqual(settingsRun.port.calls, [['check', [], undefined]]);
  const stopped = run(['old', 'pull-work', 'calc', SRC], { lint: () => STOPPED });
  assert.deepEqual(
    outputOf(stopped),
    out(3, 'Lint stopped: no tool', 'Continue: run /some-lint in a fresh Conversation.'),
  );
});
