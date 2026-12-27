// P49 S06: `mutation-round.mjs verdict` takes the reviewer's result, saves equivalents, and reruns the gate once.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { repoRoot, tempRepo } from '../../support/harness.mjs';

const SCRIPT = 'core/skills/pull-work/scripts/mutation-round.mjs';
const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const PLAN_FILE = '.workflow/plans/calc/plan.md';
const WAIVER_FILE = '.workflow/mutation-waivers.json';
const SUITE_FILE = 'tests/unit/total.test.mjs';
const COMMIT_TESTS = 'Commit: test(calc): kill P04 mutation survivors';
const COMMIT_RECORD = 'Commit: docs(calc): record P04 mutation round';

// Every line of src/total.mjs is new on the branch, and no two lines have the same text.
const sourceLine = (n) => `export const v${n} = ${n};`;
const SOURCE = `${Array.from({ length: 60 }, (_, i) => sourceLine(i + 1)).join('\n')}\n`;

const surv = (line) => ({
  id: `src/total.mjs:${line}:1:Cond`,
  file: 'src/total.mjs',
  line,
  mutator: 'Cond',
  status: 'survived',
  diff: 'true',
});
const survivorsUpTo = (count) => Array.from({ length: count }, (_, i) => surv(i + 1));

const gateResult = (survivors, killed = 41) => ({
  status: survivors.length === 0 ? 0 : 2,
  payload: {
    files: ['src/total.mjs'],
    unitSuites: [SUITE_FILE],
    counts: { killed, survived: survivors.length, noCoverage: 0 },
    survivors,
    cause: null,
    log: 'reports/m.log',
  },
});

const gateFailure = (cause) => ({
  status: 1,
  payload: {
    files: [],
    unitSuites: [],
    counts: { killed: 0, survived: 0 },
    survivors: [],
    cause,
    log: 'reports/m.log',
  },
});

const waiverFor = (line, reason) => ({
  file: 'src/total.mjs',
  mutator: 'Cond',
  source: sourceLine(line),
  diff: 'true',
  occurrences: [1],
  reason,
  approvedBy: 'mutation-reviewer',
});

const testCase = (title, body = 'assert.equal(1, 1)') => `test('${title}', () => ${body});\n`;

// The unit suite's text: each load of it appends `suite` to the event log, so a `Done when` run can be seen.
function suiteText(eventLog, cases = []) {
  return [
    "import assert from 'node:assert/strict';\n",
    "import { appendFileSync } from 'node:fs';\n",
    "import { test } from 'node:test';\n",
    `appendFileSync(${JSON.stringify(eventLog)}, 'suite\\n');\n`,
    testCase('total adds'),
    ...cases,
  ].join('');
}

function phaseText(baseSha) {
  const slice = (n) => [
    `## S0${n} - Slice ${n}`,
    '',
    '- **Kind:** build',
    `- **Goal:** Slice ${n}`,
    '- **Depends on:** none',
    '- **Tier:** junior',
    '- **Review:** none',
    '- **Scenarios:** none',
    '- **Acceptance tests:** none',
    '- **Files:** edit `src/total.mjs`',
    '- **Patterns:** none',
    '- **Decisions:** none',
    '- **Do not:** edit outside Files',
    '- **Done when:** `node --test "tests/unit/*.test.mjs"` exits 0',
    '- **Stop and report if:** blocked',
    '',
  ];
  return [
    '# P04 - Calc phase',
    '',
    '- **Outcome:** totals work',
    '- **Covers:** R1',
    '- **Invariants:** none',
    '- **Harness:**',
    '  - run: `node --test`; select `--test-name-pattern="<ids>"`',
    '  - tag: test title starts with the ID',
    '  - count: `# pass N`',
    '  - assert: `^\\s*assert|\\btest\\(`',
    '- **Gate:**',
    '  - suite: `node --test "tests/unit/*.test.mjs"`',
    '  - traceability: `node trace.mjs R1`',
    `  - lock: \`git diff --exit-code ${baseSha} -- tests/acceptance\``,
    '  - mutation: fake-mut (node-esm)',
    '',
    ...slice(1),
    ...slice(2),
  ].join('\n');
}

