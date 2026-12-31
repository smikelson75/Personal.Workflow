import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mutationStep } from '../../core/skills/pull-work/scripts/mutation-step-core.mjs';

const PHASE = '.workflow/plans/calc/phase-03.md';
const PLAN = '.workflow/plans/calc/plan.md';
const USAGE = 'usage: node mutation-round.mjs <open|check|fail|verdict|settle|late> <slug> <PNN> [options]\n';
const ROUND_TITLE = 'Kill P03 mutation survivors, round 1';

const phaseHead = [
  '# P03',
  '',
  '- **Gate:**',
  '  - suite: `node --test "tests/unit/*.test.mjs"`',
  '  - mutation: tool',
  '',
  '## S01 - Add',
  '',
  '- **Kind:** code',
  '',
].join('\n');

const planHead = [
  '# Plan',
  '- Oracle: `tests/acceptance`',
  '',
  '## P03 slices',
  '',
  '| ID | Title | Status |',
  '| S01 | Add | completed |',
  '',
].join('\n');

const roundCard = (extra = []) =>
  [
    `## S02 - ${ROUND_TITLE}`,
    '',
    '- **Kind:** fix',
    '- **Round base:** `base1`',
    '- **Targets:**',
    '  - `a` - `src/a.mjs:1` M -> `x`',
    '  - `b` - `src/a.mjs:2` M -> `y`',
    ...extra,
    '- **Confirmed equivalents:** none',
    '- **Files:** edit `tests/unit/a.test.mjs`',
    '- **Done when:** `node --test tests/unit/a.test.mjs` exits 0',
    '',
  ].join('\n');

const survivor = (id, line, more = {}) => ({
  id,
  file: 'src/a.mjs',
  line,
  mutator: 'M',
  diff: `d-${id}`,
  status: 'survived',
  ...more,
});

const facts = (survivors, more = {}) => ({
  since: 's0',
  addon: 'tool',
  waived: [],
  result: {
    files: ['src/a.mjs'],
    unitSuites: ['tests/unit/a.test.mjs'],
    counts: { killed: 8, survived: survivors.length },
    survivors,
    log: null,
  },
  ...more,
});

const gate = (status, runFacts, more = {}) => ({ status, stdout: '', stderr: '', facts: runFacts, ...more });

const openRecord = (more = {}) => ({
  mutation: {
    state: 'round',
    addon: 'tool',
    files: 1,
    killed: 8,
    score: null,
    targets: 2,
    closed: 0,
    unproven: ['a', 'b'],
    claims: [],
    questions: [],
    ...more,
  },
});

const DIFF = 'diff --git a/src/a.mjs b/src/a.mjs\n--- a/src/a.mjs\n+++ b/src/a.mjs\n@@ -1,3 +1,3 @@\n';

// A repository in memory. `log` holds every change the step asks for.
function memory({ files = {}, atHead = {}, changed = [], diffed = [], runs = [], record = {}, saved = null, ...over }) {
  const tree = new Map(Object.entries({ 'src/a.mjs': 'one\ntwo\nthree\n', ...files }));
  const log = [];
  const state = { record, facts: saved, waivers: [] };
  const port = {
    read: (path) => tree.get(path) ?? null,
    write: (path, text) => tree.set(path, text),
    exists: (path) => tree.has(path),
    isDir: () => false,
    planFiles: () => [PLAN],
    sourceLines: () => (file) => tree.get(file)?.split('\n') ?? null,
    waivers: () => ({ waivers: state.waivers }),
    writeWaivers: (waivers) => {
      state.waivers = waivers;
    },
    head: () => 'head1',
    ignoresCase: () => false,
    readAtHead: (path) => atHead[path] ?? null,
    trackedFiles: () => ['tests/unit/a.test.mjs'],
    changedPaths: () => changed,
    isChanged: () => false,
    isRepository: () => false,
    snapshot: () => 'base1',
    changedSince: () => diffed,
    diff: () => ({ text: DIFF }),
    unstage: (path) => log.push(`unstage ${path}`),
    resetPath: (path) => log.push(`reset ${path}`),
    restorePath: (from, path) => log.push(`restore ${from} ${path}`),
    readRecord: () => state.record,
    writeRecord: (slug, phase, value) => {
      state.record = value;
    },
    readFacts: () => state.facts,
    promoteFacts: (slug, phase, name) => log.push(`promote ${name}`),
    runGate: (slug, phase, options) => {
      log.push(`gate ${options.name ?? 'facts.json'}`);
      const run = runs.shift();
      if (run.facts !== null && options.name === undefined) state.facts = run.facts;
      return run;
    },
    runCommand: () => 0,
    lateCommits: () => null,
    lintStop: () => null,
    formatSuites: () => ({ code: 0, lines: [] }),
    oldLintErrors: () => ({ entries: [] }),
    ...over,
  };
  return { port, tree, log, state };
}

const fresh = (more = {}) => memory({ files: { [PHASE]: phaseHead, [PLAN]: planHead }, ...more });

const inRound = ({ card = roundCard(), record = openRecord(), ...more } = {}) =>
  memory({
    files: {
      [PHASE]: `${phaseHead}\n${card}`,
      [PLAN]: `${planHead.trimEnd()}\n| S02 | ${ROUND_TITLE} | in progress |\n`,
      'tests/unit/a.test.mjs': '',
    },
    record,
    saved: facts([survivor('a', 1), survivor('b', 2)]),
    ...more,
  });

const run = (repo, ...words) => mutationStep(words, repo.port);
const step = (repo, verb, ...rest) => run(repo, verb, 'calc', 'P3', ...rest);
const stopped = (stderr) => ({ code: 2, stdout: '', stderr: `${stderr}\n` });

test('every malformed command line is a usage error', () => {
  const usage = { code: 2, stdout: '', stderr: USAGE };
  for (const words of [[], ['nope', 'calc', 'P3'], ['open'], ['open', '-x', 'P3'], ['open', 'calc', '3']]) {
    assert.deepEqual(run(fresh(), ...words), usage);
  }
  for (const words of [
    ['open', '--no'],
    ['check', '--claim'],
    ['check', '--claim', 'x'],
    ['fail'],
    ['fail', '--reason', ' '],
    ['verdict', '--confirmed'],
    ['settle', '--result'],
    ['late', 'x'],
  ]) {
    const [verb, ...rest] = words;
    assert.deepEqual(step(fresh(), verb, ...rest), usage, words.join(' '));
  }
});

test('open stops on a missing phase file and on an open round', () => {
  assert.deepEqual(step(memory({}), 'open'), stopped(`phase file not found: ${PHASE}`));
  assert.deepEqual(step(inRound(), 'open'), stopped('mutation fix round already open: S02'));
});

test('a gate stop reverts the run and passes its lines with code 1', () => {
  const repo = fresh({ runs: [gate(1, null, { stdout: 'Mutation stopped: x\n' })] });
  assert.deepEqual(step(repo, 'open'), { code: 1, stdout: 'Mutation stopped: x\n', stderr: '' });
});

test('a failed gate run without output is reported with code 2', () => {
  const repo = fresh({ runs: [gate(7, null)] });
  assert.deepEqual(step(repo, 'open'), stopped('mutation-run.mjs failed with exit 7'));
});

test('a skipped step records no addon, and a second open repeats its line', () => {
  const repo = fresh({ runs: [gate(0, null, { stdout: 'Mutation: skipped - x\n' })] });
  assert.equal(step(repo, 'open').stdout, 'Mutation: skipped - x\n');
  assert.equal(repo.state.record.mutation.addon, null);
  assert.equal(step(repo, 'open').code, 0);
});

test('a run without targets ends the step, and a failed diff stops it', () => {
  const clean = fresh({ runs: [gate(0, facts([]))] });
  assert.match(step(clean, 'open').stdout, /^Mutation: tool - 1 files, 8 killed, 0 unproven survivors/);
  assert.equal(clean.state.record.mutation.state, 'ended');
  const broken = fresh({ runs: [gate(0, facts([]))], diff: () => ({ failed: 'ENOBUFS' }) });
  assert.deepEqual(step(broken, 'open'), stopped('git diff failed: ENOBUFS'));
});

