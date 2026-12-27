import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { gateRepo, id, SCRIPT } from '../../support/gate-repo.mjs';

const PARSER = 'tests/unit/parser.test.mjs';
const SUM = 'tests/calc/sum.test.mjs';
const GUARD = 'tests/calc/guard.test.mjs';
const LEDGER = 'tests/ledger/total.test.mjs';

const GUARD_TITLE = `[${id('R1', '04')}] guard`;
const SUM_TITLE = `[${id('R3', '02')}] sum of two`;

const linesWith = (res, start) => res.lines.filter((line) => line.startsWith(start));
const count = (res, line) => res.lines.filter((other) => other === line).length;

// A temp folder outside the repository for the run log and marker files.
function outsideFolder() {
  const dir = mkdtempSync(join(tmpdir(), 'wfs07-'));
  return {
    log: join(dir, 'events.log'),
    path: (name) => join(dir, name),
    // [{ event, file, pid, name }] in the order written.
    events() {
      const file = join(dir, 'events.log');
      if (!existsSync(file)) return [];
      return readFileSync(file, 'utf8')
        .split('\n')
        .filter((line) => line !== '')
        .map((line) => JSON.parse(line));
    },
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

// Writes a test file that logs `start` and `end` of its process. `body` may call `mark('test', name)`.
function logged(g, outside, path, body) {
  g.write(
    path,
    [
      "import { appendFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';",
      "import { test } from 'node:test';",
      `const mark = (event, name = '') => appendFileSync(${JSON.stringify(outside.log)}, JSON.stringify({ event, file: ${JSON.stringify(path)}, pid: process.pid, name }) + '\\n');`,
      'const sleep = (ms) => new Promise((done) => setTimeout(done, ms));',
      "const fail = () => { throw new Error('broken'); };",
      "mark('start');",
      "process.on('exit', () => mark('end'));",
      ...body,
      '',
    ].join('\n'),
  );
}

const startsOf = (events, file) => events.filter((entry) => entry.event === 'start' && entry.file === file);
const testsOf = (events, pid) =>
  events
    .filter((entry) => entry.event === 'test' && entry.pid === pid)
    .map((entry) => entry.name)
    .sort();

// A test body that fails on its first run only.
const failsOnce = (outside, title) => {
  const marker = JSON.stringify(outside.path('failed-once'));
  return `test(${JSON.stringify(title)}, () => { if (!existsSync(${marker})) { writeFileSync(${marker}, ''); fail(); } });`;
};

function changeAndCommit(g, subject, file) {
  g.write(`src/${file}.txt`, `${subject}\n`);
  return g.commit(subject);
}

const fixLine = (sha, subject) => `Fix commit: ${sha.slice(0, 7)} ${subject}`;

// Puts `fix(calc): older fix` before a last commit with the subject `start`.
function startAfterOlderFix(g, start) {
  g.git('commit', '--amend', '-m', 'fix(calc): older fix');
  g.commit(start);
}

test('[Q-one-full-suite-run-per-phase] run runs every file once, the sibling included', () => {
  const g = gateRepo();
  const everyFile = [SUM, LEDGER, PARSER].sort();
  try {
    const first = g.run('run', 'calc', 'P04');
    assert.equal(first.status, 0, first.stdout + first.stderr);
    assert.deepEqual(g.ran(), everyFile);
    assert.equal(count(first, 'Gate suites: full'), 1, first.stdout);

    // A later run is full as well: it never leaves a sibling suite out.
    changeAndCommit(g, 'fix(calc): quote parser path', 'one');
    const second = g.run('run', 'calc', 'P04');
    assert.equal(second.status, 0, second.stdout + second.stderr);
    assert.deepEqual(g.ran(), everyFile);
    assert.equal(count(second, 'Gate suites: full'), 1, second.stdout);
  } finally {
    g.cleanup();
  }
});

test('[R202-01] a test that fails only while another file runs passes by itself', () => {
  const g = gateRepo();
  const outside = outsideFolder();
  try {
    const busy = JSON.stringify(outside.path('busy'));
    const checked = JSON.stringify(outside.path('checked'));
    const until =
      'const until = async (path, ms) => { const end = Date.now() + ms; while (Date.now() < end) { if (existsSync(path)) return true; await sleep(20); } return false; };';
    logged(g, outside, PARSER, [
      until,
      `writeFileSync(${busy}, '');`,
      `process.on('exit', () => rmSync(${busy}, { force: true }));`,
      `test('parser reads a row', async () => { await until(${checked}, 20000); });`,
    ]);
    logged(g, outside, SUM, [
      until,
      `test(${JSON.stringify(SUM_TITLE)}, async () => { const seen = await until(${busy}, 5000); writeFileSync(${checked}, ''); if (seen) fail(); });`,
    ]);
    g.commit('test(calc): add a shared-state case');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const events = outside.events();
    assert.equal(startsOf(events, SUM).length, 2, res.stdout);
    assert.equal(startsOf(events, PARSER).length, 1, res.stdout);
    assert.deepEqual(g.ran(), [LEDGER]);
    assert.ok(res.lines.includes(`Passed by itself: ${SUM} - ${SUM_TITLE}`), res.stdout);
    assert.ok(
      res.lines.some((line) => /^Suite: pass - \d+ tests$/.test(line)),
      res.stdout,
    );
  } finally {
    g.cleanup();
    outside.cleanup();
  }
});

test('[R202-02] only the test that fails again by itself is a break', () => {
  const g = gateRepo();
  const outside = outsideFolder();
  try {
    logged(g, outside, GUARD, [`test(${JSON.stringify(GUARD_TITLE)}, fail);`]);
    logged(g, outside, SUM, [failsOnce(outside, SUM_TITLE)]);
    g.commit('test(calc): add a guard case');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.deepEqual(linesWith(res, 'Break:'), [`Break: ${GUARD} - ${GUARD_TITLE}`], res.stdout);
    assert.deepEqual(linesWith(res, 'Passed by itself:'), [`Passed by itself: ${SUM} - ${SUM_TITLE}`], res.stdout);
    assert.ok(res.lines.includes('Suite: fail - 1 failing'), res.stdout);
    const events = outside.events();
    for (const file of [GUARD, SUM]) {
      const runs = startsOf(events, file).length;
      assert.ok(runs >= 1 && runs <= 2, `${file} ran ${runs} times`);
    }
  } finally {
    g.cleanup();
    outside.cleanup();
  }
});

test('[R202-03] each failing file runs by itself, one at a time, with only the failing IDs selected', () => {
  const g = gateRepo();
  const outside = outsideFolder();
  try {
    const failing = (title) =>
      `test(${JSON.stringify(title)}, async () => { mark('test', ${JSON.stringify(title)}); await sleep(400); fail(); });`;
    const passing = (title) =>
      `test(${JSON.stringify(title)}, async () => { mark('test', ${JSON.stringify(title)}); await sleep(400); });`;
    const other = `[${id('R3', '03')}] sum of none`;
    const third = `[${id('R3', '05')}] sum of four`;
    logged(g, outside, SUM, [failing(SUM_TITLE), failing(third), passing(other)]);
    logged(g, outside, GUARD, [failing('guard rejects empty'), passing('guard accepts one')]);
    g.commit('test(calc): add failing cases');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    const events = outside.events();
    const sumRuns = startsOf(events, SUM);
    const guardRuns = startsOf(events, GUARD);
    assert.equal(sumRuns.length, 2, res.stdout);
    assert.equal(guardRuns.length, 2, res.stdout);
    assert.deepEqual(testsOf(events, sumRuns[1].pid), [SUM_TITLE, third].sort());
    assert.deepEqual(testsOf(events, guardRuns[1].pid), ['guard accepts one', 'guard rejects empty']);

    // The two runs by themselves do not overlap: each one ends before the next starts.
    const alone = [sumRuns[1].pid, guardRuns[1].pid];
    const bounds = events.filter((entry) => alone.includes(entry.pid) && entry.event !== 'test');
    assert.deepEqual(
      bounds.map((entry) => entry.event),
      ['start', 'end', 'start', 'end'],
    );
    assert.equal(bounds[0].pid, bounds[1].pid);
  } finally {
    g.cleanup();
    outside.cleanup();
  }
});

test('[R202-05] a failing nested test without an ID makes its file run whole once by itself', () => {
  const g = gateRepo();
  const outside = outsideFolder();
  try {
    const nested = `[${id('R1', '04')}] nested guard`;
    const step = (name) =>
      `await t.test(${JSON.stringify(name)}, () => { mark('test', ${JSON.stringify(name)}); fail(); });`;
    logged(g, outside, GUARD, [
      `test('guard parent', async (t) => { ${step(nested)} ${step('nested plain')} });`,
      "test('guard side', () => { mark('test', 'guard side'); });",
    ]);
    g.commit('test(calc): add nested cases');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    const events = outside.events();
    const runs = startsOf(events, GUARD);
    assert.equal(runs.length, 2, res.stdout);
    assert.deepEqual(testsOf(events, runs[1].pid), [nested, 'guard side', 'nested plain'].sort());
  } finally {
    g.cleanup();
    outside.cleanup();
  }
});

test('[R202-06] on a marked line with no location the failing file is found and runs once by itself', () => {
  const suite = 'node tools/acme-run.mjs tests/calc && node tools/acme-run.mjs tests/unit tests/ledger';
  const g = gateRepo({ suite });
  const outside = outsideFolder();
  try {
    const phaseFile = join(g.dir, '.workflow/plans/calc/phase-04.md');
    const phase = readFileSync(phaseFile, 'utf8');
    writeFileSync(phaseFile, phase.replace(/^ {2}- suite:.*$/m, '$&\n    - deferral: off - 2 runner steps'));
    // Runs the test files of the named folders and prints their TAP without any `location:` line.
    g.write(
      'tools/acme-run.mjs',
      [
        "import { spawnSync } from 'node:child_process';",
        "import { readdirSync } from 'node:fs';",
        'const env = { ...process.env };',
        'delete env.NODE_TEST_CONTEXT;',
        'const files = process.argv.slice(2).flatMap((folder) => readdirSync(folder).map((name) => `${folder}/${name}`));',
        "const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { env, encoding: 'utf8' });",
        "process.stdout.write(run.stdout.split('\\n').filter((line) => !line.trimStart().startsWith('location:')).join('\\n'));",
        'process.exitCode = run.status;',
        '',
      ].join('\n'),
    );
    logged(g, outside, SUM, [failsOnce(outside, SUM_TITLE)]);
    g.commit('test(calc): add a case that fails once');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(startsOf(outside.events(), SUM).length, 2, res.stdout);
    assert.deepEqual(g.ran(), [LEDGER, PARSER].sort());
    assert.deepEqual(linesWith(res, 'Passed by itself:'), [`Passed by itself: ${SUM} - ${SUM_TITLE}`], res.stdout);
  } finally {
    g.cleanup();
    outside.cleanup();
  }
});

test('[R202-04] a failing Known failure of a later owner runs nothing by itself', () => {
  const g = gateRepo({ known: [[GUARD_TITLE, 'P05']] });
  try {
    g.tests(GUARD, [{ title: GUARD_TITLE, fail: true }]);
    g.commit('test(calc): add a guard case');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(g.ran(), [GUARD, SUM, LEDGER, PARSER].sort());
    assert.deepEqual(linesWith(res, 'Passed by itself:'), [], res.stdout);
    assert.deepEqual(linesWith(res, 'Break:'), [], res.stdout);
  } finally {
    g.cleanup();
  }
});

test('[R201-01] a failed run that names no failing test is a break', () => {
  const g = gateRepo({ suite: 'node tools/acme-run.mjs tests/calc' });
  try {
    // Reports the passing sum test as TAP, then fails on a file that cannot be loaded and names no test for it.
    g.write(
      'tools/acme-run.mjs',
      [
        "import { spawnSync } from 'node:child_process';",
        'const env = { ...process.env };',
        'delete env.NODE_TEST_CONTEXT;',
        "spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests/calc/sum.test.mjs'], { env, stdio: 'inherit' });",
        'try {',
        "  await import('../tests/calc/load.test.mjs');",
        '} catch (error) {',
        '  process.stderr.write(`acme-run: cannot load a file: ${error.code}\\n`);',
        '  process.exitCode = 1;',
        '}',
        '',
      ].join('\n'),
    );
    g.write('tests/calc/load.test.mjs', "import 'acme-missing';\n");
    g.commit('test(calc): add a file with a missing module');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.deepEqual(linesWith(res, 'Break:'), ['Break: the full suite failed and named no failing test'], res.stdout);

    // The owned ID passed, so only the open break makes the trace fail.
    const traced = g.run('trace', 'calc', 'P04');
    assert.equal(traced.status, 1, traced.stdout + traced.stderr);
  } finally {
    g.cleanup();
  }
});

test('[R151-09] a break names the fix commits since the start commit, oldest first, then since the last full run', () => {
  const g = gateRepo();
  try {
    startAfterOlderFix(g, 'docs(calc): start P04');
    const first = changeAndCommit(g, 'fix(calc): quote parser path', 'one');
    const second = changeAndCommit(g, 'fix(calc): guard empty total', 'two');
    g.tests(GUARD, [{ title: GUARD_TITLE, fail: true }]);
    g.commit('test(calc): add a guard case');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.deepEqual(
      linesWith(res, 'Fix commit:'),
      [fixLine(first, 'fix(calc): quote parser path'), fixLine(second, 'fix(calc): guard empty total')],
      res.stdout,
    );
    const lastFix = res.lines.indexOf(fixLine(second, 'fix(calc): guard empty total'));
    assert.ok(lastFix < res.lines.findIndex((line) => line.startsWith('Break:')), res.stdout);

    const third = changeAndCommit(g, 'fix(calc): tighten total', 'three');
    const again = g.run('run', 'calc', 'P04');
    assert.equal(again.status, 1, again.stdout + again.stderr);
    assert.deepEqual(linesWith(again, 'Fix commit:'), [fixLine(third, 'fix(calc): tighten total')], again.stdout);
  } finally {
    g.cleanup();
  }
});

test('[R151-09] no fix commit is named when the only failing test passed by itself', () => {
  const g = gateRepo();
  const outside = outsideFolder();
  try {
    changeAndCommit(g, 'fix(calc): quote parser path', 'one');
    logged(g, outside, SUM, [failsOnce(outside, SUM_TITLE)]);
    g.commit('test(calc): add a case that fails once');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.ok(res.lines.includes(`Passed by itself: ${SUM} - ${SUM_TITLE}`), res.stdout);
    assert.deepEqual(linesWith(res, 'Fix commit:'), [], res.stdout);
  } finally {
    g.cleanup();
    outside.cleanup();
  }
});

test('[R151-09] in the small lane the fix commits are those since the acceptance tests commit', () => {
  const g = gateRepo();
  try {
    const plan = readFileSync(join(g.dir, '.workflow/plans/calc/plan.md'), 'utf8');
    writeFileSync(join(g.dir, '.workflow/plans/calc/plan.md'), plan.replace('# plan\n\n', '# plan\n\n- Lane: small\n'));
    g.git('add', '-A');
    startAfterOlderFix(g, 'test(calc): add P04 acceptance tests');
    const fix = changeAndCommit(g, 'fix(calc): quote parser path', 'one');
    g.tests(GUARD, [{ title: GUARD_TITLE, fail: true }]);
    g.commit('test(calc): add a guard case');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 1, res.stdout + res.stderr);
    assert.deepEqual(linesWith(res, 'Fix commit:'), [fixLine(fix, 'fix(calc): quote parser path')], res.stdout);
  } finally {
    g.cleanup();
  }
});

test('[R171-14] trace counts a pass by itself, stands through a .workflow commit, and refuses a version 1 record', () => {
  const owned = id('R3', '04');
  const title = `[${owned}] sum of five`;
  const g = gateRepo({ trace: `\`node ${SCRIPT} trace calc P04\` ${owned}` });
  const outside = outsideFolder();
  try {
    logged(g, outside, SUM, [failsOnce(outside, title)]);
    g.commit('test(calc): add a case that fails once');
    const full = g.run('run', 'calc', 'P04');
    assert.equal(full.status, 0, full.stdout + full.stderr);
    const runsAfterFull = startsOf(outside.events(), SUM).length;
    g.ran();

    const res = g.run('trace', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.deepEqual(res.lines, ['Traceability: pass - 1 IDs']);
    assert.deepEqual(g.ran(), []);
    assert.equal(startsOf(outside.events(), SUM).length, runsAfterFull);

    g.write('.workflow/sessions/x.md', 'note\n');
    const head = g.commit('docs(calc): add a session note');
    const moved = g.run('trace', 'calc', 'P04');
    assert.equal(moved.status, 0, moved.stdout + moved.stderr);
    assert.deepEqual(g.ran(), []);

    // A version 1 record that names the current HEAD, beside the result files of the run.
    const record = { version: 1, full: null, last: { mode: 'full', head, whole: false }, siblings: null };
    writeFileSync(join(g.results(), 'state.json'), `${JSON.stringify(record)}\n`);
    const old = g.run('trace', 'calc', 'P04');
    assert.equal(old.status, 3, old.stdout + old.stderr);
    assert.deepEqual(old.lines, ['Traceability stopped: no suite results - no results for this pass']);
    assert.deepEqual(g.ran(), []);
    assert.equal(startsOf(outside.events(), SUM).length, runsAfterFull);
  } finally {
    g.cleanup();
    outside.cleanup();
  }
});

test('[R202-07] a failing file with a non-ASCII name is found on a marked line and runs once by itself', () => {
  const accented = 'tests/calc/café.test.mjs';
  const suite = 'node tools/acme-run.mjs tests/calc && node tools/acme-run.mjs tests/unit tests/ledger';
  const g = gateRepo({ suite });
  const outside = outsideFolder();
  try {
    const phaseFile = join(g.dir, '.workflow/plans/calc/phase-04.md');
    const phase = readFileSync(phaseFile, 'utf8');
    writeFileSync(phaseFile, phase.replace(/^ {2}- suite:.*$/m, '$&\n    - deferral: off - 2 runner steps'));
    // Runs the test files of the named folders and prints their TAP without any `location:` line.
    g.write(
      'tools/acme-run.mjs',
      [
        "import { spawnSync } from 'node:child_process';",
        "import { readdirSync } from 'node:fs';",
        'const env = { ...process.env };',
        'delete env.NODE_TEST_CONTEXT;',
        'const files = process.argv.slice(2).flatMap((folder) => readdirSync(folder).map((name) => `${folder}/${name}`));',
        "const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { env, encoding: 'utf8' });",
        "process.stdout.write(run.stdout.split('\\n').filter((line) => !line.trimStart().startsWith('location:')).join('\\n'));",
        'process.exitCode = run.status;',
        '',
      ].join('\n'),
    );
    logged(g, outside, accented, [failsOnce(outside, SUM_TITLE)]);
    g.commit('test(calc): add a case that fails once');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(startsOf(outside.events(), accented).length, 2, res.stdout);
    assert.deepEqual(g.ran(), [SUM, LEDGER, PARSER].sort());
    assert.deepEqual(linesWith(res, 'Passed by itself:'), [`Passed by itself: ${accented} - ${SUM_TITLE}`], res.stdout);
  } finally {
    g.cleanup();
    outside.cleanup();
  }
});

// Commits `total` tracked files under `folder` with the content of `blob` through the index alone. No file is written:
// each entry is marked skip-worktree, so the working tree stays clean.
function trackInIndex(g, folder, total, blob) {
  const paths = Array.from({ length: total }, (_, n) => `${folder}/${'a'.repeat(170)}-${n}.txt`);
  const feed = (args, lines) => {
    const res = spawnSync('git', args, { cwd: g.dir, input: `${lines.join('\n')}\n`, encoding: 'utf8' });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
  };
  feed(['update-index', '--index-info'], paths.map((path) => `100644 ${blob}\t${path}`));
  g.git('commit', '-q', '-m', 'chore(calc): track vendored files');
  feed(['update-index', '--skip-worktree', '--stdin'], paths);
}

test('[R202-08] on a marked line a tracked file listing over 1 MiB still finds the failing file', () => {
  const suite = 'node tools/acme-run.mjs tests/calc && node tools/acme-run.mjs tests/unit tests/ledger';
  const g = gateRepo({ suite });
  const outside = outsideFolder();
  try {
    const phaseFile = join(g.dir, '.workflow/plans/calc/phase-04.md');
    const phase = readFileSync(phaseFile, 'utf8');
    writeFileSync(phaseFile, phase.replace(/^ {2}- suite:.*$/m, '$&\n    - deferral: off - 2 runner steps'));
    // Runs the test files of the named folders and prints their TAP without any `location:` line.
    g.write(
      'tools/acme-run.mjs',
      [
        "import { spawnSync } from 'node:child_process';",
        "import { readdirSync } from 'node:fs';",
        'const env = { ...process.env };',
        'delete env.NODE_TEST_CONTEXT;',
        'const files = process.argv.slice(2).flatMap((folder) => readdirSync(folder).map((name) => `${folder}/${name}`));',
        "const run = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ...files], { env, encoding: 'utf8' });",
        "process.stdout.write(run.stdout.split('\\n').filter((line) => !line.trimStart().startsWith('location:')).join('\\n'));",
        'process.exitCode = run.status;',
        '',
      ].join('\n'),
    );
    logged(g, outside, SUM, [failsOnce(outside, SUM_TITLE)]);
    g.commit('test(calc): add a case that fails once');
    trackInIndex(g, 'acme-vendor', 6500, g.git('rev-parse', 'HEAD:tools/acme-run.mjs'));
    const listed = spawnSync('git', ['ls-files', '-z'], { cwd: g.dir, maxBuffer: 8 * 1024 * 1024 });
    assert.ok(listed.stdout.length > 1024 * 1024, `fixture: the listing has ${listed.stdout.length} bytes`);
    assert.equal(g.git('status', '--porcelain'), '', 'fixture: the working tree is clean');

    const res = g.run('run', 'calc', 'P04');
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(startsOf(outside.events(), SUM).length, 2, res.stdout);
    assert.deepEqual(g.ran(), [LEDGER, PARSER].sort());
    assert.deepEqual(linesWith(res, 'Passed by itself:'), [`Passed by itself: ${SUM} - ${SUM_TITLE}`], res.stdout);
  } finally {
    g.cleanup();
    outside.cleanup();
  }
});
