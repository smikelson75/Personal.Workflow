// Mutation Contract gate for StrykerJS. Mutates the files changed since --since that match the
// config's mutate globs, applies the Run Completeness rules to the JSON report, and prints one
// JSON result line and nothing else. The full Stryker log is saved, not printed.
// Exit codes: 0 complete with no survivor (or nothing to mutate), 1 incomplete run or tool
// failure (`cause` says why), 2 complete run with survivors or uncovered mutants.
// Usage: node mutation-gate.mjs --since <git-ref> [--config stryker.config.json] [--unit tests/unit]
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, matchesGlob, relative, resolve } from 'node:path';

const LOG = 'reports/mutation/stryker.log';
const MAX_BUFFER = 256 * 1024 * 1024;
// A CompileError whose reason is a TypeScript diagnostic was rejected by the type
// checker: the type system already rules that change out, so it is not an attempt.
const TYPE_ERROR = /error TS\d+:/;
const SURVIVOR_STATUS = { Survived: 'survived', NoCoverage: 'no-coverage' };
// Used when the config has no `mutate` key: restates StrykerJS's default scope.
const DEFAULT_MUTATE = [
  '{src,lib}/**/*.{cjs,mjs,js,ts,mts,cts,jsx,tsx,html,vue,svelte}',
  '!**/*.{spec,test,Spec,Test}.*',
  '!{src,lib}/**/__tests__/**',
];

const cwd = process.cwd();
const posix = (p) => p.split('\\').join('/');
const rel = (p) => posix(relative(cwd, resolve(cwd, p)));

const result = {
  files: [],
  unitSuites: [],
  counts: { killed: 0, survived: 0, noCoverage: 0, timeout: 0, ignored: 0 },
  survivors: [],
  cause: null,
  log: null,
};

function parseArgs(argv) {
  const opts = { config: 'stryker.config.json', unit: 'tests/unit', since: null };
  for (let i = 0; i < argv.length; i += 2) {
    const name = ['--config', '--unit', '--since'].find((flag) => flag === argv[i]);
    if (!name) throw new Error(`unknown option: ${argv[i]}`);
    opts[name.slice(2)] = argv[i + 1];
  }
  return opts;
}

function git(...args) {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER });
  if (r.status !== 0) throw new Error(`git ${args.join(' ')} failed: ${(r.stderr ?? '').trim()}`);
  return r.stdout.split('\0').filter(Boolean);
}

// Committed, uncommitted, and untracked files since `ref` that still exist and are in scope.
function changedInScope(ref, include, exclude) {
  const changed = [
    ...git('diff', '--name-only', '-z', '--relative', '--no-renames', '--diff-filter=AMR', ref, '--'),
    ...git('ls-files', '-z', '--others', '--exclude-standard'),
  ];
  const inScope = (file) => include.some((g) => matchesGlob(file, g)) && !exclude.some((g) => matchesGlob(file, g));
  return [...new Set(changed.map(posix))].filter((f) => existsSync(join(cwd, f)) && inScope(f)).sort();
}

function strykerBin() {
  try {
    const pkgPath = createRequire(join(cwd, 'package.json')).resolve('@stryker-mutator/core/package.json');
    return join(dirname(pkgPath), JSON.parse(readFileSync(pkgPath, 'utf8')).bin.stryker);
  } catch {
    throw new Error('@stryker-mutator/core is not installed - run npm install');
  }
}

