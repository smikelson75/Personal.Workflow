// Runs StrykerJS on the changed .mjs files a unit suite imports directly, applies
// the R130 Mutation Contract rules to the JSON report, and prints one
// contract-valid JSON line to stdout. The full Stryker log is saved to
// reports/mutation/stryker.log, not printed. Each unit suite first runs once with no
// mutant active; one that fails or hangs is left out and named in the log. StrykerJS
// runs every other unit suite, through a configuration written to
// reports/mutation/stryker.config.json.
// Exit codes: 0 complete with no survivors (or nothing in scope to mutate),
// 1 incomplete run or tool failure, 2 complete run with survivors.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import {
  globEntry,
  importingSuites,
  leftOutLines,
  listedTests,
  missingReplacement,
  splitLeftOut,
  strykerConfig,
  workerCount,
} from './mutation-gate-core.mjs';
import { leftOutSuites } from './suite-check.mjs';
import { directImports, isUnitSuite } from './suite-imports-core.mjs';

const args = process.argv.slice(2);
const opts = { config: 'stryker.config.json', since: null };

const posix = (p) => p.split('\\').join('/');
const zeroCounts = () => ({
  killed: 0,
  survived: 0,
  noCoverage: 0,
  timeout: 0,
  compileError: 0,
  typeRejected: 0,
  runtimeError: 0,
  untested: 0,
});

function emit(
  code,
  { files = [], unitSuites = [], counts = zeroCounts(), survivors = [], cause = null, log = null } = {},
) {
  const result = {
    files,
    unitSuites,
    counts,
    survivors,
    cause,
    log,
  };
  process.stdout.write(`${JSON.stringify(result)}\n`);
  process.exit(code);
}

for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (arg === '--config') {
    if (i + 1 >= args.length) emit(1, { cause: 'missing value for --config' });
    opts.config = args[++i];
  } else if (arg === '--since') {
    if (i + 1 >= args.length) emit(1, { cause: 'missing value for --since' });
    opts.since = args[++i];
  } else {
    emit(1, { cause: `unknown argument: ${arg}` });
  }
}

const cwd = process.cwd();
const rel = (p) => posix(relative(cwd, resolve(cwd, p)));
function git(...a) {
  const r = spawnSync('git', a, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) emit(1, { cause: `git ${a.join(' ')} failed: ${(r.stderr ?? '').trim()}` });
  return r.stdout.split('\0').filter(Boolean);
}

function ignoresCase() {
  const r = spawnSync('git', ['config', '--bool', 'core.ignorecase'], { cwd, encoding: 'utf8' });
  return (r.stdout ?? '').trim() === 'true';
}

// The changed files in scope, the unit suites that import them, and the test files
// that StrykerJS runs: every unit suite, and every file that tap.testFiles lists.
function scope() {
  const listed = [...new Set(git('ls-files', '-z', '--cached', '--others', '--exclude-standard'))];
  const candidates = opts.since
    ? [
        ...git('diff', '--name-only', '-z', '--relative', '--diff-filter=AMR', opts.since, '--'),
        ...git('ls-files', '-z', '--others', '--exclude-standard'),
      ]
    : listed;
  const ignoreCase = ignoresCase();
  const fold = (path) => (ignoreCase ? path.toLowerCase() : path);
  const present = listed.filter((f) => existsSync(join(cwd, f)));
  const suites = present.filter((f) => isUnitSuite(f));
  // The paths that each unit suite imports, by suite.
  const imports = new Map(
    suites.map((suite) => [suite, new Set(directImports(suite, readFileSync(join(cwd, suite), 'utf8')).map(fold))]),
  );
  const imported = new Set([...imports.values()].flatMap((paths) => [...paths]));
  const inScope = (file) =>
    file.endsWith('.mjs') &&
    !file.endsWith('.test.mjs') &&
    !file.split('/').includes('tests') &&
    imported.has(fold(file));
  const files = [...new Set(candidates.map(posix))].filter((f) => inScope(f) && existsSync(join(cwd, f))).sort();
  const testFiles = [...new Set([...suites, ...listedTests(config.tap?.testFiles, present)])].sort();
  return { files, suites, imports, fold, testFiles };
}