function planText(baseSha) {
  return [
    '# Calc plan',
    '',
    '- Spec: [calc-spec.md](../../specs/calc-spec.md)',
    '- Lane: standard',
    '- Next: gate P04',
    `- Tests locked: \`${baseSha}\``,
    '- Oracle: `tests/acceptance`',
    `- Phase base: \`${baseSha}\``,
    `- Reconciled: \`${baseSha}\``,
    '',
    '## P04 slices',
    '',
    '| Slice | Goal | Status |',
    '| --- | --- | --- |',
    '| S01 | Build totals | completed |',
    '| S02 | Test totals | completed |',
    '',
  ].join('\n');
}

// A repository on `workflow/calc-p04` with the add-on `fake-mut`. The gate script prints the response set by
// `setGate` and records each of its runs, with the unit suite's text at that moment, outside the repository.
function setup({ config = '{"addon": "fake-mut"}\n', waivers = null } = {}) {
  const repo = tempRepo();
  const outside = mkdtempSync(join(tmpdir(), 'wfcore-p49-s06-'));
  const eventLog = join(outside, 'events.log');
  const gateRuns = join(outside, 'gate-runs.log');
  const response = join(outside, 'response.json');
  const git = (...args) => {
    const res = spawnSync('git', args, { cwd: repo.dir, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout;
  };

  const headSuite = suiteText(eventLog);
  repo.write('.gitignore', 'reports/\n');
  repo.write('src/total.mjs', 'export const old = 0;\n');
  repo.write(SUITE_FILE, headSuite);
  const baseSha = repo.commit('base');
  git('switch', '-c', 'workflow/calc-p04');
  repo.write('src/total.mjs', SOURCE);
  repo.write(PLAN_FILE, planText(baseSha));
  repo.write(PHASE_FILE, phaseText(baseSha));
  repo.write('mutation.workflow.json', config);
  repo.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** node-esm\n');
  repo.write(
    '.github/skills/fake-mut/scripts/mutation-gate.mjs',
    [
      "import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';",
      `appendFileSync(${JSON.stringify(eventLog)}, 'gate\\n');`,
      `appendFileSync(${JSON.stringify(gateRuns)}, JSON.stringify(readFileSync('${SUITE_FILE}', 'utf8')) + '\\n');`,
      `const spec = JSON.parse(readFileSync(${JSON.stringify(response)}, 'utf8'));`,
      "mkdirSync('reports', { recursive: true });",
      "writeFileSync('reports/m.log', 'canned mutation log\\n');",
      'console.log(JSON.stringify(spec.payload));',
      'process.exit(spec.status);',
      '',
    ].join('\n'),
  );
  const waiverText = waivers === null ? null : `${JSON.stringify({ waivers }, null, 2)}\n`;
  if (waiverText !== null) repo.write(WAIVER_FILE, waiverText);
  repo.commit('phase setup');

  const readLines = (path) => (existsSync(path) ? readFileSync(path, 'utf8').split('\n').filter(Boolean) : []);
  const fx = {
    repo,
    git,
    eventLog,
    headSuite,
    waiverText,
    setGate(spec) {
      writeFileSync(response, JSON.stringify(spec));
    },
    run(...args) {
      const env = { ...process.env };
      delete env.WORKFLOW_HOME;
      delete env.NODE_OPTIONS;
      // Without this a `Done when` child of the script would not run the suite as it does in a shell.
      delete env.NODE_TEST_CONTEXT;
      const res = spawnSync(process.execPath, [join(repoRoot, SCRIPT), ...args], {
        cwd: repo.dir,
        encoding: 'utf8',
        env,
      });
      const lines = (res.stdout ?? '').split(/\r?\n/).filter((line) => line !== '');
      return { status: res.status, lines, output: `${res.stdout}${res.stderr}` };
    },
    clearLogs() {
      rmSync(eventLog, { force: true });
      rmSync(gateRuns, { force: true });
    },
    events: () => readLines(eventLog),
    // The unit suite's text as each gate run since `clearLogs` saw it.
    gateRuns: () => readLines(gateRuns).map((line) => JSON.parse(line)),
    read: (path) => readFileSync(join(repo.dir, path), 'utf8'),
    has: (path) => existsSync(join(repo.dir, path)),
    waivers: () => JSON.parse(readFileSync(join(repo.dir, WAIVER_FILE), 'utf8')).waivers,
    status: () => git('status', '--porcelain', '--untracked-files=all'),
    cleanup() {
      repo.cleanup();
      rmSync(outside, { recursive: true, force: true });
    },
  };
  return fx;
}

// Opens the fix Card S03 on `targets`, applies the engineer's suite text, and runs `check` with `claims`
// (pairs of id and reason). Ends with `Review: S03` and empty logs.
function toReview(fx, targets, { suite = null, claims = [] } = {}) {
  fx.setGate(gateResult(targets));
  const opened = fx.run('open', 'calc', 'P04');
  assert.equal(opened.status, 3, `open: ${opened.output}`);
  assert.equal(opened.lines.at(-1), 'Dispatch: S03', opened.output);
  if (suite !== null) writeFileSync(join(fx.repo.dir, SUITE_FILE), suite);
  const checked = fx.run('check', 'calc', 'P04', ...claims.flatMap(([cid, reason]) => ['--claim', `${cid}=${reason}`]));
  assert.equal(checked.status, 4, `check: ${checked.output}`);
  assert.ok(checked.lines.includes('Review: S03'), checked.output);
  fx.clearLogs();
}

const confirmedArgs = (pairs) => pairs.flatMap(([cid, reason]) => ['--confirmed', `${cid}=${reason}`]);
const verdict = (fx, ...args) => fx.run('verdict', 'calc', 'P04', ...args);
const killingSuite = (fx) => suiteText(fx.eventLog, [testCase('total of none')]);

function assertRoundCard(fx) {
  assert.match(fx.read(PLAN_FILE), /^\| S03 \|.*\| completed \|\s*$/m);
  assert.equal(fx.read(PHASE_FILE).match(/^## S\d+ - Kill P04 mutation survivors/gm).length, 1);
}

test('[R128-31] new tests that kill all 12 targets get one rerun, a completed Card, and the test commit', () => {
  const fx = setup();
  try {
    toReview(fx, survivorsUpTo(12), { suite: killingSuite(fx) });
    fx.setGate(gateResult([], 53));

    const res = verdict(fx);

    assert.equal(res.status, 0, res.output);
    assert.equal(fx.gateRuns().length, 1, res.output);
    assertRoundCard(fx);
    assert.ok(res.lines.includes('Mutation fix round: closed 12 of 12 survivors, 0 equivalents'), res.output);
    assert.equal(res.lines.at(-1), COMMIT_TESTS, res.output);
    assert.equal(fx.read(SUITE_FILE), killingSuite(fx));
  } finally {
    fx.cleanup();
  }
});

test('[R128-32] 48 targets with 13 left and 3 of them confirmed close 38 and add no second Card', () => {
  const fx = setup();
  try {
    const targets = survivorsUpTo(48);
    const claims = targets.slice(0, 3).map((s, i) => [s.id, `no input differs ${i + 1}`]);
    toReview(fx, targets, { suite: killingSuite(fx), claims });
    fx.setGate(gateResult(targets.slice(0, 13), 76));

    const res = verdict(fx, ...confirmedArgs(claims));

    assert.equal(res.status, 0, res.output);
    assert.equal(fx.gateRuns().length, 1, res.output);
    assert.ok(res.lines.includes('Mutation fix round: closed 38 of 48 survivors, 3 equivalents'), res.output);
    const summary = res.lines.find((line) => line.startsWith('Mutation: '));
    assert.match(summary ?? '', /^Mutation: fake-mut - 1 files, \d+ killed, 10 unproven survivors, score /);
    assertRoundCard(fx);
    assert.doesNotMatch(fx.read(PHASE_FILE), /^## S04 /m);
    assert.match(fx.read(PLAN_FILE), /^- Next: gate P04\r?$/m);
  } finally {
    fx.cleanup();
  }
});

test('[R158-08] 25 confirmed equivalents are all saved as reviewer Waivers with no question at waiverCap 3', () => {
  const fx = setup({ config: '{"addon": "fake-mut", "waiverCap": 3}\n' });
  try {
    const targets = survivorsUpTo(25);
    const claims = targets.map((s) => [s.id, `no input differs on line ${s.line}`]);
    toReview(fx, targets, { claims });

    const res = verdict(fx, ...confirmedArgs(claims));

    assert.equal(res.status, 0, res.output);
    const saved = fx.waivers();
    assert.equal(saved.length, 25);
    assert.deepEqual([...new Set(saved.map((w) => w.approvedBy))], ['mutation-reviewer']);
    assert.deepEqual(saved.map((w) => w.source).sort(), targets.map((s) => sourceLine(s.line)).sort());
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Equivalent: ')).sort(),
      claims.map(([cid, reason]) => `Equivalent: ${cid} - ${reason}`).sort(),
      res.output,
    );
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Question:')),
      [],
      res.output,
    );
  } finally {
    fx.cleanup();
  }
});

test('[R155-05] a rerun that exits 1 reverts the round tests, keeps 2 Waivers, and counts the first run', () => {
  const fx = setup();
  try {
    const targets = survivorsUpTo(12);
    const claims = targets.slice(0, 2).map((s, i) => [s.id, `no input differs ${i + 1}`]);
    toReview(fx, targets, { suite: killingSuite(fx), claims });
    fx.setGate(gateFailure('4 mutants errored at runtime'));

    const res = verdict(fx, ...confirmedArgs(claims));

    assert.equal(res.status, 0, res.output);
    assert.equal(fx.gateRuns().length, 1, res.output);
    assert.equal(fx.read(SUITE_FILE), fx.headSuite);
    assert.equal(fx.git('status', '--porcelain', '--untracked-files=all', '--', 'tests/unit'), '');
    assert.deepEqual(
      fx
        .waivers()
        .map((w) => w.source)
        .sort(),
      [sourceLine(1), sourceLine(2)],
    );
    assert.equal(
      res.lines[0],
      "Mutation rerun failed: 4 mutants errored at runtime - the round's tests were reverted",
      res.output,
    );
    const summary = res.lines.find((line) => line.startsWith('Mutation: '));
    assert.match(summary ?? '', /^Mutation: fake-mut - 1 files, 41 killed, 10 unproven survivors, score /);
    assert.equal(res.lines.at(-1), COMMIT_RECORD, res.output);
  } finally {
    fx.cleanup();
  }
});

test('[R155-06] a rerun survivor with no diff stops, reverts the whole round, and leaves the Waiver File', () => {
  const fx = setup({ waivers: [waiverFor(60, 'kept from before')] });
  try {
    const targets = survivorsUpTo(2);
    const claims = [[targets[0].id, 'no input differs']];
    toReview(fx, targets, { suite: killingSuite(fx), claims });
    const broken = surv(2);
    delete broken.diff;
    fx.setGate(gateResult([broken]));

    const res = verdict(fx, ...confirmedArgs(claims));

    assert.equal(res.status, 1, res.output);
    assert.ok(
      res.lines.includes(
        `Mutation stopped: gate script broke the Mutation Contract - survivor ${broken.id} has no diff`,
      ),
      res.output,
    );
    assert.equal(fx.read(SUITE_FILE), fx.headSuite);
    assert.equal(fx.read(WAIVER_FILE), fx.waiverText);
    assert.equal(fx.status(), '');
  } finally {
    fx.cleanup();
  }
});

const ADDED_CASES = ['total of none', 'total of one', 'total of two'];

test('[R128-33] a taken-back case runs the Done when once, then the rerun sees and keeps the other 2', () => {
  const fx = setup();
  try {
    const all = suiteText(
      fx.eventLog,
      ADDED_CASES.map((title) => testCase(title)),
    );
    const kept = suiteText(
      fx.eventLog,
      ADDED_CASES.slice(1).map((title) => testCase(title)),
    );
    toReview(fx, survivorsUpTo(12), { suite: all });
    writeFileSync(join(fx.repo.dir, SUITE_FILE), kept);
    fx.setGate(gateResult([], 53));

    const res = verdict(fx, '--took-back', `${SUITE_FILE} - total of none`);

    assert.equal(res.status, 0, res.output);
    assert.deepEqual(fx.events(), ['suite', 'gate'], res.output);
    assert.deepEqual(fx.gateRuns(), [kept]);
    assert.equal(fx.read(SUITE_FILE), kept);
    assert.equal(res.lines.at(-1), COMMIT_TESTS, res.output);
    const phase = fx.read(PHASE_FILE).replaceAll('`', '');
    assert.match(phase, /^- \*\*Taken back:\*\*\s*(?:\r?\n\s+- )?tests\/unit\/total\.test\.mjs - total of none\s*$/m);
  } finally {
    fx.cleanup();
  }
});

test('[R128-33] a failing Done when after a take-back reverts every test change and runs no rerun', () => {
  const fx = setup();
  try {
    const all = suiteText(
      fx.eventLog,
      ADDED_CASES.map((title) => testCase(title)),
    );
    const broken = suiteText(fx.eventLog, [testCase('total of one'), testCase('total of two', 'assert.equal(1, 2)')]);
    toReview(fx, survivorsUpTo(12), { suite: all });
    writeFileSync(join(fx.repo.dir, SUITE_FILE), broken);
    fx.setGate(gateResult([], 53));

    const res = verdict(fx, '--took-back', `${SUITE_FILE} - total of none`);

    assert.equal(res.status, 0, res.output);
    assert.deepEqual(fx.events(), ['suite'], res.output);
    assert.equal(fx.read(SUITE_FILE), fx.headSuite);
    assert.ok(res.lines.includes('Mutation fix round: closed 0 of 12 survivors, 0 equivalents'), res.output);
    assert.equal(res.lines.at(-1), COMMIT_RECORD, res.output);
  } finally {
    fx.cleanup();
  }
});

test('[R128-34] a round with no test change and 1 confirmed claim runs no gate and saves the Waiver', () => {
  const fx = setup();
  try {
    const targets = survivorsUpTo(2);
    const claims = [[targets[0].id, 'no input differs']];
    toReview(fx, targets, { claims });

    const res = verdict(fx, ...confirmedArgs(claims));

    assert.equal(res.status, 0, res.output);
    assert.deepEqual(fx.events(), [], res.output);
    assert.deepEqual(fx.waivers(), [waiverFor(1, 'no input differs')]);
    assert.equal(res.lines.at(-1), COMMIT_RECORD, res.output);
  } finally {
    fx.cleanup();
  }
});

test('[R129-15] a rejected claim exits 5, saves no Waiver, and prints its Settle line before the Commit line', () => {
  const fx = setup();
  try {
    const targets = survivorsUpTo(2);
    const rejected = targets[0].id;
    toReview(fx, targets, { suite: killingSuite(fx), claims: [[rejected, 'no input differs']] });
    fx.setGate(gateResult([targets[0]], 42));

    const res = verdict(fx, '--rejected', `${rejected}=len = -1 | throws | returns 0`);

    assert.equal(res.status, 5, res.output);
    const saved = fx.has(WAIVER_FILE) ? fx.waivers() : [];
    assert.deepEqual(
      saved.filter((w) => w.source === sourceLine(1)),
      [],
    );
    assert.equal(
      res.lines.at(-2),
      `Settle: ${rejected} - input: len = -1 - code: throws; mutant: returns 0`,
      res.output,
    );
    assert.equal(res.lines.at(-1), COMMIT_TESTS, res.output);
  } finally {
    fx.cleanup();
  }
});

test('[Q-no-lost-confirmations-49] equivalents saved on a failed rerun are filtered by a later open --again', () => {
  const fx = setup();
  try {
    const targets = survivorsUpTo(12);
    const claims = targets.slice(0, 2).map((s, i) => [s.id, `no input differs ${i + 1}`]);
    toReview(fx, targets, { suite: killingSuite(fx), claims });
    fx.setGate(gateFailure('4 mutants errored at runtime'));
    const failed = verdict(fx, ...confirmedArgs(claims));
    assert.equal(failed.status, 0, failed.output);
    fx.repo.commit('docs(calc): record P04 mutation round');
    fx.setGate(gateResult(targets.slice(0, 2)));

    const res = fx.run('open', 'calc', 'P04', '--again');

    assert.equal(res.status, 0, res.output);
    assert.deepEqual(
      res.lines.filter((line) => line.startsWith('Dispatch:')),
      [],
      res.output,
    );
    assert.ok(
      res.lines.includes(
        'Mutation: fake-mut - 1 files, 41 killed, 0 unproven survivors, score 100.0% on changed lines',
      ),
      res.output,
    );
    assert.ok(res.lines.includes('Mutation waivers: 2 persisted, 2 matched this run, 0 new'), res.output);
    assert.equal(fx.status(), '');
  } finally {
    fx.cleanup();
  }
});

// R128-36 and R128-37: the round's unit suite is `suite`, whose name a `Done when` can only hold in single quotes.
// The gate script of `setup` still reads SUITE_FILE, which stays unchanged beside it.
function assertTakeBackRerunsOn(suite) {
  const fx = setup();
  try {
    fx.repo.write(suite, fx.headSuite);
    fx.repo.commit('add the second unit suite');
    const all = suiteText(
      fx.eventLog,
      ADDED_CASES.slice(0, 2).map((title) => testCase(title)),
    );
    const kept = suiteText(fx.eventLog, [testCase(ADDED_CASES[1])]);
    const onSuite = (spec) => ({ ...spec, payload: { ...spec.payload, unitSuites: [suite] } });
    fx.setGate(onSuite(gateResult(survivorsUpTo(12))));
    const opened = fx.run('open', 'calc', 'P04');
    assert.equal(opened.status, 3, `open: ${opened.output}`);
    assert.equal(opened.lines.at(-1), 'Dispatch: S03', opened.output);
    writeFileSync(join(fx.repo.dir, suite), all);
    const checked = fx.run('check', 'calc', 'P04');
    assert.equal(checked.status, 4, `check: ${checked.output}`);
    assert.ok(checked.lines.includes('Review: S03'), checked.output);
    fx.clearLogs();
    writeFileSync(join(fx.repo.dir, suite), kept);
    fx.setGate(onSuite(gateResult([], 53)));

    const res = verdict(fx, '--took-back', `${suite} - total of none`);

    assert.equal(res.status, 0, res.output);
    assert.deepEqual(fx.events(), ['suite', 'gate'], res.output);
    assert.equal(fx.read(suite), kept);
    assert.equal(res.lines.at(-1), COMMIT_TESTS, res.output);
    const phase = fx.read(PHASE_FILE).replaceAll('`', '');
    const takenBack = `${suite.replaceAll('`', '')} - total of none`.replace(/[$.*+?^{}()|[\]\\]/g, '\\$&');
    assert.match(phase, new RegExp(`^- \\*\\*Taken back:\\*\\*\\s*(?:\\r?\\n\\s+- )?${takenBack}\\s*$`, 'm'));
  } finally {
    fx.cleanup();
  }
}

test('[R128-36] a take-back in a unit suite whose name holds a `$` reruns the gate and keeps the other case', () => {
  assertTakeBackRerunsOn('tests/unit/$id.test.mjs');
});

test('[R128-37] a take-back in a unit suite whose name holds a backtick reruns the gate and keeps the other case', () => {
  assertTakeBackRerunsOn('tests/unit/id`s.test.mjs');
});

// R128-38 and R128-39: a gate result that also lists a path outside the repository makes the script's diff fail.
const withOutsidePath = (spec) => ({
  ...spec,
  payload: { ...spec.payload, files: [...spec.payload.files, '../outside.mjs'] },
});

test('[R128-38] a verdict stopped by a failed diff leaves the round, and the same verdict then ends it', () => {
  const fx = setup();
  try {
    const targets = survivorsUpTo(2);
    const claims = [[targets[0].id, 'no input differs']];
    toReview(fx, targets, { suite: killingSuite(fx), claims });
    const plan = fx.read(PLAN_FILE);
    const phase = fx.read(PHASE_FILE);
    fx.setGate(withOutsidePath(gateResult([], 53)));

    const stopped = verdict(fx, ...confirmedArgs(claims));

    assert.equal(stopped.status, 2, stopped.output);
    assert.match(stopped.output, /^git diff failed: /m);
    assert.equal(fx.read(PLAN_FILE), plan, stopped.output);
    assert.equal(fx.read(PHASE_FILE), phase, stopped.output);
    assert.equal(fx.has(WAIVER_FILE), false, stopped.output);

    fx.setGate(gateResult([], 53));
    const res = verdict(fx, ...confirmedArgs(claims));

    assert.equal(res.status, 0, res.output);
    assert.ok(res.lines.includes('Mutation fix round: closed 2 of 2 survivors, 1 equivalents'), res.output);
    assert.equal(res.lines.at(-1), COMMIT_TESTS, res.output);
    assertRoundCard(fx);
  } finally {
    fx.cleanup();
  }
});

test('[R128-39] after a failed diff, the same verdict with a rejected claim exits 5 with its Settle line', () => {
  const fx = setup();
  try {
    const targets = survivorsUpTo(2);
    const rejected = targets[0].id;
    toReview(fx, targets, { suite: killingSuite(fx), claims: [[rejected, 'no input differs']] });
    const args = ['--rejected', `${rejected}=total([]) | returns 0 | returns 1`];
    fx.setGate(withOutsidePath(gateResult([targets[0]], 42)));

    const stopped = verdict(fx, ...args);

    assert.equal(stopped.status, 2, stopped.output);
    assert.match(stopped.output, /^git diff failed: /m);

    fx.setGate(gateResult([targets[0]], 42));
    const res = verdict(fx, ...args);

    assert.equal(res.status, 5, res.output);
    assert.ok(res.lines.includes('Mutation fix round: closed 1 of 2 survivors, 0 equivalents'), res.output);
    assert.equal(
      res.lines.at(-2),
      `Settle: ${rejected} - input: total([]) - code: returns 0; mutant: returns 1`,
      res.output,
    );
    assert.equal(res.lines.at(-1), COMMIT_TESTS, res.output);
  } finally {
    fx.cleanup();
  }
});
