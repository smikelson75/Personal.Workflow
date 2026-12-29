import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { repoRoot, tempRepo } from '../../core/tools/workflow-core/support/harness.mjs';

const GATE_SCRIPT = join(repoRoot, 'language-addons/node-esm/stryker-node-esm/scripts/mutation-gate.mjs');
const LIMIT_FIRED = 'reports/limit-fired.txt';
const SOURCE = 'src/a.mjs';
// Each passing suite has a comma in its name; the other file of its case differs only there.
const COMMA_SUITE = 'tests/unit/a,b.test.mjs';
const DASH_SUITE = 'tests/unit/a-b.test.mjs';
const BRACE_SUITE = 'tests/unit/{a,b}.test.mjs';
const BRACE_DASH_SUITE = 'tests/unit/{a-b}.test.mjs';

// Behaves like StrykerJS at its command line: it reads the configuration named after "run",
// resolves tap.testFiles as globs, and reports those test files with one killed mutant.
const FAKE_STRYKER_BIN = `import { globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

mkdirSync('reports/mutation', { recursive: true });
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

const strykerConfig = () =>
  `${JSON.stringify({ testRunner: 'tap', concurrency: '50%', tap: { testFiles: ['tests/unit/**/*.test.mjs'] } }, null, 2)}\n`;

// A committed Project Repo whose source changes after the base commit. `ignored` names
// suites that .gitignore holds, so no commit has them.
function setupRepo(suites, { ignored = [] } = {}) {
  const repo = tempRepo();
  repo.write('.gitignore', ['reports/', 'node_modules/', '.stryker-tmp/', ...ignored, ''].join('\n'));
  repo.write('package.json', JSON.stringify({ name: 'fixture', private: true }, null, 2));
  repo.write('stryker.config.json', strykerConfig());
  repo.write(SOURCE, 'export const big = (n) => n > 9;\n');
  for (const [path, text] of Object.entries(suites)) repo.write(path, text);
  const baseRef = repo.commit('base');
  repo.write(SOURCE, 'export const big = (n) => n > 10;\n');
  repo.commit('change source');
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

const ranAgainstMutants = (repo) =>
  Object.keys(JSON.parse(readFileSync(join(repo.dir, 'reports/mutation/mutation.json'), 'utf8')).testFiles).sort();

function isRunning(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

// The gate run ends well, and only the passing suite is listed and runs against the mutants.
function assertOnlyPassing(repo, { status, json }, passing) {
  assert.equal(status, 0, JSON.stringify(json));
  assert.deepEqual(json.unitSuites, [passing]);
  assert.deepEqual(ranAgainstMutants(repo), [passing]);
}

test('[R131-35] a failing suite runs against no mutant beside a kept suite with a comma in its name', () => {
  const { repo, baseRef } = setupRepo({
    [COMMA_SUITE]: suite(COMMA_SUITE, [SOURCE]),
    [DASH_SUITE]: suite(DASH_SUITE, [SOURCE], { passes: false }),
  });
  try {
    assertOnlyPassing(repo, runGate(repo, baseRef), COMMA_SUITE);
  } finally {
    repo.cleanup();
  }
});

test('[R131-36] a Git-ignored suite runs against no mutant beside a kept suite with a comma in its name', () => {
  const { repo, baseRef } = setupRepo(
    {
      [COMMA_SUITE]: suite(COMMA_SUITE, [SOURCE]),
      [DASH_SUITE]: suite(DASH_SUITE, [SOURCE]),
    },
    { ignored: [DASH_SUITE] },
  );
  try {
    assertOnlyPassing(repo, runGate(repo, baseRef), COMMA_SUITE);
  } finally {
    repo.cleanup();
  }
});

test('[R131-37] a hanging suite runs against no mutant beside a kept suite with a comma in its name', () => {
  const { repo, baseRef } = setupRepo({
    [COMMA_SUITE]: suite(COMMA_SUITE, [SOURCE]),
    [DASH_SUITE]: suite(DASH_SUITE, [SOURCE], { extra: 'setInterval(() => {}, 1000);' }),
  });
  try {
    const waitFor = [runFolder(repo, DASH_SUITE), `${runFolder(repo, COMMA_SUITE)}.ended`];
    const result = runGate(repo, baseRef, { FAKE_LIMIT_AFTER: waitFor.join('|') });

    assert.ok(existsSync(join(repo.dir, LIMIT_FIRED)), 'the limit of 60 seconds must end the suite');
    assertOnlyPassing(repo, result, COMMA_SUITE);
  } finally {
    for (const pid of runsOf(repo, DASH_SUITE).map(Number)) if (isRunning(pid)) process.kill(pid, 'SIGKILL');
    repo.cleanup();
  }
});

test('[R131-38] a failing suite runs against no mutant beside a kept suite with braces and a comma in its name', () => {
  const { repo, baseRef } = setupRepo({
    [BRACE_SUITE]: suite(BRACE_SUITE, [SOURCE]),
    [BRACE_DASH_SUITE]: suite(BRACE_DASH_SUITE, [SOURCE], { passes: false }),
  });
  try {
    assertOnlyPassing(repo, runGate(repo, baseRef), BRACE_SUITE);
  } finally {
    repo.cleanup();
  }
});
