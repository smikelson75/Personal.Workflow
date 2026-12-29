import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const GATE_SCRIPT = join(repoRoot, 'language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs');
const LOG = 'reports/mutation/stryker.log';
const STARTED = 'reports/stryker-started.txt';
const LIMIT_FIRED = 'reports/limit-fired.txt';
const SOURCE = 'src/a.mjs';
const UNIT_SUITE = 'tests/unit/a.test.mjs';
const LEDGER_SUITE = 'tests/ledger/unit/p02-s03.test.mjs';
const HANGING_SUITE = 'tests/unit/hang.test.mjs';

// Behaves like StrykerJS at its command line: it reads the configuration named after "run",
// resolves tap.testFiles as globs, and reports those test files with one killed mutant.
// With FAKE_STRYKER_FAILS it prints an ERROR line and writes no report.
const FAKE_STRYKER_BIN = `import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

mkdirSync('reports/mutation', { recursive: true });
writeFileSync('${STARTED}', 'started');
if (process.env.FAKE_STRYKER_FAILS) {
  console.log('10:00:00 (1) ERROR Stryker acme failure');
  process.exit(1);
}
const args = process.argv.slice(2);
const config = JSON.parse(readFileSync(args[args.indexOf('run') + 1], 'utf8'));
const patterns = config.tap?.testFiles ?? ['**/tests/**/*.mjs'];
const found = patterns.flatMap((pattern) => globSync(pattern)).map((file) => file.replaceAll('\\\\', '/'));
const testFiles = [...new Set(found)].filter((file) => !file.split('/').includes('node_modules')).sort();
const mutant = {
  id: '1',
  mutatorName: 'ArithmeticOperator',
  status: 'Killed',
  replacement: 'a - b',
  location: { start: { line: 1, column: 1 }, end: { line: 1, column: 5 } },
};
writeFileSync(
  'reports/mutation/mutation.json',
  JSON.stringify({
    schemaVersion: '1',
    thresholds: { high: 80, low: 60 },
    files: { 'src/a.mjs': { language: 'javascript', source: '', mutants: [mutant] } },
    testFiles: Object.fromEntries(testFiles.map((file, i) => [file, { tests: [{ id: 't' + i, name: 'x' }] }])),
  }),
);
`;

// Loaded into the gate script only: a host with 32 CPUs, and a 60-second limit that fires
// 3 seconds after every suite has started and the passing suite has ended.
const PRELOAD = `import { existsSync, writeFileSync } from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import os from 'node:os';

os.availableParallelism = () => 32;
os.cpus = () => Array.from({ length: 32 }, () => ({ model: 'fake', speed: 1, times: {} }));
syncBuiltinESMExports();

const waitFor = (process.env.FAKE_LIMIT_AFTER ?? '').split('|').filter(Boolean);
const realSetTimeout = globalThis.setTimeout;
if (waitFor.length > 0) {
  globalThis.setTimeout = (callback, delay, ...args) => {
    if (delay !== 60000) return realSetTimeout(callback, delay, ...args);
    let readyAt = null;
    const poll = setInterval(() => {
      if (readyAt === null && waitFor.every((file) => existsSync(file))) readyAt = Date.now();
      if (readyAt === null || Date.now() - readyAt < 3000) return;
      clearInterval(poll);
      writeFileSync('${LIMIT_FIRED}', 'fired');
      callback(...args);
    }, 50);
    return poll;
  };
}
`;

// The text that makes a suite record each of its runs, and the end of each run.
const recorder = (path) =>
  [
    "import { mkdirSync, writeFileSync } from 'node:fs';",
    "import { join } from 'node:path';",
    `const runs = join(process.env.SUITE_RUNS, '${path.replaceAll('/', '+')}');`,
    'mkdirSync(runs, { recursive: true });',
    "writeFileSync(join(runs, String(process.pid)), '');",
    "process.on('exit', () => writeFileSync(runs + '.ended', ''));",
  ].join('\n');

// A unit suite that imports the sources and passes or fails when it runs alone.
function suite(path, sources, { passes = true, extra = '' } = {}) {
  const up = '../'.repeat(path.split('/').length - 1);
  return [
    "import assert from 'node:assert/strict';",
    "import { test } from 'node:test';",
    ...sources.map((source) => `import '${up}${source}';`),
    recorder(path),
    `test('case', () => assert.equal(1, ${passes ? 1 : 2}));`,
    extra,
    '',
  ].join('\n');
}

const strykerConfig = (concurrency) =>
  `${JSON.stringify({ testRunner: 'tap', concurrency, tap: { testFiles: ['tests/unit/**/*.test.mjs'] } }, null, 2)}\n`;