test('no path means no diff', () => {
  const none = facts([]);
  none.result.files = [];
  const repo = fresh({ runs: [gate(0, none)], diff: () => assert.fail('diff called') });
  assert.equal(step(repo, 'open').code, 0);
});

test('open writes the Card and plan row, without a No coverage section', () => {
  const repo = fresh({ runs: [gate(2, facts([survivor('a', 1)]))] });
  assert.deepEqual(step(repo, 'open'), { code: 3, stdout: 'Dispatch: S02\n', stderr: '' });
  const card = repo.tree.get(PHASE);
  assert.ok(card.includes(`## S02 - ${ROUND_TITLE}\n`));
  assert.ok(card.includes('- **Targets:**\n  - `a` - `src/a.mjs:1` M -> `d-a`\n'));
  assert.ok(card.includes('- **Files:** edit `tests/unit/a.test.mjs`\n'));
  assert.ok(!card.includes('No coverage'));
  assert.ok(repo.tree.get(PLAN).includes(`| S02 | ${ROUND_TITLE} | in progress |`));
  assert.equal(repo.state.record.mutation.state, 'round');
});

test('open lists no-coverage survivors and old lint fixes', () => {
  const repo = fresh({
    runs: [gate(2, facts([survivor('n', 2, { status: 'no-coverage' })]))],
    oldLintErrors: () => ({ entries: [{ path: 'tests/unit/a.test.mjs', line: 1, rules: 'r', text: 't' }] }),
  });
  assert.equal(step(repo, 'open').code, 3);
  const card = repo.tree.get(PHASE);
  assert.ok(card.includes('- **Targets:** none\n'));
  assert.ok(card.includes('- **No coverage:**\n  - `src/a.mjs` - 1 no-coverage mutants on lines 2\n'));
  assert.ok(card.includes('- **Old lint fixes:**\n  - tests/unit/a.test.mjs:1 r - t\n'));
});

test('open creates a suite when no unit suite may be edited', () => {
  const none = facts([survivor('a', 1)]);
  none.result.unitSuites = ['tests/acceptance/a.test.mjs'];
  const repo = fresh({ runs: [gate(2, none)] });
  assert.equal(step(repo, 'open').code, 3);
  assert.ok(repo.tree.get(PHASE).includes('- **Files:** create `tests/unit/p03-survivors.test.mjs`\n'));
});

test('a lint stop while opening a round prints its lines with code 1', () => {
  for (const over of [
    { lintStop: () => ['Lint stopped: a', 'b'] },
    { formatSuites: () => ({ code: 3, lines: ['Lint stopped: a', 'b'] }) },
    { oldLintErrors: () => ({ stop: ['Lint stopped: a', 'b'] }) },
  ]) {
    const repo = fresh({ runs: [gate(2, facts([survivor('a', 1)]))], ...over });
    assert.deepEqual(step(repo, 'open'), { code: 1, stdout: 'Lint stopped: a\nb\n', stderr: '' });
    assert.equal(repo.tree.get(PHASE), phaseHead);
  }
});

test('a phase without a usable runner stops with code 1', () => {
  const phase = phaseHead.replace('"tests/unit/*.test.mjs"', '');
  const repo = memory({ files: { [PHASE]: phase, [PLAN]: planHead }, runs: [gate(2, facts([survivor('a', 1)]))] });
  const out = step(repo, 'open');
  assert.equal(out.code, 1);
  assert.match(out.stdout, /^done-when: no usable runner - /);
});

test('check, fail, and verdict need an open round', () => {
  assert.deepEqual(step(fresh(), 'check'), stopped('no open mutation fix round'));
});

const overReasons = [
  ['changed src/a.mjs outside unitSuites', ['check'], ['src/a.mjs']],
  ['no test change and no claim', ['check'], []],
  ['gave up', ['fail', '--reason', 'gave\nup'], []],
];

for (const [reason, [verb, ...rest], diffed] of overReasons) {
  test(`a round ends: ${reason.split(' ')[0]}`, () => {
    const repo = inRound({ diffed });
    const out = step(repo, verb, ...rest);
    assert.equal(out.code, 0);
    assert.ok(out.stdout.startsWith(`Mutation round over: ${reason}\n`));
    assert.ok(out.stdout.endsWith('Commit: docs(calc): record P03 mutation round\n'));
    assert.ok(repo.tree.get(PHASE).includes(`- **Outcome:** round over - ${reason}`));
    assert.ok(repo.tree.get(PLAN).includes('| completed |\n'));
    assert.equal(repo.state.record.mutation.state, 'ended');
  });
}

test('a round revert leaves a nested repository and a committed Feature Queue change alone', () => {
  const repo = inRound({
    diffed: ['.workflow/feature-queue.json', 'lib/inner/x', 'src/a.mjs', '.workflow/plans/calc/plan.md'],
    changed: ['lib/inner/'],
  });
  assert.ok(step(repo, 'check').stdout.startsWith('Mutation round over: changed lib/inner/x outside unitSuites\n'));
  assert.deepEqual(repo.log, ['restore base1 src/a.mjs']);
});

test('a run revert unstages beside a nested repository and resets the rest', () => {
  const card = roundCard().replace('edit `tests/unit/a.test.mjs`', 'edit `tests/unit/`');
  const repo = inRound({
    card,
    changed: ['tests/unit/inner/', 'tests/unit/inner/a.mjs', 'tests/unit/a.test.mjs', PLAN, 'other'],
    runs: [gate(1, null, { stdout: 'Mutation stopped: x\n' })],
  });
  repo.tree.set(PLAN, planHead);
  assert.equal(step(repo, 'open', '--again').code, 1);
  assert.deepEqual(repo.log, [
    'gate facts.json',
    'unstage tests/unit/inner/a.mjs',
    'reset tests/unit/a.test.mjs',
    `reset ${PLAN}`,
  ]);
});

test('check accepts claims about targets and asks for a review', () => {
  const repo = inRound();
  const out = step(repo, 'check', '--claim', 'a=same', '--claim', 'z=no');
  assert.deepEqual(out, { code: 4, stdout: 'Review: S02\n', stderr: 'claim ignored: z is not under Targets of S02\n' });
  assert.ok(repo.tree.get(PHASE).includes('- **Claims:**\n  - `a` - same\n- **Waiver drafts:**\n  - `a` - '));
});

const claimed = () => roundCard(['- **Claims:**', '  - `a` - same']);
const judged = (more = {}) => inRound({ card: claimed(), diffed: ['tests/unit/a.test.mjs'], ...more });

test('verdict stops on an unknown claim and on a round not awaiting review', () => {
  assert.deepEqual(step(judged(), 'verdict', '--confirmed', 'q=r'), stopped('q is no claim of S02'));
  assert.deepEqual(step(inRound(), 'verdict'), stopped('round S02 is not awaiting review'));
});

test('verdict with a passing rerun promotes its facts', () => {
  const repo = judged({ runs: [gate(0, facts([]))] });
  const out = step(repo, 'verdict', '--confirmed', 'a=same');
  assert.equal(out.code, 0);
  assert.match(out.stdout, /Mutation fix round: closed 2 of 2 survivors, 1 equivalents/);
  assert.ok(repo.log.includes('promote rerun-facts.json'));
  assert.equal(repo.state.record.mutation.state, 'ended');
});

test('verdict with a failing rerun reverts the tests', () => {
  const repo = judged({ runs: [gate(1, null, { stdout: 'Mutation stopped: slow\n' })] });
  const out = step(repo, 'verdict');
  assert.ok(out.stdout.startsWith("Mutation rerun failed: slow - the round's tests were reverted\n"));
  assert.ok(repo.log.includes('restore base1 tests/unit/a.test.mjs'));
  assert.ok(!repo.log.includes('promote rerun-facts.json'));
});

test('a rerun that breaks the contract or misbehaves stops', () => {
  const breach = 'Mutation stopped: gate script broke the Mutation Contract - x';
  const broke = judged({ runs: [gate(1, null, { stdout: `${breach}\n` })] });
  assert.deepEqual(step(broke, 'verdict'), { code: 1, stdout: `${breach}\n`, stderr: '' });
  const odd = judged({ runs: [gate(9, null, { stderr: 'boom\n' })] });
  assert.deepEqual(step(odd, 'verdict'), stopped('boom'));
});

