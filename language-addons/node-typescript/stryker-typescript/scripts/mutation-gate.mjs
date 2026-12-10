// Runs StrykerJS, applies the R130 Mutation Contract rules to the JSON report,
// and prints one contract-valid JSON line to stdout. The full Stryker log is
// saved to reports/mutation/stryker.log, not printed. A CompileError whose reason
// is a TypeScript diagnostic is counted as typeRejected, not compileError.
// Exit codes: 0 complete with no survivors (or nothing in scope to mutate),
// 1 incomplete run or tool failure, 2 complete run with survivors.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, matchesGlob, relative, resolve } from 'node:path';

const args = process.argv.slice(2);
const opts = { config: 'stryker.config.json', unit: 'tests/unit', since: null };

const posix = (p) => p.split('\\').join('/');
const unitSuite = () => posix(relative(process.cwd(), resolve(process.cwd(), opts.unit))).replace(/\/+$/, '');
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

function emit(code, { files = [], counts = zeroCounts(), survivors = [], cause = null, log = null } = {}) {
  const result = {
    files,
    unitSuites: [unitSuite()],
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
  } else if (arg === '--unit') {
    if (i + 1 >= args.length) emit(1, { cause: 'missing value for --unit' });
    opts.unit = args[++i];
  } else if (arg === '--since') {
    if (i + 1 >= args.length) emit(1, { cause: 'missing value for --since' });
    opts.since = args[++i];
  } else {
    emit(1, { cause: `unknown argument: ${arg}` });
  }
}

const cwd = process.cwd();
const rel = (p) => posix(relative(cwd, resolve(cwd, p)));
const configPath = resolve(cwd, opts.config);
if (!existsSync(configPath)) emit(1, { cause: `config not found: ${opts.config}` });
let config;
try {
  config = JSON.parse(readFileSync(configPath, 'utf8'));
} catch {
  emit(1, { cause: `config is not valid JSON: ${opts.config}` });
}
// StrykerJS 10.1.1 default mutate scope, used when the config has no mutate key.
const DEFAULT_MUTATE = [
  '{src,lib}/**/!(*.+(s|S)pec|*.+(t|T)est).+(cjs|mjs|js|ts|mts|cts|jsx|tsx|html|vue|svelte)',
  '!{src,lib}/**/__tests__/**/*.+(cjs|mjs|js|ts|mts|cts|jsx|tsx|html|vue|svelte)',
];
const patterns = config.mutate ?? DEFAULT_MUTATE;
const include = patterns.filter((p) => !p.startsWith('!'));
const exclude = patterns.filter((p) => p.startsWith('!')).map((p) => p.slice(1));
const inScope = (file) => include.some((g) => matchesGlob(file, g)) && !exclude.some((g) => matchesGlob(file, g));

let requested = [];
if (opts.since) {
  const git = (...a) => {
    const r = spawnSync('git', a, { cwd, encoding: 'utf8' });
    if (r.status !== 0) emit(1, { cause: `git ${a.join(' ')} failed: ${(r.stderr ?? '').trim()}` });
    return r.stdout.split('\0').filter(Boolean);
  };
  const changed = [
    ...git('diff', '--name-only', '-z', '--relative', '--diff-filter=AMR', opts.since, '--'),
    ...git('ls-files', '-z', '--others', '--exclude-standard'),
  ];
  requested = [...new Set(changed.map(posix))].filter((f) => existsSync(join(cwd, f)) && inScope(f)).sort();
  if (requested.length === 0) {
    emit(0, { files: [] });
  }
}

const reportPath = resolve(cwd, config.jsonReporter?.fileName ?? 'reports/mutation/mutation.json');
const logPath = resolve(cwd, 'reports/mutation/stryker.log');
rmSync(reportPath, { force: true });
mkdirSync(dirname(reportPath), { recursive: true });
mkdirSync(dirname(logPath), { recursive: true });

let strykerBin;
try {
  const pkgPath = createRequire(join(cwd, 'package.json')).resolve('@stryker-mutator/core/package.json');
  strykerBin = join(dirname(pkgPath), JSON.parse(readFileSync(pkgPath, 'utf8')).bin.stryker);
} catch {
  emit(1, { files: requested, cause: '@stryker-mutator/core is not installed - run npm install', log: null });
}

// StrykerJS splits --mutate on ',' and matches each entry as a glob. Each glob
// character is wrapped in a class so it matches itself, and each ',' becomes '?'
// so it is not a separator. Backslash escapes do not work in StrykerJS.
const mutateEntry = (file) => file.replace(/[[\]*?{}(),]/g, (c) => (c === ',' ? '?' : `[${c}]`));

const strykerArgs = [strykerBin, 'run', opts.config, '--reporters', 'json,html'];
if (requested.length > 0) strykerArgs.push('--mutate', requested.map(mutateEntry).join(','));

const run = spawnSync(process.execPath, strykerArgs, {
  cwd,
  env: process.env,
  encoding: 'utf8',
  maxBuffer: 256 * 1024 * 1024,
});
const logText = `${run.stdout ?? ''}${run.stderr ?? ''}`;
writeFileSync(logPath, logText);
const logRel = rel(logPath);

if (!existsSync(reportPath)) {
  const errorLine = logText.split(/\r?\n/).find((l) => l.includes('ERROR'));
  const detail = errorLine ? errorLine.trim() : `exited ${run.status}`;
  emit(1, { files: requested, cause: `stryker did not finish: ${detail}`, log: logRel });
}

const data = JSON.parse(readFileSync(reportPath, 'utf8'));
const unitDir = `${unitSuite()}/`;
const testFiles = Object.keys(data.testFiles ?? {}).map(rel);
const nonUnit = testFiles.filter((f) => !f.startsWith(unitDir)).sort();

const counts = zeroCounts();
const survivors = [];
const reportFiles = [];
let totalMutants = 0;
let ignored = 0;

// A CompileError whose reason is a TypeScript diagnostic was rejected by the type
// checker: the type system already rules that change out, so it is not counted.
const TYPE_ERROR = /error TS\d+:/;

const ordinals = survivorOrdinals(Object.entries(data.files ?? {}), rel);

for (const [file, entry] of Object.entries(data.files ?? {})) {
  const fileRel = rel(file);
  reportFiles.push(fileRel);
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
      });
    } else if (status === 'CompileError') {
      if (TYPE_ERROR.test(m.statusReason ?? '')) counts.typeRejected += 1;
      else counts.compileError += 1;
    } else if (status === 'RuntimeError') counts.runtimeError += 1;
    else if (status === 'Pending') counts.untested += 1;
    else if (status === 'Ignored') ignored += 1;
  }
}

const files = opts.since ? requested : reportFiles.sort();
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
  emit(1, { files, counts, survivors, cause, log: logRel });
}

emit(survivors.length > 0 ? 2 : 0, { files, counts, survivors, cause: null, log: logRel });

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
  const ordinals = new Map();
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
    for (const [m, key] of keys) ordinals.set(m, rank.get(JSON.stringify(key)));
  }
  return ordinals;
}

function compareSpanKeys(a, b) {
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a[3] < b[3] ? -1 : a[3] > b[3] ? 1 : 0;
}

// Ordinal 1 keeps the bare survivor id; 2 and up get a "#n" suffix.
function ordinalSuffix(n) {
  return n > 1 ? `#${n}` : '';
}