// A committed Project Repo whose sources change after the base commit.
function setupRepo(suites, { sources = [SOURCE], concurrency = '50%' } = {}) {
  const repo = tempRepo();
  repo.write('.gitignore', 'reports/\nnode_modules/\n.stryker-tmp/\n');
  repo.write('package.json', JSON.stringify({ name: 'fixture', private: true }, null, 2));
  repo.write('stryker.config.json', strykerConfig(concurrency));
  for (const source of sources) repo.write(source, 'export const big = (n) => n > 9;\n');
  for (const [path, text] of Object.entries(suites)) repo.write(path, text);
  const baseRef = repo.commit('base');
  for (const source of sources) repo.write(source, 'export const big = (n) => n > 10;\n');
  repo.commit('change sources');
  repo.write(
    'node_modules/@stryker-mutator/core/package.json',
    JSON.stringify({ name: '@stryker-mutator/core', version: '0.0.0', bin: { stryker: 'bin/stryker.mjs' } }),
  );
  repo.write('node_modules/@stryker-mutator/core/bin/stryker.mjs', FAKE_STRYKER_BIN);
  repo.write('reports/preload.mjs', PRELOAD);
  return { repo, baseRef };
}

const runsDir = (repo) => join(repo.dir, 'reports', 'runs');
const runFolder = (repo, path) => join(runsDir(repo), path.replaceAll('/', '+'));

function runGate(repo, baseRef, extraEnv = {}) {
  const env = { ...process.env, SUITE_RUNS: runsDir(repo), ...extraEnv };
  delete env.NODE_TEST_CONTEXT;
  const preload = pathToFileURL(join(repo.dir, 'reports/preload.mjs')).href;
  const args = ['--import', preload, GATE_SCRIPT, '--config', 'stryker.config.json', '--since', baseRef];
  const res = spawnSync(process.execPath, args, { cwd: repo.dir, env, encoding: 'utf8', timeout: 120_000 });
  const printed = (res.stdout ?? '').split(/\r?\n/).filter((line) => line.trim() !== '');
  assert.equal(printed.length, 1, `expected 1 JSON line on stdout, got:\n${res.stdout}\nstderr:\n${res.stderr}`);
  return { status: res.status, json: JSON.parse(printed[0]) };
}

// The process IDs of the suite's recorded runs.
const runsOf = (repo, path) => (existsSync(runFolder(repo, path)) ? readdirSync(runFolder(repo, path)) : []);

const strykerStarted = (repo) => existsSync(join(repo.dir, STARTED));

const logLines = (repo) => readFileSync(join(repo.dir, LOG), 'utf8').trimEnd().split(/\r?\n/);

const ranAgainstMutants = (repo) =>
  Object.keys(JSON.parse(readFileSync(join(repo.dir, 'reports/mutation/mutation.json'), 'utf8')).testFiles).sort();

function gitStatus(dir) {
  const res = spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  return res.stdout;
}

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

test('[R131-28] a failing locked unit suite is left out, and the run goes on with the others', () => {
  const { repo, baseRef } = setupRepo({
    [UNIT_SUITE]: suite(UNIT_SUITE, [SOURCE]),
    [LEDGER_SUITE]: suite(LEDGER_SUITE, [], { passes: false }),
  });
  try {
    const { status, json } = runGate(repo, baseRef);

    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.files, [SOURCE]);
    assert.deepEqual(json.unitSuites, [UNIT_SUITE]);
    assert.deepEqual(ranAgainstMutants(repo), [UNIT_SUITE]);
    const [first, second] = logLines(repo);
    assert.ok(first.startsWith('stryker-node-esm: concurrency '), first);
    assert.equal(second, `stryker-node-esm: left out ${LEDGER_SUITE} - fails without a mutant`);
  } finally {
    repo.cleanup();
  }
});

test('[R131-29] with only left-out importers StrykerJS does not start, and the log starts with the concurrency line', () => {
  const { repo, baseRef } = setupRepo({ [UNIT_SUITE]: suite(UNIT_SUITE, [SOURCE], { passes: false }) });
  try {
    const { status, json } = runGate(repo, baseRef);

    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.files, []);
    assert.deepEqual(json.unitSuites, []);
    assert.equal(json.cause, null);
    assert.equal(json.log, LOG);
    assert.equal(strykerStarted(repo), false, 'StrykerJS must not start');
    assert.deepEqual(logLines(repo), [
      'stryker-node-esm: concurrency 8 (host 32, config 50%)',
      `stryker-node-esm: left out ${UNIT_SUITE} - fails without a mutant`,
      `stryker-node-esm: not mutated ${SOURCE} - only left-out suites import it`,
    ]);
  } finally {
    repo.cleanup();
  }
});