test('a take-back whose Done when fails reverts the tests without a rerun', () => {
  const repo = judged({ runCommand: () => 1 });
  const out = step(repo, 'verdict', '--took-back', 'a - wrong');
  assert.ok(out.stdout.startsWith("Mutation round: Done when failed - the round's tests were reverted\n"));
  assert.ok(repo.tree.get(PHASE).includes('- **Taken back:**\n  - a - wrong'));
  assert.deepEqual(repo.log, ['restore base1 tests/unit/a.test.mjs']);
});

test('a rejected claim waits for settle', () => {
  const repo = judged({ diffed: [] });
  const out = step(repo, 'verdict', '--rejected', 'a=i | c | m');
  assert.equal(out.code, 5);
  assert.ok(out.stdout.includes('Settle: a - input: i - code: c; mutant: m\n'));
  assert.equal(repo.state.record.mutation.state, 'settle');
});

const claim = { id: 'a', covers: ['a'], path: 'src/a.mjs', line: 1, input: 'i', code: 'c', mutant: 'm' };
const settling = () => inRound({ record: openRecord({ state: 'settle', claims: [claim] }) });

test('settle stops without rejected claims and on an unknown id', () => {
  assert.deepEqual(step(fresh(), 'settle'), stopped('no rejected claims to settle in P03'));
  assert.deepEqual(step(settling(), 'settle', '--result', 'q=fixed'), stopped('q is no rejected claim of P03'));
  assert.equal(step(settling(), 'settle', '--result', 'a=later').code, 2);
});

test('each settle word decides the claim', () => {
  const expected = {
    fixed: { unproven: ['b'], questions: 0, line: false },
    'needs-test': { unproven: ['a', 'b'], questions: 0, line: false },
    'dropped - why': { unproven: ['b'], questions: 0, line: true },
    open: { unproven: ['a', 'b'], questions: 1, line: false },
  };
  for (const [word, want] of Object.entries(expected)) {
    const repo = settling();
    const out = step(repo, 'settle', '--result', `a=${word}`);
    assert.equal(out.code, 0, word);
    assert.deepEqual(repo.state.record.mutation.unproven, want.unproven, word);
    assert.equal(repo.state.record.mutation.questions.length, want.questions, word);
    assert.equal(out.stdout.startsWith('Claim dropped: a - why\n'), want.line, word);
  }
});

const commits = { commits: [{ parents: ['p0'], card: { id: 'S04' } }], completed: [] };
const lateRepo = (more) => fresh({ record: { suite: { head: 'h0' } }, ...more });

test('late stops without a full run', () => {
  assert.deepEqual(step(fresh(), 'late'), stopped('no full run to measure Late Fixes from'));
});

test('late without commits only marks what it measured', () => {
  const repo = lateRepo({ lateCommits: () => ({ commits: [], completed: [] }) });
  assert.deepEqual(step(repo, 'late'), { code: 0, stdout: '', stderr: '' });
  assert.equal(repo.state.record.late.measured, 'head1');
  assert.deepEqual(repo.log, []);
});

test('late with commits records the survivors, or the Cards not measured', () => {
  const measured = lateRepo({ lateCommits: () => commits, runs: [gate(2, facts([survivor('a', 1)]))] });
  assert.equal(step(measured, 'late').code, 0);
  assert.deepEqual(measured.state.record.late.survivors, ['a']);

  const failed = lateRepo({ lateCommits: () => commits, runs: [gate(1, null, { stdout: 'Mutation stopped: t\n' })] });
  assert.equal(step(failed, 'late').stdout, 'Mutation of Late Fix S04 failed: t\n');
  assert.deepEqual(failed.state.record.late.notMeasured, ['S04']);

  const odd = lateRepo({ lateCommits: () => commits, runs: [gate(3, null)] });
  assert.deepEqual(step(odd, 'late'), stopped('mutation-run.mjs failed with exit 3'));
});

const opening = (files, more = {}) =>
  memory({
    files: { [PHASE]: phaseHead, [PLAN]: planHead, ...files },
    runs: [gate(2, facts([survivor('a', 1)]))],
    ...more,
  });

test('open stops on a missing plan, Gate suite line, or slices table', () => {
  assert.deepEqual(step(memory({ files: { [PHASE]: phaseHead } }), 'open'), stopped(`plan not found: ${PLAN}`));
  const noSuite = opening({ [PHASE]: phaseHead.replace('- suite:', '- other:') });
  assert.deepEqual(step(noSuite, 'open'), stopped(`no Gate suite line in ${PHASE}`));
  for (const plan of ['# Plan\n', '# Plan\n## P03 slices\n']) {
    assert.deepEqual(step(opening({ [PLAN]: plan }), 'open'), stopped(`no P03 slices table in ${PLAN}`));
  }
});

test('open stops with code 1 on a suite path that no shell can quote', () => {
  const odd = facts([survivor('a', 1)]);
  odd.result.unitSuites = ['tests/unit/a\'"$.test.mjs'];
  const out = step(fresh({ runs: [gate(2, odd)] }), 'open');
  assert.equal(out.code, 1);
  assert.match(out.stdout, /^Mutation stopped: cannot quote /);
});

test('verdict and settle stop on a claim without a reason', () => {
  assert.deepEqual(step(judged(), 'verdict', '--confirmed', 'a='), stopped('no reason for a'));
  assert.deepEqual(step(settling(), 'settle', '--result', 'a=dropped'), stopped('no reason for a'));
});

test('an open round without a Round base, or without a Done when to check, stops', () => {
  const noBase = inRound({ card: roundCard().replace('- **Round base:** `base1`\n', '') });
  assert.deepEqual(step(noBase, 'check'), stopped('no Round base on S02'));
  const noDone = judged({ card: claimed().replace(/- \*\*Done when:\*\*.*\n/, '') });
  assert.deepEqual(step(noDone, 'verdict', '--took-back', 'a - wrong'), stopped('no Done when on S02'));
});

test('verdict stops with code 1 on a malformed Waiver File', () => {
  const repo = judged({ diffed: [], waivers: () => ({ breach: 'waivers is missing' }) });
  const out = step(repo, 'verdict', '--confirmed', 'a=same');
  assert.equal(out.code, 1);
  assert.ok(out.stdout.startsWith('Mutation stopped: Waiver File is malformed - waivers is missing\nContinue: '));
});

test('late stops with code 1 on a contract breach', () => {
  const breach = 'Mutation stopped: gate script broke the Mutation Contract - x';
  const repo = lateRepo({ lateCommits: () => commits, runs: [gate(1, null, { stdout: `${breach}\n` })] });
  assert.deepEqual(step(repo, 'late'), { code: 1, stdout: `${breach}\n`, stderr: '' });
});

// ---- the command line and the Gate section ----

test('a phase number and each verb option must have their whole shape', () => {
  const usage = { code: 2, stdout: '', stderr: USAGE };
  for (const phase of ['xP3', 'P3x']) assert.deepEqual(run(fresh(), 'open', 'calc', phase), usage, phase);
  assert.deepEqual(step(fresh(), 'open', '--again', 'x'), usage);
  for (const [verb, ...rest] of [
    ['check', '--nope', 'a=x'],
    ['check', '--claim', '=x'],
    ['fail', '--why', 'x'],
    ['fail', '--reason', 'x', 'y'],
  ]) {
    assert.deepEqual(step(inRound(), verb, ...rest), usage, rest.join(' '));
  }
});

const skippedRecord = { mutation: { state: 'ended', addon: null } };
const recorded = (phase) => memory({ files: { [PHASE]: phase, [PLAN]: planHead }, record: skippedRecord });

test('a recorded skipped step reads the mutation line of the Gate section alone', () => {
  const cases = [
    ['# P03\n  - mutation: none\n- **Gate:** all\n  - mutation: skipped - no tool\n', 'skipped - no tool'],
    ['# P03\n- **Gate:**\n  - mutation: none   \n', 'none'],
    ['# P03\n\n- **Gate:**\n  - mutation: `none`\n', 'none'],
    ['# P03\n\n- **Gate:**\n  - mutation: skipped - a\u2028b\n', 'skipped - a\u2028b'],
    ['# P03\n\n- **Gate:**\n', 'skipped - Mutation Config is none'],
  ];
  for (const [phase, line] of cases) {
    assert.deepEqual(step(recorded(phase), 'open'), { code: 0, stdout: `Mutation: ${line}\n`, stderr: '' }, phase);
  }
});