// Runs Stryker, saves its log, and returns the log with the parsed JSON report.
function runStryker(configArg, config, mutate) {
  const bin = strykerBin();
  const reportPath = resolve(cwd, config.jsonReporter?.fileName ?? 'reports/mutation/mutation.json');
  // A report left by an earlier run must not be read as this run's.
  rmSync(reportPath, { force: true });
  mkdirSync(dirname(join(cwd, LOG)), { recursive: true });

  // Stryker reads --mutate as comma-separated glob patterns: bracket the glob characters so a
  // file name is matched literally, and turn a comma (which cannot be escaped) into `?`.
  const literal = (p) => p.replace(/[*?[{(]/g, '[$&]').replaceAll(',', '?');
  const args = [bin, 'run', configArg, '--reporters', 'json', '--mutate', mutate.map(literal).join(',')];
  const run = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', maxBuffer: MAX_BUFFER });
  const log = `${run.stdout ?? ''}${run.stderr ?? ''}`;
  writeFileSync(join(cwd, LOG), log);
  result.log = LOG;

  if (!existsSync(reportPath)) {
    const error = log.split(/\r?\n/).find((line) => /\bERROR\b/.test(line));
    throw new Error(`stryker did not finish: ${error?.trim() ?? `exit code ${run.status ?? run.signal}`}`);
  }
  return { log, report: JSON.parse(readFileSync(reportPath, 'utf8')) };
}

// Fills the result's counts and survivors, and returns the number of mutants in each status.
function tally(report) {
  const total = {};
  for (const [path, entry] of Object.entries(report.files ?? {})) {
    const file = rel(path);
    for (const m of entry.mutants ?? []) {
      const typed = m.status === 'CompileError' && TYPE_ERROR.test(m.statusReason ?? '');
      const status = typed ? 'TypeRejected' : m.status;
      total[status] = (total[status] ?? 0) + 1;
      if (SURVIVOR_STATUS[status]) {
        result.survivors.push({
          id: `${file}#${m.id}`,
          file,
          line: m.location.start.line,
          mutator: m.mutatorName,
          status: SURVIVOR_STATUS[status],
        });
      }
    }
  }
  result.counts = {
    killed: total.Killed ?? 0,
    survived: total.Survived ?? 0,
    noCoverage: total.NoCoverage ?? 0,
    timeout: total.Timeout ?? 0,
    ignored: total.Ignored ?? 0,
  };
  return total;
}

// The first Run Completeness rule the run breaks, or null.
function incompleteCause(log, report, total, unit) {
  const testFiles = Object.keys(report.testFiles ?? {}).map(rel);
  const nonUnit = testFiles.filter((f) => !f.startsWith(`${unit}/`));
  if (nonUnit.length) return `non-unit tests ran against mutants: ${nonUnit.join(', ')}`;

  const unmatched = [...log.matchAll(/Glob pattern "([^"]+)" did not result in any files/g)].map((m) => m[1]);
  if (unmatched.length) return `requested file matched nothing: ${unmatched.join(', ')}`;

  const all = Object.values(total).reduce((sum, n) => sum + n, 0);
  const attempted = all - (total.Ignored ?? 0) - (total.TypeRejected ?? 0);
  for (const [status, label] of [['CompileError', 'compile errors'], ['Timeout', 'timeouts']]) {
    const percent = attempted ? (100 * (total[status] ?? 0)) / attempted : 0;
    if (percent > 10) return `${label} ${Number(percent.toFixed(2))}% of attempted mutants exceed the 10% limit`;
  }

  const unfinished = (total.RuntimeError ?? 0) + (total.Pending ?? 0);
  if (unfinished) return `${unfinished} runtime-error mutants remain`;

  if (testFiles.length === 0) return 'no test files ran against mutants';
  const measured = ['Killed', 'Timeout', 'Survived', 'NoCoverage'].some((status) => total[status]);
  return measured ? null : 'no mutants were measured';
}

// Fills the result and returns the exit code; a thrown error is the run's cause.
function gate() {
  const opts = parseArgs(process.argv.slice(2));
  const unit = rel(opts.unit);
  result.unitSuites = [`${unit}/**`];
  if (!opts.since) throw new Error('missing --since <ref>');

  const configPath = resolve(cwd, opts.config);
  if (!existsSync(configPath)) throw new Error(`config not found: ${opts.config}`);
  const config = JSON.parse(readFileSync(configPath, 'utf8'));
  const patterns = config.mutate ?? DEFAULT_MUTATE;
  const include = patterns.filter((p) => !p.startsWith('!'));
  const exclusions = patterns.filter((p) => p.startsWith('!'));

  result.files = changedInScope(opts.since, include, exclusions.map((p) => p.slice(1)));
  if (result.files.length === 0) return 0;

  const { log, report } = runStryker(opts.config, config, result.files);
  const total = tally(report);
  result.cause = incompleteCause(log, report, total, unit);
  if (result.cause !== null) return 1;
  return result.survivors.length > 0 ? 2 : 0;
}

try {
  process.exitCode = gate();
} catch (err) {
  result.cause = err.message;
  process.exitCode = 1;
}
process.stdout.write(`${JSON.stringify(result)}\n`);