test('[R131-30] left-out suites and files that are not mutated are logged in path order, and each suite runs once', () => {
  const failing = { z: 'tests/unit/z.test.mjs', b: 'tests/calc/unit/b.test.mjs' };
  const other = 'tests/unit/other.test.mjs';
  const { repo, baseRef } = setupRepo(
    {
      [failing.z]: suite(failing.z, ['src/z.mjs', 'src/m.mjs', SOURCE], { passes: false }),
      [failing.b]: suite(failing.b, [SOURCE], { passes: false }),
      [UNIT_SUITE]: suite(UNIT_SUITE, [SOURCE]),
      [other]: suite(other, []),
    },
    { sources: [SOURCE, 'src/m.mjs', 'src/z.mjs'] },
  );
  try {
    const { status, json } = runGate(repo, baseRef);

    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.files, [SOURCE]);
    assert.deepEqual(json.unitSuites, [UNIT_SUITE]);
    assert.deepEqual(logLines(repo).slice(1, 5), [
      `stryker-node-esm: left out ${failing.b} - fails without a mutant`,
      `stryker-node-esm: left out ${failing.z} - fails without a mutant`,
      'stryker-node-esm: not mutated src/m.mjs - only left-out suites import it',
      'stryker-node-esm: not mutated src/z.mjs - only left-out suites import it',
    ]);
    // The fake StrykerJS runs no suite, so every recorded run came before it started.
    for (const path of [failing.z, failing.b, UNIT_SUITE, other]) {
      assert.equal(runsOf(repo, path).length, 1, `${path} must run exactly once`);
    }
  } finally {
    repo.cleanup();
  }
});

test('[R131-31] a unit suite with no result after 60 seconds is stopped and left out', () => {
  const { repo, baseRef } = setupRepo({
    [UNIT_SUITE]: suite(UNIT_SUITE, [SOURCE]),
    [HANGING_SUITE]: suite(HANGING_SUITE, [SOURCE], { extra: 'setInterval(() => {}, 1000);' }),
  });
  try {
    const waitFor = [runFolder(repo, HANGING_SUITE), `${runFolder(repo, UNIT_SUITE)}.ended`];
    const { status, json } = runGate(repo, baseRef, { FAKE_LIMIT_AFTER: waitFor.join('|') });

    assert.equal(status, 0, JSON.stringify(json));
    assert.deepEqual(json.unitSuites, [UNIT_SUITE]);
    assert.ok(existsSync(join(repo.dir, LIMIT_FIRED)), 'the limit of 60 seconds must end the suite');
    const expected = `stryker-node-esm: left out ${HANGING_SUITE} - no result after 60 seconds`;
    assert.ok(logLines(repo).includes(expected), logLines(repo).join('\n'));
    const pids = runsOf(repo, HANGING_SUITE);
    assert.equal(pids.length, 1, 'the hanging suite must run exactly once');
    assert.equal(isRunning(Number(pids[0])), false, 'the hanging process must be stopped');
  } finally {
    for (const pid of runsOf(repo, HANGING_SUITE).map(Number)) if (isRunning(pid)) process.kill(pid, 'SIGKILL');
    repo.cleanup();
  }
});

test('[R163-07] the concurrency check comes before any suite runs', () => {
  const { repo, baseRef } = setupRepo(
    { [UNIT_SUITE]: suite(UNIT_SUITE, [SOURCE], { passes: false }) },
    { concurrency: '0%' },
  );
  try {
    const invalid = runGate(repo, baseRef);
    assert.equal(invalid.status, 1, JSON.stringify(invalid.json));
    assert.equal(invalid.json.cause, 'invalid concurrency in stryker.config.json: "0%"');
    assert.deepEqual(runsOf(repo, UNIT_SUITE), []);

    repo.write('stryker.config.json', strykerConfig(2));
    const valid = runGate(repo, baseRef);
    assert.equal(valid.status, 0, JSON.stringify(valid.json));
    assert.deepEqual(valid.json.files, []);
    assert.equal(runsOf(repo, UNIT_SUITE).length, 1);
  } finally {
    repo.cleanup();
  }
});

test('[R131-32] when StrykerJS does not finish, the log keeps the left-out line before its output', () => {
  const failing = 'tests/ledger/unit/x.test.mjs';
  const { repo, baseRef } = setupRepo({
    [UNIT_SUITE]: suite(UNIT_SUITE, [SOURCE]),
    [failing]: suite(failing, [], { passes: false }),
  });
  try {
    const statusBefore = gitStatus(repo.dir);
    const { status, json } = runGate(repo, baseRef, { FAKE_STRYKER_FAILS: '1' });

    assert.equal(status, 1, JSON.stringify(json));
    assert.ok(json.cause.startsWith('stryker did not finish: '), json.cause);
    const [first, second, third] = logLines(repo);
    assert.ok(first.startsWith('stryker-node-esm: concurrency '), first);
    assert.equal(second, `stryker-node-esm: left out ${failing} - fails without a mutant`);
    assert.equal(third, '10:00:00 (1) ERROR Stryker acme failure');
    assert.equal(gitStatus(repo.dir), statusBefore);
  } finally {
    repo.cleanup();
  }
});