test('a suite line outside a Gate section is no Gate suite line', () => {
  const repo = opening({ [PHASE]: phaseHead.replace('- **Gate:**', '- **Other:**') });
  assert.deepEqual(step(repo, 'open'), stopped(`no Gate suite line in ${PHASE}`));
});

test('a Gate suite line without a code span is no Gate suite line', () => {
  const repo = opening({ [PHASE]: phaseHead.replace('`node --test "tests/unit/*.test.mjs"`', 'node --test') });
  assert.deepEqual(step(repo, 'open'), stopped(`no Gate suite line in ${PHASE}`));
});

test('a Gate section on the second line of the phase file is read', () => {
  const phase = '# P03\n- **Gate:**\n  - suite: `node --test "tests/unit/*.test.mjs"`\n';
  assert.equal(step(opening({ [PHASE]: phase }), 'open').stdout, 'Dispatch: S01\n');
});

// ---- which rounds are this run's, and what a revert touches ----

test('only a plan row that is in progress keeps a round open', () => {
  const files = (row) => ({
    [PHASE]: `${phaseHead}\n${roundCard()}`,
    [PLAN]: `${planHead}${row}\n`,
  });
  const skip = () => [gate(0, null, { stdout: 'Mutation: skipped - x\n' })];
  const padded = memory({ files: files('|   S02   | t |   in progress   |   '), runs: skip() });
  assert.deepEqual(step(padded, 'open'), stopped('mutation fix round already open: S02'));
  const tight = memory({ files: files('|S02|t|in progress|'), runs: skip() });
  assert.deepEqual(step(tight, 'open'), stopped('mutation fix round already open: S02'));
  for (const row of ['see | S02 | t | in progress |', '| S02 | t | in progress | later']) {
    assert.equal(step(memory({ files: files(row), runs: skip() }), 'open').code, 0, row);
  }
});

test('a round Card that HEAD holds is not a round of this run', () => {
  const repo = inRound({ atHead: { [PHASE]: `${phaseHead}\n${roundCard()}` } });
  assert.deepEqual(step(repo, 'check'), stopped('no open mutation fix round'));
});

test('a gate stop without a round of this run resets no changed path', () => {
  const stop = () => [gate(1, null, { stdout: 'Mutation stopped: x\n' })];
  // The last name is an ordinary file name with spaces.
  const changed = [PLAN, PHASE, '.workflow/mutation-waivers.json', 'src/a.mjs', 'Stryker was here'];
  const repo = fresh({ changed, runs: stop() });
  assert.equal(step(repo, 'open').code, 1);
  assert.deepEqual(repo.log, ['gate facts.json']);

  const gone = fresh();
  gone.port.runGate = () => {
    gone.tree.delete(PHASE);
    return stop()[0];
  };
  assert.deepEqual(step(gone, 'open'), { code: 1, stdout: 'Mutation stopped: x\n', stderr: '' });
});

test('a gate stop resets the files of an earlier round of this run, also one whose Card names none', () => {
  const card = `${roundCard()}\n## S03 - Kill P03 mutation survivors, round 1\n\n- **Kind:** fix\n`;
  const repo = memory({
    files: { [PHASE]: `${phaseHead}\n${card}`, [PLAN]: planHead },
    changed: ['tests/unit/a.test.mjs', PHASE, 'other'],
    runs: [gate(1, null, { stdout: 'Mutation stopped: x\n' })],
  });
  assert.equal(step(repo, 'open', '--again').code, 1);
  assert.deepEqual(repo.log, ['gate facts.json', 'reset tests/unit/a.test.mjs', `reset ${PHASE}`]);
});

const finished = (over) =>
  memory({
    files: { [PHASE]: `${phaseHead}\n${roundCard()}`, [PLAN]: planHead, 'tests/unit/a.test.mjs': '' },
    record: { mutation: { state: 'ended' } },
    changed: ['tests/unit/a.test.mjs', PHASE],
    runs: [gate(2, facts([survivor('a', 1)]))],
    ...over,
  });

test('a lint stop for a further round reverts the earlier round and keeps the record', () => {
  for (const over of [
    { lintStop: () => ['Lint stopped: a'] },
    { formatSuites: () => ({ code: 3, lines: ['Lint stopped: a'] }) },
    { oldLintErrors: () => ({ stop: ['Lint stopped: a'] }) },
  ]) {
    const repo = finished(over);
    assert.deepEqual(step(repo, 'open', '--again'), { code: 1, stdout: 'Lint stopped: a\n', stderr: '' });
    assert.deepEqual(repo.log, ['gate facts.json', 'reset tests/unit/a.test.mjs', `reset ${PHASE}`]);
    assert.deepEqual(repo.state.record, { mutation: { state: 'ended' } });
  }
});

test('the suites of the new Card are formatted, and only the Formatted lines are printed', () => {
  const asked = [];
  const formatSuites = (request) => {
    asked.push(request);
    return { code: 0, lines: ['Formatted: tests/unit/a.test.mjs', 'skipped formatting'] };
  };
  const repo = fresh({ runs: [gate(2, facts([survivor('a', 1)]))], formatSuites });
  assert.equal(step(repo, 'open').stdout, 'Formatted: tests/unit/a.test.mjs\nDispatch: S02\n');
  assert.deepEqual(asked, [{ slug: 'calc', id: 'S02', files: ['tests/unit/a.test.mjs'] }]);
});

// ---- the gate run of open ----

test('a gate exit that does not fit its facts stops with its stderr or its exit status', () => {
  const failed = (status) => stopped(`mutation-run.mjs failed with exit ${status}`);
  assert.deepEqual(step(fresh({ runs: [gate(2, null)] }), 'open'), failed(2));
  assert.deepEqual(step(fresh({ runs: [gate(9, facts([]))] }), 'open'), failed(9));
  assert.deepEqual(step(fresh({ runs: [gate(9, null, { stderr: 'boom\n' })] }), 'open'), {
    code: 2,
    stdout: '',
    stderr: 'boom\n',
  });
});

test('a step without a gate run records no addon and keeps only asked questions', () => {
  const skip = () => [gate(0, null, { stdout: 'Mutation: skipped - x\n' })];
  const plain = fresh({ runs: skip() });
  step(plain, 'open');
  assert.deepEqual(plain.state.record.mutation, { head: 'head1', addon: null, state: 'ended' });
  const questions = [{ id: 'q' }];
  const asked = fresh({ runs: skip(), record: { mutation: { questions } } });
  step(asked, 'open', '--again');
  assert.deepEqual(asked.state.record.mutation, { head: 'head1', addon: null, questions, state: 'ended' });
});

test('a run without targets records no round', () => {
  const repo = fresh({ runs: [gate(0, facts([]))] });
  step(repo, 'open');
  const { score, ...mutation } = repo.state.record.mutation;
  assert.equal(score.value, '100.0');
  assert.deepEqual(mutation, {
    head: 'head1',
    addon: 'tool',
    state: 'ended',
    files: 1,
    killed: 8,
    targets: null,
    closed: null,
    unproven: [],
    claims: [],
    questions: [],
  });
});

test('a malformed Waiver File gives the summary no waivers line', () => {
  const waivers = () => ({ breach: 'waivers is missing' });
  const clean = fresh({ runs: [gate(0, facts([]))], waivers });
  assert.doesNotMatch(step(clean, 'open').stdout, /Mutation waivers/);
  assert.equal(step(fresh({ runs: [gate(2, facts([survivor('a', 1)]))], waivers }), 'open').code, 3);
});

test('a mutated file that cannot be read never counts as changed on every line', () => {
  const found = facts([survivor('a', 1)]);
  found.result.files = ['src/a.mjs', 'src/gone.mjs'];
  const repo = fresh({ runs: [gate(2, found)] });
  assert.equal(step(repo, 'open').code, 3);
  assert.equal(repo.state.record.mutation.score.limit, true);
});

test('a last line without a line feed counts as a line of the file', () => {
  const repo = fresh({ runs: [gate(2, facts([survivor('a', 1)]))] });
  repo.tree.set('src/a.mjs', 'one\ntwo\nthree\nfour');
  step(repo, 'open');
  assert.equal(repo.state.record.mutation.score.limit, true);
});