const configPath = resolve(cwd, opts.config);
if (!existsSync(configPath)) emit(1, { cause: `config not found: ${opts.config}` });
let config;
try {
  config = JSON.parse(readFileSync(configPath, 'utf8'));
} catch {
  emit(1, { cause: `config is not valid JSON: ${opts.config}` });
}

const scoped = scope();
if (scoped.files.length === 0) emit(0);
let { files } = scoped;
let unitSuites = importingSuites(files.map(scoped.fold), scoped.imports);

let strykerBin;
try {
  const pkgPath = createRequire(join(cwd, 'package.json')).resolve('@stryker-mutator/core/package.json');
  strykerBin = join(dirname(pkgPath), JSON.parse(readFileSync(pkgPath, 'utf8')).bin.stryker);
} catch {
  emit(1, { files, unitSuites, cause: '@stryker-mutator/core is not installed - run npm install', log: null });
}

const host = availableParallelism();
const workers = workerCount(config.concurrency, host);
if (workers === null) {
  emit(1, {
    files,
    unitSuites,
    cause: `invalid concurrency in stryker.config.json: ${JSON.stringify(config.concurrency)}`,
    log: null,
  });
}
const configuredConcurrency = config.concurrency === undefined ? 'none' : String(config.concurrency);

const reportPath = resolve(cwd, config.jsonReporter?.fileName ?? 'reports/mutation/mutation.json');
const logPath = resolve(cwd, 'reports/mutation/stryker.log');
rmSync(reportPath, { force: true });
mkdirSync(dirname(reportPath), { recursive: true });
mkdirSync(dirname(logPath), { recursive: true });

const leftOut = await leftOutSuites(scoped.suites, { cwd, nodeArgs: config.tap?.nodeArgs, workers });
const split = splitLeftOut(files, scoped.imports, leftOut, scoped.fold);
const logHead = [
  `stryker-node-esm: concurrency ${workers} (host ${host}, config ${configuredConcurrency})`,
  ...leftOutLines(leftOut, split.notMutated),
]
  .map((line) => `${line}\n`)
  .join('');
const logRel = rel(logPath);
files = split.files;
if (files.length === 0) {
  writeFileSync(logPath, logHead);
  emit(0, { log: logRel });
}
unitSuites = unitSuites.filter((suite) => !leftOut.has(suite));
const runFiles = scoped.testFiles.filter((file) => !leftOut.has(file));

const runConfigPath = resolve(cwd, 'reports/mutation/stryker.config.json');
writeFileSync(runConfigPath, `${JSON.stringify(strykerConfig(config, runFiles), null, 2)}\n`);

const strykerArgs = [
  strykerBin,
  'run',
  rel(runConfigPath),
  '--reporters',
  'json,html',
  '--mutate',
  files.map(globEntry).join(','),
  '--concurrency',
  String(workers),
];

const run = spawnSync(process.execPath, strykerArgs, {
  cwd,
  env: process.env,
  encoding: 'utf8',
  maxBuffer: 256 * 1024 * 1024,
});
const strykerText = `${run.stdout ?? ''}${run.stderr ?? ''}`;
writeFileSync(logPath, `${logHead}${strykerText}`);

if (!existsSync(reportPath)) {
  const errorLine = strykerText.split(/\r?\n/).find((l) => l.includes('ERROR'));
  const detail = errorLine ? errorLine.trim() : `exited ${run.status}`;
  emit(1, { files, unitSuites, cause: `stryker did not finish: ${detail}`, log: logRel });
}

const data = JSON.parse(readFileSync(reportPath, 'utf8'));
const testFiles = Object.keys(data.testFiles ?? {}).map(rel);
const nonUnit = testFiles.filter((f) => !isUnitSuite(f)).sort();

const counts = zeroCounts();
const survivors = [];
let totalMutants = 0;
let ignored = 0;

const ordinals = survivorOrdinals(Object.entries(data.files ?? {}), rel);

