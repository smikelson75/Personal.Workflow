// Locked unit suite for the verdict and settle cases of P49 S06 and S10 that prove only logic, over an in-memory
// repository. A run of `mutation-round.mjs` is `mutationStep`.
import assert from 'node:assert/strict';
import test from 'node:test';
import { memoryStep } from '../support/mutation-memory.mjs';

const stepCore = await import('../../../../skills/pull-work/scripts/mutation-step-core.mjs').catch(() => ({}));

const PHASE_FILE = '.workflow/plans/calc/phase-04.md';
const PLAN_FILE = '.workflow/plans/calc/plan.md';
const WAIVER_FILE = '.workflow/mutation-waivers.json';

// One run of `mutation-round.mjs <args>`: the exit status, the non-empty stdout lines, and stdout with stderr.
function runRound(step, args) {
  const res = stepCore.mutationStep(args, step.port);
  const lines = res.stdout.split(/\r?\n/).filter((line) => line !== '');
  return { status: res.code, lines, output: `${res.stdout}${res.stderr}`, stderr: res.stderr };
}

// Moved from acceptance/p49-s06.test.mjs.
{
  const SUITE_FILE = 'tests/unit/total.test.mjs';
  const EVENT_LOG = 'events.log';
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

  // The branch of P04 with the add-on `fake-mut`; the gate diffs from the base commit.
  function setup({ config = '{"addon": "fake-mut"}\n', waivers = null } = {}) {
    const step = memoryStep();
    const headSuite = suiteText(EVENT_LOG);
    step.write('.gitignore', 'reports/\n');
    step.write('src/total.mjs', 'export const old = 0;\n');
    step.write(SUITE_FILE, headSuite);
    step.commit();
    const baseSha = step.base();
    step.write('src/total.mjs', SOURCE);
    step.write(PLAN_FILE, planText(baseSha));
    step.write(PHASE_FILE, phaseText(baseSha));
    step.write('mutation.workflow.json', config);
    step.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** node-esm\n');
    const waiverText = waivers === null ? null : `${JSON.stringify({ waivers }, null, 2)}\n`;
    if (waiverText !== null) step.write(WAIVER_FILE, waiverText);
    step.commit();
    return {
      step,
      headSuite,
      waiverText,
      setGate: (spec) => step.gate(spec.status, spec.payload),
      run: (...args) => runRound(step, args),
      read: (path) => step.text(path),
      waivers: () => JSON.parse(step.text(WAIVER_FILE)).waivers,
    };
  }

  // Opens the fix Card S03 on `targets`, applies the engineer's suite text, and runs `check` with `claims`
  // (pairs of id and reason). Ends with `Review: S03` and no counted gate run.
  function toReview(fx, targets, { suite = null, claims = [] } = {}) {
    fx.setGate(gateResult(targets));
    const opened = fx.run('open', 'calc', 'P04');
    assert.equal(opened.status, 3, `open: ${opened.output}`);
    assert.equal(opened.lines.at(-1), 'Dispatch: S03', opened.output);
    if (suite !== null) fx.step.write(SUITE_FILE, suite);
    const checked = fx.run(
      'check',
      'calc',
      'P04',
      ...claims.flatMap(([cid, reason]) => ['--claim', `${cid}=${reason}`]),
    );
    assert.equal(checked.status, 4, `check: ${checked.output}`);
    assert.ok(checked.lines.includes('Review: S03'), checked.output);
    fx.step.clearRuns();
  }

  const confirmedArgs = (pairs) => pairs.flatMap(([cid, reason]) => ['--confirmed', `${cid}=${reason}`]);
  const verdict = (fx, ...args) => fx.run('verdict', 'calc', 'P04', ...args);
  const killingSuite = () => suiteText(EVENT_LOG, [testCase('total of none')]);

  function assertRoundCard(fx) {
    assert.match(fx.read(PLAN_FILE), /^\| S03 \|.*\| completed \|\s*$/m);
    assert.equal(fx.read(PHASE_FILE).match(/^## S\d+ - Kill P04 mutation survivors/gm).length, 1);
  }

  test('[R128-31] new tests that kill all 12 targets get one rerun, a completed Card, and the test commit', () => {
    const fx = setup();
    toReview(fx, survivorsUpTo(12), { suite: killingSuite() });
    fx.setGate(gateResult([], 53));

    const res = verdict(fx);

    assert.equal(res.status, 0, res.output);
    assert.equal(fx.step.runs(), 1, res.output);
    assertRoundCard(fx);
    assert.ok(res.lines.includes('Mutation fix round: closed 12 of 12 survivors, 0 equivalents'), res.output);
    assert.equal(res.lines.at(-1), COMMIT_TESTS, res.output);
    assert.equal(fx.read(SUITE_FILE), killingSuite());
  });

  test('[R128-32] 48 targets with 13 left and 3 of them confirmed close 38 and add no second Card', () => {
    const fx = setup();
    const targets = survivorsUpTo(48);
    const claims = targets.slice(0, 3).map((s, i) => [s.id, `no input differs ${i + 1}`]);
    toReview(fx, targets, { suite: killingSuite(), claims });
    fx.setGate(gateResult(targets.slice(0, 13), 76));

    const res = verdict(fx, ...confirmedArgs(claims));

    assert.equal(res.status, 0, res.output);
    assert.equal(fx.step.runs(), 1, res.output);
    assert.ok(res.lines.includes('Mutation fix round: closed 38 of 48 survivors, 3 equivalents'), res.output);
    const summary = res.lines.find((line) => line.startsWith('Mutation: '));
    assert.match(summary ?? '', /^Mutation: fake-mut - 1 files, \d+ killed, 10 unproven survivors, score /);
    assertRoundCard(fx);
    assert.doesNotMatch(fx.read(PHASE_FILE), /^## S04 /m);
    assert.match(fx.read(PLAN_FILE), /^- Next: gate P04\r?$/m);
  });

  test('[R155-05] a rerun that exits 1 reverts the round tests, keeps 2 Waivers, and counts the first run', () => {
    const fx = setup();
    const targets = survivorsUpTo(12);
    const claims = targets.slice(0, 2).map((s, i) => [s.id, `no input differs ${i + 1}`]);
    toReview(fx, targets, { suite: killingSuite(), claims });
    fx.setGate(gateFailure('4 mutants errored at runtime'));

    const res = verdict(fx, ...confirmedArgs(claims));

    assert.equal(res.status, 0, res.output);
    assert.equal(fx.step.runs(), 1, res.output);
    assert.equal(fx.read(SUITE_FILE), fx.headSuite);
    assert.deepEqual(
      fx.step.changed().filter((path) => path.startsWith('tests/unit/')),
      [],
    );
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
  });

  test('[R155-06] a rerun survivor with no diff stops, reverts the whole round, and leaves the Waiver File', () => {
    const fx = setup({ waivers: [waiverFor(60, 'kept from before')] });
    const targets = survivorsUpTo(2);
    const claims = [[targets[0].id, 'no input differs']];
    toReview(fx, targets, { suite: killingSuite(), claims });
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
    assert.deepEqual(fx.step.changed(), []);
  });

  test('[R128-34] a round with no test change and 1 confirmed claim runs no gate and saves the Waiver', () => {
    const fx = setup();
    const targets = survivorsUpTo(2);
    const claims = [[targets[0].id, 'no input differs']];
    toReview(fx, targets, { claims });

    const res = verdict(fx, ...confirmedArgs(claims));

    assert.equal(res.status, 0, res.output);
    // The port throws on a `Done when` command, so no gate run here means no event at all.
    assert.equal(fx.step.runs(), 0, res.output);
    assert.deepEqual(fx.waivers(), [waiverFor(1, 'no input differs')]);
    assert.equal(res.lines.at(-1), COMMIT_RECORD, res.output);
  });

  test('[R129-15] a rejected claim exits 5, saves no Waiver, and prints its Settle line before the Commit line', () => {
    const fx = setup();
    const targets = survivorsUpTo(2);
    const rejected = targets[0].id;
    toReview(fx, targets, { suite: killingSuite(), claims: [[rejected, 'no input differs']] });
    fx.setGate(gateResult([targets[0]], 42));

    const res = verdict(fx, '--rejected', `${rejected}=len = -1 | throws | returns 0`);

    assert.equal(res.status, 5, res.output);
    const saved = fx.read(WAIVER_FILE) === null ? [] : fx.waivers();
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
  });

  // R128-39: a gate result that also lists a path outside the repository, on which Git's diff fails.
  const withOutsidePath = (spec) => ({
    ...spec,
    payload: { ...spec.payload, files: [...spec.payload.files, '../outside.mjs'] },
  });
  // The first stderr line of that Git diff.
  const OUTSIDE_CAUSE = "fatal: ../outside.mjs: '../outside.mjs' is outside repository at '/repo'";

  test('[R128-39] after a failed diff, the same verdict with a rejected claim exits 5 with its Settle line', () => {
    const fx = setup();
    const targets = survivorsUpTo(2);
    const rejected = targets[0].id;
    toReview(fx, targets, { suite: killingSuite(), claims: [[rejected, 'no input differs']] });
    const args = ['--rejected', `${rejected}=total([]) | returns 0 | returns 1`];
    fx.setGate(withOutsidePath(gateResult([targets[0]], 42)));
    fx.step.failDiff(OUTSIDE_CAUSE);

    const stopped = verdict(fx, ...args);

    assert.equal(stopped.status, 2, stopped.output);
    assert.match(stopped.output, /^git diff failed: /m);
    assert.equal(stopped.stderr, `git diff failed: ${OUTSIDE_CAUSE}\n`);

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
  });
}

// Moved from acceptance/p49-s10.test.mjs.
{
  const SOURCE = 'src/total.mjs';
  const SUITE = 'tests/unit/total.test.mjs';
  const INPUT = 'len = -1';
  const CODE = 'throws';
  const MUTANT = 'returns 0';
  const SUITE_TEXT = "import { test } from 'node:test';\ntest('total', () => {});\n";

  // The source line of survivor k (0..19). With `shared`, survivors 0 to 2 sit on copies of one line.
  const sourceLine = (k, shared) => (shared && k < 3 ? '  sum += a.length;' : `  sum += a[${k}];`);

  // Survivor k of the 20, on line 3 + k of the source file, which is new on the branch.
  function survivor(k, shared) {
    const line = 3 + k;
    const diff = shared && k < 3 ? 'sum -= a.length' : `sum -= a[${k}]`;
    return { id: `${SOURCE}:${line}:3:Arith`, file: SOURCE, line, mutator: 'Arith', status: 'survived', diff };
  }

  function gateResult(killed, survivors) {
    return {
      files: [SOURCE],
      unitSuites: [SUITE],
      counts: { killed, timeout: 0, survived: survivors.length, noCoverage: 0 },
      survivors,
      cause: null,
      log: 'reports/m.log',
    };
  }

  const planText = (next) =>
    [
      '# calc plan',
      '',
      '- Lane: standard',
      `- Next: ${next}`,
      '- Oracle: `tests/calc`',
      '',
      '## Phases',
      '',
      '| # | Phase | Status | Covers | Detail |',
      '|---|-------|--------|--------|--------|',
      '| P04 | work | gating | R3 | |',
      '',
      '## P04 slices',
      '',
      '| Slice | Goal | Status |',
      '| --- | --- | --- |',
      '| S01 | Add total | completed |',
      '',
    ].join('\n');

  const PHASE_TEXT = [
    '# P04 - work',
    '',
    '- **Outcome:** work',
    '- **Harness:**',
    '  - run: `node --test`; select `--test-name-pattern="<ids>"`; exclude with `--test-skip-pattern="<regex>"`',
    '- **Gate:**',
    '  - suite: `node --test "tests/unit/*.test.mjs" "tests/calc/*.test.mjs"`',
    '  - traceability: `node trace.mjs`',
    '  - mutation: fake-mut (fake-stack)',
    '',
    '## S01 - Add total',
    '',
    '- **Kind:** build',
    '- **Goal:** total',
    '- **Depends on:** none',
    '- **Tier:** junior',
    `- **Files:** create \`${SOURCE}\``,
    `- **Done when:** \`node --test ${SUITE}\` exits 0`,
    '',
  ].join('\n');

  // `calc` P04 after `open`: main, then the branch with the new source file, its Plan, and its phase file.
  function openedRepo(shared) {
    const step = memoryStep();
    step.write('.gitignore', 'reports/\n');
    step.write(['AGENTS', 'md'].join('.'), '# calc\n\nStack: fake-stack\n');
    step.write('.workflow/language.md', '# Language\n');
    step.write('mutation.workflow.json', '{"addon": "fake-mut"}\n');
    step.write('.github/skills/fake-mut/SKILL.md', '# fake-mut\n\n- **Mutation stack:** fake-stack\n');
    step.write(SUITE, SUITE_TEXT);
    step.commit();
    step.base();

    const all = Array.from({ length: 20 }, (_, k) => survivor(k, shared));
    const body = all.map((_, k) => sourceLine(k, shared));
    step.write(SOURCE, ['export function total(a) {', '  let sum = 0;', ...body, '  return sum;', '}', ''].join('\n'));
    step.write(PLAN_FILE, planText('gate P04'));
    step.write(PHASE_FILE, PHASE_TEXT);
    step.commit();

    const round = (args) => runRound(step, args);
    step.gate(2, gateResult(41, all));
    const opened = round(['open', 'calc', 'P04']);
    assert.equal(opened.status, 3, `open: ${opened.output}`);
    return { step, all, round, opened };
  }

  // Runs `settle` and checks that it leaves the working tree clean.
  function settleWith(step, round, results) {
    const res = round(['settle', 'calc', 'P04', ...results.flatMap((r) => ['--result', r])]);
    assert.deepEqual(step.changed(), [], `working tree not clean after settle: ${res.output}`);
    return res;
  }

  // `calc` P04 after a `verdict` that exited 5: 20 targets, 10 unproven survivors, 4 rejected claims.
  // The verdict's changes are committed, as the session does.
  function settleRepo({ shared = false } = {}) {
    const { step, all, round, opened } = openedRepo(shared);
    assert.ok(opened.lines.includes('Dispatch: S02'), `open: ${opened.output}`);

    // With `shared`, the first claim's key covers survivors 0, 1, and 2.
    const claimed = (shared ? [0, 3, 4, 5] : [0, 1, 2, 3]).map((k) => all[k]);
    step.write(SUITE, `${SUITE_TEXT}test('total of none', () => {});\n`);
    const checked = round(['check', 'calc', 'P04', ...claimed.flatMap((s) => ['--claim', `${s.id}=same result`])]);
    assert.equal(checked.status, 4, `check: ${checked.output}`);
    assert.deepEqual(checked.lines, ['Review: S02'], checked.output);

    step.gate(2, gateResult(51, all.slice(0, 10)));
    const rejected = claimed.flatMap((s) => ['--rejected', `${s.id}=${INPUT} | ${CODE} | ${MUTANT}`]);
    const judged = round(['verdict', 'calc', 'P04', ...rejected]);
    assert.equal(judged.status, 5, `verdict: ${judged.output}`);
    step.commit();

    const record = () => step.port.readRecord('calc', 'P04').mutation;
    const recordText = () => JSON.stringify(step.port.readRecord('calc', 'P04'));
    assert.equal(record().state, 'settle');

    return { step, all, claimed, record, recordText, settle: (results) => settleWith(step, round, results) };
  }

  const mutationLine = (unproven, score) =>
    `Mutation: fake-mut - 1 files, 51 killed, ${unproven} unproven survivors, score ${score}% on changed lines`;
  const roundLine = (closed) => `Mutation fix round: closed ${closed} of 20 survivors, 0 equivalents`;

  function assertSummary(res, unproven, score, closed) {
    assert.equal(res.status, 0, `settle: ${res.output}`);
    assert.ok(res.lines.includes(mutationLine(unproven, score)), res.output);
    assert.ok(res.lines.includes(roundLine(closed)), res.output);
    assert.equal(
      res.lines.some((l) => l.startsWith('Commit:')),
      false,
      res.output,
    );
  }

  test('[R204-01] settle counts fixed and dropped claims as closed and records the open one as a question', () => {
    const fx = settleRepo();
    const [fixed, needsTest, dropped, open] = fx.claimed;
    const res = fx.settle([
      `${fixed.id}=fixed - fix card built`,
      `${needsTest.id}=needs-test - the spec requires the result`,
      `${dropped.id}=dropped - the spec leaves the order unset`,
      `${open.id}=open - the spec does not say`,
    ]);
    assertSummary(res, 8, '86.4', 12);
    assert.deepEqual(
      res.lines.filter((l) => l.startsWith('Claim dropped:')),
      [`Claim dropped: ${dropped.id} - the spec leaves the order unset`],
    );
    assert.deepEqual(fx.record().questions, [
      { id: open.id, path: SOURCE, line: open.line, input: INPUT, code: CODE, mutant: MUTANT },
    ]);
    assert.equal(fx.record().state, 'ended');
    assert.equal(fx.step.text(WAIVER_FILE), null, 'a Waiver was written');
  });

  test('[R204-06] a dropped claim settles every unproven target that its Waiver key covers', () => {
    const fx = settleRepo({ shared: true });
    const res = fx.settle([`${fx.claimed[0].id}=dropped - the spec does not care`]);
    assertSummary(res, 7, '87.9', 13);
    assert.equal(fx.step.text(WAIVER_FILE), null, 'a Waiver was written');
  });

  test('[R204-03] settle rejects an id that is no rejected claim and an unknown word, and changes nothing', () => {
    const fx = settleRepo();
    const record = fx.recordText();
    for (const result of [`${fx.all[4].id}=dropped - not claimed`, `${fx.claimed[0].id}=maybe`]) {
      const res = fx.settle([result]);
      assert.equal(res.status, 2, `${result}: ${res.output}`);
      assert.equal(fx.recordText(), record, `record changed by ${result}`);
    }
    // The same record takes a valid result, so the two calls above were refused for their value.
    const valid = fx.settle([`${fx.claimed[0].id}=dropped - the spec does not care`]);
    assert.equal(valid.status, 0, valid.output);
  });

  // Like `settleRepo`, but the `verdict` confirms the first 3 claims and rejects the 4th.
  function confirmedSettleRepo() {
    const { step, all, round } = openedRepo(false);

    const claimed = all.slice(0, 4);
    step.write(SUITE, `${SUITE_TEXT}test('total of none', () => {});\n`);
    const checked = round(['check', 'calc', 'P04', ...claimed.flatMap((s) => ['--claim', `${s.id}=same result`])]);
    assert.equal(checked.status, 4, `check: ${checked.output}`);

    step.gate(2, gateResult(51, all.slice(0, 10)));
    const confirmed = claimed.slice(0, 3);
    const open = claimed[3];
    const judged = round([
      'verdict',
      'calc',
      'P04',
      ...confirmed.flatMap((s, k) => ['--confirmed', `${s.id}=same total ${k}`]),
      '--rejected',
      `${open.id}=${INPUT} | ${CODE} | ${MUTANT}`,
    ]);
    assert.equal(judged.status, 5, `verdict: ${judged.output}`);
    const equivalents = confirmed.map((s, k) => `Equivalent: ${s.id} - same total ${k}`);
    assert.deepEqual(
      judged.lines.filter((l) => l.startsWith('Equivalent:')),
      equivalents,
      judged.output,
    );
    step.commit();

    return { open, equivalents, settle: (results) => settleWith(step, round, results) };
  }

  // The summary of a `settle` that leaves 7 targets unproven after 3 confirmed equivalents.
  function assertConfirmedSummary(res, equivalents) {
    assert.equal(res.status, 0, `settle: ${res.output}`);
    assert.ok(res.lines.includes(mutationLine(7, '87.9')), res.output);
    assert.ok(res.lines.includes('Mutation fix round: closed 13 of 20 survivors, 3 equivalents'), res.output);
    assert.deepEqual(
      res.lines.filter((l) => l.startsWith('Equivalent:')),
      equivalents,
      res.output,
    );
    assert.ok(res.lines.includes('Mutation waivers: 3 persisted, 0 matched this run, 3 new'), res.output);
  }

  test('[R127-34] settle with a result shows the equivalents that the round confirmed', () => {
    const fx = confirmedSettleRepo();
    const res = fx.settle([`${fx.open.id}=needs-test - the spec requires the result`]);
    assertConfirmedSummary(res, fx.equivalents);
  });

  test('[R127-35] settle without a result shows the equivalents that the round confirmed', () => {
    const fx = confirmedSettleRepo();
    const res = fx.settle([]);
    assertConfirmedSummary(res, fx.equivalents);
  });
}