test('the diff covers the mutated files and the files of the survivors', () => {
  const asked = [];
  const diff = (since, paths) => {
    asked.push([since, [...paths].sort()]);
    return { text: DIFF };
  };
  const found = facts([survivor('a', 1, { file: 'src/b.mjs' })]);
  step(fresh({ runs: [gate(2, found)], diff }), 'open');
  assert.deepEqual(asked, [['s0', ['src/a.mjs', 'src/b.mjs']]]);
});

test('nothing is scored when no kill and no survivor lies on a changed line', () => {
  const found = facts([survivor('a', 9)]);
  found.result.killedLines = { 'src/a.mjs': [9] };
  const out = step(fresh({ runs: [gate(2, found)] }), 'open');
  assert.match(out.stdout, /^Mutation: tool - 1 files, nothing to score on changed lines\n/);
});

// ---- the summary of a recorded or settled step ----

const endedRound = { mutation: { ...openRecord().mutation, state: 'ended', closed: 2, unproven: [] } };
const ROUND_LINES = [
  'Mutation: tool - 1 files, nothing to score on changed lines',
  'Mutation fix round: closed 2 of 2 survivors, 1 equivalents',
  'Equivalent: a - same',
  '',
].join('\n');
const confirmedSubs = ['- **Confirmed equivalents:**', '  - `a` - same'];
const confirmedCard = (subs = confirmedSubs) =>
  roundCard().replace('- **Confirmed equivalents:** none', subs.join('\n'));
const preamble = `# P03\n\n${confirmedSubs.join('\n')}\n\n`;
const printed = (phase, record) => step(memory({ files: { [PHASE]: phase, [PLAN]: planHead }, record }), 'open').stdout;

test('a recorded round repeats the equivalents of its last round Card', () => {
  assert.equal(printed(`${phaseHead}\n${confirmedCard()}`, endedRound), ROUND_LINES);
});

test('a recorded step lists no equivalents without a round or without a round Card', () => {
  const none = { mutation: { ...endedRound.mutation, targets: null, closed: null } };
  assert.equal(
    printed(`${phaseHead}\n${confirmedCard()}`, none),
    'Mutation: tool - 1 files, nothing to score on changed lines\n',
  );
  assert.equal(
    printed(`${preamble}${phaseHead}`, endedRound),
    'Mutation: tool - 1 files, nothing to score on changed lines\nMutation fix round: closed 2 of 2 survivors, 0 equivalents\n',
  );
});

const settlingWith = (phase, more = {}) =>
  memory({
    files: { [PHASE]: phase, [PLAN]: planHead },
    record: openRecord({ state: 'settle', claims: [claim] }),
    ...more,
  });
const settled = (equivalents, waivers = []) =>
  [
    'Mutation: tool - 1 files, nothing to score on changed lines',
    ...waivers,
    `Mutation fix round: closed 1 of 2 survivors, ${equivalents.length} equivalents`,
    ...equivalents,
    '',
  ].join('\n');

test('settle without saved facts counts no new waiver for an equivalent without a source line', () => {
  const repo = settlingWith(`${phaseHead}\n${confirmedCard()}`, { waivers: () => ({ waivers: [{}] }) });
  const out = step(repo, 'settle', '--result', 'a=fixed');
  assert.equal(
    out.stdout,
    settled(['Equivalent: a - same'], ['Mutation waivers: 1 persisted, 0 matched this run, 0 new']),
  );
  assert.equal(repo.state.record.mutation.score, null);
});

test('only a whole Confirmed equivalents line is an equivalent', () => {
  const card = confirmedCard(['- **Confirmed equivalents:**', '  - `b`', '  - see - `y` - r', '  - `z` and more']);
  const out = step(settlingWith(`${phaseHead}\n${card}`), 'settle', '--result', 'a=fixed');
  assert.equal(out.stdout, settled(['Equivalent: b - ']));
});

test('settle reads a round Card without Confirmed equivalents, and no Card at all', () => {
  const bare = roundCard().replace('- **Confirmed equivalents:** none\n', '');
  for (const phase of [`${phaseHead}\n${bare}`, `${preamble}${phaseHead}`]) {
    assert.equal(step(settlingWith(phase), 'settle', '--result', 'a=fixed').stdout, settled([]), phase);
  }
});

test('a Waiver draft over ten or more survivors is read', () => {
  const json = JSON.stringify({ file: 'src/a.mjs', mutator: 'M', source: 'one', diff: 'x', occurrences: [1] });
  const card = confirmedCard([
    '- **Waiver drafts:**',
    `  - \`a\` - \`${json}\` - 12 survivors: \`a\``,
    ...confirmedSubs,
  ]);
  const out = step(settlingWith(`${phaseHead}\n${card}`), 'settle', '--result', 'a=fixed');
  assert.equal(out.stdout, settled(['Equivalent: a - same']));
});

test('settle names the missing phase file, and a record without claims has none to settle', () => {
  const record = openRecord({ state: 'settle', claims: undefined });
  assert.deepEqual(step(memory({ record }), 'settle', '--result', 'a=fixed'), stopped('a is no rejected claim of P03'));
  const none = openRecord({ state: 'settle', claims: [] });
  assert.deepEqual(step(memory({ record: none }), 'settle'), stopped(`phase file not found: ${PHASE}`));
});

// ---- the Card of the fix round ----

const DECISIONS =
  '- **Decisions:** add or change assertions only in paths matching Files; assert behavior the spec requires, never incidental formatting, ordering, or timing; to claim a target equivalent instead of killing it, end the report with one line per claim: Equivalent: <id> - <reason>; in a Targets line the code after -> replaces the original code';
const fixCard = ({ cover = '', targets, found = [], fixes = [], files, decisions = '', done }) =>
  [
    `## S02 - ${ROUND_TITLE}`,
    '',
    '- **Kind:** fix',
    `- **Goal:** Each target survivor is killed by a unit-suite assertion or claimed equivalent with a one-line reason, and each critique line is resolved.${cover}`,
    '- **Depends on:** none',
    '- **Tier:** senior - mutation fix round',
    '- **Review:** none',
    '- **Restores:** mutation - round 1 of 1',
    '- **Round base:** `base1`',
    ...targets,
    ...found,
    '- **Critique:** none',
    ...fixes,
    '- **Confirmed equivalents:** none',
    `- **Files:** ${files}`,
    '- **Patterns:** none',
    `${DECISIONS}${decisions}`,
    '- **Do not:** edit production code, `tests/acceptance`, a tool config, or `mutation.workflow.json`; run the mutation gate or any mutation tool; /pull-work reruns it; commit',
    `- **Done when:** \`${done}\` exits 0`,
    '- **Stop and report if:** a file outside Files must change; same failure after 3 attempts',
  ].join('\n');

const oneTarget = ['- **Targets:**', '  - `a` - `src/a.mjs:1` M -> `d-a`'];
const plainCard = fixCard({
  targets: oneTarget,
  files: 'edit `tests/unit/a.test.mjs`',
  done: 'node --test --test-reporter=tap tests/unit/a.test.mjs',
});

test('the Card and its plan row follow the text before them, which loses its trailing blank lines', () => {
  const repo = fresh({ runs: [gate(2, facts([survivor('a', 1)]))] });
  repo.tree.set(PHASE, `${phaseHead}\n  \n\n`);
  step(repo, 'open');
  assert.equal(repo.tree.get(PHASE), `${phaseHead.trimEnd()}\n\n${plainCard}\n`);
  assert.equal(repo.tree.get(PLAN), `${planHead}| S02 | ${ROUND_TITLE} | in progress |\n`);
});

test('a phase file and a plan with CRLF line ends keep them', () => {
  const crlf = (text) => text.replaceAll('\n', '\r\n');
  const repo = memory({
    files: { [PHASE]: crlf(phaseHead), [PLAN]: crlf(planHead) },
    runs: [gate(2, facts([survivor('a', 1)]))],
  });
  step(repo, 'open');
  assert.equal(repo.tree.get(PHASE), crlf(`${phaseHead.trimEnd()}\n\n${plainCard}\n`));
  assert.equal(repo.tree.get(PLAN), crlf(`${planHead}| S02 | ${ROUND_TITLE} | in progress |\n`));
});

