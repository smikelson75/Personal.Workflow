// Locked unit suite for the full-run cases of P49 S07 that prove only which failing test is a break, over an
// in-memory repository.
import assert from 'node:assert/strict';
import test from 'node:test';
import { id, memorySuites } from '../support/suite-memory.mjs';

const suiteCore = await import('../../../../skills/pull-work/scripts/suite-command-core.mjs').catch(() => ({}));

// One run of the gate command: { status, stdout, stderr, lines }.
function run(suites, ...args) {
  const res = suiteCore.suiteCommand(args, suites.port);
  return {
    status: res.code,
    stdout: res.stdout,
    stderr: res.stderr,
    lines: res.stdout.split(/\r?\n/).filter((line) => line !== ''),
  };
}

// Moved from acceptance/p49-s07.test.mjs.
const PARSER = 'tests/unit/parser.test.mjs';
const SUM = 'tests/calc/sum.test.mjs';
const GUARD = 'tests/calc/guard.test.mjs';
const LEDGER = 'tests/ledger/total.test.mjs';

const GUARD_TITLE = `[${id('R1', '04')}] guard`;
const SUM_TITLE = `[${id('R3', '02')}] sum of two`;

const linesWith = (res, start) => res.lines.filter((line) => line.startsWith(start));
const startsOf = (suites, file) => suites.starts().filter((entry) => entry.file === file);

test('[R202-02] only the test that fails again by itself is a break', () => {
  const suites = memorySuites();
  suites.tests(GUARD, [{ title: GUARD_TITLE, fail: true }]);
  suites.tests(SUM, [{ title: SUM_TITLE, failsOnce: true }]);
  suites.commit('test(calc): add a guard case');

  const res = run(suites, 'run', 'calc', 'P04');
  assert.equal(res.status, 1, res.stdout + res.stderr);
  assert.deepEqual(linesWith(res, 'Break:'), [`Break: ${GUARD} - ${GUARD_TITLE}`], res.stdout);
  assert.deepEqual(linesWith(res, 'Passed by itself:'), [`Passed by itself: ${SUM} - ${SUM_TITLE}`], res.stdout);
  assert.ok(res.lines.includes('Suite: fail - 1 failing'), res.stdout);
  for (const file of [GUARD, SUM]) {
    const runs = startsOf(suites, file).length;
    assert.ok(runs >= 1 && runs <= 2, `${file} ran ${runs} times`);
  }
});

test('[R202-05] a failing nested test without an ID makes its file run whole once by itself', () => {
  const suites = memorySuites();
  const nested = `[${id('R1', '04')}] nested guard`;
  suites.tests(GUARD, [
    {
      title: 'guard parent',
      nested: [
        { title: nested, fail: true },
        { title: 'nested plain', fail: true },
      ],
    },
    { title: 'guard side' },
  ]);
  suites.commit('test(calc): add nested cases');

  const res = run(suites, 'run', 'calc', 'P04');
  assert.equal(res.status, 1, res.stdout + res.stderr);
  const runs = startsOf(suites, GUARD);
  assert.equal(runs.length, 2, res.stdout);
  assert.deepEqual([...runs[1].cases].sort(), [nested, 'guard side', 'nested plain'].sort());
});

test('[R202-06] on a marked line with no location the failing file is found and runs once by itself', () => {
  const suite = 'node tools/acme-run.mjs tests/calc && node tools/acme-run.mjs tests/unit tests/ledger';
  const suites = memorySuites({ suite });
  const phaseFile = '.workflow/plans/calc/phase-04.md';
  const phase = suites.text(phaseFile);
  suites.write(phaseFile, phase.replace(/^ {2}- suite:.*$/m, '$&\n    - deferral: off - 2 runner steps'));
  // The runner prints its TAP without any `location:` line.
  suites.write('tools/acme-run.mjs', '// runs the test files of the named folders\n');
  suites.runner({ location: false });
  suites.tests(SUM, [{ title: SUM_TITLE, failsOnce: true }]);
  suites.commit('test(calc): add a case that fails once');

  const res = run(suites, 'run', 'calc', 'P04');
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.equal(startsOf(suites, SUM).length, 2, res.stdout);
  assert.deepEqual(suites.ran(), [SUM, SUM, LEDGER, PARSER].sort());
  assert.deepEqual(linesWith(res, 'Passed by itself:'), [`Passed by itself: ${SUM} - ${SUM_TITLE}`], res.stdout);
});

test('[R202-04] a failing Known failure of a later owner runs nothing by itself', () => {
  const suites = memorySuites({ known: [[GUARD_TITLE, 'P05']] });
  suites.tests(GUARD, [{ title: GUARD_TITLE, fail: true }]);
  suites.commit('test(calc): add a guard case');

  const res = run(suites, 'run', 'calc', 'P04');
  assert.equal(res.status, 0, res.stdout + res.stderr);
  assert.deepEqual(suites.ran(), [GUARD, SUM, LEDGER, PARSER].sort());
  assert.deepEqual(linesWith(res, 'Passed by itself:'), [], res.stdout);
  assert.deepEqual(linesWith(res, 'Break:'), [], res.stdout);
});

test('[R201-01] a failed run that names no failing test is a break', () => {
  const suites = memorySuites({ suite: 'node tools/acme-run.mjs tests/calc' });
  // The runner reports the passing sum test as TAP, then fails on a file that cannot be loaded and names no test for it.
  suites.write('tools/acme-run.mjs', '// runs the sum test, then loads tests/calc/load.test.mjs\n');
  suites.runner({ unnamed: true });
  suites.write('tests/calc/load.test.mjs', "import 'acme-missing';\n");
  suites.commit('test(calc): add a file with a missing module');

  const res = run(suites, 'run', 'calc', 'P04');
  assert.equal(res.status, 1, res.stdout + res.stderr);
  assert.deepEqual(linesWith(res, 'Break:'), ['Break: the full suite failed and named no failing test'], res.stdout);

  // The owned ID passed, so only the open break makes the trace fail.
  const traced = run(suites, 'trace', 'calc', 'P04');
  assert.equal(traced.status, 1, traced.stdout + traced.stderr);
});