for (const [file, entry] of Object.entries(data.files ?? {})) {
  const fileRel = rel(file);
  for (const m of entry.mutants ?? []) {
    totalMutants += 1;
    const status = m.status;
    if (status === 'Killed') counts.killed += 1;
    else if (status === 'Timeout') counts.timeout += 1;
    else if (status === 'Survived') {
      counts.survived += 1;
      const line = m.location?.start?.line ?? 0;
      survivors.push({
        id: `${fileRel}:${line}:${m.mutatorName}${ordinalSuffix(ordinals.get(m))}`,
        file: fileRel,
        line,
        mutator: m.mutatorName,
        status: 'survived',
        diff: m.replacement,
      });
    } else if (status === 'NoCoverage') {
      counts.noCoverage += 1;
      const line = m.location?.start?.line ?? 0;
      survivors.push({
        id: `${fileRel}:${line}:${m.mutatorName}${ordinalSuffix(ordinals.get(m))}`,
        file: fileRel,
        line,
        mutator: m.mutatorName,
        status: 'no-coverage',
        diff: m.replacement,
      });
    } else if (status === 'CompileError') counts.compileError += 1;
    else if (status === 'RuntimeError') counts.runtimeError += 1;
    else if (status === 'Pending') counts.untested += 1;
    else if (status === 'Ignored') ignored += 1;
  }
}

const attempted = totalMutants - ignored - counts.typeRejected;
const pct = (n, d) => (d > 0 ? (100 * n) / d : 0);
const fmtPct = (p) => `${Number(p.toFixed(1))}%`;
const compilePct = pct(counts.compileError, attempted);
const timeoutPct = pct(counts.timeout, attempted);
const measured = counts.killed + counts.timeout + counts.survived + counts.noCoverage;

let cause = null;
if (nonUnit.length > 0) {
  cause = `non-unit tests ran against mutants: ${nonUnit.join(', ')}`;
} else if (compilePct > 10) {
  cause = `compile errors ${counts.compileError} of ${attempted} attempted mutants (${fmtPct(compilePct)}) exceed the 10% limit`;
} else if (timeoutPct > 10) {
  cause = `timeouts ${counts.timeout} of ${attempted} attempted mutants (${fmtPct(timeoutPct)}) exceed the 10% limit`;
} else if (counts.runtimeError > 0 || counts.untested > 0) {
  cause = `runtime-error or untested mutants remain: ${counts.runtimeError} runtime-error, ${counts.untested} untested`;
} else if (testFiles.length === 0) {
  cause = 'zero tests were discovered';
} else if (measured === 0) {
  cause = `zero testable mutants in ${files.join(', ')}`;
}

if (cause !== null) {
  emit(1, { files, unitSuites, counts, survivors, cause, log: logRel });
}

const unreplaced = missingReplacement(survivors);
if (unreplaced !== null) {
  const missingCause = `survivor ${unreplaced} has no replacement in the mutation report`;
  emit(1, { files, unitSuites, counts, cause: missingCause, log: logRel });
}

emit(survivors.length > 0 ? 2 : 0, { files, unitSuites, counts, survivors, cause: null, log: logRel });

// Mutants of one mutator on one line of one file are one group. Within a group a
// mutant's key is its span and replacement; mutants with the same key are the same
// mutation and share an ordinal (the dense rank of the key). Every status counts.
function survivorOrdinals(fileEntries, relOf) {
  const groups = new Map();
  for (const [file, entry] of fileEntries) {
    const fileRel = relOf(file);
    for (const m of entry.mutants ?? []) {
      const groupKey = JSON.stringify([fileRel, m.location?.start?.line ?? 0, m.mutatorName]);
      if (!groups.has(groupKey)) groups.set(groupKey, []);
      groups.get(groupKey).push(m);
    }
  }
  const byMutant = new Map();
  for (const members of groups.values()) {
    const keys = new Map();
    for (const m of members) {
      keys.set(m, [
        m.location?.start?.column ?? 0,
        m.location?.end?.line ?? 0,
        m.location?.end?.column ?? 0,
        m.replacement ?? '',
      ]);
    }
    const distinct = [...new Map([...keys.values()].map((k) => [JSON.stringify(k), k])).values()].sort(compareSpanKeys);
    const rank = new Map(distinct.map((k, i) => [JSON.stringify(k), i + 1]));
    for (const [m, key] of keys) byMutant.set(m, rank.get(JSON.stringify(key)));
  }
  return byMutant;
}

function compareSpanKeys(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  if (a[3] === b[3]) return 0;
  return a[3] < b[3] ? -1 : 1;
}

// Ordinal 1 keeps the bare survivor id; 2 and up get a "#n" suffix.
function ordinalSuffix(n) {
  return n > 1 ? `#${n}` : '';
}