test('the Card lists no-coverage lines, waived survivors, old lint fixes, and every suite', () => {
  const found = facts([survivor('a', 1), survivor('n', 2, { status: 'no-coverage' })], { waived: ['w', 'v'] });
  found.result.unitSuites = ['tests/unit/a.test.mjs', 'tests/unit/b.test.mjs'];
  const repo = fresh({
    runs: [gate(2, found)],
    oldLintErrors: () => ({ entries: [{ path: 'tests/unit/a.test.mjs', line: 1, rules: 'r', text: 't' }] }),
  });
  step(repo, 'open');
  const expected = fixCard({
    cover: ' A unit-suite assertion covers each line range under No coverage.',
    targets: oneTarget,
    found: ['- **No coverage:**', '  - `src/a.mjs` - 1 no-coverage mutants on lines 2', '- **Waived:** 2'],
    fixes: ['- **Old lint fixes:**', '  - tests/unit/a.test.mjs:1 r - t'],
    files: 'edit `tests/unit/a.test.mjs`; edit `tests/unit/b.test.mjs`',
    decisions: '; fix each line under Old lint fixes without changing what an assertion checks',
    done: 'node --test --test-reporter=tap tests/unit/a.test.mjs tests/unit/b.test.mjs',
  });
  assert.equal(repo.tree.get(PHASE), `${phaseHead.trimEnd()}\n\n${expected}\n`);
});

const acceptanceOnly = () => {
  const found = facts([survivor('a', 1)]);
  found.result.unitSuites = ['tests/acceptance/a.test.mjs'];
  return found;
};

test('a Card without an editable suite creates the first free one and asks for no old lint errors', () => {
  const repo = fresh({ runs: [gate(2, acceptanceOnly())], oldLintErrors: () => assert.fail('asked') });
  repo.tree.set('tests/unit/p03-survivors.test.mjs', '');
  assert.equal(step(repo, 'open').code, 3);
  const expected = fixCard({
    targets: oneTarget,
    files: 'create `tests/unit/p03-survivors-2.test.mjs`',
    decisions:
      '; create `tests/unit/p03-survivors-2.test.mjs` only for a new case; with claims only, create no suite and leave its path out of the Done when',
    done: 'node --test --test-reporter=tap tests/acceptance/a.test.mjs tests/unit/p03-survivors-2.test.mjs',
  });
  assert.equal(repo.tree.get(PHASE), `${phaseHead.trimEnd()}\n\n${expected}\n`);
});

test('a plan without an Oracle line gives the Card an empty Oracle path', () => {
  const repo = opening({ [PLAN]: planHead.replace('- Oracle: `tests/acceptance`\n', '') });
  step(repo, 'open');
  assert.ok(repo.tree.get(PHASE).includes('- **Do not:** edit production code, ``, a tool config'));
});

test('the Card id follows the Card headings alone', () => {
  const repo = opening({ [PHASE]: phaseHead.replace('- **Kind:** code', '- **Kind:** code, unlike ## S09') });
  assert.equal(step(repo, 'open').stdout, 'Dispatch: S02\n');
});

test('a folder among the unit suites runs the test files in it', () => {
  const found = facts([survivor('a', 1)]);
  found.result.unitSuites = ['tests/unit'];
  const repo = fresh({ runs: [gate(2, found)], isDir: (path) => path === 'tests/unit' });
  step(repo, 'open');
  assert.ok(repo.tree.get(PHASE).includes('tests/unit/**/*.test.mjs'));
});

test('a suite line may name a test folder by a bare word', () => {
  const phase = phaseHead.replace('"tests/unit/*.test.mjs"', 'tests');
  const repo = opening({ [PHASE]: phase }, { exists: (path) => path === 'tests' });
  assert.equal(step(repo, 'open').code, 3);
});

test('an error other than a quoting refusal is passed on', () => {
  const thrown = [
    new Error('boom'),
    new Error('note: cannot quote x for both POSIX sh and PowerShell'),
    new Error('cannot quote x for both POSIX sh and PowerShell, twice'),
    { message: 'cannot quote x for both POSIX sh and PowerShell' },
  ];
  for (const error of thrown) {
    const isDir = () => {
      throw error;
    };
    assert.throws(
      () => step(opening({}, { isDir }), 'open'),
      (caught) => caught === error,
      error.message,
    );
  }
});

test('an error from the port is passed on as it is', () => {
  const runGate = () => {
    throw new Error('boom');
  };
  assert.throws(() => step(fresh({ runGate }), 'open'), /^Error: boom$/);
});

test('the plan row goes after the last row of the slices table of the phase', () => {
  const table = '## P03 slices\n\n| ID | Title | Status |\n| S01 | Add the ## sign | completed |\n';
  const after = '\nNote: a | b\n\n## P04 slices\n\n| S09 | x | completed |\n';
  const repo = opening({ [PLAN]: `# Plan\n${table}${after}` });
  step(repo, 'open');
  assert.equal(repo.tree.get(PLAN), `# Plan\n${table}| S02 | ${ROUND_TITLE} | in progress |\n${after}`);
});

test('a table without the slices heading is not the slices table', () => {
  const repo = opening({ [PLAN]: '# Plan\n\n\n| S01 | Add | completed |\n' });
  assert.deepEqual(step(repo, 'open'), stopped(`no P03 slices table in ${PLAN}`));
});

// ---- the Card's fields while the round is open ----

const inPhase = (phase, more = {}) => {
  const repo = inRound(more);
  repo.tree.set(PHASE, phase);
  return repo;
};
const review = { code: 4, stdout: 'Review: S02\n', stderr: '' };
const otherCard = (...lines) => ['## S03 - Other', '', ...lines, ''].join('\n');

test('check and fail name the missing file', () => {
  assert.deepEqual(step(memory({}), 'check'), stopped(`phase file not found: ${PHASE}`));
  assert.deepEqual(step(memory({ files: { [PHASE]: phaseHead } }), 'check'), stopped(`plan not found: ${PLAN}`));
});

test('a field of a later Card is not a field of the open round', () => {
  const noBase = roundCard().replace('- **Round base:** `base1`\n', '');
  const later = otherCard('- **Round base:** `other`', '- **Claims:**', '  - `q` - r');
  assert.deepEqual(step(inPhase(`${phaseHead}\n${noBase}\n${later}`), 'check'), stopped('no Round base on S02'));
  const repo = inPhase(`${phaseHead}\n${roundCard()}\n${later}`);
  assert.deepEqual(step(repo, 'verdict', '--confirmed', 'q=r'), stopped('q is no claim of S02'));
});

test('the Round base is read from the Card alone, past text that holds a heading mark', () => {
  const trees = [];
  const changedSince = (tree) => {
    trees.push(tree);
    return ['tests/unit/a.test.mjs'];
  };
  const marked = roundCard().replace('- **Kind:** fix', '- **Goal:** keep the ## sign');
  for (const phase of [`${phaseHead}- **Round base:** \`old\`\n${roundCard()}`, `${phaseHead}\n${marked}`]) {
    assert.deepEqual(step(inPhase(phase, { changedSince }), 'check'), review);
  }
  assert.deepEqual(trees, ['base1', 'base1']);
});

test('the field after a list is not part of the list', () => {
  const repo = inRound({ card: roundCard(['- **Why:** see - `z`']) });
  assert.equal(
    step(repo, 'check', '--claim', 'z=no', '--claim', 'a=same').stderr,
    'claim ignored: z is not under Targets of S02\n',
  );
});

test('a Card without the field holds no id', () => {
  // An id may be any text.
  assert.deepEqual(
    step(inRound(), 'verdict', '--confirmed', 'Stryker was here=x'),
    stopped('Stryker was here is no claim of S02'),
  );
});

test('the last open round of the run is the one checked', () => {
  const second = roundCard().replace('## S02', '## S03');
  const repo = inPhase(`${phaseHead}\n${roundCard()}\n${second}`, { diffed: ['tests/unit/a.test.mjs'] });
  repo.tree.set(PLAN, `${planHead}| S02 | t | in progress |\n| S03 | t | in progress |\n`);
  assert.equal(step(repo, 'check').stdout, 'Review: S03\n');
});

test('a round that is over writes its outcome under the Card and completes its row', () => {
  const phase = `${phaseHead}\n${roundCard()}   \n\n${otherCard('- **Kind:** code')}`;
  const repo = inPhase(phase);
  const other = '## P02 slices\n| S02 | old | in progress | note |\n';
  repo.tree.set(PLAN, `${other}${planHead}|  S02  | t |   in progress   |   \n`);
  step(repo, 'fail', '--reason', 'gave up');
  assert.equal(repo.tree.get(PHASE), phase.replace('exits 0\n', 'exits 0\n- **Outcome:** round over - gave up\n'));
  assert.equal(repo.tree.get(PLAN), `${other}${planHead}|  S02  | t | completed |\n`);
});

test('a round with a lost record ends without a summary or a record', () => {
  const repo = inRound({ record: {} });
  assert.equal(
    step(repo, 'fail', '--reason', 'x').stdout,
    'Mutation round over: x\nCommit: docs(calc): record P03 mutation round\n',
  );
  assert.deepEqual(repo.state.record, {});
});

const withFiles = (entries) => roundCard().replace('edit `tests/unit/a.test.mjs`', entries);
const over = (path) => new RegExp(`^Mutation round over: changed ${path} outside unitSuites\n`);

test('a Files entry holds its file, or the folder it names and everything in it', () => {
  const file = inRound({ diffed: ['tests/unit/a.test.mjs/x'] });
  assert.match(step(file, 'check').stdout, over('tests/unit/a.test.mjs/x'));
  for (const [entry, path, isDir] of [
    ['edit `tests/unit`', 'tests/unit/a.test.mjs', (p) => p === 'tests/unit'],
    ['edit `tests/unit//`', 'tests/unit/a.test.mjs', () => false],
    ['edit `tests/unit/`', 'tests/unit', () => false],
  ]) {
    const repo = inRound({ card: withFiles(entry), diffed: [path], isDir });
    assert.deepEqual(step(repo, 'check'), review, entry);
  }
});

test('the Mutation Config is never a file of the round, and a Card without Files has none', () => {
  const any = inRound({ card: withFiles('edit `**`'), diffed: ['mutation.workflow.json'] });
  assert.match(step(any, 'check').stdout, over('mutation.workflow.json'));
  const none = inRound({
    card: roundCard().replace('- **Files:** edit `tests/unit/a.test.mjs`\n', ''),
    diffed: ['tests/unit/a.test.mjs'],
  });
  assert.match(step(none, 'check').stdout, over('tests/unit/a.test.mjs'));
});

test('a test change without a claim leaves the Card as it was', () => {
  const repo = inRound({ diffed: ['tests/unit/a.test.mjs'] });
  const before = repo.tree.get(PHASE);
  assert.deepEqual(step(repo, 'check'), review);
  assert.equal(repo.tree.get(PHASE), before);
});

// ---- the claims and Waiver drafts of check ----

const claimsAfter = (subs) => `- **Confirmed equivalents:** none\n${subs.join('\n')}\n`;
const same = (id, line, more = {}) => survivor(id, line, { diff: 'x', ...more });
const draft = (id, occurrences, ids, count, source = 'one') => {
  const waiver = { file: 'src/a.mjs', mutator: 'M', source, diff: 'x', occurrences };
  return `  - \`${id}\` - \`${JSON.stringify(waiver)}\` - ${count} survivors: ${ids}`;
};
const checkedCard = (repo, ...ids) => {
  step(repo, 'check', ...ids.flatMap((id) => ['--claim', `${id}=r`]));
  return repo.tree.get(PHASE);
};
const unproven = (...ids) => openRecord({ unproven: ids });
const fourTargets = roundCard().replace(
  '  - `a` - `src/a.mjs:1` M -> `x`',
  ['a', 'c', 'n'].map((id) => `  - \`${id}\` - t`).join('\n'),
);

test('survivors that share a waiver key get one draft, and one without a source line gets none', () => {
  const saved = facts([same('a', 1), same('b', 1), same('c', 99)]);
  const repo = inRound({ card: fourTargets, saved, record: unproven('a', 'b', 'c') });
  assert.ok(
    checkedCard(repo, 'c', 'a', 'b').includes(
      claimsAfter([
        '- **Claims:**',
        '  - `c` - r',
        '  - `a` - r',
        '  - `b` - r',
        '- **Waiver drafts:**',
        draft('a', [1], '`a`, `b`', 2),
      ]),
    ),
  );
});

test('a draft lists its occurrences in ascending order and leaves no-coverage survivors out of its ids', () => {
  const saved = facts([same('b', 3), same('a', 1), same('n', 1, { status: 'no-coverage' })]);
  const repo = inRound({ card: fourTargets, saved, record: unproven('a', 'b', 'n') });
  repo.tree.set('src/a.mjs', 'x\ny\nx\n');
  assert.ok(checkedCard(repo, 'a').includes(draft('a', [1, 2], '`b`, `a`', 3, 'x')));
});

test('a draft escapes the line separators that JSON leaves raw', () => {
  const saved = facts([same('a', 1, { diff: 'p\u2028q\u2029r' })]);
  const text = checkedCard(inRound({ saved, record: unproven('a') }), 'a');
  assert.ok(text.includes('"diff":"p\\u2028q\\u2029r"'));
});

test('only the unproven survivors of the step are counted in a draft', () => {
  const saved = facts([same('a', 1), same('b', 1)]);
  assert.ok(checkedCard(inRound({ saved, record: unproven('a') }), 'a').includes(draft('a', [1], '`a`', 1)));
});

test('a lost record or lost facts give claims without a Waiver draft', () => {
  for (const more of [{ record: {} }, { saved: null }]) {
    const repo = inRound(more);
    const before = repo.tree.get(PHASE);
    assert.equal(
      checkedCard(repo, 'a'),
      before.replace('- **Confirmed equivalents:** none\n', claimsAfter(['- **Claims:**', '  - `a` - r'])),
    );
  }
});

test('the claims are saved with the CRLF line ends of the phase file', () => {
  const repo = inRound();
  repo.tree.set(PHASE, repo.tree.get(PHASE).replaceAll('\n', '\r\n'));
  const text = checkedCard(repo, 'a');
  assert.ok(text.includes('- **Claims:**\r\n  - `a` - r\r\n'));
  assert.ok(!/[^\r]\n/.test(text));
});

// ---- the verdict ----

const PASS = [
  'Mutation: tool - 1 files, 8 killed, 0 unproven survivors, score 100.0% on changed lines',
  'Mutation fix round: closed 2 of 2 survivors, 0 equivalents',
  'Commit: docs(calc): record P03 mutation round',
  '',
].join('\n');

test('a verdict after a passing rerun prints its summary and writes no empty list', () => {
  const repo = judged({ runs: [gate(0, facts([]))] });
  assert.deepEqual(step(repo, 'verdict'), { code: 0, stdout: PASS, stderr: '' });
  const text = repo.tree.get(PHASE);
  assert.ok(text.includes('- **Confirmed equivalents:** none\n'));
  assert.ok(!text.includes('Taken back'));
});

test('a target that the rerun still reports stays unproven', () => {
  const repo = judged({ runs: [gate(2, facts([survivor('a', 1)]))] });
  step(repo, 'verdict');
  assert.deepEqual(repo.state.record.mutation.unproven, ['a']);
});

test('a verdict without a test change promotes no rerun facts', () => {
  const repo = judged({ diffed: [] });
  assert.equal(step(repo, 'verdict', '--confirmed', 'a=same').code, 0);
  assert.deepEqual(repo.log, []);
});

test('a confirmed equivalent without a source line is named as not persisted', () => {
  const lost = judged({ diffed: [], saved: facts([]) });
  assert.equal(step(lost, 'verdict', '--confirmed', 'a=same').stderr, 'not persisted: a has no source line\n');
  const kept = judged({ diffed: [], saved: facts([same('a', 1)]) });
  step(kept, 'check', '--claim', 'a=same');
  assert.equal(step(kept, 'verdict', '--confirmed', 'a=same').stderr, '');
});

test('a confirmation on a Card without the Confirmed equivalents field is not written', () => {
  const card = claimed().replace('- **Confirmed equivalents:** none\n', '');
  const repo = judged({ card, diffed: [] });
  const before = repo.tree.get(PHASE);
  assert.equal(step(repo, 'verdict', '--confirmed', 'a=same').code, 0);
  assert.equal(repo.tree.get(PHASE), before);
});

test('a rejected claim that is no claim of the Card stops', () => {
  assert.deepEqual(step(judged(), 'verdict', '--rejected', 'q=i | c | m'), stopped('q is no claim of S02'));
});

test('a take-back is judged on a round without claims or changes, and on a Card without Files', () => {
  assert.equal(step(inRound(), 'verdict', '--took-back', 'a - wrong').code, 0);
  const card = claimed().replace('- **Files:** edit `tests/unit/a.test.mjs`\n', '');
  assert.equal(step(judged({ card }), 'verdict').code, 0);
});

test('a verdict without saved facts or with a target without a source line still ends the round', () => {
  for (const saved of [null, facts([same('a', 99)])]) {
    const repo = judged({ diffed: [], saved });
    assert.equal(step(repo, 'verdict', '--confirmed', 'a=same').code, 0);
    assert.equal(repo.state.record.mutation.state, 'ended');
  }
});

test('a verdict with a lost record writes no record', () => {
  const repo = judged({ record: {}, diffed: [] });
  assert.equal(step(repo, 'verdict', '--confirmed', 'a=same').code, 0);
  assert.deepEqual(repo.state.record, {});
});

test('a rerun without facts, or one that fails without stderr, stops with its exit status', () => {
  for (const status of [0, 9]) {
    const repo = judged({ runs: [gate(status, null)] });
    assert.deepEqual(step(repo, 'verdict'), stopped(`mutation-run.mjs failed with exit ${status}`));
  }
});

// ---- the Done when of a take-back ----

const A = 'tests/unit/a.test.mjs';
const NEW = 'tests/unit/new.test.mjs';
const doneCard = (files, ...suites) =>
  claimed()
    .replace('edit `tests/unit/a.test.mjs`\n', `${files}\n`)
    .replace(
      '`node --test tests/unit/a.test.mjs` exits 0',
      `${suites.map((s) => `\`node --test ${s}\``).join(' and ')} exit 0`,
    );

// The commands a take-back runs, each with the exit status that `status` gives it.
function commandsOf(repo, status = () => 0) {
  const commands = [];
  repo.port.runCommand = (command) => {
    commands.push(command);
    return status(command);
  };
  const out = step(repo, 'verdict', '--took-back', 'a - wrong');
  return { commands, out };
}
const TAP = 'node --test --test-reporter=tap';
const taken = (card, more = {}) => judged({ card, diffed: [], ...more });

test('a suite that the Card creates runs only when it exists', () => {
  const card = doneCard(`create \`${NEW}\``, `${A} ${NEW}`);
  assert.deepEqual(commandsOf(taken(card)).commands, [`${TAP} ${A}`]);
  const made = taken(card);
  made.tree.set(NEW, '');
  assert.deepEqual(commandsOf(made).commands, [`${TAP} ${A} ${NEW}`]);
  assert.deepEqual(commandsOf(taken(doneCard(`create \`${NEW}\``, NEW))).commands, []);
});

test('a suite that another Card creates stays in the Done when', () => {
  const repo = taken(doneCard(`edit \`${A}\``, `${A} ${NEW}`));
  repo.tree.set(PHASE, repo.tree.get(PHASE).replace('- **Kind:** code', `- **Files:** create \`${NEW}\``));
  assert.deepEqual(commandsOf(repo).commands, [`${TAP} ${A} ${NEW}`]);
});

test('a Done when with no missing suite needs no runner', () => {
  const repo = taken(claimed());
  repo.tree.set(PHASE, repo.tree.get(PHASE).replace('"tests/unit/*.test.mjs"', ''));
  assert.equal(commandsOf(repo).out.code, 0);
});

test('the Done when stops at its first failing command, and any failure reverts', () => {
  const card = doneCard(`edit \`${A}\``, A, NEW);
  const failedNote = "Mutation round: Done when failed - the round's tests were reverted\n";
  const passing = commandsOf(taken(card));
  assert.equal(passing.commands.length, 2);
  assert.ok(!passing.out.stdout.startsWith(failedNote));
  const second = commandsOf(taken(card), (command) => (command.endsWith(NEW) ? 1 : 0));
  assert.ok(second.out.stdout.startsWith(failedNote));
  assert.equal(commandsOf(taken(card), () => 1).commands.length, 1);
});

// ---- the run after a Late Fix, in detail ----

const twoFixes = {
  commits: [
    { parents: ['p0'], card: { id: 'S04' } },
    { parents: ['p1'], card: { id: 'S05' } },
  ],
  completed: [],
};
const measuredLate = (result, more = {}) => lateRepo({ lateCommits: () => twoFixes, runs: [result], ...more });

test('late measures from the first parent and keeps only survivors on changed lines', () => {
  const asked = [];
  const runGate = (slug, phase, options) => {
    asked.push(options);
    return gate(2, facts([survivor('a', 1), survivor('b', 9)]));
  };
  const repo = measuredLate(null, { runGate, waivers: () => ({ breach: 'x' }) });
  step(repo, 'late');
  assert.deepEqual(asked, [{ name: 'late-facts.json', since: 'p0' }]);
  assert.deepEqual(repo.state.record.late.survivors, ['a']);
});

test('late takes a run without facts as nothing measured only with exit 0', () => {
  const none = measuredLate(gate(0, null));
  assert.deepEqual(step(none, 'late'), { code: 0, stdout: '', stderr: '' });
  assert.deepEqual(none.state.record.late.notMeasured, []);
  assert.deepEqual(step(measuredLate(gate(2, null)), 'late'), stopped('mutation-run.mjs failed with exit 2'));
  assert.deepEqual(step(measuredLate(gate(9, null, { stderr: 'boom\n' })), 'late'), stopped('boom'));
});

test('a failed late run names its Cards, with or without a cause, even when it left facts', () => {
  const repo = measuredLate(gate(1, facts([survivor('a', 1)])));
  assert.equal(step(repo, 'late').stdout, 'Mutation of Late Fix S04, S05 failed: no result\n');
  assert.deepEqual(repo.state.record.late.notMeasured, ['S04', 'S05']);
});

test('late names a missing plan', () => {
  assert.deepEqual(step(memory({}), 'late'), stopped(`plan not found: ${PLAN}`));
});

test('only a plan whose Lane line says small skips the late run', () => {
  const lane = (line) => {
    const repo = measuredLate(gate(1, null, { stdout: 'Mutation stopped: t\n' }));
    repo.tree.set(PLAN, `${planHead}${line}\n`);
    step(repo, 'late');
    return repo.log;
  };
  for (const line of ['- Lane: small', '- Lane:small', '- Lane:   small']) assert.deepEqual(lane(line), [], line);
  assert.deepEqual(lane('not - Lane: small'), ['gate late-facts.json']);
});

test('a run revert unstages first, then hands the rest to resetPaths and resets what it returns', () => {
  const card = roundCard().replace('edit `tests/unit/a.test.mjs`', 'edit `tests/unit/`');
  const repo = inRound({
    card,
    changed: ['tests/unit/inner/', 'tests/unit/a.test.mjs', 'tests/unit/inner/a.mjs', PLAN],
    runs: [gate(1, null, { stdout: 'Mutation stopped: x\n' })],
  });
  repo.tree.set(PLAN, planHead);
  repo.port.resetPaths = (paths) => {
    repo.log.push(`resetPaths ${paths.join(' ')}`);
    return [PLAN];
  };
  assert.equal(step(repo, 'open', '--again').code, 1);
  assert.deepEqual(repo.log, [
    'gate facts.json',
    'unstage tests/unit/inner/a.mjs',
    `resetPaths tests/unit/a.test.mjs ${PLAN}`,
    `reset ${PLAN}`,
  ]);
});

test('a take-back restores through restorePaths and then one by one what it returns', () => {
  const repo = inRound({ diffed: ['tests/unit/a.test.mjs'] });
  repo.port.restorePaths = (tree, paths) => {
    repo.log.push(`restorePaths ${tree} ${paths.join(' ')}`);
    return paths;
  };
  step(repo, 'fail', '--reason', 'no result');
  assert.deepEqual(repo.log, ['restorePaths base1 tests/unit/a.test.mjs', 'restore base1 tests/unit/a.test.mjs']);
});
